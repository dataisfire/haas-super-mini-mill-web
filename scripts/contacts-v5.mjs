// Recreate the ledger from the v4 and v5 audit reports, in that order.
import fs from 'node:fs'
import assert from 'node:assert/strict'
const [prior, current] = process.argv.slice(2)
const rows = [
  ['version', 'id', 'pose', 'kind', 'surface_a', 'surface_b', 'x_mm', 'y_mm', 'z_mm', 'group', 'review'],
]
function classify({ pose, a, b, near }) {
  const pair = [a, b]
    .map((k) => k.split(' #')[0])
    .sort()
    .join(' / ')
  const step = (n) => [a, b].some((k) => k.startsWith('STEP ' + n + ' #'))
  if (pose.endsWith(',-381')) return ['Forced Z limit', 'Check guarded motion separately']
  if (pose.startsWith('changer M06')) return ['Cutaway hardware', 'Review assembly clearance']
  if (pose.startsWith('machine M06')) {
    if (step(14) || step(15) || step(141)) return ['Drum and stationary housing', 'Corrected in v5']
    if (near[1] > 1450) return ['Drum hardware', 'Corrected in v5']
    return ['Holder exchange', 'Review engagement']
  }
  if (pair.includes('Z way')) return ['Way cover elements', 'Review internal joint']
  if (pair.includes('OTS')) return ['Tool setter', 'Review internal joint']
  if (pair.includes('Front sliding door')) return ['Door hardware', 'Review internal joint']
  if (a.startsWith('STEP') && b.startsWith('STEP')) return ['Source CAD interface', 'Review fit']
  if (step(117) || step(116)) return ['Spindle nose', 'Review interface']
  if (near[1] > 1250) return ['Upper hardware and trim', 'Review fit']
  if (near[1] > 800) return ['Table height and enclosure hardware', 'Review fit']
  return ['Lower enclosure and base', 'Review fit']
}
for (const [name, path] of [
  ['v4', prior],
  ['v5', current],
]) {
  const { hits, summary } = JSON.parse(fs.readFileSync(path, 'utf8'))
  assert.equal(summary.poses, 233)
  assert.equal(hits.length, summary.candidates)
  const tally = {}
  for (const [i, h] of hits.entries()) {
    const [group, status] = classify(h)
    if (name === 'v5') assert.notEqual(status, 'Corrected in v5')
    tally[group] = (tally[group] ?? 0) + 1
    rows.push([name, i + 1, h.pose, h.kind, h.a, h.b, ...h.near, group, status])
  }
  console.log(name, tally)
}
const csv = rows
  .map((row) => row.map((v) => '"' + String(v).replaceAll('"', '""') + '"').join(','))
  .join('\n')
fs.writeFileSync('docs/contacts-v5.csv', csv + '\n')
