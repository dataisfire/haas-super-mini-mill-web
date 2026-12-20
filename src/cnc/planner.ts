import { workIndex, workLabel } from './machine'
import {
  AXES,
  HOME,
  SMM,
  INCH,
  TOOL_COUNT,
  type SpindleRating,
  distance,
  outOfRange,
  workOrigin,
  rotateXY,
  subtract,
  pad,
  fmt,
  type Point,
  type Modal,
  type Offsets,
  type Axis,
} from './machine'
import { feedProfiles } from './motion'
import { readVPS, planVPS } from './vpsExecution'
import { initialSettings, integerScale, type MachineSettings } from './settings'
import { compensate, type ArcGeometry } from './compensation'

import { expand, ProgramError, type Registers, type MacroWrite } from './macros'
import type { NCProgram } from './programs'
export { ProgramError }

export type Segment = {
  kind: 'rapid' | 'feed' | 'dwell' | 'atc' | 'spindle'
  orient?: number
  from: Point
  to: Point
  seconds: number
  sync?: { rpm: number; direction: 1 | -1; pitch: number }
  rapidFactor?: number
  profile?: {
    offset: number
    start: number
    span: number
    total: number
    duration: number
    peak: number
    acceleration: number
  }
  tool: number
}
// Estimated 100 ms run-up to full traverse. Keep one clock across axis endpoints.
export function rapidMotion(segment: Segment, fraction: number) {
  const p = segment.profile
  if (!p) return { progress: fraction, speed: SMM.rapid }
  const acceleration = p.acceleration
  const t = p.offset + segment.seconds * fraction
  const remaining = Math.max(0, p.duration - t)
  const ramp = p.peak / acceleration
  const distance =
    t < ramp
      ? (acceleration * t * t) / 2
      : remaining < ramp
        ? p.total - (acceleration * remaining * remaining) / 2
        : p.peak * (t - ramp / 2)
  return {
    progress: Math.max(0, Math.min(1, (distance - p.start) / p.span)),
    speed: 60 * Math.min(p.peak, acceleration * t, acceleration * remaining),
  }
}
export type Block = {
  line: number
  file?: string
  probe?: import('./vpsExecution').ProbeStep
  write?: MacroWrite
  frame?: Registers
  modal: Modal
  segments: Segment[]
  stop: 'pause' | 'optional' | 'end' | null
  m?: number
  arc?: ArcGeometry
  /** Tool to bring to the transfer station, unrelated to the active H register. */
  preCall?: number
  depositPocket?: number
}
export type Plan = { blocks: Block[]; seconds: number; end: Point }
export type StartState = {
  machine: Point
  modal: Modal
  offsets: Offsets
  blockDelete: boolean
  maxRpm?: SpindleRating
  actualRpm?: number
  pockets?: readonly number[]
  library?: readonly NCProgram[]
  variables?: Registers
  stock?: { twin: import('./twin').Twin }
  dynamics?: { rack: import('./dynamics').Health[] }
  settings?: MachineSettings
}

const MAX_SEGMENTS = 120000
export const MAX_CHARS = 512 * 1024
const groups = [
  [0, 1, 2, 3],
  [17, 18, 19],
  [20, 21],
  [28, 53, 4],
  [40, 41, 42],
  [43, 49],
  [54, 55, 56, 57, 58, 59, 154, ...Array.from({ length: 20 }, (_, i) => 110 + i)],
  [73, 74, 80, 81, 82, 83, 84, 85, 89],
  [90, 91],
  [94, 95],
  [98, 99],
]
const supportedM = [0, 1, 2, 3, 4, 5, 6, 8, 9, 19, 30, 31, 33]
type Words = Partial<Record<string, number>>
type Fail = (msg: string) => never

function readLine(
  line: string,
  blockDelete: boolean,
  fail: Fail,
  metric: boolean,
  settings: MachineSettings,
) {
  let raw = line
    .toUpperCase()
    .replace(/\([^()]*\)/g, '')
    .split(';')[0]
    .trim()
  if (raw.startsWith('/')) {
    if (blockDelete) return
    raw = raw.slice(1).trim()
  }
  if (!raw || raw === '%') return
  const words: Words = {}
  const g: number[] = []
  let fractionalP = false
  let retractJ: number | undefined
  const token = /([A-Z])\s*([+-]?(?:\d+\.?\d*|\.\d+))\s*/y
  for (let pos = 0; pos < raw.length;) {
    token.lastIndex = pos
    const word = token.exec(raw)
    if (!word) return fail('Invalid syntax near “' + raw.slice(pos, pos + 16) + '”')
    pos = token.lastIndex
    const [, key, text] = word
    const value = Number(text)
    if (!Number.isFinite(value) || Math.abs(value) > 1e8) fail(key + ' value out of range.')
    if ('GMNOTHLD'.includes(key) && (!Number.isInteger(value) || value < 0))
      fail(key + ' requires a nonnegative integer.')
    if (key === 'G') {
      const group = groups.find((codes) => codes.includes(value))
      if (!group) return fail('G' + text + ' is unsupported.')
      if (g.some((code) => group.includes(code))) fail('Conflicting G codes in the same modal group.')
      g.push(value)
    } else {
      if (!'MNOSTHDFXYZIJKRPQLE'.includes(key)) fail(key + ' is an unsupported address.')
      if (words[key] !== undefined) fail(key + ' is repeated.')
      if (key === 'M' && !supportedM.includes(value)) fail('M' + text + ' is unsupported.')
      if (key === 'P') fractionalP = text.includes('.')
      if (key === 'J') retractJ = value
      words[key] = text.includes('.') ? value : value * integerScale(key, metric, settings)
    }
  }
  if (!g.length && Object.keys(words).every((key) => key === 'N' || key === 'O')) return
  // J in a tapping cycle is a ratio, not a distance subject to Setting 162.
  if (retractJ !== undefined && (g.includes(74) || g.includes(84))) words.J = retractJ
  const dwell = (words.P ?? 0) * (fractionalP ? 1 : 0.001)
  if (dwell < 0 || dwell > 3600) fail('Dwell must be 0–3600 seconds.')
  return { words, g, dwell }
}

// Right-handed plane bases: look from the positive normal towards the work.
const planes = {
  17: ['x', 'y', 'z', 'I', 'J', 'K'],
  18: ['z', 'x', 'y', 'K', 'I', 'J'],
  19: ['y', 'z', 'x', 'J', 'K', 'I'],
} as const
function arc(
  from: Point,
  to: Point,
  modal: Modal,
  words: Words,
  scale: number,
  emit: (p: Point) => void,
  fail: Fail,
) {
  const [u, v, w, iu, iv, unused] = planes[modal.plane]
  const ccw = modal.motion === 3
  const du = to[u] - from[u],
    dv = to[v] - from[v]
  const chord = Math.hypot(du, dv)
  let i = (words[iu] ?? 0) * scale,
    j = (words[iv] ?? 0) * scale
  if (words[unused] !== undefined) fail('Address ' + unused + ' is unavailable in this plane.')
  if (words.R !== undefined) {
    if (words[iu] !== undefined || words[iv] !== undefined) fail('Use R or center offsets, never both.')
    const r = words.R * scale
    if (!chord || Math.abs(r) * 2 < chord - 1e-6) fail('Invalid arc radius R.')
    const h = (Math.sqrt(Math.max(0, r * r - (chord * chord) / 4)) * (ccw === r > 0 ? 1 : -1)) / chord
    i = du / 2 - h * dv
    j = dv / 2 + h * du
  }
  const radius = Math.hypot(i, j)
  if (radius < 1e-6 || Math.abs(radius - Math.hypot(du - i, dv - j)) > 0.02)
    fail('Start and end arc radii differ.')
  const start = Math.atan2(-j, -i)
  let angle = Math.atan2(dv - j, du - i) - start
  if (ccw && angle <= 0) angle += Math.PI * 2
  if (!ccw && angle >= 0) angle -= Math.PI * 2
  if (chord < 1e-9) angle = (ccw ? 1 : -1) * Math.PI * 2
  // Keep the maximum deviation of each chord below 0.01 mm.
  const n = Math.ceil(
    Math.abs(angle) / Math.min(Math.PI / 32, 2 * Math.acos(Math.max(-1, 1 - 0.01 / radius))),
  )
  if (n > MAX_SEGMENTS) fail('Arc exceeds interpolation limit.')
  for (let k = 1; k < n; k++) {
    const a = start + (angle * k) / n
    emit({
      ...from,
      [u]: from[u] + i + radius * Math.cos(a),
      [v]: from[v] + j + radius * Math.sin(a),
      [w]: from[w] + ((to[w] - from[w]) * k) / n,
    })
  }
  emit(to)
  return { center: { ...from, [u]: from[u] + i, [v]: from[v] + j }, radius, sweep: angle }
}

export function planProgram(text: string, start: StartState): Plan {
  if (text.length > MAX_CHARS) throw new ProgramError(0, 'Program exceeds 512 Ki characters.')
  try {
    const vps = readVPS(text)
    if (vps) return planVPS(vps, start)
  } catch (error) {
    if (error instanceof ProgramError) throw error
    throw new ProgramError(0, error instanceof Error ? error.message : 'Invalid VPS request.')
  }
  const blocks: Block[] = []
  const acceleration = ((SMM.rapid / 60) * 1000) / (start.stock?.twin.ramp ?? 100)
  let p = { ...start.machine }
  const state = { ...start.modal }
  let lastRpm = start.actualRpm ?? state.spindle * state.rpm
  const spin = start.stock?.twin.spin ?? 6000
  const settings = start.settings ?? initialSettings
  if (start.settings) state.metric = settings[9] === 'MM'
  const maxRpm = start.maxRpm ?? SMM.maxRpm
  const pockets = start.pockets?.slice()
  let lookAheadBarrier = -1
  let count = 0,
    compStart = -1
  for (const { code, line, file, write, barrier, frame } of expand(text, start)) {
    const fail = (message: string): never => {
      throw new ProgramError(line, message, file)
    }
    if (blocks.length >= 50000) fail('Expanded program is too long.')
    if (barrier) lookAheadBarrier = line
    if (write) {
      blocks.push({ line, file, frame, write, modal: { ...state }, segments: [], stop: null })
      continue
    }
    const parsed = readLine(code, start.blockDelete, fail, state.metric, settings)
    if (!parsed) continue
    const { words: w, g, dwell } = parsed
    const has = (code: number) => g.includes(code)
    const m = w.M
    const drill = g.find((c) => [73, 74, 81, 82, 83, 84, 85, 89].includes(c)) as
      NonNullable<Modal['cycle']>['code'] | undefined
    const rapidFactor = (w.E ?? 100) / 100
    const segments: Segment[] = []
    if (
      g.some((code) => (code >= 54 && code <= 59) || code === 154 || (code >= 110 && code <= 129)) ||
      m === 0 ||
      m === 1
    )
      lookAheadBarrier = line
    let geometry: ArcGeometry | undefined
    function add(kind: Segment['kind'], to: Point, time: number, tool = state.tool) {
      if (++count > MAX_SEGMENTS || blocks.length > 50000) fail('Expanded program is too long.')
      if (!Number.isFinite(time) || time < 0 || time > 86400) fail('Move duration out of range.')
      segments.push({
        kind,
        from: p,
        to,
        seconds: kind === 'rapid' ? time / rapidFactor : time,
        tool,
        ...(kind === 'rapid' && rapidFactor !== 1 ? { rapidFactor } : {}),
      })
      p = to
    }
    function move(to: Point, rapid = true) {
      const bad = outOfRange(to)
      if (bad)
        fail(
          `${bad.toUpperCase()} overtravel at ${fmt(to[bad])} mm. Machine range −${SMM.travel[bad]} to 0 mm.`,
        )
      const length = distance(to, p)
      if (length < 1e-9) return
      if (!rapid && state.feed <= 0) fail('Enter a positive feed F.')
      if (!rapid && state.feedPerRev !== undefined && !state.spindle && !tapping)
        fail('G95 feed motion requires an active spindle.')
      if (!rapid) return add('feed', to, (length * 60) / state.feed)
      // Haas G00 multi-linear positioning. Split the path every time an
      // axis finishes. The renderer, collision solver and preview all use
      // these same segments, including the rapids in drilling cycles.
      const from = p
      const distances = AXES.map((a) => Math.abs(to[a] - from[a]))
      const stops = [...new Set(distances)].filter((d) => d > 0).sort((a, b) => a - b)
      const total = stops[stops.length - 1]
      const peak = Math.min((SMM.rapid * rapidFactor) / 60, Math.sqrt(acceleration * total))
      const ramp = peak / acceleration,
        edge = (peak * ramp) / 2,
        duration = total / peak + ramp
      const time = (d: number) =>
        d < edge
          ? Math.sqrt((2 * d) / acceleration)
          : total - d < edge
            ? duration - Math.sqrt((2 * (total - d)) / acceleration)
            : d / peak + ramp / 2
      let last = 0
      for (const d of stops) {
        const end = { ...to }
        for (const a of AXES) {
          const delta = to[a] - from[a]
          if (Math.abs(delta) > d) end[a] = from[a] + Math.sign(delta) * d
        }
        add('rapid', end, (time(d) - time(last)) * rapidFactor)
        segments[segments.length - 1].profile = {
          offset: time(last),
          start: last,
          span: d - last,
          total,
          duration,
          peak,
          acceleration,
        }
        last = d
      }
    }
    if (has(20) && state.metric)
      fail('383 INCH IS NOT SELECTED · G20 needs Setting 9 INCH. Use Machine specs.')
    if (has(21) && !state.metric)
      fail('384 METRIC IS NOT SELECTED · G21 needs Setting 9 MM. Use Machine specs.')
    const scale = state.metric ? 1 : INCH
    if (has(90) || has(91)) state.absolute = has(90)
    if (has(98) || has(99)) state.retractInitial = has(98)
    for (const code of g) {
      if (code >= 54 && code <= 59) state.wcs = code
      if (code >= 110 && code <= 129) state.wcs = 15401 + code - 110
      if (code === 154) {
        if (!Number.isInteger(w.P) || !(w.P! >= 1 && w.P! <= 99) || has(4))
          fail('G154 requires P1 through P99 on a non-dwell block.')
        state.wcs = 15400 + w.P!
        delete w.P
      }
      if (code === 17 || code === 18 || code === 19) state.plane = code
      if (code <= 3) {
        state.motion = code
        state.cycle = undefined
      }
    }
    if (has(80)) state.cycle = undefined
    if (has(94) && state.feedPerRev !== undefined) {
      state.feedPerRev = undefined
      state.feed = 0
    }
    if (has(95) && state.feedPerRev === undefined) {
      state.feedPerRev = 0
      state.feed = 0
    }
    if (w.S !== undefined) {
      if (w.S < 0 || w.S > maxRpm) fail(`Spindle S must be 0–${maxRpm} rpm.`)
      state.rpm = w.S
    }
    if (has(95) && state.comp) fail('Use G94 for compensated contours.')
    if (w.F !== undefined) {
      if (state.feedPerRev !== undefined) state.feedPerRev = w.F * scale
      else state.feed = w.F * scale
    }
    if (state.feedPerRev !== undefined) state.feed = state.feedPerRev * state.rpm
    if ((w.F !== undefined && w.F <= 0) || state.feed > SMM.maxFeed + 1e-8)
      fail(`Feed F must be positive, up to ${SMM.maxFeed} mm/min (833 ipm).`)
    if (w.T !== undefined) {
      if (w.T < 1 || w.T > TOOL_COUNT) fail(`Select a loaded tool T01–T${TOOL_COUNT}.`)
      if (pockets && w.T !== state.tool && !pockets.includes(w.T)) fail(`T${pad(w.T)} is unloaded.`)
      state.selected = w.T
    }
    const axes = AXES.filter((a) => w[a.toUpperCase()] !== undefined)
    if (
      w.E !== undefined &&
      (rapidFactor <= 0 ||
        rapidFactor > 1 ||
        state.motion !== 0 ||
        state.cycle ||
        !axes.length ||
        has(28) ||
        drill)
    )
      fail('E requires a G00 axis move and a percentage above 0 through 100.')
    const enterComp = has(41) || has(42)
    const leaveComp = has(40) || w.D === 0
    if (enterComp) {
      if (state.comp) fail('Cancel cutter compensation with G40 before switching sides.')
      if (state.feedPerRev !== undefined) fail('Use G94 for compensated contours.')
      if (!w.D || w.D > TOOL_COUNT) fail(`G41 / G42 requires D01–D${TOOL_COUNT}.`)
      state.comp = { code: has(41) ? 41 : 42, d: w.D! }
      compStart = blocks.length
    } else if (w.D) fail('Specify D in the G41 or G42 block.')
    if (state.comp) {
      if (state.plane !== 17 || has(53) || has(28) || has(4) || state.cycle || drill || m === 6)
        fail('Compensation requires a continuous G17 contour.')
      if ((enterComp || leaveComp) && (state.motion !== 1 || (!axes.includes('x') && !axes.includes('y'))))
        fail('Enter and exit compensation on a G01 XY move.')
      if (axes.includes('z') || state.motion === 0)
        fail('Use G01–G03 at constant Z with cutter compensation.')
      if (leaveComp) state.comp = undefined
      if (state.comp && m !== undefined && [0, 1, 2, 30].includes(m))
        fail('Cancel cutter compensation with G40 before stopping.')
    }
    // The spindle must be stationary before arm engagement. M19 uses the
    // optional P/R orientation addresses from the mill operator's manual.
    if (m === 19) {
      if (
        axes.length ||
        g.length ||
        w.S !== undefined ||
        (w.P !== undefined && w.R !== undefined) ||
        state.cycle
      )
        fail('Use M19 on its own with one optional P or R angle.')
      const angle = w.P ?? w.R ?? 0
      if (
        angle < 0 ||
        angle > 360 ||
        (w.P !== undefined && !Number.isInteger(angle)) ||
        Math.abs(100 * angle - Math.round(100 * angle)) > 1e-7
      )
        fail('M19 needs P0–360 or R0.00–360.00.')
      state.spindle = 0
      if (lastRpm) add('spindle', p, Math.abs(lastRpm) / spin)
      lastRpm = 0
      add('spindle', p, 0.35)
      segments.at(-1)!.orient = angle % 360
      delete w.P
      delete w.R
    }
    if (m === 6) {
      if (lastRpm) add('spindle', p, Math.abs(lastRpm) / spin)
      lastRpm = 0
      if (axes.length) fail('Use separate blocks for M06 and axis motion.')
      if (state.selected < 1) fail('Select a tool for M06.')
      state.spindle = 0
      state.coolant = false
      state.cycle = undefined
      if (state.tool !== state.selected) {
        move({ ...p, z: 0 })
        if (pockets) {
          const pocket = pockets.indexOf(state.selected)
          if (pocket === -1) fail(`T${pad(state.selected)} is unloaded.`)
          pockets[pocket] = state.tool
        }
        // Pre-position only as far back as the manual's 80-line look-ahead
        // permits. Never cross a stop, work offset, slash or earlier T call.
        for (let i = blocks.length - 1; i >= 0; i--) {
          const prev = blocks[i]
          if (
            prev.file !== file ||
            prev.line <= lookAheadBarrier ||
            line - prev.line > 80 ||
            prev.m === 6 ||
            prev.preCall
          )
            break
          prev.preCall = state.selected
        }
        add('atc', p, start.stock?.twin.exchange ?? SMM.toolChange, state.selected)
      }
      state.h = state.tool = state.selected
    }
    if (has(49)) {
      if (w.H) fail('G49 conflicts with a nonzero H.')
      state.h = 0
    } else if (w.H !== undefined || has(43)) {
      state.h = w.H ?? state.tool
      if (state.h > TOOL_COUNT) fail(`Use H00–H${TOOL_COUNT} for length compensation.`)
    }
    if (m === 3 || m === 4) {
      if (!state.tool) fail('Spindle is empty.')
      if (!state.rpm) fail('Specify spindle speed S.')
      state.spindle = m === 3 ? 1 : -1
    }
    if (m === 5 || state.rpm === 0) state.spindle = 0
    if (m === 8 || m === 9) state.coolant = m === 8

    if ((m === 30 || m === 2) && !axes.length) state.spindle = 0
    const targetRpm = state.spindle * state.rpm
    if (targetRpm !== lastRpm && ![74, 84].includes(drill ?? state.cycle?.code ?? 0)) {
      add('spindle', p, Math.abs(targetRpm - lastRpm) / spin)
      lastRpm = targetRpm
    }
    const offset = workOrigin(start.offsets, state)
    const angle = has(53) ? 0 : (start.offsets.angles?.[workIndex(state.wcs)] ?? 0)
    const target = (a: Axis, v: number) => (has(53) ? 0 : state.absolute ? offset[a] : p[a]) + v * scale
    const next = () => {
      const to = { ...p }
      for (const a of axes) to[a] = target(a, w[a.toUpperCase()]!)
      if (angle && (w.X !== undefined || w.Y !== undefined)) {
        const local = rotateXY(subtract(p, offset), -angle)
        if (w.X !== undefined) local.x = (state.absolute ? 0 : local.x) + w.X * scale
        if (w.Y !== undefined) local.y = (state.absolute ? 0 : local.y) + w.Y * scale
        const xy = rotateXY(local, angle)
        to.x = offset.x + xy.x
        to.y = offset.y + xy.y
      }
      return to
    }
    const inCycle = !!drill || !!state.cycle
    const tapping = (drill ?? state.cycle?.code) === 74 || (drill ?? state.cycle?.code) === 84
    const circular = !inCycle && (state.motion === 2 || state.motion === 3)
    const center = ['I', 'J', 'K'].some((k) => w[k] !== undefined)
    if (
      center &&
      !circular &&
      !(tapping && drill && w.I === undefined && w.K === undefined) &&
      drill !== 73 &&
      drill !== 83
    )
      fail('Center offsets require G02 or G03.')
    if (w.R !== undefined && !(circular || inCycle)) fail('R requires an arc or drilling cycle.')
    if ((w.Q !== undefined || w.L !== undefined) && !inCycle) fail('Q and L require a drilling cycle.')
    if (w.P !== undefined && !has(4) && !inCycle) fail('P requires a dwell or drilling cycle.')
    if (has(53) && (!state.absolute || inCycle || circular)) fail('Use G53 with G90 and G00 or G01.')
    if (has(4)) {
      if (axes.length || w.P === undefined || drill) fail('Program G04 P on its own line.')
      if (dwell) add('dwell', p, dwell)
    } else if (has(28)) {
      if (inCycle) fail('Cancel the cycle before G28.')
      if (axes.length) move(next())
      const end = { ...p }
      for (const a of axes.length ? axes : AXES) end[a] = HOME[a]
      move(end)
    } else if (inCycle && (axes.length || drill || w.L !== undefined)) {
      if (state.plane !== 17 || g.some((c) => c <= 3)) fail('Use a separate drilling cycle in G17.')
      if (drill) {
        if (w.Z === undefined || w.R === undefined) fail('Drilling requires Z and R.')
        const r = target('z', w.R!)
        const z = state.absolute ? target('z', w.Z!) : r + w.Z! * scale
        const variablePeck = (drill === 73 || drill === 83) && center
        const peck = (variablePeck ? (w.I ?? 0) : (w.Q ?? 0)) * scale
        const reduce = (w.J ?? 0) * scale,
          minimum = (w.K ?? 0) * scale
        if (variablePeck && (w.Q !== undefined || minimum < 0.001 || minimum > peck || reduce < 0))
          fail('Use peck I, reduction J and positive minimum K instead of Q.')
        if ((drill === 83 || drill === 73 || w.Q !== undefined) && peck < 0.001)
          fail('Use a positive peck depth.')
        if (w.Q !== undefined && !tapping && drill !== 73 && drill !== 83) fail('Unexpected peck Q.')
        if (w.P !== undefined && ![73, 82, 83, 89].includes(drill)) fail('Unexpected dwell P.')
        if (z >= r) fail('Hole bottom Z must be below the R plane.')
        if (tapping) {
          state.spindle = 0
          lastRpm = 0
        }
        state.cycle = { code: drill, initial: p.z, r, z, peck, dwell, reduce, minimum, retract: w.J ?? 1 }
      } else if (w.Z !== undefined || w.R !== undefined || w.Q !== undefined || w.P !== undefined) {
        fail('Repeat the canned cycle code to change cycle parameters.')
      }
      const c = state.cycle!
      const multiplier = c.retract ?? 1
      if (
        tapping &&
        (!state.tool ||
          !state.rpm ||
          !state.feed ||
          multiplier < 1 ||
          multiplier * state.rpm > maxRpm ||
          state.feed * multiplier > SMM.maxFeed)
      )
        fail('Check tapping tool, S, F and retract multiplier J against machine limits.')
      const n = w.L ?? 1
      if (n > 10000) fail('Repeat count L is too high.')
      for (let repeat = 0; repeat < n; repeat++) {
        if (p.z < c.r) move({ ...p, z: c.r })
        move({ ...next(), z: p.z })
        move({ ...p, z: c.r })
        const clearance = state.retractInitial ? Math.max(c.initial, c.r) : c.r
        if (tapping) {
          const stroke = (z: number, out: boolean) => {
            const factor = out ? multiplier : 1
            const direction = (c.code === 84) !== out ? 1 : -1
            move({ ...p, z }, false)
            const seg = segments.at(-1)!
            seg.sync = { rpm: state.rpm * factor, direction, pitch: state.feed / state.rpm }
            seg.seconds /= factor
          }
          let z = c.r
          while (z > c.z + 1e-7) {
            z = c.peck ? Math.max(c.z, z - c.peck) : c.z
            stroke(z, false)
            stroke(c.r, true)
          }
          move({ ...p, z: clearance })
        } else {
          if (c.code === 83 || c.code === 73) {
            let peck = c.peck
            for (let z = c.r - peck; z > c.z + 1e-6; z -= peck) {
              move({ ...p, z }, false)
              if (c.code === 83) move({ ...p, z: c.r })
              move({ ...p, z: Math.min(c.r, z + 0.5) })
              peck = Math.max(c.minimum ?? 0, peck - (c.reduce ?? 0))
            }
          }
          move({ ...p, z: c.z }, false)
          if (c.dwell) add('dwell', p, c.dwell)
          if (c.code === 85 || c.code === 89) move({ ...p, z: c.r }, false)
          move({ ...p, z: clearance })
        }
      }
    } else if (axes.length || center || (circular && w.R !== undefined)) {
      if (circular && angle) {
        if (state.plane !== 17) fail('Use G17 arcs with a rotated work frame.')
        const ij = rotateXY({ x: w.I ?? 0, y: w.J ?? 0, z: 0 }, angle)
        geometry = arc(
          p,
          next(),
          state,
          w.R === undefined ? { ...w, I: ij.x, J: ij.y } : w,
          scale,
          (to) => move(to, false),
          fail,
        )
      } else if (circular) geometry = arc(p, next(), state, w, scale, (to) => move(to, false), fail)
      else move(next(), state.motion === 0)
    }

    const stop = m === 0 ? 'pause' : m === 1 ? 'optional' : m === 2 || m === 30 ? 'end' : null
    blocks.push({
      line,
      file,
      frame,
      modal: { ...state },
      segments,
      stop,
      m,
      arc: geometry,
      preCall: m === 6 ? undefined : w.T,
    })
    if (leaveComp && compStart >= 0) {
      const span = blocks.slice(compStart)
      const { code, d } = span[0].modal.comp!
      const register = start.offsets.tools[d - 1]
      const offset = (register.diameter + register.diaWear) * (code === 41 ? 0.5 : -0.5)
      const originalCount = span.reduce((n, b) => n + b.segments.length, 0)
      count -= originalCount
      compensate(
        span,
        offset,
        (b, msg) => {
          throw new ProgramError(b.line, msg)
        },
        MAX_SEGMENTS - count,
      )
      count += span.reduce((n, b) => n + b.segments.length, 0)
      compStart = -1
    }
    if (stop === 'end') break
  }
  if (compStart >= 0) throw new ProgramError(blocks[compStart].line, 'Cancel compensation with G40.')
  if (!blocks.length) throw new ProgramError(0, 'No executable blocks.')
  feedProfiles(blocks, acceleration)
  let seconds = 0
  for (const b of blocks) for (const seg of b.segments) seconds += seg.seconds
  return { blocks, seconds, end: p }
}

export function activeCodes(m: Modal) {
  return [
    'G' + pad(m.cycle?.code ?? m.motion),
    'G' + m.plane,
    m.metric ? 'G21' : 'G20',
    m.absolute ? 'G90' : 'G91',
    workLabel(m.wcs),
    m.h ? 'G43 H' + pad(m.h) : 'G49',
    m.spindle > 0 ? 'M03' : m.spindle < 0 ? 'M04' : 'M05',
    m.coolant ? 'M08' : 'M09',
    m.comp ? 'G' + m.comp.code + ' D' + pad(m.comp.d) : 'G40',
    m.retractInitial ? 'G98' : 'G99',
    m.feedPerRev === undefined ? 'G94' : 'G95',
  ]
}
