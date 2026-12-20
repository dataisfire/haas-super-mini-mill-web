import { SMM, clamp, PROBE, TABLE_CENTER } from '../cnc/machine'
import type { Controller } from '../cnc/controller'
import { landing } from './chips'
import { CHAMBER } from './debrisPhysics'

// Relative to the spindle gauge line. Two extended hoses and the three
// discharge faces measured in Rev 2, all in the renderer coordinate frame.
export const outlets = [
  [55, -54, -51],
  [-55, -54, -51],
  [79.45, 26.8, -29.6],
  [59.97, 26.8, 56.6],
  [-42.49, 26.8, 80.82],
]
export type Impact = { x: number; y: number; z: number; onStock: boolean }
export function releasePlane(s: Controller) {
  return SMM.maxNose + s.machine.z
}

export function surfaceAt(s: Controller, x: number, z: number) {
  const stock = s.stock
  const dx = x + (stock.blank.shift ?? 0) - stock.twin.setterX
  const dy = stock.origin.y - TABLE_CENTER.y - z - stock.twin.setterY
  if (Math.hypot(dx, dy) < PROBE.radius) return stock.twin.setterZ
  if (Math.hypot(dx - 44.4, dy) < 31.25) return 87
  return landing(stock, x, z)
}

// Direct each stream at the cutter perimeter. Find the first obstructing
// surface along its path, including workholding when the cutter is in air.
// Once past the edge, dispersed spray falls away with reduced radial speed.
export function jetImpacts(s: Controller): Impact[] {
  if (!s.modal.coolant || s.isGraphics || s.emergency || !s.powered) return []
  const part = s.physical,
    gauge = releasePlane(s)
  const cutter = s.cutter
  const length = s.workProbeMounted ? s.stock.twin.sensorLength : (cutter?.length ?? 100)
  const radius = clamp((cutter?.diameter ?? 8) * 0.5 + 1, 2, 32)
  return outlets.map(([x, y, z]) => {
    const distance = Math.hypot(x, z),
      drop = Math.max(8, length + y)
    const slope = (distance - radius) / drop
    function trace(depth: number) {
      const radial = depth <= drop ? distance - depth * slope : radius + Math.min(75, (depth - drop) * 0.14)
      const px = (x * radial) / distance,
        pz = (z * radial) / distance
      const localX = px + part.x,
        localZ = pz - part.y
      const floor = surfaceAt(s, localX, localZ)
      const height = Math.max(CHAMBER.floor - SMM.tableHeight, floor)
      return { x: px, y: y - depth, z: pz, localX, localZ, height, blocked: gauge + y - depth <= height }
    }
    let low = 0,
      high = 0
    const end = gauge + y + SMM.tableHeight - CHAMBER.floor + 1
    while (high < end) {
      low = high
      high = Math.min(end, high + (high < drop ? 3 : 7))
      if (trace(high).blocked) break
    }
    for (let i = 0; i < 10; i++) {
      const mid = (low + high) / 2
      if (trace(mid).blocked) high = mid
      else low = mid
    }
    const hit = trace(high)
    const stock = s.stock.sample(hit.localX, -hit.localZ)
    const onStock =
      !!stock && stock.z > -s.stock.height + 0.001 && Math.abs(hit.height - (s.stock.top + stock.z)) < 0.01
    return { x: hit.x, y: hit.y + 0.1, z: hit.z, onStock }
  })
}

// Film levels use wall-clock seconds. Opening the door stops new deposits.
// Existing drops keep draining with the glass until cleanup or evaporation.
export function windowWetness(level: number, wet: boolean, dt: number) {
  return clamp(level + dt * (wet ? 0.28 : -0.015), 0, 0.57)
}
