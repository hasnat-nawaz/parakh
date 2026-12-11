// MOCK MODE ONLY (PARAKH_MOCK=1, used by `npm run dev:mock`).
// Fake AI + fake vision so the whole website can be clicked through on a laptop with no AWS.
// Never active on Netlify unless you set PARAKH_MOCK=1 there (don't).
import type { ConverseArgs, ConverseResult } from './ai';
import type { Defect, Frame, Step } from '../shared/types';

export async function mockConverse(args: ConverseArgs): Promise<ConverseResult> {
  await new Promise((r) => setTimeout(r, 400));
  let text: string;
  if (args.system.includes('OLX listing')) {
    text =
      'Dell Latitude 7430 for sale (MOCK). Core i7 12th Gen, 32GB RAM, 512GB SSD, 13.9" touch. Battery 73%. Charge cycles: not checked.\n\n' +
      'Dell Latitude 7430 bikau hai (MOCK). i7 12th Gen, 32GB RAM, 512GB SSD, touch screen. Battery 73%.';
  } else if (args.system.includes('running summary')) {
    text = 'Buyer asked about a laptop (mock summary).';
  } else {
    const last = args.messages[args.messages.length - 1];
    const q = last?.content?.map((b) => ('text' in b ? b.text : '')).join(' ') ?? '';
    const m = args.system.match(/"title":"([^"]+)"/);
    text = m
      ? `(MOCK bot) ${m[1]} ke baare mein: aap ne poocha "${q.slice(0, 60)}". Asal jawab AWS Bedrock se aayega.`
      : '(MOCK bot) Card ka QR scan karein ya card number bhejein (jaise PK-7F3K2).';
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
