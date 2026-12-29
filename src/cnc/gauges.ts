import { intervals } from './volume'
import type { Stock } from './stock'
// Column and caliper readings use material intervals, never the display mesh.
export function gauge(s: Stock, x: number, y: number) {
  const i = y * s.cols + x
  const bands = intervals(s, i)
  const through = !bands.length
  const thickness = through ? 0 : bands[bands.length - 1] - bands[0]
  const depth = through ? s.height : Math.max(0, -s.heights[i])
  // Sample eight chords through the picked center half-way down the recess.
  const z = -depth / 2
  const diameters: number[] = []
  if (depth > 0)
    for (let a = 0; a < 8; a++) {
      const dx = Math.cos((a * Math.PI) / 8) / s.pitchX,
        dy = Math.sin((a * Math.PI) / 8) / s.pitchY
      let sum = 0,
        hits = 0
      for (const sign of [-1, 1]) {
        const step = Math.min(s.pitchX, s.pitchY) * 0.5
        for (let t = step; t <= s.halfX * 2 + s.halfY * 2; t += step) {
          const col = Math.round(x + sign * dx * t),
            row = Math.round(y + sign * dy * t)
          if (col < 0 || col >= s.cols || row < 0 || row >= s.rows) break
          const b = intervals(s, row * s.cols + col)
          if (b.some((lo, j) => j % 2 === 0 && lo <= z && b[j + 1] >= z)) {
            sum += t - step / 2
            hits++
            break
          }
        }
      }
      if (hits === 2) diameters.push(sum)
    }
  return { thickness, through, depth, diameters }
}
