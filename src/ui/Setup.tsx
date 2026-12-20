import { workLabel, workIndex } from '../cnc/machine'
import type { Profile } from '../cnc/project'
import { useState, useRef, useEffect } from 'react'
import { Check, CircleAlert, Crosshair, LockKeyhole, LockKeyholeOpen, RotateCcw } from 'lucide-react'
import { DEFAULT_BLANK, MATERIALS, fmt, stockOrigin, subtract, type Blank } from '../cnc/machine'
import { PITCH, DIMENSIONS, blankError } from '../cnc/stock'
import type { Pendant } from '../panel/pendant'
import { finishes } from '../scene/materials'
import './setup.css'

const color = (id: Blank['material']) => '#' + finishes[id].top.toString(16).padStart(6, '0')
const dimensions = (b: Blank) => [b.width, b.depth, b.height].join(' × ') + ' mm'
const fields = (b: Blank) => ({ width: String(b.width), depth: String(b.depth), height: String(b.height) })

function PlanView({ part }: { part: Profile }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const el = canvas.current!,
      ctx = el.getContext('2d')!
    el.width = 2 * Math.ceil(part.width / 2 / PITCH) + 1
    el.height = part.heights.length / el.width
    const image = ctx.createImageData(el.width, el.height)
    for (let i = 0; i < part.heights.length; i++) {
      const z = part.heights[i],
        k = ((el.height - 1 - Math.floor(i / el.width)) * el.width + (i % el.width)) * 4
      const f = Math.max(0, 1 + z / part.height)
      image.data[k] = 50 + 96 * f
      image.data[k + 1] = 71 + 101 * f
      image.data[k + 2] = 86 + 114 * f
      image.data[k + 3] = f > 1e-6 ? 255 : 0
    }
    ctx.putImageData(image, 0, 0)
  }, [part])
  return (
    <div className="blank-drawing" style={{ position: 'relative' }}>
      <canvas
        aria-label="STEP top projection"
        ref={canvas}
        style={{ position: 'absolute', width: '100%', height: '100%', objectFit: 'contain', padding: 12 }}
      />
    </div>
  )
}
// A dimensioned drawing of the draft. The mounted stock is untouched until the operator confirms.
function Drawing({ blank }: { blank: Blank }) {
  const { width: w, depth: d, height: h } = blank
  const scale = Math.min(206 / (w + d * 0.67), 114 / (w * 0.29 + d * 0.49 + h))
  const dx = w * scale,
    dy = d * scale,
    dz = h * scale
  const x = (302 - dx - dy * 0.67) / 2 + 3
  const y = (192 - dx * 0.29 + dy * 0.49 - dz) / 2
  const a = [x, y],
    b = [x + dx, y + dx * 0.29],
    c = [b[0] + dy * 0.67, b[1] - dy * 0.49],
    e = [x + dy * 0.67, y - dy * 0.49]
  const bottom = ([x, y]: number[]) => [x, y + dz]
  const poly = (...pts: number[][]) => pts.join(' ')
  function dimension(p: number[], q: number[], tx: number, ty: number, label: string) {
    const x1 = p[0] + tx,
      y1 = p[1] + ty,
      x2 = q[0] + tx,
      y2 = q[1] + ty
    const angle = (Math.atan2(y2 - y1, x2 - x1) * 180) / Math.PI
    return (
      <g>
        <path d={`M${p}L${x1},${y1}L${x2},${y2}L${q}`} fill="none" stroke="#8797aa" strokeWidth=".85" />
        <circle cx={x1} cy={y1} r="1.6" fill="#526379" />
        <circle cx={x2} cy={y2} r="1.6" fill="#526379" />
        <text
          transform={`translate(${(x1 + x2) / 2} ${(y1 + y2) / 2}) rotate(${angle})`}
          y="4"
          textAnchor="middle"
          fontWeight="650"
          fontSize="12"
          fill="#33445a"
          stroke="#f4f7fa"
          strokeWidth="5"
          paintOrder="stroke"
        >
          {label}
        </text>
      </g>
    )
  }
  return (
    <svg
      className="blank-drawing"
      viewBox="0 0 302 206"
      role="img"
      aria-label={'New stock dimensions · ' + dimensions(blank)}
    >
      <defs>
        <linearGradient id="blank-light" x1="0" x2="1" y1="0" y2="0.7">
          <stop stopColor="white" stopOpacity=".47" />
          <stop offset="1" stopColor="white" stopOpacity=".04" />
        </linearGradient>
      </defs>
      <g fill={color(blank.material)} stroke="#24364c" strokeOpacity=".42" strokeLinejoin="round">
        <polygon points={poly(a, b, bottom(b), bottom(a))} />
        <polygon points={poly(b, c, bottom(c), bottom(b))} />
        <polygon points={poly(b, c, bottom(c), bottom(b))} fill="#101925" fillOpacity=".27" />
        <polygon points={poly(a, b, c, e)} />
        <polygon points={poly(a, b, c, e)} fill="url(#blank-light)" />
      </g>
      <g
        transform={`translate(${(x + c[0]) / 2} ${(y + c[1]) / 2})`}
        fill="none"
        stroke="#ac2033"
        strokeWidth="1.4"
      >
        <circle r="4" />
        <path d="M-8 0H8 M0 -8V8" />
      </g>
      {dimension(bottom(a), bottom(b), -5, 18, 'X ' + w)}
      {dimension(bottom(b), bottom(c), 12, 16, 'Y ' + d)}
      {dimension(bottom(a), a, -19, 0, 'Z ' + h)}
    </svg>
  )
}

export function Setup({ s }: { s: Pendant }) {
  const [profile, setProfile] = useState<Profile>()
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  async function load(file: File) {
    setLoading(true)
    setError('')
    setProfile(undefined)
    try {
      const part = await (await import('./step')).importPart(file)
      setDraft(fields({ ...part, material }))
      setProfile(part)
    } catch (e) {
      setError(String(e))
    } finally {
      setLoading(false)
    }
  }
  const mounted = s.stock.blank
  const [draft, setDraft] = useState(() => fields(mounted))
  const [material, setMaterial] = useState(mounted.material)
  const next = {
    shift: mounted.shift,
    parallel: mounted.parallel,
    liner: mounted.liner,
    inset: mounted.inset === undefined ? undefined : Math.min(mounted.inset, Number(draft.depth) / 2 - 5),
    width: Number(draft.width),
    depth: Number(draft.depth),
    height: Number(draft.height),
    material,
  }
  const valid = !blankError(next)
  const viseBlock = s.setupBlock()
  const blocked = viseBlock || s.setupBlock(next)
  const center = subtract(stockOrigin(next), s.offsets.work[workIndex(s.modal.wcs)])
  const exchange = () => {
    if (!s.replaceStock(next, profile)) return
    s.close()
    s.setView(
      s.view === 'top' || Math.abs(s.physical.x) > 120 || Math.abs(s.physical.y) > 100 ? 'top' : 'tool',
    )
    s.inform(MATERIALS[material] + ' ' + dimensions(next) + ' clamped')
  }
  return (
    <>
      <div className="mounted">
        <div>
          <div className="mounted-title">
            <b>Current stock</b>
            {s.stock.imported && <span>{s.stock.imported}</span>}
            <span className={'vise-status' + (s.viseOpen ? ' open' : '')}>
              {s.viseOpen ? 'Vise open' : 'Clamped'}
            </span>
          </div>
          <strong>
            {MATERIALS[mounted.material]} {dimensions(mounted)}
          </strong>
          <span className="removed-volume">Removed · {fmt(s.stock.removed / 1000, 2)} cm³</span>
        </div>
        <button
          className={s.viseOpen ? 'secondary' : 'primary'}
          disabled={!!viseBlock}
          onClick={() => s.toggleVise()}
        >
          {s.viseOpen ? <LockKeyhole /> : <LockKeyholeOpen />}
          {s.viseOpen ? 'Close vise' : 'Open vise'}
        </button>
      </div>
      <div className="setup-editor">
        <div className="blank-heading">
          <b>New stock</b>
          <label style={{ position: 'relative', cursor: 'pointer', color: '#0067ba', fontWeight: 600 }}>
            {loading ? 'Reading…' : 'Import STEP'}
            <input
              style={{ position: 'absolute', inset: 0, opacity: 0, width: '100%', cursor: 'pointer' }}
              type="file"
              accept=".step,.stp"
              aria-label="Import STEP"
              disabled={loading}
              onChange={(e) => {
                const f = e.target.files?.[0]
                if (f) void load(f)
                e.target.value = ''
              }}
            />
          </label>
          <button
            disabled={loading}
            onClick={() => {
              setError('')
              setProfile(undefined)
              setDraft(fields(DEFAULT_BLANK))
              setMaterial(DEFAULT_BLANK.material)
            }}
          >
            <RotateCcw size={14} /> Standard stock
          </button>
        </div>
        {error && <p role="alert">{error}</p>}
        {profile && (
          <p>
            {profile.name} · Top view · internal layers retained. Dimensions rounded to 0.1 mm. Check jaw
            contact.
          </p>
        )}
        <div className="blank-options">
          {profile ? (
            <PlanView part={profile} />
          ) : valid ? (
            <Drawing blank={next} />
          ) : (
            <div className="blank-placeholder">Check dimensions</div>
          )}
          <div className="blank-fields">
            {DIMENSIONS.map(({ key, axis, label, min, max }) => (
              <label key={key}>
                <span>
                  <b className={axis.toLowerCase()}>{axis}</b>
                  {label}
                </span>
                <input
                  aria-label={axis + ' ' + label}
                  type="number"
                  readOnly={!!profile || loading}
                  min={min}
                  max={max}
                  required
                  step="0.1"
                  inputMode="decimal"
                  value={draft[key]}
                  onChange={(e) => setDraft({ ...draft, [key]: e.target.value })}
                />
                <span>mm</span>
                <small>
                  {min}–{max}
                </small>
              </label>
            ))}
            <div className="materials" role="group" aria-label="Material">
              {(Object.keys(MATERIALS) as Blank['material'][]).map((id) => (
                <button key={id} aria-pressed={id === material} onClick={() => setMaterial(id)}>
                  <i style={{ backgroundColor: color(id) }} />
                  {MATERIALS[id]}
                </button>
              ))}
            </div>
          </div>
        </div>
        <div className="stock-center">
          <div>
            <Crosshair size={15} />
            Top center in {workLabel(s.modal.wcs)}
            <code>
              {valid
                ? 'X ' +
                  fmt(center.x) +
                  ' Y ' +
                  fmt(center.y) +
                  ' Z ' +
                  (center.z >= 0.0005 ? '+' : '') +
                  fmt(center.z) +
                  ' mm'
                : '—'}
            </code>
          </div>
          <p>Work and tool offsets stay fixed. Edit them with OFFSET.</p>
        </div>
      </div>
      <div className="setup-footer">
        <div role="status" className={blocked ? 'setup-reason' : ''}>
          {blocked ? (
            <>
              <CircleAlert size={16} />
              {blocked}
            </>
          ) : s.viseOpen ? (
            'Close the vise to keep the current stock.'
          ) : (
            'Open the vise to change stock.'
          )}
          {s.stock.removed > 0 && <strong>Replacing stock clears all cuts.</strong>}
        </div>
        <div className="dialog-actions">
          <button className="secondary" onClick={() => s.close()}>
            {s.viseOpen ? 'Back to 3D' : 'Cancel'}
          </button>
          <button
            className="primary"
            disabled={!s.viseOpen || !!blocked || loading || !!error}
            onClick={exchange}
          >
            <Check />
            Replace and clamp
          </button>
        </div>
      </div>
    </>
  )
}
