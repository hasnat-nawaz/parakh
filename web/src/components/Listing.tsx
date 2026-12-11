// Laptop listing pieces shared by the home page and the shop: the sealed hero card and the grid tile.
import { useEffect, useState, type CSSProperties, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { BatteryMedium, Cpu, MemoryStick } from 'lucide-react';
import type { CardSummary } from '../../../shared/types';
import { C, Pic, QR, ScoreBadge, VerifiedStamp, btnLime, line, rs } from './brand';

const specLine = (c: CardSummary) => [c.ramGb ? `${c.ramGb} GB RAM` : null, c.storage].filter(Boolean).join(' · ');

/** The sealed card from the design: dark header, condition, key facts, price and QR. */
export function ParakhCard({ c }: { c: CardSummary }) {
  return (
    <div className="relative w-full max-w-[26.25rem]">
      <div key={c.id} className="stamp-hit pointer-events-none absolute -right-2 -top-9 z-10 rotate-[12deg] sm:-right-9">
        <VerifiedStamp size={112} color={C.red} />
      </div>
      <div className="w-full overflow-hidden rounded-[2rem] bg-white shadow-[0_24px_64px_rgba(14,15,12,.16)]">
        <div className="bg-fir px-6 pb-5 pt-6">
          <div className="wd pr-24 text-[1.75rem] text-sulu">Checked and sealed</div>
          <div className="mt-4 flex items-center gap-3 rounded-2xl bg-white p-2 pr-4">
            <Pic src={c.thumbUrl} alt={c.title} className="w-12 shrink-0 rounded-xl" />
            <div className="min-w-0 flex-1">
              <div className="truncate font-semibold">{c.title}</div>
              <div className="truncate text-sm text-muted">{c.storage ?? 'Storage not checked'}</div>
            </div>
            <span className="flex h-7 shrink-0 items-center rounded-full bg-sulu px-3 font-mono text-xs font-bold text-fir">{c.id}</span>
          </div>
        </div>
        <div className="px-6 pb-6 pt-5">
          <div className="flex items-center justify-between gap-3">
            <span className="text-sm text-muted">Condition</span>
            <ScoreBadge grade={c.grade} score={c.score} size="md" />
          </div>
          <div className="mt-4 flex flex-col gap-2 text-[0.9375rem]">
            {(
              [
                [<BatteryMedium size={16} strokeWidth={2} />, 'Battery Health', c.batteryPct === null ? 'Not checked' : `${c.batteryPct}%`],
                [<MemoryStick size={16} strokeWidth={2} />, 'RAM', c.ramGb ? `${c.ramGb} GB` : 'Not checked'],
                [<Cpu size={16} strokeWidth={2} />, 'Processor', c.cpu ?? 'Not checked'],
              ] as [ReactNode, string, string][]
            ).map(([ic, k, val]) => (
              <div key={k} className="flex items-center justify-between gap-4">
                <span className="flex shrink-0 items-center gap-3 text-muted">
                  <span className="grid h-7 w-7 place-items-center rounded-full bg-ink/6 text-fir">{ic}</span>
                  {k}
                </span>
                <span className="truncate font-semibold tabular-nums">{val}</span>
              </div>
            ))}
          </div>
          <div className={`mt-4 flex items-end justify-between gap-4 border-t pt-4 ${line}`}>
            <div className="min-w-0">
              <div className="text-sm text-muted">Price</div>
              <div className="wn mt-1 truncate text-[2.25rem] tabular-nums text-fir">{rs(c.pricePkr)}</div>
            </div>
            <QR value={c.links.cardUrl} size={58} className="shrink-0" />
          </div>
          <Link to={`/c/${c.id}`} className={`${btnLime} mt-5 w-full`}>
            Open card
          </Link>
        </div>
      </div>
    </div>
  );
}

/** Same footprint as the hero card, for loading, empty and error. */
export function HeroNote({ children }: { children: ReactNode }) {
  return (
    <div className="grid h-[32rem] w-full max-w-[26.25rem] place-items-center rounded-[2rem] bg-ink/[.04] p-8 text-center">
      <div className="flex flex-col items-center gap-4 text-muted">{children}</div>
    </div>
  );
}

/** Every 3 to 5 s the card flips edge-on, swaps to the next laptop at the halfway point, and flips back. */
export function FlippingCard({ cards }: { cards: CardSummary[] }) {
  const [i, setI] = useState(0);
  const [spin, setSpin] = useState(0);
  useEffect(() => {
    if (cards.length < 2 || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    let t1 = 0;
    let t2 = 0;
    const next = () => {
      t1 = window.setTimeout(() => {
        setSpin((s) => s + 1);
        t2 = window.setTimeout(() => setI((x) => (x + 1) % cards.length), 500); // swap while edge-on
        next();
      }, 3000 + Math.random() * 2000);
    };
    next();
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
    };
  }, [cards.length]);
  return (
    <div key={spin} className={`flex w-full justify-center ${spin ? 'card-spin' : ''}`}>
      <ParakhCard c={cards[i % cards.length]} />
    </div>
  );
}

/** Grid tile: photo with the VERIFIED stamp, grade, name, specs and price. */
export function ListingTile({ c, style }: { c: CardSummary; style?: CSSProperties }) {
  return (
    <Link to={`/c/${c.id}`} data-reveal style={style} className="group block">
      <span className="lift block rounded-3xl bg-ink/[.03] p-3 hover:bg-ink/[.06]">
        <span className="relative block">
          <Pic src={c.thumbUrl} alt={c.title} className="rounded-2xl" />
          <span className="pointer-events-none absolute -right-2 -top-2 rotate-[12deg]">
            <VerifiedStamp size={58} color={C.red} />
          </span>
        </span>
        <span className="block px-1 pb-1 pt-4">
          <ScoreBadge grade={c.grade} score={c.score} size="sm" />
          <span className="mt-3 block truncate text-[1.0625rem] font-semibold">{c.title}</span>
          <span className="mt-1 block truncate text-sm text-muted">{specLine(c) || c.cpu || 'Specs not checked'}</span>
          <span className="mt-1 block text-sm text-muted">{c.batteryPct === null ? 'Battery not checked' : `Battery Health ${c.batteryPct}%`}</span>
          <span className="wn mt-3 block text-[1.375rem] tabular-nums text-fir">{rs(c.pricePkr)}</span>
        </span>
      </span>
    </Link>
  );
}

export function TileSkeleton() {
  return (
    <div className="rounded-3xl bg-ink/[.03] p-3" aria-hidden="true">
      <div className="aspect-square rounded-2xl bg-ink/[.05]" />
      <div className="h-[9.5rem]" />
    </div>
  );
}

export type Price = 'all' | 'u60' | '60-100' | '100-150' | 'o150';
export const PRICE: [Price, string][] = [
  ['all', 'Any price'],
  ['u60', 'Under Rs 60,000'],
  ['60-100', 'Rs 60,000 to 1,00,000'],
  ['100-150', 'Rs 1,00,000 to 1,50,000'],
  ['o150', 'Over Rs 1,50,000'],
];
export const inPrice = (p: number | null, k: Price) => {
  if (k === 'all') return true;
  if (p === null) return false;
  return (k === 'u60' && p < 60000) || (k === '60-100' && p >= 60000 && p < 100000) || (k === '100-150' && p >= 100000 && p < 150000) || (k === 'o150' && p >= 150000);
};
