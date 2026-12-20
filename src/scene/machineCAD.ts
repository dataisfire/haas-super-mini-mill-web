import * as T from 'three'
import { modelBadge } from './labels'
import { m, group, mesh, box, contact, decal } from './parts'
import { SMM } from '../cnc/machine'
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
      const glass =
        (section.startsWith('DOOR') && i === 41) ||
        (section.startsWith('SIDE WINDOW') && [45, 46].includes(i))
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
                : [89, 104, 107, 112, 113].includes(i)
                  ? m.orange
                  : [90, 105, 108, 110, 114].includes(i)
                    ? m.brass
                    : [91, 106, 109, 111, 115].includes(i)
                      ? m.blue
                      : [77, 86, 118, 136, 137, 142, 143].includes(i)
                        ? m.steel
                        : (i >= 119 && i <= 124) || (i >= 138 && i <= 144)
                          ? m.gunmetal
                          : [5, 6, 25, 26, 27, 28, 38, 42, 63, 64, 66, 69, 79, 80, 81, 82, 83].includes(i)
                            ? m.carbon
                            : glass
                              ? m.glass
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
  const outer = group(parent),
    door = group(outer)
  door.userData.action = 'door'
  // The STEP door is parked inside the front wall. Bring its rear face
  // from 1020 mm to 1102 mm, just ahead of the 1098 mm enclosure lip.
  door.position.z = 82
  contact(outer, 2510, 1960, -80, 3, -60, 0.33, 0.68)
  contact(outer, 1770, 1330, -55, 4, -40, 0.51, 0.42)
  decal(outer, modelBadge(), 200, 194, -832, 1666, 598)
  // The trim and window are attached to the same moving door.
  for (const side of [-1, 1]) {
    box(door, m.carbon, 24, 850, 14, -70.7 + side * 263, 1282.7, 564, 3)
    box(door, m.carbon, 548, 24, 14, -70.7, 1282.7 + side * 414, 564, 3)
  }
  box(door, m.carbon, 645, 95, 12, -52, 799, 566, 4)
  // Back the open column slot with a telescoping way cover inside the skin.
  for (let i = 0; i < 17; i++) {
    box(outer, m.steel, 380, 62, 9, 0, 693 + i * 61, -375 + i * 0.55, 1)
    box(outer, m.dark, 380, 4, 10, 0, 663 + i * 61, -374 + i * 0.55)
  }
  const doorModel = cadAssembly(
    door,
    (b) => b.path.split('/')[2].startsWith('DOOR'),
    new T.Vector3(494.2, -CAD_DATUM.footY, -CAD_DATUM.spindleZ),
  )
  const fixed = cadAssembly(
    outer,
    (b) =>
      ['BASE', 'COLUMN', 'AIR (CALM)', 'ELECTRICAL', '45-GALLON', 'CHIP CHUTE'].some((n) =>
        b.path.split('/')[2].startsWith(n),
      ),
    new T.Vector3(0, -CAD_DATUM.footY, -CAD_DATUM.spindleZ),
  )
  // Avoid duplicated cabinets and reservoirs in the enclosure group.
  const skin = cadAssembly(
    outer,
    (b, i) =>
      i === 141 ||
      (i >= 56 && i <= 58) ||
      (i !== 24 &&
        i !== 32 &&
        ['ENCLOSURE', 'SIDE WINDOW', 'CONVENIENCE'].some((n) => b.path.split('/')[2].startsWith(n))),
    new T.Vector3(0, -CAD_DATUM.footY, -CAD_DATUM.spindleZ),
  )
  const ready = Promise.all([skin.ready, doorModel.ready, fixed.ready])
  return {
    outer,
    door,
    fixed: fixed.group,
    ready,
    update(open: number) {
      door.position.x = -SMM.layout.doorOpening * open
    },
  }
}
