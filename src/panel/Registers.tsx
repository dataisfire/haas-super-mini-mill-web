import { workLabel } from '../cnc/machine'
import { useEffect, useRef } from 'react'
import { alarmTabs, currentTabs, macroCount, macroNumber, type Pendant } from './pendant'
import { pad } from '../cnc/machine'

type Props = { s: Pendant }
export function Tabs({ s }: Props) {
  const alarms = s.display === 'alarms'
  return (
    <div className="lcd-tabs">
      {(alarms ? alarmTabs : currentTabs).map((name, i) => (
        <button
          key={name}
          className={(alarms ? s.alarmTab : s.currentTab) === i ? 'here' : ''}
          onClick={() => s.chooseTab(i)}
        >
          {name}
        </button>
      ))}
    </div>
  )
}
export function Macros({ s }: Props) {
  const start = 16 * Math.floor(s.macroIndex / 16)
  return (
    <div className="register-page">
      <div className="macro-grid">
        {Array.from({ length: Math.min(16, macroCount - start) }, (_, k) => {
          const i = start + k,
            n = macroNumber(i),
            v = s.macroValue(i)
          return (
            <button
              className={i === s.macroIndex ? 'here' : ''}
              key={i}
              onClick={() => {
                s.macroIndex = i
                s.input = ''
                s.clearMacro = false
                s.changed()
              }}
            >
              <span>#{n}</span>
              <b>{v === undefined ? '—' : Math.abs(v) >= 1e6 ? v.toExponential(4) : Number(v.toFixed(6))}</b>
            </button>
          )
        })}
      </div>
      <div className="offset-foot">
        {s.active ? 'Running · Read only' : '↑ ↓ Search #   ·   ENTER Set   ·   ORIGIN Clear'}
      </div>
      {s.clearMacro && (
        <div className="clear-macros">
          <strong>Set variables to zero</strong>
          {[
            '1   Cell #' + macroNumber(s.macroIndex),
            '2   Displayed column',
            '3   All local and global variables',
            'CANCEL',
          ].map((text, i) => (
            <button key={text} onClick={() => s.press(i === 3 ? 'CANCEL' : String(i + 1))}>
              {text}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
function action(s: Pendant) {
  if (s.workProbeMounted) return 'Retract Z and exchange the work probe before starting a cut.'
  if (/VPS/i.test(s.alarm))
    return 'Press RESET, open VPS and regenerate the complete cycle with the current units.'
  if (s.collision)
    return 'Review the contact in Workshop → Replay. Check tool projection, offsets and clearances.'
  if (/supply|lubricant|low coolant|coolant flow/i.test(s.alarm))
    return 'Open Workshop → Service and correct the indicated fault.'
  if (/broken|pitch|fit a tap/i.test(s.alarm))
    return 'Check the assembly in Workshop → Tooling and measure the replacement with the OTS.'
  if (s.alarm) return 'Check the setup and source block before pressing RESET.'
  return 'See Alarm History to review previous stops.'
}
function Memo({ s }: Props) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = ref.current
    if (el) el.scrollTop = el.scrollHeight
  }, [s.memo])
  return (
    <>
      <div className="operator-message" ref={ref}>
        {s.memo || 'Type an operator note here.'}
        <i />
      </div>
      <div className="offset-foot">DELETE Line · ERASE PROGRAM All · {s.memo.length}/512</div>
    </>
  )
}
export function Alarms({ s }: Props) {
  const event = s.history[s.alarmIndex]
  const start = Math.max(0, Math.min(s.alarmIndex - 1, s.history.length - 3))
  return (
    <>
      <Tabs s={s} />
      {s.alarmTab === 0 ? (
        <div className="active-alarm">
          <strong className={s.alarm ? 'trip' : ''}>{s.alarm || 'No Active Alarms'}</strong>
          {s.alarm && event && (
            <b>
              {event.file}
              {event.line !== null ? ' · L' + (event.line + 1) : ''} · {workLabel(event.wcs)} · T
              {pad(event.tool)}
            </b>
          )}
          <div>{action(s)}</div>
          {s.alarm && (
            <button
              className="lcd-link"
              onClick={() =>
                s.open(
                  'workshop',
                  s.collision
                    ? 'Replay'
                    : /VPS/i.test(s.alarm)
                      ? 'VPS'
                      : /supply|lubricant|low coolant|coolant flow/i.test(s.alarm)
                        ? 'Service'
                        : /broken|pitch|fit a tap/i.test(s.alarm)
                          ? 'Tooling'
                          : 'Verify',
                )
              }
            >
              Review in Workshop
            </button>
          )}
          {s.workProbeMounted && !s.alarm && !s.active && (
            <button className="lcd-link" onClick={() => s.changePocket(s.activePocket)}>
              Retract and return T31
            </button>
          )}
          {!!s.history.length && (
            <button className="lcd-link" onClick={() => s.chooseTab(2)}>
              View stop details
            </button>
          )}
        </div>
      ) : s.alarmTab === 1 ? (
        <Memo s={s} />
      ) : s.alarmTab === 3 ? (
        <div className="key-records">
          {s.keyHistory.slice(s.keyIndex, s.keyIndex + 16).map((key, i) => (
            <div key={i}>
              <span>{s.keyHistory.length - i - s.keyIndex}</span>
              {key}
            </div>
          ))}
        </div>
      ) : !event ? (
        <div className="active-alarm">No alarm history</div>
      ) : (
        <>
          <div className="alarm-records">
            {s.history.slice(start, start + 3).map((v, i) => (
              <button
                key={start + i}
                className={v === event ? 'here' : ''}
                title={v.message}
                onClick={() => {
                  s.alarmIndex = start + i
                  s.changed()
                }}
              >
                {v.time}　{v.message}
              </button>
            ))}
          </div>
          <div className="alarm-record">
            <strong>{event.message}</strong>
            <div title={event.file}>
              {event.date} · {event.file}
              {event.line !== null ? ' · L' + (event.line + 1) : ''}
            </div>
            <div>
              {event.changer ? (
                `P${pad(event.changer.pocket)} → T${pad(event.changer.target)} · ${Math.round(100 * event.changer.phase)}% · UP${+event.changer.up} DN${+event.changer.down} HOME${+event.changer.home}`
              ) : (
                <>
                  {workLabel(event.wcs)} · T{pad(event.tool)} · {event.rpm} RPM · {event.mode}
                </>
              )}
            </div>
            <b>
              M {s.unit} · X{s.readout(event.machine.x)} Y{s.readout(event.machine.y)} Z
              {s.readout(event.machine.z)}
            </b>
          </div>
          <div className="offset-foot">
            ↑ ↓ Select · Type text + F1 Search · {s.alarmIndex + 1}/{s.history.length}
          </div>
        </>
      )}
    </>
  )
}
