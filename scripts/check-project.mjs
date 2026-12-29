import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { chromium } from 'playwright'
import { preview } from 'vite'

const standalone = process.argv.includes('--standalone')
const out = 'test-results/projects'
await mkdir(out, { recursive: true })
const browser = await chromium.launch({
  channel: process.env.CHROME_CHANNEL || 'chrome',
  args: ['--enable-unsafe-swiftshader'],
})
try {
  const root = '.'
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
    await page.goto(url, { waitUntil: 'networkidle' })
    await status('Ready')
    await page.locator('.world[data-machine-cad="ready"]').waitFor()
    await page.evaluate(() => document.fonts.ready)
    await click('Hide pendant')
    if (process.argv.includes('--fine')) {
      await camera('Machine')
      await click('Camera and air tools')
      await page.getByLabel('Fine detail').check()
      const fine = page.waitForEvent('download', { timeout: 120000 })
      await click('Save PNG · 3840 px')
      const out = 'test-results/projects/fine.png'
      await (await fine).saveAs(out)
      const png = await (await import('node:fs/promises')).readFile(out)
      if (png.readUInt32BE(16) !== 3840) throw Error('Unexpected export width')
      console.log('Refractive glass export', png.readUInt32BE(16), png.readUInt32BE(20))
      await page.getByLabel('Fine detail').uncheck()
      await click('Close camera tools')
    }
    await camera('Inside')
    await click('Camera and air tools')
    await page.getByLabel('Depth of field').check()
    const photo = page.waitForEvent('download', { timeout: 90000 })
    await click('Save PNG · 2560 px')
    await (await photo).saveAs('test-results/projects/photo.png')
    console.log('Saved lens image')
    await click('Close camera tools')
    await click('Workshop')
    await page.locator('.workshop nav').getByRole('button', { name: 'Save / load', exact: true }).click()
    for (const name of ['Pocket A', 'Pocket B']) {
      await page.getByLabel('Project name').fill(name)
      await click('Save setup')
      await page.getByText('Setup saved on this device.').waitFor()
    }
    await page.getByLabel('Saved here').selectOption({ label: 'Pocket A' })
    await click('Load setup')
    await page.getByText('Loaded with Z retracted.').waitFor()
    const file = page.waitForEvent('download')
    await click('Export project')
    const path = await (await file).path()
    await page.getByLabel('Import project').setInputFiles(path)
    await page.getByText(/Imported with Z retracted/).waitFor()
    console.log('Two named jobs and portable round trip passed')
    assert.deepEqual(errors, [])
    console.log('Projects', 'passed without console errors or external requests')
  } catch (error) {
    await mkdir('test-results', { recursive: true })
    await page.screenshot({ path: 'test-results/project-error.png' }).catch(() => {})
    console.log(errors)
    throw error
  } finally {
    await context.close()
    await server?.close()
  }
} finally {
  await browser.close()
}
