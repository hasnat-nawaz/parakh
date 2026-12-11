// Simulates Flow A: the frame filter (sharpness + stillness), 3 kept frames per step,
// boxes arriving from the AI, a tick, then the next step. No camera involved.
import { useEffect, useRef, useState } from 'react'
import { HERO, STEPS, type Defect } from './data'

export const SHARP_THRESHOLD = 100

export function useScanSim(device = HERO) {
  const [stepIdx, setStepIdx] = useState(0)
  const [frames, setFrames] = useState(0) // kept frames in this step (max 3)
  const [sharpness, setSharpness] = useState(60)
  const [running, setRunning] = useState(true)
  const [stepDone, setStepDone] = useState(false)
  const [complete, setComplete] = useState(false)
  const lastKeep = useRef(0)
  const t = useRef(0)

  useEffect(() => {
    if (!running || complete) return
    const id = setInterval(() => {
      t.current += 1
      // Sharpness: a wobbly signal that mostly settles above the threshold
      setSharpness(s => {
        const target = t.current % 9 < 2 ? 55 : 150
        return Math.max(20, Math.min(220, s + (target - s) * 0.35 + (Math.random() - 0.5) * 30))
      })
    }, 500)
    return () => clearInterval(id)
  }, [running, complete])

  useEffect(() => {
    if (!running || complete || stepDone) return
    const now = Date.now()
    if (sharpness > SHARP_THRESHOLD && frames < 3 && now - lastKeep.current > 700) {
      lastKeep.current = now
      setFrames(f => f + 1)
    }
  }, [sharpness, running, complete, stepDone, frames])

  useEffect(() => {
    if (frames < 3 || stepDone) return
    setStepDone(true)
    const id = setTimeout(() => {
      if (stepIdx >= STEPS.length - 1) {
        setComplete(true)
      } else {
        setStepIdx(i => i + 1)
        setFrames(0)
      }
      setStepDone(false)
    }, 1100)
    return () => clearTimeout(id)
  }, [frames, stepDone, stepIdx])

  const step = STEPS[stepIdx]
  // Boxes "come back from the AI" after the first kept frame, one more per frame.
  const stepDefects: Defect[] = device.defects.filter(d => d.step === step.key)
  const visible = frames === 0 ? [] : stepDefects.slice(0, Math.max(1, frames))
  const found = device.defects.filter(d => STEPS.findIndex(s => s.key === d.step) < stepIdx || visible.includes(d))

  return {
    step, stepIdx, frames, sharpness, sharp: sharpness > SHARP_THRESHOLD, running, stepDone, complete,
    visible, found, device,
    toggle: () => setRunning(r => !r),
    skip: () => { setFrames(3) },
    restart: () => { setStepIdx(0); setFrames(0); setComplete(false); setStepDone(false); setRunning(true) },
  }
}
export type ScanSim = ReturnType<typeof useScanSim>
