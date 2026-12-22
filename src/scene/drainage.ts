import * as T from 'three'
import { SMM, SLOT_CENTERS, clamp } from '../cnc/machine'
import type { Controller } from '../cnc/controller'
import { GLASS } from './accessGeometry'

// Normalized delivery. Interlocks interrupt the supply immediately.
export function pump(level: number, s: Controller, dt: number) {
  if (s.accessOpen || s.emergency || !s.powered || s.isGraphics) return 0
  return clamp(level + Math.min(0.15, Math.max(0, dt)) * (s.modal.coolant ? 2.4 : -3.6), 0, 1)
}

export function rivulets() {
  const beads: { x: number; y: number; start: number; speed: number; mass: number }[] = []
  const bottom = GLASS.y - GLASS.height / 2 + 6
  function hit(x: number, y: number, volume: number) {
    if (Math.abs(x - GLASS.x) > GLASS.width / 2 - 7 || y < bottom || y > bottom + GLASS.height - 14) return
    const near = beads.find((b) => Math.abs(x - b.x) < 5 && Math.abs(y - b.y) < 16)
    if (near) {
      near.mass = Math.min(4, near.mass + volume)
      return
    }
    if (beads.length < 96) beads.push({ x, y, start: y, speed: 0, mass: volume })
  }
  function advance(dt: number) {
    for (let i = beads.length - 1; i >= 0; i--) {
      const b = beads[i]
      b.mass -= dt * 0.095
      b.speed += (Math.max(0, b.mass - 0.3) * 57 - b.speed) * (1 - Math.exp(-dt * 3))
      b.y -= dt * b.speed
      if (b.y < bottom || b.mass <= 0.08) {
        beads.splice(i, 1)
        continue
      }
      for (let j = 0; j < i; j++) {
        const a = beads[j]
        if (Math.abs(a.y - b.y) < 6 && Math.abs(a.x - b.x) < 3) {
          a.mass = Math.min(4, a.mass + b.mass)
          a.start = Math.max(a.start, b.start)
          beads.splice(i, 1)
          break
        }
      }
    }
  }
  return { beads, hit, advance }
}

// Each cell holds a normalized fill fraction in table coordinates. A
// downhill gradient feeds the next cell without crossing either end cap.
export function slotFlow(slide: T.Group) {
  const { railLength, slot, throat, undercutDepth, pitch } = SMM.table
  const n = 96,
    dx = railLength / n
  const levels = new Float32Array(n * SLOT_CENTERS.length)
  const next = levels.slice()
  const geometry = new T.BufferGeometry()
  const vertices = new T.BufferAttribute(new Float32Array(SLOT_CENTERS.length * (n + 1) * 3 * 3), 3)
  vertices.setUsage(T.DynamicDrawUsage)
  geometry.setAttribute('position', vertices)
  const triangles: number[] = []
  for (let row = 0; row < SLOT_CENTERS.length; row++) {
    for (let j = 0; j <= n; j++)
      for (let k = 0; k < 3; k++) {
        const i = (row * (n + 1) + j) * 3 + k
        vertices.setXYZ(i, j * dx - railLength / 2, -30, SLOT_CENTERS[row] + ((k - 1) * (slot - 0.45)) / 2)
        if (j < n && k < 2) triangles.push(i, i + 1, i + 3, i + 1, i + 4, i + 3)
      }
  }
  geometry.setIndex(triangles)
  const mesh = new T.Mesh(
    geometry,
    new T.MeshStandardMaterial({
      color: 0x588495,
      roughness: 0.18,
      metalness: 0.36,
      transparent: true,
      opacity: 0.69,
      depthWrite: false,
    }),
  )
  mesh.userData.noCollide = true
  mesh.raycast = () => {}
  mesh.visible = mesh.frustumCulled = false
  slide.add(mesh)
  let active = false,
    clean = -1,
    clock = 0
  function collect(x: number, z: number, amount: number) {
    const row = SLOT_CENTERS.findIndex((c) => Math.abs(c - z) <= pitch * 0.5)
    const col = Math.floor((x + railLength / 2) / dx)
    if (row < 0 || col < 0 || col >= n || amount <= 0) return
    const i = row * n + col
    levels[i] = Math.min(1, levels[i] + amount)
    active = true
  }
  function update(dt: number, cleanup: number) {
    if (clean !== cleanup) {
      clean = cleanup
      levels.fill(0)
      active = mesh.visible = false
    }
    if (!active) return false
    clock += dt
    const steps = Math.max(1, Math.ceil(dt / 0.018)),
      h = dt / steps
    for (let k = 0; k < steps; k++) {
      for (let i = 0; i < levels.length; i++) {
        const a = levels[i],
          left = i % n === 0 ? a : levels[i - 1],
          right = i % n === n - 1 ? a : levels[i + 1]
        next[i] = Math.max(0, a + h * (20 * (left + right - 2 * a) - 0.014))
      }
      levels.set(next)
    }
    active = false
    for (let row = 0; row < SLOT_CENTERS.length; row++)
      for (let j = 0; j <= n; j++) {
        const i = row * n + j
        const a = (levels[j === 0 ? i : i - 1] + levels[j === n ? i - 1 : i]) * 0.5
        if (a > 0.006) active = true
        const depth = a > 0.006 ? Math.sqrt(a) * (throat + undercutDepth - 1.8) : -2
        for (let k = 0; k < 3; k++) {
          const phase = 0.71 * j - 5 * clock + row
          const ripple = 0.42 * Math.sin(phase + 0.59 * k) + 0.21 * Math.cos(phase * 2.51 + k)
          vertices.setY((row * (n + 1) + j) * 3 + k, -throat - undercutDepth + depth + ripple)
        }
      }
    vertices.needsUpdate = true
    geometry.computeVertexNormals()
    mesh.visible = active
    if (!active) levels.fill(0)
    return active
  }
  return { collect, update, levels }
}
