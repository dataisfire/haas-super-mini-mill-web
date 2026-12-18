import * as T from 'three'
import type { Controller } from '../cnc/controller'
import { PROBE } from '../cnc/machine'
import { batch, box, cylinder, group, m, metal, profile, ring, canvasMap, decal } from './parts'

// Renishaw H-5514-8504 pp. 2-7–2-8 and 3-5–3-9. The local Z axis
// runs from the disc to the battery cap, Y is up from the T-slot.
export function toolSetter(parent: T.Group) {
  const g = group(parent, PROBE.baseX, 0, -PROBE.baseY)
  g.name = 'OTS · ½ AA'
  g.rotation.y = PROBE.rotation
  const stem = PROBE.x - PROBE.baseX
  const { pivotZ, discThickness } = PROBE
  const shell = metal(0x292e32, 0.38, 0.42)
  const knurl = metal(0x44494d, 0.4, 0.4)
  const cap = metal(0xbec5ca, 0.66, 0.32)
  const led = metal(0x161c21, 0.12, 0.24)
  led.toneMapped = false

  // Rear-slot T-nut and mounting foot. The X direction of the slot is
  // local Z after rotating the complete unit through ninety degrees.
  box(g, m.gunmetal, 15.8, 9, 26, 0, -21.5, 0, 0.5)
  cylinder(g, m.steel, 6, 30, 0, -9, 0)
  cylinder(g, m.satin, PROBE.baseRadius, 7, 0, 3.5, 0, PROBE.baseRadius, 72)
  cylinder(g, m.rubber, 30.9, 1, 0, 7.5, 0, 30.9, 72)
  cylinder(g, m.satin, PROBE.baseRadius, 6.4, 0, 11.2, 0, PROBE.baseRadius, 72)
  cylinder(g, m.gunmetal, 31, 0.6, 0, 14.7, 0, PROBE.baseRadius, 72)
  cylinder(g, shell, 21, 7, 0, 18.5, 0, 21, 56)
  cylinder(g, knurl, 22, 9, 0, 26.5, 0, 22, 56)
  cylinder(g, m.rubber, 20, 0.7, 0, 31.35, 0, 20, 56)
  for (const side of [-1, 1]) {
    const z = side * 25.6
    cylinder(g, m.gunmetal, 4.8, 4.7, 0, 17.35, z, 4.8, 24)
    cylinder(g, m.black, 2.5, 0.13, 0, 19.76, z, 2.5, 6)
    const screw = group(g, side * 21.9, 26.5, 0)
    screw.rotation.z = (-side * Math.PI) / 2
    cylinder(screw, m.steel, 2.5, 0.6)
    cylinder(screw, m.black, 1.4, 0.2, 0, 0.31, 0, 1.4, 6)
  }
  // Machined front housing with a radiused crown and fine ribs. The
  // optical module faces upwards in its neutral alignment position.
  const crown: [number, number][] = [
    [-18.8, 32.2],
    [18.8, 32.2],
    [25, 36.5],
  ]
  for (let i = 10; i >= -10; i--) crown.push([i * 2.5, 92.5 - 9.5 * (i / 10) ** 2])
  crown.push([-25, 36.5])
  profile(g, shell, crown, 30, 0, 0, 0, 0.5)
  for (let i = -13; i <= 13; i++) {
    if (i % 2 === 0) continue
    const z = i * 1.055
    for (const side of [-1, 1]) box(g, knurl, 0.24, 46, 0.42, side * 25.43, 59.6, z)
    for (let k = 2; k < crown.length - 1; k++) {
      const [a, b] = crown[k],
        [x, y] = crown[k + 1]
      if (x === a) continue
      const ridge = box(g, knurl, Math.hypot(x - a, y - b), 0.23, 0.43, (a + x) / 2, (b + y) / 2 + 0.48, z)
      ridge.rotation.z = Math.atan((y - b) / (x - a))
    }
  }
  // Extrude an angled battery-side housing through its width.
  const rear = group(g)
  rear.rotation.y = -Math.PI / 2
  profile(
    rear,
    shell,
    [
      [15.8, 36.4],
      [31.5, 36.4],
      [34.6, 39.5],
      [34.6, 80.9],
      [15.8, 92.4],
    ],
    42.4,
    0,
    0,
    0,
    0.35,
  )
  for (let i = -8; i <= 8; i++) {
    const x = i * 2.3
    const h = 43.5
    box(g, knurl, 0.5, h, 0.24, x, 59.4, 34.95)
  }
  const module = group(g, 0, 86.85, 25.2)
  module.rotation.x = Math.atan(11.5 / 18.8)
  box(module, m.gunmetal, 33, 0.75, 19, 0, 0, 0, 1)
  box(module, m.black, 27, 0.5, 14, 0, 0.55, 0, 0.7)
  for (const x of [-14.7, 14.7]) {
    cylinder(module, m.steel, 1.2, 0.4, x, 0.5, 0)
    cylinder(module, m.black, 0.65, 0.15, x, 0.78, 0, 0.65, 6)
  }
  for (const side of [-1, 1]) {
    for (const z of [-2.5, 2.5]) box(module, m.base, 2.6, 0.22, 2.5, side * 6, 0.9, z, 0.2)
  }
  cylinder(module, m.gunmetal, 1.65, 0.15, 0, 0.9, -2.6)
  cylinder(module, led, 2, 0.3, 0, 1, 2.4, 2, 28)
  const glass = metal(0x111820, 0.27, 0.12)
  glass.transparent = true
  glass.opacity = 0.15
  glass.depthWrite = false
  box(module, glass, 27, 0.18, 14, 0, 1.28, 0)

  const axial = (mat: T.Material, r: number, from: number, to: number, at: number, end = r) => {
    const part = cylinder(g, mat, end, to - from, 0, at, (to + from) / 2, r, 56)
    part.rotation.x = Math.PI / 2
    return part
  }
  // Battery axis and stylus break-stem axis have different elevations.
  axial(m.black, 19, 35, 46, 59.25)
  axial(m.rubber, 19.4, 46, 49.7, 59.25)
  axial(cap, 20, 49.7, 66.4, 59.25)
  axial(cap, 20, 66.4, PROBE.capOffset, 59.25, 18.5)
  for (let i = 0; i < 18; i++) {
    const a = (2 * Math.PI * i) / 18
    const rib = box(g, m.satin, 3.7, 1.2, 15.4, 20.15 * Math.sin(a), 59.25 + 20.15 * Math.cos(a), 58, 0.5)
    rib.rotation.z = -a
  }
  axial(m.satin, 14.8, -21.5, -15.5, pivotZ)
  axial(m.steel, 12.3, -25, -21.5, pivotZ)
  axial(m.satin, 10.8, -28.1, -25, pivotZ)
  axial(m.gunmetal, 6.2, -30.3, -28.1, pivotZ)
  axial(m.steel, 4.6, -32.6, -30.3, pivotZ)
  axial(m.rubber, 3.6, -35.6, -32.6, pivotZ)
  for (const side of [-1, 1]) {
    const port = group(g, side * 25.55, 68.75, 0)
    port.rotation.z = (side * -Math.PI) / 2
    cylinder(port, shell, 7.9, 0.15, 0, 0, 0, 7.9, 32)
    cylinder(port, m.black, 5, 0.35, 0, 0.22, 0)
    cylinder(port, m.gunmetal, 4, 0.18, 0, 0.49, 0, 4, 6)
  }
  batch(g)
  if (typeof document !== 'undefined') {
    const label = canvasMap(256, 144, (c) => {
      c.fillStyle = '#f4f4f6'
      c.font = 'bold 76px Arial'
      c.textAlign = 'center'
      c.fillText('OTS', 128, 80)
      c.font = '18px Arial'
      c.fillText('OPTICAL TOOL SETTER', 128, 110)
    })
    const plate = decal(g, label, 12, 7, -19.15, 59.25, 41)
    plate.rotation.y = -Math.PI / 2
  }
  const moving = group(g)
  // Break stem, captive link and the stylus support move as one.
  cylinder(moving, m.steel, 2.2, 5.2, 0, pivotZ, -38).rotation.x = Math.PI / 2
  cylinder(moving, m.satin, 5.2, 14, 0, pivotZ, stem, 5.2, 40)
  cylinder(moving, m.gunmetal, 3.5, 1.3, 0, pivotZ - 7.65, stem)
  cylinder(moving, m.steel, 3.7, 2.6, 0, pivotZ - 9.6, stem)
  ring(moving, m.black, 3.6, 0.48, 0, pivotZ, -36.7)
  for (const y of [pivotZ - 3.2, pivotZ + 3.2]) {
    const side = group(moving, -5.12, y, stem)
    side.rotation.z = Math.PI / 2
    cylinder(side, m.gunmetal, 2.1, 0.4)
    cylinder(side, m.rubber, 1.3, 0.28, 0, 0.21, 0, 1.3, 6)
  }
  cylinder(moving, m.satin, 3.4, 2.5, 0, pivotZ + 8.25, stem, 4.2)
  batch(moving)
  const lower = pivotZ + 9.5
  const post = cylinder(moving, m.steel, 2.5, 1, 0, lower, stem)
  const disc = cylinder(
    moving,
    cap,
    PROBE.radius,
    discThickness,
    0,
    PROBE.height - discThickness / 2,
    stem,
    PROBE.radius,
    64,
  )
  disc.name = 'OTS · disc'
  let previous = 0,
    since = 0
  return (s: Controller, now = performance.now()) => {
    const t = s.stock.twin
    g.position.x = t.setterX - stem
    g.position.z = -t.setterY
    post.scale.y = t.setterZ - discThickness - lower
    post.position.y = lower + post.scale.y / 2
    disc.position.y = t.setterZ - discThickness / 2
    moving.position.y = -s.stylusTravel
    moving.position.x = s.stylusSide
    // One status indicator, separate from the four optical transmitters.
    const color = s.probing && !s.workCycle ? (s.probeTriggered ? 0xff1604 : 0x00ff48) : 0
    if (previous !== color) {
      previous = color
      since = now
    }
    led.emissive.setHex((now - since) % 800 < 400 ? color : 0)
    led.emissiveIntensity = 2.4
  }
}
