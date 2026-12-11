// Prepare a photo or short clip in the browser before upload:
//  - photo: fix rotation
//  - clip:  sample a frame every 0.5s on a 320x180 canvas, score sharpness
//           (sum of absolute neighbour pixel differences), keep the sharpest frame
//  - white background (optional): a small copy goes to the website, the AI answers with the
//    laptop's outline, and we crop to the laptop and paint everything around it white, so the
//    damage check only looks at the laptop. If that fails, the photo is used as it is.
//  - final size: max 1280px long side and ~1.15 megapixels (the AI reads it without shrinking),
//    JPEG quality 0.88.
export interface Prepared {
  blob: Blob;
  width: number;
  height: number;
  /** true if the background was made white */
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
const SOURCE_LONG = 2560; // work copy; keeps detail when we crop to the laptop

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

/** Crop to the outline (plus a safety margin) and paint everything outside it white. */
export function whiteBackground(src: HTMLCanvasElement, pts: Point[]): HTMLCanvasElement {
  const W = src.width;
  const H = src.height;
  // Margin: never cut into the laptop's edges or corners, even if the outline is a bit tight.
  const margin = 0.03 * Math.max(W, H);
  const xs = pts.map((p) => p[0]);
  const ys = pts.map((p) => p[1]);
  const bx = Math.max(0, Math.floor(Math.min(...xs) - margin * 1.3));
  const by = Math.max(0, Math.floor(Math.min(...ys) - margin * 1.3));
  const cw = Math.min(W, Math.ceil(Math.max(...xs) + margin * 1.3)) - bx;
  const ch = Math.min(H, Math.ceil(Math.max(...ys) + margin * 1.3)) - by;
  const s = fit(cw, ch, MAX_LONG, MAX_PIXELS);

  const mask = canvasOf(cw * s, ch * s);
  const m = mask.getContext('2d')!;
  m.setTransform(s, 0, 0, s, -bx * s, -by * s);
  m.beginPath();
  pts.forEach(([x, y], i) => (i ? m.lineTo(x, y) : m.moveTo(x, y)));
  m.closePath();
  m.fillStyle = '#000';
  m.fill();
  m.lineJoin = 'round';
  m.lineWidth = margin * 2; // grows the shape by "margin" on every side
  m.strokeStyle = '#000';
  m.stroke();

  const laptop = canvasOf(mask.width, mask.height);
  const l = laptop.getContext('2d')!;
  l.imageSmoothingQuality = 'high';
  l.drawImage(src, bx, by, cw, ch, 0, 0, laptop.width, laptop.height);
  l.globalCompositeOperation = 'destination-in';
  l.drawImage(mask, 0, 0);

  const out = canvasOf(mask.width, mask.height);
  const o = out.getContext('2d')!;
  o.fillStyle = '#fff';
  o.fillRect(0, 0, out.width, out.height);
  o.drawImage(laptop, 0, 0);
  return out;
}

async function finish(src: HTMLCanvasElement, opts: PrepareOpts): Promise<Prepared> {
  let pts: Point[] | null = null;
  if (opts.findOutline) {
    opts.onStage?.('Finding the laptop edges…');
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
  const out = pts ? whiteBackground(src, pts) : drawScaled(src, src.width, src.height, fit(src.width, src.height, MAX_LONG, MAX_PIXELS));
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
