// Pass a checkout containing the previous production dist/ to archive the
// matched pairs. Without it, save the preview shots in test-results.
import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { chromium } from 'playwright'
import { preview } from 'vite'

const standalone = process.argv.includes('--standalone')
const previous = process.argv[2] && !process.argv[2].startsWith('--') ? process.argv[2] : undefined
const archive = !!previous
const out = archive ? 'docs/changes/physical-v3' : 'test-results/physical-v3' + (standalone ? '-offline' : '')
await mkdir(out, { recursive: true })
const browser = await chromium.launch({
  channel: process.env.CHROME_CHANNEL || 'chrome',
  args: ['--enable-unsafe-swiftshader'],
})
try {
  for (const [prefix, root] of [
    ...(previous && !process.argv.includes('--current') ? [['main', previous]] : []),
    ...(process.argv.includes('--prior') ? [] : [['dev', '.']]),
  ]) {
    const server = standalone
      ? null
      : await preview({ root, configFile: false, preview: { host: '127.0.0.1', port: 0 } })
    const url = standalone
      ? pathToFileURL(resolve('release/Super-Mini-Mill-Simulator.html')).href
      : 'http://127.0.0.1:' + server.httpServer.address().port + '/'
    const context = await browser.newContext({
      viewport: { width: 1280, height: 800 },
      reducedMotion: 'reduce',
    })
    const page = await context.newPage()
    const errors = []
    page.on('pageerror', (e) => errors.push(e.message))
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text().slice(0, 512))
    })
    page.on('request', (req) => {
      if (/^https?:/.test(req.url()) && !req.url().startsWith(url))
        errors.push('External request ' + req.url().slice(0, 200))
    })
    page.setDefaultTimeout(40000)
    const button = (name) => page.getByRole('button', { name, exact: true }).first()
    const click = (name) => button(name).click()
    const status = (label) => page.locator('.app-header .state').filter({ hasText: label }).waitFor()
    const wait = (t) => page.waitForTimeout(t)
    const shot = async (name) => {
      await wait(850)
      await page.screenshot({ path: out + '/' + prefix + name + '.png' })
      console.log(prefix, name)
    }
    const orbit = async (dx, dy) => {
      await page.mouse.move(640, 398)
      await page.mouse.down()
      await page.mouse.move(640 + dx, 398 + dy, { steps: 10 })
      await page.mouse.up()
      await wait(1050)
    }
    const camera = async (view, zoom = 0, x = 0, y = 0) => {
      await click(view)
      await wait(510)
      for (let n = 0; n < zoom; n++) await click('Zoom in')
      if (x || y) await orbit(x, y)
    }
    try {
      await page.goto(url + '?chipStats', { waitUntil: 'networkidle' })
      await status('Ready')
      await page.locator('.world[data-machine-cad="ready"]').waitFor()
      await page.evaluate(() => document.fonts.ready)
      await click('Hide pendant')
      const pan = async (dx, dy) => {
        await page.mouse.move(640, 398)
        await page.mouse.down({ button: 'right' })
        await page.mouse.move(640 + dx, 398 + dy, { steps: 10 })
        await page.mouse.up({ button: 'right' })
        await wait(1500)
      }
      const extra = process.argv.includes('--extra')
      if (!extra) {
        await camera('Machine', 1, 42, 21)
        await shot('Shell')
        await camera('Inside', 1, -38, -10)
        await shot('Ways')
        await camera('SMTC', 1)
        await shot('Arm')
        await camera('SMTC')
        await pan(-111, -97)
        for (let i = 0; i < 5; i++) await click('Zoom in')
        await shot('Spindle')
        await camera('Inside')
        await pan(-26, -69)
        for (let i = 0; i < 4; i++) await click('Zoom in')
        await shot('Coolant')
        await camera('Cut', 1)
        await shot('Table')
        await camera('Inside', 1, 51, 89)
        await shot('Saddle')
        await camera('Machine', 2, 4, -10)
        await shot('Window')
        await camera('Cut', 2)
        await click('Camera and air tools')
        if (prefix === 'dev') await page.getByLabel('Fine detail').check()
        await shot('Photo')
        await click('Close camera tools')
      }
      await camera('Inside')
      await pan(-124, 118)
      await orbit(-153, -46)
      for (let i = 0; i < 8; i++) await click('Zoom in')
      await shot('Feed')
      if (process.argv.includes('--feed')) {
        assert.deepEqual(errors, [])
        continue
      }
      await camera('Inside')
      await pan(-5, 118)
      for (let i = 0; i < 5; i++) await click('Zoom in')
      await shot('Cover')
      if (process.argv.includes('--cover')) {
        assert.deepEqual(errors, [])
        continue
      }
      await camera('Inside')
      await pan(-29, 71)
      for (let i = 0; i < 6; i++) await click('Zoom in')
      await shot('Manifold')
      await camera('Inside')
      await pan(-75, -108)
      for (let i = 0; i < 7; i++) await click('Zoom in')
      await shot('Clamp')
      await camera('Cut', 1)

      await page.locator('.file-button').click()
      const text = [
        'O7913 (MILLING CHECK)',
        'G90 G17 G21 G40 G80 G54',
        'T1 M06',
        'S9500 M03',
        'G00 G43 H01 Z8.',
        'G00 X-38. Y-18.',
        'M08',
        'G01 Z-5. F360.',
        'G01 X0. F880.',
        'G04 P120.',
        'G00 Z24.',
        'M09',
        'M05',
        'M30',
      ].join('\n')
      await page
        .locator('input[type=file]')
        .setInputFiles({ name: 'O07913.nc', mimeType: 'text/plain', buffer: Buffer.from(text) })
      await page.locator('.validation.valid').waitFor()
      await click('Save copy and select')
      await click('Start cycle')
      await page.waitForFunction(
        (target) =>
          [...document.querySelectorAll('.dro div span')].map((x) => x.textContent).join(',') === target,
        '0.000,-18.000,-5.000',
      )
      await click('Pause')
      await status('Paused')
      await wait(1200)
      await camera('Cut', 4, 30, -18)
      await shot('Pool')
      await camera('Cut', 2, -33, 12)
      await shot('Chips')
      assert.deepEqual(errors, [])
      console.log(prefix, 'passed without console errors or external requests')
    } catch (error) {
      await mkdir('test-results', { recursive: true })
      await page.screenshot({ path: 'test-results/physical-v3-error.png' }).catch(() => {})
      console.log(errors)
      throw error
    } finally {
      await context.close()
      await server?.close()
    }
  }
} finally {
  await browser.close()
}
