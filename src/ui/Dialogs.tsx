import { Workshop } from './Workshop'
import { useEffect, useMemo, useRef, useState, type ChangeEvent, type ReactNode } from 'react'
import {
  Check,
  ChevronRight,
  CircleAlert,
  FileCode2,
  FilePlus2,
  Pause,
  Play,
  RotateCcw,
  Trash2,
  Upload,
  X,
} from 'lucide-react'
import { type Pendant } from '../panel/pendant'
import { KeypadView } from '../panel/Controls'
import { Screen } from '../panel/Screen'
import { programTitle } from '../cnc/programs'
import { MAX_CHARS, planProgram, ProgramError } from '../cnc/planner'
import { clock } from '../cnc/machine'
import { Setup } from './Setup'
import { MachineSpecs } from './MachineSpecs'
import './dialogs.css'

type Props = { s: Pendant }
export async function importFile(s: Pendant, file: File) {
  if (s.locked) return
  if (file.size > MAX_CHARS) return s.inform('The file limit is 512 KiB.')
  try {
    const text = (await file.text()).replace(/\r\n?/g, '\n').trim()
    if (!text || /\x00|\uFFFD/.test(text)) return s.inform('Select a UTF-8 NC text file.')
    if (s.active) return
    s.tempFile = { name: file.name, text }
    s.open('editor')
  } catch {
    s.inform('Could not read that file.')
  }
}
function Programs({ s }: Props) {
  const file = useRef<HTMLInputElement>(null)
  const load = (e: ChangeEvent<HTMLInputElement>) => {
    const selected = e.target.files?.[0]
    if (selected) void importFile(s, selected)
    e.target.value = ''
  }
  return (
    <>
      <p className="modal-intro">Choose a program to load into memory. Press CYCLE START to run it.</p>
      <div className="program-library">
        {s.library.map((program, i) => (
          <div key={i} className={'library-row ' + (i === s.index ? 'current' : '')}>
            <button disabled={s.active} onClick={() => s.select(i)}>
              <FileCode2 />
              <span>
                <b>{program.name}</b>
                <span>{programTitle(program.text) || 'NC program'}</span>
              </span>
              {s.index === i && (
                <small>
                  <Check size={14} />
                  Selected
                </small>
              )}
              <ChevronRight size={17} />
            </button>
            {i >= s.samples.length && (
              <button
                disabled={s.active}
                title="Delete"
                aria-label={'Delete ' + program.name}
                onClick={() => {
                  s.setMode('LIST')
                  s.listIndex = i
                  s.returnDialog = 'programs'
                  s.open('erase')
                }}
              >
                <Trash2 size={17} />
              </button>
            )}
          </div>
        ))}
      </div>
      <input type="file" ref={file} onChange={load} accept=".nc,.txt,.cnc,.gcode,.tap,.ngc" hidden />
      <div className="dialog-actions">
        <button
          className="secondary"
          disabled={s.active}
          onClick={() => {
            s.tempFile = {
              name: 'O00001.nc',
              text: '%\nO00001\nG90 ' + (s.inch ? 'G20' : 'G21') + ' G54\n\nM30\n%',
            }
            s.open('editor')
          }}
        >
          <FilePlus2 />
          New program
        </button>
        <button className="primary" disabled={s.active} onClick={() => file.current?.click()}>
          <Upload />
          Import file
        </button>
      </div>
      {s.active && <p className="message-note">Cycle paused. Press RESET before changing the program.</p>}
      {s.notice && <p className="message-note">{s.notice}</p>}
    </>
  )
}
function Editor({ s }: Props) {
  const file = s.tempFile ?? { name: s.fileName, text: s.source }
  const mdi = !s.tempFile && s.mode === 'MDI'
  const copy = !!s.tempFile || (!mdi && s.index < s.samples.length)
  const [name, setName] = useState(file.name)
  const [value, set] = useState(file.text)
  const [row, setRow] = useState(1)
  const area = useRef<HTMLTextAreaElement>(null)
  const lines = useRef<HTMLDivElement>(null)
  const check = useMemo(() => {
    try {
      const p = planProgram(value, s)
      return { ok: true, msg: p.blocks.length + ' blocks · Estimated time ' + clock(p.seconds), line: 0 }
    } catch (e) {
      if (e instanceof ProgramError)
        return { ok: false, msg: 'L' + (e.line + 1) + ' · ' + e.message, line: e.line }
      throw e
    }
  }, [s, value])
  const submit = () => {
    if (s.active || value.length > MAX_CHARS) return
    if (mdi) {
      s.mdi = value.trim()
      s.setMode('MDI')
      s.close()
    } else if (copy) s.addFile({ name, text: value.trim() })
    else {
      s.saveEdited(value.trim())
      s.select(s.index)
    }
  }
  const focusLine = (index: number) => {
    const el = area.current!
    index = Math.min(index, el.value.split('\n').length - 1)
    const offset = el.value
      .split('\n')
      .slice(0, index)
      .reduce((sum, line) => sum + line.length + 1, 0)
    el.focus()
    el.setSelectionRange(offset, offset + el.value.split('\n')[index].length)
    el.scrollTop = Math.max(0, (index - 3) * 22)
  }
  useEffect(() => {
    if (s.alarmLine !== null && !s.tempFile) focusLine(s.alarmLine)
  }, [s])
  return (
    <>
      <label className="file-name">
        File name
        <input value={name} disabled={!copy} onChange={(e) => setName(e.target.value)} maxLength={96} />
      </label>
      <div className="editor">
        <div ref={lines} className="editor-lines" aria-hidden="true">
          {Array.from({ length: Math.min(10000, value.split('\n').length) }, (_, i) => (
            <span key={i} className={!check.ok && check.line === i ? 'bad' : row === i + 1 ? 'focused' : ''}>
              {i + 1}
            </span>
          ))}
        </div>
        <textarea
          ref={area}
          value={value}
          wrap="off"
          autoFocus
          spellCheck={false}
          aria-label="G-code"
          onKeyDown={(e) => {
            if ((e.ctrlKey || e.metaKey) && e.key === 's') {
              e.preventDefault()
              submit()
            }
          }}
          onScroll={(e) => {
            lines.current!.scrollTop = e.currentTarget.scrollTop
          }}
          onSelect={(e) =>
            setRow(e.currentTarget.value.slice(0, e.currentTarget.selectionStart).split('\n').length)
          }
          onChange={(e) => set(e.target.value)}
        />
      </div>
      <button
        className={'validation ' + (check.ok ? 'valid' : 'invalid')}
        disabled={check.ok}
        onClick={() => focusLine(check.line)}
      >
        {check.ok ? <Check size={16} /> : <CircleAlert size={16} />}
        {check.msg}
      </button>
      <p className="modal-intro">
        {mdi ? 'This replaces the MDI buffer.' : 'Saved in this browser.'} Syntax and travel checks cannot
        validate a program for a real mill.
      </p>
      <div className="dialog-actions">
        <button className="secondary" onClick={() => s.close()}>
          Cancel
        </button>
        <button
          className="primary"
          disabled={s.active || value.length > MAX_CHARS || !value.trim()}
          onClick={submit}
        >
          <Check />
          {mdi ? 'Update MDI' : copy ? 'Save copy and select' : 'Save and select'}
        </button>
      </div>
    </>
  )
}
function Settings({ s }: Props) {
  const options = [
    ['Follow the tool during a cycle', s.autoCamera],
    ['Show toolpath', s.showPath],
    ['Work light', s.light],
    ['Control and spindle sounds', s.sound],
    ['Show work coordinates', s.showControls],
  ] as const
  return (
    <>
      <div className="option-list">
        {options.map(([label, value], i) => (
          <button
            key={label}
            role="switch"
            aria-checked={value}
            onClick={() => {
              if (i === 4) {
                s.showControls = !s.showControls
                s.changed()
              } else s.toggleSetting(i)
            }}
          >
            {label}
            <span className="toggle" />
          </button>
        ))}
      </div>
      <p className="modal-intro">Use Setup in the 3D view to replace the stock and operate the vise.</p>
      {!s.canRestore && (
        <p className="message-note">Clear any stop or alarm and press RESET to restore the setup.</p>
      )}
      <button className="secondary" disabled={!s.canRestore} onClick={() => s.open('restore')}>
        <RotateCcw />
        Restore machine and stock
      </button>
      <p className="modal-intro">
        Independent educational simulator. It cannot control a real machine or verify cutting conditions.
      </p>
    </>
  )
}
const instructions = [
  [
    'First cut',
    [
      [
        'Run O01001',
        'The simulator starts powered and homed. Press the green play button or CYCLE START. T01 cuts a pocket, then T02 drills four holes.',
      ],
      [
        'Travel demo',
        'Select O01005 for a spindle-off sweep of the X and Y travel at Z home. Try Inside for the table and SMTC for the T31 exchange. The supplied examples use Setting 9 MM.',
      ],
      [
        'Watch the change',
        'Choose SMTC for a cutaway of the side-mount tool changer. Use 0.5× speed to follow both grippers. CURRENT COMMANDS shows the tool table.',
      ],
      [
        'Pause',
        'Space or FEED HOLD pauses motion. The spindle can keep turning. CYCLE START resumes and RESET cancels.',
      ],
      [
        'Inspect',
        'Choose Top after the program finishes. Use the ruler to pick the floor and the uncut top. The depth difference is 5.00 mm. The grid spacing is at most 0.25 mm.',
      ],
      [
        'Restart',
        'Settings → Restore machine and stock clears cuts and resets tool locations. RESET alone keeps the existing setup.',
      ],
    ],
  ],
  [
    'Setup',
    [
      [
        'Stock',
        'Select Setup, choose dimensions in mm, open the vise and replace the stock. Closing without replacement keeps the existing cuts.',
      ],
      [
        'Work origin',
        'The starting G54 is the top center of the 32 mm stock. Installing a 40 mm blank raises that face by 8 mm without changing offsets.',
      ],
      [
        'Jog',
        'Select HANDLE JOG, an increment and an axis. Turn the handle or hold an axis key. FEED HOLD cancels JOG LOCK. Machine specs changes the display and jog units.',
      ],
      [
        'Offsets',
        'Tap OFFSET to switch tables. Select a cell, type a value and press ENTER. H controls length compensation. D uses size plus wear. Setting 40 chooses diameter or radius. Neither value resizes the physical tool.',
      ],
      [
        'Tool table',
        'Use CURRENT COMMANDS → Tool Table to see the 30 physical pockets. Enter T31 or P30 in MDI and press ATC FWD to exchange a loaded tool.',
      ],
      [
        'Recovery',
        'After a virtual E-stop, release the button and press RESET. After a power cycle, close the door and use POWER UP to home.',
      ],
    ],
  ],
  [
    'Programs',
    [
      [
        'Files',
        'Click the program name to select, create or import a file. The pencil edits the current program. Files you save stay in this browser.',
      ],
      [
        'Units',
        'SETTING or Machine specs changes Setting 9. G20 requires INCH and G21 requires MM. Settings 77 and 162 control numbers without decimal points.',
      ],
      [
        'MDI',
        'Select MDI and type a command. ENTER adds a line. CYCLE START runs the buffer. ERASE PROGRAM clears it.',
      ],
      [
        'Editing',
        'Use INSERT to add a block, ALTER to replace it, DELETE to remove it and UNDO to revert. Return to MEMORY to run.',
      ],
      [
        'Preview',
        'Use GRAPHICS and then CYCLE START to draw the program without moving the virtual axes. F3 overlays the path in 3D. SINGLE BLOCK pauses after each block.',
      ],
      [
        'Macros and tapping',
        'Try O01006 for a six-hole macro pattern. CURRENT COMMANDS → Macro Vars shows the registers. Workshop → Fusion → Try G84 / G74 pairs a pilot drill with right- and left-hand taps.',
      ],
      [
        'Simulation limits',
        'Supported three-axis codes include selected macros and canned cycles. Rotary axes, vendor probing programs and full servo behavior are outside this model. See Machine specs for the sources.',
      ],
    ],
  ],
  [
    'Workshop',
    [
      [
        'Verify first',
        'Open Workshop → Verify and choose Verify program. It runs a copy of the setup. Review stops, clearance warnings, estimated time and spindle load before starting the live simulation.',
      ],
      [
        'Read a cut',
        'After O01001, use Inspect to add a measurement. Open Report and scrub the load chart to find the tool and program line at each sample. Export JSON to keep the results.',
      ],
      [
        'Measure',
        'In Probe, choose a feature and a result destination. Start measurement runs the virtual spindle probe. Calibrate holds the setter position, probe dimensions and machine timing.',
      ],
      [
        'Second setup',
        'Open the vise in Workholding, select a flip and move the part on the preview. Check jaw contact, parallels and the new datum before clamping. Fixture CAD can place a STEP accessory on the table.',
      ],
      [
        'Bring a job',
        'Pair posted NC and tool library JSON in Fusion. Review substitutions before applying. Check the assembly in Tooling and keep a copy of the setup with Save / load.',
      ],
      [
        'Practice',
        'Pick an exercise, diagnose the stop and check the objective. Use Service for air, coolant or lubrication problems. End practice restores your previous session.',
      ],
    ],
  ],
  [
    'Shortcuts',
    [
      ['Ctrl / ⌘ + Enter', 'Start or resume'],
      ['Space', 'Feed hold'],
      ['Esc', 'Reset or close dialog'],
      ['Shift + Esc', 'Emergency stop'],
      ['Arrow keys', 'Cursor or X and Y jog'],
      ['Page Up / Down', 'Page or Z jog'],
      ['F1 / F2', 'Programs / Editor'],
      ['F3 / F4', 'Toolpath / Expand display'],
    ],
  ],
] as const
function Help() {
  const [tab, choose] = useState(0)
  return (
    <>
      <div className="guide-tabs">
        {instructions.map(([name], i) => (
          <button key={i} aria-pressed={tab === i} onClick={() => choose(i)}>
            {name}
          </button>
        ))}
      </div>
      <dl className="steps">
        {instructions[tab][1].map(([title, desc]) => (
          <div key={title}>
            <dt>{title}</dt>
            <dd>{desc}</dd>
          </div>
        ))}
      </dl>
      <p className="modal-intro">
        Independent simulation with a limited NC parser, simplified collisions and approximate timing. Never
        use it to validate a real setup or program.
      </p>
    </>
  )
}
function Expanded({ s }: Props) {
  const actions = ['PROGRAM', 'POSITION', 'OFFSET', 'CURRENT COMMANDS', 'GRAPHICS', 'ALARMS', 'SETTING']
  return (
    <>
      <div className="expanded-lcd">
        <Screen s={s} expanded />
      </div>
      <div className="expanded-keys">
        {actions.map((name) => (
          <button key={name} onClick={() => s.press(name)}>
            {name}
          </button>
        ))}
      </div>
      <div className="dialog-actions">
        <button className="secondary danger" onClick={() => s.press('EMERGENCY STOP')}>
          {s.emergency ? 'Release stop' : 'E-stop'}
        </button>
        <button className="secondary" onClick={() => s.press('RESET')}>
          <RotateCcw />
          RESET
        </button>
        <button className="secondary" onClick={() => s.press('FEED HOLD')}>
          <Pause />
          FEED HOLD
        </button>
        <button className="primary" onClick={() => s.press('CYCLE START')}>
          <Play />
          CYCLE START
        </button>
      </div>
    </>
  )
}
function Confirm({ s }: Props) {
  const release = s.dialog === 'release',
    erase = s.dialog === 'erase',
    restore = s.dialog === 'restore'
  const name = s.mode === 'MDI' ? 'MDI' : s.library[s.listIndex]?.name
  const message = restore
    ? 'Restore the starting position, tools, offsets, part count, vise and stock? This keeps your files, selected program, spindle option, units and MDI text.'
    : release
      ? 'Remove T' + s.modal.tool + ' from the spindle?'
      : 'Erase ' + name + '?'
  const execute = () => {
    if (restore) return s.restore()
    if (erase) return s.erase()
    if (release) {
      s.manualTool()
      s.close()
    }
  }
  return (
    <>
      <p className="confirm-message">{message}</p>
      <div className="dialog-actions">
        <button className="secondary" onClick={() => s.close()}>
          Cancel
        </button>
        <button className="primary" disabled={restore && !s.canRestore} onClick={execute}>
          {restore ? 'Restore setup' : release ? 'Remove tool' : 'Erase'}
        </button>
      </div>
    </>
  )
}
const titles = {
  workshop: 'Workshop',
  machine: 'Machine specs',
  keypad: 'Expanded keypad',
  screen: 'Control display',
  editor: 'Edit program',
  programs: 'Programs',
  settings: 'Settings',
  help: 'Guide',
  setup: 'Setup',
  restore: 'Restore machine and stock',
  erase: 'Erase program',
  release: 'Remove tool',
}
function Modal({ s, children }: Props & { children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const dialog = ref.current!
    dialog.showModal()
    return () => dialog.close()
  }, [])
  return (
    <dialog
      className={'modal modal-' + s.dialog}
      aria-label={titles[s.dialog!]}
      ref={ref}
      onCancel={(e) => {
        e.preventDefault()
        s.close()
      }}
      onClick={(e) => {
        if (e.target === ref.current && s.dialog !== 'editor') s.close()
      }}
    >
      <div className="modal-body">
        <div className="dialog-title">
          <h2>{titles[s.dialog!]}</h2>
          <button className="icon-btn" aria-label="Close" onClick={() => s.close()}>
            <X size={20} />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  )
}
const dialogs = {
  workshop: Workshop,
  machine: MachineSpecs,
  keypad: KeypadView,
  editor: Editor,
  programs: Programs,
  settings: Settings,
  setup: Setup,
  help: Help,
  screen: Expanded,
  release: Confirm,
  restore: Confirm,
  erase: Confirm,
}
export function Dialogs({ s }: Props) {
  if (!s.dialog) return null
  const Content = dialogs[s.dialog]
  return (
    <Modal key={s.dialog} s={s}>
      <Content s={s} />
    </Modal>
  )
}
