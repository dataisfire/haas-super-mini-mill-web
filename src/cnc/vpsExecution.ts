import { planProgram, type Plan, type StartState } from './planner'
import { probePath, type Routine, type ProbeOptions } from './probing'
import { Stock } from './stock'
import { TOOLS, type Point } from './machine'
export type VPSRequest = { key: string; values: Record<string, number | string> }
export type ProbeStep = {
  routine: Routine
  expected: number
  touches: ReturnType<typeof probePath>['touches']
  options: ProbeOptions
  finish?: boolean
  begin?: boolean
}
export function stampVPS(code: string[], key: string, values: VPSRequest['values']) {
  return ['(SMM_VPS ' + btoa(JSON.stringify({ key, values })) + ')', ...code]
}
export function readVPS(text: string): VPSRequest | undefined {
  const match = text.match(/\(SMM_VPS ([A-Za-z0-9+/=]+)\)/)
  if (!match) return
  try {
    const data = JSON.parse(atob(match[1]))
    if (!/^[ptc]\d+$/.test(data.key) || !data.values || typeof data.values !== 'object') throw Error()
    return data
  } catch {
    throw Error('Invalid VPS measurement request.')
  }
}
// Generated measurement programs delegate to the same collision-checked cycles
// as Workshop probing. Original generated macro text remains available to review.
export function planVPS(request: VPSRequest, start: StartState): Plan {
  if (!(start.stock instanceof Stock)) throw Error('A stock setup is required for VPS measurements.')
  const stock = start.stock,
    values = request.values,
    n = Number(request.key.slice(1)),
    group = request.key[0]
  const val = (key: string, fallback = 0) => Number(values[key] ?? fallback)
  const wcs = val('W', 54)
  if (!Number.isInteger(wcs) || wcs < 54 || wcs > 59)
    throw Error('Select a work offset from G54 through G59.')
  const actions: { routine: Routine; tool: number; options: ProbeOptions; spin?: boolean }[] = []
  const tool = start.modal.tool
  const xy = { x: start.machine.x - stock.origin.x, y: start.machine.y - stock.origin.y }
  if (tool === 31) throw Error('Select a cutter before running this coordinated VPS cycle.')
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
    if (n < 8) {
      if (n === 0 || n === 1) {
        shift.x = val('X')
        shift.y = val('Y')
      }
      if (n === 2 || n === 3) {
        shift.x = val('I')
        shift.y = val('J')
      }
      if (n === 4 || n === 5) shift.x = val('I')
      if (n === 6 || n === 7) shift.y = val('J')
      add(modes[n], tool, { wcs, shift, depth: Math.abs(val('Z')) || undefined })
    } else if (n === 8) {
      add(['rearLeft', 'rearRight', 'frontRight', 'corner'][val('C', 1) - 1] as Routine, tool, {
        wcs,
        depth: Math.abs(val('Z')) || undefined,
      })
    } else if (n === 9) {
      add('rectPocket', tool, { wcs, corner: val('C', 1), shift: { x: val('X'), y: val('Y') } })
    } else if (n === 10) {
      const axis = String(values.A ?? 'Z').toUpperCase(),
        a = axis.toLowerCase() as keyof Point,
        nominal = val(axis)
      const local = start.machine[a] - start.offsets.work[wcs - 54][a]
      add(
        axis === 'Z'
          ? 'surface'
          : axis === 'X'
            ? nominal >= local
              ? 'right'
              : 'edgeX'
            : nominal >= local
              ? 'rear'
              : 'edgeY',
        tool,
        { wcs, shift: { [a]: -nominal } },
      )
    } else if (n === 11) add(['corner', 'frontRight', 'rearRight', 'rearLeft'][val('K', 1) - 1] as Routine)
    else throw Error('The reference angle template requires G68 and is unavailable in this VPS edition.')
  } else if (group === 't') {
    const selected = val('T', tool)
    if (n <= 2) add('length', selected, { wcs: 0 }, n === 2)
    else if (n === 3) {
      add('length', selected, { wcs: 0 }, true)
      add('diameter', selected, { wcs: 0 })
    } else if (n === 4) {
      for (let id = val('F', 1); id <= val('E', 1); id++) add('length', id, { wcs: 0 })
    } else if (n === 5) {
      for (let i = 1; i <= val('N', 1); i++) add('length', val('T' + i), { wcs: 0 })
    } else if (n === 6) add('check', selected, { wcs: 0, tolerance: val('H', 0.1) })
    else throw Error('Unknown tool-setting template.')
  } else {
    if (n === 0) {
      add('calibrate', val('C', tool), { wcs: 0, knownLength: val('L') })
      add('sensorLength', val('C', tool), { wcs: 0 })
      add('sensorDiameter', val('C', tool), { wcs: 0, standardDiameter: val('D') })
    } else if (n === 1) add('calibrate', tool, { wcs: 0, knownLength: val('L') })
    else if (n === 2) add('sensorLength', tool, { wcs: 0 })
    else if (n === 3) add('sensorDiameter', tool, { wcs: 0, standardDiameter: val('D') })
    else throw Error('Unknown calibration template.')
  }
  if (!actions.length || actions.length > 31) throw Error('Select one to thirty valid tools.')
  const plan: Plan = { blocks: [], seconds: 0, end: { ...start.machine } }
  let current = {
    ...start,
    machine: { ...start.machine },
    modal: { ...start.modal },
    pockets: start.pockets?.slice(),
  }
  function append(code: string, probe?: ProbeStep) {
    const part = planProgram(code, current)
    for (const b of part.blocks) {
      if (probe) b.probe = { ...probe }
      b.file = 'VPS ' + request.key
      plan.blocks.push(b)
    }
    if (probe && part.blocks.length) {
      part.blocks[0].probe!.begin = true
      part.blocks.at(-1)!.probe!.finish = true
    }
    plan.seconds += part.seconds
    plan.end = { ...part.end }
    current = { ...current, machine: part.end, modal: { ...(part.blocks.at(-1)?.modal ?? current.modal) } }
    if (current.pockets) {
      let active = start.modal.tool
      for (const b of part.blocks)
        if (b.modal.tool !== active && b.segments.some((t) => t.kind === 'atc')) {
          const p = current.pockets.indexOf(b.modal.tool)
          if (p >= 0) current.pockets[p] = active
          active = b.modal.tool
        }
    }
  }
  for (const a of actions) {
    if (!Number.isInteger(a.tool) || !TOOLS[a.tool - 1] || a.tool === 31)
      throw Error('Select cutting tools T1–T30.')
    if (a.tool !== current.modal.tool) append('G90 G53 G00 Z0.\nT' + a.tool + ' M06')
    const path = probePath(
      a.routine,
      a.tool,
      stock,
      start.modal.metric ? 1 : 25.4,
      xy.x,
      xy.y,
      TOOLS[a.tool - 1],
      a.options,
    )
    let code = path.code
    if (a.spin) code = code.replace('\n', '\nS800 M04\n')
    append(code, {
      routine: a.routine,
      expected: path.expected,
      touches: path.touches,
      options: { ...a.options, x: xy.x, y: xy.y },
    })
  }
  append('M05\nM09\nM30')
  return plan
}
