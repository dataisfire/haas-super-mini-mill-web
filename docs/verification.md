# Functional verification

The [chip simulation and left window review](cutting.md) includes the latest [annotated comparison](changes/cutting.png). The earlier [door and coolant review](doors-coolant-review.md) extends the [Eugene integration review](eugene-integration.md). Earlier mounting and probe audits are retained below.

## Automated coverage

The unit suite contains 299 passing tests including layered STEP import, undercuts, through cuts, replay, assembly changes, fixture placement, conversational programs in both units and the [CAD/Eugene integration](eugene-integration.md). The production browser suite exercises desktop controls and touch layouts. Browser tests require the supplied machine CAD to finish loading. The standalone suite loads the HTML with networking disabled. The browser suite also accepts a public URL, allowing the same functional checks to run against GitHub Pages.

| Area | Checks |
| --- | --- |
| Cutting | All six examples, pocket depth, hole removal, helical motion, compensation and stock volume across different simulation time steps |
| Control | MEMORY, MDI, edit/undo, program selection, import, validation, single block, optional stop, block delete, graphics and persistent saved programs |
| Axes | Exact travel bounds, G00 acceleration and independent axis endpoints, G01 interpolation, machine/work coordinates, jog increments, handle and soft limits |
| Stops | Feed hold/resume, RESET, latched E-stop, power cycle, homing, front door, independent window holds and vise interlock |
| Tool changer | T01–T31, physical pocket assignment, P30, empty spindle/pocket exchanges, pre-calls, feed hold and interrupted exchanges |
| Tool setter | All 31 tools in both unit modes, pending-offset protection, successful length writes, hold/resume, door hold, RESET, E-stop and power interruption |
| Fixtures | Manufacturer CAD jaw faces, fixed rear datum, stock dimension extremes, two-bolt mounting through the measured CAD bores and right-hand rear-row probe clearance |
| Measurement | 5.00 mm pocket depth and sample snapping, independent stock and work offsets |
| Settings | Units, decimal input, radius/diameter offset entry, overrides and override locks/reset settings |
| Interface | Five camera views, guide tabs, sound toggle, enlarged control display/keypad, phone and tablet layouts |
| Local routines | M97 label resolution and repeats, source mapping, invalid M99 returns and recursion limits |
| Measurements | Opposing diameter touches, reference height, length tolerance, failed cycles, G54 Z, interrupted T31 recovery and pocket restoration |
| Workshop | Four edge and four corner directions, bore and boss centering, aborted offsets, flood nozzle interference, projected STEP stock, CURRENT COMMANDS navigation |
| Cutting and washdown | Signed launch velocity, moving jaw and pane contacts, stock intervals, substep timing, wet adhesion, runoff, cleanup, auger direction and discharge |
| Enclosure | Left pull and latch fit, screw clearance through all rotation angles, CAD opening widths and levels, front and side travel past fixed surfaces, chip impacts on moving panes, stream origin at each nozzle rim and clearance envelope coverage |
| Runtime | Real WebGL 2 rendering, no page errors or unexpected network requests, offline HTML and local production build |

The [mobile comparisons](changes/mobile-access.png) show the window status, Guide, zoom controls, Work light and playback speed. The touch test opens the right window at 0.25×, checks the header bounds at nine widths from 320 to 1,024 pixels and checks which control receives a tap at the center of every camera button.

Browser automation uses installed Google Chrome with WebGL 2. Audible speaker output and other browser engines were not manually certified.

The browser suite covers viewports of 1440 × 900, 1280 × 720, 390 × 844, 375 × 667, 768 × 1024, 1024 × 768, 844 × 390 and 667 × 375 pixels.

## Setup review results

The production and offline advanced suites covered all 15 Workshop pages, the CT40 profile, isolated verification, an actual simulator run, report export, probing into G56, remounting into G55, calibration, a rotated STEP accessory, saved setup restoration, low-air recovery and both tap hands. The final orthographic camera also passed offline ruler checks. The local HTML resolved 13 links into seven PDFs. This version was tested locally.

O01001 produced a 112 × 48 mm pocket 5 mm deep and four 8 mm holes. Across seven time steps, elapsed time was 47.516 s and sampled removal was 27.385 cm³. Estimated peak load was 26.0% at line 17. The [wall tests](../tests/walls.test.ts) preserve a separate contact face where the tool grazes a grid sample. The cut floor still drives material removal. Results remain limited by grid pitch for arbitrary geometry. The [OTS tests](../tests/ots.test.ts) check both contact directions, LED states and migration from the old 93 mm reference.

[Annotated comparison](changes/proveout.png) · [Workshop walkthrough](changes/proveout-details.png)

## Inch-mode regression

The tool setter’s internally generated NC coordinates lost precision when converted to inches. For some tools, the resulting endpoint was slightly below the nominal stylus plane, causing a collision alarm. The generated coordinates now retain twelve decimal places. The fixture intersection test uses the existing 0.00000001 mm geometric epsilon at its vertical boundary. Regression coverage includes every loaded tool in both unit modes and a browser measurement of T05 in inches.

## CAD mounting correction

The vise uses two M12 socket-head bolts through the original CAD bores, 195 mm apart. Base solid 13 provides 18 mm bores with raised seats 24 mm above the table. Open CASCADE solid intersections with the original STEP base returned zero volume on both sides for the Ø24 × 2 mm washer envelopes, heads and shafts. Lowering either washer by 0.01 mm produced positive interference. The measured STEP hole coordinates are X=-145, Z=±97.5 mm. The mounting test checks bore vertices in the tessellated manufacturer model. The vise is positioned by these holes over the middle T-slot.

## Scope and remaining limits

This is a three-axis educational simulator. The following remain outside the implemented scope.

- Proprietary WIPS macros, optical communication and calibration of real hardware.
- Rotary-axis controls, auxiliary coolant/TSC and programmable coolant nozzle keys. These give an unavailable message.
- Physical tool changer recovery procedures. RECOVER brings up active alarms for a fault or mounted work probe, and diagnostics otherwise.
- Validated cutting forces, deflection, wear, servo dynamics and complete machine or enclosure collision detection. These estimates are educational.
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
npm.cmd run test:advanced
npm.cmd run test:advanced -- --standalone
npm.cmd run test:collab
npm.cmd run test:collab -- --standalone
node scripts/capture-access.mjs
node scripts/capture-access.mjs --standalone
node scripts/capture-cutting.mjs
node scripts/capture-cutting.mjs --standalone
node scripts/bench-eugene.mjs --current --software --stress
```

Screenshots are written to the ignored test-results folder. Public site captures use the live- prefix and offline captures use offline-.

![Simulated T1 touch-off with a red OTS status LED at contact](ots-contact.png)
