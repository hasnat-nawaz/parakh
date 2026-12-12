// Turns stored data into what each audience may see.
//  - Public (no login): only published cards; no serial, no raw probe, no private notes.
//  - Admin: everything.
//  - Fact sheet: a compact, public-safe summary given to the AI (bot + listing text).
import { computeVisual, describeDefects } from '../shared/grading';
import { buyerRelevantNotChecked } from '../shared/normalize';
import { deviceTitle, ramText, screenText, storageText, whatsappText, whatsappUrl } from '../shared/format';
import type { AdminCard, Card, CardSummary, Frame, FrameView, Links, PublicCard, Visual } from '../shared/types';
import { cfg } from './config';
import { presignGet } from './storage';

export function siteUrl(req?: Request): string {
  const c = cfg();
  if (c.publicSiteUrl) return c.publicSiteUrl;
  if (req) {
    try {
      return new URL(req.url).origin;
    } catch {
      /* ignore */
    }
  }
  return '';
}

export function buildLinks(card: Card, base: string): Links {
  const title = deviceTitle(card.device);
  const text = whatsappText(card.id, title);
  return { cardUrl: `${base}/c/${card.id}`, whatsappUrl: whatsappUrl(cfg().botNumber, text), whatsappText: text };
}

export function visualOf(card: Card, frames: Frame[]): Visual {
  return computeVisual(frames, card.device.battery?.healthPct, card.device.disks);
}

async function frameViews(frames: Frame[], publicOnly: boolean): Promise<FrameView[]> {
  return Promise.all(
    frames
      .filter((f) => !publicOnly || f.status === 'done')
      .map(async (f) => ({
        ...f,
        // If the shopkeeper edited the boxes, the AI's caption may be out of date: rebuild it.
        note: publicOnly && f.defects.some((d) => d.removed || d.source === 'manual') ? describeDefects(f.defects) : f.note,
        defects: publicOnly ? f.defects.filter((d) => !d.removed) : f.defects,
        error: publicOnly ? null : f.error,
        imageUrl: await presignGet(f.s3Key),
      })),
  );
}

export async function toPublic(card: Card, frames: Frame[], base: string): Promise<PublicCard> {
  const { serialLast4: _serial, ...device } = card.device;
  return {
    id: card.id,
    status: card.status,
    synthetic: card.synthetic,
    demo: card.demo,
    shopName: card.shop.name,
    publishedAt: card.publishedAt,
    device,
    visual: visualOf(card, frames),
    listing: { pricePkr: card.listing.pricePkr, warrantyTerms: card.listing.warrantyTerms, listingText: card.listing.listingText },
    links: buildLinks(card, base),
    frames: await frameViews(frames, true),
  };
}

export async function toAdmin(card: Card, frames: Frame[], base: string): Promise<AdminCard> {
  return {
    id: card.id,
    status: card.status,
    synthetic: card.synthetic,
    demo: card.demo,
    shopName: card.shop.name,
    publishedAt: card.publishedAt,
    createdAt: card.createdAt,
    updatedAt: card.updatedAt,
    device: card.device,
    rawProbe: card.rawProbe ?? null,
    visual: visualOf(card, frames),
    listing: card.listing,
    links: buildLinks(card, base),
    frames: await frameViews(frames, false),
    sale: card.sale ?? null,
  };
}

export async function toSummary(card: Card, frames: Frame[], base: string, publicOnly: boolean): Promise<CardSummary> {
  const v = visualOf(card, frames);
  const thumbFrame =
    frames.find((f) => f.step === 'screen' && f.s3Key && f.status === 'done') ??
    frames.find((f) => f.step === 'lid' && f.s3Key && f.status === 'done') ??
    frames.find((f) => f.s3Key && (!publicOnly || f.status === 'done'));
  return {
    id: card.id,
    status: card.status,
    demo: card.demo,
    title: deviceTitle(card.device),
    cpu: card.device.cpu,
    ramGb: card.device.ramGb,
    storage: storageText(card.device),
    screen: screenText(card.device),
    batteryPct: card.device.battery?.healthPct ?? null,
    grade: v.grade,
    score: v.score,
    pricePkr: card.listing.pricePkr,
    photoCount: frames.filter((f) => f.status !== 'failed').length,
    pendingCount: v.pendingCount,
    thumbUrl: thumbFrame ? await presignGet(thumbFrame.s3Key) : null,
    createdAt: card.createdAt,
    updatedAt: card.updatedAt,
    publishedAt: card.publishedAt,
    links: buildLinks(card, base),
    ...(publicOnly ? {} : { sale: card.sale ?? null }),
  };
}

/** Compact, public-safe facts about one laptop, for the AI. No serial number, no private notes. */
export function factSheet(card: Card, frames: Frame[], base: string) {
  const d = card.device;
  const v = visualOf(card, frames);
  const photoNotes = frames
    .filter((f) => f.status === 'done')
    .map((f) => ({
      side: f.step,
      note: f.defects.some((d) => d.removed || d.source === 'manual') ? describeDefects(f.defects) : f.note,
      damage: f.defects.filter((x) => !x.removed).map((x) => `${x.severity} ${x.type.replace('_', ' ')}${x.where ? ' (' + x.where + ')' : ''}`),
    }));
  return {
    id: card.id,
    title: deviceTitle(d),
    listed: card.status === 'published',
    pricePkr: card.listing.pricePkr,
    warranty: card.listing.warrantyTerms || null,
    cpu: d.cpu,
    cores: d.cores,
    threads: d.threads,
    ram: ramText(d),
    ramSpeedMTs: d.ramSpeedMTs,
    storage: storageText(d),
    diskHealth: d.disks.map((x) => x.health ?? 'not checked'),
    ssdWearPct: d.disks.map((x) => x.wearPct ?? 'not checked'),
    gpu: d.gpu,
    screen: screenText(d),
    touchscreen: d.screen.touch,
    os: d.os,
    windowsLicensed: d.windowsLicensed,
    batteryHealthPct: d.battery?.healthPct ?? 'not checked',
    batteryCycles: d.battery?.cycles ?? 'not checked',
    camera: d.hardware.camera,
    wifi: d.hardware.wifi,
    bluetooth: d.hardware.bluetooth,
    conditionScoreOutOf10: v.score,
    conditionReasons: v.reasons,
    photoNotes,
    sidesNotPhotographed: v.missingSides,
    notChecked: [...buyerRelevantNotChecked(d.notChecked), 'water damage', 'internal repairs'],
    verifiedFromDeviceOn: d.collectedAt?.slice(0, 10) ?? null,
    cardLink: `${base}/c/${card.id}`,
  };
}
