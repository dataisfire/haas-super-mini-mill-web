import { SMM } from './machine'

// Virtual equipment state. The reservoirs and pressure are modeled separately
// from the M08 command. Depletion rates and fault trips are training estimates.
export const checks = [
  { label: 'Air regulator and supply', days: 7 },
  { label: 'Coolant level and mixture', days: 7 },
  { label: 'Axis lubricant level', days: 30 },
  { label: 'Spindle lubricant level', days: 30 },
  { label: 'Coolant tank and filter', days: 180 },
]
export const tasks = {
  air: 'Restore air supply',
  tank: 'Refill coolant',
  axis: 'Fill axis reservoir',
  spindle: 'Fill spindle reservoir',
  filter: 'Clean filter screen',
}
export type Task = keyof typeof tasks
export function newService() {
  return {
    air: 100,
    tank: Number(SMM.coolantL),
    axis: 100,
    spindle: 100,
    filter: 0,
    time: 0,
    run: 0,
    distance: 0,
    checked: checks.map(() => 0),
    log: [] as { day: number; message: string }[],
  }
}
export type Service = ReturnType<typeof newService>
export function serviceIssue(u: Service, coolant: boolean) {
  if (u.air < 80) return 'Low air pressure · Check the virtual supply in Workshop → Service'
  if (u.axis <= 0) return 'Axis lubricant empty · Service the virtual reservoir'
  if (u.spindle <= 0) return 'Spindle lubricant empty · Service the virtual reservoir'
  if (coolant && u.tank < 2) return 'Low coolant · Refill the virtual tank'
  if (coolant && u.filter >= 100) return 'Coolant flow blocked · Clean the virtual filter'
  return ''
}
export function consume(
  u: Service,
  seconds: number,
  motion: number,
  rpm: number,
  flow: boolean,
  volume: number,
) {
  u.time += seconds
  u.distance += motion
  u.axis = Math.max(0, u.axis - motion / 500000)
  if (rpm) {
    u.run += seconds
    u.spindle = Math.max(0, u.spindle - (seconds * (0.35 + rpm / 8000)) / 3600)
  }
  if (flow) {
    u.tank = Math.max(0, u.tank - seconds / 3600 - (volume / 1e6) * 0.03)
    u.filter = Math.min(100, u.filter + volume / 250000)
  }
}
export function serviceDay(u: Service) {
  return Math.floor(u.time / 86400)
}
export function serviceEvent(u: Service, message: string) {
  u.log.unshift({ day: serviceDay(u), message })
  if (u.log.length > 40) u.log.pop()
}
export function maintain(u: Service, key: Task, fault = false) {
  const bad = { air: 60, tank: 1, axis: 0, spindle: 0, filter: 100 }
  u[key] = fault ? bad[key] : newService()[key]
  serviceEvent(u, fault ? 'Practice fault · ' + key : tasks[key])
}
