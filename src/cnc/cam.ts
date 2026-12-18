import { TOOLS, INCH, projection, type Tool } from './machine'
import { MAX_CHARS, planProgram, ProgramError } from './planner'
import { fit, toolError } from './jobs'
import type { NCProgram } from './programs'
import type { Pendant } from '../panel/pendant'

export type ToolRow = {
  label: string
  id: number
  tool?: Tool
  include: boolean
  note: string
  error: string
}
const types: Record<string, Tool['kind']> = {
  'flat end mill': 'End Mill',
  'ball end mill': 'Ball Mill',
  drill: 'Drill',
  'tap right hand': 'Tap',
  'tap left hand': 'Tap',
  tap: 'Tap',
}
const clean = (s: unknown) => (typeof s === 'string' ? s.slice(0, 100) : '')
const number = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : NaN)
function parseRow(item: unknown, i: number): ToolRow {
  const row: ToolRow = { label: 'Item ' + (i + 1), id: 0, include: false, note: '', error: '' }
  if (!item || typeof item !== 'object') return { ...row, error: 'Missing tool data.' }
  const v = item as Record<string, unknown>
  const post = v['post-process'] as Record<string, unknown> | undefined
  const g = v.geometry as Record<string, unknown> | undefined
  const h = v.holder as Record<string, unknown> | undefined
  const type = clean(v.type).trim().toLowerCase()
  row.label = clean(v.description) || type || row.label
  row.id = number(post?.number) || 0
  const scale = ['mm', 'millimeters'].includes(clean(v.unit))
    ? 1
    : ['inches', 'inch', 'in'].includes(clean(v.unit))
      ? INCH
      : 0
  if (!g || !scale || !Object.hasOwn(types, type))
    return { ...row, error: 'Unsupported type, unit or geometry.' }
  if (number(g.RE) > 0 && types[type] === 'End Mill')
    return { ...row, error: 'Corner radius requires a bull-nose model.' }
  const notes: string[] = []
  const model = clean(h?.['product-id'])
  const holder: Tool['holder'] = model === '04-0009' ? 'ER25L' : model === '04-0008' ? 'ER25' : 'ER32'
  if (!['04-0009', '04-0008', '04-0010'].includes(model)) notes.push('ER32 substituted')
  const t: Tool = {
    kind: types[type],
    holder,
    diameter: number(g.DC) * scale,
    length: 0,
    flutes: number(g.NOF),
  }
  const body = number(g.LB) * scale,
    gauge = number(g.assemblyGaugeLength) * scale
  if (h && gauge > body && Math.abs(gauge - body - projection(t)) < 0.5) t.length = gauge
  else if (body > 0) {
    t.length = body + projection(t)
    notes.push('LB used as stickout')
  } else return { ...row, error: 'Missing length below holder (LB).' }
  if (t.kind === 'Tap') {
    t.pitch = number(g.TP) * scale
    t.hand = type === 'tap left hand' || (type === 'tap' && g.HAND === false) ? 'left' : 'right'
    notes.push((t.hand === 'left' ? 'G74' : 'G84') + ' · ' + Number(t.pitch.toFixed(5)) + ' mm/rev')
  }
  if (number(g.LCF) > 0) t.cutLength = number(g.LCF) * scale
  if (number(g.SFDM) > 0) t.shankDiameter = number(g.SFDM) * scale
  if (t.kind === 'Drill' && number(g.SIG) > 0) t.pointAngle = number(g.SIG)
  if (g.HAND === false && t.kind !== 'Tap') notes.push('Check left-hand direction')
  const offset = [post?.['diameter-offset'], post?.['length-offset']].map(number)
  if (offset.some((n) => n && n !== row.id)) notes.push('Separate H / D registers must be checked manually')
  row.error = toolError(t)
  row.tool = t
  row.note = notes.join(' · ')
  row.include = !row.error && !!TOOLS[row.id - 1]
  return row
}
export function readTools(text: string): ToolRow[] {
  if (text.length > 8 * 1024 * 1024) throw Error('Tool library exceeds 8 MiB.')
  const raw = JSON.parse(text.replace(/^\uFEFF/, ''))
  const data = Array.isArray(raw?.data) ? raw.data : Array.isArray(raw) ? raw : raw?.geometry ? [raw] : []
  if (!data.length || data.length > 500)
    throw Error('Choose a Fusion tool-library JSON export with 1–500 tools.')
  return data.map(parseRow)
}
export function readNC(name: string, text: string): NCProgram {
  const source = text
    .replace(/^\uFEFF/, '')
    .replace(/\r\n?/g, '\n')
    .trim()
  if (!source || source.length > MAX_CHARS || /[\x00\uFFFD]/.test(source))
    throw Error('Choose a UTF-8 NC program up to 512 KiB.')
  return { name: name.slice(0, 96), text: source }
}
export function reviewImport(s: Pendant, rows: ToolRow[], file?: NCProgram) {
  const chosen = rows.filter((r) => r.include)
  const numbers = new Set<number>()
  for (const r of chosen) {
    if (!Number.isInteger(r.id) || !TOOLS[r.id - 1]) throw Error('Assign tool numbers from 1 through 31.')
    if (numbers.has(r.id)) throw Error('Duplicate T' + r.id + '. Assign unique tool numbers.')
    if (r.error || !r.tool || toolError(r.tool)) throw Error('Check ' + r.label + '.')
    numbers.add(r.id)
  }
  const warnings: string[] = []
  if (!file) {
    if (!numbers.size) throw Error('Choose at least one supported tool or select an NC program.')
    return { warnings, blocks: 0, numbers }
  }
  const offsets = structuredClone(s.offsets)
  for (const { id, tool } of chosen)
    offsets.tools[id - 1] = { length: tool!.length, diameter: tool!.diameter, wear: 0, diaWear: 0 }
  try {
    const plan = planProgram(file.text, { ...s, offsets })
    const used = new Set<number>()
    for (const b of plan.blocks) for (const seg of b.segments) if (seg.kind === 'feed') used.add(seg.tool)
    for (const id of used)
      if (!numbers.has(id)) warnings.push('T' + id + ' uses the current simulator assembly.')
    if (!plan.blocks.some((b) => b.stop === 'end')) warnings.push('Program ends without M02 or M30.')
    return { warnings, blocks: plan.blocks.length, numbers }
  } catch (e) {
    if (e instanceof ProgramError) throw Error('L' + (e.line + 1) + ' · ' + e.message)
    throw e
  }
}
export function applyImport(s: Pendant, rows: ToolRow[], file?: NCProgram) {
  if (!s.canConfigure || s.workProbeMounted || s.viseOpen)
    throw Error('Clamp the part and return the machine to idle before loading.')
  const { numbers } = reviewImport(s, rows, file)
  // Validate the entire selection before changing any slot. Install the spindle
  // first because it is the only slot which can fail a setup clearance check.
  const chosen = rows
    .filter((r) => r.include)
    .sort((a, b) => Number(b.id === s.modal.tool) - Number(a.id === s.modal.tool))
  for (const row of chosen) fit(s, row.id, row.tool!)
  if (file) s.addFile(file)
  s.changed()
  return numbers.size
}
