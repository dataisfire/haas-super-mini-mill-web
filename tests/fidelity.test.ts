import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Controller } from '../src/cnc/controller'
import { point, PROBE, TOOLS } from '../src/cnc/machine'
import { firstContact } from '../src/cnc/contact'
import { planProgram } from '../src/cnc/planner'

function finish(s: Controller) {
  for (let i = 0; i < 4000 && s.running; i++) s.tick(0.05)
  assert.equal(s.running, false)
  assert.equal(s.alarm, '')
}
test('Swept contact misses the empty corner of a triangle and stops at its real edge', () => {
  const f = [point(0, 0, 5), point(10, 0, 5), point(0, 10, 5)]
  assert.equal(firstContact(point(9, 9, 0), point(8, 8, 0), 1, f), 1)
  assert.ok(Math.abs(firstContact(point(-5, 2, 0), point(5, 2, 0), 1, f) - 0.4) < 1e-6)
  assert.ok(Math.abs(firstContact(point(2, 2, 10), point(2, 2, 0), 1, f) - 0.5) < 1e-5)
})
test('Local calls repeat, return, retain source lines and reject invalid control flow', () => {
  const s = new Controller()
  const plan = planProgram('G91\nM97 P100 L3\nM30\nN100 G00 X2.\nM99', s)
  assert.equal(plan.end.x, s.machine.x + 6)
  assert.equal(plan.blocks.filter((b) => b.line === 3).length, 3)
  for (const text of [
    'M99',
    'M97 P1',
    'M97 P1\nM30\nN1 M97 P1',
    'M97 P1\nM30\nN1 G91',
    'M97 P1 L100\nM30\nN1 M99',
  ])
    assert.throws(() => planProgram(text, s))
})
test('Spindle accelerates, coasts and reverses through zero', () => {
  const s = new Controller()
  s.manualSpindle(1, 3000)
  s.tick(0.25)
  assert.equal(s.actualRpm, 1500)
  s.manualSpindle(-1, 3000)
  s.tick(0.25)
  assert.equal(s.actualRpm, 0)
  s.tick(0.5)
  assert.equal(s.actualRpm, -3000)
})
test('Reference, diameter and length checks use the mounted cutter', () => {
  const s = new Controller()
  s.probeHeight = 0
  assert.ok(s.measureTool('calibrate'))
  finish(s)
  assert.equal(s.probeHeight, PROBE.height)
  s.offsets.tools[0].diameter = 1
  assert.ok(s.measureTool('diameter'))
  finish(s)
  assert.equal(s.offsets.tools[0].diameter, TOOLS[0].diameter)
  assert.ok(s.measureTool('check'))
  finish(s)
  s.offsets.tools[0].wear = 0.2
  assert.ok(s.measureTool('check'))
  s.tick(100)
  assert.match(s.alarm, /tolerance/)
})
test('Surface cycle restores the cutter and pocket inventory before updating G54', () => {
  const s = new Controller(),
    pockets = s.pockets.slice()
  s.offsets.work[0].z = 1
  assert.equal(s.measureTool('surface', 1000, 0), false)
  assert.ok(s.measureTool('surface', 5, 5))
  finish(s)
  assert.equal(s.modal.tool, 1)
  assert.equal(s.workProbeMounted, false)
  assert.deepEqual(s.pockets, pockets)
  assert.ok(Math.abs(s.offsets.work[0].z - s.stock.origin.z) < 1e-6)
})
test('Interrupted work probing leaves offsets intact and inhibits rotation until exchange', () => {
  const s = new Controller()
  s.offsets.work[0].z = 1
  assert.ok(s.measureTool('surface'))
  for (let i = 0; i < 500 && !s.workProbeMounted; i++) s.tick(0.05)
  assert.ok(s.workProbeMounted)
  assert.ok(Math.abs(s.work.z - s.physical.z + s.offsets.work[0].z - s.stock.origin.z) < 1e-6)
  s.reset()
  assert.equal(s.offsets.work[0].z, 1)
  assert.equal(s.manualSpindle(1, 1000), false)
  assert.ok(s.changeTool(1))
  finish(s)
  assert.equal(s.workProbeMounted, false)
})
