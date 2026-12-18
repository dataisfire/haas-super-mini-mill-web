import { workSensor } from './workSensor'
import * as T from 'three'
import { group, box, bolt, profile, batch, cylinder, m, metal, tube, decal, mesh, canvasMap } from './parts'
import { towerBadge, warnings } from './labels'
import { sideMountChanger } from './smtc'
import { TOOLS, projection, SMM, HOLDER, drillSlope } from '../cnc/machine'
import type { Controller } from '../cnc/controller'

import { holder, shank } from './tooling'
// Helical cutting edges with a cylindrical land and recessed flute on each tooth.
function cutter(parent: T.Group, index: number) {
  const g = group(parent)
  const tool = TOOLS[index - 1]
  if (!tool) return g
  const r = tool.diameter / 2
  const start = projection(tool) - 1.5
  const length = tool.length - start
  const original = !tool.holder && index <= 2
  const DRILL_SLOPE = drillSlope(tool)
  const fluteLength =
    tool.cutLength ??
    (tool.kind === 'Slot Mill'
      ? 4
      : original
        ? index === 1
          ? 26
          : 43
        : Math.min(3.7 * tool.diameter, length * 0.84))
  if (original) shank(g, index, tool.length)
  else {
    const neck = tool.kind === 'Slot Mill' ? r * 0.4 : (tool.shankDiameter ?? tool.diameter) / 2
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
      tool.kind === 'Drill' && DRILL_SLOPE > 0
        ? Math.min(1, h / (r * DRILL_SLOPE))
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
  // Loc-Line style segmented coolant hoses.
  for (const sign of [-1, 1]) {
    const path = new T.CatmullRomCurve3([
      new T.Vector3(121 * sign, 54, -82),
      new T.Vector3(119 * sign, 17, -91),
      new T.Vector3(101 * sign, -14, -91),
      new T.Vector3(73 * sign, -37, -68),
    ])
    cylinder(g, m.brass, 13, 22, 121 * sign, 38, -82, 13, 6)
    for (let j = 0; j < 10; j++) {
      const t = (j + 2) / 12
      const o = cylinder(g, m.blue, 12, 12, 0, 0, 0, 8, 14)
      o.position.copy(path.getPointAt(t))
      o.quaternion.setFromUnitVectors(new T.Vector3(0, -1, 0), path.getTangentAt(t))
    }
    const nozzle = cylinder(g, m.orange, 11, 29, 64 * sign, -43, -60, 5, 16)
    nozzle.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), new T.Vector3(sign, 0.7, -1).normalize())
    const orifice = cylinder(g, m.black, 3.45, 0.16, 0, 0, 0, 3.45, 20)
    orifice.quaternion.copy(nozzle.quaternion)
    orifice.position.set(0, -14.54, 0).applyQuaternion(nozzle.quaternion).add(nozzle.position)
    tube(g, m.rubber, 10, [
      [sign * 86, 142, -38],
      [sign * 118, 155, -165],
      [sign * 105, 204, -300],
      [sign * 94, 225, -386],
    ])
  }
  batch(g)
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

function coolant(parent: T.Group) {
  const g = group(parent)
  const pos = new T.BufferAttribute(new Float32Array(840 * 3), 3)
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', pos)
  const dot = canvasMap(32, 32, (c) => {
    const grad = c.createRadialGradient(16, 16, 1, 16, 16, 15)
    grad.addColorStop(0, '#fff')
    grad.addColorStop(1, '#fff0')
    c.fillStyle = grad
    c.fillRect(0, 0, 32, 32)
  })
  const mat = new T.PointsMaterial({
    color: 0xd1f2ff,
    size: 6,
    opacity: 0.85,
    transparent: true,
    depthWrite: false,
    map: dot,
  })
  const stream = new T.Points(geo, mat)
  stream.frustumCulled = false
  g.add(stream)
  const water = new T.MeshStandardMaterial({
    color: 0xa9dcfa,
    metalness: 0.34,
    roughness: 0.1,
    transparent: true,
    opacity: 0.36,
    depthWrite: false,
  })
  const jets = [-1, 1].map((sign) => {
    const nozzle = group(g, sign * 56, -48, -51)
    tube(
      nozzle,
      water,
      3.1,
      [
        [0, 0, 0],
        [-22 * sign, -16, 20],
        [-47 * sign, -42, 43],
        [-56 * sign, -57, 51],
      ],
      14,
    )
    return nozzle
  })
  const seeds = Array.from({ length: pos.count }, (_, i) => Math.abs(Math.sin(i * 13.257) * 635.2) % 1)
  let clock = 0
  return (s: Controller, dt: number) => {
    g.visible = s.modal.coolant
    if (!g.visible) return
    clock += dt
    const length = s.workProbeMounted ? s.stock.twin.sensorLength : (s.cutter?.length ?? 0)
    const p = s.physical
    const impact = s.stock.sample(p.x, p.y)
    const height = Math.max(1, length - 48 + p.z - (impact?.z ?? -s.stock.top))
    for (const jet of jets) jet.scale.y = height / 57
    for (let i = 0; i < pos.count; i++) {
      const sign = i % 2 ? 1 : -1
      const seed = seeds[i]
      const f = (i * 0.618 + clock * (3 + seed)) % 1
      const a = i * 31.49
      let x, y, z
      if (f < 0.65) {
        const v = f / 0.65
        const spread = (1.5 + v * 5) * seed
        x = 56 * sign * (1 - v) + Math.sin(a) * spread
        z = -51 * (1 - v) + Math.cos(a) * spread
        y = -48 - height * (0.67 * v + 0.33 * v * v)
      } else {
        const v = (f - 0.65) / 0.35
        const radius = 5 + v * (22 + seed * 32)
        x = radius * Math.sin(a)
        z = radius * Math.cos(a)
        const air = !impact
        y = -48 - height + (air ? -v * 110 : v * (1 - v) * (7 + seed * 34) - v * v * 8)
      }
      if (i % 4 === 0 && impact) {
        // Carry the fluid film across the sampled surface and drop it past the free edge.
        const side = i % 8 === 0 ? 1 : -1
        const reach = s.stock.halfX - side * p.x
        const distance = f * (reach + 38)
        x = side * distance
        z = Math.sin(a) * Math.min(28, distance * 0.35)
        const surface = s.stock.sample(p.x + x, p.y - z)
        const fall = Math.max(0, distance - reach) / 190
        y = -length - p.z + (surface ? surface.z + 0.4 + seed * 0.55 : -4905 * fall * fall)
      }
      pos.setXYZ(i, x, y, z)
    }
    pos.needsUpdate = true
  }
}

export function spindle(parent: T.Group) {
  const moving = group(parent)
  const housing = head(moving)
  const inner = cartridge(moving)
  const tipAssembly = nose(moving)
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
  const changer = sideMountChanger(parent)
  let startYaw = 0
  const red = new T.MeshBasicMaterial({ color: 0xff172e })
  const tinted = new Map<T.Mesh, T.Material | T.Material[]>()
  const updateWater = coolant(moving)
  return {
    moving,
    cutaway(open: boolean) {
      housing.visible = changer.shroud.visible = !open
      inner.visible = open
    },
    update(s: Controller, dt: number) {
      const pose = changer.update(s, dt)
      moving.position.y = SMM.tableHeight + SMM.maxNose + s.machine.z
      chain(s.machine.z, moving.visible && housing.visible)
      if (s.toolChange > 0) shaft.rotation.y = startYaw * (1 - T.MathUtils.smoothstep(s.toolChange, 0, 0.23))
      else {
        shaft.rotation.y -= Math.sign(s.actualRpm) * dt * Math.min(38, (Math.abs(s.actualRpm) * Math.PI) / 30)
        startYaw = Math.atan2(Math.sin(shaft.rotation.y), Math.cos(shaft.rotation.y))
      }
      const target = s.segment?.tool ?? s.modal.tool
      const active = pose.swapped ? target : s.modal.tool
      const unlock =
        T.MathUtils.smoothstep(s.toolChange, 0.34, 0.39) - T.MathUtils.smoothstep(s.toolChange, 0.75, 0.8)
      drawbar.position.y = 197 - unlock * 8
      for (const finger of fingers) {
        finger.position.z = 6.6 + unlock * 4
        finger.position.y = 90 - unlock * 2
      }
      if (active) mounted(TOOLS[active - 1])
      if (target) nextHolder(TOOLS[target - 1])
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
