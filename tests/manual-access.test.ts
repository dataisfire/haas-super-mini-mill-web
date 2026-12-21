import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Controller } from '../src/cnc/controller'
import { WINDOW_SIDES } from '../src/cnc/machine'
import { FRONT, SIDE, GLASS, windowLift, doorTravel } from '../src/scene/accessGeometry'
import { stepChip, washMark, CHAMBER } from '../src/scene/debrisPhysics'
import { jetImpacts } from '../src/scene/flow'

const program = 'O7711\nS2800 M03\nM08\nG04 P5.\nM09\nM05\nM30'
test('Both window lifts hold a live cycle and restore outputs once all three access panels latch', () => {
  const s = new Controller()
  assert.ok(s.start(program))
  for (let i = 0; i < 40 && !s.modal.coolant; i++) s.tick(0.1)
  assert.equal(s.modal.spindle, 1)
  assert.equal(jetImpacts(s).length, 5)
  s.auger = 1
  s.toggleWindow('right')
  assert.equal(s.status, 'hold')
  assert.equal(s.modal.spindle, 0)
  assert.equal(s.modal.coolant, false)
  assert.equal(s.auger, 0)
  assert.equal(jetImpacts(s).length, 0)
  s.tick(0.3)
  assert.ok(s.windows.right.lift > 0 && s.windows.right.lift < 1)
  s.toggleWindow('left')
  s.toggleDoor()
  s.tick(1)
  assert.equal(s.windows.left.lift, 1)
  assert.equal(s.windows.right.lift, 1)
  s.toggleWindow('right')
  s.toggleDoor()
  s.tick(1)
  assert.equal(s.door, 0)
  assert.equal(s.windows.right.lift, 0)
  assert.equal(s.windows.left.lift, 1)
  assert.equal(s.start(program), false)
  s.toggleWindow('left')
  s.tick(0.1)
  assert.equal(s.start(program), false)
  s.tick(1)
  assert.ok(s.start(program))
  assert.equal(s.modal.spindle, 1)
  assert.equal(jetImpacts(s).length, 5)
  for (let i = 0; i < 120 && s.running; i++) s.tick(0.1)
  assert.equal(s.status, 'complete')
  assert.equal(s.modal.coolant, false)
})
test('Quick direction reversal and shut travel block manual operation until fully closed', () => {
  for (const side of WINDOW_SIDES) {
    const s = new Controller()
    s.toggleWindow(side)
    s.tick(0.25)
    const peak = s.windows[side].lift
    s.toggleWindow(side)
    s.tick(0.1)
    assert.ok(s.windows[side].lift < peak && s.windows[side].lift > 0)
    assert.equal(s.manualSpindle(1), false)
    s.toggleCoolant()
    assert.equal(s.modal.coolant, false)
    s.mode = 'JOG'
    const before = { ...s.machine }
    s.selectAxis('x', 1)
    assert.deepEqual(s.machine, before)
    s.tick(1)
    assert.ok(!s.accessOpen)
    assert.ok(s.manualSpindle(1))
    s.toggleWindow(side)
    assert.equal(s.modal.spindle, 0)
  }
})
test('Chip marks follow each sash and an open side has no hidden collision plane', () => {
  for (const side of WINDOW_SIDES) {
    const s = new Controller()
    const { center, sign } = SIDE[side]
    const chip = (y: number, z: number = center) => ({
      x: SIDE[side].face - sign * 8,
      y,
      z,
      vx: sign * 2800,
      vy: 0,
      vz: 0,
    })
    const hit = stepChip(chip(1100), 0.02, 0, s.windows)!
    assert.equal(hit.windowSide, side)
    assert.equal(hit.x, CHAMBER[side])
    assert.equal(hit.liftOffset, 0)
    s.toggleWindow(side)
    s.tick(0.4)
    const partial = stepChip(chip(1320), 0.02, 0, s.windows)!
    assert.equal(partial.liftOffset, windowLift(s.windows[side].lift))
    assert.equal(stepChip(chip(800), 0.02, 0, s.windows), undefined)
    s.tick(1)
    assert.equal(stepChip(chip(1100), 0.02, 0, s.windows), undefined)
    assert.equal(stepChip(chip(1450), 0.02, 0, s.windows)?.windowSide, side)
    for (const [y, z] of [
      [1100, 380],
      [710, 0],
      [1600, 0],
    ]) {
      const wall = stepChip(chip(y, z), 0.02, 0, s.windows)!
      assert.equal(wall.surface, 'side')
      assert.equal(wall.windowSide, undefined)
    }
    assert.ok(washMark(partial, 9.1, 0, 0.4))
  }
})
test('A sliding front distinguishes the cover, glass and fixed face throughout travel', () => {
  const chip = (x: number, y = 1200) => ({ x, y, z: FRONT.back - 8, vx: 0, vy: 0, vz: 3400 })
  for (const fraction of [0, 0.2, 0.5, 0.8, 1]) {
    const dx = doorTravel(fraction)
    const exposed = FRONT.right - dx
    const glass = stepChip(chip(GLASS.x - dx), 0.03, fraction)!
    assert.equal(glass.surface, 'door')
    assert.equal(glass.z, GLASS.z)
    assert.equal(glass.doorOffset, dx)
    assert.equal(stepChip(chip(exposed - 18), 0.03, fraction)?.z, FRONT.back)
    if (fraction) assert.equal(stepChip(chip(exposed + 5), 0.03, fraction), undefined)
    assert.equal(stepChip(chip(FRONT.right + 3), 0.03, fraction)?.surface, 'front')
  }
})
