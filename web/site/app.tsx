// Parakh, in a Wise-style visual language (Parakh's own logo, copy and content).
// Phase 1: static design only. Motion comes after the user approves these screens.
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { Link, Navigate, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import {
  ArrowLeft, ArrowRight, EyeOff, BatteryMedium, Camera, Check, ChevronDown, Copy, ExternalLink, Eye, Hash, Images, Laptop, Lock,
  Cpu, LogOut, MemoryStick, Pause, Play, QrCode, RotateCcw, ScanSearch, Share2, ShieldCheck, Signal, Smartphone, X,
} from 'lucide-react'
import { AnnotatedShot } from './shared/AnnotatedShot'
import { BRAND_ROWS, type Brand } from './shared/brands'
import { CARD, DEVICES, HERO, SHOP, STEPS, coverStep, deviceByCard, maskImei, rs, waLink, type Defect, type Device, type Step } from './shared/data'
import { defectLabel, score, scoreWord } from './shared/grading'
import { useScanSim } from './shared/useScanSim'
import { defectName, getAdminCard, getAdminCards, getAuth, getPublicCard, getPublicCards, login, logout, makeListing, publishCard, toHeroCard, unpublishCard, useLoad, type HeroCard, type Load } from './shared/api'
import { deviceTitle, ramText, screenText, storageText } from './shared/api-format'
import { PhotoBoxes } from './shared/PhotoBoxes'
import { STEP_INFO, type AdminCard, type CardSummary, type PublicCard } from './shared/api-types'
import { QR, useReview, useToast } from './shared/ui'

/* ───────────── Tokens ───────────── */
const C = { fir: '#163300', sulu: '#9fe870', ink: '#0e0f0c', orange: '#e8590c', red: '#d61f2c', lightbox: '#f2f1ed' }
const line = 'border-[#0e0f0c]/12'
const I = { size: 18, strokeWidth: 1.75 }
const pill = 'inline-flex items-center justify-center gap-2 rounded-full font-semibold transition-[background-color,color,scale] duration-200 active:scale-[.97]'
const btnLime = `${pill} h-12 px-6 bg-[#9fe870] text-[#163300] hover:bg-[#80e142]`
const btnFir = `${pill} h-12 px-6 bg-[#163300] text-[#9fe870] hover:bg-[#0f2400]`
const btnOutline = `${pill} h-12 px-6 border-[1.5px] border-[#0e0f0c] text-[#0e0f0c] hover:bg-[#0e0f0c]/5`
const btnSoft = `${pill} h-10 px-4 bg-[#16330014] text-[#163300] hover:bg-[#16330024]`
const field = `w-full h-14 px-4 rounded-[10px] border border-[#0e0f0c]/40 bg-white text-lg outline-none transition-colors focus:border-[#0e0f0c] focus:border-2`

const photoFor = (d: Device, step: Step) => (step === coverStep(d) ? d.photo : undefined)
const cardHref = (d: Device) => `/c/${d.cardId ?? 'PK-7F3K2'}`
const scoreOf = (d: Device) => score(d.defects, d.battery)
/** "2 light scratches" when every defect is the same kind, "3 found" when mixed, "None" when clean. */
const defectSummary = (list: Defect[]) => {
  if (!list.length) return 'None'
  const kinds = [...new Set(list.map(defectLabel))]
  if (kinds.length > 1) return `${list.length} found`
  const k = kinds[0], plural = list.length > 1 && !k.endsWith('s') ? (k.endsWith('scratch') ? 'es' : 's') : ''
  return `${list.length} ${k}${plural}`
}

const boxClass = (_d: Defect, off: boolean) =>
  off ? 'border-2 border-dashed border-[#0e0f0c]/30 rounded-md' : 'border-2 border-[#e8590c] rounded-md bg-[#e8590c]/[.04]'
const boxLabel = (d: Defect, off: boolean) =>
  off ? null : <span className="absolute -top-5 -left-0.5 whitespace-nowrap bg-[#e8590c] text-white text-[10px] font-semibold leading-4 px-1.5 rounded-full">{defectLabel(d)}</span>

/* ───────────── Logo (three options; A is used in the app) ───────────── */
type LogoKind = 'A' | 'B' | 'C'
export function LogoMark({ kind = 'A', size = 32, on = 'light' }: { kind?: LogoKind; size?: number; on?: 'light' | 'dark' }) {
  const tile = on === 'dark' ? C.sulu : C.sulu
  const ink = C.fir
  if (kind === 'B') {
    // Seal rosette with a check: "verified" as the brand
    const pts = Array.from({ length: 24 }, (_, i) => {
      const r = i % 2 ? 13.2 : 15.5, a = (i / 24) * Math.PI * 2
      return `${16 + r * Math.cos(a)},${16 + r * Math.sin(a)}`
    }).join(' ')
    return (
      <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden>
        <polygon points={pts} fill={on === 'dark' ? C.sulu : ink} />
        <path d="M10.5 16.5l3.6 3.6 7.4-8" fill="none" stroke={on === 'dark' ? ink : C.sulu} strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    )
  }
  if (kind === 'C') {
    // Lowercase p whose bowl is a camera lens
    return (
      <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden>
        <circle cx="16" cy="16" r="16" fill={tile} />
        <rect x="9" y="9" width="4.2" height="17" rx="2.1" fill={ink} />
        <circle cx="17.5" cy="14" r="6.6" fill="none" stroke={ink} strokeWidth="4.2" />
        <circle cx="17.5" cy="14" r="1.6" fill={ink} />
      </svg>
    )
  }
  // A: viewfinder corners around a check, "checked by camera"
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden>
      <rect width="32" height="32" rx="9" fill={tile} />
      <path d="M8 12V8h4M20 8h4v4M24 20v4h-4M12 24H8v-4" fill="none" stroke={ink} strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M11.5 16.5l3 3 6-7" fill="none" stroke={ink} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

export function Logo({ kind = 'A', size = 'md', on = 'light' }: { kind?: LogoKind; size?: 'sm' | 'md' | 'lg' | 'xl'; on?: 'light' | 'dark' }) {
  const m = size === 'xl' ? 96 : size === 'lg' ? 52 : size === 'sm' ? 26 : 32
  const t = size === 'xl' ? 'text-[88px]' : size === 'lg' ? 'text-[46px]' : size === 'sm' ? 'text-[22px]' : 'text-[27px]'
  const color = on === 'dark' ? 'text-[#9fe870]' : 'text-[#163300]'
  return (
    <span className={`inline-flex items-center ${size === 'xl' ? 'gap-5' : size === 'lg' ? 'gap-3' : 'gap-2'} ${color}`}>
      <LogoMark kind={kind} size={m} on={on} />
      <span className={`logo-type ${t} ${kind === 'B' ? 'uppercase' : ''}`}>Parakh</span>
    </span>
  )
}

/** Ink stamp. Used as a graphic, never as decoration noise. */
export function VerifiedStamp({ size = 200, className = '', color = C.fir }: { size?: number; className?: string; color?: string }) {
  const id = `ink${size}${color.slice(1)}`
  return (
    <svg width={size} height={size} viewBox="0 0 200 200" className={className} aria-label="Verified">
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
          <textPath href={`#${id}-c`} textLength="446" lengthAdjust="spacing">PARAKH · CHECKED · SEALED · PARAKH · CHECKED · SEALED ·</textPath>
        </text>
        <rect x="38" y="86" width="124" height="30" stroke="none" />
        <text x="100" y="109" textAnchor="middle" fontFamily="League Spartan" fontWeight="900" fontSize="24" fill={color === C.fir ? C.sulu : color === C.sulu ? C.fir : '#fff'} stroke="none">VERIFIED</text>
        <path d="M84 66l11 11 22-24" fill="none" strokeWidth="7" strokeLinecap="round" strokeLinejoin="round" />
      </g>
    </svg>
  )
}

/** Condition out of 5: orange number pill + plain word + a bar filled to the score. */
export function ScoreBadge({ v, size = 'md' }: { v: number; size?: 'sm' | 'md' | 'lg' }) {
  const n = size === 'lg' ? 'text-[30px] h-14 px-5 [--ny:0.1em]' : size === 'md' ? 'text-[22px] h-11 px-4 [--ny:0.1em]' : 'text-[17px] h-8 px-3 [--ny:0.1em]'
  return (
    <span className="inline-flex items-center gap-3" aria-label={`Condition ${v} out of 5, ${scoreWord(v)}`}>
      <span className={`wn inline-flex items-center justify-center rounded-full bg-[#e8590c] text-white tabular-nums ${n}`}>
        {/* League Spartan digits sit high in their line box: nudge the number and "/5" down together so they look centred */}
        <span className="inline-flex items-baseline gap-[0.12em] leading-none translate-y-[var(--ny)]">
          {v.toFixed(1)}<span className="text-[max(0.62em,13px)] text-white/80">/5</span>
        </span>
      </span>
      <span className="flex flex-col gap-1.5">
        <span className={`font-semibold leading-none ${size === 'lg' ? 'text-lg' : size === 'md' ? 'text-base' : 'text-sm'}`}>{scoreWord(v)}</span>
        <span className={`h-1.5 rounded-full bg-[#0e0f0c]/10 overflow-hidden ${size === 'lg' ? 'w-28' : 'w-16'}`}>
          <span className="block h-full rounded-full bg-[#e8590c]" style={{ width: `${(v / 5) * 100}%` }} />
        </span>
      </span>
    </span>
  )
}

export function WaIcon({ className = 'w-5 h-5' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="currentColor" aria-hidden>
      <path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2Zm0 18.2a8.2 8.2 0 0 1-4.2-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2Zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8s-.4-.1-.6.1-.7.8-.8 1-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.2-.4.2-.4.7-1.2.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 0 0-.7.3 3 3 0 0 0-.9 2.2 5.1 5.1 0 0 0 1.1 2.7 11.7 11.7 0 0 0 4.5 4c1.7.7 2.3.8 3.2.6a2.7 2.7 0 0 0 1.8-1.2 2.2 2.2 0 0 0 .1-1.3c0-.1-.2-.2-.4-.3Z" />
    </svg>
  )
}

/** One square size for every listing. A real photo, or an honest empty tile. Never a reused photo. */
const Photo = ({ d, className = '' }: { d: Device; className?: string }) => (
  <div className={`@container aspect-square overflow-hidden bg-[#f2f1ed] ${className}`}>
    {d.photo ? <img src={d.photo} alt={`${d.make} ${d.model}`} loading="lazy" className="w-full h-full object-cover" /> : (
      <div className="w-full h-full grid place-items-center">
        <div className="flex flex-col items-center gap-2 text-[#0e0f0c]/30">
          {d.type === 'laptop' ? <Laptop strokeWidth={1.25} className="w-[36cqw] h-[36cqw] max-w-11 max-h-11" /> : <Smartphone strokeWidth={1.25} className="w-[36cqw] h-[36cqw] max-w-11 max-h-11" />}
          <span className="hidden @[140px]:block text-xs font-medium text-[#6a6c6a]">Photo coming</span>
        </div>
      </div>
    )}
  </div>
)

/** The same square tile for a photo URL from the backend, or an honest empty tile. */
const Pic = ({ src, alt, className = '' }: { src: string | null; alt: string; className?: string }) => (
  <div className={`@container aspect-square overflow-hidden bg-[#f2f1ed] ${className}`}>
    {src ? <img src={src} alt={alt} loading="lazy" className="w-full h-full object-cover" /> : (
      <div className="w-full h-full grid place-items-center">
        <div className="flex flex-col items-center gap-2 text-[#0e0f0c]/30">
          <Laptop strokeWidth={1.25} className="w-[36cqw] h-[36cqw] max-w-11 max-h-11" />
          <span className="hidden @[140px]:block text-xs font-medium text-[#6a6c6a]">No photo yet</span>
        </div>
      </div>
    )}
  </div>
)

/** Round icon button with a label underneath (from the app's account screen pattern). */
const Action = ({ icon, label, onClick, to, primary }: { icon: ReactNode; label: string; onClick?: () => void; to?: string; primary?: boolean }) => {
  const circle = <span className={`w-14 h-14 rounded-full grid place-items-center transition-colors ${primary ? 'bg-[#9fe870] text-[#163300] group-hover:bg-[#80e142]' : 'bg-[#16330014] text-[#163300] group-hover:bg-[#16330024]'}`}>{icon}</span>
  const inner = <>{circle}<span className="text-sm font-semibold">{label}</span></>
  if (to && /^https?:/.test(to)) return <a href={to} target="_blank" rel="noopener noreferrer" className="group flex flex-col items-center gap-2">{inner}</a>
  return to
    ? <Link to={to} className="group flex flex-col items-center gap-2">{inner}</Link>
    : <button onClick={onClick} className="group flex flex-col items-center gap-2">{inner}</button>
}

function Select<T extends string>({ value, options, onChange, label }: { value: T; options: [T, string][]; onChange: (v: T) => void; label: string }) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const close = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false) }
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('mousedown', close); document.addEventListener('keydown', esc)
    return () => { document.removeEventListener('mousedown', close); document.removeEventListener('keydown', esc) }
  }, [])
  return (
    <div ref={ref} className="relative">
      <button onClick={() => setOpen(o => !o)} aria-haspopup="listbox" aria-expanded={open} aria-label={label}
        className={`${pill} h-11 pl-5 pr-4 border-[1.5px] border-[#0e0f0c]/20 bg-white hover:border-[#0e0f0c]/50`}>
        {options.find(o => o[0] === value)?.[1]} <ChevronDown size={16} strokeWidth={2} />
      </button>
      {open && (
        <ul role="listbox" className="absolute right-0 mt-2 w-60 bg-white rounded-2xl shadow-[0_12px_32px_rgba(14,15,12,.14)] p-2 z-30">
          {options.map(([k, l]) => (
            <li key={k}>
              <button role="option" aria-selected={k === value} onClick={() => { onChange(k); setOpen(false) }}
                className={`w-full h-10 px-3 rounded-xl text-sm font-medium flex items-center justify-between transition-colors ${k === value ? 'bg-[#9fe870]/40 text-[#163300]' : 'hover:bg-[#0e0f0c]/5'}`}>
                {l}{k === value && <Check size={16} strokeWidth={2.2} />}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

function SiteHeader() {
  return (
    <header className="sticky top-0 z-20 bg-white header-edge">
      <div className="scroll-progress absolute left-0 right-0 bottom-0 h-[3px] bg-[#9fe870]" aria-hidden="true" />
      <div className="max-w-[1280px] mx-auto px-5 lg:px-10 h-[72px] flex items-center justify-between">
        <div className="flex items-center gap-8">
          <Link to="/"><Logo /></Link>
          <nav className="hidden md:flex gap-6 text-[15px] font-semibold text-[#163300]">
            <a href="/#stock" className="hover:underline underline-offset-4">Buy</a>
            <a href="/#how" className="hover:underline underline-offset-4">How it works</a>
          </nav>
        </div>
        <div className="flex items-center gap-2">
          <Link to={getAuth() ? '/shop' : '/login'} className="hidden sm:inline-flex h-10 px-4 items-center text-[15px] font-semibold text-[#163300] rounded-full hover:bg-[#16330014] transition-colors">{getAuth() ? 'My shop' : 'Seller login'}</Link>
          <a href="/#stock" className={`${btnLime} h-10 px-5 text-[15px]`}>Browse</a>
        </div>
      </div>
    </header>
  )
}

/* ───────────── Hero card (static front face; flip comes in the motion phase) ───────────── */
function ParakhCard({ c }: { c: HeroCard }) {
  const href = `/c/${c.id}`
  return (
    <div className="relative w-full max-w-[420px]">
    <div key={c.id} className="stamp-hit absolute -top-10 -right-6 sm:-right-10 z-10 rotate-[12deg] pointer-events-none">
      <VerifiedStamp size={124} color={C.red} />
    </div>
    <div className="w-full rounded-[32px] bg-white shadow-[0_24px_64px_rgba(14,15,12,.16)] overflow-hidden">
      <div className="bg-[#163300] px-6 pt-6 pb-5 relative">
        <div className="wd text-[28px] text-[#9fe870] pr-24">Checked and sealed</div>
        <div className="mt-4 bg-white rounded-2xl p-2 pr-4 flex items-center gap-3">
          <Pic src={c.photo} alt={c.title} className="w-12 rounded-xl" />
          <div className="flex-1 min-w-0">
            <div className="font-semibold truncate">{c.title}</div>
            <div className="text-sm text-[#454745]">{c.storage ?? 'Storage not checked'}</div>
          </div>
          <span className="font-mono text-xs font-bold text-[#163300] bg-[#9fe870] rounded-full px-3 h-7 flex items-center">{c.id}</span>
        </div>
      </div>
      <div className="px-6 pt-5 pb-6">
        <div className="flex items-center justify-between">
          <span className="text-sm text-[#454745]">Condition</span>
          {c.score === null ? <span className="font-semibold">Not scored yet</span> : <ScoreBadge v={c.score} size="md" />}
        </div>
        <div className="mt-4 flex flex-col gap-2 text-[15px]">
          {[[<BatteryMedium size={16} strokeWidth={2} />, 'Battery Health', c.battery === null ? 'Not checked' : `${c.battery}%`], [<MemoryStick size={16} strokeWidth={2} />, 'RAM', c.ram ?? 'Not checked'], [<Eye size={16} strokeWidth={2} />, 'Defects', c.defects]].map(([ic, k, val]) => (
            <div key={k as string} className="flex items-center justify-between">
              <span className="flex items-center gap-3 text-[#454745]"><span className="w-7 h-7 rounded-full bg-[#0e0f0c]/6 grid place-items-center text-[#163300]">{ic}</span>{k}</span>
              <span className="font-semibold tabular-nums">{val}</span>
            </div>
          ))}
        </div>
        <div className={`mt-4 pt-4 border-t ${line} flex items-end justify-between`}>
          <div>
            <div className="text-sm text-[#454745]">Price</div>
            <div className="wn text-[38px] text-[#163300] tabular-nums mt-1">{c.price === null ? 'Ask the shop' : rs(c.price)}</div>
          </div>
          <QR value={`${window.location.origin}${href}`} dark={C.ink} size={64} />
        </div>
        <Link to={href} className={`${btnLime} w-full mt-5`}>Open card</Link>
      </div>
    </div>
    </div>
  )
}

/** Same footprint as the hero card, for loading, empty and error. */
function HeroNote({ children }: { children: ReactNode }) {
  return (
    <div className="w-full max-w-[420px] h-[520px] rounded-[32px] bg-[#0e0f0c]/[.04] grid place-items-center p-8 text-center">
      <div className="flex flex-col items-center gap-4 text-[#454745]">{children}</div>
    </div>
  )
}

/* ───────────── Brand belt ───────────── */
/** Wordmark-only glyphs are wide and thin, so they get more of the tile. */
const WORDMARK = new Set(['Samsung', 'Lenovo', 'OPPO', 'vivo', 'Nokia', 'Honor', 'LG', 'Acer', 'ASUS', 'Sony'])
function BrandTile({ b }: { b: Brand }) {
  const white = b.bg.toLowerCase() === '#ffffff'
  const glyph = WORDMARK.has(b.name) ? 'w-[52px] h-[52px] lg:w-[66px] lg:h-[66px]' : 'w-9 h-9 lg:w-11 lg:h-11'
  return (
    <span className="shrink-0 flex items-center gap-5 pr-16 lg:pr-24">
      <span className={`w-16 h-16 lg:w-20 lg:h-20 rounded-[18px] lg:rounded-[22px] grid place-items-center ${white ? 'border border-[#0e0f0c]/10' : ''}`} style={{ background: b.bg }}>
        <svg viewBox="0 0 24 24" className={glyph} fill={b.fg} aria-hidden="true"><path d={b.path} /></svg>
      </span>
      <span className="text-[32px] lg:text-[44px] font-semibold tracking-[-0.02em] text-[#0e0f0c] whitespace-nowrap">{b.name}</span>
    </span>
  )
}

const LAPTOP_BRANDS = ['Apple', 'Dell', 'HP', 'Lenovo', 'ASUS', 'Acer', 'Samsung', 'Huawei', 'LG', 'Honor', 'Xiaomi', 'Google']
const ALL_BRANDS = BRAND_ROWS.flat()
const LAPTOP_PICK = LAPTOP_BRANDS.map(n => ALL_BRANDS.find(b => b.name === n)).filter((b): b is Brand => !!b)
const LAPTOP_ROWS = [LAPTOP_PICK.slice(0, 4), LAPTOP_PICK.slice(4, 8), LAPTOP_PICK.slice(8, 12)]
function BrandBelt() {
  const dur = ['70s', '84s', '76s']
  return (
    <section className="py-16 lg:py-24 overflow-hidden" aria-label="Brands we check">
      <h2 data-reveal="mask" className="wd text-[40px] lg:text-[56px] text-center px-5"><Words text="Every brand. Same checkup." /></h2>
      <div className="belt-wrap mt-10 lg:mt-14 flex flex-col gap-6 lg:gap-8 [mask-image:linear-gradient(90deg,transparent,#000_8%,#000_92%,transparent)]">
        {LAPTOP_ROWS.map((row, i) => (
          <div key={i} data-reveal={i % 2 ? 'right' : 'left'} style={delay(i * 120)}>
          <div className={`belt flex w-max ${i % 2 ? 'belt-rev' : ''}`} style={{ '--dur': dur[i] } as CSSProperties}>
            {[0, 1].map(copy => (
              <div key={copy} className="flex" aria-hidden={copy === 1}>
                {[...row, ...row].map((b, j) => <BrandTile key={j} b={b} />)}
              </div>
            ))}
          </div>
          </div>
        ))}
      </div>
    </section>
  )
}

/** Hero card: every 3 to 5 s it flips edge-on, swaps to the next laptop at the halfway point, and flips back. */
function FlippingCard({ cards }: { cards: HeroCard[] }) {
  const [i, setI] = useState(0)
  const [spin, setSpin] = useState(0)
  useEffect(() => {
    if (cards.length < 2) return
    let t1 = 0, t2 = 0
    const next = () => {
      t1 = window.setTimeout(() => {
        setSpin(s => s + 1)
        t2 = window.setTimeout(() => setI(x => (x + 1) % cards.length), 500) // swap while edge-on
        next()
      }, 3000 + Math.random() * 2000)
    }
    next()
    return () => { clearTimeout(t1); clearTimeout(t2) }
  }, [cards.length])
  return (
    <div key={spin} className={`w-full flex justify-center ${spin ? 'card-spin' : ''}`}>
      <ParakhCard c={cards[i % cards.length]} />
    </div>
  )
}

/** Loads the full card for each laptop in stock, then flips through the ones with a photo. */
function HeroCards({ ids }: { ids: string[] }) {
  const load = useLoad(ids.join(','), async signal => (await Promise.all(ids.map(id => getPublicCard(id, signal)))).map(toHeroCard))
  if (load.state === 'loading') return <HeroNote><span className="font-semibold">Loading laptops</span></HeroNote>
  if (load.state === 'error') return <HeroNote><span>{load.error}</span><button onClick={load.retry} className={btnSoft}><RotateCcw size={16} strokeWidth={2} /> Try again</button></HeroNote>
  const withPhoto = load.data.filter(c => c.photo)
  const cards = withPhoto.length ? withPhoto : load.data
  return <FlippingCard cards={cards} />
}

function Hero({ cat }: { cat: Load<CardSummary[]> & { retry: () => void } }) {
  if (cat.state === 'loading') return <HeroNote><span className="font-semibold">Loading laptops</span></HeroNote>
  if (cat.state === 'error') return <HeroNote><span>{cat.error}</span><button onClick={cat.retry} className={btnSoft}><RotateCcw size={16} strokeWidth={2} /> Try again</button></HeroNote>
  if (!cat.data.length) return <HeroNote><Laptop size={32} strokeWidth={1.5} /><span className="font-semibold">No laptops for sale yet</span></HeroNote>
  return <HeroCards ids={cat.data.map(c => c.id)} />
}

/** Headline words that rise out of a mask one by one. */
const Words = ({ text, start = 0, step = 70 }: { text: string; start?: number; step?: number }) => (
  <>{text.split(' ').map((w, i) => <span key={i}><span className="word"><span style={{ '--d': `${start + i * step}ms` } as CSSProperties}>{w}</span></span>{' '}</span>)}</>
)
const delay = (ms: number) => ({ '--d': `${ms}ms` } as CSSProperties)

/* ───────────── Landing ───────────── */
type Price = 'all' | 'u50' | '50-150' | '150-250' | 'o250'
const PRICE: [Price, string][] = [['all', 'Any price'], ['u50', 'Under Rs 50,000'], ['50-150', 'Rs 50,000 to 1,50,000'], ['150-250', 'Rs 1,50,000 to 2,50,000'], ['o250', 'Over Rs 2,50,000']]
const inPrice = (p: number | null, k: Price) =>
  k === 'all' || p === null ? k === 'all' : (k === 'u50' && p < 50000) || (k === '50-150' && p >= 50000 && p < 150000) || (k === '150-250' && p >= 150000 && p < 250000) || (k === 'o250' && p >= 250000)

export function Landing() {
  const [price, setPrice] = useState<Price>('all')
  const cat = useLoad('catalog', getPublicCards)
  const stock = cat.state === 'ready' ? cat.data.filter(c => inPrice(c.pricePkr, price)) : []
  const sample = cat.state === 'ready' && cat.data[0] ? `/c/${cat.data[0].id}` : '/#stock'
  return (
    <div className="min-h-screen bg-white text-[#0e0f0c] overflow-x-clip">
      <SiteHeader />

      {/* Hero */}
      <section className="max-w-[1280px] mx-auto px-5 lg:px-10 pt-12 lg:pt-12 pb-16 grid grid-cols-1 lg:grid-cols-[1fr_420px] gap-12 lg:gap-20 items-center">
        <div className="hero-away">
          <h1 data-reveal="mask" className="wd text-[56px] sm:text-[80px] lg:text-[112px]"><Words text="Buy used. Know what you get." /></h1>
          <p data-reveal style={delay(380)} className="text-lg lg:text-xl text-[#454745] mt-6 max-w-[34rem]">Every laptop is checked by camera. Every defect is shown. The result is sealed in a card you can scan.</p>
          <div data-reveal style={delay(480)} className="flex flex-wrap gap-3 mt-8">
            <a href="#stock" className={btnLime}>Browse laptops</a>
            <Link to={sample} className={btnOutline}>See a sample report</Link>
          </div>
        </div>
        <div data-reveal="scale" style={delay(250)} className="justify-self-center w-full flex justify-center"><Hero cat={cat} /></div>
      </section>

      {/* Trust row */}
      <section className="max-w-[1280px] mx-auto px-5 lg:px-10">
        <div className={`border-t ${line} pt-10 pb-20 grid grid-cols-1 md:grid-cols-3 gap-10`}>
          {[
            [<Camera {...I} />, 'Checked by camera', 'Six photos of every side. Each defect is boxed.'],
            [<Lock {...I} />, 'Sealed, can’t be edited', 'Once the shop seals the card, nobody can change it.'],
            [<WaIcon className="w-[18px] h-[18px]" />, 'Ask the shop', 'One tap opens WhatsApp with the card number.'],
          ].map(([ic, t, s], i) => (
            <div key={t as string} data-reveal style={delay(i * 120)}>
              <span className="w-12 h-12 rounded-full bg-[#0e0f0c]/6 grid place-items-center text-[#163300]">{ic}</span>
              <div className="font-semibold text-xl mt-4">{t}</div>
              <p className="text-[#454745] mt-2">{s}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Lime band: comparison */}
      <section className="bg-[#9fe870]">
        <div className="max-w-[1280px] mx-auto px-5 lg:px-10 py-20 lg:py-28 text-center">
          <h2 className="scroll-zoom wd text-[48px] sm:text-[64px] lg:text-[88px] text-[#163300]">Never buy blind again</h2>
          <p data-reveal className="text-lg text-[#163300] mt-5 max-w-[36rem] mx-auto">A seller's word is not proof. A sealed card is.</p>
          <div data-reveal="scale" className="mt-10 bg-white rounded-[32px] p-4 sm:p-8 max-w-[880px] mx-auto text-left flex flex-col gap-3">
            {[
              ['A seller says “like new”', 'No proof', 58],
              ['Photos the seller picked', 'Defects hidden', 70],
              ['Parakh card', 'Every defect, sealed', 100],
              ['Paper warranty slip', 'Easy to lose', 46],
            ].map(([t, val, w], i) => {
              const hero = t === 'Parakh card'
              return (
                <div key={t as string} data-reveal="left" style={{ ...delay(200 + i * 130), '--w': `${w}%` } as CSSProperties} className={`h-16 rounded-full flex items-center justify-between gap-4 pl-3 pr-6 w-full sm:w-[var(--w)] ${hero ? 'bg-[#9fe870]' : 'bg-[#0e0f0c]/6'}`}>
                  <span className="flex items-center gap-3 font-semibold whitespace-nowrap">
                    <span className={`shrink-0 w-11 h-11 rounded-full grid place-items-center ${hero ? 'bg-[#163300]' : 'bg-white'}`}>{hero ? <LogoMark size={24} on="dark" /> : <X size={18} strokeWidth={2} className="text-[#6a6c6a]" />}</span>
                    {t}
                  </span>
                  <span className={hero ? 'wd text-[18px] sm:text-[26px] text-[#163300] text-right' : 'text-[#454745] font-medium whitespace-nowrap'}>{val}</span>
                </div>
              )
            })}
          </div>
        </div>
      </section>

      {/* Stock */}
      <section id="stock" className="scroll-mt-[72px]">
        <div className="max-w-[1280px] mx-auto px-5 lg:px-10 py-20 lg:py-28">
          <div className="flex flex-wrap gap-5 items-end justify-between">
            <h2 data-reveal="mask" className="wd text-[48px] lg:text-[72px]"><Words text="In stock" /></h2>
            <div data-reveal style={delay(150)} className="flex flex-wrap gap-2">
              <Select label="Price range" value={price} options={PRICE} onChange={setPrice} />
            </div>
          </div>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 lg:gap-6 mt-10">
            {cat.state === 'loading' && [0, 1, 2, 3].map(i => (
              <div key={i} className="rounded-[24px] bg-[#0e0f0c]/[.03] p-3" aria-hidden="true">
                <div className="aspect-square rounded-[16px] bg-[#0e0f0c]/[.05]" />
                <div className="h-[132px]" />
              </div>
            ))}
            {cat.state === 'error' && (
              <div className="col-span-full py-12 flex flex-col items-center gap-4 text-center">
                <p className="text-[#454745]">Could not load laptops. {cat.error}</p>
                <button onClick={cat.retry} className={btnSoft}><RotateCcw size={16} strokeWidth={2} /> Try again</button>
              </div>
            )}
            {stock.map((c, i) => (
              <Link key={c.id} to={`/c/${c.id}`} data-reveal style={delay((i % 4) * 90)} className="group block">
                <span className="lift block rounded-[24px] bg-[#0e0f0c]/[.03] p-3 hover:bg-[#0e0f0c]/[.06]">
                <Pic src={c.thumbUrl} alt={c.title} className="rounded-[16px]" />
                <div className="px-1 pt-4 pb-1">
                  {c.score === null ? <span className="text-sm font-semibold text-[#454745]">Not scored yet</span> : <ScoreBadge v={c.score} size="sm" />}
                  <div className="font-semibold text-[17px] mt-3">{c.title}</div>
                  <div className="text-sm text-[#454745] mt-1">{[c.storage, c.batteryPct === null ? null : `Battery Health ${c.batteryPct}%`].filter(Boolean).join(' · ')}</div>
                  <div className="wn text-[22px] text-[#163300] tabular-nums mt-3">{c.pricePkr === null ? 'Ask the shop' : rs(c.pricePkr)}</div>
                </div>
                </span>
              </Link>
            ))}
            {cat.state === 'ready' && stock.length === 0 && (
              <p className="col-span-full text-[#454745] py-12 text-center">{cat.data.length ? 'Nothing in this price range' : 'No laptops for sale yet'}</p>
            )}
          </div>
        </div>
      </section>

      {/* Brands we check: three belts that loop with no seam */}
      <BrandBelt />

      {/* How it works */}
      <section id="how" className="max-w-[1280px] mx-auto px-5 lg:px-10 pb-20 lg:pb-28 scroll-mt-[72px]">
        <h2 data-reveal="mask" className="wd text-[48px] lg:text-[72px]"><Words text="Scan. Score. Seal." step={140} /></h2>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 lg:gap-6 mt-10">
          {[
            [<Camera size={26} strokeWidth={1.75} />, 'Scan', 'The shop puts the laptop in a light box and takes six photos.', 'bg-[#9fe870]', 'text-[#163300]'],
            [<ScanSearch size={26} strokeWidth={1.75} />, 'Score', 'Each defect is boxed. Battery Health is read. You get a score out of 5.', 'bg-[#163300]', 'text-[#9fe870]'],
            [<QrCode size={26} strokeWidth={1.75} />, 'Seal', 'The card is locked and gets a QR. Scan it any time to check.', 'bg-[#0e0f0c]/6', 'text-[#163300]'],
          ].map(([ic, t, s, bg, fg], i) => (
            <div key={t as string} data-reveal style={delay(i * 140)}>
            <div className={`parallax rounded-[32px] p-8 min-h-[320px] flex flex-col ${bg} ${fg}`}>
              <span className={`w-14 h-14 rounded-full grid place-items-center ${t === 'Score' ? 'bg-[#9fe870] text-[#163300]' : 'bg-white text-[#163300]'}`}>{ic}</span>
              <div className="wd text-[56px] mt-auto">{t}</div>
              <p className={`mt-3 text-[17px] ${t === 'Score' ? 'text-white/85' : 'text-[#163300]'}`}>{s}</p>
            </div>
            </div>
          ))}
        </div>
      </section>

      {/* Fir finale */}
      <section className="px-3 lg:px-5 pb-5">
        <div className="scroll-panel relative bg-[#163300] rounded-[32px] lg:rounded-[40px] px-6 pt-36 pb-20 lg:pb-24 text-center mt-24">
          <div className="absolute left-1/2 -translate-x-1/2 -top-24 rotate-[-10deg]"><div className="stamp-scroll"><VerifiedStamp size={220} color={C.sulu} /></div></div>
          <h2 data-reveal="mask" className="wd text-[48px] sm:text-[72px] lg:text-[104px] text-[#9fe870]"><Words text="Proof you can scan" step={90} /></h2>
          <p data-reveal style={delay(300)} className="text-lg text-white/85 mt-6 max-w-[32rem] mx-auto">Shops that seal their cards sell faster. Buyers stop guessing.</p>
          <div data-reveal style={delay(420)} className="flex flex-wrap gap-3 justify-center mt-8">
            <Link to="/login" className={btnLime}>Sell with Parakh</Link>
            <Link to={sample} className={`${pill} h-12 px-6 border-[1.5px] border-[#9fe870] text-[#9fe870] hover:bg-[#9fe870]/10`}>See a sample report</Link>
          </div>
        </div>
      </section>

      <footer className="max-w-[1280px] mx-auto px-5 lg:px-10 py-12 flex flex-wrap gap-6 items-center justify-between text-sm text-[#454745]">
        <Logo size="sm" />
        <div className="flex gap-6 font-semibold text-[#163300]">
          <a href="/#stock">Buy</a><a href="/#how">How it works</a><Link to="/login">Seller login</Link>
        </div>
      </footer>
    </div>
  )
}

/* ───────────── Seller login ───────────── */
/** Sends a seller to /login when there is no login yet, and back here after. */
export function RequireSeller({ children }: { children: ReactNode }) {
  if (!getAuth()) return <Navigate to={`/login?next=${encodeURIComponent(window.location.pathname)}`} replace />
  return <>{children}</>
}

export function Login() {
  const nav = useNavigate()
  const [params] = useSearchParams()
  const next = params.get('next')?.startsWith('/') ? params.get('next')! : '/shop'
  const [name, setName] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const ok = name.trim().length > 0 && password.length > 0 && !busy
  const submit = async () => {
    setBusy(true); setError('')
    try {
      await login(name, password)
      nav(next, { replace: true })
    } catch (err) {
      setError((err as Error).message || 'Could not log in.')
      setBusy(false)
    }
  }
  if (getAuth()) return <Navigate to={next} replace />
  return (
    <div className="min-h-screen bg-white text-[#0e0f0c] flex flex-col">
      <header className="h-[72px] px-5 lg:px-10 flex items-center justify-between">
        <Link to="/"><Logo /></Link>
        <Link to="/" aria-label="Close" className="w-10 h-10 rounded-full grid place-items-center hover:bg-[#0e0f0c]/6 transition-colors"><X {...I} /></Link>
      </header>
      <main className="flex-1 grid place-items-center px-5 pb-16">
        <form onSubmit={e => { e.preventDefault(); if (ok) submit() }} className="w-full max-w-[440px]">
          <h1 className="wd text-[56px] lg:text-[72px] text-center">Welcome back</h1>
          <p className="text-center text-[#454745] mt-4">Seller login for shops on Parakh</p>
          <label className="block mt-10 text-sm text-[#454745]">Username
            <input value={name} onChange={e => { setName(e.target.value); setError('') }} autoComplete="username" autoCapitalize="none" spellCheck={false} className={`${field} mt-2`} />
          </label>
          <label className="block mt-5 text-sm text-[#454745]">Password
            <input value={password} onChange={e => { setPassword(e.target.value); setError('') }} type="password" autoComplete="current-password" className={`${field} mt-2 ${error ? 'border-[#d61f2c]' : ''}`} />
          </label>
          {error && <p role="alert" className="mt-3 text-sm font-semibold text-[#d61f2c]">{error}</p>}
          <button type="submit" disabled={!ok} className={`${btnLime} w-full mt-8 disabled:opacity-50 disabled:hover:bg-[#9fe870]`}>{busy ? 'Logging in' : 'Log in'}</button>
          <p className="text-center text-sm text-[#454745] mt-6">New shop? <a href="#" className="font-semibold text-[#163300] underline underline-offset-2">Ask to join</a></p>
        </form>
      </main>
    </div>
  )
}

/* ───────────── Scanner (step bar on top, like a checkout flow) ───────────── */
export function Scan() {
  const s = useScanSim()
  if (s.complete) {
    return (
      <div className="min-h-[100dvh] bg-[#163300] text-white flex flex-col">
        <header className="h-[72px] px-5 lg:px-10 flex items-center justify-between">
          <Logo on="dark" />
          <Link to="/shop" aria-label="Close" className="w-10 h-10 rounded-full bg-white/10 grid place-items-center"><X {...I} /></Link>
        </header>
        <main className="flex-1 flex flex-col items-center justify-center text-center px-5 pb-10">
          <VerifiedStamp size={180} color={C.sulu} className="rotate-[-10deg]" />
          <h1 className="wd text-[64px] lg:text-[96px] text-[#9fe870] mt-8">Check complete</h1>
          <p className="text-lg text-white/85 mt-4">{s.found.length === 0 ? 'No defects found' : `${s.found.length} ${s.found.length === 1 ? 'defect' : 'defects'} found`} · Battery Health {HERO.battery}%. Review the boxes, then seal.</p>
          <div className="w-full max-w-[400px] mt-10 flex flex-col gap-3">
            <Link to="/shop" className={btnLime}><Lock size={16} strokeWidth={2} /> Review &amp; seal</Link>
            <button onClick={s.restart} className={`${pill} h-12 text-[#9fe870] hover:bg-white/5`}><RotateCcw size={16} strokeWidth={2} /> Scan again</button>
          </div>
        </main>
      </div>
    )
  }
  return (
    <div className="min-h-[100dvh] bg-white text-[#0e0f0c] flex flex-col">
      <header className={`h-[72px] shrink-0 px-5 lg:px-10 grid grid-cols-[auto_1fr_auto] items-center gap-6 border-b ${line}`}>
        <Link to="/shop" className="hidden md:block"><Logo /></Link>
        <Link to="/shop" className="md:hidden"><LogoMark size={30} /></Link>
        <ol className="flex justify-center gap-0 max-w-[620px] w-full mx-auto">
          {STEPS.map((st, i) => (
            <li key={st.key} className="flex-1 flex flex-col items-center gap-1.5 relative">
              <span className={`h-[3px] w-full ${i <= s.stepIdx ? 'bg-[#163300]' : 'bg-[#0e0f0c]/12'}`} />
              <span className={`hidden sm:block text-xs ${i === s.stepIdx ? 'font-semibold text-[#0e0f0c]' : 'text-[#6a6c6a]'}`}>{st.short}</span>
            </li>
          ))}
        </ol>
        <Link to="/shop" aria-label="Close" className="w-10 h-10 rounded-full grid place-items-center hover:bg-[#0e0f0c]/6 transition-colors"><X {...I} /></Link>
      </header>

      <main className="flex-1 w-full max-w-[560px] mx-auto px-5 py-6 lg:py-10 flex flex-col">
        <div className="text-sm text-[#454745]">Step {s.stepIdx + 1} of 6</div>
        <h1 className="wd text-[44px] lg:text-[60px] mt-2">{s.step.title}</h1>
        {s.step.hint && <p className="text-[#454745] mt-3">{s.step.hint}</p>}

        <AnnotatedShot step={s.step.key} device={HERO} photo={photoFor(HERO, s.step.key)} defects={s.visible} backdrop={C.lightbox} boxClass={boxClass} label={boxLabel}
          className="mt-6 flex-1 min-h-[320px] max-h-[460px] rounded-[24px] bg-[#f2f1ed]">
          <span className={`absolute top-4 left-4 ${pill} h-9 px-4 text-sm ${s.sharp ? 'bg-[#9fe870] text-[#163300]' : 'bg-[#e8590c] text-white'}`}>
            {s.sharp ? <><Check size={16} strokeWidth={2.4} /> Sharp</> : 'Hold still'}
          </span>
          <span className="absolute top-4 right-4 h-9 px-3 rounded-full bg-white text-sm font-semibold flex items-center gap-1.5">
            {[0, 1, 2].map(i => <span key={i} className={`w-2 h-2 rounded-full ${i < s.frames ? 'bg-[#163300]' : 'bg-[#0e0f0c]/15'}`} />)}
          </span>
          {(s.step.key === 'imei' || s.step.key === 'battery') && s.frames > 0 && (
            <div className="absolute bottom-4 left-4 right-4 rounded-2xl bg-white px-4 h-14 flex items-center justify-between shadow-[0_8px_24px_rgba(14,15,12,.12)]">
              {s.step.key === 'imei' ? <span className="font-mono">{maskImei(HERO.imeiLast4)}</span> : <span className="font-semibold">Battery Health {HERO.battery}%</span>}
              <span className="w-8 h-8 rounded-full bg-[#9fe870] text-[#163300] grid place-items-center"><Check size={16} strokeWidth={2.6} /></span>
            </div>
          )}
        </AnnotatedShot>

        <div className="mt-6 grid grid-cols-[auto_1fr] gap-3">
          <button onClick={s.toggle} aria-label={s.running ? 'Pause' : 'Play'} className={`${pill} w-12 h-12 border-[1.5px] border-[#0e0f0c] text-[#0e0f0c] hover:bg-[#0e0f0c]/5`}>{s.running ? <Pause size={18} strokeWidth={2} /> : <Play size={18} strokeWidth={2} />}</button>
          <button onClick={s.skip} className={btnLime}>{s.step.key === 'battery' ? 'Skip' : 'Continue'}</button>
        </div>
      </main>
    </div>
  )
}

/* ───────────── Modal ───────────── */
function Modal({ open, onClose, children }: { open: boolean; onClose: () => void; children: ReactNode }) {
  useEffect(() => {
    if (!open) return
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    document.addEventListener('keydown', esc)
    return () => document.removeEventListener('keydown', esc)
  }, [open, onClose])
  if (!open) return null
  return (
    <div className="fixed inset-0 z-50 grid place-items-end sm:place-items-center sm:p-5">
      <div className="absolute inset-0 bg-[#0e0f0c]/50" onClick={onClose} />
      <div role="dialog" aria-modal="true" className="relative w-full sm:max-w-[440px] bg-white rounded-t-[32px] sm:rounded-[32px] p-8">
        <button onClick={onClose} aria-label="Close" className="absolute top-5 right-5 w-10 h-10 rounded-full grid place-items-center hover:bg-[#0e0f0c]/6 transition-colors"><X {...I} /></button>
        {children}
      </div>
    </div>
  )
}

/* ───────────── Shop (seller) ───────────── */
/** "Just now", "5 min ago", "3 hours ago", "Yesterday", "4 days ago". */
const ago = (iso: string) => {
  const m = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000))
  if (m < 1) return 'Just now'
  if (m < 60) return `${m} min ago`
  const h = Math.round(m / 60)
  if (h < 24) return `${h} ${h === 1 ? 'hour' : 'hours'} ago`
  const d = Math.round(h / 24)
  return d === 1 ? 'Yesterday' : `${d} days ago`
}

/** Plain-English warnings before sealing (the backend's own warnings are in Roman Urdu). */
const sealWarnings = (c: AdminCard) => [
  ...(c.visual.missingSides.length ? [`No photo of: ${c.visual.missingSides.map(x => STEP_INFO[x].short).join(', ')}`] : []),
  ...(c.visual.pendingCount ? [`${c.visual.pendingCount} ${c.visual.pendingCount === 1 ? 'photo is' : 'photos are'} still being checked by AI`] : []),
  ...(c.visual.failedCount ? [`${c.visual.failedCount} ${c.visual.failedCount === 1 ? 'photo' : 'photos'} failed the AI check`] : []),
]

const rowStatus = (x: CardSummary) =>
  x.status === 'published' ? `Sealed · ${x.id}` : x.pendingCount ? 'AI is checking photos' : x.photoCount ? `Ready to check · ${ago(x.updatedAt)}` : `Waiting for photos · ${ago(x.createdAt)}`

/* ───────────── Shop (seller) ───────────── */
export function Shop() {
  const nav = useNavigate()
  const list = useLoad('admin-cards', getAdminCards)
  const [picked, setPicked] = useState<string | null>(null)
  if (list.state === 'error' && list.status === 401) return <Navigate to="/login?next=%2Fshop" replace />
  const cards = list.state === 'ready' ? [...list.data].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)) : []
  const toReview = cards.filter(x => x.status !== 'published'), sealed = cards.filter(x => x.status === 'published')
  const selected = picked && cards.some(x => x.id === picked) ? picked : (toReview[0] ?? sealed[0])?.id ?? null
  const groups: [string, CardSummary[], string][] = [['To review', toReview, 'Nothing to review. Run the Parakh check on a laptop to add one.'], ['Sealed', sealed, 'No sealed laptops yet']]
  return (
    <div className="min-h-screen lg:h-screen bg-white text-[#0e0f0c] flex flex-col">
      <header className={`h-[72px] shrink-0 px-5 lg:px-10 flex items-center justify-between border-b ${line}`}>
        <div className="flex items-center gap-8">
          <Link to="/"><Logo /></Link>
          <nav className="hidden sm:flex gap-1 text-[15px] font-semibold text-[#163300]">
            <span className="h-10 px-4 rounded-full bg-[#9fe870] flex items-center">Review</span>
            <Link to="/scan" className="h-10 px-4 rounded-full flex items-center hover:bg-[#16330014] transition-colors">New scan</Link>
          </nav>
        </div>
        <button onClick={() => { logout(); nav('/login') }} className={`${btnSoft}`}><LogOut size={16} strokeWidth={2} /> Log out</button>
      </header>

      <div className="flex-1 grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_480px] min-h-0">
        <div className="lg:overflow-auto px-5 lg:px-10 py-8">
          {list.state === 'loading' && <p className="text-[#454745] py-12">Loading your laptops</p>}
          {list.state === 'error' && (
            <div className="py-12 flex flex-col items-start gap-4">
              <p className="text-[#454745]">Could not load your laptops. {list.error}</p>
              <button onClick={list.retry} className={btnSoft}><RotateCcw size={16} strokeWidth={2} /> Try again</button>
            </div>
          )}
          {list.state === 'ready' && groups.map(([title, rows, empty]) => (
            <section key={title} className="mb-10">
              <h2 className="wd text-[40px]">{title}</h2>
              {rows.length === 0 && <p className="text-[#454745] mt-4">{empty}</p>}
              <ul className="mt-4 flex flex-col">
                {rows.map((x, i) => {
                  const on = x.id === selected
                  return (
                    <li key={x.id} data-reveal style={delay(i * 60)}>
                      <button onClick={() => setPicked(x.id)} className={`w-full text-left flex items-center gap-4 p-3 rounded-[20px] transition-colors ${on ? 'bg-[#9fe870]/35' : 'hover:bg-[#0e0f0c]/[.04]'}`}>
                        <Pic src={x.thumbUrl} alt={x.title} className="w-16 rounded-[14px] shrink-0" />
                        <div className="flex-1 min-w-0">
                          <div className="font-semibold">{x.title}</div>
                          <div className="text-sm text-[#454745]">{rowStatus(x)}</div>
                        </div>
                        {x.score !== null && <ScoreBadge v={x.score} size="sm" />}
                      </button>
                    </li>
                  )
                })}
              </ul>
            </section>
          ))}
        </div>

        <aside className={`border-t lg:border-t-0 lg:border-l ${line} lg:overflow-auto px-5 lg:px-8 py-8`}>
          {selected
            ? <ShopDetail key={selected} id={selected} onChanged={list.retry} />
            : list.state === 'ready' && <p className="text-[#454745] text-center py-12">Pick a laptop to see it here</p>}
        </aside>
      </div>
    </div>
  )
}

function ShopDetail({ id, onChanged }: { id: string; onChanged: () => void }) {
  const detail = useLoad(id, signal => getAdminCard(id, signal))
  const [card, setCard] = useState<AdminCard | null>(null)
  const [price, setPrice] = useState('')
  const [warranty, setWarranty] = useState('')
  const [confirming, setConfirming] = useState(false)
  const [busy, setBusy] = useState<'' | 'seal' | 'hide' | 'ad'>('')
  const [error, setError] = useState('')
  const toast = useToast()
  const loaded = detail.state === 'ready' ? detail.data : null
  useEffect(() => {
    if (!loaded) return
    setCard(loaded)
    setPrice(loaded.listing.pricePkr ? String(loaded.listing.pricePkr) : '')
    setWarranty(loaded.listing.warrantyTerms)
  }, [loaded])

  if (detail.state === 'loading' || (detail.state === 'ready' && !card)) return <p className="text-[#454745] text-center py-12">Loading</p>
  if (detail.state === 'error') return (
    <div className="py-12 flex flex-col items-center gap-4 text-center">
      <p className="text-[#454745]">{detail.error}</p>
      <button onClick={detail.retry} className={btnSoft}><RotateCcw size={16} strokeWidth={2} /> Try again</button>
    </div>
  )
  const c = card!
  const d = c.device
  const title = deviceTitle(d)
  const sealedNow = c.status === 'published'
  const photos = c.frames.filter(f => f.imageUrl)
  const priceNum = Number(price.replace(/\D/g, ''))
  const battery = d.battery?.healthPct
  const warnings = sealWarnings(c)
  const run = async (kind: 'seal' | 'hide' | 'ad', fn: () => Promise<void>) => {
    setBusy(kind); setError('')
    try { await fn() } catch (err) { setError((err as Error).message || 'Something went wrong.') }
    setBusy('')
  }
  const seal = () => run('seal', async () => {
    const r = await publishCard(c, priceNum, warranty.trim())
    setCard(r.card); setConfirming(false); onChanged(); toast.show('Sealed. Buyers can see it now')
  })
  const hide = () => run('hide', async () => { setCard(await unpublishCard(c.id)); onChanged(); toast.show('Hidden from buyers') })
  const copyAd = () => run('ad', async () => {
    const text = await makeListing(c.id)
    await navigator.clipboard.writeText(text).then(() => toast.show('Ad copied'), () => toast.show('Ad is ready, but copy did not work'))
  })
  const share = () => navigator.clipboard.writeText(c.links.cardUrl).then(() => toast.show('Link copied'), () => toast.show('Could not copy the link'))

  return (
    <div className="flex flex-col gap-8">
      <div className="text-center">
        <Pic src={photos[0]?.imageUrl ?? null} alt={title} className="w-28 mx-auto rounded-[24px]" />
        <div className="font-semibold text-xl mt-4">{title}</div>
        <div className="text-[#454745] text-sm mt-1">{[storageText(d), ramText(d)].filter(Boolean).join(' · ') || 'Specs not checked'}</div>
        <div className="mt-4 flex justify-center">{c.visual.score === null ? <span className="font-semibold text-[#454745]">Not scored yet</span> : <ScoreBadge v={c.visual.score} size="lg" />}</div>
      </div>
      <div className="flex justify-center gap-6">
        {sealedNow
          ? <><Action icon={<Copy {...I} />} label={busy === 'ad' ? 'Writing' : 'Copy ad'} onClick={copyAd} /><Action icon={<Share2 {...I} />} label="Share" onClick={share} /><Action icon={<EyeOff {...I} />} label={busy === 'hide' ? 'Hiding' : 'Hide'} onClick={hide} /><Action icon={<ExternalLink {...I} />} label="Open card" to={`/c/${c.id}`} primary /></>
          : <><Action icon={<Lock {...I} />} label="Seal" onClick={() => { setError(''); setConfirming(true) }} primary /><Action icon={<Camera {...I} />} label="Add photos" to="/scan" /></>}
      </div>
      {error && !confirming && <p role="alert" className="-mt-4 text-sm font-semibold text-[#d61f2c] text-center">{error}</p>}
      <div>
        <h3 className="font-semibold text-lg">Photos</h3>
        {photos.length === 0
          ? <p className="text-sm text-[#454745] mt-2">No photos yet. Add the 6 photos to get a score.</p>
          : (
            <div className="grid grid-cols-3 gap-2 mt-3">
              {photos.map(f => (
                <div key={f.frameId}>
                  <PhotoBoxes frame={f} alt={STEP_INFO[f.step].short} boxClass="border-2 border-[#e8590c] rounded-md bg-[#e8590c]/[.04]"
                    label={x => <span className="absolute -top-5 -left-0.5 whitespace-nowrap bg-[#e8590c] text-white text-[10px] font-semibold leading-4 px-1.5 rounded-full">{defectName(x.type, x.severity)}</span>}
                    className="aspect-square rounded-[14px] bg-[#f2f1ed]" />
                  <div className="text-xs text-center text-[#454745] mt-1">{STEP_INFO[f.step].short}{f.status === 'pending' ? ' · checking' : f.status === 'failed' ? ' · failed' : ''}</div>
                </div>
              ))}
            </div>
          )}
      </div>
      <div>
        <h3 className="font-semibold text-lg">Details</h3>
        <ul className="mt-2">
          {[[<BatteryMedium {...I} />, 'Battery Health', battery == null ? 'Not checked' : `${battery}%`], [<Hash {...I} />, 'Serial', d.serialLast4 ? `••${d.serialLast4}` : 'Not checked'], [<Cpu {...I} />, 'Processor', d.cpu ?? 'Not checked']].map(([ic, k, val]) => (
            <li key={k as string} className="h-14 flex items-center gap-3">
              <span className="w-10 h-10 rounded-full bg-[#0e0f0c]/6 grid place-items-center text-[#163300]">{ic}</span>
              <span className="flex-1 font-semibold">{k}</span>
              <span className={`text-right ${k === 'Battery Health' ? 'tabular-nums' : ''} ${k === 'Battery Health' && battery != null && battery < 80 ? 'text-[#e8590c] font-semibold' : ''}`}>{val}</span>
            </li>
          ))}
        </ul>
      </div>
      <label className="text-sm text-[#454745]">Price (Rs)
        <input value={price} onChange={e => setPrice(e.target.value.replace(/[^\d,]/g, ''))} disabled={sealedNow} inputMode="numeric" placeholder="For example 85000" className={`${field} mt-2 tabular-nums disabled:bg-[#0e0f0c]/[.03]`} />
      </label>
      <label className="text-sm text-[#454745] -mt-4">Warranty
        <input value={warranty} onChange={e => setWarranty(e.target.value)} disabled={sealedNow} maxLength={300} placeholder="For example 7 days checking warranty" className={`${field} mt-2 disabled:bg-[#0e0f0c]/[.03]`} />
      </label>

      <Modal open={confirming} onClose={() => !busy && setConfirming(false)}>
        <div className="wd text-[40px]">Seal &amp; publish?</div>
        <p className="text-[#454745] mt-4">{title} · {c.visual.score === null ? 'Not scored' : `${c.visual.score.toFixed(1)}/5`} · {priceNum ? rs(priceNum) : 'No price'}</p>
        <p className="text-[#454745] mt-1">You checked the photos and boxes. Buyers will see this card. You can hide it later.</p>
        {warnings.length > 0 && (
          <ul className="mt-4 rounded-2xl bg-[#e8590c]/10 p-4 text-sm text-[#0e0f0c] flex flex-col gap-1">
            {warnings.map(w => <li key={w}>{w}</li>)}
          </ul>
        )}
        {!priceNum && <p className="mt-4 text-sm font-semibold text-[#d61f2c]">Add a price first</p>}
        {error && <p role="alert" className="mt-4 text-sm font-semibold text-[#d61f2c]">{error}</p>}
        <div className="flex flex-col gap-3 mt-8">
          <button onClick={seal} disabled={!priceNum || busy === 'seal'} className={`${btnLime} disabled:opacity-50 disabled:hover:bg-[#9fe870]`}><Lock size={16} strokeWidth={2} /> {busy === 'seal' ? 'Sealing' : 'Seal & publish'}</button>
          <button onClick={() => setConfirming(false)} disabled={busy === 'seal'} className={btnOutline}>Keep editing</button>
        </div>
      </Modal>
      {toast.msg && <div className="fixed bottom-6 left-1/2 -translate-x-1/2 bg-[#163300] text-[#9fe870] font-semibold text-sm rounded-full px-5 h-11 flex items-center z-50">{toast.msg}</div>}
    </div>
  )
}

/* ───────────── Public card (opened from the QR) ───────────── */
const when = (iso: string | null) =>
  iso ? new Date(iso).toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit', hour12: true }) : 'Not yet'

function CardHeader() {
  return (
    <header className="h-[72px] px-5 lg:px-10 flex items-center justify-between max-w-[1280px] mx-auto">
      <Link to="/#stock" aria-label="Back" className="w-10 h-10 rounded-full bg-[#0e0f0c]/6 grid place-items-center hover:bg-[#0e0f0c]/10 transition-colors"><ArrowLeft {...I} /></Link>
      <Link to="/"><Logo /></Link>
      <span className="w-10" />
    </header>
  )
}

/** Public card page: /c/:cardId, loaded from the backend. */
export function Card() {
  const { cardId = '' } = useParams()
  const load = useLoad(cardId, signal => getPublicCard(cardId, signal))
  if (load.state === 'ready') return <CardView key={load.data.id} c={load.data} />
  const notFound = load.state === 'error' && load.status === 404
  return (
    <div className="min-h-screen bg-white text-[#0e0f0c]">
      <CardHeader />
      {load.state === 'loading' ? (
        <main className="max-w-[1180px] mx-auto px-5 lg:px-10 pt-4 pb-16 grid grid-cols-1 lg:grid-cols-[1fr_440px] gap-10 lg:gap-16" aria-label="Loading">
          <div className="aspect-square rounded-[32px] bg-[#f2f1ed]" />
          <div className="flex flex-col gap-4 pt-2">
            <div className="h-9 w-64 rounded-full bg-[#0e0f0c]/[.05]" />
            <div className="h-16 w-full rounded-2xl bg-[#0e0f0c]/[.05]" />
            <div className="h-6 w-40 rounded-full bg-[#0e0f0c]/[.05]" />
          </div>
        </main>
      ) : (
        <main className="max-w-[560px] mx-auto px-5 pt-24 pb-16 text-center flex flex-col items-center gap-4">
          <span className="w-14 h-14 rounded-full bg-[#0e0f0c]/6 grid place-items-center text-[#163300]"><Laptop {...I} /></span>
          <h1 className="wd text-[40px]">{notFound ? 'Card not found' : 'Could not load this card'}</h1>
          <p className="text-[#454745]">{notFound ? 'This laptop is not for sale anymore, or the card number is wrong.' : load.error}</p>
          <div className="flex gap-3 mt-2">
            {!notFound && <button onClick={load.retry} className={btnOutline}><RotateCcw size={16} strokeWidth={2} /> Try again</button>}
            <Link to="/#stock" className={btnLime}>See laptops for sale</Link>
          </div>
        </main>
      )}
    </div>
  )
}

function CardView({ c }: { c: PublicCard }) {
  const toast = useToast()
  const d = c.device
  const title = deviceTitle(d)
  const photos = c.frames.filter(f => f.imageUrl)
  const [shot, setShot] = useState(photos[0]?.frameId ?? '')
  const [open, setOpen] = useState(false)
  const frame = photos.find(f => f.frameId === shot) ?? photos[0]
  const defects = c.frames.flatMap(f => f.defects.filter(x => !x.removed).map(x => ({ ...x, frame: f })))
  const battery = d.battery?.healthPct
  const wa = c.links.whatsappUrl
  const share = () => navigator.clipboard.writeText(c.links.cardUrl).then(() => toast.show('Link copied'), () => toast.show('Could not copy the link'))
  const notChecked = [...d.notChecked, 'water damage', 'inside repairs']
  const details: [string, string][] = [
    ['Laptop', title], ['Processor', d.cpu ?? 'Not checked'], ['RAM', ramText(d) ?? 'Not checked'], ['Storage', storageText(d) ?? 'Not checked'],
    ['Screen', screenText(d) ?? 'Not checked'], ['Graphics', d.gpu ?? 'Not checked'], ['Battery Health', battery == null ? 'Not checked' : `${battery}%`],
    ['Battery cycles', d.battery?.cycles == null ? 'Not checked' : String(d.battery.cycles)], ['Disk health', d.disks.map(x => x.health ?? 'Not checked').join(', ') || 'Not checked'],
    ['System', d.os ?? 'Not checked'], ['Warranty', c.listing.warrantyTerms || 'Ask the shop'], ['Approved', when(c.publishedAt)], ['Card', c.id],
    ['Not checked', notChecked.join(', ')],
  ]
  return (
    <div className="min-h-screen bg-white text-[#0e0f0c] overflow-x-clip">
      <CardHeader />

      <main className="max-w-[1180px] mx-auto px-5 lg:px-10 pt-4 pb-16 grid grid-cols-1 lg:grid-cols-[1fr_440px] gap-10 lg:gap-16 items-start">
        <section data-reveal="scale" className="lg:sticky lg:top-6">
          {frame
            ? <PhotoBoxes frame={frame} alt={`${title}, ${STEP_INFO[frame.step].short}`} boxClass="border-2 border-[#e8590c] rounded-md bg-[#e8590c]/[.04]"
                label={x => <span className="absolute -top-5 -left-0.5 whitespace-nowrap bg-[#e8590c] text-white text-[10px] font-semibold leading-4 px-1.5 rounded-full">{defectName(x.type, x.severity)}</span>}
                className="aspect-square rounded-[32px] bg-[#f2f1ed]" />
            : <Pic src={null} alt={title} className="rounded-[32px]" />}
          {photos.length > 1 && (
            <div className="grid grid-cols-4 gap-2 mt-3">
              {photos.map(f => {
                const n = f.defects.filter(x => !x.removed).length
                return (
                  <button key={f.frameId} onClick={() => setShot(f.frameId)} className={`relative rounded-[16px] overflow-hidden outline-offset-2 transition-[outline-color] ${frame?.frameId === f.frameId ? 'outline-2 outline outline-[#163300]' : 'outline-2 outline outline-transparent hover:outline-[#0e0f0c]/15'}`}>
                    <PhotoBoxes frame={f} alt={STEP_INFO[f.step].short} boxes={false} className="aspect-square bg-[#f2f1ed]" />
                    <span className="absolute bottom-1.5 left-1/2 -translate-x-1/2 bg-white rounded-full text-xs font-semibold h-6 px-2.5 flex items-center gap-1">{STEP_INFO[f.step].short}{n > 0 && <span className="w-1.5 h-1.5 rounded-full bg-[#e8590c]" />}</span>
                  </button>
                )
              })}
            </div>
          )}
        </section>

        <section className="flex flex-col gap-8">
          <div data-reveal style={delay(100)} className="text-center lg:text-left">
            <span className={`${pill} h-9 px-4 text-sm bg-[#9fe870] text-[#163300]`}><ShieldCheck size={16} strokeWidth={2} /> Checked and approved by the shop</span>
            <h1 className="wd text-[52px] lg:text-[72px] mt-5">{title}</h1>
            <div className="text-[#454745] mt-3">{[storageText(d), ramText(d)].filter(Boolean).join(' · ')}</div>
            <div className="text-[15px] mt-2">Sold by <span className="font-semibold">{c.shopName}</span></div>
            <div className="mt-6 flex flex-wrap items-center justify-center lg:justify-between gap-5">
              {c.visual.score === null ? <span className="font-semibold">Not scored yet</span> : <ScoreBadge v={c.visual.score} size="lg" />}
              <span className="wn text-[44px] text-[#163300] tabular-nums">{c.listing.pricePkr === null ? 'Ask the shop' : rs(c.listing.pricePkr)}</span>
            </div>
          </div>

          {/* Card proof and contact: right after the price */}
          <div data-reveal style={delay(220)} className="flex flex-col gap-4">
            <div className="rounded-[24px] bg-[#163300] text-white p-6 flex items-center gap-5">
              <div className="bg-white p-2 rounded-2xl shrink-0"><QR value={c.links.cardUrl} dark={C.ink} size={88} /></div>
              <div>
                <div className="font-mono font-bold text-xl text-[#9fe870]">{c.id}</div>
                <div className="text-sm text-white/80 mt-1">Approved {when(c.publishedAt)}</div>
              </div>
            </div>
            {wa && (
              <a href={wa} target="_blank" rel="noopener noreferrer" className={`${btnLime} w-full`}>
                <WaIcon /> Ask on WhatsApp
              </a>
            )}
          </div>

          <div className="flex justify-center lg:justify-start gap-6">
            {wa && <Action icon={<WaIcon />} label="Ask shop" primary to={wa} />}
            {photos.length > 0 && <Action icon={<Images {...I} />} label="Photos" onClick={() => setShot(photos[0].frameId)} />}
            <Action icon={<Share2 {...I} />} label="Share" onClick={share} />
            <Action icon={<ChevronDown {...I} />} label="Details" onClick={() => setOpen(o => !o)} />
          </div>

          <div>
            <h2 className="font-semibold text-lg">{defects.length === 0 ? 'No defects found' : `${defects.length} ${defects.length === 1 ? 'defect' : 'defects'} found`}</h2>
            <ul className="mt-2">
              {defects.map(x => (
                <li key={`${x.frame.frameId}-${x.id}`}>
                  <button onClick={() => x.frame.imageUrl && setShot(x.frame.frameId)} className="w-full h-16 flex items-center gap-3 rounded-2xl px-2 -mx-2 hover:bg-[#0e0f0c]/[.04] transition-colors text-left">
                    <span className="w-10 h-10 rounded-full bg-[#e8590c]/12 text-[#e8590c] grid place-items-center"><Eye size={18} strokeWidth={2} /></span>
                    <span className="flex-1"><span className="font-semibold capitalize">{defectName(x.type, x.severity)}</span><span className="block text-sm text-[#454745]">{STEP_INFO[x.frame.step].short}</span></span>
                    {x.frame.imageUrl && <span className="text-sm font-semibold text-[#163300] underline underline-offset-2">Show</span>}
                  </button>
                </li>
              ))}
              {[[<BatteryMedium {...I} />, 'Battery Health', battery == null ? 'Not checked' : `${battery}%`], [<Cpu {...I} />, 'Processor', d.cpu ?? 'Not checked'], [<ShieldCheck {...I} />, 'Warranty', c.listing.warrantyTerms || 'Ask the shop']].map(([ic, k, val]) => (
                <li key={k as string} className="h-16 flex items-center gap-3">
                  <span className="w-10 h-10 rounded-full bg-[#0e0f0c]/6 grid place-items-center text-[#163300]">{ic}</span>
                  <span className="flex-1 font-semibold">{k}</span><span className={`text-right ${k === 'Battery Health' ? 'tabular-nums' : ''}`}>{val}</span>
                </li>
              ))}
            </ul>
            <p className="text-sm text-[#6a6c6a] mt-3">AI finds the defects and the shop checks them. AI can miss things.</p>
          </div>

          <div className={`rounded-[24px] border ${line}`}>
            <button onClick={() => setOpen(o => !o)} aria-expanded={open} className="w-full h-16 px-6 flex items-center justify-between font-semibold">
              Full details <ChevronDown size={20} strokeWidth={2} className={open ? 'rotate-180' : ''} />
            </button>
            {open && (
              <dl className="px-6 pb-6 grid grid-cols-[auto_1fr] gap-x-6 gap-y-3 text-[15px]">
                {details.map(([k, val]) => [<dt key={`k${k}`} className="text-[#454745]">{k}</dt>, <dd key={`v${k}`} className="text-right font-medium">{val}</dd>])}
              </dl>
            )}
          </div>

        </section>
      </main>
      {toast.msg && <div className="fixed bottom-6 left-1/2 -translate-x-1/2 bg-[#163300] text-[#9fe870] font-semibold text-sm rounded-full px-5 h-11 flex items-center z-50">{toast.msg}</div>}
    </div>
  )
}

/* ───────────── Brand sheet: logo options for the user to pick ───────────── */
export function Brand() {
  const kinds: [LogoKind, string, string][] = [
    ['A', 'Viewfinder', 'Camera corners around a check. Says "checked by camera".'],
    ['B', 'Seal', 'A rosette seal with a check. Says "verified".'],
    ['C', 'Lens p', 'A lowercase p whose bowl is a camera lens.'],
  ]
  return (
    <div className="min-h-screen bg-white text-[#0e0f0c] px-5 lg:px-10 py-12 max-w-[1280px] mx-auto">
      <h1 className="wd text-[64px]">Logo options</h1>
      <p className="text-[#454745] mt-3">Pick one. The app uses A for now.</p>
      <div className="flex flex-col gap-12 mt-10">
        {kinds.map(([k, name, why]) => (
          <section key={k} className="grid grid-cols-1 lg:grid-cols-3 gap-4 items-stretch">
            <div className="lg:col-span-3 flex flex-wrap items-baseline gap-x-4">
              <div className="wd text-[40px]">{k}. {name}</div>
              <p className="text-[#454745]">{why}</p>
            </div>
            <div className={`rounded-[32px] border ${line} grid place-items-center p-10 min-h-[240px]`}><Logo kind={k} size="lg" /></div>
            <div className="rounded-[32px] bg-[#163300] grid place-items-center p-10 min-h-[240px]"><Logo kind={k} size="lg" on="dark" /></div>
            <div className="rounded-[32px] bg-[#9fe870] grid place-items-center p-10 gap-6 min-h-[240px]">
              <LogoMark kind={k} size={96} on={k === 'B' ? 'light' : 'dark'} />
              <div className="flex items-end gap-4"><LogoMark kind={k} size={48} /><LogoMark kind={k} size={32} /><LogoMark kind={k} size={16} /></div>
            </div>
          </section>
        ))}
      </div>
    </div>
  )
}
