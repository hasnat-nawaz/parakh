// Public inspection card: what a buyer sees after scanning the QR. No login.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, BatteryMedium, ChevronDown, Cpu, Eye, Images, Laptop, RotateCcw, Share2, ShieldCheck } from 'lucide-react';
import { deviceTitle, ramText, storageText } from '../../../shared/format';
import { DEFECT_LABEL, STEP_INFO, type Defect, type FrameView, type PublicCard } from '../../../shared/types';
import { C, Action, Pic, QR, ScoreBadge, VerifiedStamp, WaIcon, btnLime, btnOutline, btnSoft, delay, icon, line, pill, rs } from '../components/brand';
import { FullSpecs, HealthBlock, NotCheckedList } from '../components/DeviceSpecs';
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
      <div className="mx-auto grid max-w-[73.75rem] grid-cols-1 gap-10 px-5 pb-16 pt-10 lg:grid-cols-[1fr_27.5rem] lg:gap-16 lg:px-10" aria-label="Loading">
        <div className="aspect-square rounded-[2rem] bg-lightbox" />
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
  const [open, setOpen] = useState(false);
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
    <div className="mx-auto max-w-[73.75rem] px-5 pb-16 pt-6 lg:px-10">
      <Link to="/shop" className={`${btnSoft} -ml-1`}>
        <ArrowLeft size={16} strokeWidth={2} /> All laptops
      </Link>

      <div className="mt-6 grid grid-cols-1 items-start gap-10 lg:grid-cols-[1fr_27.5rem] lg:gap-16">
        {/* Photos */}
        <section ref={photoRef} data-reveal="scale" className="scroll-mt-24 lg:sticky lg:top-24">
          <div className="relative">
            <div className="stamp-hit pointer-events-none absolute -right-3 -top-8 z-10 rotate-[12deg] sm:-right-7">
              <VerifiedStamp size={112} color={C.red} />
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
                className="aspect-square rounded-[2rem] bg-lightbox"
              />
            ) : (
              <Pic src={null} alt={title} className="rounded-[2rem]" />
            )}
          </div>
          {photos.length > 1 && (
            <div className="mt-3 grid grid-cols-6 gap-2">
              {photos.map((f) => {
                const n = f.defects.filter((x) => !x.removed).length;
                const on = frame?.frameId === f.frameId;
                return (
                  <button
                    type="button"
                    key={f.frameId}
                    onClick={() => setShot(f.frameId)}
                    aria-label={STEP_INFO[f.step].short}
                    className={`relative overflow-hidden rounded-2xl outline-2 outline-offset-2 transition-[outline-color] ${on ? 'outline outline-fir' : 'outline outline-transparent hover:outline-ink/15'}`}
                  >
                    <PhotoBoxes frame={f} alt={STEP_INFO[f.step].short} boxes={false} className="aspect-square bg-lightbox" />
                    {n > 0 && <span className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-accent ring-2 ring-white" />}
                  </button>
                );
              })}
            </div>
          )}
          {frame && (
            <p className="mt-3 text-center text-sm text-muted">
              {STEP_INFO[frame.step].label}
              {frame.note ? ` · ${frame.note}` : ''}
            </p>
          )}
        </section>

        {/* Facts */}
        <section className="flex flex-col gap-8">
          <div data-reveal style={delay(100)}>
            <span className={`${pill} h-9 bg-sulu px-4 text-sm text-fir`}>
              <ShieldCheck size={16} strokeWidth={2} /> Checked and approved by the shop
            </span>
            <h1 className="wd mt-5 text-[3.25rem] lg:text-[4.25rem]">{title}</h1>
            <div className="mt-3 text-muted">{[d.cpu, ramText(d), storageText(d)].filter(Boolean).join(' · ')}</div>
            <div className="mt-2 text-[0.95rem]">
              Sold by <span className="font-semibold">{c.shopName}</span>
              {c.demo && <span className="ml-2 rounded-full bg-ink/6 px-2 py-0.5 text-xs font-semibold text-muted">Sample listing</span>}
            </div>
            <div className="mt-6 flex flex-wrap items-center justify-between gap-5">
              <ScoreBadge grade={v.grade} score={v.score} size="lg" />
              <span className="wn text-[2.75rem] tabular-nums text-fir">{rs(c.listing.pricePkr)}</span>
            </div>
          </div>

          {/* Card proof and contact, right after the price */}
          <div data-reveal style={delay(220)} className="flex flex-col gap-3">
            <div className="flex items-center gap-5 rounded-3xl bg-fir p-6 text-white">
              <div className="shrink-0 rounded-2xl bg-white p-2">
                <QR value={c.links.cardUrl} size={80} />
              </div>
              <div className="min-w-0">
                <div className="font-mono text-xl font-bold text-sulu">{c.id}</div>
                <div className="mt-1 text-sm text-white/80">Approved {when(c.publishedAt)}</div>
                <div className="mt-1 text-sm text-white/60">Scan to open this card on any phone</div>
              </div>
            </div>
            {wa && (
              <a ref={waRef} href={wa} target="_blank" rel="noopener noreferrer" className={`${btnLime} w-full`}>
                <WaIcon /> Continue on WhatsApp
              </a>
            )}
          </div>

          <div className="flex justify-center gap-8 lg:justify-start">
            {photos.length > 0 && <Action icon={<Images {...icon} />} label="Photos" onClick={() => show(photos[0])} />}
            <Action icon={<Share2 {...icon} />} label="Share" onClick={share} />
            <Action icon={<ChevronDown {...icon} className={`transition-transform ${open ? 'rotate-180' : ''}`} />} label="Details" onClick={() => setOpen((o) => !o)} />
          </div>

          <div>
            <h2 className="text-lg font-semibold">{defects.length === 0 ? 'No defects found' : `${defects.length} ${defects.length === 1 ? 'defect' : 'defects'} found`}</h2>
            <ul className="mt-2">
              {defects.map((x) => (
                <li key={`${x.frame.frameId}-${x.id}`}>
                  <button
                    type="button"
                    onClick={() => show(x.frame)}
                    className="-mx-2 flex h-16 w-full items-center gap-3 rounded-2xl px-2 text-left transition-colors hover:bg-ink/[.04]"
                  >
                    <span className="grid h-10 w-10 place-items-center rounded-full bg-accent/12 text-accent">
                      <Eye size={18} strokeWidth={2} />
                    </span>
                    <span className="flex-1">
                      <span className="font-semibold">{defectName(x)}</span>
                      <span className="block text-sm text-muted">
                        {STEP_INFO[x.frame.step].short}
                        {x.where ? ` · ${x.where}` : ''}
                      </span>
                    </span>
                    {x.frame.imageUrl && <span className="text-sm font-semibold text-fir underline underline-offset-2">Show</span>}
                  </button>
                </li>
              ))}
              {(
                [
                  [<BatteryMedium {...icon} />, 'Battery Health', battery === null ? 'Not checked' : `${battery}%`],
                  [<Cpu {...icon} />, 'Processor', d.cpu ?? 'Not checked'],
                  [<ShieldCheck {...icon} />, 'Warranty', c.listing.warrantyTerms || 'Ask the shop'],
                ] as [ReactNode, string, string][]
              ).map(([ic, k, val]) => (
                <li key={k} className="flex min-h-16 items-center gap-3 py-2">
                  <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-ink/6 text-fir">{ic}</span>
                  <span className="flex-1 font-semibold">{k}</span>
                  <span className={`text-right ${k === 'Battery Health' ? 'tabular-nums' : ''} ${k === 'Battery Health' && battery !== null && battery < 80 ? 'font-semibold text-accent' : ''}`}>
                    {val}
                  </span>
                </li>
              ))}
            </ul>
            {d.notes.map((n) => (
              <p key={n} className="mt-2 rounded-2xl bg-accent/10 p-4 text-sm">
                {n}
              </p>
            ))}
            <p className="mt-3 text-sm text-faint">AI finds the defects and the shop checks them. AI can miss things: tell the shop if something looks wrong.</p>
          </div>

          <div className={`rounded-3xl border ${line}`}>
            <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} className="flex h-16 w-full items-center justify-between px-6 font-semibold">
              Full details <ChevronDown size={20} strokeWidth={2} className={`transition-transform duration-300 ${open ? 'rotate-180' : ''}`} />
            </button>
            <div className="drawer" data-open={open}>
              <div>
                <div className="space-y-6 px-6 pb-6">
                  <FullSpecs device={d} />
                  <div>
                    <div className="mb-3 text-sm font-semibold">Battery and storage</div>
                    <HealthBlock device={d} />
                  </div>
                  <div>
                    <div className="mb-2 text-sm font-semibold">Not checked</div>
                    <NotCheckedList device={d} />
                  </div>
                </div>
              </div>
            </div>
          </div>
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
