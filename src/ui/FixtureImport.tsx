import { useEffect, useState, useRef } from 'react'
import { fixtureCAD, placementError, positionCAD, type FixtureCAD } from '../cnc/fixture'
import { SMM, fmt, TABLE_CENTER } from '../cnc/machine'
import type { Pendant } from '../panel/pendant'
export function FixtureImport({ s }: { s: Pendant }) {
  function place(e: React.PointerEvent<HTMLCanvasElement>) {
    if (!cad) return
    const b = e.currentTarget.getBoundingClientRect()
    setX(Math.round(944 * ((e.clientX - b.left) / b.width - 0.5)))
    setY(Math.round(336 * (0.5 - (e.clientY - b.top) / b.height)))
  }
  const old = s.stock.fixture
  const [cad, model] = useState<FixtureCAD | undefined>(old?.cad)
  const [x, setX] = useState(old?.x ?? -180),
    [y, setY] = useState(old?.y ?? 0),
    [a, turn] = useState(old?.angle ?? 0)
  const [msg, info] = useState(''),
    [busy, wait] = useState(false)
  const el = useRef<HTMLCanvasElement>(null)
  const f = cad && Number.isFinite(x + y + a) && Math.abs(a) <= 360 ? positionCAD(cad, x, y, a) : undefined
  const error =
    cad && !f
      ? 'Enter finite positions and an angle from −360° to 360°.'
      : placementError(f, s.stock.blank, s.stock.twin)
  async function load(file: File) {
    wait(true)
    info('')
    try {
      const result = fixtureCAD(await (await import('./step')).readMeshes(file), file.name)
      model(result)
      setX(-120 - result.width / 2)
      setY(0)
      turn(0)
    } catch (e) {
      info(String(e))
    } finally {
      wait(false)
    }
  }
  const { width: w, depth: d } = SMM.table
  useEffect(() => {
    const g = el.current!.getContext('2d')!
    g.setTransform(1.5, 0, 0, -1.5, 708, 252)
    g.fillStyle = '#112437'
    g.fillRect(-472, -168, 944, 336)
    const rect = (x: number, y: number, width: number, depth: number, fill: string) => {
      g.fillStyle = fill
      g.fillRect(x - width / 2, y - depth / 2, width, depth)
    }
    rect(0, 0, w, d, '#718696')
    for (const slot of [-110, 0, 110]) rect(0, slot, 874, 16, '#2a3e52')
    rect(0, -32, 230, 242, '#254d75')
    const b = s.stock
    rect(b.blank.shift ?? 0, b.origin.y - TABLE_CENTER.y, b.blank.width, b.blank.depth, '#bdcfdf')
    rect(b.twin.setterX + 52, b.twin.setterY, 118, 54, '#1b2a39')
    g.fillStyle = '#ffcc76'
    g.beginPath()
    g.arc(b.twin.setterX, b.twin.setterY, 7, 0, Math.PI * 2)
    g.fill()
    g.strokeStyle = '#e7f2ff'
    g.setLineDash([4, 5])
    g.strokeRect(-203.2, -177.8, 406.4, 355.6)
    g.setLineDash([])
    if (!f) return
    g.save()
    g.translate(x, y)
    g.rotate((a * Math.PI) / 180)
    const { positions: p, indices: t } = f.cad
    g.fillStyle = error ? '#fa7b68' : '#47d4bc'
    for (let k = 0; k < t.length; k += 3) {
      g.beginPath()
      const i = 3 * t[k],
        j = 3 * t[k + 1],
        l = 3 * t[k + 2]
      g.moveTo(p[i], p[i + 1])
      g.lineTo(p[j], p[j + 1])
      g.lineTo(p[l], p[l + 1])
      g.fill()
    }
    g.restore()
    g.strokeStyle = error ? '#ffb7b7' : '#d1fff7'
    g.strokeRect(x - f.rx, y - f.ry, 2 * f.rx, 2 * f.ry)
  }, [x, y, a, cad, error, s.stock])
  return (
    <>
      <div className="report-title">
        <strong>Table accessory · STEP</strong>
        <div className="review-track">
          <label className="upload">
            {busy ? 'Reading…' : 'Select STEP'}
            <input
              type="file"
              accept=".step,.stp"
              disabled={busy}
              aria-label="Select fixture STEP"
              onChange={(e) => {
                const file = e.target.files?.[0]
                if (file) void load(file)
                e.target.value = ''
              }}
            />
          </label>
          {old && (
            <button
              disabled={!s.canConfigure || busy}
              onClick={() => {
                try {
                  s.installFixture()
                  model(undefined)
                  info('Accessory removed.')
                } catch (e) {
                  info(String(e))
                }
              }}
            >
              Remove fixture
            </button>
          )}
        </div>
      </div>
      <canvas
        width="1416"
        height="504"
        ref={el}
        style={{
          width: '100%',
          borderRadius: 8,
          touchAction: cad ? 'none' : 'auto',
          cursor: cad ? 'crosshair' : 'default',
        }}
        aria-label="Fixture placement on table"
        onPointerDown={(e) => {
          if (cad && e.button === 0) {
            e.currentTarget.setPointerCapture(e.pointerId)
            place(e)
          }
        }}
        onPointerMove={(e) => {
          if (e.currentTarget.hasPointerCapture(e.pointerId)) place(e)
        }}
      />
      <small>
        Click or drag to position the fixture center on the table. The dashed lines show the X travel limits.
        The mesh rests on the table at its lowest Z. The existing vise and setter remain installed.
      </small>
      {cad && (
        <>
          <strong>
            {cad.name} · {[cad.width, cad.depth, cad.height].map((v) => fmt(v, 1)).join(' × ')} mm ·{' '}
            {(cad.indices.length / 3).toLocaleString()} triangles
          </strong>
          <div className="job-fields">
            {(
              [
                ['Table X (mm)', x, setX],
                ['Table Y (mm)', y, setY],
                ['Rotation (° CCW)', a, turn],
              ] as const
            ).map(([title, v, set]) => (
              <label key={title}>
                {title}
                <input
                  type="number"
                  step="any"
                  value={Number.isFinite(v) ? v : ''}
                  onChange={(e) => set(e.target.valueAsNumber)}
                />
              </label>
            ))}
          </div>
          <div className="review-track">
            <button
              className="primary-action"
              disabled={!s.canConfigure || !!error || !f || busy}
              onClick={() => {
                try {
                  s.installFixture(f)
                  s.setView('inside')
                  s.close()
                  s.inform(cad.name + ' installed')
                } catch (e) {
                  info(String(e))
                }
              }}
            >
              Mount fixture
            </button>
            <span>{f ? 'Bounds ' + fmt(2 * f.rx, 1) + ' × ' + fmt(2 * f.ry, 1) + ' mm' : ''}</span>
          </div>
        </>
      )}
      {error && <p role="alert">{error}</p>}
      {msg && <p role="status">{msg}</p>}
      <small>
        One Z-up accessory, up to 150,000 triangles. Table fit uses conservative bounds. Motion checks use the
        imported faces. The simulator does not infer bolts or holding strength.
      </small>
    </>
  )
}
