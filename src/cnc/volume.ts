// A column stores ordered pairs of lower and upper elevations in stock coordinates.
// Rectangular stock uses the implicit [bottom, top] pair until an internal void appears.
export type Layers = Map<number, number[]>
export type Solid = { heights: Float32Array; layers: Layers; height: number }
export function intervals(s: Solid, i: number): number[] {
  return s.layers.get(i) ?? (s.heights[i] > -s.height + 1e-5 ? [-s.height, s.heights[i]] : [])
}
export function thickness(layer: number[]) {
  let h = 0
  for (let j = 0; j < layer.length; j += 2) h += layer[j + 1] - layer[j]
  return h
}
export function cutSection(old: number[], low: number, high: number) {
  const next: number[] = []
  let removed = 0
  for (let j = 0; j < old.length; j += 2) {
    const a = old[j],
      b = old[j + 1]
    if (high <= a || low >= b) {
      next.push(a, b)
      continue
    }
    if (low > a) next.push(a, low)
    if (high < b) next.push(high, b)
    removed += Math.min(high, b) - Math.max(low, a)
  }
  return { next, removed }
}
export function subtractBand(s: Solid, i: number, low: number, high: number) {
  const { next, removed } = cutSection(intervals(s, i), low, high)
  if (removed > 0) {
    s.heights[i] = next.at(-1) ?? -s.height
    if (!next.length || (next.length === 2 && next[0] === -s.height)) s.layers.delete(i)
    else s.layers.set(i, next)
  }
  return removed
}
export function difference(a: number[], b: number[]) {
  let common = 0
  for (let i = 0; i < a.length; i += 2)
    for (let j = 0; j < b.length; j += 2)
      common += Math.max(0, Math.min(a[i + 1], b[j + 1]) - Math.max(a[i], b[j]))
  return [thickness(a) - common, thickness(b) - common]
}
