// Pass Eugene's site/assets/smm-model.js. Read the JSON assignment as data.
import { readFileSync, writeFileSync } from 'node:fs'
import { format } from 'prettier'
const source = readFileSync(process.argv[2], 'utf8').trim()
if (!source.startsWith('window.__SMM={') || !source.endsWith('};'))
  throw Error('Expected the supplied machine model')
const { bodies } = JSON.parse(source.slice('window.__SMM='.length, -1))
// Register the five outlet faces to the Super Mini Mill STEP gauge plane.
const shift = 8.9 - 483
const round = (n) => Math.round(n * 1000) / 1000
const data = (str, ArrayType) => new ArrayType(Uint8Array.from(Buffer.from(str, 'base64')).buffer)
const base64 = (a) => Buffer.from(a.buffer).toString('base64')
const center = (points, k) => {
  const values = points.map((p) => p[k])
  return round((Math.max(...values) + Math.min(...values)) / 2)
}

// Include triangle crossings of each horizontal plane. Rounding outward
// keeps a narrow cylinder conservative even when a face spans several bands.
function clearance(vertices, indices, lo, hi) {
  const pts = vertices.filter((p) => p[1] >= lo && p[1] <= hi)
  for (let i = 0; i < indices.length; i++) {
    const a = vertices[indices[i]],
      b = vertices[indices[i % 3 === 2 ? i - 2 : i + 1]]
    for (const y of [lo, hi])
      if ((a[1] - y) * (b[1] - y) < 0) {
        const t = (y - a[1]) / (b[1] - a[1])
        pts.push([a[0] + (b[0] - a[0]) * t, y, a[2] + (b[2] - a[2]) * t])
      }
  }
  const x = center(pts, 0),
    z = center(pts, 2)
  const radius = Math.max(...pts.map((p) => Math.hypot(p[0] - x, p[2] - z)))
  return [x, z, lo, Math.ceil(radius * 100) / 100]
}

const meshes = [],
  nozzles = []
for (const id of [5, 2, 3, 6, 7, 8]) {
  const matches = bodies.filter((b) => b.path === 'Z-Axis:1' && b.name === 'Body' + id)
  if (matches.length !== 1 || matches[0].mat !== 'Stainless Steel - Satin')
    throw Error('Unexpected body ' + id)
  const b = matches[0],
    p = data(b.pos, Float32Array),
    n = data(b.nrm, Float32Array),
    idx = data(b.idx, Uint32Array)
  if (
    p.length !== n.length ||
    p.length % 3 ||
    idx.length % 3 ||
    p.length / 3 > 65535 ||
    idx.some((i) => i >= p.length / 3)
  )
    throw Error('Invalid mesh ' + id)
  const v = []
  for (let i = 0; i < p.length; i += 3) {
    p[i + 1] += shift
    v.push([p[i], p[i + 1], p[i + 2]])
  }
  meshes.push({ id, pos: base64(p), nrm: b.nrm, idx: base64(new Uint16Array(idx)) })
  if (id === 5) continue
  // The flat outlet end has a common downward-facing normal on its rim.
  const face = v.filter((a, i) => a[1] < 30 && Math.abs(n[3 * i + 1] + 0.848) < 0.001)
  if (face.length < 6) throw Error('Missing outlet face ' + id)
  const tip = [0, 1, 2].map((k) => center(face, k))
  if (face.some((a) => Math.hypot(...a.map((x, k) => x - tip[k])) > 3.5)) throw Error('Unexpected rim ' + id)
  const low = Math.floor(Math.min(...v.map((p) => p[1])) * 100) / 100
  const cuts = [low, 36, 49, 62, 80]
  const bands = cuts.slice(1).map((end, i) => clearance(v, idx, cuts[i], end))
  nozzles.push({ id, tip, bands })
}
writeFileSync('src/scene/cad/eugene-flood.json', JSON.stringify(meshes) + '\n')
writeFileSync(
  'src/cnc/flood-geometry.json',
  await format(JSON.stringify(nozzles), { parser: 'json', printWidth: 110 }),
)
