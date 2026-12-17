import { chromium } from 'playwright'
import fs from 'node:fs'
// node scripts/annotate.mjs docs/changes/physical-fidelity.json tmp
// Each row holds the view, center X/Y, title, caption and optional X/Y radii.
const [, , file, dir] = process.argv
if (!file?.endsWith('.json') || !dir) throw Error('Provide a JSON manifest and paired screenshot folder')
const { before, after, rows } = JSON.parse(fs.readFileSync(file, 'utf8'))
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
  for (const [i, [view, x, y, title, desc, rx = 50, ry = 50]] of rows.entries()) {
    const images = ['main', 'dev'].map(
      (prefix) => 'data:image/png;base64,' + fs.readFileSync(dir + '/' + prefix + view + '.png', 'base64'),
    )
    await page.evaluate(
      async ({ images, i, x, y, rx, ry, title, desc }) => {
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
          const left = Math.max(-220, Math.min(0, 50 - x / 4))
          img.style.left = left + '%'
          img.style.top = 50 - y * 0.55 + '%'
          panel.append(img)
          const circle = document.createElement('div')
          Object.assign(circle.style, {
            position: 'absolute',
            left: left + x / 4 + '%',
            top: '50%',
            transform: 'translate(-50%,-50%)',
            width: rx / 2 + '%',
            height: ry * 1.1 + '%',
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
      { images, i, x, y, rx, ry, title, desc },
    )
  }
  await page.screenshot({ path: file.slice(0, -5) + '.png', fullPage: true })
} finally {
  await browser.close()
}
