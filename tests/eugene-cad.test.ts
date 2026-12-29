import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import {
  BufferGeometry,
  BufferAttribute,
  DoubleSide,
  Mesh,
  MeshBasicMaterial,
  Raycaster,
  Vector3,
} from 'three'
import { decodeMesh, type MachineBody } from '../src/scene/cadMesh'
import { CAD_DATUM } from '../src/scene/machineCAD'
import { SMM, SLOT_CENTERS, VISE } from '../src/cnc/machine'
import { exchangePose, GRIPPER, exchangePhase } from '../src/scene/smtc'
const packed = readFileSync('src/scene/cad/haas-smm-2024.json.gz')
const data: MachineBody[] = JSON.parse(gunzipSync(packed).toString())
const near = (a: number, b: number, tol = 0.05) => assert.ok(Math.abs(a - b) < tol, a + ' vs ' + b)
function surface(id: number) {
  const { positions, indices } = decodeMesh(data[id])
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new BufferAttribute(positions, 3))
  geometry.setIndex(new BufferAttribute(indices, 1))
  return new Mesh(geometry, new MeshBasicMaterial({ side: DoubleSide }))
}
test('Rev 2 mesh decodes all 185 named solids inside source design bounds', () => {
  assert.equal(data.length, 185)
  assert.ok(packed.length < 4_000_000)
  let rendered = 0,
    original = 0
  for (const b of data) {
    assert.match(b.path, /smm_solid_models_01_2024_Rev_2/)
    const { positions: p, indices } = decodeMesh(b)
    assert.ok(p.length > 0 && indices.length > 0, b.path)
    for (let k = 0; k < p.length; k++) {
      const a = k % 3
      if (!(p[k] >= b.bounds[a] - 0.1 && p[k] <= b.bounds[a + 3] + 0.1)) assert.fail(b.path + ' bound ' + a)
    }
    rendered += indices.length / 3
    original += b.originalTriangles
  }
  assert.ok(original > 1_250_000 && rendered < 650000)
  assert.throws(() => decodeMesh({ ...data[41], p: data[41].p.slice(0, 4) }), /mesh stream/)
})
test('Two mounting axes and the OTS row land inside actual STEP table throats', () => {
  const table = surface(65)
  const sample = (x: number, z: number) => {
    const ray = new Raycaster(
      new Vector3(CAD_DATUM.tableX + x, 360, CAD_DATUM.tableZ + z),
      new Vector3(0, -1, 0),
    )
    return ray.intersectObject(table)[0].point.y - CAD_DATUM.tableY
  }
  for (const x of [...VISE.mountCenters, 196.4]) {
    for (const z of SLOT_CENTERS) {
      for (const side of [-1, 1]) {
        near(sample(x, z + side * 6), -SMM.table.throat - SMM.table.undercutDepth - SMM.table.relief, 0.05)
        near(sample(x, z + side * 10), 0)
      }
    }
  }
})
test('Source gripper arcs map to the 530 mm exchange diameter and both flange grooves', () => {
  const { positions: p } = decodeMesh(data[142])
  const counts = [0, 0]
  const { rotation, dx, dz, scale } = GRIPPER
  near(dx * Math.cos(rotation) * scale + dz * Math.sin(rotation) * scale, SMM.layout.armReach, 0.0001)
  near(-dx * Math.sin(rotation) + dz * Math.cos(rotation), 0, 0.0001)
  for (let j = 0; j < p.length; j += 3) {
    const x = p[j] - GRIPPER.x,
      z = p[j + 2] - GRIPPER.z,
      n = Math.sign(z)
    const r = Math.hypot(x - dx * n, z - dz * n)
    if (Math.abs(r - 32.5) < 0.13) counts[n > 0 ? 1 : 0]++
  }
  assert.ok(
    counts.every((n) => n >= 16),
    String(counts),
  )
  // The flange bears on the narrow land, not on the arm's mid-plane.
  const land = []
  for (let j = 0; j < p.length; j += 3) {
    const r = Math.hypot(p[j] - GRIPPER.x - dx, p[j + 2] - GRIPPER.z - dz)
    if (r > 29 && r < 29.3) land.push(p[j + 1])
  }
  assert.ok(land.length > 40)
  near((Math.min(...land) + Math.max(...land)) / 2, GRIPPER.mid, 0.13)
  const grab = exchangePose(0.39)
  near(grab.outgoing.y - grab.height, 29.6)
  for (let i = 0; i <= 1000; i++) {
    const f = i / 1000,
      pose = exchangePose(f)
    if (pose.tip < Math.PI / 2) near(pose.doors, 1)
    if (pose.carrying) {
      near(pose.latch, 1)
      near(pose.tip, 0)
      near(pose.incoming.distanceTo(pose.outgoing), 530)
    }
    if (exchangePhase(f) === 'Exchange') {
      near(pose.height, SMM.tableHeight + SMM.layout.armSwing)
      assert.ok(pose.outgoing.y + 101 < SMM.tableHeight + SMM.maxNose)
    }
  }
})
test('Outboard magazine clears the hood, neighboring CT40 flanges and moving pickup', () => {
  const r = SMM.layout.drumDiameter / 2
  const pitch = 2 * r * Math.sin(Math.PI / SMM.pockets)
  assert.ok(pitch > SMM.toolLimit.diameter + 3)
  const pickup = exchangePose(0).incoming
  const parkedX = pickup.x - 104 - SMM.toolLimit.length
  assert.ok(parkedX > -855)
  assert.ok(parkedX < pickup.x)
  const { positions } = decodeMesh(data[117])
  let end = Infinity
  for (let i = 1; i < positions.length; i += 3) end = Math.min(end, positions[i])
  near(end, CAD_DATUM.gaugeY)
})
