# Physical accuracy v3

[Annotated changes from dcb2a39](changes/physical-v3.png) · [Comparison manifest](changes/physical-v3.json) · [Previous accuracy review](accuracy-v2.md)

## What changed and how to check it

1. **Geometry audit.** The local audit loads the simulator with its production meshes, visits all combinations of the X, Y and Z limits and midpoints, then checks an M06 in both the covered machine and the SMTC cutaway. The 103 exchange positions per view include both drawbar handoffs. It records intersections, coincident face candidates and meshes isolated by more than 0.6 mm from all other bounding boxes. It expands each way cover instance for inspection.
2. **Spindle.** Select SMTC and zoom toward the dark cylinder above the coolant ring. A section exposes bearing rows, a Belleville stack, a hollow drawbar socket and retaining balls. The supplied CT40 stud ends 100.4 mm above the gauge line. The spring stack compresses and the balls withdraw during release. The [Haas drawbar guide](https://haascnc.com/service/troubleshooting-and-how-to/troubleshooting/spindle---drawbar---troubleshooting-guide) identifies the components. Their sizes, bearing arrangement, count and 6 mm stroke are illustrative. The normal machine view retains the STEP nose.
3. **Tool changer.** The original parked arm crossed covers 79 and 81. Parking fore and aft clears both. The center of the gripping land on STEP 142 is Y733.85 mm, 7.1 mm above the center of the casting. The arm now uses that surface and the stored holders use the CT40 groove profile. The pocket finishes tipping before the arm closes. The drawbar releases after the grip and clamps before the arm retracts. A 10,001-point timing test checks the sequence. The [Haas layout, pages 5–6](https://pub-aem.haascnc.com/content/dam/haascnc/pdp_feed/mld/sminimill_mld_01_2024.pdf#page=5), [30-pocket SMTC overview](https://haascnc.com/service/online-manuals/mm-super-mm---service-manual/mm-super-mm---smtc.html) and [alignment procedure](https://haascnc.com/service/troubleshooting-and-how-to/how-to/vmc---smtc---double-arm---alignment.html) inform the geometry. The parked angle and phase timing are inferred.
4. **Flood hardware.** The five machined lips follow the original Eugene mesh end normals. The rear connection starts at its flat end face and runs into the stepped underside of sheet 94. Twelve rays around the upper washer check that face to 0.05 mm. The hose path and fittings are reconstructed. The service aim controls adjust the simulated jets at their fixed outlet centers.
5. **Ways.** X shields travel with the slide and saddle. Y covers fold toward the fixed ends. The rubber lip of each upper Z leaf faces the next smaller leaf. The Z stack terminates below sheet 94. Sampling 1,001 positions per X and Y axis checks ordering and overlap. X and Y leaves are reconstructed from the available space around the saddle. Body 32 supplies the Z envelope. Six instanced batches draw 104 table cover pieces. Only a change of axis position updates the corresponding transforms.
6. **Finishes.** The brushed lay follows each face and the casting, enamel and rubber use separate roughness and grain responses. Inspect the table, blank and spindle in Inside or Cut.
7. **Contact shadows.** Round shadows seat the vise fasteners and the setter. The setter shadow follows setup offsets. The overhead shadow bias and filter radius change with camera distance presets. These are local shading approximations.
8. **Chips.** Higher normal impact speeds reduce restitution. Exposed chips can wash along the T-slots under pump pressure. Chips underneath the lip stay sheltered. Stacks re-form from saved support points and settle when a supporting chip is removed. Chip counts and paths vary with elapsed simulation time. The captured wet cuts use the same program and paused XYZ position.
9. **Details.** Body 79 locates the two lower cover fasteners and round bezel. The warning decal clears the bezel. The cutaway includes a return line and fittings. The two mounting screws now have recessed hex sockets. No additional vise or setter was added.
10. **Rendering.** The lighting environment has more angular detail and the wet shader emphasizes the edges of the film. In Camera and air tools, enable Fine detail to save a PNG with a 3840 px long edge, four subpixel samples and refractive glass. Depth of field uses nine samples. The 2560 px option is still the default. The renderer limits size to hardware capabilities and restores the live glass settings after export.

## Verification and limits

The geometry sweep sampled 233 poses, 679 mesh instances and 9,908 overlapping box pairs after caching repeated relative transforms. It found 613 triangle-crossing candidates and no same-facing coincident or isolated candidates under its tolerances. Many hits recur as the drive shaft passes through simplified solid housings. The forced low-Z center pose includes workpiece contact. A candidate needs review, especially on imported fittings. The arm check fails on a crossing against the inspected head covers, the rotating shaft or a parked CT40 flange. No such crossing remained in the sampled poses.

The scan is a development diagnostic. It can miss contacts between samples, features within a single merged mesh, complete containment, nonphysical transparent effects and unsupported pieces whose bounding boxes overlap. It does not certify the machine or validate an NC program. The screenshots show a visual simulation. The static STEP export supplies neither factory timing traces nor a complete assembly model of the internals.

All 331 automated tests passed. The Windows offline browser checks exercised the pocket and four-hole job, feed hold, offsets, spindle, magazine, probing, VPS, stock changes, stop recovery and local handbook links. The image checks exercised the 3840 px export, the 2560 px depth-of-field export and project restore.

### Local Cut view benchmark

| Chrome SwiftShader | Active frames | Time | Mean draw calls | Mean triangles |
| --- | ---: | ---: | ---: | ---: |
| dcb2a39 | 23 | 7.09 s | 167 | 468,949 |
| v3 before batching | 20 | 6.99 s | 205 | 477,184 |
| v3 batched covers | 30 | 6.93 s | 168 | 479,478 |

The first and last rows are the matched run on this PC. The middle row is from the preceding development run. The batch change reduced the average draw count by 37 in this test. Software rendering rates varied between runs. These figures do not predict performance on a hardware GPU.

## Reproduce

Use Node 22.14 or newer, install from the lockfile and set CHROME_CHANNEL to chrome for local Chrome. The audit uses a local development server and the development-only three-mesh-bvh package. The simulator bundle includes neither the audit nor its inspection hook.

```powershell
npm.cmd ci
npm.cmd run build
npm.cmd test
node scripts/audit-geometry.mjs
npm.cmd run standalone
node tests/browser.mjs --standalone
node scripts/check-project.mjs --standalone --fine
$env:SMM_BASELINE='tmp/v3'
node scripts/bench-eugene.mjs --software
node scripts/capture-physical.mjs tmp/v3
node scripts/annotate.mjs docs/changes/physical-v3.json docs/changes/physical-v3
```

For the comparison and benchmark, put the dcb2a39 build in tmp/v3/dist first. The audit writes test-results/geometry-audit.json. Each hit includes a sample pose, mesh identifiers and a nearby point in scene millimetres. The capture script saves matched 1280 × 800 shots with a fresh browser context for each version.
