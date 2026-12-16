import assert from 'node:assert/strict'
import { test } from 'node:test'
import { planProgram } from '../src/cnc/planner'
import { DEFAULT_POS, INCH } from '../src/cnc/machine'
import { Pendant } from '../src/panel/pendant'

const panel = () => new Pendant([{ name: 'metric.nc', text: 'G21 G91 G01 X2 F120.\nM30' }])
const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-8, a + ' != ' + b)

test('Setting 9 converts the control, refuses mixed units and leaves stored NC untouched', () => {
  const s = panel()
  const file = s.source
  const original = JSON.stringify(s.offsets)
  assert.ok(s.preview)
  assert.throws(() => planProgram('G00 X10.\nG20 X1.', s), /383.*Setting 9/)
  s.press('SETTING')
  s.type('1')
  s.press('ENTER')
  assert.equal(s.input, '')
  assert.equal(s.settings[9], 'INCH')
  assert.ok(!Boolean(s.preview))
  assert.equal(s.source, file)
  assert.equal(s.readout(s.offsets.work[0].x), '-8.0000')
  assert.equal(s.readout(s.offsets.work[0].y), '-7.0000')
  assert.equal(JSON.stringify(s.offsets), original)
  assert.equal(s.start(s.source), false)
  assert.match(s.alarm, /384.*Setting 9/)
  assert.deepEqual(s.machine, DEFAULT_POS)
  s.reset()
  assert.equal(s.modal.metric, false)
  assert.ok(s.start('G20 G91 G01 X1. F60.\nM30'))
  assert.equal(s.setInch(false), false)
  s.tick(3)
  near(s.machine.x, DEFAULT_POS.x + INCH)
  assert.equal(s.status, 'complete')
  assert.ok(s.setInch(false))
  near(s.preview!.end.x, s.machine.x + 2)
})

test('Setting 77 scales only integer feeds and 162 only integer positions and arc centers', () => {
  const s = panel()
  const move = (line: string) => planProgram('G91 G01 ' + line, s)
  near(move('X2 F10').end.x - DEFAULT_POS.x, 2)
  s.setSetting(162, 'OFF')
  near(move('X2 F10').end.x - DEFAULT_POS.x, 0.002)
  near(move('X2. F10').end.x - DEFAULT_POS.x, 2)
  near(planProgram('G02 I1000 J0 F100.', s).blocks[0].arc!.radius, 1)
  assert.equal(s.setSetting(77, 'INVALID'), false)
  for (const inch of [false, true]) {
    s.setInch(inch)
    const unit = inch ? INCH : 1
    const step = inch ? 0.0001 : 0.001
    near(move('X-2 F10.').end.x, DEFAULT_POS.x - 2 * unit * step)
    for (const [choice, scale] of [
      ['DEFAULT', step],
      ['INTEGER', 1],
      ['.1', 0.1],
      ['.01', 0.01],
      ['.001', 0.001],
      ['.0001', 0.0001],
    ] as const) {
      s.setSetting(77, choice)
      near(move('X1 F10').blocks[0].modal.feed, unit * 10 * scale)
      near(move('X1 F10.').blocks[0].modal.feed, unit * 10)
    }
    near(planProgram('G04 P10', s).seconds, 0.01)
    near(planProgram('G04 P10.', s).seconds, 10)
  }
})

test('Setting 40 scales geometry and wear on the LCD and retains diametric internal compensation', () => {
  const s = panel()
  s.press('OFFSET')
  s.column = 2
  assert.equal(s.offsetValue(), 12)
  s.setSetting(40, 'RADIUS')
  assert.equal(s.offsetValue(), 6)
  s.putOffset(5.25)
  s.column = 3
  s.putOffset(-0.025)
  near(s.offsetValue(), -0.025)
  near(s.offsets.tools[0].diameter, 10.5)
  near(s.offsets.tools[0].diaWear, -0.05)
  s.setSetting(40, 'DIAMETER')
  near(s.offsetValue(), -0.05)
  near(s.toolOffset(0, 0), 100)
})

test('Override locks apply to the keys and handle. Reset triggers are independent', () => {
  const s = panel()
  for (const id of [19, 20, 21] as const) s.setSetting(id, 'ON')
  s.press('-10% FEEDRATE')
  s.press('+10% SPINDLE')
  s.press('25% RAPID')
  s.press('HANDLE FEED')
  s.rotate(3)
  s.press('HANDLE SPINDLE')
  s.rotate(-3)
  const values = () => [s.feedOverride, s.spindleOverride, s.rapidOverride]
  assert.deepEqual(values(), [100, 100, 100])
  for (const id of [19, 20, 21] as const) s.setSetting(id, 'OFF')
  s.setSetting(88, 'OFF')
  const change = () => {
    s.press('-10% FEEDRATE')
    s.press('+10% SPINDLE')
    s.press('25% RAPID')
  }
  change()
  s.reset()
  assert.deepEqual(values(), [90, 110, 25])
  s.setSetting(87, 'ON')
  s.setSetting(83, 'ON')
  s.start('T31 M06\nM30', true)
  s.tick(10)
  assert.deepEqual(values(), [90, 110, 25])
  assert.ok(s.changeTool(31))
  s.tick(5)
  assert.deepEqual(values(), [100, 100, 100])
  change()
  s.start(s.source)
  s.tick(3)
  assert.deepEqual(values(), [100, 100, 100])
})
