// STEP coordinates use signed deltas per axis, and indices use signed
// deltas per corner. Decode straight to GPU arrays without JS number lists.
export type MachineBody = {
  path: string
  rgb: number[]
  bounds: number[]
  p: string
  i: string
  vertices: number
  triangles: number
  quantum: number
  originalTriangles: number
}

function bytes(s: string) {
  const native = (Uint8Array as typeof Uint8Array & { fromBase64?: (text: string) => Uint8Array }).fromBase64
  if (native) return native.call(Uint8Array, s)
  const b = atob(s),
    out = new Uint8Array(b.length)
  for (let i = 0; i < b.length; i++) out[i] = b.charCodeAt(i)
  return out
}

function unpack(
  encoded: string,
  result: Float32Array | Uint16Array | Uint32Array,
  step: number,
  scale: number,
  limit?: number,
) {
  const input = bytes(encoded),
    prior = [0, 0, 0]
  let cursor = 0
  for (let i = 0; i < result.length; i++) {
    let value = 0,
      shift = 0,
      b
    do {
      if (cursor >= input.length || shift > 28) throw new Error('Invalid STEP mesh stream.')
      b = input[cursor++]
      value |= (b & 127) << shift
      shift += 7
    } while (b & 128)
    const k = i % step
    prior[k] += (value >>> 1) ^ -(value & 1)
    if (limit !== undefined && (prior[k] < 0 || prior[k] >= limit))
      throw new Error('Invalid STEP vertex index.')
    result[i] = prior[k] * scale
  }
  if (cursor !== input.length) throw new Error('Unexpected STEP mesh data.')
}

export function decodeMesh(b: MachineBody) {
  const positions = new Float32Array(3 * b.vertices)
  const indices = b.vertices < 65535 ? new Uint16Array(b.triangles * 3) : new Uint32Array(b.triangles * 3)
  unpack(b.p, positions, 3, b.quantum)
  unpack(b.i, indices, 1, 1, b.vertices)
  return { positions, indices }
}
