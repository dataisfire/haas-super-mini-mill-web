import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Group, Raycaster, Vector3 } from 'three'
import { cutawayCartridge } from '../src/scene/spindle'

test('SMTC cutaway has one outer wall just above the coolant ring', () => {
  const cartridge = cutawayCartridge(new Group())
  cartridge.updateMatrixWorld(true)
  // Short radial rays isolate the outside of the 87 mm radius casting.
  const ray = new Raycaster()
  ray.far = 10
  for (const y of [100.1, 104, 107.9, 108.1]) {
    for (let i = 0; i < 64; i++) {
      const angle = ((i + 0.37) * 2 * Math.PI) / 64
      const direction = new Vector3(Math.cos(angle), 0, Math.sin(angle))
      const start = direction.clone().multiplyScalar(92).setY(y)
      ray.set(start, direction.negate())
      const hits = ray.intersectObject(cartridge)
      assert.equal(hits.length, 1, 'surface count at height ' + y + ', sector ' + i)
      assert.ok(Math.abs(hits[0].distance - 5) < 0.12)
    }
  }
})
