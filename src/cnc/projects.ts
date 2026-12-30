import { snapshot } from './jobs'
import type { Pendant } from '../panel/pendant'
type Job = ReturnType<typeof snapshot>
const types = { Float32Array, Uint32Array, Uint16Array, Uint8Array, Int8Array, Float64Array }
export function encodeProject(s: Pendant) {
  return JSON.stringify({ format: 'smm/2', job: snapshot(s) }, (_, v) => {
    if (v instanceof Map) return { $type: 'Map', data: [...v] }
    if (ArrayBuffer.isView(v)) {
      const bytes = new Uint8Array(v.buffer, v.byteOffset, v.byteLength)
      let raw = ''
      for (let i = 0; i < bytes.length; i += 8192) raw += String.fromCharCode(...bytes.subarray(i, i + 8192))
      return { $type: v.constructor.name, data: btoa(raw) }
    }
    return v
  })
}
export function decodeProject(text: string): Job {
  if (text.length > 64000000) throw Error('Project exceeds 64 MB.')
  const doc = JSON.parse(text, (_, v) => {
    if (!v?.$type) return v
    if (v.$type === 'Map' && Array.isArray(v.data)) return new Map(v.data)
    if (!Object.hasOwn(types, v.$type) || typeof v.data !== 'string') throw Error('Invalid project array.')
    const bytes = Uint8Array.from(atob(v.data), (c) => c.charCodeAt(0))
    const result = new types[v.$type as keyof typeof types](bytes.buffer)
    if (!result.every(Number.isFinite)) throw Error('Invalid geometry.')
    return result
  })
  const j: Job = doc.job
  const invalid = () => {
    throw Error('Incompatible or damaged simulator project.')
  }
  if (
    doc.format !== 'smm/2' ||
    !j ||
    !(j.heights instanceof Float32Array) ||
    !(j.marks instanceof Int8Array) ||
    j.heights.length !== j.marks.length ||
    !(j.walls instanceof Map) ||
    !(j.layers instanceof Map) ||
    !Array.isArray(j.library) ||
    !j.library.every((p) => typeof p.text === 'string' && typeof p.name === 'string') ||
    !Array.isArray(j.threads) ||
    j.threads.length > 256 ||
    j.threads.some(
      (t) =>
        ![t.x, t.y, t.r, t.pitch, t.start, t.end].every(Number.isFinite) ||
        Math.abs(t.pitch) < 0.001 ||
        t.start <= t.end,
    ) ||
    !Array.isArray(j.condition?.nozzle) ||
    j.condition.nozzle.length !== 5 ||
    !j.condition.nozzle.every((n) => Number.isFinite(n) && Math.abs(n) <= 15) ||
    (j.condition.scuff !== undefined &&
      (!Number.isFinite(j.condition.scuff) || j.condition.scuff < 0 || j.condition.scuff > 1)) ||
    ![j.condition.rise, j.condition.soil, j.condition.battery].every(Number.isFinite) ||
    !Array.isArray(j.operations) ||
    !j.operations.every((v) => typeof v === 'string') ||
    (j.water !== undefined && (!(j.water instanceof Float32Array) || j.water.length > 224 * 160)) ||
    !Array.isArray(j.pockets) ||
    j.pockets.some((n) => !Number.isInteger(n) || n < 0 || n > 31) ||
    j.pockets.length !== 30 ||
    !Array.isArray(j.rack) ||
    j.rack.length !== 31 ||
    !Number.isInteger(j.tool) ||
    j.tool < 0 ||
    j.tool > 31 ||
    !j.settings ||
    !j.utilities ||
    !Array.isArray(j.offsets?.tools) ||
    j.heights.some((h) => h > 0.001 || h < -j.blank.height - 0.001)
  )
    invalid()
  for (const map of [j.layers, j.walls])
    for (const [k, v] of map) {
      if (
        !Number.isInteger(k) ||
        k < 0 ||
        k >= j.heights.length ||
        !Array.isArray(v) ||
        v.length % 2 ||
        v.some(
          (n, i) => !Number.isFinite(n) || n > 0.001 || n < -j.blank.height - 0.001 || (i && n < v[i - 1]),
        )
      )
        invalid()
    }
  for (const data of Object.values(j.chips ?? {}))
    if (!Array.isArray(data) || data.length % 7 || !data.every(Number.isFinite)) invalid()
  const cad = j.fixture?.cad
  if (
    j.fixture &&
    (!cad ||
      !(cad.positions instanceof Float32Array) ||
      !(cad.indices instanceof Uint32Array) ||
      cad.indices.length % 3 ||
      cad.indices.some((i) => i >= cad.positions.length / 3))
  )
    invalid()
  return j
}
export async function projectNames() {
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const q = indexedDB.open('smm-workspace', 1)
    q.onupgradeneeded = () => q.result.createObjectStore('jobs')
    q.onsuccess = () => resolve(q.result)
    q.onerror = () => reject(q.error)
  })
  try {
    return await new Promise<string[]>((resolve, reject) => {
      const q = db.transaction('jobs').objectStore('jobs').getAllKeys()
      q.onsuccess = () => resolve(q.result.map(String))
      q.onerror = () => reject(q.error)
    })
  } finally {
    db.close()
  }
}
