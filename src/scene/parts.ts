import * as T from 'three'
import { surface } from './surfaces'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

export const metal = (color: number, metalness = 0.42, roughness = 0.38) =>
  new T.MeshStandardMaterial({ color, metalness, roughness })
// Deterministic directional polishing lines and isotropic cast stipple.
function finish(color: number, metalness: number, roughness: number, brushed = true) {
  const mat = metal(color, metalness, roughness)
  let seed = 491
  const rand = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
  const data = new Uint8Array(256 * 256 * 4)
  for (let row = 0; row < 256; row++) {
    const line = rand()
    for (let x = 0; x < 256; x++) {
      const v = brushed ? 0.78 * line + 0.22 * rand() : rand()
      data.fill(155 + 100 * v, (row * 256 + x) * 4, (row * 256 + x + 1) * 4)
    }
  }
  const tex = new T.DataTexture(data, 256, 256)
  tex.wrapS = tex.wrapT = T.RepeatWrapping
  tex.generateMipmaps = true
  tex.magFilter = T.LinearFilter
  tex.minFilter = T.LinearMipmapLinearFilter
  tex.needsUpdate = true
  mat.roughnessMap = tex
  mat.roughness *= 1.22
  if (!brushed && metalness < 0.3) {
    const coated = new T.MeshPhysicalMaterial({
      color,
      metalness,
      roughness: mat.roughness,
      roughnessMap: tex,
      clearcoat: 0.42,
      clearcoatRoughness: 0.21,
    })
    mat.dispose()
    return coated
  }
  return mat
}
export const m = {
  enamel: surface(finish(0xe9ebeb, 0.12, 0.34, false), 'enamel'),
  ivory: metal(0xf8f9f8, 0.11, 0.42),
  wall: surface(metal(0xcbd2d6, 0.22, 0.5), 'cast'),
  dark: surface(metal(0x42464a, 0.36, 0.36), 'cast'),
  carbon: surface(metal(0x34373a, 0.28, 0.4), 'cast'),
  base: metal(0x4f5357, 0.34, 0.4),
  rubber: surface(metal(0x171c20, 0.01, 0.78), 'rubber'),
  black: metal(0x090c10, 0.05, 0.58),
  red: metal(0xc20b22, 0.22, 0.3),
  blue: metal(0x114695, 0.29, 0.38),
  orange: metal(0xff660c, 0.16, 0.39),
  brass: metal(0xcc9854, 0.8, 0.22),
  steel: surface(finish(0xa8afb4, 0.82, 0.25), 'brushed'),
  chrome: metal(0xefefee, 0.95, 0.17),
  satin: surface(finish(0xc6c9cd, 0.76, 0.34), 'brushed'),
  gunmetal: finish(0x6c737c, 0.82, 0.29),
  cast: surface(finish(0x454d55, 0.57, 0.56, false), 'cast'),
  vise: surface(
    new T.MeshPhysicalMaterial({
      color: 0x284a6a,
      metalness: 0.37,
      roughness: 0.38,
      clearcoat: 0.25,
      clearcoatRoughness: 0.28,
    }),
    'cast',
  ),
  glass: new T.MeshPhysicalMaterial({
    clearcoat: 0.85,
    clearcoatRoughness: 0.06,
    ior: 1.51,
    color: 0x7ba1ab,
    transparent: true,
    opacity: 0.135,
    specularIntensity: 1.18,
    envMapIntensity: 1.45,
    roughness: 0.11,
    metalness: 0.02,
    depthWrite: false,
    side: T.DoubleSide,
  }),
}
// Both window faces share the existing 4.5/5 mm glass geometry.
// Vary reflection at grazing incidence without a second refraction pass.
m.glass.onBeforeCompile = (shader) => {
  shader.fragmentShader = shader.fragmentShader.replace(
    '#include <opaque_fragment>',
    `
  float glassCos=abs(dot(normal,normalize(vViewPosition)));
  float angle=1.-clamp(glassCos,0.,1.);
  float fresnel=.041+.959*pow(angle,5.);
  // Approximate a longer path through tinted glazing at grazing angles.
  outgoingLight*=exp(-vec3(.105,.036,.019)*angle);
  // Broad reflection of the overhead strips fades at normal incidence.
  vec3 reflected=reflect(-normalize(vViewPosition),normal);
  float strip=1.-smoothstep(.016,.044,abs(abs(reflected.y)-.48));
  outgoingLight+=vec3(.74,.86,1.)*strip*(.032+.21*fresnel);
  diffuseColor.a+=.43*fresnel;
  #include <opaque_fragment>
 `,
  )
}
export function group(parent: T.Object3D, x = 0, y = 0, z = 0) {
  const g = new T.Group()
  parent.add(g)
  g.position.set(x, y, z)
  return g
}
export function mesh(
  parent: T.Object3D,
  material: T.Material,
  geometry: T.BufferGeometry,
  x = 0,
  y = 0,
  z = 0,
) {
  const object = new T.Mesh(geometry, material)
  object.position.set(x, y, z)
  object.castShadow = object.receiveShadow = !material.transparent
  parent.add(object)
  return object
}
export function box(
  parent: T.Object3D,
  material: T.Material,
  w: number,
  h: number,
  d: number,
  x = 0,
  y = 0,
  z = 0,
  bevel = 0,
) {
  const geo = bevel ? new RoundedBoxGeometry(w, h, d, 1, bevel) : new T.BoxGeometry(w, h, d)
  return mesh(parent, material, geo, x, y, z)
}
export function cylinder(
  parent: T.Object3D,
  material: T.Material,
  r: number,
  h: number,
  x = 0,
  y = 0,
  z = 0,
  bottom = r,
  n = 32,
) {
  return mesh(parent, material, new T.CylinderGeometry(r, bottom, h, n), x, y, z)
}
export function ring(parent: T.Object3D, material: T.Material, r: number, tube: number, x = 0, y = 0, z = 0) {
  return mesh(parent, material, new T.TorusGeometry(r, tube, 8, 48), x, y, z)
}
export type XYZ = [number, number, number]
export function tube(parent: T.Object3D, material: T.Material, r: number, coords: XYZ[], segments = 32) {
  const curve = new T.CatmullRomCurve3(coords.map((p) => new T.Vector3(...p)))
  return mesh(parent, material, new T.TubeGeometry(curve, segments, r, 12, false))
}
export function bolt(
  parent: T.Object3D,
  x: number,
  y: number,
  z: number,
  r = 5,
  face: 'front' | 'top' | 'right' = 'front',
) {
  const g = group(parent, x, y, z)
  g.rotation.x = face === 'front' ? Math.PI / 2 : 0
  g.rotation.z = face === 'right' ? -Math.PI / 2 : 0
  cylinder(g, m.gunmetal, r * 1.15, r * 0.14, 0, r * 0.07, 0, r * 1.15, 12)
  cylinder(g, m.satin, r * 0.84, r * 0.35, 0, r * 0.315, 0, r, 12)
  cylinder(g, m.rubber, r * 0.52, r * 0.05, 0, r * 0.515, 0, r * 0.52, 6)
}
// Extrusions through an X/Y silhouette, centered along Z.
export function profile(
  parent: T.Object3D,
  material: T.Material,
  points: [number, number][],
  depth: number,
  x = 0,
  y = 0,
  z = 0,
  bevel = 0,
) {
  const shape = new T.Shape(points.map((v) => new T.Vector2(...v)))
  shape.closePath()
  const geometry = new T.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: !!bevel,
    bevelSize: bevel,
    bevelSegments: 1,
    bevelThickness: bevel,
  })
  return mesh(parent, material, geometry, x, y, z - depth / 2)
}
export function canvasMap(w: number, h: number, paint: (c: CanvasRenderingContext2D) => void) {
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  paint(canvas.getContext('2d')!)
  const map = new T.CanvasTexture(canvas)
  map.colorSpace = T.SRGBColorSpace
  map.anisotropy = 4
  return map
}
export function decal(
  parent: T.Object3D,
  map: T.Texture,
  w: number,
  h: number,
  x: number,
  y: number,
  z: number,
  lit = true,
) {
  const mat = lit
    ? new T.MeshStandardMaterial({
        map,
        transparent: true,
        roughness: 0.54,
        metalness: 0.04,
        depthWrite: false,
      })
    : new T.MeshBasicMaterial({ map, transparent: true, depthWrite: false })
  return mesh(parent, mat, new T.PlaneGeometry(w, h), x, y, z)
}
export function contact(
  parent: T.Object3D,
  w: number,
  d: number,
  x: number,
  y: number,
  z: number,
  opacity = 0.48,
  falloff = 0.38,
  power = 5,
) {
  const map = canvasMap(128, 128, (c) => {
    const data = c.createImageData(128, 128)
    for (let j = 0; j < 128; j++)
      for (let i = 0; i < 128; i++) {
        const dist = (Math.abs((i - 63.5) / 64) ** power + Math.abs((j - 63.5) / 64) ** power) ** (1 / power)
        const r = T.MathUtils.clamp((1 - dist) / falloff, 0, 1)
        data.data[(j * 128 + i) * 4 + 3] = 255 * opacity * r * r * (3 - 2 * r)
      }
    c.putImageData(data, 0, 0)
  })
  const shadow = decal(parent, map, w, d, x, y, z, false)
  shadow.rotation.x = -Math.PI / 2
  shadow.renderOrder = -2
  return shadow
}
// Batch each stationary assembly once, keeping moving mechanisms as separate groups.
export function batch(root: T.Group) {
  const bins = new Map<T.Material, T.BufferGeometry[]>()
  root.updateWorldMatrix(true, true)
  const inv = new T.Matrix4().copy(root.matrixWorld).invert()
  root.traverse((child) => {
    if (!(child instanceof T.Mesh)) return
    const geo: T.BufferGeometry = child.geometry.index ? child.geometry.toNonIndexed() : child.geometry
    geo.applyMatrix4(new T.Matrix4().multiplyMatrices(inv, child.matrixWorld))
    if (!bins.has(child.material)) bins.set(child.material, [])
    bins.get(child.material)!.push(geo)
    if (child.geometry !== geo) child.geometry.dispose()
  })
  root.clear()
  for (const [material, geos] of bins) {
    const merged = geos.length === 1 ? geos[0] : mergeGeometries(geos)
    mesh(root, material, merged)
    if (geos.length > 1) geos.forEach((g) => g.dispose())
  }
}
