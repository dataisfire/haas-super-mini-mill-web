import { clamp, VISE, TABLE_CENTER, type Tool, type Point } from './machine'
import { holderSections, type Stock } from './stock'
import { tableProbe } from './twin'

// Unsigned separation of vertical cylinders from the clamping envelopes.
// Coordinates and returned witness point are relative to the stock top.
export function proximity(stock: Stock, p: Point, t: Tool) {
  const dx = TABLE_CENTER.x - stock.origin.x,
    dy = TABLE_CENTER.y - stock.origin.y
  const probe = tableProbe(stock.twin)
  let best = { distance: Infinity, at: p, label: '' }
  for (const section of [{ radius: t.diameter / 2, projection: t.length }, ...holderSections(t)]) {
    const bottom = p.z + t.length - section.projection
    function offer(label: string, x: number, y: number, z: number) {
      const distance = Math.hypot(
        Math.max(0, Math.hypot(p.x - x, p.y - y) - section.radius),
        Math.max(0, bottom - z),
      )
      if (distance < best.distance)
        best = {
          distance,
          label: (section.projection === t.length ? 'Cutter' : 'Holder') + ' / ' + label,
          at: { x, y, z: Math.min(z, bottom) },
        }
    }
    const depth = VISE.jawDepth + (stock.blank.liner ?? 0)
    for (const sign of [-1, 1]) {
      const y = sign * clamp(sign * p.y, stock.halfY, stock.halfY + depth)
      offer(sign === 1 ? 'fixed jaw' : 'moving jaw', clamp(p.x, dx - 76, dx + 76), y, VISE.jawTop - stock.top)
    }
    const a = dx + probe.x,
      b = dy + probe.y
    const u = Math.min(1, probe.radius / Math.max(0.001, Math.hypot(p.x - a, p.y - b)))
    offer('OTS disc', a + (p.x - a) * u, b + (p.y - b) * u, probe.height - stock.top)
    const f = stock.fixture
    if (f)
      offer(
        'fixture',
        clamp(p.x, dx + f.x - f.rx, dx + f.x + f.rx),
        clamp(p.y, dy + f.y - f.ry, dy + f.y + f.ry),
        f.cad.height - stock.top,
      )
  }
  return best
}
