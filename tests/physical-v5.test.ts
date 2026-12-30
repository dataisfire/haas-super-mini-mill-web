import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Pendant } from '../src/panel/pendant'
import { SMM, point, TOOLS } from '../src/cnc/machine'
import { Stock } from '../src/cnc/stock'
import { approachGap, viseRotation } from '../src/scene/table'
import { drawbarPose } from '../src/scene/cartridge'
import { socketRadius } from '../src/scene/spindle'
import { exchangePose } from '../src/scene/smtc'
import { filmTransfer } from '../src/scene/pockets'

const panel = () => new Pendant([{ name: 'O09000.nc', text: 'M30' }])
test('626 and 2066 stop at the failed input even on a long tick', () => {
  for (const key of ['home', 'pocket'] as const)
    for (const dt of [0.007, 20]) {
      const s = panel()
      s.changerFault = key
      const ids = s.pockets.slice()
      assert.ok(s.start('T2 M06\nM30'))
      for (let i = 0; i < 1500 && s.running; i++) s.tick(dt)
      assert.match(s.alarm, key === 'home' ? /^2066/ : /^626/)
      assert.ok(Math.abs(s.changerPhase - (key === 'home' ? 0.85 : 0.13)) < 1e-8)
      assert.equal(s.recovery?.target, 2)
      assert.equal(s.history[0].message, s.alarm)
      s.press('RESET')
      assert.equal(s.canConfigure, false)
      assert.match(s.setupBlock() ?? '', /RECOVER/)
      s.press('RECOVER')
      s.press('A')
      assert.ok(s.recovery)
      s.changerFault = 'none'
      s.press('M')
      for (let k = 0; k < 10 && s.recovery; k++) {
        const before = s.changerPhase
        s.press('ENTER')
        assert.ok(s.changerPhase < before)
      }
      assert.equal(s.recovery, undefined)
      assert.deepEqual(s.changerInputs, { up: true, down: false, home: true })
      assert.equal(s.modal.tool, 1)
      assert.deepEqual(s.pockets, ids)
      s.press('E')
      assert.ok(s.start('T2 M06\nM30'))
      s.tick(10)
      assert.equal(s.modal.tool, 2)
      assert.equal(new Set([...s.pockets, s.modal.tool]).size, 31)
    }
})
test('Graphics never trips the injected tool changer switch', () => {
  const s = panel()
  s.changerFault = 'pocket'
  assert.ok(s.start('T3 M06\nM30', true))
  s.tick(15)
  assert.equal(s.alarm, '')
  assert.equal(s.recovery, undefined)
  assert.equal(s.modal.tool, 1)
})
test('Spindle section follows 7:24 and the locked balls meet the stud shoulder', () => {
  assert.ok(Math.abs(2 * (socketRadius(0) - socketRadius(48)) - 14) < 1e-8)
  const start = drawbarPose(0)
  assert.ok(Math.abs((start.radius - 5 + 90.9 - start.ballY) / Math.SQRT2 - 2.25) < 1e-6)
  for (let i = 0; i <= 500; i++) {
    const { ballY, radius } = drawbarPose(i / 500)
    assert.ok(radius + 2.25 < socketRadius(ballY))
    assert.ok(radius - 2.25 >= 5)
    assert.ok((radius - 5 + 90.9 - ballY) / Math.SQRT2 >= 2.25 - 1e-8)
  }
  assert.ok(drawbarPose(1).radius - 2.25 > 7.5)
})
test('Return pose agrees with the approximate exposed-tool gap two seconds from the demo reference frame', () => {
  const p = exchangePose(2 / SMM.toolChange)
  const drop = SMM.maxNose + SMM.tableHeight - p.incoming.y
  assert.ok(Math.abs(drop - (530 * 22) / 198) < 12)
  assert.ok(p.carrying)
  assert.ok(Math.abs(p.incoming.x) < 1e-5)
  assert.ok(Math.abs(exchangePose(0.75).incoming.y - SMM.maxNose - SMM.tableHeight) < 1e-6)
})
test('Film resists spreading into a dry cell but can fall off a lip', () => {
  assert.equal(filmTransfer(0.03, 0, 0.03, 0), 0)
  assert.ok(filmTransfer(0.03, 0.01, 0.02, 0) === 0)
  assert.ok(filmTransfer(0.03, 0.015, 0.015, 0) > 0)
  assert.ok(filmTransfer(0.03, 0, 0.03, 1) > 0)
  assert.ok(filmTransfer(0.1, 0.02, 25, 25) <= 0.1)
})
test('Jaw motion is continuous, reversible and stops on the stock', () => {
  let gap = 0
  for (let i = 0; i < 20; i++) gap = approachGap(gap, 10, 0.01)
  assert.ok(Math.abs(gap - 3.6) < 1e-7)
  assert.equal(approachGap(gap, 10, 3), 10)
  assert.equal(approachGap(gap, 0, 3), 0)
  assert.ok(Math.abs(viseRotation(105) - viseRotation(100) + 2 * Math.PI) < 1e-8)
})
test('Reversing rotation changes tooth marks but preserves the machined shape', () => {
  const finish = (rpm: number) => {
    const s = new Stock()
    s.feedPerTooth = 0.074
    s.sweep(point(-20, 0, -2), point(15, 0, -2), 1, true, false, false, TOOLS[0], rpm)
    return s
  }
  const a = finish(6000),
    b = finish(-6000)
  assert.ok(a.marks.some((v, i) => v !== b.marks[i]))
  assert.deepEqual(a.heights, b.heights)
  assert.equal(a.removed, b.removed)
})
