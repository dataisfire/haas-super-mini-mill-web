import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { Controller } from '../src/cnc/controller'
import { planProgram } from '../src/cnc/planner'
import { Pendant } from '../src/panel/pendant'
import { fit } from '../src/cnc/jobs'
import { TOOLS, DEFAULT_POS, INCH } from '../src/cnc/machine'

test('Macro pattern drills six separate holes on a pitch circle', () => {
  const s = new Controller()
  assert.ok(s.start(readFileSync('examples/O01006.nc', 'utf8')))
  s.tick(120)
  assert.equal(s.status, 'complete', s.alarm)
  for (let i = 0; i < 6; i++)
    assert.ok(s.stock.sample(32 * Math.cos((i * Math.PI) / 3), 32 * Math.sin((i * Math.PI) / 3))!.z < -8.9)
})

const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-6, a + ' vs ' + b)
test('Macro conditions, degrees, indirect variables and legacy aliases retain source lines', () => {
  const s = new Controller()
  const plan = planProgram(
    'G91\n#100=0\n#1=2\nWHILE [#10100 LT 3] DO1\nG00 X[2*COS[0]+1] Y#1\n#100=#100+1\nEND1\nIF [#100 EQ 3] GOTO42\nM42\nN42 #[1+1]=SQRT[16]\nIF [#3 EQ #0] THEN G00 Z[-#2]\nM30',
    s,
  )
  near(plan.end.x, DEFAULT_POS.x + 9)
  near(plan.end.y, DEFAULT_POS.y + 6)
  near(plan.end.z, DEFAULT_POS.z - 4)
  assert.equal(plan.blocks.filter((b) => b.line === 4).length, 3)
  assert.deepEqual(s.variables, {})
})
test('Macro global writes commit on live execution only, never on preview or failed planning', () => {
  const s = new Controller()
  const code = '#100=5\nM00\n#100=10\nM30'
  s.start('#100=10\nM30', true)
  s.tick(1)
  assert.deepEqual(s.variables, {})
  assert.equal(s.start('#100=9\nG00 Z999.'), false)
  assert.deepEqual(s.variables, {})
  s.reset()
  s.start(code)
  s.tick(1)
  assert.equal(s.variables[10100], 5)
  s.start(code)
  s.tick(1)
  assert.equal(s.variables[10100], 10)
  s.reset()
  s.start('#100=#0')
  s.tick(1)
  assert.deepEqual(s.variables, {})
})
test('M98 shares locals, G65 nests local arguments, repeats preserve arguments', () => {
  const s = new Pendant([
    { name: 'main.nc', text: '#1=5\nG91\nG65 P7001 A1. X2. L2\nM98 P7002\nM30' },
    { name: 'A.nc', text: 'O07001\nG0 X#24 Y#1\n#1=#1+1\nM99' },
    { name: 'B.nc', text: 'O07002\nG0 Z#1\nM99' },
  ])
  const p = planProgram(s.source, s)
  near(p.end.x, s.machine.x + 4)
  near(p.end.y, s.machine.y + 3)
  near(p.end.z, s.machine.z + 5)
  assert.equal(p.blocks.find((b) => b.file === 'A.nc')?.line, 1)
})
test('Malformed or unbounded macros stop at a controlled error', () => {
  for (const code of [
    'M98 P999',
    'G65 P9',
    'N1 GOTO1',
    'IF [1] GOTO11',
    'WHILE[1]DO1\nEND2',
    '#0=1',
    '#100=1/0',
    'G00 X#2',
    '#1=SQRT[-1]',
    '#1=window[1]',
    '#100=1\nG00 X[2+#100',
    'G91 G00 X2 3',
    'M97 P10\nN10 M99',
  ])
    assert.throws(() => planProgram(code, new Controller()))
})
test('G84 and G74 feed down and reverse at the same pitch independent of overrides', () => {
  const s = new Controller()
  for (const code of [84, 74]) {
    const p = planProgram('G99 G95 G' + code + ' S600 F1.25 R10. Z4. J2\nX10.\nG80 G94', s)
    const strokes = p.blocks.flatMap((b) => b.segments).filter((v) => v.sync)
    assert.equal(strokes.length, 4)
    assert.deepEqual(strokes[0].sync, { rpm: 600, pitch: 1.25, direction: code === 84 ? 1 : -1 })
    assert.deepEqual(strokes[1].sync, { rpm: 1200, pitch: 1.25, direction: code === 84 ? -1 : 1 })
    near(strokes[0].seconds, 0.48)
    near(strokes[1].seconds, 0.24)
    near(p.end.z, s.offsets.work[0].z + 110)
  }
  s.feedOverride = 25
  s.spindleOverride = 150
  s.start('G99 G84 S600 F750 R10. Z4. J2\nG80')
  const rapid = s.plan!.blocks[0].segments[0]
  s.tick(rapid.seconds + 0.1)
  near(s.feed, 750)
  near(s.rpm, 600)
  s.tick(0.4)
  assert.equal(s.modal.spindle, -1)
  near(s.feed, 1500)
  s.tick(1)
  assert.equal(s.modal.spindle, 0)
})
test('Inch tapping with pecks, G95 feed per rev and limits', () => {
  const s = new Controller()
  s.setInch(true)
  const p = planProgram('G20 G95 G84 R1. Z0.5 Q0.2 S400 F0.05', s)
  const strokes = p.blocks[0].segments.filter((v) => v.sync)
  assert.equal(strokes.length, 6)
  near(strokes[0].sync!.pitch, 0.05 * INCH)
  near(strokes[0].seconds, 0.6)
  for (const code of ['G84 S0 F1 R1. Z0.', 'G84 S6000 F3. J2 R1. Z0.', 'G95 G1 X1. F0.01 S60'])
    assert.throws(() => planProgram(code, s))
})
test('G73 retracts locally, variable G83 returns to R and G89 feeds out after dwell', () => {
  const s = new Controller()
  const feed = (code: string) => planProgram('G99 ' + code + ' R2. Z-8. F100.', s).blocks[0].segments
  const pecks = feed('G73 Q3.')
  near(pecks[2].to.z - pecks[2].from.z, 0.5)
  const deep = feed('G83 I4. J1. K2.')
  assert.equal(deep.filter((e) => e.kind === 'feed').length, 4)
  near(deep[2].to.z, deep[0].to.z)
  assert.deepEqual(
    feed('G89 P0.2').map((e) => e.kind),
    ['rapid', 'feed', 'dwell', 'feed'],
  )
  assert.deepEqual(
    feed('G85').map((e) => e.kind),
    ['rapid', 'feed', 'feed'],
  )
})
test('Tapping needs a pilot and the configured thread pitch', () => {
  const s = new Pendant([{ name: 'test', text: 'M30' }])
  const old = TOOLS[2]
  try {
    fit(s, 3, { kind: 'Tap', holder: 'ER32', diameter: 9, length: 100, flutes: 3, pitch: 1 })
    const tap = 'T3 M06\nG99 G84 R2. Z-7. S600 F600.\nG80\nM30'
    const drill = 'T2 M06\nS1800 M03\nG81 R2. Z-12. F250.\nG80\nM05\n'
    s.start(tap)
    s.tick(30)
    assert.match(s.alarm, /pilot/)
    s.reset()
    s.start(drill + tap.replace('F600.', 'F900.'))
    s.tick(50)
    assert.match(s.alarm, /pitch/)
    s.reset()
    s.start(tap)
    s.tick(50)
    assert.equal(s.alarm, '')
    assert.equal(s.status, 'complete')
    assert.equal(s.stock.threads.length, 1)
    near(s.stock.threads[0].end, -7)
    near(s.stock.threads[0].pitch, 1)
  } finally {
    TOOLS[2] = old
  }
})
test('Computed addresses keep signs and decimal points, while comments preserve word boundaries', () => {
  const s = new Controller()
  const p = planProgram('#1=-3.25\nG91 G00 X-#1 (A; B) Y+[#1] Z-[0-1.5] ; ignored', s)
  near(p.end.x, s.machine.x + 3.25)
  near(p.end.y, s.machine.y - 3.25)
  near(p.end.z, s.machine.z + 1.5)
  for (const source of ['X1(comment)2', 'Y[1]2', 'X2[3]', 'X[2][1]', 'X1. (info) 2', 'X1(open', 'X1(a(b)c)'])
    assert.throws(() => planProgram('G91G00 ' + source, s))
})
test('Haas integer argument scaling distinguishes coordinates, whole-number arguments and alternate IJK groups', () => {
  for (const inch of [true, false]) {
    const s = new Pendant([
      {
        name: 'test',
        text: 'G65 P900 A1 B2 C3 D4 E5 F6 H7 M8 Q9 R10 S11 T12 X13 Y14 Z15\nG65 P900 I1 J2 K3 I4 J5 K6\nM30',
      },
      { name: 'macro', text: 'O900\n#500=1\nM99' },
    ])
    s.setInch(inch)
    const [a, b] = planProgram(s.source, s)
      .blocks.filter((b) => b.file === 'macro')
      .map((b) => b.frame!)
    const u = inch ? 0.0001 : 0.001
    for (const [id, n] of [
      [1, 1],
      [2, 2],
      [3, 3],
      [17, 9],
      [18, 10],
      [24, 13],
      [25, 14],
      [26, 15],
    ])
      near(a[id], n * u)
    for (const [id, n] of [
      [7, 4],
      [8, 5],
      [9, 6],
      [11, 7],
      [13, 8],
      [19, 11],
      [20, 12],
    ])
      near(a[id], n)
    for (let i = 1; i <= 6; i++) near(b[i + 3], i * u)
  }
})
test('Tapping J remains a multiplier when default-to-float is off', () => {
  const s = new Controller()
  s.settings = { ...s.settings, 162: 'OFF' }
  const p = planProgram('G99 G84 S600 F600. J2 R10. Z2.', s)
  assert.equal(p.blocks[0].segments.at(-1)!.sync!.rpm, 1200)
})
