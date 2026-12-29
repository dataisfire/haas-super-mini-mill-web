// Optional local rendering comparison. All three sites stay on localhost.
import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { preview } from 'vite'
import { mkdir } from 'node:fs/promises'
await mkdir('test-results', { recursive: true })

const browser = await chromium.launch({
  channel: process.env.CHROME_CHANNEL || 'chrome',
  args: [
    '--enable-unsafe-swiftshader',
    ...(process.argv.includes('--software') ? ['--use-angle=swiftshader'] : []),
  ],
})
const sites = [
  ['main', process.env.SMM_BASELINE || 'tmp/eugene/baseline', 'dist'],
  ...(!process.env.SMM_BASELINE ? [['reference', '../eugene-reference/mini-mill-main', 'site']] : []),
  ['integration', '.', 'dist'],
]
try {
  for (const [name, root, outDir] of sites) {
    if (process.argv.includes('--current') && name !== 'integration') continue
    const server = await preview({
      root,
      configFile: false,
      build: { outDir },
      preview: { host: '127.0.0.1', port: 0 },
    })
    const url = 'http://127.0.0.1:' + server.httpServer.address().port + '/'
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce' })
    try {
      const errors = []
      page.on('pageerror', (e) => errors.push(e.message))
      page.on('console', (m) => {
        if (m.type() === 'error' || /WebGL: INVALID|shader error/i.test(m.text())) errors.push(m.text())
      })
      page.setDefaultTimeout(20000)
      await page.route('**/*', (route) =>
        route.request().url().startsWith(url) ? route.continue() : route.abort(),
      )
      await page.addInitScript(() => {
        let calls = 0,
          triangles = 0
        const samples = []
        const proto = WebGL2RenderingContext.prototype
        for (const method of ['drawElements', 'drawElementsInstanced', 'drawArrays', 'drawArraysInstanced']) {
          const original = proto[method]
          proto[method] = function (...args) {
            calls++
            if (args[0] === this.TRIANGLES)
              triangles +=
                (args[method.startsWith('drawArrays') ? 2 : 1] *
                  (method.endsWith('Instanced') ? args.at(-1) : 1)) /
                3
            return original.apply(this, args)
          }
        }
        const sample = () => {
          if (calls) samples.push([performance.now(), calls, triangles])
          calls = triangles = 0
          requestAnimationFrame(sample)
        }
        window.drawSamples = samples
        requestAnimationFrame(sample)
      })
      await page.goto(url, { waitUntil: 'networkidle' })
      if (name === 'integration') await page.locator('.world[data-machine-cad="ready"]').waitFor()
      const click = (label) => page.getByRole('button', { name: label, exact: true }).first().click()
      await click(name === 'reference' ? 'Cutting zone' : 'Cut')
      await page.waitForTimeout(1600)
      const inspect = async () =>
        page.evaluate(() => {
          const gl = Array.from(document.querySelectorAll('canvas'))
            .map((c) => c.getContext('webgl2'))
            .find(Boolean)
          const ext = gl.getExtension('WEBGL_debug_renderer_info')
          return {
            renderer: ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : 'WebGL 2',
            antialias: gl.getContextAttributes().antialias,
            resources: Math.round(
              performance.getEntriesByType('resource').reduce((s, q) => s + q.encodedBodySize, 0) / 1024,
            ),
          }
        })
      const info = await inspect()
      await page.locator('.run-btn').first().click()
      await page.waitForTimeout(3200)
      const sample = async (ms) => {
        const start = await page.evaluate(() => performance.now())
        await page.waitForTimeout(ms)
        return page.evaluate((start) => {
          const frames = window.drawSamples.filter((f) => f[0] >= start)
          const avg = (i) => Math.round(frames.reduce((a, f) => a + f[i], 0) / frames.length)
          return {
            frames: frames.length,
            seconds: +((performance.now() - start) / 1000).toFixed(2),
            calls: avg(1),
            triangles: avg(2),
            status: document.querySelector('.app-header .state')?.textContent,
          }
        }, start)
      }
      const interactive = await sample(6700)
      console.log(name, JSON.stringify({ ...info, ...interactive }))
      assert.ok(interactive.frames > 0)
      if (name === 'integration' && process.argv.includes('--software')) {
        assert.match(info.renderer, /swiftshader|llvmpipe|software/i)
        assert.equal(info.antialias, false)
        const surface = page.locator('.world canvas').first()
        const moving = await surface.evaluate((c) => c.width)
        await page.getByRole('button', { name: 'Pause', exact: true }).first().click()
        await page.waitForFunction((w) => document.querySelector('.world canvas').width > w, moving)
        await page.waitForTimeout(1350)
        await page.screenshot({ path: 'test-results/software-detail.png' })
        console.log('Software motion and paused widths', moving, await surface.evaluate((c) => c.width))
        await page.getByRole('button', { name: 'Resume', exact: true }).first().click()
      }
      if (name === 'integration' && process.argv.includes('--stress')) {
        await page.locator('.speed select').selectOption('20')
        await page.locator('.app-header .state').filter({ hasText: 'Complete' }).waitFor()
        await click('Settings')
        await click('Restore machine and stock')
        await click('Restore setup')
        await click('Inside')
        await page.locator('.file-button').click()
        const cuts = Array.from(
          { length: 13 },
          (_, i) => 'G01 Y' + (i * 4 - 24) + '. F500.\nG01 X' + (i % 2 ? -45 : 45) + '. F800.',
        )
        const rack = [11, 12, 13, 10, 14, 1, 11, 12, 13, 10, 14, 1]
        const text = [
          'O7912 (FLOOD AND MAGAZINE)',
          'G90 G17 G21 G40 G80 G54',
          'T1 M06',
          'S4800 M03',
          'G00 G43 H01 Z8.',
          'G00 X-45. Y-24.',
          'M08',
          'G01 Z-4. F300.',
          ...cuts,
          'G00 Z15.',
          'M09',
          'M05',
          'G53 G00 Z0.',
          ...rack.map((n) => 'T' + n + ' M06'),
          'M30',
        ].join('\n')
        await page
          .locator('input[type=file]')
          .setInputFiles({ name: 'O07912.nc', mimeType: 'text/plain', buffer: Buffer.from(text) })
        await page.locator('.validation.valid').waitFor()
        await click('Save copy and select')
        await page.locator('.speed select').selectOption('5')
        await click('Start cycle')
        const flood = await sample(12000)
        assert.equal(flood.status, 'Running')
        await click('SMTC')
        await page
          .locator('.app-header .state')
          .filter({ hasText: /Complete|Alarm/ })
          .waitFor({ timeout: 110000 })
        const state = await page.locator('.app-header .state').innerText()
        console.log(
          'stress',
          JSON.stringify({ flood, state, magazine: await page.locator('.changer-state').innerText() }),
        )
        assert.equal(state, 'Complete')
        assert.match(await page.locator('.changer-state').innerText(), /Spindle\s*T01/)
      }
      assert.deepEqual(errors, [])
    } finally {
      await page.close()
      await server.close()
    }
  }
} finally {
  await browser.close()
}
