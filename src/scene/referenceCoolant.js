// Five-nozzle coolant visualization adapted from Eugene's supplied reference.
import {
  Float32BufferAttribute as pe,
  BufferGeometry as ee,
  PointsMaterial as h,
  Points as p,
  MeshStandardMaterial as m,
  CylinderGeometry as E,
  Vector3 as S,
} from 'three'
import { group as L, canvasMap as Ri, mesh as R } from './parts'
export function referenceCoolant(e, outlets) {
  let t = L(e),
    n = new pe(new Float32Array(4800), 3),
    r = new ee()
  r.setAttribute(`position`, n)
  let i = Ri(32, 32, (e) => {
      let t = e.createRadialGradient(16, 16, 1, 16, 16, 15)
      ;(t.addColorStop(0, `#fff`), t.addColorStop(1, `#fff0`), (e.fillStyle = t), e.fillRect(0, 0, 32, 32))
    }),
    a = new h({
      color: 13759231,
      size: 2.4,
      opacity: 0.7,
      transparent: !0,
      depthWrite: !1,
      map: i,
    }),
    o = new p(r, a)
  ;((o.frustumCulled = !1), t.add(o))
  let c = outlets,
    l = Array.from({ length: n.count }, (e, t) => Math.abs(Math.sin(t * 13.257) * 635.2) % 1),
    u = 0
  let Qcs = Ri(16, 128, (e) => {
    for (let y = 0; y < 128; y++) {
      let v = 0.5 + 0.5 * Math.abs(Math.sin(y * 0.21) * Math.sin(y * 0.07 + 1))
      ;((e.fillStyle = `rgba(255,255,255,` + v.toFixed(3) + `)`), e.fillRect(0, y, 16, 1))
    }
  })
  ;((Qcs.wrapS = Qcs.wrapT = 1e3), Qcs.repeat.set(1, 4))
  let Qcm = new m({
      color: 12511487,
      map: Qcs,
      transparent: !0,
      opacity: 0.7,
      roughness: 0.05,
      metalness: 0.15,
      depthWrite: !1,
    }),
    Qcg = new E(1.35, 0.75, 1, 10, 1, !0)
  ;(Qcg.rotateX(Math.PI / 2), Qcg.translate(0, 0, 0.5))
  let Qst = c.map(() => {
      let s = R(t, Qcm, Qcg)
      return ((s.renderOrder = 2), (s.frustumCulled = !1), s)
    }),
    Qcv = new S()
  return (e, r) => {
    if (((t.visible = e.modal.coolant), !t.visible)) return
    u += r
    let q = e.cutter,
      i = q?.length ?? 100,
      impact = e.stock.sample(e.physical.x, e.physical.y),
      a = -i - e.physical.z + (impact?.z ?? -e.stock.top) + 1,
      w = Math.max(2, (q?.diameter ?? 8) / 2),
      g = e.physical.z > 15
    Qcs.offset.y -= r * 5
    t.updateMatrixWorld(!0)
    Qst.forEach((s, k) => {
      let np = c[k],
        hr = Math.hypot(np[0], np[2])
      Qcv.set((np[0] / hr) * w, a, (np[2] / hr) * w)
      let ln = Qcv.distanceTo(s.position.set(...np))
      ;(t.localToWorld(Qcv), s.lookAt(Qcv), s.scale.set(1.35, 1.35, ln))
    })
    for (let t = 0; t < n.count; t++) {
      let np = c[t % c.length],
        i = l[t],
        o = (t * 0.618 + u * (3 + i)) % 1,
        s = t * 31.49,
        hr = Math.hypot(np[0], np[2]),
        x,
        d,
        f
      if (o < 0.68) {
        let e = o / 0.68,
          t = (0.8 + e * 4.2) * i,
          k = 0.55 * e + 0.45 * e * e
        ;((x = np[0] + ((np[0] / hr) * w - np[0]) * e + Math.sin(s) * t),
          (f = np[2] + ((np[2] / hr) * w - np[2]) * e + Math.cos(s) * t),
          (d = np[1] + (a - np[1]) * k))
      } else {
        let t = (o - 0.68) / 0.32,
          n = w + t * (20 + i * 30)
        ;((x = n * Math.sin(s)),
          (f = n * Math.cos(s)),
          (d = a + (g ? -t * 110 : t * (1 - t) * (7 + i * 34) - t * t * 8)))
      }
      n.setXYZ(t, x, d, f)
    }
    n.needsUpdate = !0
  }
}
