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
  cylinder(housing, m.gunmetal, 102, 24, 0, -83, 0, 102, 48)
  cylinder(housing, m.steel, 40, 42, 0, -50, 0, 40, 48)
  cylinder(housing, m.steel, 36, 30, 0, 44, -centers)
  cylinder(housing, m.carbon, 91, 288, 0, 203, -centers, 91, 48)
  for (let i = 0; i < 11; i++) cylinder(housing, m.cast, 95, 5, 0, 76 + i * 24, -centers, 95, 48)
  cylinder(housing, m.gunmetal, 92, 15, 0, 354.5, -centers, 92, 48)
  cylinder(housing, m.satin, 77, 16, 0, 370, -centers, 77, 48)
  // Return housing and fixed pickup with a gap to the timing flag.
  cylinder(housing, m.steel, 26, 43, 0, 50.5)
  cylinder(housing, m.cast, 68, 152, 0, 148, 0, 68, 48)
  box(housing, m.dark, 212, 273, 86, 0, -79, -334, 5)
  box(housing, m.cast, 150, 12, 90, 0, 51, -300, 4)
  box(housing, m.gunmetal, 15, 16, 13, 0, 64, 67, 2)
  cylinder(housing, m.brass, 4.5, 10, 0, 51, 67)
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
