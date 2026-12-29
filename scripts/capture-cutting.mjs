// Pass the previous checkout (with dist/) to archive release comparisons.
// With no positional argument, run just the current web or offline build.
import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { chromium } from 'playwright'
import { preview } from 'vite'

const previous = process.argv[2]?.startsWith('--') ? null : process.argv[2]
const standalone = process.argv.includes('--standalone')
const publicURL = process.argv.find((a) => a.startsWith('--url='))?.slice(6)
const spray = process.argv.includes('--spray')
const flow = process.argv.includes('--flow')
const accuracy = process.argv.includes('--accuracy')
const realism = accuracy || process.argv.includes('--realism')
const series = accuracy ? 'accuracy' : realism ? 'realism' : flow ? 'flow' : spray ? 'spray' : 'cutting'
const out = previous
  ? 'docs/changes/' + series
  : 'test-results/' + series + (standalone ? '-offline' : publicURL ? '-live' : '')
await mkdir(out, { recursive: true })
const browser = await chromium.launch({
  channel: process.env.CHROME_CHANNEL || 'chrome',
  args: ['--enable-unsafe-swiftshader'],
})
try {
  for (const [prefix, root] of [...(previous ? [['main', previous]] : []), ['dev', '.']]) {
    const server =
      standalone || publicURL
        ? null
        : await preview({ root, configFile: false, preview: { host: '127.0.0.1', port: 0 } })
    const url =
      publicURL ||
      (standalone
        ? pathToFileURL(resolve('release/Super-Mini-Mill-Simulator.html')).href
        : 'http://127.0.0.1:' + server.httpServer.address().port + '/')
    try {
      const cases = realism
        ? ['slot', 'dry']
        : flow
          ? ['slot']
          : spray
            ? ['slot', 'clear', 'stopped']
            : ['dry', 'slot']
      for (const mode of cases) await exercise(prefix, url, mode)
    } finally {
      await server?.close()
    }
  }
} finally {
  await browser.close()
}

async function exercise(prefix, url, mode) {
  const wet = mode !== 'dry'
  const clear = mode === 'clear' || mode === 'stopped'
  const current = prefix === 'dev'
  const context = await browser.newContext({
    viewport: { width: 1280, height: 800 },
    reducedMotion: 'reduce',
  })
  const page = await context.newPage()
  const errors = []
  if (realism && current)
    await page.addInitScript(() => {
      const original = AudioContext.prototype.decodeAudioData
      AudioContext.prototype.decodeAudioData = function (...args) {
        const decoded = original.apply(this, args)
        decoded.then((buffer) => {
          window.decodedSeconds = buffer.duration
        })
        return decoded
      }
    })
  page.setDefaultTimeout(45000)
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error' || /WebGL: INVALID|shader error/i.test(m.text()))
      errors.push(m.text().slice(0, 2400))
  })
  page.on('request', (r) => {
    if (/^https?:/.test(r.url()) && !r.url().startsWith(url))
      errors.push('External request ' + r.url().slice(0, 180))
  })
  const click = (name) => page.getByRole('button', { name, exact: true }).first().click()
  const status = (label) => page.locator('.app-header .state').filter({ hasText: label }).waitFor()
  const wait = (ms) => page.waitForTimeout(ms)
  const camera = async (view, zoom = 0, dx = 0, dy = 0) => {
    await click(view)
    await wait(400)
    for (let k = 0; k < zoom; k++) await click('Zoom in')
    if (dx || dy) {
      await page.mouse.move(640, 398)
      await page.mouse.down()
      await page.mouse.move(640 + dx, 398 + dy, { steps: 10 })
      await page.mouse.up()
      await wait(1050)
    }
  }
  const shot = async (name) => {
    await page.mouse.move(1065, 192)
    await wait(960)
    await page.screenshot({ path: out + '/' + prefix + name + '.png' })
    console.log(prefix, name)
  }
  const read = async () => JSON.parse(await page.locator('.world').getAttribute('data-chips'))
  const deposited = (s) => Object.values(s.rest).reduce((sum, n) => sum + n, 0)
  try {
    await page.goto(url + '?chipStats', { waitUntil: 'networkidle' })
    await status('Ready')
    await page.locator('.world[data-machine-cad="ready"]').waitFor()
    await page.evaluate(() => document.fonts.ready)
    await click('Hide pendant')
    if (accuracy && wet) {
      await camera('Machine', 1, 42, 38)
      await shot('Shell')
      await camera('Inside', 1, -38, -10)
      await shot('Ways')
      await camera('SMTC', 1)
      await shot('Arm')
      await camera('Machine')
    }
    if (realism) {
      await click('Sound')
      if (!wet) {
        await click('Setup')
        await click('Brass')
        await shot('Alloys')
        await click('Open vise')
        await click('Replace and clamp')
      }
    }
    if (!wet && !realism) {
      await camera('Machine', 3, 214, -18)
      await shot('Left')
      await click('Side windows')
      await click('Open left window')
      await status('Window open')
      await wait(1300)
      await camera('Machine', 3, 214, -18)
      await shot('Raised')
      await click('Side windows')
      await click('Close left window')
      await status('Ready')
    }
    await camera('Cut', 1)
    await page.locator('.file-button').click()
    const text = [
      'O7913 (MILLING CHECK)',
      'G90 G17 G21 G40 G80 G54',
      'T1 M06',
      mode === 'stopped' ? 'M05' : flow ? 'S9500 M03' : 'S6200 M03',
      'G00 G43 H01 Z8.',
      clear ? 'G00 X0. Y-18. Z18.' : 'G00 X-38. Y-18.',
      ...(wet ? ['M08'] : []),
      ...(clear ? [] : ['G01 Z-5. F360.', 'G01 X0. F880.']),
      ...(wet ? [] : ['G00 Z18.']),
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
      wet && !clear ? '0.000,-18.000,-5.000' : '0.000,-18.000,18.000',
    )
    if (clear)
      await page.waitForFunction(() => JSON.parse(document.querySelector('.world').dataset.chips).drops > 0)
    await click('Pause')
    await status('Paused')
    await wait(1200)
    if (realism) {
      await camera('Cut', 4, 30, -18)
      await shot(wet ? 'Pool' : 'Finish')
      if (current) assert.ok(await page.evaluate(() => window.decodedSeconds > 2), 'Real CNC loop decodes')
      if (!wet) {
        await camera('Cut', 3, 0, 6)
        await shot('Chips')
      }
      if (wet) {
        await camera('Cut', 1)
        if (current || accuracy) await click('Camera and air tools')
        await shot('Tools')
        if (accuracy && !current) await click('Close camera tools')
        if (current) {
          await click('Macro cut')
          await click('0.1×')
          await click('Close camera tools')
          await wait(1000)
          await mkdir('test-results/realism', { recursive: true })
          await page.screenshot({ path: 'test-results/realism/macro.png' })
          await click('Camera and air tools')
          await click('Follow spindle')
          await click('1×')
          await click('Close camera tools')
          await wait(900)
          await page.screenshot({ path: 'test-results/realism/spindle.png' })
        }
        await camera('Inside')
        await shot('Lighting')
      }
    } else if (flow) {
      await camera('Cut', 4, 30, -18)
      await shot('Mist')
      await camera('Machine', 3)
      await shot('Glass')
      await camera('Cut', 1, -48, 44)
      await shot('Slots')
      await camera('Inside', 0, 50, 82)
      await page.mouse.move(640, 620)
      await page.mouse.down({ button: 'right' })
      await page.mouse.move(640, 232, { steps: 12 })
      await page.mouse.up({ button: 'right' })
      await wait(1100)
      await shot('Pan')
    } else if (clear) {
      await camera('Cut', 2, -26, 12)
      await shot(mode === 'stopped' ? 'Stopped' : 'Spinning')
    } else if (wet) {
      await shot('Flood')
      await camera('Cut', 2, -26, 12)
      await shot('Jet')
      if (spray) {
        await camera('Cut', 4, 30, -18)
        await shot('Impact')
      }
    } else {
      await shot('Dry')
      await camera('Cut', 1, -48, 44)
      await shot('Table')
      await camera('Inside', 0, 50, 82)
      await page.mouse.move(640, 620)
      await page.mouse.down({ button: 'right' })
      await page.mouse.move(640, 232, { steps: 12 })
      await page.mouse.up({ button: 'right' })
      await wait(1100)
      await shot('Pan')
    }
    if (current) {
      const stats = await read()
      console.log(wet ? 'Flood' : 'Dry', stats)
      assert.ok(
        stats.tris.split(' ').every((c) => +c.split(':')[1] > 0),
        'All eleven collision grids loaded',
      )
      if (flow) {
        assert.equal(stats.pressure, 1)
        assert.equal(stats.mist, 1)
        assert.ok(stats.slotCells > 0)
      }
      if (!clear) assert.ok(deposited(stats) > 0 && stats.rest.table > 0, 'Chips settle on the machine')
      if (wet) assert.ok(stats.drops > 0 && (clear || stats.rest.trough + stats.rest.enclosure > 0))
      else assert.equal(stats.drops + stats.runners, 0)
    }
    await click('Reset')
    await status('Ready')
    if (realism && wet) {
      await wait(2400)
      await camera('Cut', 3, 30, -18)
      await shot('Residue')
      if (current) {
        await click('Camera and air tools')
        await click('Air gun')
        await click('Close camera tools')
        await page.mouse.click(600, 480)
        await wait(400)
        await click('Camera and air tools')
        await click('Air gun')
        await click('Close camera tools')
      }
    }
    await click('Workshop')
    await page.locator('.workshop nav').getByRole('button', { name: 'Service', exact: true }).click()
    if (realism && wet) {
      if (accuracy) {
        const tab = (name) => page.locator('.workshop nav').getByRole('button', { name, exact: true }).click()
        if (current) {
          await page.getByText('Flood nozzle aim', { exact: true }).click()
          await page.getByLabel('Jet 1', { exact: true }).press('ArrowRight')
          await page.getByLabel('Jet 1', { exact: true }).scrollIntoViewIfNeeded()
        }
        await shot('Jets')
        if (current) {
          await page.getByText('Flood nozzle aim', { exact: true }).click()
          await page.getByText(/Probe diagnostics/).click()
          await page.getByLabel('Obstruct optical signal').check()
          await page.getByLabel('Obstruct optical signal').uncheck()
        }
        await shot('Probe')
        await tab('Workholding')
        if (current) {
          await click('Preview X flip · G55')
          await page.getByLabel(/Mill center relief/).fill('42')
        }
        await shot('Setup')
        await tab('Inspect')
        if (current) await page.getByText('Virtual gauges', { exact: true }).click()
        await shot('Gauge')
        await tab('Replay')
        await shot('Replay')
        await tab('Save / load')
        await shot('Projects')
        await tab('Service')
      }
      await shot('Service')
      if (current) {
        await page.getByLabel('Simulate impact damage').check()
        await page.getByLabel('Simulate impact damage').uncheck()
        await page.getByLabel('Apply growth to tool length').check()
        await page.getByLabel('Apply growth to tool length').uncheck()
      }
    }
    if (realism && !wet && current) {
      await page.getByRole('button', { name: 'Unload to hand rack' }).click({ timeout: 10000 })
      await page.getByRole('button', { name: 'Load from hand rack' }).click({ timeout: 10000 })
      await page.getByRole('button', { name: 'Unload to hand rack' }).waitFor({ timeout: 5000 })
    }
    await click('Clear chips and coolant')
    await click('Close')
    await wait(950)
    if (current) {
      const stats = await read()
      assert.equal(stats.drops + stats.runners + stats.flying + deposited(stats), 0)
      if (flow) assert.equal(stats.pressure + stats.mist + stats.slotCells, 0)
      console.log('Service cleared airborne and deposited chips and coolant')
    }
    if (realism && current && !wet) {
      await page.setViewportSize({ width: 390, height: 844 })
      await click('Camera and air tools')
      await click('Macro cut')
      const box = await page.locator('.lens-panel').boundingBox()
      assert.ok(box.x >= 0 && box.x + box.width <= 390)
      await page.screenshot({ path: 'test-results/realism/mobile.png' })
    }
    assert.deepEqual(errors, [])
  } catch (err) {
    console.error(errors)
    await mkdir('test-results', { recursive: true })
    await page.screenshot({ path: 'test-results/' + series + '-error.png' }).catch(() => {})
    throw err
  } finally {
    await context.close()
  }
}
