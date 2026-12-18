import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Controller } from '../src/cnc/controller'
import { fixtureCAD, positionCAD, fixtureContact } from '../src/cnc/fixture'
import { TABLE_CENTER, point, DEFAULT_BLANK } from '../src/cnc/machine'
import { verify } from '../src/cnc/verify'
const box = (x0: number, x1: number, y0: number, y1: number, h: number) => ({
  attributes: {
    position: {
      array: [x0, y0, 0, x1, y0, 0, x1, y1, 0, x0, y1, 0, x0, y0, h, x1, y0, h, x1, y1, h, x0, y1, h],
    },
  },
  index: {
    array: [
      0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 2, 3, 7, 2, 7, 6, 1, 2, 6, 1, 6, 5, 3, 0, 4, 3, 4,
      7,
    ],
  },
})
const shape = fixtureCAD(
  [
    box(-32, -12, -20, 20, 160),
    box(12, 32, -20, 20, 160),
    box(-12, 12, -20, -12, 160),
    box(-12, 12, 12, 20, 160),
  ],
  'frame.step',
)
const mounted = positionCAD(shape, -160, 22.5, 0)
test('Cutter traverses a real opening, a large holder meets the rim, and the same contacts occur after rotation', () => {
  for (const a of [0, 20, 90, -170]) {
    const f = positionCAD(shape, -160, 0, a)
    const vertical = (x: number, r: number) => {
      const u = -160 + x * Math.cos((a * Math.PI) / 180),
        v = x * Math.sin((a * Math.PI) / 180)
      return fixtureContact(f, TABLE_CENTER, point(u, v, 180), point(u, v, 100), r)
    }
    assert.equal(vertical(0, 6), 1)
    assert.ok(Math.abs(vertical(0, 25) - 0.25) < 1e-5)
    assert.ok(Math.abs(vertical(20, 1) - 0.25) < 1e-5)
  }
})
test('Accessory contact above the blank is detected in verification and the live run and survives a stock change', async () => {
  const s = new Controller()
  s.installFixture(mounted)
  s.toggleVise()
  s.replaceStock(DEFAULT_BLANK)
  assert.equal(s.stock.fixture, mounted)
  const nc = 'G90 G00 X-140. Y0.\nZ-3.\nM30'
  const check = await verify(s, nc, 'fixture test')
  assert.equal(check.finished, false)
  assert.match(check.issues[0].message, /STEP fixture/)
  assert.equal(s.alarm, '')
  s.start(nc)
  s.tick(10)
  assert.match(s.alarm, /Tool contacts STEP fixture/)
  assert.ok(Math.abs(s.physical.z - 16) < 0.001)
  assert.equal(s.stock.removed, 0)
})
test('Cutter enters the opening until the holder makes contact', () => {
  const s = new Controller()
  s.installFixture(mounted)
  s.start('G00 X-160. Y0.\nZ-25.\nM30')
  s.tick(20)
  assert.match(s.alarm, /Holder contacts STEP fixture/)
  assert.ok(Math.abs(s.physical.z + 20.5) < 0.001)
})
test('Bounds forbid overlap with the original vise, OTS or table edge, and fitting below a low holder', () => {
  const s = new Controller()
  for (const x of [0, -120, 195, 450]) assert.throws(() => s.installFixture(positionCAD(shape, x, 100, 0)))
  assert.equal(s.stock.fixture, undefined)
  s.machine = { x: TABLE_CENTER.x - 140, y: TABLE_CENTER.y + 22.5, z: s.stock.origin.z + 105 }
  assert.throws(() => s.installFixture(mounted), /STEP fixture/)
  assert.equal(s.stock.fixture, undefined)
})
test('Invalid fixture inputs do not produce geometry or update machine state', () => {
  assert.throws(() => fixtureCAD([], 'empty'))
  assert.throws(() => fixtureCAD([box(-32, 32, 0, 0, 20)], 'sheet'))
  assert.throws(() => positionCAD(shape, NaN, 0, 0))
  const s = new Controller()
  s.start('G04 P2.\nM30')
  assert.throws(() => s.installFixture(mounted))
})
