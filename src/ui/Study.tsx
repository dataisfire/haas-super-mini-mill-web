import { useState } from 'react'
import { STLLoader } from 'three/addons/loaders/STLLoader.js'
import type { Pendant } from '../panel/pendant'
import { compare, type Reference } from '../cnc/reference'
import { fmt } from '../cnc/machine'
import type { review } from '../cnc/review'
import { simulateVolume, type Volume } from '../cnc/volume'

export function Section({ result, s }: { result: ReturnType<typeof review>; s: Pendant }) {
  const [volume, set] = useState<Volume>()
  const [row, move] = useState(0)
  const [slot, choose] = useState(false)
  const [error, fail] = useState('')
  const v = volume
  return (
    <>
      <h3>
        Solid section <small>Separate 0.5 mm simulation</small>
      </h3>
      <label>
        <input
          type="checkbox"
          checked={slot}
          onChange={() => {
            choose(!slot)
            set(undefined)
          }}
        />{' '}
        Try a 3 mm T-slot head with half-diameter neck on T1
      </label>
      <button
        className="secondary"
        onClick={() => {
          try {
            const next = simulateVolume(s.stock, result.trace, slot ? 1 : 0)
            set(next)
            move(Math.floor(next.ny / 2))
            fail('')
          } catch (e) {
            fail(String(e))
          }
        }}
      >
        Simulate solid removal
      </button>
      {error && <p>{error}</p>}
      {v && (
        <>
          <svg
            viewBox={'0 0 ' + v.nx + ' ' + v.stock.blank.height * 2}
            style={{ background: '#13263a', maxHeight: 180, width: '100%' }}
            aria-label="Remaining material in XZ section"
          >
            {Array.from({ length: v.nx }, (_, i) => {
              const col = v.column(i, row)
              return col.map((z, k) =>
                k % 2 ? (
                  <rect
                    key={i + '-' + k}
                    x={i}
                    y={-z * 2}
                    width={1.05}
                    height={(z - col[k - 1]) * 2}
                    fill="#97ccc9"
                  />
                ) : null,
              )
            })}
          </svg>
          <small>
            Y {fmt((row + 0.5) * v.dy - v.stock.halfY)} mm · Removed {fmt(v.removed / 1000)} cm³
          </small>
          <input
            aria-label="Section row"
            type="range"
            min={0}
            max={v.ny - 1}
            value={row}
            onChange={(e) => move(+e.target.value)}
          />
        </>
      )}
    </>
  )
}

export function Models({ s }: { s: Pendant }) {
  const [kind, choose] = useState<Reference['kind']>('part')
  const [message, set] = useState('')
  return (
    <>
      <h3>
        STL reference <small>Local · mm · Z up</small>
      </h3>
      <div className="spec-config">
        <label>
          Origin
          <select value={kind} onChange={(e) => choose(e.target.value as Reference['kind'])}>
            <option value="part">Part · stock top center</option>
            <option value="fixture">Fixture · table center</option>
            <option value="holder">Holder · spindle gauge line</option>
          </select>
        </label>
        <label>
          Reference mesh
          <input
            type="file"
            accept=".stl"
            disabled={!s.canConfigure}
            style={{ width: '100%' }}
            onChange={async (e) => {
              const f = e.target.files?.[0]
              if (!f) return
              e.target.value = ''
              try {
                if (f.size > 12000000) throw Error('Use a file under 12 MB.')
                const buffer = await f.arrayBuffer()
                if (
                  buffer.byteLength < 84 ||
                  new DataView(buffer).getUint32(80, true) * 50 + 84 !== buffer.byteLength
                )
                  throw Error('Use binary STL.')
                const g = new STLLoader().parse(buffer)
                const vertices = new Float32Array(g.getAttribute('position').array)
                g.dispose()
                if (!vertices.length || !vertices.every((n) => Number.isFinite(n) && Math.abs(n) < 5000))
                  throw Error('Invalid mesh coordinates.')
                if (!s.canConfigure) return
                s.reference = { name: f.name, kind, vertices, tool: s.modal.tool }
                s.changed()
                set('')
              } catch (e) {
                set(String(e))
              }
            }}
          />
        </label>
      </div>
      <p className="spec-note">
        Translucent visual overlay only. Fixture and holder meshes do not modify collision checks. Compare
        uses the current stock and the upper part surface.
      </p>
      {s.reference && (
        <>
          <b>{s.reference.name}</b>
          <div className="spec-config">
            <button
              className="secondary"
              disabled={s.reference.kind !== 'part'}
              onClick={() => {
                try {
                  const r = compare(s.stock, s.reference!.vertices)
                  set(
                    r.samples +
                      ' samples · Excess ' +
                      fmt(r.excess) +
                      ' · Gouge ' +
                      fmt(r.gouge) +
                      ' · RMS ' +
                      fmt(r.rms) +
                      ' mm',
                  )
                } catch (e) {
                  set(String(e))
                }
              }}
            >
              Compare stock
            </button>
            <button
              className="secondary"
              onClick={() => {
                s.reference = undefined
                s.changed()
                set('')
              }}
            >
              Remove overlay
            </button>
          </div>
        </>
      )}
      {message && <p>{message}</p>}
    </>
  )
}
