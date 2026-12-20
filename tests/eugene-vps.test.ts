import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { Pendant } from '../src/panel/pendant'
import { vpsFor } from '../src/cnc/vps'
import { libraryTool, eugeneTools } from '../src/cnc/toolLibrary'
import { TOOLS, projection } from '../src/cnc/machine'
import { fit } from '../src/cnc/jobs'
const make = () => new Pendant([{ name: 'test.nc', text: 'M30' }])
function finish(s: Pendant) {
  for (let i = 0; i < 10000 && s.running; i++) s.tick(0.1)
  assert.equal(s.alarm, '', s.message)
  assert.ok(!s.active)
}
function code(s: Pendant, key: string, values: Record<string, number | string> = {}) {
  const session = vpsFor(s)
  ;(session.facade as { vpsLoad(key: string): void }).vpsLoad(key)
  Object.assign(session.state.v, values)
  const text = session.generate()
  assert.ok(text, s.message)
  return text.join('\n')
}
test('The entire reference VPS exposes five machining, thirteen spindle, seven tool and four calibration templates', () => {
  const s = make(),
    ref = vpsFor(s).refresh(),
    inventory = ref.inventory()
  assert.equal(inventory.length, 29)
  for (const prefix of ['p', 't', 'c']) assert.ok(inventory.some((t) => t.key.startsWith(prefix)))
  assert.equal(inventory.find((t) => t.key === 'p12')!.n, 'Angle Adjustment')
  for (const t of inventory.filter((q) => !q.x)) {
    assert.ok(t.f.length > 0)
    for (const f of t.f) assert.equal(typeof f[0], 'string')
  }
})
test('Reference face milling generates NC that actually cuts the selected stock', () => {
  const s = make(),
    text = code(s, 'face', { I: 32, J: 20, D: 2, C: 1, P: 60, Z: -2, F: 450, S: 3500 })
  assert.match(text, /FACE MILLING/)
  assert.ok(s.start(text), s.alarm || s.message)
  finish(s)
  assert.equal(s.stock.sample(0, 0)?.z, -2)
  assert.ok(s.stock.removed > 500)
})
test('VPS pocket measurement executes real contacts, preserves stock and commits its selected datum after return', () => {
  const s = make()
  s.start(readFileSync('examples/O01001.nc', 'utf8'))
  finish(s)
  const removed = s.stock.removed,
    before = structuredClone(s.offsets.work)
  const text = code(s, 'p2', { W: 56, X: 112, Y: 48, H: 1.5, I: -2 })
  assert.match(text, /G65 P9812/)
  assert.ok(s.start(text), s.alarm || s.message)
  finish(s)
  assert.equal(s.stock.removed, removed)
  assert.deepEqual(s.offsets.work[0], before[0])
  assert.equal(s.offsets.work[2].x, s.stock.origin.x + 1.5)
  assert.equal(s.offsets.work[2].y, s.stock.origin.y - 2)
  assert.ok(s.probeLog.some((v) => v.cycle === 'rectPocket'))
  assert.equal(s.modal.tool, 2)
})
test('Aborting a generated probing job leaves the destination register unchanged', () => {
  const s = make(),
    before = structuredClone(s.offsets)
  const text = code(s, 'p8', { W: 55, D: 1, Z: -4 })
  assert.ok(s.start(text), s.alarm || s.message)
  s.tick(0.2)
  s.reset()
  assert.deepEqual(s.offsets, before)
})
test('Reference sequential tool setting measures both physical assemblies', () => {
  const s = make(),
    text = code(s, 't4', { F: 1, E: 2 })
  s.offsets.tools[0].length = 77
  s.offsets.tools[1].length = 78
  assert.ok(s.start(text), s.alarm || s.message)
  finish(s)
  assert.equal(s.offsets.tools[0].length, TOOLS[0].length)
  assert.equal(s.offsets.tools[1].length, TOOLS[1].length)
  assert.equal(s.probeLog.length, 2)
})
test('The spindle probe calibrates its length on the existing OTS', () => {
  const s = make(),
    before = s.offsets.tools[0].length,
    text = code(s, 'c2', { T: 31 })
  assert.ok(s.start(text), s.alarm || s.message)
  finish(s)
  assert.equal(s.offsets.tools[30].length, s.stock.twin.sensorLength)
  assert.equal(s.offsets.tools[0].length, before)
  assert.match(s.probeResult, /calibrated/)
})
test('Eugene catalogue assemblies preserve holder gauge lengths and remain subject to machine fit limits', () => {
  const s = make(),
    before = TOOLS.slice()
  try {
    assert.equal(eugeneTools.length, 19)
    const face = libraryTool(0)
    assert.equal(face.kind, 'Face Mill')
    assert.equal(projection(face), 50.8)
    fit(s, 7, face)
    assert.equal(s.offsets.tools[6].length, 95.25)
    assert.throws(() => fit(s, 8, libraryTool(7)), /177.8/)
  } finally {
    TOOLS.splice(0, TOOLS.length, ...before)
  }
})
