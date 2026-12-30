import * as T from 'three'
import type { Stock } from '../cnc/stock'
import type { Impact } from './flow'
import type { Controller } from '../cnc/controller'

// Shallow volumes in workpiece space, at most 224 x 160 cells.
// Pairwise transfers use free-surface height and cannot climb a dry wall.
// Heights are in mm. A thin contact line resists spreading onto a dry
// land. Water above a real ledge is free to fall. The coefficients are
// visual estimates for a water-based flood coolant.
export function filmTransfer(available: number, receiver: number, head: number, drop: number) {
  const pin = drop > 0.12 ? 0 : receiver < 0.012 ? 0.052 : 0.006
  return Math.min(available * 0.38, Math.max(0, head - pin) * 0.21)
}
// Momentum is limited by the liquid available on the upstream face.
// No new volume can enter from an empty cell, even on flow reversal.
export function sheetFlux(a: number, b: number, step: number, momentum: number) {
  const head = a - b + step
  const q = head >= 0 ? filmTransfer(a, b, head, step) : -filmTransfer(b, a, -head, -step)
  const inertia = a > 0.012 && b > 0.012 && Math.abs(step) < 0.12 ? 0.42 * momentum : 0
  return Math.max(-b * 0.38, Math.min(a * 0.38, q + inertia))
}
export function pocketWater(parent: T.Group, stock: Stock) {
  const w = Math.min(224, Math.ceil(stock.blank.width)),
    h = Math.min(160, Math.ceil(stock.blank.depth))
  const dx = stock.blank.width / w,
    dy = stock.blank.depth / h
  const count = w * h
  const depth = stock.retainedWater?.length === count ? stock.retainedWater : new Float32Array(count),
    floor = new Float32Array(count)
  const horizontal = new Float32Array(count),
    vertical = new Float32Array(count)
  const ripple = new Float32Array(count),
    pending = new Float32Array(count)
  stock.retainedWater = depth
  const geometry = new T.BufferGeometry()
  const pos = new T.BufferAttribute(new Float32Array(count * 3), 3).setUsage(T.DynamicDrawUsage)
  const indices = new T.BufferAttribute(new Uint32Array(count * 6), 1).setUsage(T.DynamicDrawUsage)
  geometry.setIndex(indices)
  geometry.setAttribute('position', pos)
  geometry.setDrawRange(0, 0)
  const water = new T.Mesh(
    geometry,
    new T.MeshStandardMaterial({
      color: 0x77a7b7,
      transparent: true,
      opacity: 0.48,
      metalness: 0.21,
      roughness: 0.09,
      depthWrite: false,
      side: T.DoubleSide,
    }),
  )
  water.userData.noCollide = true
  water.raycast = () => {}
  water.position.y = stock.top
  water.frustumCulled = water.visible = false
  water.renderOrder = 1
  parent.add(water)
  let revision = -1,
    clean = -1,
    active = false,
    last = 0,
    time = 0
  const edge = (x: number, y: number) =>
    Math.floor((x + stock.halfX) / dx) + w * Math.floor((y + stock.halfY) / dy)
  function refresh() {
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const i = x + y * w
        pos.setXYZ(i, dx * (x + 0.5) - stock.halfX, 0, stock.halfY - dy * (y + 0.5))
        floor[i] =
          stock.heights[
            Math.round(((y + 0.5) * (stock.rows - 1)) / h) * stock.cols +
              Math.round(((x + 0.5) * (stock.cols - 1)) / w)
          ]
        if (floor[i] <= -stock.height + 0.001) depth[i] = 0
      }
    revision = stock.revision
  }
  function add(x: number, y: number, volume: number) {
    if (Math.abs(x) >= stock.halfX || Math.abs(y) >= stock.halfY || volume <= 0) return
    const i = edge(x, y)
    if (floor[i] <= -stock.height + 0.001) return
    depth[i] += volume / (dx * dy)
    ripple[i] = Math.min(0.2, ripple[i] + volume * 0.015)
    active = true
  }
  // Batch runoff samples before handing them to the existing ballistic solver.
  const spills: number[] = []
  // Release delayed drops even if the pump turns off between impacts.
  const lips = new Set<number>()
  let releaseTime = 0
  function drain(i: number, amount: number, hole: boolean, threshold = 2.4) {
    // Drops grow at their own lip. Never convert runoff on one side
    // of the part into a drip on the opposite side.
    pending[i] = Math.min(9, pending[i] + amount * dx * dy)
    if (pending[i] > 0.001) lips.add(i)
    if (pending[i] < threshold || spills.length >= 96) return
    pending[i] -= threshold
    if (pending[i] <= 0.001) lips.delete(i)
    const x = i % w,
      y = Math.floor(i / w)
    const sx = hole ? 0 : x === 0 ? -1 : x === w - 1 ? 1 : 0
    const sz = hole ? 0 : y === 0 ? 1 : y === h - 1 ? -1 : 0
    spills.push(
      pos.getX(i) + sx * (dx * 0.5 + 0.7),
      stock.top + (hole ? -stock.height - 0.6 : floor[i]),
      pos.getZ(i) + sz * (dy * 0.5 + 0.7),
    )
  }
  function transfer(i: number, j: number) {
    const flux = i - j === 1 ? horizontal : vertical
    const q = sheetFlux(depth[i], depth[j], floor[i] - floor[j], flux[i])
    flux[i] = q
    const a = q > 0 ? i : j,
      b = q > 0 ? j : i,
      v = Math.abs(q)
    depth[a] -= v
    if (floor[b] > -stock.height + 0.001) depth[b] += v
    else if (v > 0) drain(b, v, true)
    if (v > 0.02) ripple[b] = Math.min(0.2, ripple[b] + v * 0.18)
  }
  function update(s: Controller, hits: Impact[], now = performance.now()) {
    spills.length = 0
    if (clean !== s.cleanup) {
      horizontal.fill(0)
      vertical.fill(0)
      ripple.fill(0)
      pending.fill(0)
      lips.clear()
      releaseTime = 0
      if (clean !== -1) depth.fill(0)
      active = depth.some((d) => d > 0)
      water.visible = false
      clean = s.cleanup
    }
    if (revision !== stock.revision) refresh()
    const dt = Math.min(0.15, (now - last) / 1000)
    if (dt < 0.032) return active || lips.size > 0
    last = now
    releaseTime += dt
    if (releaseTime >= 0.12) {
      releaseTime = 0
      for (const i of lips) {
        const hole = floor[i] <= -stock.height + 0.001
        if (!hole && i >= w && i < count - w && i % w && i % w !== w - 1) {
          pending[i] = 0
          lips.delete(i)
          continue
        }
        if (pending[i] >= 0.8) drain(i, 0, hole, 0.8)
        else {
          pending[i] = Math.max(0, pending[i] - 0.085)
          if (!pending[i]) lips.delete(i)
        }
      }
    }
    const p = s.physical
    for (const hit of hits)
      if (hit.onStock && hit.y >= -(s.cutter?.length ?? 100) - 0.2) add(p.x + hit.x, p.y - hit.z, dt * 245)
    if (!active) return lips.size > 0 || spills.length > 0
    time += dt
    const steps = Math.ceil(dt * 60)
    for (let k = 0; k < steps; k++) {
      for (let i = 0; i < count; i++) {
        if (i % w) transfer(i, i - 1)
        if (i >= w) transfer(i, i - w)
        if (depth[i] && (i < w || i >= count - w || i % w === 0 || i % w === w - 1)) {
          drain(i, depth[i] * 0.55, false)
          depth[i] *= 0.45
        }
        ripple[i] *= 0.91
        depth[i] = Math.max(0, depth[i] - (dt / steps) * (floor[i] < -0.1 ? 0.052 : 0.58))
      }
    }
    let used = 0
    active = false
    for (let i = 0; i < count; i++) {
      if (depth[i] > 0.002) active = true
      // Raise the visible contact line against a pocket wall. This
      // shading displacement never adds fluid to the volume solver.
      const lip =
        depth[i] > 0.06 &&
        ((i % w && floor[i - 1] > floor[i] + depth[i]) ||
          (i % w < w - 1 && floor[i + 1] > floor[i] + depth[i]) ||
          (i >= w && floor[i - w] > floor[i] + depth[i]) ||
          (i < count - w && floor[i + w] > floor[i] + depth[i]))
      const wave =
        Math.min(depth[i] * 0.34, 0.009 + ripple[i]) *
        Math.sin(time * 16 + pos.getX(i) * 0.69 + horizontal[i] * 8) *
        Math.cos(time * 11 + pos.getZ(i) * 0.53 + vertical[i] * 8)
      pos.setY(i, floor[i] + depth[i] + (lip ? Math.min(0.12, depth[i] * 0.42) : 0) + wave)
      if (i < w || !(i % w) || Math.min(depth[i], depth[i - 1], depth[i - w], depth[i - w - 1]) < 0.07)
        continue
      // Cull steep discontinuities at a drain or freshly machined step.
      const min = Math.min(pos.getY(i), pos.getY(i - 1), pos.getY(i - w), pos.getY(i - w - 1))
      const max = Math.max(pos.getY(i), pos.getY(i - 1), pos.getY(i - w), pos.getY(i - w - 1))
      if (max - min > 1.3) continue
      indices.setXYZ(used, i - w - 1, i - w, i - 1)
      indices.setXYZ(used + 3, i - 1, i - w, i)
      used += 6
    }
    water.material.opacity = 0.38 + 0.14 * Math.min(1, used / (count * 1.5))
    water.visible = used > 0
    geometry.setDrawRange(0, used)
    if (used) {
      pos.needsUpdate = indices.needsUpdate = true
      indices.clearUpdateRanges()
      indices.addUpdateRange(0, used)
      // Compute only active faces. Inactive indices still contain old triangles.
      const index = indices.array
      const normals = geometry.getAttribute('normal') as T.BufferAttribute | undefined
      const norm = normals ?? new T.BufferAttribute(new Float32Array(count * 3), 3)
      if (!normals) geometry.setAttribute('normal', norm)
      for (let k = 0; k < used; k++) {
        const i = index[k]
        norm.setXYZ(
          i,
          i % w && depth[i - 1] > 0.05 ? (pos.getY(i - 1) - pos.getY(i)) / dx : 0,
          1,
          i >= w && depth[i - w] > 0.05 ? (pos.getY(i) - pos.getY(i - w)) / dy : 0,
        )
      }
      norm.needsUpdate = true
    }
    return active || lips.size > 0 || spills.length > 0
  }
  return {
    depth,
    spills,
    add,
    update,
    dispose() {
      water.removeFromParent()
      geometry.dispose()
      water.material.dispose()
    },
  }
}
