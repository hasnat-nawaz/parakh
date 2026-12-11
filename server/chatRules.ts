// Fixed rules for the WhatsApp bot. These run in code, BEFORE and AFTER the AI, so the
// important behaviour never depends on the AI "remembering" an instruction:
//   - language: English by default, Roman Urdu only after 2 Roman Urdu messages in a row
//   - first "hi" gets a fixed welcome
//   - "talk to the owner/staff" gets a fixed reply and an owner alert (no AI involved)
//   - photos / voice notes get a fixed "text only" reply
//   - "link / website / pictures / see it" always gets the real card link
//   - which laptop the buyer means ("the lenovo", "7490") is worked out from the inventory
import type { CardBundle } from './db';
import { deviceTitle } from '../shared/format';
import { CARD_ID_IN_TEXT_RE } from '../shared/types';

export type Lang = 'en' | 'roman' | 'urdu';

// Small, common function words. Words that are also normal English ("to", "main") are left out.
const ROMAN_WORDS = new Set(
  `hai hain hy ha kya kia ky ka ki ke ko se mein mai mujhe mujhy muje mjhe chahiye chahye chaiye chahiay chaheye kitna kitni kitne kitnay
  wala wali walay wale bhej bhejo bhejain bhejen bhejdo bhejdein bhejein dain dein dijiye dijye dijiay tou tu acha accha achha achay theek thik
  kaun kon konsa kaunsa konsi kaunsi kahan kahaan kab kyun kyu bhai yeh ye woh wo raha rahi rahe sakta sakti sakte skta skti batao bataen bataein
  dikhao dikha dikhaen dikhayen tak liye liay lye sasta sasti saste mehnga mehngi qeemat keemat paise paisay hazar bilkul shukriya jee ji haan han
  nahi nhi nai nahin aur bhi abhi aaj apka aapka apki aapki ap aap mera meri mere humein hamain karna karni karo krna krni krdo kardo chalega chalay
  milega milegi hogi hoga gaya gayi gya gyi lena leni lene dena khareedna khareed achi achay hal kaisa kaisi kesa kesi wali bta btao`.split(/\s+/),
);
const ENGLISH_WORDS = new Set(
  `the is are am was were can could would will you your i me my we what which how do does did have has need want please there any for of
  to with and this that it in on at an show send give tell looking buy price cost much many about more other some see thanks thank yes no`.split(/\s+/),
);

/** What language is this one message in? null = can't tell (e.g. "ok", "7490", "hello"). */
export function detectLang(text: string): Lang | null {
  if (/[؀-ۿ]/.test(text)) return 'urdu';
  const words = text.toLowerCase().match(/[a-z]+/g) ?? [];
  let r = 0;
  let e = 0;
  for (const w of words) {
    if (ROMAN_WORDS.has(w)) r++;
    else if (ENGLISH_WORDS.has(w)) e++;
  }
  if (r >= 2 && r > e) return 'roman';
  if (e >= 2 && e > r) return 'en';
  if (e >= 1 && r === 0 && words.length >= 3) return 'en';
  return null;
}

/**
 * The language to reply in. English by default. Switch to Roman Urdu only after the buyer
 * writes 2 Roman Urdu messages in a row; switch back as soon as they write English.
 */
export function nextLang(state: { lang?: Lang | null; romanStreak?: number }, text: string): { lang: Lang; romanStreak: number } {
  const current: Lang = state.lang ?? 'en';
  const streak = state.romanStreak ?? 0;
  const l = detectLang(text);
  if (l === 'urdu') return { lang: 'urdu', romanStreak: 0 };
  if (l === 'en') return { lang: 'en', romanStreak: 0 };
  if (l === 'roman') {
    const s = streak + 1;
    return { lang: s >= 2 || current === 'roman' ? 'roman' : current, romanStreak: s };
  }
  return { lang: current, romanStreak: streak };
}

export const LANG_NAME: Record<Lang, string> = {
  en: 'English',
  roman: 'Roman Urdu (Urdu written in English letters, like "Ji, yeh laptop available hai")',
  urdu: 'Urdu (Urdu script)',
};

const GREETINGS = new Set([
  'hi', 'hii', 'hiii', 'hello', 'helo', 'hlo', 'hey', 'heyy', 'salam', 'salaam', 'slam', 'aoa', 'asalam o alaikum', 'assalam o alaikum',
  'assalamualaikum', 'asalamualaikum', 'assalam alaikum', 'asalam alaikum', 'assalamu alaikum', 'salam alaikum', 'good morning',
  'good afternoon', 'good evening', 'hello there', 'hi there', 'hey there', 'yo',
]);

/** True for a message that is ONLY a greeting ("Hi!", "Assalam o alaikum 👋"). */
export function isGreetingOnly(text: string): boolean {
  const t = text.toLowerCase().replace(/[^a-z\s]/g, ' ').replace(/\s+/g, ' ').trim();
  return !!t && GREETINGS.has(t);
}

/** The buyer wants a person: owner, staff, manager, a call... */
export function wantsOwner(text: string): boolean {
  return /\b(owner|malik|maalik|staff|manager|shopkeeper|dukandar|dukaandar|human|insaan|representative|salesman|sales person|real person|actual person)\b|\b(talk|speak|chat) (to|with) (someone|somebody|a person|you guys|the shop|the team)\b|\bcall me\b|\b(contact|phone|mobile|whatsapp) (number|no)\b|\bbaat (karni|karwa|krni|krwa|karna|krna|kar sakta|kar sakti|karwain|karwaen)\b|\bkisi se baat\b/i.test(
    text,
  );
}

/** The buyer wants to look at a laptop: link, website, card, pictures, "can I see it". */
export function wantsLink(text: string, aboutSpecificLaptop: boolean): boolean {
  if (/\b(link|links|url|website|web site|site|webpage|page|card|pic|pics|picture|pictures|photo|photos|image|images|tasveer|tasveerain|tasweer|tasweeren|video)\b/i.test(text)) {
    return true;
  }
  // "can I see it", "dikhao", "show me this one" only count when a laptop is clear.
  return aboutSpecificLaptop && /\b(see|look|show|view|dekh|dekhna|dekhni|dekha|dekhain|dikhao|dikha|dikhaen|dikhayen)\b/i.test(text);
}

/** Does the message point at "this one" without naming it? */
export function refersToCurrent(text: string): boolean {
  return /\b(it|this|that|this one|that one|iska|iski|iske|isko|is ka|is ki|yeh|ye|wo|woh|usko|uska|uski)\b/i.test(text);
}

const NAME_STOP = new Set(['gen', 'the', 'laptop', 'unknown']);

/**
 * Which listed laptop(s) does the message mean? Uses card ids, model numbers ("7490", "t480",
 * "840") and names ("lenovo", "thinkpad"). Prefers laptops the bot already showed.
 */
export function resolveLaptops(text: string, listed: CardBundle[], shownIds: string[]): string[] {
  const t = ` ${text.toLowerCase().replace(/[^a-z0-9\s]/g, ' ')} `;
  const id = text.match(CARD_ID_IN_TEXT_RE)?.[0]?.toUpperCase();
  if (id && listed.some((b) => b.card.id === id)) return [id];

  const has = (w: string) => t.includes(` ${w} `);
  const scored = listed.map((b) => {
    const words = deviceTitle(b.card.device).toLowerCase().split(/[\s\-/]+/).filter(Boolean);
    const modelTokens = words.filter((w) => /\d/.test(w) && (/^\d{3,}$/.test(w) || (/[a-z]/.test(w) && w.length >= 2)));
    const nameWords = words.filter((w) => /^[a-z]{3,}$/.test(w) && !NAME_STOP.has(w));
    const modelHits = modelTokens.filter(has).length;
    const nameHits = nameWords.filter(has).length;
    return { id: b.card.id, modelHits, nameHits };
  });

  const byModel = scored.filter((s) => s.modelHits > 0);
  if (byModel.length) {
    const best = Math.max(...byModel.map((s) => s.modelHits * 10 + s.nameHits));
    return byModel.filter((s) => s.modelHits * 10 + s.nameHits === best).slice(0, 3).map((s) => s.id);
  }
  const byName = scored.filter((s) => s.nameHits > 0);
  if (!byName.length) return [];
  const best = Math.max(...byName.map((s) => s.nameHits));
  const top = byName.filter((s) => s.nameHits === best).map((s) => s.id);
  const shownTop = top.filter((x) => shownIds.includes(x));
  return (shownTop.length ? shownTop : top).slice(0, 3);
}

// ---------- fixed replies ----------
export function welcomeReply(lang: Lang, shop: string): string {
  if (lang === 'roman') return `Assalam o alaikum! 👋 ${shop} mein khush aamdeed. Aap kis type ka laptop dhoond rahe hain?`;
  if (lang === 'urdu') return `السلام علیکم! 👋 ${shop} میں خوش آمدید۔ آپ کس قسم کا لیپ ٹاپ ڈھونڈ رہے ہیں؟`;
  return `Hello! 👋 Welcome to ${shop}. What type of laptop are you looking for?`;
}

export function staffReply(lang: Lang): string {
  if (lang === 'roman') return 'Aap ki query staff tak pohncha di gayi hai. Koi jald aap se rabta karega.';
  if (lang === 'urdu') return 'آپ کی درخواست اسٹاف تک پہنچا دی گئی ہے۔ جلد کوئی آپ سے رابطہ کرے گا۔';
  return 'Your query has been passed to the staff. Someone will contact you shortly.';
}

export function mediaReply(lang: Lang): string {
  if (lang === 'roman') return 'Maazrat, main abhi sirf text messages parh sakta hoon. Apna sawal likh kar bhej dein.';
  if (lang === 'urdu') return 'معذرت، میں ابھی صرف ٹیکسٹ پیغامات پڑھ سکتا ہوں۔ براہ کرم اپنا سوال لکھ کر بھیجیں۔';
  return 'Sorry, I can only read text messages at the moment. Please type your question.';
}

export function catalogLine(lang: Lang, base: string): string {
  if (lang === 'roman') return `Hamare saare laptops yahan dekhein: ${base}`;
  if (lang === 'urdu') return `ہمارے تمام لیپ ٹاپ یہاں دیکھیں: ${base}`;
  return `You can see all our laptops here: ${base}`;
}

export function cardLine(lang: Lang, title: string, link: string): string {
  if (lang === 'roman') return `${title} ki photos aur poori report: ${link}`;
  if (lang === 'urdu') return `${title} کی تصاویر اور مکمل رپورٹ: ${link}`;
  return `Photos and full report for the ${title}: ${link}`;
}

// ---------- buyer needs (budget, use, brand), remembered for the whole chat ----------

/** "130k", "1.3 lakh", "1 lakh 30", "Rs 130,000", "budget 130" -> 130000. Biggest amount wins (ranges). */
export function parseBudget(text: string): number | null {
  const t = text.toLowerCase().replace(/(\d),(\d{3})/g, '$1$2');
  const found: number[] = [];
  for (const m of t.matchAll(/(\d+(?:\.\d+)?)\s*(?:lakh|lac|lacs|lakhs|lk)\b(?:\s*(\d{1,2})\s*(?:k|hazar|hazaar|thousand)?\b)?/g)) {
    found.push(Math.round(Number(m[1]) * 100000 + (m[2] ? Number(m[2]) * 1000 : 0)));
  }
  for (const m of t.matchAll(/(\d+(?:\.\d+)?)\s*(?:k|hazar|hazaar|thousand)\b/g)) found.push(Math.round(Number(m[1]) * 1000));
  for (const m of t.matchAll(/(?:rs\.?|pkr|rupees?)?\s*\b(\d{5,7})\b/g)) found.push(Number(m[1]));
  if (!found.length && /\b(budget|under|upto|up to|tak|within|max|around|range)\b/.test(t)) {
    for (const m of t.matchAll(/\b(\d{2,3})\b/g)) found.push(Number(m[1]) * 1000);
  }
  const ok = found.filter((n) => n >= 10_000 && n <= 3_000_000);
  return ok.length ? Math.max(...ok) : null;
}

const USE_WORDS: [string, RegExp][] = [
  ['university / studies', /\b(uni|university|universities|college|student|students|studies|study|assignments?|parhai|padhai|school|semester|fyp)\b/i],
  ['programming', /\b(programming|coding|code|developer|development|software|android studio|python|java)\b/i],
  ['gaming', /\b(gaming|games?|gamer|pubg|valorant|gta)\b/i],
  ['design / video editing', /\b(design|designing|graphic|graphics|photoshop|illustrator|editing|video|premiere|after effects|autocad|3d|rendering|blender)\b/i],
  ['office work', /\b(office|business|excel|word|emails?|browsing|zoom|meetings?)\b/i],
];
const BRAND_WORDS = ['dell', 'hp', 'lenovo', 'apple', 'macbook', 'asus', 'acer', 'msi', 'microsoft', 'surface', 'thinkpad', 'samsung', 'huawei'];

export function parseUses(text: string): string[] {
  return USE_WORDS.filter(([, re]) => re.test(text)).map(([name]) => name);
}

/** Merge what this message says into what we already know. Returns the new prefs and whether anything changed. */
export function mergePrefs(
  old: { budgetPkr?: number | null; uses?: string[]; brand?: string | null; minRamGb?: number | null } | undefined,
  text: string,
): { prefs: { budgetPkr: number | null; uses: string[]; brand: string | null; minRamGb: number | null }; changed: boolean } {
  const prev = { budgetPkr: old?.budgetPkr ?? null, uses: old?.uses ?? [], brand: old?.brand ?? null, minRamGb: old?.minRamGb ?? null };
  const budget = parseBudget(text);
  const uses = parseUses(text);
  const lower = text.toLowerCase();
  const brand = BRAND_WORDS.find((b) => new RegExp(`\\b${b}\\b`).test(lower)) ?? null;
  const ram = lower.match(/\b(8|12|16|24|32|64)\s*gb\b/);
  const next = {
    budgetPkr: budget ?? prev.budgetPkr,
    uses: [...new Set([...uses, ...prev.uses])].slice(0, 3),
    brand: /\b(any brand|koi bhi|kisi bhi|doesn'?t matter|no preference)\b/.test(lower) ? null : (brand ?? prev.brand),
    minRamGb: ram ? Number(ram[1]) : prev.minRamGb,
  };
  return { prefs: next, changed: JSON.stringify(next) !== JSON.stringify(prev) };
}

/** Is the buyer asking for laptop options (not about one specific laptop)? */
export function wantsOptions(text: string): boolean {
  return /\b(option|options|suggest|recommend|show|which|any|other|others|more|else|alternatives?|kuch|aur|dusra|doosra|koi|budget|under|upto|tak|range|need|want|looking|chahiye|chahye|laptops?|best|better)\b/i.test(text);
}

export function prefsLine(p: { budgetPkr?: number | null; uses?: string[]; brand?: string | null; minRamGb?: number | null } | undefined): string {
  if (!p) return '';
  const parts = [
    p.budgetPkr ? `budget up to Rs ${p.budgetPkr.toLocaleString('en-PK')}` : '',
    p.uses?.length ? `use: ${p.uses.join(', ')}` : '',
    p.brand ? `brand: ${p.brand}` : '',
    p.minRamGb ? `at least ${p.minRamGb}GB RAM` : '',
  ].filter(Boolean);
  return parts.join('; ');
}

/** Used when the AI is too slow: list the options the website already found. */
export function optionsReply(lang: Lang, items: { title: string; pricePkr: number | null; link: string }[]): string {
  const lines = items.map((x) => `• ${x.title}${x.pricePkr ? ` - Rs ${x.pricePkr.toLocaleString('en-PK')}` : ''}\n  ${x.link}`).join('\n');
  if (lang === 'roman') return `Aap ke liye ye options hain:\n${lines}\n\nIn mein se kaunsa pasand aaya?`;
  if (lang === 'urdu') return `آپ کے لیے یہ آپشنز ہیں:\n${lines}\n\nان میں سے کون سا پسند آیا؟`;
  return `Here are some options for you:\n${lines}\n\nWhich one do you like?`;
}
