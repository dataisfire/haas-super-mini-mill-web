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
    const count = o.geometry.index?.count ?? o.geometry.attributes.position?.count ?? 0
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
    const { index, attributes } = mesh.geometry
    for (let instance = 0; instance < n; instance++) {
      if (mesh instanceof T.InstancedMesh) {
        mesh.getMatrixAt(instance, transform)
        transform.premultiply(mesh.matrixWorld)
      } else transform.copy(mesh.matrixWorld)
      for (let j = 0; j < count; j++) {
        v.fromBufferAttribute(attributes.position, index ? index.getX(j) : j)
          .applyMatrix4(transform)
          .toArray(points, at)
        at += 3
      }
    }
    ends.push(at / 9)
    surfaces.push([...mat.color.toArray(), mat.metalness, mat.roughness, mat.transparent ? 1 : 0])
  }
  const parallel = cam instanceof T.OrthographicCamera
  const ratio = cam.projectionMatrix.elements[5] / cam.projectionMatrix.elements[0]
  return {
    points,
    ends,
    surfaces,
    eye: cam.matrixWorld.toArray(),
    projection: cam.projectionMatrixInverse.toArray(),
    width,
    height: Math.round(width / ratio),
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
