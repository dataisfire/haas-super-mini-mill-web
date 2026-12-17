import { SMM, TOOLS, tip, distance, point, type Point } from './machine'
import { Stock } from './stock'
import { planProgram, type StartState } from './planner'

export function inspect(stock: Stock, x: number, y: number, level: number) {
  const sample = stock.sample(x, y)
  if (!sample || !Number.isFinite(level))
    throw Error('Choose a point on the stock and a finite section height.')
  const spans = [
    ['x', stock.pitchX],
    ['y', stock.pitchY],
  ] as const
  const inside = sample.z < level
  const edges = spans.map(([axis, pitch]) =>
    [-1, 1].map((sign) => {
      const p = { ...sample }
      for (;;) {
        p[axis] += sign * pitch
        const next = stock.sample(p.x, p.y)
        if (!next) return null
        if (next.z < level !== inside) return p[axis] - (sign * pitch) / 2
      }
    }),
  )
  const [left, right] = edges[0],
    [front, back] = edges[1]
  return {
    sample,
    kind: inside ? 'Recess' : 'Island',
    left,
    right,
    front,
    back,
    centerX: left === null || right === null ? null : (left + right) / 2,
    centerY: front === null || back === null ? null : (front + back) / 2,
    width: left === null || right === null ? null : right - left,
    depth: front === null || back === null ? null : back - front,
  }
}

export type TracePoint = Point & { line: number; time: number; tool: number; kind: string; cutting?: boolean }
export function review(source: string, start: StartState, actual: Stock) {
  const plan = planProgram(source, start)
  const stock = new Stock(actual.blank)
  stock.heights.set(actual.heights)
  stock.softJaws = actual.softJaws
  stock.secondVise = actual.secondVise
  const trace: TracePoint[] = []
  let time = 0,
    cutSeconds = 0,
    rapid = 0,
    feed = 0,
    peakPower = 0,
    peakTorque = 0,
    peakRemoval = 0,
    peakChip = 0,
    alarm = ''
  // Illustrative specific cutting energy in J/mm³.
  const energy = { aluminum: 0.8, steel: 3, brass: 1.2 }[stock.blank.material]
  let budget = 0
  const first = tip(start.machine, start.modal.tool, stock.origin)
  trace.push({ ...first, line: 0, time: 0, tool: start.modal.tool, kind: 'start' })
  outer: for (const block of plan.blocks)
    for (const seg of block.segments) {
      const a = tip(seg.from, seg.tool, stock.origin),
        b = tip(seg.to, seg.tool, stock.origin)
      if (
        (budget +=
          Math.min(stock.cols, (Math.abs(a.x - b.x) + 68) / stock.pitchX) *
          Math.min(stock.rows, (Math.abs(a.y - b.y) + 68) / stock.pitchY)) > 1e9
      )
        throw Error('Review limit reached. Split the program into smaller files.')
      const before = stock.removed
      const rpm = block.modal.spindle ? block.modal.rpm : 0
      const hit =
        seg.kind === 'rapid' || seg.kind === 'feed'
          ? stock.sweep(a, b, seg.tool, seg.kind === 'feed' && rpm > 0)
          : undefined
      const f = hit?.at ?? 1
      const seconds = f * seg.seconds
      time += seconds
      if (seg.kind === 'rapid') rapid += distance(a, b) * f
      if (seg.kind === 'feed') feed += distance(a, b) * f
      if (stock.removed > before && seconds > 0 && rpm) {
        cutSeconds += seconds
        const rate = (stock.removed - before) / seconds
        peakRemoval = Math.max(peakRemoval, rate * 0.06)
        peakPower = Math.max(peakPower, (energy * rate) / 1000)
        peakTorque = Math.max(peakTorque, (energy * rate * 60) / (2 * Math.PI * rpm))
        peakChip = Math.max(peakChip, block.modal.feed / rpm / TOOLS[seg.tool - 1].flutes)
      }
      const p = point(a.x + (b.x - a.x) * f, a.y + (b.y - a.y) * f, a.z + (b.z - a.z) * f)
      trace.push({ ...p, line: block.line + 1, time, tool: seg.tool, kind: seg.kind, cutting: !!rpm })
      if (hit) {
        alarm = 'Line ' + (block.line + 1) + ' · ' + hit.reason
        break outer
      }
    }
  return {
    alarm,
    trace,
    stock,
    summary: {
      plannedSeconds: plan.seconds,
      simulatedSeconds: time,
      cutSeconds,
      rapidMM: rapid,
      feedMM: feed,
      removedCM3: stock.removed / 1000,
      peakCM3min: peakRemoval,
      peakKW: peakPower,
      peakNm: peakTorque,
      peakMMtooth: peakChip,
      peakRatedPercent: (peakPower * 100) / SMM.powerKw,
    },
  }
}
