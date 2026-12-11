import { useEffect, useState } from 'react';
import { Download, ExternalLink } from 'lucide-react';
import type { CardSummary, PublicCard } from '../../../shared/types';
import { downloadDataUrl, makePoster, qrDataUrl } from '../lib/qr';
import { WaIcon, btnLime, pill } from './brand';
import { CopyButton, Spinner, toast } from './ui';

const ghost = `${pill} h-10 flex-1 px-4 text-sm bg-white/10 text-white hover:bg-white/16 disabled:opacity-50`;

function OneQr({ title, hint, url, filename, whatsapp }: { title: string; hint: string; url: string | null; filename: string; whatsapp?: boolean }) {
  const [img, setImg] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    if (url) qrDataUrl(url).then((d) => alive && setImg(d)).catch(() => alive && setImg(null));
    return () => {
      alive = false;
    };
  }, [url]);
  return (
    <div className="flex flex-col rounded-3xl bg-fir p-5 text-white">
      <div className="flex items-center gap-2 font-semibold text-sulu">
        {whatsapp && <WaIcon className="h-4 w-4" />}
        {title}
      </div>
      <div className="mt-0.5 text-sm text-white/70">{hint}</div>
      {url ? (
        <>
          <div className="mx-auto my-5 rounded-2xl bg-white p-3">
            <div className="grid aspect-square w-40 place-items-center">{img ? <img src={img} alt={title} className="h-full w-full" /> : <Spinner className="h-6 w-6 text-fir" />}</div>
          </div>
          <div className="break-all rounded-xl bg-white/8 px-3 py-2 font-mono text-[0.6875rem] leading-relaxed text-white/75">{url}</div>
          <a href={url} target="_blank" rel="noopener noreferrer" className={`${btnLime} mt-3 h-11 w-full text-[0.95rem]`}>
            {whatsapp ? (
              <>
                <WaIcon /> Continue on WhatsApp
              </>
            ) : (
              <>
                <ExternalLink size={17} strokeWidth={2} /> Open card page
              </>
            )}
          </a>
          <div className="mt-2 flex gap-2">
            <button type="button" className={ghost} disabled={!img} onClick={() => img && downloadDataUrl(img, filename)}>
              <Download size={15} strokeWidth={2} /> PNG
            </button>
            <CopyButton text={url} label="Copy link" className={ghost} />
          </div>
        </>
      ) : (
        <p className="mt-4 rounded-2xl bg-white/10 p-3 text-sm text-white/85">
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
        <OneQr title="WhatsApp QR" hint="Opens WhatsApp with the question already typed" url={card.links.whatsappUrl} filename={`${card.id}-whatsapp-qr.png`} whatsapp />
      </div>
      <button
        type="button"
        className="btn-outline w-full"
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
        {busy ? <Spinner /> : <Download size={17} strokeWidth={2} />} Download Instagram post (photo + price + WhatsApp QR)
      </button>
    </div>
  );
}
