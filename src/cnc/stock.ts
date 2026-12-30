import nozzles from './flood-geometry.json'
import { cutSection, subtractBand, intervals } from './volume'
import { nominal, type Twin } from './twin'
import { setterLimit, type SetterMotion } from './ots'
import { WORK_SENSOR } from './probing'
import { viseLimit, setupViseHit } from './viseBounds'
import { fixtureContact, type Accessory } from './fixture'
import {
  AXES,
  bodyDiameter,
  DEFAULT_BLANK,
  drillSlope,
  isConical,
  projection,
  fluteLength,
  HOLDER,
  MATERIALS,
  SMM,
  TOOLS,
  VISE,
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
  const { shift = 0, parallel = 39, liner = 0 } = blank
  const relief = blank.relief ?? 0
  if (!Number.isFinite(relief) || relief < 0 || relief > 130 || (relief > 0 && liner < 3))
    return 'Use at least 3 mm liners and a relief up to 130 mm.'
  const inset = blank.inset ?? 8
  if (!(inset >= 5 && inset <= blank.depth / 2 - 5))
    return 'Keep parallel centers at least 5 mm from the jaw and the midline.'
  if (
    !Number.isFinite(shift + parallel + liner) ||
    Math.abs(shift) > Math.min(40, blank.width / 2 - 5) ||
    parallel < 30 ||
    parallel > 41 ||
    liner < 0 ||
    liner > 10
  )
    return 'Check stock offset, parallel height and jaw thickness.'
  if (!Object.hasOwn(MATERIALS, blank.material)) return 'Select a material.'
  return ''
}

// Conservative cylinders for the installed holder and nose. The gage
// length comes from the 3D tool, independently of any programmed H value.
const noseOnly = [HOLDER.nose]
// Radial bounds include the chamfer between the nut face and its full
// diameter. The CAD edge tests also check the transitions at the flange.
const er25 = (extension: number) => [
  { radius: 15.87, projection: 63.5 + extension },
  { radius: 17.61, projection: 63 + extension },
  { radius: 19.34, projection: 62 + extension },
  { radius: 20.51, projection: 61 + extension },
  { radius: 21.01, projection: 60.325 + extension },
  { radius: 22.24, projection: 37 },
  ...(extension
    ? [
        { radius: 23.13, projection: 22 },
        { radius: 25.23, projection: 20 },
      ]
    : []),
  HOLDER.flange,
  HOLDER.nose,
]
const assemblies = {
  ER25: er25(0),
  ER25L: er25(38.1),
  ER32: [
    HOLDER.collet,
    { radius: 21.61, projection: 63 },
    { radius: 23.34, projection: 62 },
    { radius: 24.51, projection: 61 },
    HOLDER.nut,
    { radius: 25.23, projection: 19.32 },
    HOLDER.flange,
    HOLDER.nose,
  ],
}
export const holderSections = (tool: Tool | undefined) => {
  if (tool?.holderSteps) {
    let y = -projection(tool)
    return [
      // H0069 includes chuck jaws below the nominal holder face.
      ...(tool.reference === 16
        ? [
            { radius: 6.86, projection: 101.54 },
            { radius: 18.77, projection: 90.01 },
            { radius: 25.02, projection: 65.01 },
            { radius: 31.77, projection: 19.1 },
          ]
        : []),
      ...tool.holderSteps.flatMap(([height, lo, hi]) => {
        const lower = -y
        y += height
        return lower > 0 ? [{ radius: Math.max(lo, hi) / 2 + 0.01, projection: lower + 0.01 }] : []
      }),
      HOLDER.nose,
    ]
  }
  return tool ? assemblies[tool.holder ?? 'ER32'] : noseOnly
}

function sections(tool: Tool | undefined) {
  const holder = holderSections(tool)
  if (!tool || (!tool.cutLength && (tool.shankDiameter ?? 0) <= tool.diameter)) return holder
  return [
    ...holder,
    {
      radius: bodyDiameter(tool) / 2,
      projection: tool.length - fluteLength(tool, 3),
      shank: true,
    },
  ]
}
function floodEnvelope(aim?: readonly number[]) {
  return [
    // Fittings, bent ring and supply elbow on the supplied manifold.
    [105, 79, -63, 13, 'Coolant fitting'],
    [-106, 74, -63, 13, 'Coolant fitting'],
    [-73, -91, -63, 13, 'Coolant fitting'],
    [-104, 85, -77, 36, 'Coolant ring'],
    [104, 85, -77, 36, 'Coolant ring'],
    // Y in the mesh is height, positive Z faces the operator. Convert to
    // CNC offsets and projection below the gauge line only here.
    ...nozzles.flatMap(({ bands }, jet) =>
      bands.map(
        ([x, z, height, r], i) =>
          [
            x,
            -z,
            -height + (i < 3 ? Math.abs(aim?.[jet] ?? 0) * 0.16 : 0),
            r + (i < 3 ? Math.abs(aim?.[jet] ?? 0) * 0.24 : 0),
            i === 0 ? 'Coolant tip' : 'Coolant nozzle',
          ] as const,
      ),
    ),
    [0, 0, -77, 128, 'Coolant ring'],
    [112, 136, -77, 34, 'Coolant inlet'],
  ] as const
}
export const floodSections = floodEnvelope()
const headSections = [
  [0, 0, -8, 81, 'Spindle shoulder'],
  [0, 0, -28, 85, 'Spindle housing'],
  [0, 0, -41, 110, 'Spindle skirt'],
  ...floodSections,
] as const
function envelope(aim?: readonly number[]) {
  // The centered assembly keeps the original metrology. Moving tips
  // reserve the swept arc up to their commanded setting.
  return aim?.some(Boolean) ? [...headSections.slice(0, 3), ...floodEnvelope(aim)] : headSections
}
export type HeadHit = { x: number; y: number; z: number; radius: number }
// Check the current part, the proposed blank and the space swept by the
// jaws. No register values enter this test, even with G49 in effect.
export function setupCollision(
  machine: Point,
  tool: number,
  current: Blank,
  next: Blank = current,
  fixture?: Accessory,
  twin: Twin = nominal,
  aim?: readonly number[],
) {
  const cutter = TOOLS[tool - 1]
  const origin = stockOrigin(current),
    proposed = stockOrigin(next)
  const p = tip(machine, tool, origin)
  function test(z: number, r: number, name: string, x = p.x, y = p.y) {
    const q = point(x, y, z)
    if (setterLimit(q, q, r, origin, twin) < 1) return name + ' overlaps the OTS. '
    if (fixture) {
      if (fixtureContact(fixture, origin, q, q, r) < 1) return name + ' overlaps the STEP fixture. '
    }
    const overlaps = (b: Blank, center: Point) =>
      z <= center.z - origin.z + EPS &&
      Math.hypot(
        Math.max(0, Math.abs(x + origin.x - center.x) - b.width / 2),
        Math.max(0, Math.abs(y + origin.y - center.y) - b.depth / 2),
      ) <= r
    if (overlaps(current, origin)) return name + ' overlaps the current stock. '
    if (overlaps(next, proposed)) return name + ' overlaps the new stock. '
    if (
      setupViseHit(
        point(x + origin.x - TABLE_CENTER.x, y + origin.y - TABLE_CENTER.y, z + origin.z - TABLE_CENTER.z),
        r,
        current,
        next,
      )
    )
      return name + ' intersects vise travel. '
    return ''
  }
  if (cutter) {
    const hit = test(p.z, cutter.diameter / 2, 'Tool')
    if (hit) return hit
  }
  for (const section of sections(cutter)) {
    const { projection, radius } = section
    const hit = test(
      p.z + (cutter?.length ?? 0) - projection,
      radius,
      'shank' in section ? 'Shank' : projection ? 'Holder' : 'Spindle nose',
    )
    if (hit) return hit
  }
  for (const [x, y, z, r, label] of envelope(aim)) {
    const hit = test(p.z + (cutter?.length ?? 0) - z, r, label, p.x + x, p.y + y)
    if (hit) return hit
  }
  return ''
}

// At most 0.25 mm between samples. Both edges and the center are always sampled.
export const PITCH = 0.25
const EPS = 1e-8

// Bound the table and accessories separately from the moving vise solids.
function fixtureLimit(a: Point, b: Point, r: number, stock: Stock, probing: SetterMotion = false) {
  const dx = stock.blank.shift ?? 0,
    liner = stock.blank.liner ?? 0
  const shift = stock.origin.y - TABLE_CENTER.y

  function box(x: number, y0: number, y1: number, z: number, centerX = 0) {
    centerX -= dx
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
    ...[-1, 1].flatMap((sign) => {
      const y = sign * (stock.halfY - (stock.blank.inset ?? 8)),
        jaw = sign * (stock.halfY + liner / 2)
      return [
        box(70, y - 5, y + 5, -stock.blank.height),
        ...(liner
          ? stock.blank.relief
            ? [
                box(76, jaw - liner / 2, jaw + liner / 2, VISE.jawTop - stock.top - 15),
                ...[-1, 1].map((dir) =>
                  box(
                    (152 - stock.blank.relief!) / 4,
                    jaw - liner / 2,
                    jaw + liner / 2,
                    VISE.jawTop - stock.top,
                    (dir * (152 + stock.blank.relief!)) / 4,
                  ),
                ),
              ]
            : [box(76, jaw - liner / 2, jaw + liner / 2, VISE.jawTop - stock.top)]
          : []),
      ]
    }),
    Math.min(a.z, b.z) + stock.top > VISE.jawTop
      ? 1
      : viseLimit(a, b, r, stock.blank.depth + 2 * liner, shift, stock.top, dx, box),
    box(29.5, -stock.halfY, stock.halfY, 72.3 - stock.top),
    ...VISE.mountCenters.map((x) => box(12, -12 - shift, 12 - shift, 38.25 - stock.top, x)),
    setterLimit(a, b, r, stock.origin, stock.twin, probing),
  )
}

export class Stock {
  fixture?: Accessory
  twin: Twin = nominal
  witness?: { fraction: number; at: Point }
  threads: { x: number; y: number; r: number; pitch: number; start: number; end: number }[] = []
  retainedWater?: Float32Array
  retainedChips?: Record<string, number[]>
  sampleChips?: () => Record<string, number[]>
  operations: string[] = []
  through = false
  layers = new Map<number, number[]>()
  // A sample exactly on a machined wall has a floor and a vertical face.
  // Keep the face only at those points. The cut grid still measures removal.
  private readonly faces = new Map<number, number[]>()
  private readonly hasFace: Uint32Array
  get walls(): ReadonlyMap<number, number[]> {
    return this.faces
  }
  // A single bit per sample skips hash lookups in the inner sweep loop.
  putFace(i: number, bands: number[]) {
    this.hasFace[i >>> 5] |= 1 << (i & 31)
    this.faces.set(i, bands)
  }
  copyFaces(data: ReadonlyMap<number, number[]>) {
    for (const [i, bands] of data) this.putFace(i, bands.slice())
  }
  faceHeight(i: number) {
    return this.faces.get(i)?.at(-1) ?? this.heights[i]
  }
  get height() {
    return this.blank.height
  }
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
  imported = ''
  marks: Int8Array
  vibration = 0
  bend = 0
  feedPerTooth = 0
  removed = 0
  revision = 0
  cutting = false
  lastCut?: {
    from: Point
    to: Point
    radius: number
    kind?: Tool['kind']
    coolant?: boolean
    rpm?: number
    flutes?: number
    feedPerTooth?: number
  }
  dirty: { left: number; right: number; bottom: number; top: number }

  constructor(
    blank: Blank = DEFAULT_BLANK,
    readonly generation = 0,
  ) {
    const error = blankError(blank)
    if (error) throw new RangeError(error)
    this.blank = { ...blank }
    this.origin = stockOrigin(blank)
    this.top = this.origin.z - TABLE_CENTER.z
    this.halfX = blank.width / 2
    this.halfY = blank.depth / 2
    this.cols = 2 * Math.ceil(this.halfX / PITCH) + 1
    this.rows = 2 * Math.ceil(this.halfY / PITCH) + 1
    this.pitchX = blank.width / (this.cols - 1)
    this.pitchY = blank.depth / (this.rows - 1)
    this.marks = new Int8Array(this.cols * this.rows)
    this.hasFace = new Uint32Array(Math.ceil(this.marks.length / 32))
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
  sample(x: number, y: number, includeWall = false) {
    const { halfX, halfY, cols, pitchX, pitchY } = this
    if (!Number.isFinite(x + y) || Math.abs(x) > halfX + EPS || Math.abs(y) > halfY + EPS) return
    const col = Math.round((x + halfX) / pitchX),
      row = Math.round((y + halfY) / pitchY)
    const i = row * cols + col
    return point(
      col * pitchX - halfX,
      row * pitchY - halfY,
      includeWall ? this.faceHeight(i) : this.heights[i],
    )
  }

  sweep(
    from: Point,
    to: Point,
    tool: number,
    cuttingAllowed: boolean,
    probing: SetterMotion = false,
    sensor = false,
    shape?: Tool,
    rpm?: number,
    aim?: readonly number[],
  ) {
    this.cutting = false
    this.witness = undefined
    const low = Math.min(from.z, to.z)
    const extra = Math.max(0, (this.fixture?.cad.height ?? 0) - this.top)
    if (low >= extra) return
    if (
      (to.x - from.x) ** 2 + (to.y - from.y) ** 2 < EPS * EPS &&
      to.z > from.z &&
      TOOLS[tool - 1]?.kind !== 'Slot Mill'
    )
      return
    const cutter: Tool | undefined = sensor
      ? { kind: 'Ball Mill', flutes: 0, length: this.twin.sensorLength, diameter: this.twin.ball }
      : (shape ?? TOOLS[tool - 1])
    let limit = 1,
      reason = ''
    let headHit: HeadHit | undefined
    const accessory = (a: Point, b: Point, r: number, name: string) => {
      if (!this.fixture) return
      const at = fixtureContact(this.fixture, this.origin, a, b, r)
      if (at < limit) {
        limit = at
        reason = name + ' contacts STEP fixture'
      }
    }
    // All five short outlets sit above the gauge plane.
    // Offsets are in the CNC frame, with positive Y towards the rear wall.
    const gauge = low + (cutter?.length ?? 0)
    if (gauge < extra) {
      for (const [x, y, z, r, label] of envelope(aim)) {
        if (gauge >= z + extra) continue
        const offset = (p: Point) => point(p.x + x, p.y + y, p.z + (cutter?.length ?? 0) - z)
        const a = offset(from),
          b = offset(to)
        const previous = limit
        accessory(a, b, r, label)
        const fixture = Math.min(limit, fixtureLimit(a, b, r, this))
        const part = this.sweepShape(a, b, r, fixture)
        if (Math.min(fixture, part) < limit) {
          limit = Math.min(fixture, part)
          reason = label + (part < fixture ? ' contacts stock' : ' contacts fixture')
        }
        if (limit < previous) headHit = { x, y: -z, z: -y, radius: r }
      }
    }
    // Find the first obstruction before removing material. A holder must
    // also clear the walls of an existing pocket when entering or leaving.
    for (const section of sensor
      ? [
          { radius: WORK_SENSOR.bodyRadius, projection: WORK_SENSOR.bodyProjection },
          HOLDER.flange,
          HOLDER.nose,
        ]
      : sections(cutter)) {
      const { radius, projection } = section
      const name = 'shank' in section ? 'Shank' : projection ? 'Holder' : 'Spindle nose'
      const rise = (cutter?.length ?? 0) - projection
      if (low + rise >= extra) continue
      const a = { ...from, z: from.z + rise },
        b = { ...to, z: to.z + rise }
      accessory(a, b, radius, name)
      const fixture = Math.min(limit, fixtureLimit(a, b, radius, this))
      const stock = this.sweepShape(a, b, radius, fixture)
      if (Math.min(fixture, stock) < limit) {
        limit = Math.min(fixture, stock)
        reason = name + (stock < fixture ? ' contacts stock' : ' contacts vise or table')
      }
    }
    if (cutter?.kind === 'Slot Mill') {
      const neck = (p: Point) => point(p.x, p.y, p.z + 4)
      const hit = this.sweepShape(neck(from), neck(to), cutter.diameter * 0.2, limit)
      if (hit < limit) {
        limit = hit
        reason = 'Slot mill neck contacts stock'
      }
    }
    if (cutter) {
      const r = cutter.diameter / 2 + (cutter.reference === 1 ? (cutter.cutLength ?? 0) : 0)
      accessory(from, to, r, 'Tool')
      const fixture = Math.min(limit, fixtureLimit(from, to, r, this, probing))
      // The sampled material envelope represents the mean thread diameter.
      // A missing/undersize pilot blocks entry before any thread is removed.
      const pitch = cutter.kind === 'Tap' ? (cutter.pitch ?? 0) : 0
      if (pitch && cuttingAllowed) {
        const pilot = this.sweepShape(from, to, r - 0.65 * pitch, fixture)
        if (pilot < fixture)
          return { at: Math.max(0, pilot - EPS), reason: 'Tap needs a deeper or wider pilot hole' }
      }
      const stock = this.sweepShape(
        from,
        to,
        r - (cuttingAllowed ? pitch / 4 : 0),
        fixture,
        cutter,
        cuttingAllowed,
        rpm,
      )
      if (pitch && cuttingAllowed && to.z < from.z && Math.min(fixture, stock) >= 1 && this.cutting) {
        let hole = this.threads.find((h) => Math.hypot(h.x - from.x, h.y - from.y) < 0.01)
        if (!hole && this.threads.length < 256) {
          hole = {
            x: from.x,
            y: from.y,
            r,
            pitch: rpm && rpm < 0 ? -pitch : pitch,
            start: Math.min(0, from.z),
            end: to.z,
          }
          this.threads.push(hole)
        }
        if (hole) hole.end = Math.min(hole.end, to.z)
      }
      if (Math.min(fixture, stock) < limit) {
        limit = Math.min(fixture, stock)
        reason = stock < fixture ? 'Stock contact without cutting' : 'Collision with vise or table'
      }
    }
    if (limit < 1)
      return {
        at: Math.max(0, limit - EPS),
        reason,
        headHit: reason.startsWith('Coolant') ? headHit : undefined,
      }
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
    rpm?: number,
  ) {
    if (limit <= 0) return 1
    const dx = to.x - from.x,
      dy = to.y - from.y,
      dz = to.z - from.z
    const len2 = dx * dx + dy * dy,
      len = Math.sqrt(len2)
    const slope = len > 0 ? dz / len : 0
    const DRILL_SLOPE = cutter && isConical(cutter) ? drillSlope(cutter) : cutter?.reference === 1 ? 1 : 0
    const flat = cutter?.reference === 1 ? cutter.diameter / 2 : (cutter?.flatRadius ?? 0)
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
        const tangent = normal2 >= r * r - EPS || low >= high - EPS
        if (tangent && (!cuttingAllowed || !cutter)) continue
        let t = dz > 0 ? low : high
        if (len2 > EPS) {
          if (cutter?.kind === 'Ball Mill') {
            t = clamp(projected - (slope * halfChord) / (len * Math.hypot(1, slope)), low, high)
          } else if (Math.abs(slope) < DRILL_SLOPE) {
            const shift = -slope * Math.sqrt(normal2 / (DRILL_SLOPE ** 2 - slope ** 2))
            const edge = Math.sqrt(Math.max(0, flat * flat - normal2))
            const along = Math.abs(shift) < edge ? (slope > 0 ? -edge : edge) : shift
            t = clamp(projected + along / len, low, high)
          }
        }
        const d2 = normal2 + len2 * (t - projected) ** 2
        let depth = from.z + dz * t
        if (DRILL_SLOPE) depth += Math.max(0, Math.sqrt(d2) - flat) * DRILL_SLOPE
        if (cutter?.kind === 'Ball Mill') depth += r - Math.sqrt(Math.max(0, r * r - d2))
        // A wide part may overhang the vise. No material exists below its base.
        depth = Math.fround(Math.max(-this.blank.height, depth))
        const i = row * cols + col
        const slot = cutter?.kind === 'Slot Mill'
        const ceiling = slot ? from.z + dz * (dz > 0 ? high : low) + 4 : Infinity
        const wall = this.hasFace[i >>> 5] & (1 << (i & 31)) ? this.faces.get(i) : undefined
        const previous = ((!cuttingAllowed || !cutter) && wall ? wall.at(-1) : undefined) ?? this.heights[i]
        // A later pass through a previous tangency can clear the old wall
        // without removing any more floor material, even at the same depth.
        if (wall && !tangent && cuttingAllowed && cutter && wall.at(-1)! > depth) {
          const { next } = cutSection(wall, depth, ceiling)
          if (
            !next.length ||
            (!slot &&
              !this.layers.has(i) &&
              next.length === 2 &&
              next[0] === -this.height &&
              next[1] <= previous + 1e-6)
          ) {
            this.hasFace[i >>> 5] &= ~(1 << (i & 31))
            this.faces.delete(i)
          } else this.faces.set(i, next)
        }
        if (previous - depth < 1e-6) continue
        if (
          slot &&
          !intervals(this, i).some(
            (v, j, arr) => j % 2 === 0 && v < ceiling - 1e-6 && arr[j + 1] > depth + 1e-6,
          )
        )
          continue
        if (!cuttingAllowed || !cutter) {
          if (previous - depth > 0.001) {
            // Stop at or before contact, including a downward rapid at fixed XY.
            const fraction = Math.max(low, dz < 0 ? (previous - from.z) / dz : 0)
            if (fraction < contact && fraction < limit) {
              contact = fraction
              this.witness = {
                fraction,
                at: point(
                  x + from.x,
                  y + from.y,
                  Math.min(previous, Math.max(-this.height, from.z + fraction * dz)),
                ),
              }
            }
          }
          continue
        }
        // Magnify sub-grid tooth spacing for shading, leaving measured depth unchanged.
        if (this.feedPerTooth > 0) {
          const along = len > EPS ? ((x + from.x) * dx + (y + from.y) * dy) / len : Math.sqrt(d2)
          const flutes = Math.max(1, cutter.flutes)
          const hole = len < EPS && isConical(cutter)
          const shoulder = cutter.kind === 'Chamfer Mill'
          // A plunging lip sweeps an angular pattern around the drill axis.
          // A moving chamfer leaves diagonal facets across the bevel.
          const phase = hole
            ? Math.atan2(y, x) * flutes +
              (2 * Math.PI * Math.sqrt(d2)) / Math.max(0.75, this.feedPerTooth * flutes * 12)
            : ((along + (shoulder ? Math.sqrt(normal2) : 0) + Math.sqrt(Math.max(0, r * r - normal2))) *
                Math.PI *
                2) /
              Math.max(0.75, this.feedPerTooth * 16)
          // Local immersion and tooth spacing vary across overlapping passes.
          // A ball nose leaves stronger scallops at the edge of each pass.
          const radial = Math.min(1, Math.sqrt(normal2) / Math.max(r, 0.001))
          const bite = Math.min(1, (previous - depth) / Math.max(0.02, r * 0.16))
          const gain = Math.min(
            1,
            0.26 +
              this.feedPerTooth * 3.2 +
              bite * 0.21 +
              radial * (cutter.kind === 'Ball Mill' ? 0.46 : 0.15),
          )
          const cross = Math.sqrt(normal2)
          const sag = r - Math.sqrt(Math.max(0, r * r - cross * cross))
          const scallop = Math.sin(
            (Math.PI * (cutter.kind === 'Ball Mill' ? sag : cross)) / Math.max(0.45, this.pitchX * 2),
          )
          const runout =
            len < EPS
              ? Math.cos(phase + Math.atan2(y, x) * Math.max(1, cutter.flutes))
              : 0.6 * Math.sin(phase / Math.max(cutter.flutes, 1) + radial * 3) + 0.4 * scallop
          // The exit side has a narrower burnished crest. The signed
          // cross-track coordinate is constant along collinear blocks.
          const across = len > EPS ? (x * dy - y * dx) / len : 0
          const side = (rpm ?? 0) < 0 ? -1 : 1
          const edge = Math.min(1, Math.abs(across) / Math.max(0.001, r))
          const ridge = Math.pow(0.5 + 0.5 * Math.cos(phase), 4)
          const flank = len > EPS ? Math.sin(phase) * Math.sign(across) * side : 0
          const texture = 0.48 * Math.cos(phase) + 0.22 * runout + 0.2 * (ridge * 2 - 1) + 0.1 * flank
          // Exit lip and regenerated waviness are optical, not metrology.
          const alloy = this.blank.material
          const finish =
            alloy === 'brass' ? 0.76 : alloy === 'stainless' ? 1.17 : alloy === 'steel' ? 1.06 : 1
          const burr =
            Math.max(0, (edge - 0.925) / 0.075) *
            (across * side > 0 ? 1 : 0.18) *
            (alloy === 'brass' ? 0.18 : alloy === 'aluminum' ? 0.54 : 0.37)
          const ripple = Math.sin(phase * 0.36 + this.bend * 42 + cross * 0.4) * this.vibration * 0.4
          this.marks[i] = Math.round(
            clamp(100 * gain * finish * (texture * (0.85 + edge * 0.15) + burr + ripple), -127, 127),
          )
        }
        if (tangent && !wall) this.putFace(i, intervals(this, i).slice())
        const layered = slot || this.layers.has(i)
        const removed = layered ? subtractBand(this, i, depth, ceiling) : previous - depth
        if (!layered) this.heights[i] = depth
        if (this.heights[i] <= -this.height + 1e-5) this.through = true
        if (removed < 1e-8) continue
        const area =
          pitchX *
          pitchY *
          (col === 0 || col === cols - 1 ? 0.5 : 1) *
          (row === 0 || row === rows - 1 ? 0.5 : 1)
        this.removed += removed * area
        this.cutting = true
      }
    }
    if (this.cutting) {
      // A redraw can come after a retract or tool change. Emit chips from
      // the last material contact rather than the current spindle position.
      this.lastCut = {
        from,
        to: point(endX, endY, from.z + dz * limit),
        radius: r,
        kind: cutter?.kind,
        flutes: cutter?.flutes,
        rpm,
        feedPerTooth: this.feedPerTooth,
      }
      this.dirty.left = Math.min(this.dirty.left, left)
      this.dirty.right = Math.max(this.dirty.right, right)
      this.dirty.bottom = Math.min(this.dirty.bottom, bottom)
      this.dirty.top = Math.max(this.dirty.top, top)
      this.revision++
    }
    return contact
  }
}
