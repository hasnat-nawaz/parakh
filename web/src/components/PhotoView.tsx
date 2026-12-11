// A photo with the AI's defect boxes drawn on top.
// Boxes are stored on a 0-1000 scale, so we place them with percentages (works at any size).
// Edit mode: tap a box to remove it (AI was wrong) / bring it back; drag on the photo to add a missed defect.
import { useRef, useState, type PointerEvent } from 'react';
import { DEFECT_LABEL, DEFECT_TYPES, SEVERITIES, STEP_INFO, type Box, type DefectType, type FrameView, type Severity } from '../../../shared/types';

const SEV_COLOR: Record<Severity, string> = {
  light: 'border-amber-400 bg-amber-400/10',
  medium: 'border-orange-500 bg-orange-500/10',
  heavy: 'border-red-600 bg-red-600/15',
};

interface Props {
  frame: FrameView;
  editable?: boolean;
  onToggle?: (defectId: string, removed: boolean) => void;
  onAdd?: (d: { type: DefectType; severity: Severity; box: Box }) => void;
  className?: string;
}

export function PhotoView({ frame, editable = false, onToggle, onAdd, className = '' }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState<{ x0: number; y0: number; x1: number; y1: number } | null>(null);
  const [pending, setPending] = useState<Box | null>(null);
  const [type, setType] = useState<DefectType>('scratch');
  const [severity, setSeverity] = useState<Severity>('light');
  // Remember which URL failed, so a new URL (or a finished upload) gets a fresh try.
  const imgKey = `${frame.imageUrl}|${frame.status}|${frame.updatedAt}`;
  const [failedKey, setFailedKey] = useState<string | null>(null);
  const imgFailed = failedKey === imgKey;
  const setImgFailed = () => setFailedKey(imgKey);

  const ratio = frame.width && frame.height ? frame.width / frame.height : 16 / 9;
  const pos = (e: PointerEvent) => {
    const r = ref.current!.getBoundingClientRect();
    return {
      x: Math.max(0, Math.min(1000, ((e.clientX - r.left) / r.width) * 1000)),
      y: Math.max(0, Math.min(1000, ((e.clientY - r.top) / r.height) * 1000)),
    };
  };

  const canDraw = editable && !!onAdd && frame.status === 'done';
  const onDown = (e: PointerEvent) => {
    if (!canDraw || (e.target as HTMLElement).dataset.box) return;
    (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
    const p = pos(e);
    setPending(null);
    setDrag({ x0: p.x, y0: p.y, x1: p.x, y1: p.y });
  };
  const onMove = (e: PointerEvent) => {
    if (!drag) return;
    const p = pos(e);
    setDrag({ ...drag, x1: p.x, y1: p.y });
  };
  const onUp = () => {
    if (!drag) return;
    const box: Box = [Math.min(drag.x0, drag.x1), Math.min(drag.y0, drag.y1), Math.max(drag.x0, drag.x1), Math.max(drag.y0, drag.y1)].map(Math.round) as Box;
    setDrag(null);
    if (box[2] - box[0] > 15 && box[3] - box[1] > 15) setPending(box);
  };

  const rect = (b: Box) => ({ left: `${b[0] / 10}%`, top: `${b[1] / 10}%`, width: `${(b[2] - b[0]) / 10}%`, height: `${(b[3] - b[1]) / 10}%` });

  return (
    <div className={className}>
      <div
        ref={ref}
        className={`relative w-full overflow-hidden rounded-xl bg-zinc-100 ${canDraw ? 'cursor-crosshair touch-none' : ''}`}
        style={{ aspectRatio: String(ratio) }}
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={() => setDrag(null)}
      >
        {frame.imageUrl && !imgFailed ? (
          <img src={frame.imageUrl} alt={STEP_INFO[frame.step].label} className="absolute inset-0 h-full w-full object-cover" draggable={false} onError={setImgFailed} />
        ) : (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-1 text-zinc-400">
            <svg viewBox="0 0 24 24" className="h-8 w-8" fill="none" stroke="currentColor" strokeWidth="1.5">
              <rect x="3" y="5" width="18" height="12" rx="2" />
              <path d="M2 19h20" />
            </svg>
            <span className="text-xs">{frame.s3Key ? 'Photo could not load' : 'Sample (no photo)'}</span>
          </div>
        )}

        {frame.defects.map((d) => {
          if (d.removed && !editable) return null;
          return (
            <button
              key={d.id}
              type="button"
              data-box="1"
              disabled={!editable || !onToggle}
              onClick={() => onToggle?.(d.id, !d.removed)}
              className={`absolute rounded-md border-2 ${d.removed ? 'border-dashed border-zinc-400 bg-zinc-900/10 opacity-60' : SEV_COLOR[d.severity]} ${editable ? 'cursor-pointer' : 'cursor-default'}`}
              style={rect(d.box)}
              title={`${DEFECT_LABEL[d.type]} (${d.severity})${d.where ? ' · ' + d.where : ''}${editable ? (d.removed ? ' · tap to restore' : ' · tap to remove') : ''}`}
            >
              <span
                data-box="1"
                className={`absolute -top-0.5 left-0 -translate-y-full whitespace-nowrap rounded px-1 py-0.5 text-[10px] font-semibold leading-none ${d.removed ? 'bg-zinc-500 text-white line-through' : 'bg-zinc-900 text-white'}`}
              >
                {DEFECT_LABEL[d.type]}
                {d.source === 'manual' ? ' ✎' : ''}
              </span>
            </button>
          );
        })}

        {drag && <div className="absolute rounded-md border-2 border-dashed border-sky-500 bg-sky-500/10" style={rect([Math.min(drag.x0, drag.x1), Math.min(drag.y0, drag.y1), Math.max(drag.x0, drag.x1), Math.max(drag.y0, drag.y1)])} />}
        {pending && <div className="absolute rounded-md border-2 border-sky-500 bg-sky-500/20" style={rect(pending)} />}

        {frame.status === 'pending' && (
          <div className="absolute inset-0 flex items-center justify-center bg-white/60 text-xs font-medium text-zinc-700">
            <span className="flex items-center gap-2 rounded-full bg-white px-3 py-1.5 shadow">
              <span className="h-3 w-3 animate-spin rounded-full border-2 border-zinc-700 border-t-transparent" /> AI check chal raha hai…
            </span>
          </div>
        )}
      </div>

      {pending && (
        <div className="mt-2 flex flex-wrap items-center gap-2 rounded-xl border border-sky-200 bg-sky-50 p-2 text-sm">
          <span className="text-sky-800">New box:</span>
          <select className="rounded-lg border border-zinc-200 bg-white px-2 py-1" value={type} onChange={(e) => setType(e.target.value as DefectType)}>
            {DEFECT_TYPES.map((t) => (
              <option key={t} value={t}>
                {DEFECT_LABEL[t]}
              </option>
            ))}
          </select>
          <select className="rounded-lg border border-zinc-200 bg-white px-2 py-1" value={severity} onChange={(e) => setSeverity(e.target.value as Severity)}>
            {SEVERITIES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
          <button
            className="rounded-lg bg-sky-600 px-3 py-1 font-medium text-white"
            onClick={() => {
              onAdd?.({ type, severity, box: pending });
              setPending(null);
            }}
          >
            Add
          </button>
          <button className="px-2 py-1 text-zinc-500" onClick={() => setPending(null)}>
            Cancel
          </button>
        </div>
      )}
    </div>
  );
}
