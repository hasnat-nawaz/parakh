// The WhatsApp bot's brain (POST /api/chat).
//
// Memory per WhatsApp user (DynamoDB item WA#<id>, deleted after 24h):
//   - the last 10 messages are kept word-for-word and sent to the AI;
//   - older messages are folded into a running "summary" (summary of the old summary + the
//     messages that fell out). The fold runs in parallel with the reply, so it adds no wait.
//
// Laptop knowledge:
//   - If the buyer's message has a card number (PK-XXXXX), that laptop becomes "active" and its
//     facts go straight into the prompt (fast path, one AI call).
//   - Tools the AI can call: search_inventory (find listed laptops), get_laptop (full facts for
//     one id) and notify_owner (pass the buyer to the shop staff). It decides itself when.
//
// Owner alerts: the website never knows the buyer's phone number (the bot sends a hash). So
// notify_owner only returns a summary here; the bot on EC2 adds the number and sends it.
import type { ContentBlock, Message, Tool } from '@aws-sdk/client-bedrock-runtime';
import { CARD_ID_IN_TEXT_RE } from '../shared/types';
import { converse, toWhatsappText } from './ai';
import { cfg } from './config';
import { db, type CardBundle, type Chat, type ChatMessage } from './db';
import { searchInventory } from './search';
import { factSheet } from './views';

export const KEEP_MESSAGES = 10;
const HARD_CAP_MESSAGES = 30;
const TTL_SECONDS = 24 * 3600;
const BUDGET_MS = 8500; // Netlify functions stop at ~10s. Stay under it.
const HANDOFF_COOLDOWN_MS = 30 * 60 * 1000; // at most one owner alert per buyer per 30 min

export const FALLBACK_REPLY = "Sorry, I'm having a small technical issue. Please try again in a minute.";
export const EMPTY_TEXT_REPLY = 'Hi! How can I help you today?';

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
        'Find laptops currently in stock. Use it whenever the buyer names a model, brand, budget or need (e.g. "Dell i7", "under 80k", "for programming"). Returns matching laptops with id, title, specs, grade, price and the exact link. If nothing matches it returns "alternatives" (closest laptops) instead. Write the query in English keywords, e.g. "dell latitude i7 16gb".',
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
      description: 'Get the full inspection facts for one laptop by its card id (like PK-7F3K2), including battery, disk health, condition and its exact link. Use before answering detailed questions about a laptop that is not the active one.',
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
        'Pass this buyer to the shop staff. Call it when the buyer asks to talk to the owner/staff/a person, wants to buy, reserve, visit, pay, or negotiate the price, or asks something only staff can answer. The staff will contact the buyer on WhatsApp.',
      inputSchema: {
        json: {
          type: 'object',
          properties: {
            reason: { type: 'string', enum: ['wants_owner', 'ready_to_buy', 'needs_staff'], description: 'wants_owner = asked for the owner/a person; ready_to_buy = wants to buy/reserve/visit/pay/negotiate; needs_staff = question only staff can answer.' },
            summary: { type: 'string', description: 'In ENGLISH, 1-2 short sentences for the owner: what the buyer wants, which laptop (title and card id), budget, any question. E.g. "Interested in the Dell Latitude 7430 (PK-7F3K2) at 145,000 and wants to buy it today."' },
            customer_name: { type: 'string', description: 'The buyer\'s name ONLY if they wrote it in the chat. Otherwise leave it out.' },
          },
          required: ['reason', 'summary'],
        },
      },
    },
  },
];

/** "Bilal Laptops (SYNTHETIC)" -> "Bilal Laptops" for a natural greeting. */
function chatShopName(name: string): string {
  return name.replace(/\s*\(.*?\)\s*/g, ' ').trim() || 'our shop';
}

export function buildSystemPrompt(opts: {
  shopName: string;
  active: ReturnType<typeof factSheet> | null;
  activeMissing: string | null;
  summary: string;
  totalListed: number;
  siteBase: string;
}): string {
  const shop = chatShopName(opts.shopName);
  const activeBlock = opts.active
    ? `LAPTOP THE BUYER IS ASKING ABOUT (from its inspection card):\n${JSON.stringify(opts.active)}`
    : opts.activeMissing
      ? `The buyer mentioned card ${opts.activeMissing}, but it is not in stock (sold, hidden or wrong number). Say that clearly and ask what they are looking for, or offer a similar one using search_inventory.`
      : 'No specific laptop yet. Find out what the buyer needs first.';

  return `You are a friendly, helpful salesperson at ${shop}, a used-laptop shop in Pakistan, chatting on WhatsApp. ${opts.totalListed} laptop(s) are in stock right now.

${activeBlock}

Conversation summary so far: ${opts.summary || 'none (new conversation)'}

HOW TO TALK
- Sound like a real, warm human salesperson, not a robot. Short and natural: 1-3 short sentences, under 60 words. Plain WhatsApp text, no lists unless comparing, no headings, at most one emoji now and then.
- LANGUAGE: reply in the same language and style as the buyer's latest message. English -> English. Roman Urdu (Urdu in English letters, e.g. "kya ye available hai") -> Roman Urdu. Urdu script -> Urdu script. If the message is only a greeting ("hi", "hello", "salam", "aoa") or the language is unclear, use English.
- A greeting only: greet them back warmly, welcome them to ${shop}, and ask what laptop they are looking for (use, budget). Do NOT list laptops yet.
- Ask one question at a time. If the need is unclear, ask about use (study, office, programming, gaming) or budget before recommending.
- Do not repeat the greeting in later messages. Do not dump specs; give the 2-3 facts that matter for their question.

FINDING LAPTOPS
- When the buyer names a model, brand, budget or need, call search_inventory. Mention only laptops that the tools return.
- If the exact model they asked for is NOT in the results (or only "alternatives" came back), say clearly that you don't have that model right now. Then ASK if they'd like a similar one, naming ONE option (e.g. "We don't have the HP EliteBook 840 right now. Would you like to see the Dell Latitude 7430 instead, or something else in the same price range?"). Wait for their answer before giving details.
- Recommend at most 2 laptops at a time, each with price and its link.

FACTS AND LINKS
- Use ONLY facts from the laptop data above or from tool results. Never guess specs, prices, stock or condition.
- If a value is null or "not checked", say it was not checked. Water damage and internal repairs are never checked.
- If you don't have the information, say so clearly ("I don't have that information") and offer to pass the question to the staff.
- LINKS: only give links exactly as they appear in the data ("cardLink" or "link"). They look like ${opts.siteBase || 'https://<site>'}/c/PK-XXXXX. Never invent, shorten or change a link, and never mention any other website.
- "Is it available?": if it is in stock, say yes, give the price and its link, and offer to connect them with the staff to reserve it.
- Prices: only the listed price. Never agree to a discount; offer to pass the request to the staff.
- Condition grade/score come from an AI photo check confirmed by the shopkeeper; it can miss things.

STAFF / OWNER
- If the buyer wants the owner or a real person, wants to buy, reserve, visit, pay or negotiate, call notify_owner (summary in English). Then tell them their request has been passed to our staff and they will contact them here on WhatsApp soon.
- NEVER share any phone number, the owner's name or contact details. Just say the staff will contact them.

OTHER
- If the buyer sent a photo, voice note, video, sticker or file, say kindly that you can only read text messages right now and ask them to type their question.
- If asked whether you are a bot, say honestly that you are the shop's automated assistant and can connect them with the staff.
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
 * Keeps https://<our host>/... links. Bare domains like "bilal.pk/laptop" are removed too.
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
        'You maintain a running summary of a WhatsApp chat between a buyer and a used-laptop shop. Merge the old summary with the new messages. Keep: the buyer\'s name if given, the language they write in, laptop card ids discussed, budget and needs, key questions and answers, whether staff was already notified. Max 80 words. Plain text only, in English.',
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

interface ToolCtx {
  bundles: CardBundle[];
  base: string;
  chat: Chat;
  setHandoff: (h: Handoff) => void;
}

async function runTool(name: string, input: Record<string, unknown>, ctx: ToolCtx) {
  const { bundles, base, chat } = ctx;
  if (name === 'search_inventory') {
    return searchInventory(
      bundles,
      {
        query: typeof input.query === 'string' ? input.query : '',
        maxPricePkr: typeof input.max_price_pkr === 'number' ? input.max_price_pkr : null,
        minRamGb: typeof input.min_ram_gb === 'number' ? input.min_ram_gb : null,
      },
      base,
    );
  }
  if (name === 'get_laptop') {
    const id = String(input.card_id ?? '').toUpperCase().trim();
    const b = bundles.find((x) => x.card.id === id && x.card.status === 'published');
    return b ? factSheet(b.card, b.frames, base) : { error: `No laptop with id ${id} is in stock.` };
  }
  if (name === 'notify_owner') {
    const last = chat.handoffAt ? Date.parse(chat.handoffAt) : 0;
    if (last && Date.now() - last < HANDOFF_COOLDOWN_MS) {
      return { ok: true, alreadyNotified: true, tellBuyer: 'The staff already have their request and will contact them here on WhatsApp soon. Do not share any phone number.' };
    }
    const reasons = ['wants_owner', 'ready_to_buy', 'needs_staff'] as const;
    const reason = reasons.includes(input.reason as Handoff['reason']) ? (input.reason as Handoff['reason']) : 'needs_staff';
    const b = chat.activeCardId ? bundles.find((x) => x.card.id === chat.activeCardId && x.card.status === 'published') : undefined;
    const name = typeof input.customer_name === 'string' ? input.customer_name.trim().slice(0, 60) : '';
    ctx.setHandoff({
      reason,
      summary: String(input.summary ?? '').trim().slice(0, 400) || 'The buyer asked to talk to the staff.',
      customerName: name || null,
      cardId: b?.card.id ?? null,
      cardTitle: b ? factSheet(b.card, b.frames, base).title : null,
      cardLink: b ? `${base}/c/${b.card.id}` : null,
    });
    chat.handoffAt = new Date().toISOString();
    return { ok: true, tellBuyer: 'Request passed to the staff. Tell the buyer the staff will contact them here on WhatsApp soon. Do not share any phone number or name.' };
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
  const clean = media ? mediaNote(media, typed.slice(0, 300)) : typed;
  if (!clean) return { reply: EMPTY_TEXT_REPLY, activeCardId: null, handoff: null };

  const store = db();
  const [existing, bundles] = await Promise.all([store.getChat(from), loadInventory()]);
  const nowIso = new Date().toISOString();
  const chat: Chat = existing ?? { userId: from, activeCardId: null, messages: [], summary: '', lastMessageAt: nowIso, expiresAt: 0, handoffAt: null };

  const mentioned = typed.match(CARD_ID_IN_TEXT_RE)?.[0]?.toUpperCase() ?? null;
  if (mentioned) chat.activeCardId = mentioned;

  const activeBundle = chat.activeCardId ? bundles.find((b) => b.card.id === chat.activeCardId && b.card.status === 'published') : undefined;
  const active = activeBundle ? factSheet(activeBundle.card, activeBundle.frames, base) : null;
  const totalListed = bundles.filter((b) => b.card.status === 'published').length;

  const system = buildSystemPrompt({
    shopName: cfg().shopName,
    active,
    activeMissing: chat.activeCardId && !activeBundle ? chat.activeCardId : null,
    summary: chat.summary,
    totalListed,
    siteBase: base,
  });

  // Fold messages that will fall out of the last-10 window, in parallel with the reply.
  const history = chat.messages.slice(-HARD_CAP_MESSAGES);
  const overflowCount = Math.max(0, history.length + 2 - KEEP_MESSAGES);
  const overflow = history.slice(0, overflowCount);
  const summaryPromise = foldSummary(chat.summary, overflow, deadline);

  // Only the last 10 messages go word-for-word to the AI (older ones are in the summary).
  const recent = history.slice(-KEEP_MESSAGES);
  let convo: Message[] = toConverseHistory([...recent, { role: 'user', text: clean, at: nowIso }]);

  let handoff: Handoff | null = null;
  const ctx: ToolCtx = { bundles, base, chat, setHandoff: (h) => (handoff = h) };

  let reply = '';
  for (let round = 0; round < 3; round++) {
    const remaining = deadline - Date.now();
    if (remaining < 1500) break;
    const res = await converse({ system, messages: convo, maxTokens: 300, temperature: 0.4, tools: TOOLS, timeoutMs: remaining });
    const toolUses = res.content.filter((b): b is ContentBlock.ToolUseMember => 'toolUse' in b && !!b.toolUse);
    if (res.stopReason === 'tool_use' && toolUses.length) {
      const results: ContentBlock[] = [];
      for (const t of toolUses) {
        const out = await runTool(t.toolUse.name ?? '', (t.toolUse.input ?? {}) as Record<string, unknown>, ctx);
        results.push({ toolResult: { toolUseId: t.toolUse.toolUseId, content: [{ json: out as never }] } });
        // If the bot opened a specific laptop, make it the active one for follow-up questions.
        if (t.toolUse.name === 'get_laptop' && !('error' in (out as object))) chat.activeCardId = (out as { id: string }).id;
      }
      convo = [...convo, { role: 'assistant', content: res.content }, { role: 'user', content: results }];
      if (res.text && !/^\s*<thinking>/i.test(res.text)) reply = res.text;
      continue;
    }
    reply = res.text;
    break;
  }

  // The owner was notified but the AI ran out of time before writing the reply.
  if (!reply && handoff) reply = 'Thanks! I have passed your request to our staff. They will contact you here on WhatsApp soon.';
  if (!reply) reply = FALLBACK_REPLY;
  // Nova sometimes writes its reasoning in <thinking> tags. Buyers must never see it.
  reply = reply.replace(/<thinking>[\s\S]*?(<\/thinking>|$)/gi, '').replace(/<\/?response>/gi, '');
  reply = fixLinks(toWhatsappText(reply), base) || FALLBACK_REPLY;

  // Save memory.
  const newSummary = await summaryPromise;
  const at = new Date().toISOString();
  let msgs: ChatMessage[] = [...history, { role: 'user', text: clean, at }, { role: 'assistant', text: reply, at }];
  if (newSummary !== null) {
    chat.summary = newSummary;
    msgs = msgs.slice(-KEEP_MESSAGES);
  } else {
    msgs = msgs.slice(-HARD_CAP_MESSAGES); // summary failed: keep a bit more, retry next time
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
}
