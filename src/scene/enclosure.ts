import * as T from 'three'
import { windowWetness } from './flow'
import { SMM } from '../cnc/machine'
import {
  group,
  box,
  profile,
  cylinder,
  bolt,
  decal,
  m,
  batch,
  tube,
  contact,
  metal,
  ring,
  canvasMap,
  type XYZ,
} from './parts'
import { modelBadge, emblem } from './labels'
import { cabinetKeys, cabinetMonitor, type MachineState } from './monitor'

// Soft occlusion at joints where the narrow overhangs are sub-pixel from afar.
function shadowBelow(g: T.Group, w: number, h: number, x: number, y: number, z: number, alpha = 0.56) {
  const map = canvasMap(128, 64, (c) => {
    const image = c.createImageData(128, 64)
    for (let row = 0; row < 64; row++)
      for (let col = 0; col < 128; col++) {
        const a = Math.min(1, Math.min(127 - col, col) / (2 + row * 0.16))
        image.data[(row * 128 + col) * 4 + 3] = 255 * alpha * (1 - row / 64) ** 2.2 * a
      }
    c.putImageData(image, 0, 0)
  })
  return decal(g, map, w, h, x, y - h / 2, z, false)
}
function windowFilm(g: T.Group, x: number, y: number, z: number, w: number, h: number) {
  const map = canvasMap(512, 512, (c) => {
    const edge = c.createRadialGradient(252, 249, 145, 252, 249, 335)
    edge.addColorStop(0, '#22476200')
    edge.addColorStop(1, '#0615216e')
    c.fillStyle = edge
    c.fillRect(0, 0, 512, 512)
    const shine = c.createLinearGradient(0, 0, 510, 265)
    ;[
      [0, '#c8e2ef28'],
      [0.16, '#e4f6ff29'],
      [0.17, '#e5f6ff08'],
      [0.4, '#fff0'],
      [0.61, '#e9faff12'],
      [0.615, '#e9faff26'],
      [0.71, '#e9faff26'],
      [0.72, '#e9faff00'],
      [1, '#e9faff0a'],
    ].forEach(([a, b]) => shine.addColorStop(Number(a), String(b)))
    c.fillStyle = shine
    c.fillRect(0, 0, 512, 512)
    const seal = c.createLinearGradient(0, 0, 0, 80)
    seal.addColorStop(0, '#04151c99')
    seal.addColorStop(1, '#19202b00')
    c.fillStyle = seal
    c.fillRect(0, 0, 512, 80)
  })
  decal(g, map, w, h, x, y, z, false)
}
// All dimensions in mm. World +Y is elevation and +Z is toward the
// operator. The spindle centerline is X=Z=0. MLD pages 1–3 and the
// redesign brochure constrain the silhouettes and accessory positions.
const { layout } = SMM
const leftEdge = -1005,
  rightEdge = 790
const front = layout.spindleDepth,
  rear = front - layout.shellDepth
const doorL = -355,
  doorR = doorL + layout.doorOpening + 72

function tank(g: T.Group) {
  // 45-gallon external roll-out tank, sloped front, casters and filters.
  const pan = group(g, -753, 0, -174)
  box(pan, m.carbon, 678, 142, 1760, 0, 148, -25, 8)
  box(pan, m.dark, 676, 18, 1870, 0, 89, 0, 5)
  box(pan, m.gunmetal, 604, 12, 1480, 0, 222, -90, 2)
  box(pan, m.black, 560, 8, 730, 0, 229, 240, 2)
  for (const sign of [-1, 1]) {
    const x = sign * 338
    box(pan, m.dark, 9, 158, 1850, x, 162, 0, 2)
    box(pan, m.gunmetal, 30, 10, 1844, x, 243, 0, 2)
    for (const z of [-783, 780]) {
      cylinder(pan, m.black, 49, 40, x * 0.76, 49, z).rotation.z = Math.PI / 2
      cylinder(pan, m.steel, 22, 47, x * 0.76, 49, z).rotation.z = Math.PI / 2
      for (const n of [-1, 1]) box(pan, m.satin, 6, 59, 19, x * 0.76 + n * 26, 72, z, 3)
    }
    box(pan, m.gunmetal, 25, 113, 80, sign * 186, 160, 815, 3)
    bolt(pan, sign * 186, 153, 857)
  }
  box(pan, m.carbon, 690, 89, 15, 0, 132, 914, 2)
  box(pan, m.satin, 676, 7, 18, 0, 225, 853, 2)
  for (let i = 0; i < 23; i++) box(pan, m.dark, 5, 7, 182, 12 * i - 132, 228, 726)
  // Reservoir extends across the back. Pump and washdown plumbing.
  box(g, m.dark, 1330, 190, 458, -428, 159, -1055, 8)
  box(g, m.gunmetal, 1332, 23, 462, -426, 256, -1055, 3)
  for (const x of [-948, -749]) {
    cylinder(g, m.carbon, 73, 215, x, 373, -1148)
    cylinder(g, m.blue, 67, 22, x, 491, -1148)
    cylinder(g, m.satin, 32, 48, x, 517, -1148)
    for (let i = 0; i < 12; i++) {
      const a = (i * Math.PI) / 6
      box(g, m.black, 6, 170, 8, x + 72 * Math.sin(a), 378, -1148 + 72 * Math.cos(a))
    }
    tube(g, m.rubber, 14, [
      [x, 503, -1149],
      [x, 634, -1148],
      [-685, 708, -890],
      [-500, 646, -489],
    ])
  }
  tube(g, m.blue, 9, [
    [-928, 493, -1109],
    [-927, 557, -917],
    [-862, 429, -486],
    [-690, 316, -160],
    [-658, 404, 51],
  ])
  // Left discharge opening and elbow.
  const chute = group(g, -1040, 0, 443)
  cylinder(chute, m.dark, 87, 330, 56, 415, 0).rotation.z = Math.PI / 2
  box(chute, m.dark, 183, 145, 190, -74, 471, 0, 14).rotation.z = -0.73
  box(chute, m.dark, 211, 15, 232, -114, 619, 0, 3)
  box(chute, m.carbon, 211, 16, 227, -114, 451, 0, 3)
  for (const z of [-111, 111]) box(chute, m.base, 211, 168, 12, -114, 535, z, 2)
  box(chute, m.rubber, 12, 149, 214, -21, 532, 0)
}

function plinth(parent: T.Group) {
  const g = group(parent)
  // Narrow cast pedestal below the wide sheet-metal pan.
  box(g, m.cast, 700, 203, 1130, 0, 196, -87, 24)
  box(g, m.dark, 727, 44, 1152, 0, 100, -77, 9)
  for (const sign of [-1, 1]) {
    const x = sign * 323.5
    for (const z of [-566.5, 424.5]) {
      cylinder(g, m.satin, 26, 62, x, 45, z, 67)
      cylinder(g, m.rubber, 67, 11, x, 6, z)
      cylinder(g, m.gunmetal, 16, 87, x, 94, z)
      cylinder(g, m.chrome, 31, 17, x, 84, z, 31, 6)
    }
    profile(
      g,
      m.carbon,
      [
        [-72, 0],
        [72, 0],
        [35, 99],
        [-35, 99],
      ],
      6,
      sign * 160,
      171,
      482,
      3,
    )
    box(g, m.cast, 74, 107, 850, sign * 291, 315, -68, 6)
  }
  box(g, m.carbon, 1587, 93, 1023, -103, 351, 59, 6)
  box(g, m.base, 1590, 165, 1040, -103, 475, 66, 5)
  for (let i = 0; i < 9; i++) bolt(g, -870 + i * 191, 364, 572)
  profile(
    g,
    m.enamel,
    [
      [leftEdge, 704],
      [leftEdge + 103, 563],
      [rightEdge - 103, 563],
      [rightEdge, 704],
    ],
    layout.shellDepth - 8,
    0,
    0,
    (front + rear) / 2,
    3,
  )
  box(g, m.rubber, 1588, 6, 1030, -102, 558, 78)
  box(g, m.carbon, 148, 164, 60, -615, 324, 536, 5)
  cylinder(g, m.dark, 59, 99, 747, 448, 444).rotation.z = Math.PI / 2
  cylinder(g, m.gunmetal, 51, 18, 802, 448, 444).rotation.z = Math.PI / 2
  for (let i = 0; i < 11; i++) box(g, m.black, 5, 75, 4, 701 + 9 * i, 447, 500)
  tank(g)
  // Column and rear electrical enclosure.
  box(g, m.cast, 631, 1598, 391, 0, 1097, -625, 34)
  box(g, m.dark, 345, 180, 300, 8, 1950, -659, 12)
  box(g, m.wall, 958, 1438, 295, 45, 1200, -976, 12)
  box(g, m.enamel, 940, 1413, 17, 45, 1200, -1126, 4)
  box(g, m.dark, 128, 344, 38, 373, 1218, -1142, 8)
  box(g, m.red, 45, 111, 42, 373, 1205, -1168, 4)
  box(g, m.steel, 203, 243, 238, 311, layout.changerHeight - 109, -978, 4)
  for (let i = 0; i < 14; i++) {
    box(g, m.carbon, 307, 6, 2, -146, 1456 + 12 * i, -1136)
    box(g, m.dark, 146, 6, 3, 310, 1994 + 10 * i, -1098)
  }
  box(g, m.enamel, 154, 1220, 288, 558, 1151, -601, 6)
  box(g, m.satin, 21, 1192, 282, 639, 1151, -601, 3)
  for (const y of [673, 1506]) bolt(g, 652, y, -639, 8, 'right')
  batch(g)
}
function side(g: T.Group, sign: number) {
  const x = sign === 1 ? rightEdge - 14 : leftEdge + 14
  const panel = group(g, x, 0, (front + rear) / 2)
  panel.rotation.y = (sign * Math.PI) / 2
  const { windowBottom: lo, windowTop: hi, shellDepth: d, shellHeight: h } = layout
  const cy = (lo + hi) / 2
  // Tall side glazing and guides. The optional automatic lift isn't driven.
  box(panel, m.enamel, d, lo - 701, 28, 0, (701 + lo) / 2, 0, 3)
  box(panel, m.enamel, d, h - hi, 28, 0, (hi + h) / 2, 0, 4)
  for (const n of [-1, 1]) {
    const w = (d - 583) / 2
    box(panel, m.enamel, w, hi - lo + 3, 28, (n * (d - w)) / 2, cy, 0, 3)
    box(panel, m.satin, 16, hi - lo + 12, 32, n * 296, cy, 1, 2)
    box(panel, m.rubber, 10, hi - lo, 20, n * 286, cy, 6, 2)
    for (const y of [728, 950, 1312, 1620, 1753]) bolt(panel, n * (d / 2 - 24), y, 15)
  }
  box(panel, m.glass, 567, hi - lo, 9, 0, cy, 4, 2)
  windowFilm(panel, 0, cy, 10, 567, hi - lo)
  for (const y of [lo, hi]) box(panel, m.satin, 590, 17, 18, 0, y, 13, 2)
  // Bottom lift handle and side trim.
  box(panel, m.enamel, 548, 52, 18, 0, lo + 49, 16, 3)
  tube(panel, m.satin, 10, [
    [-75, lo + 52, 20],
    [-70, lo + 52, 61],
    [70, lo + 52, 61],
    [75, lo + 52, 20],
  ])
  box(panel, m.enamel, 352, 55, 41, 0, hi + 87, 24, 3)
  for (const n of [-1, 1]) bolt(panel, n * 151, hi + 88, 46)
  box(panel, m.wall, d, 12, 38, 0, h - 7, 0, 2)
  // Top panel with a central cutout for the moving head and SMTC.
  if (sign > 0) {
    box(g, m.enamel, rightEdge - 212, 18, d - 35, (rightEdge + 212) / 2, h - 12, (front + rear) / 2, 4)
    const cap = box(g, m.satin, 168, 8, 168, 570, h, 120, 26)
    cap.rotation.y = Math.PI / 4
    for (const z of [-371, 26, 322, 542]) bolt(g, 768, h, z, 5, 'top')
  } else {
    box(g, m.enamel, 799, 18, 280, -605, h - 12, front - 144, 3)
    box(g, m.enamel, 94, 18, d, -958, h - 12, (front + rear) / 2, 3)
    for (const x of [-362, -758, -967]) bolt(g, x, h, 561, 5, 'top')
  }
}

function frontSides(g: T.Group) {
  const h = layout.shellHeight
  for (const [a, b] of [
    [leftEdge, doorL],
    [doorR, rightEdge],
  ]) {
    const x = (a + b) / 2,
      w = b - a
    box(g, m.enamel, w, h - 702, 41, x, (h + 702) / 2, front - 21, 4)
    box(g, m.enamel, w, 120, 76, x, 684, front - 41, 3)
    for (const px of [a + 23, b - 23]) {
      for (const y of [780, 1334, 1736]) bolt(g, px, y, front, 4)
    }
    box(g, m.wall, 8, h - 707, 47, b === doorL ? b - 3 : a + 3, (h + 707) / 2, front - 28, 2)
  }
  const cx = (doorL + doorR) / 2,
    w = doorR - doorL
  box(g, m.carbon, w, 278, 85, cx, 697, front - 39, 4)
  box(g, m.satin, w, 32, 113, cx, 836, front - 49, 2)
  box(g, m.gunmetal, w, 9, 68, cx, 856, front - 53, 1)
  box(g, m.carbon, w, 45, 83, cx, h - 24, front - 49, 3)
  box(g, m.base, w + 4, 8, 95, cx, h - 49, front - 56, 2)
  box(g, m.dark, w, 21, 286, cx, h - 12, front - 143, 3)
  for (const x of [doorL + 25, cx, doorR - 25]) bolt(g, x, h - 21, front - 5)
  box(g, m.carbon, 62, 72, 79, 213, h + 28, front - 43, 4)
  box(g, m.gunmetal, 26, 31, 45, 213, h + 12, front, 3)
  bolt(g, 213, h + 13, front + 24, 6)
  // Left accessory rack with 5, 4, 4 and 3 tapered sockets.
  const rackX = -724
  decal(g, modelBadge(), 229, 222, -859, 1658, front + 1)
  shadowBelow(g, 501, 104, rackX, 1440, front + 1)
  shadowBelow(g, 485, 171, rackX, 976, front + 1, 0.42)
  shadowBelow(g, 450, 86, rackX, 709, front + 1)
  const shelf = profile(
    g,
    m.enamel,
    [
      [-241, -157],
      [241, -157],
      [241, 49],
      [163, 157],
      [-163, 157],
      [-241, 49],
    ],
    98,
    rackX,
    1499,
    front + 157,
    3,
  )
  shelf.geometry.translate(0, 0, -49)
  shelf.position.z += 49
  shelf.rotateX(Math.PI / 2)
  for (let i = 0; i < 4; i++) {
    const n = [5, 4, 4, 3][i]
    for (let j = 0; j < n; j++) {
      const x = rackX + 80 * (j - (n - 1) / 2)
      const z = front + 51 + i * 75
      cylinder(g, m.gunmetal, 32, 4, x, 1551, z)
      cylinder(g, m.rubber, 27, 4, x, 1552, z)
    }
  }
  const shelfY = 974
  box(g, m.satin, 483, 27, 336, rackX, shelfY, front + 168, 3)
  box(g, m.enamel, 483, 19, 336, rackX, 705, front + 168, 3)
  box(g, m.enamel, 483, 37, 13, rackX, 716, front + 329.5, 3)
  for (const n of [-1, 1]) {
    const x = rackX + 235 * n
    profile(
      g,
      m.enamel,
      [
        [-155, 0],
        [155, 0],
        [155, 182],
        [94, 182],
        [-155, 46],
      ],
      9,
      x,
      709,
      front + 156,
      3,
    ).rotateY(Math.PI / 2)
    box(g, m.enamel, 13, 96, 336, x, shelfY - 49, front + 168, 3)
    bolt(g, x, 955, front + 337, 4)
  }
  // Side latch, washdown line and right accessory ledge.
  box(g, m.dark, 55, 96, 27, -984, 1192, front + 18, 3)
  cylinder(g, m.black, 11, 126, -951, 1223, front + 43).rotation.z = -1.03
  box(g, m.gunmetal, 46, 80, 24, -427, 862, front + 16, 3)
  tube(g, m.rubber, 9, [
    [-426, 860, front + 32],
    [-407, 760, front + 50],
    [-328, 520, front + 50],
    [-350, 379, front + 83],
  ])
  const coil: XYZ[] = []
  for (let j = 0; j < 155; j++)
    coil.push([-350 + Math.cos(j * 0.63) * 32, 386 - j * 1.5, front + 83 + Math.sin(j * 0.63) * 32])
  tube(g, m.rubber, 7, coil, 216)
  tube(g, m.rubber, 8, [
    coil.at(-1)!,
    [-426, 145, front + 80],
    [-530, 169, front + 46],
    [-567, 303, front - 20],
  ])
  box(g, m.satin, 212, 25, 163, 503, 826, front + 79, 3)
  for (let i = 0; i < 4; i++) cylinder(g, m.dark, 16, 4, 427 + 50 * i, 840, front + 96)
  shadowBelow(g, 238, 70, 503, 815, front + 1)
  shadowBelow(g, 445, 129, 548, 1162, front + 1, 0.25)
  tube(g, m.rubber, 9, [
    [328, 1152, 675],
    [329, 695, 725],
    [365, 173, 766],
    [452, 147, 777],
    [494, 442, 752],
    [416, 774, 744],
  ])
  box(g, m.carbon, 24, 142, 28, 405, 859, 744, 6).rotation.z = 0.19
  cylinder(g, m.satin, 9, 89, 409, 964, 745)
}

function makeDoor(parent: T.Group) {
  const d = group(parent)
  const x = (doorL + doorR) / 2,
    z = front - 82
  // Single sliding door. Latch and pull handle stay at its right edge.
  box(d, m.glass, 486, 732, 12, x, 1292, z)
  windowFilm(d, x, 1292, z + 8, 482, 718)
  for (const n of [-1, 1]) {
    box(d, m.dark, 76, 896, 54, x + n * 276, 1299, z, 4)
    box(d, m.rubber, 13, 767, 30, x + n * 235, 1291, z + 10, 3)
    for (const y of [889, 1115, 1475, 1719]) bolt(d, x + n * 270, y, z + 29, 4)
  }
  for (const y of [895, 1695]) {
    box(d, m.dark, 540, 86, 54, x, y, z, 5)
    box(d, m.rubber, 479, 11, 26, x, y + (y < 1100 ? 45 : -45), z + 7, 2)
  }
  box(d, m.carbon, 13, 881, 23, doorR - 8, 1296, z + 20, 2)
  const handle = doorR - 45
  for (const y of [990, 1304]) {
    cylinder(d, m.carbon, 27, 21, handle, y, z + 32).rotation.x = Math.PI / 2
    cylinder(d, m.chrome, 22, 12, handle, y, z + 49).rotation.x = Math.PI / 2
  }
  tube(d, m.chrome, 16, [
    [handle, 990, z + 42],
    [handle, 990, z + 108],
    [handle, 1022, z + 141],
    [handle, 1100, z + 141],
    [handle, 1250, z + 141],
    [handle, 1290, z + 129],
    [handle, 1304, z + 98],
    [handle, 1304, z + 43],
  ])
  batch(d)
  d.userData.action = 'door'
  return d
}

export function windowSplash(door: T.Group, frame?: [number, number, number, number, number]) {
  // Accumulated spray moves with the door. Generate the droplet mask once,
  // then change its opacity without uploading textures at every frame.
  const map = canvasMap(512, 768, (c) => {
    let seed = 5439
    const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
    for (let i = 0; i < 1350; i++) {
      const x = random() * 512,
        y = Math.sqrt(random()) * 757
      const r = 0.44 + random() ** 5 * 3.6
      if (r > 2.9) {
        const h = random() * 62
        const streak = c.createLinearGradient(x, y - h, x, y)
        streak.addColorStop(0, '#bad7f300')
        streak.addColorStop(1, '#b7dcf470')
        c.fillStyle = streak
        c.fillRect(x - r * 0.5, y - h, r, h)
      }
      const g = c.createRadialGradient(x - r * 0.35, y - r * 0.45, 0, x, y, r)
      g.addColorStop(0, '#ffffffff')
      g.addColorStop(0.42, '#e4f8ff94')
      g.addColorStop(0.83, '#102a459a')
      g.addColorStop(1, '#bfdffe44')
      c.fillStyle = g
      c.beginPath()
      c.ellipse(x, y, r, r * 1.16, 0, 0, Math.PI * 2)
      c.fill()
    }
  })
  const f = frame ?? [458, 705, (doorL + doorR) / 2, 1292, front - 73]
  const drops = decal(door, map, f[0], f[1], f[2], f[3], f[4], false)
  drops.renderOrder = 1
  const streak = canvasMap(24, 128, (c) => {
    const g = c.createLinearGradient(0, 0, 0, 119)
    g.addColorStop(0, '#d3e9ff00')
    g.addColorStop(0.85, '#c7e7ff8a')
    g.addColorStop(1, '#91bcdfda')
    c.fillStyle = g
    c.beginPath()
    c.moveTo(11, 0)
    c.quadraticCurveTo(13, 66, 6, 119)
    c.lineTo(17, 119)
    c.closePath()
    c.fill()
    const head = c.createRadialGradient(9, 115, 0.5, 12, 119, 9)
    head.addColorStop(0, '#ffffff')
    head.addColorStop(0.56, '#bfdef9ee')
    head.addColorStop(0.89, '#25465ea5')
    head.addColorStop(1, '#a4d1f000')
    c.fillStyle = head
    c.fillRect(2, 110, 20, 18)
  })
  const trails = new T.InstancedMesh(
    new T.PlaneGeometry(1, 1),
    new T.MeshBasicMaterial({
      map: streak,
      transparent: true,
      depthWrite: false,
    }),
    46,
  )
  trails.visible = false
  trails.renderOrder = 2
  trails.frustumCulled = false
  trails.instanceMatrix.setUsage(T.DynamicDrawUsage)
  door.add(trails)
  const drop = new T.Object3D()
  let drain = 0
  let wet = 0,
    clean = 0,
    last = performance.now()
  return (s: MachineState) => {
    const now = performance.now(),
      dt = Math.min(1, (now - last) / 1000)
    last = now
    if (s.cleanup !== clean) {
      clean = s.cleanup
      wet = drain = 0
    }
    const flow = s.modal.coolant && !s.isGraphics && s.powered && !s.emergency && !s.doorOpen
    wet = windowWetness(wet, flow, dt)
    trails.visible = wet > 0.02
    if (trails.visible) {
      drain += dt * wet
      trails.material.opacity = wet * 1.45
      for (let i = 0; i < 46; i++) {
        const seed = (i * 0.618034) % 1
        const phase = (i * 0.396 + drain * (0.1 + seed * 0.21)) % 1
        const w = (0.6 + Math.sin(phase * Math.PI) * 0.7) * (0.7 + seed)
        drop.position.set(
          f[2] + (seed - 0.5) * (f[0] - 16) + Math.sin(phase * 9 + i) * 1.1,
          f[3] + (0.5 - phase) * (f[1] - 108),
          f[4] + 0.12,
        )
        drop.scale.set(5 * w, Math.min(100, 45 * w), 1)
        drop.updateMatrix()
        trails.setMatrixAt(i, drop.matrix)
      }
      trails.instanceMatrix.needsUpdate = true
    }
    drops.visible = wet > 0
    drops.material.opacity = wet
    return wet > 0
  }
}

export function machinePanel(parent: T.Group, step = false) {
  const g = group(parent, 540, 1468, 810)
  if (step) {
    // Rev 2 pendant shell and hinges are solids 56–58. Its front plane
    // is Z1256.79, center X537.7 Y910.38 in the machine STEP.
    g.position.set(537.7, 1461.64, 755.7)
    g.scale.setScalar(1.04)
    box(g, m.carbon, 459, 505, 4, 0, 0, 0, 2)
  } else {
    g.rotation.y = -0.07
    g.scale.setScalar(0.98)
    box(g, m.enamel, 456, 499, 182, 0, 0, -122, 8)
    box(g, m.satin, 456, 492, 44, 0, 0, -20, 6)
    box(g, m.gunmetal, 464, 499, 17, 0, 0, -49, 6)
    box(g, m.enamel, 64, 488, 128, -180, 1, -211, 5)
    box(g, m.enamel, 132, 64, 194, -175, 211, -170, 6)
  }
  box(g, m.black, 302, 223, 16, 54, 107, 7, 6)
  for (const x of [-217, 217]) for (const y of [-230, -137, 97, 232]) bolt(g, x, y, 4)
  const face = canvasMap(192, 192, (c) => {
    c.beginPath()
    c.arc(93, 98, 82, 0, 2 * Math.PI)
    c.fillStyle = '#a20016'
    c.fill()
    c.strokeStyle = '#60656a'
    c.lineWidth = 10
    c.stroke()
    emblem(c, 0, 35, 182)
  })
  decal(g, face, 85, 85, -162, 195, 5)
  const button = (x: number, y: number, r: number, mat: T.Material) => {
    cylinder(g, m.chrome, r + 5, 11, x, y, 9).rotation.x = Math.PI / 2
    cylinder(g, mat, r, 14, x, y, 15).rotation.x = Math.PI / 2
  }
  const green = metal(0x169757, 0.3, 0.28)
  for (const y of [113, -211]) {
    button(-188, y, 13, green)
    button(-131, y, 13, m.red)
  }
  cylinder(g, metal(0xffc824, 0.1), 32, 15, -161, 30, 13).rotation.x = Math.PI / 2
  button(-161, -93, 38, m.satin)
  ring(g, m.gunmetal, 32, 3, -161, -93, 23)
  decal(g, cabinetKeys(), 307, 199, 56, -132, 5)
  for (let i = 0; i < 3; i++) cylinder(g, m.gunmetal, 27, 13, 171, 254 + i * 13, step ? -40 : -78)
  const beacon = new T.MeshStandardMaterial({ color: 0x4da778, emissive: 0x17ef80, emissiveIntensity: 0.85 })
  cylinder(g, beacon, 27, 62, 171, 315, step ? -40 : -78)
  cylinder(g, m.satin, 27, 8, 171, 349, step ? -40 : -78)
  // Coiled cord and hook.
  const points: XYZ[] = []
  for (let j = 0; j < 134; j++) points.push([-248 + Math.cos(j) * 7, 72 - j * 3, -10 + Math.sin(j) * 7])
  tube(g, m.rubber, 3, points, 180)
  box(g, m.dark, 36, 150, 55, -245, 152, -39, 12)
  batch(g)
  g.userData.action = 'panel'
  const stop = group(g, -161, 30)
  cylinder(stop, m.red, 24, 36, 0, 0, 35).rotation.x = Math.PI / 2
  ring(stop, m.red, 20, 4, 0, 0, 53)
  batch(stop)
  const handle = group(g, -161, -93)
  cylinder(handle, m.chrome, 6, 31, -18, -18, 39).rotation.x = Math.PI / 2
  const lcd = cabinetMonitor()
  decal(g, lcd.map, 284, 207, 54, 107, 16, false)
  return (s: MachineState) => {
    const flash = performance.now() % 1000 < 500
    const color = !s.powered
      ? 0
      : s.alarm || s.emergency
        ? flash
          ? 0xff2211
          : 0
        : (s.running && !s.isGraphics) || (s.status === 'hold' && flash)
          ? 0x00cb48
          : 0
    beacon.emissive.setHex(color)
    beacon.color.setHex(color || 0x6b777a)
    stop.position.z = s.emergency ? -12 : 0
    handle.rotation.z = (-s.wheel * Math.PI) / 50
    lcd.update(s)
  }
}

export function enclosure(parent: T.Group) {
  const g = group(parent)
  const shell = group(g)
  plinth(g)
  side(shell, 1)
  side(shell, -1)
  frontSides(shell)
  batch(shell)
  contact(g, 2670, 2140, 0, 4, -30, 0.34, 0.61)
  contact(g, 1890, 1450, 0, 5, 80, 0.65, 0.38)
  contact(g, 1490, 1100, 0, 5, -680, 0.38, 0.36)
  const door = makeDoor(g)
  const splash = windowSplash(door)
  const update = machinePanel(g)
  return {
    group: g,
    update(s: MachineState) {
      const t = s.door * s.door * (3 - 2 * s.door)
      door.position.x = -layout.doorOpening * t
      if (g.visible) update(s)
      return splash(s) && g.visible
    },
  }
}
