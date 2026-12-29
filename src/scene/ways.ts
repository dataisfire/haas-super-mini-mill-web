import * as T from 'three'
import { m } from './parts'
import { SMM } from '../cnc/machine'

// Dimensions in mm, from the registered table end plates and saddle
// envelope. Leaves keep a constant length while the exposed pitch varies.
export const wayPosition = (axis: 'x' | 'y', sign: number, offset: number, i: number) =>
  axis === 'x'
    ? T.MathUtils.lerp(sign * 270, sign * 510 + offset, i / 8)
    : T.MathUtils.lerp(offset + sign * 202, sign * 388, i / 5)

// Keep individual rigid transforms without a draw call per sheet or lip.
function plates(
  parent: T.Group,
  axis: 'x' | 'y',
  mat: T.Material,
  count: number,
  w: number,
  h: number,
  d: number,
) {
  const mesh = new T.InstancedMesh(new T.BoxGeometry(w, h, d), mat, count)
  mesh.castShadow = mesh.receiveShadow = true
  mesh.name = axis.toUpperCase() + ' way'
  mesh.userData.way = true
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
  parent.add(mesh)
  const matrix = new T.Matrix4()
  return {
    place(i: number, x: number, y: number, z: number, width = w) {
      matrix.makeScale(width / w, 1, 1).setPosition(x, y, z)
      mesh.setMatrixAt(i, matrix)
    },
    commit() {
      mesh.instanceMatrix.needsUpdate = true
      mesh.computeBoundingSphere()
    },
  }
}

export function tableWays(fixed: T.Group, cross: T.Group) {
  const sheets = plates(cross, 'x', m.steel, 36, 64, 1.6, 55)
  const seals = plates(cross, 'x', m.rubber, 32, 2.8, 1, 54)
  const brackets = plates(cross, 'x', m.gunmetal, 4, 4, 9.4, 55)
  const leaves = plates(fixed, 'y', m.steel, 12, 510, 3, 81)
  const lips = plates(fixed, 'y', m.rubber, 10, 504, 2, 3)
  const strips = plates(fixed, 'y', m.satin, 10, 510, 0.75, 1.2)
  let lastX = Infinity,
    lastY = Infinity
  return (x: number, y: number) => {
    if (x !== lastX) {
      let a = 0,
        b = 0,
        c = 0
      for (const sign of [-1, 1])
        for (let i = 0; i < 9; i++) {
          const u = wayPosition('x', sign, x, i),
            v = -149 + 2.6 * i
          for (const z of [-113, 113]) {
            sheets.place(a++, u, v, z)
            if (i) seals.place(b++, u - sign * 30.5, v - 1.3, z)
            if (i === 8) brackets.place(c++, u + sign * 13, v + 5.5, z)
          }
        }
      sheets.commit()
      seals.commit()
      brackets.commit()
      lastX = x
    }
    if (y !== lastY) {
      let a = 0,
        b = 0
      for (const sign of [-1, 1])
        for (let i = 0; i < 6; i++) {
          const z = wayPosition('y', sign, y, i),
            h = SMM.tableHeight - 198 - i * 5,
            w = 510 - i * 6
          leaves.place(a++, 0, h, z, w)
          if (i < 5) {
            lips.place(b, 0, h - 2.5, z + sign * 38.8, w - 6)
            strips.place(b++, 0, h + 1.875, z + sign * 39.8, w)
          }
        }
      leaves.commit()
      lips.commit()
      strips.commit()
      lastY = y
    }
  }
}
