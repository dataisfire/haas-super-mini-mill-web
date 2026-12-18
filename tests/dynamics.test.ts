import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFileSync } from 'node:fs'
import { Controller } from '../src/cnc/controller'
import { TOOLS, projection, DEFAULT_BLANK } from '../src/cnc/machine'
import { torqueAt, estimateCut } from '../src/cnc/dynamics'
import { fit } from '../src/cnc/jobs'
import { Pendant } from '../src/panel/pendant'
import { Stock } from '../src/cnc/stock'
const near = (a: number, b: number, t = 1e-6) => assert.ok(Math.abs(a - b) < t, a + ' vs ' + b)
const demo = readFileSync('examples/O01001.nc', 'utf8')
test('Interpolated load uses the Super Mini Mill chart at 200 percent', () => {
  near(torqueAt(4750), 28.82)
  near(torqueAt(10000), 14.09, 0.03)
  const kw = (torqueAt(6000) * Math.PI * 6000) / 30000
  const c = estimateCut('steel', TOOLS[0], 6000, 0.1, (1e6 * kw) / 2920)
  near(c.kw, kw)
  near(c.load, 200)
  near(c.force, (2000 * c.torque) / 12)
})
test('Equal chip flow gives more load in steel, and deflection scales with stickout cubed', () => {
  const t = TOOLS[0],
    long = { ...t, length: 2 * t.length - projection(t) }
  const short = estimateCut('steel', t, 4500, 0.05, 300)
  assert.ok(short.load > estimateCut('aluminum', t, 4500, 0.05, 300).load)
  near(estimateCut('steel', long, 4500, 0.05, 300).deflection, 8 * short.deflection)
  near(estimateCut('steel', long, 4500, 0.05, 0).deflection, 0)
})
test('Cycle reporting conserves time and volume, with similar load between frame rates', () => {
  const result = [0.016, 0.25, 100].map((dt) => {
    const s = new Controller()
    assert.ok(s.start(demo))
    while (s.running) s.tick(dt)
    const r = s.dynamics.report!
    assert.equal(r.state, 'Complete')
    near(
      s.lastTime,
      Object.values(r.phase).reduce((a, b) => a + b),
    )
    near(r.volume, s.stock.removed)
    near(
      r.tools.reduce((a, b) => a + b.volume, 0),
      s.stock.removed,
    )
    assert.equal(r.changes, 1)
    assert.ok(r.trace.length > 10 && r.trace.length <= 1200 && r.peak.load > 10)
    assert.ok(s.dynamics.rack[0].used > 0)
    return r
  })
  for (const r of result) {
    near(r.peak.load, result[0].peak.load, 1)
    near(r.volume, result[0].volume, 0.01)
  }
})
test('A worn cutter is shorter and smaller than its programmed H and D, OTS reads the physical dimensions', () => {
  const s = new Controller()
  s.dynamics.rack[0].used = 0.8
  near(s.cutter!.length, 99.96)
  near(s.cutter!.diameter, 11.936)
  near(s.offsets.tools[0].length, 100)
  assert.ok(s.measureTool('length'))
  s.tick(60)
  near(s.offsets.tools[0].length, 99.96)
  assert.ok(s.measureTool('diameter'))
  s.tick(60)
  near(s.offsets.tools[0].diameter, 11.936)
})
test('A sustained excessive load breaks the edge, RESET preserves damage, OTS confirms, replacement repairs', () => {
  const s = new Pendant([{ name: 'test', text: 'M30' }])
  s.stock = new Stock({ ...DEFAULT_BLANK, material: 'steel' })
  s.start('G90 G00 Z2.\nS500 M03\nG01 Z-18. F1800.\nG01 X50.\nM30')
  s.tick(5)
  assert.match(s.alarm, /failure/)
  assert.equal(s.dynamics.report?.state, 'Alarm')
  assert.ok(s.dynamics.rack[0].broken > 0)
  s.reset()
  assert.ok(s.measureTool('check'))
  s.tick(60)
  assert.match(s.alarm, /broken tool/)
  near(s.offsets.tools[0].length, 100)
  s.reset()
  const original = TOOLS[0]
  try {
    fit(s, 1, original)
    near(s.cutter!.length, 100)
    assert.equal(s.dynamics.rack[0].used, 0)
  } finally {
    TOOLS[0] = original
  }
})
test('Idle, Graphics and air cuts do not consume edge life', () => {
  const s = new Controller()
  s.start(demo, true)
  s.tick(100)
  assert.equal(s.dynamics.report, undefined)
  s.start('S5000 M03\nG91 G01 X50. F250.\nM30')
  s.tick(60)
  assert.equal(s.dynamics.rack[0].used, 0)
  assert.equal(s.dynamics.report!.peak.load, 0)
})
