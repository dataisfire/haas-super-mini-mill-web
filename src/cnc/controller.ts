import { contactAreas, viseLoad } from './operations'
import { spinDuring, orient, wrapAngle } from './motion'
import { workIndex, workLabel, WORK_COUNT, WINDOW_SIDES, type WindowSide } from './machine'
import { checkedProfile, tableProbe, type Twin } from './twin'
import type { ProbeOptions } from './probing'
import { Recording, inspect } from './review'
import { projection } from './machine'
import { Realism, chatter, dent } from './realism'
import { newService, consume, serviceIssue } from './service'
import { type Accessory, placementError } from './fixture'
import { recordMargins, keepMargin } from './clearance'
import { Dynamics, actualTool } from './dynamics'
import { rapidMotion } from './planner'
import { WORK_SENSOR, usesSensor, type Touch, probePath, surfaceHit, type Routine } from './probing'
import { initialSettings, SETTINGS, type SettingId } from './settings'
import {
  AXES,
  clamp,
  DEFAULT_BLANK,
  DEFAULT_POS,
  distance,
  initialModal,
  initialOffsets,
  JOG_FEEDS,
  point,
  STEPS,
  subtract,
  rotateXY,
  tip,
  SMM,
  VISE,
  initialPockets,
  INCH,
  INCH_STEPS,
  fmt,
  TOOL_COUNT,
  TOOLS,
  factoryTools,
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
import { blankError, setupCollision, Stock, type HeadHit } from './stock'
import type { Mode, Status, Handle, Display } from './types'

const HOLD = {
  feed: 'Feed hold',
  block: 'Single block stop',
  optional: 'M01 optional stop',
  pause: 'M00 program stop',
  hidden: 'Paused while tab was hidden',
  door: 'Door open · Cycle held',
  window: 'Side window open · Cycle held',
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
  readonly windows = { left: { open: false, lift: 0 }, right: { open: false, lift: 0 } }
  get windowOpen() {
    return WINDOW_SIDES.some((side) => this.windows[side].open || this.windows[side].lift > 0)
  }
  get accessOpen() {
    return this.doorOpen || this.door > 0 || this.windowOpen
  }
  modal = initialModal()
  machine = { ...DEFAULT_POS }
  offsets = initialOffsets()
  maxRpm: SpindleRating = SMM.maxRpm
  pockets = initialPockets()
  activePocket = 1
  variables: import('./macros').Registers = {}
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
    return this.ok && !this.recovery && !this.active && !this.jogDir && !this.jogLock && !this.modal.spindle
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
  recording?: Recording
  recordRuns = true
  dynamics = new Dynamics()
  utilities = newService()
  realism = new Realism()
  get chatter() {
    return this.running && this.stock.cutting && !this.isGraphics
      ? chatter(this.dynamics.current, this.actualRpm, this.cutter)
      : 0
  }
  get airReady() {
    return (
      this.canConfigure && !this.actualRpm && !this.auger && !this.modal.coolant && this.utilities.air >= 80
    )
  }
  blast() {
    if (!this.airReady) return false
    this.realism.burst++
    this.realism.airTime = 0.28
    this.changed()
    return true
  }
  get cutter() {
    const t = actualTool(this.modal.tool, this.dynamics.rack)
    return t && this.realism.applyGrowth && !this.workProbeMounted
      ? { ...t, length: t.length + this.realism.growth }
      : t
  }
  collision?: string
  headHit?: HeadHit
  cinematic = false
  configuration = 0
  stock = new Stock()
  clampKN = 16
  gripLoad = viseLoad(0, 0, 0, 0, 0, false)
  private contactArea = 0
  private contactHeight = 0
  private seatStock() {
    const { sides, grip } = contactAreas(this.stock)
    this.contactArea = Math.min(...sides.map((a) => a.jaw))
    this.contactHeight = grip
    this.gripLoad = this.viseResponse(0)
  }
  private viseResponse(force: number) {
    return viseLoad(
      this.clampKN,
      this.contactArea,
      this.contactHeight,
      this.stock.height - this.contactHeight,
      force,
      this.modal.coolant,
    )
  }
  setPreload(kn: number) {
    if (!this.viseOpen || !this.canConfigure || !Number.isFinite(kn) || kn < 0 || kn > 24) return false
    this.clampKN = kn
    this.changed()
    return true
  }
  mountTurns = [1, 1]
  supportsInstalled = true
  get seatingIssue() {
    return !this.supportsInstalled
      ? 'Install both parallels.'
      : this.mountTurns.some((v) => v < 1)
        ? 'Seat both vise bolts in Workholding.'
        : ''
  }
  adjustMount(index: number) {
    if (!this.viseOpen || this.setupBlock() || ![0, 1, 2].includes(index)) return false
    if (index === 2) this.supportsInstalled = !this.supportsInstalled
    else this.mountTurns[index] = 1 - this.mountTurns[index]
    this.changed()
    return true
  }
  recovery?: { pocket: number; tool: number; phase: number; target: number }
  changerFault: 'none' | 'pocket' | 'home' | 'clamp' = 'none'
  get changerPhase() {
    return this.recovery?.phase ?? this.toolChange
  }
  get changerInputs() {
    const f = this.changerPhase
    const stuck = this.changerFault === 'pocket'
    return {
      up: !stuck && (f <= 0.13 || f >= 0.95),
      down: stuck || (f >= 0.2 && f <= 0.85),
      home: this.changerFault !== 'home' && (f <= 0.2 || f >= 0.85),
    }
  }
  recoverMagazine(step = false) {
    if (
      !this.powered ||
      this.emergency ||
      this.alarm ||
      this.active ||
      this.jogDir ||
      this.modal.spindle ||
      this.actualRpm ||
      this.accessOpen ||
      this.utilities.air < 80
    )
      return this.inform('Stop motion, clear alarms, check air and close access before recovery.')
    const p = this.recovery
    if (!p) return this.inform('Tool changer indexed. No interrupted exchange.')
    if (this.modal.tool !== p.tool || this.activePocket !== p.pocket)
      return this.inform('Tool ownership changed. Inspect the pocket table.')
    if (this.changerFault !== 'none')
      return this.inform('Simulated sensor fault. Restore inputs in Workshop → Service.')
    if (step) {
      const earlier = [0.85, 0.75, 0.66, 0.48, 0.39, 0.3, 0.255, 0.2, 0.13].find((v) => v < p.phase - 1e-6)
      if (earlier !== undefined) {
        p.phase = earlier
        this.inform('Simulation only. ENTER backs up one more stage.')
        return true
      }
    }
    // The controller commits exchanges atomically at M06 completion. Return
    // to the last committed pocket instead of exchanging a second time.
    this.drumPosition = this.drumStart = this.drumTarget = this.activePocket - 1
    this.drumPhase = 1
    this.recovery = undefined
    this.inform('Recovery complete. Check the tool and restart from a safe block.')
    return true
  }
  viseOpen = false
  jawGap: number = VISE.gap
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
  cleanup = 0
  light = true
  autoCamera = true
  actualRpm = 0
  spindleAngle = 0
  spindleTravel = 0
  private orientStart = 0
  private restartSpindle = false
  // Fractional, zero-based pocket position. Only the control clock moves the
  // carousel, including during preselection and accelerated playback.
  drumPosition = 0
  private drumStart = 0
  private drumTarget = 0
  private drumPhase = 1
  private indexDrum(seconds: number, exchange: number) {
    const target = this.activePocket - 1
    if (this.drumTarget !== target) {
      this.drumTarget = target
      this.drumStart = this.drumPosition
      this.drumPhase = 0
    }
    const count = SMM.pockets
    const delta = ((target - this.drumStart + 1.5 * count) % count) - count / 2
    this.drumPhase = Math.min(
      1,
      Math.max(this.drumPhase + seconds / (0.14 + 0.049 * Math.abs(delta)), exchange / 0.13),
    )
    const f = this.drumPhase
    this.drumPosition = (count + this.drumStart + delta * f * f * f * (10 + f * (6 * f - 15))) % count
  }
  private rotateSpindle(dt: number) {
    if (!this.powered || this.emergency) {
      this.actualRpm = 0
      return
    }
    const step = spinDuring(this.actualRpm, this.rpm * this.modal.spindle, this.stock.twin.spin, dt)
    this.actualRpm = step.rpm
    this.spindleTravel += step.degrees
    this.spindleAngle = wrapAngle(this.spindleAngle + step.degrees)
  }
  elapsed = 0
  lastTime = 0
  parts = 0
  alarm = ''
  alarmLine: number | null = null
  alarmFile?: string
  history: {
    message: string
    time: string
    date: string
    file: string
    line: number | null
    mode: Mode
    machine: Point
    tool: number
    wcs: number
    rpm: number
    changer?: { phase: number; pocket: number; target: number; up: boolean; down: boolean; home: boolean }
  }[] = []
  private runName = ''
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
  private adjustedRpm(rpm: number) {
    return rpm > 0 ? Math.min(this.maxRpm, Math.max(1, Math.round((rpm * this.spindleOverride) / 100))) : 0
  }
  get rpm() {
    if (this.active && !this.isGraphics && this.segment?.sync && this.modal.spindle)
      return this.segment.sync.rpm
    return this.modal.spindle ? this.adjustedRpm(this.modal.rpm) : 0
  }
  get feed() {
    if (this.jogDir) return JOG_FEEDS[this.step]
    if (!this.running || this.isGraphics) return 0
    if (this.segment?.sync) return this.segment.sync.rpm * this.segment.sync.pitch
    if (this.segment?.kind === 'feed' && this.segment.profile) {
      const override = Math.min(SMM.maxFeed / this.modal.feed, this.feedOverride / 100)
      return rapidMotion(this.segment, this.fraction).speed * override
    }
    if (this.segment?.kind === 'feed' && this.modal.feedPerRev !== undefined)
      return Math.min(SMM.maxFeed, (this.modal.feedPerRev * this.rpm * this.feedOverride) / 100)
    return this.segment?.kind === 'feed'
      ? Math.min(SMM.maxFeed, (this.modal.feed * this.feedOverride) / 100)
      : this.segment?.kind === 'rapid'
        ? (rapidMotion(this.segment, this.fraction).speed * this.rapidOverride) / 100
        : 0
  }
  get work() {
    const origin = workOrigin(this.offsets, this.modal)
    if (this.workProbeMounted && this.modal.h === WORK_SENSOR.slot)
      origin.z = this.offsets.work[workIndex(this.modal.wcs)].z + this.stock.twin.sensorLength
    return rotateXY(subtract(this.machine, origin), -(this.offsets.angles?.[workIndex(this.modal.wcs)] ?? 0))
  }
  get physical() {
    return this.toolPoint(this.machine)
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
      if (this.segment?.kind === 'spindle')
        return this.segment.orient !== undefined ? 'Orient spindle' : 'Spindle ramp'
      if (this.segment?.kind === 'atc') return 'Tool change'
    }
    if (this.jogDir) return 'Jogging'
    if (!this.active && this.ok && this.viseOpen) return 'Vise open'
    if (!this.active && this.ok && (this.doorOpen || this.door)) return 'Door open'
    if (!this.active && this.ok && this.windowOpen) return 'Window open'
    if (!this.active && this.ok && this.modal.spindle) return 'Spindle on'
    return STATUS[this.status]
  }
  get message() {
    if (this.emergency) return 'Release the E-stop, then press RESET.'
    if (!this.powered) return 'Press POWER ON.'
    if (this.alarm) return this.alarm
    if (this.notice) return this.notice
    if (this.recovery) return 'Interrupted M06. Press RECOVER.'
    if (this.seatingIssue) return this.seatingIssue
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
    if (this.toolChange > 0 && this.toolChange < 1)
      this.recovery = {
        tool: this.modal.tool,
        pocket: this.activePocket,
        phase: this.toolChange,
        target: this.segment?.tool ?? 0,
      }
    this.dynamics.finish('Interrupted')
    this.plan = null
    this.pendingMeasurements.length = 0
    this.restartSpindle = false
    this.blockIndex = this.segmentIndex = this.fraction = this.nominalElapsed = 0
    this.blockStarted = false
    this.holdReason = ''
    this.notice = ''
    this.alarmLine = null
    this.alarmFile = undefined
  }
  fault(message: string, line: number | null = null, source?: string) {
    const file = source ?? (this.active ? this.block?.file : undefined)
    const now = new Date()
    this.history.unshift({
      message,
      line,
      file: file ?? (this.active ? this.runName : this.mode),
      date: now.toLocaleDateString('en-CA'),
      time: now.toLocaleTimeString('en-GB'),
      machine: { ...this.machine },
      tool: this.modal.tool,
      wcs: this.modal.wcs,
      mode: this.mode,
      rpm: Math.round(this.actualRpm),
      changer: this.toolChange
        ? {
            phase: this.toolChange,
            pocket: this.activePocket,
            target: this.segment?.tool ?? 0,
            ...this.changerInputs,
          }
        : undefined,
    })
    this.history.length = Math.min(100, this.history.length)
    this.dynamics.finish('Alarm', message)
    this.stopOutputs()
    this.clearRun()
    this.status = 'alarm'
    this.alarm = message
    this.alarmLine = line
    this.alarmFile = file
    this.display = 'alarms'
    this.changed()
    return false
  }
  reset() {
    if (!this.powered || this.emergency) return false
    this.stopOutputs()
    this.clearRun()
    this.status = this.homed ? 'ready' : 'unhomed'
    this.collision = undefined
    this.headHit = undefined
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
    if (this.recovery) return 'Interrupted M06. Press RECOVER.'
    if (this.workProbeMounted) return 'Change out the work probe first.'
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
    const collision =
      placementError(this.stock.fixture, blank, this.stock.twin) ||
      setupCollision(
        this.machine,
        this.modal.tool,
        this.stock.blank,
        blank,
        this.stock.fixture,
        this.stock.twin,
        this.realism.nozzle,
      )
    if (!collision) return ''
    const close = this.viseOpen ? 'Close the vise first. ' : ''
    return (
      collision +
      close +
      (this.homed ? 'Use HANDLE JOG and +Z to raise the tool.' : 'Press POWER UP to home the axes.')
    )
  }
  toggleVise() {
    if (this.viseOpen) {
      if (!this.clampKN) return this.inform('Set a simulated jaw preload before clamping.')
      const reason = this.seatingIssue || contactAreas(this.stock).error
      if (reason) return this.inform(reason)
    }
    const reason = this.setupBlock()
    if (reason) return this.inform(reason)
    this.viseOpen = !this.viseOpen
    this.seatStock()
    this.jawGap = VISE.gap
    this.notice = ''
    this.changed()
    return true
  }
  installFixture(f?: Accessory) {
    if (!this.canConfigure || this.viseOpen || this.workProbeMounted || this.modal.coolant || this.auger)
      throw Error('Clamp the vise, stop outputs and return to idle.')
    const b = this.stock.blank
    const clash =
      placementError(f, b, this.stock.twin) ||
      setupCollision(this.machine, this.modal.tool, b, b, f, this.stock.twin, this.realism.nozzle)
    if (clash) throw Error(clash)
    if (this.status === 'complete') this.reset()
    this.stock.fixture = f
    this.configuration++
    this.recording = undefined
    this.changed()
  }
  replaceStock(blank: Blank, profile?: import('./project').Profile) {
    const reason = this.setupBlock(blank)
    if (reason) return this.inform(reason)
    if (!this.viseOpen) return this.inform('Open the vise first.')
    if (this.seatingIssue) return this.inform(this.seatingIssue)
    if (!this.clampKN) return this.inform('Set a simulated jaw preload before clamping.')
    const replacement = new Stock(blank, this.stock.generation + 1)
    if (profile) {
      if (
        profile.width !== blank.width ||
        profile.depth !== blank.depth ||
        profile.height !== blank.height ||
        profile.heights.length !== replacement.heights.length
      )
        return this.inform('STEP dimensions changed.')
      replacement.heights.set(profile.heights)
      replacement.layers = structuredClone(profile.layers)
      replacement.through = replacement.heights.some((z) => z <= -replacement.height + 1e-5)
      replacement.imported = profile.name
    }
    this.recording = undefined
    replacement.twin = this.stock.twin
    replacement.fixture = this.stock.fixture
    this.stock = replacement
    this.seatStock()
    this.dynamics.report = undefined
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
    this.variables = {}
    this.dynamics = new Dynamics()
    this.utilities = newService()
    this.realism = new Realism()
    this.resetOverrides()
    this.status = 'ready'
    this.workProbeMounted = false
    this.probeHeight = PROBE.height
    this.probeLog = []
    this.probeResult = ''
    this.modal = initialModal()
    this.modal.metric = !this.inch
    this.pockets = initialPockets()
    this.activePocket = 1
    this.drumPosition = this.drumTarget = this.drumStart = 0
    this.drumPhase = 1
    this.spindleTravel = this.spindleAngle = 0
    this.machine = { ...DEFAULT_POS }
    this.operatorZero = { ...DEFAULT_POS }
    TOOLS.splice(0, TOOLS.length, ...factoryTools.map((t) => ({ ...t })))
    this.configuration++
    this.offsets = initialOffsets()
    this.recording = undefined
    this.stock = new Stock(DEFAULT_BLANK, this.stock.generation + 1)
    this.clampKN = 16
    this.seatStock()
    this.recovery = undefined
    this.changerFault = 'none'
    this.supportsInstalled = true
    this.mountTurns.fill(1)
    this.viseOpen = false
    this.singleBlock = this.blockDelete = this.optionalStop = false
    this.doorOpen = false
    this.door = this.wheel = 0
    for (const side of WINDOW_SIDES) this.windows[side] = { open: false, lift: 0 }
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
    if (!on) this.actualRpm = 0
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
    if (pressed) this.actualRpm = 0
    this.emergency = pressed
    if (!pressed && this.powered) return this.fault('E-stop released. Press RESET.')
    this.status = this.powered ? 'estop' : 'off'
    this.changed()
  }
  toggleDoor() {
    this.realism.touches = Math.min(1, this.realism.touches + 0.16)
    this.doorOpen = !this.doorOpen
    this.changeAccess(this.doorOpen, 'door')
  }
  toggleWindow(side: WindowSide) {
    const win = this.windows[side]
    win.open = !win.open
    this.changeAccess(win.open, 'window')
  }
  private changeAccess(open: boolean, reason: 'door' | 'window') {
    this.jogDir = 0
    this.jogLock = false
    if (open) {
      if (this.running && !this.isGraphics) this.hold(reason)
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
  private canMove(graphics = false, home = false, retract = false) {
    if (!this.powered || this.emergency || this.alarm) return false
    const issue = serviceIssue(this.utilities, this.modal.coolant)
    if (!graphics && issue) return this.fault(issue)
    if (!graphics && this.recovery) return this.inform('Interrupted M06. Press RECOVER.')
    if (!graphics && this.gripLoad.slip && !retract)
      return this.inform('Jog +Z and reseat the stock in Workholding.')
    if (!graphics && this.seatingIssue) return this.inform(this.seatingIssue)
    if (!graphics && this.viseOpen) return this.inform('Close the vise in Setup.')
    if (!home && !this.homed) return this.inform('Press POWER UP to home the axes.')
    if (!graphics && this.accessOpen)
      return this.inform(this.windowOpen ? 'Close both side windows.' : 'Close the door.')
    return true
  }
  private begin(plan: Plan, kind: Controller['runKind'], name = 'Program') {
    this.clearRun()
    if (kind === 'program' || kind === 'mdi') this.seatStock()
    this.runName = kind === 'program' || kind === 'mdi' || kind === 'graphics' ? name : kind.toUpperCase()
    if (kind === 'program' || kind === 'mdi') this.dynamics.begin(name, this.stock.blank)
    if (this.recordRuns && (kind === 'program' || kind === 'mdi'))
      this.recording = new Recording(this.stock, {
        pos: this.physical,
        time: 0,
        tool: this.modal.tool,
        line: 0,
        cut: false,
        pitch: 0,
      })
    this.runKind = kind
    this.plan = plan
    this.jogDir = 0
    this.jogLock = false
    this.status = 'run'
    this.elapsed = 0
    this.graphicsPos = { ...this.machine }
    this.coolantOverride = null
    this.changed()
    return true
  }
  start(
    source: string,
    graphics = false,
    name = this.mode === 'MDI' ? 'MDI' : (source.match(/^\s*O\d+/im)?.[0].trim() ?? 'Program'),
  ) {
    if (this.running) return false
    if (this.status === 'hold') {
      if (!this.canMove(this.isGraphics, this.runKind === 'home')) return false
      if (this.doorSpindle !== null) {
        this.modal.spindle = this.doorSpindle
        this.restartSpindle = !!this.doorSpindle
        this.modal.coolant = this.pendingCoolant
        this.doorSpindle = null
      }
      this.status = 'run'
      this.notice = ''
      this.changed()
      return true
    }
    if (this.workProbeMounted) return this.inform('Change out the work probe before running a program.')
    if (!this.canMove(graphics)) return false
    if (!graphics && this.mode !== 'MEM' && this.mode !== 'MDI')
      return this.inform('Select MEMORY or MDI to run.')
    try {
      this.runLines = source.split(/\r?\n/)
      return this.begin(
        planProgram(source, this),
        graphics ? 'graphics' : this.mode === 'MDI' ? 'mdi' : 'program',
        name,
      )
    } catch (e) {
      if (e instanceof ProgramError)
        return this.fault('L' + (e.line + 1) + ' · ' + e.message, e.line, e.file ?? name)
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
    block.segments.push({
      kind: 'atc',
      tool: 0,
      from: plan.end,
      to: plan.end,
      seconds: this.stock.twin.exchange,
    })
    plan.seconds += this.stock.twin.exchange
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
    if (
      this.workProbeMounted ||
      this.actualRpm !== 0 ||
      !this.canConfigure ||
      this.viseOpen ||
      !['MDI', 'JOG', 'ZERO'].includes(this.mode)
    )
      return false
    if (this.modal.tool) {
      this.modal.selected = this.modal.tool
      this.modal.tool = this.modal.h = 0
    } else {
      const tool = requested
      if (!Number.isInteger(tool) || !TOOLS[tool - 1] || this.pockets.includes(tool))
        return this.inform('Select an unloaded tool first.')
      const collision = setupCollision(
        this.machine,
        tool,
        this.stock.blank,
        this.stock.blank,
        this.stock.fixture,
        this.stock.twin,
        this.realism.nozzle,
      )
      if (collision) return this.inform(collision)
      this.modal.selected = this.modal.h = this.modal.tool = tool
    }
    this.changed()
    return true
  }
  manualSpindle(direction: Modal['spindle'], rpm = this.modal.rpm || 1000) {
    if (this.active) return this.inform('Press RESET to cancel the cycle.')
    if (direction && this.workProbeMounted) return this.inform('Work probe installed.')
    if (direction && !this.canMove()) return false
    if (direction && !this.modal.tool) return this.inform('Load a tool.')
    if (direction && (!Number.isFinite(rpm) || rpm < 1 || rpm > this.maxRpm))
      return this.inform(`Spindle range 1–${this.maxRpm} rpm.`)
    if (direction) this.modal.rpm = Math.round(rpm)
    this.modal.spindle = direction
    this.changed()
    return true
  }
  toggleCoolant() {
    if (this.modal.coolant && !this.active) {
      this.modal.coolant = false
      this.changed()
      return
    }
    if (!this.canMove() || this.toolChange || this.isGraphics) return
    const issue = serviceIssue(this.utilities, true)
    if (issue) return this.fault(issue)
    this.modal.coolant = !this.modal.coolant
    if (this.active) this.coolantOverride = this.modal.coolant
    this.changed()
  }
  selectAxis(axis: Axis, direction: number) {
    if (this.mode !== 'JOG' || this.active) return this.inform('Select HANDLE JOG.')
    this.axis = axis
    this.handle = 'axis'
    if (!this.canMove(false, false, axis === 'z' && direction >= 0)) return false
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
    if (this.mode !== 'JOG' || this.active || !this.canMove(false, false, this.axis === 'z' && delta > 0))
      return false
    const a = this.axis
    const value = this.machine[a] + delta
    const end = clamp(value, -SMM.travel[a], 0)
    const from = this.machine[a]
    const result = this.travel({ ...this.machine, [a]: end }, true)
    consume(this.utilities, 0, Math.abs(from - this.machine[a]), 0, false, 0)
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
  private toolPoint(to: Point) {
    const p = tip(to, this.modal.tool, this.stock.origin)
    const actual = this.cutter
    if (actual) p.z += TOOLS[this.modal.tool - 1].length - actual.length
    if (this.workProbeMounted) p.z = to.z - this.stock.origin.z - this.stock.twin.sensorLength
    return p
  }
  private travel(to: Point, feed: boolean, onHit?: (at: number) => void) {
    if (feed && this.rpm && !this.probing && this.dynamics.rack[this.modal.tool - 1]?.broken)
      return this.fault('Broken cutter · Replace the edge in Workshop before cutting.', this.line)
    const tool = TOOLS[this.modal.tool - 1]
    const sync = this.segment?.sync
    if (feed && !this.probing && this.rpm && tool && Math.min(this.physical.z, this.toolPoint(to).z) < 0) {
      if (sync && tool.kind !== 'Tap') return this.fault('Fit a tap for G74 or G84.', this.line)
      if (
        sync &&
        this.segment!.to.z < this.segment!.from.z &&
        (tool.hand === 'left') !== (sync.direction === -1)
      )
        return this.fault(
          'Tap hand mismatch · Use a left-hand tap for G74 and a right-hand tap for G84.',
          this.line,
        )
      if (tool.kind === 'Tap' && (!sync || !tool.pitch || Math.abs(tool.pitch - sync.pitch) > 0.001))
        return this.fault('Check tapping cycle and pitch against the fitted tap.', this.line)
    }
    if (
      this.workProbeMounted &&
      !this.probing &&
      (to.z < this.machine.z || to.x !== this.machine.x || to.y !== this.machine.y)
    )
      return this.fault('Retract Z and change out the work probe.')
    this.stock.bend = feed ? Math.min(0.25, this.dynamics.current.deflection) : 0
    this.stock.vibration = feed ? this.chatter : 0
    this.stock.feedPerTooth =
      feed && this.rpm && this.modal.tool ? this.feed / this.rpm / TOOLS[this.modal.tool - 1].flutes : 0
    const result = this.stock.sweep(
      this.physical,
      this.toolPoint(to),
      this.modal.tool,
      feed && !!this.rpm && !this.probing,
      this.probing && feed && !this.workProbeMounted && (this.routine === 'diameter' ? 'diameter' : true),
      this.workProbeMounted,
      this.cutter,
      this.actualRpm || this.rpm * this.modal.spindle,
      this.realism.nozzle,
    )
    if (this.stock.cutting && this.stock.lastCut) this.stock.lastCut.coolant = this.modal.coolant
    if (result) {
      this.collision = result.reason
      this.headHit = result.headHit
      this.machine = { ...this.machine }
      for (const a of AXES) this.machine[a] += (to[a] - this.machine[a]) * result.at
      onHit?.(result.at)
      if (
        this.realism.impacts &&
        !this.probing &&
        !this.workProbeMounted &&
        !this.isGraphics &&
        this.cutter &&
        ['Stock contact without cutting', 'Collision with vise or table'].includes(result.reason)
      ) {
        const point = this.physical,
          tool = this.modal.tool,
          edge = this.cutter
        const lost = Math.min(Math.max(0, edge.length - projection(edge)) * 0.35, edge.diameter * 0.46)
        const volume = result.reason.startsWith('Stock') ? dent(this.stock, point, edge.diameter, 0.18) : 0
        this.dynamics.rack[tool - 1].broken += lost
        this.realism.lastImpact = { point, tool, lost, volume, reason: result.reason }
      }
      if (!this.running || !['program', 'mdi'].includes(this.runKind)) this.recording = undefined
      this.capture(feed, result.reason)
      return this.fault(
        result.reason + (feed ? ' · Check tool and spindle' : ' · Check rapid move'),
        this.block?.line ?? null,
      )
    }
    this.machine = { ...to }
    this.capture(feed)
    if (this.probing && feed && this.workProbeMounted && surfaceHit(to, this.expectedZ)) this.triggerZ = to.z
    else if (this.probing && feed && this.routine === 'diameter' && Math.abs(this.stylusSide) > 1e-8) {
      const dy = to.y - TABLE_CENTER.y - this.stock.twin.setterY
      this.contacts[dy > 0 ? 1 : 0] = to.y - this.stylusSide
    } else if (this.probing && feed && this.stylusTravel > 1e-8 && this.triggerZ === undefined)
      this.triggerZ = to.z + this.stylusTravel
    return true
  }
  private runLines: string[] = []
  private capture(feed: boolean, fault?: string) {
    if (!this.running || !['mdi', 'program'].includes(this.runKind)) return
    this.recording?.record(this.stock, {
      pos: this.physical,
      time: this.elapsed,
      tool: this.modal.tool,
      line: this.line,
      cut: feed && !!this.rpm,
      pitch: this.stock.feedPerTooth,
      shape: this.cutter,
      witness: fault && /stock/i.test(fault) ? this.stock.witness?.at : undefined,
      source: fault
        ? this.block?.file
          ? this.block.file + ' · L' + (this.line + 1)
          : this.runLines[this.line]
        : undefined,
      fault,
    })
  }
  private enterBlock() {
    const b = this.block!
    if (b.probe?.begin && !this.isGraphics) {
      this.routine = b.probe.routine
      this.probeOptions = { ...b.probe.options, x: b.probe.options.x ?? 0, y: b.probe.options.y ?? 0 }
      this.touches = b.probe.touches
      this.expectedZ = b.probe.expected
      this.triggerZ = undefined
      this.contacts = []
    }
    if (!this.isGraphics) {
      if (b.write && (!b.frame || b.write.id >= 10000)) {
        if (b.write.value === undefined) delete this.variables[b.write.id]
        else this.variables[b.write.id] = b.write.value
      }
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
    if (this.probing && this.workProbeMounted && b.segments[0]?.kind === 'dwell') {
      const touch = this.touches[this.contacts.length]
      if (touch && Math.abs(this.machine[touch.axis] - touch.center) < 1e-5)
        this.contacts.push(this.machine[touch.axis])
    }
    this.blockStarted = true
  }
  get probing() {
    return this.active && (this.runKind === 'probe' || !!this.block?.probe)
  }
  get stylusTravel() {
    const tool = this.cutter
    if (
      !tool ||
      Math.abs(this.machine.x - TABLE_CENTER.x - this.stock.twin.setterX) > 1e-6 ||
      Math.abs(this.machine.y - TABLE_CENTER.y - this.stock.twin.setterY) > 1e-6
    )
      return 0
    return clamp(TABLE_CENTER.z + this.stock.twin.setterZ + tool.length - this.machine.z, 0, PROBE.deflection)
  }
  // Signed travel in table Y. A side touch records the initial trigger
  // position, before the same simulated stopping overrun used in Z.
  get stylusSide() {
    if (this.routine !== 'diameter' || !this.cutter || this.workProbeMounted) return 0
    const { setterX, setterY, setterZ } = this.stock.twin
    const dz = this.machine.z - TABLE_CENTER.z - this.cutter.length - setterZ
    if (Math.abs(this.machine.x - TABLE_CENTER.x - setterX) > 1e-6 || dz >= 0 || dz < -PROBE.discThickness)
      return 0
    const dy = this.machine.y - TABLE_CENTER.y - setterY
    return -Math.sign(dy) * clamp(PROBE.radius + this.cutter.diameter / 2 - Math.abs(dy), 0, PROBE.deflection)
  }
  private probeOptions: ProbeOptions & { x: number; y: number } = { x: 0, y: 0 }
  probeLog: {
    cycle: Routine
    summary: string
    contacts: number[]
    setup: number
    input: ProbeOptions & { x: number; y: number }
  }[] = []
  applyTwin(values: Twin) {
    if (!this.canConfigure || this.workProbeMounted || this.viseOpen || this.modal.coolant || this.auger)
      throw Error('Stop motion and outputs and clamp the vise before applying a profile.')
    const twin = checkedProfile(values)
    const overlap = placementError(this.stock.fixture, this.stock.blank, twin)
    if (overlap) throw Error(overlap)
    if (this.machine.z + SMM.maxNose - (this.cutter?.length ?? 0) < this.stock.top + 5)
      throw Error('Retract the cutter above the work before adjusting calibration.')
    if (this.status === 'complete') this.reset()
    this.stock.twin = twin
    this.probeHeight = tableProbe(twin).height
    this.recording = undefined
    this.configuration++
    this.changed()
  }
  private triggerZ: number | undefined
  probeResult = ''
  routine: Routine = 'length'
  probeHeight: number = PROBE.height
  private touches: Touch[] = []
  get workCycle() {
    return usesSensor(this.routine)
  }
  private expectedZ = 0
  private contacts: number[] = []
  workProbeMounted = false
  get probeTravel() {
    if (!this.workProbeMounted || !this.probing || this.segment?.kind !== 'dwell') return { x: 0, y: 0, z: 0 }
    const t = this.touches[this.contacts.length - 1]
    return t
      ? { x: t.axis === 'x' ? t.sign * 0.15 : 0, y: t.axis === 'y' ? t.sign * 0.15 : 0, z: 0 }
      : { x: 0, y: 0, z: 0.15 }
  }
  get probeTriggered() {
    return (
      this.probing &&
      (this.stylusTravel > 1e-8 || Math.abs(this.stylusSide) > 1e-8 || this.segment?.kind === 'dwell')
    )
  }
  measureTool(mode: Routine = 'length', x = 0, y = 0, options: ProbeOptions = {}) {
    if (!this.canConfigure || !this.canMove() || this.viseOpen || !this.modal.tool || this.workProbeMounted)
      return false
    try {
      const path = probePath(mode, this.modal.tool, this.stock, this.unitScale, x, y, this.cutter, options)
      const plan = planProgram(path.code, { ...this, modal: { ...this.modal, spindle: 0, coolant: false } })
      this.routine = mode
      this.probeOptions = { ...options, x, y }
      this.stopOutputs()
      this.touches = path.touches
      this.expectedZ = path.expected
      this.triggerZ = undefined
      this.contacts = []
      this.probeResult = ''
      return this.begin(plan, 'probe')
    } catch (e) {
      return this.inform(e instanceof Error ? e.message : String(e))
    }
  }
  // Keep all VPS contacts private until the complete generated cycle returns.
  // RESET, E-stop and alarm use clearRun(), discarding partial results.
  private pendingMeasurements: {
    id: number
    routine: Routine
    options: ProbeOptions & { x: number; y: number }
    contacts: number[]
    touches: Touch[]
    z?: number
  }[] = []
  private finishMeasurements() {
    const offsets = this.offsets,
      variables = this.variables,
      height = this.probeHeight,
      twin = this.stock.twin
    const log = this.probeLog,
      previous = this.probeResult
    this.offsets = structuredClone(offsets)
    this.variables = { ...variables }
    this.probeLog = log.slice()
    for (const step of this.pendingMeasurements) {
      this.routine = step.routine
      this.probeOptions = step.options
      this.touches = step.touches
      this.contacts = step.contacts
      this.triggerZ = step.z
      if (!this.commitProbe(step.id)) {
        this.offsets = offsets
        this.variables = variables
        this.probeHeight = height
        this.stock.twin = twin
        this.probeLog = log
        this.probeResult = previous
        return false
      }
      this.logMeasurement()
    }
    this.pendingMeasurements.length = 0
    return true
  }
  private logMeasurement() {
    this.probeLog.unshift({
      cycle: this.routine,
      summary: this.probeResult,
      contacts: this.contacts.length ? [...this.contacts] : [this.triggerZ!],
      setup: this.stock.generation,
      input: { ...this.probeOptions },
    })
    this.probeLog.length = Math.min(24, this.probeLog.length)
  }
  private commitProbe(id = this.modal.tool) {
    const offset = this.offsets.tools[id - 1]
    const wcs = this.probeOptions.wcs ?? 54,
      target = wcs ? this.offsets.work[workIndex(wcs)] : undefined,
      label = wcs ? workLabel(wcs) : 'Measured'
    const prefix = 'T' + id + ' measured · '
    const format = (v: number) => this.readout(v) + ' ' + this.unit
    const rounded = (v: number) => Number(v.toFixed(6))
    if (!this.workCycle && this.dynamics.rack[id - 1]?.broken && this.routine !== 'check')
      return this.fault('OTS detects broken tool · Replace the cutter before updating registers.')
    if (this.routine === 'diameter') {
      const d = rounded(this.contacts[1] - this.contacts[0] - PROBE.radius * 2)
      if (!(d > 0)) return this.fault('OTS missing side contact')
      offset.diameter = d
      offset.diaWear = 0
      this.probeResult = prefix + 'Diameter ' + format(d)
      return true
    }
    if (this.touches.length) {
      if (this.contacts.length !== this.touches.length) return this.fault('Missing work probe contact')
      if (this.routine === 'sensorDisc') {
        const [x, front, back] = this.contacts
        const ball = rounded(back - front - PROBE.radius * 2 - 0.00002)
        if (
          !Number.isFinite(ball) ||
          ball < 4 ||
          ball > 8 ||
          Math.abs(TABLE_CENTER.x + this.stock.twin.setterX - x - PROBE.radius - ball / 2) > 0.05
        )
          return this.fault('Inconsistent spindle probe contacts on OTS.')
        this.stock.twin = { ...this.stock.twin, ball }
        this.probeResult = 'Spindle probe checked on OTS · ruby diameter ' + format(ball)
        return true
      }
      if (this.routine === 'cornerAngle') {
        // Each measured line is tangent to the ruby. Correct its intercept
        // by the normal radius, then intersect Y = aX+b and X = cY+d.
        const line = (i: number) => {
          const p = this.touches[i],
            q = this.touches[i + 1]
          const slope = (this.contacts[i + 1] - this.contacts[i]) / (q.across - p.across)
          return [
            slope,
            this.contacts[i] -
              slope * p.across +
              ((p.sign * this.stock.twin.ball) / 2) * Math.hypot(1, slope),
          ]
        }
        const [a, b] = line(0),
          [c, d] = line(2)
        const h = (Math.atan(a) * 180) / Math.PI,
          v = 90 - (Math.atan(c) * 180) / Math.PI
        if (!Number.isFinite(h + v) || Math.abs(h) > 10 || Math.abs(v - 90) > 10)
          return this.fault('Corner faces exceed the angle measurement range of ±10°.')
        const x = (c * b + d) / (1 - a * c),
          y = a * x + b
        if (target) Object.assign(target, { x: rounded(x), y: rounded(y) })
        this.variables[10189] = rounded(h)
        this.variables[10192] = rounded(v)
        this.probeResult =
          label +
          ' · X ' +
          format(x) +
          ' Y ' +
          format(y) +
          ' · #10189 ' +
          fmt(h, 4) +
          '° · #10192 ' +
          fmt(v, 4) +
          '°'
        return true
      }
      if (this.routine === 'align') {
        const span = this.touches[1].across - this.touches[0].across
        const angle = Math.atan2(this.contacts[1] - this.contacts[0], span)
        const degrees = (angle * 180) / Math.PI
        if (Math.abs(degrees) > 10)
          return this.fault('Front edge exceeds the simulator alignment range of ±10°.')
        const x = (this.touches[0].across + this.touches[1].across) / 2
        const y = (this.contacts[0] + this.contacts[1]) / 2 + this.stock.twin.ball / (2 * Math.cos(angle))
        if (target && this.probeOptions.align) {
          target.x = rounded(x)
          target.y = rounded(y)
          ;(this.offsets.angles ??= Array(WORK_COUNT).fill(0))[workIndex(wcs)] = rounded(degrees)
        }
        this.probeResult =
          (target && this.probeOptions.align ? label + ' aligned' : 'Front edge') +
          ' · ' +
          fmt(degrees, 3) +
          '° · X ' +
          format(x) +
          ' Y ' +
          format(y)
        return true
      }
      const result: Partial<Point> = {}
      const spans: number[] = []
      for (const axis of ['x', 'y'] as const) {
        const points = this.touches
          .flatMap((touch, i) =>
            touch.axis === axis ? [this.contacts[i] + (touch.sign * this.stock.twin.ball) / 2] : [],
          )
          .slice(-2)
        if (!points.length) continue
        result[axis] = rounded((points[0] + points.at(-1)!) / 2)
        if (points.length === 2) spans.push(Math.abs(points[1] - points[0]))
      }
      const round = this.routine === 'bore' || this.routine === 'boss' || this.routine === 'sensorDiameter'
      if (round && spans.length && Math.abs(spans[0] - spans[1]) > 0.6)
        return this.fault('Opposing spans differ. Check feature center and shape.')
      if (this.probeOptions.corner) {
        const corner = this.probeOptions.corner
        for (const axis of ['x', 'y'] as const) {
          const ends = this.touches.flatMap((t, i) =>
            t.axis === axis ? [this.contacts[i] + (t.sign * this.stock.twin.ball) / 2] : [],
          )
          if (ends.length) {
            const high = axis === 'x' ? [2, 3].includes(corner) : [1, 2].includes(corner)
            result[axis] = high ? Math.max(...ends) : Math.min(...ends)
          }
        }
      }
      if (this.routine === 'sensorDiameter') {
        const standard = this.probeOptions.standardDiameter
        if (!standard || !Number.isFinite(standard))
          return this.fault('Enter the known calibration bore diameter.')
        const span = (spans[0] + spans[1]) / 2 - this.stock.twin.ball
        const ball = rounded(standard - span)
        if (ball < 4 || ball > 8)
          return this.fault('Calibration diameter does not match this bore and stylus.')
        this.stock.twin = { ...this.stock.twin, ball }
        this.probeResult = 'Spindle probe calibrated · ruby diameter ' + format(ball)
        return true
      }
      for (const axis of ['x', 'y', 'z'] as const)
        if (result[axis] !== undefined) result[axis]! += this.probeOptions.shift?.[axis] ?? 0
      if (this.probeOptions.topFirst) {
        if (this.triggerZ === undefined) return this.fault('Missing Z surface contact.')
        result.z = rounded(this.triggerZ - this.stock.twin.sensorLength)
      }
      if (target) Object.assign(target, result)
      this.probeResult =
        label +
        ' ' +
        Object.entries(result)
          .map(([axis, v]) => axis.toUpperCase() + ' ' + format(v))
          .join(' · ') +
        (round
          ? ' · Ø ' + format((spans[0] + spans[1]) / 2)
          : spans.length
            ? ' · Span ' + spans.map(format).join(' × ')
            : '')
      return true
    }
    if (this.triggerZ === undefined) return this.fault('Probe did not trigger')
    const length = rounded(this.triggerZ - TABLE_CENTER.z - this.probeHeight)
    if (this.routine === 'sensorLength') {
      this.offsets.tools[30].length = rounded(this.triggerZ - TABLE_CENTER.z - this.probeHeight)
      this.offsets.tools[30].wear = 0
      this.probeResult = 'Spindle probe calibrated · length ' + format(this.offsets.tools[30].length)
    } else if (this.routine === 'surface') {
      const z = rounded(this.triggerZ - this.stock.twin.sensorLength)
      if (target) target.z = z + (this.probeOptions.shift?.z ?? 0)
      this.probeResult = label + ' Z · ' + format(z)
    } else if (this.routine === 'calibrate') {
      this.probeHeight = rounded(
        this.triggerZ - TABLE_CENTER.z - (this.probeOptions.knownLength || TOOLS[id - 1].length),
      )
      this.probeResult = 'OTS height · ' + format(this.probeHeight)
    } else if (this.routine === 'check') {
      if (this.dynamics.rack[id - 1].broken)
        return this.fault('OTS detects broken tool · length loss ' + format(offset.length - length))
      if (Math.abs(length - offset.length - offset.wear) > (this.probeOptions.tolerance ?? 0.1))
        return this.fault(
          this.probeOptions.tolerance === undefined
            ? 'Tool length outside 0.1 mm tolerance'
            : 'Tool length outside ' + format(this.probeOptions.tolerance) + ' tolerance',
        )
      this.probeResult = prefix + 'Length within tolerance'
    } else {
      offset.length = length
      offset.wear = 0
      this.probeResult = prefix + 'Length ' + format(length)
    }
    return true
  }
  private finishBlock() {
    const stop = this.block!.stop
    const b = this.block!,
      arc = b.arc,
      t = this.cutter
    if (
      arc &&
      !this.isGraphics &&
      t?.threadMill &&
      t.kind === 'End Mill' &&
      b.modal.plane === 17 &&
      this.actualRpm &&
      Math.abs(arc.sweep) >= Math.PI * 2 - 1e-6
    ) {
      const entry = b.segments.find((seg) => seg.kind === 'feed')
      const end = this.physical
      if (entry) {
        const start = this.toolPoint(entry.from)
        const pitch = ((end.z - start.z) * 2 * Math.PI) / arc.sweep
        const x = arc.center.x - this.stock.origin.x,
          y = arc.center.y - this.stock.origin.y
        const r = arc.radius + t.diameter / 2
        const upper = Math.min(0, Math.max(start.z, end.z)),
          lower = Math.max(-this.stock.height, Math.min(start.z, end.z))
        if (
          upper > lower &&
          Math.abs(pitch) >= 0.1 &&
          Math.abs(pitch) <= Math.min(6, r) &&
          Math.abs(x) + r <= this.stock.halfX &&
          Math.abs(y) + r <= this.stock.halfY &&
          this.stock.threads.length < 256
        ) {
          this.stock.threads.push({ x, y, r, pitch, start: upper, end: lower })
        }
      }
    }
    if (this.block?.probe?.finish && !this.isGraphics) {
      this.pendingMeasurements.push({
        id: this.modal.tool,
        routine: this.routine,
        options: this.probeOptions,
        contacts: this.contacts,
        touches: this.touches,
        z: this.triggerZ,
      })
    }
    if (stop === 'end' && this.pendingMeasurements.length && !this.finishMeasurements()) return
    if (!this.isGraphics && this.block!.m === 30 && this.settings[83] === 'ON') this.resetOverrides()
    this.blockStarted = false
    this.segmentIndex = 0
    this.fraction = 0
    this.stock.cutting = false
    if (stop === 'end' || this.blockIndex + 1 === this.plan!.blocks.length) {
      if (this.runKind === 'probe') {
        if (!this.commitProbe()) return
        this.logMeasurement()
      }
      if (this.runKind === 'home') this.homed = this.returnHomed
      if (this.runKind === 'program' || (this.runKind === 'mdi' && stop === 'end')) {
        this.stopOutputs()
        this.modal.cycle = undefined
        this.lastTime = this.elapsed
        if (this.runKind === 'program' && stop === 'end') this.parts++
      }
      if (this.runKind === 'mdi' || this.runKind === 'program') {
        const report = this.dynamics.report
        if (report)
          report.samples.push(inspect(this.stock, (this.stock.cols - 1) / 2, (this.stock.rows - 1) / 2))
        this.dynamics.finish('Complete')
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
    if (this.probing && !this.isGraphics && this.realism.signalFault) {
      this.fault(this.realism.signalFault, this.line)
      return dt
    }
    if (!this.isGraphics && this.block?.modal.cycle && [74, 84].includes(this.block.modal.cycle.code)) {
      this.modal.spindle = segment.sync?.direction ?? 0
      this.actualRpm = (segment.sync?.rpm ?? 0) * this.modal.spindle
    }
    if (this.restartSpindle && !this.isGraphics) {
      const remaining = Math.abs(this.rpm * this.modal.spindle - this.actualRpm) / this.stock.twin.spin
      if (remaining > 1e-8 && segment.kind !== 'spindle') {
        const delay = Math.min(dt, remaining)
        this.elapsed += delay
        this.rotateSpindle(delay)
        consume(this.utilities, delay, 0, Math.abs(this.actualRpm), this.modal.coolant, 0)
        if (this.runKind === 'program' || this.runKind === 'mdi')
          this.dynamics.step({
            kind: 'spindle',
            tool: this.modal.tool,
            line: this.line,
            file: this.block?.file,
            seconds: delay,
            distance: 0,
            removed: 0,
            chip: 0,
            rpm: Math.abs(this.actualRpm),
            axial: false,
            coolant: this.modal.coolant,
            complete: delay === remaining,
          })
        return delay
      }
      this.restartSpindle = false
    }
    const rate = segment.sync
      ? 1
      : segment.kind === 'rapid'
        ? this.rapidOverride / 100
        : segment.kind === 'feed'
          ? Math.min(
              this.block!.modal.feedPerRev === undefined
                ? this.feedOverride / 100
                : ((this.adjustedRpm(this.block!.modal.rpm) / this.block!.modal.rpm) * this.feedOverride) /
                    100,
              SMM.maxFeed / this.block!.modal.feed,
            )
          : 1
    if (segment.kind === 'atc' && this.fraction === 0 && !this.isGraphics) {
      // The exchange arm sweeps a 530 mm circle at its lowest lift. Bound
      // both suspended tools throughout the swing before releasing either.
      const length = (id: number) =>
        id === WORK_SENSOR.slot && (this.workProbeMounted || (this.probing && this.workCycle))
          ? this.stock.twin.sensorLength
          : (TOOLS[id - 1]?.length ?? 0)
      const longest = Math.max(length(this.modal.tool), length(segment.tool))
      const low = SMM.maxNose + this.machine.z - (SMM.layout.armRest - SMM.layout.armSwing) - longest
      if (this.dynamics.report?.state === 'Running')
        keepMargin(
          this.dynamics.report.margins,
          'Tool change',
          low -
            Math.max(
              this.stock.top,
              VISE.jawTop,
              this.stock.twin.setterZ,
              this.stock.fixture?.cad.height ?? 0,
            ),
          this.line,
          segment.tool,
          this.block?.file,
        )
      if (
        low <=
          Math.max(
            this.stock.top,
            VISE.jawTop,
            this.stock.twin.setterZ,
            this.stock.fixture?.cad.height ?? 0,
          ) ||
        this.machine.z < -1e-6
      ) {
        this.fault('Tool changer clearance · Check Z return and tool projection', this.line)
        return 0
      }
    }
    const ramp = segment.kind === 'spindle' && segment.orient === undefined && !this.isGraphics
    const remaining = ramp
      ? Math.abs(this.actualRpm - this.rpm * this.modal.spindle) / this.stock.twin.spin
      : 0
    const duration = ramp ? remaining / Math.max(1e-12, 1 - this.fraction) : segment.seconds / rate
    if (!this.isGraphics && this.fraction === 0 && (segment.orient !== undefined || segment.kind === 'atc'))
      this.orientStart = this.spindleAngle
    const track = this.runKind === 'program' || this.runKind === 'mdi'
    const removed = this.stock.removed
    const before = this.machine
    const prevFraction = this.fraction
    const account = (used: number, done: boolean) => {
      if (this.isGraphics) return
      consume(
        this.utilities,
        used,
        distance(before, this.machine),
        this.rpm,
        this.modal.coolant,
        this.stock.removed - removed,
      )
      if (!track) return
      if (this.dynamics.report && (segment.kind === 'rapid' || segment.kind === 'feed'))
        recordMargins(
          this.dynamics.report.margins,
          this.stock,
          before,
          this.machine,
          this.cutter,
          this.modal.tool,
          this.line,
          segment.kind === 'rapid',
          this.block?.file,
        )
      return this.dynamics.step({
        kind: segment.kind,
        tool: segment.tool,
        line: this.line,
        file: this.block?.file,
        seconds: used,
        distance: distance(before, this.machine),
        removed: this.stock.removed - removed,
        chip: this.stock.feedPerTooth,
        rpm: this.rpm,
        axial: before.x === this.machine.x && before.y === this.machine.y,
        coolant: this.modal.coolant,
        complete: done,
      })
    }
    // Split large ticks at the failed switch so a fast-forward cannot
    // skip an alarm or commit the pocket transaction before recovery.
    const trip =
      segment.kind === 'atc' && !this.isGraphics
        ? this.changerFault === 'pocket'
          ? 0.13
          : this.changerFault === 'clamp'
            ? 0.775
            : this.changerFault === 'home'
              ? 0.85
              : 1
        : 1
    const used = Math.min(
      dt,
      Math.max(0, trip - this.fraction) * duration,
      track && segment.kind === 'feed' ? this.dynamics.stepLimit : Infinity,
    )
    this.elapsed += used
    this.fraction = duration <= 1e-12 ? 1 : Math.min(1, this.fraction + used / duration)
    this.nominalElapsed += (this.fraction - prevFraction) * segment.seconds
    if (!this.isGraphics) {
      this.indexDrum(used, segment.kind === 'atc' ? this.fraction : 0)
      if (segment.kind === 'atc' || segment.orient !== undefined) {
        this.actualRpm = 0
        const beforeAngle = this.spindleAngle
        this.spindleAngle = orient(
          this.orientStart,
          segment.orient ?? 0,
          this.fraction / (segment.kind === 'atc' ? 0.23 : 1),
        )
        this.spindleTravel += wrapAngle(this.spindleAngle - beforeAngle + 180) - 180
      } else this.rotateSpindle(used)
    }
    if (trip < 1 && this.fraction >= trip - 1e-9) {
      this.fault(
        this.changerFault === 'pocket'
          ? '626 TOOL-POCKET SLIDE ERROR'
          : this.changerFault === 'clamp'
            ? '134 TOOL CLAMP FAULT'
            : '2066 TOOL CHANGER HOME POSITION FAULT',
        this.line,
      )
      return used
    }
    const done = this.fraction >= 1 - 1e-9
    if (segment.kind === 'feed' || segment.kind === 'rapid') {
      const pos = { ...segment.to }
      const progress = segment.profile ? rapidMotion(segment, this.fraction).progress : this.fraction
      if (!done) for (const a of AXES) pos[a] = segment.from[a] + (segment.to[a] - segment.from[a]) * progress
      if (this.isGraphics) this.graphicsPos = pos
      else if (
        !this.travel(pos, segment.kind === 'feed', (at) => {
          let portion = at
          if (segment.profile) {
            const start = rapidMotion(segment, prevFraction).progress
            const target = start + (progress - start) * at
            let low = 0,
              high = 1
            for (let i = 0; i < 32; i++) {
              const mid = (high + low) / 2
              if (rapidMotion(segment, prevFraction + (this.fraction - prevFraction) * mid).progress < target)
                low = mid
              else high = mid
            }
            portion = low
          }
          this.elapsed -= used * (1 - portion)
          account(used * portion, true)
        })
      )
        return 0
    }
    const failure = account(used, done)
    if (track && !this.isGraphics) {
      const axial = before.x === this.machine.x && before.y === this.machine.y
      this.gripLoad = this.viseResponse(
        segment.kind === 'feed' ? this.dynamics.current.force * (axial ? 0.06 / 0.65 : 1) : 0,
      )
      if (!failure && this.gripLoad.slip) {
        this.fault('Simulated stock slip · Check jaw preload and reseat the stock.', this.line)
        return 0
      }
    }
    if (failure) {
      this.fault(failure, this.line)
      return 0
    }
    if (done) {
      if (!this.isGraphics && segment.kind === 'atc') {
        // Commit both ends together. Preview, hold and an interrupted
        // transfer must not duplicate, lose, or silently exchange a tool.
        this.pockets[this.activePocket - 1] = this.modal.tool
        this.modal.tool = this.block!.modal.tool
        this.workProbeMounted = this.probing && this.workCycle && this.modal.tool === WORK_SENSOR.slot
        this.modal.h = this.block!.modal.h
        this.capture(false)
      }
      if (segment.sync && !this.isGraphics) {
        this.modal.spindle = 0
        this.actualRpm = 0
      }
      this.segmentIndex++
      this.fraction = 0
    }
    return used
  }
  // Advance the simulation clock. The caller supplies real time, excluding hidden tabs.
  tick(seconds: number) {
    let dirty = false
    let idleTime = seconds * this.speed
    if (!this.airReady) this.realism.air = false
    if (this.realism.airTime > 0) {
      this.realism.airTime = Math.max(0, this.realism.airTime - seconds)
      dirty = true
    }
    if (!this.isGraphics)
      this.realism.advance(
        seconds * (this.running ? this.speed : 1),
        this.actualRpm,
        this.running ? this.dynamics.current.load : 0,
        this.modal.coolant,
        this.running && this.stock.cutting,
      )
    if (this.powered && !this.running && !this.isGraphics && (this.rpm || this.modal.coolant)) {
      consume(this.utilities, seconds, 0, this.rpm, this.modal.coolant, 0)
      const issue = serviceIssue(this.utilities, this.modal.coolant)
      if (issue) this.fault(issue)
    }
    if (this.notice && Date.now() > this.noticeUntil) {
      this.notice = ''
      dirty = true
    }
    if (this.door !== Number(this.doorOpen)) {
      this.door = clamp(this.door + (this.doorOpen ? 1 : -1) * seconds * 1.65, 0, 1)
      dirty = true
    }
    for (const side of WINDOW_SIDES) {
      const win = this.windows[side]
      if (win.lift === Number(win.open)) continue
      win.lift = clamp(win.lift + (win.open ? 1 : -1) * seconds * 1.2, 0, 1)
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
        if (!this.isGraphics) {
          const issue = serviceIssue(this.utilities, this.modal.coolant)
          if (issue) {
            this.fault(issue, this.line)
            break
          }
        }
        if (this.segment) dt -= this.advance(this.segment, dt)
        if (this.running && !this.segment) this.finishBlock()
      }
      idleTime = this.running ? 0 : Math.max(0, dt)
      dirty = true
    }
    if (idleTime > 0 && !this.isGraphics && (this.actualRpm || this.rpm)) {
      this.rotateSpindle(idleTime)
      dirty = true
    }
    if (dirty && (!this.running || performance.now() - this.lastTickUpdate > 45)) {
      this.lastTickUpdate = performance.now()
      this.changed()
    }
  }
}
