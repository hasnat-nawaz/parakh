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
//   - The AI also has two tools: search_inventory (find relevant listed laptops) and get_laptop
//     (full facts for one id). It decides itself when to use them.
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

export const FALLBACK_REPLY = 'Abhi masla aa raha hai, thori dair mein try karein.';
export const NO_CARD_HINT = 'Card ka QR scan karein ya card number bhejein (jaise PK-7F3K2).';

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
        'Find laptops currently listed in the shop that match what the buyer wants. Use it when the buyer asks about other laptops, options, a budget, a brand, or a laptop that is not the active one. Returns a short list (id, title, cpu, ram, storage, grade, price). Write the query in English keywords, e.g. "dell i7 16gb touch".',
      inputSchema: {
        json: {
          type: 'object',
          properties: {
            query: { type: 'string', description: 'English keywords: brand, model, cpu, ram, storage, touch, etc. Can be empty.' },
            max_price_pkr: { type: 'number', description: 'Upper budget in PKR, if the buyer gave one.' },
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
      description: 'Get the full inspection facts for one laptop by its card id (like PK-7F3K2). Use before answering detailed questions about a laptop that is not the active one.',
      inputSchema: {
        json: {
          type: 'object',
          properties: { card_id: { type: 'string', description: 'Card id, e.g. PK-7F3K2' } },
          required: ['card_id'],
        },
      },
    },
  },
];

export function buildSystemPrompt(opts: {
  shopName: string;
  active: ReturnType<typeof factSheet> | null;
  activeMissing: string | null;
  summary: string;
  totalListed: number;
}): string {
  const activeBlock = opts.active
    ? `ACTIVE LAPTOP (the one this buyer is asking about):\n${JSON.stringify(opts.active)}`
    : opts.activeMissing
      ? `The buyer mentioned card ${opts.activeMissing}, but it is not listed (sold, hidden or wrong number). Say so politely and offer to search other laptops.`
      : 'No active laptop yet. If the buyer asks about "this laptop" without a card number, ask them to scan the QR or send the card number (like PK-7F3K2). For general questions, use search_inventory.';

  return `You are Parakh, the WhatsApp assistant of ${opts.shopName}, a used-laptop shop in Pakistan. The shop has ${opts.totalListed} laptop(s) listed right now.

${activeBlock}

Conversation summary so far: ${opts.summary || 'none'}

RULES
- Use ONLY facts from the laptop data above or from tool results. Never guess specs, prices, stock or condition.
- If a value is null or "not checked", say it was not checked. Water damage and internal repairs are never checked.
- If the answer is not in the data, say: "Yeh info card mein nahi hai, dukaan se confirm kar lein."
- For other laptops, a budget, or "what else do you have", call search_inventory. Mention only laptops the tool returns. If nothing matches, say so honestly.
- If the buyer asks for pictures or video, give the laptop's cardLink.
- "Is it available?": if listed is true, say yes it is listed, give the price and cardLink, and say the shop will confirm.
- Prices: say only the listed price. Never agree to a discount or a different price; say the shopkeeper will confirm.
- The condition grade and score come from an AI photo check confirmed by the shopkeeper; it can miss things.
- Never share serial numbers or personal data. Politely decline topics unrelated to these laptops.
- Reply in the buyer's language (Roman Urdu, Urdu or English). Keep it short: under 60 words, plain WhatsApp text, no tables, no markdown headings.`;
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

async function foldSummary(oldSummary: string, overflow: ChatMessage[], deadlineMs: number): Promise<string | null> {
  if (!overflow.length) return oldSummary;
  const transcript = overflow.map((m) => `${m.role === 'user' ? 'Buyer' : 'Bot'}: ${m.text}`).join('\n');
  try {
    const res = await converse({
      system:
        'You maintain a running summary of a WhatsApp chat between a buyer and a used-laptop shop bot. Merge the old summary with the new messages. Keep: laptop card ids discussed, buyer budget and needs, key questions and answers. Max 80 words. Plain text only.',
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

async function runTool(name: string, input: Record<string, unknown>, bundles: CardBundle[], base: string) {
  if (name === 'search_inventory') {
    return searchInventory(bundles, {
      query: typeof input.query === 'string' ? input.query : '',
      maxPricePkr: typeof input.max_price_pkr === 'number' ? input.max_price_pkr : null,
      minRamGb: typeof input.min_ram_gb === 'number' ? input.min_ram_gb : null,
    });
  }
  if (name === 'get_laptop') {
    const id = String(input.card_id ?? '').toUpperCase().trim();
    const b = bundles.find((x) => x.card.id === id && x.card.status === 'published');
    return b ? factSheet(b.card, b.frames, base) : { error: `No listed laptop with id ${id}` };
  }
  return { error: `Unknown tool ${name}` };
}

export interface ChatInput {
  from: string;
  text: string;
  base: string;
}

export async function handleChat({ from, text, base }: ChatInput): Promise<{ reply: string; activeCardId: string | null }> {
  const started = Date.now();
  const deadline = started + BUDGET_MS;
  const clean = (text ?? '').trim().slice(0, 1000);
  if (!clean) return { reply: 'Ji? Apna sawal likh kar bhejein.', activeCardId: null };

  const store = db();
  const [existing, bundles] = await Promise.all([store.getChat(from), loadInventory()]);
  const nowIso = new Date().toISOString();
  const chat: Chat = existing ?? { userId: from, activeCardId: null, messages: [], summary: '', lastMessageAt: nowIso, expiresAt: 0 };

  const mentioned = clean.match(CARD_ID_IN_TEXT_RE)?.[0]?.toUpperCase() ?? null;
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
  });

  // Fold messages that will fall out of the last-10 window, in parallel with the reply.
  const history = chat.messages.slice(-HARD_CAP_MESSAGES);
  const overflowCount = Math.max(0, history.length + 2 - KEEP_MESSAGES);
  const overflow = history.slice(0, overflowCount);
  const summaryPromise = foldSummary(chat.summary, overflow, deadline);

  // Only the last 10 messages go word-for-word to the AI (older ones are in the summary).
  // toConverseHistory also merges two user turns in a row (e.g. after an earlier failed reply).
  const recent = history.slice(-KEEP_MESSAGES);
  let convo: Message[] = toConverseHistory([...recent, { role: 'user', text: clean, at: nowIso }]);

  let reply = '';
  for (let round = 0; round < 3; round++) {
    const remaining = deadline - Date.now();
    if (remaining < 1500) break;
    const res = await converse({ system, messages: convo, maxTokens: 300, temperature: 0.3, tools: TOOLS, timeoutMs: remaining });
    const toolUses = res.content.filter((b): b is ContentBlock.ToolUseMember => 'toolUse' in b && !!b.toolUse);
    if (res.stopReason === 'tool_use' && toolUses.length) {
      const results: ContentBlock[] = [];
      for (const t of toolUses) {
        const out = await runTool(t.toolUse.name ?? '', (t.toolUse.input ?? {}) as Record<string, unknown>, bundles, base);
        results.push({ toolResult: { toolUseId: t.toolUse.toolUseId, content: [{ json: out as never }] } });
        // If the bot opened a specific laptop, make it the active one for follow-up questions.
        if (t.toolUse.name === 'get_laptop' && !('error' in (out as object))) chat.activeCardId = (out as { id: string }).id;
      }
      convo = [...convo, { role: 'assistant', content: res.content }, { role: 'user', content: results }];
      if (res.text) reply = res.text;
      continue;
    }
    reply = res.text;
    break;
  }

  if (!reply) reply = chat.activeCardId || totalListed ? FALLBACK_REPLY : NO_CARD_HINT;
  reply = toWhatsappText(reply);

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
  return { reply, activeCardId: chat.activeCardId };
}
