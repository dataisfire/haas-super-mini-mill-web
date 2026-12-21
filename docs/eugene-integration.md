# Super Mini Mill · Eugene collaboration

[15 annotated changes](changes/eugene-merge.png) · [VPS checklist and generated previews](vps-forms.md) · [Operator guide](operation.md) · [Machine sources](machine.md)

This review records the earlier Eugene integration at `c0fb6b8`. It builds on the published `3947f7c` application and the [collaboration plan](eugene-collab-plan.md). The [door and coolant update](doors-coolant-review.md) and [chip simulation](cutting.md) describe subsequent geometry and verification. Open `release/Super-Mini-Mill-Simulator.html` in current Chrome or Edge. Keep `release/references` beside the HTML for local handbook links.

## Try the integrated workflow

1. Open **VPS → PROBING → TOOL SETTING → Probe Manual Length**. Enter **2**, press **Enter** and choose **Generate Gcode → Save new program**. Select **MEMORY**, then **CYCLE START**. The simulator retrieves T02 and measures its length on the right-hand OTS.
2. On a fresh setup, inspect **Workshop → Tooling → T11**. The diagram distinguishes the shell mill’s 50.8 mm cutting diameter from its 60 mm body clearance. Close Workshop.
3. Select **SMTC**, then **CURRENT COMMANDS → Tool Table**. At 0.5× playback type **P10** and press **ATC FWD**. Use **FEED HOLD** during the exchange and resume with **CYCLE START**. The arm delivers T11 and returns T02 to P10.
4. To see coolant and chip movement, start the default O01001 from a fresh setup. Watch **Cut** for nozzle impacts and **Machine** for the wet window. The 3D scene uses WebGL 2 with environment reflections and shadow maps.

## Reference and geometry

The supplied `mini-mill-main.zip` contained [Eugene’s Super Mini Mill simulator](https://super-mini-mill-sim.vercel.app/). The [VPS interface and generators](../src/ui/eugene/vps-reference.js), [tool catalogue](../src/cnc/eugene-tools.json), [model data](../src/scene/cad/eugene-tools.json) and tooling presentation derive from that reference. The pendant, magazine and coolant integrate with this simulator’s existing control and renderer. The ZIP and extracted reference stay outside the application. Attribution and any redistribution permissions need review before public release.

The [January 2024 Rev 2 Haas assembly](../src/scene/cad/README.md#super-mini-mill-rev-2) supplies the enclosure, door, control housing, table, saddle, spindle head, cartridge, nozzle details and double arm. The packed asset has 185 named records and 598,784 triangles in 3,467,524 bytes. Fused, duplicate and static stand-ins are separated or excluded where moving geometry replaces them. The carousel, cutaway internals, actuators and flexible lines include reconstructed parts. Tool transfer uses the measured arm openings, a 530 mm sweep and timed pocket motion. No machine encoder data was available.

The original single 05-0002 vise stays on two M12 bolts, 195 mm apart, over the middle T-slot. The OTS stays to its right on the rear slot, rotated 90° toward the vise. Geometry tests intersect the actual STEP table at both bolt axes and the OTS axis. Both Renishaw probes retain their [dimensioned models](machine.md#virtual-fixtures-and-limits).

There are 19 cutter entries and four CT40 holder models. Fresh setups put 15 complete, in-range assemblies in T10–T24. This preserves the example cutters and the coordinated T31 probe. Three unfinished entries and the 191.028 mm chamfer assembly remain in the catalogue. The latter exceeds the simulator’s 177.8 mm limit. Existing saved jobs keep their assigned tools. Detailed models load on demand. The HOP shell’s 45° inserts span 3.505 mm axially. The model measures about 59.95 mm across the body, which the drawing and contact checks round up to 60 mm.

## Control and VPS behavior

The same VPS session serves the pendant and Workshop. The reference CUSTOM directory starts empty. Its 29 forms comprise five machining, thirteen spindle-probe, seven tool-setting and four calibration forms. The [checklist](vps-forms.md) records example results, unit-dependent limits and previews. The five machining programs run through the regular NC planner. Each measurement program carries its parameters in a final `SMM_VPS` comment. Changing the generated text, concatenating programs or changing Setting 9 requires regenerating the form. A simulator routine processes the whole measurement with collision checks and commits staged results after successful completion. A cancelled sequence leaves offsets unchanged.

Start a coordinated measurement with a cutter selected. Work probing uses T31. Sequential and random tool-setting cycles skip face mills. Tool probe calibration expects the installed right-side OTS. Angle Adjustment touches two points on each face, reports `#10189` and `#10192` and returns the corner datum. It does not issue automatic G68 rotation. G154 P1–P99 registers persist in saved jobs, with G110–G129 sharing the first 20. The reference calibration calls and G65 measurement notation are simulator-specific. Arbitrary factory WIPS subprograms are outside this implementation.

The spindle integrates the simulated ramp through forward, reverse and stop, with separate target and actual rpm. The default 6,000 rpm/s ramp and 0.35 s orientation time are estimates. G94 motion blends adjacent tangent segments. G95 and synchronized tapping use simplified drive behavior. The 5%, 25%, 50% and 100% rapid settings change G00 timing without changing its endpoint. Settings 19–21 lock their respective overrides. See the [motion tests](../tests/motion.test.ts) and [key checks](../tests/eugene-controls.test.ts).

Three CAD outlets and two extended hoses aim five streams at the tool. Sampled contact governs spray, runoff and film. The particle pools cap local chips at 500, flying chips at 160 and enclosure deposits at 320. Rotation direction, feed, material and coolant affect chip trajectories. The tray and simplified enclosure planes intercept debris, and the glass carries its marks and wet streaks as the door moves. Effects are visual approximations and never determine cutting volume or physical safety.

## Verification

- **275 automated tests** passed. The [matrix](../tests/eugene-matrix.test.ts) runs 58 complete examples through the field parser and planner, one per template in MM and INCH. It also checks numeric bounds, bad metadata, interrupted writes and extended offsets. This samples the allowed setups.
- **Chrome production and offline** checks cover the core simulator, advanced Workshop and [collaboration workflow](../tests/collab.mjs). The tests require the actual CAD to load. They check the override lights and display, 6,000 → 6,600 rpm, reversal, stop, saved VPS execution, T11 dimensions, the held P10 exchange and final pocket contents. Browser checks also cover touch layouts, STEP import, probing, setup changes, persistence and tapping. The offline run resolves 13 links to seven local PDFs.
- O01001 removed **27.385 cm³** in **47.516 simulated seconds** at seven update steps between 0.008 and 100 seconds. The pocket depth was 5 mm. A second exercise completed 13 flood passes followed by 12 exchanges and returned T01 to the spindle.

### Rendering measurements

These are short local observations in Chrome at 1280 × 800 on the same Windows PC. The script counts animation frames containing WebGL draw calls for 6.7 seconds after a 3.2 second warm-up. Each site runs its own default program in the cutting view. Eugene’s program, models and units differ, so the samples are approximate comparisons. Draw counts cover all passes, including shadows.

| Site | RTX 4060 frames/s | Mean GPU draw calls per active frame | Forced SwiftShader frames/s |
| --- | ---: | ---: | ---: |
| Previous public build | 59.9 | 403 | 3.0 |
| Eugene reference | 56.9 | 503 | 3.0 |
| Integration | 60.1 | 305 | 6.5 |

In the flood exercise the GPU drew 708 active frames over 12.01 seconds. On the software path, skipping multisampling and reducing the moving viewport raised the sample from 15 to 44 frames over approximately 6.7 seconds. Pausing restored the 3D canvas from 342 to 832 pixels wide. The GPU path retains multisampling. Software rendering remains visibly slower.

### Repeat locally

Run the [verification commands](verification.md) first. The following steps use the extracted Eugene site at `../eugene-reference/mini-mill-main/site` and a production build of `3947f7c` in `tmp/eugene/baseline/dist`. The plan commit `bdefe1f` (labeled `df8afd0` in the original local screenshots) has the same application files. Use `--current` on the benchmark to test this build without either reference.

```powershell
$env:CHROME_CHANNEL = 'chrome'
node --import tsx scripts/vps-guide.mjs
node scripts/bench-eugene.mjs --stress
node scripts/bench-eugene.mjs --software
node scripts/capture-eugene.mjs --collab
node scripts/annotate.mjs docs/changes/eugene-merge.json docs/changes/eugene-merge
```

The [paired captures](changes/eugene-merge) use fresh browser contexts for each version and identical camera controls, stock and tool numbers at 1280 × 800. T01 stays in the spindle for both Tooling panels, with T11 selected for inspection. The override pair uses S6000 at 110% spindle and 25% rapid. The flood and glass pairs hold the same slot program at X0 Y−18 Z−5 with 4,800 rpm. The [panel](changes/eugene-merge.png) circles the old view in gold and the new one in teal.

This is an educational simulator. It cannot verify a physical setup, perform real probe calibration or establish safe machine operation.
