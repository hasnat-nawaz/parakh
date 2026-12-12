// Condition scoring uses fixed rules and measurements from the inspection.
//
// Points per defect (only defects that are NOT removed by the shopkeeper count):
//   | Defect                                           | Body | Screen |
//   | scratch light                                    |  1   |   2    |
//   | scratch medium/heavy, deep_scratch               |  3   |   6    |
//   | chip, dent, worn_keys                            |  4   |   4    |
//   | crack, dead_pixels, screen_burn, missing_part,   | 10   |  10    |
//   | broken_hinge                                     |      |        |
// The API also returns the legacy letter grade. Battery health below 80% drops it one step.

import { STEPS, STEP_INFO, type Defect, type DefectType, type DiskInfo, type Frame, type Grade, type Severity, type Step, type Visual } from './types';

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
  'scratch:light': ['light scratch', 'light scratches'],
  'scratch:medium': ['scratch', 'scratches'],
  'scratch:heavy': ['deep scratch', 'deep scratches'],
  deep_scratch: ['deep scratch', 'deep scratches'],
  crack: ['crack', 'cracks'],
  chip: ['chip', 'chips'],
  dent: ['dent', 'dents'],
  dead_pixels: ['dead pixels', 'dead pixels'],
  screen_burn: ['screen burn', 'screen burn'],
  missing_part: ['missing part', 'missing parts'],
  worn_keys: ['worn key', 'worn keys'],
  broken_hinge: ['broken hinge', 'broken hinges'],
};

function labelKey(d: Pick<Defect, 'type' | 'severity'>): string {
  if (d.type === 'scratch') return `scratch:${d.severity}`;
  if (d.type === 'deep_scratch') return 'deep_scratch';
  return d.type;
}

/** "2 light scratches, 1 dent" for the defects that are not removed. */
export function describeDefects(defects: Pick<Defect, 'type' | 'severity' | 'removed'>[]): string {
  const counts = new Map<string, number>();
  for (const d of defects) if (!d.removed) counts.set(labelKey(d), (counts.get(labelKey(d)) ?? 0) + 1);
  if (!counts.size) return 'No damage found';
  return [...counts.entries()]
    .map(([k, n]) => {
      const [one, many] = LABELS[k] ?? [k, k];
      return `${n} ${n === 1 ? one : many}`;
    })
    .join(', ');
}

export function scoreFromPoints(points: number): number {
  return Math.max(0, Math.round((10 - points * 0.5) * 2) / 2);
}

const STORAGE_SCORES = new Map([['healthy', 10], ['warning', 5], ['unhealthy', 0]]);

function conditionScore(physical: number, batteryPct: number | null | undefined, disks: readonly Pick<DiskInfo, 'health'>[]): number {
  const factors = [{ score: physical, weight: 75 }];
  if (typeof batteryPct === 'number' && Number.isFinite(batteryPct)) {
    factors.push({ score: Math.max(0, Math.min(100, batteryPct)) / 10, weight: 20 });
  }

  const storageScores = disks.flatMap(({ health }) => {
    const score = STORAGE_SCORES.get(health?.trim().toLowerCase() ?? '');
    return score === undefined ? [] : [score];
  });
  if (storageScores.length) factors.push({ score: Math.min(...storageScores), weight: 5 });

  // Redistribute the weight of unavailable measurements across the available ones.
  const totalWeight = factors.reduce((sum, factor) => sum + factor.weight, 0);
  const weightedScore = factors.reduce((sum, factor) => sum + factor.score * factor.weight, 0);
  return Math.round(weightedScore * 10 / totalWeight) / 10;
}

/** Publish rule: every side needs an uploaded photo (not a failed one). Returns the sides still missing. */
export function sidesWithoutPhoto(frames: Pick<Frame, 'step' | 's3Key' | 'status'>[]): Step[] {
  return STEPS.filter((s) => !frames.some((f) => f.step === s && f.s3Key && f.status !== 'failed'));
}

export function missingSideMessage(step: Step): string {
  return `${STEP_INFO[step].short}: no photo yet, please add one`;
}

const DROP: Record<Grade, Grade> = { A: 'B', B: 'C', C: 'C' };

export function computeVisual(
  frames: Frame[],
  batteryHealthPct: number | null | undefined,
  disks: readonly Pick<DiskInfo, 'health'>[] = [],
): Visual {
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
      warnings.push(`The ${STEP_INFO[f.step].short} photo looks like the "${f.side}" side to the AI. Please check it.`);
    }
  }
  if (failedCount) warnings.push(`${failedCount} photo(s) failed the AI check. Press "Retry AI" or take the photo again.`);

  let grade: Grade | null = null;
  let score: number | null = null;
  if (done.length) {
    grade = screenCrack || points > 10 ? 'C' : points >= 4 || anyCrack ? 'B' : 'A';
    score = conditionScore(scoreFromPoints(points), batteryHealthPct, disks);
    if (!defectCount) reasons.push('No physical damage found');
    if (typeof batteryHealthPct === 'number' && batteryHealthPct < 80) {
      grade = DROP[grade];
      reasons.push(`Battery ${batteryHealthPct}% (below 80%)`);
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
