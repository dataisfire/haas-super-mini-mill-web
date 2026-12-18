import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Pendant, macroNumber } from '../src/panel/pendant'
import { Handwheel } from '../src/panel/handwheel'
const panel = () => new Pendant([{ name: 'test.nc', text: 'G91 G00 X#1 Y#100\nM30' }])
const openMacros = (s: Pendant) => {
  for (let i = 0; i < 4; i++) s.press('CURRENT COMMANDS')
  assert.equal(s.macroPage, true)
}
test('Handwheel crosses either seam, handles partial reversals and ignores jumps across the hub', () => {
  for (const n of [7, 24, 72, 100, 300]) {
    const h = new Handwheel()
    let ticks = 0
    const step = (i: number) => {
      const angle = (2 * Math.PI * i) / n
      ticks += h.move(Math.cos(angle), Math.sin(angle))
    }
    for (let i = 0; i <= n; i++) step(i)
    assert.equal(ticks, 100)
    for (let i = n; i >= 0; i--) step(i)
    assert.equal(ticks, 0)
    assert.equal(h.move(0.01, 0.01), 0)
    assert.equal(h.move(-1, 0), 0)
  }
})
test('NGC macro search, alias, entry, clear choices and local input reach the running program', () => {
  const s = panel()
  openMacros(s)
  const type = (input: string, key = 'ENTER') => {
    s.type(input)
    s.press(key)
  }
  type('7.25')
  type('100', 'DOWN')
  assert.equal(macroNumber(s.macroIndex), 10100)
  type('-2')
  assert.equal(s.macroValue(s.macroIndex), -2)
  type('999999.01')
  assert.equal(s.variables[10100], -2)
  s.press('ORIGIN')
  s.press('CANCEL')
  assert.equal(s.variables[10100], -2)
  const { x, y } = s.machine
  s.cycle()
  s.tick(2)
  assert.equal(s.machine.x, x + 7.25)
  assert.equal(s.machine.y, y - 2)
  s.press('ORIGIN')
  s.press('2')
  assert.equal(s.variables[10100], 0)
  assert.equal(s.variables[1], 7.25)
  s.press('ORIGIN')
  s.press('3')
  assert.equal(s.variables[1], 0)
  assert.equal(Object.keys(s.variables).length, 1033)
  s.press('END')
  assert.equal(macroNumber(s.macroIndex), 10999)
})
test('G65 local frame is visible in the subroutine and never overwrites the caller', () => {
  const s = new Pendant([
    { name: 'first.nc', text: '#1=4\nG65 P9 A7.\nM00\nM30' },
    { name: 'op.nc', text: 'O00009\n#1=#1+2\n#101=#1\nG04 P2.\nM99' },
  ])
  s.cycle()
  s.tick(0.5)
  assert.equal(s.block?.file, 'op.nc')
  assert.equal(s.macroValue(0), 9)
  assert.equal(s.variables[1], 4)
  assert.equal(s.variables[10101], 9)
  s.tick(3)
  assert.equal(s.macroValue(0), 4)
})
test('Alarm history retains source, stop position and searches after RESET', () => {
  const s = new Pendant([
    { name: 'test.nc', text: 'M98 P15' },
    { name: 'op.nc', text: 'O00015\nG01 Z999. F10.\nM99' },
  ])
  s.cycle()
  assert.equal(s.history[0].file, 'op.nc')
  assert.equal(s.history[0].line, 1)
  const x = s.machine.x
  s.press('RESET')
  s.machine.x -= 2
  s.fault('New alarm')
  s.press('RESET')
  s.press('ALARMS')
  s.type('OP.NC')
  s.press('F1')
  assert.equal(s.alarmTab, 2)
  assert.equal(s.alarmIndex, 1)
  assert.equal(s.history[s.alarmIndex].machine.x, x)
  s.press('LEFT')
  s.type('CHECK VISE')
  s.press('POWER OFF')
  s.press('POWER ON')
  assert.equal(s.memo, 'CHECK VISE')
  s.press('POSITION')
  for (let i = 0; i < 3; i++) s.press('RIGHT')
  assert.equal(s.posTab, 4)
})
