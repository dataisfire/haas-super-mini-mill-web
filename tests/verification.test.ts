import { test } from 'node:test'
import assert from 'node:assert/strict'
import { generate, fit, toolError } from '../src/cnc/jobs'
import { Stock } from '../src/cnc/stock'
import { project } from '../src/cnc/project'
import { point, TOOLS, DEFAULT_BLANK, stockOrigin } from '../src/cnc/machine'
import { inspect, compare } from '../src/cnc/review'
import { intervals, thickness } from '../src/cnc/volume'
import { Pendant } from '../src/panel/pendant'

const panel = () => new Pendant([{ name: 'part.nc', text: 'M30' }])
const finish = (s: Pendant) => {
  for (let i = 0; i < 4000 && s.running; i++) s.tick(0.12)
}
test('A STEP cavity under a roof survives projection, removal and volume comparison', () => {
  const sheet = (z: number) => ({
    attributes: { position: { array: [0, 0, z, 80, 0, z, 80, 40, z, 0, 40, z] } },
    index: { array: [0, 1, 2, 0, 2, 3] },
  })
  const target = project([sheet(0), sheet(8), sheet(16), sheet(24)], 'layers.step')
  const s = new Stock({ width: 80, depth: 40, height: 24, material: 'steel' })
  const mid = (s.heights.length - 1) / 2
  assert.deepEqual(intervals(target, mid), [-24, -16, -8, 0])
  const initial = compare(s, target)
  assert.equal(initial.extra, 80 * 40 * 8)
  s.layers = structuredClone(target.layers)
  s.sweep(point(0, 0, 1), point(0, 0, -12), 1, true)
  assert.deepEqual(intervals(s, mid), [-24, -16])
  assert.equal(s.sample(0, 0)?.z, -16)
  assert.ok(compare(s, target).missing > 850)
  assert.ok(compare(s, target).missing < 930)
})
test('Through cutting between the parallels does not charge empty space twice', () => {
  const s = new Stock({ ...DEFAULT_BLANK, height: 20 })
  assert.equal(s.sweep(point(0, 0, 5), point(0, 0, -22), 1, true), undefined)
  const before = s.removed
  assert.equal(inspect(s, 320, 200).remaining, 0)
  s.sweep(point(0, 0, 1), point(0, 0, -22), 1, true)
  assert.equal(s.removed, before)
  assert.ok(s.sweep(point(0, 42, 0), point(0, 42, -22), 1, true))
})
test('A 4 mm side cutter preserves a roof and cuts an internal channel from a pilot slot', () => {
  const s = new Stock()
  s.sweep(point(-10, 0, -15), point(10, 0, -15), 3, true)
  const old = TOOLS[4]
  try {
    TOOLS[4] = { kind: 'Slot Mill', diameter: 12, length: 102, flutes: 4, holder: 'ER25' }
    const hit = s.sweep(point(-5, 0, -12), point(5, 0, -12), 5, true)
    assert.equal(hit, undefined)
    const i = 216 * s.cols + 320
    assert.deepEqual(intervals(s, i), [-32, -12, -8, 0])
    assert.equal(thickness(intervals(s, i)), 28)
    assert.match(s.sweep(point(0, 0, -12), point(0, 12, -12), 5, true)!.reason, /neck/)
  } finally {
    TOOLS[4] = old
  }
})
test('Replay can scrub a cut backward without changing the part and retains a subsequent crash', () => {
  const s = panel()
  assert.ok(s.start('S2000 M03\nG01 Z-4. F500.\nG00 Z10.\nG00 X35.\nG00 Z-8.\nM30'))
  finish(s)
  assert.match(s.alarm, /Stock/)
  const tape = s.recording!,
    last = tape.frames.length - 1
  assert.ok(tape.frames[last].fault)
  assert.equal(tape.seek(last).sample(0, 0)?.z, -4)
  assert.equal(tape.seek(0).sample(0, 0)?.z, 0)
  assert.equal(s.stock.sample(0, 0)?.z, -4)
  assert.equal(tape.seek(last).removed, s.stock.removed)
})
test('Short and long holders update registers and reject impossible projections', () => {
  const s = panel(),
    old = TOOLS[0]
  try {
    const t = { ...old, holder: 'ER25L' as const, length: 141.6 }
    fit(s, 1, t)
    assert.equal(s.offsets.tools[0].length, 141.6)
    assert.equal(toolError(t), '')
    assert.throws(() => fit(s, 1, { ...t, diameter: 20 }))
    assert.throws(() => fit(s, 1, { ...t, length: 110 }))
    assert.equal(TOOLS[0].length, 141.6)
  } finally {
    TOOLS[0] = old
  }
})
test('Jaw liners and different parallels move stock independently of offsets', () => {
  const b = { ...DEFAULT_BLANK, shift: 14, liner: 4, parallel: 35 },
    s = panel(),
    old = s.offsets.work[0]
  assert.ok(s.toggleVise())
  assert.ok(s.replaceStock(b))
  assert.deepEqual(stockOrigin(b), point(old.x + 14, old.y - 4, old.z - 4))
  assert.equal(s.stock.top, 140)
  assert.ok(s.stock.sweep(point(0, 0, -24), point(0, 70, -24), 1, true))
})
for (const kind of ['Pocket', 'Hole row', 'Bolt circle'])
  test('Template runs in both units · ' + kind, () => {
    for (const inch of [false, true]) {
      const s = panel()
      s.setInch(inch)
      const code = generate(s, kind, kind === 'Pocket' ? 1 : 2, 60, 32, 4, 420, 3500, 6)
      assert.ok(s.start(code))
      finish(s)
      assert.equal(s.status, 'complete', s.message)
      assert.ok(s.stock.removed > 100)
    }
  })
