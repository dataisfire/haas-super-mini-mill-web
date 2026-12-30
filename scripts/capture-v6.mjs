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
const out = archive ? 'docs/changes/physical-v6' : 'test-results/physical-v6' + (standalone ? '-offline' : '')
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
    const clickSummary = (name) => page.locator('summary').filter({ hasText: name }).first().click()
    const click = (name) => button(name).click()
    const status = (label) => page.locator('.app-header .state').filter({ hasText: label }).waitFor()
    const wait = (t) => page.waitForTimeout(t)
    const shot = async (name) => {
      await wait(1100)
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
      await click('RECOVER')
      await shot('Recovery')
      await click('E')
      await click('PROGRAM')
      await shot('Exterior')
      await click('Hide pendant')
      const pan = async (dx, dy) => {
        await page.mouse.move(640, 398)
        await page.mouse.down({ button: 'right' })
        await page.mouse.move(640 + dx, 398 + dy, { steps: 10 })
        await page.mouse.up({ button: 'right' })
        await wait(1500)
      }
      await camera('SMTC', 1)
      await shot('Drive')
      await pan(-142, -129)
      for (let i = 0; i < 4; i++) await click('Zoom in')
      await shot('Cage')
      await camera('SMTC')
      await pan(-155, -83)
      for (let i = 0; i < 5; i++) await click('Zoom in')
      await pan(166, -340)
      await shot('Nose')
      await camera('SMTC')
      await pan(172, 32)
      for (let i = 0; i < 3; i++) await click('Zoom in')
      await shot('Disk')
      await camera('Inside', 2)
      await shot('Lighting')
      await click('Camera and air tools')
      await clickSummary('Progressive path tracing')
      await page.locator('.exposure select').first().selectOption('3840')
      await button('Trace still').scrollIntoViewIfNeeded()
      await shot('Path')
      await click('Close camera tools')
      await click('Workshop')
      const tab = (name) => page.locator('.workshop nav').getByRole('button', { name, exact: true }).click()
      await tab('Workholding')
      await click('Open vise')
      await shot('Fixture')
      await click('Close vise')
      await shot('Grip')
      await tab('Service')
      await clickSummary('Tool changer · sensor practice')
      await shot('Service')
      await page.keyboard.press('Escape')
      await camera('Cut', 1)
      await page.locator('.file-button').click()
      const text = [
        'O7913 (MILLING CHECK)',
        'G90 G17 G21 G40 G80 G54',
        'T1 M06',
        'S9500 M03',
        'G00 G43 H01 Z8.',
        'G00 X-38. Y-18.',
        'M09',
        'G01 Z-5. F360.',
        'G01 X0. F880.',
        'G01 X32. Y-18.',
        'G01 Y-12.',
        'G01 X-32.',
        'G01 Y-6.',
        'G01 X18.',
        'G00 Z6.',
        'M09',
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
        '18.000,-6.000,6.000',
      )
      await click('Pause')
      await status('Paused')
      await wait(1200)
      await camera('Cut', 4, 30, -18)
      await shot('Finish')
      await camera('Top', 4)
      await shot('Passes')
      await camera('Cut', 2, -33, 12)
      await shot('Chips')
      assert.deepEqual(errors, [])
      console.log(prefix, 'passed without console errors or external requests')
    } catch (error) {
      await mkdir('test-results', { recursive: true })
      await page.screenshot({ path: 'test-results/physical-v6-error.png' }).catch(() => {})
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
