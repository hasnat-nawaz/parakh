// Prepare a photo or short clip in the browser before upload:
//  - photo: fix rotation, resize to max 1280px wide, JPEG quality 0.85
//  - clip:  sample a frame every 0.5s on a 320x180 canvas, score sharpness
//           (sum of absolute neighbour pixel differences), keep the sharpest frame,
//           export it at 1280px wide as JPEG 0.85.
export interface Prepared {
  blob: Blob;
  width: number;
  height: number;
}

const MAX_W = 1280;

function toJpeg(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Could not create JPEG'))), 'image/jpeg', 0.85),
  );
}

function drawScaled(src: CanvasImageSource, w: number, h: number): HTMLCanvasElement {
  const scale = Math.min(1, MAX_W / w);
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(w * scale);
  canvas.height = Math.round(h * scale);
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(src, 0, 0, canvas.width, canvas.height);
  return canvas;
}

async function decodeImage(file: File): Promise<{ src: CanvasImageSource; w: number; h: number }> {
  try {
    const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
    return { src: bmp, w: bmp.width, h: bmp.height };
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

export async function preparePhoto(file: File): Promise<Prepared> {
  let decoded;
  try {
    decoded = await decodeImage(file);
  } catch {
    throw new Error(
      'Yeh photo format support nahi hota. JPG ya PNG use karein. (iPhone: Settings > Camera > Formats > Most Compatible)',
    );
  }
  const canvas = drawScaled(decoded.src, decoded.w, decoded.h);
  return { blob: await toJpeg(canvas), width: canvas.width, height: canvas.height };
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

export async function prepareClip(file: File, onProgress?: (pct: number) => void): Promise<Prepared> {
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
      onProgress?.(Math.round(((i + 1) / times.length) * 100));
    }
    await seek(video, bestT);
    const canvas = drawScaled(video, video.videoWidth, video.videoHeight);
    return { blob: await toJpeg(canvas), width: canvas.width, height: canvas.height };
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function prepareFile(file: File, onProgress?: (pct: number) => void): Promise<Prepared> {
  if (file.type.startsWith('video/')) return prepareClip(file, onProgress);
  return preparePhoto(file);
}
