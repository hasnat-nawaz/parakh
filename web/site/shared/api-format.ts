// COPY of hasnats backend + stuff/parakh/shared/format.ts. Keep in sync with the backend, do not edit here.
// Small display helpers shared by website and API (bot fact sheets, listing text).
import type { Device } from './api-types'; // (import path changed for this copy)

export function deviceTitle(d: Pick<Device, 'make' | 'model'>): string {
  const t = [d.make, d.model].filter(Boolean).join(' ').trim();
  return t || 'Unknown laptop';
}

export function storageText(d: Pick<Device, 'disks'>): string | null {
  if (!d.disks.length) return null;
  return d.disks
    .map((x) => {
      const size = x.sizeGb ? (x.sizeGb >= 1000 ? `${(x.sizeGb / 1000).toFixed(x.sizeGb % 1000 ? 1 : 0)} TB` : `${x.sizeGb} GB`) : '';
      return [size, x.type].filter(Boolean).join(' ');
    })
    .filter(Boolean)
    .join(' + ') || null;
}

export function screenText(d: Pick<Device, 'screen'>): string | null {
  const s = d.screen;
  const parts = [
    s.sizeInches ? `${s.sizeInches}"` : null,
    s.resolution ? s.resolution.replace('x', '×') : null,
    s.refreshHz && s.refreshHz > 60 ? `${s.refreshHz}Hz` : null,
    s.touch ? 'Touch' : null,
  ].filter(Boolean);
  return parts.length ? parts.join(' · ') : null;
}

export function ramText(d: Pick<Device, 'ramGb' | 'ramType'>): string | null {
  if (!d.ramGb) return null;
  return `${d.ramGb} GB${d.ramType && d.ramType !== 'Unknown' ? ' ' + d.ramType : ''}`;
}

export function formatPkr(n: number | null | undefined): string {
  if (n === null || n === undefined) return 'Price on request';
  return 'Rs ' + Math.round(n).toLocaleString('en-PK');
}

export function whatsappText(cardId: string, title: string): string {
  return `Salam! Kya yeh laptop available hai? ${title} (${cardId})`;
}

export function whatsappUrl(botNumber: string | null | undefined, text: string): string | null {
  const digits = (botNumber ?? '').replace(/\D/g, '');
  if (!digits) return null;
  return `https://wa.me/${digits}?text=${encodeURIComponent(text)}`;
}
