import { Stock } from './stock'
export type StepMesh = { attributes: { position: { array: number[] } }; index: { array: number[] } }
export type Profile = {
  width: number
  depth: number
  height: number
  heights: Float32Array
  layers: Map<number, number[]>
  name: string
}
// Sorted ray crossings in the stock sample frame. The bottom datum is the bounding box minimum.
export function project(meshes: StepMesh[], name: string): Profile {
  const min = [Infinity, Infinity, Infinity],
    max = min.map(() => -Infinity)
  let count = 0
  for (const m of meshes) {
    const v = m.attributes.position.array
    if ((count += m.index.array.length) > 3000000)
      throw Error('Simplify to fewer than one million triangles.')
    for (let i = 0; i < v.length; i++) {
      const a = i % 3
      min[a] = Math.min(min[a], v[i])
      max[a] = Math.max(max[a], v[i])
    }
  }
  const [width, depth, height] = max.map((v, i) => Math.round(10 * (v - min[i])) / 10)
  const stock = new Stock({ width, depth, height, material: 'aluminum' })
  const { cols, rows, heights } = stock
  heights.fill(-height)
  const hits = new Map<number, number[]>()
  const layers = new Map<number, number[]>()
  let budget = 80000000
  for (const m of meshes) {
    const v = m.attributes.position.array,
      idx = m.index.array
    const x = (i: number) => ((v[i * 3] - min[0]) * (cols - 1)) / (max[0] - min[0])
    const y = (i: number) => ((v[i * 3 + 1] - min[1]) * (rows - 1)) / (max[1] - min[1])
    const z = (i: number) => v[i * 3 + 2] - max[2]
    for (let t = 0; t < idx.length; t += 3) {
      const a = idx[t],
        b = idx[t + 1],
        c = idx[t + 2]
      const ax = x(a),
        ay = y(a),
        bx = x(b),
        by = y(b),
        cx = x(c),
        cy = y(c)
      const det = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax)
      if (Math.abs(det) < 1e-10) continue
      const left = Math.ceil(Math.min(ax, bx, cx) - 1e-7),
        right = Math.floor(Math.max(ax, bx, cx) + 1e-7)
      const low = Math.ceil(Math.min(ay, by, cy) - 1e-7),
        high = Math.floor(Math.max(ay, by, cy) + 1e-7)
      if ((budget -= (right - left + 1) * (high - low + 1)) < 0)
        throw Error('Simplify overlapping faces before import.')
      for (let j = low; j <= high; j++)
        for (let i = left; i <= right; i++) {
          const u = ((i - ax) * (cy - ay) - (j - ay) * (cx - ax)) / det
          const w = ((j - ay) * (bx - ax) - (i - ax) * (by - ay)) / det
          if (u < -1e-7 || w < -1e-7 || u + w > 1.0000001) continue
          const k = j * cols + i
          const h = Math.max(-height, Math.min(0, z(a) + u * (z(b) - z(a)) + w * (z(c) - z(a))))
          const row = hits.get(k)
          if (!row) hits.set(k, [h])
          else if (!row.some((v) => Math.abs(v - h) < 1e-5)) row.push(h)
          heights[k] = Math.max(heights[k], h)
        }
    }
  }
  if (!heights.some((h) => h > -height)) throw Error('No usable top surface.')
  for (const [i, zs] of hits) {
    if (zs.length % 2) continue // tangent or open face, preserve the visible top
    zs.sort((a, b) => a - b)
    if (zs.length > 2 || zs[0] > -height + 1e-5) layers.set(i, zs)
  }
  return { width, depth, height, heights, layers, name }
}
