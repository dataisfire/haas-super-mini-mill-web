import { viseLimit } from './viseBounds'
import {
  AXES,
  DEFAULT_BLANK,
  DRILL_SLOPE,
  HOLDER,
  MATERIALS,
  SMM,
  TOOLS,
  VISE,
  PROBE,
  TABLE_CENTER,
  clamp,
  point,
  stockOrigin,
  tip,
  type Blank,
  type Point,
  type Tool,
} from './machine'

// These are limits of this virtual vise and height field, in millimetres.
export const DIMENSIONS = [
  { key: 'width', axis: 'X', label: 'width', min: 40, max: 240 },
  { key: 'depth', axis: 'Y', label: 'depth', min: 30, max: 140 },
  { key: 'height', axis: 'Z', label: 'height', min: 20, max: 80 },
] as const
export function blankError(blank: Blank) {
  for (const { key, axis, min, max } of DIMENSIONS) {
    const n = blank[key]
    if (!Number.isFinite(n) || n < min || n > max || !Number.isInteger(n * 10))
      return axis + ' must be ' + min + '–' + max + ' mm, with up to one decimal place.'
  }
  if (!Object.hasOwn(MATERIALS, blank.material)) return 'Select a material.'
  return ''
}

// Conservative cylinders for the installed holder and nose. The gage
// length comes from the 3D tool, independently of any programmed H value.
const noseOnly = [HOLDER.nose]
const assembly = [HOLDER.collet, HOLDER.nut, HOLDER.taper, HOLDER.flange, HOLDER.nose]
const sections = (tool: Tool | undefined) => (tool ? assembly : noseOnly)

// Check the current part, the proposed blank and the space swept by the
// jaws. No register values enter this test, even with G49 in effect.
export function setupCollision(machine: Point, tool: number, current: Blank, next: Blank = current) {
  const cutter = TOOLS[tool - 1]
  const p = tip(machine, tool, stockOrigin(current))
  const near = Math.min(current.depth, next.depth) / 2
  const far = Math.max(current.depth, next.depth) / 2 + VISE.jawDepth + VISE.gap
  function test(z: number, r: number, name: string) {
    const overlaps = (b: Blank) =>
      z <= b.height - current.height + EPS &&
      Math.hypot(
        Math.max(0, Math.abs(p.x) - b.width / 2),
        Math.max(0, Math.abs(p.y - (stockOrigin(b).y - stockOrigin(current).y)) - b.depth / 2),
      ) <= r
    if (overlaps(current)) return name + ' overlaps the current stock. '
    if (overlaps(next)) return name + ' overlaps the new stock. '
    if (
      z <= VISE.grip - current.height + EPS &&
      Math.abs(p.x) <= VISE.jawWidth / 2 + r &&
      Math.abs(p.y) >= near - r &&
      Math.abs(p.y) <= far + r
    )
      return name + ' intersects vise travel. '
    return ''
  }
  if (cutter) {
    const hit = test(p.z, cutter.diameter / 2, 'Tool')
    if (hit) return hit
  }
  for (const { projection, radius } of sections(cutter)) {
    const hit = test(p.z + (cutter?.length ?? 0) - projection, radius, projection ? 'Holder' : 'Spindle nose')
    if (hit) return hit
  }
  return ''
}

// At most 0.25 mm between samples. Both edges and the center are always sampled.
export const PITCH = 0.25
const EPS = 1e-8

// The vise and table are conservative boxes in the virtual setup, not CAD collision bodies.
function fixtureLimit(a: Point, b: Point, r: number, stock: Stock, probing = false) {
  const shift = stock.origin.y - TABLE_CENTER.y

  function box(x: number, y0: number, y1: number, z: number, centerX = 0) {
    const lo = point(centerX - x - r, y0 - r, -Infinity),
      hi = point(centerX + x + r, y1 + r, z - EPS)
    let enter = 0,
      leave = 1
    for (const k of AXES) {
      const d = b[k] - a[k]
      if (Math.abs(d) < EPS) {
        if (a[k] <= lo[k] || a[k] >= hi[k]) return 1
        continue
      }
      const t0 = (lo[k] - a[k]) / d,
        t1 = (hi[k] - a[k]) / d
      enter = Math.max(enter, Math.min(t0, t1))
      leave = Math.min(leave, Math.max(t0, t1))
      if (enter >= leave) return 1
    }
    return enter
  }
  return Math.min(
    box(SMM.table.width / 2, -SMM.table.depth / 2 - shift, SMM.table.depth / 2 - shift, -stock.top),
    // Retain the keep-out across both parallels and the jaw clearance margin.
    box(70, -stock.halfY, stock.halfY, -stock.blank.height),
    box(VISE.jawWidth / 2, stock.halfY, stock.halfY + VISE.jawDepth, VISE.jawTop - stock.top),
    box(VISE.jawWidth / 2, -stock.halfY - VISE.jawDepth, -stock.halfY, VISE.jawTop - stock.top),
    box(29.5, -stock.halfY, stock.halfY, 72.3 - stock.top),
    ...VISE.mountCenters.map((x) => box(12, -12 - shift, 12 - shift, 38.25 - stock.top, x)),
    Math.min(a.z, b.z) + stock.top > VISE.jawTop ? 1 : viseLimit(stock.blank.depth, shift, stock.top, box),
    stock.secondVise && Math.min(a.z, b.z) + stock.top <= VISE.jawTop
      ? viseLimit(100, shift, stock.top, (r, y0, y1, z, x) => box(r, y0, y1, z, x + VISE.secondX))
      : 1,
    stock.secondVise
      ? box(70, VISE.fixedY - 100 - shift, VISE.fixedY - shift, VISE.bed - stock.top, VISE.secondX)
      : 1,
    stock.softJaws ? box(76, stock.halfY, stock.halfY + 18, 125 - stock.top) : 1,
    stock.softJaws ? box(76, -stock.halfY - 18, -stock.halfY, 125 - stock.top) : 1,
    // OTS foot, body, optical cap, battery housing and stylus arm.
    ...[
      [0, 31.25, 31.25, 15],
      [0, 15.5, 25.5, 88],
      [0, 15, 15, 102.5],
      [41.65, 26.15, 27, 86.25],
      [-21.25, 5.75, 14, 73.25],
      [-38.55, 11.55, 7, 69],
    ].map(([dx, w, d, h]) =>
      box(w, PROBE.baseY - d - shift, PROBE.baseY + d - shift, h - stock.top, PROBE.baseX + dx),
    ),
    box(
      PROBE.radius,
      PROBE.y - PROBE.radius - shift,
      PROBE.y + PROBE.radius - shift,
      PROBE.height - stock.top - (probing ? PROBE.deflection : 0),
      PROBE.x,
    ),
  )
}

export class Stock {
  readonly blank: Blank
  readonly origin: Point
  readonly top: number
  readonly halfX: number
  readonly halfY: number
  readonly cols: number
  readonly rows: number
  readonly pitchX: number
  readonly pitchY: number
  readonly heights: Float32Array
  readonly marks: Int8Array
  feedPerTooth = 0
  secondVise = false
  softJaws = false
  removed = 0
  revision = 0
  cutting = false
  dirty: { left: number; right: number; bottom: number; top: number }

  constructor(
    blank: Blank = DEFAULT_BLANK,
    readonly generation = 0,
  ) {
    const error = blankError(blank)
    if (error) throw new RangeError(error)
    this.blank = { ...blank }
    this.origin = stockOrigin(blank)
    this.top = VISE.bed + blank.height
    this.halfX = blank.width / 2
    this.halfY = blank.depth / 2
    this.cols = 2 * Math.ceil(this.halfX / PITCH) + 1
    this.rows = 2 * Math.ceil(this.halfY / PITCH) + 1
    this.pitchX = blank.width / (this.cols - 1)
    this.pitchY = blank.depth / (this.rows - 1)
    this.marks = new Int8Array(this.cols * this.rows)
    this.heights = new Float32Array(this.cols * this.rows)
    this.dirty = { left: 0, right: this.cols - 1, bottom: 0, top: this.rows - 1 }
  }

  consumeDirty() {
    const region = this.dirty
    this.dirty = { left: this.cols - 1, right: 0, bottom: this.rows - 1, top: 0 }
    return region
  }
  // Snap to a real height sample, not the shading or a triangle joining
  // neighboring heights at a steep edge. Origin is the original top center.
  sample(x: number, y: number) {
    const { halfX, halfY, cols, pitchX, pitchY } = this
    if (!Number.isFinite(x + y) || Math.abs(x) > halfX + EPS || Math.abs(y) > halfY + EPS) return
    const col = Math.round((x + halfX) / pitchX),
      row = Math.round((y + halfY) / pitchY)
    return point(col * pitchX - halfX, row * pitchY - halfY, this.heights[row * cols + col])
  }

  sweep(from: Point, to: Point, tool: number, cuttingAllowed: boolean, probing = false) {
    this.cutting = false
    const low = Math.min(from.z, to.z)
    if (low >= 0) return
    if ((to.x - from.x) ** 2 + (to.y - from.y) ** 2 < EPS && to.z > from.z) return
    const cutter = TOOLS[tool - 1]
    let limit = 1,
      reason = ''
    // Find the first obstruction before removing material. A holder must
    // also clear the walls of an existing pocket when entering or leaving.
    for (const { radius, projection } of sections(cutter)) {
      const rise = (cutter?.length ?? 0) - projection
      if (low + rise >= 0) continue
      const a = { ...from, z: from.z + rise },
        b = { ...to, z: to.z + rise }
      const fixture = Math.min(limit, fixtureLimit(a, b, radius, this))
      const stock = this.sweepShape(a, b, radius, fixture)
      if (Math.min(fixture, stock) < limit) {
        limit = Math.min(fixture, stock)
        reason =
          (projection ? 'Holder' : 'Spindle nose') +
          (stock < fixture ? ' contacts stock' : ' contacts vise or table')
      }
    }
    if (cutter) {
      const r = cutter.diameter / 2
      const fixture = Math.min(limit, fixtureLimit(from, to, r, this, probing))
      const stock = this.sweepShape(from, to, r, fixture, cutter, cuttingAllowed)
      if (Math.min(fixture, stock) < limit) {
        limit = Math.min(fixture, stock)
        reason = stock < fixture ? 'Stock contact without cutting' : 'Collision with vise or table'
      }
    }
    if (limit < 1) return { at: Math.max(0, limit - EPS), reason }
  }

  // Intersect the entire swept tool with each sample, independently of render
  // cadence. The disk interval supplies the two endpoints and we minimize the
  // linear Z ramp plus the tool's radial profile over the interval.
  private sweepShape(
    from: Point,
    to: Point,
    r: number,
    limit: number,
    cutter?: Tool,
    cuttingAllowed = false,
  ) {
    if (limit <= 0) return 1
    const dx = to.x - from.x,
      dy = to.y - from.y,
      dz = to.z - from.z
    const len2 = dx * dx + dy * dy,
      len = Math.sqrt(len2)
    const slope = len > 0 ? dz / len : 0
    const { halfX, halfY, cols, rows, pitchX, pitchY } = this
    const endX = from.x + dx * limit,
      endY = from.y + dy * limit
    const left = Math.max(0, Math.ceil((Math.min(from.x, endX) + halfX - r - EPS) / pitchX))
    const right = Math.min(cols - 1, Math.floor((Math.max(from.x, endX) + halfX + r + EPS) / pitchX))
    const bottom = Math.max(0, Math.ceil((Math.min(from.y, endY) + halfY - r - EPS) / pitchY))
    const top = Math.min(rows - 1, Math.floor((Math.max(from.y, endY) + halfY + r + EPS) / pitchY))
    let contact = 1
    for (let row = bottom; row <= top; row++) {
      const y = row * pitchY - halfY - from.y
      for (let col = left; col <= right; col++) {
        const x = col * pitchX - halfX - from.x
        const projected = len2 > EPS ? (x * dx + y * dy) / len2 : 0
        const normal2 = Math.max(0, (x - dx * projected) ** 2 + (y - dy * projected) ** 2)
        if (normal2 > r * r + EPS) continue
        const halfChord = Math.sqrt(Math.max(0, r * r - normal2))
        const half = len2 > EPS ? halfChord / len : 1
        const low = Math.max(0, projected - half),
          high = Math.min(limit, projected + half)
        if (low > high + EPS) continue
        let t = dz > 0 ? low : high
        if (len2 > EPS) {
          if (cutter?.kind === 'Ball Mill') {
            t = clamp(projected - (slope * halfChord) / (len * Math.hypot(1, slope)), low, high)
          } else if (cutter?.kind === 'Drill' && Math.abs(slope) < DRILL_SLOPE) {
            const shift = -slope * Math.sqrt(normal2 / (DRILL_SLOPE ** 2 - slope ** 2))
            t = clamp(projected + shift / len, low, high)
          }
        }
        const d2 = normal2 + len2 * (t - projected) ** 2
        let depth = from.z + dz * t
        if (cutter?.kind === 'Drill') depth += Math.sqrt(d2) * DRILL_SLOPE
        if (cutter?.kind === 'Ball Mill') depth += r - Math.sqrt(Math.max(0, r * r - d2))
        // A wide part may overhang the vise. No material exists below its base.
        depth = Math.fround(Math.max(-this.blank.height, depth))
        const i = row * cols + col
        const previous = this.heights[i]
        if (previous - depth < 1e-6) continue
        if (!cuttingAllowed || !cutter) {
          if (previous - depth > 0.001) {
            // Stop at or before contact, including a downward rapid at fixed XY.
            contact = Math.min(contact, Math.max(low, dz < 0 ? (previous - from.z) / dz : 0))
          }
          continue
        }
        // Magnify the tooth spacing to keep it above the display grid's sampling limit.
        if (this.feedPerTooth > 0) {
          const along = len > EPS ? ((x + from.x) * dx + (y + from.y) * dy) / len : Math.sqrt(d2)
          const phase =
            ((along + Math.sqrt(Math.max(0, r * r - normal2))) * Math.PI * 2) /
            Math.max(0.75, this.feedPerTooth * 16)
          this.marks[i] = Math.round(100 * Math.cos(phase))
        }
        this.heights[i] = depth
        const area =
          pitchX *
          pitchY *
          (col === 0 || col === cols - 1 ? 0.5 : 1) *
          (row === 0 || row === rows - 1 ? 0.5 : 1)
        this.removed += (previous - this.heights[i]) * area
        this.cutting = true
      }
    }
    if (this.cutting) {
      this.dirty.left = Math.min(this.dirty.left, left)
      this.dirty.right = Math.max(this.dirty.right, right)
      this.dirty.bottom = Math.min(this.dirty.bottom, bottom)
      this.dirty.top = Math.max(this.dirty.top, top)
      this.revision++
    }
    return contact
  }
}
