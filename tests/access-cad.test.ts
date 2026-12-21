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
import { FRONT, SIDE, fitSideAperture, doorTravel, windowLift } from '../src/scene/accessGeometry'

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
test('The full door, pull and sash sweeps miss every fixed shell, roof and rack triangle', () => {
  const parked = FRONT.right - doorTravel(1)
  assert.equal(FRONT.right - parked, 533)
  assert.ok(parked - FRONT.pullInset - FRONT.pullRadius > FRONT.left)
  assert.ok(FRONT.face + 3 < FRONT.jamb)
  assert.equal(SIDE.bottom + SIDE.pullTop + windowLift(1), SIDE.top - SIDE.stopGap)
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
      const x = s.face + s.sign * SIDE.offset,
        y = SIDE.bottom - SIDE.overlap
      return [
        new Box3(
          new Vector3(x - 4, y, s.center - SIDE.blankWidth / 2),
          new Vector3(x + 4, y + SIDE.blankHeight + 10 + windowLift(1), s.center + SIDE.blankWidth / 2),
        ),
        new Box3(
          new Vector3(Math.min(x, x + s.sign * 78), SIDE.bottom + 23, s.center - 274),
          new Vector3(
            Math.max(x, x + s.sign * 78),
            SIDE.bottom + SIDE.pullTop + windowLift(1),
            s.center + 274,
          ),
        ),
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
    if (!near.length) continue
    for (let k = 0; k < indices.length; k += 3) {
      triangle(tri, p, indices, k)
      tri.a.add(off)
      tri.b.add(off)
      tri.c.add(off)
      if (near.some((zone) => zone.intersectsTriangle(tri)))
        assert.fail('contact on solid ' + i + ' triangle ' + k / 3)
    }
  }
})
