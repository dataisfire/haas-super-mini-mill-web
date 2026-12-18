import { useState } from 'react'
import { endLesson, lessons, objectives, progress, score, startLesson } from '../cnc/lessons'
import type { Pendant } from '../panel/pendant'
import { CircleCheck, Circle } from 'lucide-react'
export function Practice({ s }: { s: Pendant }) {
  const [message, say] = useState('')
  const [hint, reveal] = useState(false)
  const id = s.practice
  if (id === undefined) {
    const done = progress()
    return (
      <>
        <div className="report-title">
          <strong>
            Practice · {done.size} of {lessons.length} complete
          </strong>
        </div>
        <p className="run-note">
          Start a temporary machine with its own stock, cutters and program. Use Workshop to diagnose the
          problem. End practice to return to your original job. Only completion checks are saved.
        </p>
        <div className="job-fields practice-grid">
          {lessons.map((entry, i) => (
            <div className="practice-card" key={i}>
              <strong>
                {i + 1} · {entry.name} {done.has(i) && '✓'}
              </strong>
              <small>{entry.brief}</small>
              <button
                onClick={() => {
                  try {
                    startLesson(s, i)
                  } catch (e) {
                    say(String(e))
                  }
                }}
              >
                {done.has(i) ? 'Repeat' : 'Start'} exercise {i + 1}
              </button>
            </div>
          ))}
        </div>
        {message && <p role="alert">{message}</p>}
      </>
    )
  }
  const lesson = lessons[id]
  return (
    <>
      <div className="report-title">
        <strong>
          Practice {id + 1} · {lesson.name}
        </strong>
        <button
          onClick={() => {
            try {
              endLesson(s)
            } catch (e) {
              say(String(e))
            }
          }}
        >
          End practice
        </button>
      </div>
      <p>{lesson.brief}</p>
      <div className="practice-card">
        {objectives(s).map(([title, ok]) => (
          <div className="review-track" key={title}>
            {ok ? <CircleCheck color="#047e6b" size={17} /> : <Circle size={17} />} {title}
          </div>
        ))}
      </div>
      <div className="review-track">
        <button
          className="primary-action"
          onClick={() =>
            say(
              score(s)
                ? 'Exercise complete. End practice to return to your setup.'
                : 'Complete each item before checking again.',
            )
          }
        >
          Check objective
        </button>
        <button onClick={() => reveal(!hint)}>{hint ? 'Hide hint' : 'Show hint'}</button>
        <button onClick={() => s.close()}>Return to machine</button>
      </div>
      {hint && <p className="run-note">{lesson.hint}</p>}
      {message && <strong role="status">{message}</strong>}
      <small>
        Use the Practice button at the top to return. End practice discards the exercise machine, including
        its temporary files.
      </small>
    </>
  )
}
