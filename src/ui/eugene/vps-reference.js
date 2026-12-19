// VPS recovered from Eugene's mini-mill-main reference supplied by the user.
// Original function names retained to make the port traceable to the reference.
import * as P from 'react/jsx-runtime'
import { stampVPS } from '../../cnc/vpsExecution'
import { TOOLS } from '../../cnc/machine'
export function createReference(s) {
  const $e = TOOLS.map((t, i) =>
    i === 30 ? { ...t, kind: 'Probe', diameter: s.stock.twin.ball, length: s.stock.twin.sensorLength } : t,
  )
  const Q$Un = { inch: s.inch },
    j = { maxRpm: s.maxRpm, tools: 31 },
    Ve = (n) => String(n).padStart(2, '0')
  var Be = (e, t = 3) => (Math.abs(e) < 0.5 * 10 ** -t ? 0 : e).toFixed(t)
  var Q$Lu = (e, t) => Be(Q$Un.inch ? e / 25.4 : e, t ?? (Q$Un.inch ? 4 : 3))
  function nt(e, t) {
    let n = e.tools[t - 1]
    return n ? n.length + n.wear : 0
  }
  function Q$Wi(w) {
    return w > 15400 ? w - 15395 : w === 52 ? 105 : w - 54
  }
  function Q$Wk(w) {
    return w > 15400 ? `G154 P` + (w - 15400) : `G` + w
  }
  function Q$Wd(w) {
    return w > 15400 ? (154 + (w - 15400) / 100).toFixed(2) : w + `.`
  }
var Q$Pq = (() => {
  let LN = (k, d, lo, hi, h, fl) => [k, d, lo, hi, k, h, 0, fl],
    NI = (k, d, lo, hi, h) => [k, d, lo, hi, k, h, 1],
    JG = [
      `JP`,
      0,
      void 0,
      void 0,
      `JOG_POSITION`,
      `Jog the probe tip to the start position with Jog [HAND JOG], then press DOWN.`,
      0,
      `jog`,
    ],
    PZ = [
      `PZ`,
      1,
      0,
      1,
      `PROBE_Z`,
      `Probe the top surface first and set Z? Type Y (yes) or N (no).`,
      1,
      `yn`,
    ],
    ZS = LN(
      `ZS`,
      -0.5,
      -14,
      0,
      `Enter the distance from the probe tip down to the top surface.`,
    ),
    ZD = LN(
      `Z`,
      -0.5,
      -14,
      -0.125,
      `Enter the probing depth below the top surface (below the start when PROBE_Z is N).`,
    ),
    SH = (k, a) =>
      LN(
        k,
        0,
        -16,
        16,
        `Enter the ` +
          a +
          ` distance from the measured center to the new work zero (offset shift).`,
        `h`,
      ),
    CN = (k, d) =>
      NI(
        k,
        d,
        1,
        4,
        `Enter the corner: 1 = X- Y+, 2 = X+ Y+, 3 = X+ Y-, 4 = X- Y-.`,
      ),
    DX = (lo, h) => LN(`X`, 1, lo, 16, h),
    DY = (lo, h) => LN(`Y`, 1, lo, 14, h)
  ZS[4] = `ZSURFACE`
  return [
    {
      n: `Bore`,
      h: `PROBE BORE - PROBE TIP INSIDE THE BORE, BELOW THE TOP`,
      f: [
        LN(`D`, 1, 0.3, 14, `Enter the approximate bore diameter.`),
        SH(`X`, `X`),
        SH(`Y`, `Y`),
      ],
    },
    {
      n: `Boss`,
      h: `PROBE BOSS - PROBE TIP ABOVE THE BOSS CENTER`,
      f: [
        JG,
        PZ,
        ZS,
        LN(`D`, 1, 0.05, 14, `Enter the approximate boss diameter.`),
        ZD,
        SH(`X`, `X`),
        SH(`Y`, `Y`),
      ],
    },
    {
      n: `Rectangle Pocket`,
      h: `PROBE POCKET - PROBE TIP INSIDE THE POCKET, BELOW THE TOP`,
      f: [
        DX(0.3, `Enter the approximate pocket length in X.`),
        DY(0.3, `Enter the approximate pocket length in Y.`),
        SH(`H`, `X`),
        SH(`I`, `Y`),
      ],
    },
    {
      n: `Rectangle Block`,
      h: `PROBE BLOCK - PROBE TIP ABOVE THE BLOCK CENTER`,
      f: [
        JG,
        PZ,
        ZS,
        DX(0.05, `Enter the approximate block length in X.`),
        DY(0.05, `Enter the approximate block length in Y.`),
        ZD,
        SH(`I`, `X`),
        SH(`J`, `Y`),
      ],
    },
    {
      n: `Web X Axis`,
      h: `PROBE WEB X - PROBE TIP ABOVE THE WEB CENTER`,
      f: [
        JG,
        PZ,
        ZS,
        DX(0.05, `Enter the approximate web width in X.`),
        ZD,
        SH(`E`, `X`),
      ],
    },
    {
      n: `Pocket X Axis`,
      h: `PROBE POCKET X - PROBE TIP INSIDE THE SLOT, BELOW THE TOP`,
      f: [DX(0.3, `Enter the approximate slot width in X.`), SH(`E`, `X`)],
    },
    {
      n: `Web Y Axis`,
      h: `PROBE WEB Y - PROBE TIP ABOVE THE WEB CENTER`,
      f: [
        JG,
        PZ,
        ZS,
        DY(0.05, `Enter the approximate web width in Y.`),
        ZD,
        SH(`E`, `Y`),
      ],
    },
    {
      n: `Pocket Y Axis`,
      h: `PROBE POCKET Y - PROBE TIP INSIDE THE SLOT, BELOW THE TOP`,
      lb: `154 = G154P1`,
      f: [DY(0.3, `Enter the approximate slot width in Y.`), SH(`E`, `Y`)],
    },
    {
      n: `Outside Corner`,
      t: `Outer Corner`,
      h: `PROBE OUTSIDE CORNER - PROBE TIP ABOVE THE CORNER`,
      f: [
        CN(`D`, 1),
        LN(
          `X`,
          1,
          0.25,
          16,
          `Enter the distance along X from the corner to where the Y face is touched.`,
        ),
        LN(
          `Y`,
          1,
          0.25,
          14,
          `Enter the distance along Y from the corner to where the X face is touched.`,
        ),
        LN(
          `Z`,
          -0.5,
          -14,
          -0.125,
          `Enter the probing depth below the start position.`,
        ),
      ],
    },
    {
      n: `Inside Corner`,
      h: `PROBE INSIDE CORNER - PROBE TIP NEAR THE CORNER, BELOW THE TOP`,
      f: [
        NI(
          `D`,
          1,
          1,
          4,
          `Enter the direction from the probe to the corner: 1 = X- Y+, 2 = X+ Y+, 3 = X+ Y-, 4 = X- Y-.`,
        ),
        LN(
          `X`,
          1,
          0.25,
          16,
          `Enter the approximate X distance from the probe to the X wall.`,
        ),
        LN(
          `Y`,
          1,
          0.25,
          14,
          `Enter the approximate Y distance from the probe to the Y wall.`,
        ),
        LN(
          `Z`,
          -0.5,
          -14,
          -0.125,
          `Enter the probing depth below the start position.`,
        ),
      ],
    },
    {
      n: `Single Surface`,
      h: `PROBE SINGLE SURFACE - PROBE TIP NEAR THE SURFACE`,
      f: [
        [
          `SA`,
          ``,
          void 0,
          void 0,
          `SELECT_AXIS`,
          `Select the axis to probe: type X, Y or Z.`,
          0,
          `ax`,
        ],
      ],
      d: (v) => {
        let a = v && v.SA
        return a === `X`
          ? [
              LN(
                `X`,
                0.5,
                -16,
                16,
                `Enter the distance and direction from the probe tip to the surface in X.`,
              ),
            ]
          : a === `Y`
            ? [
                LN(
                  `Y`,
                  0.5,
                  -14,
                  14,
                  `Enter the distance and direction from the probe tip to the surface in Y.`,
                ),
              ]
            : a === `Z`
              ? [
                  LN(
                    `Z`,
                    -0.5,
                    -14,
                    -0.05,
                    `Enter the distance from the probe tip down to the surface.`,
                  ),
                ]
              : []
      },
    },
    {
      n: `Vise Corner`,
      h: `PROBE VISE CORNER - PROBE TIP LESS THAN 1 IN ABOVE THE PART CORNER`,
      f: [
        CN(`C`, 4),
        LN(
          `X`,
          1,
          0.25,
          16,
          `Enter the distance along X from the corner to where the Y face is touched.`,
        ),
        LN(
          `Y`,
          1,
          0.25,
          14,
          `Enter the distance along Y from the corner to where the X face is touched.`,
        ),
        LN(
          `Z`,
          -0.5,
          -14,
          -0.125,
          `Enter the probing depth below the top of the part.`,
        ),
      ],
    },
    {
      n: `Outside Corner with Angle`,
      t: `Angle Adjustment`,
      nn: 1,
      wh: `Offset to set?`,
      h: `PROBE CORNER AND ANGLE - PROBE TIP JUST OUTSIDE THE CORNER, BELOW THE TOP`,
      f: [
        LN(
          `X`,
          1,
          0.25,
          16,
          `Enter the length of the X edge to probe (from the corner).`,
        ),
        LN(
          `Y`,
          1,
          0.25,
          14,
          `Enter the length of the Y edge to probe (from the corner).`,
        ),
        NI(
          `B`,
          1,
          1,
          4,
          `Enter the corner: 1 = X- Y+, 2 = X+ Y+, 3 = X+ Y-, 4 = X- Y-.`,
        ),
      ],
    },
  ]
})()

  var Q$Pi = (() => {
    let g = `#c9d0da`,
      w = `#fff`,
      l = `#eef1f5`,
      R = (x, y, a, b, f) =>
        `<rect x="${x}" y="${y}" width="${a}" height="${b}" fill="${f}" stroke="#5a6676" stroke-width=".8"/>`,
      C = (x, y, r, f) =>
        `<circle cx="${x}" cy="${y}" r="${r}" fill="${f}" stroke="#5a6676" stroke-width=".8"/>`,
      D = (x, y) => `<circle cx="${x}" cy="${y}" r="1.7" fill="#d4202a"/>`,
      A = (d) => `<path d="${d}" stroke="#1a62c4" stroke-width="1.3" fill="none" stroke-linecap="round"/>`,
      B = R(5, 3, 30, 24, l),
      M = R(5, 3, 30, 24, g)
    return [
      M + C(20, 15, 7, w) + A(`M21 15h5M19 15h-5M20 14v-5M20 16v5`) + D(20, 15),
      B + C(20, 15, 7, g) + A(`M8 15h4M32 15h-4M20 4v3M20 26v-3`) + D(20, 15),
      M + R(11, 8, 18, 14, w) + A(`M21 15h6M19 15h-6M20 14v-4M20 16v4`) + D(20, 15),
      B + R(11, 8, 18, 14, g) + A(`M7 15h3M33 15h-3M20 4v3M20 26v-3`) + D(20, 15),
      B + R(15, 3, 10, 24, g) + A(`M8 15h5M32 15h-5`) + D(20, 15),
      M + R(15, 3, 10, 24, w) + A(`M21 15h3M19 15h-3`) + D(20, 15),
      B + R(5, 10, 30, 10, g) + A(`M20 4v4M20 26v-4`) + D(20, 15),
      M + R(5, 10, 30, 10, w) + A(`M20 14v-3M20 16v3`) + D(20, 15),
      B + R(5, 10, 22, 17, g) + A(`M33 18h-5M16 4v5`) + D(27, 10),
      M + R(5, 10, 22, 17, w) + A(`M20 18h6M20 18v-7`) + D(27, 10),
      B + R(5, 16, 30, 11, g) + A(`M20 5v9`) + D(20, 16),
      B +
        R(5, 3, 30, 5, `#8b96a6`) +
        R(5, 22, 30, 5, `#8b96a6`) +
        R(9, 8, 20, 14, g) +
        A(`M34 13h-4M24 4v3`) +
        D(29, 8),
      B +
        `<rect x="9" y="9" width="20" height="13" fill="${g}" stroke="#5a6676" stroke-width=".8" transform="rotate(-12 19 15)"/>` +
        A(`M33 9h-4`) +
        D(28, 7),
    ]
  })()
  var Q$Pc = `.lcd .offset-foot{display:flex;flex-wrap:wrap;align-items:center;gap:.15cqw .8cqw;padding:.3cqw .5cqw;font-size:1.55cqw;line-height:1.1}.lcd .lcd-grid .offset-foot button{display:inline-flex;align-items:center;gap:.35cqw;width:auto;white-space:nowrap}.lcd .offset-foot kbd{font-size:1.45cqw;padding:.05cqw .45cqw}.lcd .offsets th{font-size:1.42cqw;line-height:1.02;letter-spacing:-.02em}
.pa{position:absolute;inset:0;display:flex;flex-direction:column;background:#fff;font-size:1.6cqw;line-height:1.1}.pa-title{display:flex;justify-content:space-between;background:#dfe6f2;color:#1b2b44;font-weight:700;padding:.35cqw .8cqw;font-size:1.85cqw;border-bottom:.15cqw solid #b6c0ce}.pa-title span{color:#1758b4}
.pa-grid{flex:1;min-height:0;display:grid;grid-template-columns:repeat(5,1fr);grid-template-rows:repeat(3,1fr);gap:.35cqw;padding:.45cqw}.lcd .lcd-grid .pa-grid button{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:.1cqw;text-align:center;min-height:0;overflow:hidden;border:.15cqw solid #c2cad6;border-radius:.5cqw;background:#f5f7fb;font-size:1.35cqw;line-height:1.02;padding:.15cqw}.lcd .lcd-grid .pa-grid button.here{background:#ffdf65;color:#10141c;border-color:#c99a00}.lcd .lcd-grid .pa-grid button.off{opacity:.5}.lcd .lcd-grid .pa-grid button span{white-space:normal}.pa-icon{width:68%;flex:1;min-height:0}
.pa-foot{padding:.25cqw .6cqw;font-size:1.5cqw;border-top:.15cqw solid #d5dbe5}.pa-foot kbd{font-size:1.4cqw}
.pa-body{flex:1;min-height:0;display:grid;grid-template-columns:1fr 34%;gap:.5cqw;padding:.35cqw .5cqw}.pa-left{display:flex;flex-direction:column;min-height:0}.pa-name{color:#1b2b44;font-size:1.6cqw;margin-bottom:.2cqw}
.pa-vars{width:100%;border-collapse:collapse;font-size:1.5cqw}.pa-vars th{background:#3c5a86;color:#fff;font-weight:600;padding:.12cqw .4cqw;text-align:left}.pa-vars td{padding:.12cqw .4cqw;border-bottom:.1cqw solid #e2e6ee;font-family:var(--mono);white-space:nowrap;cursor:pointer}.pa-vars tr.here td{background:#f39a3d;color:#111}
.pa-help{margin:auto 0 0;color:#1640b8;font-size:1.4cqw;font-weight:600}.pa-side{display:flex;flex-direction:column;gap:.35cqw;min-height:0}.lcd .lcd-grid .pa-side button{display:flex;justify-content:space-between;gap:.4cqw;background:linear-gradient(#3a72c4,#1f539f);color:#fff;font-size:1.35cqw;padding:.35cqw .5cqw;border-radius:.3cqw;white-space:nowrap}.lcd .lcd-grid .pa-side button em{font-style:normal;opacity:.85}.lcd .lcd-grid .pa-side button.back{background:#e8edf5;color:#1b3d7a}
.pa-pic{flex:1;min-height:0;position:relative;border:.15cqw solid #9aa5b5;background:#e9edf3;display:flex;align-items:flex-end;justify-content:center}.pa-pic small{position:absolute;left:.5cqw;top:.3cqw;color:#c0262d;font-size:1.3cqw;line-height:1.1}.pa-big{width:80%;max-height:70%}`
  function Q$Prows(k, v) {
    let q = Q$Pq[k]
    return [
      [
        `W`,
        54,
        void 0,
        void 0,
        `WORK_OFFSETS`,
        q.wh || `Enter the Work Offset Number (54= G54, 154.01= G154 P1).`,
      ],
      ...q.f,
      ...(q.d ? q.d(v) : []),
    ]
  }
  function Q$Pset(f, v, t) {
    let K = f[7],
      u = String(t).trim().toUpperCase(),
      I = Q$Un.inch
    if (K === `jog`) return `Jog the probe to the start position with Jog [HAND JOG], then press DOWN`
    if (K === `jz`)
      return `Press [Z] + [HANDLE JOG] keys to jog the calibration tool about 0.25 in above the tool setter stylus`
    if (K === `en`) {
      if (!/^[+-]?\d+$/.test(u) || !f[9].includes(+u)) return f[4] + ` must be one of ` + f[9].join(` `)
      v[f[0]] = +u
      return ``
    }
    if (K === `yn`) {
      if (u !== `Y` && u !== `N`) return `Type Y or N, then press ENTER`
      v[f[0]] = u === `Y` ? 1 : 0
      return ``
    }
    if (K === `ax`) {
      if (!/^[XYZ]$/.test(u)) return `Type X, Y or Z, then press ENTER`
      v[f[0]] = u
      let d = Q$Pq[10].d(v)[0]
      v[u] === void 0 && (v[u] = Q$Xdef(d))
      return ``
    }
    if (!/^[+-]?(?:\d+\.?\d*|\.\d+)$/.test(u)) return `Type a value, then press ENTER`
    let x = Number(u)
    if (f[0] === `W`) {
      let p = Math.round((x - 154) * 100)
      if (x >= 154 && x < 155) {
        if (p < 1 || p > 99 || Math.abs(x - 154 - p / 100) > 1e-6)
          return `G154 range is 154.01 - 154.99 (G154 P1 - P99)`
        v.W = 15400 + p
      } else {
        if (!Number.isInteger(x) || x < 54 || x > 59)
          return `Enter the Work Offset Number 54 - 59 or 154.01 - 154.99`
        v.W = x
      }
      return ``
    }
    if (f[6]) {
      if (!Number.isInteger(x) || x < f[2] || x > f[3])
        return f[4] + ` must be a whole number in [` + f[2] + ` - ` + f[3] + `]`
      v[f[0]] = x
      f[8] && f[8](v)
      return ``
    }
    let lo = I ? f[2] : f[2] * 25.4,
      hi = I ? f[3] : f[3] * 25.4
    if (x < lo - 1e-9 || x > hi + 1e-9) return f[4] + ` must be in [` + Q$Vn(lo) + ` - ` + Q$Vn(hi) + `]`
    v[f[0]] = x * (I ? 25.4 : 1)
    return ``
  }
  function Q$Pval(f, v) {
    let K = f[7],
      x = v[f[0]]
    return f[0] === `W`
      ? Q$Wd(x)
      : K === `jog`
        ? ``
        : K === `jz`
          ? `Press [Z] + [HANDLE JOG] keys`
          : K === `yn`
            ? x
              ? `Y`
              : `N`
            : K === `ax`
              ? x || ``
              : x === void 0
                ? ``
                : f[6]
                  ? String(x)
                  : Q$Vn(x / (Q$Un.inch ? 25.4 : 1))
  }
  function Q$Prng(f) {
    let K = f[7],
      I = Q$Un.inch
    return K === `yn`
      ? `Y N`
      : K === `ax`
        ? `X Y Z`
        : K === `en`
          ? f[9].join(` `)
          : f[0] === `W` || K === `h` || K === `jog` || K === `jz` || f[2] === void 0
            ? ``
            : f[6]
              ? `[` + f[2] + ` - ` + f[3] + `]`
              : `[` + Q$Vn(I ? f[2] : f[2] * 25.4) + ` - ` + Q$Vn(I ? f[3] : f[3] * 25.4) + `]`
  }
  function Q$Pbad(f, v) {
    return f[7] === `ax` && !/^[XYZ]$/.test(v[f[0]] || ``)
  }
  function Q$Pbig(k) {
    let q = Q$Pq[k],
      S = `stroke="#4d5360" stroke-width="1"`,
      sq = `<rect x="10" y="8" width="100" height="100" fill="#e3e5e9" ${S}/>`,
      T = (x, y) =>
        `<g transform="translate(${x} ${y})"><circle r="3.4" fill="#fff" stroke="#111" stroke-width=".7"/><path d="M0 0V-3.4A3.4 3.4 0 0 1 3.4 0ZM0 0V3.4A3.4 3.4 0 0 1-3.4 0Z" fill="#111"/></g>`,
      mk = (x, y) =>
        `<path d="M${x} ${y}l4-9h3l-4 9zM${x + 5} ${y}l4-9h3l-4 9zM${x - 6} ${y - 4}h20v1.6h-20z" fill="#d42230"/>`,
      L2 = (x, y, a = `start`, b) =>
        `<text x="${x}" y="${y}" font-size="7.4" fill="#d42230" font-family="Arial,sans-serif" text-anchor="${a}"${b ? ` font-weight="700"` : ``}>54 = G54</text><text x="${x}" y="${y + 8}" font-size="7.4" fill="#d42230" font-family="Arial,sans-serif" text-anchor="${a}"${b ? ` font-weight="700"` : ``}>${q.lb || `154.01 = G154P1`}</text>`,
      ld = (x1, y1, x2, y2, t) =>
        `<path d="M${x1} ${y1}${t ? `h3` : ``}L${x2} ${y2}" stroke="#d42230" stroke-width=".7" fill="none"/>`,
      ctr = (x, y) => L2(14, 20) + ld(66, 26, x, y, 1) + T(x, y),
      cor = () => L2(42, 34) + ld(40, 32, 10, 8) + T(10, 8),
      b = ``
    switch (k) {
      case 0:
        b =
          sq +
          `<circle cx="60" cy="60" r="17" fill="#d4d7dc" ${S}/><circle cx="60" cy="60" r="14" fill="#dadde2" stroke="#9aa0aa" stroke-width=".5"/>` +
          ctr(60, 60) +
          mk(22, 98)
        break
      case 1:
        b =
          sq +
          `<circle cx="58" cy="60" r="19" fill="none" stroke="#3e5c94" stroke-width="1.1"/>` +
          ctr(58, 60) +
          mk(82, 98)
        break
      case 2:
      case 3:
        b =
          sq +
          `<rect x="31" y="43" width="56" height="34" fill="${k === 2 ? `#d4d7dc` : `#e3e5e9`}" ${S}/>` +
          ctr(59, 60) +
          mk(22, 98)
        break
      case 4:
      case 5:
        b =
          `<rect x="10" y="8" width="38" height="100" fill="#e3e5e9" ${S}/><rect x="48" y="8" width="26" height="100" fill="#cdd0d6" ${S}/><rect x="74" y="8" width="36" height="100" fill="#e3e5e9" ${S}/>` +
          L2(12, 20) +
          ld(78, 26, 61, 59, 1) +
          T(61, 59) +
          mk(k === 4 ? 88 : 22, 98)
        break
      case 6:
      case 7:
        b =
          `<rect x="10" y="8" width="100" height="38" fill="#e3e5e9" ${S}/><rect x="10" y="46" width="100" height="28" fill="#cdd0d6" ${S}/><rect x="10" y="74" width="100" height="34" fill="#e3e5e9" ${S}/>` +
          ctr(58, 60) +
          mk(22, 98)
        break
      case 8:
      case 11:
        b = sq + cor() + mk(22, 98)
        break
      case 9:
        b =
          `<path d="M10 8H110V56H62V108H10Z" fill="#e3e5e9" ${S}/>` +
          L2(20, 30) +
          ld(70, 36, 62, 56, 1) +
          T(62, 56) +
          mk(22, 98)
        break
      case 10:
        b =
          `<rect x="62" y="2" width="30" height="7" rx="1.5" fill="#9ea3ab" stroke="#6d727b" stroke-width=".6"/><rect x="75.8" y="9" width="2.4" height="30" fill="#55595f"/><circle cx="77" cy="40" r="2" fill="#c0262d"/><rect x="34" y="54" width="72" height="44" fill="#5b5e64"/>` +
          L2(8, 22, `start`, 1) +
          ld(8, 23, 34, 54) +
          T(34, 54) +
          `<path d="M50 96l12-26h8l-12 26zM64 96l12-26h8l-12 26zM46 86h44v4H46z" fill="#c0262d"/>`
        break
      case 12:
        b =
          sq +
          cor() +
          `<g font-size="6.6" font-family="Georgia,serif" fill="#111"><text x="56" y="58">NOTE:</text><text x="56" y="67">#10189 = X angle,</text><text x="56" y="75">measured from X+</text><text x="56" y="84">#10192 = Y angle,</text><text x="56" y="92">measured from X+</text></g>` +
          mk(22, 98)
        break
    }
    return `<svg viewBox="0 0 120 112" xmlns="http://www.w3.org/2000/svg">` + b + `</svg>`
  }
  function Q$Piso(k) {
    let K = 22,
      P = (x, y, z) => [50 + (x - y) * K, 46 + ((x + y) * K) / 2 - z * K],
      pt = (a) => a.map((p) => p.map((n) => n.toFixed(1)).join(`,`)).join(` `),
      pg = (a, f, s = `#6f7580`) =>
        `<polygon points="${pt(a)}" fill="${f}" stroke="${s}" stroke-width=".5" stroke-linejoin="round"/>`,
      bx = (x0, x1, y0, y1, z0, z1, c = [`#d9dce1`, `#a9aeb6`, `#bcc0c7`]) =>
        pg([P(x0, y0, z1), P(x1, y0, z1), P(x1, y1, z1), P(x0, y1, z1)], c[0]) +
        pg([P(x1, y0, z0), P(x1, y1, z0), P(x1, y1, z1), P(x1, y0, z1)], c[1]) +
        pg([P(x0, y1, z0), P(x1, y1, z0), P(x1, y1, z1), P(x0, y1, z1)], c[2]),
      el = (x, y, z, r, f, s = `#5d636d`) => {
        let [c0, c1] = P(x, y, z)
        return `<ellipse cx="${c0.toFixed(1)}" cy="${c1.toFixed(1)}" rx="${(r * K * 1.414).toFixed(1)}" ry="${(r * K * 0.707).toFixed(1)}" fill="${f}" stroke="${s}" stroke-width=".5"/>`
      },
      pr = (x, y, z) => {
        let [a, b] = P(x, y, z)
        return `<line x1="${a}" y1="${b - 3}" x2="${a}" y2="${b - 20}" stroke="#7d828a" stroke-width="2"/><circle cx="${a}" cy="${b - 3}" r="2.1" fill="#3b3f46"/><rect x="${a - 5}" y="${b - 36}" width="10" height="16" rx="1.5" fill="#2e3238"/><rect x="${a - 4}" y="${b - 40}" width="8" height="5" fill="#8d939b"/><rect x="${a - 3.2}" y="${b - 30}" width="6.4" height="2" fill="#c8ccd2"/>`
      },
      mk = (x, y, z) => {
        let [a, b] = P(x, y, z)
        return `<path d="M${a} ${b}l5-2.5 2 1-5 2.5zM${a + 4} ${b + 2}l5-2.5 2 1-5 2.5z" fill="#d42230"/>`
      },
      T = 0.3,
      o = ``
    switch (k) {
      case 0:
        o =
          bx(-1, 1, -1, 1, 0, T) +
          el(0, 0, T, 0.32, `#c3c7cd`) +
          el(0, 0, T, 0.2, `#4a4f57`) +
          mk(-0.8, 0.55, T) +
          pr(0, 0, T - 0.05)
        break
      case 1:
        o =
          bx(-1, 1, -1, 1, 0, T) +
          (() => {
            let [a, b] = P(0, 0, T),
              [c, d] = P(0, 0, T + 0.25)
            return (
              `<rect x="${a - 9.9}" y="${d}" width="19.8" height="${b - d}" fill="#b5bac1"/>` +
              el(0, 0, T, 0.32, `#b5bac1`)
            )
          })() +
          el(0, 0, T + 0.25, 0.32, `#d9dce1`) +
          el(0, 0, T + 0.25, 0.08, `#4a4f57`) +
          mk(-0.8, 0.55, T) +
          pr(0, 0, T + 0.25)
        break
      case 2:
        o =
          bx(-1, 1, -1, 1, 0, T) +
          pg([P(-0.5, -0.4, T), P(0.5, -0.4, T), P(0.5, 0.4, T), P(-0.5, 0.4, T)], `#4f545c`) +
          pg([P(-0.5, -0.4, T), P(0.5, -0.4, T), P(0.5, -0.4, 0.08), P(-0.5, -0.4, 0.08)], `#9ea3ab`) +
          pg([P(-0.5, -0.4, T), P(-0.5, 0.4, T), P(-0.5, 0.4, 0.08), P(-0.5, -0.4, 0.08)], `#8a9098`) +
          mk(-0.8, 0.55, T) +
          pr(0, 0, 0.1)
        break
      case 3:
        o =
          bx(-1, 1, -1, 1, 0, T) +
          bx(-0.45, 0.45, -0.35, 0.35, T, T + 0.22) +
          mk(-0.8, 0.55, T) +
          pr(0, 0, T + 0.22)
        break
      case 4:
        o = bx(-1, 1, -1, 1, 0, T) + bx(-0.2, 0.2, -1, 1, T, T + 0.2) + mk(-0.8, 0.55, T) + pr(0, 0, T + 0.2)
        break
      case 5:
        o =
          bx(-1, -0.2, -1, 1, 0, T) +
          bx(-0.2, 0.2, -1, 1, 0, 0.1, [`#4f545c`, `#8a9098`, `#8a9098`]) +
          bx(0.2, 1, -1, 1, 0, T) +
          mk(-0.8, 0.55, T) +
          pr(0, 0, 0.12)
        break
      case 6:
        o = bx(-1, 1, -1, 1, 0, T) + bx(-1, 1, -0.2, 0.2, T, T + 0.2) + mk(-0.8, 0.55, T) + pr(0, 0, T + 0.2)
        break
      case 7:
        o =
          bx(-1, 1, -1, -0.2, 0, T) +
          bx(-1, 1, -0.2, 0.2, 0, 0.1, [`#4f545c`, `#8a9098`, `#8a9098`]) +
          bx(-1, 1, 0.2, 1, 0, T) +
          mk(-0.8, 0.6, T) +
          pr(0, 0, 0.12)
        break
      case 8:
        o = bx(-1, 1, -1, 1, 0, T) + mk(-0.2, 0.75, T) + pr(-1.05, 1.05, T + 0.25)
        break
      case 9:
        o = bx(-1, 1, -1, 0, 0, T) + bx(-1, 0, 0, 1, 0, T) + mk(-0.8, 0.55, T) + pr(0, 0, T)
        break
      case 10:
        return `<svg viewBox="0 0 100 80" xmlns="http://www.w3.org/2000/svg"><rect x="44" y="4" width="14" height="5" rx="1" fill="#9ea3ab"/><rect x="50" y="9" width="2" height="22" fill="#55595f"/><circle cx="51" cy="32" r="1.7" fill="#c0262d"/><rect x="22" y="42" width="58" height="34" fill="#5b5e64"/><path d="M34 74l9-20h6l-9 20zM45 74l9-20h6l-9 20zM31 66h34v3H31z" fill="#c0262d"/></svg>`
      case 11:
        o =
          bx(-1.15, 1.15, -1.15, 1.15, -0.55, -0.1, [`#c6cad0`, `#8f959d`, `#a3a8b0`]) +
          bx(-1.15, 1.15, -1.15, -0.85, -0.1, 0.18, [`#6c9fd6`, `#2f6db5`, `#4583c8`]) +
          bx(-0.9, 0.9, -0.85, 0.85, -0.1, T) +
          bx(-1.15, 1.15, 0.85, 1.15, -0.1, 0.18, [`#6c9fd6`, `#2f6db5`, `#4583c8`]) +
          mk(-0.4, 0.6, T) +
          pr(-0.9, 0.85, T + 0.15)
        break
      case 12: {
        o = bx(-1, 1, -1, 1, 0, T) + mk(-0.2, 0.75, T) + pr(-1.05, 1.05, T + 0.25)
        let [a, b] = P(1, -1, T),
          [c, d] = P(1.25, -1.5, T)
        o += `<path d="M${a} ${b}L${c} ${d}" stroke="#d42230" stroke-width=".8" stroke-dasharray="2 1.5"/><text x="${c + 1}" y="${d + 5}" font-size="5" fill="#d42230">?</text>`
      }
    }
    return `<svg viewBox="0 0 100 80" xmlns="http://www.w3.org/2000/svg">` + o + `</svg>`
  }
  function Q$Pvt({ e, k, R, v, a, onRow, back, T }) {
    let q = (T === 2 ? Q$Kq : T ? Q$Tq : Q$Pq)[k],
      f = R[a] || R[0],
      top = Math.max(0, Math.min(R.length - 10, a - 5))
    return Q$h(
      `div`,
      { className: `pv` },
      Q$h(
        `fieldset`,
        { className: `pv-top` },
        Q$h(`legend`, {}, (q.nn ? `` : k + 1 + `. `) + (q.t || q.n)),
        Q$h(`div`, {
          className: `pv-big`,
          dangerouslySetInnerHTML: {
            __html: T === 2 ? Q$Kbig(k, f && f[0]) : T ? Q$Tbig(k) : Q$Pbig(k),
          },
        }),
        Q$h(
          `div`,
          { className: `pv-side` },
          [
            [`Run in MDI`, `[CYCLE START]`, `CYCLE START`],
            [`Generate Gcode`, `[F4]`, `F4`],
            [`Reset`, `[ORIGIN]`, `ORIGIN`],
            [`Devices`, `[F2]`, `F2`],
            [`Jog`, `Axis+[HAND JOG]`, `HANDLE JOG`],
          ].map(([l, b, y]) =>
            Q$h(`button`, { key: l, onClick: () => e.press(y) }, Q$h(`span`, {}, l), Q$h(`em`, {}, b)),
          ),
          q.note && Q$h(`p`, { className: `pv-note` }, q.note),
          Q$h(`div`, {
            className: `pv-iso`,
            dangerouslySetInnerHTML: {
              __html: T === 2 ? Q$Kiso(k) : T ? Q$Tiso(k) : Q$Piso(k),
            },
          }),
        ),
      ),
      Q$h(`button`, { className: `pv-back`, onClick: back }, Q$h(`i`, {}), `Back`),
      q.ax &&
        Q$h(
          `div`,
          { className: `pv-ax` },
          Q$h(`span`, {}, `Axis: Z`),
          Q$h(`span`, {}, `Machine: `, Q$h(`b`, {}, Q$Lu(e.machine.z))),
        ),
      Q$h(
        `table`,
        { className: `pv-tb` },
        Q$h(
          `thead`,
          {},
          Q$h(
            `tr`,
            {},
            Q$h(`th`, {}, `Variable`),
            Q$h(`th`, {}, `Value`),
            Q$h(`th`, {}),
            Q$h(`th`, {}, `Ranges`),
          ),
        ),
        Q$h(
          `tbody`,
          {},
          R.slice(top, top + 10).map((g, j) => {
            let r = top + j
            return Q$h(
              `tr`,
              {
                key: g[0],
                'data-vps-field': g[0],
                className: (r === a ? `here` : ``) + (Q$Pbad(g, v) ? ` bad` : ``),
                onClick: () => onRow(r),
              },
              Q$h(`td`, { className: g[4].length > 18 ? `lv` : `` }, g[4]),
              Q$h(
                `td`,
                { className: g[7] === `jz` ? `jz` : `` },
                r === a && e.input ? e.input + `_` : Q$Pval(g, v),
              ),
              Q$h(`td`, {}),
              Q$h(`td`, {}, Q$Prng(g)),
            )
          }),
        ),
      ),
      Q$h(`p`, { className: `pv-help` }, (f[0] === `W` && q.wh) || f[5]),
    )
  }
  var Q$Pvc = `.pg-wrap{position:relative;height:100%}.pg-ov{position:absolute;inset:-.2cqw;display:flex;align-items:center;justify-content:center;background:rgba(40,48,64,.18);z-index:6}
.pg-box{width:86%;height:96%;display:flex;flex-direction:column;background:#eceef1;border:.15cqw solid #2f5fc4;box-shadow:0 .4cqw 1.4cqw rgba(0,0,0,.35)}
.pg-title{position:relative;text-align:center;color:#fff;font-weight:600;font-size:1.9cqw;padding:.45cqw;background:linear-gradient(#6b95e6,#2c5cc2)}.lcd .lcd-grid .pg-title .pg-x{position:absolute;right:.4cqw;top:50%;transform:translateY(-50%);width:auto;background:#fff;color:#2c5cc2;border:.1cqw solid #9fb4dc;padding:0 .5cqw;font-size:1.4cqw;line-height:1.5}
.pg-grid{flex:1;min-height:0;display:grid;grid-template-columns:repeat(4,1fr);grid-template-rows:repeat(4,1fr);gap:.2cqw .6cqw;padding:.5cqw 1.2cqw}
.lcd .lcd-grid .pg-grid button{display:flex;flex-direction:column;align-items:center;justify-content:center;min-height:0;overflow:hidden;background:transparent;border:.2cqw solid transparent;border-radius:0;padding:.1cqw;color:#2b2f36;font-size:1.45cqw;overflow:visible}
.lcd .lcd-grid .pg-grid button.here{border-color:#f08a24}.pg-ic{flex:1;min-height:0;width:100%;display:flex;justify-content:center}.pg-ic svg{height:100%;max-width:100%}.pg-n{white-space:nowrap}
.pg-foot{display:flex;justify-content:space-around;padding:.35cqw;border-top:.12cqw solid #c9ced8;font-size:1.5cqw}.lcd .lcd-grid .pg-foot button{width:auto;background:none;border:0;color:#2b55c8;display:inline-flex;gap:.4cqw;align-items:center}
.pv{display:flex;flex-direction:column;height:100%;min-height:0;background:#f3f4f6;padding:.3cqw .6cqw .2cqw;font-size:1.55cqw;color:#1e2229}
.pv-top{flex:0 0 46%;min-height:0;display:grid;grid-template-columns:1fr 30%;gap:.8cqw;margin:0;border:.12cqw solid #8d95a3;padding:.2cqw .6cqw .5cqw}.pv-top legend{font-size:1.55cqw;padding:0 .3cqw}
.pv-big{min-height:0;display:flex;justify-content:center;align-items:stretch;border:.12cqw solid #b8bec8;background:#f7f8fa}.pv-big svg{height:100%;max-width:100%}
.pv-side{display:flex;flex-direction:column;gap:.35cqw;min-height:0}.lcd .lcd-grid .pv-side button{display:flex;justify-content:space-between;gap:.4cqw;width:100%;background:linear-gradient(#4f78d0,#2a4f9f);color:#fff;border:.1cqw solid #1c3878;border-radius:.15cqw;padding:.25cqw .5cqw;font-size:1.2cqw;white-space:nowrap;overflow:hidden;box-shadow:0 .12cqw 0 #13295a}.lcd .lcd-grid .pv-side button em{font-style:normal}
.pv-iso{flex:1;min-height:0;border:.12cqw solid #9aa1ad;background:#fff;display:flex;justify-content:center}.pv-iso svg{height:100%;max-width:100%}
.lcd .lcd-grid .pv-back{align-self:flex-start;width:auto;display:inline-flex;align-items:center;gap:.8cqw;background:none;border:0;color:#2b55c8;font-size:1.55cqw;padding:.3cqw .2cqw}.pv-back i{display:inline-block;width:2cqw;height:2cqw;border-radius:.3cqw;background:#e9ecf1 linear-gradient(135deg,transparent 0,transparent 0);box-shadow:inset 0 0 0 .1cqw #b9c0cb;position:relative}.pv-back i:after{content:"";position:absolute;left:.55cqw;top:.45cqw;border:.55cqw solid transparent;border-right:.75cqw solid #222;border-left:0}
.pv-tb{width:100%;border-collapse:collapse;table-layout:fixed;font-size:1.5cqw}.pv-tb th{background:linear-gradient(#4f86e6,#2557c2);color:#fff;font-weight:500;padding:.05cqw .3cqw;border-right:.1cqw solid #e5e9f0}.pv-tb th:nth-child(1),.pv-tb th:nth-child(2){width:33%}.pv-tb th:nth-child(3){width:2%}
.pv-tb td{text-align:center;padding:0 .3cqw;border:.1cqw solid #c6cbd3;background:#fbfbfc;font-family:var(--mono);white-space:nowrap;overflow:hidden;cursor:pointer;line-height:1.35}.pv-tb tr:nth-child(even) td{background:#e2e4e8}.pv-tb td:first-child{font-family:inherit}.pv-tb tr.bad td{background:#f37c7c}.pv-tb tr.here td{background:#f5a02c;color:#3a2200}
.pv-help{margin:auto 0 0;padding:.2cqw .3cqw;border-top:.12cqw solid #9fb0d8;color:#1f3fbf;font-size:1.45cqw}`
  function Q$Pg(e, k, v) {
    let q = Q$Pq[k],
      I = Q$Un.inch,
      F = (x) => Q$Vn(x / (I ? 25.4 : 1)),
      T_ = $e.findIndex((t) => t.kind === `Probe`) + 1
    if (!e.homed) throw Error(`Zero return with POWER UP first`)
    if (!T_ || e.modal.tool !== T_)
      throw Error(`Load the probe (T` + T_ + ` M06 in MDI), then jog it to the start position`)
    let R = Q$Prows(k, v)
    for (let f of R) if (Q$Pbad(f, v)) throw Error(f[4] + `: ` + f[5])
    let w = Q$Wi(v.W),
      W = ((g) => ({
        x: e.offsets.work[w].x + g.x,
        y: e.offsets.work[w].y + g.y,
        z: e.offsets.work[w].z + g.z,
      }))(e.offsets.work[105]),
      L = s.stock.twin.sensorLength,
      p = {
        x: e.machine.x - W.x,
        y: e.machine.y - W.y,
        z: e.machine.z - W.z - L,
      },
      n = w + 1,
      S = ` S` + (w < 6 ? n : Q$Wd(v.W)),
      c = I ? 10.16 : 10,
      G = `G65 P`,
      M = (a) => G + `9810` + a,
      g10 = (a) => `G91 G10 ` + (w < 6 ? `L2 P` + n : `L20 P` + (w - 5)) + a,
      sh = (a, b) => (a || b ? [g10((a ? ` X` + F(a) : ``) + (b ? ` Y` + F(b) : ``)), `G90`] : []),
      [sx, sy] = [
        [-1, 1],
        [1, 1],
        [1, -1],
        [-1, -1],
      ][(k === 11 ? v.C : k === 12 ? v.B : k === 8 || k === 9 ? v.D : 1) - 1] || [-1, 1],
      pz = () => (v.PZ ? [g10(` Z` + F(p.z + v.ZS)), `G90`, G + `9811 Z0.` + S] : []),
      zd = () => F(v.PZ ? v.Z : p.z + v.ZS + v.Z),
      o = [
        `(` + (q.nn ? `` : k + 1 + `. `) + (q.t || q.n).toUpperCase() + `)`,
        `( ` + q.h + ` )`,
        `( WORK OFFSET ` + Q$Wk(v.W) + ` )`,
        ...R.slice(1)
          .filter((f) => f[7] !== `jog`)
          .map((f) => `( ` + f[4] + ` ` + Q$Pval(f, v) + ` )`),
        `G00 G90 ` + (I ? `G20` : `G21`) + ` G40 G80 ` + Q$Wk(v.W),
        `G43 H` + String(T_).padStart(2, `0`),
        G + `9832`,
        M(` X` + F(p.x) + ` Y` + F(p.y) + ` Z` + F(p.z)),
      ]
    switch (k) {
      case 0:
        o.push(G + `9814 D` + F(v.D) + S, ...sh(v.X, v.Y))
        break
      case 1:
        o.push(...pz(), G + `9814 D` + F(v.D) + ` Z` + zd() + S, ...sh(v.X, v.Y))
        break
      case 2:
        o.push(G + `9812 X` + F(v.X) + S, G + `9812 Y` + F(v.Y) + S, ...sh(v.H, v.I))
        break
      case 3:
        o.push(
          ...pz(),
          G + `9812 X` + F(v.X) + ` Z` + zd() + S,
          G + `9812 Y` + F(v.Y) + ` Z` + zd() + S,
          ...sh(v.I, v.J),
        )
        break
      case 4:
        o.push(...pz(), G + `9812 X` + F(v.X) + ` Z` + zd() + S, ...sh(v.E, 0))
        break
      case 5:
        o.push(G + `9812 X` + F(v.X) + S, ...sh(v.E, 0))
        break
      case 6:
        o.push(...pz(), G + `9812 Y` + F(v.Y) + ` Z` + zd() + S, ...sh(0, v.E))
        break
      case 7:
        o.push(G + `9812 Y` + F(v.Y) + S, ...sh(0, v.E))
        break
      case 8: {
        let z = F(p.z + v.Z)
        o.push(
          ...sh(p.x, p.y),
          M(` X` + F(sx * c) + ` Y` + F(-sy * v.Y)),
          M(` Z` + z),
          G + `9811 X0.` + S,
          M(` Z` + F(p.z)),
          M(` X` + F(-sx * v.X) + ` Y` + F(sy * c)),
          M(` Z` + z),
          G + `9811 Y0.` + S,
          M(` Z` + F(p.z)),
          M(` X0. Y0.`),
        )
        break
      }
      case 9:
        o.push(
          ...sh(p.x + sx * v.X, p.y + sy * v.Y),
          M(` Z` + F(p.z + v.Z)),
          G + `9811 X0.` + S,
          G + `9811 Y0.` + S,
          M(` Z` + F(p.z)),
        )
        break
      case 10: {
        let t = v.SA
        o.push(g10(` ` + t + F(p[t.toLowerCase()] + v[t])), `G90`, G + `9811 ` + t + `0.` + S)
        break
      }
      case 11: {
        let zt = I ? 5.08 : 5
        o.push(
          g10(` X` + F(p.x) + ` Y` + F(p.y) + ` Z` + F(p.z - zt)),
          `G90`,
          M(` X` + F((-sx * v.X) / 2) + ` Y` + F((-sy * v.Y) / 2)),
          G + `9811 Z0. Q` + (I ? `1.` : `25.4`) + S,
          M(` Z` + F(c)),
          M(` X` + F(sx * c) + ` Y` + F(-sy * v.Y)),
          M(` Z` + F(v.Z)),
          G + `9811 X0.` + S,
          M(` Z` + F(c)),
          M(` X` + F(-sx * v.X) + ` Y` + F(sy * c)),
          M(` Z` + F(v.Z)),
          G + `9811 Y0.` + S,
          M(` Z` + F(c)),
          M(` X0. Y0.`),
        )
        break
      }
      case 12:
        o.push(
          ...sh(p.x, p.y),
          M(` X0. Y` + F(sy * c)),
          M(` X` + F(-sx * v.X * 0.2) + ` Y` + F(sy * c)),
          G + `9843 Y0. D` + F(-sx * v.X * 0.8) + ` V189.` + S,
          M(` X` + F(sx * c) + ` Y` + F(sy * c)),
          M(` X` + F(sx * c) + ` Y` + F(-sy * v.Y * 0.2)),
          G + `9843 X0. D` + F(-sy * v.Y * 0.8) + ` V192.` + S,
          M(` X` + F(sx * c) + ` Y` + F(sy * c)),
        )
        break
    }
    return (o.push(G + `9833`), o)
  }
  var Q$Tpd = null
  var Q$Tkn = (k) =>
    ({
      Drill: 1,
      Reamer: 1,
      Tap: 2,
      'Face Mill': 3,
      'End Mill': 4,
      'Spot Drill': 5,
      'Chamfer Mill': 5,
      'Ball Mill': 6,
      Probe: 7,
    })[k] || 4
  var Q$Thd = {
    1: [`(3. Auto Length, Rotating)`, `( SET TOOL LENGTH, ROTATING )`],
    2: [`(2. Auto Length, Non-rotating)`, `( SET TOOL LENGTH, NON-ROTATING )`],
    3: [`(4. Auto Length and Diameter)`, `( SET TOOL LENGTH AND DIAMETER )`],
  }
  var Q$Tcm = `G00 G17 G40 G49 G80 G90`
  function Q$Tpt() {
    if (!Q$Tpd) {
      let d = Q$Nld(`smm-tp`, null)
      Q$Tpd = Array.from({ length: j.tools }, (_, i) =>
        Array.isArray(d && d[i]) && d[i].length === 5
          ? d[i].map(Number)
          : [$e[i]?.length ?? 0, $e[i]?.diameter ?? 0, 0, 0, 2],
      )
    }
    return Q$Tpd
  }
  function Q$Tok(p) {
    return p[4] === 1
      ? p[0] > 0 && p[1] > 0
      : p[4] === 2
        ? p[0] > 0
        : p[4] === 3
          ? p[0] > 0 && p[1] > 0 && p[2] > 0
          : !1
  }
  function Q$Tf(x) {
    return Q$Vn(x / (Q$Un.inch ? 25.4 : 1))
  }
  function Q$Tln(t) {
    let q = $e[t - 1],
      p = Q$Tpt()[t - 1]
    if (!q || q.kind === `Empty`) return [`( TOOL ` + t + ` IS NOT IN THE TOOL CHANGER )`]
    if (q.kind === `Probe`) return [`( TOOL ` + t + ` IS THE WORK PROBE )`]
    if (!p[4]) return [`( TOOL ` + t + ` PROBE TYPE IS NONE )`]
    if (!Q$Tok(p)) return [`( TOOL ` + t + ` DOES NOT HAVE ALL OF ITS INPUTS )`]
    return [
      `( TOOL = ` + t + ` )`,
      `T` + t + ` M06`,
      `G65 P9995 A0. B` + Q$Tkn(q.kind) + `. C` + p[4] + `. T` + t + `. E` + Q$Tf(p[2]) + ` D` + Q$Tf(p[1]),
    ]
  }
  function Q$Tchk(t) {
    let q = $e[t - 1]
    if (!Number.isInteger(t) || t < 1 || t > j.tools || !q || q.kind === `Empty`)
      throw Error(`T` + t + ` is not in the tool changer`)
    if (q.kind === `Probe`)
      throw Error(`T` + t + ` is the work probe: it cannot be measured on the tool setter`)
    return q
  }
  var Q$Tq = (() => {
    let TN = [`T`, 1, 1, 200, `T`, `Enter the Tool Number to be Probed.`, 1],
      TT = (d) => [
        `T_T`,
        d,
        1,
        7,
        `T_T`,
        `Enter the Tool Type: 1 Drill, 2 Tap, 3 Shell Mill, 4 End Mill, 5 Spot Drill, 6 Ball Nose, 7 Probe.`,
        1,
      ],
      LL = (lo) => [`L`, 5, lo, 17, `L`, `Enter the Approximate Tool Length (gauge line to tip).`, 0],
      DD = (d, lo) => [`D`, d, lo, 3, `D`, `Enter the Approximate Tool Diameter.`, 0],
      NT = `Note: The probing values must be filled in the "OFFSETS" page before running this cycle`
    return [
      { n: `Probe Manual Length`, f: [TN] },
      { n: `Auto Length, Non-rotating`, f: [TN, TT(1), LL(0), DD(0, 0)] },
      { n: `Auto Length, Rotating`, f: [TN, TT(4), LL(0.01), DD(0.5, 1e-4)] },
      {
        n: `Auto Length and Diameter`,
        f: [TN, TT(4), LL(0.01), DD(0.5, 1e-4), [`K`, 0.1, 0.1, 1, `K`, `Enter Edge Measure Height.`, 0]],
      },
      {
        n: `Auto Length, Sequential`,
        note: NT,
        f: [
          [`F`, 1, 1, 200, `F`, `Enter the First Tool Number.`, 1],
          [`E`, 2, 1, 200, `E`, `Enter the Last Tool Number.`, 1],
        ],
      },
      {
        n: `Auto Length, Random`,
        note: NT,
        f: [
          [
            `N`,
            5,
            1,
            12,
            `N`,
            `Enter the Number of Tools to Probe.`,
            1,
            void 0,
            (v) => {
              for (let i = 1; i <= v.N; i++) v[`T` + i] === void 0 && (v[`T` + i] = i)
            },
          ],
        ],
        d: (v) =>
          Array.from({ length: Math.min(12, Math.max(1, (v && v.N) || 5)) }, (_, i) => [
            `T` + (i + 1),
            i + 1,
            1,
            200,
            `T` + (i + 1),
            `Enter Tool Number ` + (i + 1) + ` to be Probed.`,
            1,
          ]),
      },
      {
        n: `Tool Breakage Length, Non-rotating`,
        f: [TN, [`H`, 0.01, 0.01, 1, `H`, `Enter the Tool Wear/Breakage Allowance.`, 0]],
      },
    ]
  })()
  function Q$Trows(k, v) {
    let q = Q$Tq[k]
    return [...q.f, ...(q.d ? q.d(v) : [])]
  }
  function Q$Tg(e, k, v) {
    let q = Q$Tq[k],
      F = Q$Tf,
      h = `(` + (k + 1) + `. ` + q.n + `)`,
      T = v.T
    if (k === 0) {
      Q$Tchk(T)
      return [h, `( SET TOOL LENGTH, MANUAL )`, `( TOOL = ` + T + ` )`, Q$Tcm, `G65 P9995 A1. T` + T + `.`]
    }
    if (k >= 1 && k <= 3) {
      Q$Tchk(T)
      let C = k === 1 ? 2 : k === 2 ? 1 : 3
      return [
        h,
        Q$Thd[C][1],
        `( TOOL = ` + T + ` )`,
        Q$Tcm,
        `T` + T + ` M06`,
        `G65 P9995 A0. B` +
          v.T_T +
          `. C` +
          C +
          `. T` +
          T +
          `. E` +
          (k === 3 ? F(v.K) : `0.`) +
          ` D` +
          F(v.D) +
          ` L` +
          F(v.L),
      ]
    }
    if (k === 4 || k === 5) {
      let L =
        k === 4
          ? v.F > v.E
            ? (() => {
                throw Error(`F (first tool) must not be larger than E (last tool)`)
              })()
            : Array.from({ length: v.E - v.F + 1 }, (_, i) => v.F + i)
          : Array.from({ length: v.N }, (_, i) => v[`T` + (i + 1)] ?? i + 1)
      return [
        h,
        `( SET TOOL LENGTHS FROM THE OFFSETS PAGE )`,
        Q$Tcm,
        ...L.flatMap((t) =>
          $e[t - 1] && Q$Tkn($e[t - 1].kind) === 3
            ? [`( TOOL ` + t + ` IS A SHELL MILL - SKIPPED )`]
            : Q$Tln(t),
        ),
      ]
    }
    let tl = Q$Tchk(T)
    return [
      h,
      `( CHECK TOOL LENGTH FOR BREAKAGE/WEAR )`,
      `( TOOL = ` + T + ` )`,
      Q$Tcm,
      `T` + T + ` M06`,
      `G65 P9995 A2. B` + Q$Tkn(tl.kind) + `. C2. T` + T + `. H` + F(v.H),
    ]
  }
  function Q$Tart() {
    let H = (x, y, s) =>
        `<g transform="translate(${x} ${y}) scale(${s})"><rect x="-2.5" y="0" width="5" height="4" fill="#9aa0a8"/><path d="M-4 4H4L9 20H-9Z" fill="#c3c8cf" stroke="#727882" stroke-width=".6"/><rect x="-12" y="20" width="24" height="8" fill="#a7adb6" stroke="#6b717b" stroke-width=".6"/><path d="M-12 24H12" stroke="#4f555e" stroke-width="1.6"/><rect x="-2" y="21.5" width="4" height="5" fill="#6b717b"/><rect x="-9" y="28" width="18" height="9" fill="#b9bec6" stroke="#6b717b" stroke-width=".6"/><rect x="-8" y="37" width="16" height="8" rx="1.2" fill="#959ba4" stroke="#5f656e" stroke-width=".6"/><rect x="-5.5" y="38" width="2" height="6" fill="#5f656e"/><rect x="3.5" y="38" width="2" height="6" fill="#5f656e"/></g>`,
      hx = (w, l, n, c = `#6d737c`) => {
        let o = ``,
          h = w * 0.9
        for (let y0 = -h; y0 < l; y0 += h) {
          let a = Math.max(0, y0),
            b = Math.min(l, y0 + h),
            x0 = -w / 2 + ((a - y0) / h) * w,
            x1 = -w / 2 + ((b - y0) / h) * w
          o += `<path d="M${x0} ${a}L${x1} ${b}" stroke="${c}" stroke-width=".7" fill="none"/>`
        }
        return o
      },
      D = (x, y, s, l, w) =>
        `<g transform="translate(${x} ${y}) scale(${s})"><rect x="${-w / 2}" y="0" width="${w}" height="${l - w * 0.6}" fill="#9fa5ad" stroke="#5c626b" stroke-width=".5"/>${hx(w, l - w * 0.6, Math.ceil(l / w) + 1)}<path d="M${-w / 2} ${l - w * 0.6}H${w / 2}L0 ${l}Z" fill="#b7bcc3" stroke="#5c626b" stroke-width=".5"/></g>`,
      E = (x, y, s, l, w) =>
        `<g transform="translate(${x} ${y}) scale(${s})"><rect x="${-w / 2}" y="0" width="${w}" height="${l}" fill="#8e949c" stroke="#4f555e" stroke-width=".5"/>${hx(w, l, Math.ceil(l / w) + 2, `#41464e`)}<rect x="${-w / 2}" y="${l - 1.2}" width="${w}" height="1.2" fill="#5d636c"/></g>`,
      Tp = (x, y, s, l, w) => {
        let o = ``
        for (let k = 1; k < l / 1.6; k++)
          o += `<path d="M${-w / 2} ${k * 1.6}H${w / 2}" stroke="#555b63" stroke-width=".45"/>`
        return `<g transform="translate(${x} ${y}) scale(${s})"><rect x="${-w / 2}" y="0" width="${w}" height="${l}" fill="#7c828a" stroke="#454a52" stroke-width=".5"/>${o}</g>`
      },
      Sp = (x, y, s, l, w) =>
        `<g transform="translate(${x} ${y}) scale(${s})"><rect x="${-w / 2}" y="0" width="${w}" height="${l - w * 0.5}" fill="#a7acb4" stroke="#5c626b" stroke-width=".5"/>${hx(w, l - w * 0.5, 3)}<path d="M${-w / 2} ${l - w * 0.5}H${w / 2}L0 ${l}Z" fill="#8d939b" stroke="#5c626b" stroke-width=".5"/></g>`,
      S = (x, y, s, w) => {
        let o = ``
        for (let k = 0; k < 5; k++) {
          let ix = -w / 2 + 2 + (k * (w - 4)) / 4
          o += `<path d="M${ix - 2.4} 12L${ix} 9.6L${ix + 2.4} 12L${ix} 14.4Z" fill="#c7ccd2" stroke="#3a3f46" stroke-width=".4"/>`
        }
        return `<g transform="translate(${x} ${y}) scale(${s})"><path d="M-8 0H8L${w / 2} 7V12H${-w / 2}V7Z" fill="#555b64" stroke="#2f343a" stroke-width=".6"/><rect x="${-w / 2}" y="5" width="${w}" height="7" fill="#4a4f57" stroke="#2f343a" stroke-width=".5"/>${o}</g>`
      },
      O = (x, y, s) =>
        `<g transform="translate(${x} ${y}) scale(${s})"><rect x="-6" y="0" width="12" height="2.6" rx=".6" fill="#26282c"/><rect x="-1.3" y="2.6" width="2.6" height="8" fill="#6f747c"/><rect x="-2.6" y="10" width="15" height="3.6" fill="#3b3f45"/><rect x="11" y="3" width="26" height="22" rx="2" fill="#1d1f23"/><rect x="15" y="7" width="9" height="7" rx="1.2" fill="#5b8fd0" stroke="#9ec0ec" stroke-width=".5"/><path d="M29 8l2-3h2l-2 3zM32 8l2-3h2l-2 3z" fill="#d42230"/><rect x="34" y="8" width="7" height="12" rx="1.5" fill="#2a2d32"/><rect x="13" y="25" width="22" height="5" fill="#4b4f56"/><rect x="8" y="30" width="32" height="4" rx="1" fill="#383c42"/></g>`
    return { H, D, E, Tp, Sp, S, O }
  }
  function Q$Tbig(k) {
    let { H, D, E, Tp, Sp, S, O } = Q$Tart(),
      R = `#d42230`,
      tx = (x, y, t, z = 8, a = `middle`) =>
        `<text x="${x}" y="${y}" font-size="${z}" fill="${R}" font-family="Arial,sans-serif" text-anchor="${a}">${t}</text>`,
      b = ``
    switch (k) {
      case 0:
        b =
          H(46, 6, 0.9) +
          S(46, 46.5, 0.9, 40) +
          O(46, 71, 0.9) +
          `<path d="M66 57.5V70M63 57.5H69M63 70.5H69M66 57.5l-1.2 2.5h2.4zM66 70.5l-1.2-2.5h2.4z" stroke="#222" stroke-width=".5" fill="#222"/>` +
          `<text x="70" y="66" font-size="6.4" font-family="Arial,sans-serif">&gt;.4"/10mm</text>` +
          tx(26, 90, `Tnn`, 9)
        break
      case 1:
        b = H(60, 4, 1.4) + D(60, 67, 1.4, 24, 7) + tx(60, 110, `T`, 9)
        break
      case 2:
        b = H(60, 4, 1.4) + E(60, 67, 1.4, 22, 8) + tx(60, 109, `T`, 9)
        break
      case 3:
        b =
          H(45, 14.5, 0.9) +
          S(45, 55, 0.9, 40) +
          O(70, 62, 0.9) +
          `<path d="M20 62H64M20 68H26M22 54V62M22 76V68" stroke="${R}" stroke-width=".7" fill="none" stroke-dasharray="0"/><path d="M22 62l-1.2-2.5h2.4zM22 68l-1.2 2.5h2.4z" fill="${R}"/>` +
          tx(16, 69, `K`, 9, `end`)
        break
      case 4:
      case 5: {
        let X = k === 4 ? [16, 42, 68, 94] : [14, 36, 58, 80]
        b =
          H(X[0], 4, 0.7) +
          Sp(X[0], 35.5, 0.7, 26, 9) +
          H(X[1], 4, 0.7) +
          E(X[1], 35.5, 0.7, 26, 9) +
          H(X[2], 4, 0.7) +
          D(X[2], 35.5, 0.7, 30, 6) +
          H(X[3], 4, 0.7) +
          Tp(X[3], 35.5, 0.7, 24, 8)
        b +=
          k === 4
            ? `<path d="M${X[0]} 54L8 66" stroke="${R}" stroke-width=".8"/>` + tx(6, 74, `F`, 9)
            : `<text x="91" y="47" font-size="9" fill="${R}">\u00B7\u00B7\u00B7</text><path d="M93 54H110M110 54l-4-2.2v4.4z" stroke="${R}" stroke-width="1" fill="${R}"/>` +
              tx(110, 46, `N`, 9)
        break
      }
      case 6:
        b =
          `<path d="M30 0H90V10H30Z" fill="#7d838b"/>` +
          D(60, 10, 2.3, 30, 9) +
          `<path d="M30 69H42M30 79H42M36 60V69M36 88V79" stroke="${R}" stroke-width=".8"/><path d="M36 69l-1.2-2.5h2.4zM36 79l-1.2 2.5h2.4z" fill="${R}"/>` +
          tx(28, 77, `H`, 9, `end`) +
          `<rect x="44" y="86" width="32" height="7" rx="1.5" fill="#26282c"/><rect x="55" y="93" width="10" height="19" fill="#4a4e55"/>`
        break
    }
    return `<svg viewBox="0 0 120 112" xmlns="http://www.w3.org/2000/svg">` + b + `</svg>`
  }
  function Q$Tiso(k) {
    let { H, D, E, Tp, Sp, S, O } = Q$Tart(),
      b
    if (k === 4 || k === 5)
      b =
        [14, 30, 46, 62].map((x, i) => H(x, 2, 0.4) + [Sp, E, D, Tp][i](x, 20, 0.4, 24, 7)).join(``) +
        O(44, 52, 0.6)
    else {
      let c =
        k === 0 || k === 3 ? S(36, 26, 0.55, 36) : k === 2 ? E(36, 26, 0.55, 24, 8) : D(36, 26, 0.55, 28, 7)
      b = H(36, 2, 0.55) + c + O(36, 50, 0.62)
    }
    return `<svg viewBox="0 0 100 80" xmlns="http://www.w3.org/2000/svg">` + b + `</svg>`
  }
  var Q$Tcss = `.ngc-off .tpo{position:absolute;left:1%;top:31%;width:52%;z-index:5;background:#fbfbfc;border:.12cqw solid #6b4d93;box-shadow:0 .3cqw 1cqw rgba(0,0,0,.35);font-size:1.45cqw}
.ngc-off .tpo-t{background:linear-gradient(#8a6fb5,#5d3f8c);color:#fff;padding:.25cqw .6cqw;font-size:1.6cqw}
.ngc-off .tpo-l{display:flex;flex-direction:column;padding:.6cqw .6cqw .3cqw}.lcd .lcd-grid .ngc-off .tpo-l button{width:100%;text-align:left;background:none;border:.15cqw solid transparent;border-radius:0;padding:.05cqw .4cqw;font-family:var(--mono);font-size:1.4cqw;color:#1b1e24}
.lcd .lcd-grid .ngc-off .tpo-l button.here{border-color:#c4262e;background:#f7d6d8}.lcd .lcd-grid .ngc-off .tpo-x{display:block;margin:.3cqw auto .6cqw;width:auto;background:linear-gradient(#f4f5f7,#d7dbe1);border:.12cqw solid #8d95a3;border-radius:.2cqw;padding:.1cqw 1.4cqw;font-size:1.4cqw;color:#1b1e24}
.ngc-off td.pt-ok{background:#5fcf55!important}.ngc-off td.pt-no{background:#f17b7b!important}.ngc-off .tph{margin-left:.8cqw;color:#1f3fbf;font-size:1.2cqw}
.pv-note{margin:0;font:1.25cqw/1.2 Georgia,serif;color:#111}`
  var Q$Kq = [
    {
      n: `Complete Probe Calibration`,
      ax: 1,
      f: [
        [
          `J`,
          0,
          void 0,
          void 0,
          `JOG_ABOVE_TOOL_SETTER`,
          `Press [Z] + [HANDLE JOG] keys to jog calibration tool above tool probe`,
          0,
          `jz`,
        ],
        [`L`, 5, 1, 15, `LENGTH`, `Enter the Calibration Tool Length.`, 0],
        [`D`, 0.5, 0.1, 3, `DIAMETER`, `Enter the Calibration Tool Diameter.`, 0],
        [`C`, 0, 1, 200, `CALIBRATION_TOOL_NUMBER`, `Enter the Tool Number of the Calibration Tool.`, 1],
        [
          `O`,
          3,
          0,
          3,
          `ORIENTATION`,
          `Enter the Orientation of the Tool Probe Stylus.`,
          1,
          `en`,
          void 0,
          [0, 1, 2, 3],
        ],
        [`P`, 0, 1, 200, `PROBE_TOOL_NUMBER`, `Enter the Tool Number of the Probe.`, 1],
      ],
    },
    {
      n: `Tool Probe Calibration`,
      f: [
        [`L`, 5, 3, 17, `L`, `Enter the Calibration Tool Length.`, 0],
        [`S`, 0.5, 0.1, 3, `S`, `Enter the Calibration Tool Diameter.`, 0],
        [
          `D`,
          -2,
          -2,
          2,
          `D`,
          `Enter the Table Side of the Probe. ( Left = -2, Right = 2 )`,
          1,
          `en`,
          void 0,
          [-2, 1, 2, -1],
        ],
      ],
    },
    {
      n: `Spindle Probe Length Calibration`,
      f: [[`T`, 31, 1, 200, `T`, `Enter the Tool Number of the Probe.`, 1]],
    },
    {
      n: `Spindle Probe Diameter Calibration`,
      f: [[`D`, 1, 0.3, 12, `D`, `Enter the Gage Ring Diameter.`, 0]],
    },
  ]
  function Q$Kg(e, k, v) {
    let q = Q$Kq[k],
      F = Q$Tf,
      h = `(` + (k + 1) + `. ` + q.n + `)`,
      Pr = (t) => {
        let x = $e[t - 1]
        if (!x || x.kind !== `Probe`) throw Error(`T` + t + ` is not the work probe in the tool table`)
        return x
      }
    if (k === 0) {
      if (!(v.C >= 1)) throw Error(`Enter the CALIBRATION_TOOL_NUMBER`)
      if (!(v.P >= 1)) throw Error(`Enter the PROBE_TOOL_NUMBER`)
      Pr(v.P)
      return [
        h,
        `( CALIBRATE THE TOOL SETTER, THEN THE SPINDLE PROBE )`,
        Q$Tcm,
        `G65 P9995 A3. T` + v.C + `. L` + F(v.L) + ` S` + F(v.D) + ` D` + v.O + `.`,
        `T` + v.P + ` M06`,
        `G65 P9801 T` + v.P + `.`,
        `G65 P9802 Q1.`,
        `G53 G00 Z0.`,
      ]
    }
    if (k === 1)
      return [
        h,
        `( CALIBRATE THE TOOL SETTER WITH THE BAR IN THE SPINDLE )`,
        Q$Tcm,
        `G65 P9995 A3. L` + F(v.L) + ` S` + F(v.S) + ` D` + v.D + `.`,
      ]
    if (k === 2) {
      Pr(v.T)
      return [
        h,
        `( CALIBRATE THE SPINDLE PROBE LENGTH ON THE TOOL SETTER )`,
        Q$Tcm,
        `T` + v.T + ` M06`,
        `G65 P9801 T` + v.T + `.`,
        `G53 G00 Z0.`,
      ]
    }
    return [
      h,
      `( CALIBRATE THE STYLUS DIAMETER IN A RING GAUGE )`,
      `( START WITH THE PROBE CENTERED IN THE RING )`,
      Q$Tcm,
      `G65 P9802 D` + F(v.D),
    ]
  }
  function Q$Kpr(x, y, s, c = `#c8ccd2`) {
    return `<g transform="translate(${x} ${y}) scale(${s})"><rect x="-7" y="0" width="14" height="5" fill="#9aa0a8"/><rect x="-8" y="5" width="16" height="22" rx="2" fill="${c}" stroke="#6b717b" stroke-width=".6"/><rect x="-8" y="21" width="16" height="6" rx="2" fill="#b4b9c1" stroke="#6b717b" stroke-width=".5"/><path d="M0 27V52" stroke="#6b717b" stroke-width="1.6"/><circle cx="0" cy="54" r="2.6" fill="#c4262e" stroke="#7a1218" stroke-width=".4"/></g>`
  }
  function Q$Kring(x, y, s, o = 1) {
    let e = (cx, cy, rx, ry, f, k = `#5f646c`) =>
      `<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" fill="${f}" stroke="${k}" stroke-width=".7"/>`
    return (
      `<g transform="translate(${x} ${y}) scale(${s})">` +
      e(0, 9, 44, 15, `#6f747b`) +
      `<rect x="-44" y="0" width="88" height="9" fill="#7a7f86"/>` +
      e(0, 0, 44, 15, `#9ca1a8`) +
      e(0, 0, 30, 10, `#e9ebee`) +
      `<path d="M-30 0A30 10 0 0 1 30 0V5A30 10 0 0 0-30 5Z" fill="#5c6168"/>` +
      (o
        ? `<text x="8" y="-6" font-size="5.2" fill="#34383e" font-family="Arial,sans-serif" transform="rotate(12 8 -6)">\u00D8X.XXX</text>`
        : ``) +
      `</g>`
    )
  }
  function Q$Kdial(x, y) {
    let t = ``
    for (let k = 0; k < 60; k++) {
      let a = (k * Math.PI) / 30,
        r0 = k % 5 ? 20.5 : 19,
        c = Math.cos(a),
        s = Math.sin(a)
      t += `<path d="M${(x + r0 * c).toFixed(1)} ${(y + r0 * s).toFixed(1)}L${(x + 22 * c).toFixed(1)} ${(y + 22 * s).toFixed(1)}" stroke="#555a61" stroke-width=".35"/>`
    }
    return (
      `<circle cx="${x}" cy="${y}" r="24" fill="#c9ccd1" stroke="#6b7078" stroke-width=".8"/><circle cx="${x}" cy="${y}" r="22" fill="#e1e3e6"/>` +
      t +
      `<circle cx="${x}" cy="${y}" r="15" fill="#d3d6da" stroke="#7d828a" stroke-width=".8"/><circle cx="${x}" cy="${y}" r="11.5" fill="#eceef0" stroke="#9aa0a8" stroke-width=".5"/><path d="M${x - 7} ${y + 6}l5-12h3l-5 12zM${x - 1} ${y + 6}l5-12h3l-5 12zM${x - 8} ${y - 1}h14v2h-14z" fill="#7e848c"/><circle cx="${x}" cy="${y + 19}" r="2.4" fill="#fff" stroke="#555" stroke-width=".5"/>`
    )
  }
  function Q$Kbig(k, row) {
    let { H, O } = Q$Tart(),
      R = `#d42230`,
      tx = (x, y, t, z = 8, a = `middle`, w = ``) =>
        `<text x="${x}" y="${y}" font-size="${z}" fill="${R}" font-family="Arial,sans-serif" text-anchor="${a}"${w}>${t}</text>`,
      bar = (x, y, s, l) =>
        `<g transform="translate(${x} ${y}) scale(${s})"><rect x="-4" y="0" width="8" height="${l}" fill="#b9bec6" stroke="#5f656e" stroke-width=".6"/><path d="M-4 1.5H4" stroke="#8e949c" stroke-width=".6"/></g>`,
      b = ``
    if (k === 0)
      b =
        Q$Kdial(30, 44) +
        `<text x="8" y="88" font-size="8" font-weight="700" font-family="Arial,sans-serif" fill="#111">JOG OVER</text><text x="8" y="97" font-size="8" font-weight="700" font-family="Arial,sans-serif" fill="#111">PRE-SETTER</text>` +
        H(80, 0, 0.72) +
        bar(80, 32.4, 0.72, 16) +
        O(80, 60, 0.82) +
        `<path d="M64 44V52M64 68V60M58 52H72M58 60H72M64 52l-1.2-2.5h2.4zM64 60l-1.2 2.5h2.4z" stroke="${R}" stroke-width=".6" fill="${R}"/>` +
        tx(64, 76, `0.25"`, 7) +
        tx(64, 84, `(7mm)`, 7)
    else if (k === 1 && row === `D`) {
      let ots = (x, y, r, n) =>
        `<g transform="translate(${x} ${y}) rotate(${r})"><circle r="13" fill="#7d8188"/><rect x="-9" y="-11" width="18" height="17" rx="2" fill="#1d1f23"/><rect x="-6" y="-9" width="12" height="6" rx="1" fill="#5b8fd0"/><rect x="-1.2" y="6" width="2.4" height="7" fill="#6f747c"/><circle cx="0" cy="15" r="3.2" fill="#26282c"/></g>` +
        tx(x, y + 3, n, 9, `middle`, ` font-weight="700"`)
      b =
        ots(60, 20, 0, `1`) +
        ots(60, 92, 180, `-1`) +
        ots(22, 56, -90, `-2`) +
        ots(98, 56, 90, `2`) +
        `<path d="M14 104V92M14 104H28M14 92l-1.4 2.6h2.8zM28 104l-2.6-1.4v2.8z" stroke="${R}" stroke-width=".7" fill="${R}"/>` +
        tx(18, 95, `Y`, 5.5) +
        tx(23, 110, `X`, 5.5)
    } else if (k === 1)
      b =
        H(54, 2, 1.3) +
        bar(54, 60.5, 1.3, 24) +
        `<path d="M74 30H86M74 92H86M80 30V92M80 30l-1.4 2.8h2.8zM80 92l-1.4-2.8h2.8z" stroke="${R}" stroke-width=".7" fill="${R}"/>` +
        tx(84, 66, `L`, 13, `start`)
    else if (k === 2)
      b =
        `<rect x="34" y="0" width="44" height="30" fill="#9ea3aa"/><rect x="38" y="30" width="36" height="12" rx="4" fill="#c2c6cc" stroke="#7c8188" stroke-width=".6"/><path d="M56 42V96" stroke="#3a3e44" stroke-width="2.2"/><circle cx="56" cy="99" r="3.6" fill="#b3232b" stroke="#5e0f14" stroke-width=".5"/><path d="M72 42L76 52H84" stroke="${R}" stroke-width=".7" fill="none"/>` +
        tx(86, 57, `Tnn`, 12, `start`)
    else
      b =
        Q$Kring(60, 72, 1.05) +
        tx(14, 30, `D`, 12, `start`) +
        `<circle cx="31" cy="24" r="4" fill="none" stroke="${R}" stroke-width=".8"/><path d="M27.5 28.5L34.5 19.5" stroke="${R}" stroke-width=".8"/><path d="M37 24H41L44 34" stroke="${R}" stroke-width=".7" fill="none"/>`
    return `<svg viewBox="0 0 120 112" xmlns="http://www.w3.org/2000/svg">` + b + `</svg>`
  }
  function Q$Kiso(k) {
    let { H, O } = Q$Tart(),
      b
    if (k === 3) b = Q$Kpr(50, 0, 0.9) + Q$Kring(50, 62, 0.6, 0)
    else if (k === 1)
      b =
        H(36, 2, 0.55) +
        `<rect x="33.8" y="26.8" width="4.4" height="12" fill="#b9bec6" stroke="#5f656e" stroke-width=".4"/>` +
        O(36, 46, 0.62)
    else b = (k === 0 ? Q$Kpr(26, 0, 0.62) : Q$Kpr(36, 0, 0.62)) + O(k === 0 ? 56 : 36, 46, 0.62)
    return `<svg viewBox="0 0 100 80" xmlns="http://www.w3.org/2000/svg">` + b + `</svg>`
  }
  function Q$Xtc(n) {
    return n.toLowerCase().replace(/(^|[\s,(/-])([a-z])/g, (m, a, b) => a + b.toUpperCase())
  }
  function Q$Xpath(k) {
    let q = Q$Xg(k)
    if (!q) return k
    return /^c\d/.test(k)
      ? `PROBING/CALIBRATION/` + q.n
      : /^t\d/.test(k)
        ? `PROBING/TOOL SETTING/` + q.n
        : /^p\d/.test(k)
          ? `PROBING/SPINDLE PROBE/` + q.n
          : `VPS/` + Q$Xtc(q.n)
  }
  function Q$Ksz(n) {
    let h = 7
    for (let c of n) h = (h * 31 + c.charCodeAt(0)) % 9973
    return 1800 + h
  }
  function Q$Kpic(k) {
    return /^c\d/.test(k)
      ? Q$Kiso(+k.slice(1))
      : /^t\d/.test(k)
        ? Q$Tiso(+k.slice(1))
        : /^p\d/.test(k)
          ? Q$Piso(+k.slice(1))
          : Q$Xi[k]
            ? `<svg viewBox="0 0 40 30" xmlns="http://www.w3.org/2000/svg">` + Q$Xi[k] + `</svg>`
            : ``
  }
  function Q$Vdir(e) {
    let V = e.vps,
      R = Q$Xls(V),
      rc = (e.vpsRecent || []).filter((k) => Q$Xg(k)),
      a = Math.min(V.r | 0, Math.max(0, R.length - 1)),
      N = 11,
      i = Math.max(0, Math.min(R.length - N, a - 5)),
      x = R[a],
      pv = !V.b && x && !x.d,
      dt = `06/11/24 08:47`,
      rows = []
    for (let j = 0; j < N; j++) {
      let y = R[i + j]
      rows.push(
        y
          ? Q$h(
              `tr`,
              {
                key: y.k,
                className: !V.b && i + j === a ? `sel` : ``,
                onClick: () => {
                  ;((V.b = 0), (V.r = i + j), e.changed())
                },
                onDoubleClick: () => {
                  ;((V.b = 0), (V.r = i + j), e.vpsEnter())
                },
              },
              Q$h(`td`, {}, y.n),
              Q$h(`td`, { className: y.d ? `dir` : `` }, y.d ? `<DIR>` : Q$Ksz(y.n)),
              Q$h(`td`, {}, dt),
              Q$h(`td`, {}, y.d ? `>` : ``),
            )
          : Q$h(
              `tr`,
              { key: `e` + j },
              Q$h(
                `td`,
                { colSpan: 4 },
                j === 0 && !R.length ? (V.q ? `No matches for "` + V.q + `"` : `Empty directory`) : `\xA0`,
              ),
            ),
      )
    }
    return Q$h(
      `div`,
      { className: `vd` },
      Q$h(`style`, {}, Q$Vcss),
      Q$h(
        `div`,
        { className: `vd-top` },
        Q$h(
          `fieldset`,
          { className: `vd-box` + (V.b === 1 ? ` on` : ``) },
          Q$h(`legend`, {}, pv ? `VPS` : `Recently Used`),
          pv
            ? Q$h(`div`, {
                className: `vd-pic`,
                dangerouslySetInnerHTML: { __html: Q$Kpic(x.k) },
              })
            : Q$h(
                `div`,
                { className: `vd-rc` },
                rc.length
                  ? rc.map((k, n) =>
                      Q$h(
                        `button`,
                        {
                          key: k,
                          className: V.b === 1 && (V.rr | 0) === n ? `sel` : ``,
                          onClick: () => {
                            ;((V.b = 1), (V.rr = n), e.changed())
                          },
                          onDoubleClick: () => e.vpsLoad(k),
                        },
                        Q$Xpath(k),
                      ),
                    )
                  : null,
              ),
        ),
        Q$h(
          `div`,
          { className: `vd-side` },
          Q$h(
            `button`,
            { className: pv ? `off` : ``, onClick: () => e.press(`F4`) },
            Q$h(`span`, {}, `To Switch Boxes`),
            Q$h(`em`, {}, `[F4]`),
          ),
          Q$h(
            `button`,
            { onClick: () => e.press(`ENTER`) },
            Q$h(`span`, {}, `Load`),
            Q$h(`em`, {}, `[ENTER]`),
          ),
        ),
      ),
      Q$h(
        `div`,
        { className: `vd-nav` },
        V.p
          ? Q$h(`button`, { onClick: () => e.vpsBack() }, Q$h(`i`, { className: `l` }), `Back`)
          : Q$h(`span`, { className: `vd-sp` }),
        Q$h(`button`, { onClick: () => e.vpsEnter() }, `Forward`, Q$h(`i`, { className: `r` })),
        Q$h(`span`, { className: `vd-q` }, `Search (TEXT) [F1], or [F1] to clear.`),
        Q$h(`span`, { className: `vd-in` }, V.q || ``),
      ),
      Q$h(`div`, { className: `vd-cd` }, `Current Directory: ` + (V.p ? V.p + `/` : ``)),
      Q$h(
        `div`,
        { className: `vd-list` + (V.b ? `` : ` on`) },
        Q$h(
          `table`,
          {},
          Q$h(
            `thead`,
            {},
            Q$h(
              `tr`,
              {},
              Q$h(`th`, {}, `File Name`),
              Q$h(`th`, {}, `Size`),
              Q$h(`th`, {}, `Last Modified`),
              Q$h(`th`, {}),
            ),
          ),
          Q$h(`tbody`, {}, rows),
        ),
      ),
    )
  }
  var Q$Vcss = `.vd{display:flex;flex-direction:column;height:100%;min-height:0;background:#f3f4f6;padding:.3cqw .6cqw .3cqw;font-size:1.4cqw;color:#1e2229;gap:.25cqw}
.vd-top{flex:0 0 40%;min-height:0;display:grid;grid-template-columns:1fr 26%;gap:.8cqw}.vd-box{margin:0;min-height:0;border:.12cqw solid #8d95a3;padding:.1cqw .4cqw .3cqw;background:#fff}.vd-box.on{border-color:#1f6fd1;box-shadow:0 0 0 .1cqw #1f6fd1}.vd-box legend{font-size:1.4cqw;padding:0 .3cqw}
.vd-pic{height:100%;display:flex;justify-content:center;align-items:center;background:#fff}.vd-pic svg{height:100%;max-width:100%}
.vd-rc{display:flex;flex-direction:column;overflow:hidden}.lcd .lcd-grid .vd-rc button{width:100%;text-align:left;background:none;border:0;border-radius:0;padding:0 .3cqw;font-size:1.3cqw;line-height:1.35;color:#1e2229;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.lcd .lcd-grid .vd-rc button.sel{background:#f5a623}
.vd-side{display:flex;flex-direction:column;gap:.35cqw}.lcd .lcd-grid .vd-side button{display:flex;justify-content:space-between;width:100%;background:linear-gradient(#5d8ee0,#2f63c4);color:#fff;border:.12cqw solid #23498f;border-radius:.2cqw;padding:.2cqw .5cqw;font-size:1.3cqw}.lcd .lcd-grid .vd-side button.off{background:linear-gradient(#c9d3e4,#aab8d0);color:#eef2f8;border-color:#9aa8c0}.vd-side em{font-style:normal}
.vd-nav{display:flex;align-items:center;gap:.8cqw;color:#2b55c8;font-size:1.35cqw}.lcd .lcd-grid .vd-nav button{width:auto;display:inline-flex;align-items:center;gap:.5cqw;background:none;border:0;padding:0;color:#2b55c8;font-size:1.35cqw}
.vd-nav i{display:inline-block;width:1.9cqw;height:1.9cqw;position:relative;background:linear-gradient(#e9ebee,#c8ccd2);border:.1cqw solid #8d95a3;border-radius:.15cqw}.vd-nav i:after{content:"";position:absolute;inset:22% 28%;background:#111;clip-path:polygon(100% 0,0 50%,100% 100%)}.vd-nav i.r:after{clip-path:polygon(0 0,100% 50%,0 100%)}
.vd-sp{width:5.5cqw}.vd-q{margin-left:auto}.vd-in{display:inline-block;min-width:11cqw;height:1.9cqw;border:.12cqw solid #8d95a3;background:#fff;color:#111;padding:0 .3cqw}
.vd-cd{font-weight:700;color:#111;font-size:1.35cqw}.vd-list{flex:1;min-height:0;overflow:hidden;border:.12cqw solid #8d95a3;background:#fff}.vd-list.on{border-color:#1f6fd1}
.vd-list table{width:100%;border-collapse:collapse;table-layout:fixed;font-size:1.3cqw}.vd-list th{background:#dfe4ec;font-weight:400;border:.1cqw solid #b6bfcc;padding:0 .3cqw}.vd-list th:nth-child(2){width:11%}.vd-list th:nth-child(3){width:22%}.vd-list th:nth-child(4){width:4%}
.vd-list td{padding:0 .3cqw;line-height:1.45;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;border-right:.1cqw solid #d5dae2}.vd-list td:nth-child(2){text-align:right}.vd-list tr:nth-child(even) td{background:#eef0f3}.vd-list td.dir{background:#3d6fc8!important;color:#fff;text-align:center}.vd-list tr.sel td{background:#f5a623}.vd-list tr.sel td.dir{background:#3d6fc8!important}
.pv-tb td.lv{font-size:1.2cqw;letter-spacing:-.03em}.pv-tb td.jz{font-family:Arial,sans-serif;font-size:1.25cqw;overflow:visible}
.pv-ax{align-self:flex-end;margin-top:-2.3cqw;display:flex;gap:.6cqw;border:.12cqw solid #8d95a3;background:#fff;padding:.05cqw .5cqw;font-size:1.35cqw}.pv-ax b{background:#f3e43a;font-weight:400;padding:0 .2cqw}`
  var Q$h = (t, p, ...c) => {
    c = c.flat(9).filter((x) => x !== void 0 && x !== null && x !== !1 && x !== ``)
    return c.length > 1
      ? (0, P.jsxs)(t, { ...(p || {}), children: c })
      : (0, P.jsx)(t, { ...(p || {}), children: c[0] })
  }
  var Q$Nk = (k) => Q$h(`kbd`, { className: `ngc-k` }, k)
  function Q$Nld(k, d) {
    try {
      let v = JSON.parse(localStorage.getItem(k))
      return v ?? d
    } catch {
      return d
    }
  }
  var Q$Xw = [
    `W`,
    54,
    void 0,
    void 0,
    `WORK_OFFSET`,
    `Enter the Work Offset Number (54= G54, 154.01= G154 P1).`,
  ]
  var Q$Xc = [
    [`T`, 1, 1, 30, `T`, `Enter the tool number.`, 1],
    [`S`, 5e3, 100, j.maxRpm, `S`, `Enter the spindle speed in RPM.`, 1],
    [`F`, 40, 0.1, 800, `F`, `Enter the cutting feed rate.`],
  ]
  var Q$Xm = [`M`, 1, 0, 1, `M8`, `Coolant: 1 = YES, 0 = NO.`, 1]
  var Q$Xt = {
    face: {
      n: `FACE MILLING`,
      f: [
        Q$Xw,
        ...Q$Xc,
        Q$Xm,
        [`X`, 0, -16, 16, `X`, `Enter the X center of the face.`],
        [`Y`, 0, -12, 12, `Y`, `Enter the Y center of the face.`],
        [`I`, 6.3, 0.1, 16, `I`, `Enter the length of the face in X.`],
        [`J`, 4, 0.1, 12, `J`, `Enter the width of the face in Y.`],
        [`Z`, 0, -10, 2, `Z`, `Enter the Z of the finished face.`],
        [`D`, 0.02, 0.001, 1, `DEPTH`, `Enter the total stock to remove above Z.`],
        [`C`, 0.02, 0.001, 0.5, `DOC`, `Enter the depth of cut for each pass.`],
        [`P`, 70, 5, 95, `STEPOVER`, `Enter the stepover as a percent of the tool diameter.`, 1],
      ],
      g: (e, v, Q) => {
        let x0 = -(v.I / 2 + Q.r + Q.c),
          ys = []
        for (let y = -v.J / 2 + Q.r * 0.3; ; y += (Q.d * v.P) / 100) {
          if (y >= v.J / 2 - Q.r * 0.3) {
            ys.push(v.J / 2 - Q.r * 0.3)
            break
          }
          ys.push(y)
        }
        let o = [`G00 X` + Q.F(v.X + x0) + ` Y` + Q.F(v.Y + ys[0])],
          z = v.Z + v.D
        for (; z > v.Z + 1e-9;) {
          z = Math.max(v.Z, z - v.C)
          o.push(
            `G00 Z` + Q.F(v.Z + v.D + 25),
            `G00 X` + Q.F(v.X + x0) + ` Y` + Q.F(v.Y + ys[0]),
            `G00 Z` + Q.F(z + Q.c),
            `G01 Z` + Q.F(z) + ` F` + Q.F(v.F / 2),
          )
          ys.forEach((y, k) => {
            k && o.push(`G01 Y` + Q.F(v.Y + y))
            o.push(`G01 X` + Q.F(v.X + (k % 2 ? x0 : -x0)) + (k ? `` : ` F` + Q.F(v.F)))
          })
        }
        return o
      },
    },
    rpkt: {
      n: `RECTANGULAR POCKET`,
      f: [
        Q$Xw,
        ...Q$Xc,
        [`E`, 10, 0.1, 400, `E`, `Enter the plunge feed rate.`],
        Q$Xm,
        [`X`, 0, -16, 16, `X`, `Enter the X center of the pocket.`],
        [`Y`, 0, -12, 12, `Y`, `Enter the Y center of the pocket.`],
        [`I`, 2, 0.05, 16, `I`, `Enter the pocket length in X.`],
        [`J`, 1.5, 0.05, 12, `J`, `Enter the pocket width in Y.`],
        [`Z`, 0, -10, 2, `Z`, `Enter the Z of the top of the pocket.`],
        [`D`, 0.25, 0.005, 4, `DEPTH`, `Enter the pocket depth below Z.`],
        [`C`, 0.1, 0.005, 2, `DOC`, `Enter the depth of cut for each pass.`],
        [`P`, 50, 5, 90, `STEPOVER`, `Enter the stepover as a percent of the tool diameter.`, 1],
      ],
      g: (e, v, Q) => {
        let ax = v.I / 2 - Q.r,
          by = v.J / 2 - Q.r,
          so = (Q.d * v.P) / 100,
          o = [`G00 X` + Q.F(v.X) + ` Y` + Q.F(v.Y)]
        if (ax < 0 || by < 0) throw Error(`The pocket is smaller than the tool`)
        for (let z = v.Z; z > v.Z - v.D + 1e-9;) {
          z = Math.max(v.Z - v.D, z - v.C)
          o.push(
            `G00 X` + Q.F(v.X) + ` Y` + Q.F(v.Y),
            `G00 Z` + Q.F(v.Z + Q.c),
            `G01 Z` + Q.F(z) + ` F` + Q.F(v.E),
          )
          let f = ` F` + Q.F(v.F)
          for (let k = 1; ; k++) {
            let a = Math.min(ax, k * so),
              b = Math.min(by, k * so)
            o.push(
              `G01 X` + Q.F(v.X - a) + ` Y` + Q.F(v.Y - b) + f,
              `G01 X` + Q.F(v.X + a),
              `G01 Y` + Q.F(v.Y + b),
              `G01 X` + Q.F(v.X - a),
              `G01 Y` + Q.F(v.Y - b),
            )
            f = ``
            if (a >= ax && b >= by) break
          }
          o.push(`G00 Z` + Q.F(v.Z + Q.c))
        }
        return o
      },
    },
    cpkt: {
      n: `CIRCULAR POCKET`,
      f: [
        Q$Xw,
        ...Q$Xc,
        [`E`, 10, 0.1, 400, `E`, `Enter the plunge feed rate.`],
        Q$Xm,
        [`X`, 0, -16, 16, `X`, `Enter the X center of the pocket.`],
        [`Y`, 0, -12, 12, `Y`, `Enter the Y center of the pocket.`],
        [`B`, 1.5, 0.1, 12, `DIAMETER`, `Enter the pocket diameter.`],
        [`Z`, 0, -10, 2, `Z`, `Enter the Z of the top of the pocket.`],
        [`D`, 0.25, 0.005, 4, `DEPTH`, `Enter the pocket depth below Z.`],
        [`C`, 0.1, 0.005, 2, `DOC`, `Enter the depth of cut for each pass.`],
        [`P`, 50, 5, 90, `STEPOVER`, `Enter the stepover as a percent of the tool diameter.`, 1],
      ],
      g: (e, v, Q) => {
        let rf = v.B / 2 - Q.r,
          so = (Q.d * v.P) / 100,
          o = [`G00 X` + Q.F(v.X) + ` Y` + Q.F(v.Y)]
        if (rf <= 0) throw Error(`The pocket is smaller than the tool`)
        for (let z = v.Z; z > v.Z - v.D + 1e-9;) {
          z = Math.max(v.Z - v.D, z - v.C)
          o.push(
            `G00 X` + Q.F(v.X) + ` Y` + Q.F(v.Y),
            `G00 Z` + Q.F(v.Z + Q.c),
            `G01 Z` + Q.F(z) + ` F` + Q.F(v.E),
          )
          for (let r = Math.min(so, rf), f = ` F` + Q.F(v.F); ; r = Math.min(rf, r + so)) {
            o.push(
              `G01 X` + Q.F(v.X + r) + ` Y` + Q.F(v.Y) + f,
              `G03 X` + Q.F(v.X - r) + ` Y` + Q.F(v.Y) + ` I` + Q.F(-r) + ` J0.`,
              `G03 X` + Q.F(v.X + r) + ` Y` + Q.F(v.Y) + ` I` + Q.F(r) + ` J0.`,
            )
            f = ``
            if (r >= rf) break
          }
          o.push(`G01 X` + Q.F(v.X) + ` Y` + Q.F(v.Y), `G00 Z` + Q.F(v.Z + Q.c))
        }
        return o
      },
    },
    bolt: {
      n: `BOLT PATTERN`,
      f: [
        Q$Xw,
        [`T`, 13, 1, 30, `T`, `Enter the tool number.`, 1],
        [`S`, 3e3, 100, j.maxRpm, `S`, `Enter the spindle speed in RPM.`, 1],
        [`F`, 12, 0.1, 400, `F`, `Enter the drilling feed rate.`],
        Q$Xm,
        [
          `G`,
          83,
          73,
          83,
          `CYCLE`,
          `Enter the canned cycle: 81 drill, 82 spot drill, 83 peck drill, 73 high-speed peck.`,
          1,
        ],
        [`X`, 0, -16, 16, `X`, `Enter the X center of the bolt circle.`],
        [`Y`, 0, -12, 12, `Y`, `Enter the Y center of the bolt circle.`],
        [`B`, 2, 0.1, 14, `DIAMETER`, `Enter the bolt circle diameter.`],
        [`N`, 6, 1, 72, `HOLES`, `Enter the number of holes.`, 1],
        [`A`, 0, -360, 360, `ANGLE`, `Enter the angle of the first hole in degrees.`, 1],
        [`Z`, -0.5, -6, 0, `Z`, `Enter the Z depth of the holes.`],
        [`R`, 0.1, -5, 2, `R`, `Enter the R plane (rapid to this Z before drilling).`],
        [`Q`, 0.1, 0.005, 2, `Q`, `Enter the peck depth (G73 and G83).`],
      ],
      g: (e, v, Q) => {
        if (![73, 81, 82, 83].includes(v.G)) throw Error(`CYCLE must be 73, 81, 82 or 83`)
        if (!(v.R > v.Z)) throw Error(`R must be above Z`)
        let o = []
        for (let k = 0; k < v.N; k++) {
          let a = ((v.A + (360 * k) / v.N) * Math.PI) / 180,
            x = Q.F(v.X + (v.B / 2) * Math.cos(a)),
            y = Q.F(v.Y + (v.B / 2) * Math.sin(a))
          o.push(
            ...(k
              ? [`X` + x + ` Y` + y]
              : [
                  `G00 X` + x + ` Y` + y,
                  `G99 G` +
                    v.G +
                    ` X` +
                    x +
                    ` Y` +
                    y +
                    ` Z` +
                    Q.F(v.Z) +
                    ` R` +
                    Q.F(v.R) +
                    (v.G === 73 || v.G === 83 ? ` Q` + Q.F(v.Q) : ``) +
                    (v.G === 82 ? ` P0.2` : ``) +
                    ` F` +
                    Q.F(v.F),
                ]),
          )
        }
        return (o.push(`G80`), o)
      },
    },
    line: {
      n: `STRAIGHT MILLING`,
      f: [
        Q$Xw,
        ...Q$Xc,
        [`E`, 10, 0.1, 400, `E`, `Enter the plunge feed rate.`],
        Q$Xm,
        [`X`, -2, -16, 16, `X`, `Enter the X start point.`],
        [`Y`, 0, -12, 12, `Y`, `Enter the Y start point.`],
        [`I`, 2, -16, 16, `I`, `Enter the X end point.`],
        [`J`, 0, -12, 12, `J`, `Enter the Y end point.`],
        [`Z`, 0, -10, 2, `Z`, `Enter the Z of the top of the cut.`],
        [`D`, 0.1, 0.005, 4, `DEPTH`, `Enter the depth of the cut below Z.`],
        [`C`, 0.05, 0.005, 2, `DOC`, `Enter the depth of cut for each pass.`],
      ],
      g: (e, v, Q) => {
        let o = [`G00 X` + Q.F(v.X) + ` Y` + Q.F(v.Y), `G00 Z` + Q.F(v.Z + Q.c)],
          k = 0
        for (let z = v.Z; z > v.Z - v.D + 1e-9; k++) {
          z = Math.max(v.Z - v.D, z - v.C)
          let s = k % 2 ? [v.I, v.J] : [v.X, v.Y],
            t = k % 2 ? [v.X, v.Y] : [v.I, v.J]
          o.push(`G01 Z` + Q.F(z) + ` F` + Q.F(v.E), `G01 X` + Q.F(t[0]) + ` Y` + Q.F(t[1]) + ` F` + Q.F(v.F))
        }
        return o
      },
    },
    tool: {
      n: `TOOL PROBING`,
      np: 1,
      f: [
        [`T`, 1, 1, 30, `T`, `Enter the tool number to measure on the tool setter.`, 1],
        [`A`, 1, 1, 2, `MEASURE`, `1 = Length, 2 = Length and diameter.`, 1],
      ],
      g: (e, v) => {
        let q = $e[v.T - 1]
        if (!q || q.kind === `Empty` || q.kind === `Probe`)
          throw Error(`T` + v.T + ` is not a cutting tool in the tool table`)
        return [`G65 P9023 A` + (v.A === 2 ? 13 : 12) + `. T` + v.T + `.`, `G53 G00 Z0.`]
      },
    },
  }
  var Q$Xi = {
    face: `<rect x="4" y="9" width="32" height="15" fill="#c9d0da" stroke="#5a6676" stroke-width=".8"/><path d="M3 7h34M37 7l-3 2.5M3 10.5h34" stroke="#1a62c4" stroke-width="1.2" fill="none"/><rect x="17" y="1" width="6" height="5" fill="#8b96a6"/>`,
    rpkt: `<rect x="4" y="4" width="32" height="22" fill="#c9d0da" stroke="#5a6676" stroke-width=".8"/><rect x="11" y="9" width="18" height="12" fill="#fff" stroke="#5a6676" stroke-width=".8"/><path d="M20 15h4v-3h-8v6h12" stroke="#1a62c4" stroke-width="1.1" fill="none"/>`,
    cpkt: `<rect x="4" y="4" width="32" height="22" fill="#c9d0da" stroke="#5a6676" stroke-width=".8"/><circle cx="20" cy="15" r="8" fill="#fff" stroke="#5a6676" stroke-width=".8"/><circle cx="20" cy="15" r="4.5" fill="none" stroke="#1a62c4" stroke-width="1.1"/>`,
    bolt:
      `<rect x="4" y="4" width="32" height="22" fill="#c9d0da" stroke="#5a6676" stroke-width=".8"/><circle cx="20" cy="15" r="7.5" fill="none" stroke="#1a62c4" stroke-width=".7" stroke-dasharray="1.5 1"/>` +
      [0, 1, 2, 3, 4, 5]
        .map(
          (k) =>
            `<circle cx="${(20 + 7.5 * Math.cos((k * Math.PI) / 3)).toFixed(2)}" cy="${(15 + 7.5 * Math.sin((k * Math.PI) / 3)).toFixed(2)}" r="1.6" fill="#fff" stroke="#3a4656" stroke-width=".7"/>`,
        )
        .join(``),
    line: `<rect x="4" y="4" width="32" height="22" fill="#c9d0da" stroke="#5a6676" stroke-width=".8"/><path d="M9 20 31 10" stroke="#fff" stroke-width="3.4" stroke-linecap="round"/><path d="M9 20 31 10" stroke="#1a62c4" stroke-width="1" stroke-dasharray="2 1.2"/>`,
    tool: `<rect x="13" y="20" width="14" height="7" fill="#8b96a6" stroke="#5a6676" stroke-width=".8"/><rect x="16" y="15" width="8" height="5" fill="#c9d0da" stroke="#5a6676" stroke-width=".8"/><rect x="17.5" y="2" width="5" height="11" fill="#3a6fb8"/><path d="M20 13v2" stroke="#d4202a" stroke-width="1.4"/>`,
  }
  function Q$Xg(k, v) {
    if (/^c\d+$/.test(k || ``)) {
      let i = +k.slice(1),
        q = Q$Kq[i]
      return q && { n: q.n, ci: i, f: q.f }
    }
    if (/^t\d+$/.test(k || ``)) {
      let i = +k.slice(1),
        q = Q$Tq[i]
      return q && { n: q.n, ti: i, f: Q$Trows(i, v) }
    }
    if (/^p\d+$/.test(k || ``)) {
      let i = +k.slice(1),
        q = Q$Pq[i]
      return q && { n: q.t || q.n, i, f: q && Q$Prows(i, v), x: q.x }
    }
    return k === `tool` ? void 0 : Q$Xt[k]
  }
  function Q$Xls(V) {
    let p = V.p,
      L =
        p === ``
          ? [`PROBING`, `VPS`, `CUSTOM`].map((n) => ({ n, d: 1, k: n }))
          : p === `PROBING`
            ? [
                { n: `CALIBRATION`, d: 1, k: `PROBING/CALIBRATION` },
                { n: `SPINDLE PROBE`, d: 1, k: `PROBING/SPINDLE PROBE` },
                { n: `TOOL SETTING`, d: 1, k: `PROBING/TOOL SETTING` },
              ]
            : p === `PROBING/CALIBRATION`
              ? Q$Kq.map((q, i) => ({ n: q.n, k: `c` + i }))
              : p === `PROBING/TOOL SETTING`
                ? Q$Tq.map((q, i) => ({ n: q.n, k: `t` + i }))
                : p === `PROBING/SPINDLE PROBE`
                  ? Q$Pq.map((q, i) => ({ n: q.t || q.n, k: `p` + i }))
                  : p === `VPS`
                    ? [`bolt`, `cpkt`, `face`, `rpkt`, `line`].map((k) => ({
                        n: Q$Xtc(Q$Xt[k].n),
                        k,
                      }))
                    : [],
      q = (V.q || ``).toLowerCase()
    return q ? L.filter((x) => x.n.toLowerCase().includes(q)) : L
  }
  function Q$Xdef(f) {
    return f[0] === `W`
      ? 54
      : f[7] === `ax`
        ? ``
        : f[7] === `jog` || f[7] === `jz`
          ? void 0
          : f[6]
            ? f[1]
            : f[1] * 25.4
  }
  function Q$Nvt({ s: e }) {
    let V = e.vps,
      q = Q$Xg(V.t, V.v)
    if (q.i !== void 0 || q.ti !== void 0 || q.ci !== void 0)
      return Q$h(
        `div`,
        { className: `pv-wrap`, style: { height: `100%`, position: `relative` } },
        Q$h(`style`, {}, Q$Pvc + Q$Tcss + Q$Vcss),
        Q$h(Q$Pvt, {
          e,
          T: q.ci !== void 0 ? 2 : q.ti !== void 0,
          k: q.ci ?? q.ti ?? q.i,
          R: q.f,
          v: V.v,
          a: Math.min(V.tr | 0, q.f.length - 1),
          onRow: (r) => {
            ;((V.tr = r), (e.input = ``), e.changed())
          },
          back: () => e.vpsBack(),
        }),
        V.out != null &&
          Q$h(
            `div`,
            { className: `ngc-pop` },
            Q$h(`h4`, {}, `Generate Gcode`),
            [`Output to Clipboard`, `Output to MDI`, `Save new program`].map((n, i) =>
              Q$h(
                `button`,
                {
                  key: n,
                  className: V.out === i ? `sel` : ``,
                  onClick: () => e.vpsOut(i),
                },
                n,
              ),
            ),
            Q$h(`small`, {}, Q$Nk(`ENTER`), ` Select   `, Q$Nk(`CANCEL`), ` Close`),
          ),
      )
    let R = q.f,
      a = Math.min(V.tr | 0, R.length - 1),
      I = Q$Un.inch,
      fv = (f, x) =>
        x === void 0
          ? ``
          : f[0] === `W`
            ? x > 15400
              ? (154 + (x - 15400) / 100).toFixed(2)
              : String(x)
            : f[6]
              ? String(x)
              : Q$Vn(x / (I ? 25.4 : 1)),
      rg = (f) =>
        f[0] === `W`
          ? `[54 - 59], [154.01 - 154.99]`
          : f[6]
            ? `[` + f[2] + ` - ` + f[3] + `]`
            : `[` + Q$Vn(I ? f[2] : f[2] * 25.4) + ` - ` + Q$Vn(I ? f[3] : f[3] * 25.4) + `]`,
      top = Math.max(0, Math.min(R.length - 9, a - 4)),
      ic = q.i !== void 0 ? Q$Pi[q.i] : Q$Xi[V.t]
    return Q$h(
      `div`,
      { className: `pa ngc-vt` },
      Q$h(`style`, {}, Q$Pc),
      Q$h(`div`, { className: `pa-title` }, Q$h(`b`, {}, q.n), Q$h(`span`, {}, `/` + V.p)),
      Q$h(
        `div`,
        { className: `pa-body` },
        Q$h(
          `div`,
          { className: `pa-left` },
          Q$h(
            `table`,
            { className: `pa-vars` },
            Q$h(
              `thead`,
              {},
              Q$h(`tr`, {}, Q$h(`th`, {}, `Variable`), Q$h(`th`, {}, `Value`), Q$h(`th`, {}, `Ranges`)),
            ),
            Q$h(
              `tbody`,
              {},
              R.slice(top, top + 9).map((f, j) => {
                let n = top + j,
                  x = V.v[f[0]],
                  ch = Math.abs((x ?? 0) - Q$Xdef(f)) > 1e-6
                return Q$h(
                  `tr`,
                  {
                    key: f[0],
                    'data-vps-field': f[0],
                    className: n === a ? `here` : ``,
                    onClick: () => {
                      ;((V.tr = n), e.changed())
                    },
                  },
                  Q$h(`td`, {}, (ch ? `*` : ``) + f[4]),
                  Q$h(`td`, {}, fv(f, x)),
                  Q$h(`td`, {}, rg(f)),
                )
              }),
            ),
          ),
          Q$h(`p`, { className: `pa-help` }, R[a]?.[5] || ``),
        ),
        Q$h(
          `div`,
          { className: `pa-side` },
          Q$h(
            `button`,
            { onClick: () => e.press(`CYCLE START`) },
            Q$h(`span`, {}, `Run in MDI`),
            Q$h(`em`, {}, `[CYCLE START]`),
          ),
          Q$h(
            `button`,
            { onClick: () => e.press(`F4`) },
            Q$h(`span`, {}, `Generate Gcode`),
            Q$h(`em`, {}, `[F4]`),
          ),
          Q$h(
            `button`,
            { onClick: () => e.press(`ORIGIN`) },
            Q$h(`span`, {}, `Clear`),
            Q$h(`em`, {}, `[ORIGIN]`),
          ),
          Q$h(
            `div`,
            { className: `pa-pic` },
            Q$h(`svg`, {
              viewBox: `0 0 40 30`,
              className: `pa-big`,
              dangerouslySetInnerHTML: { __html: ic },
            }),
          ),
          Q$h(
            `button`,
            { className: `back`, onClick: () => e.vpsBack() },
            Q$h(`span`, {}, `\u25C0 Back`),
            Q$h(`em`, {}, `[LEFT]`),
          ),
        ),
      ),
      V.out != null &&
        Q$h(
          `div`,
          { className: `ngc-pop` },
          Q$h(`h4`, {}, `Generate Gcode`),
          [`Output to Clipboard`, `Output to MDI`, `Save new program`].map((n, i) =>
            Q$h(
              `button`,
              {
                key: n,
                className: V.out === i ? `sel` : ``,
                onClick: () => e.vpsOut(i),
              },
              n,
            ),
          ),
          Q$h(`small`, {}, Q$Nk(`ENTER`), ` Select   `, Q$Nk(`CANCEL`), ` Close`),
        ),
    )
  }
  function Q$Xmake(e, k, v) {
    let q = Q$Xg(k, v)
    if (!q) throw Error(`Template not found`)
    if (q.x) throw Error(q.x)
    for(const f of q.f){
      const [name,,min,max,label,,integer,type]=f, x=v[name]
      if(type==='jog' || type==='jz'|| name==='W')continue
      if(type==='ax'){if(!/^[XYZ]$/.test(x)) throw Error('Choose X, Y or Z before generating.');continue}
      const scale=integer ? 1 : 25.4
      if(!Number.isFinite(x)|| (integer&&!Number.isInteger(x)) || x<min*scale-1e-7 || x>max*scale+1e-7 || (type==='en' && !f[9].includes(x))) throw Error('Check '+ label +' and the allowed range.')
    }
    if (q.i !== void 0) return Q$Pg(e, q.i, v)
    if (q.ti !== void 0) return Q$Tg(e, q.ti, v)
    if (q.ci !== void 0) return Q$Kg(e, q.ci, v)
    let I = Q$Un.inch,
      F = (x) => Q$Vn(x / (I ? 25.4 : 1))
    if (q.np) return [`( VPS ` + q.n + ` )`, ...q.g(e, v), `M01 ( END VPS ` + q.n + ` )`]
    let tl = $e[v.T - 1]
    if (!tl || tl.kind === `Empty` || tl.kind === `Probe`)
      throw Error(`T` + v.T + ` is not a cutting tool in the tool table`)
    if (v.S > j.maxRpm) throw Error(`S is above the ` + j.maxRpm + ` RPM spindle limit`)
    if(v.C && v.D) {
      const passes=Math.ceil(v.D / v.C)
      const step=tl.diameter * v.P / 100
      const rows=k==='face' ? 2*Math.ceil(v.J/step) : k==='rpkt' ? 5*Math.ceil(Math.max(v.I,v.J)/(2*step)) : k==='cpkt' ? 3*Math.ceil(v.B/(2*step)) : 0
      if((rows+6)*passes>24000) throw Error('Increase the pass depth or stepover to fit the program limit.')
    }
    let d = tl.diameter,
      Q = { F, d, r: d / 2, c: I ? 2.54 : 2.5 },
      sz = Math.max(v.Z ?? 0, v.R ?? 0) + (I ? 25.4 : 25),
      o = q.g(e, v, Q)
    return [
      `( VPS ` + q.n + ` )`,
      `( TOOL ` + v.T + ` )`,
      `( SPINDLE ` + v.S + ` RPM / FEED ` + F(v.F) + ` )`,
      `T` + v.T + ` M06`,
      `G00 G90 G17 G40 G80 ` + (I ? `G20 ` : `G21 `) + Q$Wk(v.W),
      `S` + v.S + ` M03`,
      o[0],
      `G43 H` + Ve(v.T) + ` Z` + F(sz) + (v.M ? ` M08` : ``),
      ...o.slice(1),
      `G00 Z` + F(sz),
      `M09`,
      `M05`,
      `G53 G00 Z0.`,
      `M01 ( END VPS ` + q.n + ` )`,
    ]
  }
  var Q$Vn = (e) => {
    let t = (+e).toFixed(Q$Un.inch ? 4 : 3).replace(/0+$/, ``)
    return t === `-0.` ? `0.` : t
  }
  return {
    template: Q$Xg,
    list: Q$Xls,
    defaults: Q$Xdef,
    set: Q$Pset,
    generate: Q$Xmake,
    Directory: ({ e }) => Q$Vdir(e),
    Form: Q$Nvt,
    inventory: () =>
      [
        ...Object.keys(Q$Xt).filter((k) => k !== 'tool'),
        ...Q$Pq.map((_, i) => 'p' + i),
        ...Q$Tq.map((_, i) => 't' + i),
        ...Q$Kq.map((_, i) => 'c' + i),
      ].map((k) => ({ key: k, ...Q$Xg(k) })),
  }
}
export function createSession(s) {
  const state = { p: '', r: 0, q: '', b: 0, rr: 0, t: null, tr: 0, v: {}, mem: {}, out: null }
  const core = {
    vps: state,
    vpsRecent: (()=>{try{const keys=JSON.parse(localStorage.getItem('smm-vps-recent'));return Array.isArray(keys)?keys.filter(k=>typeof k==='string').slice(0,10):[]}catch{return []}})(),
    clip: '',
    edTab: 1,
    vpsOpen() {
      if(s.active)return s.inform('Stop the current program first.')
      s.hidePanel=false
      s.vpsOpen = true
      s.setMode('EDIT')
      s.show('program')
      s.close()
      s.changed()
    },
    vpsRun() {
      if(s.active) return s.inform("Stop the current program first.")
      if(!this.vpsMake())return
      this.vpsOut(1)
      if(s.mode==='MDI'){s.close();s.cycle()}
    },
    vpsOut(i) {
      if(s.active) return s.inform("Stop the current program first.")
      const code = this.vpsMake()
      if (!code) return
      state.out = null
      if (i===0){
        this.clip=code.join('\n')
        const unavailable=()=>s.inform('Clipboard access unavailable. Choose Save new program or Output to MDI.')
        if(!globalThis.navigator?.clipboard?.writeText)return unavailable()
        navigator.clipboard.writeText(this.clip).then(()=>s.inform('VPS program copied.'),unavailable)
      } else if (i === 1) {
        s.vpsOpen = false
        s.mdi = code.join('\n')
        s.setMode('MDI')
        s.cursor = 0
        s.inform('VPS code is in MDI. Press CYCLE START to run.')
      } else {
        this.clip = code.join('\n')
        s.addFile({ name: 'VPS-' + Date.now() + '.nc', text: this.clip })
        s.vpsOpen = false
        s.setMode('EDIT')
        s.inform('VPS code saved as a new program.')
      }
      s.changed()
    },
  }
  const facade = new Proxy(core, {
    get(target, k) {
      if (k === 'modal') return s.modal
      if (k === 'offsets')
        return {
          ...s.offsets,
          work: [...s.offsets.work, { x: 0, y: 0, z: 0 }],
        }
      if (k === 'press')
        return (key) => {
          if (!session.handle(key)) s.press(key)
        }
      if (k in target) return typeof target[k] === 'function' ? target[k].bind(facade) : target[k]
      const v = s[k]
      return typeof v === 'function' ? v.bind(s) : v
    },
    set(target, k, v) {
      if (k in target) target[k] = v
      else s[k] = v
      return true
    },
  })
  const ze = (v, a, b) => Math.max(a, Math.min(b, v))
  const Q$Nsv = (key, value) => {
    try {
      localStorage.setItem(key, JSON.stringify(value))
    } catch {}
  }
  function bind() {
    const ref = createReference(s)
    const Q$Xg = ref.template,
      Q$Xls = ref.list,
      Q$Xdef = ref.defaults,
      Q$Pset = ref.set,
      Q$Xmake = ref.generate
    const original = {
      vpsEnter() {
        let V = this.vps
        if (V.b === 1) {
          let rc = (this.vpsRecent || []).filter((k) => Q$Xg(k))
          return rc.length ? this.vpsLoad(rc[V.rr | 0]) : this.inform(`No recently used templates`)
        }
        let x = Q$Xls(V)[V.r | 0]
        if (!x) return this.inform(`Nothing to open`)
        if (x.d) {
          ;((V.p = x.k), (V.r = 0), (V.q = ``), (this.input = ``))
          return this.changed()
        }
        this.vpsLoad(x.k)
      },
      vpsLoad(k) {
        let V = this.vps,
          q = Q$Xg(k)
        if (!q) return
        if (q.x) return this.inform(q.x)
        let m = (V.mem || (V.mem = {}))[k],
          v = {}
        if (m) Object.assign(v, m)
        for (let f of q.f) v[f[0]] === void 0 && (v[f[0]] = Q$Xdef(f))
        ;((V.t = k),
          (V.tr = 0),
          (V.v = v),
          (V.out = null),
          (this.input = ``),
          (this.vpsRecent = [k, ...(this.vpsRecent || []).filter((x) => x !== k)].slice(0, 10)),
          Q$Nsv(`smm-vps-recent`, this.vpsRecent),
          this.changed())
      },
      vpsBack() {
        let V = this.vps
        ;(V.t
          ? ((V.t = null), (V.out = null))
          : V.p &&
            ((V.r = Q$Xls({
              p: V.p.includes(`/`) ? V.p.slice(0, V.p.lastIndexOf(`/`)) : ``,
            }).findIndex((x) => x.k === V.p)),
            V.r < 0 && (V.r = 0),
            (V.p = V.p.includes(`/`) ? V.p.slice(0, V.p.lastIndexOf(`/`)) : ``),
            (V.q = ``)),
          (this.input = ``),
          this.changed())
      },
      vpsSet() {
        let V = this.vps,
          q = Q$Xg(V.t, V.v),
          f = q.f[V.tr | 0],
          m = Q$Pset(f, V.v, this.input)
        if (m) return this.inform(m)
        ;(this.vpsMem(),
          (this.input = ``),
          (V.tr = Math.min((V.tr | 0) + 1, Q$Xg(V.t, V.v).f.length - 1)),
          this.changed())
      },
      vpsMem() {
        let V = this.vps
        ;(V.mem || (V.mem = {}))[V.t] = { ...V.v }
      },
      vpsMake() {
        try {
          const key = this.vps.t,
            values = this.vps.v
          const context = new Proxy(this, {
            get: (target, k) =>
              k === 'modal' && /^p/.test(key) ? { ...s.modal, tool: 31 } : Reflect.get(target, k),
          })
          const code = Q$Xmake(context, key, values)
          if(code.some(line=>/NaN|undefined|Infinity/.test(line)))throw Error("Complete every required field.")
          return /^[ptc]\d+$/.test(key) ? stampVPS(code, key, values, s.inch) : code
        } catch (x) {
          return (this.inform(x.message), null)
        }
      },
      vpsKey(e) {
        let V = this.vps
        if(e==='HANDLE JOG'&&V.t){s.close();s.setMode('JOG');s.inform('Jog to the start point. Press EDIT to return to VPS.');return true}
        if (e === 'F2' && V.t)
          return (this.inform(`Devices: no workholding devices are set up on this machine`), !0)
        if (e === `F2` || e === `F3`) return !0
        if (V.t && Q$Xg(V.t, V.v)) {
          let q = Q$Xg(V.t, V.v),
            N = q.f.length
          if (V.out != null) {
            if (e === `UP` || e === `DOWN`) V.out = (V.out+(e==='UP'?2:1))%3
            else if (e === `ENTER`) return (this.vpsOut(V.out), !0)
            else if (e === `CANCEL` || e === `F4` || e === `LEFT`) V.out = null
            else return !0
            return (this.changed(), !0)
          }
          if (e === `UP` || e === `DOWN`) V.tr = ze((V.tr | 0) + (e === `UP` ? -1 : 1), 0, N - 1)
          else if (e === `HOME` || e === `PAGE UP`) V.tr = 0
          else if (e === `END` || e === `PAGE DOWN`) V.tr = N - 1
          else if (e === `ENTER`) return (this.vpsSet(), !0)
          else if (e === `ORIGIN`) {
            let f = q.f[V.tr | 0]
            ;((V.v[f[0]] = Q$Xdef(f)), this.vpsMem(), this.inform(f[4] + ` reset to its default value`))
          } else if (e === `CYCLE START`) return (this.vpsRun(), !0)
          else if (e === `F4`) {
            if (!this.vpsMake()) return !0
            V.out = 0
          } else if (e === `F1`) return !0
          else if (e === `LEFT` || (e === `CANCEL` && !this.input)) return (this.vpsBack(), !0)
          else return !1
          return (this.changed(), !0)
        }
        let L = Q$Xls(V),
          rc = (this.vpsRecent || []).filter((k) => Q$Xg(k))
        if (e === `F4`) V.b = V.b ? 0 : 1
        else if (e === `F1`) ((V.q = this.input.trim()), (this.input = ``), (V.r = 0))
        else if (e === `UP` || e === `DOWN`) {
          let d = e === `UP` ? -1 : 1
          V.b
            ? (V.rr = ze((V.rr | 0) + d, 0, Math.max(0, rc.length - 1)))
            : (V.r = ze((V.r | 0) + d, 0, Math.max(0, L.length - 1)))
        } else if (e === `HOME` || e === `PAGE UP`) V.b ? (V.rr = 0) : (V.r = 0)
        else if (e === `END` || e === `PAGE DOWN`)
          V.b ? (V.rr = Math.max(0, rc.length - 1)) : (V.r = Math.max(0, L.length - 1))
        else if (e === `ENTER` || e === `RIGHT` || e === `SELECT PROGRAM`) return (this.vpsEnter(), !0)
        else if (e === `LEFT` || (e === `CANCEL` && !this.input && V.p)) return (this.vpsBack(), !0)
        else if (e === `CYCLE START` || e === `F4`) return (this.inform(`Open a template first`), !0)
        else return !1
        return (this.changed(), !0)
      },
    }
    Object.assign(core, original)
    return ref
  }
  const session = {
    state,
    facade,
    refresh: bind,
    handle(key) {
      bind()
      return !!facade.vpsKey(key)
    },
    open() {
      facade.vpsOpen()
    },
    generate() {
      bind()
      return facade.vpsMake()
    },
  }
  bind()
  return session
}
