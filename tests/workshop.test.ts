import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { Controller } from '../src/cnc/controller'
import { point, TOOLS } from '../src/cnc/machine'
import { planProgram } from '../src/cnc/planner'
import { review, inspect } from '../src/cnc/review'
import { simulateVolume } from '../src/cnc/volume'
import { compare } from '../src/cnc/reference'

function finish(s: Controller) {
  for (let i = 0; i < 4000 && s.running; i++) s.tick(0.02)
  assert.equal(s.running, false)
}
test('Macro arithmetic, IF GOTO and original line numbers', () => {
  const s = new Controller()
  const p = planProgram('#1=0\nN10 #1=#1+1\nG90 G00 X[#1*2+1]\nIF [#1 LT 3] GOTO10\nM30', s)
  assert.equal(p.blocks.filter((b) => b.line === 2).length, 3)
  assert.equal(p.end.x, s.machine.x + 7)
  for (const bad of ['#1=2/0', 'G00 X#12', 'GOTO42', 'N5 GOTO5', '#5021=1'])
    assert.throws(() => planProgram(bad, s))
})
test('Review copies stock and predicts example removal without mutating controller', () => {
  const s = new Controller(),
    r = review(readFileSync('examples/O01001.nc', 'utf8'), s, s.stock)
  assert.equal(r.alarm, '')
  assert.ok(Math.abs(r.summary.removedCM3 - 27.26) < 0.01)
  assert.ok(r.summary.peakKW > 0)
  assert.equal(s.stock.removed, 0)
  assert.ok(inspect(r.stock, 0, 0, -1).width! > 95)
  const crash = review('G00 Z-2.', s, s.stock)
  assert.match(crash.alarm, /Stock contact/)
  assert.equal(crash.trace.at(-1)?.line, 1)
})
test('Volumetric cutter retains a roof above a side cut', () => {
  const s = new Controller()
  const path = [-90, 0].map((x) => ({
    x,
    y: 0,
    z: -7,
    line: 1,
    time: 0,
    kind: 'feed',
    cutting: true,
    tool: 1,
  }))
  const v = simulateVolume(s.stock, path, 1)
  assert.deepEqual(v.column(80, 108), [-32, -7, -4, 0])
  assert.deepEqual(v.column(80, 100), [-32, -7])
})
test('Upper envelope inspection uses highest overlapping triangle', () => {
  const s = new Controller()
  const r = compare(
    s.stock,
    new Float32Array([-1, -1, -2, 1, -1, -2, 0, 1, -2, -1, -1, -1, 1, -1, -1, 0, 1, -1]),
  )
  assert.ok(r.samples > 10)
  assert.equal(r.excess, 1)
  assert.equal(r.gouge, 0)
})
test('Additional vise and soft jaws obstruct previously clear motions', () => {
  const { stock } = new Controller()
  for (const [k, p] of [
    ['softJaws', point(0, 59, -22)],
    ['secondVise', point(-200, 56, -29)],
  ] as const) {
    const start = { ...p, z: 1 }
    assert.equal(stock.sweep(start, p, 1, false), undefined)
    stock[k] = true
    assert.match(stock.sweep(start, p, 1, false)!.reason, /vise/)
  }
})
test('Diameter, calibrated height, reference tool check and surface probe in both units', () => {
  for (const inch of [false, true]) {
    const s = new Controller()
    s.setInch(inch)
    s.offsets.tools[0].diameter = 8
    s.offsets.work[0].z = -222
    for (const m of ['diameter', 'calibrate', 'surface', 'check'] as const) {
      assert.ok(s.measureTool(m), s.message)
      finish(s)
      assert.equal(s.alarm, '')
      assert.equal(s.machine.z, 0)
      assert.equal(s.rpm, 0)
    }
    assert.equal(s.offsets.tools[0].diameter, TOOLS[0].diameter)
    assert.equal(s.offsets.work[0].z, s.stock.origin.z)
    s.offsets.tools[0].wear = -2
    assert.ok(s.measureTool('check'))
    finish(s)
    assert.match(s.alarm, /outside tolerance/)
  }
})
test('Cancel diameter and surface cycles before offset commit', () => {
  for (const m of ['diameter', 'surface'] as const) {
    const s = new Controller(),
      offsets = JSON.stringify(s.offsets)
    assert.ok(s.measureTool(m))
    for (let i = 0; i < 4000 && s.segment?.kind !== 'dwell'; i++) s.tick(0.01)
    assert.ok(s.triggered)
    s.reset()
    assert.equal(s.rpm, 0)
    assert.equal(JSON.stringify(s.offsets), offsets)
  }
})
test('Eased rapids ramp from rest and maintain programmed destination', () => {
  const s = new Controller()
  s.smoothRapid = true
  assert.ok(s.start('G91 G00 X10.'))
  const d = s.plan!.seconds * 1.5,
    x = s.machine.x
  s.tick(d / 4)
  assert.ok(s.machine.x > x && s.machine.x < x + 2.5)
  finish(s)
  assert.equal(s.machine.x, x + 10)
})
test('M97 repeats in the caller and G73 uses short chip breaks', () => {
  const s = new Controller()
  const p = planProgram('G91\nM97 P110 L3\nM30\nN110 G00 X2.\nM99', s)
  assert.equal(p.end.x, s.machine.x + 6)
  assert.throws(() => planProgram('M97 P100\nM30\nN100 G00 X1.', s), /M99/)
  const peck = planProgram('G73 X0. Z-5. R2. Q2. F100.\nG80', s)
  const lines = peck.blocks[0].segments.filter((x) => x.kind === 'feed')
  assert.equal(lines.length, 4)
  assert.equal(lines[1].from.z - lines[0].to.z, 0.5)
})
test('Collision history retains contact after RESET without moving the machine', () => {
  const s = new Controller()
  assert.ok(s.start('G00 Z-5.'))
  finish(s)
  assert.match(s.alarm, /Stock contact/)
  const frames = s.lastCrash!.frames
  assert.equal(frames[0].kind, 'start')
  assert.equal(frames.at(-1)?.kind, 'contact')
  const position = { ...s.machine }
  s.reset()
  assert.deepEqual(s.machine, position)
  assert.equal(s.lastCrash!.frames, frames)
})
