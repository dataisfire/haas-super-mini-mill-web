// Pass a checkout containing the previous production dist/ to archive the
// matched pairs. Without it, run only the access checks in test-results.
import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { chromium } from 'playwright'
import { preview } from 'vite'

const standalone = process.argv.includes('--standalone')
const previous = process.argv[2] && !process.argv[2].startsWith('--') ? process.argv[2] : undefined
const archive = !!previous && !standalone
const out = archive ? 'docs/changes/doors-coolant' : 'test-results/access' + (standalone ? '-offline' : '')
await mkdir(out, { recursive: true })
const browser = await chromium.launch({
  channel: process.env.CHROME_CHANNEL || 'chrome',
  args: ['--enable-unsafe-swiftshader'],
})
try {
  for (const [prefix, root] of [...(archive ? [['main', previous]] : []), ['dev', '.']]) {
    const updated = prefix === 'dev'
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
    const menu = async (name) => {
      await click('Side windows')
      await click(name)
    }
    try {
      await page.goto(url, { waitUntil: 'networkidle' })
      await status('Ready')
      await page.locator('.world[data-machine-cad="ready"]').waitFor()
      await page.evaluate(() => document.fonts.ready)
      await click('Hide pendant')
      await camera('Machine', 1, 44, -18)
      await shot('Front')
      await click('Open door')
      await status('Door open')
      await wait(900)
      await shot('Open')
      if (updated) await page.mouse.click(601, 428)
      else await click('Close door')
      await status('Ready')
      await wait(1050)
      for (const [name, dx] of [
        ['Right', -124],
        ['Left', 214],
      ]) {
        await camera('Machine', 1, dx, -18)
        await shot(name)
      }
      await camera('Inside', 1, -34, -12)
      await shot('Head')
      if (updated) {
        await camera('Machine', 1)
        await click('Side windows')
        await shot('Menu')
        await click('Open right window')
        await status('Window open')
        await wait(1000)
        await shot('RightUp')
        // Click the raised pull and the closed glass, then close from the menu.
        await page.mouse.click(622, 370)
        await status('Ready')
        await page.mouse.click(625, 450)
        await status('Window open')
        await wait(1000)
        await menu('Close right window')
        await status('Ready')
        await menu('Open left window')
        await status('Window open')
        await wait(1000)
        await shot('LeftUp')
        await page.mouse.click(654, 372)
        await status('Ready')
        await page.mouse.click(654, 535)
        await status('Window open')
        await wait(1050)
        await menu('Close left window')
        await status('Ready')
        console.log('Manual access by 3D handles, pane and toolbar passed')
      }
      await camera('Cut')
      await page.locator('.file-button').click()
      const text = [
        'O7911 (COOLANT INSPECTION)',
        'G90 G17 G21 G40 G80 G54',
        'T1 M06',
        'S4800 M03',
        'G00 G43 H01 Z8.',
        'G00 X-38. Y-18.',
        'M08',
        'G01 Z-5. F360.',
        'G01 X0. F1200.',
        'G04 P60.',
        'G00 Z20.',
        'M09',
        'M05',
        'M30',
      ].join('\n')
      await page
        .locator('input[type=file]')
        .setInputFiles({ name: 'O07911.nc', mimeType: 'text/plain', buffer: Buffer.from(text) })
      await page.locator('.validation.valid').waitFor()
      await click('Save copy and select')
      await click('Start cycle')
      await page.waitForFunction(
        () =>
          [...document.querySelectorAll('.dro div span')].map((x) => x.textContent).join(',') ===
          '0.000,-18.000,-5.000',
      )
      await click('Pause')
      await status('Paused')
      await page.mouse.move(1010, 180)
      await shot('Flood')
      await camera('Machine', 3, 44, -18)
      await shot('Glass')
      if (updated) {
        await click('Resume')
        await status('Running')
        await menu('Open right window')
        await status('Paused')
        await wait(980)
        await click('Resume')
        await wait(220)
        await status('Paused')
        await menu('Close right window')
        await wait(1200)
        await click('Resume')
        await status('Running')
        await click('Reset')
        await status('Ready')
        console.log('Interlock paused the live dwell, rejected resume during access and resumed when latched')
      }
      assert.deepEqual(errors, [])
      console.log(prefix, 'passed without console errors or external requests')
    } catch (error) {
      await mkdir('test-results', { recursive: true })
      await page.screenshot({ path: 'test-results/access-error.png' }).catch(() => {})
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
