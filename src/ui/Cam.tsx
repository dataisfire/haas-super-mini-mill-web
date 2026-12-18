import { useMemo, useState } from 'react'
import type { Pendant } from '../panel/pendant'
import type { NCProgram } from '../cnc/programs'
import { readTools, readNC, reviewImport, applyImport, type ToolRow } from '../cnc/cam'
import { fmt } from '../cnc/machine'
import demoNC from '../../examples/fusion/fixture-plate.nc?raw'
import demoTools from '../../examples/fusion/tool-library.json?raw'
import threadNC from '../../examples/fusion/thread-pair.nc?raw'
import threadTools from '../../examples/fusion/thread-tools.json?raw'

export function Cam({ s }: { s: Pendant }) {
  const [file, nc] = useState<NCProgram>()
  const [rows, tools] = useState<ToolRow[]>([])
  const [name, title] = useState('')
  const [message, say] = useState('')
  const [busy, pending] = useState(false)
  async function load(f: File, library: boolean) {
    pending(true)
    say('')
    if (library) {
      tools([])
      title('')
    } else nc(undefined)
    try {
      if (f.size > (library ? 8 * 1024 * 1024 : 512 * 1024))
        throw Error('File is too large. Use up to 8 MiB of JSON or 512 KiB of NC.')
      const content = await f.text()
      if (library) {
        tools(readTools(content))
        title(f.name)
      } else nc(readNC(f.name, content))
    } catch (e) {
      say(String(e))
    } finally {
      pending(false)
    }
  }
  function edit(i: number, change: Partial<ToolRow>) {
    tools(rows.map((row, j) => (i === j ? { ...row, ...change } : row)))
  }
  const preview = useMemo(() => {
    if (!rows.length && !file) return
    try {
      return reviewImport(s, rows, file)
    } catch (e) {
      return e instanceof Error ? e.message : String(e)
    }
  }, [rows, file, s])
  function apply() {
    try {
      const n = applyImport(s, rows, file)
      if (!file) {
        tools([])
        title('')
        say(n + ' tools installed. Save setup to keep them.')
      } else s.inform(n + ' tools installed · ' + file.name + ' selected. Run Verify before playback.')
    } catch (e) {
      say(String(e))
    }
  }
  return (
    <>
      <div className="report-title">
        <strong>Fusion · three-axis mill</strong>
        <div className="review-track">
          <button
            disabled={busy}
            onClick={() => {
              nc(readNC('fixture-plate.nc', demoNC))
              tools(readTools(demoTools))
              title('tool-library.json')
              say('')
            }}
          >
            Try sample pair
          </button>
          <button
            disabled={busy}
            onClick={() => {
              nc(readNC('thread-pair.nc', threadNC))
              tools(readTools(threadTools))
              title('thread-tools.json')
              say('')
            }}
          >
            Try G84 / G74
          </button>
        </div>
      </div>
      <p className="run-note">
        Choose the posted Haas NGC program, a Fusion tool library exported as JSON, or both. Import stays on
        this device. Review the mappings before applying. A library alone can be used with an existing
        program.
      </p>
      <div className="review-track">
        {['Posted NC', 'Tool library JSON'].map((label, i) => (
          <label key={label} className="upload">
            {label}
            <input
              disabled={busy}
              type="file"
              aria-label={label}
              accept={i ? '.json' : '.nc,.tap,.cnc,.gcode,.txt'}
              onChange={(e) => {
                const f = e.target.files?.[0]
                if (f) void load(f, !!i)
                e.target.value = ''
              }}
            />
          </label>
        ))}
        {(file || rows.length > 0) && (
          <button
            disabled={busy}
            onClick={() => {
              nc(undefined)
              tools([])
              title('')
              say('')
            }}
          >
            Clear selection
          </button>
        )}
      </div>
      {name && <strong>{name}</strong>}
      {rows.length > 0 && (
        <div className="run-table" style={{ maxHeight: '30vh' }}>
          <table>
            <thead>
              <tr>
                {['Fit', 'T', 'Tool', 'Ø mm', 'Gauge mm', 'Holder', 'Review'].map((l) => (
                  <th key={l}>{l}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={i}>
                  <td>
                    <input
                      type="checkbox"
                      aria-label={'Include item ' + (i + 1)}
                      checked={r.include}
                      disabled={!!r.error}
                      onChange={(e) => edit(i, { include: e.target.checked })}
                    />
                  </td>
                  <td>
                    <input
                      type="number"
                      min={1}
                      max={31}
                      aria-label={'Tool number ' + (i + 1)}
                      value={r.id || ''}
                      disabled={!!r.error}
                      style={{ width: 52 }}
                      onChange={(e) => edit(i, { id: Number(e.target.value) })}
                    />
                  </td>
                  <td title={r.label}>{r.label.slice(0, 26)}</td>
                  <td>{r.tool && fmt(r.tool.diameter, 2)}</td>
                  <td>{r.tool && fmt(r.tool.length, 2)}</td>
                  <td>{r.tool?.holder}</td>
                  <td
                    style={{ whiteSpace: 'normal', minWidth: 160, textAlign: 'left' }}
                    className={r.error ? 'review-fault' : ''}
                  >
                    {r.error || r.note || 'Matched'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {file && (
        <details>
          <summary>{file.name} · View posted code</summary>
          <pre>{file.text}</pre>
        </details>
      )}
      {typeof preview === 'string' ? (
        <p role="alert">{preview}</p>
      ) : (
        preview && (
          <>
            <p>
              {preview.numbers.size} assemblies to fit{' '}
              {file ? ' · ' + preview.blocks + ' blocks · ' + s.unit : ''}
            </p>
            {preview.warnings.map((w) => (
              <p className="run-note" key={w}>
                {w}
              </p>
            ))}
            <small>
              Selected tools replace the corresponding assemblies and reset those H, D and wear entries. Check
              holder geometry and verify the program after import. Unsupported commands stop validation.
            </small>
            <div className="review-track">
              <button className="primary-action" disabled={busy || !s.canConfigure} onClick={apply}>
                Apply import
              </button>
            </div>
          </>
        )
      )}
      {message && <span role="status">{message}</span>}
    </>
  )
}
