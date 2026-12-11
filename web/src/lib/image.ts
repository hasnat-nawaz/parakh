// Prepare a photo or short clip in the browser before upload:
//  - photo: fix rotation
//  - clip:  sample a frame every 0.5s on a 320x180 canvas, score sharpness
//           (sum of absolute neighbour pixel differences), keep the sharpest frame
//  - blur background (optional): a small copy goes to the website, the AI answers with the
//    laptop's outline, we work out the background (outline + similar colours) and blur it.
//    The photo keeps its full framing; nothing is cropped. If that fails, it is used as it is.
//  - final size: max 1280px long side and ~1.15 megapixels (the AI reads it without shrinking),
//    JPEG quality 0.88.
export interface Prepared {
  blob: Blob;
  width: number;
  height: number;
  /** true if the background was blurred */
  cleaned: boolean;
}

export type Point = [number, number];
/** Gets a small JPEG (base64) and its size, returns the laptop outline in its pixels (or null). */
export type OutlineFinder = (jpegBase64: string, width: number, height: number) => Promise<Point[] | null>;

export interface PrepareOpts {
  onProgress?: (pct: number) => void;
  onStage?: (message: string) => void;
  findOutline?: OutlineFinder;
}

const MAX_LONG = 1280;
const MAX_PIXELS = 1_150_000;
const SOURCE_LONG = 2560; // work copy before the final resize

function fit(w: number, h: number, maxLong: number, maxPixels = Infinity): number {
  return Math.min(1, maxLong / Math.max(w, h), Math.sqrt(maxPixels / (w * h)));
}

function canvasOf(w: number, h: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  return c;
}

function drawScaled(src: CanvasImageSource, w: number, h: number, scale: number): HTMLCanvasElement {
  const canvas = canvasOf(w * scale, h * scale);
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(src, 0, 0, canvas.width, canvas.height);
  return canvas;
}

function toJpeg(canvas: HTMLCanvasElement, quality = 0.88): Promise<Blob> {
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Could not create JPEG'))), 'image/jpeg', quality),
  );
}

/**
 * Strong blur that works in every browser (no canvas "filter", which older Safari lacks):
 * shrink the picture in halves down to ~`targetLong` pixels, then enlarge it back.
 */
function shrinkBlur(src: HTMLCanvasElement, targetLong: number, outW: number, outH: number): HTMLCanvasElement {
  let cur = src;
  while (Math.max(cur.width, cur.height) / 2 >= targetLong) {
    const next = canvasOf(cur.width / 2, cur.height / 2);
    const c = next.getContext('2d')!;
    c.imageSmoothingQuality = 'high';
    c.drawImage(cur, 0, 0, next.width, next.height);
    cur = next;
  }
  // Enlarge in two steps for a smoother result.
  const mid = canvasOf(Math.min(outW, cur.width * 4), Math.min(outH, cur.height * 4));
  const m = mid.getContext('2d')!;
  m.imageSmoothingQuality = 'high';
  m.drawImage(cur, 0, 0, mid.width, mid.height);
  const out = canvasOf(outW, outH);
  const o = out.getContext('2d')!;
  o.imageSmoothingQuality = 'high';
  o.drawImage(mid, 0, 0, outW, outH);
  return out;
}

function polygonPath(ctx: CanvasRenderingContext2D, pts: Point[]) {
  ctx.beginPath();
  pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  ctx.closePath();
}

/**
 * Which pixels are background? Works on a small copy (max 480px) and returns a canvas of that
 * size whose opaque pixels are the LAPTOP.
 *  1. Everything outside the AI's outline (grown by a small safety margin) is background.
 *  2. The outline is often rough (almost a rectangle), so background is also "grown" inwards
 *     from there over smooth, similar colours (table, wall, cloth), like a magic wand.
 *  3. The middle of the outline (shrunk by 6%) is always laptop, so the laptop stays safe.
 */
function laptopMask(src: HTMLCanvasElement, pts: Point[]): HTMLCanvasElement {
  const sc = Math.min(1, 480 / Math.max(src.width, src.height));
  const w = Math.max(2, Math.round(src.width * sc));
  const h = Math.max(2, Math.round(src.height * sc));
  const n = w * h;
  const sp: Point[] = pts.map(([x, y]) => [x * sc, y * sc]);
  const xs = sp.map((p) => p[0]);
  const ys = sp.map((p) => p[1]);
  const boxMin = Math.min(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys));

  // Colours, smoothed (two-step shrink removes wood grain and noise).
  const half = canvasOf(w * 2, h * 2);
  half.getContext('2d')!.drawImage(src, 0, 0, half.width, half.height);
  const small = canvasOf(w, h);
  const sctx = small.getContext('2d', { willReadFrequently: true })!;
  sctx.imageSmoothingQuality = 'high';
  sctx.drawImage(half, 0, 0, w, h);
  const px = sctx.getImageData(0, 0, w, h).data;

  // Inside = outline + margin. Core = outline shrunk (always laptop).
  const zone = canvasOf(w, h);
  const z = zone.getContext('2d', { willReadFrequently: true })!;
  polygonPath(z, sp);
  z.fillStyle = '#000';
  z.fill();
  z.lineJoin = 'round';
  z.lineWidth = 0.024 * Math.max(w, h);
  z.strokeStyle = '#000';
  z.stroke();
  const inside = z.getImageData(0, 0, w, h).data;
  z.clearRect(0, 0, w, h);
  polygonPath(z, sp);
  z.fill();
  z.globalCompositeOperation = 'destination-out';
  z.lineWidth = 0.12 * boxMin;
  z.stroke();
  const core = z.getImageData(0, 0, w, h).data;

  // Seeds: pixels clearly outside the outline. Their average colour is "the background".
  let sr = 0, sg = 0, sb = 0, sn = 0, insideCount = 0;
  for (let i = 0; i < n; i++) {
    if (inside[i * 4 + 3] < 128) {
      sr += px[i * 4]; sg += px[i * 4 + 1]; sb += px[i * 4 + 2]; sn++;
    } else insideCount++;
  }
  const grow = (protectCore: boolean): Uint8Array => {
    const bg = new Uint8Array(n);
    const queue = new Int32Array(n);
    let qt = 0;
    for (let i = 0; i < n; i++) if (inside[i * 4 + 3] < 128) (bg[i] = 1), (queue[qt++] = i);
    if (!sn) return bg;
    const mr = sr / sn, mg = sg / sn, mb = sb / sn;
    const STEP = 18 * 18; // allowed colour change between neighbours
    const FAR = 95 * 95; // allowed distance from the average background colour
    for (let qh = 0; qh < qt; qh++) {
      const i = queue[qh];
      const x = i % w;
      const r = px[i * 4], g = px[i * 4 + 1], b = px[i * 4 + 2];
      const nbs = [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i >= w ? i - w : -1, i < n - w ? i + w : -1];
      for (const j of nbs) {
        if (j < 0 || bg[j] || (protectCore && core[j * 4 + 3] >= 128)) continue;
        const dr = px[j * 4] - r, dg = px[j * 4 + 1] - g, db = px[j * 4 + 2] - b;
        const er = px[j * 4] - mr, eg = px[j * 4 + 1] - mg, eb = px[j * 4 + 2] - mb;
        if (dr * dr + dg * dg + db * db <= STEP && er * er + eg * eg + eb * eb <= FAR) {
          bg[j] = 1;
          queue[qt++] = j;
        }
      }
    }
    return bg;
  };
  // First trust the colours (the outline may be a rough rectangle). If that would call more
  // than 45% of the outline "background", the laptop looks like the table: then keep the
  // middle of the outline safe.
  let bg = grow(false);
  let eaten = 0;
  for (let i = 0; i < n; i++) if (bg[i] && inside[i * 4 + 3] >= 128) eaten++;
  if (insideCount && eaten / insideCount > 0.45) bg = grow(true);

  // Laptop = not background. Grow the laptop by 1 pixel so its edges are never blurred.
  const mask = canvasOf(w, h);
  const mctx = mask.getContext('2d')!;
  const md = mctx.createImageData(w, h);
  for (let i = 0; i < n; i++) {
    const x = i % w;
    const lap = (j: number) => !bg[j];
    if (lap(i) || (x > 0 && lap(i - 1)) || (x < w - 1 && lap(i + 1)) || (i >= w && lap(i - w)) || (i < n - w && lap(i + w))) md.data[i * 4 + 3] = 255;
  }
  mctx.putImageData(md, 0, 0);
  return mask;
}

/**
 * Same photo, same framing (nothing is cropped or zoomed): the laptop stays sharp and the
 * background around it is blurred, so the damage check only pays attention to the laptop.
 */
export function blurBackground(src: HTMLCanvasElement, pts: Point[]): HTMLCanvasElement {
  const s = fit(src.width, src.height, MAX_LONG, MAX_PIXELS);
  const sharp = drawScaled(src, src.width, src.height, s);
  const w = sharp.width;
  const h = sharp.height;
  const mask = laptopMask(src, pts);

  const out = shrinkBlur(sharp, 40, w, h);
  const laptop = canvasOf(w, h);
  const l = laptop.getContext('2d')!;
  l.drawImage(sharp, 0, 0);
  l.globalCompositeOperation = 'destination-in';
  l.imageSmoothingQuality = 'high';
  l.drawImage(mask, 0, 0, w, h); // enlarging the small mask gives a soft 1-2px edge
  out.getContext('2d')!.drawImage(laptop, 0, 0);
  return out;
}

async function finish(src: HTMLCanvasElement, opts: PrepareOpts): Promise<Prepared> {
  let pts: Point[] | null = null;
  if (opts.findOutline) {
    opts.onStage?.('Finding the laptop…');
    const small = drawScaled(src, src.width, src.height, fit(src.width, src.height, 768, 500_000));
    const base64 = small.toDataURL('image/jpeg', 0.8).split(',')[1] ?? '';
    try {
      const found = await opts.findOutline(base64, small.width, small.height);
      if (found && found.length >= 3) {
        const k = src.width / small.width;
        pts = found.map(([x, y]) => [x * k, y * k]);
      }
    } catch {
      pts = null; // never block the upload
    }
  }
  const out = pts ? blurBackground(src, pts) : drawScaled(src, src.width, src.height, fit(src.width, src.height, MAX_LONG, MAX_PIXELS));
  return { blob: await toJpeg(out), width: out.width, height: out.height, cleaned: !!pts };
}

async function decodeImage(file: File): Promise<{ src: CanvasImageSource; w: number; h: number; close?: () => void }> {
  try {
    const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
    return { src: bmp, w: bmp.width, h: bmp.height, close: () => bmp.close() };
  } catch {
    const url = URL.createObjectURL(file);
    try {
      const img = new Image();
      img.src = url;
      await img.decode();
      return { src: img, w: img.naturalWidth, h: img.naturalHeight };
    } finally {
      setTimeout(() => URL.revokeObjectURL(url), 5000);
    }
  }
}

export async function preparePhoto(file: File, opts: PrepareOpts = {}): Promise<Prepared> {
  let decoded;
  try {
    decoded = await decodeImage(file);
  } catch {
    throw new Error(
      'Yeh photo format support nahi hota. JPG ya PNG use karein. (iPhone: Settings > Camera > Formats > Most Compatible)',
    );
  }
  const work = drawScaled(decoded.src, decoded.w, decoded.h, fit(decoded.w, decoded.h, SOURCE_LONG));
  decoded.close?.();
  return finish(work, opts);
}

function seek(video: HTMLVideoElement, t: number): Promise<void> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Video seek timed out')), 5000);
    video.onseeked = () => {
      clearTimeout(timer);
      resolve();
    };
    video.currentTime = t;
  });
}

function sharpness(ctx: CanvasRenderingContext2D, w: number, h: number): number {
  const { data } = ctx.getImageData(0, 0, w, h);
  const gray = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) gray[i] = data[i * 4] * 0.299 + data[i * 4 + 1] * 0.587 + data[i * 4 + 2] * 0.114;
  let sum = 0;
  for (let y = 0; y < h - 1; y++) {
    for (let x = 0; x < w - 1; x++) {
      const p = gray[y * w + x];
      sum += Math.abs(p - gray[y * w + x + 1]) + Math.abs(p - gray[(y + 1) * w + x]);
    }
  }
  return sum;
}

export async function prepareClip(file: File, opts: PrepareOpts = {}): Promise<Prepared> {
  if (file.size > 80 * 1024 * 1024) throw new Error('Clip bohat bara hai (80 MB se zyada). 5-10 second ka clip lein.');
  const url = URL.createObjectURL(file);
  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.preload = 'auto';
  video.src = url;
  try {
    await new Promise<void>((resolve, reject) => {
      video.onloadeddata = () => resolve();
      video.onerror = () => reject(new Error('Yeh video chal nahi sakti. MP4 clip use karein ya photo lein.'));
      setTimeout(() => reject(new Error('Video load hone mein bohat time lag raha hai.')), 15000);
    });
    const duration = Math.min(isFinite(video.duration) ? video.duration : 0, 30);
    const small = document.createElement('canvas');
    small.width = 320;
    small.height = 180;
    const sctx = small.getContext('2d', { willReadFrequently: true })!;
    let bestT = 0;
    let best = -1;
    const times: number[] = [];
    for (let t = 0.1; t < Math.max(duration, 0.2); t += 0.5) times.push(t);
    for (let i = 0; i < times.length; i++) {
      await seek(video, times[i]);
      sctx.drawImage(video, 0, 0, 320, 180);
      const s = sharpness(sctx, 320, 180);
      if (s > best) {
        best = s;
        bestT = times[i];
      }
      opts.onProgress?.(Math.round(((i + 1) / times.length) * 100));
    }
    await seek(video, bestT);
    const work = drawScaled(video, video.videoWidth, video.videoHeight, fit(video.videoWidth, video.videoHeight, SOURCE_LONG));
    return await finish(work, opts);
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function prepareFile(file: File, opts: PrepareOpts = {}): Promise<Prepared> {
  if (file.type.startsWith('video/')) return prepareClip(file, opts);
  return preparePhoto(file, opts);
}
