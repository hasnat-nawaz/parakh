// Shop: every published laptop, for anyone. Read only, no login.
import { useState } from 'react';
import { RotateCcw, Search, X } from 'lucide-react';
import type { CardSummary, Grade } from '../../../shared/types';
import { Pic, Select, Words, btnSoft, delay, pill } from '../components/brand';
import { ListingTile, PRICE, TileSkeleton, inPrice, type Price } from '../components/Listing';
import { api } from '../lib/api';
import { useLoad } from '../lib/useLoad';

/** Small photo tile used by the admin list. */
export function LaptopThumb({ url, className = '' }: { url: string | null; className?: string }) {
  return <Pic src={url} alt="" className={`!aspect-auto ${className}`} />;
}

type Sort = 'new' | 'low' | 'high' | 'grade';
const SORT: [Sort, string][] = [
  ['new', 'Newest first'],
  ['low', 'Price: low to high'],
  ['high', 'Price: high to low'],
  ['grade', 'Best condition'],
];
const GRADE_RANK: Record<Grade, number> = { A: 0, B: 1, C: 2 };

function sortCards(list: CardSummary[], s: Sort) {
  const price = (c: CardSummary) => c.pricePkr ?? Number.MAX_SAFE_INTEGER;
  const out = [...list];
  if (s === 'low') out.sort((a, b) => price(a) - price(b));
  else if (s === 'high') out.sort((a, b) => (b.pricePkr ?? -1) - (a.pricePkr ?? -1));
  else if (s === 'grade') out.sort((a, b) => (a.grade ? GRADE_RANK[a.grade] : 9) - (b.grade ? GRADE_RANK[b.grade] : 9) || (b.score ?? 0) - (a.score ?? 0));
  else out.sort((a, b) => (b.publishedAt ?? b.createdAt).localeCompare(a.publishedAt ?? a.createdAt));
  return out;
}

const getCatalog = () => api<{ cards: CardSummary[] }>('/api/public/cards').then((r) => r.cards);

export function Catalog() {
  const cat = useLoad('catalog', getCatalog);
  const [q, setQ] = useState('');
  const [price, setPrice] = useState<Price>('all');
  const [sort, setSort] = useState<Sort>('new');
  const all = cat.state === 'ready' ? cat.data : [];
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  const shown = sortCards(
    all.filter((c) => inPrice(c.pricePkr, price) && words.every((w) => [c.title, c.cpu, c.storage].join(' ').toLowerCase().includes(w))),
    sort,
  );
  const filtered = q || price !== 'all';

  return (
    <div className="mx-auto max-w-[80rem] px-5 pb-16 pt-12 lg:px-10">
      <h1 data-reveal="mask" className="wd text-[3.5rem] lg:text-[5rem]">
        <Words text="All laptops" />
      </h1>
      <p data-reveal style={delay(200)} className="mt-4 max-w-[38rem] text-lg text-muted">
        Every laptop here was read by our probe, checked by camera and approved by the shop. Tap one to see its full card.
      </p>

      <div data-reveal style={delay(300)} className="mt-8 flex flex-wrap items-center gap-2">
        <label className={`${pill} h-11 min-w-[15rem] flex-1 justify-start border-[1.5px] border-ink/20 bg-white px-4 font-normal focus-within:border-ink sm:max-w-[22rem]`}>
          <Search size={17} strokeWidth={2} className="shrink-0 text-faint" />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search brand, model or processor"
            className="min-w-0 flex-1 bg-transparent outline-none placeholder:text-faint"
            aria-label="Search laptops"
          />
          {q && (
            <button type="button" onClick={() => setQ('')} aria-label="Clear search" className="grid h-6 w-6 place-items-center rounded-full hover:bg-ink/6">
              <X size={14} strokeWidth={2} />
            </button>
          )}
        </label>
        <Select label="Price range" value={price} options={PRICE} onChange={setPrice} />
        <Select label="Sort" value={sort} options={SORT} onChange={setSort} />
        {cat.state === 'ready' && (
          <span className="ml-auto text-sm font-semibold text-muted">
            {shown.length} {shown.length === 1 ? 'laptop' : 'laptops'}
          </span>
        )}
      </div>

      <div className="mt-8 grid grid-cols-2 gap-4 md:grid-cols-3 lg:grid-cols-4 lg:gap-6">
        {cat.state === 'loading' && [0, 1, 2, 3, 4, 5, 6, 7].map((i) => <TileSkeleton key={i} />)}
        {cat.state === 'error' && (
          <div className="col-span-full flex flex-col items-center gap-4 py-16 text-center">
            <p className="text-muted">Could not load laptops. {cat.error}</p>
            <button type="button" onClick={cat.retry} className={btnSoft}>
              <RotateCcw size={16} strokeWidth={2} /> Try again
            </button>
          </div>
        )}
        {shown.map((c, i) => (
          <ListingTile key={c.id} c={c} style={delay((i % 4) * 90)} />
        ))}
        {cat.state === 'ready' && shown.length === 0 && (
          <div className="col-span-full flex flex-col items-center gap-4 py-16 text-center">
            <p className="text-muted">{all.length ? 'No laptop matches this search.' : 'No laptops for sale yet.'}</p>
            {filtered && (
              <button
                type="button"
                className={btnSoft}
                onClick={() => {
                  setQ('');
                  setPrice('all');
                }}
              >
                Clear filters
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
