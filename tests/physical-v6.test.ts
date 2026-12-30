import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Pendant } from '../src/panel/pendant'
import { DEFAULT_BLANK, point, SMM, TOOLS } from '../src/cnc/machine'
import { Stock } from '../src/cnc/stock'
import { snapshot, restoreJob } from '../src/cnc/jobs'
import { viseLoad } from '../src/cnc/operations'
import { exchangePose } from '../src/scene/smtc'
import { cageTravel, washerSection } from '../src/scene/cartridge'
import { impactResponse, packedHeight } from '../src/scene/chipPhysics'
import { sheetFlux } from '../src/scene/pockets'

const panel = () => new Pendant([{ name: 'O8901.nc', text: 'M30' }])
test('Haas UK visible arm events stay aligned to within a tenth of a second', () => {
  const at = (seconds: number) => exchangePose((seconds - 62.04) / SMM.toolChange)
  assert.equal(at(62.5).latch, 0)
  assert.equal(at(62.9).latch, 1)
  assert.equal(at(63.1).height, at(62.9).height)
  assert.ok(at(63.3).height < at(63.1).height)
  assert.equal(at(63.4).turn, 0)
  assert.ok(at(63.6).turn > 0 && at(63.6).turn < Math.PI / 2)
  assert.ok(at(63.7).turn > Math.PI / 2 && at(63.7).turn < Math.PI)
  assert.equal(at(63.9).turn, Math.PI)
  assert.ok(at(64).height > at(63.9).height)
  assert.ok(at(64.2).swapped)
})
test('Washer stack contacts only at alternating rims and bearing cage follows inner race', () => {
  for (let i = 0; i < 19; i++) {
    const a = washerSection(i),
      b = washerSection(i + 1)
    const gaps = [b[0][1] - a[3][1], b[1][1] - a[2][1]]
    assert.ok(Math.abs(gaps[i % 2 ? 0 : 1]) < 1e-8)
    assert.ok(gaps[i % 2 ? 1 : 0] > 5)
  }
  assert.ok(Math.abs(washerSection(19)[3][1] - 94.2) < 1e-8)
  assert.equal(cageTravel(-91), -38)
})
test('Clamp alarm preserves sensor history, pocket pair and simulated stage through recovery', () => {
  const s = panel(),
    ids = s.pockets.slice()
  s.changerFault = 'clamp'
  assert.ok(s.start('T2 M06\nM30'))
  s.tick(10)
  assert.match(s.alarm, /^134/)
  const event = s.history[0].changer!
  assert.equal(event.target, 2)
  assert.ok(Math.abs(event.phase - 0.775) < 1e-6)
  assert.ok(event.down && !event.home)
  s.press('RESET')
  s.press('RECOVER')
  s.press('A')
  assert.ok(s.recovery)
  s.changerFault = 'none'
  s.press('M')
  s.press('ENTER')
  assert.equal(s.changerPhase, 0.75)
  s.press('A')
  assert.deepEqual(s.pockets, ids)
  assert.equal(s.modal.tool, 1)
  assert.equal(event.home, false)
  assert.equal(s.changerInputs.home, true)
})
test('Low preload allows simulated slip, wet contact and higher overhang reduce capacity', () => {
  const dry = viseLoad(10, 600, 6, 12, 900, false)
  assert.ok(!dry.slip && dry.lift > 0 && dry.displacement > 0)
  assert.ok(viseLoad(10, 600, 6, 12, 900, true).capacity < dry.capacity)
  assert.ok(viseLoad(10, 600, 6, 48, 900, false).capacity < dry.capacity)
  assert.ok(viseLoad(0.5, 600, 6, 12, 900, false).slip)
  const s = panel()
  assert.equal(s.setPreload(0), false)
  assert.ok(s.toggleVise())
  assert.ok(s.setPreload(0))
  assert.equal(s.toggleVise(), false)
  assert.ok(s.setPreload(0.5))
  assert.ok(s.toggleVise())
  const other = panel()
  restoreJob(other, snapshot(s))
  assert.equal(other.clampKN, 0.5)
  assert.ok(s.start('G90 G00 Z2.\nS4000 M03\nG01 Z-5. F300.\nG01 X40. F1200.\nM30'))
  s.tick(20)
  assert.match(s.alarm, /stock slip/)
  s.reset()
  assert.equal(s.start('M30'), false)
  s.press('HANDLE JOG')
  s.axis = 'x'
  assert.equal(s.jog(1), false)
  s.axis = 'z'
  assert.equal(s.jog(-1), false)
  assert.ok(s.jog(25), s.message)
  assert.ok(s.toggleVise(), s.message)
  assert.ok(s.setPreload(16))
  assert.ok(s.toggleVise())
  s.press('MEMORY')
  assert.ok(s.start('M30'), s.message)
})
test('Packed chip beds compress and fast impacts permanently flatten the curl', () => {
  assert.ok(packedHeight(15) - packedHeight(14) < packedHeight(2) - packedHeight(1))
  assert.ok(impactResponse('brass', 4000, 0).flatten < impactResponse('brass', 100, 0).flatten)
  assert.ok(impactResponse('steel', 1200, 0).bounce > impactResponse('aluminum', 1200, 0).bounce)
  assert.ok(impactResponse('steel', 1200, 1).bounce < impactResponse('steel', 1200, 0).bounce)
})
test('Film inertia is bidirectional, conservative and bounded at dry edges', () => {
  for (const step of [-5, 0, 3])
    for (const a of [0, 0.01, 0.6])
      for (const b of [0, 0.02, 1]) {
        const q = sheetFlux(a, b, step, 0.4)
        assert.ok(q <= a && q >= -b)
        assert.ok(Math.abs(q + sheetFlux(b, a, -step, -0.4)) < 1e-8)
      }
  assert.ok(sheetFlux(0.1, 0.1, 0, 0.05) > 0)
  assert.equal(sheetFlux(0, 0, 0, 1), 0)
})
test('Finish responds to alloy, lateral deflection and chatter without changing stock metrology', () => {
  function cut(material: 'brass' | 'steel', bend: number) {
    const s = new Stock({ ...DEFAULT_BLANK, material })
    s.feedPerTooth = 0.055
    s.bend = bend
    s.vibration = bend * 10
    s.sweep(point(-20, 0, -2), point(20, 0, -2), 1, true, false, false, TOOLS[0], 4500)
    return s
  }
  const a = cut('brass', 0),
    b = cut('steel', 0),
    c = cut('steel', 0.05)
  assert.notDeepEqual(a.marks, b.marks)
  assert.notDeepEqual(b.marks, c.marks)
  assert.deepEqual(c.heights, a.heights)
  assert.equal(a.removed, c.removed)
})
