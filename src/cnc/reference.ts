import type { Stock } from './stock'
export type Reference = {
  name: string
  kind: 'part' | 'fixture' | 'holder'
  vertices: Float32Array
  tool: number
}
// Rasterize the upper STL envelope into the same XY sample grid as the blank.
export function compare(stock: Stock, p: Float32Array) {
  const nominal = new Float32Array(stock.heights.length).fill(-Infinity)
  let budget = 15000000
  for (let k = 0; k < p.length; k += 9) {
    const ax = p[k],
      ay = p[k + 1],
      az = p[k + 2],
      bx = p[k + 3],
      by = p[k + 4],
      bz = p[k + 5],
      cx = p[k + 6],
      cy = p[k + 7],
      cz = p[k + 8]
    const area = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy)
    if (Math.abs(area) < 1e-9) continue
    const left = Math.max(0, Math.ceil((Math.min(ax, bx, cx) + stock.halfX) / stock.pitchX))
    const right = Math.min(stock.cols - 1, Math.floor((Math.max(ax, bx, cx) + stock.halfX) / stock.pitchX))
    const bottom = Math.max(0, Math.ceil((Math.min(ay, by, cy) + stock.halfY) / stock.pitchY))
    const top = Math.min(stock.rows - 1, Math.floor((Math.max(ay, by, cy) + stock.halfY) / stock.pitchY))
    for (let j = bottom; j <= top; j++)
      for (let i = left; i <= right; i++) {
        if (--budget < 0) throw Error('STL comparison exceeds preview budget.')
        const x = i * stock.pitchX - stock.halfX - cx,
          y = j * stock.pitchY - stock.halfY - cy
        const a = ((by - cy) * x + (cx - bx) * y) / area,
          b = ((cy - ay) * x + (ax - cx) * y) / area,
          c = 1 - a - b
        if (Math.min(a, b, c) < -1e-7) continue
        const id = j * stock.cols + i
        nominal[id] = Math.max(nominal[id], a * az + b * bz + c * cz)
      }
  }
  let samples = 0,
    excess = 0,
    gouge = 0,
    sum = 0
  nominal.forEach((v, i) => {
    if (!Number.isFinite(v)) return
    const error = stock.heights[i] - v
    excess = Math.max(excess, error)
    gouge = Math.max(gouge, -error)
    sum += error * error
    samples++
  })
  if (!samples) throw Error('No overlapping XY samples. Align the part to the blank top center.')
  return { samples, excess, gouge, rms: Math.sqrt(sum / samples) }
}
