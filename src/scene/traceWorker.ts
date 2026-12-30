import { BufferGeometry, BufferAttribute, Matrix4, Vector3, Ray, DoubleSide } from 'three'
import { MeshBVH } from 'three-mesh-bvh'
import type { FrozenScene } from './pathTrace'

// Progressive two-bounce Monte Carlo stills. The diffuse branch samples a
// cosine hemisphere. Reflections sample a rough lobe around the mirror ray.
self.onmessage = ({ data }: MessageEvent<FrozenScene>) => {
  const { points, ends, surfaces, width, height, samples } = data
  const geo = new BufferGeometry()
  geo.setAttribute('position', new BufferAttribute(points, 3))
  const tree = new MeshBVH(geo, { indirect: true })
  const ids = new Uint32Array(points.length / 9)
  ends.forEach((end, i) => ids.fill(i, i ? ends[i - 1] : 0, end))
  const inv = new Matrix4().fromArray(data.projection),
    eye = new Matrix4().fromArray(data.eye)
  const ray = new Ray(),
    shadow = new Ray(),
    n = new Vector3(),
    jitter = new Vector3(),
    albedo = new Vector3()
  const weight = new Vector3(),
    light = new Vector3(),
    linear = new Vector3(),
    sky = new Vector3()
  const [lo, hi] = data.band ?? [0, height]
  const radius = samples >= 16 ? 1 : 2
  const start = Math.max(0, lo - radius),
    stop = Math.min(height, hi + radius)
  const count = width * (stop - start)
  const sum = new Float32Array(count * 3)
  const variance = samples > 4 ? new Float32Array(count) : null
  let saved = 0
  const guide = surfaces.length < 65535 ? new Uint16Array(count) : new Uint32Array(count),
    depth = new Float32Array(count)
  // The tone curve saturates before linear 1.2. Reuse a small lookup
  // table instead of evaluating a power function for each RGB sample.
  const curve = new Uint8ClampedArray(16385)
  for (let i = 0; i < curve.length; i++) {
    const x = i / 8192
    curve[i] = 255 * Math.pow(Math.min(1, (1.55 * x) / (0.65 + x)), 1 / 2.2)
  }
  const display = (v: number) => curve[Math.min(16384, Math.round(v * 8192))]
  const rnd = Math.random
  function unit() {
    const z = 2 * rnd() - 1,
      a = 2 * Math.PI * rnd(),
      r = Math.sqrt(1 - z * z)
    return jitter.set(Math.cos(a) * r, z, Math.sin(a) * r)
  }
  function sample(x: number, y: number, last: boolean) {
    const d = ray.direction,
      o = ray.origin
    d.set((2 * (x + rnd())) / width - 1, 1 - (2 * (y + rnd())) / height, -1).applyMatrix4(inv)
    if (data.parallel) {
      o.copy(d).applyMatrix4(eye)
      d.set(0, 0, -1)
    } else o.setFromMatrixPosition(eye)
    d.transformDirection(eye)
    weight.setScalar(1)
    linear.setScalar(0)
    for (let i = 0; i < 6; i++) {
      const hit = tree.raycastFirst(ray, DoubleSide, 0.025, 30000)
      if (!hit) {
        const k = i === 0 ? 1 : 0.32 + 0.6 * Math.max(0, d.y) + (d.y > 0.56 && Math.abs(d.x) < 0.28 ? 2 : 0)
        linear.add(sky.set(0.82, 0.89, 0.96).multiply(weight).multiplyScalar(k))
        break
      }
      if (last && i === 0) {
        const index = (y - start) * width + x
        guide[index] = 1 + ids[hit.faceIndex!]
        depth[index] = hit.distance
      }
      const mat = surfaces[ids[hit.faceIndex!]]
      n.copy(hit.face!.normal)
      const front = d.dot(n) < 0
      if (!front) n.negate()
      o.copy(hit.point)
      const cos = -d.dot(n),
        fresnel = 0.04 + 0.96 * (1 - cos) ** 5
      if (mat[5]) {
        const eta = front ? 1 / 1.51 : 1.51,
          k = 1 - eta * eta * (1 - cos * cos)
        if (k < 0 || rnd() < fresnel) d.reflect(n)
        else {
          d.multiplyScalar(eta).addScaledVector(n, eta * cos - Math.sqrt(k))
          weight.multiply(albedo.set(0.92, 0.975, 0.985))
        }
        o.addScaledVector(d, 0.04)
        continue
      }
      const metal = mat[3],
        rough = mat[4]
      albedo.fromArray(mat)
      shadow.origin.copy(o).addScaledVector(n, 0.04)
      shadow.direction.set(-0.5, 0.8, 0.47).addScaledVector(unit(), 0.18).normalize()
      const nl = n.dot(shadow.direction)
      if (nl > 0 && !tree.raycastFirst(shadow, DoubleSide, 0.03, 6000)) {
        light
          .copy(albedo)
          .multiply(weight)
          .multiplyScalar(1.65 * nl * (1 - 0.75 * metal))
        linear.add(light)
      }
      const spec = metal + (1 - metal) * fresnel
      if (rnd() < spec) {
        d.reflect(n)
          .addScaledVector(unit(), rough * rough)
          .normalize()
        if (d.dot(n) <= 0) break
        weight.multiply(albedo.lerp(sky.setScalar(1), 1 - metal))
      } else {
        d.copy(n).add(unit()).normalize()
        weight.multiply(albedo)
      }
      o.addScaledVector(n, 0.04)
      if (i >= 2) break
    }
    return linear
  }
  for (let pass = 1; pass <= samples; pass++)
    for (let row = start; row < stop; row += 16) {
      const end = Math.min(stop, row + 16)
      const pixels = new Uint8ClampedArray(width * (end - row) * 4)
      let j = 0
      for (let y = row; y < end; y++)
        for (let x = 0; x < width; x++) {
          const a = (y - start) * width + x,
            k = a * 3
          // Online RGB mean with Welford residual. Retired pixels keep
          // their own mean, independent of the exposure of their neighbors.
          if (variance && variance[a] < 0) {
            if (y >= lo && y < hi) saved++
          } else {
            const c = sample(x, y, pass === 1)
            const r = c.x - sum[k],
              g = c.y - sum[k + 1],
              b = c.z - sum[k + 2]
            sum[k] += r / pass
            sum[k + 1] += g / pass
            sum[k + 2] += b / pass
            if (variance) {
              const mse = variance[a] + ((r * r + g * g + b * b) * (pass - 1)) / (3 * pass)
              const tolerance = 0.003 + (0.018 * (sum[k] + sum[k + 1] + sum[k + 2])) / 3
              variance[a] = pass >= 4 && mse < pass * (pass - 1) * tolerance * tolerance ? -1 : mse
            }
          }
          pixels[j++] = display(sum[k])
          pixels[j++] = display(sum[k + 1])
          pixels[j++] = display(sum[k + 2])
          pixels[j++] = 255
        }
      const y = Math.max(row, lo),
        to = Math.min(end, hi)
      if (to <= y) continue
      const block =
        y === row && to === end ? pixels : pixels.slice((y - row) * width * 4, (to - row) * width * 4)
      self.postMessage(
        { sample: pass, y, end: to, pixels: block.buffer, saved },
        { transfer: [block.buffer] },
      )
    }
  // Use only the first sample's guide and compare with the local mean.
  // Halo rows are sampled for filtering but never drawn by both workers.
  for (let row = lo; row < hi; row += 16) {
    const end = Math.min(hi, row + 16)
    const pixels = new Uint8ClampedArray(width * (end - row) * 4)
    let j = 0
    for (let y = row; y < end; y++)
      for (let x = 0; x < width; x++) {
        const a = (y - start) * width + x
        let total = 0
        linear.setScalar(0)
        for (let v = Math.max(0, y - radius); v <= Math.min(height - 1, y + radius); v++) {
          for (let u = Math.max(0, x - radius); u <= Math.min(width - 1, x + radius); u++) {
            const b = (v - start) * width + u
            if (
              guide[a] !== guide[b] ||
              (guide[a] && Math.abs(depth[b] - depth[a]) > 1 + (depth[a] * 6) / width)
            )
              continue
            const delta =
              Math.abs(sum[a * 3] - sum[b * 3]) +
              Math.abs(sum[a * 3 + 1] - sum[b * 3 + 1]) +
              Math.abs(sum[a * 3 + 2] - sum[b * 3 + 2])
            const w =
              1 / (1 + 0.31 * ((u - x) ** 2 + (v - y) ** 2) + Math.min(4, samples / 10) * delta * delta)
            linear.addScaledVector(light.fromArray(sum, 3 * b), w)
            total += w
          }
        }
        for (let k = 0; k < 3; k++) {
          const value = linear.getComponent(k) / total
          pixels[j++] = display(value)
        }
        pixels[j++] = 255
      }
    self.postMessage(
      { sample: samples, filter: true, saved, y: row, end, pixels: pixels.buffer },
      { transfer: [pixels.buffer] },
    )
  }
}
