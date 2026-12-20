import * as T from 'three'
import { chipLaunch } from './debrisPhysics'
import type { Controller } from '../cnc/controller'
import { SMM, TABLE_CENTER, clamp, VISE, SLOT_CENTERS } from '../cnc/machine'
import type { Stock } from '../cnc/stock'
import { finishes } from './materials'
import { metal } from './parts'

// Curled metal strips. This is a bounded visual sample, independent of the
// stock removal integral and the collision model.
function ribbon() {
  const p: number[] = [],
    idx: number[] = []
  for (let i = 0; i <= 18; i++) {
    const t = i / 18,
      a = t * 8.1,
      r = 0.31 + t * 0.65
    for (const side of [-1, 1]) p.push(Math.cos(a) * r, Math.sin(a) * r, side * 0.27 + t * 0.73 - 0.36)
    const j = i * 2
    if (i) idx.push(j - 2, j, j - 1, j - 1, j, j + 1)
  }
  const geometry = new T.BufferGeometry()
  geometry.setAttribute('position', new T.Float32BufferAttribute(p, 3))
  geometry.setIndex(idx)
  geometry.computeVertexNormals()
  return geometry
}

// Coordinates local to the workpiece, with Y up. The table and jaw
// positions remain fixed when the workpiece shifts in the vise.
export function landing(s: Stock, x: number, z: number) {
  const px = x + (s.blank.shift ?? 0),
    py = s.origin.y - TABLE_CENTER.y - z
  const top = s.sample(x, -z)?.z
  if (top !== undefined && top > -s.height + 0.001) return s.top + top
  if (Math.abs(px) > SMM.table.width / 2 || Math.abs(py) > SMM.table.depth / 2) return -Infinity
  if (Math.abs(px) <= VISE.jawWidth / 2) {
    if (Math.abs(z) >= s.halfY && Math.abs(z) <= s.halfY + VISE.jawDepth + (s.blank.liner ?? 0))
      return VISE.jawTop
    if (Math.abs(px) <= 70 && Math.abs(Math.abs(z) - (s.halfY - (s.blank.inset ?? 8))) <= 5)
      return s.top - s.height
    return VISE.bodyHeight
  }
  if (Math.abs(px) < 115 && Math.abs(py) < 35) return VISE.base
  for (const y of SLOT_CENTERS)
    if (Math.abs(y - py) < SMM.table.slot / 2)
      return (
        -SMM.table.throat -
        SMM.table.undercutDepth -
        (Math.abs(y - py) < SMM.table.reliefWidth / 2 ? SMM.table.relief : 0)
      )
  return 0
}
export function chips(parent: T.Group) {
  const capacity = 500
  const batch = new T.InstancedMesh(ribbon(), metal(0xe1ebf5, 0.78, 0.34), capacity)
  batch.material.side = T.DoubleSide
  batch.frustumCulled = false
  batch.count = 0
  batch.instanceMatrix.setUsage(T.DynamicDrawUsage)
  parent.add(batch)
  const particles = Array.from({ length: capacity }, () => ({
    x: 0,
    y: 0,
    z: 0,
    dx: 0,
    dy: 0,
    dz: 0,
    age: Infinity,
    size: 1,
    spin: 0,
    rest: false,
    swept: false,
  }))
  const obj = new T.Object3D(),
    color = new T.Color()
  let next = 0,
    seen = 0,
    old: Stock | undefined,
    clean = -1,
    active = false,
    sequence = 0
  return (s: Controller, dt: number, inspecting = false) => {
    const stock = s.stock
    if (stock !== old || clean !== s.cleanup) {
      old = stock
      clean = s.cleanup
      batch.material.color.setHex(finishes[stock.blank.material].chip)
      seen = stock.removed
      for (const chip of particles) chip.age = Infinity
      batch.visible = active = false
      batch.count = next = sequence = 0
    }
    const amount = stock.removed - seen,
      path = stock.lastCut
    seen = stock.removed
    if (amount > 0 && path && !s.isGraphics && !s.probing) {
      const feed = Math.atan2(path.from.y - path.to.y, path.to.x - path.from.x)
      const count = clamp(Math.round(amount / 9), 1, 34)
      for (let i = 0; i < count; i++) {
        const chip = particles[next]
        next = (next + 1) % capacity
        const seed = sequence++
        const launch = chipLaunch(
          seed,
          feed,
          path.rpm ?? s.actualRpm,
          path.radius,
          path.feedPerTooth ?? 0,
          stock.blank.material,
          s.modal.coolant,
        )
        const a = launch.contact
        const t = (i + 0.5) / count
        const x = T.MathUtils.lerp(path.from.x, path.to.x, t) + Math.cos(a) * path.radius
        const z = -T.MathUtils.lerp(path.from.y, path.to.y, t) + Math.sin(a) * path.radius
        const speed = clamp(launch.speed * 0.13, 65, 420)
        chip.x = x
        chip.y = Math.max(landing(stock, x, z), stock.top + Math.max(-6, Math.min(0, path.to.z))) + 0.8
        chip.z = z
        chip.dx = speed * Math.cos(launch.direction)
        chip.dz = speed * Math.sin(launch.direction)
        chip.dy = clamp(launch.vy * 0.28, 140, 530)
        chip.age = -0.03 * t
        chip.spin = seed * 9.87
        chip.size = launch.size * (0.88 + Math.sin(a * 23) * 0.34)
        chip.rest = chip.swept = false
      }
      active = true
    }
    batch.visible = !inspecting && batch.count > 0
    if (!active && !s.auger && !s.modal.coolant) return false
    let count = 0
    active = false
    const duration = Math.min(dt, 0.24)
    for (const chip of particles) {
      if (chip.age === Infinity) continue
      const wash =
        s.modal.coolant && !chip.swept && Math.hypot(chip.x - s.physical.x, chip.z + s.physical.y) < 27
      if (
        wash ||
        (s.auger && chip.y < 1) ||
        (amount > 0 && chip.rest && Math.abs(chip.y - landing(stock, chip.x, chip.z)) > 0.1)
      )
        chip.rest = false
      if (!chip.rest) {
        const span = chip.age <= 0 ? Math.min(duration, 0.016) : duration
        chip.age = Math.max(0, chip.age) + span
        const steps = Math.max(1, Math.ceil(span / 0.009)),
          h = span / steps
        for (let j = 0; j < steps; j++) {
          const prev = chip.y
          chip.dy -= 9810 * h
          chip.x += chip.dx * h
          chip.z += chip.dz * h
          chip.y += chip.dy * h
          const floor = landing(stock, chip.x, chip.z)
          if (floor > prev + 0.8) {
            // Bounce off a pocket wall instead of teleporting onto its lip.
            chip.x -= chip.dx * h
            chip.z -= chip.dz * h
            chip.dx *= -0.28
            chip.dz *= -0.28
          } else if (chip.y <= floor && chip.dy < 0) {
            chip.y = floor
            chip.dy = chip.dy < -105 ? -chip.dy * 0.22 : 0
            if (wash) {
              chip.dx = Math.sign(chip.x - s.physical.x || 1) * 160
              chip.dz *= 0.8
              chip.swept = true
            } else if (floor <= 0 && s.auger) chip.dx = -s.auger * 200
            else {
              chip.dx *= 0.76
              chip.dz *= 0.76
            }
            if (!chip.dy && Math.abs(chip.dx) + Math.abs(chip.dz) < 8) {
              chip.rest = true
              chip.dx = chip.dz = 0
              break
            }
          }
          chip.spin += h * (Math.abs(chip.dy) * 0.09 + Math.abs(chip.dx) * 0.035)
          if (chip.y < -50 || chip.age > 5) {
            chip.age = Infinity
            break
          }
        }
        if (chip.age === Infinity) continue
        active ||= !chip.rest
      }
      obj.position.set(chip.x, chip.y + 0.5 * chip.size, chip.z)
      obj.rotation.set(Math.PI / 2 + 0.17 * Math.sin(chip.spin), chip.spin * 0.2, chip.spin)
      obj.scale.set(chip.size * 1.65, chip.size, chip.size * 0.74)
      obj.updateMatrix()
      batch.setMatrixAt(count, obj.matrix)
      batch.setColorAt(count++, color.setScalar(0.58 + 0.32 * Math.sin(chip.spin * 3.6)))
    }
    batch.count = count
    batch.visible = !inspecting && count > 0
    batch.instanceMatrix.needsUpdate = true
    if (batch.instanceColor) batch.instanceColor.needsUpdate = true
    return active
  }
}
