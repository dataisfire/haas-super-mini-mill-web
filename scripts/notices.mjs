import { readFile, writeFile } from 'node:fs/promises'
const paths = [
  'three',
  'react',
  'react-dom',
  'scheduler',
  'lucide-react',
  '@fontsource-variable/roboto-condensed',
]
const notices = await Promise.all(
  paths.map(async (name) => {
    const root = 'node_modules/' + name + '/'
    const { version } = JSON.parse(await readFile(root + 'package.json', 'utf8'))
    return [name + ' ' + version, await readFile(root + 'LICENSE', 'utf8')].join('\n\n')
  }),
)
notices.push(
  'Haas 05-0002 manufacturer CAD geometry\n\nTessellated from 05-0002_vise_model_STEP_2020-11.STEP, SolidWorks export 2020-11-24. Source https://www.haastooling.com/fr/content/dam/haascnc/ecommerce-assets/3d-models/05-0002.STEP\nManufacturer geometry attributed to Haas Automation. See src/scene/cad/README.md for conversion details.',
)
notices.push(
  'occt-import-js 0.0.23 https://github.com/kovacsv/occt-import-js',
  ...(await Promise.all(
    ['occt-import-js', 'occt'].map((name) =>
      readFile('node_modules/occt-import-js/dist/license.' + name + '.txt', 'utf8'),
    ),
  )),
)
await writeFile(
  'public/third-party.txt',
  notices
    .join('\n\n------------------------------------------------------------\n\n')
    .replace(/[ \t]+$/gm, ''),
)
