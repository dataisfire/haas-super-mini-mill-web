import { strict as assert } from 'node:assert'
import { mkdir, readFile, readdir, stat } from 'node:fs/promises'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { chromium } from 'playwright'
import { preview } from 'vite'
import { advanced } from './advanced.mjs'
import { collab } from './collab.mjs'

const offline = process.argv.includes('--standalone')
const remoteUrl = process.argv.find((arg) => arg.startsWith('--url='))?.slice(6)
const file = 'release/Super-Mini-Mill-Simulator.html'
await stat(offline ? file : 'dist/index.html')
await mkdir('test-results', { recursive: true })
const server =
  offline || remoteUrl ? null : await preview({ configFile: false, preview: { host: '127.0.0.1', port: 0 } })
const url =
  remoteUrl ||
  (offline ? pathToFileURL(file).href : 'http://127.0.0.1:' + server.httpServer.address().port + '/')
const errors = []
const browser = await chromium.launch({
  channel: process.env.CHROME_CHANNEL || undefined,
  args: ['--enable-unsafe-swiftshader', '--disable-dev-shm-usage'],
})
const labeled = (page, name) => page.getByRole('button', { name, exact: true })
const button = (page, name) => labeled(page, name).first().click()
const screen = (page) => page.locator('.metal-face .lcd')
const status = (page) => page.locator('.app-header .state')
const waitStatus = (page, value) => status(page).filter({ hasText: value }).waitFor()
const shot = async (page, name) => {
  await page.screenshot({
    path: 'test-results/' + (offline ? 'offline-' : remoteUrl ? 'live-' : '') + name + '.png',
  })
}
async function checkScreens(page) {
  for (const key of [
    'CURRENT COMMANDS',
    'DIAGNOSTIC',
    'POSITION',
    'OFFSET',
    'OFFSET',
    'LIST PROGRAM',
    'SETTING',
    'ALARMS',
    'GRAPHICS',
    'MEMORY',
  ]) {
    await page.locator('button.key[data-name="' + key + '"]').click()
    if (key === 'SETTING') {
      assert.equal(await screen(page).locator('[data-setting]').count(), 6)
      assert.doesNotMatch(await screen(page).innerText(), /Change stock|Setup/)
    }
    const clipped = await page
      .locator('.bezel .display-content')
      .evaluate((el) => el.scrollHeight > el.clientHeight + 1 || el.scrollWidth > el.clientWidth + 1)
    assert.equal(clipped, false, 'Clipped LCD screen: ' + key)
  }
}
async function open(options) {
  const page = await browser.newPage(options)
  page.setDefaultTimeout(20000)
  page.on('pageerror', (e) => errors.push(String(e)))
  page.on('console', (msg) => {
    if (msg.type() === 'error' || /WebGL: INVALID|shader error/i.test(msg.text())) errors.push(msg.text())
  })
  page.on('websocket', (socket) => errors.push('Unexpected WebSocket ' + socket.url()))
  await page.route('**/*', async (route) => {
    const target = route.request().url()
    if ((offline && target === url) || (!offline && target.startsWith(url))) return route.continue()
    errors.push('Unexpected request ' + target)
    await route.abort()
  })
  if (offline) await page.context().setOffline(true)
  await page.goto(url, { waitUntil: 'networkidle' })
  await waitStatus(page, 'Ready')
  await page.locator('.world[data-machine-cad="ready"]').waitFor({ timeout: 30000 })
  await page.evaluate(() => document.fonts.ready)
  assert.ok(await page.locator('.world canvas').evaluate((el) => !!el.getContext('webgl2')))
  assert.equal(await page.locator('.view-error').count(), 0)
  assert.ok((await page.locator('.keypad button').count()) > 120)
  return page
}
async function machineChecks(page) {
  const click = (name) => button(page, name)
  const restore = async () => {
    await click('Settings')
    await click('Restore machine and stock')
    await click('Restore setup')
    await waitStatus(page, 'Ready')
  }
  await restore()
  await click('SETTING')
  const set9 = screen(page).locator('[data-setting="9"]')
  assert.equal(await set9.locator('b').textContent(), 'MM')
  await set9.click()
  assert.equal(await set9.locator('b').textContent(), 'INCH')
  await set9.click()
  await shot(page, 'settings')
  await click('PROGRAM')
  await click('Machine specs')
  const sheet = page.locator('.spec-sheet')
  const spindle = sheet.getByLabel('Spindle')
  const units = sheet.getByLabel('Control units')
  const machine = () => sheet.locator('.spec-axis output').allTextContents()
  assert.deepEqual(await machine(), ['-203.200', '-155.300', '-168.600'])
  assert.equal(await spindle.inputValue(), '10000')
  await shot(page, 'specs')
  await units.selectOption('in')
  assert.deepEqual(await machine(), ['-8.0000', '-6.1142', '-6.6378'])
  assert.deepEqual(await page.locator('.dro div span').allTextContents(), ['0.0000', '0.0000', '2.7559'])
  await spindle.selectOption('15000')
  await click('Tool changer')
  assert.equal(await sheet.locator('.spec-pockets > div').count(), 30)
  await click('Haas sources')
  assert.ok((await sheet.locator('a[href^="https://"]').count()) >= 7)
  const pdfLinks = await sheet
    .locator('a[href^="./references/"]')
    .evaluateAll((links) => links.map((a) => a.href))
  const localFiles = offline ? await readdir('release/references').catch(() => []) : []
  const expectedLinks = [
    ['Haas-Mill-Operators-Manual-96-8210-V.pdf', 6],
    ['Mini-Mill-Redefined.pdf', 1],
    ['SMINIMILL-Layout-2024-01.pdf', 1],
    ['SMM-Torque-2023-11.pdf', 1],
    ['Renishaw-OMP40-2.pdf', 1],
    ['Renishaw-OTS.pdf', 1],
    ['Renishaw-OTS-Guide.pdf', 2],
  ].filter(([file]) => localFiles.includes(file))
  assert.equal(
    pdfLinks.length,
    expectedLinks.reduce((sum, [, n]) => sum + n, 0),
  )
  if (pdfLinks.length) {
    for (const [filename, n] of expectedLinks) {
      const links = pdfLinks.filter((href) => href.split('#')[0].endsWith('/' + filename))
      assert.equal(new Set(links).size, n)
      const pdf = await readFile(fileURLToPath(links[0]))
      assert.equal(pdf.toString('ascii', 0, 5), '%PDF-')
      assert.ok(pdf.length > 100000)
    }
    await shot(page, 'references')
    console.log(`All ${pdfLinks.length} links to ${expectedLinks.length} local reference PDFs resolve`)
  }
  await click('Close')
  await click('MDI')
  await page.keyboard.type('S12000')
  await click('FWD')
  await waitStatus(page, 'Spindle on')
  await screen(page).getByText('12000 RPM', { exact: true }).first().waitFor()
  await click('Machine specs')
  assert.ok(await spindle.isDisabled())
  assert.ok(await units.isDisabled())
  await click('Close')
  await click('STOP')
  await waitStatus(page, 'Ready')
  await click('Machine specs')
  await spindle.selectOption('10000')
  await units.selectOption('mm')
  await click('Tool changer')
  await click('View SMTC cutaway')
  await click('CURRENT COMMANDS')
  await click('Tool Table')
  const pockets = screen(page).locator('[data-pocket]')
  const last = pockets.last()
  assert.equal(await pockets.count(), 30)
  assert.equal(await last.locator('b').textContent(), 'T31')
  await page.locator('.speed select').selectOption('0.5')
  await page.keyboard.type('P30')
  await click('ATC FWD')
  await waitStatus(page, 'Tool change')
  await page.waitForTimeout(3000)
  await click('FEED HOLD')
  await waitStatus(page, 'Paused')
  assert.equal(await last.getAttribute('class'), 'station')
  assert.equal(await last.locator('b').textContent(), 'T31')
  await page.waitForTimeout(450)
  await shot(page, 'changer')
  await page.locator('.speed select').selectOption('20')
  await click('CYCLE START')
  await waitStatus(page, 'Ready')
  assert.equal(await last.locator('b').textContent(), 'T01')
  assert.equal(await screen(page).locator('.pocket-header strong').textContent(), 'Spindle T31')
  await restore()
  await page.locator('.file-button').click()
  await page.getByText('O01005.nc', { exact: true }).first().click()
  await click('Inside')
  await click('GRAPHICS')
  const view = await screen(page).locator('.graphics-view svg').getAttribute('viewBox')
  const [, , width, height] = view.split(' ').map(Number)
  assert.ok(width > 406.4 && height > 355.6)
  await page.waitForTimeout(800)
  await shot(page, 'travel')
  await click('PROGRAM')
  await click('CYCLE START')
  await waitStatus(page, 'Complete')
  assert.deepEqual(await page.locator('.dro div span').allTextContents(), ['0.000', '0.000', '70.000'])
  await restore()
  await click('Machine specs')
  await click('Measure tool length with OTS')
  await waitStatus(page, 'Ready')
  await click('Machine specs')
  await page.getByRole('status').filter({ hasText: 'T1 measured' }).waitFor()
  await click('Close')
  await click('MDI')
  await page.keyboard.type('T5')
  await click('ATC FWD')
  await waitStatus(page, 'Ready')
  await click('Machine specs')
  await units.selectOption('in')
  await click('Measure tool length with OTS')
  await waitStatus(page, 'Ready')
  await click('Machine specs')
  await page.getByRole('status').filter({ hasText: 'T5 measured' }).waitFor()
  assert.match(await page.getByRole('status').filter({ hasText: 'T5 measured' }).innerText(), /3.7008 in/)
  await units.selectOption('mm')
  await click('Close')
  await restore()
  console.log('Travel, units, spindle, magazine and metric/inch OTS measurement passed')
}
async function desktop() {
  const page = await open({ viewport: { width: 1440, height: 900 } })
  const click = (name) => button(page, name)
  const has = (text) => screen(page).getByText(text, { exact: true }).first().waitFor()
  const xyz = async () => page.locator('.dro div span').allTextContents()
  const speed = (n) => page.locator('.speed select').selectOption(String(n))
  assert.deepEqual(await xyz(), ['0.000', '0.000', '70.000'])
  await click('Guide')
  for (const name of ['First cut', 'Setup', 'Programs', 'Workshop', 'Shortcuts']) {
    await labeled(page.getByRole('dialog'), name).click()
  }
  await click('Close')
  for (const name of ['Inside', 'SMTC', 'Cut', 'Top', 'Machine']) {
    await click(name)
    await page.waitForTimeout(650)
    assert.equal(await page.locator('.view-error').count(), 0)
  }
  await click('Sound')
  assert.equal(await labeled(page, 'Sound').getAttribute('aria-pressed'), 'true')
  await click('Sound')
  await shot(page, 'desktop')
  console.log('Loaded ' + (offline ? 'offline HTML' : 'local production build') + ' with WebGL 2')
  if (!offline) {
    // Picking the in-scene LCD and keyboard opens their respective enlarged controls.
    await page.mouse.click(471, 419)
    await page.getByRole('dialog', { name: 'Control display' }).waitFor()
    await click('Close')
    await page.mouse.click(469, 481)
    await page.getByRole('dialog', { name: 'Expanded keypad' }).waitFor()
    await click('Close')
  }
  await click('CYCLE START')
  await waitStatus(page, 'Running')
  await page.locator('.lcd-data').getByText('4800 RPM').first().waitFor()
  await click('FEED HOLD')
  await waitStatus(page, 'Paused')
  const before = await xyz()
  await page.waitForTimeout(950)
  assert.deepEqual(await xyz(), before)
  await shot(page, 'feed-hold')
  await click('Setup')
  assert.match(await page.locator('.setup-reason').innerText(), /Paused/)
  assert.ok(await labeled(page, 'Open vise').isDisabled())
  assert.ok(await labeled(page, 'Replace and clamp').isDisabled())
  await shot(page, 'setup-held')
  await click('Cancel')
  assert.deepEqual(await xyz(), before)
  await speed(20)
  await click('CYCLE START')
  await waitStatus(page, 'Complete')
  await click('Top')
  await page.waitForTimeout(1200)
  await shot(page, 'pocket')
  assert.deepEqual(await xyz(), ['0.000', '0.000', '70.000'])
  await has('Tool 02')
  await click('Measure surface')
  const box = await page.locator('.world canvas').boundingBox()
  const probe = async (dx) => page.mouse.click(box.x + box.width / 2 + dx, box.y + box.height / 2)
  await probe(0)
  await page
    .locator('.probe')
    .getByText(/Z -5.00/)
    .waitFor()
  await probe(180)
  await page
    .locator('.probe')
    .getByText(/ΔZ 5.00/)
    .waitFor()
  await page.waitForTimeout(500)
  await shot(page, 'measurement')
  await click('End measurement')
  await click('Setup')
  const cm3 = await page.locator('.removed-volume').innerText()
  assert.ok(parseFloat(cm3.match(/[0-9.]+/)[0]) > 20, cm3)
  assert.ok(await labeled(page, 'Replace and clamp').isDisabled())
  await click('Open vise')
  await click('Back to 3D')
  await waitStatus(page, 'Vise open')
  await click('CYCLE START')
  await waitStatus(page, 'Vise open')
  await shot(page, 'vise-open')
  await click('Setup')
  await click('Close vise')
  assert.equal(await page.locator('.removed-volume').innerText(), cm3)
  await click('Open vise')
  await click('Replace and clamp')
  await waitStatus(page, 'Ready')
  console.log('Cut the complete pocket and four holes, feed hold/resume and stock change passed:', cm3)
  await click('MDI')
  await page.keyboard.type('G90 G00 X12 Y-20 Z40')
  await page.keyboard.press('Enter')
  await click('CYCLE START')
  await waitStatus(page, 'Ready')
  assert.deepEqual(await xyz(), ['12.000', '-20.000', '40.000'])
  await click('HANDLE JOG')
  await click('.01 10.')
  await page.getByRole('slider').hover()
  await page.mouse.wheel(0, -100)
  await page.locator('.dro div span').getByText('12.100').first().waitFor()
  await click('OFFSET')
  await click('OFFSET')
  await page.locator('.offsets tbody tr').first().locator('td').first().click()
  await page.keyboard.type('-202.7')
  await page.keyboard.press('Enter')
  await has('-202.700')
  assert.equal((await xyz())[0], '11.600')
  await click('Setup')
  const width = page.getByLabel('X width')
  const height = page.getByLabel('Z height')
  await width.fill('0')
  assert.match(await page.locator('.setup-reason').innerText(), /40–240/)
  await width.fill('181.3')
  await page.getByLabel('Y depth').fill('94.2')
  await height.fill('80')
  assert.match(await page.locator('.setup-reason').innerText(), /Tool overlaps the new stock/)
  await click('Cancel')
  await click('Setup')
  assert.equal(await width.inputValue(), '160')
  assert.equal(await height.inputValue(), '32')
  await width.fill('181.3')
  await page.getByLabel('Y depth').fill('94.2')
  await height.fill('40')
  await click('Brass')
  assert.match(await page.locator('.stock-center code').innerText(), /X -0.500.*Z \+8.000/)
  await click('Open vise')
  await shot(page, 'setup')
  await click('Replace and clamp')
  assert.deepEqual(await xyz(), ['11.600', '-20.000', '40.000'])
  await has('-202.700')
  await has('-338.600')
  await click('GRAPHICS')
  const shape = page.locator('.graphics-view svg rect').first()
  assert.equal(await shape.getAttribute('width'), '181.3')
  assert.equal(await shape.getAttribute('height'), '94.2')
  await click('Setup')
  assert.match(await page.locator('.mounted strong').innerText(), /Brass.*181.3 × 94.2 × 40/)
  await click('Standard stock')
  assert.equal(await width.inputValue(), '160')
  await click('Cancel')
  await click('PROGRAM')
  console.log('Variable stock, vise, collision, cancellation and independent offsets passed')
  await click('EMERGENCY STOP')
  await waitStatus(page, 'E-stop')
  await click('CYCLE START')
  await waitStatus(page, 'E-stop')
  await click('EMERGENCY STOP')
  await waitStatus(page, 'Alarm')
  await click('RESET')
  await waitStatus(page, 'Ready')
  console.log('MDI, jog wheel, offset, latched stop and recovery passed')
  await click('Settings')
  await click('Restore machine and stock')
  await click('Restore setup')
  assert.deepEqual(await xyz(), ['0.000', '0.000', '70.000'])
  await has('Tool 01')
  await page.locator('.file-button').click()
  await page.getByText('O01004.nc', { exact: true }).first().click()
  await click('Top')
  await click('Toolpath')
  await click('CYCLE START')
  await waitStatus(page, 'Complete')
  await has('Tool 03')
  await page.waitForTimeout(700)
  await shot(page, 'frame')
  await click('Toolpath')
  console.log('Restored the setup and completed the cutter compensation example')
  await machineChecks(page)
  if (offline) {
    await page.close()
    return
  }
  await click('POWER OFF')
  await waitStatus(page, 'Power off')
  await click('POWER ON')
  await waitStatus(page, 'Not homed')
  await click('POWER UP')
  await waitStatus(page, 'Ready')
  await click('POSITION')
  await labeled(screen(page), 'Machine').click()
  assert.deepEqual(await page.locator('.axis-read span').allTextContents(), ['0.000', '0.000', '0.000'])
  await click('Open door')
  await waitStatus(page, 'Door open')
  await click('CYCLE START')
  await waitStatus(page, 'Door open')
  await page.waitForTimeout(1000)
  await shot(page, 'open')
  await click('Close door')
  await page.waitForTimeout(1200)
  await click('MEMORY')
  await page.locator('.file-button').click()
  await page
    .locator('input[type=file]')
    .setInputFiles({ name: 'test.nc', mimeType: 'text/plain', buffer: Buffer.from('O1234\nG00 X1000\nM30') })
  await page.locator('.validation.invalid').waitFor()
  await page.getByRole('textbox', { name: 'G-code' }).fill('O1234\nG90 G54 G00 X2. Y0.\nG43 H02 Z50.\nM30')
  await page.locator('.validation.valid').waitFor()
  await shot(page, 'editor')
  await click('Save copy and select')
  assert.equal(await page.locator('.file-button b').textContent(), 'test.nc')
  await waitStatus(page, 'Ready')
  const held = await xyz()
  await click('GRAPHICS')
  await page.locator('.graphics-view svg path').first().waitFor()
  await click('CYCLE START')
  await waitStatus(page, 'Ready')
  assert.deepEqual(await xyz(), held)
  await click('PROGRAM')
  await click('SINGLE BLOCK')
  await click('CYCLE START')
  await waitStatus(page, 'Paused')
  assert.equal((await xyz())[0], '2.000')
  await click('SINGLE BLOCK')
  await click('CYCLE START')
  await waitStatus(page, 'Complete')
  assert.equal((await xyz())[2], '50.000')
  await click('Expand display')
  await page.locator('.expanded-lcd').waitFor()
  await click('Close')
  await page.reload({ waitUntil: 'networkidle' })
  await click('LIST PROGRAM')
  await has('test.nc')
  await checkScreens(page)
  await page.setViewportSize({ width: 1280, height: 720 })
  await click('MEMORY')
  await shot(page, 'laptop')
  await page.close()
  console.log(
    'Power up, homing, door hold, file validation, editing, graphics, single block and storage passed',
  )
}
async function mobile() {
  const page = await open({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })
  const tap = (name) => labeled(page, name).first().tap()
  await shot(page, 'phone')
  await tap('Machine specs')
  for (const tab of ['Machine', 'Tool changer', 'Haas sources']) {
    await labeled(page.locator('.spec-sheet'), tab).tap()
    const fit = await page.locator('.spec-sheet').evaluate((el) => el.scrollWidth <= el.clientWidth + 1)
    assert.ok(fit, 'Clipped machine specs on phone: ' + tab)
    if (tab === 'Tool changer') await shot(page, 'phone-changer')
  }
  await tap('Close')
  await tap('Setup')
  await page.getByLabel('Z height').fill('36')
  await tap('Steel')
  await tap('Open vise')
  await shot(page, 'phone-setup')
  await tap('Replace and clamp')
  await tap('Setup')
  assert.match(await page.locator('.mounted strong').innerText(), /Steel.*160 × 100 × 36/)
  await tap('Cancel')
  await tap('Machine')
  await page.locator('.speed select').selectOption('0.25')
  await tap('Side windows')
  await tap('Open right window')
  await waitStatus(page, 'Window open')
  for (const [width, height] of [
    [390, 844],
    [320, 568],
    [366, 740],
    [486, 800],
    [621, 820],
    [700, 716],
    [768, 1024],
    [956, 720],
    [1024, 768],
  ]) {
    await page.setViewportSize({ width, height })
    const fits = await page.locator('.app-header').evaluate((header) => {
      const pill = header.querySelector('.state').getBoundingClientRect()
      const nav = header.querySelector('.utilities').getBoundingClientRect()
      return (
        pill.bottom <= header.getBoundingClientRect().bottom &&
        pill.right < nav.left &&
        nav.right <= innerWidth
      )
    })
    assert.ok(fits, 'Clipped header with the right window raised at ' + width)
    const covered = await page.locator('.view-tools button').evaluateAll((buttons) =>
      buttons
        .filter((button) => {
          const { x, y, width, height } = button.getBoundingClientRect()
          return !button.contains(document.elementFromPoint(x + width / 2, y + height / 2))
        })
        .map((button) => button.getAttribute('aria-label')),
    )
    assert.deepEqual(covered, [], 'Covered controls at ' + width + '×' + height)
  }
  await page.setViewportSize({ width: 390, height: 844 })
  await tap('Side windows')
  await tap('Close right window')
  await waitStatus(page, 'Ready')
  await page.locator('.speed select').selectOption('1')
  console.log('Touch window controls and header clearance passed at nine widths')
  await tap('Expand keypad')
  const modal = page.getByRole('dialog')
  await labeled(modal, 'HANDLE JOG').tap()
  await tap('Jog')
  await labeled(modal, '+Z').tap()
  await shot(page, 'phone-jog')
  assert.ok(parseFloat(await modal.locator('.axis-read').nth(2).locator('span').textContent()) > 70)
  await tap('Close')
  await checkScreens(page)
  for (const [width, height] of [
    [375, 667],
    [768, 1024],
    [1024, 768],
    [844, 390],
    [667, 375],
  ]) {
    await page.setViewportSize({ width, height })
    await page.waitForTimeout(200)
    const data = await page.evaluate(() => ({
      width: document.documentElement.scrollWidth,
      screen: document.querySelector('.bezel').getBoundingClientRect().width,
      keys: document.querySelector('.keypad').getBoundingClientRect().width,
      machine: document.querySelector('.world canvas').getBoundingClientRect().height,
    }))
    assert.ok(data.width <= width + 1, JSON.stringify(data))
    assert.ok(data.screen > 196 && data.keys > 196 && data.machine > 200, JSON.stringify(data))
    await shot(page, width + 'x' + height)
    await tap('Setup')
    await shot(page, 'setup-' + width + 'x' + height)
    const fits = await page
      .locator('.modal-setup')
      .evaluate((el) => el.scrollHeight <= el.clientHeight + 1 && el.scrollWidth <= el.clientWidth + 1)
    assert.ok(fits, 'Setup controls clipped at ' + width + 'x' + height)
    await tap('Cancel')
    if (width === 667 || height === 1024) {
      await tap('Hide pendant')
      const stop = await page.locator('.stop-cover').boundingBox()
      const dro = await page.locator('.dro').boundingBox()
      assert.ok(!dro || dro.x + dro.width < stop.x)
      assert.ok((await page.locator('.world canvas').boundingBox()).height > 200)
      await tap('Show pendant')
    }
  }
  await page.close()
  console.log('Touch and responsive layout checks passed')
}
async function workshop() {
  const page = await open({ viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce' })
  const click = (name) => button(page, name)
  await click('CURRENT COMMANDS')
  await page.locator('.lcd-tabs').getByText('Timers', { exact: true }).click()
  await page.getByText('Timers and Counters', { exact: true }).waitFor()
  await click('PROGRAM')
  await page.evaluate(() => {
    const original = AudioContext.prototype.createOscillator
    window.voices = 0
    AudioContext.prototype.createOscillator = function () {
      window.voices++
      return original.call(this)
    }
  })
  await click('Sound')
  await page.locator('.speed select').selectOption('10')
  await click('Hide pendant')
  await click('Setup')
  await page.getByLabel('Import STEP').setInputFiles('tests/bore-32.step')
  await page.getByText(/internal layers retained/).waitFor()
  await page.getByLabel('STEP top projection').waitFor()
  await shot(page, 'step-preview')
  await click('Open vise')
  await click('Replace and clamp')
  await page.waitForTimeout(600)
  await shot(page, 'imported')
  await click('Machine specs')
  await page.getByLabel('Probe cycle').selectOption('bore')
  await click('Run probe cycle')
  await waitStatus(page, 'Ready')
  await click('Machine specs')
  const report = await page.getByRole('status').filter({ hasText: 'G54 X' }).innerText()
  console.log('STEP probe', report)
  assert.match(report, /Ø 32\.000 mm/)
  await click('Close')
  await click('Start cycle')
  await waitStatus(page, 'Complete')
  await shot(page, 'machined-step')
  assert.ok(await page.evaluate(() => window.voices > 3), 'Expected spindle and exchange audio voices')
  await page.close()
}
async function vpsIntegration() {
  const page = await open({ viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce' })
  try {
    await button(page, 'Workshop')
    await page.locator('.workshop nav').getByRole('button', { name: 'VPS', exact: true }).click()
    await page.locator('.vd-list tr').filter({ hasText: /^VPS/ }).dblclick()
    await page
      .locator('.vd-list tr')
      .filter({ hasText: /Face Milling/i })
      .dblclick()
    await page.getByRole('button', { name: /Generate Gcode/ }).click()
    await button(page, 'Output to MDI')
    await page.locator('.vps-message').filter({ hasText: 'VPS code is in MDI' }).waitFor()
    await button(page, 'Close')
    assert.match(await screen(page).innerText(), /FACE MILLING/)
    await shot(page, 'vps-mdi')
    console.log('VPS directory, face-milling form and generated MDI program passed')
  } finally {
    await page.close()
  }
}
try {
  if (process.argv.includes('--collab')) await collab(open, shot)
  else if (process.argv.includes('--vps')) await vpsIntegration()
  else if (process.argv.includes('--advanced')) await advanced(open, shot)
  else {
    await vpsIntegration()
    await workshop()
    await desktop()
    if (!offline) await mobile()
  }
  assert.deepEqual(errors, [])
  console.log('No browser errors or external network requests')
} finally {
  await browser.close()
  if (server) await server.close()
  if (errors.length) console.error(errors)
}
