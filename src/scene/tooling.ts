import { referenceTool, disposeReference } from './eugeneTool'
import { sourceAssembly } from '../cnc/toolLibrary'
import short from './cad/04-0008.json'
import long from './cad/04-0009.json'
import { shankDiameter, type Tool } from '../cnc/machine'
import * as T from 'three'
import cad from './cad/ct40.json'
import { m, mesh } from './parts'
type Solid = typeof cad.body
function geometry(s: Solid) {
  const g = new T.BufferGeometry()
  g.setAttribute(
    'position',
    new T.Float32BufferAttribute(
      s.p.map((v) => v / 1000),
      3,
    ),
  )
  const p = g.getAttribute('position'),
    uv = []
  for (let i = 0; i < p.count; i++) uv.push(Math.atan2(p.getX(i), p.getZ(i)) / (2 * Math.PI), p.getY(i) / 48)
  g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
  g.setIndex(s.i)
  g.computeVertexNormals()
  return g
}
// Use one shared geometry per solid. Never batch these indexed meshes into the machine.
const body = geometry(cad.body),
  nut = fitNut(geometry(cad.nut)),
  stud = geometry(cad.stud)
// Matched Ø40 CAD envelopes have different angular tessellations. Use
// a circumscribed inner polygon so their flats cannot cut into the shaft.
function fitNut(g: T.BufferGeometry) {
  const p = g.getAttribute('position')
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i),
      z = p.getZ(i),
      r = Math.hypot(x, z)
    if (
      Math.abs(r - 20) < 0.002 &&
      (Math.abs(p.getY(i) + 39.5) < 0.01 || Math.abs(p.getY(i) + 55.4) < 0.01)
    ) {
      const k = 20.04 / r
      p.setXYZ(i, x * k, p.getY(i), z * k)
    }
  }
  g.computeVertexNormals()
  return g
}
const faces = new Map<number, T.BufferGeometry>()
function face(radius: number) {
  if (!faces.has(radius)) {
    const g = geometry(cad.face),
      p = g.getAttribute('position')
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i),
        z = p.getZ(i),
        r = Math.hypot(x, z)
      const bore = radius / Math.cos(Math.PI / 36) + 0.012
      const newR = bore + ((13.5 - bore) * (r - 5.2625)) / (13.5 - 5.2625)
      p.setXYZ(i, (x * newR) / r, p.getY(i), (z * newR) / r)
    }
    g.computeVertexNormals()
    faces.set(radius, g)
  }
  return faces.get(radius)!
}
const models = { ER32: [nut, body], ER25: short.map(geometry), ER25L: long.map(geometry) }
export function holder(g: T.Group) {
  const normal = new T.Group()
  g.add(normal)
  const owner = g
  g = normal
  let custom: T.Group | undefined, prior: Tool | undefined
  const shell = mesh(g, m.steel, body)
  const outer = mesh(g, m.gunmetal, nut)
  mesh(g, m.chrome, stud)
  const collet = mesh(g, m.satin, face(6))
  shell.name = 'CT40 holder body'
  outer.name = 'Collet nut'
  collet.name = 'Collet face'
  return (tool: Tool) => {
    if (prior !== tool) {
      if (custom) {
        disposeReference(custom)
        custom = undefined
      }
      const src = sourceAssembly(tool)
      if (src) custom = referenceTool(owner, src)
      normal.visible = !src
      prior = tool
    }
    if (custom) {
      normal.visible = !custom.userData.ready
      if (!normal.visible) return custom.getObjectByName('Cutting portion')
    }
    const holder = tool.holder ?? 'ER32'
    const [n, b] = models[holder]
    shell.geometry = b
    outer.geometry = n
    const scale = holder === 'ER32' ? 1 : 0.82
    collet.scale.set(scale, 1, scale)
    collet.position.y = holder === 'ER25L' ? -38.1 : 0
    collet.geometry = face(shankDiameter(tool) / 2 / scale)
  }
}
// Haas supplies rotational clearance solids. Use the measured shank and
// reconstruct the flutes only over the STEP cutting envelope.
export function shank(g: T.Group, index: number, length: number) {
  const parts = index === 1 ? cad.mill.slice(1) : cad.drill.filter((_, i) => i !== 1)
  for (const part of parts) mesh(g, m.steel, geometry(part), 0, -length)
}
