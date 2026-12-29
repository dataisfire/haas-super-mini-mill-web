import { Line3, Matrix4, Vector3 } from 'three'
import { MeshBVH } from 'three-mesh-bvh'
import { SMM, TABLE_CENTER } from '../src/cnc/machine.ts'

// Touching faces and interference fits are normal in the source STEP.
// Return witnesses for visual inspection, never treat a box hit as a crash.
export function audit({ body, head, work, s, setView, base, cad }) {
  const trees = new Map(),
    seen = new Set(),
    hits = [],
    all = new Set(),
    unsupported = new Set()
  const line = new Line3(),
    relative = new Matrix4(),
    normal = new Vector3(),
    other = new Vector3(),
    point = new Vector3()
  const poses = []
  const label = (m) =>
    (m.userData.stepSolid != null
      ? 'STEP ' + m.userData.stepSolid
      : m.name || m.parent.name || m.material.color?.getHexString() || 'mesh') +
    ' #' +
    m.id
  function check(name) {
    poses.push(name)
    work.update(s, [])
    head.update(s)
    body.updateMatrixWorld(true)
    const items = []
    body.traverseVisible((m) => {
      if (
        !m.isMesh ||
        (m.isInstancedMesh && !m.userData.way) ||
        m.userData.noCollide ||
        m.material.transparent ||
        m.material.isShaderMaterial ||
        !m.geometry.attributes.position?.count
      )
        return
      const g = m.geometry
      // The articulated cable changes vertex positions, not its transform.
      const version = g.attributes.position.version
      if (!g.boundingBox || version) g.computeBoundingBox()
      if (version && trees.get(g)?.version !== version) trees.delete(g)
      if (m.isInstancedMesh) {
        for (let i = 0; i < m.count; i++) {
          const matrixWorld = new Matrix4()
          m.getMatrixAt(i, matrixWorld)
          matrixWorld.premultiply(m.matrixWorld)
          const id = m.id + '-' + i
          const part = { geometry: g, name: m.name, userData: m.userData, id, matrixWorld }
          items.push({ m: part, box: g.boundingBox.clone().applyMatrix4(matrixWorld) })
          all.add(id)
        }
        return
      }
      const box = g.boundingBox.clone().applyMatrix4(m.matrixWorld)
      if (box.isEmpty()) return
      items.push({ m, box })
      all.add(m.id)
    })
    items.sort((a, b) => a.box.min.x - b.box.min.x)
    const linked = new Set()
    for (let i = 0; i < items.length; i++) {
      const { m: a, box } = items[i]
      const near = box.clone().expandByScalar(0.6)
      for (let j = i + 1; j < items.length && items[j].box.min.x <= near.max.x; j++) {
        const { m: b, box: bb } = items[j]
        if (!near.intersectsBox(bb)) continue
        linked.add(a)
        linked.add(b)
        if (!box.intersectsBox(bb)) continue
        relative.copy(a.matrixWorld).invert().multiply(b.matrixWorld)
        const key = [
          a.id,
          b.id,
          a.geometry.attributes.position.version,
          b.geometry.attributes.position.version,
          ...relative.elements.slice(0, 15).map((v) => Math.round(v * 10000)),
        ].join('/')
        if (seen.has(key)) continue
        seen.add(key)
        function tree(m) {
          if (!trees.has(m.geometry)) {
            const tree = new MeshBVH(m.geometry, { indirect: true })
            tree.version = m.geometry.attributes.position.version
            trees.set(m.geometry, tree)
          }
          return trees.get(m.geometry)
        }
        let kind
        tree(a).bvhcast(tree(b), relative, {
          intersectsTriangles(t, u) {
            t.getNormal(normal)
            u.getNormal(other)
            const dot = normal.dot(other)
            if (dot > 0.999999 && Math.abs(normal.dot(point.subVectors(t.a, u.a))) < 0.003) {
              t.getMidpoint(point)
              if (u.containsPoint(point)) kind = 'coincident'
              else if (t.containsPoint(u.getMidpoint(point))) kind = 'coincident'
            } else if (Math.abs(dot) < 0.99999) {
              const straddles = (tri, n, v) => {
                const d = n.dot(v),
                  x = n.dot(tri.a) - d,
                  y = n.dot(tri.b) - d,
                  z = n.dot(tri.c) - d
                return Math.min(x, y, z) < -0.03 && Math.max(x, y, z) > 0.03
              }
              if (
                straddles(t, other, u.a) &&
                straddles(u, normal, t.a) &&
                t.intersectsTriangle(u, line, true) &&
                line.distance() > 0.05
              ) {
                kind = 'crossing'
                line.getCenter(point)
              }
            }
            return !!kind
          },
        })
        if (kind)
          hits.push({
            pose: name,
            kind,
            a: label(a),
            b: label(b),
            near: point.applyMatrix4(a.matrixWorld).toArray().map(Math.round),
          })
      }
    }
    for (const { m } of items) if (!linked.has(m)) unsupported.add(label(m))
  }
  const { x, y, z } = SMM.travel
  setView('machine', false)
  cad.outer.visible = true
  base.visible = false
  for (const dx of [-x / 2, 0, x / 2])
    for (const dy of [-y / 2, 0, y / 2])
      for (const dz of [0, -z / 2, -z]) {
        Object.assign(s.machine, { x: TABLE_CENTER.x + dx, y: TABLE_CENTER.y + dy, z: dz })
        check([dx, dy, dz].join(','))
      }
  Object.defineProperty(s, 'segment', { value: { kind: 'atc', tool: 2 } })
  Object.assign(s.machine, { ...TABLE_CENTER, z: 0 })
  for (const view of ['machine', 'changer']) {
    setView(view, false)
    cad.outer.visible = view === 'machine'
    base.visible = !cad.outer.visible
    const phases = new Set([...Array.from({ length: 101 }, (_, i) => i / 100), 0.365, 0.775])
    for (const f of [...phases].sort((a, b) => a - b)) {
      Object.defineProperty(s, 'toolChange', { value: f, configurable: true })
      check(view + ' M06 ' + f)
    }
  }
  return {
    summary: {
      poses: poses.length,
      meshes: all.size,
      pairs: seen.size,
      candidates: hits.length,
      coincident: hits.filter((h) => h.kind === 'coincident').length,
      isolated: unsupported.size,
    },
    poses,
    hits,
    isolated: [...unsupported],
  }
}
