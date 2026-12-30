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
  const worker = new TraceWorker()
  worker.onmessage = ({ data: d }) => {
    ctx.putImageData(new ImageData(new Uint8ClampedArray(d.pixels), canvas.width), 0, d.y)
    const done = d.sample === data.samples && d.end === canvas.height
    report(
      d.filter && !done
        ? 'Filtering · ' + Math.round((d.end * 100) / canvas.height) + '%'
        : 'Pass ' + d.sample + ' / ' + data.samples + ' · ' + Math.round((d.end * 100) / canvas.height) + '%',
      done,
    )
    if (done) worker.terminate()
  }
  worker.onerror = () => {
    worker.terminate()
    report('Render failed. Try a smaller image.', true)
  }
  worker.postMessage(data, [data.points.buffer])
  return worker
}
