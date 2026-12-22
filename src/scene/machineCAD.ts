import * as T from 'three'
import { modelBadge } from './labels'
import { m, group, mesh, box, contact, decal } from './parts'
import { accessPanels } from './enclosure'
import { fitSideAperture, roofMount, SIDE_PULL, sidePullMount } from './accessGeometry'
import { decodeMesh, type MachineBody as Body } from './cadMesh'
const geometryCache = new Map<number, T.BufferGeometry>()
let pending: Promise<Body[]> | undefined
export function machineBodies() {
  return (pending ??= import('./cad/haas-smm-2024.json.gz?url')
    .then(({ default: modelUrl }) => fetch(modelUrl))
    .then(async (r) => {
      if (!r.ok) throw Error('Machine CAD download failed')
      // Some static servers send .gz assets with Content-Encoding: gzip,
      // so fetch has already decompressed them. Embedded offline assets retain
      // the gzip header and still need decompression here.
      const data = new Uint8Array(await r.arrayBuffer())
      const stream = new Blob([data]).stream()
      const decoded =
        data[0] === 0x1f && data[1] === 0x8b ? stream.pipeThrough(new DecompressionStream('gzip')) : stream
      return JSON.parse(await new Response(decoded).text()) as Body[]
    }))
}
function geometry(b: Body, index: number, hood: boolean) {
  // The export fuses the left roof and rear wall with the SMTC cover.
  // Only the cover remains visible when looking inside the enclosure.
  const key = hood && index === 141 ? -141 : index
  let g = geometryCache.get(key)
  if (!g) {
    g = new T.BufferGeometry()
    const { positions: p, indices } = decodeMesh(b)
    if (index === 8 || index === 17) fitSideAperture(p, index, CAD_DATUM.footY, CAD_DATUM.spindleZ)
    g.setAttribute('position', new T.BufferAttribute(p, 3))
    let length = indices.length
    if (index === 141) {
      length = 0
      for (let j = 0; j < indices.length; j += 3) {
        const a = 3 * indices[j],
          b = 3 * indices[j + 1],
          c = 3 * indices[j + 2]
        const cover =
          p[a + 1] + p[b + 1] + p[c + 1] > 3 * 800 &&
          p[a] + p[b] + p[c] < -3 * 152 &&
          p[a + 2] + p[b + 2] + p[c + 2] < 3 * 765
        if (cover === hood) {
          indices[length++] = indices[j]
          indices[length++] = indices[j + 1]
          indices[length++] = indices[j + 2]
        }
      }
    }
    g.setIndex(new T.BufferAttribute(indices.subarray(0, length), 1))
    g.computeVertexNormals()
    // Surface UVs use design coordinates so brushed finishes retain their scale.
    const uv = new Float32Array((p.length / 3) * 2)
    for (let i = 0; i < p.length / 3; i++) {
      uv[i * 2] = p[i * 3] / 180
      uv[i * 2 + 1] = (p[i * 3 + 1] + p[i * 3 + 2]) / 180
    }
    g.setAttribute('uv', new T.BufferAttribute(uv, 2))
    geometryCache.set(key, g)
  }
  return g
}
export function cadAssembly(
  parent: T.Group,
  select: (b: Body, index: number) => boolean,
  offset: T.Vector3,
  hood = false,
) {
  const g = group(parent)
  g.position.copy(offset)
  g.name = 'Haas STEP · January 2024 Rev 2'
  const ready = machineBodies().then((data) => {
    data.forEach((b, i) => {
      if (!select(b, i)) return
      const section = b.path.split('/')[2],
        dark = b.rgb.every((v) => v < 100)
      const mat =
        i === 141
          ? hood
            ? m.carbon
            : m.enamel
          : i === 56
            ? m.satin
            : i === 78 || i === 85 || i === 116
              ? m.cast
              : i === 117 || i === 139
                ? m.chrome
                : [77, 87, 88, 103, 118, 136, 137, 142, 143].includes(i)
                  ? m.steel
                  : (i >= 119 && i <= 124) || (i >= 138 && i <= 144)
                    ? m.gunmetal
                    : [5, 6, 25, 26, 27, 28, 63, 64, 66, 69, 79, 80, 81, 82, 83].includes(i)
                      ? m.carbon
                      : section.startsWith('TABLES')
                        ? m.satin
                        : section.startsWith('COLUMN') || section.startsWith('BASE')
                          ? m.cast
                          : dark
                            ? m.gunmetal
                            : m.enamel
      const part = mesh(g, mat, geometry(b, i, hood))
      part.name = b.path
      part.userData.stepSolid = i
    })
    return g
  })
  return { group: g, ready }
}
export const CAD_DATUM = {
  spindleZ: 501.167,
  gaugeY: 781.1,
  tableX: -86.986,
  tableY: 303.6,
  tableZ: 457.2,
  footY: -551.259,
}
export function cadShell(parent: T.Group) {
  const outer = group(parent)
  const access = accessPanels(outer, true)
  contact(outer, 2510, 1960, -80, 3, -60, 0.33, 0.68)
  contact(outer, 1770, 1330, -55, 4, -40, 0.51, 0.42)
  decal(outer, modelBadge(), 200, 194, -832, 1666, 598)
  // Back the open column slot with a telescoping way cover inside the skin.
  for (let i = 0; i < 17; i++) {
    box(outer, m.steel, 380, 62, 9, 0, 693 + i * 61, -375 + i * 0.55, 1)
    box(outer, m.dark, 380, 4, 10, 0, 663 + i * 61, -374 + i * 0.55)
  }
  const fixed = cadAssembly(
    outer,
    (b) =>
      ['BASE', 'COLUMN', 'AIR (CALM)', 'ELECTRICAL', '45-GALLON', 'CHIP CHUTE'].some((n) =>
        b.path.split('/')[2].startsWith(n),
      ),
    new T.Vector3(0, -CAD_DATUM.footY, -CAD_DATUM.spindleZ),
  )
  // Keep the actual sloping pan and channel in both exterior and cut views.
  const trough = group(parent)
  trough.visible = false
  const inPan = (i: number) => i >= 25 && i <= 31
  const pan = cadAssembly(trough, (_, i) => inPan(i), new T.Vector3(0, -CAD_DATUM.footY, -CAD_DATUM.spindleZ))
  // Avoid duplicated cabinets and reservoirs in the enclosure group.
  const skin = cadAssembly(
    outer,
    (b, i) =>
      i === 141 ||
      (i >= 56 && i <= 58) ||
      (!inPan(i) &&
        i !== 24 &&
        i !== 32 &&
        ['ENCLOSURE', 'CONVENIENCE'].some((n) => b.path.split('/')[2].startsWith(n))),
    new T.Vector3(0, -CAD_DATUM.footY, -CAD_DATUM.spindleZ),
  )
  const roof = cadAssembly(
    access.door,
    (_, i) => i === 40,
    new T.Vector3(roofMount.x, -CAD_DATUM.footY, roofMount.z - CAD_DATUM.spindleZ),
  )
  // Install just the two folded pieces. The glass and its guides are
  // already part of the moving sash, independent of the fixed enclosure.
  const mount = sidePullMount()
  const handle = cadAssembly(
    access.left,
    (_, i) => SIDE_PULL.solids.some((id) => id === i),
    new T.Vector3(mount.x, mount.y, mount.z),
  )
  handle.group.rotation.y = mount.angle
  handle.group.name = 'Haas 10000244561 · sheet-metal pull and latch'
  // Both sashes have outward-facing local axes. Share geometry, not motion.
  const pulls = handle.ready.then((pull) => access.right.add(pull.clone()))
  const ready = Promise.all([skin.ready, fixed.ready, roof.ready, pulls, pan.ready])
  return {
    outer,
    trough,
    ...access,
    fixed: fixed.group,
    ready,
  }
}
