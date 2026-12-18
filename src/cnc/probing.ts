import { PROBE, SMM, TABLE_CENTER, TOOLS, TOOL_COUNT, type Point } from './machine'
import type { Stock } from './stock'
export const WORK_SENSOR = {
  length: 150,
  diameter: 6,
  bodyRadius: 20,
  bodyProjection: 100,
  slot: TOOL_COUNT,
} as const
export type SideMode =
  'bore' | 'boss' | 'corner' | 'frontRight' | 'rearLeft' | 'rearRight' | 'edgeX' | 'edgeY' | 'right' | 'rear'
export const usesSensor = (mode?: Routine) =>
  !!mode &&
  [
    'surface',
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
export type Touch = { axis: 'x' | 'y'; center: number; sign: number }
export type Routine = SideMode | 'length' | 'calibrate' | 'diameter' | 'check' | 'surface'
export function probePath(
  mode: Routine,
  tool: number,
  stock: Stock,
  scale: number,
  x = 0,
  y = 0,
  shape = TOOLS[tool - 1],
) {
  const t = shape,
    p = PROBE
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
  if (usesSensor(mode) && mode !== 'surface') {
    if (tool === WORK_SENSOR.slot) throw Error('Select a cutter before using T31.')
    const seed = stock.sample(x, y)
    const bore = mode === 'bore'
    if (!seed || (bore ? seed.z >= -6 : seed.z < -3))
      throw Error(bore ? 'Select a bore center deeper than 6 mm.' : 'Select a point on top of the feature.')
    const base = stock.origin,
      level = base.z + WORK_SENSOR.length - 6,
      r = WORK_SENSOR.diameter / 2
    code.push('T' + WORK_SENSOR.slot + ' M06')
    let cx = seed.x
    const cy = seed.y
    for (const axis of ['x', 'y'] as const) {
      if (
        ((mode === 'edgeX' || mode === 'right') && axis === 'y') ||
        ((mode === 'edgeY' || mode === 'rear') && axis === 'x')
      )
        continue
      const along = axis === 'x' ? cx : cy,
        across = axis === 'x' ? cy : cx
      const half = axis === 'x' ? stock.halfX : stock.halfY
      const pitch = axis === 'x' ? stock.pitchX : stock.pitchY
      const get = (a: number, b: number) => (axis === 'x' ? stock.sample(a, b) : stock.sample(b, a))
      const positive =
        axis === 'x'
          ? ['right', 'frontRight', 'rearRight'].includes(mode)
          : ['rear', 'rearLeft', 'rearRight'].includes(mode)
      const signs = mode === 'bore' || mode === 'boss' ? [-1, 1] : [positive ? 1 : -1]
      for (const dir of signs) {
        let edge = along
        for (let n = 0; n <= (2 * half) / pitch + 2; n++) {
          edge = along + dir * n * pitch
          const q = get(edge, across)
          if (bore ? !!q && q.z >= -3 : !q || q.z < -6) break
          if (!q) throw Error('No wall detected.')
        }
        if (bore && Math.abs(edge) > half + 1e-6) throw Error('Bore opens through an edge.')
        if (mode === 'boss' && Math.abs(edge) > half + 1e-6) throw Error('Select an isolated raised boss.')
        const sign = bore ? dir : -dir
        // Find the first stock sample reached by the spherical tip, including oblique walls.
        const start = bore ? along : edge + dir * (r + 1)
        let distance = Infinity
        for (let k = -13; k <= 13; k++) {
          for (let j = 0; j <= (Math.abs(edge - start) + r + 1) / pitch; j++) {
            const q = get(start + sign * j * pitch, across + k * 0.25)
            if (!q || q.z <= -6) continue
            const lateral = q[axis === 'x' ? 'y' : 'x'] - across
            const rem = r * r - lateral * lateral - Math.max(0, -3 - q.z) ** 2
            if (rem < 0) continue
            const d = (q[axis] - start) * sign
            if (d >= 0) distance = Math.min(distance, d - Math.sqrt(rem))
          }
        }
        if (!Number.isFinite(distance) || distance < 0.2)
          throw Error('Insufficient probe clearance at this feature.')
        const center = base[axis] + start + sign * (distance - 0.00001)
        const move = (v: number) => 'G53 G01 ' + axis.toUpperCase() + word(v) + ' F' + word(120)
        code.push(
          xy(base.x + (axis === 'x' ? start : cx), base.y + (axis === 'y' ? start : cy)),
          rapidZ(level + 10),
          feedZ(level, 240),
          move(center),
          'G04 P0.25',
          move(base[axis] + start),
          rapidZ(0),
        )
        touches.push({ axis, center, sign })
      }
      if (signs.length === 2 && axis === 'x') cx = (touches[0].center + touches[1].center) / 2 - base.x
    }
    code.push('T' + tool + ' M06')
  } else if (mode === 'surface') {
    if (tool === WORK_SENSOR.slot) throw Error('Select a cutter first so T31 can receive the work probe.')
    const at = stock.sample(x, y)
    if (!at || Math.abs(x) > stock.halfX - 4 || Math.abs(y) > stock.halfY - 4 || at.z < -15)
      throw Error('Select a flat surface within 15 mm of the top and 4 mm inside the edges.')
    for (let i = -12; i <= 12; i++)
      for (let j = -12; j <= 12; j++) {
        if (i * i + j * j > 144) continue
        const q = stock.sample(at.x + i * 0.25, at.y + j * 0.25)
        if (!q || Math.abs(at.z - q.z) > 0.001) throw Error('The 6 mm probe ball needs a flat contact area.')
      }
    expected = stock.origin.z + at.z + WORK_SENSOR.length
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
  } else if (mode === 'diameter') {
    if (t.kind !== 'End Mill') throw Error('Select a flat end mill for rotating diameter measurement.')
    const radius = t.diameter / 2 + p.radius
    code.push('S500 M04')
    for (const sign of [-1, 1]) {
      const gap = my + sign * (radius + 5)
      code.push(
        xy(mx, gap),
        rapidZ(z + 5),
        feedZ(z - 3, 150),
        'G53 G01 Y' + word(my + sign * (radius + 1e-7)) + ' F' + word(60),
        'G04 P0.35',
        'G53 G01 Y' + word(gap) + ' F' + word(150),
        rapidZ(z + 5),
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
