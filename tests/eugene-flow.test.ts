import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Group, InstancedMesh } from 'three'
import { Controller } from '../src/cnc/controller'
import { TABLE_CENTER, point, PROBE, SMM } from '../src/cnc/machine'
import { jetImpacts, releasePlane, surfaceAt, windowWetness } from '../src/scene/flow'
import { CHAMBER, GLASS, chipLaunch, doorTravel, stepChip, washMark } from '../src/scene/debrisPhysics'
import { enclosureDebris } from '../src/scene/enclosureDebris'

test('All five jets terminate on real stock, move with the table, and stop at M09', () => {
  const s = new Controller()
  assert.equal(jetImpacts(s).length, 0)
  s.modal.coolant = true
  const hits = jetImpacts(s)
  assert.equal(hits.length, 5)
  for (const h of hits) {
    assert.ok(h.onStock)
    assert.ok(Math.abs(releasePlane(s) + h.y - s.stock.top) < 0.15)
  }
  s.machine.x = -22
  const away = jetImpacts(s)
  assert.ok(away.every((h) => !h.onStock))
  for (const h of away) assert.ok(releasePlane(s) + h.y < 1)
  s.machine.x = TABLE_CENTER.x + PROBE.x
  s.machine.y = TABLE_CENTER.y + PROBE.y
  assert.equal(surfaceAt(s, s.physical.x, -s.physical.y), s.stock.twin.setterZ)
  s.modal.coolant = false
  assert.deepEqual(jetImpacts(s), [])
  assert.equal(s.stock.removed, 0)
})
test('A drained pocket, a jaw and the slot support spray at distinct heights', () => {
  const s = new Controller(),
    stock = s.stock
  stock.sweep(point(0, 0, 3), point(0, 0, -5), 1, true)
  const remaining = stock.removed
  assert.equal(surfaceAt(s, 0, 0), stock.top - 5)
  assert.equal(surfaceAt(s, 0, 60), 117.5)
  assert.equal(
    surfaceAt(s, 145, stock.origin.y - TABLE_CENTER.y),
    -SMM.table.undercutDepth - SMM.table.throat - SMM.table.relief,
  )
  assert.equal(stock.removed, remaining)
  let wet = 0
  for (let i = 0; i < 20; i++) wet = windowWetness(wet, true, 0.25)
  assert.equal(wet, 0.57)
  assert.equal(windowWetness(wet, false, 45), 0)
})
test('An open doorway has no invisible glass, a partially open pane takes its marks along', () => {
  const chip = () => ({ x: 0, y: 1100, z: GLASS.z - 5, vx: 0, vy: 0, vz: 3500 })
  assert.equal(stepChip(chip(), 0.03, 1), undefined)
  const hit = stepChip(chip(), 0.03, 0.37)!
  assert.equal(hit.surface, 'door')
  assert.equal(hit.doorOffset, doorTravel(0.37))
  assert.equal(hit.z, GLASS.z)
  assert.equal(stepChip({ ...chip(), x: 308 }, 0.03, 1)?.surface, 'front')
  const corner = stepChip({ ...chip(), x: CHAMBER.right - 30, z: CHAMBER.front - 5, vx: 2900 }, 0.03, 0)!
  assert.equal(corner.surface, 'front')
  assert.ok(!washMark(hit, 0, 0, 1))
  assert.ok(washMark(hit, 10, 0, 0.1))
})
test('Launch follows signed RPM, feed, chip load, material and flood assistance', () => {
  const a = chipLaunch(0, 0, 4800, 6, 0.01, 'steel', false)
  const b = chipLaunch(0, 0, -4800, 6, 0.1, 'steel', false)
  assert.equal(a.direction, -b.direction)
  assert.ok(b.size > a.size)
  assert.ok(chipLaunch(0, 0, 8000, 6, 0.01, 'steel', false).speed > a.speed)
  assert.ok(chipLaunch(0, 0, 4800, 6, 0.01, 'steel', true).speed > a.speed)
  assert.ok(chipLaunch(0, 0, 4800, 6, 0.01, 'brass', false).size < a.size)
  assert.equal(chipLaunch(0, 1, 4800, 6, 0.01, 'steel', false).direction, a.direction + 1)
})
test('Enclosure deposits stay bounded, persist when dry and clear without undoing the cut', () => {
  const s = new Controller(),
    scene = new Group(),
    part = new Group()
  part.position.y = SMM.tableHeight
  const update = enclosureDebris(scene, part)
  const [flakes, marks] = scene.children as InstancedMesh[]
  update(s, 0.01)
  for (let i = 0; i < 45; i++) {
    const x = i * 2 - 44
    s.stock.sweep(point(x, -22, 1), point(x, -22, -3), 1, true, false, false, undefined, 8200)
    update(s, 0.07)
    assert.ok(flakes.count <= 160 && marks.count <= 320)
  }
  for (let i = 0; i < 40; i++) update(s, 0.08)
  assert.equal(flakes.count, 0)
  assert.ok(marks.count > 0)
  const before = s.stock.removed,
    n = marks.count
  for (let i = 0; i < 400; i++) update(s, 0.1)
  assert.equal(marks.count, n)
  s.modal.coolant = true
  for (let i = 0; i < 300; i++) update(s, 0.1)
  assert.equal(marks.count, 0)
  s.cleanup++
  update(s, 0.05)
  assert.equal(s.stock.removed, before)
})
