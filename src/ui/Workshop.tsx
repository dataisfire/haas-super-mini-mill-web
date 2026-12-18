import {
  Box,
  Drill,
  ScanLine,
  SquareStack,
  Crosshair,
  FileCode2,
  FolderInput,
  ClipboardCheck,
  History,
  ChartNoAxesColumn,
  Gauge,
  Save,
  Aperture,
  Wrench,
  GraduationCap,
  Boxes,
} from 'lucide-react'
import { useState } from 'react'
import type { Pendant } from '../panel/pendant'
import { factoryTools, TOOLS, projection, fmt, type Tool, fluteLength } from '../cnc/machine'
import { fit, generate, job, toolError } from '../cnc/jobs'
import { ToolDiagram } from './ToolDiagram'
import { Inspection } from './Inspection'
import { actualTool } from '../cnc/dynamics'
import './workshop.css'
import { Service } from './Service'
import { Practice } from './Practice'
import { FixtureImport } from './FixtureImport'
import { Cam } from './Cam'
import { Probe, Calibration } from './Probe'
import { Workholding } from './Workholding'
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
  example,
}: {
  title: string
  value: number | undefined
  change: (v: number) => void
  example?: number
}) {
  return (
    <label>
      {title}
      <input
        type="number"
        step="any"
        placeholder={
          example !== undefined && Number.isFinite(example)
            ? 'Auto · ' + Number(example.toFixed(3))
            : undefined
        }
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
  const problem = toolError(tool)
  function dimension(name: 'shankDiameter' | 'cutLength' | 'pointAngle', v: number) {
    update({ ...tool, holder: tool.holder ?? 'ER32', [name]: Number.isFinite(v) ? v : undefined })
  }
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
                hand: e.target.value === 'Tap' ? 'right' : undefined,
                cutLength: undefined,
                shankDiameter: undefined,
                pointAngle: undefined,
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
        {tool.kind !== 'Slot Mill' && (
          <>
            <NumberField
              title="Cut length (mm)"
              value={tool.cutLength}
              example={fluteLength(tool, id)}
              change={(v) => dimension('cutLength', v)}
            />
            <NumberField
              title="Shank Ø (mm)"
              value={tool.shankDiameter}
              example={tool.diameter}
              change={(v) => dimension('shankDiameter', v)}
            />
          </>
        )}
        {tool.kind === 'Drill' && (
          <NumberField
            title="Point angle (°)"
            value={tool.pointAngle}
            example={140}
            change={(v) => dimension('pointAngle', v)}
          />
        )}
        {tool.kind === 'Tap' && (
          <label>
            Tap hand
            <select
              value={tool.hand ?? 'right'}
              onChange={(e) => update({ ...tool, hand: e.target.value as Tool['hand'] })}
            >
              <option value="right">Right · G84</option>
              <option value="left">Left · G74</option>
            </select>
          </label>
        )}
        {tool.kind === 'Tap' && (
          <NumberField
            title="Thread pitch (mm/rev)"
            value={tool.pitch ?? 1}
            change={(pitch) => update({ ...tool, pitch })}
          />
        )}
      </div>
      {problem ? <p role="alert">{problem}</p> : <ToolDiagram tool={tool} id={id} />}
      {(tool.kind === 'Tap' || tool.kind === 'Slot Mill') && (
        <p className="run-note">
          {tool.kind === 'Tap' &&
            'Use G74 or G84 with a matching pitch and a pre-drilled pilot. The stock shows an approximate thread envelope.'}
          {tool.kind === 'Slot Mill'
            ? 'The slot cutter has a 4 mm head and a neck 40% of its diameter. Enter through a cleared opening.'
            : ''}
        </p>
      )}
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
        Applying fits a fresh edge, writes H and D and clears wear for T{id}. Turning off wear leaves existing
        damage in place.
      </small>
      <div className="review-track">
        <button onClick={() => update({ ...factoryTools[id - 1] })}>Factory dimensions</button>
        <button
          className="primary-action"
          disabled={!s.canConfigure || !!problem}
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
const groups = [
  {
    name: 'Setup',
    items: [
      ['Workholding', SquareStack],
      ['Tooling', Drill],
      ['Fixture CAD', Box],
      ['Probe', Crosshair],
    ],
  },
  {
    name: 'Program',
    items: [
      ['Fusion', FolderInput],
      ['VPS', FileCode2],
      ['Verify', ClipboardCheck],
    ],
  },
  {
    name: 'Results',
    items: [
      ['Inspect', ScanLine],
      ['Replay', History],
      ['Report', ChartNoAxesColumn],
    ],
  },
  {
    name: 'Machine',
    items: [
      ['Calibrate', Gauge],
      ['Service', Wrench],
      ['Practice', GraduationCap],
      ['Camera', Aperture],
      ['Save / load', Save],
    ],
  },
] as const
export function Workshop({ s }: Props) {
  const [tab, select] = useState(
    s.practice !== undefined
      ? 'Practice'
      : s.collision
        ? 'Replay'
        : s.alarm && /supply|lubricant|coolant flow|low coolant/i.test(s.alarm)
          ? 'Service'
          : 'Inspect',
  )
  return (
    <div className="workshop">
      <nav aria-label="Workshop pages">
        {groups.map(({ name, items }) => (
          <div key={name}>
            <strong>{name}</strong>
            {items.map(([t, Icon]) => (
              <button aria-pressed={tab === t} key={t} onClick={() => select(t)}>
                <Icon aria-hidden size={16} />
                {t}
              </button>
            ))}
          </div>
        ))}
      </nav>
      <label className="workshop-switch">
        <Boxes size={18} />
        Workshop page
        <select value={tab} onChange={(e) => select(e.target.value)}>
          {groups.map(({ name, items }) => (
            <optgroup label={name} key={name}>
              {items.map(([t]) => (
                <option key={t}>{t}</option>
              ))}
            </optgroup>
          ))}
        </select>
      </label>
      <div className="workshop-pane" key={tab}>
        <div className="workshop-heading">
          <h3>{tab}</h3>
          <span title={s.fileName}>{s.fileName}</span>
          <strong>
            Op {s.stock.operations.length + 1} · G{s.modal.wcs}
          </strong>
        </div>
        {tab === 'Service' ? (
          <Service s={s} />
        ) : tab === 'Practice' ? (
          <Practice s={s} />
        ) : tab === 'Fixture CAD' ? (
          <FixtureImport s={s} />
        ) : tab === 'Fusion' ? (
          <Cam s={s} />
        ) : tab === 'Probe' ? (
          <Probe s={s} />
        ) : tab === 'Calibrate' ? (
          <Calibration s={s} />
        ) : tab === 'Verify' ? (
          <Verify s={s} />
        ) : tab === 'Report' ? (
          <ReportView report={s.dynamics.report} />
        ) : tab === 'Inspect' || tab === 'Replay' ? (
          <Inspection key={tab} s={s} replay={tab === 'Replay'} />
        ) : tab === 'Tooling' ? (
          <Tooling s={s} />
        ) : tab === 'Workholding' ? (
          <Workholding s={s} />
        ) : tab === 'VPS' ? (
          <Templates s={s} />
        ) : tab === 'Save / load' ? (
          <Store s={s} />
        ) : (
          <>
            <p>
              Use a slow orbit, brighter reflections and longer camera transitions in the 3D views. Drag to
              stop the orbit. Top view stays fixed for inspection.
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
    </div>
  )
}
