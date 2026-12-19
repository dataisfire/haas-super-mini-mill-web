import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Pendant } from '../src/panel/pendant'
import { CHAMBER, stepChip } from '../src/scene/debrisPhysics'
function panel(text = 'G91 G00 X100.\nM30') {
  return new Pendant([{ name: 'test.nc', text }])
}
test('All rapid keys select the actual override, highlight the choice and change elapsed travel time', () => {
  const times = []
  for (const rate of [5, 25, 50, 100]) {
    const s = panel()
    s.press(rate + '% RAPID')
    assert.equal(s.rapidOverride, rate)
    for (const key of [5, 25, 50, 100]) assert.equal(s.keyActive(key + '% RAPID'), rate === key)
    s.cycle()
    while (s.running) s.tick(0.01)
    assert.equal(s.alarm, '')
    assert.ok(Math.abs(s.work.x - 100) < 1e-6)
    times.push(s.lastTime)
  }
  for (let i = 0; i < 3; i++) assert.ok(Math.abs(times[i] / times[3] - [20, 4, 2][i]) < 0.01)
})
test('Spindle commands, override, physical ramp, reverse and stop retain distinct correct values', () => {
  const s = panel()
  s.setMode('MDI')
  s.type('S6000')
  s.press('FWD')
  s.tick(1)
  assert.equal(s.modal.rpm, 6000)
  assert.equal(s.rpm, 6000)
  assert.equal(s.actualRpm, 6000)
  s.press('+10% SPINDLE')
  s.tick(0.2)
  assert.equal(s.rpm, 6600)
  assert.equal(s.actualRpm, 6600)
  s.press('REV')
  s.tick(3)
  assert.equal(s.actualRpm, -6600)
  s.press('STOP')
  s.tick(2)
  assert.equal(s.actualRpm, 0)
  assert.equal(s.modal.rpm, 6000)
  s.press('100% SPINDLE')
  assert.equal(s.spindleOverride, 100)
})
test('A mid-rapid override change preserves the destination and an override lock preserves the selected rate', () => {
  const s = panel()
  s.press('25% RAPID')
  s.cycle()
  s.tick(0.02)
  const pos = s.machine.x
  s.press('100% RAPID')
  s.tick(0.02)
  assert.ok(s.machine.x > pos)
  while (s.running) s.tick(0.1)
  s.setSetting(21, 'ON')
  s.press('5% RAPID')
  assert.equal(s.rapidOverride, 100)
  assert.equal(s.work.x, 100)
})
test('Chip wall impacts use the first crossing and bounce toward the chamber', () => {
  const p = { x: CHAMBER.right - 1, y: 1100, z: 0, vx: 2000, vy: 0, vz: 0 }
  const hit = stepChip(p, 0.008)!
  assert.equal(hit.x, CHAMBER.right)
  assert.deepEqual(hit.normal, [-1, 0, 0])
  assert.ok(p.x < CHAMBER.right && p.vx < 0)
  assert.ok(hit.y <= 1100 && hit.y > 1099)
  const free = { x: 0, y: 1100, z: 0, vx: 10, vy: 0, vz: 10 }
  assert.equal(stepChip(free, 0.008), undefined)
})
