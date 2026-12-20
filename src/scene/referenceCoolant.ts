// Five-stream flood coolant, based on Eugene's supplied reference. The
// lengths, spray origins and runoff use the same sampled contact surfaces.
import * as T from 'three'
import { canvasMap, group } from './parts'
import { SMM } from '../cnc/machine'
import type { Controller } from '../cnc/controller'
import { outlets, releasePlane, surfaceAt, type Impact } from './flow'
import { CHAMBER } from './debrisPhysics'

export function referenceCoolant(parent: T.Group, part: T.Group) {
  const spray = group(parent)
  const bead = canvasMap(32, 32, (c) => {
    const gradient = c.createRadialGradient(16, 16, 1, 16, 16, 15)
    gradient.addColorStop(0, '#fff')
    gradient.addColorStop(0.48, '#dcf3ffca')
    gradient.addColorStop(1, '#fff0')
    c.fillStyle = gradient
    c.fillRect(0, 0, 32, 32)
  })
  const drops = new T.BufferAttribute(new Float32Array(1600 * 3), 3).setUsage(T.DynamicDrawUsage)
  const points = new T.Points(
    new T.BufferGeometry().setAttribute('position', drops),
    new T.PointsMaterial({
      color: 0xd1eaff,
      size: 2.9,
      map: bead,
      opacity: 0.78,
      transparent: true,
      depthWrite: false,
    }),
  )
  points.frustumCulled = false
  spray.add(points)
  const shimmer = canvasMap(16, 128, (c) => {
    for (let y = 0; y < 128; y++) {
      const v = 0.5 + 0.5 * Math.abs(Math.sin(y * 0.21) * Math.sin(y * 0.07 + 1))
      c.fillStyle = 'rgba(255,255,255,' + v.toFixed(3) + ')'
      c.fillRect(0, y, 16, 1)
    }
  })
  shimmer.wrapS = shimmer.wrapT = T.RepeatWrapping
  shimmer.repeat.set(1, 4)
  const streams = new T.InstancedMesh(
    new T.CylinderGeometry(0.91, 1.6, 1, 12, 1, true),
    new T.MeshStandardMaterial({
      color: 0xc2e4ff,
      map: shimmer,
      transparent: true,
      opacity: 0.7,
      roughness: 0.05,
      metalness: 0.15,
      depthWrite: false,
    }),
    10,
  )
  streams.frustumCulled = false
  streams.renderOrder = 2
  streams.instanceMatrix.setUsage(T.DynamicDrawUsage)
  spray.add(streams)
  const obj = new T.Object3D(),
    axis = new T.Vector3(0, 1, 0),
    direction = new T.Vector3()
  function segment(a: T.Vector3, b: T.Vector3, width: number) {
    direction.subVectors(a, b)
    const len = direction.length()
    if (len < 0.01) return
    obj.position.lerpVectors(a, b, 0.5)
    obj.quaternion.setFromUnitVectors(axis, direction.normalize())
    obj.scale.set(width, len, width)
    obj.updateMatrix()
    streams.setMatrixAt(streams.count++, obj.matrix)
  }
  const lines = outlets.map((o) => ({
    start: new T.Vector3(...o),
    knee: new T.Vector3(),
    end: new T.Vector3(),
    split: 1,
  }))
  const seeds = Array.from({ length: drops.count }, (_, i) => Math.abs(Math.sin(i * 13.257) * 635.2) % 1)
  let t = 0
  const flow = runoff(part)
  return (s: Controller, dt: number, hits: Impact[]) => {
    const draining = flow(s, dt, hits)
    spray.visible = hits.length > 0
    if (!spray.visible) return draining
    t += dt
    streams.count = 0
    shimmer.offset.y -= dt * 5
    const length = s.workProbeMounted ? s.stock.twin.sensorLength : (s.cutter?.length ?? 100)
    const radius = T.MathUtils.clamp((s.cutter?.diameter ?? 8) / 2 + 1, 2, 32)
    for (let k = 0; k < lines.length; k++) {
      const line = lines[k],
        { start, knee, end } = line
      const hit = hits[k]
      end.set(hit.x, hit.y, hit.z)
      if (hit.y < -length - 0.1) {
        const r = radius / Math.hypot(start.x, start.z)
        knee.set(start.x * r, -length, start.z * r)
      } else knee.copy(end)
      const l = start.distanceTo(knee)
      line.split = l / Math.max(0.001, l + knee.distanceTo(end))
      segment(start, knee, 1.26)
      segment(knee, end, 0.69)
    }
    for (let i = 0; i < drops.count; i++) {
      const { start, knee, end, split } = lines[i % lines.length]
      const seed = seeds[i],
        u = (i * 0.618 + t * (3 + seed)) % 1,
        a = i * 31.49
      if (u < 0.72) {
        const f = u / 0.72,
          scatter = (0.65 + 4.1 * f) * seed
        if (f <= split) direction.lerpVectors(start, knee, f / Math.max(0.0001, split))
        else direction.lerpVectors(knee, end, (f - split) / (1 - split))
        drops.setXYZ(i, direction.x + Math.sin(a) * scatter, direction.y, direction.z + Math.cos(a) * scatter)
      } else {
        const f = (u - 0.72) / 0.28,
          r = f * (13 + seed * 38)
        drops.setXYZ(
          i,
          end.x + r * Math.sin(a),
          end.y + f * (1 - f) * (15 + seed * 52),
          end.z + r * Math.cos(a),
        )
      }
    }
    drops.needsUpdate = true
    return true
  }
}

function runoff(parent: T.Group) {
  const count = 180
  const beads = new T.InstancedMesh(
    new T.SphereGeometry(1, 6, 4),
    new T.MeshStandardMaterial({
      color: 0x95c5dc,
      transparent: true,
      opacity: 0.53,
      metalness: 0.19,
      roughness: 0.09,
      depthWrite: false,
    }),
    count,
  )
  beads.frustumCulled = false
  beads.count = 0
  beads.instanceMatrix.setUsage(T.DynamicDrawUsage)
  parent.add(beads)
  const pool = Array.from({ length: count }, () => ({
    x: 0,
    y: 0,
    z: 0,
    dx: 0,
    dy: 0,
    dz: 0,
    life: 0,
    width: 0,
  }))
  let serial = 0,
    carry = 0,
    clean = -1,
    generation = -1
  const obj = new T.Object3D()
  return (s: Controller, seconds: number, hits: Impact[]) => {
    if (clean !== s.cleanup || generation !== s.stock.generation) {
      clean = s.cleanup
      generation = s.stock.generation
      for (const p of pool) p.life = 0
      carry = serial = 0
    }
    const dt = Math.min(0.13, seconds)
    if (hits.length) {
      carry += dt * 118
      const part = s.physical,
        gauge = releasePlane(s)
      while (carry >= 1) {
        carry--
        const hit = hits[serial % hits.length],
          p = pool[serial % count]
        const a = serial++ * 2.39996,
          speed = 95 + 78 * Math.abs(Math.sin(a * 3.51))
        p.x = part.x + hit.x
        p.z = hit.z - part.y
        p.y = gauge + hit.y + 0.65
        p.dx = Math.cos(a) * speed
        p.dz = Math.sin(a) * speed
        p.dy = 45 + speed * 0.4
        p.life = 1.35
        p.width = 0.45 + 0.7 * Math.abs(Math.sin(2.1 * a))
      }
    }
    let n = 0
    const steps = Math.max(1, Math.ceil(dt / 0.014)),
      h = dt / steps
    for (const p of pool) {
      if (p.life <= 0) continue
      p.life -= dt
      for (let i = 0; i < steps; i++) {
        const x = p.x + p.dx * h,
          z = p.z + p.dz * h
        const surface = surfaceAt(s, x, z)
        if (surface > p.y + 1) {
          p.dx *= -0.3
          p.dz *= -0.3
          continue
        }
        p.x = x
        p.z = z
        p.dy -= 9810 * h
        p.y += p.dy * h
        if (p.y <= surface) {
          p.y = surface + 0.45
          p.dy = 0
          const friction = Math.exp(-0.75 * h)
          p.dx *= friction
          p.dz *= friction
        }
        if (p.y < CHAMBER.floor - SMM.tableHeight) {
          p.life = 0
          break
        }
      }
      if (p.life <= 0) continue
      const w = p.width * Math.min(1, p.life * 5)
      obj.position.set(p.x, p.y, p.z)
      obj.rotation.y = -Math.atan2(p.dz, p.dx)
      if (p.dy === 0) obj.scale.set(w * 3.2, 0.39, w * 1.25)
      else obj.scale.set(w, w * (1 + Math.min(6, Math.abs(p.dy) * 0.003)), w)
      obj.updateMatrix()
      beads.setMatrixAt(n++, obj.matrix)
    }
    beads.visible = n > 0
    beads.count = n
    if (n) beads.instanceMatrix.needsUpdate = true
    return n > 0
  }
}
