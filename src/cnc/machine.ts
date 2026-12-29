import { libraryTool, presetRack } from './toolLibrary'
// Machine zero is at the positive end of each axis. Internal units are mm and seconds.
export const AXES = ['x', 'y', 'z'] as const
export type Axis = (typeof AXES)[number]
export type Point = Record<Axis, number>
export const point = (x = 0, y = 0, z = 0): Point => ({ x, y, z })
export const subtract = (a: Point, b: Point) => point(a.x - b.x, a.y - b.y, a.z - b.z)
export const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z)
export const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(v, hi))
export const fmt = (v: number, digits = 3) => (Math.abs(v) < 0.5 * 10 ** -digits ? 0 : v).toFixed(digits)
export const pad = (n: number, width = 2) => String(n).padStart(width, '0')
export function clock(seconds: number) {
  return [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, Math.floor(seconds) % 60]
    .map((v) => pad(v))
    .join(':')
}
// Redesigned 2024 Super Mini Mill, US spec. Retain nominal inch travel so
// e.g. G20 G53 X-16. lands exactly on the limit. See docs/machine.md for
// drawing references, rounding and the separate Z clearance callouts.
export const INCH = 25.4
export const SMM = {
  name: 'Super Mini Mill',
  travel: point(406.4, 355.6, 381),
  table: {
    width: 914.4,
    depth: 304.8,
    slots: 3,
    pitch: 110,
    slot: 15.95,
    throat: 16.256,
    undercut: 26.924,
    undercutDepth: 10.668,
    relief: 0.508, // STEP center recess below the undercut shoulders.
    reliefWidth: 15.74,
    railLength: 874,
    maxLoadKg: 227,
  },
  maxNose: 482.6,
  minNose: 101.6,
  maxRpm: 10000,
  optionalRpm: 15000,
  powerKw: 11.2,
  torqueNm: 29.8,
  torqueRpm: 5000,
  taper: 40,
  rapid: 30480, // 1,200 ipm per axis
  maxFeed: 21158.2, // 833 ipm
  pockets: 30,
  toolChange: 2.8,
  chipToChip: 4.2,
  toolLimit: { length: 177.8, diameter: 63.5, largeDiameter: 127, weightKg: 5.4 },
  coolantL: 170,
  tableHeight: 855,
  layout: {
    height: 2565,
    width: 2119,
    depth: 2215,
    shellHeight: 1787,
    shellDepth: 1032,
    spindleDepth: 596,
    headHeight: 2285,
    changerHeight: 2150,
    doorOpening: 533,
    windowWidth: 583,
    windowBottom: 743,
    windowTop: 1505,
    drumDiameter: 641,
    armReach: 265,
    armX: 256,
    armY: 69,
    armRest: 453,
    armSwing: 341,
  },
} as const
export const WINDOW_SIDES = ['left', 'right'] as const
export type WindowSide = (typeof WINDOW_SIDES)[number]
export type SpindleRating = typeof SMM.maxRpm | typeof SMM.optionalRpm
export const TOOL_COUNT = SMM.pockets + 1
export const SLOT_CENTERS = Array.from(
  { length: SMM.table.slots },
  (_, i) => (i - (SMM.table.slots - 1) / 2) * SMM.table.pitch,
)
// One tool in the spindle and 30 in the drum. Pocket numbers are physical
// locations, not tool numbers. An exchange returns the old tool to that pocket.
export const initialPockets = () => Array.from({ length: SMM.pockets }, (_, i) => i + 2)
// The simulated centering vise and parallels stay on the table. Only the
// original blank defines the initial WCS registers.
export const VISE = {
  bed: 112,
  grip: 5.5,
  jawWidth: 152,
  jawDepth: 65,
  gap: 10,
  bodyHeight: 73,
  jawTop: 117.5,
  width: 230,
  length: 438,
  overallLength: 494,
  fixedY: 72.5,
  base: 22,
  maxOpening: 215,
  cadMountX: -145,
  mountCenters: [-97.5, 97.5] as const,
  mountBoreRadius: 9,
  washerSeat: 24,
  washerRadius: 12,
  washerHole: 6.5,
  washerThickness: 2,
}
// Renishaw H-5514-8504 pp. 2-7–2-8, half-AA housing. The 93 mm
// dimension is the optical housing, not the stylus contact plane.
// Table coordinates in the CNC frame, relative to the center T-slot.
export const PROBE = {
  x: 152,
  y: 110,
  baseX: 152 + 44.4,
  baseY: 110,
  rotation: Math.PI / 2,
  radius: 6.35,
  height: 68.75 + 33,
  pivotZ: 68.75,
  bodyHeight: 93,
  capOffset: 67.8,
  discThickness: 8,
  // Simulated stopping distance after trigger, not a calibration value.
  deflection: 0.1,
  baseRadius: 31.25,
} as const
export const MATERIALS = { aluminum: 'Aluminum', steel: 'Steel', stainless: 'Stainless', brass: 'Brass' }
export type Blank = Readonly<{
  width: number
  depth: number
  height: number
  shift?: number
  parallel?: number
  relief?: number
  liner?: number
  inset?: number
  material: keyof typeof MATERIALS
}>
export const DEFAULT_BLANK: Blank = { width: 160, depth: 100, height: 32, material: 'aluminum' }
export const TABLE_CENTER = point(-SMM.travel.x / 2, -SMM.travel.y / 2, -SMM.maxNose)
export function stockOrigin(blank: Blank) {
  return {
    ...TABLE_CENTER,
    x: TABLE_CENTER.x + (blank.shift ?? 0),
    y: TABLE_CENTER.y + VISE.fixedY - blank.depth / 2 - (blank.liner ?? 0),
    z: TABLE_CENTER.z + VISE.bodyHeight + (blank.parallel ?? 39) + blank.height,
  }
}
export const ORIGIN = stockOrigin(DEFAULT_BLANK)
export const HOME = point()
export const DEFAULT_POS = point(ORIGIN.x, ORIGIN.y, ORIGIN.z + 100 + 70)
export const STEPS = [0.001, 0.01, 0.1, 1]
export const INCH_STEPS = [0.0001, 0.001, 0.01, 0.1]
export const JOG_FEEDS = [2.54, 25.4, 254, 2540]
// Haas 04-0010 CT40 ER32. Conservative radial bounds from the tessellated solids.
export const HOLDER = {
  nose: { radius: 66, projection: 0 },
  flange: { radius: 31.76, projection: 19.05 },
  nut: { radius: 25.01, projection: 60.325 },
  collet: { radius: 20, projection: 63.5 },
} as const
export const DRILL_SLOPE = Math.tan((20 * Math.PI) / 180)
export type Tool = {
  kind:
    | 'End Mill'
    | 'Drill'
    | 'Ball Mill'
    | 'Slot Mill'
    | 'Tap'
    | 'Face Mill'
    | 'Chamfer Mill'
    | 'Reamer'
    | 'Spot Drill'
  reference?: number
  name?: string
  gauge?: number
  holderSteps?: number[][]
  threadMill?: boolean
  pitch?: number
  hand?: 'left' | 'right'
  cutLength?: number
  shankDiameter?: number
  pointAngle?: number
  flatRadius?: number
  holder?: 'ER32' | 'ER25' | 'ER25L'
  length: number
  diameter: number
  flutes: number
}
export const TOOLS: Tool[] = Array.from({ length: TOOL_COUNT }, (_, i) => {
  const preset = presetRack[i + 1]
  if (preset !== undefined) return libraryTool(preset)
  const diameter = [12, 8, 6, 10, 4, 16, 20, 5, 3, 14][i % 10]
  const kind = i === 1 || (i >= 10 && i < 20) ? 'Drill' : i === 3 || i >= 24 ? 'Ball Mill' : 'End Mill'
  return {
    kind,
    diameter,
    length: i === 0 ? 100 : (kind === 'Drill' ? 112 : 90) + diameter,
    flutes: kind === 'End Mill' ? 4 : 2,
  }
})
export const factoryTools = TOOLS.map((t) => ({ ...t }))
export const projection = (t: Tool) => t.gauge ?? (t.holder === 'ER25L' ? 101.6 : 63.5)
export function fluteLength(t: Tool, id: number) {
  if (t.kind === 'Slot Mill') return 4
  if (t.cutLength !== undefined) return t.cutLength
  if (!t.holder && id <= 2) return id === 1 ? 26 : 43
  return Math.min(3.7 * t.diameter, (t.length - projection(t)) * 0.84)
}
// The HOP shell measures Ø59.95 mm above its 45° inserts. Round up for clearance.
export const bodyDiameter = (t: Tool) => (t.reference === 1 ? 60 : (t.shankDiameter ?? t.diameter))
export const shankDiameter = (t: Tool) =>
  t.kind === 'Slot Mill' ? 0.4 * t.diameter : (t.shankDiameter ?? t.diameter)
export const isConical = (t: Tool) => ['Drill', 'Spot Drill', 'Chamfer Mill'].includes(t.kind)
export const drillSlope = (t: Tool) =>
  t.pointAngle
    ? Math.tan(((90 - t.pointAngle / 2) * Math.PI) / 180)
    : t.kind === 'Chamfer Mill' || t.kind === 'Spot Drill'
      ? 1
      : DRILL_SLOPE
export type ToolOffset = { length: number; wear: number; diameter: number; diaWear: number }
// Extended work coordinates keep the reference VPS identifiers 15401...15499.
// The register table is dense, with P1 immediately following G59.
export const WORK_COUNT = 105
export const workId = (index: number) => (index < 6 ? index + 54 : index + 15395)
export const workIndex = (id: number) => (id >= 15401 ? id - 15395 : id - 54)
export const validWork = (id: number) =>
  Number.isInteger(id) && ((id >= 54 && id <= 59) || (id >= 15401 && id <= 15499))
export const workLabel = (id: number) => (id >= 15401 ? 'G154 P' + (id - 15400) : 'G' + id)
export type Offsets = { work: Point[]; tools: ToolOffset[]; angles?: number[] }
export function rotateXY(p: Point, degrees: number) {
  if (!degrees) return { ...p }
  const a = (degrees * Math.PI) / 180,
    c = Math.cos(a),
    s = Math.sin(a)
  return point(p.x * c - p.y * s, p.x * s + p.y * c, p.z)
}
export function initialOffsets(): Offsets {
  return {
    work: Array.from({ length: WORK_COUNT }, () => ({ ...ORIGIN })),
    angles: Array(WORK_COUNT).fill(0),
    tools: TOOLS.map(({ length, diameter }) => ({ length, diameter, wear: 0, diaWear: 0 })),
  }
}
export interface Cycle {
  code: 73 | 74 | 81 | 82 | 83 | 84 | 85 | 89
  retract?: number
  reduce?: number
  minimum?: number
  initial: number
  r: number
  z: number
  peck: number
  dwell: number
}
export interface Modal {
  motion: number
  plane: 17 | 18 | 19
  absolute: boolean
  metric: boolean
  retractInitial: boolean
  wcs: number
  h: number
  feedPerRev?: number
  feed: number
  rpm: number
  spindle: -1 | 0 | 1
  coolant: boolean
  tool: number
  selected: number
  cycle?: Cycle
  comp?: { code: 41 | 42; d: number }
}
export function initialModal(): Modal {
  return {
    motion: 0,
    plane: 17,
    absolute: true,
    metric: true,
    retractInitial: true,
    wcs: 54,
    h: 1,
    feed: 0,
    rpm: 0,
    spindle: 0,
    coolant: false,
    tool: 1,
    selected: 1,
  }
}
export function toolLength(offsets: Offsets, h: number) {
  const entry = offsets.tools[h - 1]
  return entry ? entry.length + entry.wear : 0
}
export function workOrigin(offsets: Offsets, modal: Modal) {
  const p = offsets.work[workIndex(modal.wcs)]
  return { ...p, z: p.z + toolLength(offsets, modal.h) }
}
// Physical tool tip in a specified frame, independent of the CNC registers.
export function tip(machine: Point, tool: number, origin = ORIGIN) {
  const p = subtract(machine, origin)
  p.z -= TOOLS[tool - 1]?.length ?? 0
  return p
}
export function outOfRange(machine: Point) {
  return AXES.find(
    (a) => !Number.isFinite(machine[a]) || machine[a] > 1e-6 || machine[a] < -SMM.travel[a] - 1e-6,
  )
}
