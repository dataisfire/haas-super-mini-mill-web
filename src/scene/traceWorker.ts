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
  const sum = new Float32Array(width * height * 3)
  const guide = surfaces.length < 65535 ? new Uint16Array(width * height) : new Uint32Array(width * height),
    depth = new Float32Array(width * height)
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
    if (last) guide[y * width + x] = 0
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
        const index = y * width + x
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
    for (let row = 0; row < height; row += 16) {
      const end = Math.min(height, row + 16)
      const pixels = new Uint8ClampedArray(width * (end - row) * 4)
      let j = 0
      for (let y = row; y < end; y++)
        for (let x = 0; x < width; x++) {
          const c = sample(x, y, pass === samples)
          for (let k = 0; k < 3; k++) {
            const index = (y * width + x) * 3 + k
            const v = (sum[index] += c.getComponent(k)) / pass
            pixels[j++] = display(v)
          }
          pixels[j++] = 255
        }
      if (pass === samples && end === height) continue
      self.postMessage({ sample: pass, y: row, end, pixels: pixels.buffer }, { transfer: [pixels.buffer] })
    }

  // A small spatial filter on the final exposure only. Keep silhouettes and
  // depth discontinuities crisp even where two objects have identical paint.
  const radius = samples >= 16 || width >= 1280 ? 1 : 2
  for (let row = 0; row < height; row += 16) {
    const end = Math.min(height, row + 16)
    const pixels = new Uint8ClampedArray(width * (end - row) * 4)
    let j = 0
    for (let y = row; y < end; y++)
      for (let x = 0; x < width; x++) {
        const a = y * width + x
        let total = 0
        linear.setScalar(0)
        for (let v = Math.max(0, y - radius); v <= Math.min(height - 1, y + radius); v++) {
          for (let u = Math.max(0, x - radius); u <= Math.min(width - 1, x + radius); u++) {
            const b = v * width + u
            if (
              guide[a] !== guide[b] ||
              (guide[a] && Math.abs(depth[b] - depth[a]) > 1 + (depth[a] * 6) / width)
            )
              continue
            const w = 1 / (1 + 0.35 * ((u - x) ** 2 + (v - y) ** 2))
            linear.addScaledVector(light.fromArray(sum, 3 * b), w)
            total += w
          }
        }
        for (let k = 0; k < 3; k++) {
          const value = linear.getComponent(k) / (samples * total)
          pixels[j++] = display(value)
        }
        pixels[j++] = 255
      }
    self.postMessage(
      { sample: samples, filter: true, y: row, end, pixels: pixels.buffer },
      { transfer: [pixels.buffer] },
    )
  }
}
