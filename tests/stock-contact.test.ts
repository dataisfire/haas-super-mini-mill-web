import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Box3, Ray, Vector3 } from 'three'
import { Stock } from '../src/cnc/stock'
import { stockCast, type StockHit } from '../src/scene/stockContact'
import { fluteCap } from '../src/scene/cuttingGeometry'

function ray(stock: Stock, x: number, y: number, z: number, dx: number, dy: number, dz: number, end = 1) {
  const hit: StockHit = { x: 0, y: 0, z: 0, fix: NaN }
  const t = stockCast(stock, hit, x, y + stock.top, z, dx, dy, dz, end)
  return { t, ...hit }
}
test('Particle segments hit the top, underside and opposite edges, with no floor across a through cut', () => {
  const s = new Stock()
  assert.equal(ray(s, 0, 10, 0, 0, -20, 0).t, 0.5)
  const bottom = ray(s, 0, -s.height - 2, 0, 0, 4, 0)
  assert.equal(bottom.t, 0.5)
  assert.equal(bottom.y, -1)
  assert.equal(ray(s, -s.halfX - 2, -3, 0, 4, 0, 0).x, -1)
  assert.equal(ray(s, s.halfX + 2, -3, 0, -4, 0, 0).x, 1)
  assert.equal(ray(s, 0, -3, s.halfY + 2, 0, 0, -4).z, 1)
  assert.equal(ray(s, 0, -3, -s.halfY - 2, 0, 0, 4).z, -1)
  assert.equal(ray(s, 0, 10, 0, 0, -20, 0, 0.4).t, Infinity)
  s.heights[(s.heights.length - 1) / 2] = -s.height
  assert.equal(ray(s, 0, 2, 0, 0, -s.height - 5, 0).t, Infinity)
  const wall = ray(s, 0, -1, 0, 7, 0, 0)
  assert.equal(wall.x, -1)
  assert.ok(Math.abs(7 * wall.t - s.pitchX / 2) < 1e-9)
})
test('The live column cast resolves an undercut, the underside of its lip, and a one-column web at high speed', () => {
  const s = new Stock(),
    mid = (s.heights.length - 1) / 2
  s.layers.set(mid, [-s.height, -8, -4, -1])
  s.heights[mid] = -1
  assert.equal(ray(s, 0, -6, 0, 0, -4, 0).t, 0.5)
  assert.equal(ray(s, 0, -6, 0, 0, 4, 0).y, -1)
  assert.equal(ray(s, 0, -2, 0, 0, -1, 0).fix, s.top - 1 + 0.25)
  assert.equal(ray(s, 0, -6, 0, 0, 0, 0).t, Infinity)
  s.heights.fill(-s.height)
  s.heights[mid] = -1
  assert.equal(ray(s, -240, -6, 0, 480, 0, 0).t, Infinity)
  const web = ray(s, -240, -2, 0, 480, 0, 0)
  assert.ok(Math.abs(480 * web.t - (240 - s.pitchX / 2)) < 1e-8)
  assert.equal(web.x, -1)
})
test('Flat cutter tips have the fluted outline and face down', () => {
  const shape = [2, -5, 0, 0, -5, 1, -2, -5, 0, 0, -5, -0.5]
  const cap = fluteCap(shape, 4)
  assert.equal(cap.index?.count, 12)
  assert.deepEqual(Array.from(cap.attributes.position.array).slice(3), shape)
  for (let i = 0; i < 5; i++) assert.equal(cap.attributes.normal.getY(i), -1)
})

test('Oblique first contacts agree with an independent stack of boxes across gaps and layers', () => {
  const stock = new Stock(),
    solids: Box3[] = []
  const mid = (stock.heights.length - 1) / 2
  stock.heights.fill(-stock.height)
  for (let j = -5; j <= 5; j++)
    for (let i = -6; i <= 6; i++) {
      if ((i + j) % 4 === 0) continue
      const index = mid + j * stock.cols + i
      const bands = [-stock.height, -8, -4, -Math.abs(i % 3)]
      stock.layers.set(index, bands)
      stock.heights[index] = bands[3]
      for (const k of [0, 2])
        solids.push(
          new Box3(
            new Vector3((i - 0.5) * stock.pitchX, bands[k], (-j - 0.5) * stock.pitchY),
            new Vector3((i + 0.5) * stock.pitchX, bands[k + 1], (-j + 0.5) * stock.pitchY),
          ),
        )
    }
  let seed = 12637
  const random = () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296
  const pos = () => new Vector3(random() * 6 - 3, random() * 16 - 12, random() * 6 - 3)
  const hit = new Vector3()
  for (let k = 0; k < 1000; k++) {
    const start = pos(),
      delta = pos().sub(start),
      limit = 0.2 + random() * 0.8
    const line = new Ray(start, delta.clone().normalize())
    let expected = Infinity
    for (const box of solids) {
      if (box.containsPoint(start)) {
        expected = 0
        break
      }
      if (line.intersectBox(box, hit)) {
        const t = start.distanceTo(hit) / delta.length()
        if (t <= limit) expected = Math.min(expected, t)
      }
    }
    const actual = ray(stock, start.x, start.y, start.z, delta.x, delta.y, delta.z, limit)
    assert.ok(expected === actual.t || Math.abs(expected - actual.t) < 1e-8, 'Oblique segment ' + k)
  }
})
