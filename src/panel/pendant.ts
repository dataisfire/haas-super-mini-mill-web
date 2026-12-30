import { workIndex, workLabel, workId } from '../cnc/machine'
import { vpsFor } from '../cnc/vps'
import { SETTINGS, type SettingId } from '../cnc/settings'
import { Controller } from '../cnc/controller'
import { register } from '../cnc/macros'
import { AXES, TOOL_COUNT, clamp, toolLength, type Axis, type ToolOffset } from '../cnc/machine'
import { MAX_CHARS, planProgram, type Plan } from '../cnc/planner'
import type { NCProgram } from '../cnc/programs'
import type { Dialog, Display, Mode, View } from '../cnc/types'
import { modes, shifted } from './keys'

const storageKey = 'sminimill-programs-v1'
export const macroNumber = (i: number) => (i < 33 ? i + 1 : i + 9967)
export const macroCount = 1033
export const alarmTabs = ['Active Alarm', 'Messages', 'Alarm History', 'Key History']
export const currentTabs = ['Active Codes', 'Tool Table', 'Timers', 'Macro Vars']
export const offsetFields = ['length', 'wear', 'diameter', 'diaWear'] as const
const displayMap: Record<string, Display> = {
  PROGRAM: 'program',
  POSITION: 'position',
  OFFSET: 'offset',
  'CURRENT COMMANDS': 'current',
  ALARMS: 'alarms',
  DIAGNOSTIC: 'diagnostic',
  SETTING: 'setting',
  GRAPHICS: 'graphics',
}
function readFiles(): NCProgram[] {
  if (typeof window === 'undefined') return []
  try {
    const value = JSON.parse(localStorage.getItem(storageKey) || '[]')
    if (Array.isArray(value))
      return value.filter(
        (item) =>
          typeof item?.name === 'string' && typeof item?.text === 'string' && item.text.length <= MAX_CHARS,
      )
  } catch {
    /* local storage may be unavailable in private browsing */
  }
  return []
}
export class Pendant extends Controller {
  recoveryPage = false
  manualRecovery = false
  library: NCProgram[]
  index = 0
  listIndex = 0
  mdi = ''
  input = ''
  shift = false
  alarmIndex = 0
  alarmTab = 0
  keyIndex = 0
  keyHistory: string[] = []
  memo = ''
  macroIndex = 0
  clearMacro = false
  cursor = 0
  offsetTab: 'tool' | 'work' = 'tool'
  row = 0
  column = 0
  posTab = 0
  currentTab = 0
  settingIndex = 0
  dialog: Dialog = null
  returnDialog: Dialog = null
  view: View = 'machine'
  vpsOpen = false
  viewId = 0
  showPath = false
  sound = false
  hidePanel = false
  showControls = true
  tempFile: NCProgram | null = null
  private follow = false
  private back: Display = 'position'
  private undoStack: { text: string; cursor: number }[] = []
  private cache: { key: string; text: string; plan: Plan | null } | null = null

  switchMachine?: (machine: Pendant) => void
  constructor(
    public readonly samples: NCProgram[],
    public readonly practice?: number,
  ) {
    super()
    this.library = [...samples.map((p) => ({ ...p })), ...(practice === undefined ? readFiles() : [])]
  }
  get current() {
    return this.library[this.index]
  }
  get source() {
    return this.mode === 'MDI' ? this.mdi : this.current.text
  }
  get fileName() {
    return this.mode === 'MDI' ? 'MDI' : this.current.name
  }
  get lines() {
    return this.source.split('\n')
  }
  get preview() {
    if (this.plan && (this.active || this.status === 'complete')) return this.plan
    if (this.jogDir) return this.cache?.plan ?? null
    const text = this.source
    const key = JSON.stringify([
      this.machine,
      this.modal,
      this.offsets,
      this.blockDelete,
      this.maxRpm,
      this.pockets,
      this.settings,
      this.variables,
      this.stock.twin,
      /(?:M0*98|G0*65)/i.test(text) ? this.library : null,
    ])
    if (!this.cache || this.cache.key !== key || this.cache.text !== text) {
      let plan: Plan | null = null
      try {
        plan = planProgram(text, this)
      } catch {
        /* Report errors on check/start. */
      }
      this.cache = { key, text, plan }
    }
    return this.cache.plan
  }
  private persist() {
    if (this.practice !== undefined) return
    if (typeof window === 'undefined') return
    try {
      localStorage.setItem(storageKey, JSON.stringify(this.library.slice(this.samples.length)))
    } catch {
      this.inform('Browser storage unavailable. Changes last for this session only.')
    }
  }
  setView(view: View) {
    this.follow = false
    if (view !== 'tool') this.realism.lens = 'normal'
    if (view === 'machine' || view === 'changer') this.realism.air = false
    this.view = view
    this.viewId++
    this.changed()
  }
  override tick(dt: number) {
    super.tick(dt)
    if (!this.active) this.follow = false
    if (this.follow && this.autoCamera && this.running && this.speed <= 10) {
      const next = this.segment?.kind === 'atc' ? 'changer' : this.physical.z > 137 ? 'inside' : 'tool'
      if (next !== this.view) {
        this.view = next
        this.viewId++
        this.changed()
      }
    }
  }
  workshopTab?: string
  open(dialog: Dialog, tab?: string) {
    this.workshopTab = dialog === 'workshop' ? tab : undefined
    this.cancelJog()
    if (dialog && dialog !== 'screen' && dialog !== 'keypad' && this.running) this.hold()
    this.dialog = dialog
    this.changed()
  }
  close() {
    this.cancelJog()
    this.tempFile = null
    this.dialog = this.returnDialog
    this.returnDialog = null
    this.changed()
  }
  cancelJog() {
    if (!this.jogLock && !this.jogDir) return
    this.jogLock = false
    this.releaseAxis()
  }
  get locked() {
    if (this.active) return !this.inform('Finish the cycle or press RESET first.')
    return false
  }
  setMode(mode: Mode) {
    if (this.locked) return
    if (this.status === 'complete') this.reset()
    this.jogDir = 0
    this.jogLock = false
    this.handle = 'axis'
    this.mode = mode
    this.cursor = mode === 'MDI' ? Math.max(0, this.lines.length - 1) : 0
    this.input = ''
    this.undoStack = []
    this.back = this.display
    this.display = mode === 'LIST' ? 'list' : mode === 'ZERO' || mode === 'JOG' ? 'position' : 'program'
    if (mode === 'LIST') this.listIndex = this.index
    this.changed()
  }
  select(index: number) {
    if (this.locked || !this.library[index]) return
    this.index = this.listIndex = index
    this.setMode('MEM')
    this.close()
  }
  saveEdited(text: string) {
    this.current.text = text
    this.persist()
  }
  addFile(file: NCProgram) {
    if (this.locked) return
    let name = file.name.trim() || 'O00001.nc'
    if (!/\.(nc|tap|gcode|txt|cnc|ngc)$/i.test(name)) name += '.nc'
    const unique = name
    for (let i = 2; this.library.some((p) => p.name === name); i++)
      name = unique.replace(/\.[^.]+$/, ' (' + i + ')$&')
    this.library.push({ name, text: file.text })
    this.persist()
    this.select(this.library.length - 1)
  }
  erase() {
    if (this.locked) return
    if (this.mode === 'MDI') {
      this.mdi = ''
      this.cursor = 0
      this.input = ''
      this.close()
      return
    }
    if (this.listIndex < this.samples.length) return this.inform('Sample files are protected.')
    this.library.splice(this.listIndex, 1)
    this.persist()
    this.select(this.index === this.listIndex ? 0 : this.index > this.listIndex ? this.index - 1 : this.index)
  }
  show(display: Display) {
    this.cancelJog()
    this.clearMacro = false
    this.input = ''
    if (display === 'graphics' && this.active && !this.isGraphics)
      return this.inform('Stop the cycle before selecting Graphics.')
    if (this.display === display) {
      if (display === 'offset') this.switchOffset(this.offsetTab === 'work' ? 'tool' : 'work')
      if (display === 'position') this.posTab = (this.posTab + 1) % 5
      if (display === 'current') this.currentTab = (this.currentTab + 1) % currentTabs.length
      if (display === 'alarms') this.alarmTab = (this.alarmTab + 1) % alarmTabs.length
    } else {
      this.back = this.display
      this.display = display
      if (display === 'current') this.currentTab = 0
      if (display === 'alarms') this.alarmTab = this.alarm || !this.history.length ? 0 : 2
      if (display === 'offset') this.switchOffset(this.offsetTab)
    }
    this.changed()
  }
  override fault(message: string, line: number | null = null, source?: string) {
    this.alarmIndex = this.alarmTab = 0
    this.clearMacro = false
    this.input = ''
    return super.fault(message, line, source)
  }
  chooseTab(index: number) {
    if (this.display === 'alarms') this.alarmTab = index
    if (this.display === 'current') this.currentTab = index
    this.input = ''
    this.clearMacro = false
    this.changed()
  }
  get macroPage() {
    return this.display === 'current' && this.currentTab === 3
  }
  macroValue(i: number) {
    const n = macroNumber(i)
    const bank =
      this.active && !this.isGraphics && n <= 33 && this.block?.frame ? this.block.frame : this.variables
    return bank[n]
  }
  private macroSearch() {
    const id = register(Number(this.input.trim().replace(/^#/, '')))
    this.input = ''
    if (id <= 0) return this.inform('Select #1–33 or #10000–10999.')
    this.macroIndex = id < 100 ? id - 1 : id - 9967
    this.changed()
  }
  private setMacro(clear = 0) {
    if (this.locked) return
    const v = clear ? 0 : Number(this.input)
    if (!clear && (!/^[+-]?(?:\d+\.?\d*|\.\d+)$/.test(this.input.trim()) || Math.abs(v) > 999999))
      return this.inform('Enter a value from −999999 to 999999.')
    if (this.status === 'complete') this.reset()
    const count = clear === 3 ? macroCount : clear === 2 ? 8 : 1
    const start = clear === 3 ? 0 : clear === 2 ? 8 * Math.floor(this.macroIndex / 8) : this.macroIndex
    for (let i = start; i < Math.min(macroCount, start + count); i++) this.variables[macroNumber(i)] = v
    this.input = ''
    this.clearMacro = false
    this.changed()
  }
  private findAlarm() {
    const query = this.input.trim().toLowerCase()
    this.input = ''
    this.alarmTab = 2
    for (let i = 1; i <= this.history.length; i++) {
      const at = (this.alarmIndex + i) % this.history.length
      const a = this.history[at]
      if (
        (a.message + ' ' + a.file + (a.line === null ? '' : ' L' + (a.line + 1)))
          .toLowerCase()
          .includes(query)
      ) {
        this.alarmIndex = at
        this.changed()
        return
      }
    }
    this.inform('No matching alarms.')
  }
  switchOffset(tab: 'work' | 'tool') {
    this.offsetTab = tab
    this.row = tab === 'work' ? workIndex(this.modal.wcs) : Math.max(0, this.modal.tool - 1)
    this.column = 0
    this.input = ''
    this.changed()
  }
  toolOffset(row: number, col: number) {
    const value = this.offsets.tools[row][offsetFields[col]]
    return this.radiusMode && col >= 2 ? value / 2 : value
  }
  offsetValue() {
    return this.offsetTab === 'work'
      ? this.offsets.work[this.row][AXES[this.column]]
      : this.toolOffset(this.row, this.column)
  }
  putOffset(value: number) {
    if (this.locked) return
    if (this.offsetTab === 'tool' && this.column >= 2 && this.radiusMode) value *= 2
    if (!Number.isFinite(value) || Math.abs(value) > 9999) return this.inform('Enter a valid offset.')
    if (this.status === 'complete') this.reset()
    if (this.offsetTab === 'work') this.offsets.work[this.row][AXES[this.column]] = value
    else {
      const field: keyof ToolOffset = offsetFields[this.column]
      if ((field === 'length' || field === 'diameter') && value < 0)
        return this.inform('Length and diameter must be nonnegative.')
      this.offsets.tools[this.row][field] = value
    }
    this.input = ''
    this.changed()
  }
  measure(part: boolean) {
    if (this.locked || !this.homed) return
    this.cancelJog()
    const inTable = this.display === 'offset'
    this.display = 'offset'
    if (part) {
      if (!inTable || this.offsetTab !== 'work') {
        this.switchOffset('work')
        this.column = AXES.indexOf(this.axis)
      }
      const a = AXES[this.column]
      this.putOffset(this.machine[a] - (a === 'z' ? toolLength(this.offsets, this.modal.h) : 0))
      this.inform(workLabel(workId(this.row)) + ' ' + a.toUpperCase() + ' origin set.')
    } else {
      if (!this.modal.tool) return this.inform('No tool in spindle.')
      if (!inTable || this.offsetTab !== 'tool') this.switchOffset('tool')
      this.column = 0
      this.putOffset(this.machine.z - this.offsets.work[workIndex(this.modal.wcs)].z)
    }
  }
  moveCursor(amount: number, horizontal = false) {
    const next = (v: number, max: number) => clamp(v + amount, 0, max)
    if (this.display === 'alarms') {
      if (horizontal) return this.chooseTab(next(this.alarmTab, alarmTabs.length - 1))
      if (this.alarmTab === 3) this.keyIndex = next(this.keyIndex, Math.max(0, this.keyHistory.length - 1))
      if (this.alarmTab === 2) this.alarmIndex = next(this.alarmIndex, Math.max(0, this.history.length - 1))
    } else if (this.display === 'current' && horizontal)
      return this.chooseTab(next(this.currentTab, currentTabs.length - 1))
    else if (this.macroPage) {
      if (this.input && Math.abs(amount) === 1) return this.macroSearch()
      this.macroIndex = next(this.macroIndex, macroCount - 1)
    } else if (this.display === 'list') this.listIndex = next(this.listIndex, this.library.length - 1)
    else if (this.display === 'offset') {
      const work = this.offsetTab === 'work'
      if (horizontal) this.column = next(this.column, work ? 2 : 3)
      else this.row = next(this.row, work ? this.offsets.work.length - 1 : this.offsets.tools.length - 1)
    } else if (this.display === 'setting') {
      if (horizontal) return this.cycleSetting(this.settingIndex, Math.sign(amount))
      this.settingIndex = next(this.settingIndex, SETTINGS.length - 1)
    } else if (this.display === 'position') {
      if (horizontal) this.posTab = next(this.posTab, 4)
      else this.axis = AXES[next(AXES.indexOf(this.axis), 2)]
    } else this.cursor = next(this.cursor, this.lines.length - 1)
    this.changed()
  }
  rotate(steps: number) {
    if (!this.powered || this.emergency || !Number.isInteger(steps) || steps === 0) return
    if (
      this.vpsOpen &&
      this.mode === 'EDIT' &&
      this.display === 'program' &&
      (this.handle === 'scroll' || this.handle === 'axis')
    ) {
      this.wheel += steps
      for (let i = 0; i < Math.min(100, Math.abs(steps)); i++) vpsFor(this).handle(steps > 0 ? 'DOWN' : 'UP')
      return
    }
    if (this.handle === 'scroll' || (this.handle === 'axis' && this.mode !== 'JOG')) {
      this.wheel += steps
      this.moveCursor(steps)
    } else this.spin(steps)
  }
  type(text: string) {
    if (!this.powered || this.emergency || this.active) return
    if (this.macroPage && this.clearMacro) {
      if (/^[123]$/.test(text)) return this.setMacro(Number(text))
      return this.inform('Choose 1–3 or CANCEL.')
    }
    if (this.display === 'alarms' && this.alarmTab === 1) {
      this.memo = (this.memo + text).slice(0, 512)
      this.shift = false
      this.changed()
      return
    }
    if (this.display === 'position' && /^[XYZ]$/i.test(text)) this.axis = text.toLowerCase() as Axis
    this.input = (this.input + text).slice(0, 512)
    this.shift = false
    this.changed()
  }
  private edit(action: string) {
    if (this.locked || (this.mode !== 'EDIT' && this.mode !== 'MDI'))
      return this.inform('Select EDIT or MDI.')
    const lines = this.lines
    if (action === 'UNDO') {
      const prev = this.undoStack.pop()
      if (!prev) return this.inform('No earlier edits.')
      if (this.mode === 'MDI') this.mdi = prev.text
      else this.current.text = prev.text
      this.cursor = prev.cursor
    } else {
      if (!this.input && action !== 'DELETE') return this.inform('Type a block first.')
      this.undoStack.push({ text: this.source, cursor: this.cursor })
      if (this.undoStack.length > 40) this.undoStack.shift()
      if (action === 'DELETE') lines.splice(this.cursor, 1)
      else if (action === 'ALTER' || !this.source) lines[this.cursor] = this.input
      else lines.splice(++this.cursor, 0, this.input)
      this.cursor = clamp(this.cursor, 0, Math.max(lines.length - 1, 0))
      if (this.mode === 'MDI') this.mdi = lines.join('\n')
      else this.current.text = lines.join('\n')
    }
    if (this.mode === 'EDIT' && this.index >= this.samples.length) this.persist()
    this.input = ''
    this.changed()
  }
  confirm() {
    if (this.macroPage) return this.setMacro()
    if (this.display === 'alarms') {
      if (this.alarmTab === 1) return this.type('\n')
      return this.findAlarm()
    }
    if (this.display === 'offset') {
      if (!/^[+-]?(?:\d+\.?\d*|\.\d+)$/.test(this.input.trim())) return this.inform('Enter a number.')
      return this.putOffset(Number(this.input) * this.unitScale)
    }
    if (this.display === 'setting') return this.cycleSetting(this.settingIndex)
    if (this.display === 'list') return this.select(this.listIndex)
    if (this.input) this.edit('INSERT')
  }
  override setSetting(id: SettingId, value: string) {
    if (!super.setSetting(id, value)) return false
    this.input = ''
    this.changed()
    return true
  }
  cycleSetting(i: number, direction = 1) {
    const row = SETTINGS[i]
    if (!row) return
    this.settingIndex = i
    const values: readonly string[] = row.values
    const next = (values.indexOf(this.settings[row.id]) + direction + values.length) % values.length
    this.setSetting(row.id, values[next])
  }
  toggleSetting(i: number) {
    if (i === 0) this.autoCamera = !this.autoCamera
    if (i === 1) this.showPath = !this.showPath
    if (i === 2) this.light = !this.light
    if (i === 3) this.sound = !this.sound
    this.changed()
  }
  cycle() {
    if (this.macroPage && this.clearMacro) return this.inform('Complete or cancel the macro edit.')
    if (this.mode === 'MDI' && this.input && !this.active && this.display === 'program') this.edit('INSERT')
    const isNew = !this.active
    const graphic = this.display === 'graphics'
    if (!this.start(this.source, graphic, this.fileName)) return
    if (isNew && this.autoCamera && this.mode === 'MEM' && !graphic && this.view === 'machine') {
      this.setView(this.physical.z > 137 && this.speed <= 10 ? 'inside' : 'tool')
      this.follow = true
    }
  }
  get canRestore() {
    return this.practice === undefined && this.powered && !this.active && !this.emergency && !this.alarm
  }
  restore() {
    if (!this.canRestore || !this.restoreSetup()) return
    this.follow = false
    this.shift = false
    this.posTab = this.row = this.column = this.settingIndex = 0
    this.offsetTab = 'tool'
    this.listIndex = this.index
    this.setMode('MEM')
    this.setView('machine')
    this.close()
    this.inform('Machine and stock restored.')
  }
  press(key: string) {
    this.notice = ''
    if (
      this.powered &&
      !(
        this.display === 'alarms' &&
        this.alarmTab === 3 &&
        ['UP', 'DOWN', 'PAGE UP', 'PAGE DOWN', 'HOME', 'END'].includes(key)
      )
    ) {
      this.keyHistory.unshift(key)
      this.keyHistory.length = Math.min(2000, this.keyHistory.length)
      this.keyIndex = 0
    }
    if (key === 'RECOVER' && this.powered && !this.emergency) {
      this.recoveryPage = true
      this.manualRecovery = false
      if (this.display !== 'diagnostic') this.show('diagnostic')
      this.changed()
      return
    }
    if (this.recoveryPage) {
      if (key === 'M' && this.recovery) {
        this.manualRecovery = true
        this.changed()
        return
      }
      if (key === 'A' || key === 'ENTER') {
        this.recoverMagazine(key === 'ENTER' && this.manualRecovery)
        if (!this.recovery) this.manualRecovery = false
        this.changed()
        return
      }
      if (key === 'E' || key === 'CANCEL') {
        this.recoveryPage = false
        this.show('program')
        return
      }
      this.recoveryPage = false
    }
    if (key === 'POWER ON' || key === 'POWER OFF') {
      this.power(key === 'POWER ON')
      this.input = ''
      return
    }
    if (key === 'EMERGENCY STOP') {
      this.dialog = null
      this.eStop(!this.emergency)
      return
    }
    if (key === 'HELP') return this.open('help')
    if (!this.powered || this.emergency) return this.inform('')
    if (key === 'RESET') {
      this.clearMacro = false
      this.input = ''
      this.shift = false
      this.cursor = 0
      this.reset()
      return
    }
    if (key === 'FEED HOLD') return this.hold()
    if (key === 'EDIT' && this.vpsOpen && this.mode === 'EDIT') {
      this.vpsOpen = false
      return this.setMode('EDIT')
    }
    if (
      this.vpsOpen &&
      this.mode === 'EDIT' &&
      this.display === 'program' &&
      !['RESET', 'EMERGENCY STOP', 'POWER OFF', 'POWER ON'].includes(key) &&
      vpsFor(this).handle(key)
    )
      return
    if (key === 'CYCLE START') return this.cycle()
    if (key === 'POWER UP') return this.home(undefined, true)
    if (key === 'ALARMS') {
      this.alarmIndex = 0
      return this.show(key === 'ALARMS' || this.alarm || this.workProbeMounted ? 'alarms' : 'diagnostic')
    }
    if (this.display === 'alarms') {
      if (key === 'F1') return this.findAlarm()
      if (this.alarmTab === 1 && ['CANCEL', 'DELETE', 'ERASE PROGRAM'].includes(key)) {
        this.memo =
          key === 'CANCEL'
            ? this.memo.slice(0, -1)
            : key === 'DELETE'
              ? this.memo.slice(0, Math.max(0, this.memo.lastIndexOf('\n')))
              : ''
        this.changed()
        return
      }
    }
    if (this.macroPage && (key === 'ORIGIN' || (key === 'CANCEL' && this.clearMacro))) {
      if (this.locked) return
      this.clearMacro = key === 'ORIGIN'
      this.input = ''
      this.changed()
      return
    }
    if (key === 'F1' && this.display === 'offset') return this.confirm()
    if (key === 'F1') return this.open('programs')
    if (key === 'F2' && !this.locked) return this.open('editor')
    if (key === 'F3') return this.toggleSetting(1)
    if (key === 'F4') return this.open('screen')
    if (key === 'TOOL OFFSET MEASURE' || key === 'PART ZERO SET') return this.measure(key.startsWith('PART'))
    if (key === 'NEXT TOOL' || key === 'ATC FWD' || key === 'ATC REV') {
      const n = this.modal.tool || this.modal.selected || TOOL_COUNT
      const next = ((n + (key === 'ATC REV' ? -2 : 0) + TOOL_COUNT) % TOOL_COUNT) + 1
      const value = this.input.trim().toUpperCase()
      const changed = value.startsWith('P')
        ? this.changePocket(Number(value.slice(1)))
        : this.changeTool(value ? Number(value.replace(/^T/, '')) : next)
      if (changed) this.input = ''
      return
    }
    if (this.viseOpen && ['TOOL RELEASE', 'JOG LOCK', 'CHIP FWD', 'CHIP REV'].includes(key))
      return this.inform('Close the vise in Setup.')
    if (key === 'TOOL RELEASE') {
      if (
        this.active ||
        this.rpm ||
        this.actualRpm ||
        !this.ok ||
        !['MDI', 'JOG', 'ZERO'].includes(this.mode)
      )
        return this.inform('Stop the spindle in MDI, JOG or ZERO.')
      if (this.modal.tool) return this.open('release')
      if (this.input) {
        const n = Number(this.input.toUpperCase().replace(/^T/, ''))
        if (!Number.isInteger(n) || n < 1 || n > TOOL_COUNT) return this.inform('Invalid tool number.')
        if (this.manualTool(n)) this.input = ''
        return
      }
      return this.manualTool()
    }
    if (displayMap[key]) return this.show(displayMap[key])
    const modeIndex = modes.findIndex((row) => row[0] === key)
    if (modeIndex >= 0)
      return this.setMode((['EDIT', 'MEM', 'MDI', 'JOG', 'ZERO', 'LIST'] as Mode[])[modeIndex])
    if (['INSERT', 'ALTER', 'DELETE', 'UNDO'].includes(key)) return this.edit(key)
    if (key === 'BLOCK DELETE' && this.active) return this.inform('Set BLOCK DELETE before starting.')
    if (key === 'SINGLE BLOCK') this.singleBlock = !this.singleBlock
    else if (key === 'OPTION STOP') this.optionalStop = !this.optionalStop
    else if (key === 'BLOCK DELETE') this.blockDelete = !this.blockDelete
    else if (key === 'COOLANT') return this.toggleCoolant()
    else if (key === 'HANDLE SCROLL' || key === 'HANDLE FEED' || key === 'HANDLE SPINDLE') {
      const next = key === 'HANDLE FEED' ? 'feed' : key === 'HANDLE SPINDLE' ? 'spindle' : 'scroll'
      this.handle = this.handle === next ? 'axis' : next
    } else if (modes[3].includes(key)) {
      if (this.mode !== 'JOG') return this.inform('Select HANDLE JOG.')
      this.step = modes[3].indexOf(key) - 1
      this.handle = 'axis'
    } else if (key === 'ALL' || key === 'HOME G28' || key === 'SINGLE') {
      if (this.mode !== 'ZERO' && key !== 'HOME G28') return this.inform('Select ZERO RETURN.')
      const axis =
        key === 'SINGLE' || (key === 'HOME G28' && /^[XYZ]$/i.test(this.input)) ? this.axis : undefined
      this.input = ''
      return this.home(axis)
    } else if (key === 'ORIGIN') {
      if (this.display === 'offset') return this.putOffset(0)
      this.operatorZero = { ...this.machine }
      this.display = 'position'
      this.posTab = 1
    } else if (key === 'SELECT PROGRAM') return this.select(this.listIndex)
    else if (key === 'BACK' || key === 'FORWARD') return this.show(this.back)
    else if (key === 'ERASE PROGRAM') {
      if (this.locked) return
      if (this.mode !== 'MDI' && (this.display !== 'list' || this.listIndex < this.samples.length))
        return this.inform('Select MDI or a saved program in LIST PROGRAM.')
      return this.open('erase')
    } else if (key === 'SHIFT') this.shift = !this.shift
    else if (key === 'CANCEL') {
      this.input = this.input.slice(0, -1)
      this.shift = false
    } else if (key === 'ENTER' || (key === ';' && !this.shift)) return this.confirm()
    else if (key.length === 1 || key === 'SPACE')
      return this.type(key === 'SPACE' ? ' ' : this.shift ? (shifted[key] ?? key.toLowerCase()) : key)
    else if (['UP', 'DOWN', 'PAGE UP', 'PAGE DOWN', 'HOME', 'END', 'LEFT', 'RIGHT'].includes(key)) {
      const jump = key.startsWith('PAGE') ? 8 : key === 'HOME' || key === 'END' ? Infinity : 1
      return this.moveCursor(
        ['UP', 'PAGE UP', 'LEFT', 'HOME'].includes(key) ? -jump : jump,
        key === 'LEFT' || key === 'RIGHT',
      )
    } else if (key.startsWith('CHIP')) {
      if (!this.ok || this.accessOpen) return this.inform('Check the door and machine status.')
      this.auger = key === 'CHIP FWD' ? 1 : key === 'CHIP REV' ? -1 : 0
    } else if (key === 'JOG LOCK') {
      if (this.mode !== 'JOG' || !this.ok || this.accessOpen)
        return this.inform('Close the door and windows and select HANDLE JOG.')
      this.jogLock = !this.jogLock
      if (!this.jogLock) this.releaseAxis()
    } else if (/^[+-][XYZ]$/.test(key)) {
      this.selectAxis(key[1].toLowerCase() as Axis, key[0] === '+' ? 1 : -1)
      this.releaseAxis()
    } else if (key === 'FWD' || key === 'REV' || key === 'STOP') {
      if (
        this.manualSpindle(
          key === 'STOP' ? 0 : key === 'FWD' ? 1 : -1,
          this.input ? Number(this.input.replace(/^S/i, '')) : undefined,
        )
      )
        this.input = ''
    } else if (key.includes('%')) {
      const id = key.includes('RAPID') ? 21 : key.includes('SPINDLE') ? 20 : 19
      if (this.settings[id] === 'ON') return this.inform('Override locked by Setting ' + id + '.')
      const pct = parseInt(key)
      if (!Number.isFinite(pct)) return this.inform('Enter a valid override.')
      if (key.includes('RAPID') && ![5, 25, 50, 100].includes(pct))
        return this.inform('Choose 5, 25, 50 or 100% rapid.')
      if (key.includes('RAPID')) this.rapidOverride = pct
      else if (key.includes('SPINDLE'))
        this.spindleOverride = pct === 100 ? 100 : clamp(this.spindleOverride + pct, 1, 150)
      else this.feedOverride = pct === 100 ? 100 : clamp(this.feedOverride + pct, 1, 200)
    } else return this.inform('Unavailable on this three-axis model.')
    this.changed()
  }
  keyActive(key: string) {
    if (!this.powered || this.emergency) return false
    if (displayMap[key]) return displayMap[key] === this.display
    if (key === modes[['EDIT', 'MEM', 'MDI', 'JOG', 'ZERO', 'LIST'].indexOf(this.mode)][0]) return true
    if (key === 'SHIFT') return this.shift
    if (key === 'SINGLE BLOCK') return this.singleBlock
    if (key === 'OPTION STOP') return this.optionalStop
    if (key === 'BLOCK DELETE') return this.blockDelete
    if (key === 'COOLANT') return this.modal.coolant
    if (key === 'JOG LOCK') return this.jogLock
    if (key === 'HANDLE SCROLL') return this.handle === 'scroll'
    if (/^[+-][XYZ]$/.test(key))
      return (
        this.mode === 'JOG' && this.axis === key[1].toLowerCase() && this.jogDir === (key[0] === '+' ? 1 : -1)
      )
    if (key === 'HANDLE FEED') return this.handle === 'feed'
    if (key === 'HANDLE SPINDLE') return this.handle === 'spindle'
    if (key === 'CHIP FWD') return this.auger === 1
    if (key === 'CHIP REV') return this.auger === -1
    if (key.endsWith('% RAPID')) return this.rapidOverride === parseInt(key)
    if (key === '100% SPINDLE') return this.spindleOverride === 100
    if (key === '100% FEEDRATE') return this.feedOverride === 100
    if (key === 'FWD') return this.modal.spindle === 1
    if (key === 'REV') return this.modal.spindle === -1
    if (
      this.mode === 'JOG' &&
      (key === modes[3][this.step + 1] || (/^[+-][XYZ]$/.test(key) && key[1].toLowerCase() === this.axis))
    )
      return true
    return false
  }
}
