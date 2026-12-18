import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Pendant } from '../src/panel/pendant'
import { startLesson, endLesson, lessons, score, objectives } from '../src/cnc/lessons'
import { maintain, consume, serviceDay, type Task } from '../src/cnc/service'
import { TOOLS } from '../src/cnc/machine'
import { fit } from '../src/cnc/jobs'
import { verify } from '../src/cnc/verify'
const panel = () => new Pendant([{ name: 'mine.nc', text: 'M30' }])
function run(s: Pendant) {
  assert.ok(s.start(s.source), s.message)
  s.tick(100)
  assert.equal(s.status, 'complete', s.message)
}
for (const [id, lesson] of lessons.entries())
  test('Practice · ' + lesson.name, async () => {
    const original = panel()
    original.offsets.work[0].x = -123
    original.stock.heights[224] = -8
    original.dynamics.rack[1].used = 0.7
    original.utilities.tank = 70
    const rack = TOOLS.slice()
    const s = startLesson(original, id)
    try {
      assert.equal(s.practice, id)
      assert.equal(s.canRestore, false)
      assert.equal(score(s), false)
      switch (id) {
        case 0:
          assert.ok(s.measureTool('surface'))
          s.tick(100)
          break
        case 1:
          assert.ok(s.measureTool('check'))
          s.tick(100)
          assert.match(s.alarm, /broken tool/)
          s.reset()
          fit(s, 1, TOOLS[0])
          break
        case 2:
          assert.equal(s.start(s.source), false)
          assert.match(s.alarm, /air pressure/)
          maintain(s.utilities, 'air')
          s.reset()
          break
        case 3:
          assert.ok(s.measureTool('length'))
          s.tick(100)
          break
        case 4:
          assert.ok(!(await verify(s, s.source, s.fileName)).finished)
          s.addFile({ name: 'repair.nc', text: s.source.replace('X500.', 'X0.') })
          break
        case 5:
          assert.ok(s.measureTool('align', 0, 0, { wcs: 55, span: 60, align: true }))
          s.tick(100)
          break
      }
      run(s)
      assert.ok(score(s), JSON.stringify(objectives(s)))
    } finally {
      if (s.active) s.reset()
      assert.equal(endLesson(s), original)
    }
    assert.equal(original.stock.heights[224], -8)
    assert.equal(original.offsets.work[0].x, -123)
    assert.equal(original.dynamics.rack[1].used, 0.7)
    assert.equal(original.utilities.tank, 70)
    assert.equal(original.library.length, 1)
    assert.equal(original.current.name, 'mine.nc')
    assert.deepEqual(TOOLS, rack)
  })
test('Practice cannot bypass an E-stop or discard running work', () => {
  const s = panel()
  s.start('G04 P4.\nM30')
  assert.throws(() => startLesson(s, 0))
  s.reset()
  const lesson = startLesson(s, 0)
  lesson.eStop()
  assert.throws(() => endLesson(lesson))
  lesson.eStop(false)
  lesson.reset()
  endLesson(lesson)
})
test('Supply faults interrupt only applicable motion and verification uses its own service copy', async () => {
  for (const task of ['tank', 'axis', 'spindle', 'filter', 'air'] as Task[]) {
    const s = panel()
    const nc = 'M08\nG00 X4.\nM30'
    maintain(s.utilities, task, true)
    const before = structuredClone(s.utilities)
    const v = await verify(s, nc, 'utilities')
    assert.equal(v.finished, false)
    assert.deepEqual(s.utilities, before)
    assert.equal(s.alarm, '')
    s.start(nc)
    s.tick(10)
    assert.equal(s.status, 'alarm')
    assert.equal(s.modal.coolant, false)
    s.reset()
    s.start(nc)
    s.tick(10)
    assert.equal(s.status, 'alarm')
    maintain(s.utilities, task)
    s.reset()
    s.start(nc)
    s.tick(10)
    assert.equal(s.status, 'complete')
  }
})
test('Service consumption separates coolant, air, lubrication and travel', () => {
  const { utilities: u } = panel()
  consume(u, 86400, 10000, 2000, true, 20000)
  assert.equal(serviceDay(u), 1)
  assert.ok(u.tank < 170 && u.filter > 0 && u.spindle < 100 && u.axis < 100)
  assert.equal(u.air, 100)
  maintain(u, 'filter')
  assert.equal(u.filter, 0)
  assert.equal(u.log[0].day, 1)
})
