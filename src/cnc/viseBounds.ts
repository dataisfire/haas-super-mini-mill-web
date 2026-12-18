import cad from '../scene/cad/haas-05-0002.json'
import { firstContact } from './contact'
import { type Point, type Blank, VISE } from './machine'

// A bounding volume hierarchy in original STEP coordinates. Bound each
// triangle conservatively, then translate moving solids for the current jaw.
export const movingParts = new Set([1, 2, 3, 6, 7, 11])
export type Bounds = {
  face?: Point[]
  left: number
  right: number
  rear: number
  front: number
  top: number
  children?: Bounds[]
}
export function build(items: Bounds[]): Bounds {
  const b: Bounds = { left: Infinity, right: -Infinity, rear: -Infinity, front: Infinity, top: -Infinity }
  for (const t of items) {
    b.left = Math.min(t.left, b.left)
    b.right = Math.max(t.right, b.right)
    b.front = Math.min(t.front, b.front)
    b.rear = Math.max(t.rear, b.rear)
    b.top = Math.max(t.top, b.top)
  }
  if (items.length <= 8) b.children = items
  else {
    const mid = items.length >> 1
    items.sort(b.right - b.left > b.rear - b.front ? (a, b) => a.left - b.left : (a, b) => a.front - b.front)
    b.children = [build(items.slice(0, mid)), build(items.slice(mid))]
  }
  return b
}
let trees: Bounds[] | undefined
export function viseLimit(
  a: Point,
  b: Point,
  radius: number,
  opening: number,
  shift: number,
  top: number,
  xOffset: number,
  box: (r: number, y0: number, y1: number, z: number, x: number) => number,
  movingOnly = false,
) {
  if (!trees)
    trees = cad.map(({ positions: p, indices }) => {
      const faces: Bounds[] = []
      for (let i = 0; i < indices.length; i += 3) {
        const a = indices[i] * 3,
          b = indices[i + 1] * 3,
          c = indices[i + 2] * 3
        faces.push({
          face: [a, b, c].map((k) => ({ x: p[k + 2], y: p[k], z: p[k + 1] })),
          left: Math.min(p[a + 2], p[b + 2], p[c + 2]),
          right: Math.max(p[a + 2], p[b + 2], p[c + 2]),
          front: Math.min(p[a], p[b], p[c]),
          rear: Math.max(p[a], p[b], p[c]),
          top: Math.max(p[a + 1], p[b + 1], p[c + 1]),
        })
      }
      return build(faces)
    })
  let hit = 1
  function visit(t: Bounds, dy: number) {
    const at = box((t.right - t.left) / 2, t.front + dy, t.rear + dy, t.top - top, (t.right + t.left) / 2)
    if (at >= hit) return
    if (!t.children)
      hit = Math.min(
        hit,
        firstContact(
          a,
          b,
          radius,
          t.face!.map((p) => ({ x: p.x - xOffset, y: p.y + dy, z: p.z - top })),
          hit,
        ),
      )
    else for (const child of t.children) visit(child, dy)
  }
  trees.forEach((t, i) => {
    if (movingOnly && !movingParts.has(i)) return
    if (i !== 8) visit(t, -VISE.cadMountX - shift + (movingParts.has(i) ? 225 - opening : 0))
  })
  return hit
}

// A setup can move the front jaw through the full change in opening plus
// the unclamp gap. Sweep the stationary tool in the translating CAD frame.
export function setupViseHit(p: Point, radius: number, current: Blank, next: Blank) {
  if (p.z > VISE.jawTop + 1e-8) return false
  const gap = (b: Blank) => b.depth + 2 * (b.liner ?? 0)
  const closed = Math.min(gap(current), gap(next))
  const open = Math.max(gap(current), gap(next)) + VISE.gap
  const check = (travel: number) => {
    const b = { ...p, y: p.y + travel }
    const bounds = (w: number, lo: number, hi: number, z: number, x: number) =>
      p.z <= z && Math.abs(p.x - x) <= w + radius && p.y <= hi + radius && b.y >= lo - radius ? 0 : 1
    return viseLimit(p, b, radius, closed, 0, 0, 0, bounds, travel > 0) < 1
  }
  if (check(0) || check(open - closed)) return true
  const block = (width: number, y0: number, y1: number, top: number) =>
    p.z <= top &&
    Math.hypot(Math.max(0, Math.abs(p.x) - width / 2), Math.max(0, y0 - p.y, p.y - y1)) <= radius
  const liner = Math.max(current.liner ?? 0, next.liner ?? 0)
  if (
    liner &&
    (block(VISE.jawWidth, VISE.fixedY - liner, VISE.fixedY, VISE.jawTop) ||
      block(VISE.jawWidth, VISE.fixedY - open, VISE.fixedY - closed + liner, VISE.jawTop))
  )
    return true
  if (block(59, VISE.fixedY - open, VISE.fixedY, 72.3)) return true
  return [current, next].some((b) => {
    const rear = VISE.fixedY - (b.liner ?? 0)
    const inset = b.inset ?? 8
    return [rear - inset, rear - b.depth + inset].some((y) =>
      block(140, y - 5, y + 5, VISE.bodyHeight + (b.parallel ?? 39)),
    )
  })
}
