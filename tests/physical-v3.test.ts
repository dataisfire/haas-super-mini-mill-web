import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { decodeMesh } from '../src/scene/cadMesh'
import { CAD_DATUM } from '../src/scene/machineCAD'
import {
  BufferGeometry,
  BufferAttribute,
  DoubleSide,
  Raycaster,
  Mesh,
  MeshBasicMaterial,
  Group,
  Vector3,
  Box3,
} from 'three'
import { SMM } from '../src/cnc/machine'
import { toolEvents } from '../src/cnc/realism'
import { exchangePose } from '../src/scene/smtc'
import { wayPosition, tableWays } from '../src/scene/ways'
import { drawbarAssembly } from '../src/scene/cartridge'
import { floodFittings, floodHardware } from '../src/scene/floodHardware'
import { outlets } from '../src/scene/flow'

test('Every telescoping shield keeps its ordering and a covered wiping edge at both limits', () => {
  for (const axis of ['x', 'y'] as const) {
    const length = axis === 'x' ? 64 : 81
    for (const sign of [-1, 1])
      for (let i = 0; i <= 1000; i++) {
        const offset = (i / 1000 - 0.5) * SMM.travel[axis]
        for (let j = 1; j <= (axis === 'x' ? 8 : 5); j++) {
          const pitch = sign * (wayPosition(axis, sign, offset, j) - wayPosition(axis, sign, offset, j - 1))
          assert.ok(pitch > 1 && length - pitch > 4)
        }
      }
  }
})

test('Arm parks fore/aft and holds both grooves until the spindle is locked', () => {
  assert.ok(Math.abs(Math.cos(exchangePose(0).yaw)) < 1e-8)
  for (let i = 0; i <= 10000; i++) {
    const f = i / 10000,
      p = exchangePose(f),
      r = toolEvents(f).release
    if (r > 0) assert.equal(p.latch, 1)
    if (p.carrying) assert.equal(r, 1)
    if (p.latch > 0) {
      assert.equal(p.tip, 0)
      assert.ok(Math.abs(p.yaw - exchangePose(0.39).yaw - p.turn) < 1e-10)
    }
    if (p.tip > 0) assert.equal(p.latch, 0)
  }
})

test('CT40 retaining balls clear the released stud and stay within the cutaway bore', () => {
  const parent = new Group(),
    update = drawbarAssembly(parent)
  for (const f of [0, 0.25, 0.5, 0.75, 1]) {
    update(f, Math.PI / 6, true)
    for (const ball of parent.children.slice(1, 7)) {
      const { x, z } = ball.position
      const radius = Math.hypot(x, z)
      assert.ok(radius + 2.25 < 12.5)
      assert.ok(radius - 2.25 > (f === 1 ? 7.5 : 5))
      if (!f) assert.ok(radius - 2.25 < 7.5)
    }
  }
  update(0, 0, false)
  assert.ok(parent.children.every((o) => !o.visible))
})

test('All five recessed outlet faces follow the imported normals and the feed stays above the ring bottom', () => {
  const g = new Group(),
    ring = floodHardware(g),
    fittings = floodFittings(g, ring)
  const bounds = new Box3().setFromObject(fittings)
  assert.ok(bounds.min.y > 23 && bounds.max.y < 140.2)
  const point = new Vector3()
  for (const tip of outlets) {
    const origin = new Vector3(...tip)
    let count = 0
    fittings.traverse((o) => {
      if (!('geometry' in o)) return
      const p = (o as import('three').Mesh).geometry.attributes.position
      for (let i = 0; i < p.count; i++) if (point.fromBufferAttribute(p, i).distanceTo(origin) < 3.1) count++
    })
    assert.ok(count > 100)
  }
})

test('Hose union meets the stepped underside of STEP 94 across the washer', () => {
  const cad = JSON.parse(gunzipSync(readFileSync('src/scene/cad/haas-smm-2024.json.gz')).toString())
  const { positions, indices } = decodeMesh(cad[94])
  const geo = new BufferGeometry()
  geo.setAttribute('position', new BufferAttribute(positions, 3))
  geo.setIndex(new BufferAttribute(indices, 1))
  const sheet = new Mesh(geo, new MeshBasicMaterial({ side: DoubleSide }))
  sheet.position.set(0, -CAD_DATUM.gaugeY, -CAD_DATUM.spindleZ)
  sheet.updateMatrixWorld()
  const g = new Group(),
    fitting = floodFittings(g, floodHardware(g))
  fitting.updateMatrixWorld(true)
  for (let i = 0; i < 12; i++) {
    const a = (i * Math.PI) / 6
    const origin = new Vector3(83 + 10 * Math.cos(a), 140.2, -245 + 10 * Math.sin(a))
    const ray = new Raycaster(origin, new Vector3(0, -1, 0))
    const seat = ray.intersectObject(fitting)[0].point.y
    ray.ray.origin.y = 115
    ray.ray.direction.y = 1
    const surface = ray.intersectObject(sheet)[0].point.y
    assert.ok(Math.abs(seat - surface) < 0.05)
  }
})

test('The six cover batches move only with their own axis and retain every plate', () => {
  const fixed = new Group(),
    saddle = new Group()
  const update = tableWays(fixed, saddle)
  update(0, 0)
  for (const g of [fixed, saddle]) assert.equal(g.children.length, 3)
  const batches = [...fixed.children, ...saddle.children] as import('three').InstancedMesh[]
  assert.deepEqual(
    batches.map((b) => b.count),
    [12, 10, 10, 36, 32, 4],
  )
  const versions = () => batches.map((b) => b.instanceMatrix.version)
  update(0, 0)
  assert.deepEqual(versions(), [1, 1, 1, 1, 1, 1])
  update(203.2, 0)
  assert.deepEqual(versions(), [1, 1, 1, 2, 2, 2])
  update(203.2, -177.8)
  assert.deepEqual(versions(), [2, 2, 2, 2, 2, 2])
  for (const b of batches) assert.ok(Number.isFinite(b.boundingSphere!.radius))
})
