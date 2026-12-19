import { test } from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import { libraryTool, presetRack, sourceAssembly, eugeneTools } from '../src/cnc/toolLibrary'
import { holderSections, Stock } from '../src/cnc/stock'
import { point, TOOLS, projection, drillSlope } from '../src/cnc/machine'
import { toolError } from '../src/cnc/jobs'
import { buildTool, disposeReference } from '../src/scene/eugeneTool'
import models from '../src/scene/cad/eugene-tools.json'
import { recordMargins, type Margins } from '../src/cnc/clearance'
const near = (a: number, b: number, tolerance = 0.002) =>
  assert.ok(Math.abs(a - b) < tolerance, a + ' vs ' + b)
test('Fifteen completed reference tools occupy distinct spare stations and match their offsets', () => {
  assert.equal(Object.keys(presetRack).length, 15)
  for (const [key, id] of Object.entries(presetRack)) {
    const t = TOOLS[Number(key) - 1]
    assert.equal(t.reference, id)
    assert.equal(toolError(t), '')
    assert.doesNotMatch(t.name!, /NOT DONE/)
  }
  assert.throws(() => libraryTool(19))
  assert.match(toolError(libraryTool(7)), /177.8/)
  const changed = libraryTool(3)
  changed.holderSteps![0][0] = 0
  assert.match(toolError(changed), /profile/)
  assert.equal(toolError(libraryTool(3)), '')
})
test('Every imported assembly reaches its physical tip and releases independent geometry', () => {
  const scene = new T.Group()
  for (const { id } of eugeneTools) {
    const tool = libraryTool(id)
    const g = new T.Group()
    scene.add(g)
    buildTool(g, sourceAssembly(tool), models)
    const box = new T.Box3().setFromObject(g)
    near(-box.min.y, tool.length, 0.01)
    const edge = g.getObjectByName('Cutting portion')
    assert.ok(edge)
    let count = 0,
      disposed = 0
    g.traverse((o) => {
      if (o instanceof T.Mesh) {
        count++
        o.geometry.addEventListener('dispose', () => disposed++)
        const attr = o.geometry.attributes.position
        for (let i = 0; i < attr.count; i++) {
          if (!Number.isFinite(attr.getX(i) + attr.getY(i) + attr.getZ(i)))
            assert.fail('Nonfinite tool vertex for ' + id)
        }
      }
    })
    disposeReference(g)
    assert.equal(disposed, count)
    assert.equal(scene.children.length, 0)
  }
})
test('All four packed CT40 holders fit their conservative collision envelope down to the chuck jaws', () => {
  for (const [id, k] of [
    [0, 'h0015'],
    [2, 'h0011'],
    [3, 'h0010'],
    [16, 'h0069'],
  ] as const) {
    const tool = libraryTool(id),
      bounds = holderSections(tool)
    for (const mesh of models[k].p) {
      const p = new Int16Array(Uint8Array.from(Buffer.from(mesh.p, 'base64')).buffer)
      for (let i = 0; i < p.length; i += 3) {
        const radius = Math.hypot(p[i], p[i + 2]) / 100,
          y = -p[i + 1] / 100
        if (y <= 0) continue
        if (tool.kind === 'Face Mill' && y > projection(tool) && radius < tool.diameter / 2) continue
        assert.ok(
          bounds.some((b) => b.projection >= y - 1e-6 && b.radius >= radius - 1e-6),
          k + ' ' + y + ' mm at R' + radius,
        )
      }
    }
  }
})
test('The drill angle, chamfer tip flat and shell lead reach the same radial depth as the rendered edges', () => {
  for (const [id, x] of [
    [9, 1],
    [6, 2],
    [14, 0.75],
    [1, 27],
  ]) {
    const t = libraryTool(id),
      stock = new Stock()
    const start = point(0, 0, 2),
      end = point(0, 0, -3)
    assert.equal(stock.sweep(start, end, 1, true, false, false, t), undefined)
    near(stock.sample(0, 0)!.z, -3)
    const rise = id === 1 ? x - t.diameter / 2 : (x - (t.flatRadius ?? 0)) * drillSlope(t)
    near(stock.sample(x, 0)!.z, -3 + rise)
  }
})
test('The reports use the same projected holder steps as the collision solver', () => {
  const stock = new Stock(),
    t = libraryTool(16),
    p = point(stock.origin.x, stock.origin.y, stock.origin.z + 103)
  const margins: Margins = {}
  recordMargins(margins, stock, p, p, t, 8, 6, true)
  near(margins['Holder over blank']!.mm, 1.46)
})
