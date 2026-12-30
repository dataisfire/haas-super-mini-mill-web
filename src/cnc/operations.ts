import { type Blank, VISE } from './machine'
import { Stock } from './stock'
import { intervals } from './volume'
import type { Controller } from './controller'
export const turns = [
  'Keep orientation',
  'Flip about X',
  'Flip about Y',
  'Turn 180°',
  'Turn 90° CCW',
  'Turn 90° CW',
] as const
export type Turn = (typeof turns)[number]

// Axis-aligned flips operate directly on the complete column intervals.
// No ray recasting, meshing or lossy resampling between setups.
export function reorient(old: Stock, op: Turn) {
  if (op === turns[0]) return old
  const swap = op === turns[4] || op === turns[5],
    flip = op === turns[1] || op === turns[2]
  const { width, depth, material, height } = old.blank
  const s = new Stock(
    { width: swap ? depth : width, depth: swap ? width : depth, height, material },
    old.generation + 1,
  )
  const { cols, rows } = old
  for (let j = 0; j < rows; j++)
    for (let i = 0; i < cols; i++) {
      const x = swap ? (op === turns[4] ? rows - 1 - j : j) : op === turns[1] ? i : cols - 1 - i
      const y = swap ? (op === turns[4] ? i : cols - 1 - i) : op === turns[2] ? j : rows - 1 - j
      const a = j * cols + i,
        b = y * s.cols + x
      const top = old.heights[a]
      const wall = old.walls.get(a)
      if (wall) s.putFace(b, flip ? wall.map((v) => -height - v).reverse() : wall.slice())
      if (!flip) {
        s.heights[b] = top
        s.marks[b] = old.marks[a]
        if (old.layers.has(a)) s.layers.set(b, old.layers.get(a)!.slice())
      } else if (top <= -height + 1e-5) s.heights[b] = -height
      else if (top < 0 || old.layers.has(a)) {
        const bands = intervals(old, a)
          .map((v) => -height - v)
          .reverse()
        s.heights[b] = bands.at(-1) ?? -height
        if (bands.length > 2 || bands[0] > -height + 1e-5) s.layers.set(b, bands)
      }
    }
  s.threads = old.threads.map((t) => ({
    ...t,
    x: swap ? (op === turns[4] ? -t.y : t.y) : op === turns[1] ? t.x : -t.x,
    y: swap ? (op === turns[4] ? t.x : -t.x) : op === turns[2] ? t.y : -t.y,
    start: flip ? -height - t.end : t.start,
    end: flip ? -height - t.start : t.end,
  }))
  s.imported = old.imported
  s.removed = old.removed
  s.through = old.through
  return s
}

// Areas in mm². Integrate clipped grid cells, including half-width end cells.
// Illustrative two-jaw equilibrium in N and mm. Use the smaller contact
// patch for bearing pressure and reduce friction on wet jaws.
export function viseLoad(
  kn: number,
  area: number,
  grip: number,
  overhang: number,
  force: number,
  wet: boolean,
) {
  const seated = Math.min(1000 * Math.max(kn, 0), Math.max(0, area) * 50)
  const friction = 2 * seated * (wet ? 0.11 : 0.18)
  const overturn = (seated * Math.max(0, grip)) / Math.max(1, overhang)
  const capacity = Math.min(friction, overturn)
  const demand = Math.max(0, force) * 0.65
  const lift = (demand * Math.max(0, overhang)) / Math.max(1, area * 3600)
  const displacement = demand / Math.max(1, area * 90) + Math.max(0, demand - capacity) / 2000
  return { capacity, demand, lift, displacement, slip: demand > capacity }
}
export function contactAreas(stock: Stock, setup: Blank = stock.blank) {
  const { shift = 0, parallel = 39, inset = 8 } = setup
  const { cols, rows, pitchX, pitchY, halfX, halfY, height } = stock
  const grip = VISE.jawTop - VISE.bodyHeight - parallel
  const overlap = (p: number, step: number, max: number, l: number, h: number) =>
    Math.max(0, Math.min(p + step / 2, max, h) - Math.max(p - step / 2, -max, l))
  const sides = [-1, 1].map((sign) => {
    let jaw = 0,
      base = 0,
      possible = 0
    const y = sign * (halfY - inset)
    const first = Math.max(0, Math.floor((y - 5 + halfY) / pitchY))
    const last = Math.min(rows - 1, Math.ceil((y + 5 + halfY) / pitchY))
    for (let i = 0; i < cols; i++) {
      const x = i * pitchX - halfX
      const half = (setup.relief ?? 0) / 2
      const dx =
        overlap(x, pitchX, halfX, -76 - shift, 76 - shift) -
        overlap(x, pitchX, halfX, -half - shift, half - shift)
      const bands = intervals(stock, (sign === 1 ? rows - 1 : 0) * cols + i)
      for (let k = 0; k < bands.length; k += 2)
        jaw += dx * Math.max(0, Math.min(bands[k + 1], -height + grip) - bands[k])
      const sx = overlap(x, pitchX, halfX, -70 - shift, 70 - shift)
      if (!sx) continue
      for (let j = first; j <= last; j++) {
        const index = j * cols + i
        const area = sx * overlap(j * pitchY - halfY, pitchY, halfY, y - 5, y + 5)
        possible += area
        const low = stock.layers.get(index)?.[0] ?? -height
        if (stock.heights[index] > -height + 1e-5 && low <= -height + 1e-5) base += area
      }
    }
    return { jaw, base, possible }
  })
  const error = sides.some((a) => a.base < 0.001)
    ? 'One or both parallels have no contact. Move the supports or change orientation.'
    : sides.some((a) => a.jaw < 0.001)
      ? 'A jaw misses the workpiece. Check orientation and grip.'
      : ''
  return { sides, grip, error }
}
export function remount(s: Controller, op: Turn, setup: Blank, datum: number) {
  if (!s.viseOpen) throw Error('Open the vise before changing the setup.')
  if (datum && (!Number.isInteger(datum) || datum < 54 || datum > 59)) throw Error('Select G54 through G59.')
  const old = s.stock,
    part = reorient(old, op)
  const blank = {
    ...setup,
    width: part.blank.width,
    depth: part.blank.depth,
    height: part.height,
    material: part.blank.material,
  }
  const error = s.seatingIssue || s.setupBlock(blank) || contactAreas(part, blank).error
  if (error) throw Error(error)
  if (!s.replaceStock(blank, { ...blank, name: part.imported, heights: part.heights, layers: part.layers }))
    throw Error(s.message)
  s.stock.threads = part.threads
  s.stock.removed = part.removed
  s.stock.through = part.through
  s.stock.marks.set(part.marks)
  s.stock.copyFaces(part.walls)
  s.stock.operations = [...old.operations, op]
  if (datum) {
    s.offsets.work[datum - 54] = { ...s.stock.origin }
    if (s.offsets.angles) s.offsets.angles[datum - 54] = 0
    s.modal.wcs = datum
  }
  s.changed()
}
