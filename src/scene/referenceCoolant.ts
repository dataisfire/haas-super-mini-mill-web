// Five-stream flood coolant, based on Eugene's supplied reference. The
// lengths, spray origins and runoff use the same sampled contact surfaces.
import * as T from 'three'
import { canvasMap, group } from './parts'
import { SMM } from '../cnc/machine'
import type { Controller } from '../cnc/controller'
import { outlets, type Impact } from './flow'

export function referenceCoolant(parent: T.Group) {
  const spray = group(parent)
  const bead = canvasMap(32, 32, (c) => {
    const gradient = c.createRadialGradient(16, 16, 1, 16, 16, 15)
    gradient.addColorStop(0, '#fff')
    gradient.addColorStop(1, '#fff0')
    c.fillStyle = gradient
    c.fillRect(0, 0, 32, 32)
  })
  const drops = new T.BufferAttribute(new Float32Array(680 * 3), 3).setUsage(T.DynamicDrawUsage)
  const points = new T.Points(
    new T.BufferGeometry().setAttribute('position', drops),
    new T.PointsMaterial({
      color: 0xd1f2ff,
      size: 2.4,
      map: bead,
      opacity: 0.7,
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
    new T.CylinderGeometry(0.75, 1.35, 1, 10, 1, true),
    new T.MeshStandardMaterial({
      color: 0xbee8ff,
      map: shimmer,
      transparent: true,
      opacity: 0.7,
      roughness: 0.05,
      metalness: 0.15,
      depthWrite: false,
    }),
    outlets.length,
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
  }))
  const coolant = {
    on: false,
    jets: outlets.map(() => ({ from: new T.Vector3(), to: new T.Vector3(), w: 0, blocked: false })),
  }
  const seeds = Array.from({ length: drops.count }, (_, i) => Math.abs(Math.sin(i * 13.257) * 635.2) % 1)
  let t = 0
  function update(s: Controller, dt: number, hits: Impact[]) {
    spray.visible = coolant.on = hits.length > 0
    if (!spray.visible) return false
    t += dt
    streams.count = 0
    shimmer.offset.y -= dt * 5
    const length = s.workProbeMounted ? s.stock.twin.sensorLength : (s.cutter?.length ?? 100)
    const radius = T.MathUtils.clamp((s.cutter?.diameter ?? 8) / 2 + 1, 2, 32)
    // Only the stream up to the first impact is attached to the head.
    // Hand its two world-space endpoints to the free droplet simulation.
    const gauge = SMM.tableHeight + SMM.maxNose + s.machine.z
    for (let k = 0; k < lines.length; k++) {
      const { start, knee } = lines[k],
        jet = coolant.jets[k],
        hit = hits[k]
      jet.blocked = !s.cutter || s.workProbeMounted || hit.y > -length + 0.15
      jet.w = radius
      if (jet.blocked) knee.set(hit.x, hit.y, hit.z)
      else {
        const r = radius / Math.hypot(start.x, start.z)
        knee.set(start.x * r, -length, start.z * r)
      }
      jet.from.copy(start).y += gauge
      jet.to.copy(knee).y += gauge
      segment(start, knee, 1.9)
    }
    for (let i = 0; i < drops.count; i++) {
      const { start, knee } = lines[i % lines.length]
      const seed = seeds[i],
        f = (i * 0.618 + t * (3 + seed)) % 1,
        a = i * 31.49
      const scatter = (0.8 + 3.1 * f) * seed
      direction.lerpVectors(start, knee, f)
      drops.setXYZ(i, direction.x + Math.sin(a) * scatter, direction.y, direction.z + Math.cos(a) * scatter)
    }
    drops.needsUpdate = true
    return true
  }
  return { coolant, update }
}
