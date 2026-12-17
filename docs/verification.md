# Functional verification

Audit date is December 17, 2026 UTC. This report covers the implemented simulator behavior.

## Automated coverage

The unit suite contains 99 passing tests including layered STEP import, undercuts, through cuts, replay, assembly changes, fixture placement and conversational programs in both units. The production browser suite exercises desktop controls and touch layouts. The standalone suite loads the HTML with networking disabled. The browser suite also accepts a public URL, allowing the same functional checks to run against GitHub Pages.

| Area | Checks |
| --- | --- |
| Cutting | All five examples, pocket depth, hole removal, helical motion, compensation and stock volume across different simulation time steps |
| Control | MEMORY, MDI, edit/undo, program selection, import, validation, single block, optional stop, block delete, graphics and persistent saved programs |
| Axes | Exact travel bounds, G00 acceleration and independent axis endpoints, G01 interpolation, machine/work coordinates, jog increments, handle and soft limits |
| Stops | Feed hold/resume, RESET, latched E-stop, power cycle, homing, door interlock and vise interlock |
| Tool changer | T01–T31, physical pocket assignment, P30, empty spindle/pocket exchanges, pre-calls, feed hold and interrupted exchanges |
| Tool setter | All 31 tools in both unit modes, pending-offset protection, successful length writes, hold/resume, door hold, RESET, E-stop and power interruption |
| Fixtures | Manufacturer CAD jaw faces, fixed rear datum, stock dimension extremes, two-bolt mounting through the measured CAD bores and right-hand rear-row probe clearance |
| Measurement | 5.00 mm pocket depth and sample snapping, independent stock and work offsets |
| Settings | Units, decimal input, radius/diameter offset entry, overrides and override locks/reset settings |
| Interface | Five camera views, guide tabs, sound toggle, enlarged control display/keypad, phone and tablet layouts |
| Local routines | M97 label resolution and repeats, source mapping, invalid M99 returns and recursion limits |
| Measurements | Opposing diameter touches, reference height, length tolerance, failed cycles, G54 Z, interrupted T31 recovery and pocket restoration |
| Workshop | Four edge and four corner directions, bore and boss centering, aborted offsets, moving hose interference, projected STEP stock, CURRENT COMMANDS navigation |
| Runtime | Real WebGL 2 rendering, no page errors or unexpected network requests, offline HTML and published build |

Browser automation uses installed Google Chrome with WebGL 2. Audible speaker output and other browser engines were not manually certified.

The browser suite covers viewports of 1440 × 900, 1280 × 720, 390 × 844, 375 × 667, 768 × 1024, 1024 × 768, 844 × 390 and 667 × 375 pixels.

## Defect corrected during this audit

The tool setter’s internally generated NC coordinates lost precision when converted to inches. For some tools, the resulting endpoint was slightly below the nominal stylus plane, causing a collision alarm. The generated coordinates now retain twelve decimal places. The fixture intersection test uses the existing 0.00000001 mm geometric epsilon at its vertical boundary. Regression coverage includes every loaded tool in both unit modes and a browser measurement of T05 in inches.

## CAD mounting correction

The vise uses two M12 socket-head bolts through the original CAD bores, 195 mm apart. Base solid 13 provides 18 mm bores with raised seats 24 mm above the table. Open CASCADE solid intersections with the original STEP base returned zero volume on both sides for the Ø24 × 2 mm washer envelopes, heads and shafts. Lowering either washer by 0.01 mm produced positive interference. The measured STEP hole coordinates are X=-145, Z=±97.5 mm. The mounting test checks bore vertices in the tessellated manufacturer model. The vise is positioned by these holes over the middle T-slot.

## Scope and remaining limits

This is a three-axis educational simulator. The following remain outside the implemented scope.

- WIPS calibration, tool diameter probing, work probing and proprietary probe macros.
- Rotary-axis controls, auxiliary coolant/TSC and programmable coolant nozzle keys. These give an unavailable message.
- Physical tool changer recovery procedures. RECOVER opens the diagnostic display.
- Cutting forces, deflection, servo acceleration, spindle power/torque response, tool wear and full machine/enclosure collision detection.
- Arbitrary NC macros, subprograms and G/M codes beyond the supported parser subset.
- Automated proof of audible sound output or compatibility with every browser/GPU.

Collision tests use conservative fixture and holder envelopes and a 0.25 mm layered stock grid. The vise rendering uses the manufacturer STEP assembly, while the mounting hardware and OTS remain dimensioned geometry. Passing these checks does not establish that a real CNC program or setup is safe.

## Reproduce

Use Node 22.14 or later from the project folder.

```powershell
$env:CHROME_CHANNEL = 'chrome'
npm.cmd test
npm.cmd run build
npm.cmd run test:browser
npm.cmd run standalone
npm.cmd run test:standalone
node tests/browser.mjs --url=https://dataisfire.github.io/haas-super-mini-mill-web/
```

Screenshots are written to the ignored test-results folder. Public site captures use the live- prefix and offline captures use offline-.

![Simulated T1 touch-off with red OTS LEDs at contact](ots-contact.png)
