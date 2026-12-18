import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { Controller } from '../src/cnc/controller'
import { point, DEFAULT_BLANK } from '../src/cnc/machine'
import { copy, inspect } from '../src/cnc/review'
import { snapshot, restoreJob } from '../src/cnc/jobs'
import { reorient, remount } from '../src/cnc/operations'
import { Stock } from '../src/cnc/stock'
import { Pendant } from '../src/panel/pendant'

const program = readFileSync('examples/O01001.nc', 'utf8')
function finish(s: Controller, dt: number) {
  for (let i = 0; s.running && i < 20000; i++) s.tick(dt)
  assert.equal(s.alarm, '')
  assert.ok(!s.active)
}
const atCenter = (s: Stock) => inspect(s, (s.cols - 1) / 2, (s.rows - 1) / 2)
test('Programmed extents, inspected faces and physical touches agree on the pocket and drill', () => {
  for (const dt of [0.016666, 0.27, 80]) {
    const s = new Controller()
    assert.ok(s.start(program))
    finish(s, dt)
    const p = atCenter(s.stock)
    // The centerline goes from -50 to 50 and -18 to 18 with a 12 mm cutter.
    assert.deepEqual([p.width, p.length, p.depth, p.remaining], [112, 48, 5, 27])
    assert.deepEqual(s.dynamics.report!.samples[0], p)
    const hole = inspect(s.stock, 64, 60)
    assert.deepEqual([hole.width, hole.length, hole.depth], [8, 8, 10])
    const before = s.stock.removed
    assert.ok(s.measureTool('rectPocket', 1, -1, { wcs: 56 }))
    finish(s, dt)
    assert.match(s.probeResult, /Span 112\.000 mm × 48\.000 mm/)
    assert.ok(s.measureTool('bore', -64, -35, { wcs: 0 }))
    finish(s, dt)
    assert.match(s.probeResult, /Ø 8\.000 mm/)
    assert.equal(s.stock.removed, before)
  }
})
test('Cutting through an old tangent at the same depth clears its face without a false volume increase', () => {
  const s = new Stock()
  s.sweep(point(0, 0, 1), point(0, 0, -4), 1, true)
  assert.equal(atCenter(s).width, 12)
  assert.equal(s.sample(6, 0, true)?.z, 0)
  assert.equal(s.sample(6, 0)?.z, -4)
  const frozen = copy(s)
  s.sweep(point(0, 0, -4), point(10, 0, -4), 1, true)
  assert.equal(s.sample(6, 0, true)?.z, -4)
  assert.equal(s.sample(16, 0, true)?.z, 0)
  assert.equal(atCenter(s).width, 22)
  assert.equal(atCenter(frozen).width, 12)
  const total = s.removed
  s.sweep(point(10, 0, -4), point(0, 0, -4), 1, true)
  assert.equal(s.removed, total)
  assert.equal(atCenter(s).width, 22)
  // A non-cutting move along the existing path fits exactly, an extra
  // hundredth crosses the wall at the leading end.
  assert.equal(s.sweep(point(0, 0, -3), point(10, 0, -3), 1, false), undefined)
  assert.match(s.sweep(point(0, 0, -3), point(10.01, 0, -3), 1, false)!.reason, /Stock contact/)
})
test('Wall intervals survive flipping, turning, remounting and a saved setup round trip', () => {
  const s = new Pendant([{ name: 'slot.nc', text: 'M30' }])
  s.stock = new Stock({ ...DEFAULT_BLANK, width: 110 })
  s.stock.sweep(point(-10, 0, -5), point(10, 0, -5), 1, true)
  const turned = reorient(s.stock, 'Turn 90° CCW')
  assert.equal(atCenter(turned).length, 32)
  assert.equal(atCenter(turned).width, 12)
  for (let n = 0; n < 2; n++) {
    assert.ok(s.toggleVise())
    remount(s, 'Flip about X', s.stock.blank, 55)
    restoreJob(s, structuredClone(snapshot(s)))
  }
  assert.equal(atCenter(s.stock).width, 32)
  assert.equal(atCenter(s.stock).length, 12)
  assert.ok(s.measureTool('rectPocket', 0, 0, { wcs: 0 }))
  finish(s, 0.04)
  assert.match(s.probeResult, /Span 32\.000 mm × 12\.000 mm/)
  const earlier = structuredClone(snapshot(s))
  Reflect.deleteProperty(earlier, 'walls')
  restoreJob(s, earlier)
  assert.equal(atCenter(s.stock).depth, 5)
})
test('An open channel reports only its bounded axis and cannot be probed as a closed pocket', () => {
  const s = new Controller()
  s.stock.sweep(point(-84, 0, -5), point(84, 0, -5), 1, true)
  const span = atCenter(s.stock)
  assert.equal(span.width, 0)
  assert.equal(span.length, 12)
  assert.ok(!s.measureTool('rectPocket'))
  assert.match(s.message, /opens through the left edge/)
  assert.ok(s.measureTool('channelY', 0, 0, { wcs: 0 }))
  finish(s, 0.1)
  assert.match(s.probeResult, /Span 12\.000 mm/)
})
