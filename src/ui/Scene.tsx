import { CameraTools } from './Realism'
import { toolEvents } from '../cnc/realism'
import { exchangePhase } from '../scene/smtc'
import { useEffect, useRef, useState } from 'react'
import {
  Box,
  Cuboid,
  LockKeyholeOpen,
  Keyboard,
  Scan,
  Crosshair,
  Layers2,
  Disc3,
  Plus,
  Minus,
  Focus,
  DoorClosed,
  PanelTopOpen,
  ArrowDown,
  ArrowUp,
  DoorOpen,
  Route,
  Lightbulb,
  PanelRightClose,
  PanelRightOpen,
  FileCode2,
  ChevronDown,
  Pause,
  Play,
  RotateCcw,
  Pencil,
  CircleAlert,
  OctagonAlert,
  Ruler,
  X,
} from 'lucide-react'
import type { Pendant } from '../panel/pendant'
import { createWorld, type World } from '../scene/world'
import { clock, fmt, pad, workLabel, AXES, WINDOW_SIDES, type Point, type WindowSide } from '../cnc/machine'
import type { View } from '../cnc/types'
import { programTitle } from '../cnc/programs'

type Props = { s: Pendant }
const views = [
  { id: 'machine', icon: Box, name: 'Machine' },
  { id: 'inside', icon: Scan, name: 'Inside' },
  { id: 'tool', icon: Crosshair, name: 'Cut' },
  { id: 'top', icon: Layers2, name: 'Top' },
  { id: 'changer', icon: Disc3, name: 'SMTC' },
] as const

function Playback({ s }: Props) {
  const mdi = s.mode === 'MDI'
  const duration = s.preview?.seconds ?? 0
  const title = mdi ? 'MDI' : s.fileName
  const begin = () => {
    if (!s.active && s.display !== 'graphics' && !mdi && s.mode !== 'MEM') s.setMode('MEM')
    s.press('CYCLE START')
  }
  return (
    <div className="playback soft">
      <button className="file-button" title="Select or import a program" onClick={() => s.open('programs')}>
        <FileCode2 className="file-icon" size={20} />
        <span>
          <b>{title}</b>
          <small>{mdi ? 'Manual data input' : programTitle(s.source) || 'NC program'}</small>
        </span>
        <ChevronDown size={15} />
      </button>
      <button
        aria-label="Edit program"
        disabled={s.active}
        className="edit-button icon-btn"
        title="Edit program (F2)"
        onClick={() => s.open('editor')}
      >
        <Pencil size={16} />
      </button>
      <button
        aria-label="Open VPS"
        className="vps-shortcut"
        title="Eugene Visual Programming System"
        disabled={s.active || !s.powered || s.emergency}
        onClick={() => s.open('workshop', 'VPS')}
      >
        VPS
      </button>
      <span className="separator" />
      <div className="transport">
        <button
          aria-label={s.status === 'hold' ? 'Resume' : 'Start cycle'}
          disabled={s.running || s.emergency || !s.powered}
          title="Start or resume (Ctrl + Enter)"
          className="run-btn"
          onClick={begin}
        >
          <Play fill="currentColor" size={18} />
        </button>
        <button
          className="icon-btn"
          aria-label="Pause"
          disabled={!s.running && !s.jogDir}
          title="Pause (Space)"
          onClick={() => s.hold()}
        >
          <Pause fill="currentColor" size={18} />
        </button>
        <button className="icon-btn" aria-label="Reset" title="Reset (Esc)" onClick={() => s.press('RESET')}>
          <RotateCcw size={18} />
        </button>
      </div>
      <div className="timeline">
        <div>
          <b>{clock(s.elapsed)}</b>
          <span>/</span>
          <span>{clock(duration)}</span>
        </div>
        <progress aria-label="Program progress" value={s.progress} max="1" />
      </div>
    </div>
  )
}
function SideWindows({ s, move }: { s: Pendant; move: (side: WindowSide) => void }) {
  const [visible, setVisible] = useState(false)
  const menu = useRef<HTMLDivElement>(null),
    toggle = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (!visible) return
    function close(e: PointerEvent) {
      if (!menu.current?.contains(e.target as Node)) setVisible(false)
    }
    document.addEventListener('pointerdown', close)
    return () => document.removeEventListener('pointerdown', close)
  }, [visible])
  return (
    <div
      ref={menu}
      className="window-control"
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setVisible(false)
      }}
      onKeyDown={(e) => {
        if (e.key === 'Escape' && visible && !e.shiftKey) {
          e.preventDefault()
          setVisible(false)
          toggle.current?.focus()
        }
      }}
    >
      <button
        ref={toggle}
        title="Side windows"
        aria-label="Side windows"
        aria-expanded={visible}
        className={s.windowOpen ? 'access-open' : ''}
        onClick={() => setVisible(!visible)}
      >
        <PanelTopOpen />
      </button>
      {visible && (
        <div className="window-menu soft" role="group" aria-label="Manual side windows">
          {WINDOW_SIDES.map((side) => {
            const open = s.windows[side].open
            return (
              <button
                key={side}
                aria-pressed={open}
                onClick={() => {
                  s.toggleWindow(side)
                  move(side)
                  setVisible(false)
                  toggle.current?.focus()
                }}
              >
                {open ? <ArrowDown /> : <ArrowUp />} {open ? 'Close' : 'Open'} {side} window
              </button>
            )
          })}
        </div>
      )}
    </div>
  )
}

export function Scene({ s }: Props) {
  const host = useRef<HTMLDivElement>(null)
  const world = useRef<World | null>(null)
  const triad = useRef<SVGSVGElement>(null)
  const markers = useRef<SVGSVGElement>(null)
  const [points, measure] = useState<Point[] | null>(null)
  const [error, setError] = useState(false)
  useEffect(() => {
    let prev = performance.now(),
      id = 0
    const container = host.current!
    const action = (what: string) => {
      if (what === 'door') s.toggleDoor()
      else if (what === 'left-window') s.toggleWindow('left')
      else if (what === 'right-window') s.toggleWindow('right')
      else if (what === 'panel') s.open('screen')
      else if (what === 'keypad') s.open('keypad')
    }
    const pick = (p: Point) => measure((previous) => (previous?.length === 1 ? [previous[0], p] : [p]))
    try {
      world.current = createWorld(container, s, action, triad.current!, markers.current!, pick)
    } catch (e) {
      console.error(e)
      setError(true)
    }
    const loss = (e: Event) => {
      e.preventDefault()
      s.hold()
      setError(true)
    }
    const restore = () => {
      setError(false)
      s.changed()
    }
    const canvas = container.querySelector('canvas')
    canvas?.addEventListener('webglcontextlost', loss)
    canvas?.addEventListener('webglcontextrestored', restore)
    const frame = (now: number) => {
      const dt = Math.max(0, Math.min(0.5, (now - prev) / 1000))
      prev = now
      if (!document.hidden) {
        s.tick(dt)
        if (!s.dialog || (s.dialog === 'setup' && !s.active && !s.rpm) || s.running || s.jogDir)
          world.current?.frame(dt)
      }
      id = requestAnimationFrame(frame)
    }
    id = requestAnimationFrame(frame)
    return () => {
      cancelAnimationFrame(id)
      canvas?.removeEventListener('webglcontextlost', loss)
      canvas?.removeEventListener('webglcontextrestored', restore)
      world.current?.dispose()
      world.current = null
    }
  }, [s])
  const path = s.showPath ? s.preview : null
  useEffect(() => {
    world.current?.setPath(path, s.showPath)
  }, [s.showPath, path])
  useEffect(() => {
    world.current?.setView(s.view, s.viewId > 0)
  }, [s.viewId, s.view, s])
  useEffect(() => {
    measure(null)
  }, [s.view, s.running, s.jogDir, s.stock.generation, s.stock.revision, s.viseOpen])
  useEffect(() => {
    world.current?.measure(points)
  }, [points])
  const [a, b] = points ?? []
  const exchange = s.changerPhase
  const changing = !!s.recovery || (s.segment?.kind === 'atc' && !s.isGraphics)
  const parked = s.pockets[s.activePocket - 1]
  const pocket = changing && exchange >= 0.75 ? s.modal.tool : parked
  const spindle = changing && exchange >= 0.75 ? (s.recovery?.target ?? s.segment?.tool ?? 0) : s.modal.tool
  const indexing = Math.abs(s.drumPosition - (s.activePocket - 1)) > 1e-4
  const phase = changing ? exchangePhase(exchange) : indexing ? 'Index' : 'Ready'
  const tag = (tool: number) => (tool ? 'T' + pad(tool) : 'Empty')
  return (
    <section aria-label="Machine simulator" className={'workspace view-' + s.view}>
      <div
        className={'world' + (s.realism.air ? ' air-mode' : '') + (points ? ' measuring' : '')}
        ref={host}
      />
      <svg ref={markers} className="probe-markers" aria-hidden="true">
        <line stroke="#bc172a" strokeWidth="2" strokeDasharray="4 3" visibility={b ? 'visible' : 'hidden'} />
        {['A', 'B'].map((label, i) => (
          <g key={label} visibility={points?.[i] ? 'visible' : 'hidden'}>
            <circle r="4" fill="#c41b30" stroke="white" strokeWidth="1.5" />
            <path d="M1 -3L9 -14" stroke="#c41b30" />
            <circle cx="12" cy="-19" r="10" fill="#bb2034" stroke="#fff" />
            <text x="12" y="-15" fill="white" fontSize="11" textAnchor="middle" fontWeight="bold">
              {label}
            </text>
          </g>
        ))}
      </svg>
      <div className="view-row">
        <div className="view-switch soft">
          {views.map(({ id, icon: Icon, name }) => (
            <button
              key={id}
              aria-label={name}
              title={id === 'changer' ? 'Side-mount tool changer' : name}
              aria-pressed={s.view === id}
              onClick={() => s.setView(id as View)}
            >
              <Icon size={16} />
              <span>{name}</span>
            </button>
          ))}
        </div>
        <button
          className={'soft setup-button' + (s.viseOpen ? ' vise-open' : '')}
          title="Change stock and operate the vise"
          aria-haspopup="dialog"
          onClick={() => s.open('setup')}
        >
          {s.viseOpen ? <LockKeyholeOpen size={17} /> : <Cuboid size={18} />}
          Setup
        </button>
        <div className="panel-options">
          <button
            title="Expand keypad"
            aria-label="Expand keypad"
            className="soft panel-toggle"
            onClick={() => s.open('keypad')}
          >
            <Keyboard size={18} />
          </button>
          <button
            title={s.hidePanel ? 'Show pendant' : 'Hide pendant'}
            aria-label={s.hidePanel ? 'Show pendant' : 'Hide pendant'}
            className="soft panel-toggle"
            onClick={() => {
              s.hidePanel = !s.hidePanel
              s.changed()
            }}
          >
            {s.hidePanel ? <PanelRightOpen size={18} /> : <PanelRightClose size={18} />}
          </button>
        </div>
      </div>
      {s.showControls && (
        <div className="dro">
          <small>
            {workLabel(s.modal.wcs)} <span>{s.unit}</span>
          </small>
          {AXES.map((a) => (
            <div key={a}>
              <b className={a}>{a.toUpperCase()}</b>
              <span>{s.readout(s.work[a])}</span>
            </div>
          ))}
        </div>
      )}
      {s.view === 'changer' && s.showControls && (
        <div className="changer-state soft" aria-label="Changer state" data-phase={phase}>
          <div>
            <b>P{pad(s.activePocket)}</b>
            <span>{exchange >= 0.39 && exchange < 0.75 ? 'On arm' : tag(pocket)}</span>
          </div>
          <div>
            <b>Spindle</b>
            <span>{exchange >= 0.39 && exchange < 0.75 ? 'Empty' : tag(spindle)}</span>
          </div>
          <strong>
            {s.emergency || s.alarm ? 'Stopped' : s.status === 'hold' ? 'Held · ' : ''}
            {!s.emergency && !s.alarm ? phase : ''}
          </strong>
          {changing && (
            <small>
              {s.recovery
                ? 'Recovery · ' + Math.round(exchange * 100) + '%'
                : toolEvents(exchange).purge
                  ? 'Taper air on'
                  : toolEvents(exchange).orienting
                    ? 'Orienting'
                    : toolEvents(exchange).release > 0.5
                      ? 'Drawbar open'
                      : 'Clamped'}
            </small>
          )}
          {changing && <progress max="1" value={exchange} aria-label="Exchange progress" />}
        </div>
      )}
      <div className="view-tools">
        <div className="tool-stack soft">
          <CameraTools s={s} />
          <button title="Zoom in" aria-label="Zoom in" onClick={() => world.current?.zoom(0.8)}>
            <Plus />
          </button>
          <button title="Zoom out" aria-label="Zoom out" onClick={() => world.current?.zoom(1.25)}>
            <Minus />
          </button>
          <button title="Reset view" aria-label="Reset view" onClick={() => s.setView(s.view)}>
            <Focus />
          </button>
        </div>
        <div className="tool-stack soft">
          <button
            title={s.doorOpen ? 'Close door' : 'Open door'}
            aria-label={s.doorOpen ? 'Close door' : 'Open door'}
            aria-pressed={s.doorOpen}
            onClick={() => {
              if (s.view !== 'machine') s.setView('machine')
              s.toggleDoor()
            }}
          >
            {s.doorOpen ? <DoorOpen /> : <DoorClosed />}
          </button>
          {s.view === 'machine' && (
            <SideWindows s={s} move={(side) => world.current?.setView('machine', true, side)} />
          )}
          <button
            title="Toolpath (F3)"
            aria-label="Toolpath"
            aria-pressed={s.showPath}
            onClick={() => s.toggleSetting(1)}
          >
            <Route />
          </button>
          {s.view === 'top' && (
            <button
              title="Inspect coordinates, depth and distance"
              aria-label="Measure surface"
              aria-pressed={!!points}
              disabled={s.running || !!s.jogDir}
              onClick={() => measure(points ? null : [])}
            >
              <Ruler />
            </button>
          )}
          <button
            title="Work light"
            aria-label="Work light"
            aria-pressed={s.light}
            onClick={() => s.toggleSetting(2)}
          >
            <Lightbulb />
          </button>
        </div>
      </div>
      <svg ref={triad} className="triad" aria-hidden="true" viewBox="-47 -47 94 94">
        {['#d4313c', '#11895a', '#216fd0'].map((color, i) => (
          <g key={color} data-axis={i}>
            <line stroke={color} strokeWidth="2.55" strokeLinecap="round" />
            <g>
              <circle r="9.2" fill={color} />
              <text y="3.85" fill="white" fontSize="11" fontWeight="700" textAnchor="middle">
                {'XYZ'[i]}
              </text>
            </g>
          </g>
        ))}
        <circle r="4" fill="#596577" />
      </svg>
      {error && (
        <div className="view-error">
          The 3D view requires WebGL 2. Check hardware acceleration in your browser.
        </div>
      )}
      {points && s.view === 'top' && !s.alarm && !s.emergency ? (
        <div className="probe soft" role="status">
          <div>
            <b>Stock top center · mm</b>
            <button aria-label="End measurement" title="End measurement" onClick={() => measure(null)}>
              <X size={16} />
            </button>
          </div>
          {!a && <span>Pick a point on the workpiece.</span>}
          {points.map((p, i) => (
            <code key={i}>
              {i ? 'B' : 'A'} X {fmt(p.x, 2)} Y {fmt(p.y, 2)} Z {fmt(p.z, 2)}
            </code>
          ))}
          {a && !b && <span>Pick another point to measure.</span>}
          {b && (
            <code className="delta">
              XY distance {fmt(Math.hypot(a.x - b.x, a.y - b.y), 2)} ΔZ {fmt(b.z - a.z, 2)}
            </code>
          )}
        </div>
      ) : (
        s.message && (
          <div role="status" className={'feedback ' + (s.emergency || s.alarm ? 'error' : '')}>
            <CircleAlert size={17} />
            {s.message}
            {s.collision && s.recording && (
              <button
                style={{ marginLeft: 10, color: 'inherit', textDecoration: 'underline' }}
                onClick={() => s.open('workshop')}
              >
                Replay collision
              </button>
            )}
          </div>
        )
      )}
      {s.hidePanel && (
        <button className="stop-cover soft" onClick={() => s.press('EMERGENCY STOP')}>
          <OctagonAlert />
          {s.emergency ? 'Release stop' : 'E-stop'}
        </button>
      )}
      <Playback s={s} />
    </section>
  )
}
