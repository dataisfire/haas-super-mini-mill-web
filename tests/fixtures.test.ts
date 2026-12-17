import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Controller } from '../src/cnc/controller'
import { DEFAULT_BLANK, VISE, PROBE, TABLE_CENTER, stockOrigin, TOOLS } from '../src/cnc/machine'
test('Fixed rear jaw retains the rear face when stock depth changes', () => {
  for (const depth of [30, 100, 140]) {
    const origin = stockOrigin({ ...DEFAULT_BLANK, depth })
    assert.ok(Math.abs(origin.y + depth / 2 - TABLE_CENTER.y - VISE.fixedY) < 1e-8)
  }
  assert.equal(VISE.bed + VISE.grip, 117.5)
  assert.equal(PROBE.baseY, -110)
  assert.ok(PROBE.x + 50.8 < 203.2)
})
test('OTS cycle measures at the mounted stylus and writes length only on completion', () => {
  const s = new Controller()
  s.offsets.tools[0].length = 85
  assert.ok(s.measureTool())
  for (let i = 0; i < 2000 && s.running; i++) s.tick(0.1)
  assert.equal(s.alarm, '')
  assert.equal(s.status, 'ready')
  assert.equal(s.offsets.tools[0].length, TOOLS[0].length)
  assert.match(s.probeResult, /measured/)
  s.offsets.tools[0].length = 88
  assert.ok(s.measureTool())
  s.tick(0.1)
  s.reset()
  assert.equal(s.offsets.tools[0].length, 88)
  s.eStop()
  assert.equal(s.measureTool(), false)
})
