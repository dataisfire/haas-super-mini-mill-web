import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Controller } from '../src/cnc/controller'
import { project } from '../src/cnc/project'
import { point, DEFAULT_BLANK } from '../src/cnc/machine'
import { Stock } from '../src/cnc/stock'
import { Pendant } from '../src/panel/pendant'
function finish(s: Controller) {
  for (let i = 0; i < 4000 && s.running; i++) s.tick(0.04)
  assert.equal(s.alarm, '')
  assert.equal(s.running, false)
}
for (const mode of ['corner', 'edgeX', 'edgeY', 'bore', 'boss'] as const)
  test(mode + ' touches the sampled surface, returns T1 and sets only measured axes', () => {
    for (const inch of [true, false]) {
      const s = new Controller()
      s.setInch(inch)
      const p = s.stock
      if (mode === 'bore' || mode === 'boss')
        for (let i = 0; i < p.heights.length; i++) {
          const d = Math.hypot((i % p.cols) * p.pitchX - 84, Math.floor(i / p.cols) * p.pitchY - 53)
          if (mode === 'bore' ? d < 16 : d > 16 && d < 28) p.heights[i] = -10
        }
      const datum = s.offsets.work[0]
      datum.x = datum.y = 0
      assert.ok(s.measureTool(mode, 4, 3))
      finish(s)
      const round = mode === 'boss' || mode === 'bore'
      assert.ok(Math.abs(datum.x - (mode === 'edgeY' ? 0 : p.origin.x + (round ? 4 : -80))) < 0.001)
      assert.ok(Math.abs(datum.y - (mode === 'edgeX' ? 0 : p.origin.y + (round ? 3 : -50))) < 0.001)
      assert.equal(datum.z, p.origin.z)
      assert.equal(s.modal.tool, 1)
      assert.equal(p.removed, 0)
      if (round) assert.match(s.probeResult, inch ? /1.2598/ : /32.000/)
    }
  })
test('Missing geometry and aborted contacts cannot update offsets', () => {
  const s = new Controller(),
    before = JSON.stringify(s.offsets)
  assert.equal(s.measureTool('bore'), false)
  assert.equal(s.measureTool('boss'), false)
  assert.ok(s.measureTool('corner'))
  for (let i = 0; i < 600 && !s.probeTriggered; i++) s.tick(0.05)
  assert.ok(s.probeTriggered)
  s.reset()
  assert.equal(JSON.stringify(s.offsets), before)
})
test('STEP projection preserves recessed geometry and machining removes only remaining material', () => {
  const mesh = (x: number, z: number) => ({
    attributes: { position: { array: [-x, -50, z, x, -50, z, x, 50, z, -x, 50, z] } },
    index: { array: [0, 1, 2, 0, 2, 3] },
  })
  const profile = project([mesh(80, 0), mesh(80, 26), mesh(20, 32)], 'shoulder.step')
  const s = new Controller()
  s.toggleVise()
  assert.ok(s.replaceStock(DEFAULT_BLANK, profile))
  assert.equal(s.stock.sample(65, 0)?.z, -6)
  assert.equal(s.stock.sample(0, 0)?.z, 0)
  s.stock.sweep(point(65, 0, 1), point(65, 0, -5), 1, true)
  assert.equal(s.stock.removed, 0)
  s.stock.sweep(point(65, 0, -5), point(65, 0, -8), 1, true)
  assert.ok(s.stock.removed > 0)
  assert.throws(() => project([mesh(160, 0), mesh(160, 32)], 'large.step'))
})
test('Short rear outlet clears the retired hose path and stops a plunge at the measured tip', () => {
  const stock = new Stock()
  assert.equal(stock.sweep(point(-187, -185, 170), point(-187, -185, -142), 1, false), undefined)
  const h = stock.sweep(point(-146, -122, 160), point(-146, -122, -142), 1, false)!
  assert.match(h.reason, /Coolant tip contacts stock/)
  assert.ok(Math.abs(160 - 302 * h.at + 125.06) < 0.001)
  assert.ok(h.headHit && h.headHit.z < -95)
})
test('Current Commands cycles through codes, pockets, timers and macro variables', () => {
  const s = new Pendant([{ name: 'test.nc', text: 'M30' }])
  for (const i of [0, 1, 2, 3, 0]) {
    s.press('CURRENT COMMANDS')
    assert.equal(s.currentTab, i)
  }
})
test('Positive edges and all remaining outside corners set the chosen face', () => {
  for (const mode of ['right', 'rear', 'rearRight', 'frontRight', 'rearLeft'] as const) {
    const s = new Controller()
    assert.ok(s.measureTool(mode))
    finish(s)
    const datum = s.offsets.work[0]
    const x = mode === 'rear' ? 0 : mode === 'rearLeft' ? -80 : 80
    const y = mode === 'right' ? 0 : mode === 'frontRight' ? -50 : 50
    assert.ok(Math.abs(datum.x - s.stock.origin.x - x) < 0.001)
    assert.ok(Math.abs(datum.y - s.stock.origin.y - y) < 0.001)
  }
})
