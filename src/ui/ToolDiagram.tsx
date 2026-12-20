import { useId } from 'react'
import ct40 from '../scene/cad/ct40.json'
import short from '../scene/cad/04-0008.json'
import long from '../scene/cad/04-0009.json'
import {
  bodyDiameter,
  isConical,
  drillSlope,
  fluteLength,
  fmt,
  projection,
  shankDiameter,
  type Tool,
} from '../cnc/machine'
import { holderSections } from '../cnc/stock'

// Project each STEP edge onto the axial plane at quarter-millimetre
// intervals. Cache the silhouettes independently of the selected cutter.
const outlines = new WeakMap<typeof ct40.body, string>()
function outline(mesh: typeof ct40.body) {
  const saved = outlines.get(mesh)
  if (saved) return saved
  const { p, i } = mesh
  const rings = new Map<number, number>()
  let start = Infinity,
    stop = -Infinity
  for (let k = 1; k < p.length; k += 3) {
    const x = -p[k] / 1000
    start = Math.min(start, x)
    stop = Math.max(stop, x)
  }
  const put = (x: number, r: number) => rings.set(x, Math.max(rings.get(x) ?? 0, r))
  for (let j = 0; j < i.length; j++) {
    const a = i[j] * 3,
      b = i[j % 3 === 2 ? j - 2 : j + 1] * 3
    const x = -p[a + 1] / 1000,
      end = -p[b + 1] / 1000
    if (x > end) continue
    const r = Math.hypot(p[a], p[a + 2]) / 1000,
      other = Math.hypot(p[b], p[b + 2]) / 1000
    if (x === start || Number.isInteger(x * 4)) put(x, r)
    if (end === stop || Number.isInteger(end * 4)) put(end, other)
    for (let k = Math.floor(x * 4) + 1; k < end * 4; k++)
      put(k / 4, r + ((other - r) * (k / 4 - x)) / (end - x))
  }
  const values = [...rings].sort((a, b) => a[0] - b[0])
  const path = (sign: number) => values.map(([x, y]) => x + ',' + fmt(sign * y, 2)).join(' ')
  const top = path(-1)
  values.reverse()
  const points = top + ' ' + path(1)
  outlines.set(mesh, points)
  return points
}
function referenceOutline(t: Tool) {
  let x = projection(t)
  const points: [number, number][] =
    t.reference === 16
      ? [
          [101.53, 6.85],
          [x, 6.85],
        ]
      : []
  for (const [height, lower, upper] of t.holderSteps ?? []) {
    points.push([x, lower / 2])
    x -= height
    points.push([x, upper / 2])
  }
  return [...points.map(([x, r]) => [x, -r]), ...points.reverse()].map((p) => p.join(',')).join(' ')
}
const shapes = { ER32: [ct40.nut, ct40.body], ER25: short, ER25L: long }
export function ToolDiagram({ tool: t, id }: { tool: Tool; id: number }) {
  const key = useId()
  const [nut, body] = shapes[t.holder ?? 'ER32']
  const l = t.length,
    nose = projection(t),
    d = t.diameter,
    r = d / 2,
    flute = fluteLength(t, id),
    neck = (t.kind === 'Slot Mill' ? shankDiameter(t) : bodyDiameter(t)) / 2,
    base = l - flute
  const scale = Math.min(1.73, 443 / (l + 101))
  const x = 243 - ((l - 100.4) * scale) / 2
  const flat = t.flatRadius ?? 0,
    tip = isConical(t) ? (r - flat) * drillSlope(t) : 0
  const head =
    t.reference === 1
      ? ['M', base, -r - flute, 'L', l, -r, 'V', r, 'L', base, r + flute, 'Z'].join(' ')
      : 'M' +
        base +
        ' ' +
        -r +
        'H' +
        (l - (t.kind === 'Ball Mill' ? r : tip)) +
        (t.kind === 'Ball Mill'
          ? ' a' + r + ' ' + r + ' 0 0 1 0 ' + d
          : ' L' + l + ' ' + -flat + ' V' + flat + ' L' + (l - tip) + ' ' + r) +
        ' H' +
        base +
        ' Z'
  const envelope = holderSections(t)
    .filter((v) => v.projection)
    .reverse()
  const bounds = envelope
    .map(
      ({ radius, projection }, i) =>
        'H' + (envelope[i - 1]?.projection ?? 0) + ' V' + -radius + ' H' + projection,
    )
    .join(' ')
  return (
    <div className="tool-drawing">
      <svg
        viewBox="0 0 486 162"
        role="img"
        aria-label={
          'T' +
          id +
          ' assembly with ' +
          fmt(l, 2) +
          ' mm gauge length and ' +
          fmt(l - nose, 2) +
          ' mm stickout'
        }
      >
        <defs>
          {['#93b5d5', '#718daa', '#37d7bd'].map((v, i) => (
            <linearGradient key={v} id={key + i} x2="0%" y2="100%">
              <stop stopColor={v} stopOpacity=".6" />
              <stop offset=".3" stopColor={v} />
              <stop offset=".55" stopColor={v} stopOpacity=".84" />
              <stop offset="1" stopColor={v} stopOpacity=".28" />
            </linearGradient>
          ))}
          <clipPath id={key + 'clip'}>
            <path d={head} />
          </clipPath>
        </defs>
        <g transform={'translate(' + x + ',81) scale(' + scale + ')'} strokeWidth=".55">
          {t.holderSteps ? (
            <polygon fill={'url(#' + key + '0)'} stroke="#a6c2dc" points={referenceOutline(t)} />
          ) : (
            [ct40.stud, body, nut].map((m, i) => (
              <polygon
                key={i}
                fill={'url(#' + key + (i === 1 ? 0 : 1) + ')'}
                stroke="#a6c2dc"
                points={outline(m)}
              />
            ))
          )}
          <rect
            x={nose}
            y={-neck}
            width={Math.max(0.1, base - nose)}
            height={neck * 2}
            fill={'url(#' + key + '0)'}
            stroke="#d6ebff"
          />
          <path d={head} stroke="#61efe0" fill={'url(#' + key + '2)'} />
          <g clipPath={'url(#' + key + 'clip)'} stroke="#0a505c">
            {Array.from(
              { length: Math.ceil((flute + d) / (t.pitch ?? Math.max(2, d * 0.5))) + 2 },
              (_, i) => {
                const start = base - r + i * (t.pitch ?? Math.max(2, d * 0.5))
                return (
                  <line
                    key={i}
                    x1={start}
                    y1={r}
                    x2={start + (t.hand === 'left' ? -1 : 1) * (t.pitch ?? r)}
                    y2={-r}
                  />
                )
              },
            )}
          </g>
          {[-1, 1].map((k) => (
            <path
              key={k}
              transform={'scale(1 ' + k + ')'}
              d={'M0 0 ' + bounds + ' V0'}
              fill="none"
              strokeWidth=".8"
              stroke="#ffc767"
              strokeDasharray="2 1.5"
            />
          ))}
        </g>
        <g stroke="#d1e4f5" strokeWidth=".8" fill="none">
          <path strokeDasharray="6 4" opacity=".7" d="M10 81H476" />
          <path
            d={'M' + x + ' 19 V140 M' + (x + l * scale) + ' 19V144 M' + (x + nose * scale) + ' 125V144'}
          />
          <path d={'M' + x + ' 22h' + l * scale + 'M' + (x + nose * scale) + ' 141h' + (l - nose) * scale} />
        </g>
        <g fill="#f2f8ff" fontSize="12" textAnchor="middle">
          <text x={x + (l * scale) / 2} y="15">
            {fmt(l, 2)} mm
          </text>
          <text fill="#60ebd7" x={x + ((l + nose) * scale) / 2} y="156">
            {fmt(l - nose, 2)} mm
          </text>
        </g>
      </svg>
      <div>
        <strong>
          {t.reference === undefined
            ? 'CT40 · ' + (t.holder ?? 'ER32')
            : 'CT40 · Eugene library ' + (t.reference + 1)}
        </strong>
        <span>
          Gauge length <b>{fmt(l, 2)}</b>
        </span>
        <span>
          Stickout <b>{fmt(l - nose, 2)}</b>
        </span>
        <span>
          Cut length <b>{fmt(flute, t.reference === 1 ? 3 : 2)}</b>
        </span>
        <span>
          {t.reference === 1 ? 'Body clearance' : 'Shank'} <b>Ø{fmt(neck * 2, 2)}</b>
        </span>
        <span className="bound-label">Holder clearance · mm</span>
      </div>
    </div>
  )
}
