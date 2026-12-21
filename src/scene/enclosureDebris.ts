import * as T from 'three'
import { windowLift } from './accessGeometry'
import type { Controller } from '../cnc/controller'
import {
  CHAMBER,
  chipLaunch,
  doorTravel,
  washMark,
  stepChip,
  type FlyingChip,
  type WallImpact,
} from './debrisPhysics'
import { metal } from './parts'
import { finishes } from './materials'
export function enclosureDebris(parent: T.Group, part: T.Group) {
  const capacity = 160,
    limit = 320
  const particles: (FlyingChip & { age: number; spin: number; active: boolean; size: number })[] = Array.from(
    { length: capacity },
    () => ({ x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, age: 0, spin: 0, active: false, size: 1 }),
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
  const impacts: (WallImpact & { wet: number; spin: number; size: number })[] = []
  let stock: Controller['stock'] | undefined,
    seen = 0,
    cursor = 0,
    serial = 0,
    clean = -1
  return (s: Controller, seconds: number, shell = true, inspecting = false) => {
    const dt = Math.min(0.12, Math.max(0, seconds))
    if (clean !== s.cleanup) {
      seen = s.stock.removed
      serial = cursor = 0
      clean = s.cleanup
      impacts.length = 0
      for (const p of particles) p.active = false
      splats.count = flakes.count = 0
    }
    if (stock !== s.stock) {
      for (const p of particles) p.active = false
      stock = s.stock
      seen = stock.removed
    }
    const amount = stock.removed - seen
    seen = stock.removed
    const path = stock.lastCut
    if (amount > 0 && path && !s.probing && !s.isGraphics) {
      part.updateWorldMatrix(true, false)
      const count = Math.min(24, Math.max(1, Math.ceil(amount / 22)))
      const feedAngle = Math.atan2(-(path.to.y - path.from.y), path.to.x - path.from.x)
      const rpm = path.rpm ?? (s.actualRpm || s.rpm * s.modal.spindle)
      for (let i = 0; i < count; i++) {
        const p = particles[cursor]
        cursor = (cursor + 1) % capacity
        const t = (i + 0.5) / count
        const a = serial++ * 2.39996323
        const { direction, contact, speed, vy, size } = chipLaunch(
          serial,
          feedAngle,
          rpm,
          path.radius,
          path.feedPerTooth ?? 0,
          stock.blank.material,
          s.modal.coolant,
        )
        v.set(
          T.MathUtils.lerp(path.from.x, path.to.x, t) + Math.cos(contact) * path.radius,
          stock.top + Math.max(-5, path.to.z) + 0.8,
          -T.MathUtils.lerp(path.from.y, path.to.y, t) + Math.sin(contact) * path.radius,
        )
        part.localToWorld(v)
        Object.assign(p, {
          x: v.x,
          y: v.y,
          z: v.z,
          vx: Math.cos(direction) * speed,
          vy,
          vz: Math.sin(direction) * speed,
          size,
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
        const hit = stepChip(p, dt / steps, s.door, s.windows)
        if (hit) {
          impacts.push({ ...hit, wet: 0, spin: p.spin, size: p.size })
          p.active = false
          if (impacts.length > limit) impacts.shift()
        }
        if (
          !p.active ||
          p.y <= CHAMBER.floor ||
          p.age > 2.4 ||
          p.z > CHAMBER.front + 88 ||
          p.x > CHAMBER.right + 88 ||
          p.x < CHAMBER.left - 88 ||
          p.y > CHAMBER.ceiling
        ) {
          p.active = false
          break
        }
        p.age += dt / steps
      }
      if (!p.active) continue
      p.spin += dt * 15
      obj.position.set(p.x, p.y, p.z)
      obj.rotation.set(p.spin, p.spin * 0.7, p.spin * 0.3)
      obj.scale.set(1.8 * p.size, p.size, p.size)
      obj.updateMatrix()
      flakes.setMatrixAt(count++, obj.matrix)
    }
    flakes.count = count
    flakes.visible = count > 0 && !inspecting
    flakes.instanceMatrix.needsUpdate = true
    let marks = 0
    for (let i = impacts.length - 1; i >= 0; i--) {
      const hit = impacts[i]
      if (s.modal.coolant) hit.wet += dt
      if (washMark(hit, hit.wet, s.auger, s.modal.coolant || s.auger ? dt : 0)) {
        impacts.splice(i, 1)
        continue
      }
      if (!shell && hit.surface !== 'rear' && hit.surface !== 'tray') continue
      if (hit.surface === 'rear' && hit.x < -300 && hit.y > 1372) continue
      const dx = hit.surface === 'door' ? (hit.doorOffset ?? 0) - doorTravel(s.door) : 0
      const dy = hit.windowSide ? windowLift(s.windows[hit.windowSide].lift) - (hit.liftOffset ?? 0) : 0
      obj.position.set(
        hit.x + dx + hit.normal[0] * 0.9,
        hit.y + dy + hit.normal[1] * 0.9,
        hit.z + hit.normal[2] * 0.9,
      )
      normal.set(...hit.normal)
      obj.quaternion.setFromUnitVectors(facing, normal)
      obj.rotateZ(hit.spin)
      obj.scale.setScalar(hit.size * (1 + 0.6 * Math.abs(Math.sin(hit.spin))))
      obj.updateMatrix()
      splats.setMatrixAt(marks++, obj.matrix)
    }
    splats.count = marks
    splats.visible = marks > 0 && !inspecting
    splats.instanceMatrix.needsUpdate = true
    flakes.material.color.setHex(finishes[stock.blank.material].chip)
    splats.material.color.copy(flakes.material.color)
    return count > 0 || (!!(s.modal.coolant || s.auger) && impacts.length > 0)
  }
}
