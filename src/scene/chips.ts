import * as T from 'three'
import type { Controller } from '../cnc/controller'
import { TOOLS, clamp, VISE } from '../cnc/machine'
import { finishes } from './materials'
import { metal } from './parts'

// Visual chips only. Geometry removal and volume measurements live in Stock.
export function chips(parent: T.Group) {
  const capacity = 440
  const strip = new T.TorusGeometry(0.86, 0.21, 5, 12, Math.PI * 1.67)
  const batch = new T.InstancedMesh(strip, metal(0xe1ebf5, 0.85, 0.26), capacity)
  batch.frustumCulled = false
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
  }))
  const obj = new T.Object3D()
  let next = 0,
    seen = 0,
    generation = -1
  return (s: Controller, dt: number) => {
    if (generation !== s.stock.generation) {
      generation = s.stock.generation
      batch.material.color.setHex(finishes[s.stock.blank.material].chip)
      seen = 0
      for (const chip of particles) chip.age = Infinity
    }
    const amount = s.stock.removed - seen
    seen = s.stock.removed
    if (amount > 0 && s.rpm && (s.running || s.jogDir)) {
      const p = s.physical
      for (let i = 0; i < clamp(Math.ceil(amount / 4), 1, 22); i++) {
        const chip = particles[next]
        next = (next + 1) % capacity
        const a = next * 2.4
        const r = TOOLS[s.modal.tool - 1].diameter * 0.5
        chip.x = p.x + Math.cos(a) * r
        chip.y = s.stock.top + Math.min(0, p.z) + 0.6
        chip.z = -p.y + Math.sin(a) * r
        chip.dx = 115 * Math.cos(a + 0.4) * s.modal.spindle
        chip.dy = 325 + 94 * Math.cos(a * 4)
        chip.dz = 130 * Math.sin(a + 0.4) * s.modal.spindle
        chip.age = -(next % 5) * 0.012
        chip.spin = next * 9.87
        chip.size = 1 + Math.sin(a * 23) * 0.38
      }
    }
    let count = 0
    for (const chip of particles) {
      if (chip.age > 14) continue
      if (s.powered && !s.emergency) {
        chip.age = chip.age <= 0 ? -chip.age + 0.002 : chip.age + dt
        const steps = Math.max(1, Math.ceil(dt / 0.009)),
          h = dt / steps
        for (let j = 0; j < steps; j++) {
          chip.dy -= 9810 * h
          chip.x += chip.dx * h
          chip.z += chip.dz * h
          chip.y += chip.dy * h
          const sample = s.stock.sample(chip.x, -chip.z)
          const floor = sample ? s.stock.top + sample.z : Math.abs(chip.x) < 76 ? VISE.bed + 5.5 : 0
          if (chip.y < floor && chip.dy < 0) {
            chip.y = floor
            chip.dy = chip.dy < -100 ? -chip.dy * 0.24 : 0
            const wash = s.modal.coolant && sample
            chip.dx = wash
              ? Math.sign(chip.x || 1) * 92
              : floor === 0 && s.auger
                ? -s.auger * 145
                : chip.dx * 0.73
            chip.dz = wash ? chip.dz * 0.96 : chip.dz * 0.73
          }
          chip.spin += h * (Math.abs(chip.dy) * 0.11 + Math.abs(chip.dx) * 0.03)
          if (Math.abs(chip.x) > 455 || Math.abs(chip.z) > 155) chip.age = Infinity
        }
      }
      obj.position.set(chip.x, chip.y + 0.4, chip.z)
      obj.rotation.set(Math.PI / 2 + 0.4 * Math.sin(chip.spin), chip.spin * 0.2, chip.spin)
      const size = chip.size * clamp((14 - chip.age) * 2, 0, 1)
      obj.scale.set(size * 1.5, size, size * 0.72)
      obj.updateMatrix()
      batch.setMatrixAt(count++, obj.matrix)
    }
    batch.count = count
    batch.visible = count > 0
    batch.instanceMatrix.needsUpdate = true
    return count > 0 && s.powered && !s.emergency
  }
}
