import type { Pendant } from '../../panel/pendant'
import { vpsFor } from '../../cnc/vps'
import './vps.css'
export function VPS({ s, pendant = false }: { s: Pendant; pendant?: boolean }) {
  const session = vpsFor(s),
    ref = session.refresh(),
    { Directory, Form } = ref
  return (
    <div className={'eugene-vps' + (pendant ? ' in-pendant' : '')}>
      {!pendant && (
        <div className="vps-toolbar">
          <button onClick={() => session.open()}>Open on pendant</button>
          <span>{s.unit.toUpperCase()} · Eugene VPS</span>
        </div>
      )}
      <div className="vps-screen">
        {session.state.t ? Form({ s: session.facade }) : Directory({ e: session.facade })}
      </div>
      {!pendant && (
        <div className="vps-input">
          <input
            aria-label="VPS input"
            value={s.input}
            placeholder={session.state.t ? 'Enter field value' : 'Search templates with F1'}
            onChange={(e) => {
              s.input = e.target.value
              s.changed()
            }}
            onKeyDown={(e) => {
              if (['ArrowDown', 'ArrowUp', 'F1', 'F4', 'Escape'].includes(e.key)) {
                session.handle(e.key === 'Escape' ? 'CANCEL' : e.key.replace('Arrow', '').toUpperCase())
                e.preventDefault()
                e.stopPropagation()
              } else if (e.key === 'Enter') {
                session.handle('ENTER')
                e.preventDefault()
              }
            }}
          />
          {['UP', 'DOWN', 'ENTER', 'CANCEL', 'F1', 'F4'].map((key) => (
            <button
              key={key}
              onClick={() => {
                if (key === 'CANCEL' && s.input) {
                  s.input = ''
                  s.changed()
                } else session.handle(key)
              }}
            >
              {key}
            </button>
          ))}
        </div>
      )}
      <div role="status" className="vps-message">
        {s.message}
      </div>
    </div>
  )
}
