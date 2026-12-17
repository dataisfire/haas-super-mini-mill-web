import { chromium } from 'playwright'
import assert from 'node:assert/strict'
import { preview } from 'vite'
import { mkdir } from 'node:fs/promises'
await mkdir('test-results', { recursive: true })
const server = await preview({ configFile: false, preview: { host: '127.0.0.1', port: 0 } })
const browser = await chromium.launch({
  channel: process.env.CHROME_CHANNEL,
  args: ['--enable-unsafe-swiftshader'],
})
try {
  const p = await browser.newPage({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' })
  const errors = []
  p.on('pageerror', (e) => errors.push(e.message))
  p.setDefaultTimeout(15000)
  await p.goto('http://127.0.0.1:' + server.httpServer.address().port, { waitUntil: 'networkidle' })
  const click = (name) => p.getByRole('button', { name, exact: true }).first().click()
  const open = async () => {
    await click('Machine specs')
    await click('Workshop')
  }
  const shot = async (name) => {
    if (name === 'Section' || name === 'Transparent') {
      let visible = false
      for (let i = 0; i < 10 && !visible; i++) {
        await p.waitForTimeout(300)
        const png = await p.screenshot({ clip: { x: 100, y: 260, width: 450, height: 400 } })
        visible = await p.evaluate(async (data) => {
          const img = await createImageBitmap(
            new Blob([Uint8Array.from(atob(data), (c) => c.charCodeAt(0))], { type: 'image/png' }),
          )
          const c = document.createElement('canvas')
          c.width = 40
          c.height = 40
          const ctx = c.getContext('2d')
          ctx.drawImage(img, 0, 0, 40, 40)
          img.close()
          return ctx.getImageData(0, 0, 40, 40).data.filter((v, i) => i % 4 === 0 && v < 170).length > 180
        }, png.toString('base64'))
      }
      assert.ok(visible, name + ' geometry missing')
    }
    await p.waitForTimeout(name === 'Section' ? 1800 : 550)
    await p.screenshot({ path: 'test-results/workshop-' + name + '.png' })
  }
  await p.locator('.speed select').selectOption('20')
  await open()
  await click('Check program and collisions')
  await p.getByText('No modeled collision detected').waitFor()
  await click('Simulate solid removal')
  await p.getByLabel('Section row').waitFor()
  await shot('volume')
  for (const action of ['Export report', 'Export inspection']) {
    const download = p.waitForEvent('download')
    await click(action)
    assert.equal(await (await download).failure(), null)
  }
  await click('Save profile')
  await click('Restore profile')
  await p.getByText('Profile restored.').waitFor({ state: 'attached' })
  await click('Soft jaws · Off')
  assert.equal(await p.getByRole('button', { name: /second vise/i }).count(), 0)
  await click('Close')
  await click('Inside')
  await shot('vise')
  for (const name of ['Probe G54 Z', 'Measure diameter', 'Calibrate OTS', 'Check tool length']) {
    await open()
    await click(name)
    await p.locator('.app-header .state').filter({ hasText: 'Ready' }).waitFor()
    console.log(name)
  }
  await open()
  for (const label of ['Transparent shell', 'Section through stock']) {
    await click(label + ' · Off')
    await shot(label.split(' ')[0])
    await open()
    await click(label + ' · On')
    await open()
  }
  await click('Record 3D view')
  await click('Cut')
  await p.waitForTimeout(800)
  await open()
  const pending = p.waitForEvent('download')
  await click('Stop and save video')
  const movie = await pending
  assert.equal(await movie.failure(), null)
  await p.setViewportSize({ width: 390, height: 844 })
  await shot('mobile')
  assert.ok(await p.locator('.spec-sheet').evaluate((e) => e.scrollWidth <= e.clientWidth + 2))
  await p.getByText('Training programs and drilling template').click()
  await click('Create drill row')
  await p.locator('.spec-sheet').waitFor({ state: 'detached' })
  assert.deepEqual(errors, [])
  console.log('Workshop checks passed')
} finally {
  await browser.close()
  server.httpServer.close()
}
