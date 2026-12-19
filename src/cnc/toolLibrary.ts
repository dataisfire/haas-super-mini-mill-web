import source from './eugene-tools.json'
import { type Tool, projection } from './machine'
export const eugeneTools = source.flatMap((s, i) =>
  s.kind === 'Empty' || s.kind === 'Probe' ? [] : [{ id: i, name: s.name ?? s.kind, source: s }],
)
export function libraryTool(id: number): Tool {
  const src = source[id]
  if (!src || src.kind === 'Empty' || src.kind === 'Probe') throw Error('Select a cutting assembly.')
  const pitch = 'pitch' in src ? Number(src.pitch) : 1
  return {
    kind: src.kind as Tool['kind'],
    reference: id,
    name: src.name,
    diameter: src.diameter,
    length: src.length,
    flutes: Math.max(1, src.flutes),
    cutLength: Math.min(src.lcf ?? src.diameter * 3, src.length - (src.gauge ?? 63.5)),
    shankDiameter: src.shank ?? src.diameter,
    gauge: src.gauge ?? 63.5,
    holderSteps: src.holder,
    holder: 'ER32',
    ...(src.kind === 'Tap' ? { pitch, hand: 'right' as const } : {}),
  }
}
export function sourceAssembly(t: Tool) {
  if (t.reference === undefined) return undefined
  const src = source[t.reference]
  if (!src) return undefined
  return {
    ...src,
    tm: Math.abs(src.diameter - t.diameter) > 0.0001 ? undefined : src.tm,
    kind: t.kind,
    length: t.length,
    diameter: t.diameter,
    flutes: t.flutes,
    lcf: t.cutLength,
    shank: t.shankDiameter,
    gauge: projection(t),
    holder: t.holderSteps ?? src.holder,
  }
}
