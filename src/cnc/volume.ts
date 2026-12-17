import { DRILL_SLOPE, TOOLS, clamp } from './machine'
import type { Stock } from './stock'
import type { TracePoint } from './review'

// Solid intervals along Z. Multiple intervals retain the roof of an undercut.
export class Volume {
  readonly columns = new Map<number, number[]>()
  readonly nx: number
  readonly ny: number
  readonly dx: number
  readonly dy: number
  removed = 0
  private budget = 25_000_000
  constructor(readonly stock: Stock) {
    this.nx = Math.ceil(stock.blank.width * 2)
    this.ny = Math.ceil(stock.blank.depth * 2)
    this.dx = stock.blank.width / this.nx
    this.dy = stock.blank.depth / this.ny
  }
  column(i: number, j: number) {
    const z =
      this.stock.sample((i + 0.5) * this.dx - this.stock.halfX, (j + 0.5) * this.dy - this.stock.halfY)?.z ??
      0
    return this.columns.get(j * this.nx + i) ?? [-this.stock.blank.height, z]
  }
  private subtract(i: number, j: number, lo: number, hi: number) {
    const old = this.column(i, j),
      next: number[] = []
    for (let k = 0; k < old.length; k += 2) {
      const a = old[k],
        b = old[k + 1]
      if (a >= hi || b <= lo) {
        next.push(a, b)
        continue
      }
      if (a < lo) next.push(a, lo)
      if (b > hi) next.push(hi, b)
      this.removed += (Math.min(b, hi) - Math.max(a, lo)) * this.dx * this.dy
    }
    this.columns.set(j * this.nx + i, next)
  }
  cut(a: TracePoint, b: TracePoint, slotTool = 0) {
    if (b.kind !== 'feed' || !b.cutting || Math.min(a.z, b.z) >= 0) return
    const tool = TOOLS[b.tool - 1],
      r = tool.diameter / 2
    const slot = slotTool === b.tool
    const x = b.x - a.x,
      y = b.y - a.y,
      z = b.z - a.z,
      len = x * x + y * y
    const left = Math.max(0, Math.floor((Math.min(a.x, b.x) - r + this.stock.halfX) / this.dx))
    const right = Math.min(this.nx - 1, Math.floor((Math.max(a.x, b.x) + r + this.stock.halfX) / this.dx))
    const low = Math.max(0, Math.floor((Math.min(a.y, b.y) - r + this.stock.halfY) / this.dy))
    const high = Math.min(this.ny - 1, Math.floor((Math.max(a.y, b.y) + r + this.stock.halfY) / this.dy))
    for (let j = low; j <= high; j++)
      for (let i = left; i <= right; i++) {
        if (--this.budget < 0) throw Error('Volume preview limit reached. Use a shorter program.')
        const u = (i + 0.5) * this.dx - this.stock.halfX - a.x,
          v = (j + 0.5) * this.dy - this.stock.halfY - a.y
        const t = len ? (u * x + v * y) / len : 0
        const normal = (u - t * x) ** 2 + (v - t * y) ** 2
        if (normal > r * r) continue
        const span = len ? Math.sqrt(Math.max(0, r * r - normal) / len) : 1
        const start = Math.max(0, t - span),
          end = Math.min(1, t + span)
        if (start > end) continue
        const near = clamp(t, start, end)
        const dist = Math.sqrt(normal + len * (near - t) ** 2)
        const rise = slot
          ? 0
          : tool.kind === 'Drill'
            ? dist * DRILL_SLOPE
            : tool.kind === 'Ball Mill'
              ? r - Math.sqrt(Math.max(0, r * r - dist * dist))
              : 0
        const bottom = a.z + Math.min(start * z, end * z) + rise
        const roof = slot && dist > r / 2 ? a.z + Math.max(start * z, end * z) + 3 : 0
        if (roof > bottom) this.subtract(i, j, bottom, roof)
      }
  }
}
export function simulateVolume(stock: Stock, trace: TracePoint[], slotTool: number) {
  const v = new Volume(stock)
  for (let i = 1; i < trace.length; i++) v.cut(trace[i - 1], trace[i], slotTool)
  return v
}
