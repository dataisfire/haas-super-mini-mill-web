import { paintWear } from './surfaces'
import * as T from 'three'
import { canvasMap, decal } from './parts'
import { GLASS } from './accessGeometry'
import { SLOT_CENTERS, SMM } from '../cnc/machine'
import type { Realism } from '../cnc/realism'

export function residue(slide: T.Group, door: T.Group) {
  let state = 839
  const rand = () => (state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 4294967296
  const stain = canvasMap(1024, 128, (c) => {
    for (let i = 0; i < 560; i++) {
      const x = rand() * 1024,
        y = rand() * 128,
        r = 0.75 + rand() ** 4 * 9
      const g = c.createRadialGradient(x, y, 0, x, y, r)
      g.addColorStop(0, 'rgba(62,49,25,.08)')
      g.addColorStop(0.78, 'rgba(103,82,36,.23)')
      g.addColorStop(0.92, 'rgba(60,73,65,.37)')
      g.addColorStop(1, 'rgba(59,61,39,0)')
      c.fillStyle = g
      c.fillRect(x - r, y - r, 2 * r, 2 * r)
    }
    for (let i = 0; i < 380; i++) {
      c.fillStyle = 'rgba(51,43,27,.09)'
      c.fillRect(rand() * 1024, rand() * 128, rand() * 180, 0.75)
    }
  })
  const scars = canvasMap(2048, 256, (c) => {
    for (let i = 0; i < 230; i++) {
      const x = rand() * 2048,
        y = rand() * 256,
        dx = (rand() - 0.5) * 290,
        dy = (rand() - 0.5) ** 3 * 124
      for (const offset of [0, 1.6]) {
        c.strokeStyle = offset ? 'rgba(233,236,240,.66)' : 'rgba(30,29,26,.74)'
        c.lineWidth = 0.7 + rand()
        c.beginPath()
        c.moveTo(x, y + offset)
        c.lineTo(x + dx, y + dy + offset)
        c.stroke()
      }
    }
  })
  const scores: ReturnType<typeof decal>[] = []
  const bands: ReturnType<typeof decal>[] = []
  const edges = [-SMM.table.depth / 2, ...SLOT_CENTERS, SMM.table.depth / 2]
  for (let i = 1; i < edges.length; i++) {
    const a = edges[i - 1] + (i === 1 ? 1 : SMM.table.slot / 2 + 1)
    const b = edges[i] - (i === edges.length - 1 ? 1 : SMM.table.slot / 2 + 1)
    const mark = decal(slide, stain, SMM.table.railLength, b - a, 0, 0.13, (a + b) * 0.5, false)
    mark.rotation.x = -Math.PI / 2
    mark.userData.noCollide = true
    mark.raycast = () => {}
    bands.push(mark)
    const score = decal(slide, scars, SMM.table.railLength, b - a, 0, 0.09, (a + b) / 2, false)
    score.rotation.x = -Math.PI / 2
    score.rotation.z = (i % 2) * Math.PI
    score.userData.noCollide = true
    score.raycast = () => {}
    scores.push(score)
  }
  const smudge = canvasMap(256, 512, (c) => {
    for (let finger = 0; finger < 7; finger++) {
      c.save()
      c.translate(64 + rand() * 122, 44 + finger * 68)
      c.rotate(rand() - 0.5)
      for (let i = 1; i < 22; i++) {
        c.strokeStyle = 'rgba(240,238,214,' + (0.13 + rand() * 0.25) + ')'
        c.beginPath()
        c.ellipse(0, 0, i * 1.35, i * 2.1, 0.1, 0.5 + rand() * 0.8, 6.1 + rand() * 0.3)
        c.stroke()
      }
      c.restore()
    }
  })
  const print = decal(
    door,
    smudge,
    74,
    148,
    GLASS.x + GLASS.width / 2 - 44,
    GLASS.y - 37,
    GLASS.z + GLASS.thickness + 1.3,
    false,
  )
  print.renderOrder = 2
  print.userData.noCollide = true
  print.raycast = () => {}
  return (state: Realism) => {
    paintWear.value = state.scuff
    for (const score of scores) {
      score.visible = state.scuff > 0.001
      score.material.opacity = Math.sqrt(state.scuff)
    }
    for (const mark of bands) {
      mark.visible = state.soil > 0.002
      mark.material.opacity = Math.pow(state.soil, 0.65) * 0.62
    }
    print.visible = state.touches > 0
    print.material.opacity = Math.sqrt(state.touches)
  }
}
