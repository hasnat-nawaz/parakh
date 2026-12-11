import { describe, expect, it } from 'vitest';
import { computeVisual, defectPoints, iou, scoreFromPoints } from './grading';
import type { Defect, Frame, Step } from './types';

let n = 0;
function d(type: Defect['type'], severity: Defect['severity'] = 'light', removed = false): Defect {
  return { id: `d${n++}`, type, severity, box: [100, 100, 200, 200], confidence: 0.9, source: 'ai', removed };
}
function f(step: Step, defects: Defect[], status: Frame['status'] = 'done', side: Frame['side'] = step): Frame {
  return {
    cardId: 'PK-AAAAA', frameId: `f_${step}${n++}`, s3Key: null, step, side, width: 1280, height: 720,
    status, error: null, note: null, defects, createdAt: '', updatedAt: '',
  };
}
const allSides = (extra: Partial<Record<Step, Defect[]>> = {}) =>
  (['lid', 'screen', 'keyboard', 'bottom', 'left', 'right'] as Step[]).map((s) => f(s, extra[s] ?? []));

describe('defectPoints', () => {
  it('follows the table', () => {
    expect(defectPoints('scratch', 'light', false)).toBe(1);
    expect(defectPoints('scratch', 'light', true)).toBe(2);
    expect(defectPoints('scratch', 'medium', false)).toBe(3);
    expect(defectPoints('deep_scratch', 'heavy', true)).toBe(6);
    expect(defectPoints('dent', 'light', false)).toBe(4);
    expect(defectPoints('crack', 'light', false)).toBe(10);
  });
});

describe('computeVisual', () => {
  it('no photos -> no grade, all sides missing', () => {
    const v = computeVisual([], 90);
    expect(v.grade).toBeNull();
    expect(v.score).toBeNull();
    expect(v.missingSides).toHaveLength(6);
    expect(v.warnings[0]).toMatch(/nazar nahi aaya/);
  });

  it('clean laptop with good battery -> A 4.7', () => {
    const v = computeVisual(allSides(), 90);
    expect(v.grade).toBe('A');
    expect(v.score).toBe(4.7);
    expect(v.reasons).toContain('Koi physical damage nazar nahi aaya');
    expect(v.missingSides).toEqual([]);
  });

  it('2 light lid scratches -> A 4.5, reason text', () => {
    const v = computeVisual(allSides({ lid: [d('scratch'), d('scratch')] }), 90);
    expect(v.grade).toBe('A');
    expect(v.score).toBe(4.5);
    expect(v.reasons[0]).toBe('Lid: 2 halki scratches');
  });

  it('battery < 80 drops one grade', () => {
    const v = computeVisual(allSides({ lid: [d('scratch'), d('scratch')] }), 73);
    expect(v.grade).toBe('B');
    expect(v.reasons).toContain('Battery 73% (80% se kam)');
  });

  it('body crack -> at least B; screen crack -> C', () => {
    expect(computeVisual(allSides({ bottom: [d('crack')] }), 90).grade).toBe('B');
    expect(computeVisual(allSides({ screen: [d('crack')] }), 90).grade).toBe('C');
  });

  it('removed defects do not count', () => {
    const v = computeVisual(allSides({ lid: [d('dent', 'light', true)] }), 90);
    expect(v.grade).toBe('A');
    expect(v.score).toBe(4.7);
  });

  it('pending and failed frames are counted, failed side is missing', () => {
    const frames = [f('lid', [], 'pending'), f('screen', [], 'failed')];
    const v = computeVisual(frames, 90);
    expect(v.pendingCount).toBe(1);
    expect(v.failedCount).toBe(1);
    expect(v.coveredSides).toEqual(['lid']);
    expect(v.grade).toBeNull();
  });

  it('warns when AI sees a different side', () => {
    const v = computeVisual([f('bottom', [], 'done', 'keyboard')], 90);
    expect(v.warnings.some((w) => w.includes('keyboard'))).toBe(true);
  });

  it('score is out of 5, never below 1', () => {
    expect(scoreFromPoints(0)).toBe(5);
    expect(scoreFromPoints(80)).toBe(1);
    expect(scoreFromPoints(5)).toBe(4.5);
    expect(scoreFromPoints(5, 90)).toBe(4.2);
    expect(scoreFromPoints(0, null)).toBe(5);
  });

  it('iou', () => {
    expect(iou([0, 0, 100, 100], [0, 0, 100, 100])).toBe(1);
    expect(iou([0, 0, 100, 100], [200, 200, 300, 300])).toBe(0);
  });
});
