import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFileSync } from 'node:fs'
import { Pendant } from '../src/panel/pendant'
import { verify } from '../src/cnc/verify'
import { gap } from '../src/cnc/clearance'
import { point } from '../src/cnc/machine'
const code = readFileSync('examples/O01001.nc', 'utf8')
const panel = () => new Pendant([{ name: 'test.nc', text: code }])
test('Full preflight preserves live machine, work offsets, macros, tools, life, stock and replay', async () => {
  const s = panel()
  const before = structuredClone({
    m: s.machine,
    o: s.offsets,
    p: s.pockets,
    d: s.dynamics.rack,
    modal: s.modal,
  })
  const text = '#101=23\nM00\n' + s.source
  const r = await verify(s, text, s.fileName)
  assert.ok(r.finished, JSON.stringify(r.issues))
  assert.equal(r.issues.length, 0)
  assert.equal(r.stops, 2)
  assert.equal(s.stock.removed, 0)
  assert.equal(s.recording, undefined)
  assert.equal(s.dynamics.report, undefined)
  assert.deepEqual(s.variables, {})
  assert.deepEqual({ m: s.machine, o: s.offsets, p: s.pockets, d: s.dynamics.rack, modal: s.modal }, before)
  assert.equal(r.report!.samples[0].depth, 5)
  assert.ok(r.report!.margins['Tool change']!.mm > 0)
  s.start(text)
  s.tick(100)
  s.start(text)
  s.tick(100)
  assert.ok(Math.abs(s.lastTime - r.report!.seconds) < 1e-5)
  assert.ok(Math.abs(s.stock.removed - r.report!.volume) < 0.01)
})
test('Verification catches range errors, rapid contact, H mismatches and near rapid passes', async () => {
  const s = panel()
  const over = await verify(s, 'G90\nG00 X550.', 'error')
  assert.equal(over.issues[0].line, 1)
  assert.match(over.issues[0].message, /overtravel/)
  const crash = await verify(s, 'G90\nG00 Z-10.', 'error')
  assert.equal(crash.finished, false)
  assert.match(crash.issues[0].message, /Stock contact/)
  assert.ok(Math.abs(crash.issues[0].point!.z) < 0.001)
  const near = await verify(s, 'G00 Z1.\nX5.\nG01 G43 H02 X10. F120.\nM30', 'review')
  assert.equal(near.finished, true)
  assert.ok(near.issues.some((i) => i.message.includes('Rapid over blank')))
  assert.ok(near.issues.some((i) => i.message.includes('H2')))
  assert.equal(s.status, 'ready')
})
test('Verification resolves external library calls and supports cancellation', async () => {
  const s = panel()
  s.library.push({ name: 'other.nc', text: 'O123\nG00 Z-10.\nM99' })
  const r = await verify(s, 'M98 P123\nM30', 'external')
  assert.equal(r.issues[0].file, 'other.nc')
  const stop = new AbortController()
  stop.abort()
  await assert.rejects(verify(s, code, 'abort', undefined, stop.signal), /cancelled/)
})
test('Clearance clips a descending traverse at the XY envelope, including reverse travel', () => {
  const a = point(-30, 3, 20),
    b = point(30, 3, 2)
  assert.equal(gap(a, b, 0, 0, 10, 5, 3), 5)
  assert.equal(gap(b, a, 0, 0, 10, 5, 3), 5)
  assert.equal(gap(a, b, 0, 0, 10, 2, 3), Infinity)
})
