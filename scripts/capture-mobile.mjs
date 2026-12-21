// Capture smaller responsive layouts inside identical 1280 × 800 comparison frames.
import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { chromium } from 'playwright'
import { preview } from 'vite'

const previous = process.argv[2]
if (!previous) throw Error('Pass the previous checkout containing a production dist directory')
const out = 'docs/changes/mobile-access'
await mkdir(out, { recursive: true })
const browser = await chromium.launch({
  channel: process.env.CHROME_CHANNEL || 'chrome',
  args: ['--enable-unsafe-swiftshader'],
})
try {
  for (const [prefix, root] of [
    ['main', previous],
    ['dev', '.'],
  ]) {
    const server = await preview({ root, configFile: false, preview: { host: '127.0.0.1', port: 0 } })
    try {
      const origin = 'http://127.0.0.1:' + server.httpServer.address().port
      for (const [view, width, speed] of [
        ['Phone', 390, '1'],
        ['Tablet', 700, '0.25'],
        ['Wide', 990, '0.25'],
      ]) {
        const page = await browser.newPage({
          viewport: { width: 1280, height: 800 },
          hasTouch: true,
          reducedMotion: 'reduce',
        })
        try {
          await page.route(origin + '/size.html', (route) =>
            route.fulfill({
              contentType: 'text/html',
              body:
                '<!doctype html><body style="margin:0;display:grid;place-items:center;height:100vh;background:#253342"><iframe title="Machine" style="border:0" width="' +
                width +
                '" height="716" src="/"></iframe>',
            }),
          )
          await page.goto(origin + '/size.html', { waitUntil: 'networkidle' })
          const frame = page.frameLocator('iframe')
          const tap = (name) => frame.getByRole('button', { name, exact: true }).first().tap()
          await frame.locator('.world[data-machine-cad="ready"]').waitFor()
          await frame.locator('.speed select').selectOption(speed)
          await tap('Machine')
          await tap('Side windows')
          await tap('Open right window')
          await frame.locator('.app-header .state').filter({ hasText: 'Window open' }).waitFor()
          await page.waitForTimeout(1400)
          const fit = await frame.locator('.app-header').evaluate(async (header) => {
            await document.fonts.ready
            const { right } = header.querySelector('.utilities').getBoundingClientRect()
            return innerWidth - right
          })
          if (prefix === 'dev') {
            assert.ok(fit >= 0, 'Clipped header at ' + width)
            const light = await frame.locator('[aria-label="Work light"]').boundingBox()
            const playback = await frame.locator('.playback').boundingBox()
            assert.ok(light.y + light.height < playback.y, 'Work light overlaps playback at ' + width)
          }
          await page.screenshot({ path: out + '/' + prefix + view + '.png' })
          console.log(prefix, view, 'right margin in px', fit)
        } finally {
          await page.close()
        }
      }
    } finally {
      await server.close()
    }
  }
} finally {
  await browser.close()
}
