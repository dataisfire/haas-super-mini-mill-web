import { test } from 'node:test'
import assert from 'node:assert/strict'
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
