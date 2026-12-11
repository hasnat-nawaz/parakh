// Admin-only page: every laptop with its two QR codes (card page + WhatsApp) and links,
// ready to download and post on Instagram / Facebook. Buyers never see this page.
import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { formatPkr } from '../../../../shared/format';
import type { CardSummary } from '../../../../shared/types';
import { QrBlock } from '../../components/QrBlock';
import { ErrorBox, GradeBadge, PageLoader, StatusChip } from '../../components/ui';
import { api } from '../../lib/api';

export function ShareKit() {
  const [cards, setCards] = useState<CardSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);

  const load = useCallback(() => {
    api<{ cards: CardSummary[] }>('/api/cards', { admin: true })
      .then((r) => {
        setCards(r.cards);
        setOpen((o) => o ?? r.cards.find((c) => c.status === 'published')?.id ?? null);
      })
      .catch((e) => setError(e.message));
  }, []);
  useEffect(() => { load(); }, [load]);

  if (error) return <ErrorBox message={error} onRetry={load} />;
  if (!cards) return <PageLoader />;

  const published = cards.filter((c) => c.status === 'published');
  const others = cards.filter((c) => c.status !== 'published');

  return (
    <div>
      <h1 className="text-2xl font-bold tracking-tight">QR codes & links</h1>
      <p className="mt-1 text-sm text-zinc-500">
        Sirf admin ke liye. Har laptop ke 2 QR: <b>Card QR</b> (website) aur <b>WhatsApp QR</b> (chat, sawal pehle se likha hua). Instagram post bhi download karein.
      </p>

      <div className="mt-5 space-y-3">
        {published.length === 0 && <div className="panel p-8 text-center text-sm text-zinc-500">Abhi koi card published nahi. Pehle card publish karein.</div>}
        {published.map((c) => (
          <div key={c.id} className="panel overflow-hidden">
            <button className="flex w-full items-center gap-3 p-4 text-left hover:bg-zinc-50" onClick={() => setOpen(open === c.id ? null : c.id)}>
              <div className="min-w-0 flex-1">
                <div className="truncate font-medium">{c.title}</div>
                <div className="text-xs text-zinc-500">
                  <span className="font-mono">{c.id}</span> · {formatPkr(c.pricePkr)}
                </div>
              </div>
              <GradeBadge grade={c.grade} score={c.score} size="sm" />
              <span className="text-zinc-400">{open === c.id ? '▾' : '▸'}</span>
            </button>
            {open === c.id && (
              <div className="border-t border-zinc-100 p-4">
                <QrBlock card={c} photoUrl={c.thumbUrl} />
              </div>
            )}
          </div>
        ))}
      </div>

      {others.length > 0 && (
        <div className="mt-8">
          <h2 className="mb-2 text-sm font-semibold text-zinc-500">Not published yet (QR would show "not available")</h2>
          <div className="panel divide-y divide-zinc-100">
            {others.map((c) => (
              <Link key={c.id} to={`/admin/cards/${c.id}`} className="flex items-center justify-between gap-3 p-3 text-sm hover:bg-zinc-50">
                <span className="truncate">
                  {c.title} <span className="font-mono text-xs text-zinc-400">{c.id}</span>
                </span>
                <StatusChip status={c.status} />
              </Link>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
