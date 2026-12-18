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
  const film = new T.BufferAttribute(new Float32Array(cols * rows), 1)
  const wet = new Set<number>()
  let last = 0
  function coolant(s: Controller) {
    const now = performance.now(),
      dt = Math.min(0.25, (now - last) / 1000)
    last = now
    if (!wet.size && !s.modal.coolant) return false
    for (const i of wet) {
      const amount = film.getX(i) - dt * (stock.heights[i] < -0.1 ? 0.035 : 0.11)
      film.setX(i, Math.max(0, amount))
      if (amount <= 0) wet.delete(i)
    }
    if (s.modal.coolant) {
      const p = s.physical
      const cx = Math.round((p.x + halfX) / pitchX),
        cy = Math.round((p.y + halfY) / pitchY)
      for (let y = Math.max(0, cy - 54); y <= Math.min(rows - 1, cy + 54); y++)
        for (let x = Math.max(0, cx - 75); x <= Math.min(cols - 1, cx + 75); x++) {
          const i = y * cols + x
          const reach = 1 - ((x - cx) / 75) ** 2 - ((y - cy) / 54) ** 2
          if (reach <= 0 || stock.heights[i] <= -stock.height) continue
          wet.add(i)
          film.setX(i, Math.min(1, film.getX(i) + dt * reach * 5))
        }
    }
    film.needsUpdate = true
    return wet.size > 0
  }
  metalTop.onBeforeCompile = (shader) => {
    shader.vertexShader =
      'attribute float groove; attribute float film; varying float damp; varying float track;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\ntrack=groove;damp=film;',
      )
    shader.fragmentShader =
      'varying float damp; varying float track;\n' +
      shader.fragmentShader.replace(
        '#include <roughnessmap_fragment>',
        '#include <roughnessmap_fragment>\nroughnessFactor=clamp(roughnessFactor+track*.18-damp*.27,.085,.85); diffuseColor.rgb*=mix(vec3(1.),vec3(.64,.84,.92),damp);',
      )
  }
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
  const sides = mesh(parent, side, edges, 0, stock.top, 0)
  const blankMaterial = metalTop.clone()
  blankMaterial.vertexColors = false
  const blank = mesh(parent, blankMaterial, new T.PlaneGeometry(size.width, size.depth), 0, stock.top)
  blank.rotation.x = -Math.PI / 2
  const volume = mesh(parent, side.clone(), new T.BufferGeometry(), 0, stock.top, 0)
  volume.material.side = T.DoubleSide
  volume.visible = false
  // A flipped part can have a large, unchanged pocket underneath. Update
  // only the layer tiles touched by the cut and their adjoining walls.
  const pieces = new Map<number, T.Mesh>()
  const stride = 80
  let revision = -1
  function update() {
    if (stock.revision === revision) return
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
    if (wasLayered) stock.dirty = { left: 0, right: cols - 1, bottom: 0, top: rows - 1 }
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
    // Approximate local occlusion from nearby walls. Revisit the border too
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
          for (const step of [2, 5, 10]) {
            const invX = 1 / (step * pitchX)
            const invY = 1 / (step * pitchY)
            if (col >= step) wall += T.MathUtils.clamp((h[i - step] - z) * invX, 0, 1)
            if (col < cols - step) wall += T.MathUtils.clamp((h[i + step] - z) * invX, 0, 1)
            if (row >= step) wall += T.MathUtils.clamp((h[i - step * cols] - z) * invY, 0, 1)
            if (row < rows - step) wall += T.MathUtils.clamp((h[i + step * cols] - z) * invY, 0, 1)
          }
          const f =
            (0.68 + stock.marks[i] * 0.00125 + 0.008 * Math.sin(1.9 * row + 0.15 * col)) * (1 - 0.073 * wall)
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
  return {
    stock,
    update,
    coolant,
    dispose() {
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
function clampVise(parent: T.Group) {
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
      positions[j + 1] = y
      positions[j + 2] = i === 8 ? -x - 123 : -x + VISE.cadMountX
    }
    geometry.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
    geometry.setIndex(part.indices)
    geometry.computeVertexNormals()
    mesh(
      i === 8 ? cover : movingParts.has(i) ? moving : parent,
      i === 13 || i === 5 || i === 6 ? m.vise : i === 7 || i === 9 ? m.gunmetal : m.steel,
      geometry,
    )
  })
  const hardware = group(parent)
  // STEP base hole axes are CAD X=-145, Z=±97.5. Rotate and
  // translate those actual axes onto the middle T-slot.
  for (const x of VISE.mountCenters) {
    box(hardware, m.gunmetal, 26, 9, 15.8, x, -21.5, 0, 0.5)
    const top = VISE.washerSeat + VISE.washerThickness
    cylinder(hardware, m.steel, 6, 50, x, top - 25, 0, 6, 32)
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
    cylinder(hardware, m.steel, 9, 12, x, top + 6, 0, 9, 40)
    cylinder(hardware, m.black, 5, 0.25, x, top + 12.125, 0, 5, 6)
  }
  for (const x of [-66.5, 66.5]) {
    box(hardware, m.steel, 25, 9.9, 15.8, x, -4.95, 0, 0.3)
  }
  const parallels = group(parent)
  for (const sign of [-1, 1]) box(parallels, m.steel, 140, 39, 10, 0, 92.5, sign * 42, 0.3)
  const liners = [-1, 1].map(() => box(parent, m.satin, 152, 44.5, 1, 0, 95.25, 0))
  batch(hardware)
  return (s: Controller) => {
    const liner = s.stock.blank.liner ?? 0,
      h = s.stock.blank.parallel ?? 39
    const gap = s.viseOpen ? s.jawGap : 0,
      inset = s.stock.blank.inset ?? 8
    liners.forEach((item, i) => {
      item.visible = liner > 0
      item.scale.z = liner || 1
      item.position.z = -VISE.fixedY + liner / 2 + i * (liner + s.stock.blank.depth + gap)
    })
    parallels.children.forEach((p) => {
      p.scale.y = h / 39
      p.position.y = 73 + h / 2
    })
    const opening = s.stock.blank.depth + 2 * liner + gap
    moving.position.z = opening - 225
    cover.scale.z = opening / 315
    parallels.position.z = -(VISE.fixedY - s.stock.halfY - liner)
    parallels.children[0].position.z = inset - s.stock.halfY
    parallels.children[1].position.z = s.stock.halfY - inset
  }
}
function toolSetter(parent: T.Group) {
  const g = group(parent, PROBE.baseX, 0, -PROBE.baseY)
  g.rotation.y = PROBE.rotation
  // Renishaw OTS installation guide 2.5, half-AA version.
  const stem = PROBE.x - PROBE.baseX
  box(g, m.gunmetal, 15.8, 9, 26, 0, -21.5, 0, 0.5)
  cylinder(g, m.steel, 6, 24, 0, -12, 0)
  cylinder(g, m.satin, PROBE.baseRadius, 7, 0, 3.5, 0, PROBE.baseRadius, 64)
  cylinder(g, m.gunmetal, 28, 1, 0, 7.5, 0, 28, 64)
  cylinder(g, m.satin, 29, 7, 0, 11.5, 0, 29, 64)
  cylinder(g, m.steel, 21, 14, 0, 22, 0, 21, 48)
  for (const sign of [-1, 1]) {
    bolt(g, 0, 15, sign * 25, 3.4, 'top')
    const side = group(g, sign * 21, 22, 0)
    side.rotation.z = (-sign * Math.PI) / 2
    bolt(side, 0, 0, 0, 3.5, 'top')
  }
  cylinder(g, m.rubber, 19, 2, 0, 30, 0, 19, 48)
  box(g, m.satin, 51, 57, 31, 0, 59.5, 0, 5)
  const axial = (mat: T.Material, r: number, start: number, end: number, rEnd = r, y = 59.25) => {
    cylinder(g, mat, rEnd, end - start, 0, y, (start + end) / 2, r, 64).rotation.x = Math.PI / 2
  }
  axial(m.satin, 27, 15.5, 33, 21)
  axial(m.dark, 19, 33, 34)
  axial(m.steel, 19, 34, 49)
  axial(m.rubber, 19, 49, 51)
  axial(m.gunmetal, 20, 51, 66)
  axial(m.satin, 20, 66, 67.8, 18)
  for (let i = 0; i < 48; i++) {
    const a = (i * Math.PI) / 24
    box(g, m.steel, 0.55, 0.45, 14, 20 * Math.sin(a), 59.25 + 20 * Math.cos(a), 58.5).rotation.z = -a
  }
  // Optical window and status indicators.
  cylinder(g, m.steel, 15, 2, 0, 89, 0, 15, 48)
  cylinder(g, m.black, 15, 10, 0, 95, 0, 15, 48)
  cylinder(g, m.satin, 15, 2.5, 0, 101.25, 0, 14, 48)
  const led = metal(0x171b1d, 0.1, 0.25)
  for (let i = 0; i < 3; i++) {
    const a = (i * Math.PI * 2) / 3 + Math.PI / 2
    cylinder(g, led, 2.6, 0.6, 15 * Math.sin(a), 95, 15 * Math.cos(a)).rotation.set(Math.PI / 2, a, 0, 'YXZ')
  }
  axial(m.steel, 14, -22, -15.5)
  axial(m.rubber, 12, -27, -22)
  axial(m.satin, 6, -32, -27, 7)
  batch(g)
  const moving = group(g)
  cylinder(moving, m.steel, 4, 6, 0, 59.25, -35).rotation.x = Math.PI / 2
  box(moving, m.satin, 12, 14, -38 - stem + 6, 0, 62, (stem - 6 - 38) / 2, 2)
  bolt(moving, 6, 62, stem, 3, 'right')
  batch(moving)
  const post = cylinder(moving, m.steel, 2.5, 16, 0, 77, stem)
  const disc = cylinder(moving, m.satin, PROBE.radius, 8, 0, PROBE.height - 4, stem, PROBE.radius, 48)
  let previous = 0,
    since = 0
  return (s: Controller) => {
    const t = s.stock.twin
    g.position.x = t.setterX - stem
    g.position.z = -t.setterY
    post.scale.y = (t.setterZ - 77) / 16
    post.position.y = (t.setterZ + 61) / 2
    disc.position.y = t.setterZ - 4
    moving.position.y = -s.stylusTravel
    const color = s.probing && !s.workCycle ? (s.probeTriggered ? 0xff1604 : 0x00ff48) : 0
    const now = performance.now()
    if (previous !== color) {
      previous = color
      since = now
    }
    led.emissive.setHex((now - since) % 800 < 400 ? color : 0)
    led.emissiveIntensity = 2
  }
}
export function table(parent: T.Group, stock: Stock) {
  const cross = group(parent, 0, SMM.tableHeight, 0)
  const slide = group(cross)
  const body = group(slide)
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
  const leaves = [-1, 1].flatMap((sign) =>
    Array.from({ length: 6 }, (_, i) => {
      const leaf = group(parent, 0, SMM.tableHeight - 198 - i * 5)
      box(leaf, m.steel, 510 - i * 6, 3, 72, 0, 0, 0, 1)
      box(leaf, m.rubber, 508 - i * 6, 2, 4, 0, -2.5, sign * 34)
      return () => {
        leaf.position.z = T.MathUtils.lerp(cross.position.z + sign * 229, sign * 363, i / 5)
      }
    }),
  )
  batch(saddle)
  batch(body)
  contact(slide, 191, 490, 0, 0.25, 74, 0.67, 0.32)
  for (const x of VISE.mountCenters) contact(slide, 65, 85, x, 0.28, 0, 0.58, 0.45)
  const setterShadow = group(slide)
  contact(setterShadow, 82, 82, PROBE.baseX, 0.25, -PROBE.baseY, 0.72, 0.34)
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
    slide,
    trace,
    part,
    get surface() {
      return sync.surface
    },
    update(s: Controller) {
      cross.position.z = s.machine.y - TABLE_CENTER.y
      for (const update of leaves) update()
      slide.position.x = TABLE_CENTER.x - s.machine.x
      part.position.x = s.stock.blank.shift ?? 0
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
      vise(s)
      updateSetter(s)
      setterShadow.position.set(s.stock.twin.setterX - PROBE.x, 0, PROBE.y - s.stock.twin.setterY)
      if (s.stock !== sync.stock) {
        sync.dispose()
        sync = stockMesh(part, s.stock)
      }
      sync.update()
      return sync.coolant(s)
    },
  }
}

export function interior(parent: T.Group) {
  const base = group(parent)
  box(base, m.cast, 1700, 93, 888, -96, 478, 49, 11)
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
    const slope = box(base, m.steel, sign > 0 ? 381 : 620, 25, 890, sign > 0 ? 597 : -692, 576, 45, 2)
    slope.rotation.z = sign * 0.22
    box(base, m.dark, 70, 1290, 83, sign * 341, 1131, -437, 3)
    box(base, m.chrome, 22, 1286, 6, sign * 317, 1130, -393, 2)
    for (let i = 0; i < 16; i++) bolt(base, sign * 336, 572 + i * 78, -394, 5)
  }
  box(base, m.dark, 596, 1586, 68, 0, 1331, -436, 3)
  for (let i = 0; i < 22; i++) {
    const y = 596 + 67 * i
    box(base, m.gunmetal, 598, 70, 36, 0, y, -401 + i * 0.7, 2)
    box(base, m.steel, 601, 63, 20, 0, y + 2, -387 + i * 0.7, 1)
    box(base, m.satin, 600, 5, 18, 0, y + 31, -380 + i * 0.7, 1)
  }
  decal(base, specLabel(), 79, 132, 668, 1315, -407)
  box(base, m.wall, 112, 150, 106, 689, 1630, -337, 6)
  const lens = new T.MeshBasicMaterial()
  for (const sign of [-1, 1]) {
    const y = sign > 0 ? 1504 : 1335
    box(base, m.gunmetal, 345, 44, 49, sign * 572, y, -403, 6)
    box(base, lens, 324, 35, 23, sign * 572, y - 4, -376, 7)
  }
  batch(base)
  const auger = group(parent, -135, 452, 455)
  cylinder(auger, m.gunmetal, 30, 1700).rotation.z = Math.PI / 2
  const helix = new T.CatmullRomCurve3(
    Array.from(
      { length: 340 },
      (_, i) => new T.Vector3(i * 5 - 850, Math.cos(i * 0.32) * 44, Math.sin(i * 0.32) * 44),
    ),
  )
  mesh(auger, m.steel, new T.TubeGeometry(helix, 520, 8, 7))
  return { auger, lens }
}
