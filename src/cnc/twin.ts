import { PROBE, SMM } from './machine'
export const profileFields = {
  setterX: ['OTS disc X (mm)', 125, 152.4, PROBE.x],
  setterY: ['OTS disc Y (mm)', 109.85, 110.15, PROBE.y],
  setterZ: ['OTS disc height (mm)', PROBE.height - 3, PROBE.height + 3, PROBE.height],
  sensorLength: ['Probe gauge length (mm)', 140, 160, 150],
  ball: ['Ruby diameter (mm)', 4, 8, 6],
  ramp: ['Rapid run-up (ms)', 50, 350, 100],
  spin: ['Spindle ramp (rpm/s)', 500, 20000, 6000],
  exchange: ['Tool exchange (s)', 1.5, 8, SMM.toolChange],
} as const
export type TwinKey = keyof typeof profileFields
export type Twin = Record<TwinKey, number>
export const keys = Object.keys(profileFields) as TwinKey[]
export const nominal = Object.freeze(Object.fromEntries(keys.map((k) => [k, profileFields[k][3]])) as Twin)
export function checkedProfile(data: unknown): Twin {
  if (!data || typeof data !== 'object') throw Error('Choose a simulator calibration profile.')
  const result = { ...nominal }
  for (const k of keys) {
    const v = (data as Twin)[k],
      [name, min, max] = profileFields[k]
    if (!Number.isFinite(v) || v < min || v > max) throw Error(name + ' must be ' + min + '–' + max + '.')
    result[k] = v
  }
  return result
}
export function tableProbe(t: Twin) {
  return {
    ...PROBE,
    x: t.setterX,
    y: t.setterY,
    baseX: t.setterX + PROBE.baseX - PROBE.x,
    baseY: t.setterY,
    height: t.setterZ,
  }
}
