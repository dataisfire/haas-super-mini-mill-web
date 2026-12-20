import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Pendant } from '../src/panel/pendant'
import { planProgram } from '../src/cnc/planner'
import { verify } from '../src/cnc/verify'
import { spinDuring } from '../src/cnc/motion'
const make = () => new Pendant([{ name: 'motion.nc', text: 'M30' }])
const near = (a: number, b: number, epsilon = 1e-5) => assert.ok(Math.abs(a - b) < epsilon, a + ' vs ' + b)
test('Programmed spindle ramps integrate angle before feed and during braking', () => {
  const s = make(),
    x = s.machine.x
  s.start('S6000 M03\nG91 G01 X100. F6000\nM05\nM30')
  s.tick(0.25)
  near(s.actualRpm, 1500)
  near(s.spindleAngle, 45)
  near(s.machine.x, x)
  s.tick(0.75)
  near(s.actualRpm, 6000)
  near(s.machine.x, x)
  s.tick(0.01)
  near(s.feed, 3048)
  near(s.machine.x - x, 0.254)
  s.tick(1.25)
  assert.ok(s.actualRpm > 0 && s.actualRpm < 6000)
  s.tick(1)
  near(s.machine.x - x, 100)
  near(s.lastTime, 3 + 100 / 5080)
  near(s.dynamics.report!.phase.spindle, 2)
  near(s.lastTime, s.plan!.seconds)
  near(s.actualRpm, 0)
})
test('M19 P and R stop, orient, hold and reject conflicting addresses', () => {
  const s = make()
  s.setMode('MDI')
  s.start('S4500 M04\nM19 R123.45')
  s.tick(1.6)
  near(s.actualRpm, 0)
  const angle = s.spindleAngle
  s.hold()
  s.tick(10)
  near(s.spindleAngle, angle)
  s.start('')
  s.tick(1)
  near(s.spindleAngle, 123.45)
  s.start('M19 P270.')
  s.tick(1)
  near(s.spindleAngle, 270)
  for (const code of ['M19 R-1.', 'M19 P1.5', 'M19 R22.113', 'M19 P2 R90', 'M19 P361', 'M19 X10.'])
    assert.throws(() => planProgram(code, s))
  s.start('M19')
  s.tick(1)
  near(s.spindleAngle, 0)
})
test('Program ramps use real time under overrides and return to the same angle at all tick sizes', async () => {
  const source = 'S4300 M3\nG4 P0.116\nS3700 M04\nG4 P0.3\nM05\nM30'
  const results = []
  for (const dt of [0.005, 0.19, 6]) {
    const s = make()
    s.spindleOverride = 130
    assert.ok(s.start(source))
    while (s.running) s.tick(dt)
    near(s.lastTime, 0.416 + (2 * (4300 + 3700) * 1.3) / 6000)
    near(s.actualRpm, 0)
    results.push(s.spindleAngle)
    const verifyResult = await verify(s, source, 'motion.nc')
    near(verifyResult.report!.seconds, s.lastTime)
  }
  near(results[0], results[1])
  near(results[1], results[2])
  assert.deepEqual(spinDuring(1000, -500, 500, 5), { rpm: -500, degrees: -1500 })
})
test('Door hold waits for the spindle before feeding again', () => {
  const s = make()
  s.start('S6000 M3\nG91 G1 X60. F600.\nM30')
  s.tick(1.2)
  s.toggleDoor()
  s.tick(2)
  const x = s.machine.x
  assert.equal(s.actualRpm, 0)
  s.toggleDoor()
  s.tick(1)
  assert.ok(s.start(''))
  s.tick(0.5)
  near(s.actualRpm, 3000)
  near(s.machine.x, x)
  s.tick(1)
  near(s.machine.x, x + 5)
  s.tick(20)
  near(s.elapsed, s.dynamics.report!.seconds)
})
test('Carousel takes the shortest route, freezes in hold and seats only after orientation', () => {
  const s = make()
  s.spindleAngle = 123
  s.machine.z = 0
  s.start('T31 M06\nM30')
  s.tick(0.08)
  assert.ok(s.drumPosition > 29 && s.drumPosition < 30)
  const p = s.drumPosition
  s.hold()
  s.tick(1)
  near(s.drumPosition, p)
  s.start('')
  s.tick(0.7)
  near(s.drumPosition, 29)
  near(s.spindleAngle, 0)
  assert.equal(s.pockets[29], 31)
  assert.equal(s.modal.tool, 1)
  s.tick(3)
  assert.equal(s.modal.tool, 31)
  assert.equal(s.pockets[29], 1)
})
