// Grading rules copied from the spec (grading.ts table). Mock-only implementation.
import type { Defect, Step } from './data'

export type Grade = 'S' | 'A' | 'B' | 'C'

function points(d: Defect): number {
  const heavy = d.severity !== 'light'
  if (['crack', 'dead_pixels'].includes(d.type)) return 10
  if (d.area === 'screen') {
    if (d.type === 'scratch' && !heavy) return 2
    if (d.type === 'scratch' || d.type === 'deep_scratch') return 6
    return 4
  }
  if (d.type === 'scratch' && !heavy) return 1
  if (d.type === 'scratch' || d.type === 'deep_scratch') return 3
  return 4 // chip, dent, worn_keys
}

const STEP_NAME: Record<Step, string> = {
  front: 'Screen', back: 'Back', edges: 'Sides', ends: 'Ends', imei: 'IMEI', battery: 'Battery',
}

export function defectLabel(d: Defect): string {
  switch (d.type) {
    case 'scratch': return d.severity === 'light' ? 'light scratch' : 'scratch'
    case 'deep_scratch': return 'deep scratch'
    case 'crack': return 'crack'
    case 'chip': return 'chip'
    case 'dent': return 'dent'
    case 'dead_pixels': return 'dead pixels'
    case 'worn_keys': return 'worn keys'
  }
}

export function grade(defects: Defect[], battery: number) {
  const pts = defects.reduce((s, d) => s + points(d), 0)
  const screenCrack = defects.some(d => d.type === 'crack' && d.area === 'screen')
  const anyCrack = defects.some(d => d.type === 'crack')
  let g: Grade = screenCrack || pts > 10 ? 'C' : pts >= 4 || anyCrack ? 'B' : 'A'
  const lowBattery = battery < 80
  if (lowBattery) g = g === 'A' ? 'B' : 'C'
  // S (Mint): no defects at all and battery 90% or more
  if (defects.length === 0 && battery >= 90) g = 'S'

  // reasons like "Screen: 1 light scratch", "Back: 2 light scratches", "Battery 87%"
  const groups = new Map<string, Map<string, number>>()
  for (const d of defects) {
    const k = STEP_NAME[d.step]
    const lbl = defectLabel(d)
    if (!groups.has(k)) groups.set(k, new Map())
    const m = groups.get(k)!
    m.set(lbl, (m.get(lbl) ?? 0) + 1)
  }
  const reasons: string[] = []
  for (const [k, m] of groups) {
    reasons.push(`${k}: ` + [...m].map(([l, c]) => `${c} ${l}${c > 1 ? (l.endsWith('scratch') ? 'es' : 's') : ''}`).join(', '))
  }
  if (defects.length === 0) reasons.push('No defects found')
  reasons.push(`Battery Health ${battery}%${lowBattery ? ', low' : ''}`)
  return { grade: g, points: pts, reasons }
}

export const GRADE_WORDS: Record<Grade, string> = { S: 'Mint', A: 'Like New', B: 'Light Wear', C: 'Visible Wear' }
/** How full the condition meter is, out of 4. */
export const GRADE_LEVEL: Record<Grade, number> = { S: 4, A: 3, B: 2, C: 1 }

/** Buyer-facing score out of 5: start at 5, take off for defects and for battery wear. */
export function score(defects: Defect[], battery: number): number {
  const pts = defects.reduce((s, d) => s + points(d), 0)
  const raw = 5 - pts * 0.1 - Math.max(0, 100 - battery) * 0.03
  return Math.max(1, Math.min(5, Math.round(raw * 10) / 10))
}
export function scoreWord(v: number): string {
  return v >= 4.7 ? 'Like new' : v >= 4.3 ? 'Excellent' : v >= 3.8 ? 'Good' : v >= 3 ? 'Fair' : 'Worn'
}
