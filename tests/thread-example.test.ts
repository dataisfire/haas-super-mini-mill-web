import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { Pendant } from '../src/panel/pendant'
import { TOOLS } from '../src/cnc/machine'
import { applyImport, readNC, readTools } from '../src/cnc/cam'
import { verify } from '../src/cnc/verify'

test('The paired tapping example drills four pilots and verifies both hands without touching live stock', async () => {
  const s = new Pendant([{ name: 'start', text: 'M30' }])
  const before = TOOLS.slice()
  try {
    const file = readNC('thread-pair.nc', readFileSync('examples/fusion/thread-pair.nc', 'utf8'))
    const rows = readTools(readFileSync('examples/fusion/thread-tools.json', 'utf8'))
    assert.equal(applyImport(s, rows, file), 3)
    assert.equal(TOOLS[7].hand, 'right')
    assert.equal(TOOLS[8].hand, 'left')
    const wrong = await verify(s, file.text.replace('G74 R2.', 'G84 R2.'), file.name)
    assert.match(wrong.issues[0].message, /hand mismatch/)
    const result = await verify(s, file.text, file.name)
    assert.equal(result.finished, true, JSON.stringify(result.issues))
    assert.equal(s.stock.removed, 0)
    assert.equal(result.report!.changes, 3)
    assert.ok(s.start(file.text), s.message)
    while (s.running) s.tick(0.087)
    assert.equal(s.alarm, '')
    assert.equal(s.status, 'complete')
    for (const x of [-25, 25])
      for (const y of [-16, 16]) {
        assert.equal(s.stock.sample(x, y)?.z, -15)
        assert.equal(s.stock.sample(x + 2.75, y)?.z, -10)
        assert.equal(s.stock.sample(x + 3, y)?.z, 0)
      }
    assert.ok(Math.abs(s.stock.removed - result.report!.volume) < 1e-5)
  } finally {
    TOOLS.splice(0, TOOLS.length, ...before)
  }
})
test('Outside tapping, G95 combines spindle and feed overrides in the readout and motion clock', () => {
  const s = new Pendant([{ name: 'g95', text: 'S1200 M03\nG91 G95 G01 X20. F0.1\nM30' }])
  s.spindleOverride = 150
  s.feedOverride = 50
  const start = s.machine.x
  assert.ok(s.start(s.source))
  s.tick(2)
  assert.equal(s.rpm, 1800)
  assert.equal(s.feed, 90)
  assert.ok(Math.abs(s.machine.x - start - (2 - 1800 / s.stock.twin.spin) * 1.5) < 1e-5)
  s.tick(30)
  assert.ok(Math.abs(s.lastTime - (20 / 1.5 + (2 * 1800) / s.stock.twin.spin)) < 1e-5)
})
