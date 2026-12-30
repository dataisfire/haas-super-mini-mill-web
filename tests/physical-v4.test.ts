import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Group, Vector3 } from 'three'
import { Pendant } from '../src/panel/pendant'
import { Stock } from '../src/cnc/stock'
import { point, TOOLS } from '../src/cnc/machine'
import { snapshot, restoreJob } from '../src/cnc/jobs'
import { floodFittings, floodHardware } from '../src/scene/floodHardware'
import { aimedOutlet, swivels, swivelHardware } from '../src/scene/swivel'
import { beltPoint, loop } from '../src/scene/belt'
import { camLift } from '../src/scene/smtc'

const panel = () => new Pendant([{ name: 'O7913.nc', text: 'M30' }])
test('Cam starts and ends at rest and never reverses during lift', () => {
  assert.equal(camLift(-1), 0)
  assert.equal(camLift(2), 1)
  assert.ok(camLift(0.001) < 1e-8 && 1 - camLift(0.999) < 1e-8)
  for (let i = 0; i < 1000; i++) assert.ok(camLift(i / 1000) <= camLift((i + 1) / 1000))
})
test('Drive stripe travels at pitch speed in both directions through both tangencies', () => {
  for (let i = -2000; i < 2000; i++) {
    const s = (i * loop) / 1000,
      [x, z] = beltPoint(s),
      [a, b] = beltPoint(s + 0.1),
      [u, v] = beltPoint(s + loop)
    assert.ok(Math.abs(Math.hypot(x - a, z - b) - 0.1) < 1e-6)
    assert.ok(Math.hypot(x - u, z - v) < 1e-8)
  }
})
test('Each mesh outlet follows its own jet at both stops and returns without drift', () => {
  const root = new Group(),
    body = floodHardware(root)
  floodFittings(root, body)
  const adjust = swivelHardware(root),
    p = body.geometry.attributes.position
  const before = p.array.slice()
  swivels.forEach(({ origin, pivot, axis }, i) => {
    const aim = swivels.map(() => 0)
    for (const bias of [-15, 15, 0]) {
      aim[i] = bias
      adjust(aim)
      const tip = aimedOutlet(i, bias)
      assert.ok(Math.abs(tip.distanceTo(pivot) - origin.distanceTo(pivot)) < 1e-7)
      let count = 0
      for (let j = 0; j < p.count; j++) {
        const start = new Vector3().fromArray(before, 3 * j)
        if (start.distanceTo(origin) > 4) continue
        const goal = start
          .sub(origin)
          .applyAxisAngle(axis, bias * 0.006)
          .add(tip)
        assert.ok(goal.distanceTo(new Vector3().fromBufferAttribute(p, j)) < 0.0001)
        count++
      }
      assert.ok(count > 3)
    }
    assert.deepEqual(p.array, before)
  })
})
test('Centered tip keeps its measured stop, adjusted tip reserves its sweep', () => {
  const hit = (aim: number[]) =>
    new Stock().sweep(point(161, -65, 60), point(161, -65, -38), 0, true, false, false, undefined, 0, aim)!
  const neutral = hit([0, 0, 0, 0, 0])
  assert.match(neutral.reason, /Coolant tip/)
  assert.ok(Math.abs(neutral.at * 98 - 85.04) < 0.001)
  assert.ok(hit([15, 15, 15, 15, 15]).at < neutral.at)
})
test('RESET during ATC requires recovery and preserves every tool identity', () => {
  const s = panel()
  const tools = s.pockets.slice()
  s.press('ATC FWD')
  s.tick(2)
  assert.ok(s.toolChange > 0 && s.toolChange < 1)
  s.press('RESET')
  assert.ok(s.recovery)
  assert.equal(s.start('T2 M06'), false)
  s.press('RECOVER')
  assert.ok(s.recoveryPage)
  s.utilities.air = 30
  s.press('A')
  assert.ok(s.recovery)
  s.utilities.air = 90
  s.press('A')
  assert.equal(s.recovery, undefined)
  assert.equal(s.modal.tool, 1)
  assert.deepEqual(s.pockets, tools)
  s.press('E')
  assert.equal(s.recoveryPage, false)
  assert.ok(s.start('T2 M06'), s.message)
  s.tick(8)
  assert.equal(s.modal.tool, 2)
  assert.equal(new Set([...s.pockets, s.modal.tool]).size, 31)
})
test('The two hold-downs and parallels independently block clamping', () => {
  const s = panel()
  assert.equal(s.adjustMount(0), false)
  assert.ok(s.toggleVise())
  for (const index of [0, 1, 2]) {
    assert.ok(s.adjustMount(index))
    assert.match(s.seatingIssue, index === 2 ? /parallel/ : /bolt/)
    assert.equal(s.toggleVise(), false)
    assert.ok(s.adjustMount(index))
  }
  assert.ok(s.toggleVise())
  assert.equal(s.seatingIssue, '')
})
test('Feed and cutter shape affect finish without changing the metrology', () => {
  for (const kind of ['Drill', 'Chamfer Mill', 'Ball Mill'] as const) {
    const cut = (feed: number) => {
      const s = new Stock()
      s.feedPerTooth = feed
      const tool = { ...TOOLS[0], kind, diameter: 10, flutes: 2 }
      const x = kind === 'Drill' ? 0 : 8
      s.sweep(point(-x, 0, -2), point(x, 0, -4), 1, true, false, false, tool, 3000)
      assert.ok(s.cutting)
      assert.equal(s.lastCut?.flutes, 2)
      return s
    }
    const a = cut(0.02),
      b = cut(0.095)
    assert.deepEqual(a.heights, b.heights)
    assert.equal(a.removed, b.removed)
    assert.ok(b.marks.some((x, i) => a.marks[i] !== x))
  }
})
test('Washing removes residue and prints but leaves wear in the saved job', () => {
  const s = panel()
  s.realism.advance(600, 4500, 0.6, true, true)
  s.realism.touches = 1
  const wear = s.realism.scuff
  assert.ok(wear > 0 && s.realism.soil > 0)
  s.realism.clean()
  assert.equal(s.realism.soil + s.realism.touches, 0)
  const v = snapshot(s)
  const other = panel()
  restoreJob(other, v)
  assert.equal(other.realism.scuff, wear)
})

test('Belt travel includes full revolutions when the orientation display wraps', () => {
  const s = panel()
  assert.ok(s.start('S3600 M03\nG04 P4.\nM05\nM30'))
  s.tick(3)
  assert.ok(s.spindleTravel > 360 * 10)
  assert.ok(Math.abs((s.spindleTravel % 360) - s.spindleAngle) < 1e-6)
})
