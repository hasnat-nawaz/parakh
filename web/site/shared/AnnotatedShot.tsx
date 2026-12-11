// A step photo with defect boxes laid over it. Themes control box styling.
// Optional: click a box to toggle it, drag on empty space to draw a manual box.
import { useRef, useState, type ReactNode } from 'react'
import { DeviceArt } from './DeviceArt'
import { DefectMarks } from './DefectMarks'
import type { Box, Defect, Device, Step } from './data'

interface Props {
  step: Step
  device: Device
  defects: Defect[]
  removed?: Set<string>
  backdrop?: string
  className?: string
  boxClass: (d: Defect, removed: boolean) => string
  label?: (d: Defect, removed: boolean) => ReactNode
  onToggle?: (id: string) => void
  onDraw?: (box: Box) => void
  drawClass?: string
  children?: ReactNode
  animate?: boolean
  /** Real photo to show instead of the drawn stand-in. */
  photo?: string
  /** Defects to draw on the device itself (the scratch). Defaults to the boxed defects. */
  marks?: Defect[]
}

export function AnnotatedShot({
  step, device, defects, removed, backdrop, className = '', boxClass, label, onToggle, onDraw, drawClass = 'border-2 border-dashed border-white', children, animate, photo, marks,
}: Props) {
  const ref = useRef<HTMLDivElement>(null)
  const [drag, setDrag] = useState<{ x0: number; y0: number; x1: number; y1: number } | null>(null)

  const toUnits = (e: React.PointerEvent) => {
    const r = ref.current!.getBoundingClientRect()
    return { x: Math.round(((e.clientX - r.left) / r.width) * 1000), y: Math.round(((e.clientY - r.top) / r.height) * 1000) }
  }

  return (
    <div
      ref={ref}
      className={`relative overflow-hidden select-none ${onDraw ? 'cursor-crosshair' : ''} ${className}`}
      onPointerDown={onDraw ? e => { if (e.target !== e.currentTarget && !(e.target as HTMLElement).dataset.bg) return; const p = toUnits(e); setDrag({ x0: p.x, y0: p.y, x1: p.x, y1: p.y }); (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId) } : undefined}
      onPointerMove={drag ? e => { const p = toUnits(e); setDrag(dr => dr && { ...dr, x1: p.x, y1: p.y }) } : undefined}
      onPointerUp={drag ? () => {
        const b: Box = [Math.min(drag.x0, drag.x1), Math.min(drag.y0, drag.y1), Math.max(drag.x0, drag.x1), Math.max(drag.y0, drag.y1)]
        if (b[2] - b[0] > 25 && b[3] - b[1] > 25) onDraw?.(b)
        setDrag(null)
      } : undefined}
    >
      <div data-bg="1" className="absolute inset-0">
        <div className="w-full h-full pointer-events-none">{photo ? <img src={photo} alt={`${device.make} ${device.model}`} draggable={false} className="w-full h-full object-cover" /> : <DeviceArt step={step} device={device} backdrop={backdrop} />}</div>
      </div>
      {/* A real photo that already shows its scratch gets only the box, not a drawn one */}
      {!(photo && device.photoMarks) && <DefectMarks defects={marks ?? defects} />}
      <div data-bg="1" className="absolute inset-0" />
      {defects.map(d => {
        const off = removed?.has(d.id) ?? false
        return (
          <button
            key={d.id}
            type="button"
            onClick={onToggle ? e => { e.stopPropagation(); onToggle(d.id) } : undefined}
            className={`absolute ${animate ? 'box-in' : ''} ${onToggle ? 'cursor-pointer' : 'cursor-default pointer-events-none'} ${boxClass(d, off)}`}
            style={{ left: `${d.box[0] / 10}%`, top: `${d.box[1] / 10}%`, width: `${(d.box[2] - d.box[0]) / 10}%`, height: `${(d.box[3] - d.box[1]) / 10}%` }}
            title={onToggle ? (off ? 'Restore' : 'Remove') : undefined}
          >
            {label?.(d, off)}
          </button>
        )
      })}
      {drag && (
        <div
          className={`absolute pointer-events-none ${drawClass}`}
          style={{ left: `${Math.min(drag.x0, drag.x1) / 10}%`, top: `${Math.min(drag.y0, drag.y1) / 10}%`, width: `${Math.abs(drag.x1 - drag.x0) / 10}%`, height: `${Math.abs(drag.y1 - drag.y0) / 10}%` }}
        />
      )}
      {children}
    </div>
  )
}
