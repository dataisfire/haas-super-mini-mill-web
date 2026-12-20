// Run with node --import tsx scripts/vps-guide.mjs after the execution matrix passes.
import { writeFileSync } from 'node:fs'
import { Pendant } from '../src/panel/pendant.ts'
import { vpsFor } from '../src/cnc/vps.ts'
import { matrix, enterExample } from '../tests/vps-cases.ts'

const s = new Pendant([{ name: 'VPS-test.nc', text: 'M30' }])
const ref = vpsFor(s).refresh()
const outcomes = {
  face: 'T01 faces the blank',
  rpkt: 'T01 mills a rectangular pocket',
  cpkt: 'T01 mills a circular pocket',
  bolt: 'T02 peck drills four holes',
  line: 'T01 cuts a straight slot',
  p0: 'Center a 32 mm bore',
  p1: 'Center a 32 mm boss and touch Z',
  p2: 'Center a 40 × 28 mm pocket',
  p3: 'Center the 160 × 100 mm block and touch Z',
  p4: 'Find the outside X center',
  p5: 'Find the inside X center',
  p6: 'Find the outside Y center',
  p7: 'Find the inside Y center',
  p8: 'Find the outside corner at (−80, 50)',
  p9: 'Find the inside corner at (20, −14)',
  p10: 'Touch the blank top',
  p11: 'Touch the corner at (80, 50) and set Z',
  p12: 'Measure the corner at (−80, −50) and report 0° and 90°',
  t0: 'Set H01',
  t1: 'Set H02 without rotation',
  t2: 'Set H01 with rotation',
  t3: 'Set H01 and restore D01 to 12 mm',
  t4: 'Measure T01, T02 and T03 in order',
  t5: 'Measure T03, T01 and T02 in order',
  t6: 'Check T01 against a 0.3 mm tolerance',
  c0: 'Calibrate the right OTS with T01 and the T31 probe against its disc',
  c1: 'Recover the OTS reference height with T01',
  c2: 'Recover T31 gauge length',
  c3: 'Recover the 6 mm ball diameter in a 32 mm bore',
}
const cases = ref.inventory().map(({ key, n }) => {
  const [mm, inch] = [false, true].map((mode) => {
    const controller = new Pendant([{ name: 'VPS-test.nc', text: 'M30' }])
    controller.setInch(mode)
    return enterExample(controller, key)
      .split('\n')
      .filter((line) => !line.includes('SMM_VPS'))
  })
  const macros = [
    ...new Set(mm.flatMap((line) => (line.includes('G65') ? (line.match(/P\d{4}/g) ?? []) : []))),
  ]
  return { key, n, mm, inch, macros }
})
const doc = [
  '# VPS form checks',
  '',
  'The [execution tests](../tests/eugene-matrix.test.ts) run one example per form in each unit system. Select a form below to see the field limits and the generated preview. The [example inputs](../tests/vps-cases.ts) go through the same field parser as the on-screen keypad.',
  '',
  'All examples start with T01 in the spindle. Work measurement uses T31 and writes to G154 P99. The fixture is the standard 160 × 100 mm blank, with the specified test feature prepared where needed. Probe Z and XY distances are in millimetres in the results table.',
  '',
  'These previews are for simulator review only. Regenerate from the form inside the simulator to run an example. The preview omits the final measurement metadata line. G65 identifiers show what the template emits. The simulator executes its own contact routines.',
  '',
  '| Form | MM / INCH | Output | Result checked |',
  '| --- | --- | --- | --- |',
  ...cases.map(
    ({ key, n, macros }) =>
      '| [' +
      n +
      '](#form-' +
      key +
      ') | Pass / pass | ' +
      (macros.join(', ') || 'NC') +
      ' | ' +
      outcomes[key] +
      ' |',
  ),
  '',
  '## Input reference',
  '',
  'Each table lists the initial value and accepted interval or choices for the fields in that example. Values that depend on the selected axis, tool count or spindle option can change as the form is edited. Feedrates use display units per minute. The spindle limit here is 10,000 rpm.',
  '',
]
function values(f, inch) {
  const [name, , lower, upper, , , integer, kind] = f
  const d = ref.defaults(f)
  const num = (x) => String(Number(x.toFixed(8)))
  if (name === 'W') return '54 · 54–59 or 154.01–154.99'
  if (kind === 'jog' || kind === 'jz') return 'Jog prompt'
  if (kind === 'ax') return 'Select X, Y or Z'
  if (kind === 'yn') return (d ? 'Y' : 'N') + ' · Y or N'
  if (kind === 'en') return d + ' · ' + f[9].join(', ')
  const scale = integer || inch ? 1 : 25.4
  const start = d === undefined ? '—' : num(d / (inch && !integer ? 25.4 : 1))
  return (
    start +
    (lower === undefined || upper === undefined
      ? ''
      : ' · ' + num(lower * scale) + ' to ' + num(upper * scale))
  )
}
for (const { key, n, mm, inch } of cases) {
  const fields = ref.template(key, matrix[key]).f
  doc.push(
    '### Form ' + key,
    '',
    '**' + n + '**',
    '',
    '| Field | MM default · range | INCH default · range |',
    '| --- | --- | --- |',
    ...fields.map(
      (f) =>
        '| ' +
        f[0] +
        ' · ' +
        (f[4] ?? f[0]).replaceAll('_', ' ') +
        ' | ' +
        values(f, false) +
        ' | ' +
        values(f, true) +
        ' |',
    ),
    '',
    '<details><summary>Generated previews in both units</summary>',
    '',
    'MM',
    '',
    '```text',
    ...mm,
    '```',
    '',
    'INCH',
    '',
    '```text',
    ...inch,
    '```',
    '',
    '</details>',
    '',
  )
}
writeFileSync('docs/vps-forms.md', doc.join('\n'))
