// Laptops sold through the WhatsApp bot (payment matched with a real Easypaisa SMS). Admin only.
import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { formatPkr } from '../../../../shared/format';
import type { CardSummary } from '../../../../shared/types';
import { ErrorBox, PageLoader } from '../../components/ui';
import { api } from '../../lib/api';

const when = (iso: string) => new Date(iso).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

export function Sold() {
  const [cards, setCards] = useState<CardSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(() => {
    setError(null);
    api<{ cards: CardSummary[] }>('/api/cards', { admin: true })
      .then((r) => setCards(r.cards.filter((c) => c.status === 'sold').sort((a, b) => (b.sale?.soldAt ?? '').localeCompare(a.sale?.soldAt ?? ''))))
      .catch((e: Error) => setError(e.message));
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  if (error) return <ErrorBox message={error} onRetry={load} />;
  if (!cards) return <PageLoader />;
  return (
    <div>
      <h1 className="wd text-[2.75rem]">Sold</h1>
      <p className="mt-1 text-sm text-muted">Laptops the WhatsApp bot sold after matching the buyer's Transaction ID with your Easypaisa SMS. They are hidden from the shop.</p>
      <div className="mt-5 space-y-3">
        {cards.length === 0 && <div className="panel p-8 text-center text-sm text-muted">Nothing sold yet.</div>}
        {cards.map((c) => (
          <div key={c.id} className="panel flex flex-wrap items-center gap-4 p-4">
            <div className="min-w-0 flex-1">
              <Link to={`/admin/cards/${c.id}`} className="font-semibold hover:underline">
                {c.title}
              </Link>
              <div className="mt-0.5 text-sm text-muted">
                <span className="font-mono">{c.id}</span>
                {c.sale && ` · sold ${when(c.sale.soldAt)}`}
              </div>
            </div>
            {c.sale && (
              <div className="grid gap-x-6 gap-y-1 text-sm sm:grid-cols-[auto_auto]">
                <span className="text-muted">Paid</span>
                <span className="font-semibold">{formatPkr(c.sale.amountPkr)} · Easypaisa</span>
                <span className="text-muted">Transaction ID</span>
                <span className="font-mono">{c.sale.transactionId}</span>
                <span className="text-muted">Buyer</span>
                {c.sale.buyerPhone ? (
                  <a href={`https://wa.me/${c.sale.buyerPhone}`} target="_blank" rel="noreferrer" className="font-semibold text-fir underline underline-offset-2">
                    +{c.sale.buyerPhone} (WhatsApp)
                  </a>
                ) : (
                  <span className="text-muted">Number not shared (see the owner alert on WhatsApp)</span>
                )}
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
