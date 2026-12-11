import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import QRCode from 'qrcode'
import { DEVICES, HERO_CARD_ID, type Box, type Defect } from './data'
import { grade, score } from './grading'

export function QR({ value, dark = '#000', light = '#fff', size = 160, className = '' }: { value: string; dark?: string; light?: string; size?: number; className?: string }) {
  const [src, setSrc] = useState('')
  useEffect(() => {
    QRCode.toDataURL(value, { margin: 1, width: size * 2, color: { dark, light }, errorCorrectionLevel: 'M' }).then(setSrc)
  }, [value, dark, light, size])
  return src ? <img src={src} width={size} height={size} alt={`QR code for ${value}`} className={className} /> : <div style={{ width: size, height: size }} />
}

export function cardUrl(base: string) {
  return `${window.location.origin}${base}/c/${HERO_CARD_ID}`
}

/** A phone-shaped frame for showing mobile screens on desktop. */
export function PhoneFrame({ children, bezel = '#0d0d0f', className = '' }: { children: ReactNode; bezel?: string; className?: string }) {
  return (
    <div className={`relative shrink-0 rounded-[46px] p-[10px] shadow-[0_30px_60px_-20px_rgba(0,0,0,.35)] ${className}`} style={{ background: bezel, width: 390 }}>
      <div className="relative overflow-hidden rounded-[36px] h-[800px] flex flex-col no-scrollbar">{children}</div>
    </div>
  )
}

/** On a real phone: full-bleed. On desktop: centred inside a phone frame. */
export function MobileRoute({ children, bg, bezel }: { children: ReactNode; bg: string; bezel?: string }) {
  const [wide, setWide] = useState(() => window.matchMedia('(min-width: 640px)').matches)
  useEffect(() => {
    const m = window.matchMedia('(min-width: 640px)')
    const f = () => setWide(m.matches)
    m.addEventListener('change', f)
    return () => m.removeEventListener('change', f)
  }, [])
  return wide ? (
    <div className="min-h-screen flex items-start justify-center py-10" style={{ background: bg }}>
      <PhoneFrame bezel={bezel}>{children}</PhoneFrame>
    </div>
  ) : (
    <div className="h-[100dvh] flex flex-col">{children}</div>
  )
}

/** Review/seal state for the shop dashboard (Flow B), shared by all three themes. */
export function useReview() {
  const [selectedId, setSelectedId] = useState(DEVICES[0].id)
  const [removed, setRemoved] = useState<Set<string>>(new Set())
  const [manual, setManual] = useState<Defect[]>([])
  const [sealedIds, setSealedIds] = useState<Set<string>>(new Set())
  const [confirming, setConfirming] = useState(false)
  const [price, setPrice] = useState('')
  const [copied, setCopied] = useState(false)

  const device = DEVICES.find(d => d.id === selectedId)!
  const all = useMemo(() => [...device.defects, ...manual.filter(m => m.id.startsWith(device.id))], [device, manual])
  const active = all.filter(d => !removed.has(d.id))
  const g = grade(active, device.battery)
  const sealed = device.status === 'sealed' || device.status === 'sold' || sealedIds.has(device.id)

  return {
    device, all, active, removed, g, sealed, confirming, price: price || String(device.price), copied,
    select: (id: string) => { setSelectedId(id); setConfirming(false); setPrice('') },
    toggle: (id: string) => setRemoved(s => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n }),
    draw: (step: Defect['step'], box: Box) => setManual(m => [...m, {
      id: `${device.id}_m${m.length + 1}`, step, box, type: 'scratch', severity: 'light', area: step === 'front' ? 'screen' : 'body', confidence: 1, source: 'manual',
    }]),
    setPrice,
    askSeal: () => setConfirming(true),
    cancelSeal: () => setConfirming(false),
    seal: () => { setSealedIds(s => new Set(s).add(device.id)); setConfirming(false) },
    copyListing: () => {
      const txt = `${device.make} ${device.model} ${device.storage} — Score ${score(active, device.battery)}/5, Battery Health ${device.battery}%. Parakh card: ${cardUrl('')}`
      navigator.clipboard?.writeText(txt).catch(() => {})
      setCopied(true); setTimeout(() => setCopied(false), 1600)
    },
  }
}
export type Review = ReturnType<typeof useReview>

/** WhatsApp button handler: in the mockup we show a toast instead of opening a real chat. */
export function useToast() {
  const [msg, setMsg] = useState<string | null>(null)
  const timer = useRef(0)
  const show = (m: string) => { setMsg(m); clearTimeout(timer.current); timer.current = window.setTimeout(() => setMsg(null), 2600) }
  return { msg, show }
}
