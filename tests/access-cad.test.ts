import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import {
  Box3,
  Vector3,
  Triangle,
  Raycaster,
  BufferGeometry,
  Mesh,
  BufferAttribute,
  DoubleSide,
  MeshBasicMaterial,
} from 'three'
import { decodeMesh, type MachineBody } from '../src/scene/cadMesh'
import { CAD_DATUM } from '../src/scene/machineCAD'
import { channel } from '../src/scene/cuttingGeometry'
import {
  FRONT,
  roofMount,
  SIDE,
  SIDE_PULL,
  sidePullMount,
  fitSideAperture,
  doorTravel,
  windowLift,
} from '../src/scene/accessGeometry'

const data: MachineBody[] = JSON.parse(
  gunzipSync(readFileSync('src/scene/cad/haas-smm-2024.json.gz')).toString(),
)
const { footY, spindleZ } = CAD_DATUM
function triangle(t: Triangle, p: Float32Array, indices: Uint16Array | Uint32Array, k: number) {
  t.a.fromArray(p, indices[k] * 3)
  t.b.fromArray(p, indices[k + 1] * 3)
  t.c.fromArray(p, indices[k + 2] * 3)
}

test('Both fitted side cutouts retain face orientation and meet the 583 mm span and MLD heights', () => {
  const tri = new Triangle(),
    before = new Triangle(),
    a = new Vector3(),
    b = new Vector3()
  for (const id of [8, 17]) {
    const { positions: p, indices } = decodeMesh(data[id])
    const raw = p.slice()
    fitSideAperture(p, id, footY, spindleZ)
    for (let k = 0; k < indices.length; k += 3) {
      triangle(tri, p, indices, k)
      triangle(before, raw, indices, k)
      if (before.getArea() > 1e-6)
        assert.ok(before.getNormal(a).dot(tri.getNormal(b)) > 0, 'inverted or collapsed triangle ' + k / 3)
    }
    const geo = new BufferGeometry()
      .setAttribute('position', new BufferAttribute(p, 3))
      .setIndex(new BufferAttribute(indices, 1))
      .translate(0, -footY, -spindleZ)
    const skin = new Mesh(geo, new MeshBasicMaterial({ side: DoubleSide }))
    const side = id === 8 ? SIDE.right : SIDE.left
    function ray(y: number, z: number, dy: number, dz: number) {
      return new Raycaster(new Vector3(side.face - side.sign, y, z), new Vector3(0, dy, dz)).intersectObject(
        skin,
      )
    }
    for (const height of [829, 1142, 1440]) {
      const [left, right] = ray(height, -360, 0, 1)
      assert.ok(Math.abs(right.point.z - left.point.z - 583) < 0.1)
    }
    for (const z of [-270, -160, 0, 160, 270]) {
      const [bottom, top] = ray(720, z, 1, 0)
      assert.ok(Math.abs(bottom.point.y - 743) < 1)
      assert.ok(Math.abs(top.point.y - 1505) < 1)
    }
  }
})
function pullBounds(id: number) {
  const { positions } = decodeMesh(data[id])
  const mount = sidePullMount()
  const bounds = new Box3()
  for (let i = 0; i < positions.length; i += 3) {
    const p = new Vector3().fromArray(positions, i).applyAxisAngle(new Vector3(0, 1, 0), mount.angle)
    p.add(new Vector3(mount.x, mount.y, mount.z))
    if (Math.abs(p.x) > SIDE.width / 2 - 9) assert.ok(p.z < 44, 'fold strikes side trim')
    bounds.expandByPoint(p)
  }
  return bounds
}

test('Original left channel seats on the sill and its spring enters the header pocket at full lift', () => {
  for (const i of [...SIDE_PULL.solids, 45]) assert.ok(data[i].path.endsWith('/10000244561'))
  const glass = data[45].bounds
  assert.deepEqual(SIDE_PULL.origin, [glass[0], glass[1], (glass[2] + glass[5]) / 2])
  const tab = pullBounds(43),
    rail = pullBounds(44)
  // The tessellated toe lands 0.064 mm above the design extremum.
  const clearance = rail.min.y - (SIDE_PULL.seat - SIDE_PULL.lowerFold)
  assert.ok(clearance >= 0 && clearance < 0.1)
  assert.ok(rail.max.y + windowLift(1) < SIDE.top)
  assert.ok(rail.min.z > 14 && rail.max.z > SIDE_PULL.skin + 30)
  assert.ok(tab.min.x > -SIDE.width / 2 + 3 && tab.max.x < SIDE.width / 2 - 3)
  assert.ok(tab.max.z + 3 < SIDE_PULL.headerInside)
  const top = tab.max.y + windowLift(1)
  assert.ok(top > SIDE.top && top < SIDE.top + SIDE_PULL.pocketHeight - 3)
})

test('The full door, pull and sash sweeps miss every fixed shell, roof and rack triangle', () => {
  const parked = FRONT.right - doorTravel(1)
  assert.equal(FRONT.right - parked, 533)
  assert.ok(parked - FRONT.pullInset - FRONT.pullRadius > FRONT.left)
  assert.ok(FRONT.face + 3 < FRONT.jamb)
  assert.equal(SIDE.bottom + SIDE.pullTop + windowLift(1), SIDE.top - SIDE.stopGap)
  const roof = data[40].bounds
  const sweptRoof = new Box3(
    new Vector3(roof[0] + roofMount.x - doorTravel(1), roof[1] - footY, roof[2] - spindleZ + roofMount.z),
    new Vector3(roof[3] + roofMount.x, roof[4] - footY, roof[5] - spindleZ + roofMount.z),
  )
  assert.ok(sweptRoof.min.x + doorTravel(1) < FRONT.left && sweptRoof.max.x > FRONT.right)
  assert.ok(sweptRoof.max.z < FRONT.back)
  // The rear folded lip passes over the fixed rail. Check each swept
  // triangle separately so the empty space under the lip stays clear.
  const { positions: rp, indices: ri } = decodeMesh(data[40])
  const roofZones: Box3[] = []
  const shift = new Vector3(roofMount.x, -footY, roofMount.z - spindleZ)
  for (let k = 0; k < ri.length; k += 3) {
    const t = new Triangle()
    triangle(t, rp, ri, k)
    const zone = new Box3().setFromPoints([t.a, t.b, t.c]).translate(shift)
    zone.min.x -= doorTravel(1)
    roofZones.push(zone)
  }
  const sweeps = [
    new Box3(
      new Vector3(FRONT.left - FRONT.overlap - doorTravel(1), FRONT.bottom, FRONT.back),
      new Vector3(FRONT.right, FRONT.top, FRONT.face + 3),
    ),
    new Box3(
      new Vector3(parked - FRONT.pullInset - FRONT.pullRadius, 965, FRONT.face),
      new Vector3(FRONT.right - FRONT.pullInset + FRONT.pullRadius, 1329, 695),
    ),
    ...[SIDE.left, SIDE.right].flatMap((s) => {
      const x = s.face + s.sign * s.offset,
        y = SIDE.bottom - SIDE.overlap
      return [
        new Box3(
          new Vector3(x - 4, y, s.center - SIDE.blankWidth / 2),
          new Vector3(x + 4, y + SIDE.blankHeight + 10 + windowLift(1), s.center + SIDE.blankWidth / 2),
        ),
        ...SIDE_PULL.solids.map((id) => {
          const { min, max } = pullBounds(id)
          const corners = [min, max].map(
            (p) => new Vector3(s.face + s.sign * p.z, p.y, s.center - s.sign * p.x),
          )
          const sweep = new Box3().setFromPoints(corners)
          sweep.max.y += windowLift(1)
          return sweep
        }),
      ]
    }),
  ]
  const tri = new Triangle(),
    off = new Vector3(0, -footY, -spindleZ)
  for (const [i, record] of data.entries()) {
    if (!((i <= 36 && i !== 24 && i !== 32) || i === 141 || (i >= 56 && i <= 58) || i >= 145)) continue
    const { positions: p, indices } = decodeMesh(record)
    if (i === 8 || i === 17) fitSideAperture(p, i, footY, spindleZ)
    const bounds = new Box3(
      new Vector3(...record.bounds.slice(0, 3)),
      new Vector3(...record.bounds.slice(3)),
    ).translate(off)
    const near = sweeps.filter((zone) => zone.intersectsBox(bounds))
    const checkRoof = sweptRoof.intersectsBox(bounds)
    if (!near.length && !checkRoof) continue
    for (let k = 0; k < indices.length; k += 3) {
      triangle(tri, p, indices, k)
      tri.a.add(off)
      tri.b.add(off)
      tri.c.add(off)
      if (
        checkRoof &&
        sweptRoof.intersectsTriangle(tri) &&
        roofZones.some((zone) => zone.intersectsTriangle(tri))
      )
        assert.fail(`roof contact on solid ${i} triangle ${k / 3}`)
      if (near.some((zone) => zone.intersectsTriangle(tri)))
        assert.fail('contact on solid ' + i + ' triangle ' + k / 3)
    }
  }
})

test('The rotating auger clears the Rev 2 chip pan and outlet by at least 3 mm', () => {
  const { axis, z, left, right, radius } = channel
  const center = new Vector3(0, axis + footY, z + spindleZ)
  const flange = data[181].bounds
  assert.ok(Math.abs((flange[1] + flange[4]) / 2 - center.y) < 0.05)
  assert.ok(Math.abs((flange[2] + flange[5]) / 2 - center.z) < 0.05)
  // Find a separating plane outside the swept cylinder for every
  // triangle whose X range overlaps the screw. This covers all angles.
  const normals = Array.from(
    { length: 72 },
    (_, i) => new Vector3(0, Math.cos((i * Math.PI) / 36), Math.sin((i * Math.PI) / 36)),
  )
  const tri = new Triangle()
  const gap = radius + 3
  for (const [id, body] of data.entries()) {
    const [x0, y0, z0, x1, y1, z1] = body.bounds
    if (
      x1 < left ||
      x0 > right ||
      y1 < center.y - gap ||
      y0 > center.y + gap ||
      z1 < center.z - gap ||
      z0 > center.z + gap
    )
      continue
    const { positions, indices } = decodeMesh(body)
    for (let k = 0; k < indices.length; k += 3) {
      triangle(tri, positions, indices, k)
      const { a, b, c } = tri
      if (Math.max(a.x, b.x, c.x) < left || Math.min(a.x, b.x, c.x) > right) continue
      a.sub(center)
      b.sub(center)
      c.sub(center)
      if (!normals.some((n) => a.dot(n) > gap && b.dot(n) > gap && c.dot(n) > gap))
        assert.fail('Auger clearance on solid ' + id + ' triangle ' + k / 3)
    }
  }
})
