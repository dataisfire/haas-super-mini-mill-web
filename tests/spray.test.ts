import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Group } from 'three'
import { Controller } from '../src/cnc/controller'
import { flightTime, gravity, floodSpeed, jetImpacts, outlets } from '../src/scene/flow'
import { referenceCoolant } from '../src/scene/referenceCoolant'
import { coolantFilm } from '../src/scene/surfaces'

test('Registered streams follow a gravity arc to the cutter and stop on earlier stock contact', () => {
  const s = new Controller(),
    root = new Group(),
    spray = referenceCoolant(root)
  s.modal.coolant = true
  for (const z of [18, -5]) {
    s.machine.z = s.stock.origin.z + s.cutter!.length + z
    const hits = jetImpacts(s)
    spray.update(s, 0.02, hits)
    for (const [k, j] of spray.coolant.jets.entries()) {
      assert.equal(j.from.x, outlets[k][0])
      assert.equal(j.blocked, z < 0)
      const run = Math.hypot(j.to.x - j.from.x, j.to.z - j.from.z)
      const drop = j.from.y - j.to.y
      const t = flightTime(run, drop)
      assert.ok(Math.abs(Math.hypot(run / t, drop / t - (gravity * t) / 2) - floodSpeed) < 0.0001)
      assert.ok(j.arc > 0)
    }
  }
  s.doorOpen = true
  spray.update(s, 0.02, jetImpacts(s))
  assert.equal(spray.coolant.on, false)
  assert.equal(root.children[0].visible, false)
})
test('Stock splash settles before the film dries and cannot coat an empty column', () => {
  const s = new Controller(),
    film = coolantFilm(s.stock)
  const pixels = film.map.image.data as unknown as Uint8Array
  film.update(s, [], 1000)
  film.deposit(0, 0, 3800, 0.7)
  assert.ok(pixels.some((v, i) => i % 2 === 1 && v > 0))
  film.update(s, [], 1600)
  assert.ok(pixels.some((v) => v > 0))
  assert.ok(pixels.every((v, i) => i % 2 === 0 || !v))
  assert.equal(s.stock.removed, 0)
  s.cleanup++
  film.update(s, [], 1700)
  s.stock.heights.fill(-s.stock.height)
  film.deposit(0, 0, 3800, 0.7)
  assert.ok(pixels.every((v) => !v))
})
