import { planProgram, type Plan, type StartState } from './planner'
import { probePath, type Routine, type ProbeOptions } from './probing'
import { Stock } from './stock'
import { validWork, TOOLS, type Point } from './machine'
import { actualTool } from './dynamics'

export type VPSRequest = { key: string; inch: boolean; values: Record<string, number | string> }
export type ProbeStep = {
  routine: Routine
  expected: number
  touches: ReturnType<typeof probePath>['touches']
  options: ProbeOptions
  finish?: boolean
  begin?: boolean
}

// Check for accidental edits to the displayed macros and parameters. This is
// an editor checksum, not authentication. All inputs still require validation.
function checksum(source: string) {
  let h = 0x811c9dc5
  for (let i = 0; i < source.length; i++) h = Math.imul(h ^ source.charCodeAt(i), 16777619)
  return (h >>> 0).toString(16).padStart(8, '0')
}
export function stampVPS(code: string[], key: string, values: VPSRequest['values'], inch = false) {
  const data = btoa(JSON.stringify({ key, values, inch }))
  return [...code, '(SMM_VPS ' + data + ' ' + checksum(data + '\n' + code.join('\n')) + ')']
}
export function readVPS(text: string): VPSRequest | undefined {
  if (!/SMM_VPS/i.test(text)) return
  const lines = text.replace(/\r\n?/g, '\n').trimEnd().split('\n')
  const match = lines.pop()!.match(/^\(SMM_VPS ([A-Za-z0-9+/=]+) ([0-9a-f]{8})\)$/)
  if (
    !match ||
    match[1].length > 4096 ||
    lines.some((l) => /SMM_VPS/i.test(l)) ||
    checksum(match[1] + '\n' + lines.join('\n')) !== match[2]
  )
    throw Error('VPS measurement changed. Regenerate the complete cycle from its form.')
  try {
    const data = JSON.parse(atob(match[1]))
    if (
      !/^(?:p(?:[0-9]|1[0-2])|t[0-6]|c[0-3])$/.test(data.key) ||
      typeof data.inch !== 'boolean' ||
      !data.values ||
      typeof data.values !== 'object' ||
      Array.isArray(data.values)
    )
      throw Error()
    for (const [name, value] of Object.entries(data.values)) {
      if (!/^[A-Z][A-Z_0-9]{0,12}$/.test(name)) throw Error()
      if (
        name === 'SA'
          ? typeof value !== 'string' || !/^[XYZ]$/.test(value)
          : typeof value !== 'number' || !Number.isFinite(value) || Math.abs(value) > 15500
      )
        throw Error()
    }
    return data
  } catch {
    throw Error('Invalid VPS measurement request. Regenerate the cycle.')
  }
}

// Use the same collision-checked paths as Workshop probing. All lengths are
// already in mm, including fields entered while the display was in inches.
export function planVPS(request: VPSRequest, start: StartState): Plan {
  if (!(start.stock instanceof Stock)) throw Error('A stock setup is required for VPS measurements.')
  const stock = start.stock,
    values = request.values,
    n = Number(request.key.slice(1)),
    group = request.key[0]
  const inch = start.settings ? start.settings[9] === 'INCH' : !start.modal.metric
  if (inch !== request.inch) throw Error('VPS units changed. Regenerate using the current Setting 9.')
  const val = (key: string, fallback = 0) => Number(values[key] ?? fallback)
  const integer = (name: string, limit: number) => {
    const v = val(name)
    if (!Number.isInteger(v) || v < 1 || v > limit)
      throw Error('Choose ' + name + ' from 1 through ' + limit + '.')
    return v
  }
  const wcs = val('W', 54)
  if (!validWork(wcs)) throw Error('Select G54–G59 or G154 P1–P99.')
  const actions: { routine: Routine; tool: number; options: ProbeOptions; spin?: boolean }[] = []
  const tool = start.modal.tool
  const xy = { x: start.machine.x - stock.origin.x, y: start.machine.y - stock.origin.y }
  if (!tool || tool === 31) throw Error('Select a cutter before running this coordinated VPS cycle.')
  const add = (routine: Routine, id = tool, options: ProbeOptions = { wcs }, spin = false) =>
    actions.push({ routine, tool: id, options, spin })
  if (group === 'p') {
    const shift: Partial<Point> = {}
    const modes: Routine[] = [
      'bore',
      'boss',
      'rectPocket',
      'rectBoss',
      'webX',
      'channelX',
      'webY',
      'channelY',
    ]
    const depth = Math.abs(val('Z')) || undefined
    if (n < 8) {
      if (n < 2) Object.assign(shift, { x: val('X'), y: val('Y') })
      if (n === 2) Object.assign(shift, { x: val('H'), y: val('I') })
      if (n === 3) Object.assign(shift, { x: val('I'), y: val('J') })
      if (n === 4 || n === 5) shift.x = val('E')
      if (n === 6 || n === 7) shift.y = val('E')
      add(modes[n], tool, { wcs, shift, depth, topFirst: !!val('PZ') })
    } else if (n === 10) {
      const axis = String(values.SA),
        distance = val(axis)
      if (!['X', 'Y', 'Z'].includes(axis) || !distance || (axis === 'Z' && distance > 0))
        throw Error('Choose a probing axis and a nonzero approach distance.')
      // From outside the part, X+ approaches the left edge. Inside a
      // pocket the same direction approaches its right wall.
      const seed = stock.sample(xy.x, xy.y, true)
      if (axis === 'Z') add('surface')
      else if (seed && seed.z < -stock.twin.ball / 2 - 0.2)
        add('insideCorner', tool, { wcs, sideAxis: axis === 'X' ? 'x' : 'y', corner: distance > 0 ? 2 : 4 })
      else {
        const x = axis === 'X'
        const half = x ? stock.halfX : stock.halfY
        const startAt = x ? xy.x : xy.y
        if (Math.abs(startAt) > half) {
          if (startAt * distance > 0) throw Error('Probe direction points away from the stock.')
          xy[x ? 'x' : 'y'] = Math.sign(startAt) * (half - 0.5)
        }
        add(x ? (distance > 0 ? 'edgeX' : 'right') : distance > 0 ? 'edgeY' : 'rear')
      }
    } else {
      const corner = integer(n === 11 ? 'C' : n === 12 ? 'B' : 'D', 4)
      const sx = [2, 3].includes(corner) ? 1 : -1,
        sy = corner <= 2 ? 1 : -1
      const reachX = val('X'),
        reachY = val('Y')
      if (n === 9) add('insideCorner', tool, { wcs, corner, depth })
      else {
        if (reachX <= 0 || reachY <= 0 || reachX >= stock.blank.width || reachY >= stock.blank.depth)
          throw Error('Enter touch distances within the part edges.')
        // Corner forms use distances along each edge, not datum shifts.
        xy.x = sx * (stock.halfX - reachX)
        xy.y = sy * (stock.halfY - reachY)
        if (n === 12) add('cornerAngle', tool, { wcs, corner, reachX, reachY })
        else
          add((['rearLeft', 'rearRight', 'frontRight', 'corner'] as const)[corner - 1], tool, {
            wcs,
            depth,
            topFirst: n === 11,
          })
      }
    }
  } else if (group === 't') {
    if (n <= 3 || n === 6) {
      const selected = integer('T', 30)
      if (n === 6) {
        if (val('H') <= 0 || val('H') > 25.4) throw Error('Invalid breakage allowance.')
        add('check', selected, { wcs: 0, tolerance: val('H') })
      } else {
        add('length', selected, { wcs: 0 }, n >= 2)
        if (n === 3) add('diameter', selected, { wcs: 0, edgeHeight: val('K') })
      }
    } else {
      const first = n === 4 ? integer('F', 30) : 1,
        last = n === 4 ? integer('E', 30) : integer('N', 12)
      for (let i = first; i <= last; i++) {
        const id = n === 4 ? i : integer('T' + i, 30)
        if (TOOLS[id - 1].kind !== 'Face Mill') add('length', id, { wcs: 0 })
      }
    }
  } else if (n === 0) {
    if (val('P') !== 31) throw Error('The work probe is T31.')
    const bar = integer('C', 30)
    add('calibrate', bar, { wcs: 0, knownLength: val('L') })
    add('sensorLength', bar, { wcs: 0 })
    add('sensorDisc', bar, { wcs: 0 })
  } else if (n === 1) {
    if (val('D', 2) !== 2) throw Error('The OTS is mounted on the right. Set D to 2.')
    add('calibrate', tool, { wcs: 0, knownLength: val('L') })
  } else if (n === 2) {
    if (val('T') !== 31) throw Error('The work probe is T31.')
    add('sensorLength', tool, { wcs: 0 })
  } else add('sensorDiameter', tool, { wcs: 0, standardDiameter: val('D') })
  if (!actions.length || actions.length > 30) throw Error('Select one to thirty eligible tools.')
  const plan: Plan = { blocks: [], seconds: 0, end: { ...start.machine } }
  let current = {
    ...start,
    machine: { ...start.machine },
    modal: { ...start.modal },
    pockets: start.pockets?.slice(),
  }
  function append(code: string, probe?: ProbeStep) {
    let active = current.modal.tool
    const part = planProgram(code, current)
    for (const b of part.blocks) {
      if (probe) b.probe = { ...probe }
      b.file = 'VPS ' + request.key
      plan.blocks.push(b)
      if (current.pockets && b.modal.tool !== active && b.segments.some((t) => t.kind === 'atc')) {
        const p = current.pockets.indexOf(b.modal.tool)
        if (p >= 0) current.pockets[p] = active
        active = b.modal.tool
      }
    }
    if (probe && part.blocks.length) {
      part.blocks[0].probe!.begin = true
      part.blocks.at(-1)!.probe!.finish = true
    }
    plan.seconds += part.seconds
    plan.end = { ...part.end }
    current = {
      ...current,
      machine: part.end,
      actualRpm: undefined,
      modal: { ...(part.blocks.at(-1)?.modal ?? current.modal) },
    }
  }
  append('M05\nM09')
  for (const a of actions) {
    if (a.tool !== current.modal.tool) append('G90 G53 G00 Z0.\nT' + a.tool + ' M06')
    const shape = start.dynamics ? actualTool(a.tool, start.dynamics.rack) : TOOLS[a.tool - 1]
    if (!shape) throw Error('Tool missing from magazine.')
    if (
      a.routine === 'calibrate' &&
      (!a.options.knownLength || Math.abs(shape.length - a.options.knownLength) > 2)
    )
      throw Error('Enter the fitted calibration bar length within 2 mm.')
    const path = probePath(a.routine, a.tool, stock, inch ? 25.4 : 1, xy.x, xy.y, shape, a.options)
    let code = path.code
    if (a.spin) code = code.replace('\n', '\nS800 M04\n') + '\nM05'
    append(code, {
      routine: a.routine,
      expected: path.expected,
      touches: path.touches,
      options: { ...a.options, ...xy },
    })
  }
  append('M05\nM09\nM30')
  return plan
}
