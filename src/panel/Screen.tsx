import { workLabel, workId } from '../cnc/machine'
import { VPS } from '../ui/eugene/VPS'
import { Alarms, Macros, Tabs } from './Registers'
import { SETTINGS } from '../cnc/settings'
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import {
  CirclePause,
  CirclePlay,
  Droplets,
  LockKeyhole,
  Maximize2,
  MoveHorizontal,
  Square,
} from 'lucide-react'
import { type Pendant, offsetFields } from './pendant'
import { activeCodes, type Plan } from '../cnc/planner'
import { AXES, fmt, clock, pad, point, SMM, subtract, tip, TOOLS, type Point } from '../cnc/machine'
import './screen.css'

type Props = { s: Pendant }
const titles = {
  program: 'Active Program',
  position: 'Positions',
  current: 'Current Commands',
  offset: 'Offsets',
  alarms: 'Alarms',
  diagnostic: 'Diagnostics',
  list: 'List Program',
  graphics: 'Graphics',
  setting: 'Settings',
}
const modes = {
  MEM: 'Operation: MEM',
  MDI: 'Edit: MDI',
  JOG: 'Setup: JOG',
  ZERO: 'Setup: ZERO',
  EDIT: 'Edit: EDIT',
  LIST: 'Edit: LIST',
}
const desc: Record<string, string> = {
  G00: 'Rapid Motion',
  G01: 'Linear Feed',
  G02: 'CW Arc',
  G03: 'CCW Arc',
  G17: 'XY Plane',
  G18: 'XZ Plane',
  G19: 'YZ Plane',
  G20: 'Inches',
  G21: 'Metric',
  G90: 'Absolute',
  G91: 'Incremental',
  G49: 'Length Cancel',
  G73: 'Fast Peck',
  G74: 'Left Tap',
  G81: 'Drill',
  G84: 'Right Tap',
  G85: 'Bore',
  G89: 'Dwell Bore',
  G82: 'Spot Drill',
  G83: 'Peck Drill',
}
function Time() {
  const [value, setValue] = useState(new Date())
  useEffect(() => {
    const id = setInterval(() => setValue(new Date()), 1000)
    return () => clearInterval(id)
  }, [])
  return <span>{value.toLocaleTimeString('en-GB')}</span>
}
function Bar({
  children,
  onClick,
  blue = false,
}: {
  children: ReactNode
  onClick?: () => void
  blue?: boolean
}) {
  return (
    <button className={'lcd-bar' + (blue ? ' blue' : '')} onClick={onClick} disabled={!onClick}>
      {children}
    </button>
  )
}
function Program({ s }: Props) {
  const file = s.alarmFile ?? (s.active ? s.block?.file : undefined)
  const sub = file && file !== s.fileName ? s.library.find((p) => p.name === file) : undefined
  const source = sub?.text ?? s.source
  const lines = useMemo(() => source.split('\n'), [source])
  const edit = s.mode === 'EDIT' || s.mode === 'MDI'
  const index = s.active || s.alarmLine !== null ? s.line : s.cursor
  const start = Math.max(0, Math.min(lines.length - 13, index - 4))
  return (
    <div className="lcd-program pane">
      <Bar blue={s.display === 'program'} onClick={() => s.show('program')}>
        <b>{s.mode === 'MDI' ? 'MDI' : 'MEM'}</b>
        <span>{sub?.name ?? (s.mode === 'MDI' ? 'Manual Input' : s.fileName)}</span>
        <b>L{index + 1}</b>
      </Bar>
      <div className="source">
        {s.mode === 'MDI' && !s.source && (
          <div className="mdi-hint">
            Type a command below.
            <br />
            ENTER adds a line.
            <br />
            CYCLE START runs it.
          </div>
        )}
        {lines.slice(start, start + 13).map((line, i) => {
          const idx = i + start,
            active = index === idx
          return (
            <button
              key={idx}
              title={line}
              disabled={s.active || !!sub}
              className={'block-line' + (active ? ' selected' : '') + (line.includes('(') ? ' comment' : '')}
              onClick={() => {
                s.cursor = idx
                s.changed()
              }}
              onDoubleClick={() => {
                if (edit) {
                  s.input = line
                  s.changed()
                } else s.open('editor')
              }}
            >
              {line || '\u00a0'}
            </button>
          )
        })}
        {lines.length > 13 && (
          <i
            className="lcd-scroll"
            style={{ top: (100 * start) / lines.length + '%', height: (13 * 100) / lines.length + '%' }}
          />
        )}
      </div>
    </div>
  )
}
function EndMill({ index }: { index: number }) {
  return (
    <svg className="tool-illustration" viewBox="0 0 25 80" aria-hidden="true">
      <defs>
        <linearGradient id="cutter" x1="0%" x2="100%">
          <stop stopColor="#283747" />
          <stop offset=".27" stopColor="#cfd8e2" />
          <stop offset=".5" stopColor="#f9fcff" />
          <stop offset=".7" stopColor="#68798c" />
          <stop offset="1" stopColor="#243445" />
        </linearGradient>
      </defs>
      <path d="M5 3H20V73L12 79L5 73Z" fill="url(#cutter)" stroke="#545d6c" />
      {[0, 1, 2, 3].map((i) => (
        <path
          key={i}
          d="M5 41Q17 45 20 54V47Q10 40 5 37Z"
          transform={'translate(0 ' + i * 7 + ')'}
          fill={TOOLS[index - 1]?.kind === 'Drill' ? '#9c690b' : '#3c526c'}
        />
      ))}
      {TOOLS[index - 1]?.kind === 'End Mill' && <path d="M5 72H20V80H5Z" fill="url(#cutter)" />}
    </svg>
  )
}
function ProgramInfo({ s }: Props) {
  const m = s.modal,
    t = TOOLS[m.tool - 1],
    codes = activeCodes(m)
  return (
    <div className="program-info">
      <div className="pane active-codes">
        <Bar onClick={() => s.show('current')}>Active Codes</Bar>
        <div className="code-list">
          {codes.slice(0, 6).map((code) => (
            <div key={code}>
              <b>{code}</b>
              <span>{desc[code] ?? (code.includes('H') ? 'Length' : 'Work Offset')}</span>
            </div>
          ))}
          <div>
            <b>{codes[6]}</b>
            <b>{codes[7]}</b>
            <b>T{pad(m.tool)}</b>
            <b>{codes[10]}</b>
          </div>
        </div>
      </div>
      <div className="pane active-tool">
        <Bar onClick={() => s.show('offset')}>Active Tool</Bar>
        <section>
          <b>Tool&nbsp; {pad(m.tool)}</b>
          <span>H{pad(m.h)}</span>
          <span>{s.workProbeMounted ? 'Work Probe' : (t?.kind ?? 'Empty')}</span>
          {t && !s.workProbeMounted && (
            <>
              <b>Ø{s.inch ? s.readout(t.diameter) : t.diameter}</b>
              <span className="tool-life" data-low={s.dynamics.rack[m.tool - 1]?.used >= 0.9}>
                Life {Math.max(0, 100 - Math.round(100 * s.dynamics.rack[m.tool - 1].used))}%
              </span>
              <EndMill index={m.tool} />
            </>
          )}
        </section>
      </div>
      <div className="pane coolant">
        <Bar onClick={() => s.press('COOLANT')}>Coolant</Bar>
        <b>{m.coolant ? 'ON' : 'OFF'}</b>
        <small title="Estimated coolant remaining">
          {s.inch ? Math.round(s.utilities.tank / 3.78541) + ' gal' : Math.round(s.utilities.tank) + ' L'}
        </small>
        <div
          className="gauge"
          role="meter"
          aria-label="Coolant level"
          aria-valuenow={s.utilities.tank}
          aria-valuemax={SMM.coolantL}
          aria-valuemin={0}
        >
          <div
            className={s.utilities.tank < 2 ? 'empty' : s.utilities.tank < 34 ? 'low' : ''}
            style={{ height: (100 * s.utilities.tank) / SMM.coolantL + '%' }}
          />
        </div>
      </div>
      <div className="info-spacer">
        {s.mode === 'JOG' ? (
          <b>
            JOG &nbsp; {s.axis.toUpperCase()} &nbsp; {s.jogStep} {s.unit}
          </b>
        ) : (
          <span>
            {m.comp
              ? 'G' +
                m.comp.code +
                ' D' +
                pad(m.comp.d) +
                ' · Ø' +
                s.readout(s.offsets.tools[m.comp.d - 1].diameter + s.offsets.tools[m.comp.d - 1].diaWear)
              : s.active && s.segment?.kind === 'atc'
                ? 'ATC  ·  T' + s.segment.tool
                : s.singleBlock
                  ? 'SINGLE BLOCK'
                  : s.blockDelete
                    ? 'BLOCK DELETE'
                    : s.optionalStop
                      ? 'OPTION STOP'
                      : ''}
          </span>
        )}
        <span>
          <kbd>F3</kbd> Toolpath
        </span>
      </div>
    </div>
  )
}
function Data({ rows }: { rows: [string, ReactNode][] }) {
  return (
    <div className="lcd-data">
      {rows.map(([label, value]) => (
        <div key={label}>
          <span>{label}</span>
          <b>{value}</b>
        </div>
      ))}
    </div>
  )
}
function meter(n: number) {
  return (
    <div className="load">
      <i style={{ left: Math.min(98, n) + '%' }} />
    </div>
  )
}
function Monitor({ s }: Props) {
  const p = s.work
  return (
    <div className="monitor">
      <div className="pane spindle">
        <Bar onClick={() => s.show('current')}>
          {s.probing
            ? 'WIPS'
            : s.toolChange
              ? 'Tool Change'
              : s.running && s.dynamics.current.load > 0
                ? 'Load ' + Math.round(s.dynamics.current.load) + '%'
                : 'Main Spindle'}
        </Bar>
        <Data
          rows={[
            [
              s.actualRpm < 0 ? 'CCW' : s.actualRpm > 0 ? 'CW' : 'Stopped',
              Math.round(Math.abs(s.actualRpm)) + ' RPM',
            ],
            [s.rpm ? 'Target' : 'Orient', s.rpm ? s.rpm + ' RPM' : fmt(s.spindleAngle, 2) + '°'],
            ['Feedrate', s.feedReadout(s.feed)],
          ]}
        />
        <div className="ratios">
          <span>F {s.feedOverride}%</span>
          <span>S {s.spindleOverride}%</span>
          <span>R {s.rapidOverride}%</span>
        </div>
        {meter(s.running ? s.dynamics.current.load / 2 : 0)}
      </div>
      <div className="pane readout">
        <Bar onClick={() => s.show('position')}>
          Positions &nbsp; {workLabel(s.modal.wcs)} {s.modal.h ? 'G43 H' + s.modal.h : ''}
        </Bar>
        <div className="readout-axes">
          {AXES.map((a) => (
            <div key={a}>
              <strong>{a.toUpperCase()}</strong>
              <b>{s.readout(p[a])}</b>
              {meter((100 * Math.abs(s.machine[a])) / SMM.travel[a])}
            </div>
          ))}
        </div>
      </div>
      <div className="pane timers">
        <Bar
          onClick={() => {
            s.show('current')
            s.chooseTab(2)
          }}
        >
          Timers
        </Bar>
        <Data
          rows={[
            ['Cycle', clock(s.elapsed)],
            ['Last', clock(s.lastTime)],
            ['Parts', s.parts],
            ['Done', Math.floor(s.progress * 100) + '%'],
          ]}
        />
      </div>
    </div>
  )
}
function Positions({ s }: Props) {
  const sets: [string, Point][] = [
    ['Work ' + workLabel(s.modal.wcs), s.work],
    ['Operator', subtract(s.machine, s.operatorZero)],
    ['Machine', s.machine],
    ['Dist To Go', s.toGo],
  ]
  return (
    <>
      <div className="lcd-tabs">
        {[...sets.map(([name]) => name), 'All'].map((name, i) => (
          <button
            key={name}
            className={s.posTab === i ? 'here' : ''}
            onClick={() => {
              s.posTab = i
              s.changed()
            }}
          >
            {name}
          </button>
        ))}
      </div>
      <div className="position-title">
        {s.unit}{' '}
        <span>{s.mode === 'JOG' ? 'JOG ' + s.jogStep + ' ' + s.unit + ' / div' : 'Actual Position'}</span>
      </div>
      {s.posTab === 4 ? (
        <table className="offsets all-coordinates">
          <thead>
            <tr>
              <th>{s.unit}</th>
              <th>X</th>
              <th>Y</th>
              <th>Z</th>
            </tr>
          </thead>
          <tbody>
            {sets.map(([name, coords]) => (
              <tr key={name}>
                <th>{name}</th>
                {AXES.map((a) => (
                  <td key={a}>{s.readout(coords[a])}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        AXES.map((a) => (
          <button
            className={'axis-read' + (s.axis === a ? ' here' : '')}
            key={a}
            onClick={() => {
              s.axis = a
              s.changed()
            }}
          >
            <b>{a.toUpperCase()}</b>
            <span>{s.readout(sets[s.posTab][1][a])}</span>
          </button>
        ))
      )}
    </>
  )
}
function Offsets({ s }: Props) {
  const work = s.offsetTab === 'work'
  const rows = work ? s.offsets.work : s.offsets.tools
  const start = Math.max(0, Math.min(s.row - 3, rows.length - 9))
  return (
    <>
      <div className="lcd-tabs">
        <button className={!work ? 'here' : ''} onClick={() => s.switchOffset('tool')}>
          Tool Offsets
        </button>
        <button className={work ? 'here' : ''} onClick={() => s.switchOffset('work')}>
          Work Offsets
        </button>
      </div>
      <table className="offsets">
        <thead>
          <tr>
            {(work
              ? ['WCS', 'X', 'Y', 'Z']
              : ['Tool', 'Length', 'Wear', s.radiusMode ? 'Rad' : 'Dia', 'Wear']
            ).map((name, i) => (
              <th key={i}>{name}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.slice(start, start + 9).map((_, i) => {
            const r = i + start
            const fields = work
              ? AXES.map((k) => s.offsets.work[r][k])
              : offsetFields.map((_, col) => s.toolOffset(r, col))
            return (
              <tr key={r} className={r === s.row ? 'row-current' : ''}>
                <th>{work ? workLabel(workId(r)) : 'T' + pad(r + 1)}</th>
                {fields.map((value, j) => (
                  <td key={j}>
                    <button
                      onClick={() => {
                        s.row = r
                        s.column = j
                        s.input = ''
                        s.changed()
                      }}
                      className={r === s.row && j === s.column ? 'here' : ''}
                    >
                      {s.readout(value)}
                    </button>
                  </td>
                ))}
              </tr>
            )
          })}
        </tbody>
      </table>
      <div className="offset-foot">
        {s.unit} &nbsp; <kbd>ENTER</kbd> Set value &nbsp; <kbd>OFFSET</kbd> Switch
      </div>
    </>
  )
}
function Traces({ plan, origin }: { plan: Plan; origin: Point }) {
  const paths = useMemo(() => {
    const output = ['', '']
    for (const b of plan.blocks)
      for (const seg of b.segments) {
        if (seg.kind !== 'feed' && seg.kind !== 'rapid') continue
        const from = tip(seg.from, seg.tool, origin),
          to = tip(seg.to, seg.tool, origin)
        output[Number(seg.kind === 'feed')] +=
          'M' +
          from.x.toFixed(2) +
          ',' +
          (-from.y).toFixed(2) +
          'L' +
          to.x.toFixed(2) +
          ',' +
          (-to.y).toFixed(2)
      }
    return output
  }, [plan, origin.x, origin.y])
  return (
    <>
      {paths.map((d, i) => (
        <path
          key={i}
          d={d}
          stroke={i ? '#0b54a1' : '#d88000'}
          strokeDasharray={i ? '' : '3 2'}
          fill="none"
          strokeWidth="1.1"
        />
      ))}
    </>
  )
}
function Graphics({ s }: Props) {
  const origin = s.stock.origin
  const p = s.isGraphics ? tip(s.graphicsPos, s.block?.modal.tool ?? s.modal.tool, origin) : point()
  const preview = s.preview
  const { halfX, halfY, blank } = s.stock
  const [w, h] = useMemo(() => {
    let x = Math.max(100, halfX + 20),
      y = Math.max(67, halfY + 17)
    if (preview)
      for (const block of preview.blocks)
        for (const seg of block.segments) {
          for (const end of [seg.from, seg.to]) {
            x = Math.max(x, Math.abs(end.x - origin.x) + 10)
            y = Math.max(y, Math.abs(end.y - origin.y) + 10)
          }
        }
    return [x, y]
  }, [preview, halfX, halfY, origin.x, origin.y])
  return (
    <div className="graphics-view">
      <svg viewBox={[-w, -h, 2 * w, 2 * h].join(' ')}>
        <rect
          x={-halfX}
          y={-halfY}
          width={blank.width}
          height={blank.depth}
          fill="#eef3f7"
          stroke="#9eacba"
          strokeWidth=".7"
        />
        <path d={`M${-w} 0H${w} M0 ${-h}V${h}`} stroke="#a2afbc" strokeDasharray="1 1" strokeWidth=".6" />
        {preview && <Traces plan={preview} origin={origin} />}
        {s.isGraphics && <circle cx={p.x} cy={-p.y} r="3" fill="#db3040" />}
      </svg>
      <b>{preview ? 'CYCLE START to draw · XY' : 'Check the program.'}</b>
    </div>
  )
}
function PaneContent({ s }: Props) {
  if (s.display === 'program') return <ProgramInfo s={s} />
  if (s.display === 'position') return <Positions s={s} />
  if (s.display === 'offset') return <Offsets s={s} />
  if (s.display === 'graphics') return <Graphics s={s} />
  if (s.display === 'current')
    return (
      <>
        <Tabs s={s} />
        {s.currentTab === 3 ? (
          <Macros s={s} />
        ) : s.currentTab === 2 ? (
          <>
            <Bar>Timers and Counters</Bar>
            <Data
              rows={[
                ['Cycle time', clock(s.elapsed)],
                ['Last cycle', clock(s.lastTime)],
                ['Parts completed', s.parts],
                ['Time remaining', clock(Math.max(0, (s.plan?.seconds ?? 0) - s.nominalElapsed))],
                ['Spindle', Math.abs(Math.round(s.actualRpm)) + ' RPM'],
                ['Feed', s.feedReadout(s.feed)],
              ]}
            />
          </>
        ) : s.currentTab === 1 ? (
          <>
            <div className="pocket-header">
              <strong>Spindle {s.modal.tool ? 'T' + pad(s.modal.tool) : 'Empty'}</strong>
              <span>Active P{pad(s.activePocket)}</span>
              <span>SMTC 30+1</span>
            </div>
            <div className="pocket-table">
              {s.pockets.map((tool, i) => (
                <div key={i} data-pocket={i + 1} className={s.activePocket === i + 1 ? 'station' : ''}>
                  <span>P{pad(i + 1)}</span>
                  <b>{tool ? 'T' + pad(tool) : '—'}</b>
                </div>
              ))}
            </div>
          </>
        ) : (
          <>
            <div className="modal-codes">
              {activeCodes(s.modal).map((code) => (
                <b key={code}>{code}</b>
              ))}
            </div>
            <Data
              rows={[
                ['S command', s.modal.rpm + ' RPM'],
                [
                  'F command',
                  s.modal.feedPerRev === undefined
                    ? s.feedReadout(s.modal.feed)
                    : s.readout(s.modal.feedPerRev) + ' ' + s.unit + '/rev',
                ],
                ['Tool', s.modal.tool],
                ['Removed', fmt(s.stock.removed / 1000, 2) + ' cm³'],
              ]}
            />
          </>
        )}
      </>
    )
  if (s.recoveryPage && s.display === 'diagnostic')
    return (
      <>
        <Bar>SMTC · TOOL CHANGER RECOVERY</Bar>
        <Data
          rows={[
            ['State', s.recovery ? 'INTERRUPTED M06' : 'INDEXED'],
            ['Transfer', s.recovery ? Math.round(100 * s.recovery.phase) + '%' : 'HOME'],
            [
              'Spindle / target',
              'T' + pad(s.modal.tool) + (s.recovery ? ' → T' + pad(s.recovery.target) : ''),
            ],
            ['Pocket', 'P' + pad(s.activePocket) + ' · T' + pad(s.pockets[s.activePocket - 1])],
            [
              'Pocket / arm',
              (s.changerInputs.down ? 'DOWN' : s.changerInputs.up ? 'UP' : 'MOVING') +
                ' / ' +
                (s.changerInputs.home ? 'HOME' : 'OUT'),
            ],
            [
              s.changerFault === 'none' ? 'Inputs' : 'Check input',
              s.changerFault === 'none' ? 'NORMAL' : s.changerFault.toUpperCase(),
            ],
            ['Access / air', (s.accessOpen ? 'OPEN' : 'CLOSED') + ' · ' + fmt(s.utilities.air, 0) + ' psi'],
            ['A', 'Automatic recovery'],
            [s.manualRecovery ? 'ENTER' : 'M', s.manualRecovery ? 'Reverse one stage' : 'Manual simulation'],
            ['E', 'Exit recovery'],
          ]}
        />
      </>
    )
  if (s.display === 'diagnostic')
    return (
      <Data
        rows={[
          ['Axis reference', s.homed ? 'OK' : 'NOT ZEROED'],
          [
            'Startup',
            s.emergency
              ? 'E-STOP'
              : s.alarm
                ? 'CHECK ALARMS'
                : s.recovery
                  ? 'RECOVER'
                  : s.homed
                    ? 'REFERENCED'
                    : 'POWER UP',
          ],
          [
            'Override locks',
            ([19, 20, 21] as const)
              .map((id, i) => (s.settings[id] === 'ON' ? ['FEED', 'SPINDLE', 'RAPID'][i] : ''))
              .filter(Boolean)
              .join(' / ') || 'NONE',
          ],
          ['Access', s.accessOpen ? 'OPEN' : 'CLOSED'],
          ['Air / tank', fmt(s.utilities.air, 0) + ' psi · ' + fmt(s.utilities.tank, 1) + ' L'],
          ['Lube (axis / spindle)', fmt(s.utilities.axis, 0) + '% · ' + fmt(s.utilities.spindle, 0) + '%'],
          ['Servo', s.ok ? 'ENABLED' : 'OFF'],
          ['Spindle', s.rpm + ' RPM'],
          ['SMTC 30+1', s.recovery ? 'RECOVER' : s.toolChange ? 'CHANGING' : 'READY'],
          ['Pocket', 'P' + pad(s.activePocket) + ' / ' + SMM.pockets],
          ['Chip auger', s.auger === 1 ? 'FWD' : s.auger === -1 ? 'REV' : 'OFF'],
          ['Coolant', s.modal.coolant ? 'ON' : 'OFF'],
          ['Machine', 'SUPER MINI MILL'],
        ]}
      />
    )
  if (s.display === 'list') {
    const start = Math.max(0, s.listIndex - 6)
    return (
      <>
        <Bar>Memory</Bar>
        {s.library.slice(start, start + 8).map((file, i) => (
          <button
            key={i}
            className={'list-line' + (i + start === s.listIndex ? ' here' : '')}
            onClick={() => {
              s.listIndex = i + start
              s.changed()
            }}
            onDoubleClick={() => s.select(i + start)}
          >
            {s.index === i + start ? '✓ ' : '　'}
            {file.name}
          </button>
        ))}
        <button className="lcd-link" onClick={() => s.select(s.listIndex)}>
          SELECT PROGRAM ↵
        </button>
      </>
    )
  }
  if (s.display === 'setting') {
    const start = Math.max(0, Math.min(s.settingIndex - 2, SETTINGS.length - 6))
    return (
      <>
        <Bar>
          Mill settings · {s.settingIndex + 1} / {SETTINGS.length}
        </Bar>
        {SETTINGS.slice(start, start + 6).map(({ id, label }, i) => (
          <button
            key={id}
            data-setting={id}
            className={'list-line' + (start + i === s.settingIndex ? ' here' : '')}
            onClick={() => s.cycleSetting(start + i)}
          >
            <span>
              {id} &nbsp; {label}
            </span>
            <b>{s.settings[id]}</b>
          </button>
        ))}
        <div className="setting-foot">↑ ↓ Select &nbsp; ← → Change &nbsp; ENTER Next</div>
      </>
    )
  }
  return <Alarms s={s} />
}
export function Screen({ s, expanded = false }: Props & { expanded?: boolean }) {
  if (!s.powered) return <div className="lcd off" />
  const message = s.message
  return (
    <div className="lcd">
      <div className="lcd-grid">
        <div className="lcd-status">
          <b>{modes[s.mode]}</b>
          <div>
            {s.alarm
              ? 'ALARM'
              : s.probing
                ? s.probeTriggered
                  ? 'CONTACT'
                  : 'WIPS'
                : s.toolChange
                  ? 'M06'
                  : workLabel(s.modal.wcs)}
            {s.singleBlock ? ' · SBL' : ''}
            {s.blockDelete ? ' · BDT' : ''}
            {s.optionalStop ? ' · OPT' : ''}
          </div>
          <Time />
        </div>
        <div className="display-header">
          <Bar
            blue={s.display !== 'program'}
            onClick={
              s.mode === 'EDIT' && s.display === 'program'
                ? () => {
                    s.vpsOpen = !s.vpsOpen
                    s.input = ''
                    s.changed()
                  }
                : undefined
            }
          >
            {s.mode === 'EDIT' && s.display === 'program'
              ? s.vpsOpen
                ? 'VPS · Return to editor'
                : 'Active Program · Open VPS'
              : titles[s.display]}
          </Bar>
          {!expanded && (
            <button
              className="lcd-expand"
              title="Expand display (F4)"
              aria-label="Expand display"
              onClick={() => s.open('screen')}
            >
              <Maximize2 />
            </button>
          )}
        </div>
        <Program s={s} />
        <div className={'display-content ' + s.display}>
          {s.vpsOpen && s.mode === 'EDIT' && s.display === 'program' ? (
            <VPS s={s} pendant />
          ) : (
            <PaneContent s={s} />
          )}
        </div>
        <Monitor s={s} />
        <div className="lcd-icons">
          <span>
            <LockKeyhole /> {s.windowOpen ? 'Window Open' : s.accessOpen ? 'Door Open' : 'Locked'}
          </span>
          <span>
            {s.running ? <CirclePlay /> : s.status === 'hold' ? <CirclePause /> : <Square />}
            {s.statusText}
          </span>
          <span>
            <MoveHorizontal />
            {s.mode === 'JOG' ? 'Jog' : s.feed ? 'Feed' : 'Idle'}
          </span>
          <span className="right">
            <Droplets />
            Coolant {s.modal.coolant ? 'On' : 'Off'}
          </span>
        </div>
        <div className="input-row">
          <button
            className="input-strip"
            title={s.input}
            onClick={() => {
              if (s.vpsOpen && s.mode === 'EDIT' && s.display === 'program') s.open('workshop', 'VPS')
              else if (s.mode === 'MDI' || s.mode === 'EDIT') s.open('editor')
              else if (!s.macroPage && s.display !== 'alarms') s.show('program')
            }}
          >
            Input: <b>{s.input.length > 19 ? '…' + s.input.slice(-18) : s.input}</b>
            <i />
          </button>
          <div className={s.alarm || s.emergency ? 'fault' : ''}>
            {message ||
              (s.shift
                ? 'SHIFT'
                : s.handle === 'feed'
                  ? 'HANDLE FEED'
                  : s.handle === 'spindle'
                    ? 'HANDLE SPINDLE'
                    : s.handle === 'scroll'
                      ? 'HANDLE SCROLL'
                      : s.mode === 'MDI'
                        ? 'Manual Data Input'
                        : 'SMM · ' + s.unit.toUpperCase())}
          </div>
        </div>
        {s.emergency && (
          <div className="alarm-overlay">
            <b>EMERGENCY STOP</b>
            <span>Release the E-stop, then press RESET.</span>
          </div>
        )}
      </div>
    </div>
  )
}
