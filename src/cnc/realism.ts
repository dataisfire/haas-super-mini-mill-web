import { clamp, projection, type Point, type Tool } from './machine'
import type { Stock } from './stock'
import type { Cut } from './dynamics'

// Training estimates. A common phase clock drives the pneumatic sound,
// release indicator and drawbar without changing controller ownership.
export function toolEvents(f: number) {
  const ramp = (a: number, b: number) => {
    const t = clamp((f - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)
  }
  return {
    release: ramp(0.365, 0.39) - ramp(0.75, 0.775),
    purge: f >= 0.445 && f < 0.695,
    orienting: f > 0 && f < 0.23,
  }
}
export function chatter(cut: Cut, rpm: number, tool?: Tool) {
  if (!tool || !rpm || !cut.mrr) return 0
  const reach = (tool.length - projection(tool)) / tool.diameter
  return clamp((cut.load / 170 + cut.deflection * 12 + cut.chip * 0.8) * clamp(reach / 3, 0.4, 2.2), 0, 1)
}
export function thermalRise(rise: number, seconds: number, rpm: number, load: number, coolant: boolean) {
  const target = Math.min(
    34,
    ((Math.abs(rpm) / 10000) * 23 + Math.max(0, load) * 0.09) * (coolant ? 0.78 : 1),
  )
  return rise + (target - rise) * (1 - Math.exp(-seconds / (target > rise ? 720 : 1450)))
}
export class Realism {
  battery = 100
  obstructed = false
  dirtyProbe = false
  get signalFault() {
    return this.battery <= 0
      ? 'Probe battery depleted'
      : this.obstructed
        ? 'Optical probe signal lost'
        : this.dirtyProbe
          ? 'Unexpected probe trigger · clean the stylus'
          : ''
  }
  rise = 0
  applyGrowth = false
  impacts = false
  traceRequest?: import('../scene/pathTrace').TraceRequest
  photo = false
  finePhoto = false
  blur = false
  adaptive = true
  lens: 'normal' | 'macro' | 'spindle' = 'normal'
  air = false
  burst = 0
  airTime = 0
  nozzle = [0, 0, 0, 0, 0]
  recuts = 0
  scuff = 0
  soil = 0
  touches = 0
  lastImpact?: { point: Point; tool: number; lost: number; volume: number; reason: string }
  get growth() {
    return this.rise * 0.00132
  }
  advance(seconds: number, rpm: number, load: number, flow: boolean, cutting: boolean) {
    this.rise = thermalRise(this.rise, seconds, rpm, load, flow)
    if (cutting) this.scuff = clamp(this.scuff + seconds / 14400, 0, 1)
    this.soil = clamp(
      this.soil + seconds * ((flow ? 0.0018 : 0) + (cutting ? 0.004 : 0) + (rpm ? 0.00012 : 0)),
      0,
      1,
    )
  }
  clean() {
    this.soil = this.touches = 0
  }
}

// Only enabled for the optional damage exercise. Keep holes and layered
// geometry intact, and never infer a dent from a holder or probe alarm.
export function dent(stock: Stock, p: Point, diameter: number, depth: number) {
  const radius = clamp(diameter * 0.35, 0.6, 7)
  const x0 = Math.round((p.x + stock.halfX) / stock.pitchX),
    y0 = Math.round((p.y + stock.halfY) / stock.pitchY)
  const dx = Math.ceil(radius / stock.pitchX),
    dy = Math.ceil(radius / stock.pitchY)
  let volume = 0
  for (let j = Math.max(0, y0 - dy); j <= Math.min(stock.rows - 1, y0 + dy); j++)
    for (let i = Math.max(0, x0 - dx); i <= Math.min(stock.cols - 1, x0 + dx); i++) {
      const k = j * stock.cols + i,
        top = stock.heights[k]
      if (
        stock.layers.has(k) ||
        stock.walls.has(k) ||
        Math.abs(top - p.z) > 0.32 ||
        top <= -stock.height + 0.01
      )
        continue
      const d =
        ((i * stock.pitchX - stock.halfX - p.x) ** 2 + (j * stock.pitchY - stock.halfY - p.y) ** 2) /
        radius ** 2
      if (d >= 1) continue
      stock.heights[k] = Math.max(-stock.height + 0.005, top - depth * (1 - d) ** 2)
      volume +=
        (top - stock.heights[k]) *
        stock.pitchX *
        stock.pitchY *
        (i === 0 || i === stock.cols - 1 ? 0.5 : 1) *
        (j === 0 || j === stock.rows - 1 ? 0.5 : 1)
      stock.marks[k] = -95
    }
  if (volume > 0) {
    stock.removed += volume
    stock.dirty = { left: 0, right: stock.cols - 1, bottom: 0, top: stock.rows - 1 }
    stock.revision++
  }
  return volume
}
