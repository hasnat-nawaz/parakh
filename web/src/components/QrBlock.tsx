import { useEffect, useState } from 'react';
import type { CardSummary, PublicCard } from '../../../shared/types';
import { downloadDataUrl, makePoster, qrDataUrl } from '../lib/qr';
import { CopyButton, Spinner, toast } from './ui';

function OneQr({ title, hint, url, filename }: { title: string; hint: string; url: string | null; filename: string }) {
  const [img, setImg] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    if (url) qrDataUrl(url).then((d) => alive && setImg(d)).catch(() => setImg(null));
    return () => {
      alive = false;
    };
  }, [url]);
  return (
    <div className="flex flex-col rounded-2xl border border-zinc-200 bg-white p-4">
      <div className="text-sm font-semibold">{title}</div>
      <div className="text-xs text-zinc-500">{hint}</div>
      {url ? (
        <>
          <div className="mx-auto my-3 aspect-square w-44">{img ? <img src={img} alt={title} className="h-full w-full" /> : <Spinner className="m-auto mt-16 h-6 w-6" />}</div>
          <div className="mb-3 break-all rounded-lg bg-zinc-50 px-2 py-1.5 font-mono text-[11px] text-zinc-600">{url}</div>
          <div className="mt-auto flex flex-wrap gap-2">
            <button className="btn-secondary flex-1" disabled={!img} onClick={() => img && downloadDataUrl(img, filename)}>
              Download PNG
            </button>
            <CopyButton text={url} label="Copy link" className="btn-secondary flex-1" />
          </div>
        </>
      ) : (
        <p className="mt-3 rounded-lg bg-amber-50 p-3 text-xs text-amber-800">
          WhatsApp number not set. Add BOT_WHATSAPP_NUMBER in Netlify environment variables, then redeploy.
        </p>
      )}
    </div>
  );
}

export function QrBlock({ card, photoUrl }: { card: CardSummary | PublicCard; photoUrl: string | null }) {
  const [busy, setBusy] = useState(false);
  return (
    <div className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <OneQr title="Card page QR" hint="Opens the inspection card website" url={card.links.cardUrl} filename={`${card.id}-card-qr.png`} />
        <OneQr title="WhatsApp QR" hint="Opens WhatsApp with the question already typed" url={card.links.whatsappUrl} filename={`${card.id}-whatsapp-qr.png`} />
      </div>
      <button
        className="btn-primary w-full"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          try {
            downloadDataUrl(await makePoster(card, photoUrl), `${card.id}-instagram-post.png`);
          } catch (err) {
            toast(`Poster failed: ${(err as Error).message}`, 'error');
          } finally {
            setBusy(false);
          }
        }}
      >
        {busy ? <Spinner /> : null} Download Instagram post (photo + price + WhatsApp QR)
      </button>
    </div>
  );
}
