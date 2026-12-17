import { initialSettings, SETTINGS, type SettingId } from './settings'
import {
  AXES,
  clamp,
  DEFAULT_BLANK,
  DEFAULT_POS,
  initialModal,
  initialOffsets,
  JOG_FEEDS,
  point,
  STEPS,
  subtract,
  tip,
  SMM,
  initialPockets,
  INCH,
  INCH_STEPS,
  fmt,
  TOOL_COUNT,
  TOOLS,
  PROBE,
  TABLE_CENTER,
  type SpindleRating,
  workOrigin,
  type Axis,
  type Blank,
  type Modal,
  type Point,
} from './machine'
import { planProgram, ProgramError, type Plan, type Segment } from './planner'
import { blankError, setupCollision, Stock } from './stock'
import type { Mode, Status, Handle, Display } from './types'

const HOLD = {
  feed: 'Feed hold',
  block: 'Single block stop',
  optional: 'M01 optional stop',
  pause: 'M00 program stop',
  hidden: 'Paused while tab was hidden',
  door: 'Door open · Cycle held',
}

export const STATUS: Record<Status, string> = {
  ready: 'Ready',
  run: 'Running',
  hold: 'Paused',
  complete: 'Complete',
  alarm: 'Alarm',
  off: 'Power off',
  estop: 'E-stop',
  unhomed: 'Not homed',
}

export class Controller {
  status: Status = 'ready'
  mode: Mode = 'MEM'
  display: Display = 'program'
  powered = true
  emergency = false
  homed = true
  doorOpen = false
  door = 0
  modal = initialModal()
  machine = { ...DEFAULT_POS }
  offsets = initialOffsets()
  maxRpm: SpindleRating = SMM.maxRpm
  pockets = initialPockets()
  activePocket = 1
  settings = initialSettings
  get inch() {
    return this.settings[9] === 'INCH'
  }
  get radiusMode() {
    return this.settings[40] === 'RADIUS'
  }
  get unit() {
    return this.inch ? 'in' : 'mm'
  }
  get unitScale() {
    return this.inch ? INCH : 1
  }
  get jogStep() {
    return (this.inch ? INCH_STEPS : STEPS)[this.step]
  }
  readout(mm: number) {
    return fmt(mm / this.unitScale, this.inch ? 4 : 3)
  }
  feedReadout(value: number) {
    return fmt(value / this.unitScale, 1) + (this.inch ? ' ipm' : ' mm/min')
  }
  get canConfigure() {
    return this.ok && !this.active && !this.jogDir && !this.jogLock && !this.modal.spindle
  }
  configureSpindle(rating: SpindleRating) {
    if (!this.canConfigure || (rating !== SMM.maxRpm && rating !== SMM.optionalRpm)) return false
    if (this.status === 'complete') this.reset()
    if (this.modal.rpm > rating) this.modal.rpm = 0
    this.maxRpm = rating
    this.changed()
    return true
  }
  setInch(enabled: boolean) {
    return this.setSetting(9, enabled ? 'INCH' : 'MM')
  }
  setSetting(id: SettingId, value: string) {
    const row = SETTINGS.find((row) => row.id === id)
    if (!row || !row.values.some((v) => v === value)) return false
    if (!this.canConfigure) return this.inform('Return the control to idle to change a setting.')
    if (this.status === 'complete') this.reset()
    this.settings = { ...this.settings, [id]: value }
    this.modal.metric = !this.inch
    this.changed()
    return true
  }
  private resetOverrides() {
    this.feedOverride = this.spindleOverride = this.rapidOverride = 100
  }
  stock = new Stock()
  viseOpen = false
  operatorZero = { ...DEFAULT_POS }
  axis: Axis = 'x'
  step = 2
  handle: Handle = 'axis'
  wheel = 0
  jogLock = false
  jogDir = 0
  private jogDelay = 0
  feedOverride = 100
  spindleOverride = 100
  rapidOverride = 100
  singleBlock = false
  blockDelete = false
  optionalStop = false
  speed = 1
  auger = 0
  light = true
  autoCamera = true
  elapsed = 0
  lastTime = 0
  parts = 0
  alarm = ''
  alarmLine: number | null = null
  history: { message: string; time: string }[] = []
  holdReason = ''
  notice = ''
  noticeUntil = 0
  plan: Plan | null = null
  blockIndex = 0
  segmentIndex = 0
  fraction = 0
  nominalElapsed = 0
  runKind: 'program' | 'mdi' | 'home' | 'atc' | 'graphics' | 'probe' = 'program'
  graphicsPos = point()
  private blockStarted = false
  private doorSpindle: Modal['spindle'] | null = null
  private returnHomed = false
  private pendingCoolant = false
  private coolantOverride: boolean | null = null
  private readonly listeners = new Set<() => void>()
  private version = 0
  private lastTickUpdate = 0

  snapshot = () => this.version
  subscribe = (fn: () => void) => {
    this.listeners.add(fn)
    return () => {
      this.listeners.delete(fn)
    }
  }
  changed = () => {
    this.version++
    for (const fn of this.listeners) fn()
  }

  get active() {
    return this.status === 'run' || this.status === 'hold'
  }
  get running() {
    return this.status === 'run'
  }
  get ok() {
    return this.powered && !this.emergency && !this.alarm && this.homed
  }
  get block() {
    return this.plan?.blocks[this.blockIndex]
  }
  get segment() {
    return this.block?.segments[this.segmentIndex]
  }
  get isGraphics() {
    return this.runKind === 'graphics' && this.active
  }
  get toolChange() {
    return !this.isGraphics && this.segment?.kind === 'atc' ? this.fraction : 0
  }
  get line() {
    return this.alarmLine ?? this.block?.line ?? 0
  }
  get rpm() {
    return this.modal.spindle
      ? Math.min(this.maxRpm, Math.round((this.modal.rpm * this.spindleOverride) / 100))
      : 0
  }
  get feed() {
    if (this.jogDir) return JOG_FEEDS[this.step]
    if (!this.running || this.isGraphics) return 0
    return this.segment?.kind === 'feed'
      ? Math.min(SMM.maxFeed, (this.modal.feed * this.feedOverride) / 100)
      : this.segment?.kind === 'rapid'
        ? ((SMM.rapid * (this.segment.rapidFactor ?? 1) * this.rapidOverride) / 100) *
          (this.smoothRapid ? 4 * this.fraction * (1 - this.fraction) : 1)
        : 0
  }
  get work() {
    return subtract(this.machine, workOrigin(this.offsets, this.modal))
  }
  get physical() {
    return tip(this.machine, this.modal.tool, this.stock.origin)
  }
  get toGo() {
    const target =
      this.block?.arc || (this.segment?.kind === 'rapid' && !this.block?.modal.cycle)
        ? this.block?.segments.at(-1)
        : this.segment
    return this.active && target
      ? subtract(target.to, this.isGraphics ? this.graphicsPos : this.machine)
      : point()
  }
  get progress() {
    if (this.status === 'complete') return 1
    if (!this.plan) return 0
    return clamp(
      this.plan.seconds ? this.nominalElapsed / this.plan.seconds : this.blockIndex / this.plan.blocks.length,
      0,
      1,
    )
  }
  get statusText() {
    if (this.running) {
      if (this.runKind === 'probe') return 'Tool measurement'
      if (this.runKind === 'home') return 'Homing'
      if (this.isGraphics) return 'Graphics'
      if (this.segment?.kind === 'atc') return 'Tool change'
    }
    if (this.jogDir) return 'Jogging'
    if (!this.active && this.ok && this.viseOpen) return 'Vise open'
    if (!this.active && this.ok && this.doorOpen) return 'Door open'
    if (!this.active && this.ok && this.modal.spindle) return 'Spindle on'
    return STATUS[this.status]
  }
  get message() {
    if (this.emergency) return 'Release the E-stop, then press RESET.'
    if (!this.powered) return 'Press POWER ON.'
    if (this.alarm) return this.alarm
    if (this.notice) return this.notice
    if (this.status === 'hold') return this.holdReason
    if (this.viseOpen && !this.active) return 'Close the vise in Setup.'
    if (this.status === 'unhomed') return 'Press POWER UP to home the axes.'
    return ''
  }
  inform(message: string) {
    this.notice = message
    this.noticeUntil = Date.now() + 3000
    this.changed()
    return false
  }
  private stopOutputs() {
    this.modal.spindle = 0
    this.modal.coolant = false
    this.auger = 0
    this.stock.cutting = false
    this.jogDir = 0
    this.jogLock = false
    this.doorSpindle = null
    this.coolantOverride = null
  }
  private clearRun() {
    this.plan = null
    this.blockIndex = this.segmentIndex = this.fraction = this.nominalElapsed = 0
    this.blockStarted = false
    this.holdReason = ''
    this.notice = ''
    this.alarmLine = null
  }
  fault(message: string, line: number | null = null) {
    this.stopOutputs()
    this.clearRun()
    this.status = 'alarm'
    this.alarm = message
    this.alarmLine = line
    this.history.unshift({ message, time: new Date().toLocaleTimeString('en-US', { hour12: false }) })
    this.history.length = Math.min(30, this.history.length)
    this.display = 'alarms'
    this.changed()
    return false
  }
  reset() {
    if (!this.powered || this.emergency) return false
    this.stopOutputs()
    this.clearRun()
    this.status = this.homed ? 'ready' : 'unhomed'
    this.alarm = ''
    this.elapsed = 0
    this.modal = {
      ...initialModal(),
      metric: !this.inch,
      tool: this.modal.tool,
      h: this.modal.h,
      selected: this.modal.selected,
      wcs: this.modal.wcs,
    }
    if (this.settings[88] === 'ON') this.resetOverrides()
    this.handle = 'axis'
    if (this.display === 'alarms' || this.display === 'graphics') this.display = 'program'
    this.changed()
    return true
  }
  // Validate again on each action. The dialog can be opened even when
  // changing the setup is blocked, so it can explain what is preventing it.
  setupBlock(blank: Blank = this.stock.blank) {
    if (this.emergency) return 'Release the E-stop and press RESET.'
    if (!this.powered) return 'Power is off. Press POWER ON.'
    if (this.alarm) return 'Alarm active. Review the message and press RESET.'
    if (this.active)
      return (this.running ? 'Running' : 'Paused') + '. Finish the cycle or press RESET to cancel it.'
    if (this.jogDir || this.jogLock) return 'Stop jogging.'
    if (this.modal.spindle || this.modal.coolant || this.auger)
      return 'Stop the spindle, coolant and chip auger.'
    const error = blankError(blank)
    if (error) return error
    if (this.stock.softJaws && this.physical.z + this.stock.top <= 125)
      return 'Raise the tool above the soft jaws.'
    const collision = setupCollision(this.machine, this.modal.tool, this.stock.blank, blank)
    if (!collision) return ''
    const close = this.viseOpen ? 'Close the vise first. ' : ''
    return (
      collision +
      close +
      (this.homed ? 'Use HANDLE JOG and +Z to raise the tool.' : 'Press POWER UP to home the axes.')
    )
  }
  toggleVise() {
    const reason = this.setupBlock()
    if (reason) return this.inform(reason)
    this.viseOpen = !this.viseOpen
    this.notice = ''
    this.changed()
    return true
  }
  replaceStock(blank: Blank) {
    const reason = this.setupBlock(blank)
    if (reason) return this.inform(reason)
    if (!this.viseOpen) return this.inform('Open the vise first.')
    if (this.reference?.kind === 'part') this.reference = undefined
    const previous = this.stock
    this.stock = new Stock(blank, this.stock.generation + 1)
    this.stock.softJaws = previous.softJaws
    this.stock.secondVise = previous.secondVise
    this.viseOpen = false
    this.clearRun()
    this.elapsed = 0
    this.status = this.homed ? 'ready' : 'unhomed'
    this.changed()
    return true
  }
  // Explicit simulator action, separate from the pendant RESET key. It must
  // not bypass the E-stop, a powered-off controller or a suspended program.
  protected restoreSetup() {
    if (this.active || this.emergency || !this.powered) return false
    this.reset()
    this.homed = true
    this.resetOverrides()
    this.status = 'ready'
    this.modal = initialModal()
    this.modal.metric = !this.inch
    this.pockets = initialPockets()
    this.activePocket = 1
    this.machine = { ...DEFAULT_POS }
    this.operatorZero = { ...DEFAULT_POS }
    this.frames = []
    this.lastCrash = undefined
    this.reference = undefined
    this.offsets = initialOffsets()
    this.stock = new Stock(DEFAULT_BLANK, this.stock.generation + 1)
    this.viseOpen = false
    this.singleBlock = this.blockDelete = this.optionalStop = false
    this.doorOpen = false
    this.door = this.wheel = 0
    this.step = 2
    this.axis = 'x'
    this.parts = this.lastTime = 0
    this.runKind = 'program'
    return true
  }
  power(on: boolean) {
    if (on === this.powered) return
    this.stopOutputs()
    this.clearRun()
    this.homed = false
    this.powered = on
    this.status = !on ? 'off' : this.emergency ? 'estop' : 'unhomed'
    this.alarm = ''
    this.display = on ? 'position' : 'program'
    this.mode = 'MEM'
    if (on && !this.emergency) this.reset()
    this.changed()
  }
  eStop(pressed = true) {
    if (pressed === this.emergency) return
    this.stopOutputs()
    this.clearRun()
    this.emergency = pressed
    if (!pressed && this.powered) return this.fault('E-stop released. Press RESET.')
    this.status = this.powered ? 'estop' : 'off'
    this.changed()
  }
  toggleDoor() {
    this.doorOpen = !this.doorOpen
    this.jogDir = 0
    this.jogLock = false
    if (this.doorOpen) {
      if (this.running && !this.isGraphics) this.hold('door')
      if (this.active && this.doorSpindle === null) {
        this.doorSpindle = this.modal.spindle
        this.pendingCoolant = this.modal.coolant
      }
      this.modal.spindle = 0
      this.modal.coolant = false
      this.auger = 0
    }
    this.changed()
  }
  hold(reason: keyof typeof HOLD = 'feed') {
    this.jogDir = 0
    this.jogLock = false
    this.stock.cutting = false
    if (this.running) {
      this.status = 'hold'
      this.holdReason = HOLD[reason]
      this.notice = ''
    }
    this.changed()
  }
  private canMove(graphics = false, home = false) {
    if (!this.powered || this.emergency || this.alarm) return false
    if (!graphics && this.viseOpen) return this.inform('Close the vise in Setup.')
    if (!home && !this.homed) return this.inform('Press POWER UP to home the axes.')
    if (!graphics && (this.doorOpen || this.door > 0)) return this.inform('Close the door.')
    return true
  }
  private begin(plan: Plan, kind: Controller['runKind']) {
    this.clearRun()
    this.runKind = kind
    this.frames = []
    this.plan = plan
    this.jogDir = 0
    this.jogLock = false
    this.status = 'run'
    this.elapsed = 0
    this.graphicsPos = { ...this.machine }
    this.logMove('start')
    this.coolantOverride = null
    this.changed()
    return true
  }
  start(source: string, graphics = false) {
    if (this.running) return false
    if (this.status === 'hold') {
      if (!this.canMove(this.isGraphics, this.runKind === 'home')) return false
      if (this.doorSpindle !== null) {
        this.modal.spindle = this.doorSpindle
        this.modal.coolant = this.pendingCoolant
        this.doorSpindle = null
      }
      this.status = 'run'
      this.notice = ''
      this.changed()
      return true
    }
    if (!this.canMove(graphics)) return false
    if (!graphics && this.mode !== 'MEM' && this.mode !== 'MDI')
      return this.inform('Select MEMORY or MDI to run.')
    try {
      return this.begin(
        planProgram(source, this),
        graphics ? 'graphics' : this.mode === 'MDI' ? 'mdi' : 'program',
      )
    } catch (e) {
      if (e instanceof ProgramError) return this.fault('L' + (e.line + 1) + ' · ' + e.message, e.line)
      throw e
    }
  }
  home(axis?: Axis, initialize = false) {
    if (this.active || !this.canMove(false, true)) return false
    this.stopOutputs()
    this.returnHomed = !axis || this.homed
    this.mode = initialize ? 'MEM' : 'ZERO'
    this.display = 'position'
    const source = axis
      ? 'G90 G80 G00 G53 ' + axis.toUpperCase() + '0.'
      : 'G90 G80 G53 G00 Z0.\nG53 G00 X0. Y0.'
    return this.begin(planProgram(source, this), 'home')
  }
  changePocket(n: number) {
    if (this.active || !this.canMove()) return false
    if (!Number.isInteger(n) || n < 1 || n > SMM.pockets) return this.inform('Select P01–P30.')
    const id = this.pockets[n - 1]
    if (id) return this.changeTool(id)
    if (!this.modal.tool) return this.inform('Both the spindle and pocket are empty.')
    // Pnn ATC can park the spindle tool in a clear station. Do not expose
    // a fictitious T00 in the NC parser to represent that manual action.
    this.stopOutputs()
    const plan = planProgram('G90 G80 G53 G00 Z0.', this)
    const block = plan.blocks[0]
    block.m = 6
    block.depositPocket = n
    block.modal = { ...this.modal, cycle: undefined, selected: 0, tool: 0, h: 0 }
    block.segments.push({ kind: 'atc', tool: 0, from: plan.end, to: plan.end, seconds: SMM.toolChange })
    plan.seconds += SMM.toolChange
    return this.begin(plan, 'atc')
  }
  changeTool(index: number) {
    if (this.active || !this.canMove()) return false
    if (index < 1 || index > TOOL_COUNT || !Number.isInteger(index))
      return this.inform(`Select T01–T${TOOL_COUNT}.`)
    if (index === this.modal.tool) return this.inform('T' + index + ' is already in the spindle.')
    if (!this.pockets.includes(index)) return this.inform('T' + index + ' is unloaded.')
    this.stopOutputs()
    return this.begin(planProgram('T' + index + ' M06', this), 'atc')
  }
  // TOOL RELEASE toggles the spindle tool and the virtual hand rack. An
  // empty spindle exchanged with a full pocket leaves that pocket vacant.
  manualTool(requested = this.modal.selected) {
    if (!this.canConfigure || this.viseOpen || !['MDI', 'JOG', 'ZERO'].includes(this.mode)) return false
    if (this.modal.tool) {
      this.modal.selected = this.modal.tool
      this.modal.tool = this.modal.h = 0
    } else {
      const tool = requested
      if (!Number.isInteger(tool) || !TOOLS[tool - 1] || this.pockets.includes(tool))
        return this.inform('Select an unloaded tool first.')
      const collision = setupCollision(this.machine, tool, this.stock.blank)
      if (collision) return this.inform(collision)
      this.modal.selected = this.modal.h = this.modal.tool = tool
    }
    this.changed()
    return true
  }
  manualSpindle(direction: Modal['spindle'], rpm = this.modal.rpm || 1000) {
    if (this.active) return this.inform('Press RESET to cancel the cycle.')
    if (direction && !this.canMove()) return false
    if (direction && !this.modal.tool) return this.inform('Load a tool.')
    if (direction && (!(rpm > 0) || rpm > this.maxRpm))
      return this.inform(`Spindle range 1–${this.maxRpm} rpm.`)
    if (direction) this.modal.rpm = rpm
    this.modal.spindle = direction
    this.changed()
    return true
  }
  toggleCoolant() {
    if (!this.canMove() || this.toolChange || this.isGraphics) return
    this.modal.coolant = !this.modal.coolant
    if (this.active) this.coolantOverride = this.modal.coolant
    this.changed()
  }
  selectAxis(axis: Axis, direction: number) {
    if (this.mode !== 'JOG' || this.active) return this.inform('Select HANDLE JOG.')
    this.axis = axis
    this.handle = 'axis'
    if (!this.canMove()) return false
    this.jogDir = direction
    this.jogDelay = this.jogLock ? 0 : 0.23
    const result = this.jog(this.jogStep * this.unitScale * direction)
    this.changed()
    return result
  }
  releaseAxis() {
    if (this.jogLock) return
    this.jogDir = 0
    this.stock.cutting = false
    this.changed()
  }
  jog(delta: number) {
    if (this.mode !== 'JOG' || this.active || !this.canMove()) return false
    const a = this.axis
    const value = this.machine[a] + delta
    const end = clamp(value, -SMM.travel[a], 0)
    const result = this.travel({ ...this.machine, [a]: end }, true)
    if (value !== end) {
      this.jogDir = 0
      this.jogLock = false
      this.inform(a.toUpperCase() + ' travel limit')
    }
    return result
  }
  spin(steps: number) {
    if (!this.powered || this.emergency) return
    this.wheel += steps
    if (this.handle === 'feed' && this.settings[19] === 'OFF')
      this.feedOverride = clamp(this.feedOverride + steps, 1, 200)
    else if (this.handle === 'spindle' && this.settings[20] === 'OFF')
      this.spindleOverride = clamp(this.spindleOverride + steps, 1, 150)
    else if (this.handle === 'axis' && this.mode === 'JOG') this.jog(steps * this.jogStep * this.unitScale)
    this.changed()
  }
  private frames: import('./review').TracePoint[] = []
  lastCrash?: { frames: import('./review').TracePoint[]; reason: string }
  private logMove(kind: string) {
    if (this.frames.length >= 2400) this.frames.splice(0, 400)
    this.frames.push({
      ...this.physical,
      tool: this.modal.tool,
      line: this.line + 1,
      time: this.elapsed,
      kind,
    })
  }
  private travel(to: Point, feed: boolean) {
    this.stock.feedPerTooth =
      feed && this.rpm && this.modal.tool ? this.feed / this.rpm / TOOLS[this.modal.tool - 1].flutes : 0
    const result = this.stock.sweep(
      this.physical,
      tip(to, this.modal.tool, this.stock.origin),
      this.modal.tool,
      feed && !!this.rpm && !this.probing,
      this.probing && feed && !this.workProbing && this.probeMode !== 'diameter',
    )
    if (result) {
      for (const a of AXES) this.machine[a] += (to[a] - this.machine[a]) * result.at
      this.logMove('contact')
      this.lastCrash = { frames: this.frames.slice(), reason: result.reason }
      return this.fault(
        result.reason + (feed ? ' · Check tool and spindle' : ' · Check rapid move'),
        this.block?.line ?? null,
      )
    }
    this.machine = { ...to }
    this.logMove(feed ? 'feed' : 'rapid')
    if (
      this.probing &&
      feed &&
      this.probeMode === 'diameter' &&
      Math.abs(to.y - TABLE_CENTER.y - PROBE.y - PROBE.radius - TOOLS[this.modal.tool - 1].diameter / 2) <
        1e-6
    )
      this.triggerZ = to.y
    else if (this.workProbing && feed && Math.abs(to.z - this.surfaceZ) < 1e-6) this.triggerZ = to.z
    else if (this.probing && feed && this.stylusTravel > 1e-8 && this.triggerZ === undefined)
      this.triggerZ = to.z + this.stylusTravel
    return true
  }
  private enterBlock() {
    const b = this.block!
    if (!this.isGraphics) {
      if (b.m === 6 && this.settings[87] === 'ON') this.resetOverrides()
      const toolChange = b.segments.some((s) => s.kind === 'atc')
      const { tool, h } = this.modal
      const next = toolChange ? b.modal.tool : b.preCall
      if (b.depositPocket) this.activePocket = b.depositPocket
      else if (next) {
        const pocket = this.pockets.indexOf(next)
        if (pocket >= 0) this.activePocket = pocket + 1
      }
      if (b.m !== undefined) this.coolantOverride = null
      if (b.m === 31 || b.m === 33) this.auger = b.m === 31 ? 1 : 0
      this.modal = { ...b.modal, coolant: this.coolantOverride ?? b.modal.coolant }
      if (toolChange) Object.assign(this.modal, { tool, h })
    }
    this.blockStarted = true
  }
  reference?: import('./reference').Reference
  ghost = false
  section = false
  smoothRapid = false
  probeMode: 'length' | 'diameter' | 'surface' | 'check' | 'calibrate' = 'length'
  probeDatum: number = PROBE.height
  tolerance = 0.1
  private surfaceZ = 0
  get workProbing() {
    return this.probing && this.probeMode === 'surface'
  }
  get triggered() {
    return this.stylusTravel > 1e-8 || (this.probing && this.segment?.kind === 'dwell')
  }
  get probing() {
    return this.active && this.runKind === 'probe'
  }
  get stylusTravel() {
    const tool = TOOLS[this.modal.tool - 1]
    if (
      !tool ||
      Math.abs(this.machine.x - TABLE_CENTER.x - PROBE.x) > 1e-6 ||
      Math.abs(this.machine.y - TABLE_CENTER.y - PROBE.y) > 1e-6
    )
      return 0
    return clamp(TABLE_CENTER.z + PROBE.height + tool.length - this.machine.z, 0, PROBE.deflection)
  }
  private triggerZ: number | undefined
  probeResult = ''
  measureTool(mode: Controller['probeMode'] = 'length', sx = 0, sy = 0) {
    if (!this.canConfigure || !this.canMove() || this.viseOpen || !this.modal.tool) return false
    const tool = TOOLS[this.modal.tool - 1]
    const scale = this.unitScale
    const value = (n: number) => (n / scale).toFixed(12)
    const x = TABLE_CENTER.x + PROBE.x,
      y = TABLE_CENTER.y + PROBE.y
    const contact = -SMM.maxNose + PROBE.height + tool.length
    const sample = this.stock.sample(sx, sy)
    if (
      mode === 'surface' &&
      (!sample ||
        Math.abs(sx) > this.stock.halfX - 6 ||
        Math.abs(sy) > this.stock.halfY - 6 ||
        sample.z < -10)
    )
      return this.inform('Select a flat surface at least 6 mm inside the blank and within 10 mm of the top.')
    if (mode === 'surface' && sample) {
      for (let i = -12; i <= 12; i++)
        for (let j = -12; j <= 12; j++) {
          if (i * i + j * j > 144) continue
          const p = this.stock.sample(sample.x + i * 0.25, sample.y + j * 0.25)
          if (!p || Math.abs(p.z - sample.z) > 0.001)
            return this.inform('Select a flat area under the 6 mm stylus.')
        }
    }
    if (mode === 'diameter' && tool.kind !== 'End Mill')
      return this.inform('Diameter measurement requires a flat end mill.')
    const radius = tool.diameter / 2 + PROBE.radius
    const gap = y + radius + 5
    const safe = 'G90 G80 G00 G53 Z0.'
    this.surfaceZ = this.stock.origin.z + (sample?.z ?? 0) + tool.length
    const source = (
      mode === 'surface' && sample
        ? [
            safe,
            'G53 X' + value(this.stock.origin.x + sample.x) + ' Y' + value(this.stock.origin.y + sample.y),
            'G53 Z' + value(this.surfaceZ + 12),
            'G53 G01 Z' + value(this.surfaceZ) + ' F' + value(60),
            'G04 P0.35',
            'G53 G00 Z0.',
          ]
        : mode === 'diameter'
          ? [
              safe,
              'G53 X' + value(x) + ' Y' + value(gap),
              'G53 Z' + value(contact + 10),
              'S500 M04',
              'G53 G01 Z' + value(contact - 3) + ' F' + value(120),
              'G53 G01 Y' + value(y + radius + 1e-7) + ' F' + value(60),
              'G04 P0.35',
              'G53 G01 Y' + value(gap) + ' F' + value(120),
              'M05',
              'G53 G00 Z0.',
            ]
          : [
              safe,
              'G53 X' + value(x) + ' Y' + value(y),
              'G53 Z' + value(contact + 10),
              'G53 G01 Z' + value(contact - PROBE.deflection) + ' F' + value(60),
              'G04 P0.25',
              'G53 G00 Z0.',
            ]
    ).join('\n')
    try {
      const plan = planProgram(source, { ...this, modal: { ...this.modal, coolant: false, spindle: 0 } })
      this.probeMode = mode
      this.stopOutputs()
      this.triggerZ = undefined
      this.probeResult = ''
      return this.begin(plan, 'probe')
    } catch (e) {
      return this.inform(String(e))
    }
  }
  private finishBlock() {
    const stop = this.block!.stop
    if (!this.isGraphics && this.block!.m === 30 && this.settings[83] === 'ON') this.resetOverrides()
    this.blockStarted = false
    this.segmentIndex = 0
    this.fraction = 0
    this.stock.cutting = false
    if (stop === 'end' || this.blockIndex + 1 === this.plan!.blocks.length) {
      if (this.runKind === 'probe') {
        if (this.triggerZ === undefined) return this.fault('OTS did not trigger')
        const offset = this.offsets.tools[this.modal.tool - 1]
        const t = 'T' + this.modal.tool + ' · '
        const length = Number((this.triggerZ - TABLE_CENTER.z - this.probeDatum).toFixed(6))
        if (this.probeMode === 'surface') {
          const z = Number((this.triggerZ - TOOLS[this.modal.tool - 1].length).toFixed(6))
          this.offsets.work[0].z = Math.abs(z - this.stock.origin.z) < 1e-8 ? this.stock.origin.z : z
          this.probeResult = 'G54 Z · ' + this.readout(z) + ' ' + this.unit
        } else if (this.probeMode === 'diameter') {
          offset.diameter = Number((2 * (this.triggerZ - TABLE_CENTER.y - PROBE.y - PROBE.radius)).toFixed(6))
          offset.diaWear = 0
          this.probeResult = t + 'Diameter ' + this.readout(offset.diameter) + ' ' + this.unit
        } else if (this.probeMode === 'calibrate') {
          this.probeDatum = this.triggerZ - TABLE_CENTER.z - TOOLS[this.modal.tool - 1].length
          this.probeResult = 'OTS reference height · ' + this.readout(this.probeDatum) + ' ' + this.unit
        } else if (this.probeMode === 'check') {
          if (Math.abs(length - offset.length - offset.wear) > this.tolerance)
            return this.fault(t + 'Length outside tolerance')
          this.probeResult = t + 'Length within tolerance'
        } else {
          offset.length = length
          offset.wear = 0
          this.probeResult =
            'T' + this.modal.tool + ' measured · Length ' + this.readout(length) + ' ' + this.unit
        }
      }
      if (this.runKind === 'home') this.homed = this.returnHomed
      if (this.runKind === 'program' || (this.runKind === 'mdi' && stop === 'end')) {
        this.stopOutputs()
        this.modal.cycle = undefined
        this.lastTime = this.elapsed
        if (this.runKind === 'program' && stop === 'end') this.parts++
      }
      this.status = !this.homed ? 'unhomed' : this.runKind === 'program' ? 'complete' : 'ready'
      if (this.runKind !== 'program') this.clearRun()
      return
    }
    this.blockIndex++
    if (this.runKind === 'program' || this.runKind === 'mdi' || this.isGraphics) {
      if (stop === 'pause' || (stop === 'optional' && this.optionalStop)) {
        if (!this.isGraphics) {
          this.modal.spindle = 0
          this.modal.coolant = false
          this.coolantOverride = null
        }
        this.hold(stop)
      } else if (this.singleBlock) this.hold('block')
    }
  }
  private advance(segment: Segment, dt: number) {
    const rate =
      segment.kind === 'rapid'
        ? this.rapidOverride / 100
        : segment.kind === 'feed'
          ? Math.min(this.feedOverride / 100, SMM.maxFeed / this.block!.modal.feed)
          : 1
    const duration = (segment.seconds / rate) * (this.smoothRapid && segment.kind === 'rapid' ? 1.5 : 1)
    const used = Math.min(dt, (1 - this.fraction) * duration)
    this.nominalElapsed += (used * rate) / (this.smoothRapid && segment.kind === 'rapid' ? 1.5 : 1)
    this.elapsed += used
    this.fraction = Math.min(1, this.fraction + used / duration)
    const done = this.fraction >= 1 - 1e-9
    if (segment.kind === 'feed' || segment.kind === 'rapid') {
      const pos = { ...segment.to }
      const u = this.fraction
      const progress = this.smoothRapid && segment.kind === 'rapid' ? u * u * (3 - 2 * u) : u
      if (!done) for (const a of AXES) pos[a] = segment.from[a] + (segment.to[a] - segment.from[a]) * progress
      if (this.isGraphics) this.graphicsPos = pos
      else if (!this.travel(pos, segment.kind === 'feed')) return 0
    }
    if (done) {
      if (!this.isGraphics && segment.kind === 'atc') {
        // Commit both ends together. Preview, hold and an interrupted
        // transfer must not duplicate, lose, or silently exchange a tool.
        this.pockets[this.activePocket - 1] = this.modal.tool
        this.modal.tool = this.block!.modal.tool
        this.modal.h = this.block!.modal.h
      }
      this.segmentIndex++
      this.fraction = 0
    }
    return used
  }
  // Advance the simulation clock. The caller supplies real time, excluding hidden tabs.
  tick(seconds: number) {
    let dirty = false
    if (this.notice && Date.now() > this.noticeUntil) {
      this.notice = ''
      dirty = true
    }
    if (this.door !== Number(this.doorOpen)) {
      this.door = clamp(this.door + (this.doorOpen ? 1 : -1) * seconds * 1.65, 0, 1)
      dirty = true
    }
    if (this.jogDir) {
      // One pulse immediately, then continuous feed only after a held key.
      const held = Math.max(0, seconds - this.jogDelay)
      this.jogDelay = Math.max(0, this.jogDelay - seconds)
      if (held) this.jog((this.jogDir * JOG_FEEDS[this.step] * Math.min(held, 0.12)) / 60)
      dirty = true
    }
    // NGC handbook §2.15. A feed hold stops the part timer and axes,
    // while the timer of an already active dwell continues to count down.
    if (
      this.status === 'hold' &&
      this.holdReason === HOLD.feed &&
      this.blockStarted &&
      this.segment?.kind === 'dwell' &&
      this.fraction < 1
    ) {
      const used = Math.min(seconds * this.speed, (1 - this.fraction) * this.segment.seconds)
      this.nominalElapsed += used
      this.fraction = Math.min(1, this.fraction + used / this.segment.seconds)
      dirty = true
    }
    if (this.running) {
      let dt = seconds * this.speed
      // A bounded batch also handles long sequences of non-motion commands.
      for (let i = 0; i < 4000 && dt > 0 && this.running; i++) {
        if (!this.blockStarted) this.enterBlock()
        if (this.segment) dt -= this.advance(this.segment, dt)
        if (this.running && !this.segment) this.finishBlock()
      }
      dirty = true
    }
    if (dirty && (!this.running || performance.now() - this.lastTickUpdate > 45)) {
      this.lastTickUpdate = performance.now()
      this.changed()
    }
  }
}
