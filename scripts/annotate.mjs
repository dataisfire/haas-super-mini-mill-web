import { chromium } from 'playwright'
import fs from 'node:fs'
// node scripts/annotate.mjs docs/changes/physical-fidelity.json tmp
// Each row holds the view, center X/Y, title, caption and optional X/Y radii.
// Use span to crop a different width, and before to follow a relocated control.
const [, , file, dir] = process.argv
if (!file?.endsWith('.json') || !dir) throw Error('Provide a JSON manifest and paired screenshot folder')
const { before, after, rows, details, detailsTitle } = JSON.parse(fs.readFileSync(file, 'utf8'))
const browser = await chromium.launch({ channel: process.env.CHROME_CHANNEL || undefined })
try {
  const page = await browser.newPage({ viewport: { width: 1120, height: 800 } })
  await page.setContent(
    '<style>*{box-sizing:border-box}body{margin:0;background:#101820;color:white;font:18px Segoe UI,Arial}main{max-width:1120px;margin:auto;padding:24px}h1{margin:0;font-size:30px}header,section{display:grid;grid-template-columns:1fr 1fr;gap:14px}header{position:sticky;top:0;z-index:3;background:#101820;padding:14px 0;font-weight:700;letter-spacing:2px;color:#ffcb66}header span+span{color:#5df0dc}article{position:relative;overflow:hidden;aspect-ratio:2.2;background:#253342;border-radius:8px}img{position:absolute;width:320%;max-width:none}svg{position:absolute;width:100%;height:100%}h2{font-size:21px;margin:18px 0 4px}p{margin:0 0 16px;color:#d0dce5}</style><main><h1>Super Mini Mill / Visual changes</h1><header><span></span><span></span></header></main>',
  )
  await page
    .locator('header span')
    .first()
    .evaluate((el, t) => (el.textContent = 'BEFORE · ' + t), before)
  await page
    .locator('header span')
    .last()
    .evaluate((el, t) => (el.textContent = 'AFTER · ' + t), after)
  for (const [i, [view, x, y, title, desc, rx = 50, ry = 50, options = {}]] of rows.entries()) {
    const images = ['main', 'dev'].map(
      (prefix) => 'data:image/png;base64,' + fs.readFileSync(dir + '/' + prefix + view + '.png', 'base64'),
    )
    await page.evaluate(
      async ({ images, i, x, y, rx, ry, title, desc, options }) => {
        const root = document.querySelector('main'),
          pair = document.createElement('section')
        root.append(pair)
        for (const [j, url] of images.entries()) {
          const panel = document.createElement('article'),
            img = new Image()
          img.src = url
          await img.decode()
          if (img.naturalWidth !== 1280 || img.naturalHeight !== 800)
            throw Error('Expected 1280 x 800 screenshots')
          const [cx, cy, a = rx, b = ry] = (!j && options.before) || [x, y]
          const scale = 100 / (options.span ?? 400)
          const sy = scale * 2.2
          img.style.width = 1280 * scale + '%'
          const left = Math.max(100 - 1280 * scale, Math.min(0, 50 - cx * scale))
          img.style.left = left + '%'
          const top = Math.max(100 - 800 * sy, Math.min(0, 50 - cy * sy))
          img.style.top = top + '%'
          panel.append(img)
          const circle = document.createElement('div')
          Object.assign(circle.style, {
            position: 'absolute',
            left: left + cx * scale + '%',
            top: top + cy * sy + '%',
            transform: 'translate(-50%,-50%)',
            width: 2 * a * scale + '%',
            height: 2 * b * sy + '%',
            borderRadius: '50%',
            border: '3px solid ' + (j ? '#5df0dc' : '#ffcb66'),
            boxShadow: '0 0 0 1px #13202b,inset 0 0 0 1px #13202b',
          })
          panel.append(circle)
          pair.append(panel)
        }
        const h = document.createElement('h2'),
          p = document.createElement('p')
        h.textContent = String(i + 1).padStart(2, '0') + '   ' + title
        p.textContent = desc
        root.append(h, p)
      },
      { images, i, x, y, rx, ry, title, desc, options },
    )
  }
  await page.screenshot({ path: file.slice(0, -5) + '.png', fullPage: true })
  if (details) {
    await page.setViewportSize({ width: 1500, height: 600 })
    await page.setContent(
      '<style>body{margin:32px;background:#101820;color:white;font:21px Segoe UI}section{display:grid;grid-template-columns:1fr 1fr;gap:26px}article{position:relative;overflow:hidden}img{display:block;width:150%;margin:-6% -25%;clip-path:inset(7% 17%)}i{position:absolute;transform:translate(-50%,-50%);border:4px solid #22e8cf;box-shadow:0 0 0 2px #153442,inset 0 0 0 2px #153442;border-radius:50%}h3{margin:12px 0 4px;color:#5df0dc}</style><h1>Super Mini Mill / Inside Workshop</h1><section></section>',
    )
    if (detailsTitle)
      await page.locator('h1').evaluate((el, title) => {
        el.textContent = title
      }, detailsTitle)
    for (const [view, x, y, rx, ry, title, desc, crop] of details) {
      const url = 'data:image/png;base64,' + fs.readFileSync(dir + '/dev' + view + '.png', 'base64')
      await page.evaluate(
        async ({ url, x, y, rx, ry, title, desc, crop }) => {
          const tile = document.createElement('div'),
            frame = document.createElement('article'),
            img = new Image(),
            ring = document.createElement('i'),
            heading = document.createElement('h3')
          img.src = url
          await img.decode()
          if (img.naturalWidth !== 1280 || img.naturalHeight !== 800)
            throw Error('Expected 1280 x 800 screenshots')
          if (crop) {
            const [left, top, width, height] = crop
            frame.style.aspectRatio = width + '/' + height
            Object.assign(img.style, {
              position: 'absolute',
              margin: 0,
              clipPath: 'none',
              width: (1280 / width) * 100 + '%',
              left: (-left / width) * 100 + '%',
              top: (-top / height) * 100 + '%',
            })
          }
          frame.append(img, ring)
          heading.textContent = title
          tile.append(frame, heading, desc)
          document.querySelector('section').append(tile)
          Object.assign(ring.style, {
            left: img.offsetLeft + (x * img.width) / 1280 + 'px',
            top: img.offsetTop + (y * img.height) / 800 + 'px',
            width: (rx * img.width) / 640 + 'px',
            height: (ry * img.height) / 400 + 'px',
          })
        },
        { url, x, y, rx, ry, title, desc, crop },
      )
    }
    await page.screenshot({ path: file.slice(0, -5) + '-details.png', fullPage: true })
  }
} finally {
  await browser.close()
}
