import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { readTools, readNC, applyImport, reviewImport } from '../src/cnc/cam'
import { Pendant } from '../src/panel/pendant'
import { TOOLS } from '../src/cnc/machine'
import { verify } from '../src/cnc/verify'
const raw = readFileSync('examples/fusion/tool-library.json', 'utf8')
const nc = readNC('plate.nc', readFileSync('examples/fusion/fixture-plate.nc', 'utf8'))
const panel = () => new Pendant([{ name: 'base.nc', text: 'M30' }])
test('A paired Fusion import fits the drill, updates H/D and previews the four holes', async () => {
  const s = panel()
  const old = TOOLS[6]
  try {
    const rows = readTools(raw)
    assert.equal(reviewImport(s, rows, nc).warnings.length, 0)
    assert.equal(applyImport(s, rows, nc), 1)
    assert.equal(TOOLS[6].pointAngle, 118)
    assert.equal(s.offsets.tools[6].length, 105.5)
    assert.equal(s.offsets.tools[6].diameter, 6)
    assert.equal(s.current.text, nc.text)
    const v = await verify(s, s.source, s.fileName)
    assert.ok(v.finished, JSON.stringify(v.issues))
    // Integrate the conical 118° tip over the same 0.25 mm sample grid.
    let oneHole = 0
    for (let i = -12; i <= 12; i++)
      for (let j = -12; j <= 12; j++) {
        const radius = Math.hypot(i, j) / 4
        if (radius <= 3) oneHole += (12 - radius / Math.tan((59 * Math.PI) / 180)) / 16
      }
    assert.ok(Math.abs(v.report!.volume - 4 * oneHole) < 0.001, String(v.report!.volume))
    const analytic = 4 * Math.PI * 9 * (12 - 2 / Math.tan((59 * Math.PI) / 180))
    assert.ok(Math.abs(v.report!.volume / analytic - 1) < 0.03)
  } finally {
    TOOLS[6] = old
  }
})
test('Inch library dimensions convert once, unrecognized holders require review and unsupported tools stay out', () => {
  const t = {
    unit: 'inches',
    type: 'flat end mill',
    geometry: { DC: 0.5, LB: 1.5, LCF: 1, NOF: 4 },
    'post-process': { number: 4 },
  }
  const [row, invalid] = readTools(JSON.stringify({ data: [t, { ...t, type: 'chamfer mill' }] }))
  assert.equal(row.tool!.length, 101.6)
  assert.equal(row.tool!.diameter, 12.7)
  assert.equal(row.tool!.cutLength, 25.4)
  assert.match(row.note, /substituted/)
  assert.equal(invalid.include, false)
  assert.ok(invalid.error)
})
test('Malformed libraries, double assignments and unsupported NC cannot partially mutate the rack', () => {
  const s = panel()
  const before = structuredClone(TOOLS)
  const rows = readTools(raw)
  assert.throws(() => readTools('{}'))
  assert.throws(() => readNC('binary.nc', '\0abc'))
  assert.throws(() => applyImport(s, [...rows, ...rows], nc), /Duplicate/)
  assert.throws(() => applyImport(s, rows, readNC('bad.nc', 'G00 X10.\nG00 B30.')), /L2/)
  assert.deepEqual(TOOLS, before)
  assert.equal(s.library.length, 1)
})
