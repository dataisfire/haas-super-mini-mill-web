import { TABLE_CENTER, type Point } from './machine'
import { tableProbe, type Twin } from './twin'

const EPS = 1e-8
export type SetterMotion = boolean | 'diameter'
// The local origin is the top of the blank. Translate the OTS once into the
// same frame. Only a guided measurement allows overrun of the disc itself.
export function setterLimit(
  a: Point,
  b: Point,
  r: number,
  origin: Point,
  twin: Twin,
  mode: SetterMotion = false,
) {
  const top = origin.z - TABLE_CENTER.z
  if (Math.min(a.z, b.z) + top >= twin.setterZ - EPS) return 1
  const s = tableProbe(twin)
  const base = s.baseX + TABLE_CENTER.x - origin.x
  const disc = s.x + TABLE_CENTER.x - origin.x
  const y = s.y + TABLE_CENTER.y - origin.y
  if (
    Math.max(a.x, b.x) + r < disc - s.radius ||
    Math.min(a.x, b.x) - r > base + s.capOffset ||
    Math.max(a.y, b.y) + r < y - s.baseRadius ||
    Math.min(a.y, b.y) - r > y + s.baseRadius
  )
    return 1
  const dx = b.x - a.x,
    dy = b.y - a.y,
    dz = b.z - a.z
  const speed = dx * dx + dy * dy
  const clear = (z: number) => z - top - EPS
  function post(x: number, size: number, height: number) {
    const u = a.x - x,
      v = a.y - y,
      h = clear(height) - a.z
    let start = 0,
      end = 1
    if (dz > 0) end = Math.min(1, h / dz)
    else if (dz < 0) start = Math.max(0, h / dz)
    else if (h <= 0) return 1
    if (start >= end) return 1
    const c = u * u + v * v - (size + r) ** 2
    if (speed < EPS * EPS) return c < 0 ? start : 1
    const dot = u * dx + v * dy,
      discriminant = dot * dot - speed * c
    if (discriminant <= 0) return 1
    const d = Math.sqrt(discriminant)
    start = Math.max(start, (-dot - d) / speed)
    return start < Math.min(end, (-dot + d) / speed) ? start : 1
  }
  function housing(left: number, right: number, half: number, height: number) {
    const lo = [base + left - r, y - half - r, -Infinity]
    const hi = [base + right + r, y + half + r, clear(height)]
    let enter = 0,
      leave = 1
    for (const [i, p, d] of [
      [0, a.x, dx],
      [1, a.y, dy],
      [2, a.z, dz],
    ]) {
      if (Math.abs(d) < EPS) {
        if (p <= lo[i] || p >= hi[i]) return 1
        continue
      }
      const from = (lo[i] - p) / d,
        to = (hi[i] - p) / d
      enter = Math.max(enter, Math.min(from, to))
      leave = Math.min(leave, Math.max(from, to))
      if (enter >= leave) return 1
    }
    return enter
  }
  return Math.min(
    post(base, s.baseRadius, 16),
    post(base, 22, 32),
    housing(-15.5, 35, 25.5, s.bodyHeight),
    housing(35, s.capOffset, 21, 81),
    housing(-30.5, -15.5, 15, s.pivotZ + 15),
    housing(-50, -30.5, 7, s.pivotZ + 9),
    post(
      disc,
      s.radius - (mode === 'diameter' ? s.deflection + EPS : 0),
      s.height - (mode === true ? s.deflection : 0),
    ),
  )
}
