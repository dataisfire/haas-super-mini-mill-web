import { bodyDiameter, workLabel } from '../cnc/machine'
import { eugeneTools, libraryTool, referenceName } from '../cnc/toolLibrary'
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
import { useState, useEffect } from 'react'
import { encodeProject, decodeProject, projectNames } from '../cnc/projects'
import { restoreJob } from '../cnc/jobs'
import type { Pendant } from '../panel/pendant'
import { factoryTools, TOOLS, projection, fmt, type Tool, fluteLength } from '../cnc/machine'
import { fit, job, toolError } from '../cnc/jobs'
import { VPS } from './eugene/VPS'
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
  readOnly = false,
}: {
  title: string
  value: number | undefined
  change: (v: number) => void
  example?: number
  readOnly?: boolean
}) {
  return (
    <label>
      {title}
      <input
        type="number"
        step="any"
        readOnly={readOnly}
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
  const fixed = tool.reference === 1
  function dimension(name: 'shankDiameter' | 'cutLength' | 'pointAngle', v: number) {
    update({ ...tool, holder: tool.holder ?? 'ER32', [name]: Number.isFinite(v) ? v : undefined })
  }
  const health = s.dynamics.rack[id - 1],
    physical = actualTool(id, s.dynamics.rack)!
  return (
    <>
      <label className="eugene-catalog">
        Eugene tool library · T10–T24 preloaded for new setups
        <select
          aria-label="Eugene tool library"
          value={tool.reference ?? ''}
          onChange={(e) => {
            if (e.target.value !== '') update(libraryTool(Number(e.target.value)))
          }}
        >
          <option value="">Choose a reference assembly</option>
          {eugeneTools.map((t) => (
            <option key={t.id} value={t.id}>
              {t.id + 1} · {t.name}
            </option>
          ))}
        </select>
      </label>
      <div className="job-fields">
        <ToolSelect id={id} select={select} />
        <label>
          CT40 holder
          <select
            value={tool.reference !== undefined ? 'source' : (tool.holder ?? 'ER32')}
            onChange={(e) => {
              const next = {
                ...tool,
                holder: e.target.value as Tool['holder'],
                reference: undefined,
                name: undefined,
                flatRadius: undefined,
                gauge: undefined,
                holderSteps: undefined,
              }
              update({ ...next, length: projection(next) + distance })
            }}
          >
            {tool.reference !== undefined && (
              <option value="source" disabled>
                {referenceName(tool.reference)}
              </option>
            )}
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
                reference: undefined,
                name: undefined,
                flatRadius: undefined,
                gauge: undefined,
                holderSteps: undefined,
                pitch: e.target.value === 'Tap' ? (tool.pitch ?? 1) : undefined,
                hand: e.target.value === 'Tap' ? 'right' : undefined,
                cutLength: undefined,
                shankDiameter: undefined,
                pointAngle: undefined,
                holder: tool.holder ?? 'ER32',
              })
            }
          >
            {[
              'End Mill',
              'Ball Mill',
              'Drill',
              'Slot Mill',
              'Tap',
              'Face Mill',
              'Chamfer Mill',
              'Spot Drill',
              'Reamer',
            ].map((k) => (
              <option key={k}>{k}</option>
            ))}
          </select>
        </label>
        <NumberField
          readOnly={fixed}
          title="Diameter (mm)"
          value={tool.diameter}
          change={(diameter) => update({ ...tool, diameter, holder: tool.holder ?? 'ER32' })}
        />
        <NumberField
          readOnly={fixed}
          title="Stickout (mm)"
          value={+distance.toFixed(4)}
          change={(v) => update({ ...tool, length: projection(tool) + v, holder: tool.holder ?? 'ER32' })}
        />
        <NumberField
          readOnly={fixed}
          title="Flutes"
          value={tool.flutes}
          change={(flutes) => update({ ...tool, flutes, holder: tool.holder ?? 'ER32' })}
        />
        {tool.kind === 'End Mill' && (
          <label>
            <input
              type="checkbox"
              checked={!!tool.threadMill}
              onChange={(ev) => update({ ...tool, threadMill: ev.target.checked })}
            />
            Show internal thread on full G17 helix
          </label>
        )}
        {tool.kind !== 'Slot Mill' && (
          <>
            <NumberField
              readOnly={fixed}
              title="Cut length (mm)"
              value={tool.cutLength}
              example={fluteLength(tool, id)}
              change={(v) => dimension('cutLength', v)}
            />
            <NumberField
              readOnly={fixed}
              title={fixed ? 'Body clearance Ø (mm)' : 'Shank Ø (mm)'}
              value={fixed ? bodyDiameter(tool) : tool.shankDiameter}
              example={tool.diameter}
              change={(v) => dimension('shankDiameter', v)}
            />
          </>
        )}
        {['Drill', 'Spot Drill', 'Chamfer Mill'].includes(tool.kind) && (
          <NumberField
            title="Point angle (°)"
            value={tool.pointAngle}
            example={tool.kind === 'Drill' ? 140 : 90}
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
function Store({ s }: Props) {
  const [name, rename] = useState('setup'),
    [names, list] = useState<string[]>([])
  useEffect(() => {
    void projectNames()
      .then(list)
      .catch(() => {})
  }, [])
  function downloadProject() {
    try {
      const url = URL.createObjectURL(new Blob([encodeProject(s)], { type: 'application/json' }))
      const anchor = document.createElement('a')
      anchor.href = url
      anchor.download = (name.trim() || 'setup') + '.smm.json'
      anchor.click()
      setTimeout(() => URL.revokeObjectURL(url), 5000)
    } catch (err) {
      set(String(err))
    }
  }
  async function loadFile(f: File) {
    wait(true)
    try {
      if (f.size > 64000000) throw Error('Project exceeds 64 MB.')
      const saved = decodeProject(await f.text())
      if (!s.canConfigure || !s.homed || s.viseOpen || s.practice !== undefined)
        throw Error('Return to idle and clamp the vise before importing.')
      restoreJob(s, saved)
      rename(f.name.replace(/\.smm\.json$/i, ''))
      set('Imported with Z retracted. Save setup to keep a local copy.')
    } catch (err) {
      set(String(err))
    } finally {
      wait(false)
    }
  }
  const [msg, set] = useState(''),
    [busy, wait] = useState(false)
  async function run(save: boolean) {
    wait(true)
    try {
      await job(s, save, name.trim() || 'setup')
      if (save) list(await projectNames())
      set(save ? 'Setup saved on this device.' : 'Loaded with Z retracted.')
    } catch (e) {
      set(String(e))
    } finally {
      wait(false)
    }
  }
  return (
    <>
      <div className="v2-card">
        <b>Project library</b>
        <label>
          Project name
          <input maxLength={64} value={name} onChange={(e) => rename(e.target.value)} />
        </label>
        <label>
          Saved here
          <select value={names.includes(name) ? name : ''} onChange={(e) => rename(e.target.value)}>
            <option value="">New project</option>
            {names.map((n) => (
              <option key={n}>{n}</option>
            ))}
          </select>
        </label>
        <small>
          Save replaces that name. Load or import replaces this session and clears replay. Only open trusted
          simulator files.
        </small>
        <div className="review-track">
          <button
            disabled={busy || !s.canConfigure || s.viseOpen || s.practice !== undefined || s.workProbeMounted}
            onClick={downloadProject}
          >
            Export project
          </button>
          <label className="upload">
            Import project
            <input
              aria-label="Import project"
              type="file"
              accept=".json"
              disabled={busy}
              onChange={(ev) => {
                const f = ev.target.files?.[0]
                if (f) void loadFile(f)
                ev.target.value = ''
              }}
            />
          </label>
        </div>
      </div>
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
    s.workshopTab ??
      (s.practice !== undefined
        ? 'Practice'
        : s.collision
          ? 'Replay'
          : s.alarm && /supply|lubricant|coolant flow|low coolant/i.test(s.alarm)
            ? 'Service'
            : 'Inspect'),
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
            Op {s.stock.operations.length + 1} · {workLabel(s.modal.wcs)}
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
          <VPS s={s} />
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
