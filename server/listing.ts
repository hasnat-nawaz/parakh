// One-tap OLX/Facebook listing text (English) from the card facts.
import { converse } from './ai';
import type { CardBundle } from './db';
import { factSheet } from './views';

export async function generateListing(b: CardBundle, base: string): Promise<string> {
  const facts = factSheet(b.card, b.frames, base);
  const res = await converse({
    system:
      'You write short OLX listings (also posted on Facebook Marketplace) for a used-laptop shop in Pakistan. ' +
      'Write the listing in English only. ' +
      'Use ONLY facts in the JSON. Under 80 words. Mention battery health and the condition score out of 10 (never a letter grade). ' +
      'Say "Not checked" honestly for items listed as not checked. No emojis overload (max 2), no markdown headings. ' +
      'End with the card link on its own line.',
    messages: [{ role: 'user', content: [{ text: `Laptop facts JSON:\n${JSON.stringify(facts)}` }] }],
    maxTokens: 500,
    temperature: 0.4,
    timeoutMs: 8500,
  });
  let text = res.text.trim();
  if (!text) throw new Error('AI returned an empty listing');
  if (!text.includes(facts.cardLink)) text += `\n\n${facts.cardLink}`;
  return text.slice(0, 3000);
}
