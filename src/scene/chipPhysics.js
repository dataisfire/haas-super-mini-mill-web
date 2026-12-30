/*
 * Chip and coolant physics for the Super Mini Mill simulator.
 *
 * Chips leave the cutter where each tooth exits the material, at a speed set
 * by the cutter's surface speed, lifted by the flute helix. They fly with
 * gravity and air drag, collide with the real machine geometry (enclosure
 * walls, door glass, table, vise, part, chip trough, spindle head) and settle
 * on whatever they hit. A wet chip or a coolant-wetted surface damps the
 * bounce and holds chips by adhesion, so chips stick to walls and glass when
 * flood coolant is on and slide off steep faces when dry.
 *
 * Coolant leaves the nozzles as jets, hits the tool, and is flung off by the
 * spinning cutter or runs down onto the part. Droplets splash on impact and
 * run down steep surfaces. Flowing coolant also flushes chips away from the
 * cut and washes them down sloped surfaces into the chip trough, where the
 * auger carries them out.
 *
 * Collision meshes are copied from the rendered scene into one uniform grid
 * per moving part (frame). Settled chips are drawn as instances parented to
 * their frame, so they ride along with the table, saddle, doors and head.
 * Adapted from Eugene's mini-mill, commit 1597b1bec273b12709f69095f7f705cdc83638c4.
 * https://github.com/khaserlfuiaweo/mini-mill/blob/1597b1bec273b12709f69095f7f705cdc83638c4/site/assets/chip-physics.js
 * Adaptations here register the vertical sashes, CAD pan and vise, bind
 * release to actual cutting and use the workpiece's live material columns.
 * Units are millimetres and seconds. World +Y is up, machine Y is world -Z.
 */
import * as three from 'three'
import { SLOT_CENTERS, TABLE_CENTER, SMM } from '../cnc/machine'
import { collisionMesh } from './collisionMesh'
import { toolEvents } from '../cnc/realism'
import { coolantDrops } from './coolantDrops'
import { stockCast } from './stockContact'
import { channel, chipCurl, effectStep } from './cuttingGeometry'

const G = 9810
function lerp(a, b, t) {
  return a + (b - a) * t
}
function clamp(v, a, b) {
  return v < a ? a : v > b ? b : v
}

// ---------------------------------------------------------------------------
// Triangle soup in a uniform grid, with a segment cast (3D DDA).
// ---------------------------------------------------------------------------
function TriGrid(src, cell) {
  var n = (src.length / 9) | 0
  var T = new Float32Array(n * 12)
  var mnx = Infinity,
    mny = Infinity,
    mnz = Infinity
  var mxx = -Infinity,
    mxy = -Infinity,
    mxz = -Infinity
  var k, o, i
  for (k = 0; k < n; k++) {
    o = k * 9
    var ax = src[o],
      ay = src[o + 1],
      az = src[o + 2]
    var e1x = src[o + 3] - ax,
      e1y = src[o + 4] - ay,
      e1z = src[o + 5] - az
    var e2x = src[o + 6] - ax,
      e2y = src[o + 7] - ay,
      e2z = src[o + 8] - az
    var cx = e1y * e2z - e1z * e2y,
      cy = e1z * e2x - e1x * e2z,
      cz = e1x * e2y - e1y * e2x
    var cl = Math.sqrt(cx * cx + cy * cy + cz * cz)
    i = k * 12
    T[i] = ax
    T[i + 1] = ay
    T[i + 2] = az
    T[i + 3] = e1x
    T[i + 4] = e1y
    T[i + 5] = e1z
    T[i + 6] = e2x
    T[i + 7] = e2y
    T[i + 8] = e2z
    if (cl > 1e-9) {
      T[i + 9] = cx / cl
      T[i + 10] = cy / cl
      T[i + 11] = cz / cl
    }
    for (var v = 0; v < 9; v += 3) {
      var x = src[o + v],
        y = src[o + v + 1],
        z = src[o + v + 2]
      if (x < mnx) mnx = x
      if (x > mxx) mxx = x
      if (y < mny) mny = y
      if (y > mxy) mxy = y
      if (z < mnz) mnz = z
      if (z > mxz) mxz = z
    }
  }
  mnx -= 1
  mny -= 1
  mnz -= 1
  mxx += 1
  mxy += 1
  mxz += 1
  // keep the cell count bounded for very large frames
  while (((mxx - mnx) / cell) * ((mxy - mny) / cell) * ((mxz - mnz) / cell) > 9e5) cell *= 1.25
  var nx = Math.max(1, Math.ceil((mxx - mnx) / cell))
  var ny = Math.max(1, Math.ceil((mxy - mny) / cell))
  var nz = Math.max(1, Math.ceil((mxz - mnz) / cell))
  var cells = nx * ny * nz
  var start = new Uint32Array(cells + 1)
  var half = cell * 0.5 + 0.05
  var pass = function (fill, cursor, list) {
    for (var k = 0; k < n; k++) {
      var i = k * 12
      var nX = T[i + 9],
        nY = T[i + 10],
        nZ = T[i + 11]
      if (nX === 0 && nY === 0 && nZ === 0) continue
      var ax = T[i],
        ay = T[i + 1],
        az = T[i + 2]
      var bx = ax + T[i + 3],
        by = ay + T[i + 4],
        bz = az + T[i + 5]
      var qx = ax + T[i + 6],
        qy = ay + T[i + 7],
        qz = az + T[i + 8]
      var x0 = Math.max(0, Math.floor((Math.min(ax, bx, qx) - mnx) / cell))
      var x1 = Math.min(nx - 1, Math.floor((Math.max(ax, bx, qx) - mnx) / cell))
      var y0 = Math.max(0, Math.floor((Math.min(ay, by, qy) - mny) / cell))
      var y1 = Math.min(ny - 1, Math.floor((Math.max(ay, by, qy) - mny) / cell))
      var z0 = Math.max(0, Math.floor((Math.min(az, bz, qz) - mnz) / cell))
      var z1 = Math.min(nz - 1, Math.floor((Math.max(az, bz, qz) - mnz) / cell))
      var rad = half * (Math.abs(nX) + Math.abs(nY) + Math.abs(nZ))
      for (var iz = z0; iz <= z1; iz++) {
        var pz = mnz + (iz + 0.5) * cell - az
        for (var iy = y0; iy <= y1; iy++) {
          var py = mny + (iy + 0.5) * cell - ay
          for (var ix = x0; ix <= x1; ix++) {
            var px = mnx + (ix + 0.5) * cell - ax
            var d = nX * px + nY * py + nZ * pz
            if (d > rad || d < -rad) continue
            var c = ix + nx * (iy + ny * iz)
            if (fill) list[cursor[c]++] = k
            else start[c + 1]++
          }
        }
      }
    }
  }
  pass(false)
  for (i = 0; i < cells; i++) start[i + 1] += start[i]
  var list = new Uint32Array(start[cells])
  var cursor = start.slice(0, cells)
  pass(true, cursor, list)

  this.T = T
  this.count = n
  this.cell = cell
  this.inv = 1 / cell
  this.nx = nx
  this.ny = ny
  this.nz = nz
  this.mnx = mnx
  this.mny = mny
  this.mnz = mnz
  this.mxx = mnx + nx * cell
  this.mxy = mny + ny * cell
  this.mxz = mnz + nz * cell
  this.start = start
  this.list = list
  this.stamp = new Uint32Array(n)
  this.q = 0
  this.hx = 0
  this.hy = 1
  this.hz = 0
}

// Segment o + d*t, t in [0, tmax). Returns the first hit t or Infinity and
// leaves the hit normal, facing against d, in hx/hy/hz.
TriGrid.prototype.cast = function (ox, oy, oz, dx, dy, dz, tmax) {
  var t0 = 0,
    t1 = tmax,
    a,
    b,
    s
  if (Math.abs(dx) < 1e-12) {
    if (ox < this.mnx || ox > this.mxx) return Infinity
  } else {
    a = (this.mnx - ox) / dx
    b = (this.mxx - ox) / dx
    if (a > b) {
      s = a
      a = b
      b = s
    }
    if (a > t0) t0 = a
    if (b < t1) t1 = b
    if (t0 > t1) return Infinity
  }
  if (Math.abs(dy) < 1e-12) {
    if (oy < this.mny || oy > this.mxy) return Infinity
  } else {
    a = (this.mny - oy) / dy
    b = (this.mxy - oy) / dy
    if (a > b) {
      s = a
      a = b
      b = s
    }
    if (a > t0) t0 = a
    if (b < t1) t1 = b
    if (t0 > t1) return Infinity
  }
  if (Math.abs(dz) < 1e-12) {
    if (oz < this.mnz || oz > this.mxz) return Infinity
  } else {
    a = (this.mnz - oz) / dz
    b = (this.mxz - oz) / dz
    if (a > b) {
      s = a
      a = b
      b = s
    }
    if (a > t0) t0 = a
    if (b < t1) t1 = b
    if (t0 > t1) return Infinity
  }

  var cell = this.cell,
    ic = this.inv,
    nx = this.nx,
    ny = this.ny,
    nz = this.nz
  var px = ox + dx * t0,
    py = oy + dy * t0,
    pz = oz + dz * t0
  var ix = clamp(Math.floor((px - this.mnx) * ic), 0, nx - 1)
  var iy = clamp(Math.floor((py - this.mny) * ic), 0, ny - 1)
  var iz = clamp(Math.floor((pz - this.mnz) * ic), 0, nz - 1)
  var sx = dx > 0 ? 1 : -1,
    sy = dy > 0 ? 1 : -1,
    sz = dz > 0 ? 1 : -1
  var tdx = dx !== 0 ? Math.abs(cell / dx) : Infinity
  var tdy = dy !== 0 ? Math.abs(cell / dy) : Infinity
  var tdz = dz !== 0 ? Math.abs(cell / dz) : Infinity
  var tnx =
    dx > 0 ? (this.mnx + (ix + 1) * cell - ox) / dx : dx < 0 ? (this.mnx + ix * cell - ox) / dx : Infinity
  var tny =
    dy > 0 ? (this.mny + (iy + 1) * cell - oy) / dy : dy < 0 ? (this.mny + iy * cell - oy) / dy : Infinity
  var tnz =
    dz > 0 ? (this.mnz + (iz + 1) * cell - oz) / dz : dz < 0 ? (this.mnz + iz * cell - oz) / dz : Infinity

  var q = ++this.q
  if (q >= 0xfffffff0) {
    this.stamp.fill(0)
    this.q = q = 1
  }
  var T = this.T,
    st = this.stamp,
    start = this.start,
    list = this.list
  var best = tmax,
    hit = -1
  for (;;) {
    var c = ix + nx * (iy + ny * iz)
    for (var j = start[c], je = start[c + 1]; j < je; j++) {
      var k = list[j]
      if (st[k] === q) continue
      st[k] = q
      var i = k * 12
      var e1x = T[i + 3],
        e1y = T[i + 4],
        e1z = T[i + 5]
      var e2x = T[i + 6],
        e2y = T[i + 7],
        e2z = T[i + 8]
      var pvx = dy * e2z - dz * e2y,
        pvy = dz * e2x - dx * e2z,
        pvz = dx * e2y - dy * e2x
      var det = e1x * pvx + e1y * pvy + e1z * pvz
      if (det > -1e-12 && det < 1e-12) continue
      var inv = 1 / det
      var tvx = ox - T[i],
        tvy = oy - T[i + 1],
        tvz = oz - T[i + 2]
      var u = (tvx * pvx + tvy * pvy + tvz * pvz) * inv
      if (u < 0 || u > 1) continue
      var qvx = tvy * e1z - tvz * e1y,
        qvy = tvz * e1x - tvx * e1z,
        qvz = tvx * e1y - tvy * e1x
      var w = (dx * qvx + dy * qvy + dz * qvz) * inv
      if (w < 0 || u + w > 1) continue
      var t = (e2x * qvx + e2y * qvy + e2z * qvz) * inv
      if (t >= -1e-7 && t < best) {
        best = t
        hit = k
      }
    }
    var te = tnx < tny ? (tnx < tnz ? tnx : tnz) : tny < tnz ? tny : tnz
    if (best <= te || te > t1) break
    if (te === tnx) {
      ix += sx
      if (ix < 0 || ix >= nx) break
      tnx += tdx
    } else if (te === tny) {
      iy += sy
      if (iy < 0 || iy >= ny) break
      tny += tdy
    } else {
      iz += sz
      if (iz < 0 || iz >= nz) break
      tnz += tdz
    }
  }
  if (hit < 0) return Infinity
  var h = hit * 12,
    hx = T[h + 9],
    hy = T[h + 10],
    hz = T[h + 11]
  if (hx * dx + hy * dy + hz * dz > 0) {
    hx = -hx
    hy = -hy
    hz = -hz
  }
  this.hx = hx
  this.hy = hy
  this.hz = hz
  return best < 0 ? 0 : best
}

// ---------------------------------------------------------------------------
// Settled chips of one frame, drawn as instances parented to that frame.
// ---------------------------------------------------------------------------
// Reduced bed height per additional chip as a pile packs down.
export const packedHeight = (n) =>
  Math.min(3.6, 0.22 * Math.min(n, 3) + (0.22 * Math.max(0, n - 3)) / (1 + 0.046 * Math.max(0, n - 3)))
export function impactResponse(alloy, speed, wet) {
  const hard = alloy === 'steel' ? 1.18 : alloy === 'stainless' ? 1.09 : alloy === 'brass' ? 0.9 : 0.82
  const crush = 1 / (1 + speed / (6400 * hard))
  return { bounce: (0.34 - 0.29 * wet) * hard * crush, flatten: Math.max(0.52, crush) }
}
function RestSet(parent, cap, geo, mat) {
  var mesh = new three.InstancedMesh(geo, mat, cap)
  mesh.count = 0
  mesh.frustumCulled = false
  mesh.userData.noCollide = 1
  mesh.raycast = function () {}
  mesh.instanceMatrix.setUsage(three.DynamicDrawUsage)
  parent.add(mesh)
  this.mesh = mesh
  this.m = mesh.instanceMatrix.array
  this.changedFrom = 0
  this.cells = new Map()
  this.keys = new Array(cap)
  this.cap = cap
  this.n = 0
  this.p = new Float32Array(cap * 3) // frame-local position
  this.nrm = new Float32Array(cap * 3) // frame-local surface normal
  this.flat = new Float32Array(cap)
  this.s = new Float32Array(cap) // size
  this.dirty = false
}
// Compact each stack when washdown or editing removes its support.
// The simulation continues to use the unmodified support positions.
RestSet.prototype.stack = function (j) {
  this.keys[j] = undefined
  if (this.nrm[3 * j + 1] <= 0.91) return 0
  const key =
    Math.floor(this.p[3 * j] / 4) +
    ',' +
    Math.round(this.p[3 * j + 1] / 2) +
    ',' +
    Math.floor(this.p[3 * j + 2] / 4)
  const stack = this.cells.get(key) || []
  this.cells.set(key, stack)
  this.keys[j] = key
  stack.push(j)
  return packedHeight(stack.length - 1)
}
RestSet.prototype.remove = function (i) {
  this.changedFrom = Math.min(i, this.changedFrom)
  const key = this.keys[i]
  if (key !== undefined) {
    const stack = this.cells.get(key)
    const at = stack.indexOf(i)
    stack.splice(at, 1)
    for (let k = at; k < stack.length && k < 38; k++) {
      const j = stack[k]
      this.m[16 * j + 13] -= packedHeight(k + 1) - packedHeight(k)
      this.changedFrom = Math.min(this.changedFrom, j)
    }
    if (!stack.length) this.cells.delete(key)
  }
  const moved = this.keys[this.n - 1]
  this.keys[i] = moved
  if (i !== this.n - 1 && moved !== undefined) {
    const stack = this.cells.get(moved)
    stack[stack.indexOf(this.n - 1)] = i
  }
  var last = --this.n,
    p = this.p,
    q = this.nrm,
    m = this.m
  if (i !== last) {
    p[i * 3] = p[last * 3]
    p[i * 3 + 1] = p[last * 3 + 1]
    p[i * 3 + 2] = p[last * 3 + 2]
    q[i * 3] = q[last * 3]
    q[i * 3 + 1] = q[last * 3 + 1]
    q[i * 3 + 2] = q[last * 3 + 2]
    this.flat[i] = this.flat[last]
    this.s[i] = this.s[last]
    for (var k = 0; k < 16; k++) m[i * 16 + k] = m[last * 16 + k]
  }
  this.mesh.count = this.n
  this.dirty = true
}
RestSet.prototype.clear = function () {
  this.cells.clear()
  this.changedFrom = 0
  this.n = 0
  this.mesh.count = 0
  this.dirty = true
}
RestSet.prototype.flush = function () {
  if (!this.dirty) return
  this.dirty = false
  if (this.n) {
    if (this.mesh.instanceMatrix.updateRanges.length) this.changedFrom = 0
    this.mesh.instanceMatrix.clearUpdateRanges()
    const first = Math.min(this.changedFrom, this.n - 1)
    this.mesh.instanceMatrix.addUpdateRange(first * 16, (this.n - first) * 16)
    this.changedFrom = this.n
    this.mesh.instanceMatrix.needsUpdate = true
  }
  this.mesh.visible = this.n > 0
}

// ---------------------------------------------------------------------------
export function createChipPhysics(sc) {
  const rnd = sc.random ?? Math.random
  const uni = (a, b) => a + (b - a) * rnd()
  var Vector3 = three.Vector3,
    Matrix4 = three.Matrix4,
    Quaternion = three.Quaternion
  const chipGeo = chipCurl()
  let alloy = 'aluminum'
  var chipMat = sc.material
  const _temper = new three.Color(0x54538e)

  var _m = new Matrix4(),
    _q = new Quaternion(),
    _q2 = new Quaternion()
  var _v1 = new Vector3(),
    _v2 = new Vector3(),
    _v3 = new Vector3(),
    _sc = new Vector3()
  var _fv = new Vector3() // frame velocity at a point (see velAt)
  var _p = new Vector3(),
    _s = new Vector3(),
    _n = new Vector3(),
    _a = new Vector3()
  var Z = new Vector3(0, 0, 1)

  // Writes a chip instance matrix lying on a surface with normal n.
  function flatMatrix(out, o, x, y, z, nx, ny, nz, size, spin, tilt, flat = 1) {
    _n.set(nx, ny, nz)
    _q.setFromUnitVectors(Z, _n)
    _q2.setFromAxisAngle(Z, spin)
    _q.multiply(_q2)
    if (tilt) {
      _a.set(Math.cos(spin * 3.1), Math.sin(spin * 3.1), 0)
      _q2.setFromAxisAngle(_a, tilt)
      _q.multiply(_q2)
    }
    const lift = (0.15 + 0.45 * Math.abs(tilt)) * size
    _p.set(x + nx * lift, y + ny * lift, z + nz * lift)
    _s.set(size / Math.sqrt(flat), ((0.78 + 0.2 * Math.cos(size * 8)) * size) / Math.sqrt(flat), size * flat)
    _m.compose(_p, _q, _s)
    _m.toArray(out, o)
  }

  // ----- frames -------------------------------------------------------------
  function Frame(name, obj, opt) {
    this.name = name
    this.obj = obj
    this.skip = opt.skip
    this.sources = opt.sources || [obj]
    this.cell = opt.cell
    this.stock = !!opt.stock
    this.grid = null
    this.built = false
    this.pos = new Vector3()
    this.prev = new Vector3()
    this.vel = new Vector3()
    this.a = new Vector3() // substep start position
    this.b = new Vector3() // substep end position
    this.first = true
    this.rot = !!opt.rot // preserve the side windows’ local axes
    this.q = new Quaternion() // world orientation
    this.qp = new Quaternion() // previous orientation
    this.qa = new Quaternion() // substep start orientation
    this.qb = new Quaternion() // substep end orientation
    this.qaI = new Quaternion() // their inverses, for world -> local
    this.qbI = new Quaternion()
    this.w = new Vector3() // angular velocity, rad/s
    this.box = [0, 0, 0, 0, 0, 0] // world AABB
    this.rest = new RestSet(obj, opt.cap, chipGeo, chipMat)
    this.scan = 0
  }
  Frame.prototype.build = function () {
    const out = collisionMesh(this.obj, this.sources, this.skip)
    this.grid = out.length ? new TriGrid(out, this.cell) : null
    this.built = true
  }
  Frame.prototype.sync = function (dt) {
    this.obj.updateWorldMatrix(true, false)
    this.prev.copy(this.pos)
    if (this.rot) {
      this.qp.copy(this.q)
      this.obj.matrixWorld.decompose(this.pos, this.q, _sc)
      if (this.first) this.qp.copy(this.q)
      this.qa.copy(this.q)
      this.qb.copy(this.q)
      this.qaI.copy(this.q).invert()
      this.qbI.copy(this.qaI)
    } else this.pos.setFromMatrixPosition(this.obj.matrixWorld)
    if (this.first) {
      this.prev.copy(this.pos)
      this.first = false
    }
    this.a.copy(this.pos)
    this.b.copy(this.pos)
    this.vel.subVectors(this.pos, this.prev).multiplyScalar(dt > 0 ? 1 / dt : 0)
    if (this.rot) return this.syncRot(dt)
    var g = this.grid,
      b = this.box,
      p = this.pos
    var lo = Math.min(p.x, this.prev.x),
      hi = Math.max(p.x, this.prev.x)
    if (g) {
      b[0] = g.mnx + lo
      b[3] = g.mxx + hi
      b[1] = g.mny + Math.min(p.y, this.prev.y)
      b[4] = g.mxy + Math.max(p.y, this.prev.y)
      b[2] = g.mnz + Math.min(p.z, this.prev.z)
      b[5] = g.mxz + Math.max(p.z, this.prev.z)
    } else {
      b[0] = b[1] = b[2] = Infinity
      b[3] = b[4] = b[5] = -Infinity
    }
    if (this.stock && stock) {
      var hx = stock.halfX + 1,
        hz = stock.halfY + 1
      b[0] = Math.min(b[0], lo - hx)
      b[3] = Math.max(b[3], hi + hx)
      b[1] = Math.min(b[1], p.y + stock.top - stock.blank.height - 1)
      b[4] = Math.max(b[4], p.y + stock.top + 1)
      b[2] = Math.min(b[2], Math.min(p.z, this.prev.z) - hz)
      b[5] = Math.max(b[5], Math.max(p.z, this.prev.z) + hz)
    }
  }

  // Rotating frame: angular velocity and a world box around the grid as it
  // stands at the start and the end of the step.
  Frame.prototype.syncRot = function (dt) {
    _q.copy(this.qp).invert().premultiply(this.q) // q * qp^-1
    if (_q.w < 0) {
      _q.x = -_q.x
      _q.y = -_q.y
      _q.z = -_q.z
      _q.w = -_q.w
    }
    var sn = Math.sqrt(_q.x * _q.x + _q.y * _q.y + _q.z * _q.z)
    var ang = 2 * Math.atan2(sn, _q.w)
    if (sn > 1e-9 && dt > 0) this.w.set(_q.x, _q.y, _q.z).multiplyScalar(ang / sn / dt)
    else this.w.set(0, 0, 0)
    var g = this.grid,
      b = this.box
    b[0] = b[1] = b[2] = Infinity
    b[3] = b[4] = b[5] = -Infinity
    if (!g) return
    // the arc between the two poses bulges past both by at most r(1 - cos(ang/2))
    var pad = 2 + Math.hypot(g.mxx - g.mnx, g.mxy - g.mny, g.mxz - g.mnz) * (1 - Math.cos(ang / 2))
    for (var s = 0; s < 2; s++) {
      var Q = s ? this.q : this.qp,
        P = s ? this.pos : this.prev
      for (var c = 0; c < 8; c++) {
        _v1
          .set(c & 1 ? g.mxx : g.mnx, c & 2 ? g.mxy : g.mny, c & 4 ? g.mxz : g.mnz)
          .applyQuaternion(Q)
          .add(P)
        if (_v1.x < b[0]) b[0] = _v1.x
        if (_v1.x > b[3]) b[3] = _v1.x
        if (_v1.y < b[1]) b[1] = _v1.y
        if (_v1.y > b[4]) b[4] = _v1.y
        if (_v1.z < b[2]) b[2] = _v1.z
        if (_v1.z > b[5]) b[5] = _v1.z
      }
    }
    b[0] -= pad
    b[1] -= pad
    b[2] -= pad
    b[3] += pad
    b[4] += pad
    b[5] += pad
  }
  // Velocity of frame F's material at world point (x, y, z), into _fv.
  function velAt(F, x, y, z) {
    if (!F.rot) return _fv.copy(F.vel)
    var w = F.w,
      rx = x - F.pos.x,
      ry = y - F.pos.y,
      rz = z - F.pos.z
    return _fv.set(
      F.vel.x + w.y * rz - w.z * ry,
      F.vel.y + w.z * rx - w.x * rz,
      F.vel.z + w.x * ry - w.y * rx,
    )
  }
  // World <-> frame-local (current pose) for settled chips.
  function toLocal(F, x, y, z, out) {
    // A chip can settle partway through a long display frame.
    out.set(x - F.b.x, y - F.b.y, z - F.b.z)
    if (F.rot) out.applyQuaternion(F.qbI)
    return out
  }
  function toWorld(F, x, y, z, out) {
    out.set(x, y, z)
    if (F.rot) out.applyQuaternion(F.q)
    return out.add(F.pos)
  }
  function dirWorld(F, x, y, z, out) {
    out.set(x, y, z)
    return F.rot ? out.applyQuaternion(F.q) : out
  }

  var frames = []
  function addFrame(name, obj, opt) {
    if (!obj) return null
    var f = new Frame(name, obj, opt)
    f.index = frames.length
    frames.push(f)
    return f
  }
  // Stock and the table share the same linear motion, but the work origin
  // can be shifted both along the jaws and away from the table center.
  const fTable = addFrame('table', sc.part, {
    sources: [sc.slide],
    cell: 10,
    cap: 6000,
    stock: true,
    skip: (o) => o === sc.part || o === sc.trace || o === sc.jaw || o === sc.cover,
  })
  let aimKey = '',
    hardwareKey = ''
  const fHead = addFrame('head', sc.head, { cell: 16, cap: 800, sources: sc.headSurfaces })
  addFrame('enclosure', sc.enclosure, {
    cell: 36,
    cap: 7000,
    skip: (o) =>
      o === sc.door ||
      o === sc.statics ||
      sc.sides.includes(o) ||
      [10, 11, 12, 22, 23, 56, 57, 58].includes(o.userData.stepSolid),
  })
  addFrame('door', sc.door, { cell: 24, cap: 3000 })
  sc.sides.forEach((o, k) => addFrame(k ? 'sideR' : 'sideL', o, { cell: 24, cap: 2500, rot: true }))
  const fJaw = addFrame('jaw', sc.jaw, { cell: 10, cap: 1000 })
  const fCover = addFrame('cover', sc.cover, { cell: 14, cap: 300 })
  addFrame('saddle', sc.saddle, { cell: 24, cap: 1500, skip: (o) => o === sc.slide })
  const fTrough = addFrame('trough', sc.trough, { cell: 24, cap: 2000 })
  // The coolant tank, electrical cabinet and air regulator are outside.
  const fStatic = addFrame('static', sc.statics, {
    cell: 36,
    cap: 2000,
    skip: (o) => o.userData.stepSolid != null && ![35, 36].includes(o.userData.stepSolid),
  })

  // ----- stock heightfield (table-frame local coordinates) ----------------
  var stock = null
  function H(x, z) {
    return stock.top + Hm(x, -z)
  }
  // material height relative to the stock top at machine (x, y)
  function Hm(x, y) {
    if (Math.abs(x) > stock.halfX || Math.abs(y) > stock.halfY) return -Infinity
    var s = Math.round((x + stock.halfX) / stock.pitchX)
    var c = Math.round((y + stock.halfY) / stock.pitchY)
    const h = stock.heights[c * stock.cols + s]
    return h > -stock.height + 1e-5 ? h : -Infinity
  }
  var sHit = { x: 0, y: 1, z: 0, fix: NaN }
  // ----- cast a world segment against every frame ---------------------------
  // hit.px/py/pz: the contact point where it lies on the frame at the end of
  // the step (the frame may have moved or turned since the segment started)
  var hit = { stock: false, t: 1, x: 0, y: 1, z: 0, f: null, fix: NaN, px: 0, py: 0, pz: 0 }
  function castAll(ax, ay, az, bx, by, bz, settled) {
    hit.stock = false
    var best = 1,
      fr = null,
      nx = 0,
      ny = 1,
      nz = 0,
      fix = NaN
    var lax = 0,
      lay = 0,
      laz = 0,
      ldx = 0,
      ldy = 0,
      ldz = 0
    var lx = ax < bx ? ax : bx,
      hx = ax < bx ? bx : ax
    var ly = ay < by ? ay : by,
      hy = ay < by ? by : ay
    var lz = az < bz ? az : bz,
      hz = az < bz ? bz : az
    for (var k = 0; k < frames.length; k++) {
      var F = frames[k],
        B = F.box
      if (lx > B[3] || hx < B[0] || ly > B[4] || hy < B[1] || lz > B[5] || hz < B[2]) continue
      var A = settled ? F.b : F.a
      var oax = ax - A.x,
        oay = ay - A.y,
        oaz = az - A.z
      var dx = bx - F.b.x - oax,
        dy = by - F.b.y - oay,
        dz = bz - F.b.z - oaz
      if (F.rot) {
        // segment start in the frame's pose at the start, end in its pose at the end
        _v1.set(oax, oay, oaz).applyQuaternion(settled ? F.qbI : F.qaI)
        _v2.set(bx - F.b.x, by - F.b.y, bz - F.b.z).applyQuaternion(F.qbI)
        oax = _v1.x
        oay = _v1.y
        oaz = _v1.z
        dx = _v2.x - oax
        dy = _v2.y - oay
        dz = _v2.z - oaz
      }
      var t
      if (F.grid) {
        t = F.grid.cast(oax, oay, oaz, dx, dy, dz, best)
        if (t < best) {
          best = t
          fr = F
          hit.stock = false
          nx = F.grid.hx
          ny = F.grid.hy
          nz = F.grid.hz
          fix = NaN
          lax = oax
          lay = oay
          laz = oaz
          ldx = dx
          ldy = dy
          ldz = dz
        }
      }
      if (F.stock && stock) {
        t = stockCast(stock, sHit, oax, oay, oaz, dx, dy, dz, best)
        if (t < best || (t === 0 && best === 0)) {
          best = t
          fr = F
          hit.stock = true
          nx = sHit.x
          ny = sHit.y
          nz = sHit.z
          fix = isNaN(sHit.fix) ? NaN : sHit.fix + F.b.y
          lax = oax
          lay = oay
          laz = oaz
          ldx = dx
          ldy = dy
          ldz = dz
        }
      }
    }
    if (by < 0 && ay >= 0) {
      var tf = ay / (ay - by)
      if (tf < best) {
        best = tf
        fr = null
        nx = 0
        ny = 1
        nz = 0
        fix = NaN
        hit.t = best
        hit.x = 0
        hit.y = 1
        hit.z = 0
        hit.stock = false
        hit.f = fStatic
        hit.fix = NaN
        hit.px = ax + (bx - ax) * tf
        hit.py = 0
        hit.pz = az + (bz - az) * tf
        return true
      }
    }
    if (!fr) return false
    _v3.set(lax + ldx * best, lay + ldy * best, laz + ldz * best)
    if (fr.rot) {
      _v3.applyQuaternion(fr.qb)
      _v1.set(nx, ny, nz).applyQuaternion(fr.qb)
      nx = _v1.x
      ny = _v1.y
      nz = _v1.z
    }
    hit.px = _v3.x + fr.b.x
    hit.py = _v3.y + fr.b.y
    hit.pz = _v3.z + fr.b.z
    hit.t = best
    hit.x = nx
    hit.y = ny
    hit.z = nz
    hit.f = fr
    hit.fix = fix
    return true
  }

  // ----- dynamic chips ------------------------------------------------------
  var MAXC = 1100
  var C = {
    px: new Float32Array(MAXC),
    py: new Float32Array(MAXC),
    pz: new Float32Array(MAXC),
    vx: new Float32Array(MAXC),
    vy: new Float32Array(MAXC),
    vz: new Float32Array(MAXC),
    nx: new Float32Array(MAXC),
    ny: new Float32Array(MAXC),
    nz: new Float32Array(MAXC),
    ct: new Float32Array(MAXC), // time since last contact
    rest: new Float32Array(MAXC), // time spent nearly still in contact
    fr: new Int8Array(MAXC), // frame index of last contact
    size: new Float32Array(MAXC),
    wet: new Float32Array(MAXC),
    wash: new Float32Array(MAXC), // time left being carried by flowing coolant
    adh: new Float32Array(MAXC), // per-chip adhesion factor
    spin: new Float32Array(MAXC),
    rate: new Float32Array(MAXC),
    ax: new Float32Array(MAXC),
    ay: new Float32Array(MAXC),
    az: new Float32Array(MAXC),
    flat: new Float32Array(MAXC),
    age: new Float32Array(MAXC),
    n: 0,
  }
  var flyMesh = new three.InstancedMesh(chipGeo, chipMat, MAXC)
  flyMesh.count = 0
  flyMesh.frustumCulled = false
  flyMesh.userData.noCollide = 1
  flyMesh.raycast = function () {}
  flyMesh.instanceMatrix.setUsage(three.DynamicDrawUsage)
  sc.root.add(flyMesh)

  function addChip(x, y, z, vx, vy, vz, size, wet) {
    if (C.n >= MAXC) return -1
    var i = C.n++
    C.px[i] = x
    C.py[i] = y
    C.pz[i] = z
    C.vx[i] = vx
    C.vy[i] = vy
    C.vz[i] = vz
    C.nx[i] = 0
    C.ny[i] = 1
    C.nz[i] = 0
    C.ct[i] = 10
    C.rest[i] = 0
    C.fr[i] = -1
    C.flat[i] = 1
    C.size[i] = size
    C.wet[i] = wet
    C.wash[i] = 0
    C.adh[i] = uni(0.6, 1.4)
    C.spin[i] = rnd() * 6.283
    C.rate[i] = uni(15, 70) * (rnd() < 0.5 ? -1 : 1)
    var ax = rnd() - 0.5,
      ay = rnd() - 0.5,
      az = rnd() - 0.5,
      al = Math.sqrt(ax * ax + ay * ay + az * az) || 1
    C.ax[i] = ax / al
    C.ay[i] = ay / al
    C.az[i] = az / al
    C.age[i] = 0
    return i
  }
  function removeChip(i) {
    var l = --C.n
    if (i === l) return
    for (var key in C) {
      if (key !== 'n') C[key][i] = C[key][l]
    }
  }
  function sleepChip(i) {
    var F = frames[C.fr[i]] || fStatic
    var R = F.rest
    if (R.n >= R.cap) R.remove((rnd() * R.n) | 0)
    var j = R.n++
    toLocal(F, C.px[i], C.py[i], C.pz[i], _v1)
    var x = _v1.x,
      y = _v1.y,
      z = _v1.z
    _v2.set(C.nx[i], C.ny[i], C.nz[i])
    if (F.rot) _v2.applyQuaternion(F.qbI)
    // Frame-local 4 mm bins. Keep support points on the contact surface
    // for washdown; stack only the rendered chips within a shallow bed.
    R.p[j * 3] = x
    R.p[j * 3 + 1] = y
    R.p[j * 3 + 2] = z
    R.nrm[j * 3] = _v2.x
    R.nrm[j * 3 + 1] = _v2.y
    R.nrm[j * 3 + 2] = _v2.z
    R.s[j] = C.size[i]
    const pile = R.stack(j)
    R.flat[j] = Math.max(0.45, C.flat[i] * (1 - pile * 0.09))
    flatMatrix(
      R.m,
      j * 16,
      x,
      y + pile,
      z,
      _v2.x,
      _v2.y,
      _v2.z,
      C.size[i],
      C.spin[i],
      uni(-0.35, 0.35),
      R.flat[j],
    )
    R.mesh.count = R.n
    R.dirty = true
    removeChip(i)
  }
  // Turns settled chip j of frame F back into a moving chip.
  function wake(F, j, vx, vy, vz, wash) {
    var R = F.rest
    toWorld(F, R.p[j * 3], R.p[j * 3 + 1], R.p[j * 3 + 2], _v1)
    velAt(F, _v1.x, _v1.y, _v1.z)
    var i = addChip(_v1.x, _v1.y, _v1.z, vx + _fv.x, vy + _fv.y, vz + _fv.z, R.s[j], 1)
    if (i < 0) return -1 // no room to simulate it: leave it where it lies
    dirWorld(F, R.nrm[j * 3], R.nrm[j * 3 + 1], R.nrm[j * 3 + 2], _v2)
    C.nx[i] = _v2.x
    C.ny[i] = _v2.y
    C.nz[i] = _v2.z
    C.ct[i] = 0
    C.fr[i] = F.index
    C.flat[i] = R.flat[j] || 1
    C.wash[i] = wash || 0
    // lift slightly off the surface so the first cast sees it
    C.px[i] += C.nx[i] * 0.3
    C.py[i] += C.ny[i] * 0.3
    C.pz[i] += C.nz[i] * 0.3
    R.remove(j)
    return i
  }

  // ----- coolant droplets ---------------------------------------------------
  var MAXD = 1500,
    MAXR = 600
  var D = {
    px: new Float32Array(MAXD),
    py: new Float32Array(MAXD),
    pz: new Float32Array(MAXD),
    vx: new Float32Array(MAXD),
    vy: new Float32Array(MAXD),
    vz: new Float32Array(MAXD),
    life: new Float32Array(MAXD),
    gen: new Uint8Array(MAXD),
    size: new Float32Array(MAXD),
    age: new Float32Array(MAXD),
    n: 0,
  }
  var Rn = {
    px: new Float32Array(MAXR),
    py: new Float32Array(MAXR),
    pz: new Float32Array(MAXR),
    nx: new Float32Array(MAXR),
    ny: new Float32Array(MAXR),
    nz: new Float32Array(MAXR),
    sp: new Float32Array(MAXR),
    life: new Float32Array(MAXR),
    ph: new Float32Array(MAXR),
    n: 0,
  }
  function addDrop(x, y, z, vx, vy, vz, life, gen, delay = 0) {
    if (D.n >= MAXD) return -1
    var i = D.n++
    D.px[i] = x
    D.py[i] = y
    D.pz[i] = z
    D.vx[i] = vx
    D.vy[i] = vy
    D.vz[i] = vz
    D.life[i] = life
    D.gen[i] = gen
    D.age[i] = -delay
    D.size[i] = 0.32 + 0.54 * ((life * 17.33) % 1) ** 2
    return i
  }
  function removeDrop(i) {
    var l = --D.n
    if (i === l) return
    D.px[i] = D.px[l]
    D.py[i] = D.py[l]
    D.pz[i] = D.pz[l]
    D.vx[i] = D.vx[l]
    D.vy[i] = D.vy[l]
    D.vz[i] = D.vz[l]
    D.life[i] = D.life[l]
    D.gen[i] = D.gen[l]
    D.size[i] = D.size[l]
    D.age[i] = D.age[l]
  }
  function addRunner(x, y, z, nx, ny, nz) {
    if (Rn.n >= MAXR) return
    var i = Rn.n++
    Rn.px[i] = x
    Rn.py[i] = y
    Rn.pz[i] = z
    Rn.nx[i] = nx
    Rn.ny[i] = ny
    Rn.nz[i] = nz
    Rn.sp[i] = uni(35, 170)
    Rn.life[i] = uni(0.6, 2.4)
    Rn.ph[i] = rnd() * 6.283
  }
  function removeRunner(i) {
    var l = --Rn.n
    if (i === l) return
    for (var key in Rn) {
      if (key !== 'n') Rn[key][i] = Rn[key][l]
    }
  }

  const liquid = coolantDrops(sc.root, MAXD + MAXR + 174)
  let mistTime = 0,
    mist = 0

  // ----- per-run state ------------------------------------------------------
  let generation,
    cleanup,
    fixture,
    gap,
    setup,
    recuts = 0,
    lastRemoved = 0,
    lastRev = -1,
    spawnAcc = 0,
    dropAcc = 0
  var surfWet = 0 // how wet the machine's surfaces are, 0..1
  let nextFrame = 0,
    jetIndex = 0
  let visible = true,
    light = true
  function prepare() {
    while (nextFrame < frames.length && frames[nextFrame].built) nextFrame++
    if (nextFrame < frames.length) frames[nextFrame++].build()
    return nextFrame === frames.length
  }
  var eng = new Float32Array(32)

  const puff = new Vector3()
  let burst = 0,
    wetTool = 0,
    drip = 0,
    dripTool = 0,
    airPulse = false
  function blast(x, y, z) {
    puff.set(x, y, z)
    burst = 0.26
    let moved = 0
    for (const frame of [fJaw, fTable, fCover, fTrough]) {
      if (!frame) continue
      const rest = frame.rest
      for (let j = rest.n - 1; j >= 0; j--) {
        toWorld(frame, rest.p[3 * j], rest.p[3 * j + 1], rest.p[3 * j + 2], _v1)
        const dx = _v1.x - x,
          dz = _v1.z - z,
          dy = _v1.y - y
        const distance = Math.hypot(dx, dz, dy)
        if (distance > 105 || Math.abs(dy) > 48) continue
        const kick = (1 - distance / 118) * 1350
        const scale = kick / Math.max(2, Math.hypot(dx, dz))
        if (wake(frame, j, dx * scale + uni(-180, 180), kick * 0.42, dz * scale - 280, 0.35) >= 0) moved++
      }
    }
    return moved
  }
  function clearAll() {
    burst = wetTool = drip = dripTool = 0
    airPulse = false
    C.n = 0
    D.n = 0
    Rn.n = 0
    lastRemoved = stock?.removed ?? 0
    lastRev = -1
    recuts = spawnAcc = dropAcc = surfWet = jetIndex = 0
    for (var k = 0; k < frames.length; k++) frames[k].rest.clear()
  }

  // ----- chip generation at the cutter --------------------------------------
  function spawnChips(st) {
    const dv = stock.removed - lastRemoved
    lastRemoved = stock.removed
    const cut = stock.lastCut
    if (!(dv > 0) || !cut?.rpm || !cut.radius || st.isGraphics) return
    // At fast playback, the controller may have retracted, stopped or
    // changed tools since the last rendered frame. Use the cutting pass.
    const P = cut.to,
      r = cut.radius
    const spin = Math.sign(cut.rpm)
    const vs = (Math.abs(cut.rpm) * Math.PI * r) / 30
    var per = clamp(r * 0.7, 1.5, 10) // mm^3 of stock per drawn chip
    spawnAcc = Math.min(spawnAcc + dv / per, 16)
    var n = Math.min(Math.floor(spawnAcc), 14)
    spawnAcc -= n
    if (!n) return

    var kind = cut.kind || ''
    var drill = /Drill|Tap|Reamer/.test(kind)
    var face = /Face/.test(kind)
    const load = clamp(Math.sqrt((cut.feedPerTooth || 0.05) / 0.05), 0.7, 1.25)
    // Heuristic breakage for short chipping alloys. Keep the volume of
    // each rendered packet when splitting it into two scaled curls.
    const fracture = alloy === 'brass' ? 0.72 : alloy === 'steel' ? 0.32 : 0.13
    const flutes = Math.max(1, cut.flutes || 2)
    const clock = ((cut.rpm / 60) * st.elapsed || 0) * 2 * Math.PI
    var size0 = clamp(r / 3, 0.8, 2.2) * load
    var wet = (cut.coolant ?? st.modal.coolant) ? 1 : 0
    if (alloy === 'steel') {
      const heat = clamp((vs - 1600) / 4600, 0, 1) * (wet ? 0.26 : 1)
      chipMat.color.setHex(sc.chipColor(alloy)).lerp(_temper, heat)
    }
    var fv = fTable.vel,
      top = stock.top

    // which part of the cutter's rim is in material
    var K = 32,
      list = [],
      exits = []
    for (var k = 0; k < K; k++) {
      var th = (k / K) * Math.PI * 2
      var h = Hm(P.x + (r + 0.5) * Math.cos(th), P.y + (r + 0.5) * Math.sin(th))
      eng[k] = h > P.z + 0.05 ? h : NaN
      if (eng[k] === eng[k]) list.push(k)
    }
    for (var q = 0; q < list.length; q++) {
      // a tooth moving with the spindle leaves the material here
      var nk = (list[q] - spin + K) % K
      if (eng[nk] !== eng[nk]) exits.push(list[q])
    }

    for (var c = 0; c < n; c++) {
      var ki =
        exits.length && rnd() < 0.75
          ? exits[(rnd() * exits.length) | 0]
          : list.length
            ? list[(rnd() * list.length) | 0]
            : -1
      var a = ki >= 0 ? ((ki + uni(-0.5, 0.5)) / K) * Math.PI * 2 : rnd() * Math.PI * 2
      if (drill) a = clock + (2 * Math.PI * (c % flutes)) / flutes + uni(-0.09, 0.09)
      var cs = Math.cos(a),
        sn = Math.sin(a)
      var cutTop = ki >= 0 ? Math.min(eng[ki], 0) : Math.min(0, P.z + 1)
      var depth = Math.max(0.3, cutTop - P.z)
      var rr = r * uni(0.72, 0.95)
      var mx = P.x + rr * cs,
        my = P.y + rr * sn
      var y = drill ? top + cutTop + 0.6 : top + P.z + uni(0.2, depth)
      // world position: table-frame local + frame position (frames only translate)
      var x = mx + fTable.pos.x,
        wy = y + fTable.pos.y,
        z = -my + fTable.pos.z
      // radial (cs, 0, -sn) and tangential spin*(sn, 0, cs) in world axes
      var sp, vx, vy, vz
      if (drill) {
        sp = vs * uni(0.1, 0.35)
        vy = clamp((vs * uni(0.32, 0.66)) / load, 180, 2400)
        vx = spin * sn * sp + cs * uni(100, 400)
        vz = spin * cs * sp - sn * uni(100, 400)
      } else {
        sp = vs * (face ? uni(0.5, 0.95) : uni(0.35, 0.85))
        vy = sp * (face ? uni(0.03, 0.2) : uni(0.18, 0.6))
        var out = sp * uni(0, 0.25)
        vx = spin * sn * sp + cs * out
        vz = spin * cs * sp - sn * out
      }
      var j = sp * 0.12 + 60
      vx += uni(-j, j) + fv.x
      vy += uni(-j, j) * 0.5 + fv.y
      vz += uni(-j, j) + fv.z
      var vmax = 14000,
        vl = Math.sqrt(vx * vx + vy * vy + vz * vz)
      if (vl > vmax) {
        vx *= vmax / vl
        vy *= vmax / vl
        vz *= vmax / vl
      }
      const split = C.n + 1 < MAXC && rnd() < fracture * load
      const size = size0 * uni(0.6, 1.35) * (split ? Math.cbrt(0.5) : 1)
      const kick = split ? 0.12 * sp : 0
      for (let piece = 0; piece <= (split ? 1 : 0); piece++) {
        const impulse = piece ? kick : -kick
        const i = addChip(x, wy, z, vx + cs * impulse, vy, vz - sn * impulse, size, wet)
        if (i >= 0) C.rate[i] = spin * Math.min(240, (Math.abs(C.rate[i]) * (1 + vs / 5200)) / size)
      }
    }
  }

  // ----- coolant spray off the tool -----------------------------------------
  function spawnDrops(st, dt) {
    var cool = sc.coolant
    if (!cool || !cool.on || !cool.jets) return
    var jets = cool.jets
    if (!jets.length) return
    dropAcc = Math.min(60, dropAcc + dt * 320 * jets.length * (cool.pressure ?? 1))
    var n = Math.min(Math.floor(dropAcc), 60)
    dropAcc -= n
    if (!n || !fHead) return
    var axx = fHead.pos.x,
      axz = fHead.pos.z
    const spin = Math.sign(st.actualRpm)
    for (var c = 0; c < n; c++) {
      const J = jets[jetIndex++ % jets.length]
      var fx = J.from.x,
        fy = J.from.y,
        fz = J.from.z,
        tx = J.to.x,
        ty = J.to.y,
        tz = J.to.z
      var dx = tx - fx,
        dy = ty - fy - (J.arc || 0),
        dz = tz - fz,
        dl = Math.sqrt(dx * dx + dy * dy + dz * dz)
      if (dl < 1) continue
      dx /= dl
      dy /= dl
      dz /= dl
      var rx = tx - axx,
        rz = tz - axz,
        rl = Math.sqrt(rx * rx + rz * rz) || 1
      rx /= rl
      rz /= rl
      var us = ((Math.abs(st.actualRpm) * Math.PI) / 30) * J.w
      var js = uni(3500, 5200) * Math.sqrt(cool.pressure ?? 1),
        vx,
        vy,
        vz
      if (J.blocked) {
        // The jet hits stock, vise or table first. Approach from upstream
        // and let stepDrops generate the splash at the actual surface.
        const back = uni(1.5, 4.5)
        addDrop(
          tx - dx * back + uni(-1, 1),
          ty - dy * back,
          tz - dz * back + uni(-1, 1),
          dx * js,
          dy * js,
          dz * js,
          uni(1.2, 2.6),
          0,
          rnd() * dt,
        )
        continue
      }
      if (spin && rnd() < 0.6) {
        // flung off the spinning cutter: tangential speed plus a little radial
        var ts = us * uni(0.25, 0.8),
          rs = uni(200, 900)
        vx = spin * -rz * ts + rx * rs
        vz = spin * rx * ts + rz * rs
        vy = uni(-500, 600)
      } else {
        // deflected by the tool body and carried down onto the part
        var vjx = dx * js,
          vjy = dy * js,
          vjz = dz * js
        var vr = vjx * rx + vjz * rz,
          k = 1 + uni(0.1, 0.5),
          f = uni(0.3, 0.6)
        vx = (vjx - rx * vr * k) * f
        vz = (vjz - rz * vr * k) * f
        vy = vjy * f - uni(300, 1500)
      }
      vx += uni(-220, 220)
      vy += uni(-160, 160)
      vz += uni(-220, 220)
      addDrop(
        tx + uni(-1.2, 1.2),
        ty + uni(-1.5, 1.5),
        tz + uni(-1.2, 1.2),
        vx,
        vy,
        vz,
        uni(1.2, 2.6),
        0,
        rnd() * dt,
      )
      // A wet cutter sheds a short skirt of fine drops in addition to
      // the larger ballistic drops. Sample different instants within this
      // step so even a 6 ms fall is visible on a slower display.
      for (let j = 0; j < 3 && D.n < MAXD * 0.85; j++) {
        const tangential = spin * us * uni(0.02, 0.48)
        const radial = uni(-160, 780)
        addDrop(
          tx + uni(-1.2, 1.2),
          ty + uni(-0.8, 0.8),
          tz + uni(-1.2, 1.2),
          rx * radial - rz * tangential,
          dy * js * uni(0.44, 0.88),
          rz * radial + rx * tangential,
          uni(0.017, 0.035),
          3,
          (dt * (j + rnd())) / 3,
        )
      }
    }
  }

  // ----- one physics step for chips -----------------------------------------
  var DRAG_CHIP = G / (5200 * 5200) // terminal speed ~5.2 m/s
  var DRAG_DROP = G / (3600 * 3600) // terminal speed ~3.6 m/s
  function stepChips(h) {
    for (var i = C.n - 1; i >= 0; i--) {
      var vx = C.vx[i],
        vy = C.vy[i],
        vz = C.vz[i]
      var w = Math.max(C.wet[i], surfWet)
      var washing = C.wash[i] > 0
      if (washing) {
        C.wash[i] -= h
        w = 0
      }
      vy -= G * h
      var sp = Math.sqrt(vx * vx + vy * vy + vz * vz)
      var k = DRAG_CHIP * sp * h
      if (k > 0.5) k = 0.5
      vx -= vx * k
      vy -= vy * k
      vz -= vz * k
      if (C.ct[i] < 0.025) {
        var cn = C.nx[i],
          cy = C.ny[i],
          cz = C.nz[i]
        var CF = frames[C.fr[i]] || fStatic,
          fv = velAt(CF, C.px[i], C.py[i], C.pz[i])
        // a coolant film resists sliding in proportion to speed
        var rx0 = vx - fv.x,
          ry0 = vy - fv.y,
          rz0 = vz - fv.z
        var vn0 = rx0 * cn + ry0 * cy + rz0 * cz
        var damp = Math.exp(-(washing ? 2 : lerp(1, 30, w)) * h)
        vx = (rx0 - vn0 * cn) * damp + vn0 * cn + fv.x
        vy = (ry0 - vn0 * cy) * damp + vn0 * cy + fv.y
        vz = (rz0 - vn0 * cz) * damp + vn0 * cz + fv.z
        // adhesion toward the surface the chip is touching
        var ad = lerp(0.06, 1.8, w) * G * C.adh[i] * h
        vx -= cn * ad
        vy -= cy * ad
        vz -= cz * ad
        if (washing) {
          // Sustain cross-pan current against sliding friction. Quench
          // it inside the channel so chips settle for the screw to pick up.
          if (CF === fTrough && cy > 0.52 && sc.coolant.on) {
            const dz = channel.z - C.pz[i]
            const target = clamp(dz * 3, -230, 230) * (sc.coolant.pressure ?? 1)
            const drag = (target - vz) * (1 - Math.exp(-18 * h))
            vz += drag
            vy -= (drag * cz) / cy
          }
          // flowing coolant drags it down the surface
          var gx = cy * cn,
            gy = -1 + cy * cy,
            gz = cy * cz
          var gl = Math.sqrt(gx * gx + gy * gy + gz * gz)
          if (gl > 0.05) {
            var fl = (2600 * h) / gl
            vx += gx * fl
            vy += gy * fl
            vz += gz * fl
          }
        }
      }
      var px = C.px[i],
        py = C.py[i],
        pz = C.pz[i]
      var rem = h,
        touched = false,
        rs = 0
      // move, and on contact slide the rest of the step along the surface
      for (var it = 0; it < 3 && rem > 1e-7; it++) {
        var bx = px + vx * rem,
          by = py + vy * rem,
          bz = pz + vz * rem
        if (!castAll(px, py, pz, bx, by, bz, it > 0)) {
          px = bx
          py = by
          pz = bz
          break
        }
        var F = hit.f,
          nx = hit.x,
          ny = hit.y,
          nz = hit.z,
          t = hit.t
        // the contact point on the frame as it stands at the end of the step
        var hx = hit.px,
          hy = hit.py,
          hz = hit.pz
        if (hit.fix === hit.fix) hy = hit.fix
        px = hx + nx * 0.15
        py = hy + ny * 0.15
        pz = hz + nz * 0.15
        velAt(F, hx, hy, hz)
        var fvx = _fv.x,
          fvy = _fv.y,
          fvz = _fv.z
        var rx = vx - fvx,
          ry = vy - fvy,
          rz = vz - fvz
        var vn = rx * nx + ry * ny + rz * nz
        if (vn < 0) {
          var tx = rx - vn * nx,
            ty = ry - vn * ny,
            tz = rz - vn * nz
          var vt = Math.sqrt(tx * tx + ty * ty + tz * tz)
          var jn = -vn
          // Flattened curls lose more rebound energy on a fast normal impact.
          const response = impactResponse(alloy, jn, w)
          C.flat[i] = Math.min(C.flat[i], response.flatten)
          var e = response.bounce * uni(0.55, 1.45)
          var mu = washing ? 0.12 : lerp(0.42, 0.68, w)
          var cap = lerp(40, 480, w)
          var out = e * jn
          if (out < cap) out = 0
          var dvt = mu * (jn + out)
          var f = vt > dvt ? (vt - dvt) / vt : 0
          tx *= f
          ty *= f
          tz *= f
          if (out > 150) {
            // curly chips tumble off at odd angles
            var sj = out * 0.45
            tx += uni(-sj, sj)
            ty += uni(-sj, sj)
            tz += uni(-sj, sj)
            var tn = tx * nx + ty * ny + tz * nz
            tx -= tn * nx
            ty -= tn * ny
            tz -= tn * nz
          }
          rx = tx + nx * out
          ry = ty + ny * out
          rz = tz + nz * out
        }
        vx = rx + fvx
        vy = ry + fvy
        vz = rz + fvz
        rs = Math.sqrt(rx * rx + ry * ry + rz * rz)
        C.nx[i] = nx
        C.ny[i] = ny
        C.nz[i] = nz
        C.fr[i] = F.index
        touched = true
        rem *= 1 - t
      }
      C.px[i] = px
      C.py[i] = py
      C.pz[i] = pz
      C.vx[i] = vx
      C.vy[i] = vy
      C.vz[i] = vz
      if (touched) {
        C.ct[i] = 0
        if (rs < 70) C.rest[i] += h
        else C.rest[i] = 0
      } else {
        C.ct[i] += h
        C.rest[i] = 0
        C.spin[i] += C.rate[i] * h
      }
      C.age[i] += h
      if (py < -40 || C.age[i] > 25) {
        removeChip(i)
        continue
      }
      if (C.rest[i] > 0.12 && !washing) sleepChip(i)
    }
  }

  // ----- one physics step for droplets and runners --------------------------
  function stepDrops(dt, cutter, omega) {
    for (var i = D.n - 1; i >= 0; i--) {
      const h = dt + Math.min(0, D.age[i])
      D.age[i] += dt
      var vx = D.vx[i],
        vy = D.vy[i] - G * h,
        vz = D.vz[i]
      var sp = Math.sqrt(vx * vx + vy * vy + vz * vz)
      var k = DRAG_DROP * sp * h
      if (k > 0.5) k = 0.5
      vx -= vx * k
      vy -= vy * k
      vz -= vz * k
      var ax = D.px[i],
        ay = D.py[i],
        az = D.pz[i]
      var bx = ax + vx * h,
        by = ay + vy * h,
        bz = az + vz * h
      D.life[i] -= h
      if (castAll(ax, ay, az, bx, by, bz)) {
        var F = hit.f,
          nx = hit.x,
          ny = hit.y,
          nz = hit.z,
          t = hit.t
        var hx = hit.px + nx * 0.15,
          hy = hit.py + ny * 0.15,
          hz = hit.pz + nz * 0.15
        if (hit.fix === hit.fix) hy = hit.fix
        velAt(F, hx, hy, hz)
        var fvx = _fv.x,
          fvy = _fv.y,
          fvz = _fv.z
        var rx = vx - fvx,
          ry = vy - fvy,
          rz = vz - fvz
        var vn = rx * nx + ry * ny + rz * nz
        if (ny < -0.93 && hy > 1700 && vn < 0 && D.gen[i] < 2) {
          // Shed a slower bead from the roof underside, never mark the glass.
          D.px[i] = hx
          D.py[i] = hy - 0.6
          D.pz[i] = hz
          D.vx[i] = fvx + 0.03 * rx
          D.vy[i] = -18
          D.vz[i] = fvz + 0.03 * rz
          D.gen[i] = 2
          D.life[i] = 0.85
          continue
        }
        if (F.name === 'door' && Math.abs(nz) > 0.85 && vn < 0)
          sc.onGlass?.(hit.px - F.b.x, hit.py - F.b.y, 0.38 + D.size[i])
        if (F === fTable && !hit.stock && ny > 0.6 && vn < 0 && hit.py - F.b.y < 2 && hit.py - F.b.y > -30)
          sc.onTable?.(
            hit.px - F.b.x + sc.part.position.x,
            hit.pz - F.b.z + sc.part.position.z,
            0.029 * D.size[i],
          )
        if (hit.stock && ny > 0.5 && vn < 0)
          sc.onStockSplash?.(hit.px - F.b.x, F.b.z - hit.pz, -vn, D.size[i])
        if (vn < -700 && D.gen[i] < 2) {
          // splash: most of the drop's momentum skims along the surface
          var tx = rx - vn * nx,
            ty = ry - vn * ny,
            tz = rz - vn * nz
          // In a slot the stock can intercept the core before it reaches
          // the flutes. The fraction washing across the edge picks up
          // tangential momentum. A distant face cannot inherit spindle RPM.
          if (hit.stock && ny > 0.5 && cutter && omega && fHead && D.gen[i] === 0) {
            const x = hx - fHead.b.x,
              z = hz - fHead.b.z
            const reach = Math.sqrt(x * x + z * z)
            const edge = cutter.diameter * 0.5
            const overlap = clamp((edge + 7 - reach) / 7, 0, 1)
            if (overlap && hy >= fHead.b.y - cutter.length - 1) {
              const entrained = omega * overlap * Math.min(1, edge / Math.max(reach, 0.01))
              tx -= z * entrained
              tz += x * entrained
            }
          }
          // Grazing hits carry a narrow sheet along the wall. Normal
          // impacts spread further with speed and droplet diameter.
          const speed = Math.hypot(rx, ry, rz)
          const incidence = clamp(-vn / speed, 0, 1)
          const fan = clamp(Math.sqrt(D.size[i]) * incidence, 0.08, 1)
          var vl = speed * (0.05 + 0.16 * fan)
          // First-generation hard impacts break into a small spray fan.
          // The fine fraction (generation 3) cannot bounce or seed runoff.
          if (D.gen[i] === 0 && vn < -1400 && D.n < MAXD * 0.85) {
            for (let j = 0; j < 3; j++) {
              const lift = -vn * uni(0.08, 0.28)
              const scatter = -vn * (0.12 + 0.26 * fan)
              addDrop(
                hx,
                hy,
                hz,
                tx * 0.25 + nx * lift + uni(-scatter, scatter) + fvx,
                ty * 0.25 + ny * lift + uni(-scatter, scatter) + fvy,
                tz * 0.25 + nz * lift + uni(-scatter, scatter) + fvz,
                uni(0.016, 0.044),
                3,
              )
            }
          }
          var g2 = D.gen[i] + 1
          for (var c = 0; c < 2; c++) {
            var ft = uni(0.25, 0.55),
              fn = -vn * uni(0.08, 0.3)
            var sx = tx * ft + nx * fn + uni(-vl, vl) + fvx
            var sy = ty * ft + ny * fn + uni(-vl, vl) + fvy
            var sz = tz * ft + nz * fn + uni(-vl, vl) + fvz
            if (c === 0) {
              D.px[i] = hx
              D.py[i] = hy
              D.pz[i] = hz
              D.vx[i] = sx
              D.vy[i] = sy
              D.vz[i] = sz
              D.gen[i] = g2
              D.age[i] = 0
              D.life[i] = Math.min(D.life[i], uni(0.3, 0.9))
            } else if (rnd() < 0.55) addDrop(hx, hy, hz, sx, sy, sz, uni(0.25, 0.8), g2)
          }
          continue
        }
        if (ny < 0.8 && D.gen[i] !== 3) addRunner(hx, hy, hz, nx, ny, nz)
        removeDrop(i)
        continue
      }
      D.px[i] = bx
      D.py[i] = by
      D.pz[i] = bz
      D.vx[i] = vx
      D.vy[i] = vy
      D.vz[i] = vz
      if (D.life[i] <= 0 || by < -20) removeDrop(i)
    }
  }
  function stepRunners(h) {
    for (var i = Rn.n - 1; i >= 0; i--) {
      Rn.life[i] -= h
      if (Rn.life[i] <= 0) {
        removeRunner(i)
        continue
      }
      var nx = Rn.nx[i],
        ny = Rn.ny[i],
        nz = Rn.nz[i]
      // downhill direction along the surface, with a slight meander
      var gx = ny * nx,
        gy = -1 + ny * ny,
        gz = ny * nz
      var gl = Math.sqrt(gx * gx + gy * gy + gz * gz)
      if (gl < 0.1) {
        removeRunner(i)
        continue
      }
      Rn.ph[i] += h * 3
      var wob = Math.sin(Rn.ph[i]) * 0.3
      var sx = -nz,
        sz = nx // sideways along the surface
      var sp = Rn.sp[i] * h
      var mx = (gx / gl + sx * wob) * sp,
        my = (gy / gl) * sp,
        mz = (gz / gl + sz * wob) * sp
      var px = Rn.px[i] + mx,
        py = Rn.py[i] + my,
        pz = Rn.pz[i] + mz
      // stay on the surface: probe back along the normal
      if (castAll(px + nx * 0.6, py + ny * 0.6, pz + nz * 0.6, px - nx * 1.4, py - ny * 1.4, pz - nz * 1.4)) {
        var t = hit.t
        Rn.px[i] = px + nx * 0.6 - nx * 2 * t + hit.x * 0.15
        Rn.py[i] = py + ny * 0.6 - ny * 2 * t + hit.y * 0.15
        Rn.pz[i] = pz + nz * 0.6 - nz * 2 * t + hit.z * 0.15
        Rn.nx[i] = hit.x
        Rn.ny[i] = hit.y
        Rn.nz[i] = hit.z
        if (hit.y > 0.85) removeRunner(i) // reached a floor: joins the puddle
      } else {
        // ran off an edge: drips
        addDrop(px, py, pz, mx / h, my / h, mz / h, uni(0.6, 1.4), 2)
        removeRunner(i)
      }
    }
  }

  // ----- settled chips: cut away, hit by the tool, flushed, conveyed --------
  function disturbTable(st, dt) {
    var R = fTable.rest
    if (!R.n || !stock) return
    var P = st.physical,
      top = stock.top
    const tool = st.workProbeMounted ? null : st.cutter
    var r = tool && tool.diameter ? tool.diameter / 2 : 0
    var len = tool ? tool.length || 100 : 100
    var cool = sc.coolant.on
    var revised = stock.revision !== lastRev
    lastRev = stock.revision
    var tx = P.x,
      tz = -P.y,
      tip = top + P.z
    const spin = Math.sign(st.actualRpm),
      vs = ((Math.abs(st.actualRpm) * Math.PI) / 30) * r
    const pressure = sc.coolant.pressure ?? 1
    var flushR = r + 45 * pressure,
      flushP = 1 - Math.exp(-5 * dt * pressure)
    var hx = stock.halfX,
      hz = stock.halfY,
      bot = top - stock.blank.height
    for (var j = R.n - 1; j >= 0; j--) {
      var x = R.p[j * 3],
        y = R.p[j * 3 + 1],
        z = R.p[j * 3 + 2]
      var ddx = x - tx,
        ddz = z - tz,
        d = Math.sqrt(ddx * ddx + ddz * ddz)
      // Test the top of the rendered bed before waking chips whose
      // underlying support has just been cut away.
      const bedY = R.m[j * 16 + 13]
      const onPart = Math.abs(x) < hx && Math.abs(z) < hz && y > bot && y < top + 1
      if (
        onPart &&
        spin &&
        r > 0 &&
        d < r &&
        bedY >= tip - 0.15 &&
        bedY < tip + len &&
        R.s[j] > 0.48 &&
        C.n + 2 <= MAXC
      ) {
        const size = R.s[j] * Math.cbrt(0.5)
        const kick = clamp(vs * 0.33, 60, 4200)
        const dx = d > 0.01 ? ddx / d : 1,
          dz = d > 0.01 ? ddz / d : 0
        const i = wake(fTable, j, -spin * dz * kick, 0.28 * kick, spin * dx * kick, 0)
        if (i >= 0) {
          recuts++
          C.size[i] = size
          C.py[i] += Math.max(0, bedY - y)
          C.wet[i] = cool ? 1 : 0
          addChip(
            C.px[i],
            C.py[i],
            C.pz[i],
            C.vx[i] + dx * kick * 0.37,
            C.vy[i] * 1.35,
            C.vz[i] + dz * kick * 0.37,
            size,
            C.wet[i],
          )
          continue
        }
      }
      if (
        revised &&
        x >= -hx &&
        x <= hx &&
        z >= -hz &&
        z <= hz &&
        y > bot - 1 &&
        y < top + 2 &&
        H(x, z) < y - 0.6
      ) {
        wake(fTable, j, 0, 0, 0, 0) // the surface under it was cut away
        continue
      }
      if (r && spin && d < r + 1.2 && y > tip - 1 && y < tip + len) {
        // struck by the spinning cutter
        var s = vs * uni(0.2, 0.5),
          ux = ddx / (d || 1),
          uz = ddz / (d || 1)
        wake(fTable, j, spin * -uz * s + ux * s * 0.3, uni(200, 900), spin * ux * s + uz * s * 0.3, 0)
        continue
      }
      // Sheltered chips below a slot lip or between the jaw and the
      // blank remain until a direct blast, cleaning or a setup change.
      // Drive exposed chips down the slot toward its nearer table end.
      // Keep debris underneath the T lip sheltered from this surface flow.
      if (
        cool &&
        y < -0.5 &&
        y >= -SMM.table.throat - SMM.table.undercutDepth - SMM.table.relief - 1 &&
        Math.abs(ddz) < flushR &&
        rnd() < flushP * 0.45
      ) {
        const row = stock.origin.y - TABLE_CENTER.y - z
        if (SLOT_CENTERS.some((slot) => Math.abs(row - slot) < SMM.table.slot / 2)) {
          const sign = Math.sign(x + (stock.blank.shift ?? 0)) || 1
          wake(fTable, j, sign * pressure * uni(150, 340), 12, 0, 0.5)
          continue
        }
      }
      const sheltered = y < -0.5 || (Math.abs(Math.abs(z) - hz) < 3 && y < top - 3)
      // A higher downstream lip traps a submerged particle. A strong
      // direct jet can still lift it, and the upper layers rinse first.
      if (!sheltered && cool && onPart && d < flushR && bedY < top - 0.4) {
        const ux = d > 0.01 ? ddx / d : 1,
          uz = d > 0.01 ? ddz / d : 0
        const wall = Math.max(H(x + ux * 4, z + uz * 4), H(x + ux * 9, z + uz * 9)) - bedY
        const direct = clamp(1 - d / (r + 14), 0, 1) * pressure
        if (wall > 0 && rnd() > Math.exp(-wall / (0.5 + direct * 4))) continue
      }
      if (!sheltered && cool && d < flushR && y > bot - 30 && rnd() < flushP) {
        // flood coolant flushes chips away from the cut
        var fs = uni(250, 850) * pressure,
          fx = d > 0.01 ? ddx / d : rnd() - 0.5,
          fz = d > 0.01 ? ddz / d : rnd() - 0.5
        wake(fTable, j, fx * fs, uni(60, 260), fz * fs, uni(0.3, 0.7))
      }
    }
  }
  // Coolant running down sloped and vertical surfaces carries chips with it.
  function washSlopes(dt) {
    for (var k = 0; k < frames.length; k++) {
      var F = frames[k],
        R = F.rest
      if (!R.n) continue
      var cnt = Math.min(R.n, 250)
      var visits = R.n / cnt // each chip is seen about once every `visits` frames
      var pSteep = 1 - Math.exp(-0.025 * dt * visits)
      var pSlope = 1 - Math.exp(-0.06 * dt * visits)
      for (var c = 0; c < cnt; c++) {
        if (F.scan >= R.n) F.scan = 0
        var j = F.scan++
        dirWorld(F, R.nrm[j * 3], R.nrm[j * 3 + 1], R.nrm[j * 3 + 2], _v2)
        var ny = _v2.y
        // Pan wash follows the local slope toward the channel. Leave
        // transport along the screw axis entirely to the auger drive.
        if (F === fTrough && ny > 0.52) {
          const dz = channel.z - R.p[j * 3 + 2],
            distance = Math.abs(dz)
          if (distance > channel.halfWidth && rnd() < 1 - Math.exp(-dt * visits * 0.86)) {
            const along = Math.sign(dz) * uni(125, 245)
            if (wake(F, j, 0, (-along * _v2.z) / ny, along, uni(0.55, 1.3)) >= 0) F.scan--
          }
          continue
        }
        if (ny > 0.97) continue // level: coolant pools, chips stay
        if (rnd() < (ny < 0.6 ? pSteep : pSlope)) {
          var nx = _v2.x,
            nz = _v2.z
          var gx = ny * nx,
            gy = -1 + ny * ny,
            gz = ny * nz,
            gl = Math.sqrt(gx * gx + gy * gy + gz * gz) || 1
          var s = uni(30, 120) / gl
          if (wake(F, j, gx * s, gy * s, gz * s, uni(1.2, 2.5)) >= 0) F.scan--
        }
      }
    }
  }
  // The Rev 2 pan and outlet share one frame. Reverse stops at
  // the closed end, while forward travel can discharge to the bin.
  function convey(st, dt) {
    if (!fTrough || !st.auger) return false
    const R = fTrough.rest
    const dx = -st.auger * channel.speed * dt
    let moved = false
    for (let j = R.n - 1; j >= 0; j--) {
      const x = R.p[j * 3],
        y = R.p[j * 3 + 1],
        z = R.p[j * 3 + 2]
      if (
        Math.abs(z - channel.z) > channel.halfWidth ||
        y > channel.axis + channel.halfWidth ||
        x > channel.right + 6
      )
        continue
      const target = Math.min(channel.right, x + dx * uni(0.7, 1.3))
      if (target < channel.left) {
        R.remove(j)
        continue
      }
      if (target === x) continue
      R.changedFrom = Math.min(R.changedFrom, j)
      R.m[j * 16 + 12] += target - x
      R.p[j * 3] = target
      R.dirty = moved = true
    }
    return moved
  }

  // ----- drawing ------------------------------------------------------------
  var _mtx = flyMesh.instanceMatrix.array
  function upload(attr, n) {
    if (!n) return
    attr.clearUpdateRanges()
    attr.addUpdateRange(0, n * attr.itemSize)
    attr.needsUpdate = true
  }
  function drawChips() {
    for (var i = 0; i < C.n; i++) {
      if (C.ct[i] < 0.05) {
        flatMatrix(
          _mtx,
          i * 16,
          C.px[i],
          C.py[i],
          C.pz[i],
          C.nx[i],
          C.ny[i],
          C.nz[i],
          C.size[i],
          C.spin[i],
          0,
          C.flat[i],
        )
      } else {
        _a.set(C.ax[i], C.ay[i], C.az[i])
        _q.setFromAxisAngle(_a, C.spin[i])
        _p.set(C.px[i], C.py[i], C.pz[i])
        const size = C.size[i]
        const flat = C.flat[i]
        _s.set(
          size / Math.sqrt(flat),
          ((0.78 + 0.2 * Math.cos(size * 8)) * size) / Math.sqrt(flat),
          size * flat,
        )
        _m.compose(_p, _q, _s)
        _m.toArray(_mtx, i * 16)
      }
    }
    flyMesh.count = C.n
    flyMesh.visible = visible && C.n > 0
    upload(flyMesh.instanceMatrix, C.n)
    for (let d = 0; d < D.n; d++) {
      // A short exposure keeps slow spray round and stretches fast ejecta.
      const fresh = D.gen[d] === 0 || D.gen[d] === 3
      const radius = D.size[d] * (D.gen[d] === 3 ? 0.79 : 0.93 - 0.15 * D.gen[d])
      const exposure = Math.min(D.age[d], fresh && D.age[d] < 0.025 ? 0.0038 : 0.00155)
      liquid.add(
        D.px[d],
        D.py[d],
        D.pz[d],
        D.vx[d] * exposure,
        D.vy[d] * exposure,
        D.vz[d] * exposure,
        radius,
        0.89 * Math.min(1, D.life[d] * (D.gen[d] === 3 ? 100 : 15)),
      )
    }
    for (let r = 0; r < Rn.n; r++) {
      const ny = Rn.ny[r]
      const tail = (1.4 + 0.028 * Rn.sp[r]) / Math.max(0.1, Math.sqrt(1 - ny * ny))
      liquid.add(
        Rn.px[r],
        Rn.py[r],
        Rn.pz[r],
        tail * ny * Rn.nx[r],
        tail * (ny * ny - 1),
        tail * ny * Rn.nz[r],
        0.36 + 0.002 * Rn.sp[r],
        0.68 * Math.min(1, Rn.life[r] * 6),
      )
    }
    if (mist > 0.001 && sc.coolant.jets.length) {
      for (let j = 0; j < 128; j++) {
        const jet = sc.coolant.jets[j % sc.coolant.jets.length]
        const u = (j * 0.618034 + mistTime * (1.4 + (j % 7) * 0.17)) % 1
        const a = j * 2.4 + 0.85 * u,
          spread = u * (34 + (j % 53))
        liquid.add(
          jet.to.x + spread * Math.cos(a),
          jet.to.y + u * (9 + (j % 32)),
          jet.to.z + spread * Math.sin(a),
          0,
          0,
          0,
          6 + u * 24,
          -0.118 * mist * Math.sin(Math.PI * u),
        )
      }
    }
    if (burst > 0)
      for (let j = 0; j < 46; j++) {
        const a = j * 2.4,
          u = (j * 0.618 + burst * 3) % 1
        liquid.add(
          puff.x + u * 68 * Math.cos(a),
          puff.y + 2 + u * 24,
          puff.z + u * 68 * Math.sin(a),
          14 * Math.cos(a),
          3,
          14 * Math.sin(a),
          0.41,
          burst * 2,
        )
      }
    liquid.flush(visible, light)
    for (const frame of frames) {
      frame.rest.flush()
      frame.rest.mesh.visible = visible && frame.rest.n > 0
    }
  }

  // ----- per frame ----------------------------------------------------------
  function update(st, dtIn, inspecting = false) {
    const dt = effectStep(dtIn || 0)
    mistTime = (mistTime + dt) % 600
    mist =
      sc.coolant.on && st.cutter && !st.workProbeMounted
        ? (sc.coolant.pressure ?? 1) * clamp((Math.abs(st.actualRpm) - 2800) / 5400, 0, 1)
        : 0
    visible = !inspecting
    light = st.powered && st.light
    const replaced = stock !== st.stock || generation !== st.stock.generation
    stock = st.stock
    if (replaced || cleanup !== st.cleanup) {
      cleanup = st.cleanup
      generation = stock.generation
      if (alloy !== stock.blank.material) {
        alloy = stock.blank.material
        const form = chipCurl(alloy)
        chipGeo.attributes.position.copyArray(form.attributes.position.array)
        chipGeo.attributes.normal.copyArray(form.attributes.normal.array)
        chipGeo.attributes.position.needsUpdate = chipGeo.attributes.normal.needsUpdate = true
        chipGeo.computeBoundingSphere()
        form.dispose()
      }
      chipMat.color.setHex(sc.chipColor(alloy))
      clearAll()
    }
    // Rebuild only the affected grids. A sliding jaw and sash need
    // transforms only. The telescoping screw cover changes length.
    const gapNow = sc.jaw?.position.z ?? (st.viseOpen ? st.jawGap : 0)
    const key = st.realism.nozzle.join(',')
    if (key !== aimKey && fHead.built) fHead.build()
    aimKey = key
    const mount = st.mountTurns.join(',') + st.supportsInstalled
    const refit = replaced || setup !== stock.twin || fixture !== stock.fixture || hardwareKey !== mount
    hardwareKey = mount
    if (refit) {
      setup = stock.twin
      fixture = stock.fixture
      for (const f of [fTable, fJaw]) if (f?.built) f.build()
    }
    if ((refit || gapNow !== gap) && fCover?.built) fCover.build()
    // Prewarm during idle frames. An immediate cut must see all surfaces.
    if (sc.coolant.on || stock.removed > lastRemoved) {
      while (!prepare()) {
        /* finish any grids still pending */
      }
    } else if (nextFrame < frames.length) prepare()
    for (const f of frames) {
      if (replaced) f.first = true
      f.sync(dt)
    }
    if (refit) for (let j = fTable.rest.n - 1; j >= 0; j--) wake(fTable, j, 0, 0, 0, 0)
    if (fCover && (refit || gapNow !== gap))
      for (let j = fCover.rest.n - 1; j >= 0; j--) wake(fCover, j, 0, 0, 0, 0)
    if (replaced) {
      stock.sampleChips = () => {
        const out = {}
        for (const { name, rest: r } of frames) {
          if (!r.n) continue
          const data = (out[name] = [])
          for (let j = 0; j < r.n; j++) {
            const k = j * 3
            data.push(r.p[k], r.p[k + 1], r.p[k + 2], r.nrm[k], r.nrm[k + 1], r.nrm[k + 2], r.s[j])
          }
        }
        return out
      }
      for (const { name, rest: r } of frames) {
        const data = stock.retainedChips?.[name]
        if (!Array.isArray(data)) continue
        for (let k = 0; k + 6 < data.length && r.n < r.cap; k += 7) {
          const j = r.n++
          r.p.set(data.slice(k, k + 3), j * 3)
          r.nrm.set(data.slice(k + 3, k + 6), j * 3)
          r.flat[j] = 1
          r.s[j] = data[k + 6]
          flatMatrix(r.m, j * 16, ...data.slice(k, k + 7), j * 2.4, 0)
          r.m[j * 16 + 13] += r.stack(j)
        }
        r.mesh.count = r.n
        r.dirty = true
      }
      stock.retainedChips = undefined
    }
    gap = gapNow
    if (dt <= 0) {
      drawChips()
      return C.n + D.n + Rn.n > 0
    }

    surfWet = sc.coolant.on ? Math.min(1, surfWet + dt / 1.5) : Math.max(0, surfWet - dt / 90)
    spawnChips(st)
    burst = Math.max(0, burst - dt)
    const purge = toolEvents(st.toolChange).purge
    if (purge && !airPulse && fHead) {
      puff.copy(fHead.pos)
      puff.y -= 20
      burst = 0.24
      for (let j = 0; j < 32; j++) {
        const a = j * 2.4
        addDrop(
          puff.x + Math.cos(a) * 12,
          puff.y,
          puff.z + Math.sin(a) * 12,
          Math.cos(a) * 460,
          -uni(600, 1500),
          Math.sin(a) * 460,
          0.095,
          3,
        )
      }
    }
    airPulse = purge
    // Residual liquid clings to the same tool until it drips off or the
    // tool leaves the spindle. A dry exchange never transfers this state.
    if (sc.coolant.on && st.cutter) {
      wetTool = 1.68
      dripTool = st.modal.tool
      drip = 0.12
    } else if (wetTool > 0) {
      wetTool = Math.max(0, wetTool - dt)
      if (!st.cutter || st.modal.tool !== dripTool || st.toolChange) wetTool = 0
      drip -= dt
      if (wetTool > 0 && drip <= 0 && fHead) {
        const a = (st.spindleAngle * Math.PI) / 180 + wetTool * 7
        const r = st.cutter.diameter * 0.46
        const speed = (st.actualRpm * Math.PI * r) / 30
        addDrop(
          fHead.pos.x + r * Math.cos(a),
          fHead.pos.y - st.cutter.length - 0.6,
          fHead.pos.z + r * Math.sin(a),
          -speed * Math.sin(a),
          -38,
          speed * Math.cos(a),
          1.1,
          0,
        )
        drip = uni(0.19, 0.37) * (2 - wetTool * 0.42)
      }
    }

    let f
    const cutter = st.cutter,
      omega = (st.actualRpm * Math.PI) / 30
    // Preserve the original short-frame cadence. Cap each longer
    // substep at 12.5 ms so drops and chips see the same moving faces.
    const nsub = Math.max(Math.min(Math.ceil(dt / 0.006), 4), Math.ceil(dt / 0.0125)),
      h = dt / nsub
    for (var k = 0; k < nsub; k++) {
      var u0 = k / nsub,
        u1 = (k + 1) / nsub
      for (f = 0; f < frames.length; f++) {
        var F = frames[f]
        F.a.lerpVectors(F.prev, F.pos, u0)
        F.b.lerpVectors(F.prev, F.pos, u1)
        if (F.rot) {
          F.qa.slerpQuaternions(F.qp, F.q, u0)
          F.qb.slerpQuaternions(F.qp, F.q, u1)
          F.qaI.copy(F.qa).invert()
          F.qbI.copy(F.qb).invert()
        }
      }
      // Emit throughout the interval so a slow frame still shows
      // the stream at impact instead of an isolated cloud far below it.
      spawnDrops(st, h)
      if (C.n) stepChips(h)
      if (D.n) stepDrops(h, cutter, omega)
    }
    for (f = 0; f < frames.length; f++) {
      frames[f].a.copy(frames[f].pos)
      frames[f].b.copy(frames[f].pos)
      frames[f].qa.copy(frames[f].q)
      frames[f].qb.copy(frames[f].q)
      frames[f].qaI.copy(frames[f].q).invert()
      frames[f].qbI.copy(frames[f].qaI)
    }
    if (Rn.n) stepRunners(dt)
    disturbTable(st, dt)
    if (sc.coolant.on) washSlopes(dt * (sc.coolant.pressure ?? 1))
    var moving = convey(st, dt)
    drawChips()
    return C.n + D.n + Rn.n > 0 || moving || burst > 0 || wetTool > 0
  }

  update.runoff = (x, y, z) => addDrop(x, y, z, uni(-22, 22), -92, uni(-22, 22), 0.96, 2)
  update.blast = blast
  update.recuts = () => recuts
  update.stats = function () {
    var rest = {}
    for (var k = 0; k < frames.length; k++) rest[frames[k].name] = frames[k].rest.n
    return {
      recuts,
      mist,
      burst,
      wetTool,
      flying: C.n,
      drops: D.n,
      runners: Rn.n,
      rest: rest,
      tris: frames
        .map(function (f) {
          return f.name + ':' + (f.grid ? f.grid.count : 0)
        })
        .join(' '),
    }
  }
  update.prepare = prepare
  update.clear = () => {
    clearAll()
    mist = 0
    drawChips()
  }
  update.debug = function () {
    return {
      chips: C,
      drops: D,
      runners: Rn,
      frames,
      addChip,
      addDrop,
      cast: (...args) => (castAll(...args, true) ? { ...hit } : null),
    }
  }
  return update
}
