import { freeze, launchTrace } from '../scene/pathTrace'
import { useState, useEffect, useRef } from 'react'
import { Camera, Wind, X } from 'lucide-react'
import { TOOLS, SMM, fmt, pad } from '../cnc/machine'
import { fit } from '../cnc/jobs'
import type { Pendant } from '../panel/pendant'
import './realism.css'

export function CameraTools({ s }: { s: Pendant }) {
  const [open, show] = useState(false)
  const r = s.realism
  return (
    <>
      <button
        aria-label="Camera and air tools"
        title="Camera and air tools"
        aria-expanded={open}
        onClick={() => show(!open)}
      >
        <Camera />
      </button>
      {open && (
        <div
          className="lens-panel soft"
          role="group"
          aria-label="Cut inspection"
          onKeyDown={(e) => {
            if (e.key === 'Escape') show(false)
          }}
        >
          <header>
            Cut inspection
            <button aria-label="Close camera tools" onClick={() => show(false)}>
              <X />
            </button>
          </header>
          {(['normal', 'macro', 'spindle'] as const).map((lens, i) => (
            <button
              key={lens}
              aria-pressed={s.view === 'tool' && r.lens === lens}
              onClick={() => {
                r.lens = lens
                r.air = false
                s.setView('tool')
              }}
            >
              {['Workpiece', 'Macro cut', 'Follow spindle'][i]}
            </button>
          ))}
          <div className="lens-speed">
            {[0.1, 0.25, 1].map((speed) => (
              <button
                key={speed}
                aria-pressed={s.speed === speed}
                onClick={() => {
                  s.speed = speed
                  s.changed()
                }}
              >
                {speed}×
              </button>
            ))}
          </div>
          <div className="cut-meter">
            <span>
              Spindle load <b>{fmt(s.dynamics.current.load, 1)}%</b>
            </span>
            <span>
              Chatter estimate <b>{Math.round(s.chatter * 100)}%</b>
            </span>
            <progress max={1} value={s.chatter} aria-label="Estimated chatter" />
          </div>
          <button
            disabled={!s.airReady}
            aria-pressed={r.air}
            onClick={() => {
              r.air = !r.air
              if (r.air) {
                r.lens = 'normal'
                s.setView('tool')
              }
              s.changed()
            }}
          >
            <Wind />
            Air gun
          </button>
          <small>
            {r.air
              ? 'Click the workpiece, vise or table to blow chips away.'
              : s.airReady
                ? 'Select Air gun to clear a spot.'
                : 'Stop the cycle, spindle and outputs to use air.'}
          </small>
          <div className="photo-options">
            <label>
              <input
                type="checkbox"
                checked={r.adaptive}
                onChange={(ev) => {
                  r.adaptive = ev.target.checked
                  s.changed()
                }}
              />
              Adaptive resolution
            </label>
            <label>
              <input
                type="checkbox"
                checked={r.blur}
                disabled={s.view === 'top'}
                onChange={(ev) => {
                  r.blur = ev.target.checked
                  s.changed()
                }}
              />
              Depth of field
            </label>
            <label>
              <input
                type="checkbox"
                checked={r.finePhoto}
                onChange={(ev) => {
                  r.finePhoto = ev.target.checked
                  s.changed()
                }}
              />
              Fine detail · refractive glass
            </label>
            <button
              onClick={() => {
                r.photo = true
                s.changed()
              }}
            >
              Save PNG · {r.finePhoto ? 3840 : 2560} px
            </button>
            <PathExposure s={s} />
          </div>
        </div>
      )}
    </>
  )
}

export function PhysicalService({ s, locked }: { s: Pendant; locked: boolean }) {
  const r = s.realism
  const available = TOOLS.map((_, i) => i + 1).filter((n) => n !== s.modal.tool && !s.pockets.includes(n))
  const [id, select] = useState(0)
  const selected = available.includes(id) ? id : available[0]
  const [error, report] = useState('')
  const broken = s.dynamics.rack.findIndex((h) => h.broken > 0)
  const canChange = !locked && s.canConfigure && !s.actualRpm && !s.viseOpen && !s.workProbeMounted
  const last = r.lastImpact
  const tank = s.utilities.tank / SMM.coolantL
  return (
    <div className="machine-care">
      <section>
        <b>Spindle thermal state</b>
        <strong>{fmt(20 + r.rise, 1)} °C</strong>
        <small>Estimated growth {fmt(r.growth * 1000, 1)} µm · ambient 20 °C</small>
        <label>
          <input
            type="checkbox"
            checked={r.applyGrowth}
            disabled={!canChange}
            onChange={(e) => {
              r.applyGrowth = e.target.checked
              s.changed()
            }}
          />{' '}
          Apply growth to tool length
        </label>
        <small>Running the spindle adds heat. Resting lets it cool.</small>
      </section>
      <section>
        <b>Coolant reservoir</b>
        <strong>
          {fmt(s.utilities.tank, 1)} / {SMM.coolantL} L
        </strong>
        <div className="tank-level" aria-hidden>
          <div style={{ width: tank * 100 + '%' }} />
        </div>
        <small>
          {Math.round(tank * 100)}% full · {fmt(s.utilities.filter, 1)}% filter blockage
        </small>
        <small>Chip fragments recut since cleanup · {r.recuts}</small>
        <small>Surface residue {Math.round(r.soil * 100)}% · use Clear chips and coolant to clean.</small>
      </section>
      <section>
        <b>Hand rack</b>
        <strong>{s.modal.tool ? 'T' + pad(s.modal.tool) : 'Empty spindle'}</strong>
        {s.modal.tool === 0 && (
          <select aria-label="Hand rack tool" value={selected ?? 0} onChange={(e) => select(+e.target.value)}>
            {available.map((n) => (
              <option key={n} value={n}>
                T{pad(n)} · {TOOLS[n - 1].kind}
              </option>
            ))}
          </select>
        )}
        <button
          disabled={!canChange || (!s.modal.tool && !selected)}
          onClick={() => {
            s.setMode('MDI')
            const ok = s.manualTool(selected)
            report(ok ? '' : s.notice || 'Check tool and setup clearance.')
          }}
        >
          {s.modal.tool ? 'Unload to hand rack' : 'Load from hand rack'}
        </button>
        <small>Uses MDI and TOOL RELEASE. Magazine tools stay in their pockets.</small>
      </section>
      <section>
        <b>Crash training</b>
        <label>
          <input
            type="checkbox"
            disabled={!canChange}
            checked={r.impacts}
            onChange={(e) => {
              r.impacts = e.target.checked
              s.changed()
            }}
          />{' '}
          Simulate impact damage
        </label>
        <small>Direct cutter collisions can break an edge or dent the blank. Reset retains damage.</small>
        {last && (
          <small>
            Last impact · T{pad(last.tool)} lost {fmt(last.lost, 2)} mm · dent {fmt(last.volume, 2)} mm³
          </small>
        )}
        {broken >= 0 && (
          <>
            <small>Reset the alarm and retract to clearance before fitting a new edge.</small>
            <button
              disabled={!canChange}
              onClick={() => {
                try {
                  fit(s, broken + 1, TOOLS[broken])
                  report('')
                } catch (e) {
                  report((e as Error).message)
                }
              }}
            >
              Refit T{pad(broken + 1)} and reset H/D
            </button>
          </>
        )}
      </section>
      {error && <p role="alert">{error}</p>}
    </div>
  )
}

function PathExposure({ s }: { s: Pendant }) {
  const ref = useRef<HTMLCanvasElement>(null),
    worker = useRef<ReturnType<typeof launchTrace> | null>(null)
  const [width, setWidth] = useState(480),
    [samples, setSamples] = useState(4)
  const [status, setStatus] = useState(''),
    [running, live] = useState(false)
  const stop = () => {
    s.realism.traceRequest = undefined
    worker.current?.terminate()
    worker.current = null
  }
  useEffect(() => stop, [s])
  const start = () => {
    live(true)
    setStatus('Building scene…')
    s.realism.traceRequest = (scene, cam) => {
      try {
        worker.current = launchTrace(freeze(scene, cam, width, samples), ref.current!, (label, done) => {
          setStatus(label)
          if (done) live(false)
        })
      } catch {
        setStatus('Unable to render. Try a smaller image.')
        live(false)
      }
    }
    s.changed()
  }
  return (
    <details className="exposure">
      <summary>Progressive path tracing</summary>
      <p>Adaptive sampling at 16 or 64 samples. Edge-aware filtering on all stills. Keep this panel open.</p>
      <label>
        Width
        <select disabled={running} value={width} onChange={(e) => setWidth(Number(e.target.value))}>
          {[480, 1280, 2560, 3840].map((w) => (
            <option key={w} value={w}>
              {w === 3840 ? '4K UHD · 3840 × 2160' : w + ' px'}
            </option>
          ))}
        </select>
      </label>
      <label>
        Samples
        <select disabled={running} value={samples} onChange={(e) => setSamples(Number(e.target.value))}>
          {[1, 4, 16, 64].map((n) => (
            <option key={n} value={n}>
              {n}
              {n > 4 ? ' · adaptive' : ''}
            </option>
          ))}
        </select>
      </label>
      <button
        onClick={
          running
            ? () => {
                stop()
                live(false)
                setStatus('Cancelled')
              }
            : start
        }
      >
        {running ? 'Cancel render' : 'Trace still'}
      </button>
      <canvas aria-label="Progressive render" ref={ref} hidden={!status} />
      <small>{status}</small>
      {status.startsWith('Pass') && !running && (
        <button
          onClick={() => {
            ref.current?.toBlob((blob) => {
              if (!blob) return
              const a = document.createElement('a')
              a.href = URL.createObjectURL(blob)
              a.download = 'Super-Mini-Mill-traced.png'
              a.click()
              setTimeout(() => URL.revokeObjectURL(a.href), 10000)
            })
          }}
        >
          Save traced PNG
        </button>
      )}
    </details>
  )
}
