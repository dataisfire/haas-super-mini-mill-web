import type { Stock } from '../cnc/stock'

export type StockHit = { x: number; y: number; z: number; fix: number }

// Cast in the translating workpiece frame. The rendered top interpolates
// samples, but the removal solver stores material at the nearest sample.
// Visit exactly the columns crossed by the segment, including thin webs,
// through cuts and disjoint intervals on flipped or imported work.
export function stockCast(
  stock: Stock,
  hit: StockHit,
  x: number,
  y: number,
  z: number,
  dx: number,
  dy: number,
  dz: number,
  end: number,
) {
  const { halfX, halfY, height, pitchX, pitchY, cols, rows, heights, layers } = stock
  y -= stock.top
  // +Z is toward the operator, opposite the row axis of Stock.
  z = -z
  dz = -dz
  if (
    (x < -halfX && x + dx * end < -halfX) ||
    (x > halfX && x + dx * end > halfX) ||
    (z < -halfY && z + dz * end < -halfY) ||
    (z > halfY && z + dz * end > halfY) ||
    (y > 0 && y + dy * end > 0) ||
    (y < -height && y + dy * end < -height)
  )
    return Infinity

  const sx = Math.sign(dx),
    sz = Math.sign(dz)
  const ex = sx ? (-sx * halfX - x) / dx : -Infinity
  const ez = sz ? (-sz * halfY - z) / dz : -Infinity
  let t = Math.max(0, ex, ez)
  if (sx) end = Math.min(end, (sx * halfX - x) / dx)
  if (sz) end = Math.min(end, (sz * halfY - z) / dz)
  if (t >= end) return Infinity
  let fromX = ex >= ez
  let col = Math.min(cols - 1, Math.max(0, Math.round((x + dx * t + halfX) / pitchX)))
  let row = Math.min(rows - 1, Math.max(0, Math.round((z + dz * t + halfY) / pitchY)))
  let nextX = sx ? ((col + sx * 0.5) * pitchX - halfX - x) / dx : Infinity
  let nextZ = sz ? ((row + sz * 0.5) * pitchY - halfY - z) / dz : Infinity
  const stepX = sx ? pitchX / Math.abs(dx) : Infinity
  const stepZ = sz ? pitchY / Math.abs(dz) : Infinity
  hit.fix = NaN
  while (t < end && col >= 0 && col < cols && row >= 0 && row < rows) {
    const i = row * cols + col
    const exit = Math.min(end, nextX, nextZ)
    if (exit > t && heights[i] > -height + 1e-5) {
      const bands = layers.size ? layers.get(i) : undefined
      const len = bands?.length ?? 2
      // Inspect intervals in the order encountered along the vertical ray.
      for (let j = 0; j < len; j += 2) {
        const k = dy < 0 ? len - j - 2 : j
        const low = bands ? bands[k] : -height
        const high = bands ? bands[k + 1] : heights[i]
        const at = y + dy * t
        if (at >= high) {
          if (dy >= 0) continue
          const enter = (high - y) / dy
          if (enter > exit) continue
          hit.x = hit.z = 0
          hit.y = 1
          return enter
        }
        if (at <= low) {
          if (dy <= 0) continue
          const enter = (low - y) / dy
          if (enter > exit) continue
          hit.x = hit.z = 0
          hit.y = -1
          return enter
        }
        if (t === 0 && Math.max(ex, ez) < 0) {
          // A chip released slightly inside a cut gets lifted clear once.
          hit.fix = stock.top + high + 0.25
          hit.x = hit.z = 0
          hit.y = 1
        } else {
          hit.x = fromX ? -sx : 0
          hit.y = 0
          hit.z = fromX ? 0 : sz
        }
        return t
      }
    }
    if (exit >= end) break
    t = Math.max(t, exit)
    fromX = nextX <= nextZ
    if (nextX <= exit) {
      col += sx
      nextX += stepX
    }
    if (nextZ <= exit) {
      row += sz
      nextZ += stepZ
    }
  }
  return Infinity
}
