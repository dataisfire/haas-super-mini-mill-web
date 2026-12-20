import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Controller } from '../src/cnc/controller'
import {
  AXES,
  DEFAULT_POS,
  INCH,
  ORIGIN,
  SLOT_CENTERS,
  SMM,
  TABLE_CENTER,
  TOOLS,
  initialPockets,
  outOfRange,
  point,
} from '../src/cnc/machine'
import { planProgram, ProgramError } from '../src/cnc/planner'
import { Pendant } from '../src/panel/pendant'
import { Stock, setupCollision } from '../src/cnc/stock'
import { DEFAULT_BLANK, HOLDER } from '../src/cnc/machine'
import { exchangePose } from '../src/scene/smtc'

const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-7, a + ' != ' + b)
const panel = () => new Pendant([{ name: 'test.nc', text: 'S12000 M03\nM30' }])
const allTools = Array.from({ length: 31 }, (_, i) => i + 1)

test('Super Mini Mill dimensions agree with the nominal inch sheet and the layout drawing', () => {
  for (const a of AXES) near(SMM.travel[a] / INCH, { x: 16, y: 14, z: 15 }[a])
  near(SMM.maxNose - SMM.travel.z, SMM.minNose)
  near(SMM.maxNose / INCH, 19)
  near(SMM.minNose / INCH, 4)
  near(SMM.table.width / INCH, 36)
  near(SMM.table.depth / INCH, 12)
  assert.deepEqual(SLOT_CENTERS, [-110, 0, 110])
  assert.ok(SMM.table.slot >= 15.9 && SMM.table.slot <= 16)
  assert.equal(SMM.tableHeight, 855)
  assert.equal(SMM.layout.drumDiameter, 641)
  assert.equal(SMM.layout.armReach * 2, 530)
  assert.deepEqual(TABLE_CENTER, point(-203.2, -177.8, -482.6))
  assert.deepEqual(ORIGIN, point(-203.2, -155.3, -338.6))
  const s = new Controller()
  assert.deepEqual(s.physical, point(0, 0, 70))
  assert.deepEqual(s.machine, DEFAULT_POS)
  assert.equal(SMM.pockets, 30)
  assert.equal(TOOLS.length, 31)
  assert.equal(new Set([...initialPockets(), s.modal.tool]).size, 31)
  assert.ok(TOOLS.every((t) => t.length <= SMM.toolLimit.length && t.diameter <= SMM.toolLimit.diameter))
})

test('G20 and G21 can reach each axis end, but not one more thousandth of a millimeter', () => {
  for (const a of AXES) {
    const key = a.toUpperCase()
    const s = new Controller()
    for (const scale of [1, INCH]) {
      s.setInch(scale === INCH)
      const prefix = (scale === 1 ? 'G21' : 'G20') + ' G90 G53 G00 ' + key
      const travel = { x: 406.4, y: 355.6, z: 381 }[a]
      const end = planProgram(prefix + (-travel / scale).toFixed(4), s).end
      near(end[a], -travel)
      assert.equal(outOfRange(end), undefined)
      assert.throws(() => planProgram(prefix + ((-travel - 0.001) / scale).toFixed(7), s), ProgramError)
      assert.throws(() => planProgram(prefix + '0.001', s), ProgramError)
    }
    s.setInch(false)
    s.mode = 'JOG'
    s.axis = a
    s.machine = point(-390, -10, 0) // rear left, clear of both coolant hoses
    s.jog(-1000)
    near(s.machine[a], -SMM.travel[a])
    s.jog(1000)
    near(s.machine[a], 0)
  }
})

test('G00 runs axes independently at 1,200 ipm, G01 interpolates at the vector feed', () => {
  const s = new Controller()
  const p = planProgram('G91 G00 X100 Y-25 Z50', s)
  const parts = p.blocks[0].segments
  assert.equal(parts.length, 3)
  near(p.seconds, 100 / ((1200 * INCH) / 60) + 0.1)
  for (let i = 0; i < 3; i++) {
    const t = [25, 50, 100][i]
    near(parts[i].to.x, DEFAULT_POS.x + t)
    near(parts[i].to.y, DEFAULT_POS.y - 25)
    near(parts[i].to.z, DEFAULT_POS.z + Math.min(t, 50))
  }
  const g1 = planProgram('G91 G01 X100 Y-25 Z50 F600', s)
  assert.equal(g1.blocks[0].segments.length, 1)
  near(g1.seconds, Math.hypot(100, 25, 50) / 10)
  s.rapidOverride = 50
  s.start('G91 G00 X100 Y-25 Z50')
  s.tick(2 * Math.sqrt(20 / 5080))
  near(s.toGo.x, 90)
  near(s.toGo.z, 40)
  near(s.feed, 30 * Math.sqrt(20 * 5080))
  s.tick(2)
  near(s.elapsed, 2 * p.seconds)
})

test('Spindle options, manual spindle, validation and override ceilings agree', () => {
  const s = panel()
  assert.equal(s.preview, null)
  assert.equal(s.manualSpindle(1, 10001), false)
  assert.ok(s.manualSpindle(1, 10000))
  s.spindleOverride = 150
  assert.equal(s.rpm, 10000)
  assert.equal(s.configureSpindle(15000), false)
  s.manualSpindle(0)
  assert.ok(s.configureSpindle(15000))
  assert.ok(s.preview)
  assert.ok(s.start('S14000 M03\nG1 X100 F21000\nM30'))
  s.feedOverride = 200
  s.tick(0.01)
  assert.equal(s.rpm, 15000)
  near(s.actualRpm, 60)
  near(s.feed, 0)
  s.tick(2.58)
  near(s.actualRpm, 15000)
  near(s.feed, 833 * INCH)
  s.hold()
  assert.equal(s.configureSpindle(10000), false)
  s.reset()
  assert.throws(() => planProgram('S15001', s), ProgramError)
  s.setInch(true)
  assert.ok(planProgram('G20 G1 F833 X1.', s))
  assert.throws(() => planProgram('G20 G1 F833.1 X1.', s), ProgramError)
  assert.ok(s.configureSpindle(10000))
  assert.equal(s.preview, null)
})

test('M06 exchanges tools in the requested physical pocket and keeps 31 unique tool IDs', () => {
  const s = new Controller()
  s.mode = 'MDI'
  for (const n of [31, 2, 1, 3, 31, 30, 1]) {
    const slot = s.pockets.indexOf(n)
    const old = s.modal.tool
    const before = s.pockets.slice()
    const text = 'T' + n + ' M06'
    const p = planProgram(text, s)
    assert.equal(p.blocks[0].segments.at(-1)?.seconds, 2.8)
    assert.deepEqual(s.pockets, before)
    assert.ok(s.start(text))
    s.tick(1.5)
    assert.equal(s.activePocket, slot + 1)
    assert.equal(s.modal.tool, old)
    assert.deepEqual(s.pockets, before)
    s.tick(5)
    assert.equal(s.modal.tool, n)
    assert.equal(s.modal.h, n)
    assert.equal(s.pockets[slot], old)
    assert.deepEqual(
      [s.modal.tool, ...s.pockets].sort((a, b) => a - b),
      allTools,
    )
    assert.equal(s.machine.z, 0)
  }
})

test('Pre-call respects work offset, stop, slash and 80-line boundaries', () => {
  const s = new Controller()
  const first = (text: string) => planProgram('G1 X5 F100\n' + text + '\nT31 M06', s).blocks[0].preCall
  assert.equal(first('G1 X10'), 31)
  for (const barrier of ['G55', 'M00', 'M01', '/G1 X4', '\n'.repeat(80)])
    assert.equal(first(barrier), undefined)
  s.start('T31\nG4 P1.0\nT31 M06')
  s.tick(0.2)
  assert.equal(s.activePocket, 30)
  assert.equal(s.modal.tool, 1)
  assert.deepEqual(s.pockets, initialPockets())
  s.tick(2)
  s.eStop()
  assert.deepEqual(s.pockets, initialPockets())
  assert.equal(s.modal.tool, 1)
})

test('Graphics, validation and changing dimensions never exchange tools. T, H and D can reach 31', () => {
  const s = panel()
  const program = 'T31 M06\nG43 H31 Z20.\nG01 G41 D31 X20. F500\nX40.\nG40 X60.\nM30'
  assert.ok(s.start(program, true))
  s.tick(30)
  assert.deepEqual(s.pockets, initialPockets())
  assert.equal(s.modal.tool, 1)
  assert.equal(s.activePocket, 1)
  for (const bad of ['T32 M06', 'G43 H32', 'G01 G41 D32 X20. F500']) {
    assert.throws(() => planProgram(bad, s), ProgramError)
  }
  s.press('OFFSET')
  s.press('END')
  assert.equal(s.row, 30)
  s.press('MDI')
  s.type('P30')
  s.press('ATC FWD')
  s.tick(5)
  assert.equal(s.modal.tool, 31)
  s.press('ATC FWD')
  s.tick(5)
  assert.equal(s.modal.tool, 1)
  s.restore()
  assert.deepEqual(s.pockets, initialPockets())
})

test('Inch display scales handle increments and offset input once without changing physical positions', () => {
  const s = panel()
  const start = s.physical
  assert.ok(s.setInch(true))
  assert.equal(s.readout(25.4), '1.0000')
  s.press('HANDLE JOG')
  s.press('.01 10.')
  s.rotate(10)
  near(s.physical.x - start.x, 2.54)
  s.press('OFFSET')
  s.press('OFFSET')
  s.type('-8')
  s.press('ENTER')
  near(s.offsets.work[0].x, -203.2)
  const before = s.machine
  s.setInch(false)
  assert.deepEqual(s.machine, before)
  near(s.work.x, 2.54)
})

test('A deep plunge stops at the holder and clips the cut even within one frame', () => {
  const blank = { ...DEFAULT_BLANK, height: 80 }
  const a = new Stock(blank),
    b = new Stock(blank)
  const depth = TOOLS[0].length - HOLDER.collet.projection
  const hit = a.sweep(point(0, 0, 5), point(0, 0, -65), 1, true)!
  assert.match(hit.reason, /Holder contacts stock/)
  assert.ok(Math.abs((5 + depth) / 70 - hit.at) < 1e-6)
  assert.equal(a.sample(0, 0)?.z, -depth)
  for (let i = -5; i < 65; i++) {
    const stop = b.sweep(point(0, 0, -i), point(0, 0, -i - 1), 1, true)
    if (stop) {
      assert.equal(stop.reason, hit.reason)
      assert.ok(Math.abs(i + stop.at - depth) < 1e-6)
      break
    }
  }
  near(a.removed, b.removed)
  // During a rapid the cutter reaches the part first.
  const rapid = new Stock(blank).sweep(point(0, 0, 5), point(0, 0, -65), 1, false)!
  assert.match(rapid.reason, /Stock contact without cutting/)
  assert.ok(Math.abs(rapid.at - 5 / 70) < 1e-6)
})

test('The collet can enter a machined pocket, but its wall and vise still stop a side move', () => {
  const stock = new Stock({ ...DEFAULT_BLANK, height: 80 })
  for (let y = -20; y <= 20; y += 8) {
    assert.equal(stock.sweep(point(-20, y, -22), point(20, y, -22), 1, true), undefined)
  }
  // A 50 mm ER32 nut clips the scalloped edge of the original 40 mm pocket.
  assert.match(stock.sweep(point(), point(0, 0, -40), 1, true)!.reason, /Holder contacts stock/)
  for (let y = -24; y <= 24; y += 6) stock.sweep(point(-24, y, -22), point(24, y, -22), 1, true)
  assert.equal(stock.sweep(point(), point(0, 0, -40), 1, true), undefined)
  const wall = stock.sweep(point(0, 0, -40), point(35, 0, -40), 1, true)!
  assert.match(wall.reason, /Holder contacts stock/)
  assert.ok(wall.at > 0 && wall.at < 0.3)
  // The back of the jaw body is lower than the hardened jaw plate.
  const shallow = new Stock().sweep(point(130, 100, -65), point(75, 100, -65), 1, true)!
  near(Math.round(130 - 55 * shallow.at), 82)
  const jaw = new Stock().sweep(point(130, 100, -74), point(75, 100, -74), 1, true)!
  assert.match(jaw.reason, /Holder contacts vise/)
  assert.ok(Math.abs(130 - 55 * jaw.at - (76 + HOLDER.nut.radius)) < 1e-5)
})

test('Outboard stock setup and empty spindle motions check more than the cutter tip', () => {
  const machine = point(ORIGIN.x + 95, ORIGIN.y, ORIGIN.z + TOOLS[0].length - 30)
  assert.equal(setupCollision(machine, 1, DEFAULT_BLANK), '')
  assert.match(
    setupCollision(machine, 1, DEFAULT_BLANK, { ...DEFAULT_BLANK, height: 40 }),
    /Holder overlaps the new stock/,
  )
  const nose = new Stock().sweep(point(130, 0, 60), point(130, 0, -5), 0, true)!
  assert.match(nose.reason, /Spindle nose contacts stock/)
  near(Math.round(60 - 65 * nose.at), 0)
  const nozzle = new Stock().sweep(point(161, -65, 60), point(161, -65, -38), 0, true)!
  assert.match(nozzle.reason, /Coolant tip contacts stock/)
  assert.ok(Math.abs(60 - 98 * nozzle.at + 25.04) < 0.001)
  assert.ok(nozzle.headHit && nozzle.headHit.x < -90)
  const empty = new Stock().sweep(point(0, 75, 1), point(0, 75, -5), 0, true)!
  assert.match(empty.reason, /Spindle nose contacts stock/)
  assert.ok(Math.abs(empty.at - 1 / 6) < 1e-6)
})

test('SMTC arm extracts both tools, exchanges about the fixed pivot and seats on each centerline', () => {
  const grab = exchangePose(0.39),
    release = exchangePose(0.75)
  const gauge = SMM.tableHeight + SMM.maxNose
  near(grab.outgoing.x, 0)
  near(grab.outgoing.z, 0)
  near(grab.outgoing.y, gauge)
  near(grab.outgoing.distanceTo(release.incoming), 0)
  near(grab.incoming.distanceTo(release.outgoing), 0)
  assert.ok(grab.carrying && !grab.swapped)
  assert.ok(!release.carrying && release.swapped)
  for (let i = 48; i <= 66; i++) {
    const p = exchangePose(i / 100)
    near(p.tip, 0)
    near(p.height, SMM.tableHeight + SMM.layout.armSwing)
    near(p.outgoing.y, gauge - 112)
    near(p.incoming.distanceTo(p.outgoing), 530)
    near(p.outgoing.x + p.incoming.x, grab.incoming.x)
    near(p.outgoing.z + p.incoming.z, grab.incoming.z)
    assert.ok(p.yaw >= grab.yaw && p.yaw <= release.yaw)
  }
  near(release.yaw - grab.yaw, Math.PI)
  near(exchangePose(0).tip, Math.PI / 2)
  near(exchangePose(1).tip, Math.PI / 2)
})

test('A P call can shelve a spindle tool into a vacant pocket without accepting T0 or duplicating a tool', () => {
  const s = panel()
  s.press('MDI')
  assert.ok(s.manualTool())
  assert.equal(s.modal.tool, 0)
  assert.ok(s.changePocket(30))
  s.tick(10)
  assert.equal(s.modal.tool, 31)
  assert.equal(s.pockets[29], 0)
  s.type('P30')
  s.press('ATC FWD')
  s.tick(0.9)
  assert.equal(s.activePocket, 30)
  assert.equal(s.modal.tool, 31)
  s.hold()
  s.tick(10)
  assert.equal(s.pockets[29], 0)
  s.start('')
  s.tick(10)
  assert.equal(s.modal.tool, 0)
  assert.equal(s.modal.h, 0)
  assert.equal(s.pockets[29], 31)
  assert.equal(s.manualTool(31), false)
  assert.equal(s.changePocket(31), false)
  assert.ok(s.manualTool(1))
  assert.deepEqual(s.pockets, initialPockets())
  assert.throws(() => planProgram('T0 M06', s), ProgramError)
})

test('G00 E is block-specific, combines with rapid override and respects individual axis completion', () => {
  const s = new Controller()
  const text = 'G91 G00 E25. X50. Y-25.\nX-50.'
  const p = planProgram(text, s)
  near(p.seconds, 200 / 508 + 0.025 + 2 * Math.sqrt(50 / 5080))
  assert.equal(p.blocks[0].segments.length, 2)
  assert.ok(s.start(text))
  s.rapidOverride = 50
  s.tick(0.1)
  near(s.feed, 3810)
  near(s.machine.x, DEFAULT_POS.x + 127 * (0.05 - 0.0125))
  s.tick(2)
  near(s.elapsed, 2 * p.seconds)
  for (const source of [
    'G00 E0 X1',
    'G00 E101 X1',
    'G01 X2. F100 E50.',
    'G00 E25.',
    'G81 R1. Z-1. F300. E10.',
  ]) {
    assert.throws(() => planProgram(source, s), ProgramError)
  }
})

test('FEED HOLD stops the part timer and further motion but lets an active dwell finish', () => {
  const s = new Controller()
  assert.ok(s.start('G04 P1.\nG91 G01 X10. F600.\nM30'))
  s.tick(0.25)
  s.hold()
  s.tick(2)
  near(s.elapsed, 0.25)
  near(s.progress, 0.5)
  assert.deepEqual(s.machine, DEFAULT_POS)
  assert.equal(s.status, 'hold')
  s.start('')
  s.tick(0.1)
  near(s.machine.x, DEFAULT_POS.x + 1)
  s.tick(1)
  near(s.elapsed, 1.25)
  assert.equal(s.status, 'complete')
})

test('M31 and M33 control the optional auger. Graphics is nonphysical and RESET stops the auger', () => {
  const s = new Controller()
  s.mode = 'MDI'
  const text = 'M31\nG04 P1.\nM33\nG04 P1.'
  s.start(text, true)
  s.tick(0.1)
  assert.equal(s.auger, 0)
  s.tick(4)
  s.start(text)
  s.tick(0.1)
  assert.equal(s.auger, 1)
  s.tick(1)
  assert.equal(s.auger, 0)
  s.tick(2)
  s.start('M31')
  s.tick(0.5)
  assert.equal(s.auger, 1)
  s.reset()
  assert.equal(s.auger, 0)
})
