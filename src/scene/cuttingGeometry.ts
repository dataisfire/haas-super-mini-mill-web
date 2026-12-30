import { BufferGeometry, Float32BufferAttribute, TorusGeometry } from 'three'

// Eugene's updated cutter tip follows the first ring of flute vertices.
// Duplicate the rim here to keep the end face normal separate from the helix.
export function fluteCap(points: number[], count: number) {
  const coords = [0, points[1], 0, ...points.slice(0, count * 3)]
  const indices: number[] = []
  for (let i = 0; i < count; i++) indices.push(0, i + 1, ((i + 1) % count) + 1)
  const face = new BufferGeometry()
  face.setAttribute('position', new Float32BufferAttribute(coords, 3))
  face.setIndex(indices)
  face.computeVertexNormals()
  return face
}

// Keep the reference curl's 64 triangles per instance. Taper the strip
// toward the free end and ease the curl open as it leaves the flute.
export function chipCurl(material: import('../cnc/machine').Blank['material'] = 'aluminum') {
  const arc = Math.PI * 1.44
  const shape = new TorusGeometry(0.84, 0.22, 4, 8, arc)
  const p = shape.attributes.position,
    uv = shape.attributes.uv
  for (let i = 0; i < p.count; i++) {
    const u = uv.getX(i),
      a = u * arc
    const r = 0.61 + 0.34 * u + 0.18 * (1 - 0.38 * u) * Math.cos(uv.getY(i) * Math.PI * 2)
    const cross = uv.getY(i) * 2 * Math.PI
    const taper = 0.48 + 0.52 * Math.sin(Math.PI * u) ** 0.55
    if (material === 'brass')
      p.setXYZ(
        i,
        (u - 0.5) * 1.12,
        0.28 * taper * Math.cos(cross),
        0.13 * taper * Math.sin(cross) + 0.15 * u * u,
      )
    else if (material === 'stainless')
      p.setXYZ(
        i,
        (u - 0.5) * 4.6,
        0.49 * Math.sin(2.1 * a) + 0.18 * taper * Math.cos(cross),
        0.25 + 0.2 * Math.cos(2.1 * a) + 0.09 * Math.sin(cross),
      )
    else if (material === 'steel')
      p.setXYZ(
        i,
        0.82 * r * Math.cos(a * 1.22),
        0.82 * r * Math.sin(a * 1.22),
        p.getZ(i) * taper * 0.64 + 0.6 * u,
      )
    else p.setXYZ(i, r * Math.cos(a), r * Math.sin(a), p.getZ(i) * taper * 0.65 + 0.47 * u * u)
  }
  shape.computeVertexNormals()
  return shape
}

// Advance on elapsed display time, with a limit for background-tab wakes.
export const effectStep = (seconds: number) => Math.max(0, Math.min(seconds, 0.15))

// The Rev 2 pan (solid 25) bottoms out at Y300 between Z445 and Z483.
// The discharge opening (31) is at the negative-X end. Flight dimensions
// and delivery rate are illustrative, with one pitch of travel per turn.
export const channel = {
  left: -875,
  right: 660,
  z: 468.65,
  floor: 300,
  halfWidth: 52,
  // Center the rotation on the outlet flange (solid 181).
  axis: 360.435,
  radius: 50,
  pitch: 98,
  speed: 26,
}
