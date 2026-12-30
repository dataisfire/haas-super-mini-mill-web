import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import {
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  DoubleSide,
  Group,
  Mesh,
  MeshStandardMaterial,
  Raycaster,
  Vector3,
} from 'three'
import { decodeMesh } from '../src/scene/cadMesh'
import { CAD_DATUM } from '../src/scene/machineCAD'
import { Controller } from '../src/cnc/controller'
import { point, SMM } from '../src/cnc/machine'
import { Stock } from '../src/cnc/stock'
import { createChipPhysics, type ChipScene } from '../src/scene/chipPhysics'
import { channel } from '../src/scene/cuttingGeometry'

function rig(pan?: Mesh) {
  const s = new Controller()
  const root = new Group()
  function child(parent = root, x = 0, y = 0, z = 0) {
    const group = new Group()
    parent.add(group)
    group.position.set(x, y, z)
    return group
  }
  const material = new MeshStandardMaterial()
  function face(parent: Group, w: number, h: number, d: number, x: number, y: number, z: number) {
    const mesh = new Mesh(new BoxGeometry(w, h, d), material)
    parent.add(mesh)
    mesh.position.set(x, y, z)
    return mesh
  }
  const saddle = child(root, 0, SMM.tableHeight, 0),
    slide = child(saddle, 35),
    part = child(slide, 7, 0, 10)
  const enclosure = child(),
    left = child(enclosure, -420),
    right = child(enclosure, 420)
  left.rotation.y = -Math.PI / 2
  right.rotation.y = Math.PI / 2
  const head = child(root, 0, 1240),
    door = child(enclosure, 0, 0, 340),
    jaw = child(slide, 0, 0, 83)
  const trough = child(),
    trace = child(slide),
    cover = child(slide, 0, 0, 120)
  face(slide, 640, 60, 340, 0, -30, 0)
  face(part, 130, 220, 120, 0, 110, 0) // intentionally stale blank, must always be skipped
  face(trace, 500, 1, 220, 0, 300, 0)
  face(jaw, 150, 60, 12, 0, 30, 0)
  face(cover, 80, 2, 10, 0, 9, 0)
  for (const pane of [left, right, door]) face(pane, 370, 640, 5, 0, 1100, 0)
  face(enclosure, 680, 640, 5, 0, 1100, -300)
  face(head, 80, 44, 72, 0, 22, 0)
  if (pan) trough.add(pan)
  else face(trough, 1600, 8, 130, -120, channel.floor - 4, channel.z)
  let seed = 847
  const scene: ChipScene = {
    root,
    statics: child(enclosure),
    enclosure,
    door,
    sides: [left, right],
    head,
    headSurfaces: [head],
    trough,
    saddle,
    slide,
    part,
    trace,
    jaw,
    cover,
    material,
    chipColor: () => 0xe1ebf5,
    coolant: { on: false, jets: [] },
    random: () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296,
  }
  const fx = createChipPhysics(scene)
  fx(s, 0.01)
  while (!fx.prepare()) {
    /* prewarm all rigid parts */
  }
  fx(s, 0.01)
  const data = fx.debug()
  const frame = (name: string) => data.frames.find((f) => f.name === name)!
  const advance = (steps: number, dt = 0.016) => {
    for (let i = 0; i < steps; i++) fx(s, dt)
  }
  return { scene, s, fx, advance, frame, ...data }
}

test('A hidden enclosure still catches chips and opening each sash or door leaves the aperture empty', () => {
  const { scene, s, fx, cast } = rig()
  scene.enclosure.visible = false
  assert.equal(cast(0, 1100, 0, 0, 1100, -400)?.f.name, 'enclosure')
  assert.equal(cast(0, 1100, 0, 0, 1100, 400)?.f.name, 'door')
  assert.equal(cast(0, 1100, 0, -480, 1100, 0)?.f.name, 'sideL')
  assert.equal(cast(0, 1100, 0, 480, 1100, 0)?.f.name, 'sideR')
  scene.door.position.x = -533
  for (const panel of scene.sides) panel.position.y = 681
  fx(s, 0.025)
  assert.equal(cast(0, 1100, 0, 0, 1100, 400), null)
  assert.equal(cast(0, 1100, 0, -480, 1100, 0), null)
  assert.equal(cast(0, 1100, 0, 480, 1100, 0), null)
  assert.equal(cast(0, 1510, 0, 480, 1510, 0)?.f.name, 'sideR')
})
test('Casts use live stock, independent table and jaw motion and a moving head', () => {
  const { s, scene, cast, fx, frame } = rig()
  const Y = SMM.tableHeight
  const top = Y + s.stock.top
  const tip = () => cast(42, top + 85, 10, 42, Y - 3, 10)
  assert.equal(tip()?.py, top)
  s.stock.heights.fill(-s.stock.height)
  assert.equal(tip()?.py, Y)
  const jawGrid = frame('jaw').grid
  assert.equal(cast(35, Y + 50, 48, 35, Y + 50, 85)?.f.name, 'jaw')
  scene.jaw.position.z += 15
  s.viseOpen = true
  fx(s, 0.025)
  assert.equal(cast(35, Y + 50, 48, 35, Y + 50, 85), null)
  assert.equal(frame('jaw').grid, jawGrid)
  scene.slide.position.x += 280
  scene.head.position.y += 42
  fx(s, 0.025)
  assert.equal(cast(-200, Y + 30, 10, -200, Y - 30, 10), null)
  assert.equal(cast(0, 1200, 0, 0, 1400, 0)?.py, 1282)
})
test('A late draw emits from the last actual cut once, with signed rotation and wetness', () => {
  function cut(rpm: number) {
    const rig1 = rig()
    const { s, fx, chips } = rig1
    assert.equal(
      s.stock.sweep(point(-8, -9, 1), point(-8, -9, -3), 1, true, false, false, undefined, rpm),
      undefined,
    )
    s.stock.lastCut!.coolant = true
    fx(s, 1e-6)
    assert.ok(chips.n > 0)
    assert.equal(chips.wet[0], 1)
    assert.ok(Math.abs(chips.px[0] - 34) < s.stock.lastCut!.radius)
    assert.ok(Math.abs(chips.pz[0] - 19) < s.stock.lastCut!.radius)
    const n = chips.n
    fx(s, 1e-6)
    assert.equal(chips.n, n)
    return (chips.px[0] - 34) * chips.vz[0] - (chips.pz[0] - 19) * chips.vx[0]
  }
  assert.ok(cut(5200) > 0)
  assert.ok(cut(-5200) < 0)
})
test('Settled chips move with their parent, hide for inspection and clear without changing stock', () => {
  const { s, fx, addChip, addDrop, advance, frame } = rig()
  addChip(180, SMM.tableHeight + 2, 15, 0, -40, 0, 1, 1)
  advance(35)
  const rest = frame('table').rest
  assert.equal(rest.n, 1)
  const before = rest.mesh.getWorldPosition(new Vector3())
  frame('table').obj.parent!.position.x += 50
  fx(s, 0.01, true)
  assert.equal(rest.mesh.visible, false)
  assert.equal(rest.mesh.getWorldPosition(new Vector3()).x, before.x + 50)
  fx(s, 0.01)
  assert.ok(rest.mesh.visible)
  addChip(22, 1050, 20, 0, 0, 0, 1, 0)
  addDrop(31, 1050, 20, 0, 0, 0, 1, 0)
  const rev = s.stock.revision
  s.cleanup++
  fx(s, 0.02)
  const stats = fx.stats()
  assert.equal(
    stats.flying + stats.drops + stats.runners + Object.values(stats.rest).reduce((a, b) => a + b, 0),
    0,
  )
  assert.equal(s.stock.revision, rev)
})
test('Wet chips adhere to glass, ride up with it and fall when rinsed', () => {
  const { s, fx, addChip, advance, frame, scene } = rig()
  for (let i = 0; i < 30; i++) addChip(-410, 1140, i, -500, 0, 0, 1, 1)
  advance(45)
  const rest = frame('sideL').rest
  assert.ok(rest.n > 0)
  const initial = rest.n
  const y = rest.mesh.getWorldPosition(new Vector3()).y
  scene.sides[0].position.y += 131
  fx(s, 0.02)
  assert.equal(rest.mesh.getWorldPosition(new Vector3()).y, y + 131)
  scene.coolant.on = true
  advance(1000, 0.025)
  assert.ok(rest.n < initial)
})
test('Auger carries settled chips toward the discharge, stops and reverses', () => {
  const { addChip, s, frame, advance } = rig()
  const rest = frame('trough').rest
  addChip(0, channel.floor + 3, channel.z, 0, -30, 0, 1, 1)
  advance(38)
  assert.equal(rest.n, 1)
  const x = rest.p[0]
  s.auger = 1
  advance(20)
  const moved = rest.p[0]
  assert.ok(moved < x)
  s.auger = 0
  advance(5)
  assert.equal(rest.p[0], moved)
  s.auger = -1
  advance(20)
  assert.ok(rest.p[0] > moved)
  s.auger = 1
  advance(850, 0.05)
  assert.equal(rest.n, 0)
})
test('Odd substeps advance droplets for the full interval and M09 stops emission', () => {
  const { s, fx, scene, drops, addDrop, advance } = rig()
  addDrop(0, 1150, 0, 0, 0, 0, 1, 0)
  fx(s, 0.016)
  assert.ok(Math.abs(drops.life[0] - 0.984) < 1e-5)
  scene.coolant.jets.push({
    from: new Vector3(20, 1180, 0),
    to: new Vector3(6, 1040, 0),
    w: 6,
    blocked: false,
  })
  scene.coolant.on = s.modal.coolant = true
  s.actualRpm = -4800
  advance(5)
  assert.ok(drops.n > 4)
  scene.coolant.on = s.modal.coolant = false
  advance(200)
  assert.equal(drops.n, 0)
})
test('Long display intervals still advance droplet time and conveyor travel together', () => {
  const { s, fx, drops, addDrop, addChip, advance, frame } = rig()
  addChip(0, channel.floor + 3, channel.z, 0, -30, 0, 1, 1)
  advance(35)
  s.auger = 1
  addDrop(0, 1180, 0, 0, 0, 0, 1, 0)
  fx(s, 0.14)
  assert.ok(Math.abs(drops.life[0] - 0.86) < 1e-5)
  const dx = -frame('trough').rest.p[0]
  assert.ok(dx >= 0.14 * channel.speed * 0.7 && dx <= 0.14 * channel.speed * 1.3)
  fx(s, 0)
  assert.equal(fx.debug().cast(0, 1100, 0, 0, 1100, 400)?.f.name, 'door')
})
test('Replacing stock at the same generation never replays an old cut and all particle pools are bounded', () => {
  const { s, fx, addChip, addDrop, chips, drops } = rig()
  for (let i = 0; i < 1800; i++) {
    addChip(0, 1100, 0, 0, 0, 0, 1, 0)
    addDrop(0, 1100, 0, 0, 0, 0, 1, 0)
  }
  assert.equal(chips.n, 1100)
  assert.equal(drops.n, 1500)
  const replacement = new Stock()
  replacement.sweep(point(-8, -9, 1), point(-8, -9, -3), 1, true, false, false, undefined, 5200)
  s.stock = replacement
  fx(s, 0.02)
  assert.equal(chips.n + drops.n, 0)
})

test('The particle grid and independent ray casts agree on the Rev 2 pan and its sloping sides', () => {
  const bodies = JSON.parse(gunzipSync(readFileSync('src/scene/cad/haas-smm-2024.json.gz')).toString())
  const { positions, indices } = decodeMesh(bodies[25])
  const geometry = new BufferGeometry()
    .setAttribute('position', new BufferAttribute(positions, 3))
    .setIndex(new BufferAttribute(indices, 1))
  const pan = new Mesh(geometry, new MeshStandardMaterial({ side: DoubleSide }))
  pan.position.set(0, -CAD_DATUM.footY, -CAD_DATUM.spindleZ)
  const { cast } = rig(pan)
  // The impact traces must resolve solid sheet as well as the drain slots.
  const down = new Raycaster(new Vector3(), new Vector3(0, -1, 0), 0, 620)
  let contacts = 0
  for (const x of [-794.1, -473.7, 32.9, 379.7, 602.9]) {
    for (let i = 0; i < 23; i++) {
      const z = 346.5 + i * 9.27
      down.ray.origin.set(x, 720, z)
      const direct = down.intersectObject(pan, false)[0]
      const accelerated = cast(x, 720, z, x, 100, z)
      if (!direct) {
        assert.equal(accelerated, null)
        continue
      }
      contacts++
      assert.equal(accelerated?.f.name, 'trough')
      assert.ok(Math.abs(accelerated!.py - direct.point.y) < 0.01)
    }
  }
  assert.ok(contacts > 90)
})

test('A free jet picks up the signed tangential speed of a spinning tool', () => {
  function fan(rpm: number) {
    const { scene, s, fx, drops } = rig()
    scene.coolant.jets.push({
      from: new Vector3(50, 1200, 0),
      to: new Vector3(7, 1130, 0),
      w: 7,
      blocked: false,
    })
    scene.coolant.on = s.modal.coolant = true
    s.actualRpm = rpm
    fx(s, 0.03)
    assert.ok(drops.n > 5)
    return drops.vz.slice(0, drops.n).reduce((sum, v) => sum + v, 0) / drops.n
  }
  assert.ok(fan(6200) > 500)
  assert.ok(fan(-6200) < -500)
  assert.ok(Math.abs(fan(0)) < 200)
})

test('Flood washes a pan chip into the channel without driving the stationary screw', () => {
  const pan = new Mesh(new BoxGeometry(1400, 8, 500), new MeshStandardMaterial())
  pan.position.set(0, channel.floor - 4, channel.z)
  const { frame, scene, advance, addChip } = rig(pan)
  addChip(0, channel.floor + 3, channel.z - 148, 0, -30, 0, 1, 1)
  advance(60)
  const rest = frame('trough').rest
  assert.equal(rest.n, 1)
  assert.ok(rest.p[2] < channel.z - channel.halfWidth)
  scene.coolant.on = true
  advance(500, 0.025)
  assert.equal(rest.n, 1)
  assert.ok(Math.abs(rest.p[2] - channel.z) <= channel.halfWidth)
  assert.ok(Math.abs(rest.p[0]) < 1)
})

test('Reopening a project restores settled chips in the support frame and cleaning clears them', () => {
  const { s, addChip, advance, frame } = rig()
  addChip(0, channel.floor + 3, channel.z, 0, -30, 0, 1, 1)
  advance(38)
  const data = s.stock.sampleChips!()
  assert.ok(data.trough?.length)
  s.stock = new Stock(s.stock.blank)
  s.stock.retainedChips = data
  advance(2)
  assert.equal(frame('trough').rest.n, 1)
  s.cleanup++
  advance(2)
  assert.equal(frame('trough').rest.n, 0)
})

test('Saved piles regain height and collapse after a buried chip is washed away', () => {
  const { s, advance, frame } = rig()
  s.stock = new Stock(s.stock.blank)
  s.stock.retainedChips = { trough: Array.from({ length: 4 }, () => [2, 0, 2, 0, 1, 0, 1]).flat() }
  advance(1, 0)
  const set = frame('trough').rest as ReturnType<typeof frame>['rest'] & { remove: (i: number) => void }
  const heights = () =>
    Array.from({ length: set.n }, (_, i) =>
      Number(set.mesh.instanceMatrix.array[i * 16 + 13].toFixed(2)),
    ).sort((a, b) => a - b)
  assert.deepEqual(heights(), [0.15, 0.37, 0.59, 0.81])
  set.remove(1)
  assert.deepEqual(heights(), [0.15, 0.37, 0.59])
  set.remove(0)
  assert.deepEqual(heights(), [0.15, 0.37])
})

test('The cutter splits a retained chip at the top of a pocket pile without cutting stock twice', () => {
  const { s, advance, fx, chips } = rig()
  s.stock = new Stock(s.stock.blank)
  const floor = s.stock.top - 4
  s.stock.heights.fill(-4)
  s.stock.retainedChips = { table: Array.from({ length: 4 }, () => [1, floor, 0, 0, 1, 0, 1]).flat() }
  Object.defineProperty(s, 'physical', { get: () => point(0, 0, -3.25) })
  advance(1, 0)
  s.actualRpm = 5000
  advance(1, 0.001)
  assert.equal(fx.recuts(), 1)
  assert.ok(chips.n >= 2)
  const halves = Array.from(chips.size.slice(0, chips.n)).filter((v) => Math.abs(v - Math.cbrt(0.5)) < 1e-5)
  assert.equal(halves.length, 2)
  assert.equal(s.stock.removed, 0)
  s.cleanup++
  advance(1, 0)
  assert.equal(fx.recuts(), 0)
})
