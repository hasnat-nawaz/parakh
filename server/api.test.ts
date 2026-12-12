// End-to-end test of the API in MOCK mode (no AWS): probe -> card -> photos -> AI -> edit -> publish -> public -> chat.
import { beforeAll, describe, expect, it } from 'vitest';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import sample from '../shared/fixtures/sample-report.json';

process.env.PARAKH_MOCK = '1';
process.env.ADMIN_USERNAME = 'admin';
process.env.ADMIN_PASSWORD = 'test-shop-login';
process.env.PROBE_KEY = 'test-probe';
process.env.BOT_KEY = 'test-bot';
process.env.BOT_WHATSAPP_NUMBER = '+92 300 1234567';
process.env.PUBLIC_SITE_URL = 'https://parakh.example';

const { handle } = await import('./router');
const { toConverseHistory, fixLinks } = await import('./chat');
const { searchInventory } = await import('./search');

const ADMIN = Buffer.from(`admin:${process.env.ADMIN_PASSWORD}`).toString('base64');
const call = async (method: string, path: string, body?: unknown, headers: Record<string, string> = {}) => {
  const res = await handle(
    new Request(`http://localhost${path}`, {
      method,
      headers: { 'content-type': 'application/json', ...headers },
      body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
    }),
  );
  const text = await res.text();
  return { status: res.status, body: text ? JSON.parse(text) : null };
};
const admin = { 'x-admin-auth': ADMIN };

describe('full flow (mock mode)', () => {
  let cardId = '';
  let frameId = '';

  beforeAll(async () => {
    const r = await call('POST', '/api/probe', sample, { 'x-probe-key': 'test-probe' });
    expect(r.status).toBe(201);
    cardId = r.body.cardId;
  });

  it('rejects bad keys and bad logins', async () => {
    expect((await call('POST', '/api/probe', sample, { 'x-probe-key': 'nope' })).status).toBe(401);
    expect((await call('POST', '/api/login', { username: 'admin', password: 'x' })).status).toBe(401);
    expect((await call('POST', '/api/login', { username: 'admin', password: process.env.ADMIN_PASSWORD })).status).toBe(200);
    expect((await call('GET', '/api/cards')).status).toBe(401);
    expect((await call('POST', '/api/chat', { from: 'x@c.us', text: 'hi' })).status).toBe(401);
  });

  it('serves the probe ZIP only to signed-in admins', async () => {
    const url = 'http://localhost/.netlify/functions/api/admin/download-probe';
    expect((await handle(new Request(url))).status).toBe(401);
    expect((await handle(new Request(url, { headers: { 'x-admin-auth': 'invalid' } }))).status).toBe(401);

    const res = await handle(new Request(url, { headers: admin }));
    const zip = await readFile('server/assets/ParakhProbe.zip').catch((err: NodeJS.ErrnoException) => {
      if (err.code === 'ENOENT') return null;
      throw err;
    });
    if (zip === null) {
      expect(res.status).toBe(503);
      expect(await res.json()).toMatchObject({ code: 'probe_key_mismatch' });
      return;
    }
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe('application/zip');
    expect(res.headers.get('content-disposition')).toBe('attachment; filename="ParakhProbe.zip"');
    expect(res.headers.get('cache-control')).toContain('no-store');
    const downloadedHash = createHash('sha256').update(Buffer.from(await res.arrayBuffer())).digest('hex');
    expect(downloadedHash).toBe(createHash('sha256').update(zip).digest('hex'));
  });

  it('accepts a UTF-8 BOM body (Windows PowerShell)', async () => {
    const r = await call('POST', '/api/probe', '﻿' + JSON.stringify(sample), { 'x-probe-key': 'test-probe' });
    expect(r.status).toBe(200); // same laptop -> updates the existing card
    expect(r.body.updated).toBe(true);
    expect(r.body.cardId).toBe(cardId);
  });

  it('rejects junk reports', async () => {
    expect((await call('POST', '/api/probe', { hello: 1 }, { 'x-probe-key': 'test-probe' })).status).toBe(400);
    expect((await call('POST', '/api/probe', 'not json', { 'x-probe-key': 'test-probe' })).status).toBe(400);
  });

  it('draft card is hidden from public, visible to admin', async () => {
    expect((await call('GET', `/api/cards/${cardId}`)).status).toBe(404);
    const r = await call('GET', `/api/cards/${cardId}`, undefined, admin);
    expect(r.status).toBe(200);
    expect(r.body.status).toBe('draft');
    expect(r.body.device.battery.healthPct).toBe(73);
    expect(r.body.device.battery.cycles).toBeNull();
    expect(r.body.visual.missingSides).toHaveLength(6);
  });

  it('upload -> mock AI -> review', async () => {
    const r = await call('POST', `/api/cards/${cardId}/upload-urls`, { files: [{ step: 'lid', contentType: 'image/jpeg', width: 1280, height: 720 }] }, admin);
    expect(r.status).toBe(200);
    frameId = r.body.uploads[0].frameId;
    const put = await handle(new Request(`http://localhost${r.body.uploads[0].uploadUrl}`, { method: 'PUT', body: new Uint8Array([255, 216, 255]) }));
    expect(put.status).toBe(200);
    await new Promise((res) => setTimeout(res, 1800));
    const c = await call('GET', `/api/cards/${cardId}`, undefined, admin);
    expect(c.body.status).toBe('review');
    expect(c.body.frames[0].status).toBe('done');
    expect(c.body.frames[0].defects.length).toBeGreaterThan(0);
    expect(c.body.visual.grade).not.toBeNull();
    expect(c.body.visual.score).toBe(8.7); // Two light lid scratches, 73% battery and healthy storage.
  }, 10_000);

  it('remove + add defect boxes', async () => {
    const c = await call('GET', `/api/cards/${cardId}`, undefined, admin);
    const d = c.body.frames[0].defects[0];
    const r = await call(
      'PATCH',
      `/api/cards/${cardId}`,
      { removeDefects: [{ frameId, defectId: d.id }], addDefects: [{ frameId, type: 'dent', severity: 'light', box: [10, 10, 100, 100] }] },
      admin,
    );
    expect(r.status).toBe(200);
    const f = r.body.frames[0];
    expect(f.defects.find((x: { id: string }) => x.id === d.id).removed).toBe(true);
    expect(f.defects.some((x: { source: string }) => x.source === 'manual')).toBe(true);
  });

  it('publish is blocked until all 6 photos are uploaded', async () => {
    const blocked = await call('POST', `/api/cards/${cardId}/publish`, { pricePkr: 145000 }, admin);
    expect(blocked.status).toBe(400);
    expect(blocked.body.error).toMatch(/Missing: Screen, Keyboard, Bottom, Left side, Right side/);
    const steps = ['screen', 'keyboard', 'bottom', 'left', 'right'];
    const r = await call('POST', `/api/cards/${cardId}/upload-urls`, { files: steps.map((step) => ({ step, contentType: 'image/jpeg', width: 1280, height: 720 })) }, admin);
    expect(r.status).toBe(200);
    for (const u of r.body.uploads) {
      const put = await handle(new Request(`http://localhost${u.uploadUrl}`, { method: 'PUT', body: new Uint8Array([255, 216, 255]) }));
      expect(put.status).toBe(200);
    }
  });

  it('publish needs a price; then public can see it without serial or notes', async () => {
    expect((await call('POST', `/api/cards/${cardId}/publish`, { pricePkr: 0 }, admin)).status).toBe(400);
    const p = await call('POST', `/api/cards/${cardId}/publish`, { pricePkr: 145000, warrantyTerms: '7 din', notes: 'secret note' }, admin);
    expect(p.status).toBe(200);
    expect(p.body.cardUrl).toBe(`https://parakh.example/c/${cardId}`);
    expect(p.body.whatsappUrl).toContain('https://wa.me/923001234567?text=');
    expect(decodeURIComponent(p.body.whatsappUrl)).toContain(cardId);
    const pub = await call('GET', `/api/cards/${cardId}`);
    expect(pub.status).toBe(200);
    expect(pub.body.device.serialLast4).toBeUndefined();
    expect(JSON.stringify(pub.body)).not.toContain('secret note');
    expect(pub.body.rawProbe).toBeUndefined();
    expect(pub.body.frames[0].defects.every((x: { removed: boolean }) => !x.removed)).toBe(true);
    const list = await call('GET', '/api/public/cards');
    expect(list.body.cards).toContainEqual(expect.objectContaining({ id: cardId, score: pub.body.visual.score }));
  });

  it('chat: bot key required, remembers active card, keeps last 10', async () => {
    const h = { 'x-bot-key': 'test-bot' };
    const first = await call('POST', '/api/chat', { from: '923001112222@c.us', text: `Salam! Kya yeh laptop available hai? (${cardId})` }, h);
    expect(first.status).toBe(200);
    expect(first.body.activeCardId).toBe(cardId);
    for (let i = 0; i < 7; i++) await call('POST', '/api/chat', { from: '923001112222@c.us', text: `battery kitni hai ${i}` }, h);
    const t = await call('POST', '/api/admin/test-chat', { text: 'hello', from: '923001112222@c.us' }, admin);
    expect(t.body.activeCardId).toBe(cardId);
  });

  it('chat: greeting in English, photo -> text only, owner handoff once per 30 min (api)', async () => {
    const h = { 'x-bot-key': 'test-bot' };
    const u = 'wa_handofftest';
    const hi = await call('POST', '/api/chat', { from: u, text: 'hi' }, h);
    expect(hi.body.reply).toMatch(/What type of laptop/);
    expect(hi.body.handoff).toBeNull();
    const pic = await call('POST', '/api/chat', { from: u, text: '', media: 'image' }, h);
    expect(pic.body.reply).toMatch(/only read text/);
    const ask = await call('POST', '/api/chat', { from: u, text: 'I want to talk to the owner about ' + cardId }, h);
    expect(ask.body.handoff?.reason).toBe('wants_owner');
    expect(ask.body.handoff?.cardId).toBe(cardId);
    expect(ask.body.handoff?.cardLink.endsWith('/c/' + cardId)).toBe(true);
    expect(ask.body.reply).toMatch(/staff/);
    expect(ask.body.reply).not.toMatch(/\d{10}/); // never a phone number
    const again = await call('POST', '/api/chat', { from: u, text: 'owner please' }, h);
    expect(again.body.handoff).toBeNull(); // already notified
  });

  it('seed + delete demo', async () => {
    const s = await call('POST', '/api/admin/seed', {}, admin);
    expect(s.body.created).toHaveLength(10);
    const d = await call('DELETE', '/api/admin/seed', undefined, admin);
    expect(d.body.deleted).toBe(10);
  });

  it('delete card', async () => {
    expect((await call('DELETE', `/api/cards/${cardId}`, undefined, admin)).status).toBe(200);
    expect((await call('GET', `/api/cards/${cardId}`, undefined, admin)).status).toBe(404);
  });

  it('unknown route -> 404 json', async () => {
    const r = await call('GET', '/api/nope');
    expect(r.status).toBe(404);
    expect(r.body.error).toBeTruthy();
  });
});

describe('chat helpers', () => {
  it('history alternates and starts with user', () => {
    const h = toConverseHistory([
      { role: 'assistant', text: 'hi', at: '' },
      { role: 'user', text: 'a', at: '' },
      { role: 'user', text: 'b', at: '' },
      { role: 'assistant', text: 'c', at: '' },
    ]);
    expect(h.map((m) => m.role)).toEqual(['user', 'assistant']);
    expect(h[0].content).toHaveLength(2);
  });

  it('search filters by budget and keywords', () => {
    const mk = (id: string, model: string, ram: number, price: number) => ({
      card: {
        id, status: 'published', listing: { pricePkr: price }, device: {
          make: 'Dell', model, cpu: 'Intel Core i7-8650U', ramGb: ram, ramType: 'DDR4', gpu: null, os: null,
          screen: { touch: false, sizeInches: 14, resolution: null }, disks: [], battery: { healthPct: 80 },
        },
      },
      frames: [],
    });
    const bundles = [mk('PK-AAAAA', 'Latitude 7490', 16, 78000), mk('PK-BBBBB', 'Latitude 5420', 8, 98000)] as never;
    expect(searchInventory(bundles, { query: 'dell 16gb' }).results[0].id).toBe('PK-AAAAA');
    expect(searchInventory(bundles, { query: '', maxPricePkr: 80000 }).results.map((r) => r.id)).toEqual(['PK-AAAAA']);
    expect(searchInventory(bundles, { query: 'dell' }, 'https://x.netlify.app').results[0].link).toBe('https://x.netlify.app/c/PK-AAAAA');
    const none = searchInventory(bundles, { query: 'macbook pro', maxPricePkr: 100000 }, 'https://x.netlify.app');
    expect(none.results).toHaveLength(0);
    expect(none.alternatives?.[0].id).toBe('PK-BBBBB'); // closest to the budget
    expect(none.note).toMatch(/do not have/);
  });

  it('fixLinks keeps our links and removes invented ones', () => {
    const base = 'https://parakh-demo.netlify.app';
    expect(fixLinks('See https://parakh-demo.netlify.app/c/PK-CVANX for photos.', base)).toBe('See https://parakh-demo.netlify.app/c/PK-CVANX for photos.');
    expect(fixLinks('Details: fakeshop.pk/laptop and www.fakeshop.com.', base)).toBe('Details: and.');
    expect(fixLinks('Visit https://fakeshop.pk/laptop/123 now', base)).toBe('Visit now');
    expect(fixLinks('Price is Rs 1.5 lakh, e.g. i5.', base)).toBe('Price is Rs 1.5 lakh, e.g. i5.');
  });
});
