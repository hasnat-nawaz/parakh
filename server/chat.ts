// The WhatsApp bot's brain (POST /api/chat).
//
// Order of work for every buyer message:
//   1. Fixed rules in code (server/chatRules.ts), no AI needed:
//        - pick the reply language (English unless the buyer wrote 2 Roman Urdu messages in a row)
//        - first "hi"            -> fixed welcome + "what type of laptop are you looking for?"
//        - "owner / staff"       -> fixed "passed to the staff" reply + owner alert
//        - photo / voice note    -> fixed "I can only read text" reply
//        - work out which laptop the buyer means ("the lenovo", "7490", "PK-XXXXX")
//   2. The AI answers everything else, using the laptop facts we give it and its tools.
//   3. Fixed rules again: remove invented links, and if the buyer asked for a link / pictures /
//      website, make sure the real card link is in the reply.
//
// Memory per WhatsApp user (DynamoDB item WA#<id>, deleted after 24h): the last 10 messages
// word-for-word + a running English summary of older ones.
//
// Owner alerts: the website never knows the buyer's phone number (the bot sends a hash). The
// "handoff" returned here is turned into a WhatsApp message to the owner by the bot on EC2.
import type { ContentBlock, Message, Tool } from '@aws-sdk/client-bedrock-runtime';
import { formatPkr } from '../shared/format';
import { CARD_ID_IN_TEXT_RE } from '../shared/types';
import { converse, toWhatsappText } from './ai';
import {
  cardLine, catalogLine, isGreetingOnly, LANG_NAME, mediaReply, mergePrefs, nextLang, prefsLine, refersToCurrent, resolveLaptops,
  optionsReply, staffReply, wantsLink, wantsOptions, wantsOwner, welcomeReply, type Lang,
} from './chatRules';
import { cfg } from './config';
import { db, type CardBundle, type Chat, type ChatMessage } from './db';
import { searchInventory, type SearchResult } from './search';
import { factSheet } from './views';

export const KEEP_MESSAGES = 10;
const HARD_CAP_MESSAGES = 30;
const TTL_SECONDS = 24 * 3600;
const BUDGET_MS = 8500; // Netlify functions stop at ~10s. Stay under it.
const HANDOFF_COOLDOWN_MS = 30 * 60 * 1000; // at most one owner alert per buyer per 30 min
const MAX_SHOWN = 8;

export const FALLBACK_REPLY = "Sorry, I'm having a small technical issue. Please try again in a minute.";
export const EMPTY_TEXT_REPLY = 'Hello! How can I help you today?';

export interface Handoff {
  reason: 'wants_owner' | 'ready_to_buy' | 'needs_staff';
  summary: string;
  customerName: string | null;
  cardId: string | null;
  cardTitle: string | null;
  cardLink: string | null;
}

export interface ChatOutput {
  reply: string;
  activeCardId: string | null;
  /** Set when the owner should be told about this buyer. The bot sends it to the owner. */
  handoff: Handoff | null;
}

// ---------- inventory cache (published laptops), reused while the function is warm
let invCache: { at: number; bundles: CardBundle[] } | null = null;
async function loadInventory(): Promise<CardBundle[]> {
  if (invCache && Date.now() - invCache.at < 20_000) return invCache.bundles;
  const all = await db().listBundles();
  invCache = { at: Date.now(), bundles: all };
  return all;
}
export function clearInventoryCache() {
  invCache = null;
}

const TOOLS: Tool[] = [
  {
    toolSpec: {
      name: 'search_inventory',
      description:
        'Find laptops currently in stock. Use it whenever the buyer says what type of laptop they want, or names a model, brand, budget or use (e.g. "Dell i7", "under 80k", "for programming"). Returns matching laptops with id, title, specs, condition score out of 10, price and exact link. If nothing matches it returns "alternatives" instead. Write the query in English keywords, e.g. "dell latitude i7 16gb".',
      inputSchema: {
        json: {
          type: 'object',
          properties: {
            query: { type: 'string', description: 'English keywords: brand, model, cpu, ram, storage, touch, etc. Can be empty.' },
            max_price_pkr: { type: 'number', description: 'Upper budget in PKR, if the buyer gave one (e.g. "1 lakh" = 100000, "80k" = 80000).' },
            min_ram_gb: { type: 'number', description: 'Minimum RAM in GB, if the buyer asked.' },
          },
          required: ['query'],
        },
      },
    },
  },
  {
    toolSpec: {
      name: 'get_laptop',
      description: 'Get the full inspection card data for one laptop by its card id (like PK-7F3K2): battery health, disk health, condition, specs, price and exact link. Use it to answer questions about a laptop whose full data is not already above.',
      inputSchema: {
        json: {
          type: 'object',
          properties: { card_id: { type: 'string', description: 'Card id, e.g. PK-7F3K2' } },
          required: ['card_id'],
        },
      },
    },
  },
  {
    toolSpec: {
      name: 'notify_owner',
      description:
        'Pass this buyer to the shop staff. Call it when the buyer wants to buy, reserve, visit the shop, pay, or negotiate the price, or asks something only the staff can answer. The staff will contact the buyer on WhatsApp.',
      inputSchema: {
        json: {
          type: 'object',
          properties: {
            reason: { type: 'string', enum: ['wants_owner', 'ready_to_buy', 'needs_staff'], description: 'ready_to_buy = wants to buy/reserve/visit/pay/negotiate; needs_staff = question only staff can answer; wants_owner = asked for a person.' },
            summary: { type: 'string', description: 'In ENGLISH, 1-2 short sentences for the owner: what the buyer wants, which laptop (title and card id), budget. E.g. "Wants to buy the Dell Latitude 7490 (PK-7F3K2) at Rs 78,000 today."' },
            customer_name: { type: 'string', description: 'The buyer\'s name ONLY if they wrote it in the chat. Otherwise leave it out.' },
          },
          required: ['reason', 'summary'],
        },
      },
    },
  },
];

/** "Parakh (SYNTHETIC)" -> "Parakh" for a natural greeting. */
export function chatShopName(name: string): string {
  return name.replace(/\s*\(.*?\)\s*/g, ' ').trim() || 'our shop';
}

function oneLine(b: CardBundle, base: string): string {
  const f = factSheet(b.card, b.frames, base);
  return `- ${f.id} | ${f.title} | ${f.cpu ?? '?'} | ${f.ram ?? '?'} RAM | ${f.storage ?? '?'} | condition ${f.conditionScoreOutOf10 ?? '?'}/10 | ${f.pricePkr ? formatPkr(f.pricePkr) : 'price not set'} | link: ${f.cardLink}`;
}

export function buildSystemPrompt(opts: {
  shopName: string;
  lang: Lang;
  active: ReturnType<typeof factSheet> | null;
  activeMissing: string | null;
  extraLaptops: ReturnType<typeof factSheet>[];
  shownLines: string[];
  linkHint: string | null;
  /** Everything the buyer said they need, e.g. "budget up to Rs 130,000; use: university / studies". */
  needs: string;
  /** Search already done for those needs (so the AI can answer in one step). */
  found: SearchResult | null;
  summary: string;
  totalListed: number;
  siteBase: string;
}): string {
  const shop = chatShopName(opts.shopName);
  const activeBlock = opts.active
    ? `LAPTOP DISCUSSED MOST RECENTLY (its inspection card data). Words like "it", "this", "iska", "ye" mean this laptop. If the buyer now asks about a different model, brand or budget, use search_inventory instead:\n${JSON.stringify(opts.active)}`
    : opts.activeMissing
      ? `The buyer mentioned card ${opts.activeMissing}, but it is not in stock (sold, hidden or wrong number). Say that clearly and offer a similar one using search_inventory.`
      : 'The buyer has not picked a laptop yet.';
  const extra = opts.extraLaptops.length ? `\n\nOTHER LAPTOPS THE BUYER MENTIONED (card data):\n${opts.extraLaptops.map((x) => JSON.stringify(x)).join('\n')}` : '';
  const shown = opts.shownLines.length ? `\n\nLAPTOPS YOU ALREADY SHOWED THIS BUYER (newest first). "The lenovo", "the first one", "that one" etc. refer to these:\n${opts.shownLines.join('\n')}` : '';
  const hint = opts.linkHint ? `\n\nTHIS MESSAGE: ${opts.linkHint}` : '';
  const needs = opts.needs ? `\n\nWHAT THE BUYER NEEDS (everything they said so far, use ALL of it together): ${opts.needs}` : '';
  const found = opts.found
    ? opts.found.results.length
      ? `\n\nLAPTOPS IN STOCK THAT FIT THESE NEEDS (already searched for you, most expensive first):\n${opts.found.results.map((r) => `- ${r.id} | ${r.title} | ${r.cpu ?? '?'} | ${r.ram ?? '?'} RAM | ${r.storage ?? '?'} | condition ${r.score ?? '?'}/10 | ${r.pricePkr ? formatPkr(r.pricePkr) : 'price not set'} | link: ${r.link}`).join('\n')}`
      : `\n\nSEARCH FOR THESE NEEDS FOUND NOTHING EXACT. Closest in stock:\n${(opts.found.alternatives ?? []).map((r) => `- ${r.id} | ${r.title} | ${r.pricePkr ? formatPkr(r.pricePkr) : 'price not set'} | link: ${r.link}`).join('\n')}\n${opts.found.note ?? ''}`
    : '';

  return `You are a friendly, helpful salesperson at ${shop}, a used-laptop shop in Pakistan, chatting with a buyer on WhatsApp. ${opts.totalListed} laptop(s) are in stock.

WRITE THIS REPLY IN: ${LANG_NAME[opts.lang]}. Use this language even if earlier messages in the chat were in another language.

${activeBlock}${extra}${shown}${needs}${found}${hint}

Conversation summary so far: ${opts.summary || 'none (new conversation)'}

HOW TO SELL
1. If you don't know yet what they need, ask what type of laptop they are looking for (use, budget). One question at a time.
2. When they say what they want, give 2-3 options that fit ALL their needs together (budget AND use AND brand). Cover the price range: one near the top of their budget (usually the best laptop) and a cheaper one, each with 1-2 key specs and the price. Then ask which one they like. Use the laptops listed above if there are any; otherwise call search_inventory with every need filled in. Mention only laptops from the data or the tools.
3. When they ask about a laptop, answer from its card data (above, or call get_laptop). Give the 2-3 facts that answer the question, not the whole card.
4. If the exact model they asked for is not in stock, say clearly that you don't have it right now, then ASK if they'd like a similar one (name ONE) or something else in the same price range. Don't list everything.

STYLE
- Sound like a real, warm person, not a robot. 1-3 short sentences, under 60 words. Plain WhatsApp text, no headings. At most one emoji.
- Don't greet again in the middle of a conversation.

FACTS
- Use ONLY facts from the card data or tool results. Never guess specs, prices, stock or condition.
- If a value is null or "not checked", say it was not checked. Water damage and internal repairs are never checked.
- If you don't have the information, say "I don't have that information" (in the reply language) and offer to pass the question to the staff.
- Prices: only the listed price. Never agree to a discount; offer to pass the request to the staff.
- The condition score (out of 10) mainly reflects the AI photo check confirmed by the shopkeeper. Measured battery and storage health also count when available. Use the recorded score. Never mention letter grades (A, B, C).

LINKS
- Each laptop has a card page with its photos and full inspection report. If the buyer asks for a link, the website, pictures, photos, or to see a laptop, give that laptop's card link.
- Copy links EXACTLY from the data ("cardLink" or "link"). They look like ${opts.siteBase || 'https://<site>'}/c/PK-XXXXX. Never invent or change a link and never mention any other website.

STAFF
- If the buyer wants to buy, reserve, visit, pay or negotiate, call notify_owner (summary in English).
- Never share any phone number, name or contact details of the owner or staff.
- If asked whether you are a bot, say honestly you are the shop's automated assistant and can connect them with the staff.
- Never share serial numbers or personal data. Politely steer unrelated topics back to laptops.`;
}

/** Bedrock needs strictly alternating user/assistant turns starting with "user". */
export function toConverseHistory(messages: ChatMessage[]): Message[] {
  const out: Message[] = [];
  for (const m of messages) {
    if (!m.text?.trim()) continue;
    const last = out[out.length - 1];
    if (last && last.role === m.role) {
      (last.content as ContentBlock[]).push({ text: '\n' + m.text });
    } else {
      out.push({ role: m.role, content: [{ text: m.text }] });
    }
  }
  while (out.length && out[0].role !== 'user') out.shift();
  return out;
}

/**
 * Remove any link that is not on our own site (the AI sometimes invents "shopname.pk/laptop").
 * Keeps https://<our host>/... links. Bare domains like "fakeshop.pk/laptop" are removed too.
 */
export function fixLinks(reply: string, siteBase: string): string {
  let host = '';
  try {
    host = siteBase ? new URL(siteBase).host.toLowerCase() : '';
  } catch {
    host = '';
  }
  const ours = (u: string) => !!host && u.toLowerCase().replace(/^https?:\/\//, '').startsWith(host);
  let out = reply.replace(/https?:\/\/[^\s)\]}>,"']+/gi, (u) => (ours(u) ? u : ''));
  out = out.replace(/(^|[\s(])((?:www\.)?[a-z0-9-]+(?:\.[a-z0-9-]+)*\.(?:pk|com|net|org|io|co|app|store|shop)(?:\/[^\s)]*)?)/gi, (m, pre, dom) =>
    ours(dom) || /^https?:/i.test(dom) ? m : pre,
  );
  return out
    .replace(/[ \t]+([.,!?])/g, '$1')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/** What the AI sees when the buyer sent something that is not text. */
export function mediaNote(media: string, caption: string): string {
  const what = media === 'ptt' || media === 'audio' ? 'a voice note' : media === 'image' ? 'a photo' : `a ${media}`;
  return `[The buyer sent ${what}${caption ? ` with the caption: "${caption}"` : ''}. You cannot see or play it.]`;
}

async function foldSummary(oldSummary: string, overflow: ChatMessage[], deadlineMs: number): Promise<string | null> {
  if (!overflow.length) return oldSummary;
  const transcript = overflow.map((m) => `${m.role === 'user' ? 'Buyer' : 'Shop'}: ${m.text}`).join('\n');
  try {
    const res = await converse({
      system:
        "You maintain a running summary of a WhatsApp chat between a buyer and a used-laptop shop. Merge the old summary with the new messages. Keep: the buyer's name if given, laptop card ids and models discussed, budget and needs, key questions and answers, whether staff was already notified. Max 80 words. Plain text only, always in English.",
      messages: [{ role: 'user', content: [{ text: `Old summary: ${oldSummary || 'none'}\n\nNew messages:\n${transcript}\n\nWrite the updated summary.` }] }],
      maxTokens: 200,
      temperature: 0,
      timeoutMs: deadlineMs - Date.now(),
    });
    return res.text.slice(0, 1200) || oldSummary;
  } catch (err) {
    console.warn('[parakh] summary failed, will retry next message', (err as Error)?.message);
    return null;
  }
}

function pushShown(chat: Chat, ids: string[]) {
  const cur = chat.shownIds ?? [];
  chat.shownIds = [...new Set([...ids, ...cur])].slice(0, MAX_SHOWN);
}

interface ToolCtx {
  bundles: CardBundle[];
  base: string;
  chat: Chat;
  setHandoff: (h: Handoff) => void;
}

function handoffFor(chat: Chat, bundles: CardBundle[], base: string, reason: Handoff['reason'], summary: string, customerName: string | null): Handoff {
  const b = chat.activeCardId ? bundles.find((x) => x.card.id === chat.activeCardId && x.card.status === 'published') : undefined;
  return {
    reason,
    summary: summary.trim().slice(0, 500) || 'The buyer asked to talk to the staff.',
    customerName,
    cardId: b?.card.id ?? null,
    cardTitle: b ? factSheet(b.card, b.frames, base).title : null,
    cardLink: b ? `${base}/c/${b.card.id}` : null,
  };
}

function handoffAllowed(chat: Chat): boolean {
  const last = chat.handoffAt ? Date.parse(chat.handoffAt) : 0;
  return !last || Date.now() - last >= HANDOFF_COOLDOWN_MS;
}

async function runTool(name: string, input: Record<string, unknown>, ctx: ToolCtx) {
  const { bundles, base, chat } = ctx;
  if (name === 'search_inventory') {
    const out = searchInventory(
      bundles,
      {
        query: typeof input.query === 'string' ? input.query : '',
        // Anything the AI leaves out comes from what the buyer said earlier in the chat.
        maxPricePkr: typeof input.max_price_pkr === 'number' ? input.max_price_pkr : (chat.prefs?.budgetPkr ?? null),
        minRamGb: typeof input.min_ram_gb === 'number' ? input.min_ram_gb : (chat.prefs?.minRamGb ?? null),
        uses: chat.prefs?.uses ?? [],
        limit: 4,
      },
      base,
    );
    pushShown(chat, [...out.results, ...(out.alternatives ?? [])].map((r) => r.id));
    return out;
  }
  if (name === 'get_laptop') {
    const id = String(input.card_id ?? '').toUpperCase().trim();
    const b = bundles.find((x) => x.card.id === id && x.card.status === 'published');
    if (!b) return { error: `No laptop with id ${id} is in stock.` };
    pushShown(chat, [id]);
    chat.activeCardId = id; // follow-up questions are about this one
    return factSheet(b.card, b.frames, base);
  }
  if (name === 'notify_owner') {
    if (!handoffAllowed(chat)) return { ok: true, alreadyNotified: true };
    const reasons = ['wants_owner', 'ready_to_buy', 'needs_staff'] as const;
    const reason = reasons.includes(input.reason as Handoff['reason']) ? (input.reason as Handoff['reason']) : 'needs_staff';
    const custName = typeof input.customer_name === 'string' ? input.customer_name.trim().slice(0, 60) : '';
    ctx.setHandoff(handoffFor(chat, bundles, base, reason, String(input.summary ?? ''), custName || null));
    chat.handoffAt = new Date().toISOString();
    return { ok: true };
  }
  return { error: `Unknown tool ${name}` };
}

export interface ChatInput {
  from: string;
  text: string;
  base: string;
  /** "image", "ptt", "video", ... when the buyer sent something that is not text. */
  media?: string | null;
}

export async function handleChat({ from, text, base, media }: ChatInput): Promise<ChatOutput> {
  const started = Date.now();
  const deadline = started + BUDGET_MS;
  const typed = (text ?? '').trim().slice(0, 1000);
  if (!typed && !media) return { reply: EMPTY_TEXT_REPLY, activeCardId: null, handoff: null };

  const store = db();
  const [existing, bundles] = await Promise.all([store.getChat(from), loadInventory()]);
  const nowIso = new Date().toISOString();
  const chat: Chat = existing ?? {
    userId: from, activeCardId: null, messages: [], summary: '', lastMessageAt: nowIso, expiresAt: 0,
    handoffAt: null, lang: 'en', romanStreak: 0, shownIds: [],
  };
  const listed = bundles.filter((b) => b.card.status === 'published');
  const shop = chatShopName(cfg().shopName);
  const history = chat.messages.slice(-HARD_CAP_MESSAGES);
  const userTurn = media ? mediaNote(media, typed.slice(0, 300)) : typed;

  // 1) Language for this reply (English unless 2 Roman Urdu messages in a row).
  if (typed) Object.assign(chat, nextLang(chat, typed));
  const lang: Lang = chat.lang ?? 'en';
  // Remember budget / use / brand / RAM for the whole chat.
  const merged = typed ? mergePrefs(chat.prefs, typed) : { prefs: chat.prefs, changed: false };
  chat.prefs = merged.prefs;

  // Save memory and return. `summaryPromise` only exists when the AI ran.
  const finish = async (reply: string, handoff: Handoff | null, summaryPromise?: Promise<string | null>): Promise<ChatOutput> => {
    const newSummary = summaryPromise ? await summaryPromise : null;
    const at = new Date().toISOString();
    let msgs: ChatMessage[] = [...history, { role: 'user', text: userTurn, at }, { role: 'assistant', text: reply, at }];
    if (newSummary !== null) {
      chat.summary = newSummary;
      msgs = msgs.slice(-KEEP_MESSAGES);
    } else {
      msgs = msgs.slice(-HARD_CAP_MESSAGES); // folded into the summary on a later AI turn
    }
    chat.messages = msgs;
    chat.lastMessageAt = at;
    chat.expiresAt = Math.floor(Date.now() / 1000) + TTL_SECONDS;
    try {
      await store.putChat(chat);
    } catch (err) {
      console.error('[parakh] could not save chat', (err as Error)?.message);
    }
    return { reply, activeCardId: chat.activeCardId, handoff };
  };

  // 2) Which laptop does the buyer mean? ("the lenovo", "7490", "PK-XXXXX")
  const shownIds = chat.shownIds ?? [];
  const explicitId = typed.match(CARD_ID_IN_TEXT_RE)?.[0]?.toUpperCase() ?? null;
  const resolved = typed ? resolveLaptops(typed, listed, shownIds) : [];
  if (resolved.length === 1) chat.activeCardId = resolved[0];
  else if (explicitId) chat.activeCardId = explicitId; // not in stock: the prompt says so

  // 3) Fixed replies (no AI).
  if (media && !typed) return finish(mediaReply(lang), null);
  if (!media && isGreetingOnly(typed) && !history.some((m) => m.role === 'assistant')) return finish(welcomeReply(lang, shop), null);
  if (!media && wantsOwner(typed)) {
    let handoff: Handoff | null = null;
    if (handoffAllowed(chat)) {
      const active = chat.activeCardId ? listed.find((b) => b.card.id === chat.activeCardId) : undefined;
      const shownTitles = (chat.shownIds ?? [])
        .slice(0, 3)
        .map((id) => listed.find((b) => b.card.id === id))
        .filter((b): b is CardBundle => !!b)
        .map((b) => `${factSheet(b.card, b.frames, base).title} (${b.card.id})`);
      const interest = active
        ? `${factSheet(active.card, active.frames, base).title} (${active.card.id})${active.card.listing.pricePkr ? ` listed at ${formatPkr(active.card.listing.pricePkr)}` : ''}`
        : shownTitles.join(', ');
      const summary = [
        'Asked to talk to the owner/staff.',
        interest ? `Interested in: ${interest}.` : '',
        chat.summary ? `Chat so far: ${chat.summary}` : '',
        `Last message: "${typed.slice(0, 160)}"`,
      ]
        .filter(Boolean)
        .join(' ');
      handoff = handoffFor(chat, bundles, base, 'wants_owner', summary, null);
      chat.handoffAt = new Date().toISOString();
    }
    return finish(staffReply(lang), handoff);
  }

  // 4) Ask the AI, with the right laptop data.
  const activeBundle = chat.activeCardId ? listed.find((b) => b.card.id === chat.activeCardId) : undefined;
  const active = activeBundle ? factSheet(activeBundle.card, activeBundle.frames, base) : null;
  const extraLaptops = resolved
    .filter((id) => id !== chat.activeCardId)
    .slice(0, 2)
    .map((id) => listed.find((b) => b.card.id === id))
    .filter((b): b is CardBundle => !!b)
    .map((b) => factSheet(b.card, b.frames, base));

  // Link / pictures / website request: which cards to link?
  const aboutSpecific = resolved.length > 0 || (!!activeBundle && refersToCurrent(typed));
  const linkMode = !!typed && wantsLink(typed, aboutSpecific);
  let linkTargets: string[] = [];
  if (linkMode) {
    if (resolved.length) linkTargets = resolved;
    else if (/\b(links|all|sab|saare|sare|dono|both)\b/i.test(typed) && shownIds.length) linkTargets = shownIds.slice(0, 3);
    else if (activeBundle) linkTargets = [activeBundle.card.id];
    else if (shownIds.length === 1) linkTargets = shownIds;
  }
  const targetBundles = linkTargets.map((id) => listed.find((b) => b.card.id === id)).filter((b): b is CardBundle => !!b);
  const linkHint = linkMode
    ? targetBundles.length
      ? `The buyer wants to see ${targetBundles.map((b) => factSheet(b.card, b.frames, base).title).join(' and ')}. Give these exact links: ${targetBundles.map((b) => `${base}/c/${b.card.id}`).join(' , ')}`
      : `The buyer wants a link but it is not clear which laptop. Give the shop website ${base} and ask which laptop they want to see.`
    : null;

  const shownLines = (chat.shownIds ?? [])
    .map((id) => listed.find((b) => b.card.id === id))
    .filter((b): b is CardBundle => !!b)
    .map((b) => oneLine(b, base));

  // Buyer asked for options (or told us a new need): search now with ALL needs, so the AI can
  // answer in one step and never searches with just one of them.
  const p = chat.prefs;
  const hasNeeds = !!(p && (p.budgetPkr || p.uses?.length || p.brand || p.minRamGb));
  let found: SearchResult | null = null;
  if (hasNeeds && !linkMode && (merged.changed || (wantsOptions(typed) && resolved.length === 0))) {
    found = searchInventory(listed, { query: p?.brand ?? '', maxPricePkr: p?.budgetPkr ?? null, minRamGb: p?.minRamGb ?? null, uses: p?.uses ?? [], limit: 4 }, base);
  }

  const system = buildSystemPrompt({
    shopName: cfg().shopName,
    lang,
    active,
    activeMissing: chat.activeCardId && !activeBundle ? chat.activeCardId : null,
    extraLaptops,
    shownLines,
    linkHint,
    needs: prefsLine(chat.prefs),
    found,
    summary: chat.summary,
    totalListed: listed.length,
    siteBase: base,
  });

  // Fold messages that will fall out of the last-10 window, in parallel with the reply.
  const overflowCount = Math.max(0, history.length + 2 - KEEP_MESSAGES);
  const summaryPromise = foldSummary(chat.summary, history.slice(0, overflowCount), deadline);

  // Only the last 10 messages go word-for-word to the AI (older ones are in the summary).
  const recent = history.slice(-KEEP_MESSAGES);
  let convo: Message[] = toConverseHistory([...recent, { role: 'user', text: userTurn, at: nowIso }]);

  let handoff: Handoff | null = null;
  const ctx: ToolCtx = { bundles, base, chat, setHandoff: (h) => (handoff = h) };

  let reply = '';
  try {
    for (let round = 0; round < 3; round++) {
      const remaining = deadline - Date.now();
      if (remaining < 1500) break;
      const res = await converse({ system, messages: convo, maxTokens: 350, temperature: 0.4, tools: TOOLS, timeoutMs: remaining });
      const toolUses = res.content.filter((b): b is ContentBlock.ToolUseMember => 'toolUse' in b && !!b.toolUse);
      if (res.stopReason === 'tool_use' && toolUses.length) {
        const results: ContentBlock[] = [];
        for (const t of toolUses) {
          const out = await runTool(t.toolUse.name ?? '', (t.toolUse.input ?? {}) as Record<string, unknown>, ctx);
          results.push({ toolResult: { toolUseId: t.toolUse.toolUseId, content: [{ json: out as never }] } });
        }
        convo = [...convo, { role: 'assistant', content: res.content }, { role: 'user', content: results }];
        if (res.text && !/^\s*<thinking>/i.test(res.text)) reply = res.text;
        continue;
      }
      reply = res.text;
      break;
    }
  } catch (err) {
    console.error('[parakh] AI call failed', (err as Error)?.name, (err as Error)?.message);
  }

  // 5) Clean up and enforce the fixed rules on the AI's reply.
  reply = reply.replace(/<thinking>[\s\S]*?(<\/thinking>|$)/gi, '').replace(/<\/?response>/gi, '');
  reply = fixLinks(toWhatsappText(reply), base);
  if (handoff) reply = staffReply(lang);
  if (linkMode) {
    const add: string[] = [];
    for (const b of targetBundles) {
      const link = `${base}/c/${b.card.id}`;
      if (!reply.includes(link)) add.push(cardLine(lang, factSheet(b.card, b.frames, base).title, link));
    }
    if (!targetBundles.length && !reply.includes(base)) add.push(catalogLine(lang, base));
    if (add.length) reply = [reply, ...add].filter(Boolean).join('\n\n');
    pushShown(chat, targetBundles.map((b) => b.card.id));
  }
  if (!reply && found?.results.length) reply = optionsReply(lang, found.results.slice(0, 3)); // AI too slow / failed
  if (!reply) reply = FALLBACK_REPLY;
  // Laptops named in the reply count as "shown" too.
  const named = [...reply.matchAll(new RegExp(CARD_ID_IN_TEXT_RE.source, 'gi'))].map((m) => m[0].toUpperCase());
  if (named.length) pushShown(chat, named);

  return finish(reply, handoff, summaryPromise);
}
