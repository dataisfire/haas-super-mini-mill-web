import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Group } from 'three'
import geometry from '../src/cnc/flood-geometry.json'
import { floodSections } from '../src/cnc/stock'
import { floodHardware } from '../src/scene/floodHardware'
import { outlets } from '../src/scene/flow'
import bodies from '../src/scene/cad/eugene-flood.json'

test('Five streams start in the circular end faces of the installed Eugene mesh', () => {
  const hardware = floodHardware(new Group())
  const p = hardware.geometry.getAttribute('position'),
    normal = hardware.geometry.getAttribute('normal')
  assert.equal(outlets.length, 5)
  assert.equal(bodies.length, 6)
  assert.equal(
    hardware.geometry.index!.count,
    bodies.reduce((n, b) => n + Buffer.from(b.idx, 'base64').length / 2, 0),
  )
  for (const [x, y, z] of outlets) {
    const rim = []
    for (let k = 0; k < p.count; k++) {
      const d = Math.hypot(x - p.getX(k), y - p.getY(k), z - p.getZ(k))
      if (d < 4 && normal.getY(k) < -0.84) rim.push(d)
    }
    assert.ok(rim.length >= 6 && Math.max(...rim) < 3.5 && Math.min(...rim) > 3.25)
    assert.ok(y > 26.8 && y < 26.9)
  }
})
test('All manifold and outlet vertices are covered by the CNC clearance envelopes', () => {
  const p = floodHardware(new Group()).geometry.getAttribute('position')
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i),
      y = p.getY(i),
      z = p.getZ(i)
    assert.ok(
      floodSections.some(([xx, yy, projection, r]) => y >= -projection && Math.hypot(xx - x, yy + z) <= r),
      'uncovered vertex ' + [x, y, z],
    )
  }
  assert.equal(geometry.length, 5)
  for (const { id, bands } of geometry) {
    const body = bodies.find((m) => m.id === id)!
    const xyz = new Float32Array(Uint8Array.from(Buffer.from(body.pos, 'base64')).buffer)
    for (let i = 0; i < xyz.length; i += 3) {
      const [x, z, h, r] = bands.findLast(([, , height]) => height <= xyz[i + 1])!
      assert.ok(xyz[i + 1] >= h && Math.hypot(x - xyz[i], z - xyz[i + 2]) <= r)
    }
  }
})
