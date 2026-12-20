import { AXES, distance } from './machine'
import type { Block, Segment } from './planner'

// Simulated angular position in degrees, positive for M03. Integrating the
// linear ramp separately keeps the same angle at 20 fps and 120 fps.
export const wrapAngle = (angle: number) => ((angle % 360) + 360) % 360
export function spinDuring(rpm: number, target: number, ramp: number, seconds: number) {
  const duration = Math.min(seconds, Math.abs(target - rpm) / ramp)
  const end =
    duration >= Math.abs(target - rpm) / ramp ? target : rpm + Math.sign(target - rpm) * ramp * duration
  return { rpm: end, degrees: 6 * (((rpm + end) * duration) / 2 + end * (seconds - duration)) }
}
export function orient(from: number, to: number, fraction: number) {
  const t = Math.min(1, Math.max(0, fraction))
  return wrapAngle(from + (wrapAngle(to - from + 180) - 180) * t * t * (3 - 2 * t))
}

// A single speed profile runs through adjacent tangent segments. In
// particular, do not stop and start at each arc interpolation chord.
// The measured rapid run-up parameter supplies a configurable acceleration
// estimate. Exact-stop corners are conservative, without a Haas servo model.
export function feedProfiles(blocks: Block[], acceleration: number) {
  const chain: Segment[] = []
  let feed = 0
  function flush() {
    if (!chain.length) return
    const total = chain.reduce((n, s) => n + distance(s.from, s.to), 0)
    const peak = Math.min(feed / 60, Math.sqrt(acceleration * total))
    const ramp = peak / acceleration,
      rampDistance = (peak * ramp) / 2,
      duration = total / peak + ramp
    let start = 0,
      offset = 0
    for (const seg of chain) {
      const span = distance(seg.from, seg.to),
        d = start + span
      const t =
        d < rampDistance
          ? Math.sqrt((2 * d) / acceleration)
          : d > total - rampDistance
            ? duration - Math.sqrt((2 * Math.max(0, total - d)) / acceleration)
            : d / peak + ramp / 2
      seg.seconds = t - offset
      seg.profile = { offset, start, span, total, duration, peak, acceleration }
      start = d
      offset = t
    }
    chain.length = 0
  }
  for (const b of blocks) {
    for (const seg of b.segments) {
      if (seg.kind !== 'feed' || seg.sync || !b.modal.spindle || b.modal.feedPerRev !== undefined) {
        flush()
        continue
      }
      const last = chain.at(-1)
      if (last) {
        const dot = AXES.reduce((n, a) => n + (last.to[a] - last.from[a]) * (seg.to[a] - seg.from[a]), 0)
        if (feed !== b.modal.feed || dot < 0.994 * distance(last.from, last.to) * distance(seg.from, seg.to))
          flush()
      }
      feed = b.modal.feed
      chain.push(seg)
    }
    if (b.stop) flush()
  }
  flush()
}
