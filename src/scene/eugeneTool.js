// Tool assemblies recovered from Eugene's supplied reference.
// Meshes are selected by the source catalogue model identifiers.
import {
  MeshStandardMaterial as m,
  Group as ge,
  Mesh as i,
  BufferGeometry as ee,
  Float32BufferAttribute as te,
  CylinderGeometry as E,
  BoxGeometry as le,
  PlaneGeometry as ie,
  Texture as o,
  CanvasTexture as oe,
  SRGBColorSpace as O,
  MeshBasicMaterial as r,
} from 'three'
import { fluteCap } from './cuttingGeometry'
import { RoundedBoxGeometry as ce } from 'three/addons/geometries/RoundedBoxGeometry.js'
let modelData
let loading
export function referenceTool(parent, descriptor) {
  const g = new ge()
  g.name = 'Eugene · ' + descriptor.name
  parent.add(g)
  const populate = () => {
    if (!g.parent || g.userData.disposed) return
    buildTool(g, descriptor, modelData)
    g.userData.ready = true
    if (typeof window !== 'undefined') window.dispatchEvent(new Event('smm-scene-update'))
  }
  if (modelData) populate()
  else {
    loading ??= import('./cad/eugene-tools.json?url').then(async ({ default: url }) => {
      const response = await fetch(url)
      if (!response.ok) throw Error('Cannot load Eugene tools.')
      modelData = await response.json()
    })
    g.userData.loaded = loading.then(populate).catch((error) => {
      loading = undefined
      console.error(error)
    })
  }
  return g
}
export function disposeReference(g) {
  g.userData.disposed = true
  g.removeFromParent()
  const seen = new Set()
  g.traverse((o) => {
    if (o.isMesh)
      for (const item of [o.geometry, o.material, o.material.map]) {
        if (!item || seen.has(item)) continue
        seen.add(item)
        item.dispose()
      }
  })
  g.clear()
}
export function buildTool(parent, descriptor, assets) {
  const $e = [descriptor]
  var F = (e, t = 0.42, n = 0.38) => new m({ color: e, metalness: t, roughness: n })
  var I = {
    enamel: F(15330283, 0.18, 0.36),
    ivory: F(16316920, 0.11, 0.42),
    wall: F(13357782, 0.22, 0.5),
    dark: F(4343370, 0.36, 0.36),
    carbon: F(3422010, 0.28, 0.4),
    base: F(5198679, 0.34, 0.4),
    rubber: F(1448477, 0.06, 0.65),
    black: F(592912, 0.05, 0.58),
    red: F(12716834, 0.22, 0.3),
    blue: F(1132181, 0.29, 0.38),
    orange: F(16737804, 0.16, 0.39),
    brass: F(13408340, 0.8, 0.22),
    steel: F(10331567, 0.81, 0.29),
    chrome: F(15724526, 0.95, 0.17),
    satin: F(13751769, 0.72, 0.34),
    gunmetal: F(7107452, 0.82, 0.29),
    cast: F(4541781, 0.57, 0.56),
    vise: F(3232882, 0.52, 0.32),
    glass: new m({
      color: 7969703,
      transparent: !0,
      opacity: 0.135,
      roughness: 0.11,
      metalness: 0.43,
      depthWrite: !1,
      side: 2,
    }),
  }
  function L(e, t = 0, n = 0, r = 0) {
    let i = new ge()
    return (e.add(i), i.position.set(t, n, r), i)
  }
  function R(e, t, n, r = 0, a = 0, o = 0) {
    let s = new i(n, t)
    return (s.position.set(r, a, o), (s.castShadow = s.receiveShadow = !t.transparent), e.add(s), s)
  }
  function z(e, t, n, r, i, a = 0, o = 0, s = 0, c = 0) {
    return R(e, t, c ? new ce(n, r, i, 1, c) : new le(n, r, i), a, o, s)
  }
  function B(e, t, n, r, i = 0, a = 0, o = 0, s = n, c = 32) {
    return R(e, t, new E(n, s, r, c), i, a, o)
  }
  function Ri(e, t, n) {
    if (typeof document > `u`) return new o()
    let r = document.createElement(`canvas`)
    ;((r.width = e), (r.height = t), n(r.getContext(`2d`)))
    let i = new oe(r)
    return ((i.colorSpace = O), (i.anisotropy = 4), i)
  }
  function zi(e, t, n, i, a, o, s, c = !0) {
    return R(
      e,
      c
        ? new m({
            map: t,
            transparent: !0,
            roughness: 0.54,
            metalness: 0.04,
            depthWrite: !1,
          })
        : new r({ map: t, transparent: !0, depthWrite: !1 }),
      new ie(n, i),
      a,
      o,
      s,
    )
  }
  function Gi() {
    return Ri(256, 384, (e) => {
      ;((e.fillStyle = `white`),
        e.fillRect(0, 0, 256, 384),
        (e.lineWidth = 4),
        e.strokeRect(2, 2, 252, 380),
        (e.fillStyle = `#1a1d20`),
        e.fillRect(0, 0, 256, 46),
        (e.fillStyle = `white`),
        (e.font = `900 29px sans-serif`),
        e.fillText(`MINI MILLS`, 36, 34, 184),
        (e.fillStyle = `#222`),
        e.strokeRect(75, 66, 100, 98),
        e.strokeRect(48, 81, 152, 58),
        e.strokeRect(98, 164, 54, 30),
        e.fillRect(8, 209, 240, 5))
      for (let t = 0; t < 12; t++) e.fillRect(12, 225 + 12 * t, 120 + Math.sin(t) * 55 + 45, 5)
    })
  }
  function Q$Pr3(n, r) {
    B(n, I.black, 17, 9, 0, -69.5, 0, 17, 40)
    for (let a of [0, Math.PI])
      B(n, I.gunmetal, 2.6, 1, 17 * Math.sin(a), -70, 17 * Math.cos(a), 2.6, 12).rotation.x = Math.PI / 2
    ;(B(n, I.chrome, 20, 33, 0, -90.5, 0, 20, 48), B(n, I.satin, 20.15, 1.2, 0, -76, 0, 20.15, 48))
    ;(zi(n, Gi(), 11, 18, 0, -89, 20.3, !1),
      zi(
        n,
        Ri(96, 40, (e) => {
          ;((e.fillStyle = `#1c1d20`), (e.font = `bold 30px sans-serif`), e.fillText(`40-2`, 14, 30))
        }),
        12,
        5,
        0,
        -101.5,
        20.3,
        !1,
      ))
    ;(B(n, I.black, 20.2, 5, 0, -109.5, 0, 20.2, 48),
      B(n, I.glass, 20.4, 2.4, 0, -109.5, 0, 20.4, 48),
      B(n, I.chrome, 19, 4, 0, -114, 0, 17, 48))
    let c = -r.length + 3
    ;(B(n, I.steel, 3.2, 6, 0, -119, 0, 1.8, 20), B(n, I.ivory, 1.6, -122 - c, 0, (-122 + c) / 2, 0, 1.6, 16))
    for (let k = 0; k < 12; k++) {
      let a = c + 3 - k * 0.5,
        b = a - 0.5,
        f = (t) => Math.max(0.3, Math.sqrt(Math.max(0, 9 - (t - c) ** 2)))
      B(n, I.red, f(a), 0.5, 0, (a + b) / 2, 0, f(b), 20)
    }
    return n
  }
  var Q$Tp = {
    carbide: [0xa9adb3, 0.72, 0.3],
    hss: [0xd5d8dc, 0.76, 0.26],
    ti: [0xd9ad4f, 0.8, 0.28],
    ix: [0x303236, 0.55, 0.42],
    ins: [0xc49b3c, 0.78, 0.3],
    nut: [0xe3e6e9, 0.9, 0.16],
    hold: [0x8f9398, 0.8, 0.28],
  }
  var Q$Tk = {}
  function Q$Tc(k) {
    return Q$Tk[k] || (Q$Tk[k] = F(...Q$Tp[k]))
  }
  var Q$Mc = {}
  var Q$Dm = new Map()
  function Q$Mb(s) {
    let b = atob(s),
      u = new Uint8Array(b.length)
    for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i)
    return u.buffer
  }
  function Q$Mg(k) {
    let a = assets[k]
    return a
      ? Q$Mc[k] ||
          (Q$Mc[k] = a.p.map((o) => {
            let q = new Int16Array(Q$Mb(o.p)),
              f = new Float32Array(q.length)
            for (let i = 0; i < q.length; i++) f[i] = q[i] / 100
            let g = new ee()
            ;(g.setAttribute(`position`, new te(f, 3)),
              g.setIndex(Array.from(o.w === 4 ? new Uint32Array(Q$Mb(o.i)) : new Uint16Array(Q$Mb(o.i)))),
              g.computeVertexNormals())
            return { g, m: o.m }
          }))
      : null
  }
  function Q$Mm(k, r) {
    let m =
      k === `tool`
        ? Q$Tc(r.mat)
        : k === `taper`
          ? I.satin
          : k === `dark`
            ? I.gunmetal
            : k === `black`
              ? I.black
              : k === `body`
                ? Q$Tc(`ix`)
                : Q$Tc(k)
    return Q$Dm.get(m) || (Q$Dm.set(m, Object.assign(m.clone(), { side: 2 })), Q$Dm.get(m))
  }
  function Q$Md(n, p, y, r) {
    let G = L(n, 0, y, 0)
    for (let o of p) R(G, Q$Mm(o.m, r), o.g, 0, 0, 0)
    return G
  }
  function Q$Pst(n, r) {
    let m = Q$Mg(`ps`)
    if (!m) return
    let y = 68.25
    if (!r.hm) {
      let q = r.kind === `Probe` ? $e.find((x) => x.nut) : r
      q && q.holder && (y = q.holder.reduce((a, [h]) => a + h, -q.gauge))
    }
    Q$Md(n, m, y, r)
  }
  function ya(e, t) {
    let n = L(e),
      r = $e[t - 1]
    if (!r || r.kind === `Empty`) return n
    Q$Pst(n, r)
    let hm = r.hm && Q$Mg(r.hm),
      tm = r.tm && Q$Mg(r.tm)
    if (hm) {
      Q$Md(n, hm, 0, r)
      r.nut && B(n, I.steel, r.holder[0][1] * 0.42, 0.6, 0, -r.gauge + 0.35, 0, r.holder[0][1] * 0.42, 40)
    } else if (r.holder) {
      let y = -r.gauge
      r.holder.forEach(([h, lo, up], k) => {
        ;(h > 0.01 &&
          B(
            n,
            y + h / 2 > 0
              ? I.satin
              : k < (r.nut || 0)
                ? Q$Tc(`nut`)
                : Math.max(lo, up) > 55
                  ? I.gunmetal
                  : Q$Tc(`hold`),
            up / 2,
            h,
            0,
            y + h / 2,
            0,
            lo / 2,
            48,
          ),
          (y += h))
      })
      r.nut && B(n, I.steel, r.holder[0][1] * 0.42, 0.6, 0, -r.gauge + 0.35, 0, r.holder[0][1] * 0.42, 40)
    }
    if (r.kind === `Probe`) {
      let q = $e.find((x) => x.nut),
        y = -q.gauge
      for (let [h, lo, up] of q.holder)
        (y > -0.01 && h > 0.01 && B(n, I.satin, up / 2, h, 0, y + h / 2, 0, lo / 2, 48), (y += h))
      return Q$Pr3(n, r)
    }
    const bit = L(n)
    bit.name = 'Cutting portion'
    n = bit
    let H = r.length,
      LB = H - (r.gauge ?? 65),
      R0 = r.diameter / 2,
      lc = Math.min(r.lcf || R0 * 4, LB),
      sl = Math.max(r.sl || 0, lc),
      sh = (r.shank || r.diameter) / 2,
      M = Q$Tc(r.mat),
      Y = (q) => q - H,
      cy = (m, a, z0, z1, b = a) => z1 - z0 > 0.05 && B(n, m, b, z1 - z0, 0, Y((z0 + z1) / 2), 0, a, 40)
    if (r.mat === `ix`) {
      let ins = Q$Tc(`ins`),
        nf = r.flutes,
        P2 = 2 * Math.PI,
        In = (ph, x0, z0, x1, z1, w = 7, th = 4) => {
          let g = L(n),
            dx = x1 - x0,
            dz = z1 - z0,
            ln = Math.hypot(dx, dz),
            ux = dx / ln,
            uz = dz / ln,
            nx = -uz,
            nz = ux
          nz - nx < 0 && ((nx = -nx), (nz = -nz))
          g.rotation.y = ph
          z(
            g,
            ins,
            ln,
            w,
            th,
            (x0 + x1) / 2 + (nx * w) / 2,
            Y((z0 + z1) / 2 + (nz * w) / 2),
            0,
            0.5,
          ).rotation.z = Math.atan2(uz, ux)
        },
        Sv = (z0, z1, rf, nr = 40, nc = 144) => {
          let s = new ee(),
            c = [],
            l = []
          for (let e = 0; e <= nr; e++) {
            let q = z0 + ((z1 - z0) * e) / nr,
              y = Y(q)
            for (let k = 0; k < nc; k++) {
              let h = (k / nc) * P2,
                g = Math.max(0.3, rf(q, h))
              c.push(g * Math.cos(h), y, g * Math.sin(h))
              if (e > 0) {
                let a = e * nc + k,
                  b = e * nc + ((k + 1) % nc)
                l.push(a - nc, a, b, a - nc, b, b - nc)
              }
            }
          }
          ;(s.setAttribute(`position`, new te(c, 3)), s.setIndex(l), s.computeVertexNormals(), R(n, M, s))
          cy(M, Math.max(0.3, rf(z1, P2 * 0.37)), z1 - 0.3, z1)
        },
        Gu = (q, h, hz, gw, t0) => {
          let d = 0
          for (let k = 0; k < nf; k++) {
            let u = ((((h + (k * P2) / nf - t0) % P2) + P2) % P2) / gw
            u < 1 && (d = Math.max(d, Math.sqrt(Math.sin(Math.PI * u))))
          }
          return d * Math.min(1, Math.max(0, (hz - q) / 2.5))
        }
      if (tm) {
        Q$Md(n, tm, -H, r)
        for (let p of assets[r.tm].ins || []) In(p, R0, 0, R0, Math.min(lc, 15), 9, 4)
        if (r.cone)
          for (let k = 0; k < nf; k++)
            In((k * P2) / nf, r.tip ?? 0, 0, R0, (R0 - (r.tip ?? 0)) * r.cone, 5, 3.5)
        return n
      }
      if (r.kind === `Face Mill`) {
        let rx = (r.dcx || r.diameter) / 2,
          hc = rx - R0,
          cn = hc > 0.5,
          zt = cn ? hc + 5 : sl,
          gd = cn ? 7 : 6,
          bs = (q) => (cn ? Math.min(rx, R0 + q - 1) - 1.5 : R0 - 1.2)
        ;(Sv(1, zt, (q, h) => bs(q) - gd * Gu(q, h, cn ? hc + 3 : 12, 12 / R0, 2.2 / R0)),
          cy(M, bs(1) - gd, 1, 1.4),
          cy(M, sh * 0.94, zt, LB + 1),
          cy(I.black, 9, 0.6, 1.2))
        for (let k = 0; k < nf; k++)
          cn ? In((k * P2) / nf, R0, 0, rx, hc, 9) : In((k * P2) / nf, R0 - 10, 0, R0, 0, 10)
      } else if (r.cone) {
        let tp = r.tip ?? 0,
          hc = (R0 - tp) * r.cone,
          b0 = Math.max(tp * 0.85, 0.5),
          bs = (q) => b0 + (R0 - 1.2 - b0) * Math.min(1, q / hc)
        ;(Sv(0.4, hc + 3, (q, h) => bs(q) - 3 * Gu(q, h, hc + 1.5, 7 / R0, 1.8 / R0)),
          cy(M, b0 * 0.5, 0.4, 0.8),
          cy(M, (r.sd ?? r.shank) / 2, hc + 3, sl),
          cy(M, sh, sl, LB + 3))
        for (let k = 0; k < nf; k++) In((k * P2) / nf, tp, 0, R0, hc, 5, 3.5)
      } else {
        ;(Sv(1.5, sl, (q, h) => R0 - 1 - 5 * Gu(q, h, lc + 3, 9 / R0, 1.8 / R0)),
          cy(M, R0 - 6, 1.5, 1.9),
          cy(M, sh, sl, LB + 3))
        for (let k = 0; k < nf; k++) In((k * P2) / nf, R0, 0, R0, lc, 7.5, 3.5)
      }
      return n
    }
    if (tm) return (Q$Md(n, tm, -H, r), n)
    let hx =
        {
          'End Mill': 0.7,
          Drill: 0.58,
          Tap: 0.84,
          Reamer: 0.12,
          'Ball Mill': 0.7,
        }[r.kind] ?? 0,
      dp = { Tap: 0.55, Reamer: 0.45, 'Chamfer Mill': 0.85 }[r.kind] ?? 1,
      pt = r.pitch,
      N = pt
        ? Math.min(420, Math.max(60, Math.ceil((lc / pt) * 10)))
        : Math.min(160, Math.max(40, Math.ceil(((lc * hx) / R0) * 4))),
      pr = pt
        ? Array.from({ length: 24 }, (_, i) => {
            let x = i / 24
            return [x, x < 0.62 ? 1 : 1 - 0.32 * Math.sin(((x - 0.62) / 0.38) * Math.PI)]
          })
        : [
            [0, 1],
            [0.05, 1],
            [0.25, 0.92],
            [0.41, 0.85],
            [0.61, 0.58],
            [0.8, 0.57],
            [0.91, 0.66],
            [0.998, 0.98],
          ],
      f = pr.length * r.flutes,
      rad = (q, h) => {
        let a = R0
        if (r.cone) a = Math.min(R0, (r.tip ?? 0) + q / r.cone)
        else if (r.kind === `Ball Mill` && q < R0) a = Math.sqrt(R0 * R0 - (R0 - q) ** 2)
        else if (r.kind === `Reamer`) a = Math.min(R0, R0 - 0.35 + q)
        if (pt) {
          let fr = (((q / pt - (r.hand === 'left' ? -h : h) / (2 * Math.PI)) % 1) + 1) % 1
          a = Math.min(R0 - 0.54 * pt * Math.abs(2 * fr - 1), R0 - 0.54 * pt + (q / (2.5 * pt)) * 0.54 * pt)
        }
        return Math.max(a, 0.05)
      },
      s = new ee(),
      c = [],
      l = [],
      u = []
    for (let e = 0; e <= N; e++) {
      let q = (e / N) * lc,
        y = Y(q)
      for (let k = 0; k < f; k++) {
        let [p, m] = pr[k % pr.length],
          h = ((Math.floor(k / pr.length) + p) * Math.PI * 2) / r.flutes + (q * hx) / R0,
          mm = 1 - (1 - m) * dp,
          g = rad(q, h) * (1 - (1 - mm) * Math.min(1, (lc - q) / R0))
        ;(c.push(g * Math.cos(h), y, g * Math.sin(h)), u.push(mm * mm, mm * mm, mm * mm))
        if (e > 0) {
          let a = e * f + k,
            b = e * f + ((k + 1) % f)
          l.push(a - f, a, b, a - f, b, b - f)
        }
      }
    }
    ;(s.setAttribute(`position`, new te(c, 3)),
      s.setAttribute(`color`, new te(u, 3)),
      s.setIndex(l),
      s.computeVertexNormals())
    let p = F(...Q$Tp[r.mat])
    ;((p.vertexColors = !0), R(n, p, s))
    if (!r.cone && rad(0, 0) > 0) {
      const tip = p.clone()
      tip.vertexColors = false
      R(n, tip, fluteCap(c, f))
    }
    ;(cy(M, r.sd ? r.sd / 2 : r.kind === `Tap` ? R0 * 0.84 : R0 * 0.985, lc, sl), cy(M, sh, sl, LB + 3))
    return n
  }
  return ya(parent, 1)
}
