import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Group } from 'three'
import { Controller } from '../src/cnc/controller'
import { pump, rivulets, slotFlow } from '../src/scene/drainage'
import { GLASS } from '../src/scene/accessGeometry'
import { SMM } from '../src/cnc/machine'

test('Delivery builds and decays gradually, while the door and E-stop cut off immediately', () => {
  const s = new Controller()
  s.modal.coolant = true
  let level = pump(0, s, 0.1)
  assert.ok(level > 0 && level < 1)
  for (let i = 0; i < 5; i++) level = pump(level, s, 0.1)
  assert.equal(level, 1)
  s.modal.coolant = false
  level = pump(level, s, 0.1)
  assert.ok(level > 0 && level < 1)
  assert.equal(pump(pump(level, s, 0.1), s, 0.1), 0)
  s.modal.coolant = true
  s.doorOpen = true
  assert.equal(pump(1, s, 0.001), 0)
  s.doorOpen = false
  s.emergency = true
  assert.equal(pump(1, s, 0.001), 0)
})
test('Window beads merge, descend and run off the glass', () => {
  const r = rivulets()
  r.hit(GLASS.x + GLASS.width, GLASS.y, 1)
  assert.equal(r.beads.length, 0)
  r.hit(GLASS.x, GLASS.y, 1)
  r.hit(GLASS.x + 2, GLASS.y + 3, 1)
  assert.equal(r.beads.length, 1)
  r.advance(0.1)
  assert.ok(r.beads[0].y < GLASS.y)
  for (let i = 0; i < 300; i++) r.advance(0.1)
  assert.equal(r.beads.length, 0)
})
test('Slot flow advances along the rail, stays behind the caps, drains and clears', () => {
  const slide = new Group(),
    water = slotFlow(slide)
  water.update(0.01, 0)
  water.collect(SMM.table.railLength / 2 + 1, -110, 1)
  assert.ok(water.levels.every((v) => !v))
  water.collect(SMM.table.railLength / 2 - 1, -110, 1)
  assert.ok(water.update(0.1, 0))
  const row = water.levels.length / 3
  assert.ok(water.levels[row - 2] > 0)
  assert.ok(water.levels.slice(row).every((v) => !v))
  for (let i = 0; i < 800; i++) water.update(0.1, 0)
  assert.equal(slide.children[0].visible, false)
  water.collect(0, 0, 1)
  water.update(0.05, 1)
  assert.ok(water.levels.every((v) => !v))
})
