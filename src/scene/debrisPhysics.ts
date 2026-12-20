import { clamp, SMM, type Blank } from '../cnc/machine'

// World millimetres, with Y upward and the spindle on the XZ origin.
// The window is on the moving door, ahead of the fixed front panels.
export const CHAMBER = { left: -975, right: 770, rear: -409, front: 554, floor: 475, ceiling: 1760 } as const
export const GLASS = { x: -70.748, y: 1282.705, z: 633.641, width: 517, height: 827 } as const
export const doorTravel = (open: number) => SMM.layout.doorOpening * open * open * (3 - 2 * open)
export type FlyingChip = { x: number; y: number; z: number; vx: number; vy: number; vz: number }
export type WallImpact = {
  x: number
  y: number
  z: number
  normal: [number, number, number]
  surface: 'side' | 'rear' | 'door' | 'front' | 'tray'
  doorOffset?: number
}

export function chipLaunch(
  seed: number,
  feedAngle: number,
  rpm: number,
  radius: number,
  load: number,
  material: Blank['material'],
  flood: boolean,
) {
  const sign = rpm < 0 ? -1 : 1
  // The engaged half of the tool presents an edge perpendicular to feed.
  // A repeatable spread accounts for chip curl and different flute angles.
  const phase = seed * 2.39996323
  const contact = feedAngle + 1.4 * Math.sin(phase)
  const direction = contact + sign * (1.27 + 0.42 * Math.sin(phase * 4.6))
  const factor = material === 'steel' ? 0.84 : material === 'brass' ? 1.1 : 1
  const peripheral = (Math.PI * 2 * radius * Math.abs(rpm)) / 60
  const speed = clamp(
    peripheral * (0.52 + 0.23 * Math.cos(phase * 5)) * factor + (flood ? 370 : 0),
    160,
    4100,
  )
  const size = (material === 'brass' ? 0.67 : 1) * clamp(0.68 + load * 4, 0.68, 1.65)
  return {
    contact,
    direction,
    speed,
    size,
    vy: clamp(speed * (0.45 + 0.24 * Math.sin(phase * 3.7)), 250, 2200),
  }
}

// Choose the first intersection, including diagonal corner strikes. Keep the
// impact in the frame of the surface so a mark follows its sliding door.
export function stepChip(p: FlyingChip, seconds: number, door = 0): WallImpact | undefined {
  const ox = p.x,
    oy = p.y,
    oz = p.z
  const dx = p.vx * seconds,
    dy = seconds * (p.vy - 4905 * seconds),
    dz = p.vz * seconds
  p.vy -= 9810 * seconds
  p.x += dx
  p.y += dy
  p.z += dz
  let best = Infinity,
    hit: WallImpact | undefined
  function offer(t: number, surface: WallImpact['surface'], normal: WallImpact['normal']) {
    if (t < 0 || t > 1 || t >= best) return
    const x = ox + t * dx,
      y = oy + t * dy,
      z = oz + t * dz
    if (y < CHAMBER.floor - 0.001 || y > CHAMBER.ceiling) return
    best = t
    hit = { x, y, z, normal, surface }
    if (surface === 'door') hit.doorOffset = doorTravel(door)
  }
  if (dx < 0) offer((CHAMBER.left - ox) / dx, 'side', [1, 0, 0])
  if (dx > 0) offer((CHAMBER.right - ox) / dx, 'side', [-1, 0, 0])
  if (dz < 0) {
    const middle = Math.abs(ox + dx * ((-360 - oz) / dz)) < 300
    offer(((middle ? -360 : CHAMBER.rear) - oz) / dz, 'rear', [0, 0, 1])
  } else if (dz > 0) {
    const t = (CHAMBER.front - oz) / dz,
      x = ox + t * dx,
      y = oy + t * dy
    if (x < -353 || x > 250 || y < 825) offer(t, 'front', [0, 0, -1])
    else {
      const glassT = (GLASS.z - oz) / dz,
        localX = ox + glassT * dx + doorTravel(door)
      if (localX >= -386 && localX <= 283) offer(glassT, 'door', [0, 0, -1])
    }
  }
  if (dy < 0) {
    // The two stainless trays slope towards the center trough.
    const side = p.x > 393 ? 1 : p.x < -380 ? -1 : 0
    const c = side === 0 ? CHAMBER.floor : 589 - (side > 0 ? 597 : 692) * 0.224
    const t = (c + 0.224 * side * ox - oy) / (dy - 0.224 * side * dx)
    if (Math.abs(oz + t * dz) < 500) offer(t, 'tray', [-side * 0.219, side ? 0.976 : 1, 0])
  }
  if (!hit) return
  const [nx, ny, nz] = hit.normal
  p.x = hit.x + nx * 0.8
  p.y = hit.y + ny * 0.8
  p.z = hit.z + nz * 0.8
  if (nx) p.vx *= -0.23
  if (nz) p.vz *= -0.23
  p.vy *= ny ? -0.12 : 0.55
  return hit
}

export function washMark(hit: WallImpact, wetSeconds: number, auger: number, dt: number) {
  if (hit.surface === 'tray') {
    if (auger) hit.x -= auger * dt * 180
    else if (wetSeconds > 0 && Math.abs(hit.x) > 400) {
      const slide = Math.min(Math.abs(hit.x) - 400, dt * 21)
      hit.x -= Math.sign(hit.x) * slide
      hit.y -= slide * 0.224
    }
    return Math.abs(hit.x) > 1000 || wetSeconds >= 28
  }
  if (wetSeconds <= 0) return false
  hit.y -= dt * (hit.surface === 'door' ? 16 : 6)
  return wetSeconds >= (hit.surface === 'door' ? 9 : 18) || hit.y < CHAMBER.floor
}
