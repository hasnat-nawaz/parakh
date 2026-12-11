import QRCode from 'qrcode';
import type { CardSummary, PublicCard } from '../../../shared/types';
import { formatPkr } from '../../../shared/format';

/** QR code as a PNG data URL. qrcode.toDataURL draws the code on a canvas and returns base64 PNG. */
export function qrDataUrl(text: string, size = 512): Promise<string> {
  return QRCode.toDataURL(text, { width: size, margin: 2, errorCorrectionLevel: 'M', color: { dark: '#0a0a0a', light: '#ffffff' } });
}

export function downloadDataUrl(dataUrl: string, filename: string) {
  const a = document.createElement('a');
  a.href = dataUrl;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
}

function loadImage(src: string, cors: boolean): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    if (cors) img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('image failed'));
    img.src = src;
  });
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/** Instagram-ready poster (1080x1350): laptop photo, key facts, price and a WhatsApp QR. */
export async function makePoster(card: CardSummary | PublicCard, photoUrl: string | null): Promise<string> {
  const W = 1080;
  const H = 1350;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, W, H);

  // Photo area
  const PH = 640;
  ctx.fillStyle = '#f4f4f5';
  ctx.fillRect(0, 0, W, PH);
  if (photoUrl) {
    try {
      const img = await loadImage(photoUrl, !photoUrl.startsWith('/') && !photoUrl.startsWith('data:'));
      const s = Math.max(W / img.width, PH / img.height);
      const w = img.width * s;
      const h = img.height * s;
      ctx.drawImage(img, (W - w) / 2, (PH - h) / 2, w, h);
    } catch {
      /* no photo: keep grey */
    }
  }

  const title = 'title' in card ? card.title : [card.device.make, card.device.model].filter(Boolean).join(' ');
  const grade = 'grade' in card ? card.grade : card.visual.grade;
  const score = 'score' in card ? card.score : card.visual.score;
  const price = 'pricePkr' in card ? card.pricePkr : card.listing.pricePkr;
  const battery = 'batteryPct' in card ? card.batteryPct : card.device.battery?.healthPct ?? null;
  const cpu = 'device' in card ? card.device.cpu : card.cpu;
  const ram = 'ramGb' in card ? card.ramGb : card.device.ramGb;

  // Grade badge on the photo
  if (grade) {
    const colors: Record<string, string> = { A: '#059669', B: '#d97706', C: '#dc2626' };
    roundRect(ctx, 48, 48, 230, 110, 28);
    ctx.fillStyle = colors[grade] ?? '#18181b';
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 64px system-ui, sans-serif';
    ctx.fillText(grade, 78, 128);
    ctx.font = '600 34px system-ui, sans-serif';
    ctx.fillText(`${score ?? '-'}/10`, 140, 122);
  }

  ctx.fillStyle = '#0a0a0a';
  ctx.font = 'bold 64px system-ui, sans-serif';
  ctx.fillText(title.slice(0, 26), 56, PH + 100);
  ctx.fillStyle = '#52525b';
  ctx.font = '36px system-ui, sans-serif';
  ctx.fillText([cpu, ram ? `${ram} GB RAM` : null].filter(Boolean).join(' · ').slice(0, 46), 56, PH + 160);
  ctx.fillText(`Battery health: ${battery ?? 'not checked'}${battery ? '%' : ''}`, 56, PH + 212);

  ctx.fillStyle = '#0a0a0a';
  ctx.font = 'bold 72px system-ui, sans-serif';
  ctx.fillText(formatPkr(price), 56, PH + 330);

  ctx.fillStyle = '#16a34a';
  ctx.font = '600 38px system-ui, sans-serif';
  ctx.fillText('Scan karein, WhatsApp pe poochein', 56, PH + 420);
  ctx.fillStyle = '#52525b';
  ctx.font = '30px system-ui, sans-serif';
  ctx.fillText('Scan to ask on WhatsApp', 56, PH + 466);
  ctx.fillText(`Card ${card.id} · verified by Parakh`, 56, PH + 520);

  const target = card.links.whatsappUrl ?? card.links.cardUrl;
  const qr = await loadImage(await qrDataUrl(target, 300), false);
  ctx.drawImage(qr, W - 56 - 300, PH + 300, 300, 300);

  ctx.fillStyle = '#f4f4f5';
  ctx.fillRect(0, H - 70, W, 70);
  ctx.fillStyle = '#71717a';
  ctx.font = '26px system-ui, sans-serif';
  ctx.fillText('SYNTHETIC DATA — demo only', 56, H - 26);

  return canvas.toDataURL('image/png');
}
