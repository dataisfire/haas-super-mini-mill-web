import { chromium } from 'playwright'
import { preview } from 'vite'
import { mkdir } from 'node:fs/promises'

const destination = 'docs/changes/eugene-captures'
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
        await page.locator('.workshop nav').getByRole('button', { name: tab, exact: true }).click()
        await page.waitForTimeout(300)
        await page.screenshot({ path: destination + '/' + prefix + tab + '.png' })
      }
      console.log(prefix + ': Machine, Inside, SMTC, Top, Tooling and VPS captured')
    } finally {
      await context.close()
      await server.close()
    }
  }
} finally {
  await browser.close()
}
