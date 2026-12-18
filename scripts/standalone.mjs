import { build } from 'vite'
import react from '@vitejs/plugin-react'
import { cadPlugin } from './packed-cad.mjs'
import { readFile, mkdir, readdir, writeFile } from 'node:fs/promises'
import './notices.mjs'

// Local reference copies are optional and stay outside the standalone
// simulator. Only expose links to documents that accompany this build.
const documents = await readdir('release/references').catch(() => [])
const offlinePdfs = [
  'Haas-Mill-Operators-Manual-96-8210-V.pdf',
  'SMINIMILL-Layout-2024-01.pdf',
  'Mini-Mill-Redefined.pdf',
  'SMM-Torque-2023-11.pdf',
  'Renishaw-OTS.pdf',
  'Renishaw-OMP40-2.pdf',
  'Renishaw-OTS-Guide.pdf',
]
  .filter((file) => documents.includes(file))
  .join('|')
const { output } = await build({
  define: { 'import.meta.env.VITE_LOCAL_HAAS_PDFS': JSON.stringify(offlinePdfs) },
  configFile: false,
  plugins: [react(), cadPlugin()],
  base: './',
  build: {
    target: 'es2022',
    write: false,
    assetsInlineLimit: 12 * 1024 * 1024,
    modulePreload: false,
    cssCodeSplit: false,
    rolldownOptions: { output: { codeSplitting: false } },
  },
})
const code = output.filter((entry) => entry.type === 'chunk')
const stylesheet = output.find((entry) => entry.fileName.endsWith('.css'))
const entry = output.find((entry) => entry.fileName === 'index.html')
if (code.length !== 1 || !stylesheet || !entry || output.length !== 3) {
  throw new Error('Unexpected standalone files: ' + output.map((e) => e.fileName))
}
const script = code[0].code.replace(/<\/script/gi, '<\\/script')
const notices = (await readFile('public/third-party.txt', 'utf8')).replace(/<\/script/gi, '<\\/script')
const favicon = (await readFile('public/icon.svg')).toString('base64')
const html = entry.source
  .replace('./icon.svg', 'data:image/svg+xml;base64,' + favicon)
  .replace(/<link[^>]*rel="stylesheet"[^>]*>/, () => '<style>' + stylesheet.source + '</style>')
  .replace(/<script[^>]+src="[^"]+"[^>]*><\/script>/, () => '<script type="module">' + script + '</script>')
  .replace(
    '</body>',
    () => '<script type="text/plain" id="third-party-notices">' + notices + '</script></body>',
  )
if (
  html.includes('./assets/') ||
  !html.includes('data:font/woff2') ||
  !html.includes('<script type="module">')
) {
  throw new Error('HTML still needs assets or is missing an embedded component')
}
await mkdir('release', { recursive: true })
await writeFile('release/Super-Mini-Mill-Simulator.html', html)
console.log('release/Super-Mini-Mill-Simulator.html · ' + Math.round(Buffer.byteLength(html) / 1024) + ' KiB')
