// Recreate the ledger from the v3 and v4 audit reports, in that order.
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
  if (step(139) && !step(144)) return ['Quill and drive housing', 'Corrected in v4']
  if (pose.endsWith(',-381')) return ['Forced Z limit', 'Check guarded motion separately']
  if (pose.includes('M06')) {
    if (step(141) && near[1] < 1430) return ['Pocket guide or shutter', 'Corrected in v4']
    if (near[1] > 1350 && ['090c10 / 6c737c', '6c737c / c6c9cd'].includes(pair) && near[0] < -500)
      return ['Sleeve rings or trunnions', 'Corrected in v4']
    if (pose === 'machine M06 0.01') return ['Drum and stationary housing', 'Review assembly clearance']
    if (pose === 'changer M06 0') return ['Cutaway hardware', 'Review assembly clearance']
    if (near[1] < 1350) return ['Holder exchange', 'Review engagement']
    return ['Magazine hardware', 'Review assembly clearance']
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
  ['v3', prior],
  ['v4', current],
]) {
  const { hits, summary } = JSON.parse(fs.readFileSync(path, 'utf8'))
  assert.equal(summary.poses, 233)
  assert.equal(hits.length, summary.candidates)
  const tally = {}
  for (const [i, h] of hits.entries()) {
    const [group, status] = classify(h)
    if (name === 'v4') assert.notEqual(status, 'Corrected in v4')
    tally[group] = (tally[group] ?? 0) + 1
    rows.push([name, i + 1, h.pose, h.kind, h.a, h.b, ...h.near, group, status])
  }
  console.log(name, tally)
}
const csv = rows
  .map((row) => row.map((v) => '"' + String(v).replaceAll('"', '""') + '"').join(','))
  .join('\n')
fs.writeFileSync('docs/contacts-v4.csv', csv + '\n')
