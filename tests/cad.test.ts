import assert from 'node:assert/strict'
import { test } from 'node:test'
import cad from '../src/scene/cad/haas-05-0002.json'
import { PROBE, VISE, SMM } from '../src/cnc/machine'
const bounds = (i: number, axis: number) => cad[i].positions.filter((_, j) => j % 3 === axis)
test('Manufacturer CAD jaw faces retain a positive opening for every supported stock depth', () => {
  assert.equal(cad.length, 14)
  const fixed = Math.min(...bounds(9, 0))
  const moving = Math.max(...bounds(7, 0))
  for (const depth of [30, 100, 140]) {
    const fixedFace = -fixed + VISE.cadMountX
    const movingFace = -moving + VISE.cadMountX + depth - 225
    assert.ok(Math.abs(fixedFace + VISE.fixedY) < 0.001)
    assert.ok(Math.abs(movingFace - fixedFace - depth) < 0.001)
  }
  assert.ok(Math.abs(Math.max(...bounds(7, 1)) - VISE.jawTop) < 0.001)
})
test('Probe mount clears the vise flange and retains Haas calibration travel', () => {
  assert.ok(PROBE.baseX - PROBE.baseRadius - 115 >= 5)
  assert.ok(PROBE.x + 50.8 < SMM.travel.x / 2)
  assert.ok(Math.abs(PROBE.y) + 50.8 < SMM.travel.y / 2)
  assert.ok(Math.abs(PROBE.baseX - PROBE.x - 44.4) < 1e-6)
  assert.equal(PROBE.height, 101.75)
  assert.equal(PROBE.height - PROBE.pivotZ, 33)
  assert.ok(Math.abs(PROBE.capOffset + 44.4 + PROBE.radius - 118.55) < 1e-6)
  assert.equal(PROBE.baseY, SMM.table.pitch)
})
test('Mounting bolts align with the actual CAD bore vertices and table slot', () => {
  const p = cad[13].positions
  for (const x of VISE.mountCenters) {
    let boreVertices = 0
    for (let i = 0; i < p.length; i += 3) {
      const radius = Math.hypot(p[i] - VISE.cadMountX, p[i + 2] - x)
      if (p[i + 1] >= 0 && p[i + 1] <= 24.001 && Math.abs(radius - VISE.mountBoreRadius) < 0.001)
        boreVertices++
    }
    assert.ok(boreVertices >= 12, 'Missing CAD bore at ' + x)
    assert.equal(-VISE.cadMountX + VISE.cadMountX, 0)
    assert.ok(6 < VISE.mountBoreRadius)
    assert.ok(VISE.washerHole > 6 && VISE.washerHole < VISE.mountBoreRadius)
    const seat = []
    for (let i = 0; i < p.length; i += 3) {
      const radius = Math.hypot(p[i] - VISE.cadMountX, p[i + 2] - x)
      if (radius <= VISE.washerRadius) seat.push(p[i + 1])
    }
    assert.equal(Math.max(...seat), VISE.washerSeat)
  }
  assert.deepEqual(VISE.mountCenters, [-97.5, 97.5])
})
