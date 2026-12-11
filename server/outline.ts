// Find the laptop's outline in a photo, so the browser can blur the background
// before the photo AI looks at it (tables, cables and clutter confuse the damage check).
// The browser sends a small copy of the photo; we answer with polygon points in its pixels.
// If anything goes wrong we return null and the photo is simply uploaded as it is.
import type { Tool } from '@aws-sdk/client-bedrock-runtime';
import { converse, parseJsonLoose } from './ai';
import { cfg } from './config';

export type Point = [number, number];

const OUTLINE_TOOL: Tool = {
  toolSpec: {
    name: 'laptop_outline',
    description: 'Give the outline of the laptop in the photo.',
    inputSchema: {
      json: {
        type: 'object',
        properties: {
          found: { type: 'boolean', description: 'false if there is no laptop in the photo' },
          points: {
            type: 'array',
            description: 'Corners of the laptop outline, clockwise, as [x, y] pixel coordinates.',
            items: { type: 'array', items: { type: 'number' }, minItems: 2, maxItems: 2 },
            maxItems: 24,
          },
        },
        required: ['found', 'points'],
      },
    },
  },
};

function prompt(w: number, h: number) {
  return `This photo (${w} x ${h} pixels) shows a laptop, maybe on a table with other things around it.
Trace the OUTER edge of the whole laptop as a polygon of 4 to 16 points, clockwise, in pixel coordinates (0,0 = top-left, ${w},${h} = bottom-right).
- Include every part of the laptop: lid, screen, keyboard base, hinges, corners, ports on the sides. If it is open, include both the screen and the base.
- Do NOT include the table, cables, chargers, hands, boxes or anything else.
- Follow the REAL edges tightly. The laptop is usually tilted or seen at an angle, so its corners are NOT the corners of a straight box: put each point exactly where you see a corner of the laptop. Use more points for rounded corners or an open laptop.
- Do not just give a rectangle around the laptop.
- If you are unsure where an edge is, put the point slightly OUTSIDE the laptop, never inside it.
Answer with the laptop_outline tool. If there is no laptop, found = false.`;
}

const area = (p: Point[]) => Math.abs(p.reduce((s, [x, y], i) => { const [x2, y2] = p[(i + 1) % p.length]; return s + x * y2 - x2 * y; }, 0)) / 2;

/** Turn the model's answer into safe pixel points, or null if it does not look like a laptop outline. */
export function normalizeOutline(raw: unknown, w: number, h: number): Point[] | null {
  if (!raw || typeof raw !== 'object') return null;
  const o = raw as { found?: unknown; points?: unknown };
  if (o.found === false || !Array.isArray(o.points)) return null;
  let pts: Point[] = [];
  for (const p of o.points) {
    if (Array.isArray(p) && p.length >= 2 && p.every((n) => typeof n === 'number' && isFinite(n))) pts.push([p[0], p[1]]);
    else if (p && typeof p === 'object' && typeof (p as { x?: unknown }).x === 'number' && typeof (p as { y?: unknown }).y === 'number') {
      pts.push([(p as { x: number }).x, (p as { y: number }).y]);
    }
  }
  if (pts.length < 3) return null;
  const maxX = Math.max(...pts.map((p) => p[0]));
  const maxY = Math.max(...pts.map((p) => p[1]));
  // Units: we ask for pixels, but some models answer in 0-1 fractions or on a 0-1000 grid.
  if (maxX <= 1 && maxY <= 1) pts = pts.map(([x, y]) => [x * w, y * h]);
  else if ((maxX > w * 1.05 || maxY > h * 1.05) && maxX <= 1000 && maxY <= 1000) pts = pts.map(([x, y]) => [(x / 1000) * w, (y / 1000) * h]);
  pts = pts.map(([x, y]) => [Math.round(Math.max(0, Math.min(w, x))), Math.round(Math.max(0, Math.min(h, y)))]);
  // A laptop photo: the laptop should cover a good part of the picture.
  const share = area(pts) / (w * h);
  if (share < 0.12) return null;
  return pts;
}

export async function findLaptopOutline(base64: string, w: number, h: number): Promise<Point[] | null> {
  if (cfg().mock) {
    return [[Math.round(w * 0.06), Math.round(h * 0.08)], [Math.round(w * 0.94), Math.round(h * 0.08)], [Math.round(w * 0.94), Math.round(h * 0.92)], [Math.round(w * 0.06), Math.round(h * 0.92)]];
  }
  const bytes = Uint8Array.from(Buffer.from(base64, 'base64'));
  try {
    const res = await converse({
      modelId: cfg().outlineModel,
      system: 'You locate objects in photos precisely.',
      messages: [{ role: 'user', content: [{ image: { format: 'jpeg', source: { bytes } } }, { text: prompt(w, h) }] }],
      tools: [OUTLINE_TOOL],
      forceTool: 'laptop_outline',
      maxTokens: 700,
      temperature: 0,
      timeoutMs: 8000,
    });
    const tool = res.content.find((b) => 'toolUse' in b && b.toolUse?.name === 'laptop_outline');
    const raw = tool && 'toolUse' in tool ? tool.toolUse?.input : parseJsonLoose(res.text);
    const pts = normalizeOutline(raw, w, h);
    if (!pts) console.warn('[parakh] outline: no usable laptop outline', JSON.stringify(raw)?.slice(0, 200));
    return pts;
  } catch (err) {
    console.warn('[parakh] outline failed', (err as Error)?.name, (err as Error)?.message);
    return null;
  }
}
