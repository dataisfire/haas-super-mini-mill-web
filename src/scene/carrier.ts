import * as T from 'three'
import { SMM } from '../cnc/machine'
import { decodeMesh, type MachineBody } from './cadMesh'
import { machineBodies, CAD_DATUM as cad } from './machineCAD'
import { group, mesh, m } from './parts'

// Rev 2 solid 24. Coordinates in the machine frame, in millimetres.
// Register each mounting plate to its own datum, just as for the head
// and the enclosure. Only the intervening length is free to flex.
const headShift = SMM.tableHeight + SMM.maxNose - cad.gaugeY + cad.footY
const movingY = 2333.1 + headShift,
  rearY = 2140
const front = -3.875,
  rear = -794.35
const radius = 158.75,
  span = front - rear - 2 * radius
const budget = Math.hypot(span, movingY - rearY)
export const carrierLength = budget + Math.PI * radius
export function carrierPath(z: number) {
  const a = movingY + z
  // Two bends turn a total of 180 degrees. The common tangent and
  // rear straight share a fixed length. Solve for the rear bend height.
  const b = rearY + (budget + a - rearY - (span * span) / (budget - a + rearY)) / 2
  const slope = Math.atan2(a - b, span)
  const turn = Math.PI / 2 + slope
  const run = Math.hypot(span, a - b)
  return (s: number) => {
    const d = s - radius * turn
    if (d > run + radius * (Math.PI - turn))
      return { y: rearY + carrierLength - s, depth: rear, angle: Math.PI }
    if (d > run) {
      const angle = turn + (d - run) / radius
      return { y: b + radius * Math.sin(angle), depth: rear + radius * (1 + Math.cos(angle)), angle }
    }
    if (d > 0)
      return {
        y: a + radius * Math.sin(turn) - d * Math.sin(slope),
        depth: front - radius * (1 - Math.cos(turn)) - d * Math.cos(slope),
        angle: turn,
      }
    const angle = s / radius
    return { y: a + radius * Math.sin(angle), depth: front - radius * (1 - Math.cos(angle)), angle }
  }
}

export function carrierEnd(body: MachineBody, moving: boolean) {
  const { positions: p, indices } = decodeMesh(body)
  const points: number[] = []
  for (let j = 0; j < indices.length; j += 3) {
    const tri = []
    for (let i = 0; i < 3; i++) {
      const k = indices[j + i] * 3
      let y = p[k + 1] - cad.footY,
        depth = p[k + 2] - cad.spindleZ
      if (moving ? depth < -60 || y > 2334 : depth > -750 || y > 2141) break
      if (moving) {
        // The simplified export's 63.5 mm sleeve crosses the 60.07 mm
        // aperture in body 83. Neck it down, retaining the bolted flange.
        if ((y > 2272 && Math.abs(p[k]) < 67) || depth > -30) depth = front + (depth + 4.59) * 0.91
        y = y > 2332 ? movingY : y + headShift
      } else {
        // Register the flattened flange against the outermost cabinet return.
        depth -= 0.12
        if (y > 2139) y = rearY
      }
      tri.push(p[k], y, depth)
    }
    if (tri.length === 9) points.push(...tri)
  }
  const geometry = new T.BufferGeometry()
  geometry.setAttribute('position', new T.Float32BufferAttribute(points, 3))
  geometry.computeVertexNormals()
  return geometry
}

export function energyChain(parent: T.Group) {
  const g = group(parent)
  const ends = group(g)
  void machineBodies()
    .then((bodies) => {
      mesh(ends, m.carbon, carrierEnd(bodies[24], true))
      mesh(g, m.carbon, carrierEnd(bodies[24], false))
    })
    .catch(() => {
      g.visible = false
    })
  // Rings normal to the route share boundaries. Unlike rotated boxes,
  // these tapered segments cannot interpenetrate on the inside of a bend.
  const links = 22
  const geometry = new T.BufferGeometry()
  const coords = new T.BufferAttribute(new Float32Array((links * 4 + 1) * 4 * 3), 3).setUsage(
    T.DynamicDrawUsage,
  )
  const colors = new Float32Array(coords.array.length)
  const indices: number[] = []
  for (let i = 0; i <= links * 4; i++) {
    for (let j = 0; j < 4; j++) {
      const k = 4 * i + j,
        next = 4 * i + ((j + 1) % 4)
      colors.fill(i % 4 === 0 ? 0.2 : 1, k * 3, k * 3 + 3)
      if (i) indices.push(k - 4, next - 4, k, k, next - 4, next)
    }
  }
  geometry.setIndex(indices)
  geometry.setAttribute('position', coords)
  geometry.setAttribute('color', new T.BufferAttribute(colors, 3))
  const mat = new T.MeshStandardMaterial({
    color: 0x36393d,
    metalness: 0.19,
    roughness: 0.46,
    vertexColors: true,
    flatShading: true,
    side: T.DoubleSide,
  })
  const belt = mesh(g, mat, geometry)
  belt.name = 'Haas 10000218367 · moving cable carrier'
  let last = Infinity
  return (z: number, visible: boolean) => {
    g.visible = visible
    if (!visible || last === z) return
    last = z
    ends.position.y = z
    const at = carrierPath(z)
    for (let i = 0; i <= links * 4; i++) {
      const s = ((Math.floor(i / 4) + [0, 0.052, 0.5, 0.948][i % 4]) * carrierLength) / links
      const { y, depth, angle } = at(s)
      const bevel = i % 4 === 0 && i > 0 && i < links * 4 ? 1.65 : 0
      const half = 31.75 * (0.91 + 0.09 * Math.min(1, s / 25)) - bevel
      for (let j = 0; j < 4; j++) {
        const d = (j < 2 ? 1 : -1) * half
        coords.setXYZ(
          i * 4 + j,
          (j === 0 || j === 3 ? -1 : 1) * (66.675 - bevel),
          y + d * Math.sin(angle),
          depth + d * Math.cos(angle),
        )
      }
    }
    coords.needsUpdate = true
    geometry.computeBoundingSphere()
  }
}
