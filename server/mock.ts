// MOCK MODE ONLY (PARAKH_MOCK=1, used by `npm run dev:mock`).
// Fake AI + fake vision so the whole website can be clicked through on a laptop with no AWS.
// Never active on Netlify unless you set PARAKH_MOCK=1 there (don't).
import type { ConverseArgs, ConverseResult } from './ai';
import type { Defect, Frame, Step } from '../shared/types';

export async function mockConverse(args: ConverseArgs): Promise<ConverseResult> {
  await new Promise((r) => setTimeout(r, 400));
  // Photo reading (payments.ts). The "photo" in tests is plain text: "RECEIPT TID 123..." or "LAPTOP Dell Latitude".
  if (args.forceTool === 'report_image') {
    const img = args.messages[0]?.content?.find((b) => 'image' in b && b.image) as { image?: { source?: { bytes?: Uint8Array } } } | undefined;
    const said = Buffer.from(img?.image?.source?.bytes ?? new Uint8Array()).toString('utf8');
    const laptop = said.match(/LAPTOP\s+(\w+)\s*(\w*)/);
    const input = said.startsWith('RECEIPT')
      ? { kind: 'payment_receipt', transaction_id: said.match(/TID\s+(\d+)/)?.[1] ?? '', amount_pkr: 0, brand: '', model: '' }
      : laptop
        ? { kind: 'laptop', transaction_id: '', amount_pkr: 0, brand: laptop[1], model: laptop[2] }
        : { kind: 'other', transaction_id: '', amount_pkr: 0, brand: '', model: '' };
    const content = [{ toolUse: { toolUseId: 'mock-img', name: 'report_image', input } }] as ConverseResult['content'];
    return { content, text: '', stopReason: 'tool_use' };
  }
  let text: string;
  if (args.system.includes('OLX listing')) {
    text =
      'Dell Latitude 7430 for sale (MOCK). Core i7 12th Gen, 32GB RAM, 512GB SSD, 13.9" touch. Battery 73%. Charge cycles: not checked.';
  } else if (args.system.includes('running summary')) {
    text = 'Buyer asked about a laptop (mock summary).';
  } else {
    const last = args.messages[args.messages.length - 1];
    const toolRes = last?.content?.find((b) => 'toolResult' in b && b.toolResult) as { toolResult?: { content?: { json?: unknown }[] } } | undefined;
    const q = last?.content?.map((b) => ('text' in b ? b.text : '')).join(' ') ?? '';
    const m = args.system.match(/"title":"([^"]+)"/);
    const pre = args.system.match(/LAPTOPS IN STOCK THAT FIT THESE NEEDS[^\n]*\n((?:- .*\n?)+)/);
    if (pre && !toolRes) {
      // The website already searched with all the buyer's needs: list those options.
      const opts = pre[1].trim().split('\n').map((l) => l.split(' | ')).map((c) => `${c[1]} (${c[6]})`);
      text = `(MOCK) Options for you: ${opts.join(', ')}. Which one do you like?`;
    } else if (toolRes) {
      // Second round: turn search results into a short options message.
      const data = toolRes.toolResult?.content?.[0]?.json as { results?: { title: string; pricePkr: number }[]; alternatives?: { title: string }[] } | undefined;
      const list = data?.results ?? [];
      text = list.length
        ? `(MOCK) We have: ${list.slice(0, 3).map((r) => `${r.title} (Rs ${r.pricePkr})`).join(', ')}. Which one do you like?`
        : `(MOCK) We don't have that model right now. Would you like the ${data?.alternatives?.[0]?.title ?? 'another laptop'} instead?`;
    } else if (args.tools?.length && /laptop|need|want|budget|lakh|\d+k\b|chahiye|looking/i.test(q) && !m) {
      // Pretend the AI decided to search the inventory.
      const content = [{ toolUse: { toolUseId: 'mock-1', name: 'search_inventory', input: { query: q.replace(/[^a-z0-9 ]/gi, ' ') } } }] as ConverseResult['content'];
      return { content, text: '', stopReason: 'tool_use' };
    } else {
      text = m
        ? `(MOCK) About the ${m[1]}: you asked "${q.slice(0, 60)}". The real answer comes from AWS Bedrock.`
        : '(MOCK) What type of laptop are you looking for? The real answer comes from AWS Bedrock.';
    }
  }
  return { content: [{ text }], text, stopReason: 'end_turn' };
}

const CANNED: Record<Step, Omit<Defect, 'id'>[]> = {
  lid: [
    { type: 'scratch', severity: 'light', box: [180, 220, 420, 300], confidence: 0.82, where: 'near the logo', source: 'ai', removed: false },
    { type: 'scratch', severity: 'light', box: [600, 640, 760, 700], confidence: 0.7, where: 'bottom right', source: 'ai', removed: false },
  ],
  screen: [],
  keyboard: [{ type: 'worn_keys', severity: 'medium', box: [300, 380, 520, 470], confidence: 0.66, where: 'A, S, D keys', source: 'ai', removed: false }],
  bottom: [{ type: 'scratch', severity: 'medium', box: [120, 300, 500, 380], confidence: 0.58, where: 'middle', source: 'ai', removed: false }],
  left: [],
  right: [],
};

const NOTES: Record<Step, string> = {
  lid: '2 light scratches on the lid',
  screen: 'Screen looks clean',
  keyboard: 'Some keys look worn',
  bottom: '1 scratch on the bottom panel',
  left: 'Ports look fine',
  right: 'Ports look fine',
};

/** Pretend to be the vision Lambda: mark the frame done after a short delay. */
export function runMockVision(frame: Frame, save: (f: Frame) => Promise<void>, markReview: () => Promise<void>) {
  setTimeout(async () => {
    const now = new Date().toISOString();
    await save({
      ...frame,
      status: 'done',
      side: frame.step,
      note: NOTES[frame.step],
      defects: CANNED[frame.step].map((d, i) => ({ ...d, id: `d${i + 1}` })),
      error: null,
      analyzedAt: now,
      updatedAt: now,
    });
    await markReview();
  }, 1500);
}
