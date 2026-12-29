import * as T from 'three'

// Lens samples converge at OrbitControls.target. Only render the frozen scene,
// never tick the machine while accumulating an exposure.
export function photograph(
  renderer: T.WebGLRenderer,
  scene: T.Scene,
  cam: T.Camera,
  focus: T.Vector3,
  blur: boolean,
) {
  const size = renderer.getSize(new T.Vector2()),
    ratio = renderer.getPixelRatio()
  const limit = Math.min(2560, renderer.capabilities.maxTextureSize)
  const scale = limit / Math.max(size.x, size.y)
  const output = document.createElement('canvas')
  output.width = Math.floor(size.x * scale)
  output.height = Math.floor(size.y * scale)
  const ctx = output.getContext('2d', { alpha: false })!
  const samples = blur && cam instanceof T.PerspectiveCamera ? 9 : 1
  try {
    renderer.setDrawingBufferSize(size.x, size.y, scale)
    renderer.shadowMap.needsUpdate = true
    for (let i = 0; i < samples; i++) {
      let eye = cam
      if (samples > 1 && cam instanceof T.PerspectiveCamera) {
        const lens = cam.clone()
        const distance = focus.distanceTo(cam.position)
        const radius = Math.min(12, distance * 0.014) * Math.sqrt(i / (samples - 1))
        const x = radius * Math.cos(i * 2.39996),
          y = radius * Math.sin(i * 2.39996)
        lens.translateX(x)
        lens.translateY(y)
        const px = size.y / (2 * distance * Math.tan(T.MathUtils.degToRad(cam.fov / 2)))
        lens.setViewOffset(size.x, size.y, -x * px, y * px, size.x, size.y)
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
    renderer.setDrawingBufferSize(size.x, size.y, ratio)
  }
}
