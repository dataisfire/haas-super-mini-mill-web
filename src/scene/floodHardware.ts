import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import bodies from './cad/eugene-flood.json'
import geometry from '../cnc/flood-geometry.json'
import { m, mesh, tube, group, batch, cylinder, ring as lip } from './parts'

function buffer(encoded: string) {
  return Uint8Array.from(atob(encoded), (char) => char.charCodeAt(0)).buffer
}

// Eugene's six original indexed bodies have authored normals. Keep those at
// the flats and fittings, and share one draw call and brushed finish.
export function floodHardware(parent: T.Group) {
  const parts = bodies.map(({ pos, nrm, idx }) => {
    const geometry = new T.BufferGeometry()
    const p = new Float32Array(buffer(pos))
    const uv = new Float32Array((p.length / 3) * 2)
    for (let i = 0; i < p.length / 3; ++i) {
      uv[2 * i] = p[3 * i] / 180
      uv[2 * i + 1] = (p[3 * i + 1] + p[3 * i + 2]) / 180
    }
    geometry.setAttribute('position', new T.BufferAttribute(p, 3))
    geometry.setAttribute('normal', new T.BufferAttribute(new Float32Array(buffer(nrm)), 3))
    geometry.setAttribute('uv', new T.BufferAttribute(uv, 2))
    geometry.setIndex(new T.BufferAttribute(new Uint16Array(buffer(idx)), 1))
    return geometry
  })
  const ring = mesh(parent, m.satin, mergeGeometries(parts))
  ring.name = 'Eugene · flood ring and five stainless outlets'
  for (const part of parts) part.dispose()
  return ring
}

// The flat end face normal is constant at each machined outlet. Obtain
// it from the authored mesh instead of pointing all five straight down.
export function floodFittings(parent: T.Group, manifold: T.Mesh) {
  const g = group(parent)
  const p = manifold.geometry.getAttribute('position'),
    n = manifold.geometry.getAttribute('normal')
  const up = new T.Vector3(0, 1, 0)
  for (const { tip } of geometry) {
    const center = new T.Vector3(...tip)
    const axis = new T.Vector3()
    for (let i = 0; i < p.count; i++) {
      if (n.getY(i) < -0.84 && center.distanceTo(new T.Vector3().fromBufferAttribute(p, i)) < 3.5) {
        axis.fromBufferAttribute(n, i).normalize()
        break
      }
    }
    if (!axis.lengthSq()) continue
    const face = group(g, ...tip)
    face.quaternion.setFromUnitVectors(up, axis)
    cylinder(face, m.black, 2.38, 0.08, 0, 0.04, 0, 2.38, 24)
    lip(face, m.chrome, 2.66, 0.27, 0, 0.27).rotation.x = Math.PI / 2
  }
  // Feed union seats at the manifold's rear planar face, below the head skirt.
  const x = 104.696,
    y = 88.664,
    z = -162.817
  for (const [r, length, d, mat, sides] of [
    [10, 5, 2.5, m.brass, 6],
    [9.2, 6, 8, m.steel, 16],
    [8.8, 4, 13, m.gunmetal, 24],
  ] as const)
    cylinder(g, mat, r, length, x, y, z - d, r, sides).rotation.x = Math.PI / 2
  tube(g, m.rubber, 7.2, [
    [x, y, z - 15],
    [x, y, -194],
    [94, y, -223],
    [83, 94, -243],
    [83, 110, -245],
    [83, 124, -245],
  ])
  // Body 94 is stepped. The rear hose seat is above the three
  // manifold standoffs and meets the underside at gauge Y +140.18.
  cylinder(g, m.gunmetal, 8.9, 6, 83, 127, -245, 8.9, 24)
  cylinder(g, m.brass, 11, 8, 83, 134, -245, 11, 6)
  cylinder(g, m.steel, 12, 2.18, 83, 139.09, -245, 12, 32)
  batch(g)
  g.name = 'Flood feed union and outlet seats'
  return g
}
