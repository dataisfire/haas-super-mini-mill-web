import * as T from 'three'
import { SMM, TOOLS } from '../cnc/machine'
import type { Controller } from '../cnc/controller'
import { batch, bolt, box, canvasMap, cylinder, decal, group, m, mesh, profile, ring } from './parts'

// MLD pp. 5–6. Use the dimensioned 530 mm centerline circle, normalizing
// the two rounded plan offsets so both grippers land on the tool axes.
const { layout: L } = SMM
const pitch = (2 * Math.PI) / SMM.pockets
const r = L.drumDiameter / 2
const reach = L.armReach
const gaugeY = SMM.tableHeight + SMM.maxNose
const pivotHeight = 96
const axisAngle = -Math.atan2(L.armY, L.armX)
const pivotX = -reach * Math.cos(axisAngle)
const pivotZ = reach * Math.sin(axisAngle)
const pivotY = SMM.tableHeight + L.armRest
const pickupX = 2 * pivotX,
  pickupZ = 2 * pivotZ
const drumY = gaugeY + pivotHeight + r
const lift = L.armRest - L.armSwing
const smooth = (a: number, b: number, t: number) => T.MathUtils.smoothstep(t, a, b)

// Timing phases are an illustration within the published average M06 time.
// A full cycle positions the pocket, tips it down, grips both tools, pulls
// them out, exchanges, seats, releases and tips the return pocket back up.
export function exchangePose(f: number) {
  const tip = smooth(0.13, 0.3, f) - smooth(0.84, 0.99, f)
  const engaged = smooth(0.29, 0.39, f) - smooth(0.75, 0.85, f)
  const down = smooth(0.39, 0.48, f) - smooth(0.66, 0.75, f)
  const turn = Math.PI * smooth(0.48, 0.66, f)
  const angle = axisAngle + turn
  const x = reach * Math.cos(angle),
    z = -reach * Math.sin(angle)
  return {
    tip: ((1 - tip) * Math.PI) / 2,
    yaw: angle + (Math.PI / 2) * (1 - engaged),
    height: pivotY - lift * down,
    carrying: f >= 0.39 && f < 0.75,
    swapped: f >= 0.75,
    outgoing: new T.Vector3(pivotX + x, gaugeY - lift * down, pivotZ + z),
    incoming: new T.Vector3(pivotX - x, gaugeY - lift * down, pivotZ - z),
  }
}

function cover(parent: T.Group) {
  const g = group(parent)
  const front = pickupZ + 402
  const top = L.changerHeight
  // Folded octagonal drum hood. An open bottom leaves space for the
  // hinged pocket. The cover is lifted out of view in the SMTC preset.
  const crossSection: [number, number][] = [
    [-396, -170],
    [-396, 171],
    [-206, 393],
    [191, 393],
    [397, 184],
    [397, -166],
    [252, -332],
    [-242, -332],
  ]
  for (const x of [-876, -204]) {
    const side = profile(g, m.dark, crossSection, 12, x, drumY, pickupZ, 3)
    side.geometry.translate(0, 0, -6)
    side.position.z += 6
    side.rotateY(Math.PI / 2)
  }
  for (let i = 0; i < crossSection.length; i++) {
    const [z1, y1] = crossSection[i]
    const [z2, y2] = crossSection[(i + 1) % crossSection.length]
    if (y1 < -300 && y2 < -300) continue
    const face = box(
      g,
      m.carbon,
      676,
      10,
      Math.hypot(y1 - y2, z1 - z2) + 4,
      -540,
      drumY + (y1 + y2) / 2,
      pickupZ - (z1 + z2) / 2,
      3,
    )
    face.rotation.x = Math.atan2(y2 - y1, z2 - z1)
  }
  box(g, m.dark, 672, 10, 391, -540, top - 5, pickupZ, 3)
  box(g, m.dark, 6, 345, 9, -537, drumY, front - 3, 1)
  for (const x of [-862, -552, -522, -223]) {
    for (const y of [drumY - 138, drumY + 145]) bolt(g, x, y, front, 4)
  }
  // Slotted air vents on the outboard face.
  for (let i = 0; i < 4; i++)
    for (let j = 0; j < 4; j++) {
      box(g, m.black, 5, 58, 39, -886, drumY + 66 + 77 * i, pickupZ - 95 + 62 * j, 3)
    }
  batch(g)
  return g
}

function doubleArm(parent: T.Group) {
  const mount = group(parent, pivotX, 0, pivotZ)
  box(mount, m.dark, 139, 262, 185, 0, 1600, 0, 10)
  cylinder(mount, m.gunmetal, 64, 108, 0, 1451, 0, 55)
  cylinder(mount, m.steel, 50, 32, 0, 1394, 0)
  batch(mount)
  const quill = cylinder(mount, m.chrome, 31, 1, 0, 0, 0)
  const arm = group(parent, pivotX, pivotY, pivotZ)
  box(arm, m.steel, 448, 25, 76, 0, 15, 0, 6)
  cylinder(arm, m.gunmetal, 61, 41, 0, 21, 0, 60, 48)
  cylinder(arm, m.satin, 51, 7, 0, 2, 0, 51, 48)
  cylinder(arm, m.carbon, 27, 8, 0, 2, 0, 27, 32)
  for (let i = 0; i < 6; i++) {
    const a = (i * Math.PI) / 3
    bolt(arm, 44 * Math.cos(a), 43, 44 * Math.sin(a), 5, 'top')
  }
  for (const n of [-1, 1]) {
    const half = group(arm)
    if (n < 0) half.rotation.y = Math.PI
    box(half, m.satin, 164, 6, 20, 139, 30, -25, 2)
    box(half, m.gunmetal, 49, 25, 76, 208, 15, 0, 4)
    for (const x of [90, 132, 174, 216]) {
      cylinder(half, m.dark, 15, 3, x, 28, 5)
      cylinder(half, m.gunmetal, 12, 3, x, 29, 5)
    }
    // C-shaped spring finger captures the groove in the 40-taper flange.
    const finger = mesh(half, m.satin, new T.TorusGeometry(34, 6, 10, 34, Math.PI * 1.05), reach, 17, 0)
    finger.rotation.x = Math.PI / 2
    finger.rotation.z = -0.08
    box(half, m.gunmetal, 61, 13, 19, 244, 17, 32, 3)
    bolt(half, 223, 30, 22, 6, 'top')
    bolt(half, 206, 30, -26, 6, 'top')
    box(half, m.carbon, 103, 3, 5, 133, 28, 29)
  }
  batch(arm)
  return { arm, quill }
}

function drum(parent: T.Group) {
  const wheel = group(parent, pickupX, drumY, pickupZ)
  const disk = group(wheel)
  for (const [radius, depth, x, mat] of [
    [352, 35, -71, m.gunmetal],
    [348, 23, -45, m.steel],
    [281, 11, -27, m.dark],
    [259, 9, -18, m.satin],
    [195, 12, -10, m.steel],
    [65, 90, -6, m.gunmetal],
    [52, 8, 42, m.satin],
    [26, 10, 48, m.black],
  ] as const)
    cylinder(disk, mat, radius, depth, x, 0, 0, radius, 96).rotation.z = Math.PI / 2
  for (const radius of [79, 201, 255]) ring(disk, m.gunmetal, radius, 2, 0, 0, 0).rotation.y = Math.PI / 2
  for (let i = 0; i < 8; i++) {
    const a = (Math.PI * i) / 4
    cylinder(disk, m.gunmetal, 22, 15, 4, 176 * Math.cos(a), 176 * Math.sin(a)).rotation.z = Math.PI / 2
    bolt(disk, 14, 176 * Math.cos(a), 176 * Math.sin(a), 13, 'right')
    bolt(disk, 1, 232 * Math.cos(a + 0.2), 232 * Math.sin(a + 0.2), 8, 'right')
  }
  const stations = Array.from({ length: SMM.pockets }, (_, i) => {
    const a = i * pitch
    const socket = group(wheel, 0, -r * Math.cos(a), -r * Math.sin(a))
    socket.rotation.x = a
    cylinder(disk, m.carbon, 32, 50, -8, socket.position.y, socket.position.z).rotation.z = Math.PI / 2
    const pocket = group(socket)
    cylinder(pocket, m.gunmetal, 29, 87, 0, -45, 0, 31, 20)
    cylinder(pocket, m.satin, 31, 8, 0, -88, 0, 31, 24)
    cylinder(pocket, m.black, 23, 7, 0, -92, 0, 23, 20)
    box(pocket, m.steel, 19, 62, 41, -22, -34, 0, 3)
    batch(pocket)
    const stored = group(pocket, 0, -pivotHeight, 0)
    cylinder(stored, m.steel, 22.225 - (67 * 7) / 48, 67, 0, 33.5, 0, 22.225, 24)
    cylinder(stored, m.gunmetal, 7, 20, 0, 77, 0, 7, 16)
    cylinder(stored, m.chrome, 31, 17, 0, -9, 0, 31, 24)
    cylinder(stored, m.gunmetal, 27, 24, 0, -29, 0, 16, 16)
    cylinder(stored, m.steel, 17, 24, 0, -53, 0, 17, 16)
    batch(stored)
    const bit = cylinder(stored, m.chrome, 1, 1, 0, -83, 0, 1, 12)
    const pos = group(disk, 4, -244 * Math.cos(a), -244 * Math.sin(a))
    pos.rotation.x = a
    pos.rotation.order = 'XYZ'
    const map = canvasMap(64, 48, (c) => {
      c.fillStyle = '#f6f7f8'
      c.fillRect(0, 0, 64, 48)
      c.font = 'bold 36px Arial'
      c.fillStyle = '#16212b'
      c.textAlign = 'center'
      c.fillText(String(i + 1), 32, 37)
    })
    decal(pos, map, 40, 30, 0, 0, 0).rotation.y = Math.PI / 2
    return { pocket, stored, bit }
  })
  batch(disk)
  return { wheel, stations }
}

export function sideMountChanger(parent: T.Group) {
  const shroud = cover(parent)
  const { wheel, stations } = drum(parent)
  const { arm, quill } = doubleArm(parent)
  let index = 0
  let target = 0
  let start = 0
  let phase = 1
  return {
    shroud,
    update(s: Controller, dt: number) {
      const f = s.toolChange
      const pose = exchangePose(f)
      const active = s.activePocket - 1
      if (target !== active) {
        target = active
        start = index
        phase = 0
      }
      // Use the shorter indexing direction. Pre-calls can occur at any
      // point in the preceding block. Hold also freezes this animation.
      const offset =
        T.MathUtils.euclideanModulo(target - start + SMM.pockets / 2, SMM.pockets) - SMM.pockets / 2
      if (s.running) phase = Math.min(1, phase + (dt * s.speed) / 0.36)
      if (f > 0) phase = Math.max(phase, Math.min(1, f / 0.13))
      if (!s.active) phase = 1
      index = start + offset * smooth(0, 1, phase)
      wheel.rotation.x = -index * pitch
      const quillBase = pose.height + 21
      quill.position.y = (quillBase + 1400) / 2
      quill.scale.y = 1400 - quillBase
      arm.position.y = pose.height
      arm.rotation.y = pose.yaw
      stations.forEach(({ pocket, stored, bit }, i) => {
        pocket.rotation.z = i === active ? pose.tip : Math.PI / 2
        const number = i === active && pose.swapped ? s.modal.tool : s.pockets[i]
        const tool = TOOLS[number - 1]
        stored.visible = !!tool && !(pose.carrying && i === active)
        if (tool) {
          const shaft = tool.length - 65
          bit.scale.set(tool.diameter / 2, shaft, tool.diameter / 2)
          bit.position.y = -65 - shaft / 2
        }
      })
      return pose
    },
  }
}
