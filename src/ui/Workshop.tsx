import { Section, Models } from './Study'
import { compare } from '../cnc/reference'
import { useState, useEffect } from 'react'
import type { Pendant } from '../panel/pendant'
import { fmt, TOOLS, SMM, AXES, initialOffsets } from '../cnc/machine'
import { inspect, review } from '../cnc/review'
import { SETTINGS } from '../cnc/settings'
import { ProgramError } from '../cnc/planner'

function download(blob: Blob, name: string) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 30000)
}
let recorder: MediaRecorder | undefined
function film(s: Pendant) {
  if (recorder?.state === 'recording') {
    recorder.stop()
    s.changed()
    return
  }
  const canvas = document.querySelector<HTMLCanvasElement>('canvas[aria-label="Super Mini Mill 3D view"]')
  if (!canvas || !window.MediaRecorder || !canvas.captureStream) throw Error('Canvas recording unavailable.')
  const stream = canvas.captureStream(30)
  const r = new MediaRecorder(stream, { videoBitsPerSecond: 6500000 })
  const chunks: Blob[] = []
  r.ondataavailable = (e) => {
    if (e.data.size) chunks.push(e.data)
  }
  r.onstop = () => {
    stream.getTracks().forEach((t) => t.stop())
    download(
      new Blob(chunks, { type: r.mimeType }),
      'SMM-cycle.' + (r.mimeType.includes('mp4') ? 'mp4' : 'webm'),
    )
    s.changed()
  }
  r.start(1000)
  recorder = r
  s.close()
}
const key = 'smm-workshop-profile-v1'
function restore(s: Pendant) {
  const raw = localStorage.getItem(key)
  if (!raw) throw Error('Save a profile first.')
  const p = JSON.parse(raw)
  const offsets = initialOffsets()
  if (!s.canConfigure || ![SMM.maxRpm, SMM.optionalRpm].includes(p.rpm))
    throw Error('Invalid profile or control busy.')
  const valid = (v: unknown) => typeof v === 'number' && Number.isFinite(v) && Math.abs(v) < 100000
  for (const [i, w] of offsets.work.entries())
    for (const a of AXES) {
      const v = p.work[i][a]
      if (!valid(v)) throw Error('Invalid work offset.')
      w[a] = v
    }
  for (const [i, t] of offsets.tools.entries())
    for (const a of ['length', 'wear', 'diameter', 'diaWear'] as const) {
      const v = p.tools[i][a]
      if (!valid(v)) throw Error('Invalid tool offset.')
      t[a] = v
    }
  if (SETTINGS.some((row) => !row.values.some((v) => v === p.settings[row.id])))
    throw Error('Invalid setting.')
  s.configureSpindle(p.rpm)
  for (const row of SETTINGS) s.setSetting(row.id, p.settings[row.id])
  s.offsets = offsets
  s.changed()
}
type Props = { s: Pendant }
export function Workshop({ s }: Props) {
  const [revision, revisionStep] = useState(0)
  const [pattern, change] = useState(['4', '15', '5'])
  const [message, set] = useState('')
  const [result, show] = useState<ReturnType<typeof review>>()
  const [index, seek] = useState(0)
  const [play, run] = useState(false)
  const [xyz, edit] = useState(['0', '0', '-1'])
  const [x, y, z] = xyz.map(Number)
  const trace = result?.trace ?? []
  const pos = trace[index]
  const locked = !s.canConfigure || s.viseOpen
  const act = (fn: () => void) => {
    try {
      set('')
      fn()
    } catch (e) {
      set(
        (e instanceof ProgramError ? 'Line ' + (e.line + 1) + ' · ' : '') +
          (e instanceof Error ? e.message : String(e)),
      )
    }
  }
  useEffect(() => {
    if (!play) return
    const id = setInterval(() => seek((i) => Math.min(i + 1, trace.length - 1)), 90)
    return () => clearInterval(id)
  }, [play, trace.length])
  useEffect(() => {
    if (index === trace.length - 1) run(false)
  }, [index, trace.length])
  function sample() {
    if (xyz.some((v) => !v.trim())) throw Error('Enter all three coordinates.')
    return inspect(s.stock, x, y, z)
  }
  function cycle(mode: Parameters<Pendant['measureTool']>[0]) {
    if (mode === 'surface') sample()
    if (!s.measureTool(mode, x, y)) throw Error(s.message || 'Check the setup.')
    s.close()
    s.setView('tool')
  }
  const data = result?.summary
  return (
    <>
      {s.lastCrash && <CrashReplay crash={s.lastCrash} />}
      <details className="practice-files">
        <summary>Training programs and drilling template</summary>
        <p className="spec-note">
          Create a local practice file, then use Check program before running it. The first exercise
          demonstrates a rapid into stock. The second loops through three X positions in the air. Use the
          default metric setup.
        </p>
        <div className="spec-config">
          <button
            className="secondary"
            disabled={locked || s.inch}
            onClick={() =>
              s.addFile({
                name: 'Practice-rapid.nc',
                text: '(Find the rapid collision in review)\nG90 G21 G54 G00 G53 Z0.\nT1 M06\nG43 H01 G00 X0. Y0.\nG00 Z-3.\nM30',
              })
            }
          >
            Find the collision
          </button>
          <button
            className="secondary"
            disabled={locked || s.inch}
            onClick={() =>
              s.addFile({
                name: 'Practice-loop.nc',
                text: 'G90 G21 G54 G00 G53 Z0.\n#1=-20\nN10 G00 X#1 Y0.\n#1=#1+20\nIF [#1 LE 20] GOTO10\nM30',
              })
            }
          >
            Trace a macro
          </button>
          {['Holes', 'Pitch · mm', 'Depth · mm'].map((name, i) => (
            <label key={name}>
              {name}
              <input
                style={{ minWidth: 0, padding: 8 }}
                type="number"
                value={pattern[i]}
                onChange={(e) => change(pattern.map((v, j) => (i === j ? e.target.value : v)))}
              />
            </label>
          ))}
          <button
            className="secondary"
            disabled={locked || s.inch}
            onClick={() =>
              act(() => {
                const [n, p, d] = pattern.map(Number)
                if (
                  !Number.isInteger(n) ||
                  n < 1 ||
                  n > 20 ||
                  !(p >= 8) ||
                  !(((n - 1) * p) / 2 + 6 < s.stock.halfX) ||
                  !(d > 0 && d < s.stock.blank.height - 6)
                )
                  throw Error('Check hole count, spacing and depth against stock.')
                const rows = Array.from({ length: n }, (_, i) => 'X' + fmt((i - (n - 1) / 2) * p) + ' Y0.')
                const text = [
                  '(Simulation exercise - G54 top center)',
                  'G90 G21 G17 G40 G80 G54',
                  'G00 G53 Z0.',
                  'T2 M06',
                  'S2400 M03',
                  'G00 G43 H02 Z10.',
                  'G98 G81 ' + rows[0] + ' Z-' + fmt(d) + ' R3. F120.',
                  ...rows.slice(1),
                  'G80',
                  'G00 G53 Z0.',
                  'M05',
                  'M30',
                ].join('\n')
                const verify = review(text, s, s.stock)
                if (verify.alarm) throw Error(verify.alarm)
                s.addFile({ name: 'Practice-drilling.nc', text })
              })
            }
          >
            Create drill row
          </button>
        </div>
      </details>
      {message && <p className="workshop-notice">{message}</p>}
      <h3>
        Program review <small>{s.fileName}</small>
      </h3>
      <p className="spec-note">
        Run on a copy of the current stock. Time assumes nominal feed and rapid rates. Cutting energy and load
        are illustrative segment averages. This cannot qualify a real setup.
      </p>
      <button
        className="secondary"
        disabled={s.active}
        onClick={() =>
          act(() => {
            run(false)
            show(undefined)
            seek(0)
            const r = review(s.source, s, s.stock)
            revisionStep((i) => i + 1)
            show(r)
            seek(r.trace.length - 1)
          })
        }
      >
        Check program and collisions
      </button>
      {data && result && pos && (
        <>
          <b style={{ color: result.alarm ? '#b31d30' : '#126044' }}>
            {result.alarm || 'No modeled collision detected'}
          </b>
          <div className="spec-config">
            {Object.entries({
              'Planned time · s': data.plannedSeconds,
              'Cut time · s': data.cutSeconds,
              'Removed · cm³': data.removedCM3,
              'Peak removal · cm³/min': data.peakCM3min,
              'Power · kW': data.peakKW,
              'Torque · Nm': data.peakNm,
              'Rated power · %': data.peakRatedPercent,
              'Chip load · mm/tooth': data.peakMMtooth,
            }).map(([k, v]) => (
              <span key={k}>
                {k} <b>{fmt(v)}</b>
              </span>
            ))}
          </div>
          <svg
            viewBox="-235 -195 470 390"
            style={{ width: '100%', maxHeight: 230, background: '#112237', borderRadius: 8 }}
            aria-label="Tool path replay"
          >
            <rect
              x={-result.stock.halfX}
              y={-result.stock.halfY}
              width={result.stock.blank.width}
              height={result.stock.blank.depth}
              fill="#364961"
            />
            <polyline
              fill="none"
              stroke="#6cd4dc"
              strokeWidth="1"
              points={trace
                .slice(0, index + 1)
                .filter((_, i) => i === index || i % Math.max(1, Math.floor(index / 4000)) === 0)
                .map((p) => p.x + ',' + -p.y)
                .join(' ')}
            />
            <circle
              cx={pos.x}
              cy={-pos.y}
              r={TOOLS[pos.tool - 1]?.diameter / 2 || 4}
              fill={result.alarm && index === trace.length - 1 ? '#ff5663' : '#ffcf6e'}
            />
          </svg>
          <code>
            Line {pos.line} · T{pos.tool} · {pos.kind} · {fmt(pos.time, 2)} s<br />X {fmt(pos.x)} Y{' '}
            {fmt(pos.y)} Z {fmt(pos.z)} mm
          </code>
          <input
            aria-label="Motion segment"
            type="range"
            min={0}
            max={trace.length - 1}
            value={index}
            onChange={(e) => {
              run(false)
              seek(+e.target.value)
            }}
          />
          <div className="spec-config">
            <button
              className="secondary"
              onClick={() => {
                if (index === trace.length - 1) seek(0)
                run(!play)
              }}
            >
              {play ? 'Pause' : 'Replay segments'}
            </button>
            <button
              className="secondary"
              onClick={() =>
                download(
                  new Blob(
                    [
                      JSON.stringify(
                        { summary: data, alarm: result.alarm, blank: result.stock.blank, trace },
                        null,
                        2,
                      ),
                    ],
                    { type: 'application/json' },
                  ),
                  'SMM-review.json',
                )
              }
            >
              Export report
            </button>
          </div>
          <Section key={revision} result={result} s={s} />
        </>
      )}
      <h3>
        Probing and inspection <small>Stock coordinates · mm</small>
      </h3>
      <div className="spec-config">
        {['X', 'Y', 'Section Z'].map((a, i) => (
          <label key={a}>
            {a}
            <input
              style={{ padding: 8, minWidth: 0 }}
              type="number"
              step="0.25"
              value={xyz[i]}
              onChange={(e) => edit(xyz.map((n, j) => (i === j ? e.target.value : n)))}
            />
          </label>
        ))}
        <button
          className="secondary"
          onClick={() =>
            act(() => {
              const m = sample()
              const value = (n: number | null) => (n === null ? 'open' : fmt(n))
              set(
                m.kind +
                  ' · Z ' +
                  fmt(m.sample.z) +
                  ' · X span ' +
                  value(m.width) +
                  ' · Y span ' +
                  value(m.depth) +
                  ' · Center ' +
                  value(m.centerX) +
                  ', ' +
                  value(m.centerY) +
                  ' mm',
              )
            })
          }
        >
          Inspect section
        </button>
      </div>
      <p className="spec-note">
        Surface probes use a temporary virtual sensor with the active tool’s gauge length. XY measurements
        sample the current height map at section Z. The corner is the blank’s front left. Check compares
        length with the register plus wear within 0.1 mm.
      </p>
      <div className="spec-config">
        {(['surface', 'diameter', 'check', 'calibrate'] as const).map((id, i) => (
          <button key={id} className="secondary" disabled={locked} onClick={() => act(() => cycle(id))}>
            {['Probe G54 Z', 'Measure diameter', 'Check tool length', 'Calibrate OTS'][i]}
          </button>
        ))}
        {['Feature center', 'Left edge', 'Front edge', 'Blank corner'].map((name, i) => (
          <button
            key={name}
            className="secondary"
            disabled={locked}
            onClick={() =>
              act(() => {
                const m = sample(),
                  w = s.offsets.work[0]
                const a = [m.centerX, m.left, undefined, -s.stock.halfX][i],
                  b = [m.centerY, undefined, m.front, -s.stock.halfY][i]
                if (a === null || b === null) throw Error('No closed boundary at this section.')
                if (a !== undefined) w.x = s.stock.origin.x + a
                if (b !== undefined) w.y = s.stock.origin.y + b
                s.changed()
                set('G54 · X ' + fmt(w.x) + ' Y ' + fmt(w.y) + ' mm')
              })
            }
          >
            G54 · {name}
          </button>
        ))}
      </div>
      <p role="status" className="spec-note">
        {s.probeResult}
      </p>
      <button
        className="secondary"
        onClick={() =>
          act(() => {
            const measurements = sample()
            const model =
              s.reference?.kind === 'part'
                ? { name: s.reference.name, ...compare(s.stock, s.reference.vertices) }
                : undefined
            download(
              new Blob(
                [
                  JSON.stringify(
                    { units: 'mm', blank: s.stock.blank, sectionZ: z, measurements, model },
                    null,
                    2,
                  ),
                ],
                { type: 'application/json' },
              ),
              'SMM-inspection.json',
            )
          })
        }
      >
        Export inspection
      </button>
      <h3>View and playback</h3>
      <div className="spec-config">
        {(['ghost', 'section', 'smoothRapid'] as const).map((k, i) => (
          <button
            key={k}
            className="secondary"
            aria-pressed={s[k]}
            disabled={k === 'smoothRapid' && s.active}
            onClick={() => {
              s[k] = !s[k]
              s.changed()
              if (k !== 'smoothRapid') {
                s.setView(k === 'ghost' ? 'machine' : 'inside')
                s.close()
              }
            }}
          >
            {['Transparent shell', 'Section through stock', 'Eased rapids'][i]} · {s[k] ? 'On' : 'Off'}
          </button>
        ))}
        <button className="secondary" onClick={() => act(() => film(s))}>
          {recorder?.state === 'recording' ? 'Stop and save video' : 'Record 3D view'}
        </button>
      </div>
      <p className="spec-note">
        Return here to stop recording. Eased rapids use a cubic ramp with the same peak speed and 50% longer
        duration.
      </p>
      <h3>Workholding</h3>
      <p className="spec-note">
        The empty secondary vise is fixed at X −260 mm. Soft jaws replace both primary plates with 52 mm high
        blanks. Raise the cutter above the jaws before changing fixtures.
      </p>
      <div className="spec-config">
        {(['secondVise', 'softJaws'] as const).map((k, i) => (
          <button
            className="secondary"
            key={k}
            disabled={locked || s.physical.z + s.stock.top <= 125}
            onClick={() => {
              s.stock[k] = !s.stock[k]
              s.changed()
              show(undefined)
            }}
          >
            {['Second vise', 'Soft jaws'][i]} · {s.stock[k] ? 'On' : 'Off'}
          </button>
        ))}
      </div>
      <Models s={s} />
      <h3>
        Local setup <small>Settings, spindle rating and offsets</small>
      </h3>
      <div className="spec-config">
        <button
          className="secondary"
          disabled={locked}
          onClick={() =>
            act(() => {
              localStorage.setItem(key, JSON.stringify({ ...s.offsets, settings: s.settings, rpm: s.maxRpm }))
              set('Profile saved on this device.')
            })
          }
        >
          Save profile
        </button>
        <button
          className="secondary"
          disabled={locked}
          onClick={() =>
            act(() => {
              restore(s)
              set('Profile restored.')
            })
          }
        >
          Restore profile
        </button>
      </div>
    </>
  )
}
function CrashReplay({ crash }: { crash: NonNullable<Pendant['lastCrash']> }) {
  const { frames, reason } = crash
  const [cursor, seek] = useState(frames.length - 1)
  const [play, run] = useState(false)
  useEffect(() => {
    if (!play) return
    if (cursor >= frames.length - 1) {
      run(false)
      return
    }
    const id = setTimeout(() => seek(cursor + 1), 50)
    return () => clearTimeout(id)
  }, [cursor, play, frames])
  const f = frames[cursor]
  const end = frames[frames.length - 1]
  return (
    <>
      <h3>
        Last collision <small>{reason}</small>
      </h3>
      <svg
        aria-label="Collision history in XZ"
        viewBox="-230 -500 460 620"
        style={{ height: 185, width: '100%', background: '#122238', borderRadius: 6 }}
      >
        <path d="M-230 0 H230" stroke="#718192" strokeDasharray="6 4" />
        <polyline
          points={frames.map((p) => p.x + ',' + -p.z).join(' ')}
          fill="none"
          stroke="#73cfd8"
          strokeWidth="3"
        />
        <circle cx={end.x} cy={-end.z} r="10" fill="#ff4f56" />
        <circle cx={f.x} cy={-f.z} r="7" fill="#ffc461" />
      </svg>
      <code>
        T{f.tool} · Line {f.line} · {fmt(f.time, 2)} s · X {fmt(f.x)} Y {fmt(f.y)} Z {fmt(f.z)} mm
      </code>
      <input
        aria-label="Collision frame"
        type="range"
        min={0}
        max={frames.length - 1}
        value={cursor}
        onChange={(e) => {
          run(false)
          seek(+e.target.value)
        }}
      />
      <button
        className="secondary"
        onClick={() => {
          if (cursor === frames.length - 1) seek(0)
          run(!play)
        }}
      >
        {play ? 'Pause replay' : 'Replay collision'}
      </button>
    </>
  )
}
