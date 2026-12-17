import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Controller } from '../src/cnc/controller'
import { Pendant } from '../src/panel/pendant'
import { TOOLS, PROBE, TABLE_CENTER, DEFAULT_BLANK } from '../src/cnc/machine'
const finish = (s: Controller) => {
  for (let i = 0; i < 5000 && s.running; i++) s.tick(0.2)
  assert.equal(s.alarm, '', 'T' + s.modal.tool + ' ' + s.unit + ' ' + JSON.stringify(s.physical))
  assert.equal(s.running, false)
}
test('OTS measures every loaded tool in metric and inch modes without changing tool diameter or work offsets', () => {
  for (const inch of [false, true]) {
    const s = new Controller()
    s.mode = 'MDI'
    s.setInch(inch)
    for (let i = 1; i <= TOOLS.length; i++) {
      if (i !== s.modal.tool) {
        assert.ok(s.changeTool(i))
        finish(s)
      }
      const offsets = JSON.stringify(s.offsets.work)
      s.offsets.tools[i - 1].length = 1
      s.offsets.tools[i - 1].wear = 0.5
      s.offsets.tools[i - 1].diaWear = 0.25
      assert.ok(s.measureTool(), s.message)
      const contact = s.plan!.blocks.flatMap((b) => b.segments).find((seg) => seg.kind === 'feed')!
      assert.ok(Math.abs(contact.to.x - TABLE_CENTER.x - PROBE.x) < 1e-6)
      assert.ok(Math.abs(contact.to.y - TABLE_CENTER.y - PROBE.y) < 1e-6)
      finish(s)
      assert.equal(s.offsets.tools[i - 1].length, TOOLS[i - 1].length)
      assert.equal(s.offsets.tools[i - 1].wear, 0)
      assert.equal(s.offsets.tools[i - 1].diaWear, 0.25)
      assert.equal(JSON.stringify(s.offsets.work), offsets)
      assert.equal(new Set([s.modal.tool, ...s.pockets]).size, 31)
    }
  }
})
test('Probe hold/resume, door interlock and RESET cancel preserve the pending offset', () => {
  for (const action of ['hold', 'reset', 'estop', 'power', 'door'] as const) {
    const s = new Controller()
    s.offsets.tools[0].length = 77
    assert.ok(s.measureTool())
    for (let i = 0; i < 1000 && s.segment?.kind !== 'feed'; i++) s.tick(0.01)
    assert.equal(s.segment?.kind, 'feed')
    if (action === 'hold') s.hold()
    if (action === 'reset') s.reset()
    if (action === 'estop') s.eStop()
    if (action === 'power') s.power(false)
    if (action === 'door') s.toggleDoor()
    const position = { ...s.machine }
    s.tick(30)
    assert.deepEqual(s.machine, position)
    assert.equal(s.offsets.tools[0].length, 77)
    if (action === 'hold' || action === 'door') {
      if (action === 'door') {
        s.toggleDoor()
        s.tick(1)
      }
      assert.ok(s.start(''))
      finish(s)
      assert.equal(s.offsets.tools[0].length, 100)
    }
  }
})
test('All corners of the supported stock size range retain independent offsets and a fixed rear face', () => {
  for (const width of [40, 240])
    for (const depth of [30, 140])
      for (const height of [20, 80]) {
        const s = new Controller()
        s.mode = 'MDI'
        assert.ok(s.home())
        finish(s)
        const offsets = JSON.stringify(s.offsets)
        assert.ok(s.toggleVise())
        assert.ok(s.replaceStock({ ...DEFAULT_BLANK, width, depth, height }), s.message)
        assert.equal(JSON.stringify(s.offsets), offsets)
        assert.ok(s.measureTool(), s.message)
        finish(s)
      }
})
test('Unfitted rotary, auxiliary coolant and programmable coolant keys give feedback without motion', () => {
  const s = new Pendant([{ name: 'test.nc', text: 'M30' }])
  for (const key of ['+A/C', '-A/C', 'AUX CLNT', 'CLNT UP', 'CLNT DOWN']) {
    const p = { ...s.machine }
    s.press(key)
    assert.match(s.message, /Unavailable/)
    assert.deepEqual(s.machine, p)
  }
})
test('OTS deflects at contact, stays depressed through hold and releases on retract', () => {
  const s = new Controller()
  assert.equal(s.stylusTravel, 0)
  assert.ok(s.measureTool())
  for (let i = 0; i < 2000 && s.stylusTravel < PROBE.deflection - 1e-7; i++) s.tick(0.01)
  assert.ok(Math.abs(s.stylusTravel - PROBE.deflection) < 1e-7)
  assert.ok(s.probing)
  s.hold()
  const held = s.stylusTravel
  s.tick(1)
  assert.equal(s.stylusTravel, held)
  assert.ok(s.start(''))
  finish(s)
  assert.equal(s.stylusTravel, 0)
  assert.equal(s.probing, false)
})
