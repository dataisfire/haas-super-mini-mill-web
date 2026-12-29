import { m } from './parts'
import * as T from 'three'

// Lens samples converge at OrbitControls.target. Only render the frozen scene,
// never tick the machine while accumulating an exposure.
export function photograph(
  renderer: T.WebGLRenderer,
  scene: T.Scene,
  cam: T.Camera,
  focus: T.Vector3,
  blur: boolean,
  fine = false,
) {
  const size = renderer.getSize(new T.Vector2()),
    ratio = renderer.getPixelRatio()
  const limit = Math.min(
    fine ? 3840 : 2560,
    renderer.capabilities.maxTextureSize,
    renderer.getContext().getParameter(renderer.getContext().MAX_RENDERBUFFER_SIZE),
  )
  const scale = limit / Math.max(size.x, size.y)
  const output = document.createElement('canvas')
  output.width = Math.floor(size.x * scale)
  output.height = Math.floor(size.y * scale)
  const ctx = output.getContext('2d', { alpha: false })!
  const depth = blur && cam instanceof T.PerspectiveCamera
  const samples = depth ? 9 : fine ? 4 : 1
  const { transmission, thickness, opacity } = m.glass
  try {
    if (fine) {
      m.glass.transmission = 0.94
      m.glass.thickness = 4.75
      m.glass.opacity = 0.98
      m.glass.needsUpdate = true
    }
    renderer.setDrawingBufferSize(size.x, size.y, scale)
    renderer.shadowMap.needsUpdate = true
    for (let i = 0; i < samples; i++) {
      let eye = cam
      // Stratified subpixel offsets resolve small tool edges even with
      // software rendering. Only lens blur moves the center of projection.
      const dx = fine ? (((i % 2) - 0.5) * 0.5) / scale : 0,
        dy = fine ? ((((i >> 1) % 2) - 0.5) * 0.5) / scale : 0
      if (fine && cam instanceof T.OrthographicCamera) {
        const ortho = cam.clone()
        ortho.setViewOffset(size.x, size.y, dx, dy, size.x, size.y)
        eye = ortho
      } else if (samples > 1 && cam instanceof T.PerspectiveCamera) {
        const lens = cam.clone()
        const distance = focus.distanceTo(cam.position)
        const radius = depth ? Math.min(12, distance * 0.014) * Math.sqrt(i / (samples - 1)) : 0
        const x = radius * Math.cos(i * 2.39996),
          y = radius * Math.sin(i * 2.39996)
        lens.translateX(x)
        lens.translateY(y)
        const px = size.y / (2 * distance * Math.tan(T.MathUtils.degToRad(cam.fov / 2)))
        lens.setViewOffset(size.x, size.y, dx - x * px, dy + y * px, size.x, size.y)
        eye = lens
      }
      renderer.render(scene, eye)
      ctx.globalAlpha = 1 / (i + 1)
      ctx.fillStyle = '#edf1f5'
      if (!i) ctx.fillRect(0, 0, output.width, output.height)
      ctx.drawImage(renderer.domElement, 0, 0, output.width, output.height)
    }
    output.toBlob((blob) => {
      if (!blob) return
      const link = document.createElement('a')
      link.download = 'Super-Mini-Mill.png'
      link.href = URL.createObjectURL(blob)
      link.click()
      setTimeout(() => URL.revokeObjectURL(link.href), 10000)
    })
  } finally {
    if (fine) {
      Object.assign(m.glass, { transmission, thickness, opacity })
      m.glass.needsUpdate = true
    }
    renderer.setDrawingBufferSize(size.x, size.y, ratio)
  }
}
