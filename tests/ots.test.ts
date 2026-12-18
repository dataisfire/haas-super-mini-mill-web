import assert from 'node:assert/strict'
import { test } from 'node:test'
import * as T from 'three'
import { Controller } from '../src/cnc/controller'
import { snapshot, restoreJob } from '../src/cnc/jobs'
import { Pendant } from '../src/panel/pendant'
import { point, PROBE, TABLE_CENTER } from '../src/cnc/machine'
import { toolSetter } from '../src/scene/toolSetter'
import { setterLimit } from '../src/cnc/ots'
import { nominal } from '../src/cnc/twin'
import { setupCollision } from '../src/cnc/stock'

function near(a: number, b: number, tolerance = 1e-5) {
  assert.ok(Math.abs(a - b) < tolerance, a + ' vs ' + b)
}
test('Half-AA setter disc, housing and status window follow the drawing and calibrated contacts', () => {
  const parent = new T.Group(),
    s = new Controller()
  const update = toolSetter(parent)
  update(s, 0)
  const disc = parent.getObjectByName('OTS · disc') as T.Mesh
  const base = new T.Box3().setFromObject(parent)
  near(base.max.x - base.min.x, 118.55, 0.002)
  near(base.max.y, 101.75)
  near(base.max.z - base.min.z, 62.5)
  const pos = () => {
    parent.updateMatrixWorld(true)
    return new T.Box3().setFromObject(disc)
  }
  near(pos().getCenter(new T.Vector3()).x, 152)
  near(pos().getCenter(new T.Vector3()).z, -110)
  near(pos().getSize(new T.Vector3()).y, 8)
  near(pos().getSize(new T.Vector3()).x, 12.7)
  const lens: T.MeshStandardMaterial[] = []
  parent.traverse((child) => {
    if (child instanceof T.Mesh && child.material.emissiveIntensity === 2.4) lens.push(child.material)
  })
  assert.equal(lens.length, 1)
  assert.equal(lens[0].emissive.getHex(), 0)
  s.applyTwin({ ...nominal, setterX: 136, setterY: 109.9, setterZ: 102.4 })
  assert.ok(s.measureTool())
  update(s, 10)
  near(pos().getCenter(new T.Vector3()).x, 136)
  near(pos().getCenter(new T.Vector3()).z, -109.9)
  near(pos().max.y, 102.4)
  assert.equal(lens[0].emissive.getHex(), 0x00ff48)
  update(s, 500)
  assert.equal(lens[0].emissive.getHex(), 0)
  for (let i = 0; i < 2000 && s.stylusTravel < 0.099999; i++) s.tick(0.01)
  update(s, 600)
  near(pos().max.y, 102.3)
  assert.equal(lens[0].emissive.getHex(), 0xff1604)
  s.tick(50)
  update(s, 700)
  near(pos().max.y, 102.4)
  assert.equal(lens[0].emissive.getHex(), 0)
})
test('A rotating end mill makes a fast and slow touch on each side of the disc', () => {
  const s = new Controller()
  assert.ok(s.measureTool('diameter'))
  const strokes = s.plan!.blocks.filter((b) =>
    b.segments.some((t) => t.kind === 'feed' && t.from.y !== t.to.y),
  )
  const contacts = strokes.filter((b) => b.modal.feed !== 150)
  assert.equal(contacts.length, 4)
  contacts.forEach((b, i) => {
    near(b.modal.feed, [128, 4][i % 2])
    assert.equal(b.modal.rpm, 800)
    assert.equal(b.modal.spindle, -1)
  })
  const p = new T.Group(),
    update = toolSetter(p)
  const disc = p.getObjectByName('OTS · disc') as T.Mesh
  let count = 0,
    active = false
  while (s.running) {
    s.tick(0.04)
    if (!active && s.probeTriggered) {
      count++
      update(s)
      p.updateMatrixWorld(true)
      const a = new T.Box3().setFromObject(disc).getCenter(new T.Vector3())
      near(-a.z, 110 + s.stylusSide)
      near(Math.abs(s.machine.y - TABLE_CENTER.y + a.z), PROBE.radius + 6)
    }
    active = s.probeTriggered
  }
  assert.equal(count, 4)
  assert.equal(s.offsets.tools[0].diameter, 12)
})
test('The disc rejects a vertical plunge but leaves diagonal clearance around its circular rim', () => {
  const s = new Controller()
  const test = (dx: number, dy: number) =>
    setterLimit(point(152 + dx, 110 + dy, 110), point(152 + dx, 110 + dy, 95), 6, TABLE_CENTER, nominal)
  near(test(0, 0), (110 - PROBE.height) / 15)
  assert.equal(test(-10, -10), 1)
  assert.ok(test(-8, -8) < 1)
  const machine = point(TABLE_CENTER.x + 152, TABLE_CENTER.y + 110, TABLE_CENTER.z + 200)
  assert.match(setupCollision(machine, 1, s.stock.blank), /OTS/)
  assert.equal(
    setupCollision(machine, 1, s.stock.blank, s.stock.blank, undefined, { ...nominal, setterX: 130 }),
    '',
  )
})
test('Earlier saved setups retain the same length correction after the datum update', () => {
  const s = new Pendant([{ name: 'test', text: 'M30' }])
  const legacy = structuredClone(snapshot(s))
  Reflect.deleteProperty(legacy, 'twin')
  legacy.probeHeight = 93
  restoreJob(s, legacy)
  assert.equal(s.stock.twin.setterZ, 101.75)
  assert.equal(s.probeHeight, 101.75)
  assert.ok(s.measureTool('length'))
  s.tick(60)
  assert.equal(s.offsets.tools[0].length, 100)
  const profile = structuredClone(snapshot(s))
  profile.twin.setterZ = 94.5
  profile.probeHeight = 94.47
  restoreJob(s, profile)
  near(s.stock.twin.setterZ, 103.25)
  near(s.probeHeight, 103.22)
  restoreJob(s, structuredClone(snapshot(s)))
  near(s.probeHeight, 103.22)
})
