import * as T from 'three'
import TraceWorker from './traceWorker?worker&inline'

export type TraceRequest = (scene: T.Scene, cam: T.Camera) => void
export type FrozenScene = {
  points: Float32Array
  ends: number[]
  surfaces: number[][]
  eye: number[]
  projection: number[]
  parallel: boolean
  width: number
  height: number
  samples: number
  band?: [number, number]
}

// Snapshot once. A long exposure can then run independently of the controller.
export function freeze(scene: T.Scene, cam: T.Camera, width: number, samples: number): FrozenScene {
  scene.updateMatrixWorld(true)
  const items: { mesh: T.Mesh; mat: T.MeshStandardMaterial; count: number; n: number }[] = []
  let length = 0
  scene.traverseVisible((o) => {
    if (!(o instanceof T.Mesh) || o.userData.noCollide) return
    const mat = o.material
    if (
      !(mat instanceof T.MeshStandardMaterial) ||
      (mat.transparent && !(mat instanceof T.MeshPhysicalMaterial))
    )
      return
    const available = o.geometry.index?.count ?? o.geometry.attributes.position?.count ?? 0
    const { start, count: draw } = o.geometry.drawRange
    const count = 3 * Math.floor(Math.max(0, Math.min(available - start, draw)) / 3)
    const n = o instanceof T.InstancedMesh ? o.count : 1
    if (!count || !n) return
    length += count * 3 * n
    items.push({ mesh: o, mat, count, n })
  })
  const points = new Float32Array(length),
    v = new T.Vector3(),
    transform = new T.Matrix4()
  const surfaces: number[][] = [],
    ends: number[] = []
  let at = 0
  for (const { mesh, mat, count, n } of items) {
    const { index, attributes, drawRange } = mesh.geometry
    // Transform indexed vertices once per instance. The flattened triangle
    // list keeps each face associated with its original material in the BVH.
    const cache =
      index && count > attributes.position.count ? new Float32Array(3 * attributes.position.count) : null
    for (let instance = 0; instance < n; instance++) {
      if (mesh instanceof T.InstancedMesh) {
        mesh.getMatrixAt(instance, transform)
        transform.premultiply(mesh.matrixWorld)
      } else transform.copy(mesh.matrixWorld)
      if (cache)
        for (let k = 0; k < attributes.position.count; k++)
          v.fromBufferAttribute(attributes.position, k)
            .applyMatrix4(transform)
            .toArray(cache, 3 * k)
      for (let j = drawRange.start; j < drawRange.start + count; j++) {
        const k = index ? index.getX(j) : j
        if (cache) {
          points[at] = cache[k * 3]
          points[at + 1] = cache[k * 3 + 1]
          points[at + 2] = cache[k * 3 + 2]
        } else v.fromBufferAttribute(attributes.position, k).applyMatrix4(transform).toArray(points, at)
        at += 3
      }
    }
    ends.push(at / 9)
    surfaces.push([...mat.color.toArray(), mat.metalness, mat.roughness, mat.transparent ? 1 : 0])
  }
  const parallel = cam instanceof T.OrthographicCamera
  const ratio = cam.projectionMatrix.elements[5] / cam.projectionMatrix.elements[0]
  const height = width === 3840 ? 2160 : Math.round(width / ratio)
  // Fit the current view inside the output without stretching or cropping.
  const projection = cam.projectionMatrixInverse
    .clone()
    .multiply(
      new T.Matrix4().makeScale(
        Math.max(1, width / height / ratio),
        Math.max(1, (ratio * height) / width),
        1,
      ),
    )
  return {
    points,
    ends,
    surfaces,
    eye: cam.matrixWorld.toArray(),
    projection: projection.toArray(),
    width,
    height,
    parallel,
    samples,
  }
}
export function launchTrace(
  data: FrozenScene,
  canvas: HTMLCanvasElement,
  report: (v: string, done: boolean) => void,
) {
  canvas.width = data.width
  canvas.height = data.height
  const ctx = canvas.getContext('2d')!
  // Split large stills into horizontal bands. Each worker owns a narrow
  // halo for the filter. Keep a single BVH on memory-constrained devices.
  const memory = (navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? 4
  const bands =
    data.width >= 1280 &&
    navigator.hardwareConcurrency >= 6 &&
    memory >= 4 &&
    data.points.byteLength < 96 * 1024 * 1024
      ? 2
      : 1
  const workers: Worker[] = []
  const progress = Array<number>(bands).fill(0)
  const saved = Array<number>(bands).fill(0)
  let closed = false
  const terminate = () => {
    closed = true
    for (const w of workers) w.terminate()
  }
  try {
    for (let i = 0; i < bands; i++) {
      const worker = new TraceWorker()
      workers.push(worker)
      const lo = Math.floor((i * data.height) / bands),
        hi = Math.floor(((i + 1) * data.height) / bands)
      worker.onmessage = ({ data: d }) => {
        if (closed) return
        ctx.putImageData(new ImageData(new Uint8ClampedArray(d.pixels), canvas.width), 0, d.y)
        progress[i] = (d.filter ? data.samples : d.sample - 1) * (hi - lo) + d.end - lo
        saved[i] = d.saved
        const rows = progress.reduce((a, b) => a + b, 0)
        const done = rows === data.height * (data.samples + 1)
        const skip = saved.reduce((a, b) => a + b, 0)
        report(
          done
            ? 'Pass ' +
                data.samples +
                ' / ' +
                data.samples +
                ' · 100% · ' +
                bands +
                ' worker' +
                (bands > 1 ? 's' : '') +
                (skip
                  ? ' · ' +
                    Math.round((skip * 100) / (data.width * data.height * data.samples)) +
                    '% rays saved'
                  : '')
            : 'Tracing and filtering · ' +
                Math.floor((100 * rows) / (data.height * (data.samples + 1))) +
                '%',
          done,
        )
        if (done) terminate()
      }
      worker.onerror = () => {
        if (!closed) {
          terminate()
          report('Render failed. Try a smaller image.', true)
        }
      }
      worker.postMessage({ ...data, band: [lo, hi] }, i === bands - 1 ? [data.points.buffer] : [])
    }
  } catch (err) {
    terminate()
    throw err
  }
  return { terminate }
}
