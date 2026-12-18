import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Controller } from '../src/cnc/controller'
import { contactAreas, remount, reorient } from '../src/cnc/operations'
import { Stock } from '../src/cnc/stock'
import { DEFAULT_BLANK, point } from '../src/cnc/machine'
import { intervals } from '../src/cnc/volume'
import { layerGeometry } from '../src/scene/solid'
import { Group, Vector3 } from 'three'
import { stockMesh } from '../src/scene/table'
const index = (s: Stock, x: number, y: number) =>
  Math.round((y + s.halfY) / s.pitchY) * s.cols + Math.round((x + s.halfX) / s.pitchX)
test('Op 2 preserves the lower cavity, cuts opposite face and updates only the selected datum', () => {
  const s = new Controller()
  s.stock.sweep(point(12, 5, 1), point(12, 5, -4), 1, true)
  const first = s.stock.removed
  const home = { ...s.offsets.work[0] }
  assert.ok(s.toggleVise())
  remount(s, 'Flip about X', { ...s.stock.blank, shift: 14, parallel: 38 }, 55)
  assert.equal(s.modal.wcs, 55)
  assert.deepEqual(s.offsets.work[0], home)
  assert.deepEqual(s.offsets.work[1], s.stock.origin)
  assert.deepEqual(s.stock.operations, ['Flip about X'])
  assert.equal(s.stock.removed, first)
  const i = index(s.stock, 12, -5)
  assert.deepEqual(intervals(s.stock, i), [-28, 0])
  s.stock.sweep(point(12, -5, 1), point(12, -5, -3), 1, true)
  assert.deepEqual(intervals(s.stock, i), [-28, -3])
  s.stock.sweep(point(12, -5, 1), point(12, -5, -31), 1, true)
  assert.deepEqual(intervals(s.stock, i), [])
  assert.ok(s.stock.through)
})
test('Flips and rotations round trip multilayer stock, through holes and non-square grids', () => {
  const b = { ...DEFAULT_BLANK, width: 84.6, depth: 61.2 }
  const stock = new Stock(b)
  const i = index(stock, 4, 2)
  stock.layers.set(i, [-32, -27, -15, -7])
  stock.heights[i] = -7
  stock.heights[111] = -32
  for (const [one, two] of [
    ['Flip about X', 'Flip about X'],
    ['Flip about Y', 'Flip about Y'],
    ['Turn 90° CW', 'Turn 90° CCW'],
    ['Turn 180°', 'Turn 180°'],
  ] as const) {
    const transformed = reorient(stock, one)
    const result = reorient(transformed, two)
    assert.deepEqual(result.layers, stock.layers)
    assert.deepEqual(result.heights, stock.heights)
  }
})
test('Verifies parallel and jaw contact and rejects a failed remount atomically', () => {
  const s = new Controller()
  const check = contactAreas(s.stock)
  assert.equal(check.sides[0].base, 1400)
  assert.equal(check.sides[1].jaw, 152 * 5.5)
  const old = s.stock
  assert.throws(() => remount(s, 'Flip about X', old.blank, 0), /vise/)
  s.toggleVise()
  assert.throws(() => remount(s, 'Turn 90° CW', old.blank, 0), /Y must/)
  old.heights.fill(-7)
  assert.throws(() => remount(s, 'Flip about Y', old.blank, 0), /parallels/)
  assert.equal(s.stock, old)
  assert.ok(s.viseOpen)
})
test('Parallel inset changes the real collision path', () => {
  const s = new Stock({ ...DEFAULT_BLANK, inset: 25 })
  const plunge = (y: number) => s.sweep(point(0, y, 3), point(0, y, -34), 2, true)
  assert.equal(plunge(42), undefined)
  assert.ok(plunge(25))
})
test('Layer tiles give identical external area and untouched tiles survive cutting', () => {
  const old = new Stock({ ...DEFAULT_BLANK, width: 85, depth: 61 })
  old.sweep(point(-39, -2, -6), point(31, 10, -6), 1, true)
  const s = reorient(old, 'Flip about Y')
  const parent = new Group()
  const view = stockMesh(parent, s)
  view.update()
  const tiles = view.surface.children
  const area = (g: ReturnType<typeof layerGeometry>) => {
    const p = g.getAttribute('position'),
      idx = g.getIndex()!
    let sum = 0
    const at = (i: number) => new Vector3().fromBufferAttribute(p, idx.getX(i))
    for (let i = 0; i < idx.count; i += 3) {
      const a = at(i)
      sum +=
        at(i + 1)
          .sub(a)
          .cross(at(i + 2).sub(a))
          .length() / 2
    }
    return sum
  }
  const whole = layerGeometry(s)
  const sum = tiles.reduce((n, o) => n + area((o as import('three').Mesh).geometry), 0)
  assert.ok(Math.abs(area(whole) - sum) < 1e-4)
  const last = (tiles.at(-1) as import('three').Mesh).geometry
  s.sweep(point(-10, 0, 1), point(-10, 0, -2), 1, true)
  view.update()
  assert.equal((tiles.at(-1) as import('three').Mesh).geometry, last)
  view.dispose()
  whole.dispose()
  assert.equal(parent.children.length, 0)
})
