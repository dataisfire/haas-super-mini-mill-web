import * as T from 'three'
import { group, mesh, m, cylinder, bolt, batch, box } from './parts'

// Direct-speed belt drive, equal pitch diameters. Dimensions of the
// internals are illustrative within the Rev 2 cover, in gauge coordinates.
export const beltRadius = 60,
  centers = 226,
  loop = 2 * centers + 2 * Math.PI * beltRadius
export function beltPoint(s: number) {
  const r = beltRadius,
    c = centers
  s = ((s % loop) + loop) % loop
  if (s < c) return [r, -s]
  s -= c
  if (s < Math.PI * r) return [r * Math.cos(s / r), -c - r * Math.sin(s / r)]
  s -= Math.PI * r
  if (s < c) return [-r, s - c]
  s -= c
  return [-r * Math.cos(s / r), r * Math.sin(s / r)]
}
export function beltDrive(root: T.Group) {
  const drive = group(root, 0, 388, 0)
  drive.name = 'Direct drive belt and orientation sensor'
  const housing = group(drive)
  cylinder(housing, m.gunmetal, 96, 24, 0, -83, 0, 96, 48)
  cylinder(housing, m.steel, 40, 42, 0, -50, 0, 40, 48)
  cylinder(housing, m.steel, 26, 30, 0, 44, -centers)
  let base = 59
  for (let i = 0; i <= 11; i++) {
    const top = i === 11 ? 347 : 73.5 + i * 24
    cylinder(housing, m.carbon, 91, top - base, 0, (base + top) / 2, -centers, 91, 48)
    if (i !== 11) cylinder(housing, m.cast, 95, 5, 0, top + 2.5, -centers, 95, 48)
    base = top + 5
  }
  cylinder(housing, m.gunmetal, 92, 15, 0, 354.5, -centers, 92, 48)
  cylinder(housing, m.satin, 77, 16, 0, 370, -centers, 77, 48)
  // Return housing and fixed pickup with a gap to the timing flag.
  cylinder(housing, m.steel, 26, 43, 0, 50.5)
  cylinder(housing, m.cast, 68, 152, 0, 148, 0, 68, 48)
  box(housing, m.dark, 212, 117, 86, 0, -13.5, -334, 5)
  box(housing, m.cast, 150, 12, 80, 0, 51, -309, 4)
  box(housing, m.gunmetal, 15, 16, 13, 0, 64, 67, 2)
  cylinder(housing, m.brass, 4.5, 10, 0, 51, 67)
  // Paired sliding motor feet with take-up screws, outside both runs.
  for (const sign of [-1, 1]) {
    const x = sign * 84
    box(housing, m.cast, 18, 14, 137, x, 52, -225, 2)
    box(housing, m.steel, 17, 12, 72, x, 39, -234, 1)
    box(housing, m.cast, 17, 20, 12, x, 35, -168, 1)
    // Only the exposed lengths of the screw project from the tapped stop.
    cylinder(housing, m.satin, 3.7, 24, x, 36, -186).rotation.x = Math.PI / 2
    cylinder(housing, m.satin, 3.7, 7.5, x, 36, -158.25).rotation.x = Math.PI / 2
    cylinder(housing, m.brass, 6.5, 6, x, 36, -151.5, 6.5, 6).rotation.x = Math.PI / 2
    for (const z of [-208, -252]) cylinder(housing, m.gunmetal, 6, 6, x, 30, z, 6, 6)
  }
  // Belt has a constant cross section along a pair of straight runs and arcs.
  const outline = new T.Shape()
  for (const [r, hole] of [
    [63, false],
    [58, true],
  ] as const) {
    const path = hole ? new T.Path() : outline
    path.moveTo(r, 0)
    path.lineTo(r, -centers)
    path.absarc(0, -centers, r, 0, -Math.PI, true)
    path.lineTo(-r, 0)
    path.absarc(0, 0, r, Math.PI, 0, true)
    if (hole) outline.holes.push(path as T.Path)
  }
  const geo = new T.ExtrudeGeometry(outline, { depth: 42, bevelEnabled: false, curveSegments: 36 })
  mesh(housing, m.rubber, geo, 0, 21, 0).rotation.x = Math.PI / 2
  batch(housing)
  const pulleys = [0, -centers].map((z) => {
    const g = group(drive, 0, 0, z)
    cylinder(g, m.steel, 58, 42, 0, 0, 0, 58, 72)
    for (const y of [-23, 23]) cylinder(g, m.satin, 60, 4, 0, y, 0, 60, 72)
    cylinder(g, m.gunmetal, 42, 4, 0, 27, 0, 42, 48)
    for (let j = 0; j < 6; j++)
      bolt(g, 33 * Math.cos((j * Math.PI) / 3), 29, 33 * Math.sin((j * Math.PI) / 3), 4, 'top')
    if (!z) box(g, m.orange, 9, 6, 12, 0, 28, 53, 1)
    batch(g)
    return g
  })
  const stripe = box(drive, m.ivory, 1, 36, 7)
  return (spin: number) => {
    for (const pulley of pulleys) pulley.rotation.y = spin
    const s = spin * beltRadius
    const [x, z] = beltPoint(s),
      [a, b] = beltPoint(s + 0.01)
    const angle = Math.atan2(a - x, z - b)
    stripe.position.set(x + 3.5 * Math.cos(angle), 0, z + 3.5 * Math.sin(angle))
    stripe.rotation.y = -angle
  }
}
