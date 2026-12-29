import { Stock } from './stock'
import { difference, intervals, thickness } from './volume'
import type { Point, Tool } from './machine'
import type { Profile } from './project'

export type Frame = {
  pos: Point
  time: number
  tool: number
  line: number
  cut: boolean
  witness?: Point
  source?: string
  fault?: string
  pitch: number
  shape?: Tool
}
export function copy(stock: Stock) {
  const s = new Stock(stock.blank)
  s.heights.set(stock.heights)
  s.threads = structuredClone(stock.threads)
  s.marks.set(stock.marks)
  s.layers = structuredClone(stock.layers)
  s.copyFaces(stock.walls)
  s.removed = stock.removed
  s.through = stock.through
  s.imported = stock.imported
  s.operations = stock.operations.slice()
  s.twin = { ...stock.twin }
  s.fixture = stock.fixture
  return s
}
// Review never rewinds the live machine or writes registers.
export class Recording {
  frames: Frame[] = []
  private start: Stock
  private cursor = 0
  private image: Stock
  constructor(stock: Stock, initial: Frame) {
    this.start = copy(stock)
    this.image = copy(stock)
    this.frames.push(initial)
  }
  record(stock: Stock, f: Frame) {
    if (this.frames.length >= 24000) {
      this.frames = [f]
      this.start = copy(stock)
      this.image = copy(stock)
      this.cursor = 0
    } else this.frames.push(f)
  }
  seek(index: number) {
    const end = Math.max(0, Math.min(this.frames.length - 1, Math.floor(index)))
    if (end < this.cursor) {
      this.image = copy(this.start)
      this.cursor = 0
    }
    while (this.cursor < end) {
      const prev = this.frames[this.cursor],
        next = this.frames[++this.cursor]
      if (next.cut && prev.tool === next.tool) {
        this.image.feedPerTooth = next.pitch
        this.image.sweep(prev.pos, next.pos, next.tool, true, false, false, next.shape)
      }
    }
    return this.image
  }
}
export function inspect(s: Stock, col: number, row: number) {
  const i = row * s.cols + col,
    z = s.heights[i],
    depth = -z
  const span = (stride: number, start: number, n: number, pitch: number) => {
    let lo = start,
      hi = start
    const at = (p: number) => s.faceHeight(i + (p - start) * stride)
    while (lo > 0 && at(lo - 1) < -0.001) lo--
    while (hi < n - 1 && at(hi + 1) < -0.001) hi++
    // Coordinates are sample centers. A probe stops at the first intact
    // point on each side, one pitch outside the first and last cut point.
    return lo > 0 && hi < n - 1 ? (hi - lo + 2) * pitch : 0
  }
  const inside = s.faceHeight(i) < -0.001
  const width = inside ? span(1, col, s.cols, s.pitchX) : 0
  const length = inside ? span(s.cols, row, s.rows, s.pitchY) : 0
  return {
    x: col * s.pitchX - s.halfX,
    y: row * s.pitchY - s.halfY,
    z,
    depth,
    remaining: thickness(intervals(s, i)),
    width,
    length,
  }
}
export function compare(stock: Stock, target: Profile) {
  if (
    stock.blank.width !== target.width ||
    stock.blank.depth !== target.depth ||
    stock.height !== target.height
  )
    throw Error('Use a target with matching XYZ envelope and orientation.')
  const delta = new Float32Array(stock.heights.length)
  let extra = 0,
    missing = 0,
    peak = 0
  for (let i = 0; i < delta.length; i++) {
    const [a, b] = difference(intervals(stock, i), intervals(target, i))
    const col = i % stock.cols,
      row = Math.floor(i / stock.cols)
    const area =
      stock.pitchX *
      stock.pitchY *
      (col === 0 || col === stock.cols - 1 ? 0.5 : 1) *
      (row === 0 || row === stock.rows - 1 ? 0.5 : 1)
    extra += a * area
    missing += b * area
    peak = Math.max(peak, a, b)
    delta[i] = a > b ? a : -b
  }
  return { extra, missing, peak, delta }
}
