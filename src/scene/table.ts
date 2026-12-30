import { tableWays } from './ways'
import { pocketWater } from './pockets'
import { channel } from './cuttingGeometry'
import { cadAssembly, CAD_DATUM } from './machineCAD'
import type { Impact } from './flow'
import { toolSetter } from './toolSetter'
import { coolantFilm, surface as finishMaterial } from './surfaces'
import { layerGeometry } from './solid'
import { movingParts } from '../cnc/viseBounds'
import viseCad from './cad/haas-05-0002.json'
import * as T from 'three'
import { contact, group, box, bolt, profile, batch, cylinder, m, mesh, metal, tube, decal } from './parts'
import { VISE, PROBE, ORIGIN, TABLE_CENTER, SMM, SLOT_CENTERS } from '../cnc/machine'
import type { Stock } from '../cnc/stock'
import { finishes } from './materials'
import type { Controller } from '../cnc/controller'
import { specLabel } from './labels'

export function stockMesh(parent: T.Group, stock: Stock) {
  const { cols, rows, halfX, halfY, pitchX, pitchY, blank: size } = stock
  const finish = finishes[size.material]
  const metalTop = metal(finish.top, finish.metalness, finish.roughness)
  // Machine marks modulate the reflected highlights independently of depth.
  const striae = new T.BufferAttribute(new Float32Array(cols * rows), 1)
  const film = coolantFilm(stock)
  finishMaterial(metalTop, 'cut', stock, film.map)
  metalTop.vertexColors = true
  metalTop.flatShading = true
  const geo = new T.BufferGeometry()
  const n = cols * rows
  const vertices = new Float32Array(n * 3)
  const colors = new Float32Array(n * 3).fill(1)

  for (let row = 0; row < rows; row++)
    for (let col = 0; col < cols; col++) {
      const i = row * cols + col
      vertices[i * 3] = col * pitchX - halfX
      vertices[i * 3 + 2] = halfY - row * pitchY
    }
  const pos = new T.BufferAttribute(vertices, 3).setUsage(T.DynamicDrawUsage)
  const color = new T.BufferAttribute(colors, 3).setUsage(T.DynamicDrawUsage)
  // Keep plain areas of stock as two triangles per tile. Only expand the
  // tiles touched by a cut, including both sides of a shared boundary.
  const tile = 10,
    nx = Math.ceil((cols - 1) / tile),
    ny = Math.ceil((rows - 1) / tile)
  const fine = new Uint8Array(nx * ny)
  const indices = new T.BufferAttribute(new Uint32Array((cols - 1) * (rows - 1) * 6), 1).setUsage(
    T.DynamicDrawUsage,
  )
  geo.setIndex(indices)
  function rebuild() {
    let j = 0
    function quad(i: number, width: number, depth: number) {
      const x = i + width,
        y = i + depth * cols
      if ([i, x, y, y + width].every((k) => stock.heights[k] <= -size.height + 1e-5)) return
      indices.array[j++] = i
      indices.array[j++] = x
      indices.array[j++] = y + width
      indices.array[j++] = i
      indices.array[j++] = y + width
      indices.array[j++] = y
    }
    for (let row = 0; row < ny; row++)
      for (let col = 0; col < nx; col++) {
        const i = (row * cols + col) * tile
        const w = Math.min(tile, cols - 1 - col * tile)
        const d = Math.min(tile, rows - 1 - row * tile)
        if (!fine[row * nx + col]) quad(i, w, d)
        else for (let y = 0; y < d; y++) for (let x = 0; x < w; x++) quad(i + y * cols + x, 1, 1)
      }
    geo.setDrawRange(0, j)
    indices.addUpdateRange(0, j)
    indices.needsUpdate = true
  }
  geo.setAttribute('groove', striae)
  geo.setAttribute('position', pos)
  geo.setAttribute('color', color)
  geo.boundingSphere = new T.Sphere(new T.Vector3(), Math.hypot(halfX, halfY, size.height))
  const top = mesh(parent, metalTop, geo, 0, stock.top, 0)
  const pool = pocketWater(parent, stock)
  // Sides follow edge cuts rather than leaving a solid bounding box behind.
  const border: number[] = []
  for (let x = 0; x < cols - 1; x++) border.push(x)
  for (let y = 0; y < rows - 1; y++) border.push(y * cols + cols - 1)
  for (let x = cols - 1; x > 0; x--) border.push((rows - 1) * cols + x)
  for (let y = rows - 1; y > 0; y--) border.push(y * cols)
  const edges = new T.BufferGeometry()
  const sidePos = new T.BufferAttribute(new Float32Array(border.length * 6), 3)
  const sideIndices: number[] = []
  border.forEach((i, j) => {
    const next = ((j + 1) % border.length) * 2
    sidePos.setXYZ(j * 2, pos.getX(i), 0, pos.getZ(i))
    sidePos.setXYZ(j * 2 + 1, pos.getX(i), -size.height, pos.getZ(i))
    sideIndices.push(j * 2, j * 2 + 1, next, next, j * 2 + 1, next + 1)
  })
  edges.setAttribute('position', sidePos)
  edges.setIndex(sideIndices)
  const side = metal(finish.side, finish.metalness + 0.13, finish.roughness - 0.09)
  side.flatShading = true
  finishMaterial(side, 'side', stock, film.map)
  const sides = mesh(parent, side, edges, 0, stock.top, 0)
  const blankMaterial = metalTop.clone()
  blankMaterial.vertexColors = false
  finishMaterial(blankMaterial, 'blank', stock, film.map)
  const blank = mesh(parent, blankMaterial, new T.PlaneGeometry(size.width, size.depth), 0, stock.top)
  blank.rotation.x = -Math.PI / 2
  const volume = mesh(
    parent,
    finishMaterial(side.clone(), 'layered', stock, film.map),
    new T.BufferGeometry(),
    0,
    stock.top,
    0,
  )
  volume.material.side = T.DoubleSide
  volume.visible = false
  // A flipped part can have a large, unchanged pocket underneath. Update
  // only the layer tiles touched by the cut and their adjoining walls.
  const pieces = new Map<number, T.Mesh>()
  const stride = 80
  let revision = -1
  function update() {
    if (stock.revision === revision) return
    const first = revision < 0
    revision = stock.revision
    const wasLayered = volume.visible
    volume.visible = stock.layers.size > 0
    sides.visible = !volume.visible
    if (volume.visible) {
      top.visible = blank.visible = false
      const dirty = stock.consumeDirty()
      for (let y = 0; y < rows; y += stride)
        for (let x = 0; x < cols; x += stride) {
          if (
            wasLayered &&
            (x > dirty.right + 1 ||
              x + stride <= dirty.left ||
              y > dirty.top + 1 ||
              y + stride <= dirty.bottom)
          )
            continue
          const key = y * cols + x
          const geometry = layerGeometry(stock, x, y, Math.min(x + stride, cols), Math.min(y + stride, rows))
          const old = pieces.get(key)
          if (old) {
            old.geometry.dispose()
            old.geometry = geometry
          } else pieces.set(key, mesh(volume, volume.material, geometry))
        }
      return
    }
    // A practice session or renderer restart can restore an already displayed part.
    // Its old mesh may have consumed the dirty rectangle before being disposed.
    if (first || wasLayered) stock.dirty = { left: 0, right: cols - 1, bottom: 0, top: rows - 1 }
    top.visible = stock.removed > 0 || !!stock.imported
    blank.visible = !top.visible
    if (!top.visible) {
      stock.consumeDirty()
      return
    }
    const { left, right, top: ymax, bottom } = stock.consumeDirty()
    let added = false
    for (let y = Math.max(0, Math.floor((bottom - 1) / tile)); y < ny && y * tile <= ymax; y++)
      for (let x = Math.max(0, Math.floor((left - 1) / tile)); x < nx && x * tile <= right; x++) {
        if (!fine[y * nx + x]) {
          fine[y * nx + x] = 1
          added = true
        }
      }
    if (added || stock.imported || stock.through) rebuild()
    // Sample local occlusion from nearby walls. Revisit the border too
    // when a neighboring pass uncovers a portion of the pocket floor.
    const lo = Math.max(0, bottom - 10),
      hi = Math.min(rows - 1, ymax + 10)
    const h = stock.heights
    for (let row = lo; row <= hi; row++)
      for (let col = Math.max(0, left - 10); col <= Math.min(cols - 1, right + 10); col++) {
        const i = row * cols + col
        const z = h[i]
        pos.setY(i, z)
        striae.setX(i, stock.marks[i] / 100)
        if (z >= 0) color.setXYZ(i, 1, 1, 1)
        else {
          let wall = 0
          for (const step of [1, 3, 6, 10]) {
            const invX = 1 / (step * pitchX)
            const invY = 1 / (step * pitchY)
            if (col >= step && row >= step && col + step < cols && row + step < rows) {
              const diag = 0.6 / (step * Math.hypot(pitchX, pitchY))
              const a = step * (cols + 1),
                b = step * (cols - 1)
              wall +=
                Math.min(0.6, Math.max(0, (h[i + a] - z) * diag)) +
                Math.min(0.6, Math.max(0, (h[i - a] - z) * diag)) +
                Math.min(0.6, Math.max(0, (h[i + b] - z) * diag)) +
                Math.min(0.6, Math.max(0, (h[i - b] - z) * diag))
            }
            if (col >= step) wall += T.MathUtils.clamp((h[i - step] - z) * invX, 0, 1)
            if (col < cols - step) wall += T.MathUtils.clamp((h[i + step] - z) * invX, 0, 1)
            if (row >= step) wall += T.MathUtils.clamp((h[i - step * cols] - z) * invY, 0, 1)
            if (row < rows - step) wall += T.MathUtils.clamp((h[i + step * cols] - z) * invY, 0, 1)
          }
          const f =
            (0.76 + stock.marks[i] * 0.0015 + 0.008 * Math.sin(1.9 * row + 0.15 * col)) *
            Math.exp(-0.059 * wall)
          color.setXYZ(i, f * 0.83, f * 0.95, f)
        }
      }
    for (const attribute of [pos, color, striae]) {
      attribute.addUpdateRange(lo * cols * attribute.itemSize, (hi - lo + 1) * cols * attribute.itemSize)
      attribute.needsUpdate = true
    }
    border.forEach((i, j) => sidePos.setY(2 * j, stock.heights[i]))
    sidePos.needsUpdate = true
  }
  // Mean-diameter removal is authoritative. The helix is a visual crest.
  const helices = new Map<Stock['threads'][number], T.Mesh<T.BufferGeometry>>()
  const crest = metal(0x90969a, 0.68, 0.28)
  function threads() {
    for (const h of stock.threads) {
      const end = Math.max(-stock.height, h.end)
      if (h.start <= end || !h.pitch) continue
      const prior = helices.get(h)
      if (prior?.userData.end === end) continue
      prior?.geometry.dispose()
      prior?.removeFromParent()
      const n = Math.min(1800, Math.ceil(((h.start - end) / Math.abs(h.pitch)) * 28))
      const points = []
      for (let j = 0; j <= n; j++) {
        const depth = ((h.start - end) * j) / n,
          a = (2 * Math.PI * depth) / h.pitch
        const radius = h.r - Math.abs(h.pitch) * 0.44
        points.push(
          new T.Vector3(h.x + radius * Math.cos(a), stock.top + h.start - depth, -h.y + radius * Math.sin(a)),
        )
      }
      if (n < 2) {
        helices.delete(h)
        continue
      }
      const ridge = new T.Mesh(
        new T.TubeGeometry(new T.CatmullRomCurve3(points), n, Math.abs(h.pitch) * 0.2, 5, false),
        crest,
      )
      ridge.userData = { end, noCollide: 1 }
      parent.add(ridge)
      helices.set(h, ridge)
    }
  }
  return {
    stock,
    update() {
      update()
      threads()
    },
    spills: pool.spills,
    coolant(s: Controller, hits: Impact[]) {
      const hasWater = pool.update(s, hits)
      return film.update(s, hits) || hasWater
    },
    splash(x: number, y: number, speed: number, radius: number) {
      film.deposit(x, y, speed, radius)
      pool.add(x, y, Math.min(1, speed / 3000) * radius * 0.42)
    },
    dispose() {
      for (const ridge of helices.values()) {
        ridge.removeFromParent()
        ridge.geometry.dispose()
      }
      crest.dispose()
      pool.dispose()
      film.map.dispose()
      for (const tile of pieces.values()) tile.geometry.dispose()
      pieces.clear()
      for (const part of [top, blank, sides, volume]) {
        part.removeFromParent()
        part.geometry.dispose()
        part.material.dispose()
      }
    },
    get surface() {
      return volume.visible ? volume : top.visible ? top : blank
    },
  }
}
// Part 4 of the 05-0002 model is coaxial with CAD Y39, Z0.
// Nominal 5 mm lead is an animation estimate. The jaw face sets travel.
export const viseRotation = (opening: number) => (-opening * 2 * Math.PI) / 5
export function approachGap(gap: number, target: number, dt: number) {
  return gap + Math.sign(target - gap) * Math.min(Math.abs(target - gap), Math.max(0, dt) * 18)
}
function clampVise(parent: T.Group) {
  const lead = group(parent, 0, 39, 0)
  let shown = 0
  const moving = group(parent)
  const cover = group(parent, 0, 0, -VISE.fixedY)

  viseCad.forEach((part, i) => {
    const geometry = new T.BufferGeometry()
    // STEP Y is vertical. Its X axis runs along the vise screw.
    const positions = part.positions.slice()
    for (let j = 0; j < positions.length; j += 3) {
      const x = positions[j],
        y = positions[j + 1],
        z = positions[j + 2]
      positions[j] = z
      positions[j + 1] = i === 4 ? y - 39 : y
      positions[j + 2] = i === 8 ? -x - 123 : -x + VISE.cadMountX
    }
    geometry.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
    geometry.setIndex(part.indices)
    geometry.computeVertexNormals()
    mesh(
      i === 4 ? lead : i === 8 ? cover : movingParts.has(i) ? moving : parent,
      i === 13 || i === 5 || i === 6 ? m.vise : i === 7 || i === 9 ? m.gunmetal : m.steel,
      geometry,
    )
  })
  const hardware = group(parent)
  // STEP base hole axes are CAD X=-145, Z=±97.5. Rotate and
  // translate those actual axes onto the middle T-slot.
  const screws: T.Group[] = []
  for (const x of VISE.mountCenters) {
    const screw = group(parent, x, 0, 0)
    screws.push(screw)
    box(hardware, m.gunmetal, 26, 9, 15.8, x, -21.5, 0, 0.5)
    const top = VISE.washerSeat + VISE.washerThickness
    cylinder(screw, m.steel, 6, 50, 0, top - 25, 0, 6, 32)
    const ri = VISE.washerHole,
      ro = VISE.washerRadius,
      bottom = VISE.washerSeat
    const section = [
      [ri, bottom],
      [ro - 0.2, bottom],
      [ro, bottom + 0.2],
      [ro, top - 0.2],
      [ro - 0.2, top],
      [ri, top],
      [ri, bottom],
    ]
    mesh(
      hardware,
      m.satin,
      new T.LatheGeometry(
        section.map(([r, y]) => new T.Vector2(r, y)),
        64,
      ),
      x,
    )
    // Cut the hex socket into the head. The recessed floor stays below
    // the lip and the washer seat remains at the registered height.
    const cap = new T.Shape()
    cap.absarc(0, 0, 8.8, 0, 2 * Math.PI, false)
    const hole = new T.Path()
    for (let i = 0; i <= 6; i++) {
      const a = (Math.PI * i) / 3
      if (i === 0) hole.moveTo(5.3, 0)
      else hole.lineTo(5.3 * Math.cos(a), 5.3 * Math.sin(a))
    }
    cap.holes.push(hole)
    const head = new T.ExtrudeGeometry(cap, {
      depth: 5.6,
      bevelSize: 0.2,
      bevelThickness: 0.2,
      bevelSegments: 2,
    })
    mesh(screw, m.steel, head, 0, top + 6.2).rotation.x = -Math.PI / 2
    cylinder(screw, m.steel, 9, 6, 0, top + 3, 0, 9, 24)
    cylinder(screw, m.black, 5.25, 0.1, 0, top + 6.05, 0, 5.25, 6).rotation.y = Math.PI / 6
    contact(parent, 22.8, 22.8, x, top + 0.035, 0, 0.74, 0.29, 2)
  }
  for (const x of [-66.5, 66.5]) {
    box(hardware, m.steel, 25, 9.9, 15.8, x, -4.95, 0, 0.3)
  }
  const parallels = group(parent)
  for (const sign of [-1, 1]) box(parallels, m.steel, 140, 39, 10, 0, 92.5, sign * 42, 0.3)
  const liners = [parent, moving].map((anchor) => box(anchor, m.satin, 152, 44.5, 1, 0, 95.25, 0))
  const lands = [parent, moving].map((anchor) => [-1, 1].map(() => box(anchor, m.satin, 1, 15, 1, 0, 110, 0)))
  batch(hardware)
  function update(s: Controller, dt: number) {
    const target = s.viseOpen ? s.jawGap : 0
    shown = s.running || s.jogDir ? target : approachGap(shown, target, dt)
    const liner = s.stock.blank.liner ?? 0,
      h = s.stock.blank.parallel ?? 39
    const gap = shown,
      inset = s.stock.blank.inset ?? 8
    const opening = s.stock.blank.depth + 2 * liner + gap
    lead.rotation.z = viseRotation(opening)
    moving.position.z = opening - 225
    liners.forEach((item, i) => {
      const relief = s.stock.blank.relief ?? 0
      item.scale.y = relief ? 29.5 / 44.5 : 1
      item.position.y = relief ? 87.75 : 95.25
      item.visible = liner > 0
      item.scale.z = liner || 1
      item.position.z = -VISE.fixedY + liner / 2 + i * (liner + s.stock.blank.depth + gap - moving.position.z)
    })
    lands.forEach((row, i) =>
      row.forEach((pad, j) => {
        const relief = s.stock.blank.relief ?? 0
        pad.visible = !!relief && liner > 0
        pad.scale.set((152 - relief) / 2, 1, liner || 1)
        pad.position.set(((j ? 1 : -1) * (152 + relief)) / 4, 110, liners[i].position.z)
      }),
    )
    screws.forEach((screw, i) => {
      screw.position.y = (1 - s.mountTurns[i]) * 4
      screw.rotation.y = screw.position.y * 0.4
    })
    parallels.visible = s.supportsInstalled
    parallels.children.forEach((p) => {
      p.scale.y = h / 39
      p.position.y = 73 + h / 2
    })
    cover.children[0].scale.z = opening / 315
    parallels.position.z = -(VISE.fixedY - s.stock.halfY - liner)
    parallels.children[0].position.z = inset - s.stock.halfY
    parallels.children[1].position.z = s.stock.halfY - inset
    return shown !== target
  }
  return { moving, cover, update }
}
export function table(parent: T.Group, stock: Stock) {
  const cross = group(parent, 0, SMM.tableHeight, 0)
  const slide = group(cross)
  const body = group(slide)
  const cad = cadAssembly(
    slide,
    (_, i) => i >= 63 && i <= 76,
    new T.Vector3(-CAD_DATUM.tableX, -CAD_DATUM.tableY, -CAD_DATUM.tableZ),
  )
  const bed = cadAssembly(
    cross,
    (_, i) => i === 77 || i === 78,
    new T.Vector3(0, -CAD_DATUM.tableY, -CAD_DATUM.tableZ),
  )
  // Solid 77 has a fixed nut in the STEP export. The replacement nut
  // travels with the table. Bridge the missing shaft through its bore.
  cylinder(bed.group, m.steel, 16, 73, 27.63, 168.97, CAD_DATUM.tableZ).rotation.z = Math.PI / 2
  Promise.all([cad.ready, bed.ready])
    .then(() => {
      body.visible = saddle.visible = false
    })
    .catch(() => {
      cad.group.visible = bed.group.visible = false
    })
  // MLD page 6, section B-B. The visible T-slots have a narrow throat
  // and a wider cavity underneath. The last 20 mm at either end are caps.
  const { width: w, depth: d, undercut, throat, slot, undercutDepth, railLength } = SMM.table
  const cut = throat + undercutDepth
  box(body, m.cast, w - 6, 86, d - 4, 0, -cut - 43, 0, 5)
  box(body, m.gunmetal, w, 22, d, 0, -cut - 11, 0, 2)
  box(body, m.rubber, railLength, 2, d - 6, 0, -cut - 1, 0)
  for (const [depth, opening, y] of [
    [throat, slot, 0],
    [undercutDepth, undercut, throat],
  ]) {
    let start = -d / 2
    for (const center of [...SLOT_CENTERS, d / 2 + opening / 2]) {
      const end = center - opening / 2
      box(
        body,
        y === 0 ? m.satin : m.steel,
        railLength,
        depth,
        end - start,
        0,
        -y - depth / 2,
        (start + end) / 2,
        y === 0 ? 1.1 : 0.4,
      )
      start = center + opening / 2
    }
  }
  const cap = (w - railLength) / 2
  for (const n of [-1, 1]) {
    const x = (n * (w - cap)) / 2
    box(body, m.steel, cap, cut, d, x, -cut / 2, 0, 1)
    for (const z of [-142, 0, 142]) {
      cylinder(body, m.gunmetal, 5, 1, x, 0, z)
      cylinder(body, m.black, 3, 1, x, 0.5, z, 3, 6)
    }
    for (const u of [37, 68, 99]) {
      cylinder(body, m.gunmetal, 8, 0.6, u, 0.1, n * 57)
      cylinder(body, m.black, 4, 0.7, u, 0.3, n * 57)
    }
    box(body, m.gunmetal, 90, 82, d + 14, n * (w / 2 + 45), -68, 0, 3)
    box(body, m.satin, 91, 9, d + 20, n * (w / 2 + 45), -25, 0, 1)
    for (const z of [-132, 0, 132]) bolt(body, n * (w / 2 + 78), -20, z, 4, 'top')
    box(body, m.gunmetal, 375, 14, d, n * 243, -113, 0, 4)
  }
  box(body, m.steel, w, 75, 8, 0, -65, d / 2, 1)
  for (let i = 0; i < 8; i++) bolt(body, i * 122 - 427, -68, d / 2 + 4, 6)
  const saddle = group(cross)
  profile(
    saddle,
    m.cast,
    [
      [-326, -132],
      [326, -132],
      [271, -263],
      [-271, -263],
    ],
    344,
    0,
    0,
    0,
    7,
  )
  box(saddle, m.dark, 657, 18, 350, 0, -125, 0, 4)
  box(saddle, m.satin, 605, 36, 24, 0, -168, 176, 1)
  for (const sign of [-1, 1]) {
    const cover = group(saddle, 0, -171, sign * 197)
    box(cover, m.steel, 528, 15, 102, 0, 0, 0, 2)
    box(cover, m.gunmetal, 524, 18, 26, 0, -14, sign * 44, 2)
    box(cover, m.satin, 528, 24, 6, 0, -6, sign * 51, 1)
    for (const x of [-234, 234]) bolt(cover, x, -8, 55)
  }
  box(saddle, m.dark, 207, 98, 154, 0, -211, 213, 14)
  tube(saddle, m.rubber, 12, [
    [301, -165, 141],
    [246, -178, 266],
    [96, -182, 236],
  ])
  const ways = tableWays(parent, cross)
  batch(saddle)
  batch(body)
  contact(slide, 178, 435, 0, 0.34, 74, 0.54, 0.18)
  contact(slide, 201, 478, 0, 0.3, 74, 0.67, 0.33)
  for (const x of VISE.mountCenters) contact(slide, 65, 85, x, 0.28, 0, 0.58, 0.45)
  const setterShadow = group(slide)
  contact(setterShadow, 87, 87, PROBE.baseX, 0.25, -PROBE.baseY, 0.78, 0.38, 2)
  const vise = clampVise(slide)
  const updateSetter = toolSetter(slide)
  const part = group(slide)
  const cadMaterial = metal(0x8d9aa1, 0.62, 0.32)
  cadMaterial.side = T.DoubleSide
  cadMaterial.flatShading = true
  const accessory = mesh(slide, cadMaterial, new T.BufferGeometry())
  accessory.visible = false
  let fitted: Stock['fixture']
  const trace = group(slide, 0, 0, -(ORIGIN.y - TABLE_CENTER.y))
  let sync = stockMesh(part, stock)
  return {
    cross,
    jaw: vise.moving,
    cover: vise.cover,
    slide,
    trace,
    part,
    splash(x: number, y: number, speed: number, radius: number) {
      sync.splash(x, y, speed, radius)
    },
    get surface() {
      return sync.surface
    },
    get spills() {
      return sync.spills
    },
    dispose() {
      sync.dispose()
    },
    update(s: Controller, hits: Impact[], dt = 1) {
      cross.position.z = s.machine.y - TABLE_CENTER.y
      slide.position.x = TABLE_CENTER.x - s.machine.x
      ways(slide.position.x, cross.position.z)
      const loaded = !s.viseOpen && (s.stock.cutting || s.gripLoad.slip)
      part.position.x = (s.stock.blank.shift ?? 0) + (loaded ? Math.min(0.25, s.gripLoad.displacement) : 0)
      part.position.y = loaded ? Math.min(0.1, s.gripLoad.lift) : 0
      part.position.z = -(s.stock.origin.y - TABLE_CENTER.y)
      if (fitted !== s.stock.fixture) {
        fitted = s.stock.fixture
        accessory.geometry.dispose()
        accessory.geometry = new T.BufferGeometry()
        accessory.visible = !!fitted
        if (fitted) {
          accessory.geometry.setAttribute('position', new T.BufferAttribute(fitted.cad.positions, 3))
          accessory.geometry.setIndex(new T.BufferAttribute(fitted.cad.indices, 1))
          accessory.position.set(fitted.x, 0, -fitted.y)
          accessory.rotation.set(-Math.PI / 2, (fitted.angle * Math.PI) / 180, 0, 'YXZ')
        }
      }
      const inMotion = vise.update(s, dt)
      updateSetter(s)
      setterShadow.position.set(s.stock.twin.setterX - PROBE.x, 0, PROBE.y - s.stock.twin.setterY)
      if (s.stock !== sync.stock) {
        sync.dispose()
        sync = stockMesh(part, s.stock)
      }
      sync.update()
      return sync.coolant(s, hits) || inMotion
    },
  }
}

export function interior(parent: T.Group) {
  const base = group(parent)
  const fallbackPan = group(parent)
  box(fallbackPan, m.cast, 1700, 93, 888, -96, 478, 49, 11)
  box(base, m.gunmetal, 649, 119, 810, 0, 514, 0, 14)
  for (const sign of [-1, 1]) {
    box(base, m.steel, 42, 25, 780, sign * 221, 582, 10, 2)
    // The left splash panel ends beneath the SMTC shroud.
    const panelHeight = sign > 0 ? 1193 : 785
    box(
      base,
      m.wall,
      sign > 0 ? 484 : 700,
      panelHeight,
      30,
      sign > 0 ? 549 : -655,
      587.5 + panelHeight / 2,
      -424,
      6,
    )
    const slope = box(fallbackPan, m.steel, sign > 0 ? 381 : 620, 25, 890, sign > 0 ? 597 : -692, 576, 45, 2)
    slope.rotation.z = sign * 0.22
    for (let j = 0; j < 7; j++) {
      const rib = box(fallbackPan, m.gunmetal, 6, 5, 722, 0, 0, 0, 1)
      rib.rotation.copy(slope.rotation)
      rib.position
        .set(sign * (j - 3) * 34, 13, 0)
        .applyQuaternion(slope.quaternion)
        .add(slope.position)
    }
    box(base, m.dark, 70, 1290, 83, sign * 341, 1131, -437, 3)
    box(base, m.chrome, 22, 1286, 6, sign * 317, 1130, -393, 2)
    for (let i = 0; i < 16; i++) bolt(base, sign * 336, 572 + i * 78, -394, 5)
  }
  // Clear the full moving stack in front of the actual column. Narrow
  // side returns close the gap between the way cover and cabinet.
  for (const n of [-1, 1]) {
    box(base, m.dark, 134, 1114, 12, n * 237, 1218, -420, 2)
    box(base, m.satin, 9, 1089, 5, n * 193, 1205.5, -406, 1)
  }
  box(base, m.dark, 338, 115, 12, 0, 718.5, -420, 2)
  decal(base, specLabel(), 79, 132, 668, 1315, -407)
  box(base, m.wall, 112, 150, 106, 689, 1630, -337, 6)
  const lens = new T.MeshBasicMaterial()
  for (const sign of [-1, 1]) {
    const y = sign > 0 ? 1504 : 1335
    box(base, m.gunmetal, 345, 44, 49, sign * 572, y, -403, 6)
    box(base, lens, 324, 35, 23, sign * 572, y - 4, -376, 7)
  }

  batch(base)
  batch(fallbackPan)
  const length = channel.right - channel.left
  const auger = group(parent, (channel.left + channel.right) / 2, channel.axis, channel.z)
  cylinder(auger, m.gunmetal, 19, length).rotation.z = Math.PI / 2
  // Continuous steel screw flight. The open valleys reveal conveyed chips.
  const vertices = [],
    indices = []
  const divisions = Math.ceil((length / channel.pitch) * 36)
  for (let i = 0; i <= divisions; i++) {
    const x = length * (i / divisions - 0.5)
    const a = (x * 2 * Math.PI) / channel.pitch
    for (const radius of [19, channel.radius]) vertices.push(x, radius * Math.cos(a), radius * Math.sin(a))
    const k = 2 * i
    if (i) indices.push(k - 2, k - 1, k, k - 1, k + 1, k)
  }
  const flight = new T.BufferGeometry()
    .setAttribute('position', new T.Float32BufferAttribute(vertices, 3))
    .setIndex(indices)
  flight.computeVertexNormals()
  const steel = m.steel.clone()
  steel.side = T.DoubleSide
  mesh(auger, steel, flight)
  return { auger, lens, base, fallbackPan }
}
