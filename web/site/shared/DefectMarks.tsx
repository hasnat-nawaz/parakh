// Draws the physical defect itself (fine hairline scratches, a crack, shiny worn keys)
// inside each defect box, so the marker points at something visible on the photo.
// Seeded by the defect id: the same defect always looks the same.
import type { Defect } from './data'

function rng(seed: string) {
  let h = 2166136261
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619)
  return () => ((h = Math.imul(h ^ (h >>> 15), 2246822507) ^ Math.imul(h ^ (h >>> 13), 3266489909)) >>> 0) / 4294967296
}

type Line = { d: string; x1: number; y1: number; x2: number; y2: number }
function scratch(d: Defect): Line[] {
  const r = rng(d.id)
  const [x1, y1, x2, y2] = d.box
  const w = x2 - x1, h = y2 - y1
  const lines: Line[] = []
  // one main stroke across the box at a shallow angle, then 2 or 3 shorter hairlines beside it
  const n = 3 + Math.floor(r() * 2)
  for (let i = 0; i < n; i++) {
    const main = i === 0
    const len = main ? 0.8 : 0.3 + r() * 0.35
    const sx = x1 + w * (main ? 0.1 : 0.15 + r() * 0.4)
    const sy = y1 + h * (0.35 + r() * 0.35) + (main ? 0 : (r() - 0.5) * h * 0.25)
    const ex = sx + w * len
    const ey = sy - h * (0.25 + r() * 0.2) * len
    const cx = (sx + ex) / 2 + (r() - 0.5) * 6
    const cy = (sy + ey) / 2 + (r() - 0.5) * 6
    lines.push({ d: `M${sx.toFixed(1)} ${sy.toFixed(1)} Q${cx.toFixed(1)} ${cy.toFixed(1)} ${ex.toFixed(1)} ${ey.toFixed(1)}`, x1: sx, y1: sy, x2: ex, y2: ey })
  }
  return lines
}

function crack(d: Defect): Line[] {
  const r = rng(d.id)
  const [x1, y1, x2, y2] = d.box
  let x = x1 + (x2 - x1) * 0.2, y = y1 + (y2 - y1) * 0.2
  let p = `M${x} ${y}`
  for (let i = 0; i < 7; i++) { x += (x2 - x1) * 0.1; y += (y2 - y1) * (0.05 + r() * 0.12) * (r() > 0.3 ? 1 : -1); p += ` L${x.toFixed(1)} ${y.toFixed(1)}` }
  return [{ d: p, x1: x1, y1: y1, x2: x2, y2: y2 }]
}

export function DefectMarks({ defects }: { defects: Defect[] }) {
  if (!defects.length) return null
  return (
    <svg viewBox="0 0 1000 1000" preserveAspectRatio="none" className="absolute inset-0 w-full h-full pointer-events-none" aria-hidden="true">
      <defs>
        <filter id="mark-soft" x="-5%" y="-5%" width="110%" height="110%"><feGaussianBlur stdDeviation="0.35" /></filter>
      </defs>
      {defects.map(d => {
        if (d.type === 'worn_keys') {
          const r = rng(d.id); const [x1, y1, x2, y2] = d.box
          return (
            <g key={d.id} filter="url(#mark-soft)">
              {Array.from({ length: 4 }, (_, i) => {
                const cx = x1 + (x2 - x1) * (0.2 + r() * 0.6), cy = y1 + (y2 - y1) * (0.25 + r() * 0.5)
                return <ellipse key={i} cx={cx} cy={cy} rx={10 + r() * 6} ry={6 + r() * 3} fill="white" opacity={0.28} />
              })}
            </g>
          )
        }
        const paths = d.type === 'crack' ? crack(d) : scratch(d)
        const heavy = d.severity !== 'light' || d.type === 'deep_scratch' || d.type === 'crack'
        const peak = heavy ? 0.85 : 0.6
        return (
          <g key={d.id} fill="none" strokeLinecap="round" filter="url(#mark-soft)">
            {/* Each line fades in and out along its length, like a scratch catching the light,
                with a faint dark groove just under the bright edge */}
            {paths.map((p, i) => {
              const g = `sg-${d.id}-${i}`, a = i === 0 ? peak : peak * 0.6
              return (
                <g key={i}>
                  <defs>
                    <linearGradient id={g} gradientUnits="userSpaceOnUse" x1={p.x1} y1={p.y1} x2={p.x2} y2={p.y2}>
                      <stop offset="0" stopColor="#fff" stopOpacity="0" />
                      <stop offset="0.25" stopColor="#fff" stopOpacity={a} />
                      <stop offset="0.6" stopColor="#fff" stopOpacity={a * 0.55} />
                      <stop offset="0.8" stopColor="#fff" stopOpacity={a} />
                      <stop offset="1" stopColor="#fff" stopOpacity="0" />
                    </linearGradient>
                  </defs>
                  <path d={p.d} stroke="#000" strokeOpacity={heavy ? 0.35 : 0.2} strokeWidth={heavy ? 1.4 : 1} transform="translate(0 1)" vectorEffect="non-scaling-stroke" />
                  <path d={p.d} stroke={`url(#${g})`} strokeWidth={i === 0 ? (heavy ? 1.4 : 1) : 0.7} vectorEffect="non-scaling-stroke" />
                </g>
              )
            })}
          </g>
        )
      })}
    </svg>
  )
}
