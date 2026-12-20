import { validWork } from './machine'
import { tableProbe } from './twin'
import { SMM, TABLE_CENTER, TOOLS, TOOL_COUNT, type Point } from './machine'
import type { Stock } from './stock'
export const WORK_SENSOR = {
  length: 150,
  diameter: 6,
  bodyRadius: 20,
  bodyProjection: 100,
  slot: TOOL_COUNT,
} as const
export type SideMode =
  | 'insideCorner'
  | 'cornerAngle'
  | 'sensorDisc'
  | 'rectPocket'
  | 'rectBoss'
  | 'webX'
  | 'webY'
  | 'channelX'
  | 'channelY'
  | 'align'
  | 'sensorDiameter'
  | 'bore'
  | 'boss'
  | 'corner'
  | 'frontRight'
  | 'rearLeft'
  | 'rearRight'
  | 'edgeX'
  | 'edgeY'
  | 'right'
  | 'rear'
export const usesSensor = (mode?: Routine) =>
  !!mode &&
  [
    'surface',
    'sensorLength',
    'sensorDisc',
    'insideCorner',
    'cornerAngle',
    'sensorDiameter',
    'rectPocket',
    'rectBoss',
    'webX',
    'webY',
    'channelX',
    'channelY',
    'align',
    'bore',
    'boss',
    'corner',
    'edgeX',
    'edgeY',
    'frontRight',
    'rearLeft',
    'rearRight',
    'right',
    'rear',
  ].includes(mode)
export type Touch = { axis: 'x' | 'y'; center: number; sign: number; across: number }
export type ProbeOptions = {
  wcs?: number
  depth?: number
  span?: number
  align?: boolean
  shift?: Partial<Point>
  corner?: number
  sideAxis?: 'x' | 'y'
  topFirst?: boolean
  reachX?: number
  reachY?: number
  edgeHeight?: number
  tolerance?: number
  knownLength?: number
  standardDiameter?: number
  x?: number
  y?: number
}
export type Routine = SideMode | 'length' | 'calibrate' | 'diameter' | 'check' | 'surface' | 'sensorLength'
export function probePath(
  mode: Routine,
  tool: number,
  stock: Stock,
  scale: number,
  x = 0,
  y = 0,
  shape = TOOLS[tool - 1],
  options: ProbeOptions = {},
) {
  const t = shape,
    p = tableProbe(stock.twin)
  const { sensorLength, ball } = stock.twin,
    r = ball / 2
  if (options.wcs !== undefined && options.wcs !== 0 && !validWork(options.wcs))
    throw Error('Select G54–G59, G154 P1–P99 or measure only.')
  const word = (v: number) => (v / scale).toFixed(12)
  const mx = TABLE_CENTER.x + p.x,
    my = TABLE_CENTER.y + p.y
  const z = -SMM.maxNose + p.height + t.length
  const rapidZ = (v: number) => 'G53 G00 Z' + word(v)
  const feedZ = (v: number, f: number) => 'G53 G01 Z' + word(v) + ' F' + word(f)
  const xy = (a: number, b: number) => 'G53 G00 X' + word(a) + ' Y' + word(b)
  const code = ['G90 G80 G94 G00 G53 Z0.']
  let expected = z
  const touches: Touch[] = []
  if (mode === 'sensorDisc') {
    // The setter housing is on the right. Approach from its free side
    // and both ends of the diameter perpendicular to the optical body.
    const height = TABLE_CENTER.z + p.height + sensorLength
    code.push('T' + WORK_SENSOR.slot + ' M06')
    for (const [axis, sign] of [
      ['x', -1],
      ['y', -1],
      ['y', 1],
    ] as const) {
      const center = (axis === 'x' ? mx : my) + sign * (p.radius + r + 1e-5)
      const gap = center + sign * 4
      const across = axis === 'x' ? my : mx
      const move = (v: number, f: number) => 'G53 G01 ' + axis.toUpperCase() + word(v) + ' F' + word(f)
      code.push(
        xy(axis === 'x' ? gap : mx, axis === 'y' ? gap : my),
        rapidZ(height + 4),
        feedZ(height - r - 1, 120),
        move(center, 40),
        'G04 P0.25',
        move(gap, 150),
        rapidZ(0),
      )
      touches.push({ axis, center, sign: -sign, across })
    }
    code.push('T' + tool + ' M06')
  } else if (usesSensor(mode) && mode !== 'surface' && mode !== 'sensorLength') {
    if (tool === WORK_SENSOR.slot) throw Error('Select a cutter before using T31.')
    const seed = stock.sample(x, y, true)
    const inside = ['bore', 'rectPocket', 'channelX', 'channelY', 'sensorDiameter', 'insideCorner'].includes(
      mode,
    )
    const depth = options.depth ?? (inside && seed ? Math.min(r, -seed.z - r - 0.25) : r)
    const reach = depth + r
    if (
      !seed ||
      !Number.isFinite(depth) ||
      depth < 0.2 ||
      depth > 20 ||
      (inside ? seed.z >= -reach : seed.z < -depth)
    )
      throw Error(
        inside
          ? 'Choose a pocket with clearance for the ball and touch depth.'
          : 'Enter a point on the feature and a valid ball-center depth.',
      )
    const base = stock.origin,
      level = base.z + sensorLength - reach
    code.push('T' + WORK_SENSOR.slot + ' M06')
    if (options.topFirst) {
      const top = probePath('surface', tool, stock, scale, x, y, t, { wcs: options.wcs })
      expected = top.expected
      // Reuse the mounted probe for top and sides, retracting before XY.
      code.push(...top.code.split('\n').slice(2, -1))
    }
    function touch(axis: 'x' | 'y', along: number, across: number, dir: number) {
      const half = axis === 'x' ? stock.halfX : stock.halfY
      const pitch = axis === 'x' ? stock.pitchX : stock.pitchY
      const crossPitch = axis === 'x' ? stock.pitchY : stock.pitchX
      const get = (a: number, b: number) =>
        axis === 'x' ? stock.sample(a, b, true) : stock.sample(b, a, true)
      const startPoint = get(along, across)
      if (!startPoint || (inside ? startPoint.z >= -reach : startPoint.z < -depth))
        throw Error('The start point misses the selected feature.')
      let edge = along
      for (let n = 0; n <= (2 * half) / pitch + 2; n++) {
        edge = along + dir * n * pitch
        const q = get(edge, across)
        if (!q) {
          if (inside) {
            const side = axis === 'x' ? (dir < 0 ? 'left' : 'right') : dir < 0 ? 'front' : 'rear'
            throw Error('Feature opens through the ' + side + ' edge. Choose a bounded measurement axis.')
          }
          break
        }
        if (inside ? q.z >= -depth : q.z < -reach) break
      }
      if (mode === 'boss' && Math.abs(edge) > half + 1e-6) throw Error('Select an isolated raised boss.')
      const sign = inside ? dir : -dir,
        start = inside ? along : edge + dir * (r + 1)
      let distance = Infinity
      const samples = Math.ceil(r / crossPitch) + 1
      for (let k = -samples; k <= samples; k++) {
        for (let j = 0; j <= (Math.abs(edge - start) + r + 1) / pitch; j++) {
          const q = get(start + sign * j * pitch, across + k * crossPitch)
          if (!q || q.z <= -reach) continue
          const lateral = q[axis === 'x' ? 'y' : 'x'] - across
          const rem = r * r - lateral * lateral - Math.max(0, -depth - q.z) ** 2
          if (rem < 0) continue
          const d = (q[axis] - start) * sign
          if (d >= 0) distance = Math.min(distance, d - Math.sqrt(rem))
        }
      }
      if (!Number.isFinite(distance) || distance < 0.2)
        throw Error('Insufficient probe clearance at this feature.')
      const center = base[axis] + start + sign * (distance - 0.00001)
      const move = (v: number, f: number) => 'G53 G01 ' + axis.toUpperCase() + word(v) + ' F' + word(f)
      const clear = base[axis] + start
      const near = center - sign * Math.min(0.6, distance / 2)
      code.push(
        xy(base.x + (axis === 'x' ? start : across), base.y + (axis === 'y' ? start : across)),
        rapidZ(level + reach + 5),
        feedZ(level, 240),
        move(center, 160),
        move(near, 180),
        move(center, 45),
        'G04 P0.25',
        move(clear, 250),
        rapidZ(0),
      )
      touches.push({ axis, center, sign, across: across + base[axis === 'x' ? 'y' : 'x'] })
    }
    if (mode === 'cornerAngle' || mode === 'insideCorner') {
      const corner = options.corner ?? 1
      const sx = [2, 3].includes(corner) ? 1 : -1,
        sy = corner <= 2 ? 1 : -1
      if (mode === 'insideCorner') {
        if (options.sideAxis !== 'y') touch('x', seed.x, seed.y, sx)
        if (options.sideAxis !== 'x') touch('y', seed.y, seed.x, sy)
      } else {
        const dx = options.reachX ?? Math.min(50, stock.halfX),
          dy = options.reachY ?? Math.min(40, stock.halfY)
        if (dx < 5 || dy < 5) throw Error('Use at least 5 mm along each edge.')
        for (const f of [0.2, 1]) touch('y', seed.y, sx * (stock.halfX - f * dx), sy)
        for (const f of [0.2, 1]) touch('x', seed.x, sy * (stock.halfY - f * dy), sx)
      }
    } else if (mode === 'align') {
      const span = options.span ?? Math.min(60, stock.blank.width / 2)
      if (!Number.isFinite(span) || span < 5) throw Error('Use at least 5 mm between alignment points.')
      for (const dir of [-1, 1]) touch('y', seed.y, seed.x + (dir * span) / 2, -1)
    } else {
      let cx = seed.x
      const cy = seed.y
      for (const axis of ['x', 'y'] as const) {
        if (
          (['edgeX', 'right', 'webX', 'channelX'].includes(mode) && axis === 'y') ||
          (['edgeY', 'rear', 'webY', 'channelY'].includes(mode) && axis === 'x')
        )
          continue
        const positive =
          axis === 'x'
            ? ['right', 'frontRight', 'rearRight'].includes(mode)
            : ['rear', 'rearLeft', 'rearRight'].includes(mode)
        const pair = inside || ['boss', 'rectBoss', 'webX', 'webY'].includes(mode)
        for (const dir of pair ? [-1, 1] : [positive ? 1 : -1])
          touch(axis, axis === 'x' ? cx : cy, axis === 'x' ? cy : cx, dir)
        if (pair && axis === 'x') cx = (touches[0].center + touches[1].center) / 2 - base.x
      }
      // The first X pair can be a chord. Once Y is known, retouch through
      // the measured center before comparing the two round diameters.
      if (mode === 'bore' || mode === 'boss' || mode === 'sensorDiameter') {
        const centerY = (touches[2].center + touches[3].center) / 2 - base.y
        if (Math.abs(centerY - cy) > stock.pitchY / 2) for (const dir of [-1, 1]) touch('x', cx, centerY, dir)
      }
    }
    code.push('T' + tool + ' M06')
  } else if (mode === 'surface') {
    if (tool === WORK_SENSOR.slot) throw Error('Select a cutter first so T31 can receive the work probe.')
    const at = stock.sample(x, y, true)
    if (!at || Math.abs(x) > stock.halfX - r - 1 || Math.abs(y) > stock.halfY - r - 1 || at.z < -15)
      throw Error('Select a flat surface within 15 mm of the top and 4 mm inside the edges.')
    for (let i = -Math.ceil(r * 4); i <= Math.ceil(r * 4); i++)
      for (let j = -Math.ceil(r * 4); j <= Math.ceil(r * 4); j++) {
        if (i * i + j * j > r * r * 16) continue
        const q = stock.sample(at.x + i * 0.25, at.y + j * 0.25, true)
        if (!q || Math.abs(at.z - q.z) > 0.001) throw Error('The probe ball needs a flat contact area.')
      }
    expected = stock.origin.z + at.z + sensorLength
    code.push(
      'T' + WORK_SENSOR.slot + ' M06',
      xy(stock.origin.x + at.x, stock.origin.y + at.y),
      rapidZ(expected + 6),
      feedZ(expected, 120),
      rapidZ(expected + 1),
      feedZ(expected, 30),
      'G04 P0.35',
      rapidZ(0),
      'T' + tool + ' M06',
    )
  } else if (mode === 'sensorLength') {
    expected = TABLE_CENTER.z + p.height + sensorLength
    code.push(
      'T' + WORK_SENSOR.slot + ' M06',
      xy(mx, my),
      rapidZ(expected + 6),
      feedZ(expected, 30),
      'G04 P0.35',
      rapidZ(0),
      'T' + tool + ' M06',
    )
  } else if (mode === 'diameter') {
    if (t.kind !== 'End Mill') throw Error('Select a flat end mill for rotating diameter measurement.')
    const radius = t.diameter / 2 + p.radius
    // H-5514-8504 §2-4. All supported end mills are below 24 mm.
    // Simulated clearance and stopping distances are independent settings.
    const height = options.edgeHeight ?? 3
    if (height <= 0 || height >= p.discThickness || (t.cutLength ?? Infinity) < height)
      throw Error('Edge measurement height must fit the flute and the 8 mm OTS disc.')
    code.push('S800 M04')
    for (const sign of [-1, 1]) {
      const gap = my + sign * (radius + 3)
      const feedSide = (offset: number, feed: number) =>
        'G53 G01 Y' + word(my + sign * (radius + offset)) + ' F' + word(feed)
      code.push(
        xy(mx, gap),
        rapidZ(z + 3),
        feedZ(z - height, 150),
        feedSide(-p.deflection, 128),
        'G04 P0.18',
        feedSide(0.15, 150),
        feedSide(-p.deflection, 4),
        'G04 P0.35',
        'G53 G01 Y' + word(gap) + ' F' + word(150),
        rapidZ(z + 3),
      )
    }
    code.push('M05', rapidZ(0))
  } else {
    code.push(xy(mx, my), rapidZ(z + 10))
    if (mode === 'calibrate') code.push(feedZ(z, 120), rapidZ(z + 1))
    code.push(feedZ(z - p.deflection, 60), 'G04 P0.25', rapidZ(0))
  }
  return { code: code.join('\n'), expected, touches }
}
export function surfaceHit(to: Point, expected: number) {
  return Math.abs(to.z - expected) < 1e-6
}
