import assert from 'node:assert/strict'
import { test } from 'node:test'
import * as T from 'three'
import { Controller } from '../src/cnc/controller'
import { point, TABLE_CENTER, DEFAULT_BLANK, PROBE, TOOLS } from '../src/cnc/machine'
import { setupCollision, Stock } from '../src/cnc/stock'
import { stockMesh } from '../src/scene/table'

const near = (a: number, b: number, tol = 1e-5) => assert.ok(Math.abs(a - b) < tol, a + ' instead of ' + b)
for (const mode of ['bore', 'boss'] as const)
  test('An off-center ' + mode + ' rechecks the X diameter through the measured center', () => {
    for (const inch of [true, false]) {
      const s = new Controller()
      s.setInch(inch)
      const p = s.stock
      for (let i = 0; i < p.heights.length; i++) {
        const d = Math.hypot((i % p.cols) * p.pitchX - 84, Math.floor(i / p.cols) * p.pitchY - 53)
        if (mode === 'bore' ? d < 16 : d > 16 && d < 28) p.heights[i] = -10
      }
      const g54 = { ...s.offsets.work[0] }
      assert.ok(s.measureTool(mode, 7, -4, { wcs: 56 }), s.message)
      s.tick(150)
      assert.equal(s.alarm, '')
      assert.equal(s.probeLog[0].contacts.length, 6)
      assert.match(s.probeResult, inch ? /1.2598/ : /32.000/)
      near(s.offsets.work[2].x, p.origin.x + 4)
      near(s.offsets.work[2].y, p.origin.y + 3)
      assert.deepEqual(s.offsets.work[0], g54)
    }
  })
test('A non-circular pocket fails the bore check without changing the datum', () => {
  const s = new Controller(),
    p = s.stock
  for (let i = 0; i < p.heights.length; i++)
    if (Math.abs((i % p.cols) * p.pitchX - 80) < 16 && Math.abs(Math.floor(i / p.cols) * p.pitchY - 50) < 14)
      p.heights[i] = -10
  const before = structuredClone(s.offsets)
  assert.ok(s.measureTool('bore', 3, 5, { wcs: 55 }))
  s.tick(150)
  assert.match(s.alarm, /spans differ/)
  assert.deepEqual(s.offsets, before)
  assert.equal(s.probeLog.length, 0)
})
test('Both OTS side touches move with the cutter, latch at first contact and return to neutral', () => {
  for (const inch of [false, true]) {
    const s = new Controller()
    s.setInch(inch)
    s.offsets.tools[0].diameter = 5
    assert.ok(s.measureTool('diameter'))
    const sides = new Set<number>()
    for (let i = 0; i < 2500 && s.running; i++) {
      s.tick(0.01)
      if (Math.abs(s.stylusSide) > PROBE.deflection - 1e-6) {
        assert.equal(s.stylusTravel, 0)
        assert.ok(s.probeTriggered)
        assert.equal(Math.sign(s.stylusSide), -Math.sign(s.machine.y - TABLE_CENTER.y - PROBE.y))
        assert.equal(s.offsets.tools[0].diameter, 5)
        sides.add(Math.sign(s.stylusSide))
      }
    }
    assert.equal(s.alarm, '')
    assert.equal(s.running, false)
    assert.equal(s.stylusSide, 0)
    assert.deepEqual([...sides], [1, -1])
    near(s.offsets.tools[0].diameter, TOOLS[0].diameter)
    const [left, right] = s.probeLog[0].contacts
    near(right - left, 2 * PROBE.radius + TOOLS[0].diameter)
  }
})
test('Swept CAD accounts for the offset of the fixed jaw and the height of each moving solid', () => {
  const testAt = (y: number, z: number, depth: number, liner = 0) =>
    setupCollision(
      point(TABLE_CENTER.x + 59, TABLE_CENTER.y + y, TABLE_CENTER.z + z + TOOLS[0].length),
      1,
      { ...DEFAULT_BLANK, width: 40, depth: 30 },
      { ...DEFAULT_BLANK, width: 40, depth, liner },
    )
  assert.match(testAt(-108, 116, 140, 10), /vise/)
  assert.match(testAt(-154, 108, 140, 10), /vise/)
  assert.equal(testAt(-154, 115, 140, 10), '')
  assert.equal(testAt(116, 115, 30), '')
  assert.match(testAt(116, 104, 30), /vise/)
  assert.equal(testAt(-108, 116, 30), '')
})
test('A previously rendered pocket is restored on a new mesh after practice', () => {
  const p = new Stock({ ...DEFAULT_BLANK, width: 50, depth: 45 })
  p.sweep(point(0, 0, 5), point(0, 0, -6), 1, true)
  for (let pass = 0; pass < 2; pass++) {
    const parent = new T.Group()
    const part = stockMesh(parent, p)
    part.update()
    const mesh = parent.children[0] as T.Mesh
    const positions = mesh.geometry.getAttribute('position') as T.BufferAttribute
    assert.equal(mesh.visible, true)
    assert.equal(positions.getY((p.rows * p.cols - 1) / 2), -6)
    assert.ok(positions.updateRanges.every((r) => r.count > 0))
    part.dispose()
  }
})
