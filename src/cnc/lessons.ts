import { Pendant } from '../panel/pendant'
import { factoryTools, TOOLS, DEFAULT_BLANK, type Tool } from './machine'
import { Stock } from './stock'
import { maintain } from './service'
export const lessons = [
  {
    name: 'The tall blank',
    brief: 'The stock was replaced. Machine a 3 mm deep center pocket with O08001 without overcutting.',
    hint: 'Compare the top of the blank to G54 Z. Try Workshop → Probe → Top surface at X0 Y0 before running.',
  },
  {
    name: 'Lost cutting edge',
    brief:
      'A tool may have failed on the previous job. Confirm the fault with the OTS, repair it, then cut the center to 3 mm.',
    hint: 'Run OTS broken tool check, read the alarm and reset. Fit a fresh T1 assembly under Tooling.',
  },
  {
    name: 'No air at startup',
    brief: 'The virtual machine will not start. Find the cause, log a repair and complete a 3 mm cut.',
    hint: 'Review Service. Restore the supply, clear the alarm with RESET and retry the cycle.',
  },
  {
    name: 'Wrong length register',
    brief:
      'Tool 1 was changed without measuring its length. Correct H01 with the table setter and produce the 3 mm pocket.',
    hint: 'Use OTS tool length. Compare measured length with the tool geometry before Cycle Start.',
  },
  {
    name: 'Prove the approach',
    brief:
      'Find a faulty positioning block in the program. Save a corrected copy and cut at X0 Y0 to 3 mm depth.',
    hint: 'Verify the program, then edit its first XY position. Check X travel before running.',
  },
  {
    name: 'Pick up an angled edge',
    brief: 'Locate the sloping front shoulder. Align G55 at its midpoint. Cut to 3 mm at local X0 Y35.',
    hint: 'Use Front edge angle on G55 at stock X0 Y0 with a 60 mm span. This setup has a sloped shoulder, not a rotated vise.',
  },
]
const key = 'smm-practice-v1'
const previous = new WeakMap<Pendant, { base: Pendant; tools: Tool[] }>()
export function progress() {
  try {
    const ids = JSON.parse(localStorage.getItem(key) ?? '[]')
    if (Array.isArray(ids)) return new Set<number>(ids.filter((id) => Number.isInteger(id) && !!lessons[id]))
  } catch {
    /* session without browser storage */
  }
  return new Set<number>()
}
function program(id: number) {
  return [
    '%',
    'O08001 (PRACTICE)',
    'G90 G17 G21 G40 G80 G94 ' + (id === 5 ? 'G55' : 'G54'),
    'T1 M06',
    'S3200 M03',
    'G00 G43 H01 Z8.',
    id === 4 ? 'G00 X500. Y0.' : id === 5 ? 'G00 X0. Y35.' : 'G00 X0. Y0.',
    'M08',
    'G01 Z-3. F160.',
    'G00 Z30.',
    'M09',
    'M05',
    'G53 G00 Z0.',
    'M30',
    '%',
  ].join('\n')
}
export function startLesson(s: Pendant, id: number) {
  if (
    s.practice !== undefined ||
    !lessons[id] ||
    !s.canConfigure ||
    s.modal.coolant ||
    s.auger ||
    s.workProbeMounted ||
    s.viseOpen
  )
    throw Error('Return to idle, stop outputs and clamp the vise before practicing.')
  const tools = TOOLS.slice()
  TOOLS.splice(0, TOOLS.length, ...factoryTools.map((t) => ({ ...t })))
  const fresh = new Pendant([{ name: 'O08001.nc', text: program(id) }], id)
  previous.set(fresh, { base: s, tools })
  fresh.switchMachine = s.switchMachine
  fresh.speed = s.speed
  fresh.view = 'tool'
  fresh.sound = s.sound
  if (id === 0) fresh.stock = new Stock({ ...DEFAULT_BLANK, height: 36 })
  if (id === 1) fresh.dynamics.rack[0].broken = 6
  if (id === 2) maintain(fresh.utilities, 'air', true)
  if (id === 3) fresh.offsets.tools[0].length = 88
  if (id === 5) {
    const p = fresh.stock
    for (let j = 0; j < p.rows; j++)
      for (let i = 0; i < p.cols; i++)
        if (j * p.pitchY - p.halfY < -35 + (i * p.pitchX - p.halfX) * 0.05) p.heights[j * p.cols + i] = -12
    p.imported = 'Training shoulder'
  }
  s.close()
  s.switchMachine?.(fresh)
  fresh.inform('Practice · ' + lessons[id].name)
  return fresh
}
export function endLesson(s: Pendant) {
  const old = previous.get(s)
  if (
    !old ||
    s.emergency ||
    s.active ||
    !s.powered ||
    s.rpm ||
    s.modal.coolant ||
    s.jogDir ||
    s.jogLock ||
    s.auger
  )
    throw Error('Stop the practice machine and clear any E-stop first.')
  TOOLS.splice(0, TOOLS.length, ...old.tools)
  previous.delete(s)
  old.base.switchMachine?.(old.base)
  old.base.inform('Practice ended · Job restored')
  return old.base
}
export function objectives(s: Pendant): [string, boolean][] {
  const id = s.practice
  if (id === undefined) return []
  const x = id === 5 ? -35 * Math.sin(Math.atan(0.05)) : 0
  const y = id === 5 ? -35 + 35 * Math.cos(Math.atan(0.05)) : 0
  const sampled = s.stock.sample(x, y)
  const items: [string, boolean][] = []
  if (id === 0)
    items.push([
      'G54 Z matches the 36 mm blank',
      s.stock.height === 36 && Math.abs(s.offsets.work[0].z - s.stock.origin.z) < 0.001,
    ])
  if (id === 1)
    items.push(
      ['Fault confirmed by OTS', s.history.some((v) => v.message.includes('OTS detects broken tool'))],
      ['T1 has an intact cutting edge', !s.dynamics.rack[0].broken],
    )
  if (id === 2)
    items.push([
      'Air supply restored',
      s.utilities.air >= 80 && s.utilities.log.some((e) => e.message === 'Restore air supply'),
    ])
  if (id === 3)
    items.push([
      'Length measured and H01 corrected',
      s.probeLog.some((v) => v.cycle === 'length') && Math.abs(s.offsets.tools[0].length - 100) < 0.001,
    ])
  if (id === 4)
    items.push(['Program corrected', s.index > 0 && !!s.preview && !/X500\./i.test(s.current.text)])
  if (id === 5)
    items.push([
      'G55 aligned to the measured shoulder',
      Math.abs((s.offsets.angles?.[1] ?? 0) - (Math.atan(0.05) * 180) / Math.PI) < 0.05 &&
        s.probeLog.some((p) => p.cycle === 'align'),
    ])
  items.push(
    ['Program completed', s.parts > 0 && !s.active && s.ok],
    ['Target depth is 3.00 mm ±0.05', !!sampled && Math.abs(sampled.z + 3) < 0.05],
  )
  return items
}
export function score(s: Pendant) {
  const results = objectives(s)
  if (!results.length || results.some(([, ok]) => !ok)) return false
  const ids = progress()
  ids.add(s.practice!)
  try {
    localStorage.setItem(key, JSON.stringify([...ids]))
  } catch {
    /* private session */
  }
  return true
}
