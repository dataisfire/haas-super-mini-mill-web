// Build this checkout and the preceding release with "npm run standalone".
// node scripts/capture-proveout.mjs tmp/Verification.html [output folder] [group] [main|dev]
import { chromium } from 'playwright'
import { pathToFileURL } from 'node:url'
import { mkdir } from 'node:fs/promises'
const [, , baseline, dir = 'tmp/proveout', only, prefix] = process.argv
if (!baseline) throw Error('Supply the standalone HTML for 5cf41f9.')
await mkdir(dir, { recursive: true })
const browser = await chromium.launch({
  channel: process.env.CHROME_CHANNEL || undefined,
  args: ['--enable-unsafe-swiftshader'],
})
async function capture(file, version, group, sequence) {
  if ((only && only !== 'all' && only !== group) || (prefix && prefix !== version)) return
  const p = await browser.newPage({
    viewport: { width: 1280, height: 800 },
    reducedMotion: 'reduce',
    offline: true,
  })
  try {
    p.setDefaultTimeout(18000)
    const errors = []
    p.on('pageerror', (error) => errors.push(error.message))
    const click = (name, area = p) => area.getByRole('button', { name, exact: true }).first().click()
    const shot = async (name, ms = 375) => {
      await p.mouse.move(1, 1)
      await p.waitForTimeout(ms)
      const path = dir + '/' + version + name + '.png'
      await p.screenshot({ path })
      console.log(path)
    }
    const state = (value) =>
      p.locator('.app-header .state').filter({ hasText: value }).waitFor({ timeout: 60000 })
    const pane = p.locator('.workshop-pane')
    const nav = (name) => click(name, p.locator('.workshop nav'))
    const show = async (name) => {
      await click('Workshop')
      await nav(name)
    }
    const text = (value) => pane.getByText(value).first().waitFor({ timeout: 30000 })
    const run = async () => {
      await p.locator('.speed select').selectOption('20')
      await click('Start cycle')
      await state('Complete')
    }
    await p.goto(pathToFileURL(file).href, { waitUntil: 'networkidle' })
    await state('Ready')
    await p.evaluate(() => document.fonts.ready)
    await sequence({ p, click, shot, state, pane, nav, show, text, run, next: version === 'dev' })
    if (errors.length) throw Error(errors.join('\n'))
  } finally {
    await p.close()
  }
}
try {
  for (const [file, version] of [
    [baseline, 'main'],
    ['release/Super-Mini-Mill-Simulator.html', 'dev'],
  ]) {
    const take = (name, sequence) => capture(file, version, name, sequence)
    await take('mount', async ({ p, click, shot }) => {
      await click('Hide pendant')
      await click('Top')
      await p.waitForTimeout(1050)
      await p.mouse.move(474, 180)
      await p.mouse.wheel(0, 1300)
      await shot('Mount', 950)
    })
    await take('panel', async ({ p, click, shot, show, nav, next }) => {
      await show('Workholding')
      await shot('Clamp')
      await nav('Tooling')
      await shot('Tools')
      await click('Close')
      for (let i = 0; i < 5; ++i) await click('POSITION')
      await shot('Position')
      for (let i = 0; i < 4; ++i) await click('CURRENT COMMANDS')
      if (next) {
        await p.keyboard.type('100')
        await p.keyboard.press('ArrowDown')
        await p.keyboard.type('45.12')
        await p.keyboard.press('Enter')
      }
      await shot('Registers')
      await click('MDI')
      await p.keyboard.type('G00 Z999.')
      await p.keyboard.press('Enter')
      await click('CYCLE START')
      await shot('Alarm')
      if (next) {
        await click('View stop details')
        await shot('History')
      }
    })
    await take('setter', async ({ p, click, shot, next }) => {
      await click('Hide pendant')
      await click('Machine specs')
      await click('Measure tool length with OTS')
      // Hold at the same physical event in each edition, with the appropriate
      // work-coordinate reading for its modeled stylus height.
      await p.evaluate(
        (threshold) =>
          new Promise((resolve, reject) => {
            const start = performance.now()
            function watch() {
              const z = parseFloat(document.querySelectorAll('.dro div span')[2].innerText.replace('−', '-'))
              if (z <= threshold) {
                document.querySelector('[aria-label="Pause"]').click()
                resolve()
              } else if (performance.now() - start > 45000) reject(Error('No contact at ' + z))
              else requestAnimationFrame(watch)
            }
            watch()
          }),
        next ? -42.349 : -51.099,
      )
      await shot('Setter', 170)
      await click('Zoom in')
      await shot('Stylus', 650)
      // Inside uses the same fixed framing in both editions.
      await click('Inside')
      await p.waitForTimeout(900)
      await p.mouse.move(718, 562)
      await p.mouse.wheel(0, -2550)
      await shot('Contact', 650)
    })
    await take('machine', async ({ click, shot, run, next, show, nav, p, pane, text, state }) => {
      await click('Hide pendant')
      await click('Inside')
      await shot('Inside', 950)
      await click('Cut')
      await shot('Cut', 900)
      await click('Work light')
      await shot('Dark', 950)
      await click('Work light')
      if (next) {
        await show('Verify')
        await click('Verify program', pane)
        await text(/Completed without detected faults/)
        await shot('Verify')
        await click('Close')
      }
      await run()
      await click('Top')
      await shot('Part', 950)
      await click('Cut')
      await shot('Wet', 950)
      await show('Inspect')
      await shot('Inspect')
      if (!next) return
      await click('Add to report (1)', pane)
      await nav('Report')
      await shot('Report')
      await nav('Probe')
      await pane.getByRole('combobox', { name: /Measurement/ }).selectOption('rectPocket')
      await pane.getByLabel('Result destination').selectOption('56')
      await shot('Probe')
      await click('Start measurement', pane)
      await state('Ready')
      await show('Probe')
      await text(/G56 .*Span/)
      await shot('Touch')
      await nav('Workholding')
      await click('Open vise', pane)
      await pane.getByLabel('Orientation').selectOption('Flip about X')
      await pane.getByLabel('Datum after clamping').selectOption('55')
      await pane.getByLabel(/X offset/).fill('12')
      await shot('Flip')
      await click('Clamp setup', pane)
      await show('Inspect')
      await text(/Op 2 · G55/)
      await shot('Op2')
      await nav('Service')
      await shot('Service')
      await click('Clear chips and coolant', pane)
      await click('Close')
      await click('Top')
      await shot('Back', 900)
    })
    if (version === 'dev')
      await take('workshop', async ({ p, pane, text, show, click, nav, shot }) => {
        await show('Fusion')
        await click('Try G84 / G74', pane)
        await text(/3 assemblies to fit/)
        await shot('Fusion')
        await nav('Practice')
        await shot('Practice')
        await nav('Service')
        await click('Simulate fault', pane)
        await shot('LowAir')
        await click('Restore air supply', pane)
        await nav('Calibrate')
        await shot('Calibrate')
        await nav('Fixture CAD')
        await pane.getByLabel('Select fixture STEP').setInputFiles('tests/bore-32.step')
        await text(/triangles/)
        await pane.getByLabel('Table X (mm)').fill('-221')
        await pane.getByLabel(/Rotation/).fill('90')
        await shot('Fixture')
        await click('Mount fixture', pane)
        await click('Hide pendant')
        await click('Inside')
        await shot('Accessory', 1000)
      })
  }
} finally {
  await browser.close()
}
