import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { gzipSync } from 'node:zlib'
import { packCAD } from '../scripts/packed-cad.mjs'

test('The production CAD modules deliver every vertex and triangle in source order', async () => {
  for (const id of ['04-0008', '04-0009', 'ct40', 'haas-05-0002']) {
    const src = await readFile(new URL('../src/scene/cad/' + id + '.json', import.meta.url), 'utf8')
    const built = packCAD(src)
    const decoded = (await import('data:text/javascript;base64,' + Buffer.from(built).toString('base64')))
      .default
    assert.ok(JSON.stringify(decoded) === JSON.stringify(JSON.parse(src)), id + ' round trip')
    assert.ok(gzipSync(built).byteLength < gzipSync(src).byteLength, id + ' download size')
  }
})
test('Lossless CAD packing refuses precision changes and integer overflow', () => {
  for (const source of [{ positions: [0.00001, 0, 0] }, { p: [0, 0, 1.2] }, { indices: [0, 1, 2 ** 29] }]) {
    assert.throws(() => packCAD(JSON.stringify(source)), /precision/)
  }
})
