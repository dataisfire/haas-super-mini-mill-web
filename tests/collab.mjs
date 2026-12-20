import assert from 'node:assert/strict'

export async function collab(open, shot) {
  const page = await open({ viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce' })
  const button = (name) => page.getByRole('button', { name, exact: true }).first().click()
  const key = (name) =>
    page
      .locator('.key[data-name="' + name + '"]')
      .first()
      .click()
  const status = (label) => page.locator('.app-header .state').filter({ hasText: label }).waitFor()
  const speed = (n) => page.locator('.speed select').selectOption(String(n))
  const row = (pattern) => page.locator('.vd-list tr').filter({ hasText: pattern }).first().dblclick()
  try {
    await button('Open VPS')
    await row(/^PROBING/)
    await row(/TOOL SETTING/)
    await row(/Probe Manual Length/i)
    const input = page.getByRole('textbox', { name: 'VPS input' })
    await input.fill('2')
    await input.press('Enter')
    await page
      .getByRole('button', { name: /Generate Gcode/ })
      .first()
      .click()
    await button('Save new program')
    await page
      .locator('.file-button b')
      .filter({ hasText: /^VPS-\d+\.nc$/ })
      .waitFor()
    await page.locator('.workshop').waitFor({ state: 'hidden' })
    const display = page.locator('.metal-face .lcd')
    assert.match(await display.innerText(), /T2\./)
    await key('MEMORY')
    await speed(20)
    await button('Start cycle')
    await page.waitForFunction(() =>
      /Complete|Alarm/.test(document.querySelector('.app-header .state').innerText),
    )
    assert.equal((await page.locator('.app-header .state').innerText()).trim(), 'Complete')
    await key('CURRENT COMMANDS')
    await button('Tool Table')
    assert.match(await display.locator('.pocket-header strong').innerText(), /T02/)
    await shot(page, 'collab-saved-ots')
    await button('Workshop')
    await page.locator('.workshop nav').getByRole('button', { name: 'Tooling' }).click()
    const workshop = page.locator('.workshop')
    await workshop.locator('.job-fields select').first().selectOption('11')
    assert.equal(await workshop.getByLabel('Eugene tool library').inputValue(), '1')
    assert.equal(await workshop.getByLabel('Diameter (mm)').isEditable(), false)
    assert.match(await workshop.locator('.tool-drawing').innerText(), /Body clearance/)
    await button('Close')
    await button('SMTC')
    await speed(0.5)
    await page.keyboard.type('P10')
    await key('ATC FWD')
    const state = page.locator('.changer-state')
    await page.waitForFunction(() => document.querySelector('.changer-state progress')?.value >= 0.46)
    await button('Pause')
    await status('Paused')
    const progress = state.locator('progress')
    const held = await progress.getAttribute('value')
    assert.match(await state.innerText(), /On arm/)
    await page.waitForTimeout(600)
    assert.equal(await progress.getAttribute('value'), held)
    await shot(page, 'collab-transfer')
    await speed(20)
    await button('Resume')
    await status('Ready')
    await state.filter({ hasText: 'T11' }).waitFor()
    assert.match(await state.innerText(), /P10\s*T02\s*Spindle\s*T11/)
    await button('Inside')
    await page.waitForTimeout(700)
    await shot(page, 'collab-t11')
    console.log('Saved T02 VPS measurement, T11 holder profile and P10 hold, transfer and return passed')
  } catch (error) {
    console.log(
      'Collaboration check',
      await page.locator('.app-header .state').textContent(),
      (await page.locator('.vps-message,.feedback,.changer-state').allInnerTexts()).join(' '),
    )
    await shot(page, 'collab-error')
    throw error
  } finally {
    await page.close()
  }
}
