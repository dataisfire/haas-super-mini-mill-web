import { Controller } from './controller'
import { copy } from './review'
import { contactAreas } from './operations'
import type { Report } from './dynamics'
import type { NCProgram } from './programs'
import type { Point } from './machine'

export type Finding = {
  severity: 'Stop' | 'Review'
  message: string
  line?: number
  file?: string
  point?: Point
}
export type Verification = {
  issues: Finding[]
  report?: Report
  blocks: number
  stops: number
  finished: boolean
}
type Setup = Controller & { library?: NCProgram[] }
export function shadow(s: Setup) {
  const sim = new Controller()
  sim.recordRuns = false
  sim.utilities = structuredClone(s.utilities)
  sim.stock = copy(s.stock)
  sim.realism.nozzle = s.realism.nozzle.slice()
  sim.variables = { ...s.variables }
  sim.machine = { ...s.machine }
  sim.offsets = structuredClone(s.offsets)
  sim.modal = structuredClone(s.modal)
  sim.dynamics.rack = structuredClone(s.dynamics.rack)
  sim.dynamics.wear = s.dynamics.wear
  sim.settings = { ...s.settings }
  sim.pockets = [...s.pockets]
  sim.blockDelete = s.blockDelete
  sim.activePocket = s.activePocket
  sim.probeHeight = s.probeHeight
  sim.actualRpm = s.actualRpm
  sim.maxRpm = s.maxRpm
  sim.rapidOverride = s.rapidOverride
  sim.spindleOverride = s.spindleOverride
  sim.feedOverride = s.feedOverride
  sim.mode = s.mode === 'MDI' ? 'MDI' : 'MEM'
  Object.assign(sim, { library: s.library })
  return sim
}
export async function verify(
  s: Setup,
  text: string,
  name: string,
  progress?: (value: number) => void,
  signal?: AbortSignal,
): Promise<Verification> {
  const result: Verification = { issues: [], blocks: 0, stops: 0, finished: false }
  const stop = (message: string, line?: number, point?: Point, file?: string) => {
    result.issues.unshift({ severity: 'Stop', message, line, point, file })
    return result
  }
  const warn = (message: string, line?: number, file?: string) => {
    if (result.issues.length < 48 && !result.issues.some((i) => i.message === message && i.file === file))
      result.issues.push({ severity: 'Review', message, line, file })
  }
  if (!s.ok || s.active || s.workProbeMounted || s.jogDir || s.jogLock || s.viseOpen)
    return stop('Home the machine, clear alarms, clamp the part and return to idle with a cutter.')
  if (s.offsets.angles?.some((v) => v))
    warn('A rotated work frame is active. Check the alignment in Workshop → Probe.')
  if (s.doorOpen || s.door) warn('Door open. Close it before a live cycle.')
  if (s.windowOpen) warn('Close both side windows before a live cycle.')
  if (!text.trim()) return stop('Select a program or enter an MDI block.')
  const contact = contactAreas(s.stock)
  if (contact.error) return stop(contact.error)
  if (contact.sides.some((v) => v.base < v.possible * 0.75))
    warn('Less than three quarters of a parallel footprint is supported. Review the contact map.')
  const sim = shadow(s)
  if (!sim.start(text, false, name))
    return stop(
      sim.alarm.replace(/^L\d+ · /, '') || sim.message,
      sim.alarmLine ?? undefined,
      undefined,
      sim.alarmFile,
    )
  const plan = sim.plan!
  result.report = sim.dynamics.report
  result.blocks = plan.blocks.length
  for (const block of plan.blocks) {
    const m = block.modal
    if (block.stop === 'pause' || block.stop === 'optional') result.stops++
    if (!block.probe && block.segments.some((v) => v.kind === 'feed')) {
      if (m.h !== m.tool)
        warn(
          'T' + m.tool + ' is feeding with H' + m.h + '. Check the length register.',
          block.line,
          block.file,
        )
      if (sim.dynamics.rack[m.tool - 1]?.used >= 0.9)
        warn('T' + m.tool + ' has less than 10% estimated life.', block.line, block.file)
      if (!m.spindle && !block.segments.some((v) => v.sync))
        warn('Feed move with spindle stopped.', block.line, block.file)
    }
  }
  if (!plan.blocks.some((b) => b.stop === 'end') && sim.mode === 'MEM')
    warn('No M02 or M30 at the end of the program.')
  let last = performance.now(),
    batches = 0
  while (sim.active) {
    if (signal?.aborted) throw new DOMException('Verification cancelled', 'AbortError')
    if (++batches > 50000) {
      sim.reset()
      return stop('Verification time limit. Check for very slow feeds and prolonged dwells.')
    }
    if (sim.status === 'hold' && !sim.start(text)) return stop(sim.message, sim.line)
    const at = sim.blockIndex
    sim.tick(2)
    if (sim.alarm) {
      const line = sim.alarmLine ?? plan.blocks[at]?.line
      return stop(sim.alarm, line, sim.physical, sim.alarmFile)
    }
    if (progress && performance.now() - last > 15) {
      progress(sim.progress)
      await new Promise<void>((resolve) => setTimeout(resolve, 0))
      last = performance.now()
    }
  }
  const r = result.report!
  if (r.peak.load >= 100)
    warn(
      'Peak spindle load is ' + r.peak.load.toFixed(0) + '% of the estimated continuous reference.',
      r.peakLine,
      r.peakFile,
    )
  if (r.peakDeflection >= 0.05)
    warn('Estimated peak deflection exceeds 0.05 mm. Review reach and engagement.')
  for (const [label, v] of Object.entries(r.margins)) {
    if (v.mm < 2)
      warn(label + ' margin ' + v.mm.toFixed(2) + ' mm. Check the setup envelope.', v.line, v.file)
  }
  if (!r.volume && r.phase.feed > 0 && !plan.blocks.some((b) => b.probe))
    warn('No material removed. Check the work offset and tool length if a cut was intended.')
  result.finished = r.state === 'Complete'
  return result
}
