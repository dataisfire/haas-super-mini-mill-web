import { referenceCoolant } from './referenceCoolant'
import { cadAssembly, CAD_DATUM } from './machineCAD'
import { workSensor } from './workSensor'
import * as T from 'three'
import { group, box, bolt, profile, batch, cylinder, m, metal, decal, mesh } from './parts'
import { towerBadge, warnings } from './labels'
import { sideMountChanger } from './smtc'
import {
  TOOLS,
  projection,
  SMM,
  HOLDER,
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
  if (tool.kind === 'End Mill') cylinder(g, m.gunmetal, r * 0.89, 0.4, 0, -tool.length + 0.2)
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
  box(g, m.gunmetal, 64, 117, 166, 191, 205, 20, 4)
  box(g, m.black, 40, 82, 11, 193, 207, 104, 3)
  for (const s of [-1, 1]) bolt(g, 192, 204 + s * 45, 109)
  batch(g)
  return g
}

// The cutaway retains the nose and shows the spindle axis without the
// head sheet metal. The cartridge is schematic, not an internal CAD model.
function sleeve(g: T.Group, mat: T.Material, r: number, h: number, y: number, base = r) {
  const lo = y - h / 2,
    hi = y + h / 2
  const bore = (v: number) => Math.max(12.5, 22.25 - (v * 7) / 48)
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
    ),
  )
}
function cartridge(parent: T.Group) {
  const g = group(parent)
  sleeve(g, m.cast, 98, 256, 182, 98)
  sleeve(g, m.gunmetal, 103, 18, 70, 103)
  cylinder(g, m.gunmetal, 102, 24, 0, 305, 0, 102, 48)
  cylinder(g, m.steel, 76, 87, 0, 350, 0, 76, 48)
  cylinder(g, m.carbon, 108, 310, 0, 540, 0, 108, 48)
  cylinder(g, m.satin, 106, 24, 0, 395, 0, 106, 48)
  for (let i = 0; i < 10; i++) cylinder(g, m.cast, 112, 9, 0, 425 + i * 24, 0, 112, 48)
  cylinder(g, m.gunmetal, 110, 26, 0, 688, 0, 110, 48)
  cylinder(g, m.cast, 78, 85, 0, 735, 0, 78, 48)
  box(g, m.dark, 184, 150, 255, 0, 240, -210, 10)
  box(g, m.cast, 212, 510, 86, 0, 427, -334, 6)
  batch(g)
  return g
}
// Rear fittings carry the flexible low hoses checked by the stock solver.
// The other three discharge faces come from the original Rev 2 solids.
const outlets = [
  [55, -54, -51],
  [-55, -54, -51],
  [79.45, 26.8, -29.6],
  [59.97, 26.8, 56.6],
  [-42.49, 26.8, 80.82],
]
function nose(parent: T.Group) {
  const g = group(parent)
  sleeve(g, m.satin, 110, 13, 48, 110)
  sleeve(g, m.gunmetal, 85, 14, 35, 81)
  sleeve(g, m.steel, 81, 21, 18, 66)
  sleeve(g, m.chrome, HOLDER.nose.radius, 7, 5, HOLDER.nose.radius)
  sleeve(g, m.rubber, 52, 2, 1)
  for (let i = 0; i < 12; i++) {
    const a = (Math.PI * i) / 6
    cylinder(g, m.gunmetal, 5, 13, Math.cos(a) * 98, 41, Math.sin(a) * 98, 5, 6)
    const plate = group(g)
    plate.rotation.y = a
    box(plate, m.rubber, 2, 4, 3, 0, 5, 66)
  }
  cylinder(g, m.cast, 82, 40, 0, 69, 0, 82, 64)
  batch(g)
  const hoses = group(parent)
  for (const [i, [x, y, z]] of outlets.entries()) {
    const flexible = i < 2
    const g = flexible ? hoses : group(parent)
    if (!flexible) g.name = 'Fallback nozzle'
    const tip = new T.Vector3(x, y, z)
    const axis = new T.Vector3(x, 100 + y, z).normalize()
    const root = tip.clone().addScaledVector(axis, 23)
    const stem = new T.Vector3(x, 0, z).normalize().multiplyScalar(106)
    if (flexible) stem.set(i === 0 ? 103 : -113, 66, i === 0 ? -97 : -58)
    else stem.y = 77
    const path = flexible
      ? new T.CatmullRomCurve3([
          stem,
          new T.Vector3(Math.sign(x) * 118, 0, -91),
          new T.Vector3(Math.sign(x) * 102, -27, -91),
          root,
        ])
      : new T.QuadraticBezierCurve3(stem, new T.Vector3(x * 1.48, 28, z * 1.48), root)
    if (!flexible) cylinder(g, m.brass, 10, 16, stem.x, 77, stem.z, 10, 6)
    const links = Math.ceil(path.getLength() / 10)
    for (let j = 0; j < links; j++) {
      const t = (j + 0.5) / links
      const link = cylinder(g, m.blue, 10, 13, 0, 0, 0, 7, 16)
      link.position.copy(path.getPointAt(t))
      link.quaternion.setFromUnitVectors(new T.Vector3(0, -1, 0), path.getTangentAt(t))
    }
    const nozzle = cylinder(g, m.orange, 9, 23, 0, 0, 0, 4.6, 20)
    nozzle.position.lerpVectors(tip, root, 0.5)
    nozzle.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), axis)
    const bore = cylinder(g, m.black, 3.4, 0.2)
    bore.position.copy(tip)
    bore.quaternion.copy(nozzle.quaternion)
  }
  batch(hoses)
  return g
}

// One chain end travels with Z and the other stays on the column. Move
// the loop half the head displacement so link pitch and arc radius hold.
function energyChain(parent: T.Group) {
  const g = group(parent)
  const startZ = -170,
    fixedZ = -692,
    fixedY = 2020
  const radius = (startZ - fixedZ) / 2
  const headY = SMM.layout.headHeight - 21
  const tangentY = SMM.layout.height - radius - 26.5
  const length = 2 * tangentY - headY - fixedY + Math.PI * radius
  const pitch = length / 28
  const geo = new T.BoxGeometry(184, 53, pitch - 0.5)
  const links = Array.from({ length: 28 }, (_, i) => mesh(g, i % 2 ? m.rubber : m.carbon, geo))
  let lastZ = Infinity
  return (z: number, visible: boolean) => {
    g.visible = visible
    if (!visible || z === lastZ) return
    lastZ = z
    const bend = tangentY + z / 2
    const leg = bend - (headY + z)
    links.forEach((link, i) => {
      const d = (i + 0.5) * pitch - leg
      const arc = Math.max(0, Math.min(Math.PI, d / radius))
      const drop = Math.max(-d, d - Math.PI * radius, 0)
      link.position.set(0, bend + radius * Math.sin(arc) - drop, startZ - radius * (1 - Math.cos(arc)))
      link.rotation.x = Math.PI / 2 - arc
    })
  }
}

export function spindle(parent: T.Group) {
  const moving = group(parent)
  const housing = head(moving)
  const tipAssembly = group(moving)
  const fallback = nose(tipAssembly)
  const offset = new T.Vector3(0, -CAD_DATUM.gaugeY, -CAD_DATUM.spindleZ)
  const cadHead = cadAssembly(
    moving,
    (_, i) => i >= 79 && i <= 135 && !(i >= 86 && i <= 91) && !(i >= 104 && i <= 124),
    offset,
  )
  const manifold = cadAssembly(
    tipAssembly,
    (_, i) => (i >= 86 && i <= 91 && i !== 89) || (i >= 104 && i <= 115 && i !== 107),
    offset,
  )
  const nozzleNose = cadAssembly(tipAssembly, (_, i) => i >= 116 && i <= 124 && i !== 117, offset)
  const spindleAxis = group(tipAssembly)
  const spindleBore = cadAssembly(spindleAxis, (_, i) => i === 117, offset)
  const inner = cartridge(moving)
  let cadReady = false
  const sections = [cadHead, manifold, nozzleNose, spindleBore]
  Promise.all(sections.map(({ ready }) => ready))
    .then(() => {
      cadReady = true
      housing.visible = false
      for (const item of tipAssembly.children) if (item.name === 'Fallback nozzle') item.visible = false
      showSection(inner.visible)
    })
    .catch(() => {
      for (const section of sections) section.group.visible = false
    })
  function showSection(open: boolean) {
    housing.visible = !cadReady && !open
    cadHead.group.visible = nozzleNose.group.visible = spindleAxis.visible = trim.visible = cadReady && !open
    fallback.visible = !cadReady || open
    changer.shroud.visible = !open
    inner.visible = open
  }
  // Reuse the same 31 cutter meshes during a transfer. Only the two
  // gripped holders move on the arm. The head stays at machine Z zero.
  const shaft = group(moving)
  const incoming = group(moving)
  const mounted = holder(shaft),
    nextHolder = holder(incoming)
  const drawbar = cylinder(moving, m.steel, 10, 175, 0, 197, 0)
  const fingers = Array.from({ length: 6 }, (_, i) => {
    const jaw = group(moving)
    jaw.rotation.y = (i * Math.PI) / 3
    return box(jaw, m.steel, 4, 6, 3, 0, 90, 6.6, 0.3)
  })
  const probe = workSensor(moving)
  const fitted = TOOLS.slice()
  const bits = TOOLS.map((_, i) => cutter(shaft, i + 1))
  const chain = energyChain(parent)
  const trim = group(moving)
  trim.visible = false
  decal(trim, warnings(), 127, 110, 0, 242, 118)
  decal(trim, towerBadge(), 175, 172, 0, 753, 118)
  box(trim, m.carbon, 206, 50, 200, 0, 936, -175, 6)
  box(parent, m.carbon, 210, 165, 195, 0, 1970, -692, 6)
  const changer = sideMountChanger(parent)
  const red = new T.MeshBasicMaterial({ color: 0xff172e })
  const tinted = new Map<T.Mesh, T.Material | T.Material[]>()
  const updateWater = referenceCoolant(moving, outlets)
  return {
    moving,
    cutaway: showSection,
    update(s: Controller, dt: number) {
      const pose = changer.update(s)
      moving.position.y = SMM.tableHeight + SMM.maxNose + s.machine.z
      chain(s.machine.z, moving.visible && !inner.visible)
      spindleAxis.rotation.y = -T.MathUtils.degToRad(s.spindleAngle)
      shaft.rotation.y = spindleAxis.rotation.y + (pose.carrying ? pose.turn : 0)
      incoming.rotation.y = pose.turn - Math.PI
      const target = s.segment?.tool ?? s.modal.tool
      const active = pose.swapped ? target : s.modal.tool
      const unlock =
        T.MathUtils.smoothstep(s.toolChange, 0.34, 0.39) - T.MathUtils.smoothstep(s.toolChange, 0.75, 0.8)
      drawbar.position.y = 197 - unlock * 8
      for (const finger of fingers) {
        finger.position.z = 6.6 + unlock * 4
        finger.position.y = 90 - unlock * 2
      }
      if (active) {
        const tool = TOOLS[active - 1],
          edge = mounted(tool)
        if (edge) {
          const wear = s.dynamics.rack[active - 1],
            gauge = projection(tool)
          const axial = 1 - (wear.broken + Math.floor(wear.used * 50) / 1000) / (tool.length - gauge)
          const radial = 1 - Math.floor(wear.used * 80) / 1000 / tool.diameter
          edge.scale.set(radial, axial, radial)
          edge.position.y = -gauge * (1 - axial)
        }
      }
      if (target && s.segment?.kind === 'atc') nextHolder(TOOLS[target - 1])
      const assigned = s.workProbeMounted || (s.probing && s.workCycle)
      const atSpindle = assigned && active === TOOLS.length
      const arriving = assigned && target === TOOLS.length && pose.carrying
      shaft.visible = !!active && !atSpindle
      incoming.visible = pose.carrying && !!target && !arriving
      probe.g.visible = !!(atSpindle || arriving)
      probe.adjust(s.stock.twin)
      probe.led.emissive.setHex(
        s.probing && !s.toolChange && performance.now() % 800 < 400
          ? s.probeTriggered
            ? 0xff1500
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
          const loss = state.broken + Math.floor(state.used * 50) / 1000
          const gauge = projection(tool)
          const ratio = 1 - loss / (tool.length - gauge)
          bit.scale.x = bit.scale.z = 1 - Math.floor(state.used * 80) / 1000 / tool.diameter
          bit.scale.y = ratio
          bit.position.y = -gauge * (1 - ratio)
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
      updateWater(s, dt)
    },
  }
}
