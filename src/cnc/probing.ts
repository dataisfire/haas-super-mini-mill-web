import { PROBE, SMM, TABLE_CENTER, TOOLS, TOOL_COUNT, type Point } from './machine'
import type { Stock } from './stock'
export const WORK_SENSOR = {
  length: 150,
  diameter: 6,
  bodyRadius: 20,
  bodyProjection: 100,
  slot: TOOL_COUNT,
} as const
export type Routine = 'length' | 'calibrate' | 'diameter' | 'check' | 'surface'
export function probePath(mode: Routine, tool: number, stock: Stock, scale: number, x = 0, y = 0) {
  const t = TOOLS[tool - 1],
    p = PROBE
  const word = (v: number) => (v / scale).toFixed(12)
  const mx = TABLE_CENTER.x + p.x,
    my = TABLE_CENTER.y + p.y
  const z = -SMM.maxNose + p.height + t.length
  const rapidZ = (v: number) => 'G53 G00 Z' + word(v)
  const feedZ = (v: number, f: number) => 'G53 G01 Z' + word(v) + ' F' + word(f)
  const xy = (a: number, b: number) => 'G53 G00 X' + word(a) + ' Y' + word(b)
  const code = ['G90 G80 G00 G53 Z0.']
  let expected = z
  if (mode === 'surface') {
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
  return { code: code.join('\n'), expected }
}
export function surfaceHit(to: Point, expected: number) {
  return Math.abs(to.z - expected) < 1e-6
}
