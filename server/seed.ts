// Synthetic demo shop: "Bilal Laptops (SYNTHETIC)" with the website's 4 sample laptops.
// All values are made up. Cards are marked demo=true so they can be removed with one click.
// Each card has ONE square sample photo that ships with the website (public/photos/), stored on the
// keyboard frame as s3Key "static/photos/<file>.jpg" (see storage.ts). The other 5 frames have no image.
// Defect boxes are drawn on that photo (0-1000 scale), on the real marks in it.
import { newCardId } from '../shared/ids';
import type { Card, Defect, Device, Frame, Step } from '../shared/types';
import { cfg } from './config';
import { db } from './db';
import { STATIC_PREFIX } from './storage';

interface Spec {
  make: string; model: string; cpu: string; cores: number; threads: number; ramGb: number; ramType: string;
  ssdGb: number; screen: number; res: string; hz: number; touch: boolean; battery: number; gpu: string; os: string; price: number;
  warranty: string; photo: string;
  /** Defects on the photo: [type, severity, where, box on the 0-1000 square photo]. */
  defects: [Defect['type'], Defect['severity'], string, Defect['box']][];
}

const PHOTO_STEP: Step = 'keyboard';

const SPECS: Spec[] = [
  { make: 'Dell', model: 'Latitude 7420', cpu: 'Intel Core i5-1145G7 (11th Gen)', cores: 4, threads: 8, ramGb: 16, ramType: 'DDR4', ssdGb: 256, screen: 14, res: '1920x1080', hz: 60, touch: false, battery: 82, gpu: 'Intel Iris Xe Graphics', os: 'Windows 11 Pro', price: 96000, warranty: '7 days checking warranty', photo: 'd_k4p1.jpg', defects: [['worn_keys', 'light', 'Q, W, E keys', [295, 455, 410, 530]]] },
  { make: 'Apple', model: 'MacBook Pro 14', cpu: 'Apple M1 Pro', cores: 8, threads: 8, ramGb: 16, ramType: 'LPDDR5', ssdGb: 512, screen: 14.2, res: '3024x1964', hz: 120, touch: false, battery: 92, gpu: 'Apple M1 Pro 14-core GPU', os: 'macOS Sonoma', price: 289000, warranty: '1 month warranty', photo: 'laptop-silver.jpg', defects: [] },
  { make: 'Lenovo', model: 'ThinkPad T14', cpu: 'Intel Core i5-10310U (10th Gen)', cores: 4, threads: 8, ramGb: 16, ramType: 'DDR4', ssdGb: 512, screen: 14, res: '1920x1080', hz: 60, touch: false, battery: 85, gpu: 'Intel UHD Graphics', os: 'Windows 11 Pro', price: 89000, warranty: '15 days warranty', photo: 'd_t14g.jpg', defects: [] },
  { make: 'HP', model: 'EliteBook 840 G8', cpu: 'Intel Core i5-1135G7 (11th Gen)', cores: 4, threads: 8, ramGb: 16, ramType: 'DDR4', ssdGb: 512, screen: 14, res: '1920x1080', hz: 60, touch: false, battery: 78, gpu: 'Intel Iris Xe Graphics', os: 'Windows 11 Pro', price: 84000, warranty: '7 days checking warranty', photo: 'd_e840.jpg', defects: [['scratch', 'light', 'palm rest, right', [645, 688, 785, 738]]] },
];

const STEPS: Step[] = ['lid', 'screen', 'keyboard', 'bottom', 'left', 'right'];

function device(s: Spec, i: number): Device {
  return {
    type: 'laptop', make: s.make, model: s.model, serialLast4: `S${String(100 + i).slice(-3)}`,
    cpu: s.cpu, cores: s.cores, threads: s.threads, ramGb: s.ramGb, ramType: s.ramType, ramSpeedMTs: 2666, ramModules: 2,
    gpu: s.gpu, os: s.os, windowsLicensed: s.os.startsWith('Windows') ? true : null,
    screen: { sizeInches: s.screen, resolution: s.res, refreshHz: s.hz, touch: s.touch },
    battery: { healthPct: s.battery, designMWh: 60000, fullMWh: Math.round(600 * s.battery), cycles: 150 + i * 37, note: null },
    disks: [{ type: 'SSD', sizeGb: s.ssdGb, bus: 'NVMe', model: 'Sample NVMe SSD', health: 'Healthy', wearPct: 3 + i, powerOnHours: 2000 + i * 410 }],
    hardware: { camera: true, wifi: true, bluetooth: true, audio: true, tpm: true },
    userAccountsLeft: 1, notChecked: [], notes: [], probeVersion: 'seed', collectedAt: new Date().toISOString(),
  };
}

export async function seedDemo(): Promise<string[]> {
  const store = db();
  const ids: string[] = [];
  const now = Date.now();
  for (let i = 0; i < SPECS.length; i++) {
    const s = SPECS[i];
    const created = new Date(now - (SPECS.length - i) * 3600_000).toISOString();
    let card: Card | null = null;
    for (let attempt = 0; attempt < 5 && !card; attempt++) {
      const c: Card = {
        id: newCardId(), status: 'published', synthetic: true, demo: true,
        createdAt: created, updatedAt: created, publishedAt: created,
        shop: { name: cfg().shopName }, fingerprint: `demo|${i}|${now}`,
        device: device(s, i),
        listing: { pricePkr: s.price, warrantyTerms: s.warranty, notes: 'SYNTHETIC demo card', listingText: '' },
      };
      try {
        await store.createCard(c);
        card = c;
      } catch (err) {
        if ((err as { code?: string }).code !== 'id_taken') throw err;
      }
    }
    if (!card) continue;
    for (const step of STEPS) {
      const onPhoto = step === PHOTO_STEP;
      const defects: Defect[] = (onPhoto ? s.defects : []).map(([type, severity, where, box], j) => ({
        id: `d${j + 1}`, type, severity, where, box, confidence: 0.8, source: 'ai', removed: false,
      }));
      const frame: Frame = {
        cardId: card.id, frameId: `f_seed${step}`, s3Key: onPhoto ? `${STATIC_PREFIX}photos/${s.photo}` : null, step, side: step,
        width: onPhoto ? 1000 : null, height: onPhoto ? 1000 : null,
        status: 'done', error: null, note: defects.length ? `${defects.length} issue(s) found (sample)` : 'Looks clean (sample)',
        defects, createdAt: created, updatedAt: created, analyzedAt: created,
      };
      await store.putFrame(frame);
    }
    ids.push(card.id);
  }
  return ids;
}

export async function deleteDemo(): Promise<number> {
  const store = db();
  const all = await store.listBundles();
  const demo = all.filter((b) => b.card.demo);
  for (const b of demo) await store.deleteCardEverything(b.card.id);
  return demo.length;
}
