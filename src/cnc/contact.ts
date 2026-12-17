import type { Point } from './machine'

// Distance between a swept vertical cylinder and a triangle. Clip the face at
// the lower end of the cylinder, then test the XY path against the polygon
// expanded by the cylinder radius (edges and circular corners).
export function firstContact(a: Point, b: Point, r: number, face: Point[], limit = 1) {
  const dx = b.x - a.x,
    dy = b.y - a.y,
    dz = b.z - a.z
  const speed2 = dx * dx + dy * dy
  function cast(lo: number, hi: number): number {
    const floor = a.z + Math.min(dz * lo, dz * hi) + 1e-8
    const poly: Point[] = []
    for (let i = 0; i < 3; i++) {
      const p = face[i],
        q = face[(i + 1) % 3]
      if (p.z >= floor) poly.push(p)
      if (p.z >= floor !== q.z >= floor) {
        const u = (floor - p.z) / (q.z - p.z)
        poly.push({ x: p.x + u * (q.x - p.x), y: p.y + u * (q.y - p.y), z: floor })
      }
    }
    if (!poly.length) return 1
    let best = 1,
      inside = false
    const x = a.x + dx * lo,
      y = a.y + dy * lo
    for (let i = 0; i < poly.length; i++) {
      const p = poly[i],
        q = poly[(i + 1) % poly.length]
      const ex = q.x - p.x,
        ey = q.y - p.y,
        L = Math.hypot(ex, ey)
      const ox = x - p.x,
        oy = y - p.y
      if (p.y > y !== q.y > y && x < p.x + (ex * oy) / ey) inside = !inside
      const c = ox * ox + oy * oy - r * r,
        dot = ox * dx + oy * dy
      if (c < 0) return lo
      if (speed2 > 0 && dot < 0) {
        const disc = dot * dot - speed2 * c
        if (disc > 0) best = Math.min(best, lo + (-dot - Math.sqrt(disc)) / speed2)
      }
      if (L < 1e-10) continue
      const normal = (ox * ey - oy * ex) / L,
        velocity = (dx * ey - dy * ex) / L
      const t =
        Math.abs(normal) < r
          ? 0
          : velocity * normal < 0
            ? (Math.sign(normal) * r - normal) / velocity
            : Infinity
      if (!Number.isFinite(t) || lo + t >= best) continue
      const along = (ox + t * dx) * ex + (oy + t * dy) * ey
      if (along >= 0 && along <= L * L) best = lo + t
    }
    return inside ? lo : best <= hi ? best : 1
  }
  // Constant Z is analytic. Bisect ramps only where contact is possible.
  function search(lo: number, hi: number): number {
    const t = cast(lo, hi)
    if (t >= limit || t === 1) return 1
    if (Math.abs(dz) * (hi - lo) < 1e-5) return t
    const mid = (lo + hi) / 2
    if (t <= mid) {
      const earlier = search(lo, mid)
      if (earlier < 1) return earlier
    }
    return search(mid, hi)
  }
  return search(0, limit)
}
