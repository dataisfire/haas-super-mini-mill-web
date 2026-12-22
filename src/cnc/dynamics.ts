import { clamp, projection, TOOLS, type Blank, type Tool } from './machine'
import type { Segment } from './planner'

// Sampled from Haas SMM 10k/15k Torque Chart, November 2023, metric page.
// The published curves represent 200% load. Interpolate only inside the plot.
const torqueCurve = [
  [0, 33.22],
  [955, 32.76],
  [1899, 32.17],
  [2852, 31.56],
  [3805, 31.59],
  [4750, 28.82],
  [5703, 25.79],
  [6648, 22.17],
  [7600, 19.09],
  [8553, 16.76],
  [9498, 14.85],
  [10451, 13.41],
  [11403, 11.77],
  [12348, 10.5],
  [13301, 9.37],
  [14254, 8.42],
  [15000, 7.65],
]
export function torqueAt(rpm: number) {
  const x = clamp(Math.abs(rpm), 0, 15000)
  for (let i = 1; i < torqueCurve.length; i++) {
    const [x1, t1] = torqueCurve[i],
      [x0, t0] = torqueCurve[i - 1]
    if (x <= x1) return t0 + ((x - x0) * (t1 - t0)) / (x1 - x0)
  }
  return torqueCurve.at(-1)![1]
}
// Reference specific forces near 0.1 mm chip thickness. Workpiece grades,
// edge geometry, runout, coolant delivery and machine compliance are unknown.
export const cuttingData = {
  aluminum: { kc: 1340, exponent: 0.25, lifeMinutes: 55, referenceSpeed: 240 },
  stainless: { kc: 3280, exponent: 0.31, lifeMinutes: 19, referenceSpeed: 95 },
  steel: { kc: 2920, exponent: 0.29, lifeMinutes: 28, referenceSpeed: 135 },
  brass: { kc: 1300, exponent: 0.22, lifeMinutes: 48, referenceSpeed: 210 },
}
export type Material = keyof typeof cuttingData
export function estimateCut(
  material: Material,
  t: Tool,
  rpm: number,
  chip: number,
  mm3PerSec: number,
  wear = 0,
  axial = false,
) {
  const data = cuttingData[material]
  const kc = data.kc * (0.1 / clamp(chip, 0.015, 0.6)) ** data.exponent * (1 + 0.35 * wear)
  const kw = (kc * mm3PerSec) / 1e6
  const torque = rpm > 0 ? (kw * 30000) / (Math.PI * rpm) : 0
  const force = (2000 * torque) / t.diameter
  const reach = t.length - projection(t)
  const core = t.diameter * (t.kind === 'Slot Mill' ? 0.4 : 0.8)
  const inertia = (Math.PI * core ** 4) / 64
  const lateral = force * (axial ? 0.06 : 0.65)
  const deflection = (lateral * reach ** 3) / (3 * 590000 * inertia)
  const bending = (32 * lateral * reach) / (Math.PI * core ** 3)
  const shear = (16000 * torque) / (Math.PI * core ** 3)
  const stress = Math.hypot(bending, Math.sqrt(3) * shear)
  return {
    load: (200 * torque) / torqueAt(rpm),
    torque,
    kw,
    force,
    deflection,
    stress,
    mrr: mm3PerSec * 0.06,
    chip,
    rpm,
  }
}
export type Cut = ReturnType<typeof estimateCut>
export const idleCut: Cut = {
  load: 0,
  kw: 0,
  torque: 0,
  force: 0,
  stress: 0,
  deflection: 0,
  mrr: 0,
  chip: 0,
  rpm: 0,
}
export function freshTool() {
  return { used: 0, seconds: 0, volume: 0, broken: 0, overload: 0 }
}
export type Health = ReturnType<typeof freshTool>
export const freshRack = () => TOOLS.map(freshTool)
export function actualTool(id: number, rack: Health[]): Tool | undefined {
  const t = TOOLS[id - 1],
    h = rack[id - 1]
  if (!t || !h) return t
  // Resolve changes in micrometres rather than making tiny changes every frame.
  const axial = Math.floor(h.used * 50) / 1000 + h.broken
  const diameter = Math.floor(h.used * 80) / 1000
  if (!axial && !diameter) return t
  return { ...t, length: t.length - axial, diameter: t.diameter - diameter }
}

export type ToolSummary = {
  tool: number
  seconds: number
  cut: number
  volume: number
  distance: number
  peak: number
  wear: number
}
export type HistoryPoint = { time: number; load: number; tool: number; line: number; file?: string }
export type Report = {
  margins: import('./clearance').Margins
  samples: ReturnType<typeof import('./review').inspect>[]
  target?: { name: string; extra: number; missing: number; peak: number }
  name: string
  material: Material
  state: 'Running' | 'Complete' | 'Interrupted' | 'Alarm'
  reason?: string
  seconds: number
  phase: Record<Segment['kind'], number>
  tools: ToolSummary[]
  volume: number
  peak: Cut
  peakTool: number
  peakFile?: string
  peakLine: number
  peakDeflection: number
  trace: HistoryPoint[]
  changes: number
}
export const newReport = (name: string, blank: Blank): Report => ({
  margins: {},
  samples: [],
  name,
  material: blank.material,
  state: 'Running',
  seconds: 0,
  phase: { feed: 0, atc: 0, dwell: 0, rapid: 0, spindle: 0 },
  tools: [],
  volume: 0,
  peak: idleCut,
  peakTool: 0,
  peakLine: 0,
  peakDeflection: 0,
  trace: [],
  changes: 0,
})
export type Step = {
  kind: Segment['kind']
  tool: number
  line: number
  file?: string
  seconds: number
  distance: number
  removed: number
  chip: number
  rpm: number
  axial: boolean
  coolant: boolean
  complete: boolean
}
export class Dynamics {
  rack = freshRack()
  wear = true
  current = idleCut
  report?: Report
  private interval = 0.1
  private sample = 0
  private peakSample?: HistoryPoint
  private cut?: Step
  // Lock integration to the simulated feed clock and segment endpoints.
  // A page repaint can split a motion without changing tool wear or load.
  get stepLimit() {
    return 0.05 - (this.cut?.seconds ?? 0)
  }
  private windowTool = 0
  private windowTime = 0
  private windowVolume = 0
  begin(name: string, blank: Blank) {
    this.report = newReport(name, blank)
    this.interval = 0.1
    this.peakSample = this.cut = undefined
    this.sample = this.windowTime = this.windowVolume = this.windowTool = 0
    this.current = idleCut
  }
  finish(state: Report['state'], reason?: string) {
    const r = this.report
    if (r?.state !== 'Running') return
    if (this.cut) this.integrate(this.cut, r)
    this.savePeak(r)
    this.current = idleCut
    r.state = state
    r.reason = reason
    for (const tool of r.tools) {
      const h = this.rack[tool.tool - 1]
      if (h) h.overload = 0
    }
  }
  private savePeak(r: Report) {
    if (!this.peakSample) return
    r.trace.push(this.peakSample)
    this.peakSample = undefined
    this.sample = 0
    if (r.trace.length >= 1200) {
      // Select a complete event, preserving its original timestamp, file,
      // tool and line when reducing a long cycle for the plot.
      const points = r.trace
      r.trace = []
      for (let i = 0; i < points.length; i += 2)
        r.trace.push(points[i].load > points[i + 1].load ? points[i] : points[i + 1])
      this.interval *= 2
    }
  }
  step(d: Step) {
    const r = this.report
    if (!r || r.state !== 'Running' || d.seconds <= 0) return
    r.seconds += d.seconds
    r.phase[d.kind] += d.seconds
    if (d.kind === 'atc' && d.complete) r.changes++
    let summary = r.tools.find((a) => a.tool === d.tool)
    if (!summary) {
      summary = { tool: d.tool, seconds: 0, cut: 0, volume: 0, distance: 0, peak: 0, wear: 0 }
      r.tools.push(summary)
    }
    summary.seconds += d.seconds
    summary.distance += d.distance
    summary.volume += d.removed
    r.volume += d.removed
    if (d.kind === 'feed') {
      if (this.cut) {
        d.seconds += this.cut.seconds
        d.removed += this.cut.removed
      }
      if (!d.complete && d.seconds < 0.05 - 1e-10) {
        this.cut = d
        return
      }
    }
    return this.integrate(d, r)
  }
  private integrate(d: Step, r: Report) {
    this.cut = undefined
    const summary = r.tools.find((a) => a.tool === d.tool)!
    const h = this.rack[d.tool - 1]
    const t = TOOLS[d.tool - 1]
    if (this.windowTool !== d.tool || d.kind !== 'feed') {
      this.windowTime = this.windowVolume = 0
      this.windowTool = d.tool
    }
    // A finite integration window suppresses individual grid row impulses.
    if (d.kind === 'feed') {
      const keep = Math.max(0, 1 - d.seconds / 0.1)
      this.windowTime = this.windowTime * keep + d.seconds
      this.windowVolume = this.windowVolume * keep + d.removed
    }
    const volumeRate = this.windowTime > 0 ? this.windowVolume / Math.max(0.02, this.windowTime) : 0
    this.current =
      t && d.rpm && volumeRate > 1e-5
        ? estimateCut(r.material, t, d.rpm, d.chip, volumeRate, h.used, d.axial)
        : idleCut
    const c = this.current
    if (c.load > r.peak.load) {
      r.peak = c
      r.peakTool = d.tool
      r.peakLine = d.line
      r.peakFile = d.file
    }
    r.peakDeflection = Math.max(r.peakDeflection, c.deflection)
    summary.peak = Math.max(summary.peak, c.load)
    this.sample += d.seconds
    if (!this.peakSample || c.load >= this.peakSample.load)
      this.peakSample = { time: r.seconds, load: c.load, tool: d.tool, line: d.line, file: d.file }
    if (this.sample >= this.interval) this.savePeak(r)
    if (!t || !h) return
    if (d.removed > 1e-8) {
      const data = cuttingData[r.material]
      summary.cut += d.seconds
      h.seconds += d.seconds
      h.volume += d.removed
      if (this.wear) {
        const speed = (Math.PI * t.diameter * d.rpm) / 1000
        const heat = clamp((speed / data.referenceSpeed) ** 1.7, 0.3, 8)
        const chip = t.kind === 'Tap' ? 1 : clamp(d.chip / 0.1, 0.5, 3)
        const loss =
          (d.seconds * heat * chip * (d.coolant ? 1 : 1.35) * (1 + c.load / 200)) / (60 * data.lifeMinutes)
        const next = Math.min(1, h.used + loss)
        summary.wear += next - h.used
        h.used = next
      }
    }
    if (
      this.wear &&
      d.kind === 'feed' &&
      d.rpm &&
      (c.stress > 1600 || c.load > 200 || (h.used >= 1 && d.removed > 0))
    ) {
      h.overload += d.seconds
      if (h.overload >= 0.16) {
        h.broken = Math.min((t.length - projection(t)) * 0.6, Math.max(2, t.diameter * 0.65))
        return (
          'T' +
          d.tool +
          ' simulated cutter failure · ' +
          (h.used >= 1 ? 'Life expired' : c.load > 200 ? 'Spindle overload' : 'Excess edge stress') +
          '. Check with OTS.'
        )
      }
    } else h.overload = Math.max(0, h.overload - d.seconds * 2)
  }
}
