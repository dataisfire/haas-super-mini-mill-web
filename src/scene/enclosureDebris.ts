import * as T from 'three'
import type { Controller } from '../cnc/controller'
import { CHAMBER, stepChip, type FlyingChip, type WallImpact } from './debrisPhysics'
import { metal } from './parts'
import { finishes } from './materials'
export function enclosureDebris(parent: T.Group, part: T.Group) {
  const capacity = 160,
    limit = 320
  const particles: (FlyingChip & { age: number; spin: number; active: boolean })[] = Array.from(
    { length: capacity },
    () => ({ x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, age: 0, spin: 0, active: false }),
  )
  const flakes = new T.InstancedMesh(
    new T.TorusGeometry(0.8, 0.23, 3, 9, Math.PI * 1.7),
    metal(0xd9e7f2, 0.76, 0.35),
    capacity,
  )
  const splats = new T.InstancedMesh(new T.PlaneGeometry(2.2, 4), metal(0xb6c4cd, 0.67, 0.41), limit)
  splats.material.side = T.DoubleSide
  flakes.frustumCulled = splats.frustumCulled = false
  flakes.count = splats.count = 0
  flakes.instanceMatrix.setUsage(T.DynamicDrawUsage)
  splats.instanceMatrix.setUsage(T.DynamicDrawUsage)
  parent.add(flakes, splats)
  const obj = new T.Object3D(),
    v = new T.Vector3(),
    normal = new T.Vector3(),
    facing = new T.Vector3(0, 0, 1)
  const impacts: (WallImpact & { age: number; spin: number })[] = []
  let stock: Controller['stock'] | undefined,
    seen = 0,
    cursor = 0,
    serial = 0,
    clean = -1
  return (s: Controller, seconds: number) => {
    const dt = Math.min(0.12, Math.max(0, seconds))
    if (clean !== s.cleanup) {
      clean = s.cleanup
      impacts.length = 0
      for (const p of particles) p.active = false
      splats.count = flakes.count = 0
    }
    if (stock !== s.stock) {
      stock = s.stock
      seen = stock.removed
    }
    const amount = stock.removed - seen
    seen = stock.removed
    const path = stock.lastCut
    if (amount > 0 && path && !s.probing) {
      part.updateWorldMatrix(true, false)
      const count = Math.min(18, Math.max(1, Math.round(amount / 40)))
      const feedAngle = Math.atan2(-(path.to.y - path.from.y), path.to.x - path.from.x)
      const rpm = Math.abs(s.actualRpm) || Math.abs(s.rpm)
      const speed = Math.max(550, Math.min(2400, ((rpm * (s.cutter?.diameter ?? 12) * Math.PI) / 60) * 0.4))
      for (let i = 0; i < count; i++) {
        const p = particles[cursor]
        cursor = (cursor + 1) % capacity
        const t = (i + 0.5) / count,
          a = serial++ * 2.39996323
        v.set(
          T.MathUtils.lerp(path.from.x, path.to.x, t),
          stock.top + path.to.z + 0.6,
          -T.MathUtils.lerp(path.from.y, path.to.y, t),
        )
        part.localToWorld(v)
        Object.assign(p, {
          x: v.x,
          y: v.y,
          z: v.z,
          vx: Math.cos(a + feedAngle) * speed,
          vy: 600 + 700 * Math.abs(Math.sin(a * 3.4)),
          vz: Math.sin(a + feedAngle) * speed,
          age: 0,
          spin: a,
          active: true,
        })
      }
    }
    let count = 0
    for (const p of particles) {
      if (!p.active) continue
      const steps = Math.max(1, Math.ceil(dt / 0.008))
      for (let i = 0; i < steps; i++) {
        const hit = stepChip(p, dt / steps)
        if (hit) {
          impacts.push({ ...hit, age: 0, spin: p.spin })
          if (impacts.length > limit) impacts.shift()
        }
        if (p.y <= CHAMBER.floor || p.age > 2.4) {
          p.active = false
          break
        }
        p.age += dt / steps
      }
      if (!p.active) continue
      p.spin += dt * 15
      obj.position.set(p.x, p.y, p.z)
      obj.rotation.set(p.spin, p.spin * 0.7, p.spin * 0.3)
      obj.scale.set(1.8, 1, 1)
      obj.updateMatrix()
      flakes.setMatrixAt(count++, obj.matrix)
    }
    flakes.count = count
    flakes.visible = count > 0
    flakes.instanceMatrix.needsUpdate = true
    let marks = 0
    for (let i = impacts.length - 1; i >= 0; i--) {
      const hit = impacts[i]
      hit.age += dt
      if (s.modal.coolant && hit.age > 22) {
        impacts.splice(i, 1)
        continue
      }
      if (s.modal.coolant) hit.y -= dt * 2
      obj.position.set(hit.x + hit.normal[0] * 0.2, hit.y, hit.z + hit.normal[2] * 0.2)
      normal.set(...hit.normal)
      obj.quaternion.setFromUnitVectors(facing, normal)
      obj.rotateZ(hit.spin)
      obj.scale.setScalar(1 + 0.6 * Math.abs(Math.sin(hit.spin)))
      obj.updateMatrix()
      splats.setMatrixAt(marks++, obj.matrix)
    }
    splats.count = marks
    splats.visible = marks > 0
    splats.instanceMatrix.needsUpdate = true
    flakes.material.color.setHex(finishes[stock.blank.material].chip)
    splats.material.color.copy(flakes.material.color)
    return count > 0 || (s.modal.coolant && marks > 0)
  }
}
