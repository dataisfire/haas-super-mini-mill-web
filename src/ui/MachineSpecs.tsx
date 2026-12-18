import { usesSensor } from '../cnc/probing'
import { useState } from 'react'
import { ExternalLink } from 'lucide-react'
import { AXES, fmt, SMM, pad, TOOLS } from '../cnc/machine'
import type { Pendant } from '../panel/pendant'
import './machine-specs.css'

const handbook = 'Haas-Mill-Operators-Manual-96-8210-V.pdf'
const localReferences = [
  [
    'Mill Operator’s Manual · Dec 2025',
    '96-8210, revision V. PDF p. 73 opens the pendant reference.',
    handbook + '#page=73',
  ],
  ['SMTC and pre-calls', 'PDF pp. 198–204. Pocket assignments and tool selection.', handbook + '#page=198'],
  ['Macro arguments', 'PDF p. 306. G65 argument values and decimal notation.', handbook + '#page=306'],
  [
    'G and M codes',
    'PDF pp. 356, 371, 392, 471 and 476. G00, units, G53, M06 and M30.',
    handbook + '#page=356',
  ],
  ['G84 rigid tapping', 'PDF p. 415. Right-hand tapping and feed selection.', handbook + '#page=415'],
  [
    'Mill settings',
    'PDF pp. 508–527. Dimensioning, overrides, tool size and decimal notation.',
    handbook + '#page=508',
  ],
  [
    'Super Mini Mill layout',
    'Six sheets with installation, travels, spindle, SMTC and table dimensions.',
    'SMINIMILL-Layout-2024-01.pdf',
  ],
  [
    'Mini Mill Redefined',
    'Comparison and spindle specifications for the 2024 redesign.',
    'Mini-Mill-Redefined.pdf',
  ],
  [
    'Spindle torque and power',
    'Metric 10,000 and 15,000 rpm curves at 200% load.',
    'SMM-Torque-2023-11.pdf#page=2',
  ],
  ['OTS data sheet', 'Disc, body and base dimensions.', 'Renishaw-OTS.pdf#page=2'],
  ['OTS installation', 'PDF pp. 19–20. Dimensions and stylus travel.', 'Renishaw-OTS-Guide.pdf#page=19'],
  ['OTS status LED', 'PDF p. 46. Probe status and battery indication.', 'Renishaw-OTS-Guide.pdf#page=46'],
  ['OMP40-2 data sheet', 'Spindle probe dimensions and stylus overtravel.', 'Renishaw-OMP40-2.pdf#page=2'],
] as const
const available = (import.meta.env.VITE_LOCAL_HAAS_PDFS ?? '').split('|')
const offlineLinks = localReferences.filter(([, , path]) => available.includes(path.split('#')[0]))
const references = [
  [
    'Haas 05-0002 vise',
    'Original STEP assembly, fixed-jaw dimensions and mounting kit.',
    'https://www.haastooling.com/p/05-0002',
  ],
  [
    'Haas WIPS installation',
    'Right-hand table probe location and calibration clearance.',
    'https://haascnc.com/service/online-operator-s-manuals/wips---interactive-operator-s-manual-supplement/wips---installation.html',
  ],
  [
    'Renishaw OTS dimensions',
    '62.5 mm mounting base, M10/M12 mounting, 12.7 mm disc stylus.',
    'https://www.renishaw.com/resourcecentre/download/data-sheet-ots--87277?userLanguage=en',
  ],

  [
    'Renishaw OTS installation guide',
    'See PDF pp. 16, 19–20 and 46 for rotation, geometry and LED behavior.',
    'https://www.renishaw.com/resourcecentre/download/installation-guide-ots-optical-tool-setter--142121?userLanguage=en#page=19',
  ],
  [
    'Renishaw OMP40-2',
    'Optical spindle probe drawing, stylus and overtravel limits.',
    'https://www.renishaw.com/resourcecentre/download/data-sheet-omp40-2--131542?userLanguage=en',
  ],
  [
    'Super Mini Mill torque chart',
    'Metric 10,000 and 15,000 rpm torque and power curves at 200% load.',
    'https://haascnc.com/content/dam/haascnc/productivity/spindles/torque-chart-jpg/torque-chart-machine-pdp-binder-/SMM_10k_15k_Torque%20Chart_11_2023.pdf#page=2',
  ],
  [
    'Mini Mill maintenance',
    'Service intervals for air, coolant and lubrication.',
    'https://haascnc.com/service/online-manuals/mm-super-mm---service-manual/mm-super-mm---maintenance.html',
  ],
  [
    'Mill macros',
    'G65 arguments, local variables and global aliases.',
    'https://haascnc.com/service/online-operator-s-manuals/mill-operator-s-manual/mill---macros.html',
  ],
  [
    'G84 tapping',
    'Right-hand tapping cycle and feed calculation.',
    'https://haascnc.com/service/codes-settings.type=gcode.machine=mill.value=G84.html',
  ],
  [
    'G95 feed per revolution',
    'Feed and spindle override behavior.',
    'https://haascnc.com/service/codes-settings.type=gcode.machine=mill.value=G95.html',
  ],
  [
    'Mill Operator’s Manual · NGC',
    'Full 96-8210 manual, revision V, December 2025. See PDF pages 73, 198–204 and 508–527.',
    'https://www.haascnc.com/content/dam/haascnc/en/service/manual/operator/english---mill-ngc---operator%27s-manual---2025.pdf',
  ],
  [
    'Haas Super Mini Mill',
    'US specifications, spindle, feedrates and maximum tool dimensions.',
    'https://www.haascnc.com/machines/vertical-mills/mini-mills/models/sminimill.html',
  ],
  [
    'Machine layout drawing · 10 Jan 2024',
    'Pages 1–3 show the enclosure and table height. Pages 4–6 cover the axes, tool changer and T-slots.',
    'https://pub-aem.haascnc.com/content/dam/haascnc/pdp_feed/mld/sminimill_mld_01_2024.pdf',
  ],
  [
    'Mini Mill Redefined',
    'The redesign comparison distinguishes the new Super Mini Mill from the earlier carousel model.',
    'https://pub-aem.haascnc.com/content/dam/haascnc/assets/seriesflyers/mini-mill-reboot/23_12_MiniMill_4Pager.pdf',
  ],
  [
    'Mill Operator’s Manual · Control pendant',
    'Operating modes, jog keys, feed hold and overrides.',
    'https://haascnc.com/service/online-operator-s-manuals/mill-operator-s-manual/mill---control-pendant.html',
  ],
  [
    'Mill Operator’s Manual · Part setup',
    'Work offsets, tool geometry and automatic length compensation.',
    'https://haascnc.com/service/online-operator-s-manuals/mill-operator-s-manual/mill---part-setup.html',
  ],
  [
    'Mill Operator’s Manual · SMTC',
    'Pocket assignments, exchanges and tool pre-calls.',
    'https://haascnc.com/service/online-operator-s-manuals/mill-operator-s-manual/mill---smtc.html',
  ],
  [
    'Setting 9 · Dimensioning',
    'Control units, offsets and jog increments.',
    'https://haascnc.com/service/codes-settings.type=setting.machine=mill.value=S9.html',
  ],
  [
    'G20 and G21 · Program units',
    'The program must match the selected units.',
    'https://haascnc.com/service/codes-settings.type=gcode.machine=mill.value=G20.html',
  ],
  [
    'Setting 40 · Tool offset measure',
    'Diameter and radius display and entry.',
    'https://haascnc.com/service/codes-settings.type=setting.machine=mill.value=S40.html',
  ],
  [
    'Setting 77 · Scale integer F',
    'Feedrates programmed without decimal points.',
    'https://haascnc.com/service/codes-settings.type=setting.machine=mill.value=S77.html',
  ],
  [
    'Setting 162 · Default to float',
    'Axis positions and arc centers without decimal points.',
    'https://haascnc.com/service/codes-settings.type=setting.machine=mill.value=S162.html',
  ],
  [
    'M06 · Tool change',
    'Automatic Z retract, spindle stop, coolant and pre-calls.',
    'https://haascnc.com/service/codes-settings.type=mcode.machine=mill.value=M06.html',
  ],
  [
    'M31 and M33 · Chip removal',
    'The virtual auger starts and stops without duty-cycle timing.',
    'https://haascnc.com/service/codes-settings.type=mcode.machine=mill.value=M31.html',
  ],
  [
    'G00 · Rapid positioning',
    'The simulator moves each rapid axis at its own rate.',
    'https://haascnc.com/service/codes-settings.type=gcode.machine=mill.value=G00.html',
  ],
  [
    'Haas Automation UK · Specification table',
    'Standard and optional spindle ratings, timing and metric cross-checks.',
    'https://www.haas.co.uk/machines/super-mini-mill/',
  ],
] as const

type Props = { s: Pendant }
function Configuration({ s }: Props) {
  const mm = (v: number) => fmt(v / s.unitScale, s.inch ? 3 : 1).replace(/\.?0+$/, '')
  const [routine, pick] = useState<Parameters<Pendant['measureTool']>[0]>('length')
  const [xy, edit] = useState(['0', '0'])
  const { table: t } = SMM
  const nose = SMM.maxNose + s.machine.z
  return (
    <>
      <p className="spec-note">
        Haas 05-0002 manufacturer CAD assembly · two M12 socket-head bolts through the CAD mounting holes into
        the center T-slot · {s.stock.blank.parallel ?? 39} mm parallels. Renishaw OTS on the right, rotated
        90°, secured to the back T-slot with an M12 screw and T-nut.
      </p>
      <div className="spec-config">
        <label>
          Probe cycle
          <select value={routine} onChange={(e) => pick(e.target.value as typeof routine)}>
            <option value="length">OTS · Tool length</option>
            <option value="diameter">OTS · Diameter</option>
            <option value="check">OTS · Verify length</option>
            <option value="calibrate">OTS · Reference height</option>
            <option value="surface">T31 · Set G54 Z</option>
            <option value="edgeX">T31 · Left edge X</option>
            <option value="right">T31 · Right edge X</option>
            <option value="edgeY">T31 · Front edge Y</option>
            <option value="rear">T31 · Rear edge Y</option>
            <option value="corner">T31 · Front left corner</option>
            <option value="frontRight">T31 · Front right corner</option>
            <option value="rearLeft">T31 · Rear left corner</option>
            <option value="rearRight">T31 · Rear right corner</option>
            <option value="bore">T31 · Bore center</option>
            <option value="boss">T31 · Boss center</option>
          </select>
        </label>
        {usesSensor(routine) && (
          <label>
            Stock X / Y ({s.unit})
            <span style={{ display: 'flex', gap: 5 }}>
              {xy.map((n, i) => (
                <input
                  key={i}
                  style={{ width: '48%', padding: 6 }}
                  type="number"
                  step="any"
                  aria-label={'Stock ' + (i ? 'Y' : 'X')}
                  value={n}
                  onChange={(e) => edit(xy.map((v, j) => (i === j ? e.target.value : v)))}
                />
              ))}
            </span>
          </label>
        )}
      </div>
      <button
        className="secondary"
        disabled={
          !s.canConfigure ||
          !s.modal.tool ||
          s.viseOpen ||
          s.workProbeMounted ||
          (usesSensor(routine) && xy.some((n) => !n.trim()))
        }
        onClick={() => {
          if (s.measureTool(routine, Number(xy[0]) * s.unitScale, Number(xy[1]) * s.unitScale)) {
            s.close()
            s.setView('tool')
          }
        }}
      >
        {routine === 'length' ? 'Measure tool length with OTS' : 'Run probe cycle'}
      </button>
      {s.probeResult && <p role="status">{s.probeResult}</p>}
      <p className="spec-note">
        {routine === 'surface'
          ? 'T31 temporarily carries the work probe. Two touches set G54 Z at a flat point measured from the stock center.'
          : usesSensor(routine)
            ? 'Enter a point relative to stock center. This shortcut writes G54. Workshop → Probe adds other offsets, feature types and angle measurement.'
            : routine === 'diameter'
              ? 'A rotating flat end mill touches both sides of the disc.'
              : routine === 'calibrate'
                ? 'Use the active tool’s known geometric length as the height reference.'
                : routine === 'check'
                  ? 'Check measured length against the register and wear within 0.1 mm.'
                  : 'Length is recorded after retraction.'}{' '}
        RESET cancels the cycle. {s.message}
      </p>
      <div className="spec-config">
        <label>
          Spindle
          <select
            value={s.maxRpm}
            disabled={!s.canConfigure}
            onChange={(e) =>
              s.configureSpindle(e.target.value === String(SMM.maxRpm) ? SMM.maxRpm : SMM.optionalRpm)
            }
          >
            <option value={SMM.maxRpm}>10,000 rpm · Standard</option>
            <option value={SMM.optionalRpm}>15,000 rpm · Option</option>
          </select>
        </label>
        <label>
          Control units
          <select
            value={s.unit}
            disabled={!s.canConfigure}
            onChange={(e) => s.setInch(e.target.value === 'in')}
          >
            <option value="mm">Millimeters</option>
            <option value="in">Inches</option>
          </select>
        </label>
      </div>
      {!s.canConfigure && (
        <p className="message-note">
          End the cycle and return the control to idle to change this configuration.
        </p>
      )}
      <div className="spec-travel">
        <h3>
          Machine position <small>{s.unit} · zero at positive limit</small>
        </h3>
        {AXES.map((a) => (
          <div className="spec-axis" key={a}>
            <strong className={a}>{a.toUpperCase()}</strong>
            <span>−{mm(SMM.travel[a])}</span>
            <div className="spec-track">
              <i className={a} style={{ left: 100 * (1 + s.machine[a] / SMM.travel[a]) + '%' }} />
            </div>
            <span>0</span>
            <output>{s.readout(s.machine[a])}</output>
          </div>
        ))}
      </div>
      <dl className="spec-data">
        {[
          ['Nose above table', mm(nose) + ' ' + s.unit],
          ['Tool tip above table', mm(nose - (TOOLS[s.modal.tool - 1]?.length ?? 0)) + ' ' + s.unit],
          ['Nose range', mm(SMM.minNose) + '–' + mm(SMM.maxNose) + ' ' + s.unit],
          ['Table', mm(t.width) + ' × ' + mm(t.depth) + ' ' + s.unit],
          ['Rapid per axis', s.feedReadout(SMM.rapid)],
          ['Max cutting feed', s.feedReadout(SMM.maxFeed)],
          ['T-slots', t.slots + ' × 15.9–16 mm · ' + t.pitch + ' mm pitch'],
          ['Table load, distributed', '500 lb · ' + t.maxLoadKg + ' kg'],
          ['Spindle', '15 hp · ' + SMM.powerKw + ' kW · ' + SMM.taper + ' taper'],
          ['Torque · standard', SMM.torqueNm + ' Nm at ' + SMM.torqueRpm + ' rpm'],
          ['Coolant capacity', '45 US gal · ' + SMM.coolantL + ' L'],
        ].map(([key, value]) => (
          <div key={key}>
            <dt>{key}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      <p className="spec-note">
        Setting 9 converts readouts, offsets and jog steps. Programs stay unchanged. G20 requires inches and
        G21 requires millimeters. The examples, stock setup and ruler use millimeters.
      </p>
    </>
  )
}

function Changer({ s }: Props) {
  const active = s.activePocket
  const selected = s.pockets[active - 1]
  return (
    <>
      <div className="spec-tool-summary">
        <div>
          <span>Spindle</span>
          <b>{s.modal.tool ? 'T' + pad(s.modal.tool) : 'Empty'}</b>
        </div>
        <div>
          <span>Active pocket</span>
          <b>
            P{pad(active)} · {selected ? 'T' + pad(selected) : 'Empty'}
          </b>
        </div>
        <div>
          <span>Tool to tool</span>
          <b>{SMM.toolChange} s avg.</b>
        </div>
        <div>
          <span>Chip to chip</span>
          <b>{SMM.chipToChip} s avg.</b>
        </div>
      </div>
      <div className="spec-pockets">
        {s.pockets.map((id, i) => (
          <div key={i} className={active === i + 1 ? 'active' : ''}>
            <span>P{pad(i + 1)}</span>
            <b>{id ? 'T' + pad(id) : '–'}</b>
          </div>
        ))}
      </div>
      <p className="spec-note">
        A 30-pocket magazine exchanges a tool with the spindle. P identifies a pocket and T identifies its
        current tool. The simulator starts with T01 in the spindle and T02–T31 in the magazine.
      </p>
      <p className="spec-note">
        Haas lists a 2.5 in diameter with all pockets full, 5 in between two empty pockets, 7 in gauge length
        and 12 lb maximum tool weight. The supplied tools are virtual examples. Large and heavy tool modes are
        outside this model.
      </p>
      <button
        className="secondary"
        onClick={() => {
          s.close()
          s.setView('changer')
        }}
      >
        View SMTC cutaway
      </button>
    </>
  )
}

export function MachineSpecs({ s }: Props) {
  const [tab, select] = useState(0)
  return (
    <div className="spec-sheet">
      <h3>
        Haas {SMM.name} <small>2024 redesign · 3 axes</small>
      </h3>
      <div className="guide-tabs">
        {['Machine', 'Tool changer', 'Haas sources'].map((label, i) => (
          <button key={label} aria-pressed={tab === i} onClick={() => select(i)}>
            {label}
          </button>
        ))}
      </div>
      {tab === 0 ? (
        <Configuration s={s} />
      ) : tab === 1 ? (
        <Changer s={s} />
      ) : (
        <>
          <p className="spec-note">
            The motion model uses nominal inch values. Haas rounds these to 406 × 356 × 381 mm travel and
            about 102–483 mm nose clearance. The layout drawing shows 108–489 mm on page 4 and 497 mm at home
            on page 5. These separate callouts do not increase programmed Z travel.
          </p>
          {offlineLinks.length > 0 && (
            <>
              <h3>
                Offline reference PDFs <small>Keep the references folder beside the HTML</small>
              </h3>
              <div className="spec-links">
                {offlineLinks.map(([title, detail, path]) => (
                  <a key={title} target="_blank" rel="noopener noreferrer" href={'./references/' + path}>
                    <b>
                      {title} <ExternalLink size={13} />
                    </b>
                    <span>{detail}</span>
                  </a>
                ))}
              </div>
            </>
          )}
          <h3>Haas and Renishaw references</h3>
          <div className="spec-links">
            {references.map(([title, detail, url]) => (
              <a key={title} target="_blank" rel="noopener noreferrer" href={url}>
                <b>
                  {title} <ExternalLink size={13} />
                </b>
                <span>{detail}</span>
              </a>
            ))}
          </div>
          <p className="spec-note">
            The independent simulation runs offline. Its timing, collision checks and machine model cannot
            verify a real program.
          </p>
        </>
      )}
    </div>
  )
}
