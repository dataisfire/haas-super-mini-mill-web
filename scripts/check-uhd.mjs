import { chromium } from 'playwright'
import { readFile, mkdir } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
import assert from 'node:assert/strict'
const browser = await chromium.launch({
  channel: process.env.CHROME_CHANNEL || 'chrome',
  args: ['--enable-unsafe-swiftshader'],
})
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce' })
  page.setDefaultTimeout(60000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.goto(pathToFileURL(resolve('release/Super-Mini-Mill-Simulator.html')).href)
  await page.locator('.world[data-machine-cad="ready"]').waitFor()
  const click = (name) => page.getByRole('button', { name, exact: true }).first().click()
  await click('Hide pendant')
  await click('Inside')
  await page.waitForTimeout(950)
  await click('Camera and air tools')
  await page.locator('summary').filter({ hasText: 'Progressive path tracing' }).click()
  const choices = page.locator('.exposure select')
  await choices.nth(0).selectOption({ label: '4K UHD · 3840 × 2160' })
  await choices.nth(1).selectOption('1')
  const start = Date.now()
  await click('Trace still')
  const timer = setInterval(
    async () =>
      console.log(
        await page
          .locator('.exposure small')
          .innerText()
          .catch(() => ''),
      ),
    20000,
  )
  try {
    await page.getByRole('button', { name: 'Save traced PNG' }).waitFor({ timeout: 1200000 })
  } finally {
    clearInterval(timer)
  }
  const download = page.waitForEvent('download')
  await click('Save traced PNG')
  await mkdir('test-results', { recursive: true })
  const file = 'test-results/traced-v5-uhd.png'
  await (await download).saveAs(file)
  const png = await readFile(file)
  assert.equal(png.readUInt32BE(16), 3840)
  assert.equal(png.readUInt32BE(20), 2160)
  assert.ok(png.length > 500000)
  assert.deepEqual(errors, [])
  console.log('3840 × 2160 progressive PNG', png.length, 'bytes', (Date.now() - start) / 1000, 'seconds')
} finally {
  await browser.close()
}
