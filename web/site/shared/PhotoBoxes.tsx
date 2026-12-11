// One backend photo with its defect boxes. Boxes are 0-1000 of the photo itself, so the photo keeps its own
// shape inside the square tile and the boxes sit on top of exactly that area.
import { useState, type ReactNode } from 'react'
import type { Defect, FrameView } from './api-types'

interface Props {
  frame: FrameView
  alt: string
  className?: string
  /** Show the boxes (off for small thumbnails). */
  boxes?: boolean
  boxClass?: string
  label?: (d: Defect) => ReactNode
}

export function PhotoBoxes({ frame, alt, className = '', boxes = true, boxClass = '', label }: Props) {
  const [natural, setNatural] = useState<[number, number] | null>(null)
  const w = frame.width ?? natural?.[0] ?? 1, h = frame.height ?? natural?.[1] ?? 1
  const wide = w >= h
  return (
    <div className={`relative overflow-hidden grid place-items-center ${className}`}>
      <div className="relative" style={{ aspectRatio: `${w} / ${h}`, width: wide ? '100%' : 'auto', height: wide ? 'auto' : '100%' }}>
        {frame.imageUrl && (
          <img src={frame.imageUrl} alt={alt} draggable={false} className="absolute inset-0 w-full h-full object-cover"
            onLoad={e => !frame.width && setNatural([e.currentTarget.naturalWidth, e.currentTarget.naturalHeight])} />
        )}
        {boxes && frame.defects.filter(d => !d.removed).map(d => (
          <span key={d.id} className={`absolute pointer-events-none ${boxClass}`}
            style={{ left: `${d.box[0] / 10}%`, top: `${d.box[1] / 10}%`, width: `${(d.box[2] - d.box[0]) / 10}%`, height: `${(d.box[3] - d.box[1]) / 10}%` }}>
            {label?.(d)}
          </span>
        ))}
      </div>
    </div>
  )
}
