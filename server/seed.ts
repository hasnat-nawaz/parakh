// Synthetic demo shop: "Bilal Laptops (SYNTHETIC)" with 10 sample laptops.
// All values are made up. Cards are marked demo=true so they can be removed with one click.
// Seed photos have no image file: the website shows a "sample" placeholder for them.
import { newCardId } from '../shared/ids';
import type { Card, Defect, Device, Frame, Step } from '../shared/types';
import { cfg } from './config';
import { db } from './db';

interface Spec {
  make: string; model: string; cpu: string; cores: number; threads: number; ramGb: number; ramType: string;
  ssdGb: number; screen: number; res: string; touch: boolean; battery: number; gpu: string; price: number;
  warranty: string; defects: Partial<Record<Step, [Defect['type'], Defect['severity'], string][]>>;
}

const SPECS: Spec[] = [
  { make: 'Dell', model: 'Latitude 7490', cpu: 'Intel Core i7-8650U', cores: 4, threads: 8, ramGb: 16, ramType: 'DDR4', ssdGb: 256, screen: 14, res: '1920x1080', touch: false, battery: 86, gpu: 'Intel UHD Graphics 620', price: 78000, warranty: '7 din checking warranty', defects: { lid: [['scratch', 'light', 'near the logo']] } },
  { make: 'HP', model: 'EliteBook 840 G6', cpu: 'Intel Core i5-8365U', cores: 4, threads: 8, ramGb: 8, ramType: 'DDR4', ssdGb: 256, screen: 14, res: '1920x1080', touch: false, battery: 91, gpu: 'Intel UHD Graphics 620', price: 62000, warranty: '7 din checking warranty', defects: {} },
  { make: 'Lenovo', model: 'ThinkPad T480', cpu: 'Intel Core i5-8350U', cores: 4, threads: 8, ramGb: 16, ramType: 'DDR4', ssdGb: 512, screen: 14, res: '1920x1080', touch: true, battery: 74, gpu: 'Intel UHD Graphics 620', price: 69000, warranty: '15 din warranty', defects: { keyboard: [['worn_keys', 'medium', 'A, S, D keys']], bottom: [['scratch', 'medium', 'centre']] } },
  { make: 'Lenovo', model: 'ThinkPad X1 Carbon Gen 7', cpu: 'Intel Core i7-8665U', cores: 4, threads: 8, ramGb: 16, ramType: 'LPDDR3', ssdGb: 512, screen: 14, res: '2560x1440', touch: false, battery: 82, gpu: 'Intel UHD Graphics 620', price: 115000, warranty: '1 mahina warranty', defects: { lid: [['scratch', 'light', 'top edge'], ['scratch', 'light', 'right side']] } },
  { make: 'Dell', model: 'Latitude 5420', cpu: 'Intel Core i5-1145G7 (11th Gen)', cores: 4, threads: 8, ramGb: 16, ramType: 'DDR4', ssdGb: 256, screen: 14, res: '1920x1080', touch: false, battery: 95, gpu: 'Intel Iris Xe Graphics', price: 98000, warranty: '1 mahina warranty', defects: {} },
  { make: 'HP', model: 'ProBook 450 G7', cpu: 'Intel Core i5-10210U', cores: 4, threads: 8, ramGb: 8, ramType: 'DDR4', ssdGb: 256, screen: 15.6, res: '1920x1080', touch: false, battery: 68, gpu: 'Intel UHD Graphics', price: 64000, warranty: '7 din checking warranty', defects: { bottom: [['dent', 'medium', 'front-left corner']] } },
  { make: 'Dell', model: 'Precision 5530', cpu: 'Intel Core i7-8850H', cores: 6, threads: 12, ramGb: 32, ramType: 'DDR4', ssdGb: 512, screen: 15.6, res: '3840x2160', touch: true, battery: 79, gpu: 'Intel UHD Graphics 630 + NVIDIA Quadro P1000', price: 145000, warranty: '15 din warranty', defects: { screen: [['scratch', 'light', 'lower middle']], lid: [['chip', 'light', 'corner']] } },
  { make: 'Lenovo', model: 'ThinkPad L490', cpu: 'Intel Core i3-8145U', cores: 2, threads: 4, ramGb: 8, ramType: 'DDR4', ssdGb: 128, screen: 14, res: '1366x768', touch: false, battery: 60, gpu: 'Intel UHD Graphics 620', price: 39000, warranty: '3 din checking warranty', defects: { lid: [['deep_scratch', 'heavy', 'across the lid']], screen: [['crack', 'medium', 'top-left corner']] } },
  { make: 'Microsoft', model: 'Surface Laptop 3', cpu: 'Intel Core i5-1035G7 (10th Gen)', cores: 4, threads: 8, ramGb: 8, ramType: 'LPDDR4', ssdGb: 256, screen: 13.5, res: '2256x1504', touch: true, battery: 88, gpu: 'Intel Iris Plus Graphics', price: 89000, warranty: '7 din checking warranty', defects: {} },
  { make: 'HP', model: 'ZBook 15 G5', cpu: 'Intel Core i7-8750H', cores: 6, threads: 12, ramGb: 16, ramType: 'DDR4', ssdGb: 512, screen: 15.6, res: '1920x1080', touch: false, battery: 83, gpu: 'Intel UHD Graphics 630 + NVIDIA Quadro P1000', price: 112000, warranty: '15 din warranty', defects: { left: [['chip', 'light', 'near USB port']] } },
];

const STEPS: Step[] = ['lid', 'screen', 'keyboard', 'bottom', 'left', 'right'];

function device(s: Spec, i: number): Device {
  return {
    type: 'laptop', make: s.make, model: s.model, serialLast4: `S${String(100 + i).slice(-3)}`,
    cpu: s.cpu, cores: s.cores, threads: s.threads, ramGb: s.ramGb, ramType: s.ramType, ramSpeedMTs: 2666, ramModules: 2,
    gpu: s.gpu, os: 'Windows 11 Pro', windowsLicensed: true,
    screen: { sizeInches: s.screen, resolution: s.res, refreshHz: 60, touch: s.touch },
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
      const defects: Defect[] = (s.defects[step] ?? []).map(([type, severity, where], j) => ({
        id: `d${j + 1}`, type, severity, where, box: [200 + j * 150, 250 + j * 120, 420 + j * 150, 360 + j * 120], confidence: 0.8, source: 'ai', removed: false,
      }));
      const frame: Frame = {
        cardId: card.id, frameId: `f_seed${step}`, s3Key: null, step, side: step, width: 1280, height: 720,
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
