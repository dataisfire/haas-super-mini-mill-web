import { test } from 'node:test'
import assert from 'node:assert/strict'
import ct40 from '../src/scene/cad/ct40.json'
import short from '../src/scene/cad/04-0008.json'
import long from '../src/scene/cad/04-0009.json'
import { holderSections, Stock } from '../src/cnc/stock'
import { toolError } from '../src/cnc/jobs'
import { TOOLS, point, fluteLength } from '../src/cnc/machine'

for (const [holder, pair] of [
  ['ER32', [ct40.body, ct40.nut]],
  ['ER25', short],
  ['ER25L', long],
] as const)
  test(holder + ' holder bounds include the entire STEP mesh at each change of section', () => {
    const sections = holderSections({ ...TOOLS[0], holder })
    for (const { p, i } of pair) {
      for (let j = 0; j < i.length; j++) {
        const a = i[j] * 3,
          b = i[j % 3 === 2 ? j - 2 : j + 1] * 3
        const z = -p[a + 1] / 1000,
          end = -p[b + 1] / 1000
        if (z <= 0) continue
        const r = Math.hypot(p[a], p[a + 2]) / 1000
        const other = Math.hypot(p[b], p[b + 2]) / 1000
        const at = sections.findLastIndex((v) => v.projection + 1e-8 >= z)
        assert.ok(at >= 0 && r <= sections[at].radius)
        // Radius is convex on a straight edge. Linear interpolation of the
        // endpoint radii bounds all edge points at each section transition.
        for (let k = at + 1; k < sections.length; k++) {
          const cut = sections[k].projection
          if (cut <= end) break
          const max = r + ((other - r) * (z - cut)) / (z - end)
          if (max > sections[k - 1].radius + 1e-8) assert.fail('Z ' + cut + ' radius ' + max)
        }
      }
    }
  })
test('The STEP shanks and custom flute lengths are used in the preview and for shoulder contact', () => {
  assert.equal(fluteLength(TOOLS[0], 1), 26)
  assert.equal(fluteLength(TOOLS[1], 2), 43)
  const t = { ...TOOLS[0], holder: 'ER25' as const, cutLength: 8, shankDiameter: 16 }
  const stock = new Stock()
  assert.equal(toolError(t), '')
  const hit = stock.sweep(point(0, 0, 2), point(0, 0, -18), 1, true, false, false, t)!
  assert.match(hit.reason, /Shank contacts stock/)
  assert.ok(Math.abs(hit.at - 0.5) < 1e-5)
  assert.equal(stock.sample(0, 0)!.z, -8)
  assert.match(toolError({ ...t, kind: 'Drill', cutLength: 1, pointAngle: 118 }), /full tool tip/)
  assert.match(toolError({ ...t, kind: 'Ball Mill', cutLength: 2 }), /full tool tip/)
  assert.match(toolError({ ...t, kind: 'Drill', pointAngle: 300 }), /point angle/)
  assert.match(toolError({ ...t, shankDiameter: 25 }), /Shank/)
})
