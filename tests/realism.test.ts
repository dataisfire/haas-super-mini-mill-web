import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Group } from 'three'
import { Controller } from '../src/cnc/controller'
import { TOOLS, point } from '../src/cnc/machine'
import { estimateCut } from '../src/cnc/dynamics'
import { chatter, toolEvents, thermalRise } from '../src/cnc/realism'
import { pocketWater } from '../src/scene/pockets'
import { chipCurl } from '../src/scene/cuttingGeometry'

test('Thermal growth is opt-in, integrates under load and decays at rest', () => {
  const s = new Controller()
  const cold = s.cutter!.length
  s.realism.advance(1200, 9200, 65, false, true)
  assert.ok(s.realism.growth > 0)
  assert.equal(s.cutter!.length, cold)
  s.realism.applyGrowth = true
  assert.equal(s.cutter!.length, cold + s.realism.growth)
  const peak = s.realism.rise
  assert.ok(thermalRise(peak, 900, 0, 0, false) < peak)
  assert.ok(thermalRise(0, 1200, 9200, 65, true) < peak)
  s.realism.clean()
  assert.equal(s.realism.rise, peak)
  assert.equal(s.realism.soil, 0)
})
test('A dry, stopped or unloaded spindle does not chatter without engagement', () => {
  const c = estimateCut('stainless', TOOLS[0], 5200, 0.06, 180)
  assert.equal(chatter(c, 0, TOOLS[0]), 0)
  assert.equal(chatter(c, 5200), 0)
  assert.equal(chatter({ ...c, mrr: 0 }, 5200, TOOLS[0]), 0)
  assert.ok(chatter(c, 5200, TOOLS[0]) > 0)
  assert.ok(chatter({ ...c, load: c.load + 55 }, 5200, TOOLS[0]) > chatter(c, 5200, TOOLS[0]))
})
test('Drawbar unlock follows orientation and purge only occurs during transfer', () => {
  for (let i = 0; i <= 100; i++) {
    const f = i / 100,
      phase = toolEvents(f)
    if (phase.orienting) assert.equal(phase.release, 0)
    if (phase.purge) assert.ok(phase.release === 1 && f > 0.39 && f < 0.75)
  }
  assert.ok(toolEvents(0.55).purge)
  assert.equal(toolEvents(1).release, 0)
})
test('A collision stops motion and damages only opted-in work, even after reset', () => {
  for (const enabled of [false, true]) {
    const s = new Controller()
    s.realism.impacts = enabled
    assert.ok(s.start('G90 G21 G54\nG00 G43 H01 Z5.\nG00 Z-2.\nM30'))
    for (let j = 0; j < 200 && s.running; j++) s.tick(0.05)
    assert.ok(s.collision)
    assert.equal(s.stock.removed > 0, enabled)
    assert.equal(s.dynamics.rack[0].broken > 0, enabled)
    const volume = s.stock.removed
    s.reset()
    assert.equal(s.stock.removed, volume)
    assert.equal(s.dynamics.rack[0].broken > 0, enabled)
  }
})
test('Water stays in a machined recess, escapes a through cut and never changes stock', () => {
  const s = new Controller(),
    g = new Group()
  s.stock.sweep(point(0, 0, 3), point(0, 0, -6), 1, true)
  const pool = pocketWater(g, s.stock)
  const original = s.stock.removed
  pool.update(s, [], 100)
  pool.add(0, 0, 120)
  for (let k = 2; k <= 12; k++) pool.update(s, [], k * 100)
  const total = () => pool.depth.reduce((a, b) => a + b, 0)
  assert.ok(total() > 60)
  assert.equal(s.stock.removed, original)
  assert.equal(s.stock.sample(0, 0)?.z, -6)
  s.stock.heights.fill(-s.stock.height)
  s.stock.revision++
  pool.update(s, [], 1400)
  assert.equal(total(), 0)
  pool.dispose()
  assert.equal(g.children.length, 0)
})
test('Four alloys have distinct swarf geometry and finite normals', () => {
  const forms = ['aluminum', 'steel', 'stainless', 'brass'] as const
  const shapes = forms.map((m) => chipCurl(m))
  for (const g of shapes) assert.ok(g.attributes.normal.array.every(Number.isFinite))
  assert.equal(new Set(shapes.map((g) => g.attributes.position.array.join(','))).size, 4)
  for (const g of shapes) g.dispose()
})
test('Air tool is disabled during motion and with inadequate supply', () => {
  const s = new Controller()
  assert.ok(s.blast())
  s.actualRpm = 700
  assert.equal(s.blast(), false)
  s.actualRpm = 0
  s.utilities.air = 60
  assert.equal(s.blast(), false)
})
