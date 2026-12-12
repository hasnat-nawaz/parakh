// Buying through the bot: fixed rules and fixed replies (no AI), so price, payment details and
// payment confirmations can never be changed by a buyer's message or an AI mistake.
import { formatPkr } from '../shared/format';
import type { Lang } from './chatRules';
import { cfg } from './config';

/** The buyer's purchase in progress (kept in the chat memory). */
export interface PayState {
  cardId: string;
  amountPkr: number;
  startedAt: string;
  /** Transaction ID the buyer gave that has no matching SMS yet (checked again after 60 s). */
  pendingTid: string | null;
  pendingAt: string | null;
}

export const RECHECK_MS = 60_000;

export function paymentsOn(): boolean {
  return cfg().easypaisaNumber.length >= 10;
}

const PRONOUN_BUY_RE = /\b(buy|purchase|order|take|book|reserve|get)\s+(it|this|that|this one|that one|the same one)\b/i;
const PLAIN_BUY_RE =
  /\b(i('?d| would) like to (buy|purchase|order)|i want to (buy|purchase|order)|i wanna buy|i('?ll| will) take it|i('?m| am) (buying|taking) it|place (an |the |my )?order|how (do|can) i (pay|buy|order|purchase)|ready to (buy|pay)|proceed with (the )?(order|purchase|payment)|confirm (the |my )?(order|purchase))\b/i;
const ROMAN_BUY_RE =
  /\b(lena hai|leni hai|lena he|le lunga|le lungi|le leta|le lun|khareed(na|ni|ne|ta)?|kharid(na|ni|ne|ta)?|order kar(na|do|en|dein|wa do)?|ye chahiye|yeh chahiye|ye wala chahiye|pay kaise|payment kaise|paise kahan)\b/i;
// "I want to buy a laptop under 80k" is shopping, not buying a specific laptop.
const STILL_SHOPPING_RE = /\b(a laptop|any laptop|laptops|under|budget|range|lakh|\d+\s?k\b|ram|gb|i[3579]\b|ryzen|for (university|gaming|office|coding|programming|study))\b/i;

/** Buyer says they want to buy the laptop being discussed. */
export function wantsToBuy(text: string, namedThisMessage: boolean): boolean {
  if (PRONOUN_BUY_RE.test(text) || ROMAN_BUY_RE.test(text)) return true;
  return PLAIN_BUY_RE.test(text) && (namedThisMessage || !STILL_SHOPPING_RE.test(text));
}

const DISCOUNT_RE =
  /\b(discount|discounts|kam kar|kam karo|kam kardo|kam ho|kuch kam|thora kam|thoda kam|price kam|rate kam|last price|final price|best price|lowest price|less price|reduce|negotiat\w*|concession|bargain|too (expensive|costly|high|much)|(so|very|bit) expensive|mehnga|mehenga|mehanga|(can|could) you do\b)\b/i;

export function asksDiscount(text: string): boolean {
  return DISCOUNT_RE.test(text);
}

function easypaisaLine(): string {
  const c = cfg();
  const num = c.easypaisaNumber.replace(/^92/, '0');
  return c.easypaisaName ? `${num} (${c.easypaisaName})` : num;
}

export function buyReply(lang: Lang, title: string, pricePkr: number, link: string): string {
  const price = formatPkr(pricePkr);
  if (lang === 'roman' || lang === 'urdu') {
    return (
      `Zabardast! ${title} ki price ${price} hai (fixed price).\n` +
      `Card dekh kar confirm kar lein: ${link}\n\n` +
      `Payment: ${price} Easypaisa par bhejein: ${easypaisaLine()}\n` +
      `Phir yahan *detailed receipt* ka screenshot bhejein (jis mein Transaction ID likhi ho, simple wala nahi), ya sirf Transaction ID type kar dein. Hum foran confirm kar denge.`
    );
  }
  return (
    `Great choice! The ${title} is ${price} (fixed price).\n` +
    `Please check the card to confirm: ${link}\n\n` +
    `To pay, send ${price} by Easypaisa to: ${easypaisaLine()}\n` +
    `Then send the screenshot of the *detailed receipt* here (the one that shows the Transaction ID, not the simple one), or just type the Transaction ID. We'll confirm it right away.`
  );
}

export function noDiscountReply(lang: Lang, title: string | null, pricePkr: number | null): string {
  const price = pricePkr ? formatPkr(pricePkr) : null;
  if (lang === 'roman' || lang === 'urdu') {
    return `Maazrat, abhi koi discount available nahi hai.${price ? ` ${title ?? 'Is laptop'} ki fixed price ${price} hai.` : ''} Agar aap lena chahte hain to bata dein, main payment ka tareeqa bhej deta hoon.`;
  }
  return `Sorry, there are no discounts available right now.${price ? ` The ${title ?? 'laptop'} is ${price}, fixed price.` : ''} If you'd like to go ahead, just say so and I'll send the payment details.`;
}

export function waitReply(lang: Lang): string {
  if (lang === 'roman' || lang === 'urdu') {
    return 'Shukriya! Payment abhi humare system mein nazar nahi aayi. Kabhi kabhi is mein thora waqt lagta hai. Please 60 second intezar karein, main dobara check kar ke aap ko batata hoon.';
  }
  return "Thanks! I can't see this payment in our system yet. Transfers sometimes take a little time to come through. Please wait about 60 seconds, I'll check again and let you know.";
}

export function confirmedReply(lang: Lang, title: string, amountPkr: number, tid: string): string {
  const amount = formatPkr(amountPkr);
  if (lang === 'roman' || lang === 'urdu') {
    return (
      `✅ Payment confirm ho gayi: ${amount} mil gaye (Transaction ID ${tid}).\n` +
      `Aap ka order place ho gaya hai: ${title}. TCS se jaldi dispatch kar diya jayega.\n` +
      `Humari team ka koi member thori der mein aap se rabta karega taake delivery ka address confirm ho jaye. Shukriya!`
    );
  }
  return (
    `✅ Payment confirmed: ${amount} received (Transaction ID ${tid}).\n` +
    `Your order for the ${title} has been placed and will be dispatched by TCS as soon as possible.\n` +
    `A member of our staff will contact you shortly to confirm your delivery address. Thank you!`
  );
}

export function problemReply(lang: Lang): string {
  if (lang === 'roman' || lang === 'urdu') {
    return 'Maazrat, hum is transaction ko confirm nahi kar sake. Aap ka case humare staff ko bhej diya gaya hai, woh jald az jald aap se rabta karenge.';
  }
  return "Sorry, we couldn't confirm this transaction. Your case has been forwarded to our staff and they will contact you as soon as possible.";
}

export function detailedReceiptReply(lang: Lang): string {
  if (lang === 'roman' || lang === 'urdu') {
    return 'Is screenshot mein Transaction ID nazar nahi aa rahi. Please Easypaisa ki *detailed receipt* ka screenshot bhejein (jis mein Transaction ID ho), ya Transaction ID type kar dein.';
  }
  return "I can't see a Transaction ID in this screenshot. Please send the *detailed receipt* from Easypaisa (the one that shows the Transaction ID), or type the Transaction ID here.";
}

export function whichLaptopReply(lang: Lang): string {
  if (lang === 'roman' || lang === 'urdu') {
    return 'Shukriya! Yeh payment kis laptop ke liye hai? Laptop ka naam ya card link bhej dein.';
  }
  return 'Thanks! Which laptop is this payment for? Please send the laptop name or its card link.';
}
