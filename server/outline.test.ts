// Laptop outline (for the white photo background): unit handling and safety checks.
import { describe, expect, it } from 'vitest';

process.env.PARAKH_MOCK = '1';
process.env.ADMIN_USERNAME = 'admin';
process.env.ADMIN_PASSWORD = 'test-shop-login';
const { normalizeOutline } = await import('./outline');
const { handle } = await import('./router');

describe('laptop outline', () => {
  it('keeps pixel points and clamps them to the image', () => {
    expect(normalizeOutline({ found: true, points: [[50, 40], [700, 30], [720, 560], [-5, 590]] }, 768, 576)).toEqual([[50, 40], [700, 30], [720, 560], [0, 576]]);
  });
  it('converts 0-1 fractions and 0-1000 grids to pixels', () => {
    expect(normalizeOutline({ found: true, points: [[0.1, 0.1], [0.9, 0.1], [0.9, 0.9], [0.1, 0.9]] }, 1000, 500)).toEqual([[100, 50], [900, 50], [900, 450], [100, 450]]);
    expect(normalizeOutline({ found: true, points: [[100, 100], [900, 100], [900, 900], [100, 900]] }, 768, 576)?.[2]).toEqual([691, 518]);
  });
  it('accepts {x, y} points', () => {
    expect(normalizeOutline({ found: true, points: [{ x: 10, y: 10 }, { x: 700, y: 10 }, { x: 700, y: 500 }] }, 768, 576)).toHaveLength(3);
  });
  it('rejects no laptop, too few points and tiny shapes', () => {
    expect(normalizeOutline({ found: false, points: [] }, 768, 576)).toBeNull();
    expect(normalizeOutline({ found: true, points: [[1, 1], [5, 5]] }, 768, 576)).toBeNull();
    expect(normalizeOutline({ found: true, points: [[10, 10], [60, 10], [60, 60], [10, 60]] }, 768, 576)).toBeNull();
    expect(normalizeOutline('nonsense', 768, 576)).toBeNull();
  });
  it('POST /api/cards/:id/outline needs admin and returns points (mock)', async () => {
    const body = JSON.stringify({ image: 'A'.repeat(200), width: 768, height: 576 });
    const no = await handle(new Request('http://localhost/api/cards/PK-ABCDE/outline', { method: 'POST', headers: { 'content-type': 'application/json' }, body }));
    expect(no.status).toBe(401);
    const res = await handle(
      new Request('http://localhost/api/cards/PK-ABCDE/outline', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-admin-auth': Buffer.from(`admin:${process.env.ADMIN_PASSWORD}`).toString('base64') },
        body,
      }),
    );
    expect(res.status).toBe(200);
    expect((await res.json()).points).toHaveLength(4);
  });
});
