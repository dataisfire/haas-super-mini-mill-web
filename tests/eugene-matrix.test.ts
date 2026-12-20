import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Pendant } from '../src/panel/pendant'
import { vpsFor } from '../src/cnc/vps'
import { readVPS, stampVPS } from '../src/cnc/vpsExecution'
import { planProgram } from '../src/cnc/planner'
import { verify } from '../src/cnc/verify'
import { snapshot, restoreJob } from '../src/cnc/jobs'
import { workLabel, workIndex, TOOLS } from '../src/cnc/machine'

function make(inch = false) {
  const s = new Pendant([{ name: 'VPS-test.nc', text: 'M30' }])
  s.setInch(inch)
  return s
}
function generate(s: Pendant, key: string, v: Record<string, number | string> = {}) {
  const session = vpsFor(s)
  ;(session.facade as { vpsLoad(k: string): void }).vpsLoad(key)
  Object.assign(session.state.v, v)
  const lines = session.generate()
  assert.ok(lines, s.message)
  const code = lines.join('\n')
  assert.doesNotMatch(code, /NaN|undefined|Infinity/)
  return code
}
function run(s: Pendant, code: string) {
  assert.ok(s.start(code), s.alarm || s.message)
  for (let i = 0; i < 2000 && s.running; i++) s.tick(0.35)
  assert.equal(s.alarm, '')
  assert.equal(s.active, false)
  assert.equal(new Set([...s.pockets, s.modal.tool]).size, 31)
}
function feature(s: Pendant, shape: 'bore' | 'boss' | 'pocket') {
  const p = s.stock
  for (let i = 0; i < p.heights.length; i++) {
    const x = (i % p.cols) * p.pitchX - p.halfX,
      y = Math.floor(i / p.cols) * p.pitchY - p.halfY,
      d = Math.hypot(x, y)
    if (
      shape === 'bore' ? d < 16 : shape === 'boss' ? d > 16 && d < 32 : Math.abs(x) < 20 && Math.abs(y) < 14
    )
      p.heights[i] = -12
  }
}
const near = (x: number, y: number, tol = 0.002) => assert.ok(Math.abs(x - y) < tol, x + ' expected ' + y)
const matrix: Record<string, Record<string, number | string>> = {
  face: { I: 30, J: 20, Z: -1, C: 0.5, D: 1 },
  rpkt: { I: 30, J: 20, D: 4, C: 2 },
  cpkt: { B: 32, D: 4, C: 2 },
  bolt: { G: 83, T: 2, N: 4, B: 36, Z: -6, R: 3, Q: 2 },
  line: { X: -12, Y: 0, I: 12, J: 0, D: 3, C: 1 },
  p0: { D: 32, X: 1, Y: -2 },
  p1: { D: 32, Z: -4, X: 1, Y: -2 },
  p2: { X: 40, Y: 28, H: 1, I: -2 },
  p3: { X: 160, Y: 100, Z: -4, I: 1, J: -2 },
  p4: { X: 160, Z: -4, E: 1 },
  p5: { X: 40, E: 1 },
  p6: { Y: 100, Z: -4, E: -2 },
  p7: { Y: 28, E: -2 },
  p8: { D: 1, Z: -4 },
  p9: { D: 3, X: 20, Y: 14, Z: -4 },
  p10: { SA: 'Z', Z: -10 },
  p11: { C: 2, Z: -4 },
  p12: { B: 4, X: 50, Y: 36 },
  t0: { T: 1 },
  t1: { T: 2, L: 120, D: 8 },
  t2: { T: 1, L: 100, D: 12 },
  t3: { T: 1, L: 100, D: 12, K: 3 },
  t4: { F: 1, E: 3 },
  t5: { N: 3, T1: 3, T2: 1, T3: 2 },
  t6: { T: 1, H: 0.3 },
  c0: { L: 100, D: 12, C: 1, O: 3, P: 31 },
  c1: { L: 100, S: 12, D: 2 },
  c2: { T: 31 },
  c3: { D: 32 },
}
for (const inch of [false, true]) {
  for (const [key, v] of Object.entries(matrix))
    test((inch ? 'INCH' : 'MM') + ' · Eugene VPS ' + key + ' executes and returns a measured result', () => {
      const s = make(inch)
      if (['p0', 'c3'].includes(key)) feature(s, 'bore')
      if (key === 'p1') feature(s, 'boss')
      if (['p2', 'p5', 'p7', 'p9'].includes(key)) feature(s, 'pocket')
      const target = s.offsets.work[workIndex(15499)]
      target.x += 2
      target.y -= 4
      target.z -= 5
      if (key === 't3') s.offsets.tools[0].diameter = 5
      if (key === 'c0' || key === 'c1') s.probeHeight -= 0.8
      if (key === 'c0' || key === 'c2') s.offsets.tools[30].length = 99
      const code = generate(s, key, key.startsWith('p') ? { W: 15499, ...v } : v)
      const measure = !!readVPS(code)
      assert.equal(measure, /^[ptc]\d+$/.test(key))
      run(s, code)
      if (!measure) {
        assert.ok(s.stock.removed > 1)
        return
      }
      assert.equal(s.stock.removed, 0)
      assert.ok(s.probeLog.length > 0)
      assert.ok(s.probeLog.every((row) => row.contacts.length > 0 && row.contacts.every(Number.isFinite)))
      assert.equal(s.workProbeMounted, false)
      const dst = s.offsets.work[workIndex(15499)],
        x = dst.x - s.stock.origin.x,
        y = dst.y - s.stock.origin.y
      if (key.startsWith('p')) {
        const n = Number(key.slice(1))
        if (n < 6) near(x, 1)
        if (n < 4 || n === 6 || n === 7) near(y, -2)
        if ([1, 3, 4, 6, 10, 11].includes(n)) near(dst.z, s.stock.origin.z)
        if (n === 8) {
          near(x, -80)
          near(y, 50)
        }
        if (n === 9) {
          near(x, 20)
          near(y, -14)
        }
        if (n === 11) {
          near(x, 80)
          near(y, 50)
        }
        if (n === 12) {
          near(x, -80)
          near(y, -50)
          near(s.variables[10189], 0)
          near(s.variables[10192], 90)
        }
      }
      if (key === 't3') near(s.offsets.tools[0].diameter, 12)
      if (key === 't4' || key === 't5') assert.equal(s.probeLog.length, 3)
      if (key === 'c0' || key === 'c1') near(s.probeHeight, s.stock.twin.setterZ)
      if (key === 'c0' || key === 'c2') near(s.offsets.tools[30].length, s.stock.twin.sensorLength)
      if (key === 'c3' || key === 'c0') near(s.stock.twin.ball, 6)
      if (key === 'c0') assert.equal(s.probeLog[0].contacts.length, 3)
    })
}
test('All active reference templates are covered and field ranges work in both units', () => {
  for (const inch of [true, false]) {
    const s = make(inch),
      ref = vpsFor(s).refresh()
    assert.deepEqual(
      ref
        .inventory()
        .map((q) => q.key)
        .sort(),
      Object.keys(matrix).sort(),
    )
    for (const { key } of ref.inventory()) {
      const q = ref.template(key, matrix[key])
      for (const f of q.f) {
        if (f[2] === undefined || f[3] === undefined || f[7] === 'yn' || f[7] === 'en') continue
        const scale = f[6] || inch ? 1 : 25.4
        const state = {}
        for (const bound of [f[2], f[3]])
          assert.equal(ref.set(f, state, String(bound * scale)), '', key + ' ' + f[0])
        for (const bad of [f[2] - 1, f[3] + 1])
          assert.ok(ref.set(f, state, String(bad * scale)), key + ' ' + f[0])
      }
    }
  }
})
test('An edited, concatenated, unit-switched or malformed VPS program cannot move', () => {
  const source = generate(make(), 't4', { F: 1, E: 2 })
  for (const text of [
    source.replace('T1 M06', 'T4 M06'),
    source + '\nG00 X-20.',
    source + '\n' + source,
    '(SMM_VPS xxx)',
    stampVPS(['M30'], 't4', { F: 1, E: 1e9 }).join('\n'),
  ]) {
    const s = make(),
      before = { ...s.machine }
    assert.equal(s.start(text), false)
    assert.match(s.alarm, /VPS/)
    assert.deepEqual(s.machine, before)
  }
  const s = make(true)
  assert.equal(s.start(source), false)
  assert.match(s.alarm, /units/)
})
test('A stopped sequential measurement never leaves a partial write', () => {
  const s = make()
  s.offsets.tools[0].length = 89
  const original = structuredClone(s.offsets)
  s.start(generate(s, 't4', { F: 1, E: 3 }))
  for (let i = 0; i < 1000 && s.modal.tool !== 2; i++) s.tick(0.05)
  assert.equal(s.modal.tool, 2)
  s.reset()
  assert.deepEqual(s.offsets, original)
  assert.equal(s.probeLog.length, 0)
})
test('Single surface direction selects the approached face and ignores nominal distance as a shift', () => {
  for (const [axis, sign] of [
    ['X', 1],
    ['X', -1],
    ['Y', 1],
    ['Y', -1],
  ] as const) {
    const s = make(),
      a = axis === 'X' ? 'x' : 'y'
    const size = a === 'x' ? 80 : 50
    s.machine[a] = s.stock.origin[a] - sign * (size + 8)
    run(s, generate(s, 'p10', { W: 55, SA: axis, [axis]: sign * 8 }))
    near(s.offsets.work[1][a], s.stock.origin[a] - sign * size)
  }
})
test('G154 work registers alias G110–G129 and survive a saved job', () => {
  const s = make()
  for (const code of ['G154 P0', 'G154 P100', 'G154', 'G54 G154 P1', 'G154 P1.5'])
    assert.throws(() => planProgram(code, s))
  for (const p of [1, 20, 99]) {
    s.offsets.work[5 + p].x += p
    const id = 15400 + p
    const plan = planProgram('G90 ' + workLabel(id) + ' G00 X0.', s)
    near(plan.end.x, s.stock.origin.x + p)
    if (p < 21) near(planProgram('G' + (109 + p) + ' G00 X0.', s).end.x, plan.end.x)
  }
  run(s, 'G154 P99\nM30')
  const loaded = make()
  restoreJob(loaded, structuredClone(snapshot(s)))
  assert.equal(loaded.modal.wcs, 15499)
  loaded.switchOffset('work')
  assert.equal(loaded.row, 104)
  near(loaded.offsets.work[104].x, s.stock.origin.x + 99)
})
test('Verify runs probes on isolated stock and leaves no false cutting warnings', async () => {
  const s = make(),
    old = structuredClone(s.offsets)
  const r = await verify(s, generate(s, 'p3', matrix.p3), 'VPS')
  assert.ok(r.finished, JSON.stringify(r.issues))
  assert.ok(!r.issues.some((v) => /spindle stopped|No material/.test(v.message)))
  assert.deepEqual(s.offsets, old)
  assert.equal(s.probeLog.length, 0)
  assert.equal(s.offsets.tools[0].length, TOOLS[0].length)
})

test('Calibration uses the installed right-hand OTS and the T31 work probe', () => {
  const s = make()
  const right = generate(s, 'c1', { L: 100, S: 12 })
  assert.match(right, /P9995.*D2\./)
  assert.throws(() => planProgram(generate(s, 'c1', { L: 100, S: 12, D: -2 }), s), /mounted on the right/)
  const cycle = generate(s, 'c0', { L: 100, D: 12, C: 1 })
  assert.equal(readVPS(cycle)?.values.P, 31)
})
