import { PhysicalService } from './Realism'
import { useState } from 'react'
import { fmt } from '../cnc/machine'
import { tasks, serviceIssue, maintain, serviceDay, serviceEvent, checks, type Task } from '../cnc/service'
import type { Pendant } from '../panel/pendant'
export function Service({ s }: { s: Pendant }) {
  const u = s.utilities,
    day = serviceDay(u),
    [key, pick] = useState<Task>('air')
  const locked =
    s.active ||
    !s.powered ||
    s.emergency ||
    !!s.rpm ||
    s.modal.coolant ||
    !!s.jogDir ||
    s.jogLock ||
    !!s.auger
  const issue = serviceIssue(u, true)
  return (
    <>
      <div className="report-title">
        <strong>Virtual maintenance · Day {day}</strong>
        <span>
          {fmt(u.run / 3600, 2)} spindle hours · {fmt(u.distance / 1000, 1)} m traveled
        </span>
      </div>
      <details className="v2-card">
        <summary>Tool changer · sensor practice</summary>
        <label>
          Simulated input
          <select
            disabled={locked}
            value={s.changerFault}
            onChange={(ev) => {
              s.changerFault = ev.target.value as typeof s.changerFault
              s.changed()
            }}
          >
            <option value="none">Normal</option>
            <option value="pocket">Pocket down stuck · 626</option>
            <option value="clamp">Clamp confirmation missing · 134</option>
            <option value="home">Arm home missing · 2066</option>
          </select>
        </label>
        <p>
          Pocket up {Number(s.changerInputs.up)} · Pocket down {Number(s.changerInputs.down)} · Arm home{' '}
          {Number(s.changerInputs.home)} · Clamp feedback {s.changerFault === 'clamp' ? 'missing' : 'normal'}
        </p>
        <p>
          Try an M06 in the simulator. Restore Normal, press RESET and open RECOVER. A restores the last tool
          pair. M and ENTER step back through the simulation.
        </p>
      </details>
      <PhysicalService s={s} locked={locked} />
      <details className="v2-card">
        <summary>Flood nozzle aim</summary>
        <p>
          The five tips swivel independently. Negative values aim outward and positive values aim higher on
          the cutter.
        </p>
        {s.realism.nozzle.map((value, i) => (
          <label key={i}>
            Jet {i + 1}
            <input
              aria-label={'Jet ' + (i + 1)}
              type="range"
              min="-15"
              max="15"
              disabled={locked}
              value={value}
              onChange={(ev) => {
                s.realism.nozzle[i] = ev.target.valueAsNumber
                s.changed()
              }}
            />
            {value} mm · {fmt((value * 0.006 * 180) / Math.PI, 1)}°
          </label>
        ))}
        <button
          className="secondary"
          disabled={locked}
          onClick={() => {
            s.realism.nozzle.fill(0)
            s.changed()
          }}
        >
          Center jets
        </button>
      </details>
      <details className="v2-card">
        <summary>
          Probe diagnostics · {s.realism.signalFault || (s.realism.battery <= 10 ? 'Low battery' : 'Ready')}
        </summary>
        <label>
          Simulated battery (%)
          <input
            disabled={locked}
            type="range"
            value={s.realism.battery}
            onChange={(ev) => {
              s.realism.battery = ev.target.valueAsNumber
              s.changed()
            }}
          />
          {s.realism.battery}
        </label>
        {(['obstructed', 'dirtyProbe'] as const).map((k, i) => (
          <label key={k}>
            <input
              type="checkbox"
              disabled={locked}
              checked={s.realism[k]}
              onChange={(ev) => {
                s.realism[k] = ev.target.checked
                s.changed()
              }}
            />
            {i ? 'Contaminated stylus' : 'Obstruct optical signal'}
          </label>
        ))}
        <button
          className="secondary"
          disabled={locked}
          onClick={() => {
            Object.assign(s.realism, { battery: 100, dirtyProbe: false, obstructed: false })
            s.changed()
          }}
        >
          Clean, replace battery and restore signal
        </button>
        <small>Use Workshop → Probe for length and ball calibration.</small>
      </details>
      <details className="v2-card">
        <summary>Finish and cleaning</summary>
        <label>
          Paint and table wear
          <input
            type="range"
            min="0"
            max="100"
            value={Math.round(s.realism.scuff * 100)}
            disabled={locked}
            onChange={(e) => {
              s.realism.scuff = e.target.valueAsNumber / 100
              s.changed()
            }}
          />
          {Math.round(s.realism.scuff * 100)}%
        </label>
        <button
          disabled={locked}
          onClick={() => {
            s.realism.touches = 0
            s.changed()
          }}
        >
          Wipe fingerprints
        </button>
        <button
          disabled={locked}
          onClick={() => {
            s.realism.scuff = 0
            s.changed()
          }}
        >
          Refinish painted surfaces and table
        </button>
        <p>
          Clearing coolant removes stains and fingerprints. Scratches remain until you refinish the machine.
        </p>
      </details>
      {issue && <p role="alert">{issue}</p>}
      <div className="job-fields">
        {(
          [
            ['air', 'Air supply', 100, 'psi'],
            ['tank', 'Coolant', 170, 'L'],
            ['axis', 'Axis lubricant', 100, '%'],
            ['spindle', 'Spindle lubricant', 100, '%'],
            ['filter', 'Filter blockage', 100, '%'],
          ] as const
        ).map(([id, label, limit, unit]) => (
          <div
            key={id}
            style={{ display: 'grid', gap: 6, background: '#eef4fa', padding: 13, borderRadius: 8 }}
          >
            <div className="report-title">
              <b>{label}</b>
              <span>
                {fmt(u[id], 1)} {unit}
              </span>
            </div>
            <progress
              aria-label={label}
              style={{
                accentColor:
                  (id === 'filter' && u[id] > 75) || (id === 'air' && u[id] < 80) ? '#bd3c23' : '#0b8577',
              }}
              max={limit}
              value={u[id]}
            />
            <button
              disabled={locked || u[id] === (id === 'filter' ? 0 : limit)}
              onClick={() => {
                maintain(u, id)
                s.changed()
              }}
            >
              {tasks[id]}
            </button>
          </div>
        ))}
      </div>
      {locked && (
        <small>Stop motion and outputs, power on and release the E-stop to service the simulator.</small>
      )}
      <div className="review-track">
        <label>
          Practice fault{' '}
          <select value={key} onChange={(e) => pick(e.target.value as Task)}>
            {Object.entries({
              air: 'Low air',
              tank: 'Low coolant',
              axis: 'Axis reservoir empty',
              spindle: 'Spindle reservoir empty',
              filter: 'Filter plugged',
            }).map(([id, title]) => (
              <option key={id} value={id}>
                {title}
              </option>
            ))}
          </select>
        </label>
        <button
          disabled={locked}
          onClick={() => {
            maintain(u, key, true)
            s.changed()
          }}
        >
          Simulate fault
        </button>
        <button
          disabled={locked}
          onClick={() => {
            s.cleanup++
            s.realism.clean()
            serviceEvent(u, 'Cleaned work area')
            s.changed()
          }}
        >
          Clear chips and coolant
        </button>
        <span>Test on the next applicable command. Service before RESET.</span>
      </div>
      <details open>
        <summary>
          Inspection calendar · {checks.filter((v, i) => day - u.checked[i] >= v.days).length} due
        </summary>
        <div className="run-table">
          <table>
            <tbody>
              {checks.map((v, i) => {
                const due = u.checked[i] + v.days - day
                return (
                  <tr key={i}>
                    <td>{v.label}</td>
                    <td>{v.days === 7 ? 'Weekly' : v.days === 30 ? 'Monthly' : 'Six months'}</td>
                    <td className={due <= 0 ? 'review-fault' : ''}>
                      {due <= 0 ? 'Due now' : due + ' d left'}
                    </td>
                    <td>
                      <button
                        disabled={locked}
                        onClick={() => {
                          u.checked[i] = day
                          serviceEvent(u, 'Checked · ' + v.label)
                          s.changed()
                        }}
                      >
                        Log check
                      </button>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
        <button
          disabled={locked}
          onClick={() => {
            u.time += 7 * 86400
            s.changed()
          }}
        >
          Advance calendar 7 days
        </button>
      </details>
      <details>
        <summary>Service history ({u.log.length})</summary>
        {u.log.map((v, i) => (
          <p key={i}>
            Day {v.day} · {v.message}
          </p>
        ))}
      </details>
      <small>
        Simulation only. Capacity and minimum inlet pressure follow the Super Mini Mill specification.
        Depletion rates, low-level trips and calendar intervals in days are approximations.
      </small>
    </>
  )
}
