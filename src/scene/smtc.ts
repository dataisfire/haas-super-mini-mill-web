import { referenceTool, disposeReference } from './eugeneTool'
import { sourceAssembly } from '../cnc/toolLibrary'
import { cadAssembly, CAD_DATUM } from './machineCAD'
import { workSensor } from './workSensor'
import * as T from 'three'
import { SMM, TOOLS, projection, type Tool } from '../cnc/machine'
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
// Quintic cam law joins the dwell with zero velocity and acceleration.
export function camLift(t: number) {
  const u = T.MathUtils.clamp(t, 0, 1)
  return u * u * u * (10 + u * (6 * u - 15))
}
const smooth = (a: number, b: number, t: number) => camLift((t - a) / (b - a))

// Timing phases are an illustration within the published average M06 time.
// A full cycle positions the pocket, tips it down, grips both tools, pulls
// them out, exchanges, seats, releases and tips the return pocket back up.
export function exchangePose(f: number) {
  const tip = smooth(0.13, 0.3, f) - smooth(0.85, 0.95, f)
  const engaged = smooth(0.3, 0.35, f) - smooth(0.79, 0.85, f)
  // The two-second preview in the UK ex-demo clip shows the new tool
  // still below the nose. Use a slower initial return, retaining full
  // extraction and zero endpoint speed. See docs/physical-v5.md.
  const down = smooth(0.39, 0.48, f) - smooth(0.66, 0.75, f) ** 2
  const turn = Math.PI * smooth(0.48, 0.66, f)
  const angle = axisAngle + turn
  const x = reach * Math.cos(angle),
    z = -reach * Math.sin(angle)
  return {
    tip: ((1 - tip) * Math.PI) / 2,
    turn,
    latch: smooth(0.35, 0.365, f) - smooth(0.775, 0.79, f),
    // Park fore/aft. A quarter turn relative to the diagonal exchange
    // axis puts the rear gripper inside the descending head cover.
    yaw: angle - (Math.PI / 2 + axisAngle) * (1 - engaged),
    doors: smooth(0.08, 0.13, f) - smooth(0.95, 1, f),
    height: pivotY - lift * down,
    carrying: f >= 0.39 && f < 0.75,
    swapped: f >= 0.75,
    outgoing: new T.Vector3(pivotX + x, gaugeY - lift * down, pivotZ + z),
    incoming: new T.Vector3(pivotX - x, gaugeY - lift * down, pivotZ - z),
  }
}

// The gripper openings in solid 142 are not on its local Z axis.
// Source center (-255.108,435.931), grip (-285.1,699.35), R32.5.
export const GRIPPER = {
  x: -255.108,
  z: 435.931,
  // The 29.1 mm radius gripping land spans Y732.0 to 735.7.
  // Its center sits 7.1 mm above the middle of the arm casting.
  mid: 733.85,
  dx: -29.992,
  dz: 263.419,
  get rotation() {
    return Math.atan2(this.dz, this.dx)
  },
  get scale() {
    return reach / Math.hypot(this.dx, this.dz)
  },
}

export function exchangePhase(f: number) {
  if (f <= 0 || f >= 1) return 'Ready'
  if (f < 0.13) return 'Index'
  if (f < 0.3) return 'Pocket down'
  if (f < 0.39) return 'Grip'
  if (f < 0.48) return 'Extract'
  if (f < 0.66) return 'Exchange'
  if (f < 0.75) return 'Seat'
  if (f < 0.85) return 'Release'
  return 'Pocket up'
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
  // A continuous bore leaves the moving STEP 139 shaft clear throughout
  // its stroke. The prior solid boxes crossed the shaft at every sample.
  const casing = new T.Shape()
  casing.moveTo(-69.5, -92.5)
  casing.lineTo(69.5, -92.5)
  casing.lineTo(69.5, 92.5)
  casing.lineTo(-69.5, 92.5)
  casing.closePath()
  const bore = new T.Path()
  bore.absarc(0, 0, 28, 0, 2 * Math.PI, true)
  casing.holes.push(bore)
  mesh(
    mount,
    m.dark,
    new T.ExtrudeGeometry(casing, { depth: 262, bevelEnabled: false, curveSegments: 32 }),
    0,
    1731,
  ).rotation.x = Math.PI / 2
  for (const [lo, hi, r, mat] of [
    [1374.1, 1398, 50, m.steel],
    [1398, 1469, 62, m.gunmetal],
    [1731, 1876, 43, m.cast],
  ] as const) {
    const section = [
      [r, lo],
      [r, hi],
      [28, hi],
      [28, lo],
      [r, lo],
    ].map(([x, y]) => new T.Vector2(x, y))
    mesh(mount, mat, new T.LatheGeometry(section, 64))
  }
  batch(mount)
  const quill = cylinder(mount, m.chrome, 31, 1, 0, 0, 0)
  const moving = group(parent, pivotX, pivotY, pivotZ)
  const arm = group(moving)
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
  const fitted = group(moving)
  fitted.rotation.y = GRIPPER.rotation
  fitted.scale.set(GRIPPER.scale, 1, GRIPPER.scale)
  const groove = gaugeY - pivotY - 11.125
  const datum = new T.Vector3(-GRIPPER.x, groove - GRIPPER.mid, -GRIPPER.z)
  const jaw = cadAssembly(fitted, (_, i) => i === 142 || i === 144, datum)
  const shaft = cadAssembly(
    moving,
    (_, i) => i === 139,
    new T.Vector3(255.364, groove - GRIPPER.mid, -431.11),
  )
  // Register the shaft about its axis, allowing for STEP tessellation
  // in the lower 25.5 mm radius bushing.
  const scale = 0.992
  shaft.group.scale.set(scale, 1, scale)
  shaft.group.position.x *= scale
  shaft.group.position.z *= scale
  const seat = cadAssembly(mount, (_, i) => i === 143, datum.clone().add(new T.Vector3(0, pivotY, 0)))
  Promise.all([jaw.ready, shaft.ready, seat.ready])
    .then(() => {
      arm.visible = quill.visible = false
    })
    .catch(() => {
      fitted.visible = shaft.group.visible = seat.group.visible = false
    })
  const clamps = [-1, 1].map((sign) => {
    const jaw = group(moving, sign * reach, groove, 0)
    jaw.rotation.y = sign < 0 ? Math.PI : 0
    // Thin spring lips engage only in the flange groove. They withdraw
    // before the arm moves away from either centerline.
    const pad = mesh(jaw, m.chrome, new T.TorusGeometry(30.7, 1.65, 8, 24, 1.3))
    pad.rotation.x = Math.PI / 2
    pad.rotation.z = Math.PI * 1.5 - 0.65
    return { sign, pad }
  })
  return { arm: moving, quill, clamps }
}

function drum(parent: T.Group) {
  const wheel = group(parent, pickupX, drumY, pickupZ)
  // The magazine back plate runs outboard of the fixed drive casting.
  // Preserve the MLD pickup center and support each pivot on a bridge.
  const disk = group(wheel, -135, 0, 0)
  // Disk and hub layout from Eugene's magazine, fitted to our measured
  // pocket circle so the existing SMTC exchange lands on both tool axes.
  for (const [radius, depth, x, mat] of [
    [r - 55, 16, 92, m.ivory],
    [r - 114, 6, 103, m.satin],
    [80, 30, 121, m.gunmetal],
    [34, 12, 142, m.chrome],
  ] as const)
    cylinder(disk, mat, radius, depth, x, 0, 0, radius, 96).rotation.z = Math.PI / 2
  for (const radius of [92, 161, 199, 246]) {
    ring(disk, m.gunmetal, radius, 2, radius > 210 ? 102.1 : 108.1).rotation.y = Math.PI / 2
  }
  const stations = Array.from({ length: SMM.pockets }, (_, i) => {
    const a = i * pitch
    const socket = group(wheel, 0, -r * Math.cos(a), -r * Math.sin(a))
    socket.rotation.x = a
    // The carrier sits inboard of the circumference. A pair of narrow
    // hinge cheeks captures the pocket without filling its taper bore.
    const bracket = group(disk, 135, socket.position.y, socket.position.z)
    bracket.rotation.x = a
    box(bracket, m.steel, 42, 12, 20, -14, 61, 0, 2)
    // Match both sloping inner faces, leaving a small assembly clearance.
    const bridge = box(bracket, m.steel, 13, 10, 46.9, 0, 50, 0, 1.5).geometry
    const edge = bridge.attributes.position
    for (let j = 0; j < edge.count; j++) {
      const z = edge.getZ(j)
      edge.setZ(j, z - Math.sign(z) * edge.getY(j) * (6.125 / 57))
    }
    bridge.computeVertexNormals()
    // A bored ear on either side of the cup carries a short trunnion.
    const ear = new T.Shape()
    ear.moveTo(8, 0)
    ear.lineTo(8, 57)
    ear.lineTo(-8, 57)
    ear.lineTo(-8, 0)
    ear.absarc(0, 0, 8, Math.PI, 2 * Math.PI, false)
    const bore = new T.Path()
    bore.absarc(0, 0, 6.2, 0, Math.PI * 2, true)
    ear.holes.push(bore)
    for (const sign of [-1, 1]) {
      // Taper the ears towards the hub as circumferential pitch decreases.
      const cheek = new T.ExtrudeGeometry(ear, { depth: 3.5, bevelEnabled: false, curveSegments: 12 })
      const p = cheek.attributes.position
      for (let j = 0; j < p.count; j++) p.setZ(j, p.getZ(j) - sign * Math.max(0, p.getY(j) - 8) * 0.125)
      cheek.computeVertexNormals()
      mesh(bracket, m.gunmetal, cheek, 0, 0, sign * 30.7 - 1.75)
      cylinder(bracket, m.satin, 6, 4.5, 0, 0, sign * 30.5, 6, 24).rotation.x = Math.PI / 2
    }
    const pocket = group(socket)
    // Open pocket, with clearance for the pull stud and the 7:24 shank.
    const wall = [
      [28, 0],
      // Recess the retainer bands and end collar into machined grooves.
      [28.35, -10],
      [28.5, -14.5],
      [27.25, -14.5],
      [27.25, -17.5],
      [28.6, -17.5],
      [30.2, -63.5],
      [28.8, -63.5],
      [28.8, -66.5],
      [30.35, -66.5],
      [30.94, -84],
      [31, -86],
      [31, -90.4],
      [28.5, -90.4],
      [28.5, -93.6],
      [31, -93.6],
      [31, -94],
      [23, -94],
      [13, -36],
      [13, 0],
      [28, 0],
    ]
    mesh(
      pocket,
      m.gunmetal,
      new T.LatheGeometry(
        wall.reverse().map(([x, y]) => new T.Vector2(x, y)),
        32,
      ),
    )
    ring(pocket, m.satin, 30, 1.4, 0, -92, 0).rotation.x = Math.PI / 2
    for (const y of [-16, -65]) {
      ring(pocket, m.black, y === -16 ? 28.65 : 30.2, 1.3, 0, y, 0).rotation.x = Math.PI / 2
    }
    batch(pocket)
    // The fixed guide in Rev 2 solid 141 has its two lands at Z336.68
    // and 385.19 (STEP). Narrow the guided part of
    // the sleeve. Retain the round hinge and mouth beyond the guide.
    pocket.traverse((o) => {
      if (!(o instanceof T.Mesh)) return
      const p = o.geometry.attributes.position
      for (let j = 0; j < p.count; j++) {
        const d = -p.getY(j)
        const z = p.getZ(j)
        // Give the bands and sleeve the same elliptical cross section.
        // Leave the conical bore round and ease outwards at the wide end.
        if (Math.hypot(p.getX(j), z) < 25) continue
        const blend = T.MathUtils.smoothstep(d, 0, 10) * (1 - T.MathUtils.smoothstep(d, 84, 90))
        const compression = 0.325 - 0.045 * T.MathUtils.smoothstep(d, 67, 84)
        p.setZ(j, z * (1 - compression * blend))
      }
      o.geometry.computeVertexNormals()
    })
    const stored = group(pocket, 0, -pivotHeight, 0)
    // Low-detail version of the 04-0010 for the thirty parked tools.
    cylinder(stored, m.steel, 12.27, 68.25, 0, 34.125, 0, 22.225, 24)
    cylinder(stored, m.chrome, 22, 3.175, 0, -1.5875, 0, 22, 24)
    // Trace the shoulders of ct40.json. A square-edged flange catches
    // the gripper at the start and end of the drawbar stroke.
    const flange = [
      [0, -19.05],
      [30.75, -19.05],
      [31.75, -18.05],
      [31.75, -14.94],
      [31.5, -14.507],
      [28.99, -13.055],
      [28.18, -13.055],
      [28.18, -9.195],
      [28.99, -9.195],
      [31.5, -7.743],
      [31.75, -7.31],
      [31.75, -4.175],
      [30.75, -3.175],
      [0, -3.175],
    ]
    mesh(
      stored,
      m.chrome,
      new T.LatheGeometry(
        flange.map(([r, y]) => new T.Vector2(r, y)),
        28,
      ),
    )
    const extension = group(stored, 0, -19.05, 0)
    cylinder(extension, m.steel, 23, 20.45, 0, -10.225, 0, 20, 20)
    cylinder(extension, m.gunmetal, 25, 21, 0, -30.95, 0, 25, 24)
    cylinder(extension, m.gunmetal, 25, 3, 0, -42.95, 0, 18.46, 24)
    stored.remove(extension)
    batch(stored)
    stored.name = 'Pocket CT40 flange'
    batch(extension)
    stored.add(extension)
    const bit = cylinder(stored, m.chrome, 1, 1, 0, -83, 0, 1, 12)
    const pos = group(disk, 100.5, -226 * Math.cos(a), -226 * Math.sin(a))
    cylinder(disk, m.steel, 9, 8, 110.1, -184 * Math.cos(a), -184 * Math.sin(a), 9, 6).rotation.z =
      Math.PI / 2
    cylinder(disk, m.carbon, 4, 2, 115.2, -184 * Math.cos(a), -184 * Math.sin(a), 4, 6).rotation.z =
      Math.PI / 2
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
  const shroud = group(parent)
  const fallback = cover(shroud)
  const datum = new T.Vector3(0, -CAD_DATUM.footY, -CAD_DATUM.spindleZ)
  const hood = cadAssembly(shroud, (_, i) => i === 141, datum, true)
  // The 805.662 upper face runs immediately below the fixed 803.76 lip.
  const slideDatum = datum.clone().add(new T.Vector3(0, -2.25, 0))
  const gates = [136, 137].map((id) => cadAssembly(shroud, (_, i) => i === id, slideDatum))
  Promise.all([hood.ready, ...gates.map((g) => g.ready)])
    .then(() => {
      fallback.visible = false
    })
    .catch(() => {
      hood.group.visible = false
      for (const gate of gates) gate.group.visible = false
    })
  const { wheel, stations } = drum(parent)
  const { arm, quill, clamps } = doubleArm(parent)
  const marker = group(wheel)
  const indexLamp = new T.MeshBasicMaterial({ color: 0x059f8b })
  const indicator = ring(marker, indexLamp, 14, 1.8, -31.5, -226, 0)
  indicator.rotation.y = Math.PI / 2
  const probe = workSensor(wheel)
  const referenceModels = new Map<number, { tool: Tool; mesh: T.Group }>()
  return {
    shroud,
    update(s: Controller) {
      const f = s.changerPhase
      const pose = exchangePose(f)
      for (const [i, gate] of gates.entries())
        gate.group.position.z = datum.z + (i === 0 ? -1 : 1) * 88 * pose.doors
      const active = s.activePocket - 1
      wheel.rotation.x = -s.drumPosition * pitch
      const quillBase = pose.height + 21
      quill.position.y = (quillBase + 1400) / 2
      quill.scale.y = 1400 - quillBase
      arm.position.y = pose.height
      arm.rotation.y = pose.yaw
      for (const { pad } of clamps) {
        pad.position.z = -6 * (1 - pose.latch)
        pad.visible = pose.latch > 0
      }
      marker.rotation.x = s.drumPosition * pitch
      indexLamp.color.setHex(s.status === 'hold' ? 0xf2a51b : 0x059f8b)
      // The magazine sits behind a fixed steel cover. Only the exchange
      // station can appear in its bottom opening while the hood is on.
      wheel.visible = !shroud.visible || f > 0
      if (!wheel.visible) return pose
      probe.g.visible = false
      stations.forEach(({ pocket, stored, bit, extension }, i) => {
        // The STEP stores tools to the left of the pickup centerline.
        // Positive rotation here would drive the taper through the disk.
        pocket.visible = !shroud.visible || i === active
        if (!pocket.visible) return
        pocket.rotation.z = i === active ? -pose.tip : -Math.PI / 2
        const number = i === active && pose.swapped ? s.modal.tool : s.pockets[i]
        const tool = TOOLS[number - 1]
        const mounted = !!tool && !(pose.carrying && i === active)
        const isProbe = number === TOOLS.length && (s.workProbeMounted || (s.probing && s.workCycle))
        // Keep exact assemblies in the cutaway and the exchanging pocket.
        // The closed drum uses low-detail parked tools hidden behind its hood.
        const detailed = tool?.reference !== undefined && (!shroud.visible || i === active)
        let custom = referenceModels.get(i)
        if (custom && custom.tool !== tool) {
          disposeReference(custom.mesh)
          referenceModels.delete(i)
          custom = undefined
        }
        if (detailed && !custom) {
          const item = referenceTool(pocket, sourceAssembly(tool))
          item.position.copy(stored.position)
          custom = { tool, mesh: item }
          referenceModels.set(i, custom)
        }
        const ready = detailed && custom?.mesh.userData.ready
        if (custom) custom.mesh.visible = !!ready && mounted && !isProbe
        stored.visible = mounted && !isProbe && !ready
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
