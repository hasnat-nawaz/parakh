// Public inspection card: what a buyer sees after scanning the QR. No login.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, Check, Eye, Laptop, Link2, RotateCcw } from 'lucide-react';
import { deviceTitle, ramText, storageText } from '../../../shared/format';
import { DEFECT_LABEL, STEP_INFO, type Defect, type FrameView, type PublicCard } from '../../../shared/types';
import { C, Pic, QR, ScoreBadge, VerifiedStamp, WaIcon, btnLime, btnOutline, icon, line, rs } from '../components/brand';
import { FullSpecs, HealthBlock } from '../components/DeviceSpecs';
import { PhotoBoxes } from '../components/PhotoBoxes';
import { toast } from '../components/ui';
import { api } from '../lib/api';
import { useLoad } from '../lib/useLoad';

export function defectName(d: Pick<Defect, 'type' | 'severity'>): string {
  if (d.type === 'scratch') return d.severity === 'light' ? 'Light scratch' : d.severity === 'heavy' ? 'Deep scratch' : 'Scratch';
  return DEFECT_LABEL[d.type];
}

const when = (iso: string | null) =>
  iso ? new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : 'Not yet';

export function CardPage() {
  const { id = '' } = useParams();
  const cardId = id.toUpperCase();
  const load = useLoad(cardId, () => api<PublicCard>(`/api/cards/${encodeURIComponent(cardId)}`));
  if (load.state === 'ready') return <CardView key={load.data.id} c={load.data} />;
  const notFound = load.state === 'error' && load.status === 404;
  if (load.state === 'loading')
    return (
      <div className="mx-auto grid max-w-[80rem] grid-cols-1 gap-8 px-5 pb-16 pt-6 lg:grid-cols-[minmax(0,1fr)_27rem] lg:gap-12 lg:px-10" aria-label="Loading">
        <div className="aspect-[4/3] rounded-3xl bg-lightbox lg:aspect-auto lg:h-[min(38rem,calc(100svh-16rem))]" />
        <div className="flex flex-col gap-4 pt-2">
          <div className="h-9 w-64 rounded-full bg-ink/[.05]" />
          <div className="h-16 w-full rounded-2xl bg-ink/[.05]" />
          <div className="h-6 w-40 rounded-full bg-ink/[.05]" />
        </div>
      </div>
    );
  return (
    <div className="mx-auto flex max-w-[35rem] flex-col items-center gap-4 px-5 pb-16 pt-24 text-center">
      <span className="grid h-14 w-14 place-items-center rounded-full bg-ink/6 text-fir">
        <Laptop {...icon} />
      </span>
      <h1 className="wd text-[2.5rem]">{notFound ? 'Card not found' : 'Could not load this card'}</h1>
      <p className="text-muted">{notFound ? `This laptop may be sold, or the card number (${cardId}) is wrong.` : load.state === 'error' ? load.error : ''}</p>
      <div className="mt-2 flex gap-3">
        {!notFound && (
          <button type="button" onClick={load.retry} className={btnOutline}>
            <RotateCcw size={16} strokeWidth={2} /> Try again
          </button>
        )}
        <Link to="/shop" className={btnLime}>
          See laptops for sale
        </Link>
      </div>
    </div>
  );
}

function CardView({ c }: { c: PublicCard }) {
  const d = c.device;
  const v = c.visual;
  const title = deviceTitle(d);
  const photos = c.frames.filter((f) => f.imageUrl);
  const [shot, setShot] = useState(photos[0]?.frameId ?? '');
  const photoRef = useRef<HTMLElement>(null);
  const waRef = useRef<HTMLAnchorElement>(null);
  const [waInView, setWaInView] = useState(true);
  const frame = photos.find((f) => f.frameId === shot) ?? photos[0];
  const defects = c.frames.flatMap((f) => f.defects.filter((x) => !x.removed).map((x) => ({ ...x, frame: f })));
  const battery = d.battery?.healthPct ?? null;
  const wa = c.links.whatsappUrl;
  // Phones: the sticky WhatsApp bar shows only when the inline button is off screen; the page makes room for it.
  useEffect(() => {
    const el = waRef.current;
    if (!el || !('IntersectionObserver' in window)) return;
    const io = new IntersectionObserver(([e]) => setWaInView(e.isIntersecting));
    io.observe(el);
    document.body.classList.add('has-wa-bar');
    return () => {
      io.disconnect();
      document.body.classList.remove('has-wa-bar');
    };
  }, [wa]);
  useEffect(() => {
    document.title = `${title} · Parakh ${c.id}`;
    return () => {
      document.title = 'Parakh';
    };
  }, [title, c.id]);

  const show = (f: FrameView) => {
    if (!f.imageUrl) return;
    setShot(f.frameId);
    if (window.innerWidth < 1024) photoRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };
  const share = () =>
    navigator.clipboard.writeText(c.links.cardUrl).then(
      () => toast('Link copied'),
      () => toast('Could not copy the link', 'error'),
    );

  return (
    <div className="mx-auto max-w-[80rem] px-5 pb-16 pt-5 lg:px-10">
      <div className="grid grid-cols-1 items-start gap-8 lg:grid-cols-[minmax(0,1fr)_27rem] lg:gap-12">
        {/* Photos: the big one, the others right under it, and what the AI saw */}
        <section ref={photoRef} className="scroll-mt-24 lg:sticky lg:top-24">
          <div className="relative">
            <div className="stamp-hit pointer-events-none absolute -right-2 -top-5 z-10 rotate-[12deg]">
              <VerifiedStamp size={96} color={C.red} />
            </div>
            {frame ? (
              <PhotoBoxes
                frame={frame}
                alt={`${title}, ${STEP_INFO[frame.step].short}`}
                label={(x) => (
                  <span className="absolute -left-0.5 -top-5 whitespace-nowrap rounded-full bg-accent px-1.5 text-[0.625rem] font-semibold leading-4 text-white">
                    {defectName(x)}
                  </span>
                )}
                className="aspect-[4/3] rounded-3xl bg-lightbox lg:aspect-auto lg:h-[min(38rem,calc(100svh-16rem))]"
              />
            ) : (
              <Pic src={null} alt={title} className="!aspect-[4/3] rounded-3xl lg:!aspect-auto lg:h-[min(38rem,calc(100svh-16rem))]" />
            )}
          </div>
          {photos.length > 1 && (
            <div className="-mx-1 mt-3 flex gap-2 overflow-x-auto px-1 pb-1">
              {photos.map((f) => {
                const n = f.defects.filter((x) => !x.removed).length;
                const on = frame?.frameId === f.frameId;
                return (
                  <button
                    type="button"
                    key={f.frameId}
                    onClick={() => setShot(f.frameId)}
                    aria-label={STEP_INFO[f.step].short}
                    aria-pressed={on}
                    className={`relative w-20 shrink-0 overflow-hidden rounded-xl outline-2 outline-offset-2 transition-[outline-color] ${on ? 'outline outline-fir' : 'outline outline-transparent hover:outline-ink/15'}`}
                  >
                    <PhotoBoxes frame={f} alt={STEP_INFO[f.step].short} boxes={false} className="aspect-square bg-lightbox" />
                    {n > 0 && <span className="absolute right-1 top-1 h-2 w-2 rounded-full bg-accent ring-2 ring-white" />}
                  </button>
                );
              })}
            </div>
          )}
          {frame && (
            <div className="mt-3 rounded-2xl border-l-4 border-fir bg-fir/[.05] px-4 py-3">
              <div className="text-[0.7rem] font-bold uppercase tracking-[0.08em] text-fir">{STEP_INFO[frame.step].label}</div>
              <p className="mt-0.5 text-[0.95rem] font-medium leading-snug text-ink">{frame.note ?? 'No notes for this photo.'}</p>
            </div>
          )}
        </section>

        {/* Facts: short header, contact, then every detail straight away */}
        <section className="flex flex-col gap-6">
          <div>
            <Link to="/shop" className="inline-flex items-center gap-1.5 text-sm font-semibold text-muted transition-colors hover:text-ink">
              <ArrowLeft size={15} strokeWidth={2} /> All laptops
            </Link>
            <h1 className="wd mt-3 text-[2.5rem] lg:text-[2.75rem]">{title}</h1>
            <div className="mt-2 text-sm text-muted">{[d.cpu, ramText(d), storageText(d)].filter(Boolean).join(' · ')}</div>
            <div className="mt-5 flex flex-wrap items-center justify-between gap-4">
              <span className="wn text-[2.25rem] tabular-nums text-fir">{rs(c.listing.pricePkr)}</span>
              {v.score !== null && <ScoreBadge score={v.score} size="md" />}
            </div>
          </div>

          <div className="flex items-center gap-4 rounded-3xl bg-fir p-4">
            <div className="shrink-0 rounded-xl bg-white p-1.5">
              <QR value={c.links.cardUrl} size={72} />
            </div>
            <div className="min-w-0 flex-1">
              {wa ? (
                <a ref={waRef} href={wa} target="_blank" rel="noopener noreferrer" className={`${btnLime} w-full`}>
                  <WaIcon /> Continue on WhatsApp
                </a>
              ) : (
                <div className="text-sm font-semibold text-white">Ask the shop about this laptop</div>
              )}
              <div className="mt-2 flex items-center justify-between gap-2 text-xs text-white/70">
                <span className="truncate">
                  <span className="font-mono font-semibold text-sulu">{c.id}</span> · approved {when(c.publishedAt)}
                </span>
                <button type="button" onClick={share} className="inline-flex shrink-0 items-center gap-1 font-semibold text-white/90 hover:text-white">
                  <Link2 size={13} strokeWidth={2} /> Copy link
                </button>
              </div>
            </div>
          </div>

          {v.score !== null && (
            <Block title={defects.length === 0 ? 'Condition: no defects found' : `Condition: ${defects.length} ${defects.length === 1 ? 'defect' : 'defects'} found`}>
              {defects.length === 0 ? (
                <p className="flex items-center gap-2 py-1 text-sm text-muted">
                  <Check size={16} strokeWidth={2.25} className="text-fir" /> The AI photo check found no damage, and the shop checked it.
                </p>
              ) : (
                <ul className="-mx-2">
                  {defects.map((x) => (
                    <li key={`${x.frame.frameId}-${x.id}`}>
                      <button
                        type="button"
                        onClick={() => show(x.frame)}
                        className="flex w-full items-center gap-3 rounded-xl px-2 py-1.5 text-left text-sm transition-colors hover:bg-ink/[.04]"
                      >
                        <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-accent/12 text-accent">
                          <Eye size={15} strokeWidth={2} />
                        </span>
                        <span className="flex-1">
                          <span className="font-semibold">{defectName(x)}</span>
                          <span className="text-muted">
                            {' '}
                            · {STEP_INFO[x.frame.step].short}
                            {x.where ? `, ${x.where}` : ''}
                          </span>
                        </span>
                        {x.frame.imageUrl && <span className="text-xs font-semibold text-fir underline underline-offset-2">Show</span>}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              {d.notes.map((n) => (
                <p key={n} className="mt-2 rounded-xl bg-accent/10 p-3 text-sm">
                  {n}
                </p>
              ))}
            </Block>
          )}

          <Block title="Seller">
            <Row k="Sold by" v={c.shopName} extra={c.demo ? 'Sample listing' : undefined} />
            <Row k="Warranty" v={c.listing.warrantyTerms || 'Ask the shop'} />
            {battery !== null && <Row k="Battery health" v={`${battery}%`} warn={battery < 80} />}
          </Block>

          <Block title="Full specs">
            <FullSpecs device={d} hideUnknown />
          </Block>

          {(battery !== null || d.battery?.cycles != null || d.disks.length > 0) && (
            <Block title="Battery and storage">
              <HealthBlock device={d} hideUnknown />
            </Block>
          )}
        </section>
      </div>

      {/* Phones: WhatsApp always in reach */}
      {wa && !waInView && (
        <div className={`sheet-in fixed inset-x-0 bottom-0 z-20 border-t bg-white/95 p-3 backdrop-blur sm:hidden ${line}`}>
          <a href={wa} target="_blank" rel="noopener noreferrer" className={`${btnLime} w-full`}>
            <WaIcon /> Continue on WhatsApp
          </a>
        </div>
      )}
    </div>
  );
}

function Block({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className={`border-t pt-5 ${line}`}>
      <h2 className="mb-2 text-[0.8rem] font-bold uppercase tracking-[0.08em] text-muted">{title}</h2>
      {children}
    </div>
  );
}

function Row({ k, v, extra, warn = false }: { k: string; v: string; extra?: string; warn?: boolean }) {
  return (
    <div className="flex items-baseline justify-between gap-4 py-1.5 text-sm">
      <span className="text-muted">{k}</span>
      <span className={`text-right font-semibold ${warn ? 'text-accent' : ''}`}>
        {v}
        {extra && <span className="ml-2 rounded-full bg-ink/6 px-2 py-0.5 text-xs font-semibold text-muted">{extra}</span>}
      </span>
    </div>
  );
}
