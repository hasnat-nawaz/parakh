// The whole API in one Netlify function. netlify.toml sends /api/* here.
//
//  Public (no login)
//    GET  /api/health
//    GET  /api/public/cards                 published laptops (catalog)
//    GET  /api/cards/:id                    one published card (404 if not published)
//  Probe (header X-Probe-Key) or admin
//    POST /api/probe                        probe JSON -> new draft card
//  WhatsApp bot (header X-Bot-Key)
//    POST /api/chat                         {from, text, media?, image?, phone?, recheck?} -> {reply, handoff, recheckInMs?}
//  Owner's phone, SMS forwarder app (header X-Sms-Key)
//    POST /api/payments/sms                 {from, text, time}: saves "you have received" Easypaisa SMS
//  Admin (header X-Admin-Auth = base64("username:password"))
//    GET  /api/admin/download-probe         configured Windows probe ZIP
//    POST /api/login
//    GET  /api/cards                        all cards
//    GET  /api/cards/:id                    full card + all photos
//    PATCH /api/cards/:id                   listing fields, remove/restore/add defect boxes
//    DELETE /api/cards/:id                  delete card + photos
//    POST /api/cards/:id/upload-urls        presigned S3 upload URLs
//    POST /api/cards/:id/outline            find the laptop in a photo (for the white background)
//    DELETE /api/cards/:id/frames/:frameId  delete one photo
//    POST /api/cards/:id/frames/:frameId/retry   re-run AI on a photo
//    POST /api/cards/:id/listing            generate listing text
//    POST /api/cards/:id/publish            human approval -> public
//    POST /api/cards/:id/unpublish          hide from public
//    POST /api/admin/test-chat              talk to the bot brain from the website
//    DELETE /api/admin/chats                delete all WhatsApp chat memory (fresh start)
//    GET  /api/admin/check                  setup check (env vars, DynamoDB, S3)
//    POST /api/admin/check-ai               one tiny Bedrock call
//    POST /api/admin/seed | DELETE /api/admin/seed   add / remove synthetic demo laptops
import { scryptSync, timingSafeEqual } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { DeleteObjectCommand, PutObjectCommand } from '@aws-sdk/client-s3';
import { newCardId, newDefectId, newFrameId } from '../shared/ids';
import { normalizeProbe, probeLooksValid } from '../shared/normalize';
import { chatSchema, loginSchema, outlineSchema, patchCardSchema, publishSchema, testChatSchema, uploadUrlsSchema } from '../shared/schema';
import { sidesWithoutPhoto } from '../shared/grading';
import { CARD_ID_RE, STEP_INFO, type Card, type Frame } from '../shared/types';
import { converse } from './ai';
import { getS3 } from './aws';
import { clearInventoryCache, FALLBACK_REPLY, handleChat } from './chat';
import { cfg, missingEnv } from './config';
import sealedProbe from './assets/ParakhProbe.sealed.json';
import { openProbeArchive } from './probeArchive';
import { handleSmsWebhook } from './payments';
import { db, type CardBundle } from './db';
import { errorResponse, HttpError, json, readJson } from './http';
import { generateListing } from './listing';
import { runMockVision } from './mock';
import { findLaptopOutline } from './outline';
import { deleteDemo, seedDemo } from './seed';
import { deleteObjects, frameKey, mockObjects, presignPut, retriggerAnalysis } from './storage';
import { siteUrl, toAdmin, toPublic, toSummary } from './views';

// ------------------------------------------------------------------ auth
function safeEqual(a: string, b: string): boolean {
  if (!a || !b || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

// Keep the original shop login working on deployments without a password override.
const demoSalt = Buffer.from('bdeb629b7098ba4a9b3758dc4834071e', 'hex');
const demoHash = Buffer.from('af1d61d3c3cd4de91b277636143493c2ebe0c0a90d577870bb5ca16a85e4a072', 'hex');

function validAdmin(username: string, password: string): boolean {
  const c = cfg();
  if (!safeEqual(username, c.adminUser) || !password) return false;
  if (c.adminPassword) return safeEqual(password, c.adminPassword);
  return timingSafeEqual(scryptSync(password, demoSalt, demoHash.length), demoHash);
}

export function isAdmin(req: Request): boolean {
  const h = req.headers.get('x-admin-auth');
  if (!h) return false;
  let decoded = '';
  try {
    decoded = Buffer.from(h, 'base64').toString('utf8');
  } catch {
    return false;
  }
  const separator = decoded.indexOf(':');
  return separator > 0 && validAdmin(decoded.slice(0, separator), decoded.slice(separator + 1));
}

function requireAdmin(req: Request) {
  if (!isAdmin(req)) throw new HttpError(401, 'Please log in as admin.', 'unauthorized');
}

async function probeArchive(): Promise<Buffer> {
  const { mock, probeKey } = cfg();
  if (mock) {
    // Local development may use the original archive directly.
    const local = await readFile(resolve('server/assets/ParakhProbe.zip')).catch((err: NodeJS.ErrnoException) => {
      if (err.code === 'ENOENT') return null;
      throw err;
    });
    if (local) return local;
  }

  if (!probeKey) throw new HttpError(503, 'Set PROBE_KEY in the server settings to enable the probe download.', 'probe_key_missing');
  try {
    return openProbeArchive(sealedProbe, probeKey);
  } catch {
    throw new HttpError(503, 'The probe ZIP was configured with a different PROBE_KEY.', 'probe_key_mismatch');
  }
}

// ------------------------------------------------------------------ helpers
const now = () => new Date().toISOString();

function checkCardId(id: string): string {
  const up = decodeURIComponent(id).toUpperCase();
  if (!CARD_ID_RE.test(up)) throw new HttpError(404, 'Card not found', 'not_found');
  return up;
}

async function mustBundle(id: string): Promise<CardBundle> {
  const b = await db().getBundle(id);
  if (!b) throw new HttpError(404, 'Card not found', 'not_found');
  return b;
}

async function adminView(id: string, req: Request) {
  const b = await mustBundle(id);
  return toAdmin(b.card, b.frames, siteUrl(req));
}

// ------------------------------------------------------------------ handlers
async function handleProbe(req: Request) {
  const key = req.headers.get('x-probe-key') ?? '';
  const c = cfg();
  if (!isAdmin(req)) {
    if (!c.probeKey) throw new HttpError(500, 'PROBE_KEY is not set on the server (Netlify env vars).', 'config');
    if (!safeEqual(key.trim(), c.probeKey)) throw new HttpError(401, 'Wrong probe key. Check probeKey in parakh-config.json.', 'bad_probe_key');
  }
  const body = await readJson(req, 300_000);
  if (!probeLooksValid(body)) throw new HttpError(400, 'This does not look like a Parakh report (no make, model or CPU).', 'bad_report');
  const { device, fingerprint } = normalizeProbe(body);
  const base = siteUrl(req);
  const store = db();

  // Same laptop scanned again? Update its card instead of making a duplicate.
  const existing = (await store.listBundles()).find((b) => !b.card.demo && b.card.fingerprint === fingerprint);
  if (existing) {
    await store.updateCard(existing.card.id, { device, rawProbe: body, updatedAt: now() });
    clearInventoryCache();
    return json({ cardId: existing.card.id, updated: true, dashboardUrl: `${base}/admin/cards/${existing.card.id}`, cardUrl: `${base}/c/${existing.card.id}` });
  }

  for (let attempt = 0; attempt < 5; attempt++) {
    const t = now();
    const card: Card = {
      id: newCardId(),
      status: 'draft',
      synthetic: true,
      demo: false,
      createdAt: t,
      updatedAt: t,
      publishedAt: null,
      shop: { name: c.shopName },
      fingerprint,
      device,
      rawProbe: body,
      listing: { pricePkr: null, warrantyTerms: '', notes: '', listingText: '' },
    };
    try {
      await store.createCard(card);
      return json({ cardId: card.id, updated: false, dashboardUrl: `${base}/admin/cards/${card.id}`, cardUrl: `${base}/c/${card.id}` }, 201);
    } catch (err) {
      if ((err as HttpError).code !== 'id_taken') throw err;
    }
  }
  throw new HttpError(500, 'Could not create a unique card id. Try again.');
}

async function handleOutline(req: Request) {
  requireAdmin(req);
  const body = outlineSchema.parse(await readJson(req, 1_000_000));
  return json({ points: await findLaptopOutline(body.image, body.width, body.height) });
}

async function handleUploadUrls(req: Request, id: string) {
  requireAdmin(req);
  const body = uploadUrlsSchema.parse(await readJson(req));
  await mustBundle(id);
  const uploads = [];
  for (const f of body.files) {
    const frameId = newFrameId();
    const key = frameKey(id, frameId);
    const t = now();
    const frame: Frame = {
      cardId: id, frameId, s3Key: key, step: f.step, side: null, width: f.width ?? null, height: f.height ?? null,
      status: 'pending', error: null, note: null, defects: [], createdAt: t, updatedAt: t, analyzedAt: null,
    };
    await db().putFrame(frame);
    uploads.push({ frameId, step: f.step, key, uploadUrl: await presignPut(key, 'image/jpeg') });
  }
  return json({ uploads });
}

async function handlePatch(req: Request, id: string) {
  requireAdmin(req);
  const body = patchCardSchema.parse(await readJson(req));
  const store = db();
  const b = await mustBundle(id);
  const t = now();

  if (body.listing) {
    await store.updateCard(id, { listing: { ...b.card.listing, ...body.listing } as Card['listing'], updatedAt: t });
  }

  // Group defect edits by photo, then save each photo once.
  const byFrame = new Map<string, { remove: string[]; restore: string[]; add: NonNullable<typeof body.addDefects> }>();
  const entry = (fid: string) => {
    if (!byFrame.has(fid)) byFrame.set(fid, { remove: [], restore: [], add: [] });
    return byFrame.get(fid)!;
  };
  body.removeDefects?.forEach((r) => entry(r.frameId).remove.push(r.defectId));
  body.restoreDefects?.forEach((r) => entry(r.frameId).restore.push(r.defectId));
  body.addDefects?.forEach((a) => entry(a.frameId).add.push(a));

  for (const [frameId, edits] of byFrame) {
    const frame = await store.getFrame(id, frameId);
    if (!frame) throw new HttpError(404, 'Photo not found (it may have been deleted). Refresh the page.', 'not_found');
    const prev = frame.updatedAt;
    frame.defects = frame.defects.map((d) =>
      edits.remove.includes(d.id) ? { ...d, removed: true } : edits.restore.includes(d.id) ? { ...d, removed: false } : d,
    );
    for (const a of edits.add) {
      frame.defects.push({ id: newDefectId(), type: a.type, severity: a.severity, box: a.box, confidence: null, where: null, source: 'manual', removed: false });
    }
    frame.updatedAt = t;
    await store.replaceFrame(frame, prev);
  }
  if (byFrame.size) await store.updateCard(id, { updatedAt: t });
  clearInventoryCache();
  return json(await adminView(id, req));
}

async function handlePublish(req: Request, id: string) {
  requireAdmin(req);
  const body = publishSchema.parse(await readJson(req));
  const b = await mustBundle(id);
  if (b.card.status === 'sold') throw new HttpError(409, 'This laptop is sold. Press "Mark as not sold" first to sell it again.', 'sold');
  const missing = sidesWithoutPhoto(b.frames);
  if (missing.length) {
    const names = missing.map((s) => STEP_INFO[s].short).join(', ');
    throw new HttpError(400, `Upload all 6 photos before publishing. Missing: ${names}.`, 'photos_missing');
  }
  const t = now();
  await db().updateCard(id, {
    status: 'published',
    publishedAt: b.card.publishedAt ?? t,
    updatedAt: t,
    listing: { ...b.card.listing, pricePkr: body.pricePkr, warrantyTerms: body.warrantyTerms, notes: body.notes },
  });
  clearInventoryCache();
  const card = await adminView(id, req);
  return json({ cardUrl: card.links.cardUrl, whatsappUrl: card.links.whatsappUrl, card });
}

async function handleUnpublish(req: Request, id: string) {
  requireAdmin(req);
  const b = await mustBundle(id);
  const hasDone = b.frames.some((f) => f.status === 'done');
  // Also "undo a sale": a sold card goes back to review, without the sale record.
  await db().updateCard(id, { status: hasDone ? 'review' : 'draft', updatedAt: now(), sale: null });
  clearInventoryCache();
  return json(await adminView(id, req));
}

async function handleDeleteCard(req: Request, id: string) {
  requireAdmin(req);
  const b = await mustBundle(id);
  await deleteObjects(b.frames.map((f) => f.s3Key));
  await db().deleteCardEverything(id);
  clearInventoryCache();
  return json({ deleted: id });
}

async function handleDeleteFrame(req: Request, id: string, frameId: string) {
  requireAdmin(req);
  const frame = await db().getFrame(id, frameId);
  if (frame) {
    await deleteObjects([frame.s3Key]);
    await db().deleteFrame(id, frameId);
    await db().updateCard(id, { updatedAt: now() }).catch(() => undefined);
  }
  clearInventoryCache();
  return json(await adminView(id, req));
}

async function handleRetryFrame(req: Request, id: string, frameId: string) {
  requireAdmin(req);
  const store = db();
  const frame = await store.getFrame(id, frameId);
  if (!frame || !frame.s3Key) throw new HttpError(404, 'Photo not found', 'not_found');
  const t = now();
  const updated: Frame = { ...frame, status: 'pending', error: null, updatedAt: t };
  await store.putFrame(updated);
  if (cfg().mock) {
    runMockVision(updated, (f) => store.putFrame(f), async () => void (await store.updateCard(id, { status: 'review' }, 'draft')));
  } else {
    await retriggerAnalysis(frame.s3Key);
  }
  return json(await adminView(id, req));
}

async function handleListing(req: Request, id: string) {
  requireAdmin(req);
  const b = await mustBundle(id);
  const listingText = await generateListing(b, siteUrl(req));
  await db().updateCard(id, { listing: { ...b.card.listing, listingText }, updatedAt: now() });
  return json({ listingText });
}

async function handleChatRoute(req: Request) {
  const c = cfg();
  if (!c.botKey) throw new HttpError(500, 'BOT_KEY is not set on the server (Netlify env vars).', 'config');
  if (!safeEqual((req.headers.get('x-bot-key') ?? '').trim(), c.botKey)) throw new HttpError(401, 'Wrong bot key', 'bad_bot_key');
  const body = chatSchema.parse(await readJson(req, 6_000_000));
  try {
    const out = await handleChat({
      from: body.from,
      text: body.text,
      media: body.media ?? null,
      image: body.image ?? null,
      phone: body.phone ?? null,
      recheck: body.recheck ?? false,
      base: siteUrl(req),
    });
    return json(out);
  } catch (err) {
    console.error('[parakh] chat failed', err);
    // Always give the bot something polite to send.
    return json({ reply: FALLBACK_REPLY, handoff: null, error: (err as Error)?.message ?? 'error' }, 200);
  }
}

async function handleCheck(req: Request) {
  requireAdmin(req);
  const c = cfg();
  const result: Record<string, unknown> = {
    mode: c.mock ? 'MOCK (no AWS, fake AI)' : 'AWS',
    region: c.region,
    table: c.table,
    bucket: c.bucket || null,
    chatModel: c.chatModel,
    botNumberSet: !!c.botNumber,
    siteUrl: siteUrl(req),
    missingEnv: missingEnv(),
  };
  try {
    const list = await db().listBundles();
    result.dynamodb = { ok: true, cards: list.length };
  } catch (err) {
    result.dynamodb = { ok: false, error: `${(err as Error).name}: ${(err as Error).message}` };
  }
  if (!c.mock && c.bucket) {
    try {
      const key = `health/check-${Date.now()}.txt`;
      await getS3().send(new PutObjectCommand({ Bucket: c.bucket, Key: key, Body: 'ok', ContentType: 'text/plain' }));
      await getS3().send(new DeleteObjectCommand({ Bucket: c.bucket, Key: key }));
      result.s3 = { ok: true };
    } catch (err) {
      result.s3 = { ok: false, error: `${(err as Error).name}: ${(err as Error).message}` };
    }
  } else {
    result.s3 = { ok: c.mock, error: c.mock ? undefined : 'PARAKH_BUCKET not set' };
  }
  return json(result);
}

async function handleCheckAi(req: Request) {
  requireAdmin(req);
  const t0 = Date.now();
  try {
    const res = await converse({
      system: 'Reply with exactly: OK',
      messages: [{ role: 'user', content: [{ text: 'Say OK' }] }],
      maxTokens: 10,
      temperature: 0,
      timeoutMs: 8000,
    });
    return json({ ok: true, model: cfg().chatModel, reply: res.text, ms: Date.now() - t0 });
  } catch (err) {
    return json({ ok: false, model: cfg().chatModel, error: `${(err as Error).name}: ${(err as Error).message}` });
  }
}

// ------------------------------------------------------------------ mock S3 (local testing only)
async function handleMockS3(req: Request, key: string) {
  if (!cfg().mock) throw new HttpError(404, 'Not found');
  if (req.method === 'PUT') {
    mockObjects.set(key, new Uint8Array(await req.arrayBuffer()));
    const m = key.match(/^cards\/(PK-[A-Z0-9]{5})\/frames\/(f_[a-z0-9]+)\.jpg$/);
    if (m) {
      const store = db();
      const frame = await store.getFrame(m[1], m[2]);
      if (frame) runMockVision(frame, (f) => store.putFrame(f), async () => void (await store.updateCard(m[1], { status: 'review' }, 'draft')));
    }
    return new Response(null, { status: 200 });
  }
  const bytes = mockObjects.get(key);
  if (!bytes) return new Response('not found', { status: 404 });
  return new Response(bytes as unknown as BodyInit, { status: 200, headers: { 'content-type': 'image/jpeg' } });
}

// ------------------------------------------------------------------ router
export async function route(req: Request): Promise<Response> {
  const url = new URL(req.url);
  let path = url.pathname.replace(/^\/\.netlify\/functions\/api/, '').replace(/^\/api/, '');
  path = '/' + path.replace(/^\/+|\/+$/g, '');
  const seg = path.split('/').filter(Boolean);
  const m = req.method.toUpperCase();
  const base = siteUrl(req);

  if (path === '/health' && m === 'GET') return json({ ok: true, mock: cfg().mock, time: now() });

  if (path === '/login' && m === 'POST') {
    const body = loginSchema.parse(await readJson(req));
    const ok = validAdmin(body.username.trim(), body.password);
    if (!ok) throw new HttpError(401, 'Wrong username or password', 'bad_login');
    return json({ ok: true });
  }

  if (path === '/probe' && m === 'POST') return handleProbe(req);
  if (path === '/chat' && m === 'POST') return handleChatRoute(req);
  if (path === '/payments/sms' && m === 'POST') return handleSmsWebhook(req);

  if (path === '/public/cards' && m === 'GET') {
    const all = await db().listBundles();
    const pub = all.filter((b) => b.card.status === 'published');
    return json({ cards: await Promise.all(pub.map((b) => toSummary(b.card, b.frames, base, true))) });
  }

  if (seg[0] === '_mock' && seg[1] === 's3') return handleMockS3(req, seg.slice(2).join('/'));

  if (seg[0] === 'admin') {
    if (path === '/admin/download-probe' && m === 'GET') {
      requireAdmin(req);
      const zip = await probeArchive();
      return new Response(new Uint8Array(zip), {
        headers: {
          'Content-Type': 'application/zip',
          'Content-Disposition': 'attachment; filename="ParakhProbe.zip"',
          'Cache-Control': 'private, no-store',
        },
      });
    }
    if (seg[1] === 'check' && m === 'GET') return handleCheck(req);
    if (seg[1] === 'check-ai' && m === 'POST') return handleCheckAi(req);
    if (seg[1] === 'chats' && m === 'DELETE') {
      requireAdmin(req);
      return json({ deleted: await db().deleteAllChats() });
    }
    if (seg[1] === 'test-chat' && m === 'POST') {
      requireAdmin(req);
      const body = testChatSchema.parse(await readJson(req));
      return json(await handleChat({ from: body.from || 'website-test', text: body.text, base }));
    }
    if (seg[1] === 'seed') {
      requireAdmin(req);
      if (m === 'POST') {
        const ids = await seedDemo();
        clearInventoryCache();
        return json({ created: ids });
      }
      if (m === 'DELETE') {
        const n = await deleteDemo();
        clearInventoryCache();
        return json({ deleted: n });
      }
    }
  }

  if (seg[0] === 'cards') {
    if (seg.length === 1 && m === 'GET') {
      requireAdmin(req);
      const all = await db().listBundles();
      return json({ cards: await Promise.all(all.map((b) => toSummary(b.card, b.frames, base, false))) });
    }
    const id = seg[1] ? checkCardId(seg[1]) : '';
    if (seg.length === 2) {
      if (m === 'GET') {
        if (isAdmin(req)) return json(await adminView(id, req));
        const b = await db().getBundle(id);
        if (!b || b.card.status !== 'published') throw new HttpError(404, 'This laptop card is not available.', 'not_found');
        return json(await toPublic(b.card, b.frames, base));
      }
      if (m === 'PATCH') return handlePatch(req, id);
      if (m === 'DELETE') return handleDeleteCard(req, id);
    }
    if (seg.length === 3 && m === 'POST') {
      if (seg[2] === 'upload-urls') return handleUploadUrls(req, id);
      if (seg[2] === 'outline') return handleOutline(req);
      if (seg[2] === 'listing') return handleListing(req, id);
      if (seg[2] === 'publish') return handlePublish(req, id);
      if (seg[2] === 'unpublish') return handleUnpublish(req, id);
    }
    if (seg[2] === 'frames' && seg[3]) {
      const frameId = decodeURIComponent(seg[3]);
      if (!/^f_[a-z0-9]{3,20}$/.test(frameId)) throw new HttpError(404, 'Photo not found');
      if (seg.length === 4 && m === 'DELETE') return handleDeleteFrame(req, id, frameId);
      if (seg.length === 5 && seg[4] === 'retry' && m === 'POST') return handleRetryFrame(req, id, frameId);
    }
  }

  throw new HttpError(404, `No API route for ${m} ${path}`, 'no_route');
}

export async function handle(req: Request): Promise<Response> {
  try {
    return await route(req);
  } catch (err) {
    return errorResponse(err);
  }
}
