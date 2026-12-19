// Chamber planes measured from the enclosure and splash-panel arrangement.
// Complex bends and chip-to-chip contact are visual approximations.
export const CHAMBER = { left: -899, right: 775, rear: -419, front: 554, floor: 475, ceiling: 2050 } as const
export type FlyingChip = { x: number; y: number; z: number; vx: number; vy: number; vz: number }
export type WallImpact = { x: number; y: number; z: number; normal: [number, number, number] }
export function stepChip(p: FlyingChip, seconds: number): WallImpact | undefined {
  const old = { x: p.x, y: p.y, z: p.z }
  p.vy -= 9810 * seconds
  p.x += p.vx * seconds
  p.y += p.vy * seconds
  p.z += p.vz * seconds
  let hit: WallImpact | undefined
  for (const [axis, min, max] of [
    ['x', CHAMBER.left, CHAMBER.right],
    ['z', CHAMBER.rear, CHAMBER.front],
  ] as const) {
    if (p[axis] >= min && p[axis] <= max) continue
    const bound = p[axis] < min ? min : max,
      normal = bound === min ? 1 : -1
    const t = Math.max(0, Math.min(1, (bound - old[axis]) / (p[axis] - old[axis])))
    const y = old.y + (p.y - old.y) * t
    if (y < CHAMBER.floor || y > CHAMBER.ceiling) continue
    const point = { x: old.x + (p.x - old.x) * t, y, z: old.z + (p.z - old.z) * t }
    point[axis] = bound
    const n: [number, number, number] = axis === 'x' ? [normal, 0, 0] : [0, 0, normal]
    hit = { ...point, normal: n }
    p[axis] = bound + normal * 0.8
    if (axis === 'x') p.vx *= -0.23
    else p.vz *= -0.23
    p.vy *= 0.55
  }
  return hit
}
