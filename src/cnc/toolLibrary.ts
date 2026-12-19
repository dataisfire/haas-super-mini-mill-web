import source from './eugene-tools.json'
import type { Tool } from './machine'
// Spare stations preserve the existing examples and the coordinated T31 probe.
// Exclude all three unfinished cutters and the overlength chamfer assembly.
export const presetRack: Readonly<Record<number, number>> = {
  10: 0,
  11: 1,
  12: 9,
  13: 12,
  14: 2,
  15: 3,
  16: 4,
  17: 5,
  18: 6,
  19: 10,
  20: 11,
  21: 13,
  22: 14,
  23: 15,
  24: 18,
}
export const referenceName = (id: number) => source[id]?.hname ?? 'Reference holder'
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
    holderSteps: src.holder?.map((row) => row.slice()),
    ...(src.cone
      ? { pointAngle: Math.round((Math.atan(1 / src.cone) * 3600) / Math.PI) / 10, flatRadius: src.tip ?? 0 }
      : {}),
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
    tm:
      Math.abs(src.diameter - t.diameter) > 0.0001 ||
      src.flutes !== t.flutes ||
      (src.cone && Math.abs((Math.atan(1 / src.cone) * 360) / Math.PI - (t.pointAngle ?? 90)) > 0.1)
        ? undefined
        : src.tm,
    pitch: t.pitch,
    hand: t.hand,
    cone: t.pointAngle ? Math.tan(((90 - t.pointAngle / 2) * Math.PI) / 180) : src.cone,
    tip: t.flatRadius ?? 0,
    sd: src.sd === src.diameter ? t.diameter : src.sd,
    sl: Math.min(t.length - (t.gauge ?? 63.5), src.sl ?? 0),
    kind: t.kind,
    length: t.length,
    diameter: t.diameter,
    flutes: t.flutes,
    lcf: t.cutLength,
    shank: t.shankDiameter,
    gauge: t.gauge ?? src.gauge,
    holder: t.holderSteps ?? src.holder,
  }
}
