import { referenceTool } from './eugeneTool'
import { sourceAssembly } from '../cnc/toolLibrary'
import { workSensor } from './workSensor'
import * as T from 'three'
import { SMM, TOOLS, projection } from '../cnc/machine'
import type { Controller } from '../cnc/controller'
import { batch, bolt, box, canvasMap, cylinder, decal, group, m, mesh, profile, ring } from './parts'

// MLD pp. 5–6. Use the dimensioned 530 mm centerline circle, normalizing
// the two rounded plan offsets so both grippers land on the tool axes.
const { layout: L } = SMM
const pitch = (2 * Math.PI) / SMM.pockets
const r = L.drumDiameter / 2
const reach = L.armReach
const gaugeY = SMM.tableHeight + SMM.maxNose
const pivotHeight = 104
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
    const finger = mesh(
      half,
      m.satin,
      new T.TorusGeometry(31.7, 2.5, 10, 40, Math.PI * 1.05),
      reach,
      gaugeY - pivotY - 11.125,
      0,
    )
    finger.rotation.x = Math.PI / 2
    finger.rotation.z = -0.08
    box(half, m.gunmetal, 56, 10, 12, 242, 18, 38, 2)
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
  // Disk and hub layout from Eugene's magazine, fitted to our measured
  // pocket circle so the existing SMTC exchange lands on both tool axes.
  for (const [radius, depth, x, mat] of [
    [r + 8, 16, 92, m.ivory],
    [r - 60, 6, 103, m.satin],
    [80, 70, 120, m.gunmetal],
    [34, 30, 168, m.chrome],
  ] as const)
    cylinder(disk, mat, radius, depth, x, 0, 0, radius, 96).rotation.z = Math.PI / 2
  for (const radius of [92, 161, 199, 254]) {
    ring(disk, m.gunmetal, radius, 3, 106).rotation.y = Math.PI / 2
  }
  const stations = Array.from({ length: SMM.pockets }, (_, i) => {
    const a = i * pitch
    const socket = group(wheel, 0, -r * Math.cos(a), -r * Math.sin(a))
    socket.rotation.x = a
    cylinder(disk, m.carbon, 32, 50, -8, socket.position.y, socket.position.z).rotation.z = Math.PI / 2
    const pocket = group(socket)
    // Open pocket, with clearance for the pull stud and the 7:24 shank.
    const wall = [
      [29, -1],
      [31, -86],
      [31, -94],
      [23, -94],
      [13, -36],
      [13, -1],
      [29, -1],
    ]
    mesh(
      pocket,
      m.gunmetal,
      new T.LatheGeometry(
        wall.map(([x, y]) => new T.Vector2(x, y)),
        32,
      ),
    )
    ring(pocket, m.satin, 30, 1.4, 0, -92, 0).rotation.x = Math.PI / 2
    box(pocket, m.steel, 19, 62, 41, -22, -34, 0, 3)
    batch(pocket)
    const stored = group(pocket, 0, -pivotHeight, 0)
    // Low-detail version of the 04-0010 for the thirty parked tools.
    cylinder(stored, m.steel, 12.27, 68.25, 0, 34.125, 0, 22.225, 24)
    cylinder(stored, m.chrome, 22, 3.175, 0, -1.5875, 0, 22, 24)
    cylinder(stored, m.chrome, 31.75, 5, 0, -5.675, 0, 31.75, 28)
    cylinder(stored, m.gunmetal, 28, 5.875, 0, -11.1125, 0, 28, 28)
    cylinder(stored, m.chrome, 31.75, 5, 0, -16.55, 0, 31.75, 28)
    const extension = group(stored, 0, -19.05, 0)
    cylinder(extension, m.steel, 23, 20.45, 0, -10.225, 0, 20, 20)
    cylinder(extension, m.gunmetal, 25, 21, 0, -30.95, 0, 25, 24)
    cylinder(extension, m.gunmetal, 25, 3, 0, -42.95, 0, 18.46, 24)
    stored.remove(extension)
    batch(stored)
    batch(extension)
    stored.add(extension)
    const bit = cylinder(stored, m.chrome, 1, 1, 0, -83, 0, 1, 12)
    const pos = group(disk, 108, -226 * Math.cos(a), -226 * Math.sin(a))
    cylinder(disk, m.steel, 9, 9, 109, -184 * Math.cos(a), -184 * Math.sin(a), 9, 6).rotation.z = Math.PI / 2
    cylinder(disk, m.carbon, 4, 2, 114, -184 * Math.cos(a), -184 * Math.sin(a), 4, 6).rotation.z = Math.PI / 2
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
    return { pocket, stored, bit, extension }
  })
  batch(disk)
  return { wheel, stations }
}

export function sideMountChanger(parent: T.Group) {
  const shroud = cover(parent)
  const { wheel, stations } = drum(parent)
  const { arm, quill } = doubleArm(parent)
  const probe = workSensor(wheel)
  const referenceModels = new Map<number, { key: string; mesh: T.Group }>()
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
      probe.g.visible = false
      stations.forEach(({ pocket, stored, bit, extension }, i) => {
        pocket.rotation.z = i === active ? pose.tip : Math.PI / 2
        const number = i === active && pose.swapped ? s.modal.tool : s.pockets[i]
        const tool = TOOLS[number - 1]
        const mounted = !!tool && !(pose.carrying && i === active)
        const isProbe = number === TOOLS.length && (s.workProbeMounted || (s.probing && s.workCycle))
        const descriptor = tool && sourceAssembly(tool)
        const key = descriptor ? JSON.stringify(descriptor) : ''
        let custom = referenceModels.get(i)
        if (custom?.key !== key) {
          if (custom) {
            custom.mesh.traverse((obj) => {
              if (obj instanceof T.Mesh) {
                obj.geometry.dispose()
                const mats = Array.isArray(obj.material) ? obj.material : [obj.material]
                mats.forEach((m) => m.dispose())
              }
            })
            custom.mesh.removeFromParent()
            referenceModels.delete(i)
          }
          if (descriptor) {
            const item = referenceTool(pocket, descriptor)
            item.position.copy(stored.position)
            custom = { key, mesh: item }
            referenceModels.set(i, custom)
          }
        }
        if (custom) custom.mesh.visible = mounted && !isProbe
        stored.visible = mounted && !isProbe && !descriptor
        if (mounted && isProbe) {
          if (probe.g.parent !== pocket) pocket.add(probe.g)
          probe.g.position.copy(stored.position)
          probe.g.visible = true
        }
        if (tool) {
          const gauge = projection(tool),
            radius = tool.holder && tool.holder !== 'ER32' ? 0.84 : 1
          extension.scale.set(radius, (gauge - 19.05) / 44.45, radius)
          const shaft = tool.length - gauge
          bit.scale.set(tool.diameter / 2, shaft, tool.diameter / 2)
          bit.position.y = -gauge - shaft / 2
        }
      })
      return pose
    },
  }
}
