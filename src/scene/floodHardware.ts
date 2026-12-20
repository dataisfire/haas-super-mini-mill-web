import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import bodies from './cad/eugene-flood.json'
import { m, mesh } from './parts'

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
