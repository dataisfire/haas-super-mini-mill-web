import { chromium } from 'playwright'
import { preview } from 'vite'
import { mkdir } from 'node:fs/promises'

const collab = process.argv.includes('--collab')
const destination = collab ? 'docs/changes/eugene-merge' : 'docs/changes/eugene-captures'
await mkdir(destination, { recursive: true })
const browser = await chromium.launch({
  channel: process.env.CHROME_CHANNEL || 'chrome',
  args: ['--enable-unsafe-swiftshader'],
})
try {
  for (const [prefix, root] of [
    ['main', 'tmp/eugene/baseline'],
    ['dev', '.'],
  ]) {
    const server = await preview({ root, configFile: false, preview: { host: '127.0.0.1', port: 0 } })
    const context = await browser.newContext({
      viewport: { width: 1280, height: 800 },
      reducedMotion: 'reduce',
    })
    try {
      const page = await context.newPage()
      page.on('pageerror', (error) => {
        throw error
      })
      const click = (name) => page.getByRole('button', { name, exact: true }).first().click()
      const shot = async (view) => {
        await page.waitForTimeout(1000)
        await page.screenshot({ path: destination + '/' + prefix + view + '.png' })
      }
      page.on('console', (m) => {
        if (m.type() === 'error') throw new Error(m.text())
      })
      await page.goto('http://127.0.0.1:' + server.httpServer.address().port, { waitUntil: 'networkidle' })
      await page.locator('.app-header .state').filter({ hasText: 'Ready' }).waitFor()
      if (prefix === 'dev') await page.locator('.world[data-machine-cad="ready"]').waitFor({ timeout: 30000 })
      await page.evaluate(() => document.fonts.ready)
      await page.waitForTimeout(1500)
      await page.screenshot({ path: destination + '/' + prefix + 'Machine.png' })
      await page.getByRole('button', { name: 'Hide pendant', exact: true }).click()
      for (const view of ['Inside', 'SMTC', 'Top']) {
        await page.getByRole('button', { name: view, exact: true }).click()
        await page.waitForTimeout(700)
        await page.screenshot({ path: destination + '/' + prefix + view + '.png' })
      }
      await page.getByRole('button', { name: 'Workshop', exact: true }).click()
      for (const tab of ['Tooling', 'VPS']) {
        // Match the physical tool number even when a new setup supplies different cutters.
        await page.locator('.workshop nav').getByRole('button', { name: tab, exact: true }).click()
        if (collab && tab === 'Tooling')
          await page.locator('.workshop .job-fields select').first().selectOption('11')
        await page.waitForTimeout(300)
        await page.screenshot({ path: destination + '/' + prefix + tab + '.png' })
      }
      if (collab) {
        await click('Close')
        await click('Cut')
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
        await page.locator('.app-header .state').filter({ hasText: 'Paused' }).waitFor()
        await shot('Flood')
        await click('Inside')
        await shot('Wall')
        await click('Machine')
        for (let i = 0; i < 4; i++) await click('Zoom in')
        await shot('Glass')
      }
      if (collab) {
        // Reload into a clean session so the slot program leaves no active modal state.
        await page.reload({ waitUntil: 'networkidle' })
        await page.locator('.app-header .state').filter({ hasText: 'Ready' }).waitFor()
        if (prefix === 'dev') await page.locator('.world[data-machine-cad="ready"]').waitFor()
        if (!(await page.locator('.key[data-name="MDI"]').first().isVisible())) await click('Show pendant')
        await click('Machine')
        await click('MDI')
        await page.keyboard.type('S6000')
        await click('FWD')
        await click('25% RAPID')
        await click('+10% SPINDLE')
        await page.locator('.pane.spindle .lcd-data > div').first().filter({ hasText: '6600 RPM' }).waitFor()
        await shot('Overrides')
      }
      console.log(prefix + ' matching camera states captured')
    } finally {
      await context.close()
      await server.close()
    }
  }
} finally {
  await browser.close()
}
