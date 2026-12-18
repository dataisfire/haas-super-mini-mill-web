import { build, type Bounds } from './viseBounds'
import { firstContact } from './contact'
import type { StepMesh } from './project'
import { SMM, TABLE_CENTER, VISE, point, rotateXY, type Point, type Blank } from './machine'
import { tableProbe, type Twin } from './twin'

export type FixtureCAD = {
  name: string
  positions: Float32Array
  indices: Uint32Array
  width: number
  depth: number
  height: number
}
export type Accessory = { cad: FixtureCAD; x: number; y: number; angle: number; rx: number; ry: number }
const trees = new WeakMap<FixtureCAD, Bounds>()
export function fixtureCAD(meshes: StepMesh[], name: string): FixtureCAD {
  let np = 0,
    ni = 0
  const lo = [Infinity, Infinity, Infinity],
    hi = [-Infinity, -Infinity, -Infinity]
  for (const m of meshes) {
    const v = m.attributes.position.array,
      idx = m.index.array
    np += v.length
    ni += idx.length
    if (np > 1200000 || ni > 450000 || v.length % 3 || idx.length % 3)
      throw Error('Simplify the assembly to at most 150,000 triangles and 400,000 vertices.')
    for (const i of idx)
      if (!Number.isInteger(i) || i < 0 || 3 * i >= v.length) throw Error('Invalid fixture mesh.')
    for (let i = 0; i < v.length; i++) {
      lo[i % 3] = Math.min(lo[i % 3], v[i])
      hi[i % 3] = Math.max(hi[i % 3], v[i])
    }
  }
  const [width, depth, height] = hi.map((h, i) => h - lo[i])
  if (!ni || ![width, depth, height].every((v) => v > 0 && v <= 1000))
    throw Error('Import a solid fixture in millimeters.')
  const center = [lo[0] + width / 2, lo[1] + depth / 2, lo[2]]
  const positions = new Float32Array(np),
    indices = new Uint32Array(ni)
  let a = 0,
    b = 0
  for (const m of meshes) {
    const v = m.attributes.position.array
    for (const i of m.index.array) indices[b++] = i + a / 3
    for (let j = 0; j < v.length; j++) positions[a++] = v[j] - center[j % 3]
  }
  return { name, positions, indices, width, depth, height }
}
export function positionCAD(cad: FixtureCAD, x: number, y: number, angle: number): Accessory {
  if (![x, y, angle].every(Number.isFinite) || Math.abs(angle) > 360)
    throw Error('Enter finite coordinates and a rotation within ±360°.')
  const deg = (angle * Math.PI) / 180,
    c = Math.abs(Math.cos(deg)),
    s = Math.abs(Math.sin(deg))
  return {
    cad,
    x,
    y,
    angle,
    rx: (cad.width * c + cad.depth * s) / 2,
    ry: (cad.depth * c + cad.width * s) / 2,
  }
}
export function placementError(f: Accessory | undefined, b: Blank, twin: Twin) {
  if (!f) return ''
  const { x, y, rx, ry } = f
  if (Math.abs(x) + rx > SMM.table.width / 2 + 1e-6 || Math.abs(y) + ry > SMM.table.depth / 2 + 1e-6)
    return 'Keep the fixture footprint on the table.'
  if (f.cad.height > SMM.maxNose) return 'Fixture exceeds the spindle height at home.'
  if (Math.abs(x) < VISE.width / 2 + rx) return 'Keep the fixture clear of the vise and moving jaw.'
  if (
    Math.abs(x - (b.shift ?? 0)) < b.width / 2 + rx &&
    Math.abs(y - (VISE.fixedY - b.depth / 2 - (b.liner ?? 0))) < b.depth / 2 + ry
  )
    return 'Fixture overlaps the stock envelope.'
  const p = tableProbe(twin)
  if (x + rx > p.x - p.radius && x - rx < p.baseX + p.capOffset && Math.abs(y - p.y) < ry + p.baseRadius)
    return 'Fixture overlaps the OTS envelope.'
  return ''
}
function tree(c: FixtureCAD) {
  const old = trees.get(c)
  if (old) return old
  const { indices, positions: p } = c,
    faces: Bounds[] = []
  for (let i = 0; i < indices.length; i += 3) {
    const face = [0, 1, 2].map((j) => {
      const k = 3 * indices[i + j]
      return point(p[k], p[k + 1], p[k + 2])
    })
    const [a, b, d] = face
    faces.push({
      face,
      left: Math.min(a.x, b.x, d.x),
      right: Math.max(a.x, b.x, d.x),
      rear: Math.max(a.y, b.y, d.y),
      front: Math.min(a.y, b.y, d.y),
      top: Math.max(a.z, b.z, d.z),
    })
  }
  const node = build(faces)
  trees.set(c, node)
  return node
}
// Transform the swept cylinder into the imported STEP frame. In particular,
// do not fill openings by substituting the bounding box for the narrow phase.
export function fixtureContact(f: Accessory, origin: Point, from: Point, to: Point, r: number) {
  const local = (p: Point) =>
    rotateXY(
      point(
        p.x + origin.x - TABLE_CENTER.x - f.x,
        p.y + origin.y - TABLE_CENTER.y - f.y,
        p.z + origin.z - TABLE_CENTER.z,
      ),
      -f.angle,
    )
  const a = local(from),
    b = local(to)
  let hit = 1
  const xmin = Math.min(a.x, b.x) - r,
    xmax = Math.max(a.x, b.x) + r,
    ymin = Math.min(a.y, b.y) - r,
    ymax = Math.max(a.y, b.y) + r,
    zmin = Math.min(a.z, b.z)
  if (
    zmin >= f.cad.height ||
    xmin > f.cad.width / 2 ||
    xmax < -f.cad.width / 2 ||
    ymin > f.cad.depth / 2 ||
    ymax < -f.cad.depth / 2
  )
    return 1
  function visit(t: Bounds) {
    if (hit <= 0 || xmin > t.right || xmax < t.left || ymin > t.rear || ymax < t.front || zmin >= t.top)
      return
    if (t.children) for (const child of t.children) visit(child)
    else hit = Math.min(hit, firstContact(a, b, r, t.face!, hit))
  }
  visit(tree(f.cad))
  return hit
}
