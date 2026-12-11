import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { formatPkr } from '../../../../shared/format';
import type { CardStatus, CardSummary } from '../../../../shared/types';
import { ErrorBox, GradeBadge, PageLoader, Spinner, StatusChip, timeAgo, toast } from '../../components/ui';
import { api } from '../../lib/api';
import { LaptopThumb } from '../Catalog';

type Filter = 'all' | CardStatus;

export function Dashboard() {
  const nav = useNavigate();
  const [cards, setCards] = useState<CardSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>('all');
  const [uploading, setUploading] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const load = useCallback(() => {
    setError(null);
    api<{ cards: CardSummary[] }>('/api/cards', { admin: true })
      .then((r) => setCards(r.cards))
      .catch((e) => setError(e.message));
  }, []);
  useEffect(() => { load(); }, [load]);

  async function uploadReport(file: File) {
    setUploading(true);
    try {
      const text = (await file.text()).replace(/^﻿/, '');
      let parsed: unknown;
      try {
        parsed = JSON.parse(text);
      } catch {
        throw new Error('Yeh file JSON nahi hai. parakh-report.json select karein.');
      }
      const r = await api<{ cardId: string; updated: boolean }>('/api/probe', { body: parsed, admin: true });
      toast(r.updated ? `Same laptop found: card ${r.cardId} updated` : `Card created: ${r.cardId}`);
      nav(`/admin/cards/${r.cardId}`);
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  }

  const counts = {
    all: cards?.length ?? 0,
    draft: cards?.filter((c) => c.status === 'draft').length ?? 0,
    review: cards?.filter((c) => c.status === 'review').length ?? 0,
    published: cards?.filter((c) => c.status === 'published').length ?? 0,
  };
  const shown = (cards ?? []).filter((c) => filter === 'all' || c.status === filter);

  return (
    <div>
      <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Laptop cards</h1>
          <p className="mt-1 text-sm text-zinc-500">Laptop pe probe chalayein, card yahan aa jayega. Ya report file upload karein.</p>
        </div>
        <div className="flex gap-2">
          <input ref={fileRef} type="file" accept=".json,application/json" className="hidden" onChange={(e) => e.target.files?.[0] && uploadReport(e.target.files[0])} />
          <button className="btn-primary" disabled={uploading} onClick={() => fileRef.current?.click()}>
            {uploading ? <Spinner /> : '↑'} Upload report file
          </button>
        </div>
      </div>

      <div className="mb-4 flex gap-1.5 overflow-x-auto">
        {(['all', 'draft', 'review', 'published'] as Filter[]).map((f) => (
          <button
            key={f}
            onClick={() => setFilter(f)}
            className={`whitespace-nowrap rounded-full px-3 py-1.5 text-sm ${filter === f ? 'bg-zinc-900 text-white' : 'bg-white text-zinc-600 ring-1 ring-zinc-200 hover:bg-zinc-50'}`}
          >
            {f === 'all' ? 'All' : f === 'review' ? 'Needs review' : f[0].toUpperCase() + f.slice(1)} · {counts[f]}
          </button>
        ))}
      </div>

      {error && <ErrorBox message={error} onRetry={load} />}
      {!cards && !error && <PageLoader />}
      {cards && cards.length === 0 && (
        <div className="panel p-10 text-center">
          <p className="font-medium">Abhi koi card nahi hai.</p>
          <p className="mt-1 text-sm text-zinc-500">Run the probe on a laptop, upload a report file, or add demo laptops from Setup.</p>
          <Link to="/admin/setup" className="btn-secondary mt-4">
            Go to Setup
          </Link>
        </div>
      )}
      {shown.length > 0 && (
        <div className="panel divide-y divide-zinc-100 overflow-hidden">
          {shown.map((c) => (
            <Link key={c.id} to={`/admin/cards/${c.id}`} className="flex items-center gap-3 p-3 hover:bg-zinc-50 sm:gap-4 sm:p-4">
              <LaptopThumb url={c.thumbUrl} className="h-14 w-20 shrink-0 rounded-lg" />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="truncate font-medium">{c.title}</span>
                  <StatusChip status={c.status} />
                  {c.demo && <span className="rounded bg-zinc-100 px-1.5 text-[10px] font-medium uppercase text-zinc-500">demo</span>}
                </div>
                <div className="mt-0.5 truncate text-xs text-zinc-500">
                  <span className="font-mono">{c.id}</span> · {c.photoCount}/6 photos{c.pendingCount ? ` · ${c.pendingCount} analysing` : ''} · {timeAgo(c.updatedAt)}
                </div>
              </div>
              <div className="hidden text-right sm:block">
                <div className="text-sm font-semibold">{c.pricePkr ? formatPkr(c.pricePkr) : '—'}</div>
                <div className="text-xs text-zinc-500">Battery {c.batteryPct ?? '–'}%</div>
              </div>
              <GradeBadge grade={c.grade} score={c.score} size="sm" />
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
