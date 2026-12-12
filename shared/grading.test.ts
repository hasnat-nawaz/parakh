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
    const v = computeVisual([], 85, [{ health: 'Healthy' }]);
    expect(v.grade).toBeNull();
    expect(v.score).toBeNull();
    expect(v.missingSides).toHaveLength(6);
    expect(v.warnings[0]).toMatch(/no photo yet/);
  });

  it('clean laptop with 85% battery and healthy storage scores 9.7', () => {
    const v = computeVisual(allSides(), 85, [{ health: 'Healthy' }]);
    expect(v.grade).toBe('A');
    expect(v.score).toBe(9.7);
    expect(v.reasons).toContain('No physical damage found');
    expect(v.missingSides).toEqual([]);
  });

  it('2 light lid scratches -> A 9, reason text', () => {
    const v = computeVisual(allSides({ lid: [d('scratch'), d('scratch')] }), 90);
    expect(v.grade).toBe('A');
    expect(v.score).toBe(9);
    expect(v.reasons[0]).toBe('Lid: 2 light scratches');
  });

  it('battery < 80 drops one grade', () => {
    const v = computeVisual(allSides({ lid: [d('scratch'), d('scratch')] }), 73);
    expect(v.grade).toBe('B');
    expect(v.score).toBe(8.6);
    expect(v.reasons).toContain('Battery 73% (below 80%)');
  });

  it('body crack -> at least B; screen crack -> C', () => {
    expect(computeVisual(allSides({ bottom: [d('crack')] }), 90).grade).toBe('B');
    expect(computeVisual(allSides({ screen: [d('crack')] }), 90).grade).toBe('C');
  });

  it('removed defects do not count', () => {
    const v = computeVisual(allSides({ lid: [d('dent', 'light', true)] }), 100);
    expect(v.grade).toBe('A');
    expect(v.score).toBe(10);
  });

  it('a physical defect has more impact than 15% battery wear', () => {
    const disks = [{ health: 'Healthy' }];
    const scratched = allSides({ lid: [d('scratch')] });
    expect(computeVisual(scratched, 100, disks).score).toBe(9.6);
    expect(computeVisual(scratched, 85, disks).score).toBe(9.3);
  });

  it('uses the lowest known storage health and treats zero battery health as measured', () => {
    const frames = allSides();
    expect(computeVisual(frames, 85, [{ health: 'Healthy' }, { health: 'warning' }]).score).toBe(9.5);
    expect(computeVisual(frames, 85, [{ health: 'Healthy' }, { health: 'Unhealthy' }]).score).toBe(9.2);
    expect(computeVisual(frames, 0, [{ health: 'Healthy' }]).score).toBe(8);
  });

  it('uses the available checks when hardware readings are unavailable', () => {
    const frames = allSides({ lid: [d('dent')] });
    expect(computeVisual(frames, null, [{ health: 'Healthy' }]).score).toBe(8.1);
    expect(computeVisual(frames, null, [{ health: 'Unknown' }, { health: null }]).score).toBe(8);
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

  it('score never below 0', () => {
    expect(scoreFromPoints(40)).toBe(0);
    expect(scoreFromPoints(5)).toBe(7.5);
  });

  it('iou', () => {
    expect(iou([0, 0, 100, 100], [0, 0, 100, 100])).toBe(1);
    expect(iou([0, 0, 100, 100], [200, 200, 300, 300])).toBe(0);
  });
});
