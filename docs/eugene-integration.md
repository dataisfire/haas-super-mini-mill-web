# January 2024 CAD and Eugene integration

The review build is on `eugene-collab-integration`. Open
`release/Super-Mini-Mill-Simulator.html` locally. No publishing has been performed.

## Geometry and controls

The supplied `smm_solid_models_01_2024.zip`
contains the January 2024 Rev 2 machine assembly. The converted asset retains
185 named solids and original design bounds, with simplified rendering meshes
quantized to 0.01 mm. Its compressed size is 5,139,833 bytes. Conversion does
not establish physical machining tolerances.

The enclosure, door, table and spindle-head meshes are integrated with the
existing moving axes, manufacturer vise, mounting hardware, OTS and spindle
probe. The SMTC cutaway remains available. Some interior parts and the changer
retain procedural geometry; the simulator does not render every CAD solid.

Eugene's user-supplied reference provides the VPS interface and generators,
19 cutting-tool catalogue entries and associated holder models, the dark
pendant finish and five-stream coolant presentation. The wet door glass remains
connected. Chip impacts use simplified chamber planes, with a pool of 160 flying
chips and at most 320 wall deposits; coolant clears deposits over time.

## Corrections completed during resume

- The CAD loader accepts both gzip bytes and HTTP responses already decompressed
  by the browser. Previously, production servers sending `Content-Encoding:
  gzip` caused a second decompression attempt and silent fallback geometry.
- Browser tests now require `.world[data-machine-cad="ready"]`, including
  offline tests, so fallback geometry cannot satisfy the geometry check.
- CAD-loading failures now appear in the browser console.
- The tool catalogue selector fits narrow Workshop layouts.

## Verification

The controller suite passes all 191 tests. It includes rapid selection and
travel timing, spindle direction and override behavior, chip-wall impacts,
VPS face milling, pocket measurement into G56, cancellation without an offset
write, sequential tool setting and spindle-probe length calibration.

The advanced production browser suite passes at 1280, 896, 390 and 320 pixels,
including tool profiles, isolated verification, live cutting, reports, probing,
flips, calibrated STEP setup, reload, Fusion imports, practice and both tapping
hands. The production and standalone builds pass TypeScript checks.

The final standalone browser suite also passes with networking disabled,
including CAD readiness, STEP import, milling and drilling, controls, tool
changes, metric/inch OTS measurement and all 13 links to seven local PDFs.
It reports no browser errors or unexpected network requests.

The VPS inventory contains five machining templates, thirteen spindle-probe
templates, seven tool-setting templates and four calibration templates. The
inventory test checks all 29 entries; execution tests cover the representative
workflows listed above. This is not a claim that all templates were individually
executed against every stock configuration. The angle template remains
unavailable because G68 is unsupported. Measurement programs delegate to the
simulator's collision-checked probe routines and commit offsets after success.
Generated programs are for this simulator.

## Visual comparison

[Annotated comparison](changes/eugene-integration.png) shows the previous
`df8afd0` build on the left in gold and this integration on the right in teal.
The matching 1280 × 800 captures in `changes/eugene-captures` use fresh browser
contexts, unchanged camera presets and the default stock, tool and idle state.
Machine, Inside, SMTC and Top views and the Tooling and VPS panels were visually
reviewed.

To reproduce the panel, extract the previous commit into
`tmp/eugene/baseline`, build it there using the project dependencies, build the
current project, and run:

```powershell
$env:CHROME_CHANNEL = 'chrome'
node scripts/capture-eugene.mjs
node scripts/annotate.mjs docs/changes/eugene-integration.json docs/changes/eugene-captures
```

The converted machine asset and recovered reference modules are in `src`;
the original reference archive, conversion tools and intermediate files remain
local. Source and attribution context is recorded in
[the collaboration plan](eugene-collab-plan.md).
