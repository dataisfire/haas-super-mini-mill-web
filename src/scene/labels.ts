import { canvasMap } from './parts'

type Ctx = CanvasRenderingContext2D
export function emblem(c: Ctx, x: number, y: number, w: number, color = '#ffffff') {
  c.save()
  c.translate(x, y)
  c.scale(w / 100, w / 100)
  c.fillStyle = color
  c.fill(
    new Path2D(
      'M6 39 L43 39 64 4 81 4 43 68 26 68 35 53 0 53 Z M53 39 Q60 38 64 41 L86 4 103 4 65 68 48 68 Q58 53 46 53Z',
    ),
  )
  c.restore()
}
export function towerBadge() {
  return canvasMap(512, 500, (c) => {
    c.fillStyle = '#cc1026'
    c.fillRect(66, 60, 410, 414)
    emblem(c, 0, -5, 492)
    c.fillStyle = 'white'
    c.transform(1, 0, -0.32, 1, 186, 0)
    c.font = 'italic 1000 116px Arial, sans-serif'
    c.fillText('HAAS', 30, 437, 389)
    c.fillRect(-38, 387, 92, 11)
  })
}
export function modelBadge() {
  return canvasMap(640, 640, (c) => {
    c.fillStyle = '#c51026'
    c.fillRect(14, 8, 612, 624)
    c.textAlign = 'center'
    c.fillStyle = '#fff'
    c.font = '1000 224px "Roboto Condensed Variable", Arial, sans-serif'
    c.fillText('SUPER', 320, 191, 600)
    c.font = '1000 190px "Roboto Condensed Variable", Arial, sans-serif'
    c.fillText('Mini Mill', 322, 364, 598)
    c.beginPath()
    c.arc(500, 508, 87, 0, 2 * Math.PI)
    c.strokeStyle = '#fff'
    c.lineWidth = 11
    c.stroke()
    emblem(c, 406, 443, 181)
  })
}
export function warnings(count = 3) {
  return canvasMap(384, 60 + 96 * count, (c) => {
    c.fillStyle = '#fafafa'
    c.fillRect(0, 0, 384, c.canvas.height)
    c.fillStyle = '#db2018'
    c.fillRect(0, 0, 384, 55)
    c.fillStyle = '#fff'
    c.font = 'bold 37px sans-serif'
    c.fillText('⚠   WARNING', 65, 42)
    for (let i = 0; i < 4; i++)
      for (let j = 0; j < count; j++) {
        c.save()
        c.translate(i * 96 + 48, j * 96 + 107)
        c.strokeStyle = j === 0 ? '#28261d' : j === 1 ? '#c31e26' : '#006946'
        c.lineWidth = 7
        c.fillStyle = j === 0 ? '#ffd531' : 'white'
        c.beginPath()
        if (j === 0) {
          c.moveTo(0, -43)
          c.lineTo(45, 33)
          c.lineTo(-45, 33)
          c.closePath()
        } else c.arc(0, 0, 37, 0, Math.PI * 2)
        c.fill()
        c.stroke()
        c.fillStyle = '#20252b'
        c.textAlign = 'center'
        c.font = '900 43px sans-serif'
        c.fillText(['!', 'ϟ', '✹', '▲', '✋', '≠', '×', '!'][(i + j * 2) % 8], 0, 22)
        if (j === 1) {
          c.beginPath()
          c.moveTo(-25, -26)
          c.lineTo(25, 26)
          c.stroke()
        }
        c.restore()
      }
  })
}
export function specLabel() {
  return canvasMap(256, 384, (c) => {
    c.fillStyle = 'white'
    c.fillRect(0, 0, 256, 384)
    c.lineWidth = 4
    c.strokeRect(2, 2, 252, 380)
    c.fillStyle = '#1a1d20'
    c.fillRect(0, 0, 256, 46)
    c.fillStyle = 'white'
    c.font = '900 29px sans-serif'
    c.fillText('SUPER MINI MILL', 8, 34, 240)
    c.fillStyle = '#222'
    c.strokeRect(75, 66, 100, 98)
    c.strokeRect(48, 81, 152, 58)
    c.strokeRect(98, 164, 54, 30)
    c.fillRect(8, 209, 240, 5)
    for (let i = 0; i < 12; i++) c.fillRect(12, 225 + 12 * i, 120 + Math.sin(i) * 55 + 45, 5)
  })
}
