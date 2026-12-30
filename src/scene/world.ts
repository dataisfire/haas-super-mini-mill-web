import { photograph } from './photo'
import * as T from 'three'
import { residue } from './residue'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { enclosure, machinePanel } from './enclosure'
import { cadShell, cadAssembly, CAD_DATUM } from './machineCAD'
import { interior, table } from './table'
import { spindle } from './spindle'
import { studio } from './studio'
import { previewLines } from './toolpath'
import { pump, slotFlow } from './drainage'
import { jetImpacts } from './flow'
import { referenceCoolant } from './referenceCoolant'
import { chips } from './chips'
import { enclosureDebris } from './enclosureDebris'
import { group, ring, metal } from './parts'
import { createChipPhysics, type ChipUpdate } from './chipPhysics'
import { channel, effectStep } from './cuttingGeometry'
import { finishes } from './materials'
import { projection, SMM, TOOLS, clamp, type Point, type WindowSide } from '../cnc/machine'
import type { MachineState } from './monitor'
import type { View } from '../cnc/types'
import type { Plan } from '../cnc/planner'

export function createWorld(
  host: HTMLDivElement,
  s: MachineState,
  action: (name: string) => void,
  triad: SVGSVGElement,
  markers: SVGSVGElement,
  onProbe: (p: Point) => void,
) {
  const createRenderer = (antialias: boolean) =>
    new T.WebGLRenderer({ antialias, alpha: true, powerPreference: 'high-performance' })
  let renderer = createRenderer(true)
  const initial = renderer.getContext()
  const ext = initial.getExtension('WEBGL_debug_renderer_info')
  const software =
    !!ext && /swiftshader|llvmpipe|software/i.test(initial.getParameter(ext.UNMASKED_RENDERER_WEBGL))
  if (software && initial.getContextAttributes()?.antialias) {
    // Multisampling is fixed at context creation. Release this empty context
    // before building the scene. Leave GPU-backed canvases untouched.
    renderer.dispose()
    renderer.forceContextLoss()
    renderer = createRenderer(false)
  }
  const gl = renderer.getContext() as WebGL2RenderingContext
  const resolution = software ? 1.25 : Math.min(2, window.devicePixelRatio || 1)
  renderer.setPixelRatio(resolution)
  let fence: WebGLSync | null = null
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = T.PCFShadowMap
  renderer.shadowMap.autoUpdate = false
  let shadowPose = ''
  renderer.outputColorSpace = T.SRGBColorSpace
  renderer.toneMapping = T.NeutralToneMapping
  renderer.toneMappingExposure = 1.03
  const canvas = renderer.domElement
  canvas.setAttribute('aria-label', 'Super Mini Mill 3D view')
  host.prepend(canvas)
  const scene = new T.Scene()
  const camera = new T.PerspectiveCamera(30, 1, 2, 29000)
  // Keep the orbit camera for input and transitions. In Top, a parallel
  // projection preserves XY scale at the table, bolt heads and stock face.
  const planCamera = new T.OrthographicCamera(-1, 1, 1, -1, 1, 29000)
  planCamera.up.set(0, 0, -1)
  let displayCamera: T.Camera = camera
  const controls = new OrbitControls(camera, canvas)
  controls.enableDamping = true
  controls.dampingFactor = 0.14
  controls.maxPolarAngle = Math.PI * 0.492
  controls.minDistance = 44
  controls.maxDistance = 13400
  controls.zoomSpeed = 1.28
  controls.zoomToCursor = true
  controls.target.set(0, 1180, 0)
  const studioScene = studio(scene, renderer, software)
  const body = group(scene)
  const outer = enclosure(body)
  host.dataset.machineCad = 'loading'
  const cad = cadShell(body)
  let cadReady = false
  cad.outer.visible = cad.fixed.visible = false
  const updateCADPanel = machinePanel(cad.outer, true)
  cad.ready
    .then(() => {
      cadReady = true
      host.dataset.machineCad = 'ready'
      dirty = true
    })
    .catch((error: unknown) => {
      console.error('Machine CAD could not be loaded', error)
      cad.outer.visible = cad.fixed.visible = false
      host.dataset.machineCad = 'error'
      dirty = true
    })
  const inside = group(body)
  const { auger, lens, base, fallbackPan } = interior(inside)
  // The cutaway hides the outer group, including the exported column
  // and cable entry cabinet. Reuse their cached meshes behind the Z stack.
  const backing = cadAssembly(
    base,
    (_, i) => i === 36 || i === 11 || i === 12,
    new T.Vector3(0, -CAD_DATUM.footY, -CAD_DATUM.spindleZ),
  )
  void backing.ready.catch(() => {
    backing.group.visible = false
  })
  const work = table(inside, s.stock)
  const slots = slotFlow(work.slide)
  let pressure = 0,
    lastClean = s.cleanup
  const aging = residue(work.slide, cad.door)
  const head = spindle(inside)
  const path = previewLines(work.trace)
  const flood = referenceCoolant(head.moving)
  let particles: ChipUpdate | undefined,
    prepared = false
  // Keep the lightweight procedural fallback for a failed CAD download.
  // Only one pair of emitters can be active in a world.
  let fallbackChips: ReturnType<typeof chips> | undefined
  let fallbackDebris: ReturnType<typeof enclosureDebris> | undefined
  const inspectParticles = new URLSearchParams(location.search).has('chipStats')
  const drainPoint = new T.Vector3()
  function updateParticles(interval: number) {
    const inspecting = view === 'top' && !!points
    if (cadReady) {
      particles ??= createChipPhysics({
        root: body,
        statics: cad.fixed,
        enclosure: cad.outer,
        door: cad.door,
        sides: [cad.left, cad.right],
        trough: cad.trough,
        saddle: work.cross,
        slide: work.slide,
        part: work.part,
        trace: work.trace,
        jaw: work.jaw,
        cover: work.cover,
        head: head.moving,
        headSurfaces: head.impactSurfaces,
        coolant: flood.coolant,
        material: metal(0xe1ebf5, 0.85, 0.26),
        onGlass: cad.onGlass,
        onTable: slots.collect,
        onStockSplash: work.splash,
        chipColor: (material) => finishes[material].chip,
      })
      const spills = work.spills
      if (spills.length) {
        work.part.updateWorldMatrix(true, false)
        for (let i = 0; i < spills.length; i += 3) {
          drainPoint.fromArray(spills, i).applyMatrix4(work.part.matrixWorld)
          particles.runoff(drainPoint.x, drainPoint.y, drainPoint.z)
        }
      }
      const active = particles(s, interval, inspecting)
      s.realism.recuts = particles.recuts()
      if (inspectParticles)
        host.dataset.chips = JSON.stringify({
          ...particles.stats(),
          pressure,
          slotCells: slots.levels.filter((v) => v > 0.006).length,
        })
      return active
    }
    if (host.dataset.machineCad !== 'error') return false
    fallbackChips ??= chips(work.part)
    fallbackDebris ??= enclosureDebris(body, work.part)
    const debris = fallbackDebris(s, interval, view === 'machine', inspecting)
    return fallbackChips(s, interval, inspecting) || debris
  }
  const warning = new T.Mesh(
    new T.SphereGeometry(1, 32, 20),
    new T.MeshBasicMaterial({
      color: 0xff182f,
      transparent: true,
      opacity: 0.42,
      depthTest: false,
      depthWrite: false,
    }),
  )
  warning.renderOrder = 15
  inside.add(warning)
  let drifting = false,
    particleMotion = false
  const indicator = ring(
    body,
    new T.MeshBasicMaterial({ color: 0xeb252e, depthTest: false, transparent: true }),
    1,
    0.085,
  )
  indicator.rotation.x = -Math.PI / 2
  indicator.renderOrder = 10

  let view: View = 'machine'
  let windowView: WindowSide | undefined
  let dirty = true,
    automated = true
  let transition = 0,
    elapsed = 0
  const fromPos = new T.Vector3(),
    fromTarget = new T.Vector3()
  let width = 0,
    height = 0
  let planned: Plan | null = null,
    trace = false
  const setDirty = () => {
    dirty = true
  }
  const invalidateAssets = () => {
    shadowPose = ''
    dirty = true
  }
  let renderedState = '',
    lastSource = ''
  const unsubscribe = s.subscribe(() => {
    const state = [
      s.machine.x,
      s.machine.y,
      s.machine.z,
      s.configuration,
      s.cleanup,
      s.realism.burst,
      s.realism.air,
      !!s.realism.traceRequest,
      s.realism.photo,
      s.realism.adaptive,
      s.realism.touches,
      s.realism.soil,
      s.realism.scuff,
      s.realism.nozzle.join(','),
      s.mountTurns.join(','),
      s.supportsInstalled,
      s.realism.applyGrowth,
      s.cinematic,
      s.collision,
      s.stock.generation,
      s.stock.revision,
      s.viseOpen,
      s.jawGap,
      s.modal.tool,
      s.activePocket,
      s.inch,
      s.modal.spindle,
      s.modal.coolant,
      s.auger,
      s.door,
      s.windows.left.lift,
      s.windows.right.lift,
      s.powered,
      s.emergency,
      s.status,
      s.mode,
      s.display,
      s.light,
      s.line,
      s.fileName,
      s.input,
      s.cursor,
      s.wheel,
      s.rpm,
      s.actualRpm,
      s.spindleAngle,
      s.spindleTravel,
      s.toolChange,
      s.changerPhase,
      s.drumPosition,
      s.feedOverride,
      s.spindleOverride,
      s.work.x,
      s.work.y,
      s.work.z,
    ].join()
    if (state !== renderedState || s.source !== lastSource) dirty = true
    lastSource = s.source
    renderedState = state
  })
  const axes = [new T.Vector3(1, 0, 0), new T.Vector3(0, 0, -1), new T.Vector3(0, 1, 0)]
  const arms = Array.from(triad.querySelectorAll('[data-axis]'))
  const q = new T.Quaternion(),
    dir = new T.Vector3()
  function orientation() {
    q.copy(displayCamera.quaternion).invert()
    axes.forEach((axis, i) => {
      const v = dir.copy(axis).applyQuaternion(q)
      const factor = Math.min(58, 36 / Math.max(0.001, Math.hypot(v.x, v.y)))
      const x = factor * v.x,
        y = -factor * v.y
      const arm = arms[i]
      arm.firstElementChild!.setAttribute('x2', x.toFixed(2))
      arm.firstElementChild!.setAttribute('y2', y.toFixed(2))
      arm.lastElementChild!.setAttribute('transform', 'translate(' + x.toFixed(2) + ' ' + y.toFixed(2) + ')')
      arm.setAttribute('opacity', x * x + y * y < 50 ? '0' : '1')
    })
  }
  controls.addEventListener('change', setDirty)
  window.addEventListener('smm-scene-update', invalidateAssets)
  controls.addEventListener('start', () => {
    transition = 0
    s.cinematic = false
    automated = false
  })
  let lastJaw = NaN
  let lastTip = 0
  let lastIdle = 0
  const lastWork = new T.Vector3()

  function preset() {
    const p = s.physical
    const stockY = SMM.tableHeight + s.stock.top
    const offset = new T.Vector3()
    const target = new T.Vector3()
    let v, h
    if (view === 'machine' && windowView) {
      const side = windowView === 'left' ? -1 : 1
      offset.set(side, 0.08, 0.12)
      target.set(side * 710, 1270, -90)
      v = 2520
      h = 2580
    } else if (view === 'machine') {
      offset.set(0.39, 0.255, 1)
      target.set(-148, 1154, 0)
      v = 2840
      h = 2860
    } else if (view === 'changer') {
      offset.set(0.68, 0.085, 1)
      target.set(-315, 1530, -70)
      v = 1250
      h = 1330
    } else if (view === 'inside') {
      offset.set(0.46, 0.37, 1)
      target.set(-56, 1070, 0)
      v = 1100
      h = 1640
    } else if (view === 'tool' && s.probing && !s.workCycle) {
      offset.set(0.25, 0.2, 1)
      target.set(38, SMM.tableHeight + s.stock.twin.setterZ - 37, 0)
      v = 200
      h = 200
    } else if (view === 'tool' && s.realism.lens !== 'normal') {
      const mounted = s.realism.lens === 'spindle'
      offset.set(mounted ? 0.73 : 0.25, mounted ? 0.64 : 0.27, 1)
      target.set(0, stockY + (mounted ? p.z : Math.max(-8, Math.min(31, p.z))) + 4, 0)
      v = mounted ? 77 : 115
      h = mounted ? 118 : 175
    } else if (view === 'tool') {
      offset.set(0.48, 0.65, 1)
      target.set(-p.x * 0.57, stockY + 8, p.y * 0.57)
      v = Math.max(272, 180 + s.stock.blank.height + (s.stock.blank.depth - 100) / 2)
      h = Math.max(365, s.stock.blank.width + 135)
    } else {
      offset.set(0, 1, 0.00001)
      target.set(-p.x, stockY, p.y)
      v = Math.max(186, s.stock.blank.depth + 86)
      h = Math.max(269, s.stock.blank.width + 96)
    }
    const margin = height < 420 ? 0.82 : 0.84
    const size = Math.max(v / margin, h / (camera.aspect * 0.936))
    const dist = size / (2 * Math.tan(T.MathUtils.degToRad(camera.fov / 2)))
    const pos = offset.normalize().multiplyScalar(dist).add(target)
    return { pos, target }
  }
  function setView(next: View, animate = true, side?: WindowSide) {
    windowView = side
    fromPos.copy(camera.position)
    fromTarget.copy(controls.target)
    view = next
    controls.enableRotate = view !== 'top'
    controls.mouseButtons.LEFT = view === 'top' ? T.MOUSE.PAN : T.MOUSE.ROTATE
    controls.touches.ONE = view === 'top' ? T.TOUCH.PAN : T.TOUCH.ROTATE
    automated = true
    transition =
      animate && !window.matchMedia('(prefers-reduced-motion: reduce)').matches
        ? s.cinematic
          ? 1.5
          : 0.55
        : 0
    elapsed = 0
    dirty = true
    lastWork.set(s.physical.x, 0, s.physical.y)
    outer.group.visible = !cadReady && view === 'machine'
    cad.outer.visible = cadReady && view === 'machine'
    cad.fixed.visible = cadReady
    head.cutaway(view === 'changer')
    head.moving.visible = view !== 'top'
    indicator.visible = view === 'top'
    lastTip = s.realism.lens === 'spindle' ? s.physical.z : Math.max(-8, Math.min(31, s.physical.z))
    if (!transition) snapView(1)
  }
  function snapView(t: number) {
    const { pos, target } = preset()
    camera.position.lerpVectors(fromPos, pos, t)
    controls.target.lerpVectors(fromTarget, target, t)
    controls.update()
  }
  function resize() {
    width = host.clientWidth
    height = host.clientHeight
    if (!width || !height) return
    camera.aspect = width / height
    camera.updateProjectionMatrix()
    renderer.setSize(width, height, false)
    if (automated) snapView(1)
    dirty = true
  }
  const observer = new ResizeObserver(resize)
  observer.observe(host)
  resize()
  setView('machine', false)
  const hit = new T.Raycaster()
  let points: Point[] | null = null
  const pins = markers.querySelectorAll('g')
  const line = markers.querySelector('line')!
  function projectPins() {
    if (!points?.length) return
    for (const [i, p] of points.entries()) {
      const v = work.part.localToWorld(new T.Vector3(p.x, s.stock.top + p.z, -p.y)).project(displayCamera)
      const x = ((v.x + 1) * width) / 2,
        y = ((1 - v.y) * height) / 2
      pins[i].setAttribute('transform', 'translate(' + x + ' ' + y + ')')
      line.setAttribute('x' + (i + 1), String(x))
      line.setAttribute('y' + (i + 1), String(y))
    }
  }
  let down = [0, 0]
  function press(ev: PointerEvent) {
    down = [ev.clientX, ev.clientY]
  }
  function click(ev: MouseEvent) {
    if (Math.hypot(ev.clientX - down[0], ev.clientY - down[1]) > 5) return
    const rect = canvas.getBoundingClientRect()
    hit.setFromCamera(
      new T.Vector2(((ev.clientX - rect.left) / width) * 2 - 1, 1 - ((ev.clientY - rect.top) / height) * 2),
      displayCamera,
    )
    if (s.realism.air && s.airReady && particles && view !== 'machine') {
      const target = hit.intersectObjects([work.slide, cad.trough], true).find((h) => {
        let o: T.Object3D | null = h.object
        while (o) {
          if (!o.visible || o.userData.noCollide) return false
          o = o.parent
        }
        return true
      })
      if (target && s.blast()) {
        const { x, y, z } = target.point
        const n = particles.blast(x, y, z)
        s.inform(n + ' chips lifted')
        dirty = true
      }
      return
    }
    if (view === 'top' && points && !s.running && !s.jogDir) {
      const p = hit.intersectObject(work.surface)[0]?.point
      if (p) {
        const local = work.part.worldToLocal(p)
        const value = s.stock.sample(local.x, -local.z)
        if (value) onProbe(value)
      }
      return
    }
    if (view !== 'machine') return
    const selection = hit.intersectObject(cadReady ? cad.outer : outer.group)[0]
    let obj: T.Object3D | null | undefined = selection?.object
    while (obj && !obj.userData.action) obj = obj.parent
    if (obj?.userData.action === 'panel') {
      const p = obj.worldToLocal(selection.point)
      if (p.z >= 0 && p.y < 0) return action('keypad')
    }
    if (obj) action(obj.userData.action)
  }
  canvas.addEventListener('pointerdown', press)
  canvas.addEventListener('click', click)
  let quality = 1,
    pressureFrames = 0,
    steady = 0
  let wasProbing = false
  function frame(dt: number) {
    if (wasProbing !== s.probing && view === 'tool' && automated) setView('tool')
    wasProbing = s.probing
    if (!width || !height) return
    if (particles && !prepared) prepared = particles.prepare()
    // Limit the GPU queue to a single outstanding frame. On a slow renderer this
    // leaves the event loop available for the stop button and controller clock.
    if (fence) {
      if (gl.clientWaitSync(fence, 0, 0) === gl.TIMEOUT_EXPIRED) {
        if (!software && s.realism.adaptive && ++pressureFrames >= 5) {
          quality = Math.max(0.62, quality - 0.1)
          pressureFrames = steady = 0
        }
        elapsed += dt
        return
      }
      gl.deleteSync(fence)
      fence = null
    }
    if (transition > 0) {
      elapsed += dt
      const t = T.MathUtils.smoothstep(elapsed, 0, transition)
      snapView(t)
      dirty = true
      if (t >= 1) transition = 0
    } else if (view === 'tool' && s.realism.lens !== 'normal' && !s.probing) {
      const tip = s.realism.lens === 'spindle' ? s.physical.z : Math.max(-8, Math.min(31, s.physical.z))
      const dy = tip - lastTip
      if (dy) {
        camera.position.y += dy
        controls.target.y += dy
        dirty = true
      }
    } else if (view === 'top' || (view === 'tool' && (!s.probing || s.workCycle))) {
      const p = s.physical,
        k = view === 'top' ? 1 : 0.57
      const move = new T.Vector3((lastWork.x - p.x) * k, 0, (p.y - lastWork.z) * k)
      if (move.lengthSq()) {
        controls.target.add(move)
        camera.position.add(move)
        dirty = true
      }
    }
    lastWork.set(s.physical.x, 0, s.physical.y)
    lastTip = s.realism.lens === 'spindle' ? s.physical.z : Math.max(-8, Math.min(31, s.physical.z))
    controls.autoRotate = s.cinematic && view !== 'top' && !transition && !s.collision
    controls.autoRotateSpeed = 0.42
    if (controls.autoRotate) dirty = true
    controls.update(dt)
    if (s.powered && (s.status === 'hold' || s.alarm || s.emergency) && performance.now() - lastIdle >= 100)
      dirty = true
    if (!dirty && !s.running && !s.jogDir) {
      if (!s.rpm && !s.actualRpm && !s.modal.coolant && !s.auger && !drifting) return
      if (
        software &&
        performance.now() - lastIdle < (particleMotion || s.auger || s.modal.coolant ? 100 : 650)
      )
        return
    }
    const interval = Math.min(1, (performance.now() - lastIdle) / 1000)
    lastIdle = performance.now()
    dirty = false
    // Keep the depth buffer precise enough for decals even in the full view.
    camera.near = clamp(controls.getDistance() * 0.022, 0.5, 160)
    camera.updateProjectionMatrix()
    displayCamera = camera
    if (view === 'top' && !transition) {
      const half = controls.getDistance() * Math.tan(T.MathUtils.degToRad(camera.fov / 2))
      planCamera.top = half
      planCamera.bottom = -half
      planCamera.right = half * camera.aspect
      planCamera.left = -planCamera.right
      planCamera.position.copy(controls.target)
      planCamera.position.y += 2000
      planCamera.lookAt(controls.target)
      planCamera.updateProjectionMatrix()
      displayCamera = planCamera
    }
    orientation()
    lens.color.setHex(s.light && s.powered ? 0xf4fbff : 0x71797d)
    studioScene.illuminate(view, s.light && s.powered, s.cinematic)
    indicator.visible = view === 'top' && !points && !!s.modal.tool
    indicator.position.y = SMM.tableHeight + s.stock.top + 1
    indicator.scale.setScalar(s.workProbeMounted ? s.stock.twin.ball / 2 : (s.cutter?.diameter ?? 12) * 0.5)
    warning.visible = !!s.collision
    if (warning.visible) {
      const t = TOOLS[s.modal.tool - 1],
        gauge = SMM.tableHeight + SMM.maxNose + s.machine.z
      if (s.stock.witness && /stock/i.test(s.collision ?? '')) {
        const q = s.stock.witness.at,
          p = s.physical
        warning.position.set(q.x - p.x, SMM.tableHeight + s.stock.top + q.z, p.y - q.y)
        warning.scale.setScalar(4)
      } else if (s.headHit) {
        const { x, y, z, radius } = s.headHit
        warning.position.set(x, gauge + y, z)
        warning.scale.setScalar(Math.max(15, radius))
      } else {
        const holder = s.collision?.includes('Holder')
        const length =
          holder && t ? projection(t) : s.workProbeMounted ? s.stock.twin.sensorLength : (t?.length ?? 0)
        const width = holder ? 36 : (t?.diameter ?? 120) * 0.7
        warning.position.set(0, gauge - length / 2, 0)
        warning.scale.set(width, Math.max(12, length * 0.56), width)
      }
    }
    renderer.toneMappingExposure = s.cinematic ? 1.03 : view === 'machine' ? 0.91 : 0.99
    outer.group.visible = !cadReady && view === 'machine'
    cad.outer.visible = cadReady && view === 'machine'
    cad.fixed.visible = cadReady
    base.visible = !cad.outer.visible
    cad.trough.visible = cadReady
    fallbackPan.visible = !cadReady
    auger.visible = cadReady
    if (cad.outer.visible) updateCADPanel(s)
    const glass = cadReady ? cad.update(s) && cad.outer.visible : outer.update(s)
    if (lastClean !== s.cleanup) {
      lastClean = s.cleanup
      pressure = 0
    }
    pressure = pump(pressure, s, interval)
    const hits = pressure > 0 ? jetImpacts(s, true) : []
    const draining = slots.update(effectStep(interval), s.cleanup)
    const drying = work.update(s, hits, Math.min(0.12, interval))
    if (drying && work.jaw.position.z !== lastJaw) {
      dirty = true
      lastJaw = work.jaw.position.z
    }
    aging(s.realism)
    head.update(s)
    const flow = flood.update(s, interval, hits, view === 'top' && !!points, pressure)
    particleMotion = updateParticles(interval)
    drifting = draining || particleMotion || drying || glass || flow
    auger.rotation.x += (s.auger * effectStep(interval) * 2 * Math.PI * channel.speed) / channel.pitch
    path(s.plan ?? planned, trace)
    if (software) {
      const moving = s.running || !!s.jogDir || transition > 0
      const ratio =
        moving && s.realism.adaptive
          ? Math.min(resolution, Math.max(0.42, 384 / Math.max(width, height)))
          : resolution
      if (renderer.getPixelRatio() !== ratio) renderer.setPixelRatio(ratio)
      renderer.shadowMap.enabled =
        s.cinematic || view === 'machine' || view === 'inside' || (!moving && view === 'tool')
    }
    if (!software) {
      if (++steady >= 60) {
        quality = Math.min(1, quality + 0.05)
        pressureFrames = steady = 0
      }
      const desired =
        resolution * (s.realism.adaptive && (s.running || s.jogDir || transition > 0) ? quality : 1)
      if (Math.abs(renderer.getPixelRatio() - desired) > 0.001) renderer.setPixelRatio(desired)
    }
    // A changing camera, a ticking clock and airborne drops do not move
    // any shadow casters. Reuse the light map until geometry moves.
    if (renderer.shadowMap.enabled) {
      const key = [
        cadReady,
        view,
        s.configuration,
        s.light,
        s.powered,
        s.cinematic,
        s.machine.x,
        s.machine.y,
        s.machine.z,
        s.modal.tool,
        s.stock.generation,
        s.stock.revision,
        s.viseOpen,
        s.jawGap,
        work.jaw.position.z,
        s.wheel,
        s.emergency,
        s.door,
        s.windows.left.lift,
        s.windows.right.lift,
        s.probeTriggered,
        s.workProbeMounted,
        s.drumPosition,
        s.toolChange,
        s.changerPhase,
        s.spindleAngle,
        auger.rotation.x,
      ].join()
      if (key !== shadowPose) {
        renderer.shadowMap.needsUpdate = true
        shadowPose = key
      }
    } else shadowPose = ''
    if (s.realism.traceRequest) {
      const take = s.realism.traceRequest
      s.realism.traceRequest = undefined
      displayCamera.updateMatrixWorld()
      take(scene, displayCamera)
      renderedState = ''
    }
    if (s.realism.photo) {
      s.realism.photo = false
      photograph(renderer, scene, displayCamera, controls.target, s.realism.blur, s.realism.finePhoto)
      renderedState = ''
    }
    renderer.render(scene, displayCamera)
    projectPins()
    fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0)
    gl.flush()
  }
  frame(0)
  return {
    frame,
    setView,
    measure(p: Point[] | null) {
      points = p
      dirty = true
    },
    setPath(plan: Plan | null, on: boolean) {
      planned = plan
      trace = on
      dirty = true
    },
    zoom(delta: number) {
      automated = false
      transition = 0
      const d = camera.position.clone().sub(controls.target)
      camera.position
        .copy(controls.target)
        .add(d.setLength(clamp(d.length() * delta, controls.minDistance, controls.maxDistance)))
      controls.update()
      dirty = true
    },
    dispose() {
      if (fence) gl.deleteSync(fence)
      unsubscribe()
      window.removeEventListener('smm-scene-update', invalidateAssets)
      observer.disconnect()
      controls.dispose()
      canvas.removeEventListener('pointerdown', press)
      canvas.removeEventListener('click', click)
      work.dispose()
      scene.traverse((obj) => {
        if (obj.name.startsWith('Eugene · ')) obj.userData.disposed = true
        if (obj instanceof T.Mesh || obj instanceof T.Points || obj instanceof T.Line) {
          obj.geometry.dispose()
          for (const material of Array.isArray(obj.material) ? obj.material : [obj.material]) {
            material.map?.dispose()
            material.dispose()
          }
        }
      })
      studioScene.dispose()
      renderer.dispose()
      canvas.remove()
    },
  }
}
export type World = ReturnType<typeof createWorld>
