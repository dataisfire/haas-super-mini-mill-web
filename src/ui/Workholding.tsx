import { useEffect, useMemo, useRef, useState } from 'react'
import type { Pendant } from '../panel/pendant'
import { viseLoad, contactAreas, remount, reorient, turns, type Turn } from '../cnc/operations'
import { blankError } from '../cnc/stock'
import { clamp, fmt, VISE } from '../cnc/machine'

export function Workholding({ s }: { s: Pendant }) {
  const stock = s.stock,
    b = stock.blank
  const [op, turn] = useState<Turn>(turns[0])
  const [shift, x] = useState(b.shift ?? 0),
    [parallel, h] = useState(b.parallel ?? 39),
    [liner, d] = useState(b.liner ?? 0)
  const [inset, move] = useState(b.inset ?? 8),
    [datum, wcs] = useState(0),
    [error, report] = useState('')
  const [relief, mill] = useState(b.relief ?? 0)
  const installed = s.supportsInstalled
  const board = useRef<HTMLCanvasElement>(null)
  const preview = useMemo(() => {
    try {
      return { part: reorient(stock, op), issue: '' }
    } catch (e) {
      return { part: stock, issue: e instanceof Error ? e.message : String(e) }
    }
  }, [stock, op, stock.revision])
  const { part } = preview
  const { width, depth } = part.blank
  const setup = { ...part.blank, parallel, shift, liner, inset, relief }
  const reason = preview.issue || blankError(setup)
  const area = useMemo(
    () => (reason ? undefined : contactAreas(part, setup)),
    [part, parallel, shift, liner, inset, relief, reason],
  )
  const load = viseLoad(
    s.clampKN,
    area ? Math.min(...area.sides.map((a) => a.jaw)) : 0,
    area?.grip ?? 0,
    part.height - (area?.grip ?? 0),
    s.gripLoad.demand / 0.65,
    s.modal.coolant,
  )
  const gap = s.viseOpen ? s.jawGap : 0
  const max = Math.min(40, width / 2 - 5)
  const drag = useRef<number | null>(null)
  const stop = reason || s.setupBlock(setup) || s.seatingIssue || area?.error
  const plate = useMemo(() => {
    const surface = document.createElement('canvas')
    const { cols, rows, heights } = part
    surface.width = cols
    surface.height = rows
    const g = surface.getContext('2d')!
    const img = g.createImageData(cols, rows)
    for (let i = 0; i < heights.length; i++) {
      const k = 4 * ((rows - 1 - Math.floor(i / cols)) * cols + (i % cols))
      const low = part.layers.get(i)?.[0] ?? -part.height
      const dim = 0.95 + (heights[i] / part.height) * 0.75
      const hollow = low > -part.height + 0.001
      img.data[k] = hollow ? 207 : 185 * dim
      img.data[k + 1] = hollow ? 147 : 214 * dim
      img.data[k + 2] = hollow ? 70 : 235 * dim
      img.data[k + 3] = heights[i] <= -part.height + 1e-5 ? 0 : 235
    }
    g.putImageData(img, 0, 0)
    return surface
  }, [part, stock.revision])
  useEffect(() => {
    const c = board.current!,
      g = c.getContext('2d')!
    g.setTransform(3, 0, 0, 3, 495, 300)
    g.fillStyle = '#102337'
    g.fillRect(-165, -100, 330, 200)
    if (reason) return
    g.fillStyle = '#233d55'
    for (let i = -160; i <= 160; i += 10) g.fillRect(i, -100, 0.25, 200)
    for (let i = -100; i <= 100; i += 10) g.fillRect(-165, i, 330, 0.25)
    g.font = 'bold 8px Segoe UI'
    g.textAlign = 'center'
    const y0 = -depth / 2 - gap / 2,
      y1 = depth / 2 + gap / 2
    for (const y of [y0 - liner - 18, y1 + liner]) {
      g.fillStyle = '#3d648a'
      g.fillRect(-76, y, 152, 18)
      g.fillStyle = '#f1f7fa'
      g.fillText(y < 0 ? 'FIXED JAW' : 'MOVING JAW', 0, y + 12)
    }
    if (liner) {
      g.fillStyle = '#7894ab'
      g.fillRect(-76, y0 - liner, 152, liner)
      g.fillRect(-76, y1, 152, liner)
      if (relief) {
        g.fillStyle = '#bac6d1'
        for (const y of [y0 - liner, y1]) g.fillRect(-relief / 2, y, relief, liner)
      }
    }
    g.drawImage(plate, shift - width / 2, y0, width, depth)
    g.strokeStyle = '#eaf6ff'
    g.lineWidth = 0.8
    g.strokeRect(shift - width / 2, y0, width, depth)
    if (installed) {
      for (const y of [y0 + inset, y0 + depth - inset]) {
        g.fillStyle = '#2cb49a59'
        g.fillRect(-70, y - 5, 140, 10)
        g.strokeStyle = '#026b62'
        g.strokeRect(-70, y - 5, 140, 10)
      }
    }
    g.setLineDash([3, 2])
    g.strokeStyle = '#678099'
    g.beginPath()
    g.moveTo(0, -95)
    g.lineTo(0, 95)
    g.stroke()
    g.setLineDash([])
    g.fillStyle = '#103755'
    g.fillRect(shift - 24, -gap / 2 - 7, 48, 14)
    g.fillStyle = '#fff'
    g.fillText('X ' + fmt(shift, 1), shift, 3 - gap / 2)
  }, [reason, plate, shift, width, depth, gap, liner, relief, inset, installed])
  function apply() {
    try {
      remount(s, op, setup, datum)
      s.setView('inside')
      s.close()
      s.inform(
        'Op ' +
          (s.stock.operations.length + 1) +
          ' clamped · ' +
          (datum ? 'G' + datum + ' at stock top' : 'Offsets unchanged'),
      )
    } catch (e) {
      report(String(e))
    }
  }
  return (
    <>
      <div className="report-title">
        <b>
          05-0002 · Op {stock.operations.length + 1} · {s.viseOpen ? 'Vise open' : 'Clamped'}
        </b>
        <button
          disabled={!!s.setupBlock()}
          onClick={() => {
            s.toggleVise()
            report('')
          }}
        >
          {s.viseOpen ? 'Close vise' : 'Open vise'}
        </button>
      </div>
      <div className="review-grid">
        <div>
          <div className="setup-plot">
            <canvas
              width="990"
              height="600"
              ref={board}
              aria-label="Drag stock along the jaws"
              className="setup-map"
              onPointerDown={(e) => {
                e.currentTarget.setPointerCapture(e.pointerId)
                drag.current =
                  (Number.isFinite(shift) ? shift : 0) -
                  (e.clientX * 330) / e.currentTarget.getBoundingClientRect().width
              }}
              onPointerMove={(e) => {
                if (drag.current !== null)
                  x(
                    clamp(
                      Math.round(
                        (drag.current + (330 * e.clientX) / e.currentTarget.getBoundingClientRect().width) *
                          10,
                      ) / 10,
                      -max,
                      max,
                    ),
                  )
              }}
              onLostPointerCapture={() => (drag.current = null)}
            />
          </div>
          <small>
            Drag left or right. Teal shows the supports. Amber marks recessed areas underneath. Preview
            dimensions in mm.
          </small>
        </div>
        <div className="review-info">
          <strong>
            {s.viseOpen ? 'Jaw open' : 'Jaw seated'} ·{' '}
            {fmt(s.stock.blank.depth + 2 * (s.stock.blank.liner ?? 0) + gap, 1)} mm
          </strong>
          <small>
            {s.viseOpen
              ? 'Clearance ' + fmt(gap, 1) + ' mm · ' + fmt(gap / 5, 2) + ' estimated turns to contact'
              : 'Stock against fixed jaw'}
          </small>
          <label>
            Simulated preload · {s.clampKN} kN
            <input
              aria-label="Simulated preload"
              type="range"
              min="0"
              max="24"
              step=".5"
              value={s.clampKN}
              disabled={!s.viseOpen || !s.canConfigure}
              onChange={(e) => s.setPreload(+e.target.value)}
            />
          </label>
          <small>
            {s.viseOpen ? 'Predicted' : 'Estimated'} grip · {fmt(load.capacity, 0)} N ·{' '}
            {fmt(s.gripLoad.lift * 1000, 1)} µm lift · {fmt(s.gripLoad.displacement * 1000, 1)} µm shift
          </small>
          <small>Simulation only. Open jaws to change preload.</small>
          <strong>Vise mounting · middle slot</strong>
          {s.mountTurns.map((v, i) => (
            <button key={i} disabled={!s.viseOpen || !!s.setupBlock()} onClick={() => s.adjustMount(i)}>
              {v ? 'Loosen' : 'Tighten'} {i ? 'right' : 'left'} bolt
            </button>
          ))}
          <small>{s.seatingIssue || 'Both bolts seated · parallels installed'}</small>
          <strong>Contact preview</strong>
          {area?.sides.map((v, i) => (
            <div key={i}>
              <b>
                {i ? 'Fixed' : 'Moving'} jaw · {fmt(v.jaw, 0)} mm²
              </b>
              <p>Support {installed ? fmt(v.base, 0) : 0} mm²</p>
              <progress
                aria-label={(i ? 'Rear' : 'Front') + ' support coverage'}
                value={installed ? v.base : 0}
                max={v.possible || 1}
              />
            </div>
          ))}
          <small>
            Grip {fmt(area?.grip ?? 0, 1)} mm · geometric contact only. Check stability separately.
          </small>
          <button disabled={!s.viseOpen} onClick={() => s.adjustMount(2)}>
            {installed ? 'Remove parallels' : 'Install parallels'}
          </button>
        </div>
      </div>
      <div className="v2-card">
        <b>Second operation</b>
        <button
          className="secondary"
          onClick={() => {
            turn(turns[1])
            wcs(55)
            report('')
          }}
        >
          Preview X flip · G55
        </button>
        <label>
          Mill center relief in both soft jaws (mm)
          <input
            type="number"
            min="0"
            max="130"
            value={relief}
            onChange={(ev) => {
              const n = +ev.target.value
              mill(n)
              if (n > 0 && liner < 3) d(6)
            }}
          />
        </label>
        <small>15 mm deep through the liner. Zero restores flat liners. Apply by reclamping.</small>
      </div>
      <div className="job-fields">
        <label>
          Orientation
          <select
            value={op}
            onChange={(e) => {
              turn(e.target.value as Turn)
              report('')
            }}
          >
            {turns.map((t) => (
              <option key={t}>{t}</option>
            ))}
          </select>
        </label>
        <label>
          Datum after clamping
          <select value={datum} onChange={(e) => wcs(+e.target.value)}>
            <option value={0}>Keep offsets</option>
            {[54, 55, 56, 57, 58, 59].map((v) => (
              <option key={v} value={v}>
                G{v} · top center
              </option>
            ))}
          </select>
        </label>
        {(
          [
            ['X offset (±' + max + ' mm)', shift, x],
            ['Parallels (30–41 mm)', parallel, h],
            ['Jaw liners (0–10 mm)', liner, d],
            ['Parallel inset (mm)', inset, move],
          ] as const
        ).map(([label, v, set]) => (
          <label key={label}>
            {label}
            <input
              type="number"
              step="0.1"
              value={Number.isFinite(v) ? v : ''}
              onChange={(e) => set(e.target.valueAsNumber)}
            />
          </label>
        ))}
      </div>
      <div className="review-track">
        <span>Jaw gap {fmt(gap, 1)} mm</span>
        <input
          aria-label="Adjust jaw gap"
          type="range"
          min="0"
          max={VISE.gap}
          step=".1"
          disabled={!s.viseOpen}
          value={gap}
          onChange={(e) => {
            s.jawGap = +e.target.value
            s.changed()
          }}
        />
        <button className="primary-action" disabled={!s.viseOpen || !!stop} onClick={apply}>
          Clamp setup
        </button>
      </div>
      <small role={stop || error ? 'alert' : 'status'}>
        {stop ||
          error ||
          'Clamp setup closes the remaining gap and applies the preview. Closing the vise alone discards the preview.'}
      </small>
    </>
  )
}
