import * as T from 'three'
import nozzles from '../cnc/flood-geometry.json'

// Register the pivot on the centerline of the third collision band.
// Positive adjustment tips the end toward the tool. The fixed nut stays put.
export const swivels = nozzles.map(({ tip, bands }) => {
  const [x, z] = bands[2],
    origin = new T.Vector3(...tip)
  const pivot = new T.Vector3(x, 53, z)
  const axis = new T.Vector3(z - tip[2], 0, tip[0] - x).normalize()
  return { pivot, origin, axis }
})
export function aimedOutlet(i: number, bias: number, out = new T.Vector3()) {
  const { pivot, origin, axis } = swivels[i]
  if (!bias) return out.copy(origin)
  return out
    .copy(origin)
    .sub(pivot)
    .applyAxisAngle(axis, bias * 0.006)
    .add(pivot)
}
export function swivelHardware(root: T.Group) {
  // Save the unadjusted coordinates so repeated aiming never accumulates drift.
  const sections = swivels.map(
    () =>
      [] as {
        p: T.BufferAttribute
        n: T.BufferAttribute
        i: number
        point: T.Vector3
        normal: T.Vector3
        mix: number
      }[],
  )
  const geos = new Set<T.BufferGeometry>()
  root.updateWorldMatrix(true, true)
  const local = root.matrixWorld.clone().invert()
  root.traverse((o) => {
    if (!(o instanceof T.Mesh)) return
    const rel = local.clone().multiply(o.matrixWorld)
    const p = o.geometry.attributes.position,
      n = o.geometry.attributes.normal
    for (let j = 0; j < p.count; j++) {
      const pos = new T.Vector3().fromBufferAttribute(p, j).applyMatrix4(rel)
      if (pos.y >= 54) continue
      const k = swivels.findIndex(({ origin }) => origin.distanceToSquared(pos) < 40 * 40)
      if (k < 0) continue
      sections[k].push({
        p,
        n,
        i: j,
        point: pos,
        normal: new T.Vector3().fromBufferAttribute(n, j),
        mix: 1 - T.MathUtils.smoothstep(pos.y, 43, 54),
      })
      geos.add(o.geometry)
    }
  })
  const prior = swivels.map(() => 0),
    v = new T.Vector3()
  return (aim: number[]) => {
    let dirty = false
    for (let i = 0; i < sections.length; i++) {
      const angle = aim[i]
      if (prior[i] === angle) continue
      prior[i] = angle
      dirty = true
      const { axis, pivot } = swivels[i]
      for (const a of sections[i]) {
        const t = angle * 0.006 * a.mix
        v.copy(a.point).sub(pivot).applyAxisAngle(axis, t).add(pivot)
        a.p.setXYZ(a.i, v.x, v.y, v.z)
        v.copy(a.normal).applyAxisAngle(axis, t)
        a.n.setXYZ(a.i, v.x, v.y, v.z)
      }
    }
    if (dirty)
      for (const g of geos) {
        g.attributes.position.needsUpdate = g.attributes.normal.needsUpdate = true
        g.computeBoundingSphere()
        g.computeBoundingBox()
      }
  }
}
