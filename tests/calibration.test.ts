import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Controller } from '../src/cnc/controller'
import { planProgram } from '../src/cnc/planner'
import { point, ORIGIN, DEFAULT_BLANK } from '../src/cnc/machine'
import { nominal, tableProbe } from '../src/cnc/twin'
import { verify } from '../src/cnc/verify'
import { readFileSync } from 'node:fs'
const near = (a: number, b: number, delta = 1e-4) => assert.ok(Math.abs(a - b) < delta, a + ' vs ' + b)
function finish(s: Controller) {
  for (let i = 0; i < 1000 && s.running; i++) s.tick(0.3)
  assert.equal(s.alarm, '')
  assert.ok(!s.active)
}
test('A rectangular pocket in O01001 accepts a 6 mm ball without crossing its 5 mm floor', () => {
  const s = new Controller()
  s.start(readFileSync('examples/O01001.nc', 'utf8'))
  finish(s)
  const vol = s.stock.removed
  const saved = structuredClone(s.offsets.work)
  s.offsets.work[2] = point()
  assert.ok(s.measureTool('rectPocket', 1, -1, { wcs: 56 }), s.message)
  finish(s)
  near(s.offsets.work[2].x, ORIGIN.x, 0.15)
  near(s.offsets.work[2].y, ORIGIN.y, 0.15)
  assert.equal(s.offsets.work[2].z, 0)
  assert.deepEqual(s.offsets.work[0], saved[0])
  assert.equal(s.stock.removed, vol)
  assert.equal(s.probeLog[0].contacts.length, 4)
  assert.match(s.probeResult, /G56 .*Span .* × /)
  assert.equal(s.measureTool('rectPocket', 1, 1, { depth: 3 }), false)
})
test('Work measurement can leave all registers alone or set a single selected web axis', () => {
  const s = new Controller()
  s.offsets.work[4] = point()
  const saved = structuredClone(s.offsets)
  assert.ok(s.measureTool('rectBoss', 0, 0, { wcs: 0 }))
  finish(s)
  assert.deepEqual(s.offsets, saved)
  assert.ok(s.measureTool('webX', 0, 0, { wcs: 58 }))
  finish(s)
  near(s.offsets.work[4].x, ORIGIN.x)
  assert.equal(s.offsets.work[4].y, 0)
  assert.equal(s.measureTool('channelY', 0, 0), false)
  assert.equal(s.measureTool('edgeX', 0, 0, { wcs: 60 }), false)
})
test('Alignment measures two real contacts and rotates work, arc and incremental moves while G53 stays in machine axes', () => {
  const s = new Controller(),
    p = s.stock
  for (let j = 0; j < p.rows; j++)
    for (let i = 0; i < p.cols; i++) {
      const x = i * p.pitchX - p.halfX,
        y = j * p.pitchY - p.halfY
      if (y < -38 + 0.05 * x) p.heights[j * p.cols + i] = -12
    }
  assert.ok(s.measureTool('align', 0, 0, { wcs: 55, span: 60, align: true }), s.message)
  finish(s)
  near(s.offsets.angles![1], (Math.atan(0.05) * 180) / Math.PI, 0.02)
  near(s.offsets.work[1].y, p.origin.y - 38, 0.15)
  s.offsets.angles![1] = 5
  const rad = (5 * Math.PI) / 180,
    o = s.offsets.work[1]
  const plan = planProgram('G55 G90 G00 X10. Y0.\nG03 X0. Y10. I-10. J0. F600.\nG91 G01 X2.', s)
  near(plan.end.x, o.x - 10 * Math.sin(rad) + 2 * Math.cos(rad))
  near(plan.end.y, o.y + 10 * Math.cos(rad) + 2 * Math.sin(rad))
  near(plan.blocks[1].arc!.center.x, o.x)
  near(planProgram('G55 G53 G00 X-100.', s).end.x, -100)
})
test('Aborting a two-point alignment before return retains previous angles and offsets', () => {
  const s = new Controller()
  s.offsets.angles![0] = 1
  const saved = structuredClone(s.offsets)
  assert.ok(s.measureTool('align', 0, 0, { wcs: 54, span: 60, align: true }))
  for (let i = 0; i < 1000 && !s.probeTriggered; i++) s.tick(0.02)
  assert.ok(s.probeTriggered)
  s.reset()
  assert.deepEqual(s.offsets, saved)
  assert.deepEqual(s.probeLog, [])
})
test('Calibrated geometry follows stock changes and preflight. Spindle ramps, tool change and rapid timing use profile values', async () => {
  const s = new Controller()
  const rapid = planProgram('G91 G00 X100.', s).seconds
  const t = {
    ...nominal,
    ball: 4.5,
    sensorLength: 153,
    setterX: 140,
    setterZ: 103.3,
    spin: 3000,
    ramp: 180,
    exchange: 4.2,
  }
  s.applyTwin(t)
  near(tableProbe(s.stock.twin).baseX, 184.4)
  assert.ok(planProgram('G91 G00 X100.', s).seconds > rapid)
  s.manualSpindle(1, 8000)
  s.tick(0.1)
  near(s.actualRpm, 300)
  s.reset()
  s.toggleVise()
  s.replaceStock(DEFAULT_BLANK)
  assert.deepEqual(s.stock.twin, t)
  assert.ok(s.measureTool('length'))
  finish(s)
  near(s.offsets.tools[0].length, 100)
  assert.ok(s.measureTool('diameter'))
  finish(s)
  near(s.offsets.tools[0].diameter, 12)
  assert.ok(s.measureTool('corner'))
  finish(s)
  near(s.offsets.work[0].x, ORIGIN.x - 80)
  assert.ok(s.measureTool('surface'))
  finish(s)
  near(s.offsets.work[0].z, ORIGIN.z)
  const check = await verify(s, 'T2 M06\nM30', 'profile')
  near(check.report!.phase.atc, 4.2)
  assert.throws(() => s.applyTwin({ ...t, ball: 0 }))
  assert.deepEqual(s.stock.twin, t)
})
