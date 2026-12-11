// Grading: plain code, no AI. Same result every time for the same photos.
//
// Points per defect (only defects that are NOT removed by the shopkeeper count):
//   | Defect                                           | Body | Screen |
//   | scratch light                                    |  1   |   2    |
//   | scratch medium/heavy, deep_scratch               |  3   |   6    |
//   | chip, dent, worn_keys                            |  4   |   4    |
//   | crack, dead_pixels, screen_burn, missing_part,   | 10   |  10    |
//   | broken_hinge                                     |      |        |
// Grade: A = 0-3 points and no crack; B = 4-10 (or any body crack); C = >10 or any screen crack.
// Battery health < 80% drops the grade one step and adds a reason.
// Score out of 5 = 5 - points * 0.1 - (100 - battery health %) * 0.03, kept between 1 and 5, rounded to 0.1.
// (Changed from out of 10 to match the website. See CHANGES.md.)

import { STEPS, STEP_INFO, type Defect, type DefectType, type Frame, type Grade, type Severity, type Step, type Visual } from './types';

export function defectPoints(type: DefectType, severity: Severity, onScreen: boolean): number {
  switch (type) {
    case 'scratch':
      if (severity === 'light') return onScreen ? 2 : 1;
      return onScreen ? 6 : 3;
    case 'deep_scratch':
      return onScreen ? 6 : 3;
    case 'chip':
    case 'dent':
    case 'worn_keys':
      return 4;
    default:
      return 10;
  }
}

const LABELS: Record<string, [string, string]> = {
  'scratch:light': ['halki scratch', 'halki scratches'],
  'scratch:medium': ['scratch', 'scratches'],
  'scratch:heavy': ['gehri scratch', 'gehri scratches'],
  deep_scratch: ['gehri scratch', 'gehri scratches'],
  crack: ['crack', 'cracks'],
  chip: ['chip', 'chips'],
  dent: ['dent', 'dents'],
  dead_pixels: ['dead pixels', 'dead pixels'],
  screen_burn: ['screen burn', 'screen burn'],
  missing_part: ['missing part', 'missing parts'],
  worn_keys: ['ghisi hui key', 'ghisi hui keys'],
  broken_hinge: ['toota hinge', 'toote hinges'],
};

function labelKey(d: Pick<Defect, 'type' | 'severity'>): string {
  if (d.type === 'scratch') return `scratch:${d.severity}`;
  if (d.type === 'deep_scratch') return 'deep_scratch';
  return d.type;
}

/** "2 halki scratches, 1 dent" for the defects that are not removed. */
export function describeDefects(defects: Pick<Defect, 'type' | 'severity' | 'removed'>[]): string {
  const counts = new Map<string, number>();
  for (const d of defects) if (!d.removed) counts.set(labelKey(d), (counts.get(labelKey(d)) ?? 0) + 1);
  if (!counts.size) return 'Koi damage nazar nahi aaya';
  return [...counts.entries()]
    .map(([k, n]) => {
      const [one, many] = LABELS[k] ?? [k, k];
      return `${n} ${n === 1 ? one : many}`;
    })
    .join(', ');
}

export function scoreFromPoints(points: number, batteryHealthPct?: number | null): number {
  const batteryWear = typeof batteryHealthPct === 'number' ? Math.max(0, 100 - batteryHealthPct) : 0;
  const raw = 5 - points * 0.1 - batteryWear * 0.03;
  return Math.max(1, Math.min(5, Math.round(raw * 10) / 10));
}

export function missingSideMessage(step: Step): string {
  return `${STEP_INFO[step].short} nazar nahi aaya, ek photo add karein`;
}

const DROP: Record<Grade, Grade> = { A: 'B', B: 'C', C: 'C' };

export function computeVisual(frames: Frame[], batteryHealthPct: number | null | undefined): Visual {
  const done = frames.filter((f) => f.status === 'done');
  const pendingCount = frames.filter((f) => f.status === 'pending').length;
  const failedCount = frames.filter((f) => f.status === 'failed').length;

  const covered = new Set<Step>(frames.filter((f) => f.status !== 'failed').map((f) => f.step));
  const coveredSides = STEPS.filter((s) => covered.has(s));
  const missingSides = STEPS.filter((s) => !covered.has(s));

  let points = 0;
  let anyCrack = false;
  let screenCrack = false;
  let defectCount = 0;
  const reasons: string[] = [];
  const warnings: string[] = missingSides.map(missingSideMessage);

  for (const step of STEPS) {
    const counts = new Map<string, number>();
    for (const f of done.filter((x) => x.step === step)) {
      const onScreen = f.step === 'screen';
      for (const d of f.defects) {
        if (d.removed) continue;
        defectCount++;
        points += defectPoints(d.type, d.severity, onScreen);
        if (d.type === 'crack') {
          anyCrack = true;
          if (onScreen) screenCrack = true;
        }
        const k = labelKey(d);
        counts.set(k, (counts.get(k) ?? 0) + 1);
      }
    }
    if (counts.size) {
      const parts = [...counts.entries()].map(([k, n]) => {
        const [one, many] = LABELS[k] ?? [k, k];
        return `${n} ${n === 1 ? one : many}`;
      });
      reasons.push(`${STEP_INFO[step].short}: ${parts.join(', ')}`);
    }
  }

  // AI said this photo shows a different side than the slot it was uploaded to.
  for (const f of done) {
    if (f.side && f.side !== 'unknown' && f.side !== f.step && !(f.side === 'hinges')) {
      warnings.push(`${STEP_INFO[f.step].short} wali photo mein AI ko "${f.side}" nazar aaya. Photo check karein.`);
    }
  }
  if (failedCount) warnings.push(`${failedCount} photo(s) ka AI check fail hua. "Retry" dabayein ya photo dobara lein.`);

  let grade: Grade | null = null;
  let score: number | null = null;
  if (done.length) {
    grade = screenCrack || points > 10 ? 'C' : points >= 4 || anyCrack ? 'B' : 'A';
    score = scoreFromPoints(points, batteryHealthPct);
    if (!defectCount) reasons.push('Koi physical damage nazar nahi aaya');
    if (typeof batteryHealthPct === 'number' && batteryHealthPct < 80) {
      grade = DROP[grade];
      reasons.push(`Battery ${batteryHealthPct}% (80% se kam)`);
    }
  }

  return {
    grade,
    score,
    points,
    reasons,
    requiredSides: [...STEPS],
    coveredSides,
    missingSides,
    warnings,
    pendingCount,
    failedCount,
    defectCount,
  };
}

/** Intersection-over-union of two 0-1000 boxes. */
export function iou(a: [number, number, number, number], b: [number, number, number, number]): number {
  const x1 = Math.max(a[0], b[0]);
  const y1 = Math.max(a[1], b[1]);
  const x2 = Math.min(a[2], b[2]);
  const y2 = Math.min(a[3], b[3]);
  const inter = Math.max(0, x2 - x1) * Math.max(0, y2 - y1);
  const areaA = Math.max(0, a[2] - a[0]) * Math.max(0, a[3] - a[1]);
  const areaB = Math.max(0, b[2] - b[0]) * Math.max(0, b[3] - b[1]);
  const union = areaA + areaB - inter;
  return union > 0 ? inter / union : 0;
}
