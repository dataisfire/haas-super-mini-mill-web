import { clamp, type Blank, type WindowSide } from '../cnc/machine'
import type { Controller } from '../cnc/controller'
import { FRONT, GLASS, SIDE, doorTravel, windowLift } from './accessGeometry'
export { GLASS, doorTravel } from './accessGeometry'

// Inner glass faces in world millimetres. Account for the adjacent fixed
// sheet separately, since the glazing sits on the outside of the side wall.
export const CHAMBER = {
  left: SIDE.left.face - SIDE.left.offset + SIDE.thickness / 2,
  right: SIDE.right.face + SIDE.right.offset - SIDE.thickness / 2,
  rear: -409,
  front: FRONT.fixed,
  floor: 475,
  ceiling: 1760,
} as const
export type FlyingChip = { x: number; y: number; z: number; vx: number; vy: number; vz: number }
export type WallImpact = {
  x: number
  y: number
  z: number
  normal: [number, number, number]
  surface: 'side' | 'rear' | 'door' | 'front' | 'tray'
  doorOffset?: number
  windowSide?: WindowSide
  liftOffset?: number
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
export function stepChip(
  p: FlyingChip,
  seconds: number,
  door = 0,
  windows?: Controller['windows'],
): WallImpact | undefined {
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
  function offer(t: number, surface: WallImpact['surface'], normal: WallImpact['normal'], side?: WindowSide) {
    if (t < 0 || t > 1 || t >= best) return
    const x = ox + t * dx,
      y = oy + t * dy,
      z = oz + t * dz
    if (y < CHAMBER.floor - 0.001 || y > CHAMBER.ceiling) return
    best = t
    hit = { x, y, z, normal, surface }
    if (surface === 'door') hit.doorOffset = doorTravel(door)
    if (side) {
      hit.windowSide = side
      hit.liftOffset = windowLift(windows?.[side].lift ?? 0)
    }
  }
  if (dx) {
    const name = dx > 0 ? 'right' : 'left'
    const { center, face, sign } = SIDE[name]
    const fixedT = (face - sign * 1.9 - ox) / dx,
      glassT = (CHAMBER[name] - ox) / dx
    const y = oy + dy * fixedT
    if (y < SIDE.bottom || y > SIDE.top || Math.abs(oz + dz * fixedT - center) > SIDE.width / 2) {
      offer(fixedT, 'side', [-sign, 0, 0])
    } else {
      const h = oy + dy * glassT
      if (
        h >= SIDE.bottom - SIDE.overlap + windowLift(windows?.[name].lift ?? 0) &&
        h <= SIDE.top &&
        Math.abs(oz + dz * glassT - center) <= SIDE.blankWidth / 2
      ) {
        offer(glassT, 'side', [-sign, 0, 0], name)
      }
    }
  }
  if (dz < 0) {
    const middle = Math.abs(ox + dx * ((-360 - oz) / dz)) < 300
    offer(((middle ? -360 : CHAMBER.rear) - oz) / dz, 'rear', [0, 0, 1])
  } else if (dz > 0) {
    const t = (CHAMBER.front - oz) / dz,
      x = ox + t * dx,
      y = oy + t * dy
    if (x < FRONT.left || x > FRONT.right || y < FRONT.bottom || y > FRONT.top) offer(t, 'front', [0, 0, -1])
    // Test the rear frame and glass independently of the stationary face.
    // An open door can still intercept a chip inside the left pocket.
    const shift = doorTravel(door)
    const frameT = (FRONT.back - oz) / dz,
      fx = ox + dx * frameT + shift,
      fy = oy + dy * frameT
    const onGlass = (x: number, y: number) =>
      Math.abs(x - GLASS.x) <= GLASS.blankWidth / 2 && Math.abs(y - GLASS.y) <= GLASS.blankHeight / 2
    if (
      fx >= FRONT.left - FRONT.overlap &&
      fx <= FRONT.right &&
      fy >= FRONT.bottom &&
      fy <= FRONT.top &&
      !onGlass(fx, fy)
    )
      offer(frameT, 'door', [0, 0, -1])
    const glassT = (GLASS.z - oz) / dz
    if (onGlass(ox + dx * glassT + shift, oy + dy * glassT)) offer(glassT, 'door', [0, 0, -1])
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
  const bottom =
    hit.surface === 'door'
      ? FRONT.bottom
      : hit.windowSide
        ? SIDE.bottom - SIDE.overlap + (hit.liftOffset ?? 0)
        : CHAMBER.floor
  return wetSeconds >= (hit.surface === 'door' || hit.windowSide ? 9 : 18) || hit.y < bottom
}
