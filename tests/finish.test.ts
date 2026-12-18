import assert from 'node:assert/strict'
import { test } from 'node:test'
import * as T from 'three'
import { Controller } from '../src/cnc/controller'
import { DEFAULT_BLANK, point, VISE } from '../src/cnc/machine'
import { Stock } from '../src/cnc/stock'
import { chips, landing } from '../src/scene/chips'
import { coolantFilm } from '../src/scene/surfaces'

test('Chip support follows the cut surface, table, jaws, through holes and shifted parallels', () => {
  const part = new Stock({ ...DEFAULT_BLANK, shift: 30, inset: 11 })
  assert.equal(landing(part, 0, 0), part.top)
  assert.equal(landing(part, 0, 52), VISE.jawTop)
  assert.equal(landing(part, 54, 61), 0)
  part.sweep(point(0, 0, 4), point(0, 0, -4), 1, true)
  assert.equal(landing(part, 0, 0), part.top - 4)
  part.heights.fill(-part.height)
  assert.equal(landing(part, 0, 39), part.top - part.height)
  assert.equal(landing(part, 0, 0), VISE.bodyHeight)
})
test('Motion emits chips only from a real cut, allows unobstructed inspection and supports cleanup', () => {
  const s = new Controller()
  const g = new T.Group()
  const update = chips(g)
  const batch = g.children[0] as T.InstancedMesh
  update(s, 0.05)
  assert.equal(batch.visible, false)
  s.stock.sweep(point(0, 0, 4), point(0, 0, -4), 1, true)
  const removed = s.stock.removed
  update(s, 0.05)
  assert.ok(batch.count > 0 && batch.count <= 500)
  for (let i = 0; i < 100; i++) update(s, 0.05)
  assert.equal(update(s, 0.05, true), false)
  assert.equal(batch.visible, false)
  update(s, 0.05)
  assert.ok(batch.visible)
  s.cleanup++
  update(s, 0.05)
  assert.equal(batch.count, 0)
  assert.equal(s.stock.removed, removed)
  assert.equal(s.stock.sample(0, 0)?.z, -4)
})
test('Coolant affects film and never changes measured depth or removed volume', () => {
  const s = new Controller()
  const film = coolantFilm(s.stock)
  const data = film.map.image.data as unknown as Uint8Array
  assert.equal(film.update(s), false)
  s.modal.coolant = true
  assert.equal(film.update(s), true)
  assert.ok(data.some((x) => x > 0))
  s.modal.coolant = false
  s.cleanup++
  assert.equal(film.update(s), false)
  assert.ok(data.every((x) => x === 0))
  assert.equal(s.stock.sample(0, 0)?.z, 0)
  assert.equal(s.stock.removed, 0)
  film.map.dispose()
})
