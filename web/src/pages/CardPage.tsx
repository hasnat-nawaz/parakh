// Public inspection card: what a buyer sees after scanning the QR. No login.
import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { deviceTitle, formatPkr } from '../../../shared/format';
import { STEP_INFO, type PublicCard } from '../../../shared/types';
import { FullSpecs, HealthBlock, KeySpecs, NotCheckedList } from '../components/DeviceSpecs';
import { PhotoView } from '../components/PhotoView';
import { ErrorBox, GradeBadge, PageLoader } from '../components/ui';
import { api, ApiError } from '../lib/api';

export function CardPage() {
  const { id = '' } = useParams();
  const [card, setCard] = useState<PublicCard | null>(null);
  const [error, setError] = useState<{ msg: string; notFound: boolean } | null>(null);

  const load = useCallback(() => {
    setError(null);
    api<PublicCard>(`/api/cards/${encodeURIComponent(id.toUpperCase())}`)
      .then((c) => {
        setCard(c);
        document.title = `${deviceTitle(c.device)} · Parakh ${c.id}`;
      })
      .catch((e: ApiError) => setError({ msg: e.message, notFound: e.status === 404 }));
  }, [id]);
  useEffect(() => { load(); }, [load]);

  if (error?.notFound)
    return (
      <div className="py-20 text-center">
        <p className="text-lg font-semibold">Yeh laptop card available nahi hai.</p>
        <p className="mt-1 text-sm text-zinc-500">It may be sold or the number may be wrong ({id.toUpperCase()}).</p>
        <Link to="/" className="btn-secondary mt-6">
          See other laptops
        </Link>
      </div>
    );
  if (error) return <ErrorBox message={error.msg} onRetry={load} />;
  if (!card) return <PageLoader />;

  const d = card.device;
  const v = card.visual;
  const collected = d.collectedAt ? new Date(d.collectedAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : null;

  return (
    <div className="mx-auto max-w-3xl space-y-4 pb-24">
      {/* Header */}
      <section className="panel p-5">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="rounded-full bg-emerald-50 px-2.5 py-1 font-medium text-emerald-700 ring-1 ring-emerald-200">
            ✓ Verified from device{collected ? ` · ${collected}` : ''}
          </span>
          <span className="rounded-full bg-zinc-100 px-2.5 py-1 font-mono text-zinc-600">{card.id}</span>
          {card.demo && <span className="rounded-full bg-zinc-100 px-2.5 py-1 text-zinc-600">Sample listing</span>}
        </div>
        <div className="mt-4 flex items-start justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold leading-tight tracking-tight">{deviceTitle(d)}</h1>
            <p className="mt-1 text-sm text-zinc-500">{card.shopName}</p>
          </div>
          <GradeBadge grade={v.grade} score={v.score} size="lg" />
        </div>
        <div className="mt-5">
          <KeySpecs device={d} />
        </div>
        <div className="mt-5 flex flex-wrap items-end justify-between gap-3 border-t border-zinc-100 pt-4">
          <div>
            <div className="text-3xl font-bold tracking-tight">{formatPkr(card.listing.pricePkr)}</div>
            {card.listing.warrantyTerms && <div className="mt-0.5 text-sm text-zinc-600">Warranty: {card.listing.warrantyTerms}</div>}
          </div>
          {card.links.whatsappUrl && (
            <a href={card.links.whatsappUrl} target="_blank" rel="noreferrer" className="btn-green hidden px-5 py-3 text-base sm:inline-flex">
              Ask on WhatsApp
            </a>
          )}
        </div>
      </section>

      {/* Health */}
      <section className="panel p-5">
        <h2 className="mb-4 text-base font-semibold">Battery & storage</h2>
        <HealthBlock device={d} />
        {d.notes.map((n) => (
          <p key={n} className="mt-3 rounded-xl bg-amber-50 p-3 text-sm text-amber-800">
            {n}
          </p>
        ))}
      </section>

      {/* Condition */}
      <section className="panel p-5">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-base font-semibold">Physical condition</h2>
          <GradeBadge grade={v.grade} score={v.score} size="sm" />
        </div>
        {v.reasons.length > 0 ? (
          <ul className="space-y-1.5 text-sm">
            {v.reasons.map((r) => (
              <li key={r} className="flex gap-2">
                <span className="text-zinc-400">•</span>
                {r}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-zinc-500">Photos abhi check nahi hui.</p>
        )}
        {v.missingSides.length > 0 && (
          <p className="mt-3 text-xs text-zinc-500">Photo nahi li gayi: {v.missingSides.map((s) => STEP_INFO[s].short).join(', ')}</p>
        )}
        <div className="mt-5 grid gap-4 sm:grid-cols-2">
          {card.frames.map((f) => (
            <figure key={f.frameId}>
              <PhotoView frame={f} />
              <figcaption className="mt-1.5 text-xs text-zinc-600">
                <span className="font-semibold">{STEP_INFO[f.step].short}</span>
                {f.note ? ` · ${f.note}` : ''}
              </figcaption>
            </figure>
          ))}
        </div>
        <p className="mt-4 rounded-xl bg-zinc-50 p-3 text-xs text-zinc-600">
          AI-assisted visual check, confirmed by the shopkeeper. AI galat bhi ho sakta hai: kuch ghalat lage to dukaan ko batayein.
        </p>
      </section>

      {/* Full specs */}
      <section className="panel p-5">
        <h2 className="mb-2 text-base font-semibold">Full specs (read from the laptop)</h2>
        <FullSpecs device={d} />
        <div className="mt-4">
          <div className="mb-2 text-sm font-medium">Not checked</div>
          <NotCheckedList device={d} />
        </div>
      </section>

      <p className="px-1 text-xs text-zinc-400">
        Not tested: water damage, internal repairs. All data on this page is synthetic (demo).
      </p>

      {/* Sticky WhatsApp button on phones */}
      {card.links.whatsappUrl && (
        <div className="fixed inset-x-0 bottom-0 z-20 border-t border-zinc-200 bg-white/95 p-3 backdrop-blur sm:hidden">
          <a href={card.links.whatsappUrl} target="_blank" rel="noreferrer" className="btn-green w-full py-3.5 text-base">
            Ask on WhatsApp
          </a>
        </div>
      )}
    </div>
  );
}
