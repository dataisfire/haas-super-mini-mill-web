import * as T from 'three'
import { intervals } from '../cnc/volume'
import type { Stock } from '../cnc/stock'

// Build the boundary of occupied columns. Coalesce equal runs across X so a
// flat face takes two triangles per row even with multiple layers below it.
export function layerGeometry(s: Stock, x0 = 0, y0 = 0, x1 = s.cols, y1 = s.rows) {
  const { cols, rows, pitchX, pitchY, halfX, halfY } = s
  const p: number[] = [],
    indices: number[] = []
  const x = (i: number) => Math.min(halfX, Math.max(-halfX, (i - 0.5) * pitchX - halfX))
  const z = (i: number) => Math.max(-halfY, Math.min(halfY, halfY - (i - 0.5) * pitchY))
  function quad(left: number, right: number, front: number, back: number, lo: number, hi: number) {
    const i = p.length / 3
    if (lo === hi) p.push(left, lo, front, right, lo, front, right, lo, back, left, lo, back)
    else p.push(left, lo, front, right, lo, back, right, hi, back, left, hi, front)
    indices.push(i, i + 1, i + 2, i, i + 2, i + 3)
  }
  function wall(a: number[], b: number[], left: number, right: number, front: number, back: number) {
    for (let k = 0; k < a.length; k += 2) {
      let low = a[k]
      const high = a[k + 1]
      for (let j = 0; j < b.length && low < high; j += 2) {
        if (b[j] > low) quad(left, right, front, back, low, Math.min(high, b[j]))
        low = Math.max(low, b[j + 1])
      }
      if (low < high) quad(left, right, front, back, low, high)
    }
  }
  let prev: number[][] = []
  if (y0 > 0) for (let col = x0; col < x1; col++) prev[col] = intervals(s, (y0 - 1) * cols + col)
  for (let row = y0; row < y1; row++) {
    const line: number[][] = []
    const front = z(row),
      back = z(row + 1)
    let start = x0
    if (x0 > 0) line[x0 - 1] = intervals(s, row * cols + x0 - 1)
    for (let col = x0; col < x1; col++) {
      const a = intervals(s, row * cols + col),
        b = line[col - 1] ?? [],
        c = prev[col] ?? []
      line[col] = a
      const same = a.length === b.length && a.every((v, i) => v === b[i])
      if (!same) {
        if (col > x0) for (const y of b) quad(x(start), x(col), front, back, y, y)
        start = col
        wall(a, b, x(col), x(col), front, back)
        wall(b, a, x(col), x(col), back, front)
      }
      wall(a, c, x(col), x(col + 1), front, front)
      wall(c, a, x(col + 1), x(col), front, front)
      if (row === rows - 1) wall(a, [], x(col), x(col + 1), back, back)
      if (col === x1 - 1) {
        for (const y of a) quad(x(start), x(x1), front, back, y, y)
        if (x1 === cols) wall(a, [], halfX, halfX, front, back)
      }
    }
    prev = line
  }
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.Float32BufferAttribute(p, 3))
  geo.setIndex(indices)
  geo.computeVertexNormals()
  return geo
}
