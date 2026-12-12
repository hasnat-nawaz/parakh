// One photo with its defect boxes (read only). Boxes are 0-1000 of the photo itself, so the photo keeps its own
// shape, fits whole inside its box (any box shape) and the boxes sit exactly on top of it.
import { useState, type ReactNode } from 'react';
import type { Defect, FrameView } from '../../../shared/types';

interface Props {
  frame: FrameView;
  alt: string;
  className?: string;
  /** Show the boxes (off for small thumbnails). */
  boxes?: boolean;
  label?: (d: Defect) => ReactNode;
}

export function PhotoBoxes({ frame, alt, className = '', boxes = true, label }: Props) {
  const [natural, setNatural] = useState<[number, number] | null>(null);
  const w = frame.width ?? natural?.[0] ?? 1;
  const h = frame.height ?? natural?.[1] ?? 1;
  return (
    <div className={`relative grid place-items-center overflow-hidden ${className}`} style={{ containerType: 'size' }}>
      <div className="relative" style={{ aspectRatio: `${w} / ${h}`, width: `min(100cqw, calc(100cqh * ${w / h}))` }}>
        {frame.imageUrl && (
          <img
            src={frame.imageUrl}
            alt={alt}
            draggable={false}
            className="absolute inset-0 h-full w-full object-cover"
            onLoad={(e) => !frame.width && setNatural([e.currentTarget.naturalWidth, e.currentTarget.naturalHeight])}
          />
        )}
        {boxes &&
          frame.defects
            .filter((d) => !d.removed)
            .map((d) => (
              <span
                key={d.id}
                className="pointer-events-none absolute rounded-md border-2 border-accent bg-accent/[.06]"
                style={{ left: `${d.box[0] / 10}%`, top: `${d.box[1] / 10}%`, width: `${(d.box[2] - d.box[0]) / 10}%`, height: `${(d.box[3] - d.box[1]) / 10}%` }}
              >
                {label?.(d)}
              </span>
            ))}
      </div>
    </div>
  );
}
