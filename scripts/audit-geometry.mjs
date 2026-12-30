// Dev-only. Inspect a private instance of the actual running simulator.
// No audit hooks or BVH code are included in the production/offline bundles.
import { createServer } from 'vite'
import { chromium } from 'playwright'
import { mkdir, writeFile } from 'node:fs/promises'
const server = await createServer({
  server: { host: '127.0.0.1', port: 0, open: false },
  optimizeDeps: { include: ['three-mesh-bvh'] },
  plugins: [
    {
      name: 'capture-audit-scene',
      enforce: 'pre',
      transform(code, id) {
        if (id.endsWith('/scene/world.ts'))
          return code.replace(
            'const head = spindle(inside)',
            'const head = spindle(inside); window.auditModel={body,head,work,s,setView,base,cad,fallbackPan,auger}',
          )
      },
    },
  ],
})
await server.listen()
const browser = await chromium.launch({
  channel: process.env.CHROME_CHANNEL || 'chrome',
  args: ['--enable-unsafe-swiftshader'],
})
try {
  const page = await browser.newPage({ reducedMotion: 'reduce' })
  page.on('pageerror', (e) => console.error(e.message))
  await page.goto(server.resolvedUrls.local[0], { waitUntil: 'networkidle' })
  await page.locator('.world[data-machine-cad="ready"]').waitFor()
  // The download flag precedes the render which replaces the fallback
  // pan. Wait for the STEP trough and auger to enter the scene together.
  await page.waitForFunction(() => {
    const { cad, fallbackPan, auger } = window.auditModel
    return cad.trough.visible && !fallbackPan.visible && auger.visible
  })
  const report = await page.evaluate(async () =>
    (await import('/scripts/audit-scene.mjs')).audit(window.auditModel),
  )
  await mkdir('test-results', { recursive: true })
  await writeFile('test-results/geometry-audit.json', JSON.stringify(report, null, 2))
  console.log(report.summary)
  const unsafe = report.hits.filter(
    (h) =>
      [h.a, h.b].some((k) => k.startsWith('STEP 142 ')) &&
      [h.a, h.b].some((k) => /^STEP (79|80|81|85|94|117) /.test(k) || k.startsWith('Pocket CT40 flange')),
  )
  const shaft = report.hits.filter(
    (h) =>
      [h.a, h.b].some((k) => k.startsWith('STEP 139 ')) && ![h.a, h.b].some((k) => k.startsWith('STEP 144 ')),
  )
  const guide = report.hits.filter(
    (h) =>
      h.pose.startsWith('machine M06') &&
      [h.a, h.b].some((k) => k.startsWith('STEP 141 ')) &&
      (h.near[1] < 1430 || [h.a, h.b].some((k) => /^STEP (136|137) /.test(k))),
  )
  const drum = report.hits.filter(
    (h) => h.pose.startsWith('machine M06') && [h.a, h.b].some((k) => /^STEP (14|15|141) /.test(k)),
  )
  const exchange = report.hits.filter((h) => h.pose.startsWith('machine M06'))
  if (drum.length) throw Error('Magazine housing interference ' + JSON.stringify(drum[0]))
  if (guide.length) throw Error('Pocket or shutter interference ' + JSON.stringify(guide[0]))
  if (shaft.length) throw Error('Quill interference ' + JSON.stringify(shaft[0]))
  if (unsafe.length) throw Error('Arm interference ' + JSON.stringify(unsafe[0]))
  if (exchange.length) throw Error('Exchange interference ' + JSON.stringify(exchange[0]))
} finally {
  await browser.close()
  await server.close()
}
