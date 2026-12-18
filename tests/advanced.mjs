import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

// Exercise the same UI from both the production server and the self-contained
// HTML file. All interaction is through visible operator controls.
export async function advanced(open, shot) {
  const page = await open({ viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce' })
  const p = page.locator('.workshop-pane')
  const nav = page.locator('.workshop nav')
  const click = (name, area = page) => area.getByRole('button', { name, exact: true }).first().click()
  const activate = (name) => click(name, nav)
  const show = async (name) => {
    await click('Workshop')
    await activate(name)
  }
  const text = (regex, area = p) => area.getByText(regex).first().waitFor({ timeout: 30000 })
  const state = (value) =>
    page.locator('.app-header .state').filter({ hasText: value }).waitFor({ timeout: 45000 })
  const run = async () => {
    await click('Start cycle')
    await state(/Complete|Alarm/)
    assert.equal(
      (await page.locator('.app-header .state').innerText()).trim(),
      'Complete',
      await page
        .locator('.feedback')
        .allTextContents()
        .then((v) => v.join()),
    )
  }
  const json = async (name) => {
    const event = page.waitForEvent('download')
    await click(name, p)
    const download = await event
    return JSON.parse(await readFile(await download.path(), 'utf8'))
  }
  try {
    await page.getByLabel('Playback speed').selectOption('20')
    await show('Replay')
    await text(/Run a program or MDI/)
    const tabs = await nav.locator('button').allTextContents()
    assert.equal(tabs.length, 15)
    for (const width of [1280, 896, 390, 320]) {
      await page.setViewportSize({ width, height: width < 896 ? 720 : 800 })
      for (const name of tabs) {
        if (width < 835) await page.locator('.workshop-switch select').selectOption({ label: name })
        else await activate(name)
        await p.locator('h3').filter({ hasText: name }).waitFor()
        assert.ok(
          await p.evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
          name + ' horizontal overflow at ' + width,
        )
      }
    }
    await page.setViewportSize({ width: 1280, height: 800 })
    await activate('Verify')
    await click('Verify program', p)
    await text(/Completed without detected faults/)
    const check = await json('Export JSON')
    assert.ok(check.data.finished)
    assert.equal(check.data.report.samples[0].depth, 5)
    await shot(page, 'advanced-verify')
    await activate('Report')
    await text(/Run an NC program/)
    await click('Close')
    await run()
    await show('Inspect')
    await click('Add to report (1)', p)
    await activate('Report')
    const report = (await json('Export JSON')).data
    assert.equal(report.samples.length, 2)
    assert.ok(Math.abs(report.volume - check.data.report.volume) < 0.01)
    assert.ok(Math.abs(report.seconds - check.data.report.seconds) < 0.001)
    assert.ok(report.tools.length === 2 && report.peak.load > 0 && report.peakDeflection > 0)
    await activate('Probe')
    await p.getByRole('combobox', { name: /Measurement/ }).selectOption('rectPocket')
    await p.getByLabel('Result destination').selectOption('56')
    await click('Start measurement', p)
    await state('Ready')
    await show('Probe')
    await text(/G56 .*Span/)
    await activate('Workholding')
    await click('Open vise', p)
    await click('Remove parallels', p)
    assert.ok(await p.getByRole('button', { name: 'Clamp setup' }).isDisabled())
    await click('Install parallels', p)
    await p.getByLabel('Orientation').selectOption('Flip about X')
    await p.getByLabel('Datum after clamping').selectOption('55')
    await p.getByLabel(/X offset/).fill('12')
    await click('Clamp setup', p)
    await show('Inspect')
    await text(/Material 27.00/)
    await text(/Op 2 · G55/)
    await activate('Calibrate')
    await p.getByLabel(/OTS disc height/).fill('200')
    await click('Apply calibration', p)
    await text(/Error/)
    await p.getByLabel(/OTS disc height/).fill('94.5')
    await click('Apply calibration', p)
    await text(/Calibration applied/)
    assert.equal((await json('Export applied profile')).setterZ, 94.5)
    await activate('Fixture CAD')
    await p.getByLabel('Select fixture STEP').setInputFiles('tests/bore-32.step')
    await text(/triangles/)
    const x = p.getByLabel('Table X (mm)')
    await x.waitFor()
    await x.fill('0')
    assert.ok(await p.getByRole('button', { name: 'Mount fixture' }).isDisabled())
    await x.fill('-221')
    await p.getByLabel(/Rotation/).fill('90')
    await click('Mount fixture', p)
    await page.waitForTimeout(600)
    await shot(page, 'advanced-accessory')
    await show('Save / load')
    await click('Save setup', p)
    await text(/Setup saved/)
    await page.reload({ waitUntil: 'networkidle' })
    await show('Save / load')
    await click('Load setup', p)
    await text(/Loaded with Z/)
    await activate('Fixture CAD')
    await text(/bore-32.step/)
    assert.equal(await x.inputValue(), '-221')
    await activate('Calibrate')
    assert.equal(await p.getByLabel(/OTS disc height/).inputValue(), '94.5')
    await activate('Inspect')
    await text(/Material 27.00/)
    await text(/Op 2 · G55/)
    await page.reload({ waitUntil: 'networkidle' })
    await page.getByLabel('Playback speed').selectOption('20')
    await show('Fusion')
    await click('Try sample pair', p)
    await text(/assemblies to fit/)
    await click('Apply import', p)
    await text(/fixture-plate.nc/, page.locator('.file-button'))
    await show('Verify')
    await click('Verify program', p)
    await text(/Completed without detected faults/)
    await click('Close')
    await run()
    await show('Report')
    const fusion = (await json('Export JSON')).data
    assert.ok(fusion.tools.some((t) => t.tool === 7 && t.volume > 0))
    await activate('Practice')
    await click('Start exercise 3', p)
    await click('Start cycle')
    await state('Alarm')
    await show('Service')
    await click('Restore air supply', p)
    await click('Close')
    await click('RESET')
    await run()
    await show('Practice')
    await click('Check objective', p)
    await text(/Exercise complete/)
    await click('End practice', p)
    await text(/fixture-plate.nc/, page.locator('.file-button'))
    await show('Report')
    assert.deepEqual((await json('Export JSON')).data, fusion)
    await click('Close')
    console.log(
      'Advanced Workshop, four viewport widths, isolated verification, live cut, report, probe, flip, calibrated STEP setup, reload, Fusion and practice passed',
    )
  } catch (error) {
    await shot(page, 'advanced-failure').catch(() => {})
    console.error((await p.allInnerTexts()).join(' ').slice(0, 500))
    throw error
  } finally {
    await page.close()
  }
}
