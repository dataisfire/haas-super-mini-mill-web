import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Pendant } from '../src/panel/pendant'
import { contactAreas, reorient, turns } from '../src/cnc/operations'
import { encodeProject, decodeProject } from '../src/cnc/projects'
import { restoreJob } from '../src/cnc/jobs'
import { gauge } from '../src/cnc/gauges'
import { jetAim } from '../src/scene/flow'
import { proximity } from '../src/cnc/proximity'
import { wayY } from '../src/scene/spindle'
import { point, TOOLS, SMM } from '../src/cnc/machine'
import { exchangePose } from '../src/scene/smtc'
const machine = () => new Pendant([{ name: 'part.nc', text: 'M30' }])
test('Project carries machined geometry, retained chips, coolant, nozzles and tool wear', () => {
  const s = machine()
  s.stock.sweep(point(0, 0, 1), point(0, 0, -3), 1, true)
  s.stock.retainedWater = new Float32Array([0.125])
  s.stock.retainedChips = { table: [1, 2, 3, 0, 1, 0, 1] }
  s.dynamics.rack[0].used = 0.33
  s.realism.nozzle[3] = -5
  const data = encodeProject(s)
  const t = machine()
  restoreJob(t, decodeProject(data))
  assert.deepEqual(t.stock.heights, s.stock.heights)
  assert.deepEqual(t.stock.retainedChips, s.stock.retainedChips)
  assert.equal(t.stock.retainedWater?.[0], 0.125)
  assert.equal(t.dynamics.rack[0].used, 0.33)
  assert.equal(t.realism.nozzle[3], -5)
  assert.throws(() => decodeProject('{}'))
})
test('Optical or contamination alarms discard incomplete probe writes', () => {
  for (const k of ['obstructed', 'dirtyProbe', 'battery'] as const) {
    const s = machine(),
      prior = structuredClone(s.offsets)
    assert.ok(s.measureTool('length'))
    if (k === 'battery') s.realism.battery = 0
    else s.realism[k] = true
    s.tick(5)
    assert.match(s.alarm, /probe/i)
    assert.deepEqual(s.offsets, prior)
  }
})
test('Center relief changes contact and a flipped bore retains the original void', () => {
  const { stock } = machine()
  const normal = contactAreas(stock)
  const relieved = contactAreas(stock, { ...stock.blank, liner: 6, relief: 40 })
  assert.ok(Math.abs(normal.sides[0].jaw - relieved.sides[0].jaw - 40 * normal.grip) < 0.01)
  stock.sweep(point(0, 0, 1), point(0, 0, -3), 1, true)
  const x = Math.floor(stock.cols / 2),
    y = Math.floor(stock.rows / 2)
  const a = gauge(stock, x, y)
  assert.equal(a.depth, 3)
  assert.equal(a.diameters.length, 8)
  const other = reorient(stock, turns[1])
  assert.equal(gauge(other, x, y).thickness, stock.height - 3)
  assert.deepEqual(reorient(other, turns[1]).heights, stock.heights)
})
test('Only adjusted jet moves and nearest jaw clearance resolves in XYZ', () => {
  const s = machine()
  const a = jetAim(s)
  s.realism.nozzle[1] = 5
  assert.equal(jetAim(s, 1).length, a.length - 5)
  assert.deepEqual(jetAim(s), a)
  const hit = proximity(s.stock, point(0, s.stock.halfY, 117.5 - s.stock.top + 2), TOOLS[0])
  assert.equal(hit.distance, 2)
  assert.match(hit.label, /fixed jaw/)
})
test('Ten Z leaves retain overlap and changer gates clear both pocket strokes', () => {
  for (let i = 0; i <= 100; i++) {
    const z = (-SMM.travel.z * i) / 100
    for (let j = 1; j < 10; j++) assert.ok(wayY(z, j) - wayY(z, j - 1) < 92 && wayY(z, j) > wayY(z, j - 1))
    const p = exchangePose(i / 100)
    if (p.tip < Math.PI / 2) assert.equal(p.doors, 1)
  }
})

test('A stopped rapid retains the first stock contact and its NC block', () => {
  const s = machine()
  s.start('G90 G54 G0 X0. Y0.\nG0 Z-3.')
  s.tick(20)
  assert.ok(s.collision)
  assert.ok(s.stock.witness)
  assert.equal(s.stock.witness.at.z, 0)
  const stop = s.recording?.frames.at(-1)
  assert.match(stop?.source ?? '', /G0 Z-3/)
  assert.ok(stop?.witness)
})
test('Opted-in thread mill records pitch from a full XY helix', () => {
  const s = machine(),
    old = TOOLS[0]
  try {
    TOOLS[0] = { ...old, threadMill: true }
    s.start('G90 G17 G54 G0 X2. Y0.\nS2000 M03\nG1 Z-1. F100.\nG03 I-2. J0. Z-2. F200.\nM30')
    s.tick(50)
    assert.equal(s.alarm, '')
    assert.equal(s.stock.threads.length, 1)
    const t = s.stock.threads[0]
    assert.ok(Math.abs(t.x) + Math.abs(t.y) < 0.001)
    assert.ok(Math.abs(Math.abs(t.pitch) - 1) < 0.001)
  } finally {
    TOOLS[0] = old
  }
})
