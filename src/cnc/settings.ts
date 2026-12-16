// A small, explicit subset of the Haas NGC mill settings. The first value
// in each row is the training setup's choice, not a factory default claim.
const toggle = ['OFF', 'ON'] as const
export const SETTINGS = [
  { id: 9, label: 'Dimensioning', values: ['MM', 'INCH'] },
  { id: 19, label: 'Feed override lock', values: toggle },
  { id: 20, label: 'Spindle override lock', values: toggle },
  { id: 21, label: 'Rapid override lock', values: toggle },
  { id: 40, label: 'Tool offset measure', values: ['DIAMETER', 'RADIUS'] },
  { id: 77, label: 'Scale integer F', values: ['INTEGER', 'DEFAULT', '.1', '.01', '.001', '.0001'] },
  { id: 83, label: 'M30 resets overrides', values: toggle },
  { id: 87, label: 'M06 resets overrides', values: toggle },
  { id: 88, label: 'RESET resets overrides', values: ['ON', 'OFF'] },
  { id: 162, label: 'Default to float', values: ['ON', 'OFF'] },
] as const

export type SettingId = (typeof SETTINGS)[number]['id']
export type MachineSettings = Readonly<Record<SettingId, string>>
export const initialSettings: MachineSettings = Object.freeze(
  Object.fromEntries(SETTINGS.map(({ id, values }) => [id, values[0]])) as Record<SettingId, string>,
)

// Settings 77 and 162 apply to words without a point. A trailing decimal
// point is significant even when the number is mathematically an integer.
export function integerScale(key: string, metric: boolean, settings: MachineSettings) {
  if (key === 'F') {
    if (settings[77] === 'INTEGER') return 1
    if (settings[77] !== 'DEFAULT') return Number(settings[77])
  } else if (settings[162] !== 'OFF' || !'XYZIJKE'.includes(key)) return 1
  return metric ? 0.001 : 0.0001
}
