import { workLabel, workIndex, workId } from '../cnc/machine'
import { useEffect, useRef, useState } from 'react'
import type { Pendant } from '../panel/pendant'
import { fmt } from '../cnc/machine'
import { type Routine, usesSensor } from '../cnc/probing'
import { profileFields, nominal, checkedProfile, keys } from '../cnc/twin'
import { download } from './Report'

const routines: Record<Routine, string> = {
  insideCorner: 'Inside corner · XY',
  cornerAngle: 'Corner angle · XY',
  sensorDisc: 'Spindle stylus on OTS',
  surface: 'Top surface · Z',
  sensorLength: 'Spindle probe length calibration',
  sensorDiameter: 'Spindle probe ball calibration',
  bore: 'Bore · XY',
  boss: 'Circular boss · XY',
  rectPocket: 'Rectangular pocket · XY',
  rectBoss: 'Rectangular boss · XY',
  webX: 'Web · X',
  webY: 'Web · Y',
  channelX: 'Channel · X',
  channelY: 'Channel · Y',
  align: 'Front edge · angle',
  edgeX: 'Left edge',
  right: 'Right edge',
  edgeY: 'Front edge',
  rear: 'Rear edge',
  corner: 'Front left',
  frontRight: 'Front right',
  rearLeft: 'Rear left',
  rearRight: 'Rear right',
  length: 'OTS · Tool length',
  diameter: 'OTS · Tool diameter',
  check: 'OTS · Broken tool check',
  calibrate: 'OTS · Reference height',
}
export function Probe({ s }: { s: Pendant }) {
  // Remember only a completed cycle on this clamping. The stored inputs are
  // millimeters so reopening after a units change preserves the physical point.
  const last = s.probeLog[0]?.setup === s.stock.generation ? s.probeLog[0] : undefined
  const input = last?.input
  const [mode, choose] = useState<Routine>(last?.cycle ?? 'surface'),
    [x, setX] = useState(input ? s.readout(input.x) : '0'),
    [y, setY] = useState(input ? s.readout(input.y) : '0')
  const [wcs, setOffset] = useState(last && usesSensor(last.cycle) ? (input?.wcs ?? 54) : s.modal.wcs),
    [depth, setDepth] = useState(input?.depth === undefined ? '' : s.readout(input.depth)),
    [span, setSpan] = useState(s.readout(input?.span ?? Math.min(60, s.stock.halfX)))
  const [error, report] = useState('')
  const canvas = useRef<HTMLCanvasElement>(null)
  const p = s.stock,
    work = usesSensor(mode),
    unit = s.unitScale
  const angle = s.offsets.angles?.[workIndex(wcs)] ?? 0
  const valid = x.trim() && y.trim() && Number.isFinite(+x + +y)
  const start = valid ? p.sample(+x * unit, +y * unit) : undefined
  useEffect(() => {
    const el = canvas.current
    if (!el) return
    el.width = p.cols
    el.height = p.rows
    const ctx = el.getContext('2d')!,
      img = ctx.createImageData(p.cols, p.rows)
    for (let i = 0; i < p.heights.length; i++) {
      const at = (p.heights.length - p.cols - (i - (i % p.cols)) + (i % p.cols)) * 4
      const shade = p.heights[i] === 0 ? 1 : 0.65 * (1 + p.heights[i] / p.height)
      img.data[at] = 24 + 147 * shade
      img.data[at + 1] = 42 + 159 * shade
      img.data[at + 2] = 56 + 168 * shade
      img.data[at + 3] = 255
    }
    ctx.putImageData(img, 0, 0)
    if (start) {
      const u = (p.halfX + start.x) / p.pitchX,
        v = (p.halfY - start.y) / p.pitchY
      ctx.strokeStyle = '#b82440'
      ctx.lineWidth = Math.max(1, p.cols / 300)
      ctx.beginPath()
      if (mode === 'align') {
        const dx = (Number(span) * unit) / 2 / p.pitchX
        if (Number.isFinite(dx))
          for (const sign of [-1, 1]) {
            ctx.moveTo(u + sign * dx, v)
            ctx.lineTo(u + sign * dx, p.rows)
          }
      } else {
        ctx.moveTo(u, 0)
        ctx.lineTo(u, p.rows)
        ctx.moveTo(0, v)
        ctx.lineTo(p.cols, v)
      }
      ctx.stroke()
      ctx.beginPath()
      ctx.arc(u, v, p.twin.ball / 2 / p.pitchX, 0, Math.PI * 2)
      ctx.stroke()
    }
  }, [p, mode, x, y, span, unit, p.revision])
  function run() {
    if (work && !start) return report('Select a starting point within the stock.')
    if (
      s.measureTool(mode, Number(x) * unit, Number(y) * unit, {
        wcs,
        depth: depth.trim() ? Number(depth) * unit : undefined,
        span: Number(span) * unit,
        align: mode === 'align' && wcs !== 0,
      })
    ) {
      s.setView('tool')
      s.close()
    } else report(s.message || 'Check machine state, door, tool and setup.')
  }
  const field = (label: string, v: string, update: (x: string) => void) => (
    <label>
      {label} ({s.unit})
      <input type="number" step="any" placeholder="Auto" value={v} onChange={(e) => update(e.target.value)} />
    </label>
  )
  return (
    <>
      <div className="report-title">
        <strong>{work ? 'T31 · Work probe' : 'Table setter · T' + s.modal.tool}</strong>
        <button
          className="primary-action"
          disabled={!s.canConfigure || s.workProbeMounted || s.viseOpen || !s.modal.tool}
          onClick={run}
        >
          Start measurement
        </button>
      </div>
      <div className="job-fields">
        <label>
          Measurement
          <select
            value={mode}
            onChange={(e) => {
              choose(e.target.value as Routine)
              report('')
            }}
          >
            {Object.entries(routines).map(([id, title]) => (
              <option value={id} key={id}>
                {title}
              </option>
            ))}
          </select>
        </label>
        {work && (
          <label>
            Result destination
            <select value={wcs} onChange={(e) => setOffset(+e.target.value)}>
              <option value="0">Measure only</option>
              {s.offsets.work.map((_, i) => (
                <option value={workId(i)} key={i}>
                  Update {workLabel(workId(i))}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>
      {work && (
        <>
          <div className="review-grid">
            <div className="review-map">
              <canvas
                ref={canvas}
                aria-label="Pick probe starting point"
                onClick={(e) => {
                  const r = e.currentTarget.getBoundingClientRect()
                  setX(s.readout(((e.clientX - r.left) / r.width - 0.5) * p.blank.width))
                  setY(s.readout((0.5 - (e.clientY - r.top) / r.height) * p.blank.depth))
                }}
              />
              <span>Top view · X right · Y toward fixed jaw</span>
            </div>
            <div className="job-fields" style={{ alignContent: 'start', gridTemplateColumns: '1fr' }}>
              {field('Start X', x, setX)}
              {field('Start Y', y, setY)}
              {mode !== 'surface' && field('Ball-center depth', depth, setDepth)}
              {mode === 'align' && field('Point spacing', span, setSpan)}
              {wcs !== 0 && (
                <small>
                  {workLabel(wcs)} rotation {fmt(angle)}°{' '}
                  {angle !== 0 && (
                    <button
                      disabled={!s.canConfigure}
                      onClick={() => {
                        s.offsets.angles![workIndex(wcs)] = 0
                        s.changed()
                      }}
                    >
                      Clear rotation
                    </button>
                  )}
                </small>
              )}
            </div>
          </div>
          <p className="run-note">
            {mode === 'align'
              ? 'Pick a point on the face. Two approaches to the front edge measure its angle. Updating a register sets XY at the midpoint and rotates its simulated work frame.'
              : mode === 'surface'
                ? 'Pick a flat spot for two Z touches.'
                : 'Pick a point inside the feature. The ball center travels below the top by the selected depth. Auto uses the available clearance.'}{' '}
            Coordinates are relative to stock center. Offset changes occur only after a successful return.
          </p>
        </>
      )}
      {!work && (
        <p className="run-note">
          Current OTS reference {s.readout(s.probeHeight)} {s.unit}. The length check compares the physical
          cutter with H and wear within 0.1 mm. Use a known reference tool to calibrate.
        </p>
      )}
      {(error || s.viseOpen || s.workProbeMounted) && (
        <p role="alert">{error || 'Clamp the work and load a cutter first.'}</p>
      )}
      {last && (
        <div className="run-outcome clear">
          <b>Last measurement · {routines[last.cycle]}</b>
          <div>{last.summary}</div>
        </div>
      )}
      {s.probeLog.length > (last ? 1 : 0) && (
        <details>
          <summary>Measurement history</summary>
          {s.probeLog.slice(last ? 1 : 0).map((v, i) => (
            <p className="run-note" key={i}>
              <b>{routines[v.cycle]}</b> · {v.summary}
              {v.setup !== s.stock.generation && ' · Earlier setup'}
            </p>
          ))}
        </details>
      )}
    </>
  )
}

export function Calibration({ s }: { s: Pendant }) {
  const [draft, update] = useState({ ...s.stock.twin }),
    [msg, report] = useState('')
  async function read(file: File) {
    try {
      if (file.size > 8192) throw Error('Choose a simulator calibration JSON file.')
      update(checkedProfile(JSON.parse(await file.text())))
      report('Review the imported values and apply them when ready.')
    } catch (e) {
      report(String(e))
    }
  }
  function apply() {
    try {
      s.applyTwin(draft)
      report('Calibration applied to this machine. Save setup to keep it.')
    } catch (e) {
      report(String(e))
    }
  }
  return (
    <>
      <div className="report-title">
        <strong>Machine calibration</strong>
        <div className="review-track">
          <label className="upload">
            Import JSON
            <input
              type="file"
              aria-label="Import calibration"
              accept=".json"
              onChange={(e) => {
                const f = e.target.files?.[0]
                if (f) void read(f)
                e.target.value = ''
              }}
            />
          </label>
          <button onClick={() => download('SMM-calibration.json', s.stock.twin)}>
            Export applied profile
          </button>
        </div>
      </div>
      <p className="run-note">
        Enter measured values in metric units. OTS X and Y refer to the disc axis relative to table center.
        Height starts at the table surface. The base follows the rear slot. Applying sets the OTS height
        reference too.
      </p>
      <div className="job-fields">
        {keys.map((k) => {
          const [name, lo, hi] = profileFields[k]
          return (
            <label key={k}>
              {name}
              <input
                type="number"
                step="any"
                min={lo}
                max={hi}
                value={Number.isFinite(draft[k]) ? draft[k] : ''}
                onChange={(e) => update({ ...draft, [k]: e.target.valueAsNumber })}
              />
              <small>
                {lo}–{hi}
              </small>
            </label>
          )
        })}
      </div>
      <small>
        The input ranges describe the virtual model. They are independent of physical installation tolerances.
        Exchange time excludes the Z return and spindle ramp.
      </small>
      <div className="review-track">
        <button className="primary-action" disabled={!s.canConfigure} onClick={apply}>
          Apply calibration
        </button>
        <button
          onClick={() => {
            update({ ...nominal })
            report('Review and apply the nominal profile.')
          }}
        >
          Nominal values
        </button>
        <span role="status">{msg}</span>
      </div>
    </>
  )
}
