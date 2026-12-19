import type { Pendant } from '../panel/pendant'
import { createSession } from '../ui/eugene/vps-reference'
const sessions = new WeakMap<Pendant, ReturnType<typeof createSession>>()
export function vpsFor(s: Pendant) {
  let session = sessions.get(s)
  if (!session) {
    session = createSession(s)
    sessions.set(s, session)
  }
  return session
}
