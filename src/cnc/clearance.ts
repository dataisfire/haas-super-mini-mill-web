import { TABLE_CENTER, VISE, type Point, type Tool } from './machine'
import { tableProbe } from './twin'
import { holderSections, type Stock } from './stock'

export type Margins = Partial<
  Record<
    | 'Rapid over blank'
    | 'Holder over blank'
    | 'Tool over jaws'
    | 'Tool over OTS'
    | 'Tool change'
    | 'Tool over fixture',
    { mm: number; line: number; tool: number; file?: string }
  >
>
export function keepMargin(
  m: Margins,
  k: keyof Margins,
  mm: number,
  line: number,
  tool: number,
  file?: string,
) {
  if (Number.isFinite(mm) && (!m[k] || m[k]!.mm > mm)) m[k] = { mm, line, tool, file }
}
// Minimum signed Z gap while the expanded XY bounds overlap. This is an
// envelope warning. The independent swept-contact solver decides collisions.
export function gap(a: Point, b: Point, x: number, y: number, rx: number, ry: number, z: number) {
  let lo = 0,
    hi = 1
  for (const axis of ['x', 'y'] as const) {
    const u = a[axis] - (axis === 'x' ? x : y),
      v = b[axis] - a[axis],
      half = axis === 'x' ? rx : ry
    if (!v) {
      if (Math.abs(u) > half) return Infinity
      continue
    }
    const first = (-half - u) / v,
      last = (half - u) / v
    lo = Math.max(lo, Math.min(first, last))
    hi = Math.min(hi, Math.max(first, last))
    if (hi < lo) return Infinity
  }
  return a.z + (b.z - a.z) * (b.z > a.z ? lo : hi) - z
}
export function recordMargins(
  m: Margins,
  stock: Stock,
  a: Point,
  b: Point,
  t: Tool | undefined,
  id: number,
  line: number,
  rapid: boolean,
  file?: string,
) {
  if (!t) return
  const radius = t.diameter / 2
  const { origin, halfX, halfY } = stock
  if (rapid && (a.x !== b.x || a.y !== b.y))
    keepMargin(
      m,
      'Rapid over blank',
      gap(a, b, origin.x, origin.y, halfX + radius, halfY + radius, origin.z + t.length),
      line,
      id,
      file,
    )
  for (const { radius: holder, projection } of holderSections(t))
    if (projection > 0)
      keepMargin(
        m,
        'Holder over blank',
        gap(a, b, origin.x, origin.y, halfX + holder, halfY + holder, origin.z + projection),
        line,
        id,
        file,
      )
  const c = TABLE_CENTER
  const f = stock.fixture
  if (f)
    keepMargin(
      m,
      'Tool over fixture',
      gap(a, b, c.x + f.x, c.y + f.y, f.rx + radius, f.ry + radius, c.z + f.cad.height + t.length),
      line,
      id,
      file,
    )
  const PROBE = tableProbe(stock.twin)
  for (const sign of [-1, 1]) {
    const depth = VISE.jawDepth / 2 + (stock.blank.liner ?? 0) / 2
    keepMargin(
      m,
      'Tool over jaws',
      gap(
        a,
        b,
        c.x,
        origin.y + sign * (halfY + depth),
        VISE.jawWidth / 2 + radius,
        depth + radius,
        c.z + VISE.jawTop + t.length,
      ),
      line,
      id,
      file,
    )
  }
  const discEdge = PROBE.x - PROBE.radius
  const capEdge = PROBE.baseX + PROBE.capOffset
  keepMargin(
    m,
    'Tool over OTS',
    gap(
      a,
      b,
      c.x + (discEdge + capEdge) / 2,
      c.y + PROBE.baseY,
      (capEdge - discEdge) / 2 + radius,
      PROBE.baseRadius + radius,
      c.z + PROBE.height + t.length,
    ),
    line,
    id,
    file,
  )
}
