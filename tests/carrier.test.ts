import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { SMM } from '../src/cnc/machine'
import { CAD_DATUM } from '../src/scene/machineCAD'
import { carrierPath, carrierEnd, carrierLength } from '../src/scene/carrier'
import { type MachineBody, decodeMesh } from '../src/scene/cadMesh'
const data: MachineBody[] = JSON.parse(
  gunzipSync(readFileSync('src/scene/cad/haas-smm-2024.json.gz')).toString(),
)
test('Moving cable end clears the actual lid aperture and the rear flange seats behind the cabinet', () => {
  const head = carrierEnd(data[24], true),
    rear = carrierEnd(data[24], false)
  const cover = decodeMesh(data[83]).positions
  const top = SMM.tableHeight + SMM.maxNose - CAD_DATUM.gaugeY
  const p = head.getAttribute('position')
  // Cast every edge of the moving mount through the two faces of the lid.
  let intersections = 0
  for (const plane of [data[83].bounds[4] - 1.52, data[83].bounds[4]]) {
    const y = plane + top
    const rim = []
    for (let i = 0; i < cover.length; i += 3) {
      if (
        Math.abs(cover[i + 1] - plane) < 0.05 &&
        Math.abs(cover[i]) < 72 &&
        Math.abs(cover[i + 2] - CAD_DATUM.spindleZ) < 40
      )
        rim.push(cover[i + 2] - CAD_DATUM.spindleZ)
    }
    assert.ok(rim.length >= 4)
    for (let j = 0; j < p.count; j++) {
      const k = j % 3 === 2 ? j - 2 : j + 1
      const t = (y - p.getY(j)) / (p.getY(k) - p.getY(j))
      if (!(t >= 0 && t <= 1)) continue
      const z = p.getZ(j) + t * (p.getZ(k) - p.getZ(j))
      const x = p.getX(j) + t * (p.getX(k) - p.getX(j))
      assert.ok(
        Math.abs(x) < 71.4 && z > Math.min(...rim) + 0.5 && z < Math.max(...rim) - 0.5,
        'sleeve at ' + x + ',' + z,
      )
      intersections++
    }
  }
  assert.ok(intersections > 12)
  rear.computeBoundingBox()
  assert.ok(Math.abs(rear.boundingBox!.max.z - (data[11].bounds[2] - CAD_DATUM.spindleZ)) < 0.01)
})
test('Cable route holds its length and clears the spindle lid and rear cabinet throughout travel', () => {
  const head = carrierEnd(data[24], true),
    rear = carrierEnd(data[24], false)
  head.computeBoundingBox()
  rear.computeBoundingBox()
  const cabinet = data[11].bounds
  const lid = data[82].bounds[4] + SMM.tableHeight + SMM.maxNose - CAD_DATUM.gaugeY
  for (let i = 0; i <= 381; i++) {
    const z = (-SMM.travel.z * i) / 381,
      at = carrierPath(z)
    let prev = at(0),
      length = 0
    assert.ok(Math.abs(prev.y - head.boundingBox!.max.y - z) < 0.01)
    for (let j = 1; j <= 500; j++) {
      const q = at((j * carrierLength) / 500)
      length += Math.hypot(q.y - prev.y, q.depth - prev.depth)
      for (const d of [-31.75, 31.75]) {
        const y = q.y + d * Math.sin(q.angle),
          depth = q.depth + d * Math.cos(q.angle)
        if (depth >= -434) assert.ok(y > lid + z, 'cover at ' + z)
        if (depth >= cabinet[2] - CAD_DATUM.spindleZ - 0.01 && depth <= cabinet[5] - CAD_DATUM.spindleZ)
          assert.ok(y > cabinet[4] - CAD_DATUM.footY, 'cabinet at ' + z)
        assert.ok(y <= SMM.layout.height)
      }
      prev = q
    }
    assert.ok(Math.abs(length - carrierLength) < 0.01)
    assert.ok(Math.abs(prev.y - rear.boundingBox!.max.y) < 0.01)
    assert.ok(Math.abs(prev.depth + 794.35) < 0.01)
  }
})
