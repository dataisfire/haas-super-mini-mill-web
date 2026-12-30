import { readFile, writeFile } from 'node:fs/promises'
const paths = [
  'three',
  'three-mesh-bvh',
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
  'Haas Super Mini Mill manufacturer CAD geometry\n\nSimplified from smm_solid_models_01_2024_Rev_2.STEP, supplied in smm_solid_models_01_2024.zip. Manufacturer geometry attributed to Haas Automation. See src/scene/cad/README.md for conversion details.',
  'Eugene’s Super Mini Mill simulator\n\nReference https://super-mini-mill-sim.vercel.app/ supplied as mini-mill-main.zip. The VPS interface and generators, tooling catalogue and models, and flood coolant hardware and presentation incorporate work from that reference. Chip physics, coolant spray and fluted cutter tips adapted from https://github.com/khaserlfuiaweo/mini-mill/tree/1597b1bec273b12709f69095f7f705cdc83638c4/site/assets\nSee docs/eugene-integration.md and docs/doors-coolant-review.md for details.',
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
    .replace(/\r\n/g, '\n')
    .replace(/[ \t]+$/gm, ''),
)
