import { proximity } from '../cnc/proximity'
import { gauge } from '../cnc/gauges'
import { useEffect, useMemo, useRef, useState } from 'react'
import { compare, inspect } from '../cnc/review'
import { intervals } from '../cnc/volume'
import { TOOLS, fmt, projection, clamp } from '../cnc/machine'
import type { Profile } from '../cnc/project'
import type { Pendant } from '../panel/pendant'

export function Inspection({ s, replay }: { s: Pendant; replay: boolean }) {
  const tape = replay ? s.recording : undefined,
    frames = tape?.frames ?? []
  const [index, seek] = useState(Math.max(0, frames.length - 1))
  const [slow, setSlow] = useState(false)
  const [playing, play] = useState(false)
  const [tolerance, setTolerance] = useState(0.1)
  const [target, setTarget] = useState<Profile>()
  const [error, report] = useState('')
  const [loading, busy] = useState(false)
  const stock = useMemo(() => tape?.seek(index) ?? s.stock, [tape, index, s.stock])
  const frame = frames[index],
    end = frames.length - 1
  const distance = useMemo(() => {
    if (!replay) return
    let min = Infinity,
      at = 0,
      label = ''
    frames.forEach((f, i) => {
      const tool = f.shape ?? TOOLS[f.tool - 1]
      if (!tool) return
      const n = proximity(s.stock, f.pos, tool)
      if (n.distance < min) {
        min = n.distance
        at = i
        label = n.label
      }
    })
    return Number.isFinite(min) ? { min, at, label } : undefined
  }, [replay, frames, s.stock])
  const [pins, setPins] = useState<number[][]>([])
  const w = stock.cols,
    h = stock.rows
  const top = useRef<HTMLCanvasElement>(null),
    section = useRef<HTMLCanvasElement>(null)
  const col = (x: number) => Math.round((x + stock.halfX) / stock.pitchX),
    row = (y: number) => Math.round((y + stock.halfY) / stock.pitchY)
  const [x, y] = pins.at(-1) ?? [
    clamp(col(frame?.pos.x ?? 0), 0, w - 1),
    clamp(row(frame?.pos.y ?? 0), 0, h - 1),
  ]
  const reading = useMemo(() => gauge(stock, x, y), [stock, x, y, index])
  const measured = inspect(stock, x, y)
  const diff = useMemo(() => (target ? compare(stock, target) : null), [target, stock, index])
  useEffect(() => {
    if (!playing) return
    if (index >= end) {
      play(false)
      return
    }
    const id = setTimeout(
      () => seek(index + 1),
      clamp((frames[index + 1].time - frame.time) * (slow ? 4000 : 500), slow ? 65 : 16, slow ? 1200 : 250),
    )
    return () => clearTimeout(id)
  }, [playing, index, end, frames, frame, slow])
  useEffect(() => {
    if (!top.current || !section.current) return
    const el = top.current!,
      ctx = el.getContext('2d')!
    el.width = w
    el.height = h
    const img = ctx.createImageData(w, h)
    for (let i = 0; i < w * h; i++) {
      const k = ((h - 1 - Math.floor(i / w)) * w + (i % w)) * 4
      const z = stock.heights[i],
        shade = 1 + z / stock.height
      const d = diff?.delta[i] ?? 0
      const edge =
        Math.abs(z - stock.heights[i ? i - 1 : 0]) > 0.1 ||
        Math.abs(z - stock.heights[i >= w ? i - w : i]) > 0.1
      const c = diff
        ? d > 0.001
          ? [255, 170, 40]
          : d < -0.001
            ? [247, 70, 82]
            : [39, 121, 127]
        : shade < 0.00001
          ? [14, 23, 37]
          : edge
            ? [54, 79, 111]
            : [170 * shade, 200 * shade, 222 * shade]
      img.data[k] = c[0]
      img.data[k + 1] = c[1]
      img.data[k + 2] = c[2]
      img.data[k + 3] = 255
    }
    ctx.putImageData(img, 0, 0)
    ctx.strokeStyle = '#1359d9'
    ctx.lineWidth = 1
    ctx.beginPath()
    ctx.moveTo(0, h - 1 - y)
    ctx.lineTo(w, h - 1 - y)
    ctx.stroke()
    for (const [px, py] of pins) {
      ctx.beginPath()
      ctx.arc(px, h - 1 - py, 5, 0, Math.PI * 2)
      ctx.stroke()
    }
    const tool = frame && (frame.shape ?? TOOLS[frame.tool - 1])
    if (frame && tool) {
      ctx.lineWidth = 2
      ctx.strokeStyle = frame.fault ? '#ff192d' : '#0052bd'
      ctx.beginPath()
      ctx.arc(col(frame.pos.x), h - 1 - row(frame.pos.y), tool.diameter / 2 / stock.pitchX, 0, Math.PI * 2)
      ctx.stroke()
      if (frame.fault) {
        ctx.fillStyle = '#ff3322'
        ctx.beginPath()
        const p = frame.witness ?? frame.pos
        ctx.arc(col(p.x), h - 1 - row(p.y), 5, 0, Math.PI * 2)
        ctx.fill()
      }
    }
    const side = section.current!,
      g = side.getContext('2d')!
    side.width = w
    side.height = 140
    const scale = 96 / stock.height
    for (let i = 0; i < w; i++) {
      const layers = intervals(stock, y * w + i)
      g.fillStyle = '#8cb6d3'
      for (let j = 0; j < layers.length; j += 2)
        g.fillRect(i, 40 - layers[j + 1] * scale, 1, (layers[j + 1] - layers[j]) * scale)
    }
    g.fillStyle = '#ffb747'
    g.fillRect(x, 0, 1, 140)
    if (frame && tool) {
      const tip = 40 - frame.pos.z * scale,
        u = col(frame.pos.x),
        r = tool.diameter / 2 / stock.pitchX
      g.fillStyle = frame.fault ? '#ff3547' : '#f4cb6e'
      g.fillRect(
        u - r,
        tip - (tool.length - projection(tool)) * scale,
        2 * r,
        (tool.length - projection(tool)) * scale,
      )
      g.fillRect(
        u - 20 / stock.pitchX,
        tip - tool.length * scale,
        40 / stock.pitchX,
        projection(tool) * scale,
      )
    }
  }, [stock, index, frame, pins, diff])
  async function targetFile(file: File) {
    busy(true)
    report('')
    try {
      const part = await (await import('./step')).importPart(file)
      compare(stock, part)
      setTarget(part)
    } catch (e) {
      report(String(e))
    } finally {
      busy(false)
    }
  }
  if (replay && !frames.length)
    return <p>Run a program or MDI move first. A feed hold lets you review motion up to the pause.</p>
  return (
    <>
      {replay ? (
        <div className="review-track">
          <button
            onClick={() => {
              if (index === end) seek(0)
              play(!playing)
            }}
          >
            {playing ? 'Pause' : 'Play'}
          </button>
          <input
            type="range"
            aria-label="Replay timeline"
            min={0}
            max={end}
            value={index}
            onChange={(e) => {
              play(false)
              seek(+e.target.value)
            }}
          />
          <b>
            {frame.time.toFixed(2)} s · L{frame.line + 1} · T{frame.tool}
          </b>
        </div>
      ) : (
        <div className="review-track">
          <label className="upload">
            {loading ? 'Reading…' : 'Compare STEP'}
            <input
              type="file"
              aria-label="Compare STEP"
              accept=".step,.stp"
              disabled={loading}
              onChange={(e) => {
                const f = e.target.files?.[0]
                if (f) void targetFile(f)
                e.target.value = ''
              }}
            />
          </label>
          {target ? (
            <button onClick={() => setTarget(undefined)}>Clear {target.name}</button>
          ) : (
            <span>Same XYZ envelope and orientation · mm</span>
          )}
        </div>
      )}
      {error && <p role="alert">{error}</p>}
      {replay && (
        <div className="v2-card">
          <label>
            <input type="checkbox" checked={slow} onChange={(ev) => setSlow(ev.target.checked)} />
            Slow replay
          </label>
          {distance && (
            <button
              className="secondary"
              onClick={() => {
                play(false)
                seek(distance.at)
              }}
            >
              Closest frame · {distance.label} · {fmt(distance.min, 2)} mm
            </button>
          )}
          <small>
            Sampled 3D clearance to jaw, setter disc and fixture envelopes. The dot marks{' '}
            {frame?.witness ? 'sampled stock contact' : 'the stopped tool axis'}.
          </small>
          {frames[end]?.fault && (
            <button
              className="secondary"
              onClick={() => {
                setSlow(true)
                seek(Math.max(0, end - 12))
                play(true)
              }}
            >
              Replay approach
            </button>
          )}
        </div>
      )}
      {frame?.fault && (
        <strong className="review-fault">
          {frame.witness && (
            <span>
              Surface X {fmt(frame.witness.x, 2)} Y {fmt(frame.witness.y, 2)} Z {fmt(frame.witness.z, 2)} mm
              ·{' '}
            </span>
          )}
          {frame.source} · {frame.fault} · stopped at X {fmt(frame.pos.x)} Y {fmt(frame.pos.y)} Z{' '}
          {fmt(frame.pos.z)}
        </strong>
      )}
      <div className="review-grid">
        <div className="review-map">
          <canvas
            ref={top}
            aria-label="Inspect workpiece"
            style={{ aspectRatio: w + '/' + h }}
            onClick={(e) => {
              const rect = e.currentTarget.getBoundingClientRect()
              const pin = [
                clamp(Math.round(((e.clientX - rect.left) * (w - 1)) / rect.width), 0, w - 1),
                clamp(Math.round(((rect.bottom - e.clientY) * (h - 1)) / rect.height), 0, h - 1),
              ]
              setPins(pins.length === 1 ? [pins[0], pin] : [pin])
            }}
          />
          <span>Section at Y {fmt(measured.y, 2)} mm</span>
          <canvas ref={section} aria-label="Material cross section" />
        </div>
        <div className="review-info">
          <b>{diff ? 'Volume comparison' : 'Stock coordinates'} · mm</b>
          {diff && (
            <>
              <p>🟠 Excess {fmt(diff.extra, 1)} mm³</p>
              <p>🔴 Missing {fmt(diff.missing, 1)} mm³</p>
              <p>Peak column error {fmt(diff.peak)}</p>
              <label>
                Column tolerance (mm)
                <input
                  type="number"
                  min="0"
                  step=".01"
                  value={tolerance}
                  onChange={(e) => setTolerance(Math.max(0, +e.target.value || 0))}
                />
              </label>
              <p>
                <b>{diff.peak <= tolerance ? 'Within tolerance' : 'Outside tolerance'}</b>
              </p>
              <p>
                Picked column · {fmt(Math.abs(diff.delta[y * w + x]), 3)} mm{' '}
                {diff.delta[y * w + x] > 0 ? 'excess' : diff.delta[y * w + x] < 0 ? 'missing' : 'match'}
              </p>
              <button
                onClick={() => {
                  let worst = 0
                  for (let i = 1; i < diff.delta.length; i++)
                    if (Math.abs(diff.delta[i]) > Math.abs(diff.delta[worst])) worst = i
                  setPins([[worst % w, Math.floor(worst / w)]])
                }}
              >
                Locate peak error
              </button>
            </>
          )}
          <p>
            X {fmt(measured.x, 2)} · Y {fmt(measured.y, 2)}
          </p>
          <details className="v2-card">
            <summary>Virtual gauges</summary>
            <div className="gauge-list">
              <b>Depth gauge · {reading.through ? 'Through' : fmt(reading.depth, 2) + ' mm'}</b>
              <span>
                Micrometer · {reading.through ? 'No material' : fmt(reading.thickness, 2) + ' mm outside'}
              </span>
              <span>
                Bore gauge ·{' '}
                {reading.diameters.length === 8
                  ? fmt(Math.min(...reading.diameters), 2) +
                    ' – ' +
                    fmt(Math.max(...reading.diameters), 2) +
                    ' mm'
                  : 'Pick a closed recess'}
              </span>
              <span>
                Calipers ·{' '}
                {pins.length === 2
                  ? 'ΔX ' +
                    fmt(Math.abs(pins[0][0] - x) * stock.pitchX, 2) +
                    ' · ΔY ' +
                    fmt(Math.abs(pins[0][1] - y) * stock.pitchY, 2) +
                    ' mm'
                  : 'Pick two points'}
              </span>
              <small>
                Eight chords at half depth through your pick. Grid {fmt(stock.pitchX, 3)} ×{' '}
                {fmt(stock.pitchY, 3)} mm.
              </small>
            </div>
          </details>
          <p>Depth {fmt(measured.depth, 2)}</p>
          <p>Material {fmt(measured.remaining, 2)}</p>
          {measured.width > 0 && measured.length > 0 && (
            <p>
              X / Y spans {fmt(measured.width, 2)} × {fmt(measured.length, 2)}
              {Math.abs(measured.width - measured.length) < 0.4 && (
                <>
                  <br />
                  Bore Ø ≈ {fmt((measured.width + measured.length) / 2, 2)}
                </>
              )}
            </p>
          )}
          {pins.length === 2 && (
            <p>
              Distance {fmt(Math.hypot((pins[0][0] - x) * stock.pitchX, (pins[0][1] - y) * stock.pitchY), 2)}{' '}
              XY
            </p>
          )}
          <small>
            Pick two points to measure distance. Pick a bore center for diameter spans. Grid ≤ 0.25 mm.
          </small>
          {pins.length > 0 && <button onClick={() => setPins([])}>Clear points</button>}
          {!replay && s.dynamics.report?.state === 'Complete' && (
            <button
              disabled={s.dynamics.report.samples.length >= 32}
              onClick={() => {
                const r = s.dynamics.report!
                r.samples.push(measured)
                if (diff && target)
                  r.target = { name: target.name, extra: diff.extra, missing: diff.missing, peak: diff.peak }
                s.changed()
              }}
            >
              Add to report ({s.dynamics.report.samples.length})
            </button>
          )}
        </div>
      </div>
      {replay && (
        <small>
          Recorded motion · The tool outline follows the recorded tip. Red marks the stopped assembly. Review
          leaves the machine unchanged.
        </small>
      )}
    </>
  )
}
