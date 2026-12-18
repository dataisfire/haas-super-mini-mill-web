import { useState } from 'react'
import type { Pendant } from '../panel/pendant'
import { factoryTools, TOOLS, projection, fmt, type Tool } from '../cnc/machine'
import { fit, generate, job } from '../cnc/jobs'
import { Inspection } from './Inspection'
import { actualTool } from '../cnc/dynamics'
import './workshop.css'
import { ReportView, Verify } from './Report'

type Props = { s: Pendant }
function ToolSelect({ id, select }: { id: number; select: (n: number) => void }) {
  return (
    <label>
      Tool
      <select value={id} onChange={(e) => select(+e.target.value)}>
        {TOOLS.map((t, i) => (
          <option key={i} value={i + 1}>
            T{i + 1} · {t.kind} Ø{t.diameter}
          </option>
        ))}
      </select>
    </label>
  )
}
function NumberField({
  title,
  value,
  change,
}: {
  title: string
  value: number
  change: (v: number) => void
}) {
  return (
    <label>
      {title}
      <input
        type="number"
        step="any"
        value={Number.isFinite(value) ? value : ''}
        onChange={(e) => change(e.target.valueAsNumber)}
      />
    </label>
  )
}
function Tooling({ s }: Props) {
  const [id, choose] = useState(s.modal.tool || 1)
  const [tool, update] = useState<Tool>({ ...TOOLS[id - 1] })
  const [msg, report] = useState('')
  const select = (n: number) => {
    choose(n)
    update({ ...TOOLS[n - 1] })
    report('')
  }
  const distance = tool.length - projection(tool)
  const health = s.dynamics.rack[id - 1],
    physical = actualTool(id, s.dynamics.rack)!
  return (
    <>
      <div className="job-fields">
        <ToolSelect id={id} select={select} />
        <label>
          CT40 holder
          <select
            value={tool.holder ?? 'ER32'}
            onChange={(e) => {
              const next = { ...tool, holder: e.target.value as Tool['holder'] }
              update({ ...next, length: projection(next) + distance })
            }}
          >
            <option value="ER32">04-0010 · ER32 · 63.5 mm</option>
            <option value="ER25">04-0008 · ER25 · 63.5 mm</option>
            <option value="ER25L">04-0009 · ER25 · 101.6 mm</option>
          </select>
        </label>
        <label>
          Cutter
          <select
            value={tool.kind}
            onChange={(e) =>
              update({
                ...tool,
                kind: e.target.value as Tool['kind'],
                pitch: e.target.value === 'Tap' ? (tool.pitch ?? 1) : undefined,
                holder: tool.holder ?? 'ER32',
              })
            }
          >
            {['End Mill', 'Ball Mill', 'Drill', 'Slot Mill', 'Tap'].map((k) => (
              <option key={k}>{k}</option>
            ))}
          </select>
        </label>
        <NumberField
          title="Diameter (mm)"
          value={tool.diameter}
          change={(diameter) => update({ ...tool, diameter, holder: tool.holder ?? 'ER32' })}
        />
        <NumberField
          title="Stickout (mm)"
          value={+distance.toFixed(4)}
          change={(v) => update({ ...tool, length: projection(tool) + v, holder: tool.holder ?? 'ER32' })}
        />
        <NumberField
          title="Flutes"
          value={tool.flutes}
          change={(flutes) => update({ ...tool, flutes, holder: tool.holder ?? 'ER32' })}
        />
        {tool.kind === 'Tap' && (
          <NumberField
            title="Thread pitch (mm/rev)"
            value={tool.pitch ?? 1}
            change={(pitch) => update({ ...tool, pitch })}
          />
        )}
      </div>
      <p>
        Gauge length {fmt(tool.length, 2)} mm. Applying updates H and D and clears wear for T{id}.{' '}
        {tool.kind === 'Tap' &&
          'Use G74 or G84 with a matching pitch and a pre-drilled pilot. The stock shows an approximate thread envelope.'}
        {tool.kind === 'Slot Mill'
          ? 'The slot cutter has a 4 mm head and a neck 40% of its diameter. Enter through a cleared opening.'
          : ''}
      </p>
      <div className="edge-status">
        <div>
          <strong>
            T{id} ·{' '}
            {health.broken ? 'Broken edge' : fmt((1 - health.used) * 100, 1) + '% estimated life left'}
          </strong>
          <progress
            max="1"
            value={health.broken ? 0 : 1 - health.used}
            aria-label="Estimated remaining tool life"
          />
          <small>
            Fitted length {fmt(physical.length)} mm · Ø {fmt(physical.diameter)} mm ·{' '}
            {fmt(health.seconds / 60, 2)} min in cut
          </small>
        </div>
        <label>
          <input
            type="checkbox"
            checked={s.dynamics.wear}
            disabled={!s.canConfigure}
            onChange={(e) => {
              s.dynamics.wear = e.target.checked
              s.changed()
            }}
          />{' '}
          Wear and breakage
        </label>
      </div>
      <small>
        Applying an assembly installs a fresh edge. Disabling wear stops further wear and breakage. Existing
        damage remains.
      </small>
      <div className="review-track">
        <button onClick={() => update({ ...factoryTools[id - 1] })}>Factory dimensions</button>
        <button
          disabled={!s.canConfigure}
          onClick={() => {
            try {
              fit(s, id, tool)
              report('T' + id + ' updated.')
            } catch (e) {
              report(String(e))
            }
          }}
        >
          Apply assembly
        </button>
        <span role="status">{msg}</span>
      </div>
    </>
  )
}
function Fixture({ s }: Props) {
  const b = s.stock.blank
  const [shift, x] = useState(b.shift ?? 0),
    [parallel, h] = useState(b.parallel ?? 39),
    [liner, d] = useState(b.liner ?? 0)
  const [error, report] = useState('')
  function clamp() {
    const prev = s.stock
    const profile = { ...b, name: prev.imported, heights: prev.heights, layers: prev.layers }
    if (!s.replaceStock({ ...b, shift, parallel, liner }, profile)) return report(s.message)
    s.stock.removed = prev.removed
    s.stock.marks.set(prev.marks)
    s.stock.through = prev.through
    s.setView('inside')
    s.close()
  }
  return (
    <>
      <p>
        Reposition the mounted part on the single Haas vise. Both jaw plates receive matching liners. Your
        existing cuts and G54 registers stay in place. Recheck your datum after clamping.
      </p>
      <div className="job-fields">
        <NumberField title="X offset (±40 mm)" value={shift} change={x} />
        <NumberField title="Parallels (30–41 mm)" value={parallel} change={h} />
        <NumberField title="Jaw liners (0–10 mm)" value={liner} change={d} />
      </div>
      <div className="review-track">
        <button
          disabled={!!s.setupBlock()}
          onClick={() => {
            s.toggleVise()
            report(s.viseOpen ? 'Vise open' : 'Vise closed')
          }}
        >
          {s.viseOpen ? 'Close vise' : 'Open vise'}
        </button>
        <button disabled={!s.viseOpen} onClick={clamp}>
          Clamp setup
        </button>
        <span role="status">
          {error || s.setupBlock() || 'Jaw engagement ' + fmt(44.5 - parallel, 1) + ' mm'}
        </span>
      </div>
    </>
  )
}
function Templates({ s }: Props) {
  const [kind, pick] = useState('Pocket'),
    [id, select] = useState(1)
  const [values, edit] = useState([60, 32, 4, 420, 3500, 6])
  const [w, h, depth, feed, rpm, count] = values
  let code = '',
    error = ''
  try {
    code = generate(s, kind, id, w, h, depth, feed, rpm, count)
  } catch (e) {
    error = String(e)
  }
  return (
    <>
      <div className="job-fields">
        <label>
          VPS practice template
          <select
            value={kind}
            onChange={(e) => {
              pick(e.target.value)
              select(e.target.value === 'Pocket' ? 1 : 2)
            }}
          >
            {['Pocket', 'Bolt circle', 'Hole row'].map((t) => (
              <option key={t}>{t}</option>
            ))}
          </select>
        </label>
        <ToolSelect id={id} select={select} />
        {[
          kind === 'Pocket' ? 'Width (mm)' : kind === 'Hole row' ? 'Span (mm)' : 'Pitch diameter (mm)',
          'Height (mm)',
          'Depth (mm)',
          'Feed (mm/min)',
          'Spindle RPM',
          'Holes',
        ].map((title, i) =>
          (i === 1 && kind !== 'Pocket') || (i === 5 && kind === 'Pocket') ? null : (
            <NumberField
              key={i}
              title={title}
              value={values[i]}
              change={(v) => edit(values.map((n, j) => (i === j ? v : n)))}
            />
          ),
        )}
      </div>
      <p>
        Centered on G54, Z zero at stock top. Output in {s.unit}. Check the tool, offsets and path in Graphics
        before starting.
      </p>
      {error ? <p role="alert">{error}</p> : <pre>{code}</pre>}
      <button
        disabled={!code || !s.canConfigure}
        onClick={() => s.addFile({ name: 'O07001.nc', text: code })}
      >
        Add to programs
      </button>
    </>
  )
}
function Store({ s }: Props) {
  const [msg, set] = useState(''),
    [busy, wait] = useState(false)
  async function run(save: boolean) {
    wait(true)
    try {
      await job(s, save)
      set(save ? 'Setup saved on this device.' : 'Loaded with Z retracted.')
    } catch (e) {
      set(String(e))
    } finally {
      wait(false)
    }
  }
  return (
    <>
      <p>
        One saved setup per browser and site. Save replaces the previous snapshot. Load replaces this
        session’s stock, tools, offsets, settings and program library with the saved copy. Motion and replay
        history are cleared.
      </p>
      <div className="review-track">
        <button disabled={busy} onClick={() => void run(true)}>
          Save setup
        </button>
        <button disabled={busy} onClick={() => void run(false)}>
          Load setup
        </button>
      </div>
      <span role="status">{msg}</span>
    </>
  )
}
export function Workshop({ s }: Props) {
  const [tab, select] = useState(s.collision ? 'Replay' : 'Inspect')
  return (
    <div className="workshop">
      <nav>
        {[
          'Inspect',
          'Replay',
          'Verify',
          'Report',
          'Tooling',
          'Workholding',
          'VPS',
          'Save / load',
          'Camera',
        ].map((t) => (
          <button aria-pressed={tab === t} key={t} onClick={() => select(t)}>
            {t}
          </button>
        ))}
      </nav>
      {tab === 'Verify' ? (
        <Verify s={s} />
      ) : tab === 'Report' ? (
        <ReportView report={s.dynamics.report} />
      ) : tab === 'Inspect' || tab === 'Replay' ? (
        <Inspection key={tab} s={s} replay={tab === 'Replay'} />
      ) : tab === 'Tooling' ? (
        <Tooling s={s} />
      ) : tab === 'Workholding' ? (
        <Fixture s={s} />
      ) : tab === 'VPS' ? (
        <Templates s={s} />
      ) : tab === 'Save / load' ? (
        <Store s={s} />
      ) : (
        <>
          <p>
            Use a slow orbit, brighter reflections and longer camera transitions in the 3D views. Drag to stop
            the orbit. Top view stays fixed for inspection.
          </p>
          <button
            onClick={() => {
              s.cinematic = !s.cinematic
              s.setView('inside')
              s.close()
            }}
          >
            {s.cinematic ? 'Disable' : 'Enable'} cinematic camera
          </button>
        </>
      )}
    </div>
  )
}
