import { Matrix4, Vector3, type Mesh, type Object3D, type Material } from 'three'

// Snapshot only physical surfaces, once in each rigid part's coordinate
// system. The root can be hidden by the current camera or cutaway mode.
export function collisionMesh(anchor: Object3D, sources: Object3D[], skip?: (o: Object3D) => boolean) {
  const meshes: Mesh[] = []
  let count = 0
  function visit(o: Object3D) {
    if (o.userData.noCollide || skip?.(o)) return
    const mesh = o as Mesh & { isInstancedMesh?: boolean }
    if (mesh.isMesh && !mesh.isInstancedMesh) {
      const mat = mesh.material as Material & { map?: unknown; isShadowMaterial?: boolean }
      const {
        index,
        attributes: { position },
      } = mesh.geometry
      if (position && !mat.isShadowMaterial && !(mat.transparent && mat.map)) {
        meshes.push(mesh)
        count += Math.floor((index?.count ?? position.count) / 3) * 9
      }
    }
    for (const child of o.children) if (child.visible) visit(child)
  }
  anchor.updateWorldMatrix(true, false)
  const inv = anchor.matrixWorld.clone().invert()
  for (const source of sources) {
    source.updateWorldMatrix(true, true)
    visit(source)
  }
  // With the vise, spindle and enclosure this can be several hundred
  // thousand faces. Avoid a growing JS array and boxing each component.
  const out = new Float32Array(count)
  const rel = new Matrix4(),
    p = new Vector3()
  let dest = 0
  for (const mesh of meshes) {
    const {
      index,
      attributes: { position },
    } = mesh.geometry
    rel.multiplyMatrices(inv, mesh.matrixWorld)
    const n = Math.floor((index?.count ?? position.count) / 3) * 3
    for (let i = 0; i < n; i++) {
      p.fromBufferAttribute(position, index ? index.getX(i) : i).applyMatrix4(rel)
      p.toArray(out, dest)
      dest += 3
    }
  }
  return out
}
