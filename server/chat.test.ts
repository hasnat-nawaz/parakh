// WhatsApp bot rules + a full conversation replayed in MOCK mode (no AWS).
// The fixed rules (language, greeting, links, staff, photos) must hold no matter what the AI says.
import { beforeAll, describe, expect, it } from 'vitest';

process.env.PARAKH_MOCK = '1';
process.env.BOT_KEY = 'test-bot';
process.env.PUBLIC_SITE_URL = 'https://parakh-demo.netlify.app';

const { handle } = await import('./router');
const { db } = await import('./db');
const { deviceTitle } = await import('../shared/format');
const rules = await import('./chatRules');

const BASE = 'https://parakh-demo.netlify.app';
const ADMIN = Buffer.from('admin:admin123').toString('base64');
const call = async (method: string, path: string, body?: unknown, headers: Record<string, string> = {}) => {
  const res = await handle(
    new Request(`http://localhost${path}`, {
      method,
      headers: { 'content-type': 'application/json', ...headers },
      body: body === undefined ? undefined : JSON.stringify(body),
    }),
  );
  const text = await res.text();
  return { status: res.status, body: text ? JSON.parse(text) : null };
};
const admin = { 'x-admin-auth': ADMIN };
const say = async (from: string, text: string, media?: string) =>
  (await call('POST', '/api/chat', { from, text, media: media ?? null }, { 'x-bot-key': 'test-bot' })).body as {
    reply: string;
    activeCardId: string | null;
    handoff: { reason: string; summary: string; cardId: string | null } | null;
  };

describe('chat rules', () => {
  it('detects language', () => {
    expect(rules.detectLang('7490 ka link bhej dain')).toBe('roman');
    expect(rules.detectLang('kya ye available hai')).toBe('roman');
    expect(rules.detectLang('is there any other laptop i can see in the budget')).toBe('en');
    expect(rules.detectLang('hello')).toBeNull();
    expect(rules.detectLang('link tou do')).toBeNull();
    expect(rules.detectLang('کیا یہ دستیاب ہے')).toBe('urdu');
  });

  it('English by default, Roman Urdu only after 2 Roman Urdu messages in a row', () => {
    let s: { lang: 'en' | 'roman' | 'urdu'; romanStreak: number } = { lang: 'en', romanStreak: 0 };
    s = rules.nextLang(s, 'hello');
    expect(s.lang).toBe('en');
    s = rules.nextLang(s, 'kya ye available hai');
    expect(s.lang).toBe('en'); // only 1 so far
    s = rules.nextLang(s, 'ok');
    expect(s.lang).toBe('en');
    s = rules.nextLang(s, 'iski battery kitni hai');
    expect(s.lang).toBe('roman'); // 2nd one
    s = rules.nextLang(s, 'what is the price of this laptop');
    expect(s.lang).toBe('en'); // back to English as soon as they write English
  });

  it('greetings, owner, link intents', () => {
    expect(rules.isGreetingOnly('Hi!')).toBe(true);
    expect(rules.isGreetingOnly('Assalam o alaikum 👋')).toBe(true);
    expect(rules.isGreetingOnly('hi I need a laptop')).toBe(false);
    for (const t of ['can I talk to the owner', 'owner se baat karni hai', 'I want to speak to the staff', 'mujhe malik se baat karni hai', 'call me please'])
      expect(rules.wantsOwner(t), t).toBe(true);
    for (const t of ['what is the battery health', 'is it available', 'show me laptops under 1 lakh']) expect(rules.wantsOwner(t), t).toBe(false);
    for (const t of ['link tou do', 'send me the website', 'can I see pictures', 'photos bhejo', 'can i have the card'])
      expect(rules.wantsLink(t, false), t).toBe(true);
    expect(rules.wantsLink('can I see it', true)).toBe(true);
    expect(rules.wantsLink('show me laptops under 1 lakh', false)).toBe(false);
  });
});

describe('buyer needs are remembered and combined', () => {
  it('reads budgets and uses', () => {
    expect(rules.parseBudget('my budget is 130k')).toBe(130000);
    expect(rules.parseBudget('1.3 lakh tak')).toBe(130000);
    expect(rules.parseBudget('1 lakh 30 hazar')).toBe(130000);
    expect(rules.parseBudget('Rs 130,000')).toBe(130000);
    expect(rules.parseBudget('budget 130')).toBe(130000);
    expect(rules.parseBudget('between 60k and 90k')).toBe(90000);
    expect(rules.parseBudget('dell 7490 16gb')).toBeNull();
    expect(rules.parseUses('I need it for my university and some coding')).toEqual(['university / studies', 'programming']);
  });
  it('keeps earlier needs when a new one is added', () => {
    let p = rules.mergePrefs(undefined, 'I want a laptop for university').prefs;
    p = rules.mergePrefs(p, 'my budget is 130k').prefs;
    expect(p).toMatchObject({ budgetPkr: 130000, uses: ['university / studies'] });
    expect(rules.mergePrefs(p, 'ok show me').changed).toBe(false);
  });
  it('130k + university: shows the range, including the expensive one (mock)', async () => {
    await call('POST', '/api/admin/seed', {}, admin);
    const u = 'wa_budget_buyer';
    await say(u, 'hello');
    await say(u, 'I want a laptop for my university');
    const r = await say(u, 'my budget is 130k');
    expect(r.reply).toMatch(/ThinkPad X1 Carbon Gen 7 \(Rs 115,000\)/); // the best one near the budget
    expect(r.reply).toMatch(/Rs 6\d,\d{3}/); // and a cheaper option
    expect(r.reply).not.toMatch(/Precision 5530/); // 145k is over budget
    expect(r.reply).not.toMatch(/L490/); // weak i3, not good for university
    await call('DELETE', '/api/admin/seed', undefined, admin);
  });
});

describe('a real conversation (the one from the screenshot)', () => {
  const ids: Record<string, string> = {};
  const u = 'wa_screenshot_buyer';

  beforeAll(async () => {
    expect((await call('POST', '/api/admin/seed', {}, admin)).status).toBe(200);
    for (const b of await db().listBundles()) ids[deviceTitle(b.card.device)] = b.card.id;
  });

  it('works step by step', async () => {
    // Seed = the website's 4 sample laptops (see CHANGES.md): Dell Latitude 7420 and Lenovo ThinkPad T14 play the 7490 / T480 roles.
    const t7490 = ids['Dell Latitude 7420'];
    const tT480 = ids['Lenovo ThinkPad T14'];
    const tL490 = tT480;

    // 1. Hello -> fixed English welcome, asks what type of laptop.
    let r = await say(u, 'hello');
    expect(r.reply).toBe('Hello! 👋 Welcome to Parakh. What type of laptop are you looking for?');

    // 2. They say what they want -> options (AI uses search_inventory).
    r = await say(u, 'I need a laptop for office work under 1 lakh');
    expect(r.reply).toMatch(/Options for you|We have/);

    // 3. "7490 ka link bhej dain" -> real link to the Dell 7490. Still English (only 1 Roman Urdu msg).
    r = await say(u, '7420 ka link bhej dain');
    expect(r.reply).toContain(`${BASE}/c/${t7490}`);
    expect(r.activeCardId).toBe(t7490);
    expect(r.reply).not.toMatch(/fakeshop\.pk/);

    // 4. "link tou do" -> link to the laptop being discussed.
    r = await say(u, 'link tou do');
    expect(r.reply).toContain(`${BASE}/c/${t7490}`);

    // 5. "the link for the lenovo" -> real Lenovo link(s).
    r = await say(u, 'is there any other laptop i can see in the budget can you give me the link for the lenovo');
    expect(r.reply.includes(`${BASE}/c/${tT480}`) || r.reply.includes(`${BASE}/c/${tL490}`)).toBe(true);

    // 6. Pictures of the T480 -> its card link.
    r = await say(u, 'can I see pictures of the T14?');
    expect(r.reply).toContain(`${BASE}/c/${tT480}`);
    expect(r.activeCardId).toBe(tT480);

    // 7. Photo -> fixed "text only" reply, in English.
    r = await say(u, '', 'image');
    expect(r.reply).toMatch(/only read text messages/);

    // 8. Two Roman Urdu messages in a row -> switch to Roman Urdu.
    await say(u, 'kya ye available hai');
    r = await say(u, 'owner se baat karni hai');
    expect(r.reply).toBe('Aap ki query staff tak pohncha di gayi hai. Koi jald aap se rabta karega.');
    expect(r.handoff?.reason).toBe('wants_owner');
    expect(r.handoff?.cardId).toBe(tT480);
    expect(r.handoff?.summary).toMatch(/Asked to talk to the owner\/staff\. Interested in: Lenovo ThinkPad T14/);

    // 9. Asking again within 30 min: same reply, but the owner is NOT messaged twice.
    r = await say(u, 'please let me talk to the owner');
    expect(r.reply).toBe('Your query has been passed to the staff. Someone will contact you shortly.'); // English again
    expect(r.handoff).toBeNull();
  });

  it('a link request with no laptop chosen gives the website', async () => {
    const r = await say('wa_new_buyer', 'send me your website link');
    expect(r.reply).toContain(BASE);
  });

  it('Clear all chat memory starts everyone fresh', async () => {
    const d = await call('DELETE', '/api/admin/chats', undefined, admin);
    expect(d.body.deleted).toBeGreaterThanOrEqual(2);
    const r = await say(u, 'hi');
    expect(r.reply).toMatch(/^Hello! 👋 Welcome/); // treated as a new customer again
  });
});
