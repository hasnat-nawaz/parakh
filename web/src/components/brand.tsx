// Parakh visual language: logo, VERIFIED stamp, score badge, QR, buttons.
// Sizes are in rem so the whole site follows html { font-size: 90% } in index.css.
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { Check, ChevronDown, Laptop } from 'lucide-react';
import QRCode from 'qrcode';
import { formatPkr } from '../../../shared/format';
import type { Grade } from '../../../shared/types';

export const C = { fir: '#163300', sulu: '#9fe870', ink: '#0e0f0c', accent: '#e8590c', red: '#d61f2c', lightbox: '#f2f1ed' };
export const line = 'border-ink/10';
export const pill =
  'inline-flex items-center justify-center gap-2 rounded-full font-semibold whitespace-nowrap transition-[background-color,color,scale] duration-200 active:scale-[.97]';
export const btnLime = `${pill} h-12 px-6 bg-sulu text-fir hover:bg-sulu-dark`;
export const btnFir = `${pill} h-12 px-6 bg-fir text-sulu hover:bg-fir-dark`;
export const btnOutline = `${pill} h-12 px-6 border-[1.5px] border-ink text-ink hover:bg-ink/5`;
export const btnSoft = `${pill} h-10 px-4 bg-fir/8 text-fir hover:bg-fir/14`;
export const icon = { size: 18, strokeWidth: 1.75 };

/** Lime tile with camera corners around a check: "checked by camera". Same as the favicon. */
export function LogoMark({ size = 30 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden>
      <rect width="32" height="32" rx="9" fill={C.sulu} />
      <path d="M8 12V8h4M20 8h4v4M24 20v4h-4M12 24H8v-4" fill="none" stroke={C.fir} strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M11.5 16.5l3 3 6-7" fill="none" stroke={C.fir} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function Logo({ size = 'md', on = 'light' }: { size?: 'sm' | 'md'; on?: 'light' | 'dark' }) {
  return (
    <span className={`inline-flex items-center gap-2 ${on === 'dark' ? 'text-sulu' : 'text-fir'}`}>
      <LogoMark size={size === 'sm' ? 24 : 29} />
      <span className={`logo-type ${size === 'sm' ? 'text-[1.375rem]' : 'text-[1.6875rem]'}`}>Parakh</span>
    </span>
  );
}

/** Ink stamp: "VERIFIED" with "PARAKH · CHECKED · SEALED" around it. */
export function VerifiedStamp({ size = 180, className = '', color = C.fir }: { size?: number; className?: string; color?: string }) {
  const id = `ink${size}${color.slice(1)}`;
  const band = color === C.fir ? C.sulu : color === C.sulu ? C.fir : '#fff';
  return (
    <svg width={size} height={size} viewBox="0 0 200 200" className={className} role="img" aria-label="Verified">
      <defs>
        <filter id={id} x="-10%" y="-10%" width="120%" height="120%">
          <feTurbulence type="fractalNoise" baseFrequency=".9" numOctaves="2" seed="7" result="n" />
          <feDisplacementMap in="SourceGraphic" in2="n" scale="2" result="d" />
          <feTurbulence type="fractalNoise" baseFrequency=".06" numOctaves="2" seed="3" result="blot" />
          <feColorMatrix in="blot" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 -1.2 1.7" result="mask" />
          <feComposite in="d" in2="mask" operator="in" />
        </filter>
        <path id={`${id}-c`} d="M100,100 m-72,0 a72,72 0 1,1 144,0 a72,72 0 1,1 -144,0" />
      </defs>
      <g filter={`url(#${id})`} fill={color} stroke={color}>
        <circle cx="100" cy="100" r="94" fill="none" strokeWidth="5" />
        <circle cx="100" cy="100" r="84" fill="none" strokeWidth="1.5" />
        <circle cx="100" cy="100" r="58" fill="none" strokeWidth="1.5" />
        <text fontFamily="League Spartan" fontWeight="800" fontSize="13" stroke="none">
          <textPath href={`#${id}-c`} textLength="446" lengthAdjust="spacing">
            PARAKH · CHECKED · SEALED · PARAKH · CHECKED · SEALED ·
          </textPath>
        </text>
        <rect x="38" y="86" width="124" height="30" stroke="none" />
        <text x="100" y="109" textAnchor="middle" fontFamily="League Spartan" fontWeight="900" fontSize="24" fill={band} stroke="none">
          VERIFIED
        </text>
        <path d="M84 66l11 11 22-24" fill="none" strokeWidth="7" strokeLinecap="round" strokeLinejoin="round" />
      </g>
    </svg>
  );
}

export const GRADE_WORD: Record<Grade, string> = { A: 'Excellent', B: 'Good', C: 'Fair' };
const num = (v: number) => (Number.isInteger(v) ? String(v) : v.toFixed(1));

/** Condition: orange score pill (out of 10), the grade, and a bar filled to the score. */
export function ScoreBadge({ grade, score, size = 'md' }: { grade: Grade | null; score: number | null; size?: 'sm' | 'md' | 'lg' }) {
  if (!grade || score === null) return <span className={`font-semibold text-muted ${size === 'sm' ? 'text-sm' : ''}`}>Not graded yet</span>;
  const n =
    size === 'lg' ? 'text-[1.875rem] h-14 px-5' : size === 'md' ? 'text-[1.375rem] h-11 px-4' : 'text-[1.0625rem] h-8 px-3';
  return (
    <span className="inline-flex items-center gap-3" aria-label={`Grade ${grade}, ${num(score)} out of 10`}>
      <span className={`wn inline-flex items-center justify-center rounded-full bg-accent text-white tabular-nums ${n}`}>
        {/* League Spartan digits sit high in the line box: nudge them down so they look centred */}
        <span className="inline-flex translate-y-[0.1em] items-baseline gap-[0.12em] leading-none">
          {num(score)}
          <span className="text-[max(0.6em,0.8rem)] text-white/80">/10</span>
        </span>
      </span>
      <span className="flex flex-col gap-1.5">
        <span className={`font-semibold leading-none ${size === 'lg' ? 'text-lg' : size === 'md' ? 'text-base' : 'text-sm'}`}>
          Grade {grade}
          {size === 'lg' && <span className="font-medium text-muted"> · {GRADE_WORD[grade]}</span>}
        </span>
        <span className={`h-1.5 overflow-hidden rounded-full bg-ink/10 ${size === 'lg' ? 'w-28' : 'w-16'}`}>
          <span className="block h-full rounded-full bg-accent" style={{ width: `${(score / 10) * 100}%` }} />
        </span>
      </span>
    </span>
  );
}

export function WaIcon({ className = 'w-5 h-5' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="currentColor" aria-hidden>
      <path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2Zm0 18.2a8.2 8.2 0 0 1-4.2-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2Zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8s-.4-.1-.6.1-.7.8-.8 1-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.2-.4.2-.4.7-1.2.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 0 0-.7.3 3 3 0 0 0-.9 2.2 5.1 5.1 0 0 0 1.1 2.7 11.7 11.7 0 0 0 4.5 4c1.7.7 2.3.8 3.2.6a2.7 2.7 0 0 0 1.8-1.2 2.2 2.2 0 0 0 .1-1.3c0-.1-.2-.2-.4-.3Z" />
    </svg>
  );
}

/** Square photo tile, or an honest empty tile. */
export function Pic({ src, alt, className = '' }: { src: string | null; alt: string; className?: string }) {
  const [failed, setFailed] = useState(false);
  return (
    <div className={`@container aspect-square overflow-hidden bg-lightbox ${className}`}>
      {src && !failed ? (
        <img src={src} alt={alt} loading="lazy" className="h-full w-full object-cover" onError={() => setFailed(true)} />
      ) : (
        <div className="grid h-full w-full place-items-center">
          <div className="flex flex-col items-center gap-2 text-ink/30">
            <Laptop strokeWidth={1.25} className="h-[36cqw] max-h-11 w-[36cqw] max-w-11" />
            <span className="hidden text-xs font-medium text-faint @[140px]:block">No photo yet</span>
          </div>
        </div>
      )}
    </div>
  );
}

/** QR code drawn in the brand ink. `size` is the shown size in px. */
export function QR({ value, size = 64, dark = C.ink, light = '#ffffff', className = '' }: { value: string; size?: number; dark?: string; light?: string; className?: string }) {
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    QRCode.toDataURL(value, { margin: 1, width: size * 3, errorCorrectionLevel: 'M', color: { dark, light } })
      .then((d) => alive && setSrc(d))
      .catch(() => alive && setSrc(null));
    return () => {
      alive = false;
    };
  }, [value, size, dark, light]);
  return src ? (
    <img src={src} alt="QR code" width={size} height={size} className={`block ${className}`} style={{ width: size, height: size }} />
  ) : (
    <span className={`block rounded-md bg-ink/5 ${className}`} style={{ width: size, height: size }} />
  );
}

/** Round icon button with a label underneath. */
export function Action({ icon: ic, label, onClick, href, primary }: { icon: ReactNode; label: string; onClick?: () => void; href?: string; primary?: boolean }) {
  const inner = (
    <>
      <span
        className={`grid h-14 w-14 place-items-center rounded-full transition-colors ${primary ? 'bg-sulu text-fir group-hover:bg-sulu-dark' : 'bg-fir/8 text-fir group-hover:bg-fir/14'}`}
      >
        {ic}
      </span>
      <span className="text-sm font-semibold">{label}</span>
    </>
  );
  return href ? (
    <a href={href} target="_blank" rel="noopener noreferrer" className="group flex flex-col items-center gap-2">
      {inner}
    </a>
  ) : (
    <button type="button" onClick={onClick} className="group flex flex-col items-center gap-2">
      {inner}
    </button>
  );
}

/** Pill dropdown. */
export function Select<T extends string>({ value, options, onChange, label }: { value: T; options: [T, string][]; onChange: (v: T) => void; label: string }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const close = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    const esc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('keydown', esc);
    };
  }, []);
  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={label}
        className={`${pill} h-11 border-[1.5px] border-ink/20 bg-white pl-5 pr-4 hover:border-ink/50`}
      >
        {options.find((o) => o[0] === value)?.[1]} <ChevronDown size={16} strokeWidth={2} className={`transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && (
        <ul role="listbox" className="drop-in absolute right-0 z-30 mt-2 w-60 rounded-2xl bg-white p-2 shadow-[0_12px_32px_rgba(14,15,12,.14)]">
          {options.map(([k, l]) => (
            <li key={k}>
              <button
                type="button"
                role="option"
                aria-selected={k === value}
                onClick={() => {
                  onChange(k);
                  setOpen(false);
                }}
                className={`flex h-10 w-full items-center justify-between rounded-xl px-3 text-sm font-medium transition-colors ${k === value ? 'bg-sulu/40 text-fir' : 'hover:bg-ink/5'}`}
              >
                {l}
                {k === value && <Check size={16} strokeWidth={2.2} />}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export const delay = (ms: number) => ({ '--d': `${ms}ms` }) as CSSProperties;

/** Headline words that rise out of a mask one by one. */
export function Words({ text, start = 0, step = 70 }: { text: string; start?: number; step?: number }) {
  return (
    <>
      {text.split(' ').map((w, i) => (
        <span key={i}>
          <span className="word">
            <span style={{ '--d': `${start + i * step}ms` } as CSSProperties}>{w}</span>
          </span>{' '}
        </span>
      ))}
    </>
  );
}

/** Same price format as the bot, or "Ask the shop". */
export const rs = (v: number | null) => (v === null ? 'Ask the shop' : formatPkr(v));
