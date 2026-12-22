import { SMM } from '../cnc/machine'

const { layout } = SMM
// World millimetres, +Y up, +Z toward the operator. The Rev 2 jamb
// folds start at Z571.5. Only the pull projects beyond that return.
export const FRONT = {
  left: -353.3,
  right: 249.9,
  bottom: 852,
  top: 1738,
  back: 534.5,
  face: 566,
  jamb: 571.5,
  fixed: 593.8,
  pullInset: 35,
  pullRadius: 25,
  overlap: 15,
} as const
export const GLASS = {
  x: (FRONT.left + FRONT.right) / 2,
  y: 1292,
  z: 550,
  width: 458,
  height: 705,
  blankWidth: 517,
  blankHeight: 827,
  thickness: 5,
} as const
export const eased = (t: number) => t * t * (3 - 2 * t)
export const doorTravel = (t: number) => layout.doorOpening * eased(t)

// STEP solid 40 is exported with the door parked. Center its folded
// roof panel over the simulator jambs and seat it behind the door.
export const roofMount = {
  x: GLASS.x - (-880.614 - 246.613) / 2,
  z: 0,
}

// Manual sash on exterior guides, clear of the folded lintel and roof.
// The MLD opening is smaller than the glazing blank on both sides.
export const SIDE = {
  left: { face: -985.5, center: 3.45, sign: -1, offset: 37.5 },
  right: { face: 780.5, center: 0.9, sign: 1, offset: 37.5 },
  bottom: layout.windowBottom,
  top: layout.windowTop,
  width: layout.windowWidth,
  blankWidth: 647.7,
  blankHeight: 914.4,
  thickness: 4.5,
  overlap: 11,
  pullTop: 75,
  stopGap: 6,
} as const
export const windowLift = (t: number) => (SIDE.top - SIDE.bottom - SIDE.pullTop - SIDE.stopGap) * eased(t)

// Rev 2 left window, part 10000244561. Use the outer face, bottom and
// mid-width of glass solid 45 to register the original pull and latch.
// The folded channel sits 11.33 mm below the nominal glass datum.
export const SIDE_PULL = {
  solids: [43, 44],
  origin: [-979.914, 262.396, 504.579],
  seat: SIDE.bottom - 1.5,
  lowerFold: 11.33,
  headerInside: 85,
  pocketHeight: 90,
  skin: SIDE.left.offset + SIDE.thickness / 2,
} as const

// Convert from the assembly axes to the moving window's local axes.
// The channel has a 5.08 mm gap with a 0.79 mm spring at the center.
export function sidePullMount() {
  const [x, y, z] = SIDE_PULL.origin
  return { x: -z, y: SIDE_PULL.seat - y, z: x + SIDE_PULL.skin + 0.05, angle: Math.PI / 2 }
}

// Fit the two return folds and adjacent locator cutouts of the automatic
// windows. Keep the sheet outline and the round locator profiles intact.
// The manual frames use the nominal MLD levels on both sides.
export function fitSideAperture(p: Float32Array, index: number, originY: number, originZ: number) {
  const right = index === 8
  const { center } = right ? SIDE.right : SIDE.left
  const lo = right ? 757.9 : 812.5,
    hi = right ? 1585.6 : 1563.4
  const half = right ? 292.1 : 290.25
  for (let i = 0; i < p.length; i += 3) {
    const y = p[i + 1] - originY,
      z = p[i + 2] - originZ - center
    if (Math.abs(z) > half + 42) continue
    if (y >= lo - 40 && y <= lo + 8) {
      // Keep the locator clear of the angled base bend after lowering the sill.
      const locator = Math.abs(z) > half + 1
      p[i + 1] += SIDE.bottom - lo + (locator ? 9 : 0)
    } else if (y >= hi - 1 && y <= hi + 16) p[i + 1] += SIDE.top - hi
    else continue
    if (Math.abs(z) <= half + 1) p[i + 2] += z * (SIDE.width / (2 * half) - 1)
  }
}
