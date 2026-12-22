# Left access window and chip simulation

[Open the simulator](https://dataisfire.github.io/haas-super-mini-mill-web/) · [Eight circled comparisons](changes/cutting.png) · [Operation](operation.md) · [Verification](verification.md)

In **Machine**, use **Side windows → Open left window** to lift the folded rail and spring tab. Click the rail to lower it. Close the panels, start O01001 and choose **Cut** to follow the chips and coolant. Switch to **Inside** to see the table and pan. After the cycle, **Workshop → Service → Clear chips and coolant** removes debris and leaves the cut in the workpiece.

## What came from the Haas assembly

| Feature | Source and fit |
| --- | --- |
| Left pull | Rev 2 Super Mini Mill assembly `10000244561` supplies the spring and folded rail, solids 43 and 44. The outer face, bottom and centerline of glazing solid 45 register them to the moving pane. The right tubular handle stays in place. |
| Window travel | Both panes lift 681 mm in the simulator. The reconstructed left guides sit 17 mm farther out than the right guides to clear the return fold. The upper trim has a 52 × 90 mm recess for the spring. The spring travels with the pane and does not flex independently. |
| Pan and discharge | The Rev 2 enclosure supplies pan solids 25–31. The screw axis passes through the center of outlet flange 181. The [clearance checks](../tests/access-cad.test.ts) test the swept handle against the fixed shell and require at least 3 mm around the full rotating screw envelope in the tessellated model. |
| Auger | The 50 mm flight radius, 98 mm pitch and nominal 26 mm/s transport speed are simulation choices. Forward carries chips in the channel toward the left outlet. Reverse carries them toward the closed end. |

The [earlier model review](doors-coolant-review.md) describes the manufacturer drawing, fitted cutouts, five-nozzle flood ring and reconstructed supports.

## How the cutting view works

[Eugene’s chip and coolant engine at 1597b1b](https://github.com/khaserlfuiaweo/mini-mill/blob/1597b1bec273b12709f69095f7f705cdc83638c4/site/assets/chip-physics.js) supplies tooth-exit sampling, ballistic motion, mesh impacts, wet adhesion, washdown and transport. The [integrated module](../src/scene/chipPhysics.js) uses the simulator’s stock removal and controller state. The flat cutter ends follow the first ring of flute vertices from Eugene’s [updated tooling](https://github.com/khaserlfuiaweo/mini-mill/tree/1597b1bec273b12709f69095f7f705cdc83638c4/site/assets).

- A positive change in removed volume produces a sample of chips at the last cutting pass. Signed spindle speed, cutter radius and type, feed per tooth and coolant state come from that pass. Retracting or changing tools before the next redraw keeps the release point at the cut.
- The default scene uses eleven collision grids for the table, head, enclosure, door, two side panes, moving jaw, screw cover, saddle, trough and base. The [workpiece contact test](../src/scene/stockContact.ts) traverses the live material intervals separately, so through holes, undercuts and stock shifts remain effective as cutting proceeds.
- Each nozzle supplies a stream up to the cutter or a sampled obstruction. Free droplets can rebound, run down a surface or drip off an edge. Wet chips can adhere to the moving glass. **Top → Measure surface** hides the particles for picking.
- The [original lightweight renderer](../src/scene/chips.ts) runs only if the machine CAD fails to load. It uses simpler impact surfaces.

The visual particles are a bounded sample. They do not predict chip packing, material failure, fluid pressure or safe cutting conditions. Transport in the channel uses a direction and rate model. Individual chips do not collide with one another or with each turn of the screw. Long display intervals advance at most 150 ms per redraw to limit recovery work after stalls.

## What was checked

The [comparison script](../scripts/capture-cutting.mjs) uses separate 1280 × 800 Chrome contexts with the same camera, zoom, T01, default blank and program for each pair. Gold shows `733dcdf` and teal shows the updated build. Both versions run at 1×. The simulated test program cuts a 5 mm deep slot at 6,200 rpm, with and without flood. The dry shot follows a retract to Z18. The wet shot holds at Z−5. Individual particle positions vary between runs.

| Check | Observed result |
| --- | --- |
| CAD load | All eleven grids contained triangles, totaling 469,191 in the default setup. |
| Contact accuracy | The particle grid agreed with Three.js ray casts along 115 vertical paths through the Rev 2 pan, within 0.01 mm on hits. The stock solver also matched the first contact with an independent set of solid boxes along 1,000 oblique segments. |
| Dry run | Chips settled in the slot and elsewhere on the machine. The coolant counters stayed at zero. |
| Flood run | The recorded run had chips on the table, jaw, door, both side panes, enclosure and pan. Service cleanup returned all airborne and deposited counts to zero. |
| Motion and timing | [Automated tests](../tests/chip-physics.test.ts) cover reversing the spindle, moving the jaw and sashes, adhesion, flushing, auger direction, stock replacement, particle limits and long frames. [Stock tests](../tests/stock-contact.test.ts) cover a through hole, a thin web and an undercut. |
| Software rendering | Chrome SwiftShader completed 13 flooded passes and 12 tool changes and ended with T01 in the spindle. The flood sample rendered 71 frames in 12.23 seconds versus 71 in 12.05 seconds on the previous build. This comparison uses software rendering on one Windows machine. |

For local verification, run the [standard checks](verification.md#reproduce). To regenerate the comparison, build `733dcdf` in a separate checkout, then run the following from the updated checkout.

```powershell
$env:CHROME_CHANNEL = 'chrome'
npm.cmd run build
node scripts/capture-cutting.mjs ../previous-preview
node scripts/annotate.mjs docs/changes/cutting.json docs/changes/cutting
```

The first command after the build expects the previous checkout’s `dist` directory under `../previous-preview`. Omitting the argument writes the current build’s screenshots to `test-results/cutting`. The script adds `?chipStats` to read aggregate counts from the scene. Ordinary sessions skip that diagnostic output.

## Flood coolant

[Compare the five spray views with c9b5d2a](changes/spray.png). Choose **Cut** during O01001 to follow the jets. The [Haas installation guide](https://haascnc.com/service/troubleshooting-and-how-to/how-to/mini-mill-super-mini-mill---installation.html) shows how the ring attaches to the spindle head. The simulator takes the five outlet positions from the registered assembly. It assumes an aimed stream for each tool, a nominal 5.2 m/s launch speed and approximate breakup, impact and drainage rates. These parameters describe the visualization and cannot predict pump output or cooling performance.

The renderer follows a gravity arc to the first obstruction or the tool edge. Signed spindle speed affects the sideways spray. Droplet collisions leave short-lived disturbance and a slower-drying film in workpiece coordinates. M09 ends new emission and lets airborne drops land. Service cleanup removes the film without undoing the cut.

For a matching comparison, build the previous checkout and run `node scripts/capture-cutting.mjs path/to/previous --spray` followed by `node scripts/annotate.mjs docs/changes/spray.json docs/changes/spray`. The first three views hold T01 in a 5 mm slot. The last two compare the stopped and turning tool 18 mm above a fresh blank. The optional `--standalone` check runs against the local HTML file without a previous checkout.

## Mist, drainage and washdown

[Five annotated changes from 3a70d5d](changes/flow.png) follow T01 at 9,500 rpm in the same 5 mm slot. Reproduce the pairs with `node scripts/capture-cutting.mjs path/to/previous --flow`. Run `node scripts/annotate.mjs docs/changes/flow.json docs/changes/flow` to rebuild the panel.

- **Pump** — M08 builds normalized delivery over approximately 0.42 s. M09 tapers the flow over 0.28 s. Interlocks, E-stop and power loss interrupt delivery immediately. In-flight droplets can still land. Time advances in capped display steps.
- **Mist** — The haze follows the contact points. It scales with actual spindle speed above 2,800 rpm and reaches full intensity at 8,200 rpm.
- **Glass** — Direct door strikes and fine spray feed a pool of up to 96 rivulets on the moving front pane. Adjacent beads merge, accelerate as they grow and drain at the sill.
- **Table** — Each upward-facing table strike near the rail feeds the closest of the three slots. Liquid spreads between 96 cells per slot and decays within the end caps. The flow model averages across the slot width and does not resolve individual T-nuts.
- **Pan** — Washdown releases settled chips toward the channel and slows the crosswise current as chips enter it. The auger still controls discharge and reverse travel.

The timings, flow rates, mist thresholds and drainage coefficients are visual estimates. The simulation does not calculate occupational exposure or predict machining performance.
