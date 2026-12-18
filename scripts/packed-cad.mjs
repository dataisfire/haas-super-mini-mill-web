import { readFile } from 'node:fs/promises'
import { resolve, dirname } from 'node:path'

// Deltas between successive triangle indices and between vertices on the
// same axis are mostly small. Zigzag + base-128 keeps the original STEP
// tessellation and avoids sending hundreds of thousands of numeric tokens.
function encode(numbers, stride, scale) {
  const last = [0, 0, 0]
  const data = []
  for (let i = 0; i < numbers.length; i++) {
    const v = Math.round(numbers[i] * scale)
    if (v / scale !== numbers[i] || Math.abs(v) > 0x1fffffff)
      throw Error('CAD precision changed. Check the exporter and packed scale.')
    const delta = v - last[i % stride]
    last[i % stride] = v
    let u = (delta << 1) ^ (delta >> 31)
    while (u > 127) {
      data.push((u & 127) | 128)
      u >>>= 7
    }
    data.push(u)
  }
  return Buffer.from(data).toString('base64')
}

// This pure decoder is included with the assets. It also runs at build time
// so a precision or ordering change fails the build before reaching a browser.
function unpack(node) {
  if (Array.isArray(node)) return node.map(unpack)
  for (const [key, value] of Object.entries(node)) {
    if (typeof value !== 'string') {
      node[key] = unpack(value)
      continue
    }
    const stride = key === 'positions' || key === 'p' ? 3 : 1
    const scale = key === 'positions' ? 10000 : 1
    const last = [0, 0, 0],
      data = atob(value),
      values = []
    let v = 0,
      shift = 0
    for (let k = 0; k < data.length; k++) {
      const b = data.charCodeAt(k)
      v |= (b & 127) << shift
      if (b & 128) {
        shift += 7
        continue
      }
      const slot = values.length % stride
      last[slot] += (v >>> 1) ^ -(v & 1)
      values.push(last[slot] / scale)
      v = shift = 0
    }
    node[key] = values
  }
  return node
}

export function packCAD(source) {
  const model = JSON.parse(source)
  const encoded = JSON.stringify(model, (key, value) => {
    if (key === 'positions') return encode(value, 3, 10000)
    if (key === 'p') return encode(value, 3, 1)
    if (key === 'i' || key === 'indices') return encode(value, 1, 1)
    return value
  })
  if (JSON.stringify(unpack(JSON.parse(encoded))) !== JSON.stringify(model))
    throw Error('CAD round trip failed')
  return 'const decode=' + unpack.toString() + ';export default decode(' + encoded + ')'
}
export function cadPlugin() {
  const prefix = '\0smm-cad/'
  const cad = /\/cad\/(?:04-000[89]|ct40|haas-05-0002)\.json$/
  return {
    name: 'smm-cad',
    enforce: 'pre',
    apply: 'build',
    resolveId: {
      filter: { id: cad },
      handler(id, importer) {
        if (importer && cad.test(id))
          return prefix + resolve(dirname(importer), id).replaceAll('\\', '/') + '.js'
      },
    },
    load: {
      filter: { id: /^\0smm-cad\// },
      async handler(id) {
        if (!id.startsWith(prefix)) return
        const file = id.slice(prefix.length, -3)
        this.addWatchFile(file)
        return packCAD(await readFile(file, 'utf8'))
      },
    },
  }
}
