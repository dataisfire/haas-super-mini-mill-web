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
    const fixedFace = -fixed - 219
    const movingFace = -moving - 219 + depth - 225
    assert.ok(Math.abs(fixedFace + VISE.fixedY) < 0.001)
    assert.ok(Math.abs(movingFace - fixedFace - depth) < 0.001)
  }
  assert.ok(Math.abs(Math.max(...bounds(7, 1)) - VISE.jawTop) < 0.001)
})
test('Probe mount clears the vise flange and retains Haas calibration travel', () => {
  assert.ok(PROBE.baseX - PROBE.baseRadius - 115 >= 5)
  assert.ok(PROBE.x + 50.8 < SMM.travel.x / 2)
  assert.ok(Math.abs(PROBE.y) + 50.8 < SMM.travel.y / 2)
  assert.equal(PROBE.baseY, SMM.table.pitch)
})
