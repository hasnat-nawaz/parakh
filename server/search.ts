// Simple relevance search over the published laptops, used by the WhatsApp bot's
// "search_inventory" tool. No vector DB needed for a shop with tens of laptops:
// we score keyword matches + apply numeric filters (budget, RAM).
import { deviceTitle, ramText, storageText } from '../shared/format';
import type { CardBundle } from './db';
import { visualOf } from './views';

export interface SearchArgs {
  query?: string;
  maxPricePkr?: number | null;
  minRamGb?: number | null;
  limit?: number;
}

export interface SearchHit {
  id: string;
  title: string;
  cpu: string | null;
  ram: string | null;
  storage: string | null;
  touch: boolean | null;
  batteryHealthPct: number | null;
  grade: string | null;
  pricePkr: number | null;
  /** The real card page. The bot must use this exact link, never make one up. */
  link: string;
}

export interface SearchResult {
  results: SearchHit[];
  /** Only when nothing matched: the closest listed laptops (same budget / brand) to offer instead. */
  alternatives?: SearchHit[];
  note?: string;
  totalListed: number;
}

const BRANDS = new Set([
  'dell', 'hp', 'lenovo', 'apple', 'macbook', 'mac', 'asus', 'acer', 'msi', 'razer', 'samsung', 'huawei', 'xiaomi', 'lg', 'toshiba', 'sony',
  'microsoft', 'surface', 'thinkpad', 'latitude', 'elitebook', 'probook', 'zbook', 'precision', 'inspiron', 'vostro', 'xps', 'pavilion',
  'envy', 'spectre', 'omen', 'ideapad', 'yoga', 'legion', 'zenbook', 'vivobook', 'rog', 'tuf', 'aspire', 'nitro', 'predator', 'swift',
  'chromebook', 'alienware', 'galaxy', 'matebook', 'gram', 'dynabook', 'vaio',
]);

const SYNONYMS: Record<string, string[]> = {
  i3: ['core i3'], i5: ['core i5'], i7: ['core i7'], i9: ['core i9'],
  ryzen: ['amd'], thinkpad: ['lenovo'], elitebook: ['hp'], latitude: ['dell'], probook: ['hp'],
  touch: ['touchscreen'], ssd: ['nvme'], gaming: ['nvidia', 'geforce', 'rtx', 'gtx', 'radeon rx'],
};

function haystack(b: CardBundle): string {
  const d = b.card.device;
  const v = visualOf(b.card, b.frames);
  return [
    deviceTitle(d), d.cpu, d.gpu, d.os, ramText(d), storageText(d), d.ramType,
    d.screen.touch ? 'touch touchscreen' : '', d.screen.sizeInches ? `${d.screen.sizeInches} inch` : '',
    d.screen.resolution, v.grade ? `grade ${v.grade}` : '', d.disks.map((x) => x.type).join(' '),
    d.cpu?.match(/\((\d+)\w* Gen\)/)?.[1] ? `${d.cpu.match(/\((\d+)\w* Gen\)/)![1]}th gen` : '',
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();
}

function toHit(b: CardBundle, base: string): SearchHit {
  const d = b.card.device;
  return {
    id: b.card.id,
    title: deviceTitle(d),
    cpu: d.cpu,
    ram: ramText(d),
    storage: storageText(d),
    touch: d.screen.touch,
    batteryHealthPct: d.battery?.healthPct ?? null,
    grade: visualOf(b.card, b.frames).grade,
    pricePkr: b.card.listing.pricePkr,
    link: `${base}/c/${b.card.id}`,
  };
}

export function searchInventory(bundles: CardBundle[], args: SearchArgs, base = ''): SearchResult {
  const listed = bundles.filter((b) => b.card.status === 'published');
  let tokens = (args.query ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9.\s-]/g, ' ')
    .split(/\s+/)
    .filter((t) => t.length > 1 && !['laptop', 'laptops', 'any', 'koi', 'hai', 'the', 'with', 'and', 'for', 'chahiye'].includes(t));

  // Words that match no laptop at all: drop general ones ("office", "work", "need"), but keep
  // brand/model words ("macbook", "x360") so an unknown model correctly finds nothing.
  const known = (t: string) => listed.some((b) => haystack(b).includes(t) || (SYNONYMS[t] ?? []).some((s) => haystack(b).includes(s)));
  const productLike = (t: string) => BRANDS.has(t) || (/\d/.test(t) && /[a-z]/.test(t) && !/^\d+(gb|tb|k|lakh|lac)$/.test(t));
  tokens = tokens.filter((t) => known(t) || productLike(t) || /^\d+gb$/.test(t));

  const scored = listed
    .filter((b) => (args.maxPricePkr ? (b.card.listing.pricePkr ?? Infinity) <= args.maxPricePkr : true))
    .filter((b) => (args.minRamGb ? (b.card.device.ramGb ?? 0) >= args.minRamGb : true))
    .map((b) => {
      const hay = haystack(b);
      let score = 0;
      for (const t of tokens) {
        if (hay.includes(t)) score += 2;
        for (const s of SYNONYMS[t] ?? []) if (hay.includes(s)) score += 1;
        const gb = t.match(/^(\d+)gb$/);
        if (gb && (b.card.device.ramGb === Number(gb[1]) || hay.includes(`${gb[1]} gb`))) score += 2;
      }
      return { b, score };
    })
    .filter((x) => !tokens.length || x.score > 0)
    .sort((a, b) => b.score - a.score || (a.b.card.listing.pricePkr ?? 0) - (b.b.card.listing.pricePkr ?? 0));

  const results = scored.slice(0, args.limit ?? 5).map(({ b }) => toHit(b, base));
  if (results.length || !listed.length) return { results, totalListed: listed.length };

  // Nothing matched: suggest the closest laptops instead (within budget, nearest price first).
  const budget = args.maxPricePkr ?? null;
  const pool = listed.filter((b) => (budget ? (b.card.listing.pricePkr ?? Infinity) <= budget * 1.15 : true));
  const alternatives = (pool.length ? pool : listed)
    .slice()
    .sort((a, b) =>
      budget
        ? Math.abs((a.card.listing.pricePkr ?? 0) - budget) - Math.abs((b.card.listing.pricePkr ?? 0) - budget)
        : (a.card.listing.pricePkr ?? 0) - (b.card.listing.pricePkr ?? 0),
    )
    .slice(0, 3)
    .map((b) => toHit(b, base));
  return {
    results: [],
    alternatives,
    note: 'No exact match in stock. Tell the buyer clearly we do not have it, then ASK if they would like one alternative (name one) or something else in the same price range. Do not list all alternatives.',
    totalListed: listed.length,
  };
}
