import * as T from 'three'

// Softbox lighting in linear space. The synthetic map also provides distinct
// reflections on the collet, brushed sheet metal and door handles.
function lightbox() {
  const w = 1024,
    h = 512,
    data = new Float32Array(w * h * 4)
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      const a = (i / w - 0.5) * Math.PI * 2,
        b = (j / h - 0.5) * Math.PI
      const x = Math.cos(a) * Math.cos(b),
        y = Math.sin(b),
        z = Math.sin(a) * Math.cos(b)
      let intensity = y > 0 ? 0.56 + 0.15 * y : 0.23 + 0.11 * y
      if (Math.abs(y) < 0.09) intensity = 0.065
      if (x < 0 && Math.abs(z) < 0.43 && y > 0.06 && y < 0.71) intensity = 2.5
      if (x > 0 && z > -0.7 && z < 0.73 && y > 0.12 && y < 0.55) intensity = 2.9
      if (z > 0 && Math.abs(x) < 0.27 && y > -0.29 && y < 0.72) intensity = 1.65
      if (z < 0 && Math.abs(x) > 0.36 && Math.abs(x) < 0.56 && y > 0.12 && y < 0.71) intensity = 3.1
      // Parallel high-bay fixtures and mullions in the reflected workshop.
      if (y > 0.62 && Math.abs(Math.abs(z) - 0.29) < 0.045 && Math.abs(x) < 0.66) intensity = 8.5
      if (x < 0 && Math.abs(z) < 0.43 && Math.abs(y - 0.36) < 0.3 && Math.abs(Math.sin(z * 22)) < 0.12)
        intensity *= 0.18
      if (y < 0.5 && Math.abs(x) > 0.3 && Math.abs(x) < 0.36) intensity *= 0.31
      if (y > 0.08 && y < 0.82 && z > 0.42 && Math.abs(Math.abs(x) - 0.55) < 0.027) intensity = 5.4
      if (y < 0.04 && y > -0.14 && z > 0.3) intensity *= 0.42
      // Narrow diffusers and a warm floor bounce break up the broad
      // softbox reflection on turned tools and wet, machined edges.
      if (y > 0.21 && y < 0.76 && Math.abs(Math.abs(x) - 0.76) < 0.033) intensity += 4.8
      if (y < -0.22) intensity *= 0.78
      data.set([intensity * 0.98, intensity, intensity * 1.035, 1], 4 * (j * w + i))
    }
  const map = new T.DataTexture(data, w, h, T.RGBAFormat, T.FloatType)
  map.mapping = T.EquirectangularReflectionMapping
  map.needsUpdate = true
  return map
}

export function studio(scene: T.Scene, renderer: T.WebGLRenderer, software: boolean) {
  const generator = new T.PMREMGenerator(renderer)
  const map = lightbox()
  const env = generator.fromEquirectangular(map)
  generator.dispose()
  map.dispose()
  scene.environment = env.texture
  scene.environmentIntensity = 0.71
  const key = new T.DirectionalLight(0xfff9ee, 1.55)
  key.position.set(-2250, 4770, 3030)
  key.target.position.set(0, 940, 0)
  key.castShadow = true
  key.shadow.mapSize.setScalar(software ? 1024 : 2048)
  Object.assign(key.shadow.camera, {
    left: -1810,
    right: 1810,
    top: 1960,
    bottom: -1960,
    near: 300,
    far: 9300,
  })
  key.shadow.normalBias = 1.2
  key.shadow.bias = -0.00023
  key.shadow.radius = 2.5
  scene.add(key, key.target)
  const fill = new T.DirectionalLight(0xe6f1ff, 0.57)
  fill.position.set(3.5, 2, 2)
  const rim = new T.DirectionalLight(0xe7f0ff, 1.15)
  rim.position.set(1, 3, -4)
  scene.add(fill, rim, new T.HemisphereLight(0xffffff, 0xbbcbdf, 0.32))
  const lamp = new T.PointLight(0xf3faff, 245000, 1420, 2)
  lamp.position.set(-572, 1331, -346)
  scene.add(lamp)
  const otherLamp = new T.PointLight(0xffffff, 270000, 1420, 2)
  otherLamp.position.set(572, 1500, -346)
  scene.add(otherLamp)
  // Diffuse return from the front opening, directed at the table.
  const bounce = new T.SpotLight(0xffefd9, 105000, 1450, 1.05, 0.88, 2)
  bounce.position.set(105, 1320, 585)
  bounce.target.position.set(0, 950, -100)
  scene.add(bounce, bounce.target)
  const ground = new T.Mesh(
    new T.PlaneGeometry(14000, 14000),
    new T.ShadowMaterial({ opacity: 0.095, color: 0x24344a }),
  )
  ground.rotation.x = -Math.PI / 2
  ground.receiveShadow = true
  scene.add(ground)
  const grid = new T.Mesh(
    new T.PlaneGeometry(25000, 25000),
    new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      vertexShader:
        'varying vec2 world; void main(){world=position.xy;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}',
      fragmentShader: [
        'varying vec2 world;',
        'float grid(vec2 p) { vec2 a=abs(fract(p-0.5)-0.5)/max(fwidth(p),vec2(.001)); return 1.-min(min(a.x,a.y),1.); }',
        'void main(){',
        'float fade=1.-smoothstep(850.,4200.,length(world));',
        'float line=grid(world/225.)*.09+grid(world/1125.)*.05;',
        'gl_FragColor=vec4(.32,.40,.48,fade*line);}',
      ].join('\n'),
    }),
  )
  grid.rotation.x = -Math.PI / 2
  grid.position.y = 0.4
  grid.renderOrder = -3
  scene.add(grid)
  // The windowed machine uses the full workshop light rig. Inside, use a
  // smaller shadow frustum for the moving head, vise and cutter. The work
  // light switch only controls the light bars and their interior bounce.
  const rear = new T.SpotLight(0xe0f1ff, 165000, 1300, 0.76, 0.74, 2)
  rear.position.set(-270, 1620, -325)
  rear.target.position.set(0, 955, 0)
  scene.add(rear, rear.target)
  const lights = [lamp, otherLamp, rear]
  let previous = ''
  function illuminate(view: string, lit: boolean, cinematic: boolean) {
    const id = view + Number(lit) + Number(cinematic)
    if (previous === id) return
    previous = id
    const inside = view !== 'machine',
      close = view === 'top' || view === 'tool'
    const half = close ? 385 : inside ? 1200 : 1750
    const vertical = inside ? half : 1960
    Object.assign(key.shadow.camera, { left: -half, right: half, top: vertical, bottom: -vertical })
    key.shadow.camera.updateProjectionMatrix()
    key.shadow.normalBias = close ? 0.14 : inside ? 0.38 : 0.85
    key.shadow.bias = close ? -0.000038 : inside ? -0.000115 : -0.0002
    key.shadow.radius = close ? 1.65 : inside ? 2.25 : 2.8
    if (inside) key.position.set(-3090, 3630, 2040)
    else key.position.set(-2250, 4770, 3030)
    bounce.intensity = inside ? (lit ? 108000 : 28000) : 52000
    key.intensity = inside ? (lit ? 1.65 : 0.61) : 1.55
    fill.intensity = inside ? (lit ? 0.34 : 0.22) : 0.46
    rim.intensity = inside ? (lit ? 0.78 : 0.28) : 1.15
    lamp.intensity = inside ? 350000 : 310000
    otherLamp.intensity = inside ? 410000 : 335000
    for (const light of lights) light.visible = lit
    scene.environmentIntensity = (inside ? (lit ? 0.51 : 0.29) : 0.71) * (cinematic ? 1.22 : 1)
    key.shadow.needsUpdate = true
  }
  return {
    illuminate,
    dispose: () => {
      env.dispose()
      key.shadow.dispose()
    },
  }
}
