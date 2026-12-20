import assert from 'node:assert/strict'
import type { Pendant } from '../src/panel/pendant'
import { vpsFor } from '../src/cnc/vps'

// Dimensions and feedrates use the internal millimetre representation in both unit modes.
export const matrix: Record<string, Record<string, number | string>> = {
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

// Exercise the same field validation and unit conversion as the VPS input box.
export function enterExample(s: Pendant, key: string) {
  const session = vpsFor(s)
  const ref = session.refresh()
  ;(session.facade as { vpsLoad(k: string): void }).vpsLoad(key)
  const values = key.startsWith('p') ? { W: 15499, ...matrix[key] } : matrix[key]
  for (const [name, value] of Object.entries(values)) {
    const f = ref.template(key, session.state.v).f.find((row) => row[0] === name)
    assert.ok(f, key + ' ' + name)
    const text =
      name === 'W'
        ? '154.99'
        : f[7] === 'yn'
          ? value
            ? 'Y'
            : 'N'
          : f[6] || typeof value === 'string'
            ? String(value)
            : String(Number((value / (s.inch ? 25.4 : 1)).toFixed(10)))
    const error = ref.set(f, session.state.v, text)
    assert.equal(error, '', key + ' ' + name + ' ' + error)
  }
  const lines = session.generate()
  assert.ok(lines, key + ' ' + s.message)
  const code = lines.join('\n')
  assert.doesNotMatch(code, /NaN|undefined|Infinity/)
  return code
}
