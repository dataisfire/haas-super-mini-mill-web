import * as T from 'three'
import { batch, bolt, box, cylinder, group, m, mesh, tube } from './parts'

// The cutaway is illustrative. Keep the nose, the 7:24 seat and the 100.4 mm
// CT40 stud in gauge coordinates. The bearing and spring internals are not STEP.
const start = Math.PI / 2,
  arc = Math.PI * 1.39
function race(
  g: T.Group,
  mat: T.Material,
  inner: number,
  outer: number,
  lo: number,
  hi: number,
  section = true,
) {
  const profile = [
    [outer, lo],
    [outer, hi],
    [inner, hi],
    [inner, lo],
    [outer, lo],
  ]
  mesh(
    g,
    mat,
    new T.LatheGeometry(
      profile.map(([r, y]) => new T.Vector2(r, y)),
      64,
      section ? start : 0,
      section ? arc : Math.PI * 2,
    ),
  )
  if (section)
    for (const a of [start, start + arc]) {
      const face = mesh(
        g,
        m.satin,
        new T.PlaneGeometry(outer - inner, hi - lo),
        (Math.sin(a) * (outer + inner)) / 2,
        (lo + hi) / 2,
        (Math.cos(a) * (outer + inner)) / 2,
      )
      face.rotation.y = a - Math.PI / 2 + (a === start ? 0 : Math.PI)
    }
}
export function bearingSection(g: T.Group) {
  // Unbroken land immediately above the coolant ring. Only cut away
  // the upper wall so a second outer sleeve cannot mask the section.
  race(g, m.cast, 12.5, 87, 100, 112, false)
  race(g, m.cast, 59, 87, 112, 293)
  race(g, m.steel, 12.5, 32, 112, 145)
  race(g, m.steel, 12.5, 32, 254, 293)
  for (const y of [128.5, 270.5]) {
    race(g, m.gunmetal, 32, 38, y - 12, y + 12, false)
    race(g, m.steel, 53, 59, y - 12, y + 12)
    for (const sign of [-1, 1]) race(g, m.brass, 40, 51, y + sign * 8.5 - 0.85, y + sign * 8.5 + 0.85, false)
  }
  race(g, m.steel, 34, 59, 145, 254)
  // Fittings and return hose on the back of the sectional cartridge.
  const feed = group(g)
  feed.rotation.y = Math.PI / 2
  tube(feed, m.rubber, 3.1, [
    [0, 182, -98],
    [0, 182, -111],
    [38, 188, -114],
    [101, 220, -112],
    [132, 247, -110],
    [143, 248, -101],
  ])
  for (const z of [-92.5, -95.5]) cylinder(feed, m.brass, 6.2, 3, 0, 182, z, 6.2, 6).rotation.x = Math.PI / 2
  cylinder(feed, m.steel, 4.4, 4, 0, 182, -89).rotation.x = Math.PI / 2
  cylinder(feed, m.brass, 4.4, 1, 0, 182, -97.5).rotation.x = Math.PI / 2
  cylinder(feed, m.brass, 6.2, 9, 143, 248, -96.5, 6.2, 6).rotation.x = Math.PI / 2
  for (const y of [130, 238, 278])
    for (const side of [-1, 1]) {
      const a = side < 0 ? start + arc : start
      const holder = group(g, Math.sin(a) * 73, y, Math.cos(a) * 73)
      holder.rotation.y = a + ((side < 0 ? 1 : -1) * Math.PI) / 2
      bolt(holder, 0, 0, 0.3, 4)
    }
  // The rear support carries the return connection.
  box(g, m.dark, 184, 150, 240, 0, 240, -217, 9)
}
// Tangent to the 45 degree underside of the measured pull-stud cap
// (R5 at 90.9 to R7.5 at 93.4). Drop the stem before opening the balls.
export function drawbarPose(release: number) {
  const f = T.MathUtils.clamp(release, 0, 1)
  const radial = T.MathUtils.smoothstep(f, 0.24, 0.92)
  const lockHeight = 90.9 + 7.45 - 5 - Math.SQRT2 * 2.25
  return { stem: -6 * f, ballY: lockHeight - 4 * f, radius: 7.45 + 2.55 * radial }
}
// Stationary outer race, rolling inner race and 91 mm pitch diameter.
export const cageTravel = (angle: number) => (angle * 38) / 91
export function bearingCages(root: T.Group) {
  const cage = group(root)
  for (const y of [128.5, 270.5])
    for (let j = 0; j < 16; j++) {
      const angle = (Math.PI * j) / 8
      mesh(
        cage,
        m.chrome,
        new T.SphereGeometry(7.48, 16, 12),
        45.5 * Math.sin(angle),
        y,
        45.5 * Math.cos(angle),
      )
      const mid = angle + Math.PI / 16
      cylinder(cage, m.brass, 1.15, 15.3, 45.5 * Math.sin(mid), y, 45.5 * Math.cos(mid))
    }
  batch(cage)
  return (angle: number) => {
    cage.rotation.y = cageTravel(angle)
  }
}
// Twenty opposed conical discs. Adjacent washers meet on alternate
// diameters, and the last rim follows the moving spring seat.
export function washerSection(i: number) {
  const pitch = (242 - 147.8) / 20,
    y = i * pitch
  const inner = y + (i % 2 ? pitch - 2.1 : 0),
    outer = y + (i % 2 ? 0 : pitch - 2.1)
  return [
    [11, inner],
    [25, outer],
    [25, outer + 2.1],
    [11, inner + 2.1],
    [11, inner],
  ]
}
export function drawbarAssembly(parent: T.Group) {
  const g = group(parent)
  // Under the stem the open socket clears the head of the pull stud
  // even at full simulated stroke. Avoid a solid rod through the stud.
  cylinder(g, m.steel, 9.5, 182, 0, 201)
  race(g, m.gunmetal, 8.1, 11.9, 96, 110, false)
  batch(g)
  const balls = Array.from({ length: 6 }, () => mesh(parent, m.chrome, new T.SphereGeometry(2.25, 12, 8)))
  const springs = group(parent, 0, 147.8)
  for (let i = 0; i < 20; i++) {
    mesh(
      springs,
      i % 2 ? m.gunmetal : m.steel,
      new T.LatheGeometry(
        washerSection(i).map(([r, h]) => new T.Vector2(r, h)),
        32,
      ),
    )
  }
  batch(springs)
  const stop = group(parent)
  race(stop, m.satin, 10, 28, 145, 147.8, false)
  race(g, m.satin, 10, 28, 242, 246, false)
  batch(stop)
  return (release: number, spin: number, open: boolean) => {
    g.visible = springs.visible = stop.visible = open
    const pose = drawbarPose(release)
    g.position.y = pose.stem
    springs.scale.y = 1 - (6 * release) / 94.2
    springs.rotation.y = g.rotation.y = spin
    for (const [i, b] of balls.entries()) {
      b.visible = open
      const a = (i * Math.PI) / 3 + spin,
        r = pose.radius
      b.position.set(r * Math.cos(a), pose.ballY, r * Math.sin(a))
    }
  }
}
