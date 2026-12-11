import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { formatPkr } from '../../../shared/format';
import type { CardSummary } from '../../../shared/types';
import { ErrorBox, GradeBadge, PageLoader } from '../components/ui';
import { api } from '../lib/api';

export function LaptopThumb({ url, className = '' }: { url: string | null; className?: string }) {
  const [failed, setFailed] = useState(false);
  return (
    <div className={`relative overflow-hidden bg-zinc-100 ${className}`}>
      {url && !failed ? (
        <img src={url} alt="" className="h-full w-full object-cover" loading="lazy" onError={() => setFailed(true)} />
      ) : (
        <div className="flex h-full w-full items-center justify-center text-zinc-300">
          <svg viewBox="0 0 24 24" className="h-10 w-10" fill="none" stroke="currentColor" strokeWidth="1.3">
            <rect x="3" y="5" width="18" height="12" rx="2" />
            <path d="M2 19h20" />
          </svg>
        </div>
      )}
    </div>
  );
}

export function Catalog() {
  const [cards, setCards] = useState<CardSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    setError(null);
    api<{ cards: CardSummary[] }>('/api/public/cards')
      .then((r) => setCards(r.cards))
      .catch((e) => setError(e.message));
  }, []);
  useEffect(() => { load(); }, [load]);

  return (
    <div>
      <div className="mb-6">
        <h1 className="text-2xl font-bold tracking-tight">Bilal Laptops (SYNTHETIC)</h1>
        <p className="mt-1 text-sm text-zinc-500">
          Har laptop ki asli report: specs aur battery laptop se khud parhi gayi, photos AI se check hui, dukaan ne confirm kiya.
        </p>
      </div>
      {error && <ErrorBox message={error} onRetry={load} />}
      {!cards && !error && <PageLoader />}
      {cards && cards.length === 0 && (
        <div className="panel p-10 text-center text-sm text-zinc-500">Abhi koi laptop listed nahi. / No laptops listed yet.</div>
      )}
      {cards && cards.length > 0 && (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {cards.map((c) => (
            <Link key={c.id} to={`/c/${c.id}`} className="panel group overflow-hidden transition hover:shadow-md">
              <LaptopThumb url={c.thumbUrl} className="aspect-[16/10]" />
              <div className="p-4">
                <div className="flex items-start justify-between gap-2">
                  <h2 className="font-semibold leading-snug group-hover:underline">{c.title}</h2>
                  <GradeBadge grade={c.grade} score={c.score} size="sm" />
                </div>
                <p className="mt-1 line-clamp-1 text-xs text-zinc-500">{[c.cpu, c.ramGb ? `${c.ramGb} GB RAM` : null, c.storage].filter(Boolean).join(' · ')}</p>
                <div className="mt-3 flex items-center justify-between">
                  <span className="text-lg font-bold">{formatPkr(c.pricePkr)}</span>
                  <span className="text-xs text-zinc-500">Battery {c.batteryPct !== null ? `${c.batteryPct}%` : 'n/a'}</span>
                </div>
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
