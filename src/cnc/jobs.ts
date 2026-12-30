import { libraryTool } from './toolLibrary'
import {
  validWork,
  WORK_COUNT,
  initialOffsets,
  factoryTools,
  TOOLS,
  projection,
  type Tool,
  point,
  INCH,
  drillSlope,
  fluteLength,
} from './machine'
import { Stock, setupCollision, blankError } from './stock'
import { freshTool, freshRack } from './dynamics'
import type { Pendant } from '../panel/pendant'
import { planProgram } from './planner'
import { newService } from './service'
import { checkedProfile, nominal } from './twin'
export function toolError(t: Tool) {
  if (
    !['ER25', 'ER25L', 'ER32'].includes(t.holder ?? 'ER32') ||
    ![
      'End Mill',
      'Ball Mill',
      'Drill',
      'Slot Mill',
      'Tap',
      'Face Mill',
      'Chamfer Mill',
      'Spot Drill',
      'Reamer',
    ].includes(t.kind)
  )
    return 'Unknown tool type.'
  if (
    t.reference !== undefined &&
    (!Number.isInteger(t.reference) || t.reference < 0 || t.reference > 18 || !t.holderSteps || !t.gauge)
  )
    return 'Invalid reference assembly.'
  if (t.reference === undefined && (t.holderSteps !== undefined || t.gauge !== undefined))
    return 'Select the original reference holder or a standard collet.'
  if (t.reference !== undefined) {
    const src = libraryTool(t.reference)
    if (
      t.kind !== src.kind ||
      t.gauge !== src.gauge ||
      JSON.stringify(t.holderSteps) !== JSON.stringify(src.holderSteps)
    )
      return 'Restore the matching holder profile from the Eugene library.'
    if (
      t.kind === 'Face Mill' &&
      (t.length !== src.length ||
        t.diameter !== src.diameter ||
        t.cutLength !== src.cutLength ||
        t.flutes !== src.flutes ||
        t.shankDiameter !== src.shankDiameter)
    )
      return 'Shell mill dimensions are fixed by the reference model.'
  }
  if (t.flatRadius !== undefined && !(t.flatRadius >= 0 && t.flatRadius < t.diameter / 2))
    return 'Check the tool tip flat.'
  const limit = t.reference !== undefined ? 63.5 : t.holder && t.holder !== 'ER32' ? 16 : 20
  if (t.shankDiameter !== undefined && !(t.shankDiameter >= 1 && t.shankDiameter <= limit))
    return 'Shank is outside the collet range.'
  if (
    t.pointAngle !== undefined &&
    (!['Drill', 'Spot Drill', 'Chamfer Mill'].includes(t.kind) ||
      !(t.pointAngle >= 60 && t.pointAngle <= 180))
  )
    return 'Unsupported drill point angle.'
  if (t.kind === 'Slot Mill' && (t.cutLength !== undefined || t.shankDiameter !== undefined))
    return 'The slot mill uses a fixed 4 mm head and a proportional neck.'
  if (t.length > 177.8) return 'Check stickout and the 177.8 mm overall limit.'
  if (t.cutLength !== undefined && !(t.cutLength > 0 && t.cutLength <= t.length - projection(t) + 0.001))
    return 'Check flute length against exposed stickout.'
  const shapeHeight = ['Drill', 'Spot Drill', 'Chamfer Mill'].includes(t.kind)
    ? drillSlope(t) * (t.diameter / 2 - (t.flatRadius ?? 0))
    : t.kind === 'Ball Mill'
      ? t.diameter / 2
      : 0
  if (fluteLength(t, 3) < shapeHeight - 1e-6) return 'Cut length must include the full tool tip.'
  if (t.kind === 'Tap' && !(t.pitch && t.pitch >= 0.2 && t.pitch <= t.diameter / 3))
    return 'Set a tap pitch from 0.2 mm to one third of the diameter.'
  if (t.hand !== undefined && (t.kind !== 'Tap' || !['left', 'right'].includes(t.hand)))
    return 'Select a right-hand or left-hand tap.'
  if (
    !(t.diameter >= (t.reference === 17 ? 1.499 : 2) && t.diameter <= limit) ||
    (t.kind === 'Slot Mill' && t.diameter < 8)
  )
    return (
      'Choose a diameter from ' +
      (t.kind === 'Slot Mill' ? 8 : t.reference === 17 ? 1.499 : 2) +
      ' to ' +
      limit +
      ' mm.'
    )
  if (!Number.isInteger(t.flutes) || t.flutes < 1 || t.flutes > 8) return 'Choose 1 to 8 cutting edges.'
  if (!(
    t.length >=
      projection(t) +
        Math.max(
          12,
          t.reference !== undefined ? Math.min(t.diameter, t.cutLength ?? t.diameter) : t.diameter,
        ) && t.length <= 177.8
  ))
    return 'Check stickout and the 177.8 mm overall limit.'
  return ''
}
export function fit(s: Pendant, id: number, t: Tool) {
  if (!s.canConfigure || s.actualRpm !== 0 || s.workProbeMounted || !TOOLS[id - 1])
    throw Error('Stop the spindle and cycle before fitting a cutter.')
  const error = toolError(t)
  if (error) throw Error(error)
  const old = TOOLS[id - 1]
  TOOLS[id - 1] = { ...t }
  if (s.modal.tool === id) {
    const hit = setupCollision(
      s.machine,
      id,
      s.stock.blank,
      s.stock.blank,
      s.stock.fixture,
      s.stock.twin,
      s.realism.nozzle,
    )
    if (hit) {
      TOOLS[id - 1] = old
      throw Error(hit)
    }
  }
  if (s.status === 'complete') s.reset()
  s.offsets.tools[id - 1] = { diameter: t.diameter, length: t.length, wear: 0, diaWear: 0 }
  s.dynamics.rack[id - 1] = freshTool()
  s.recording = undefined
  s.configuration++
  s.changed()
}
export function generate(
  s: Pendant,
  kind: string,
  id: number,
  w: number,
  h: number,
  depth: number,
  feed: number,
  rpm: number,
  count: number,
) {
  const t = TOOLS[id - 1]
  if (
    !t ||
    ![w, h, depth, feed, rpm, count].every(Number.isFinite) ||
    !(
      depth > 0 &&
      depth < s.stock.height &&
      depth < t.length - projection(t) &&
      w > 0 &&
      h > 0 &&
      feed > 0 &&
      rpm >= 1 &&
      rpm <= s.maxRpm
    )
  )
    throw Error('Check positive dimensions, depth, stickout, feed and RPM.')
  const pocket = kind === 'Pocket'
  if ((pocket && t.kind !== 'End Mill') || (!pocket && t.kind !== 'Drill'))
    throw Error(pocket ? 'Choose a flat end mill.' : 'Choose a drill.')
  const scale = s.inch ? INCH : 1,
    f = (v: number) => (v / scale).toFixed(5)
  const rows = [
    '%',
    'O07001 (' + kind.toUpperCase() + ')',
    'G90 G17 G40 G80 G54 ' + (s.inch ? 'G20' : 'G21'),
    'G53 G00 Z0.',
    'T' + id + ' M06',
    'S' + Math.round(rpm) + ' M03',
    'G43 H' + id + ' G00 Z' + f(8),
    'M08',
  ]
  const xy = (x: number, y: number) => 'X' + f(x) + ' Y' + f(y)
  if (pocket) {
    const x = (w - t.diameter) / 2,
      y = (h - t.diameter) / 2
    if (x <= 0 || y <= 0 || w > s.stock.blank.width || h > s.stock.blank.depth)
      throw Error('Pocket must fit the stock and clear the cutter.')
    const steps = Math.ceil((2 * y) / (t.diameter * 0.45)),
      passes = Math.ceil(depth / Math.min(3, t.diameter * 0.35))
    for (let p = 1; p <= passes; p++) {
      rows.push('G00 ' + xy(-x, -y), 'G01 Z' + f((-depth * p) / passes) + ' F' + f(feed / 3))
      for (let j = 0; j <= steps; j++) {
        if (j) rows.push('Y' + f(-y + (2 * y * j) / steps))
        rows.push('X' + f(j % 2 ? -x : x) + ' F' + f(feed))
      }
      rows.push('G00 Z' + f(8))
    }
  } else {
    if (
      !Number.isInteger(count) ||
      count < 2 ||
      count > 100 ||
      w + t.diameter > s.stock.blank.width ||
      (kind === 'Bolt circle' ? w + t.diameter > s.stock.blank.depth : false)
    )
      throw Error('Check pattern extent and count (2–100).')
    const holes = Array.from({ length: count }, (_, i) =>
      kind === 'Bolt circle'
        ? xy((w / 2) * Math.cos((2 * Math.PI * i) / count), (w / 2) * Math.sin((2 * Math.PI * i) / count))
        : xy(w * (i / (count - 1) - 0.5), 0),
    )
    rows.push(
      'G00 ' + holes[0],
      'G98 G81 ' + holes[0] + ' Z' + f(-depth) + ' R' + f(2) + ' F' + f(feed),
      ...holes.slice(1),
      'G80',
    )
  }
  rows.push('M09', 'M05', 'G53 G00 Z0.', 'M30', '%')
  const code = rows.join('\n')
  planProgram(code, s)
  return code
}
export function snapshot(s: Pendant) {
  const { blank, heights, marks, removed, imported, layers } = s.stock
  return {
    blank,
    clampKN: s.clampKN,
    operations: s.stock.operations,
    threads: s.stock.threads,
    chips: s.stock.sampleChips?.() ?? s.stock.retainedChips,
    water: s.stock.retainedWater,
    condition: {
      soil: s.realism.soil,
      scuff: s.realism.scuff,
      rise: s.realism.rise,
      nozzle: s.realism.nozzle,
      battery: s.realism.battery,
      dirtyProbe: s.realism.dirtyProbe,
      obstructed: s.realism.obstructed,
    },
    utilities: s.utilities,
    twin: s.stock.twin,
    fixture: s.stock.fixture,
    heights,
    marks,
    layers,
    walls: s.stock.walls,
    removed,
    imported,
    tools: TOOLS,
    offsets: s.offsets,
    settings: s.settings,
    pockets: s.pockets,
    tool: s.modal.tool,
    variables: s.variables,
    alarms: s.history,
    memo: s.memo,
    rack: s.dynamics.rack,
    wear: s.dynamics.wear,
    library: s.library,
    index: s.index,
    wcs: s.modal.wcs,
    probeHeight: s.probeHeight,
    maxRpm: s.maxRpm,
  }
}
export function restoreJob(s: Pendant, v: ReturnType<typeof snapshot>) {
  if (
    !v ||
    blankError(v.blank) ||
    !validWork(v.wcs) ||
    ![6, WORK_COUNT].includes(v.offsets?.work?.length) ||
    v.tools.length !== factoryTools.length ||
    v.tools.some((t) => toolError(t)) ||
    !v.library[v.index]
  )
    throw Error('Missing or incompatible saved setup.')
  if (!s.canConfigure || s.workProbeMounted) throw Error('Return to idle before loading.')
  const stock = new Stock(v.blank, s.stock.generation + 1)
  if (v.heights.length !== stock.heights.length || !(v.layers instanceof Map))
    throw Error('Invalid stock data.')
  stock.heights.set(v.heights)
  stock.marks.set(v.marks)
  stock.layers = v.layers
  if (v.walls) stock.copyFaces(v.walls)
  stock.operations = v.operations ?? []
  stock.threads = v.threads ?? []
  stock.retainedWater = v.water
  stock.retainedChips = v.chips
  // Before the corrected drawing, nominal jobs used the 93 mm housing
  // callout as the reference plane. Preserve any user calibration delta.
  const legacy = v.twin === undefined || (v.twin.setterZ >= 90 && v.twin.setterZ <= 96)
  const shift = legacy ? nominal.setterZ - 93 : 0
  stock.twin = checkedProfile(v.twin ? { ...v.twin, setterZ: v.twin.setterZ + shift } : nominal)
  stock.fixture = v.fixture
  stock.removed = v.removed
  stock.imported = v.imported
  stock.through = stock.heights.some((h) => h <= -stock.height + 1e-5)
  s.reset()
  s.stock = stock
  const c = v.condition
  if (c) {
    s.realism.soil = c.soil
    s.realism.scuff = c.scuff ?? 0
    s.realism.rise = c.rise
    s.realism.nozzle = c.nozzle.slice()
    s.realism.battery = c.battery
    s.realism.obstructed = c.obstructed
    s.realism.dirtyProbe = c.dirtyProbe
  }
  s.settings = v.settings
  s.utilities = v.utilities ?? newService()
  s.pockets = v.pockets
  s.offsets = v.offsets
  if (s.offsets.work.length < WORK_COUNT) {
    s.offsets.work.push(...initialOffsets().work.slice(6))
    if (s.offsets.angles) s.offsets.angles.push(...Array(WORK_COUNT - 6).fill(0))
  }
  s.variables = v.variables ?? {}
  s.history = v.alarms ?? []
  s.memo = v.memo ?? ''
  s.dynamics.rack = v.rack ?? freshRack()
  s.dynamics.wear = v.wear ?? true
  s.dynamics.report = undefined
  s.library = v.library
  s.index = s.listIndex = v.index
  s.modal.tool = s.modal.selected = s.modal.h = v.tool
  s.modal.wcs = v.wcs
  s.modal.metric = !s.inch
  s.maxRpm = v.maxRpm
  s.probeHeight = Number.isFinite(v.probeHeight) ? v.probeHeight + shift : stock.twin.setterZ
  s.probeResult = ''
  s.probeLog = []
  s.machine = point(stock.origin.x, stock.origin.y, 0)
  s.mountTurns.fill(1)
  s.supportsInstalled = true
  s.recovery = undefined
  s.clampKN = Number.isFinite(v.clampKN) && v.clampKN > 0 && v.clampKN <= 24 ? v.clampKN : 16
  s.gripLoad = { ...s.gripLoad, slip: false, demand: 0, displacement: 0, lift: 0 }
  s.changerFault = 'none'
  s.viseOpen = false
  TOOLS.splice(0, TOOLS.length, ...v.tools)
  s.configuration++
  s.recording = undefined
  s.setMode('MEM')
  s.setView('inside')
}
export async function job(s: Pendant, save: boolean, name = 'setup') {
  if (s.practice !== undefined) throw Error('End practice to access the saved job.')
  if (!s.canConfigure || s.workProbeMounted || s.viseOpen || !s.homed)
    throw Error('Home the machine, clamp the part and return to idle.')
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open('smm-workspace', 1)
    req.onupgradeneeded = () => req.result.createObjectStore('jobs')
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
  try {
    const data = await new Promise<ReturnType<typeof snapshot>>((resolve, reject) => {
      const tx = db.transaction('jobs', save ? 'readwrite' : 'readonly')
      const store = tx.objectStore('jobs'),
        req = save ? store.put(snapshot(s), name) : store.get(name)
      tx.oncomplete = () => resolve(req.result)
      tx.onabort = () => reject(tx.error)
    })
    if (!save) restoreJob(s, data)
  } finally {
    db.close()
  }
}
