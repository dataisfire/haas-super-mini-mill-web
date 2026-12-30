import { swivelHardware } from './swivel'
import { beltDrive } from './belt'
import { bearingSection, bearingCages, drawbarAssembly } from './cartridge'
import { energyChain } from './carrier'
import { fluteCap } from './cuttingGeometry'
import { floodHardware, floodFittings } from './floodHardware'
import { cadAssembly, CAD_DATUM } from './machineCAD'
import { workSensor } from './workSensor'
import * as T from 'three'
import { toolEvents } from '../cnc/realism'
import { group, box, bolt, profile, batch, cylinder, m, metal, decal, mesh } from './parts'
import { towerBadge, warnings } from './labels'
import { sideMountChanger } from './smtc'
import {
  TOOLS,
  projection,
  SMM,
  isConical,
  drillSlope,
  fluteLength as cuttingLength,
  shankDiameter,
} from '../cnc/machine'
import type { Controller } from '../cnc/controller'

import { holder, shank } from './tooling'
// Helical cutting edges with a cylindrical land and recessed flute on each tooth.
function cutter(parent: T.Group, index: number) {
  const g = group(parent)
  const tool = TOOLS[index - 1]
  if (!tool || tool.reference !== undefined) return g
  const r = tool.diameter / 2
  const start = projection(tool) - 1.5
  const length = tool.length - start
  const original = !tool.holder && index <= 2
  const DRILL_SLOPE = drillSlope(tool)
  const fluteLength = cuttingLength(tool, index)
  if (original) shank(g, index, tool.length)
  else {
    const neck = shankDiameter(tool) / 2
    cylinder(g, m.steel, neck, length - fluteLength + 1, 0, -start - (length - fluteLength) / 2, 0, neck, 40)
  }
  const body = new T.BufferGeometry()
  const pos: number[] = [],
    indices: number[] = [],
    colors: number[] = []
  const profile = [
    [0, 1],
    [0.05, 1],
    [0.25, 0.92],
    [0.41, 0.85],
    [0.61, 0.58],
    [0.8, 0.57],
    [0.91, 0.66],
    [0.998, 0.98],
  ]
  const sides = profile.length * tool.flutes
  const divisions = tool.kind === 'Tap' ? Math.min(480, Math.ceil((8 * fluteLength) / tool.pitch!)) : 50
  for (let j = 0; j <= divisions; j++) {
    const h = (j / divisions) * fluteLength
    const y = h - tool.length
    const tip =
      isConical(tool) && DRILL_SLOPE > 0
        ? Math.min(1, ((tool.flatRadius ?? 0) + h / DRILL_SLOPE) / r)
        : tool.kind === 'Ball Mill' && h < r
          ? Math.sqrt(1 - ((r - h) / r) ** 2)
          : 1
    for (let k = 0; k < sides; k++) {
      const [phase, f] = profile[k % profile.length]
      const a = ((Math.floor(k / profile.length) + phase) * Math.PI * 2) / tool.flutes + (h * 0.66) / r
      const thread =
        tool.kind === 'Tap'
          ? Math.min(1, 0.78 + h / (10 * tool.pitch!)) *
            (1 -
              ((tool.pitch! * 0.26) / r) *
                (1 + Math.cos((2 * Math.PI * h) / tool.pitch! + (tool.hand === 'left' ? -a : a))))
          : 1
      const radius =
        thread *
        (original && index === 1 ? Math.min(r, r - 0.35 + h) : r) *
        tip *
        (1 - (1 - f) * Math.min(1, (fluteLength - h) / r))
      pos.push(radius * Math.cos(a), y, radius * Math.sin(a))
      colors.push(f * f, f * f, f * f)
      if (j > 0) {
        const i = j * sides + k,
          next = j * sides + ((k + 1) % sides)
        indices.push(i - sides, i, next, i - sides, next, next - sides)
      }
    }
  }
  body.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
  body.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
  body.setIndex(indices)
  body.computeVertexNormals()
  const mat = metal(tool.kind === 'Drill' ? 0xe5b45a : 0xdde2e5, 0.78, 0.22)
  mat.vertexColors = true
  mesh(g, mat, body)
  if (tool.kind === 'Slot Mill') cylinder(g, m.steel, r * 0.9, 4, 0, -tool.length + 2)
  if (tool.kind === 'End Mill' || tool.kind === 'Tap') {
    const tip = mat.clone()
    tip.vertexColors = false
    mesh(g, tip, fluteCap(pos, sides))
  }
  return g
}
function head(parent: T.Group) {
  const g = group(parent)
  // Bent sheet metal with angled front corners.
  const cover = (h: number, y: number, w: number, depth: number, mat: T.Material) => {
    const a = w / 2,
      b = depth / 2
    const body = profile(
      g,
      mat,
      [
        [-a, -b],
        [a, -b],
        [a, b - 50],
        [a - 53, b],
        [-a + 53, b],
        [-a, b - 50],
      ],
      h,
      0,
      y,
      -69,
      3,
    )
    body.geometry.translate(0, 0, -h / 2)
    body.position.z += h / 2
    body.rotateX(Math.PI / 2)
  }
  box(g, m.cast, 288, 632, 390, 0, 388, -271, 19)
  cover(294, 244, 337, 498, m.dark)
  const top = SMM.layout.headHeight - SMM.tableHeight - SMM.maxNose
  cover(top - 400, (top + 390) / 2, 340, 500, m.base)
  cover(6, top - 3, 339, 500, m.dark)
  box(g, m.dark, 293, 47, 434, 0, 72, -67, 9)
  box(g, m.rubber, 324, 8, 480, 0, 392, -69)
  for (const s of [-1, 1]) {
    box(g, m.gunmetal, 34, 628, 140, 149 * s, 608, -347, 5)
    box(g, m.satin, 14, 573, 108, 170 * s, 503, -328, 3)
    for (let i = 0; i < 6; i++) bolt(g, 162 * s, 143 + 44 * i, 119, 4)
    for (const y of [130, 360, 432, top - 25]) bolt(g, 101 * s, y, 185, 4)
  }
  decal(g, towerBadge(), 160, 157, 0, top - 101, 186)
  decal(g, warnings(), 161, 140, -14, 190, 186)
  cylinder(g, m.satin, 12, 11, 94, 151, 190).rotation.x = Math.PI / 2
  cylinder(g, m.black, 9, 13, 94, 151, 194).rotation.x = Math.PI / 2
  batch(g)
  return g
}

// The cutaway retains the nose and shows the spindle axis without the
// head sheet metal. The cartridge is schematic, not an internal CAD model.
export const socketRadius = (height: number) => Math.max(12.5, 22.25 - (height * 7) / 48)
function sleeve(section: boolean, g: T.Group, mat: T.Material, r: number, h: number, y: number, base = r) {
  const lo = y - h / 2,
    hi = y + h / 2
  const bore = socketRadius
  const points = [
    [base, lo],
    [r, hi],
    [bore(hi), hi],
    ...(lo < 67 && hi > 67 ? [[bore(67), 67]] : []),
    [bore(lo), lo],
    [base, lo],
  ]
  mesh(
    g,
    mat,
    new T.LatheGeometry(
      points.map(([x, y]) => new T.Vector2(x, y)),
      64,
      section ? Math.PI / 2 : 0,
      section ? Math.PI * 1.39 : Math.PI * 2,
    ),
  )
  if (!section) return
  // Close both cut faces of the nose with the same taper profile.
  const face = new T.Shape(points.map(([x, y]) => new T.Vector2(x, y)))
  for (const angle of [0, Math.PI * 1.39]) {
    const shape = new T.ShapeGeometry(face)
    if (angle) {
      const idx = shape.index!
      for (let i = 0; i < idx.count; i += 3) {
        const first = idx.getX(i)
        idx.setX(i, idx.getX(i + 2))
        idx.setX(i + 2, first)
      }
      shape.computeVertexNormals()
    }
    mesh(g, m.satin, shape).rotation.y = -angle
  }
}
export function cutawayCartridge(parent: T.Group) {
  const g = group(parent)
  bearingSection(g)
  batch(g)
  return g
}
function nose(parent: T.Group, section = false) {
  const g = group(parent)
  // Match the Rev 2 shaft and retaining ring below the flood assembly.
  sleeve(section, g, m.cast, 66, 72, 64)
  sleeve(section, g, m.steel, 65.8, 17, 19.5)
  sleeve(section, g, m.chrome, 36.7, 11, 5.5)
  for (let i = 0; i < 6; i++) {
    const a = (Math.PI * (2 * i + 1)) / 6
    if (section && Math.sin(a) > 0 && Math.cos(a) > -0.45) continue
    cylinder(g, m.gunmetal, 6, 3, Math.cos(a) * 54.6, 11.5, Math.sin(a) * 54.6, 6, 6)
  }
  batch(g)
  return g
}

// Rev 2 body 32 has ten folds at ~67 mm pitch in the extended position.
// Move intact leaves, keeping the wiper overlap even at full Z travel.
export const wayY = (z: number, i: number) =>
  781.367 + 92 + (i * (SMM.tableHeight + SMM.maxNose + 91.87 - 781.367 - 92 + z)) / 9
function zCover(parent: T.Group) {
  const leaves = Array.from({ length: 10 }, (_, i) => {
    const g = group(parent, 0, 0, -409 + i * 2)
    const width = 373.412 - 4 * (9 - i)
    box(g, m.steel, width, 92, 1.55, 0, -46, 0, 0.5)
    g.name = 'Z way ' + i
    if (i) {
      // The next smaller leaf is 2 mm behind this one. The lip bridges
      // the 0.45 mm gap and the front strip retains it.
      box(g, m.rubber, width - 4, 3, 0.45, 0, -90, -1)
      box(g, m.satin, width, 5, 1, 0, -89, 1.275, 0.35)
      for (const x of [-1, 1]) bolt(g, x * (width / 2 - 10), -89, 1.89, 1.8)
    }
    batch(g)
    return g
  })
  return (z: number) => leaves.forEach((leaf, i) => (leaf.position.y = wayY(z, i)))
}
export function spindle(parent: T.Group) {
  const moving = group(parent)
  const housing = head(moving)
  const tipAssembly = group(moving)
  const fallback = nose(tipAssembly)
  const exposedNose = nose(tipAssembly, true)
  exposedNose.visible = false
  const offset = new T.Vector3(0, -CAD_DATUM.gaugeY, -CAD_DATUM.spindleZ)
  // Keep the standoffs and spindle. The flood ring includes its own
  // inlet elbow. Rev 2 body 92 and 125–135 belong to optional P-Cool.
  const flood = group(tipAssembly)
  const manifold = floodHardware(flood)
  const fittings = floodFittings(flood, manifold)
  const swivel = swivelHardware(flood)
  const cadHead = cadAssembly(
    moving,
    (_, i) => (i >= 79 && i <= 85) || i === 87 || i === 88 || (i >= 94 && i <= 103),
    offset,
  )
  const nozzleNose = cadAssembly(tipAssembly, (_, i) => i >= 116 && i <= 124 && i !== 117, offset)
  const spindleAxis = group(tipAssembly)
  // Opposed keyways at +/-X in ct40.json. Stay inside the narrow slot.
  for (const sign of [-1, 1]) {
    box(spindleAxis, m.gunmetal, 5.4, 7, 13.2, sign * 28.1, -3.5, 0, 0.6)
    cylinder(spindleAxis, m.black, 2.55, 0.5, sign * 28.1, -7.25, 0, 2.55, 6)
  }
  const spindleBore = cadAssembly(spindleAxis, (_, i) => i === 117, offset)
  const inner = cutawayCartridge(moving)
  const drive = beltDrive(inner)
  const bearings = bearingCages(inner)
  let cadReady = false
  const sections = [cadHead, nozzleNose, spindleBore]
  Promise.all(sections.map(({ ready }) => ready))
    .then(() => {
      cadReady = true
      housing.visible = false
      showSection(inner.visible)
    })
    .catch(() => {
      for (const section of sections) section.group.visible = false
    })
  function showSection(open: boolean) {
    housing.visible = !cadReady && !open
    cadHead.group.visible = nozzleNose.group.visible = spindleAxis.visible = trim.visible = cadReady && !open
    fallback.visible = !cadReady && !open
    exposedNose.visible = open
    changer.shroud.visible = !open
    fittings.visible = !open
    inner.visible = open
  }
  // Reuse the same 31 cutter meshes during a transfer. Only the two
  // gripped holders move on the arm. The head stays at machine Z zero.
  const shaft = group(moving)
  const incoming = group(moving)
  const mounted = holder(shaft),
    nextHolder = holder(incoming)
  const drawbar = drawbarAssembly(moving)
  const probe = workSensor(moving)
  const fitted = TOOLS.slice()
  const bits = TOOLS.map((_, i) => cutter(shaft, i + 1))
  const chain = energyChain(parent)
  const ways = zCover(parent)
  const trim = group(moving)
  trim.visible = false
  // The source meshes stop at the mounting posts (103.6) and tube crown
  // (98.2). Bridge them with three reconstructed stainless saddles.
  box(trim, m.satin, 14, 5.39, 29, 0, 100.885, 109, 1)
  for (const side of [-1, 1]) box(trim, m.satin, 29, 5.39, 13, side * 96.8, 100.885, -107, 1)
  // Front access sheet (79). Two 8.8 mm holes and the round access
  // opening are in the STEP export. Seat the trim on its outer face.
  const face = group(trim)
  for (const side of [-1, 1]) bolt(face, side * 44.45, 165.56, 117.34, 5.6)
  cylinder(face, m.gunmetal, 17.6, 2.4, 71.17, 178.29, 118.14, 17.6, 48).rotation.x = Math.PI / 2
  cylinder(face, m.satin, 14.8, 1.5, 71.17, 178.29, 120.09, 14.8, 48).rotation.x = Math.PI / 2
  cylinder(face, m.black, 11.5, 2, 71.17, 178.29, 121.84, 11.5, 48).rotation.x = Math.PI / 2
  batch(face)
  decal(trim, warnings(), 127, 110, 0, 258, 117.04)
  decal(trim, towerBadge(), 175, 172, 0, 753, 118)
  const changer = sideMountChanger(parent)
  const red = new T.MeshBasicMaterial({ color: 0xff172e })
  const tinted = new Map<T.Mesh, T.Material | T.Material[]>()
  return {
    moving,
    // Exclude holders in transfer and the optional cutaway cartridge.
    impactSurfaces: [cadHead.group, nozzleNose.group, spindleBore.group, trim, flood],
    cutaway: showSection,
    update(s: Controller) {
      swivel(s.realism.nozzle)
      const pose = changer.update(s)
      moving.position.y = SMM.tableHeight + SMM.maxNose + s.machine.z
      ways(s.machine.z)
      chain(s.machine.z, moving.visible && !inner.visible)
      spindleAxis.rotation.y = -T.MathUtils.degToRad(s.spindleAngle)
      if (inner.visible) {
        const travel = -T.MathUtils.degToRad(s.spindleTravel)
        drive(travel)
        bearings(travel)
      }
      shaft.rotation.y = spindleAxis.rotation.y + (pose.carrying ? pose.turn : 0)
      incoming.rotation.y = pose.turn - Math.PI
      const target = s.recovery?.target ?? s.segment?.tool ?? s.modal.tool
      const active = pose.swapped ? target : s.modal.tool
      const unlock = toolEvents(s.changerPhase).release
      const growth = s.realism.applyGrowth ? s.realism.growth : 0
      const vibration = s.chatter * 0.055
      const angle = T.MathUtils.degToRad(s.spindleAngle) + s.elapsed * 51
      drawbar(unlock, spindleAxis.rotation.y, inner.visible)
      if (active) {
        const tool = TOOLS[active - 1],
          edge = mounted(tool)
        if (edge) {
          const wear = s.dynamics.rack[active - 1],
            gauge = projection(tool)
          const axial = 1 - (wear.broken - growth + Math.floor(wear.used * 50) / 1000) / (tool.length - gauge)
          const radial = 1 - Math.floor(wear.used * 80) / 1000 / tool.diameter
          edge.scale.set(radial, axial, radial)
          edge.position.y = -gauge * (1 - axial)
        }
      }
      if (target && (s.recovery || s.segment?.kind === 'atc')) nextHolder(TOOLS[target - 1])
      const assigned = s.workProbeMounted || (s.probing && s.workCycle)
      const atSpindle = assigned && active === TOOLS.length
      const arriving = assigned && target === TOOLS.length && pose.carrying
      shaft.visible = !!active && !atSpindle
      incoming.visible = pose.carrying && !!target && !arriving
      probe.g.visible = !!(atSpindle || arriving)
      probe.adjust(s.stock.twin, s.probeTravel)
      probe.led.emissive.setHex(
        s.probing && !s.realism.signalFault && !s.toolChange && performance.now() % 800 < 400
          ? s.probeTriggered
            ? 0xff1500
            : s.realism.battery <= 10
              ? 0xffac14
              : 0x00dd45
          : 0,
      )
      if (pose.carrying) {
        shaft.position.copy(pose.outgoing).sub(moving.position)
        incoming.position.copy(pose.incoming).sub(moving.position)
      } else shaft.position.set(0, 0, 0)
      probe.g.position.copy(arriving ? incoming.position : shaft.position)
      bits.forEach((bit, i) => {
        if (fitted[i] !== TOOLS[i]) {
          bit.removeFromParent()
          bit.traverse((child) => {
            if (child instanceof T.Mesh) child.geometry.dispose()
          })
          fitted[i] = TOOLS[i]
          bit = bits[i] = cutter(shaft, i + 1)
        }
        const carried = pose.carrying && target === i + 1
        bit.visible = active === i + 1 || carried
        if (bit.visible) {
          const tool = TOOLS[i],
            state = s.dynamics.rack[i]
          const loss = state.broken - (carried ? 0 : growth) + Math.floor(state.used * 50) / 1000
          const gauge = projection(tool)
          const ratio = 1 - loss / (tool.length - gauge)
          bit.scale.x = bit.scale.z = 1 - Math.floor(state.used * 80) / 1000 / tool.diameter
          bit.scale.y = ratio
          bit.position.y = -gauge * (1 - ratio)
          // Bend about the collet, never translate the taper out of its socket.
          const deflect = !carried && s.stock.cutting ? Math.min(0.25, s.dynamics.current.deflection) : 0
          bit.rotation.z = Math.atan2(deflect + vibration * Math.sin(angle), Math.max(1, tool.length - gauge))
          bit.position.x = -gauge * Math.sin(bit.rotation.z)
        }
        const parent = carried ? incoming : shaft
        if (bit.parent !== parent) parent.add(bit)
      })
      if (!s.collision && tinted.size) {
        for (const [part, mat] of tinted) part.material = mat
        tinted.clear()
      } else if (s.collision && !tinted.size) {
        const assembly =
          s.collision.startsWith('Coolant') || s.collision.startsWith('Spindle')
            ? tipAssembly
            : s.workProbeMounted
              ? probe.g
              : s.collision.startsWith('Holder')
                ? shaft
                : TOOLS[active - 1]?.reference !== undefined
                  ? shaft
                  : bits[active - 1]
        assembly?.traverseVisible((child) => {
          if (child instanceof T.Mesh) {
            tinted.set(child, child.material)
            child.material = red
          }
        })
      }
    },
  }
}
