import { useEffect, useRef, useState } from 'react'
import type { Pendant } from '../panel/pendant'
import type { Report } from '../cnc/dynamics'
import { verify, type Verification } from '../cnc/verify'
import { fmt, pad } from '../cnc/machine'
import { Download, ScanLine, TriangleAlert, CircleCheck } from 'lucide-react'
import './report.css'

export function download(name: string, data: unknown) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }))
  const a = document.createElement('a')
  a.href = url
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
function LoadPlot({ r }: { r: Report }) {
  const [cursor, select] = useState<number>()
  if (!r.trace.length || !r.seconds) return null
  const index =
    cursor === undefined
      ? r.trace.reduce((i, p, j) => (p.load > r.trace[i].load ? j : i), 0)
      : Math.min(cursor, r.trace.length - 1)
  const p = r.trace[index]
  const x = (700 * p.time) / r.seconds
  const reading =
    fmt(p.time, 2) +
    ' s · ' +
    fmt(p.load, 1) +
    '% · T' +
    pad(p.tool) +
    ' · ' +
    (p.file ? p.file + ' ' : '') +
    'L' +
    (p.line + 1)
  const seek = (e: React.PointerEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect()
    const time = ((e.clientX - rect.left) * r.seconds) / rect.width
    let lo = 0,
      hi = r.trace.length - 1
    while (lo < hi) {
      const mid = (lo + hi) >> 1
      if (r.trace[mid].time < time) lo = mid + 1
      else hi = mid
    }
    if (lo > 0 && time - r.trace[lo - 1].time < r.trace[lo].time - time) lo--
    select(lo)
  }
  const max = Math.max(50, Math.ceil(r.peak.load / 50) * 50)
  const y = (v: number) => 78 - (72 * v) / max
  const path = r.trace.map((v) => fmt((700 * v.time) / r.seconds, 2) + ',' + fmt(y(v.load), 2)).join(' ')
  return (
    <div className="run-chart">
      <div>
        <b>Spindle load · estimate</b>
        <span>{fmt(max, 0)}%</span>
      </div>
      <div
        className="trace-cursor"
        tabIndex={0}
        role="slider"
        aria-label="Load sample"
        aria-valuemin={0}
        aria-valuemax={r.trace.length - 1}
        aria-valuenow={index}
        aria-valuetext={reading}
        onPointerDown={seek}
        onPointerMove={seek}
        onKeyDown={(e) => {
          const keys: Record<string, number> = {
            ArrowLeft: index - 1,
            ArrowRight: index + 1,
            ArrowUp: index + 1,
            ArrowDown: index - 1,
            Home: 0,
            End: r.trace.length - 1,
          }
          if (Object.hasOwn(keys, e.key)) {
            e.preventDefault()
            e.stopPropagation()
            select(Math.max(0, Math.min(r.trace.length - 1, keys[e.key])))
          }
        }}
      >
        <svg
          role="img"
          aria-label="Estimated spindle load over time"
          viewBox="0 0 700 82"
          preserveAspectRatio="none"
        >
          <path stroke="#ffffff30" d="M0 6H700 M0 42H700 M0 78H700" />
          {max >= 100 && (
            <line x1="0" x2="700" y1={y(100)} y2={y(100)} stroke="#ffbd67" strokeDasharray="4 4" />
          )}
          <polygon fill="#2ebfb937" points={'0,78 ' + path + ' 700,78'} />
          <polyline
            fill="none"
            stroke="#4ee7d8"
            strokeWidth="1.8"
            vectorEffect="non-scaling-stroke"
            points={path}
          />
          <line x1={x} x2={x} y1="0" y2="79" stroke="#f9c171" vectorEffect="non-scaling-stroke" />
          <line
            x1={x}
            x2={x}
            y1={y(p.load) - 0.1}
            y2={y(p.load) + 0.1}
            strokeLinecap="round"
            strokeWidth="7"
            stroke="#f9c171"
            vectorEffect="non-scaling-stroke"
          />
        </svg>
      </div>
      <div>
        <span>0 s</span>
        <span className="trace-value">{reading}</span>
        <span>{fmt(r.seconds, 2)} s</span>
      </div>
    </div>
  )
}
export function ReportView({ report: r, check }: { report?: Report; check?: Verification }) {
  if (!r)
    return (
      <p>
        Run an NC program to capture cutting data, timing and measurements. Use Verify to simulate a copy
        first.
      </p>
    )
  const pk = r.peak
  return (
    <>
      <div className="report-title">
        <strong>
          {r.name} · {r.state} · {r.material}
        </strong>
        <button
          onClick={() =>
            download('SMM-' + (check ? 'verification' : 'report') + '.json', {
              units: 'mm, s, mm³, mm³/s except mrr (cm³/min), kW, N, Nm, MPa',
              lineIndex: 'zero-based',
              data: check ?? r,
            })
          }
        >
          <Download size={14} /> Export JSON
        </button>
      </div>
      {r.reason && !check && <p role="alert">{r.reason}</p>}
      <div className="run-kpis">
        {[
          ['Cycle', fmt(r.seconds, 2) + ' s'],
          ['Removed', fmt(r.volume / 1000, 2) + ' cm³'],
          ['Peak load', fmt(pk.load, 1) + '%'],
          ['Peak deflection', fmt(r.peakDeflection * 1000, 1) + ' µm'],
        ].map(([label, v]) => (
          <div key={label}>
            <small>{label}</small>
            <strong>{v}</strong>
          </div>
        ))}
      </div>
      <LoadPlot r={r} />
      {r.peakTool > 0 && (
        <p className="run-note">
          Peak at T{pad(r.peakTool)} · {r.peakFile} L{r.peakLine + 1} · {fmt(pk.kw, 2)} kW ·{' '}
          {fmt(pk.torque, 2)} Nm · {fmt(pk.force, 0)} N · {fmt(pk.mrr, 1)} cm³/min · {fmt(pk.chip)} mm/tooth
        </p>
      )}
      <div className="run-phase" aria-label="Time by motion">
        {Object.entries(r.phase).map(([label, v]) => (
          <div key={label}>
            <i style={{ width: (100 * v) / (r.seconds || 1) + '%' }} />
            <span>{label === 'atc' ? 'ATC × ' + r.changes : label}</span> <b>{fmt(v, 2)} s</b>
          </div>
        ))}
      </div>
      <div className="run-table">
        <table>
          <thead>
            <tr>
              {['Tool', 'Time (s)', 'Cut (s)', 'Travel (mm)', 'Volume (cm³)', 'Peak', 'Life used'].map(
                (v) => (
                  <th key={v}>{v}</th>
                ),
              )}
            </tr>
          </thead>
          <tbody>
            {r.tools.map((v) => (
              <tr key={v.tool}>
                <td>T{pad(v.tool)}</td>
                <td>{fmt(v.seconds, 2)}</td>
                <td>{fmt(v.cut, 2)}</td>
                <td>{fmt(v.distance, 1)}</td>
                <td>{fmt(v.volume / 1000, 2)}</td>
                <td>{fmt(v.peak, 1)}%</td>
                <td>{fmt(100 * v.wear, 2)}%</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <details>
        <summary>Minimum vertical clearances · mm</summary>
        <p className="run-note">
          Signed gaps above conservative bounds during XY overlap. Rapid checks cover traverses over the
          original stock envelope. A negative gap can occur inside an existing pocket.
        </p>
        {Object.entries(r.margins).map(([label, v]) => (
          <div className="report-title" key={label}>
            <span>
              {label} · T{pad(v.tool)} · {v.file} L{v.line + 1}
            </span>
            <b>{fmt(v.mm)}</b>
          </div>
        ))}
        {!Object.keys(r.margins).length && <small>No overlapping envelopes measured.</small>}
      </details>
      <details>
        <summary>Dimensional inspection · {r.samples.length} points</summary>
        <p className="run-note">
          The first sample is the stock center at program completion. Add other locations in Inspect. All
          dimensions are in mm.
        </p>
        <div className="run-table">
          <table>
            <thead>
              <tr>
                {['X', 'Y', 'Depth', 'Material', 'X span', 'Y span'].map((v) => (
                  <th key={v}>{v}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {r.samples.map((a, i) => (
                <tr key={i}>
                  {[a.x, a.y, a.depth, a.remaining, a.width, a.length].map((v, j) => (
                    <td key={j}>{!v && j >= 4 ? '—' : fmt(v)}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {r.target && (
          <p>
            {r.target.name} · {fmt(r.target.extra, 1)} mm³ excess · {fmt(r.target.missing, 1)} mm³ missing ·
            peak gap {fmt(r.target.peak)} mm
          </p>
        )}
      </details>
      <small>
        Simulated estimates. Machine compliance, material grade, actual edge condition and drive transients
        can change results.
      </small>
    </>
  )
}
export function Verify({ s }: { s: Pendant }) {
  const [audit, set] = useState<Verification>(),
    [percent, progress] = useState<number>(),
    [error, fail] = useState('')
  const task = useRef<AbortController | null>(null)
  useEffect(() => () => task.current?.abort(), [])
  async function run() {
    const ctl = new AbortController()
    task.current = ctl
    progress(0)
    fail('')
    set(undefined)
    try {
      await new Promise<void>((resolve) => setTimeout(resolve, 10))
      if (ctl.signal.aborted) return
      const result = await verify(s, s.source, s.fileName, (n) => progress(n * 100), ctl.signal)
      if (!ctl.signal.aborted) set(result)
    } catch (e) {
      if (!ctl.signal.aborted) fail(String(e))
    } finally {
      if (task.current === ctl) {
        task.current = null
        progress(undefined)
      }
    }
  }
  return (
    <>
      <div className="report-title">
        <strong>
          {s.fileName} · {s.unit} · {s.stock.blank.material}
        </strong>
        {percent === undefined ? (
          <button className="primary-action" onClick={() => void run()} disabled={s.active}>
            <ScanLine size={16} /> Verify program
          </button>
        ) : (
          <button onClick={() => task.current?.abort()}>Cancel verification</button>
        )}
      </div>
      {percent !== undefined && <progress value={percent} max="100" aria-label="Checking program" />}
      <p className="run-note">
        Runs on a copy of this setup. Stops at the first blocking fault. Program stops resume automatically.
        Simulation cannot certify a real machine setup.
      </p>
      {error && <p role="alert">{error}</p>}
      {audit && (
        <>
          <div
            className={'run-outcome ' + (!audit.finished ? 'stop' : audit.issues.length ? 'warn' : 'clear')}
            role="status"
          >
            <div>
              {!audit.finished || audit.issues.length ? (
                <TriangleAlert size={17} />
              ) : (
                <CircleCheck size={17} />
              )}{' '}
              <strong>
                {!audit.finished
                  ? 'Stopped before completion'
                  : audit.issues.length
                    ? 'Completed with warnings'
                    : 'Completed without detected faults'}
              </strong>{' '}
              · {audit.blocks} {audit.blocks === 1 ? 'block' : 'blocks'} · {audit.stops}{' '}
              {audit.stops === 1 ? 'stop' : 'stops'}
            </div>
            {audit.issues.map(({ severity, message, line, file, point }, i) => (
              <p key={i}>
                <b>
                  {severity} {file} {line !== undefined ? 'L' + (line + 1) : ''}
                </b>{' '}
                · {message}{' '}
                {point &&
                  ' · Stock XYZ ' + [point.x, point.y, point.z].map((v) => fmt(v)).join(' / ') + ' mm'}
              </p>
            ))}
          </div>
          {audit.report && <ReportView report={audit.report} check={audit} />}
        </>
      )}
    </>
  )
}
