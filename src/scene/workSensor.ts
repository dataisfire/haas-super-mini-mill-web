import * as T from 'three'
import { WORK_SENSOR as w } from '../cnc/probing'
import { group, mesh, metal, m, cylinder, box, batch } from './parts'
// OMP40-2 dimensional drawing. The adapter projection is a simulator choice.
export function workSensor(parent: T.Group) {
  const g = group(parent)
  const ring = (material: T.Material, r: number, from: number, to: number, bottom = r) =>
    cylinder(g, material, r, to - from, 0, -(from + to) / 2, 0, bottom, 48)
  ring(m.steel, 12.27, -68.25, 0, 22.225)
  ring(m.gunmetal, 6, -100.4, -68.25)
  ring(m.chrome, 22, 0, 3.175)
  ring(m.steel, 31.75, 3.175, 8)
  ring(m.gunmetal, 28, 8, 14)
  ring(m.steel, 31.75, 14, 19.05)
  ring(m.steel, 23, 19.05, 46, 19)
  ring(m.dark, 19, 46, 50)
  ring(m.satin, 20, 50, 72)
  ring(m.rubber, 20, 72, 75)
  ring(m.satin, 20, 75, 81)
  ring(m.black, 20, 81, 94)
  ring(m.steel, 20, 94, 98, 17)
  ring(m.dark, 12, 98, 100)
  ring(m.chrome, 4, 100, 108)
  const led = metal(0x12151a)
  for (let i = 0; i < 3; i++) {
    const a = (i * Math.PI * 2) / 3
    const emitter = group(g)
    emitter.rotation.y = a
    box(emitter, led, 4, 4, 0.7, 0, -87, 20, 0.25)
  }
  batch(g)
  const shaft = ring(m.satin, 1.8, 108, w.length - 3)
  const ruby = mesh(g, metal(0xb31039, 0.12, 0.2), new T.SphereGeometry(3, 28, 16), 0, 3 - w.length)
  return {
    g,
    led,
    adjust({ sensorLength, ball }: import('../cnc/twin').Twin, d = { x: 0, y: 0, z: 0 }) {
      const center = sensorLength - ball / 2 - d.z
      ruby.position.x = -d.x
      ruby.position.z = d.y
      shaft.position.x = -d.x / 2
      shaft.position.z = d.y / 2
      shaft.rotation.z = -Math.atan2(d.x, center - 108)
      shaft.rotation.x = -Math.atan2(d.y, center - 108)
      shaft.scale.y = (center - 108) / (w.length - 3 - 108)
      shaft.position.y = -(108 + center) / 2
      ruby.scale.setScalar(ball / 6)
      ruby.position.y = -center
    },
  }
}
