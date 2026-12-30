# Super Mini Mill · physical accuracy v4

[Annotated comparison with a1f8470](changes/physical-v4.png) · [All contact candidates](contacts-v4.csv) · [Cutting view](changes/physical-v4/devChips.png)

This release keeps the single 05-0002 vise, dimensioned probes and enclosure. The models support simulator practice. They cannot certify clearance, workholding or recovery on a machine.

## Geometry and motion

The [Haas specifications](https://legacy-aem.haascnc.com/content/haascnc/mx/machines/vertical-mills/mini-mills/models/sminimill.html) identify a direct-speed belt drive and a 30+1 changer. In **SMTC**, zoom above the drawbar to see the rear motor, belt, pulleys, orientation flag and pickup. Equal pitch diameters model direct speed. The controller integrates full spindle turns so the belt mark travels continuously when the angle display rolls over. Internal dimensions and the sensor location are estimates.

The [Haas layout drawing, pages 5–6](https://pub-aem.haascnc.com/content/dam/haascnc/pdp_feed/mld/sminimill_mld_01_2024.pdf#page=5) and [SMTC service overview](https://haascnc.com/service/online-manuals/mm-super-mm---service-manual/mm-super-mm---smtc.html) inform the exchange. Quintic ramps bring the pocket and arm to rest at the ends of each motion. The 530 mm tool spacing and 112 mm extraction stay fixed. Phase durations remain estimates within the simulated exchange time. No suitable footage was available for a frame-by-frame timing comparison.

The moving shaft now passes through a bored support. Each sleeve has recessed retaining rings and a narrower section to pass the 48.51 mm guide in solid 141 of the January 2024 Rev 2 model. Hinge cheeks have pin bores. Both shutters run 2.25 mm lower to clear the fixed lip. These fit adjustments are inferred from the mesh. The original STEP surfaces remain unchanged.

### Audit of 233 poses

The audit samples 27 travel combinations and 103 exchange positions in each of two views. It tests visible triangles and records witnesses in scene millimeters. A repeated moving contact can produce many rows. Transparent surfaces, particles, hidden parts and most instances are outside the sweep. It cannot prove continuous clearance between frames.

| Candidate group | V3 | V4 |
| --- | ---: | ---: |
| Shaft through housing or bushing | 221 | 0 |
| Pocket rings and hinge hardware | 119 | 0 |
| Pocket guide and shutters | 31 | 0 |
| Other CAD, trim, ways and setter interfaces | 146 | 121 |
| Forced full negative Z with setup installed | 42 | 42 |
| Drum and housing | 18 | 18 |
| Cutaway assemblies | 33 | 29 |
| Holder handoff | 3 | 5 |
| **Total** | **613** | **215** |

The CSV groups every row by pose, part identifiers and location. Labels are a first review. The 42 full-depth cases directly position the model beyond normal collision checks. The other 173 remaining candidates include mating surfaces and possible interference. In particular, review the drum back plate against the stationary cover and the five handoff witnesses. Two more handoff samples register after the timing change. No isolated meshes or coincident faces were reported in this run. The audit fails if the shaft crosses its housing, the pocket or shutters hit the lower guide, or the arm crosses the monitored spindle components.

## Controls and workshop

- **RECOVER** opens a simulator recovery page. Interrupt an exchange with RESET. Motion stays blocked until the operator clears faults, closes access and recovers with A. E leaves the page. This follows the key sequence in the [Haas operator manual](https://www.haascnc.com/content/dam/haascnc/en/service/manual/operator/english---mill-ngc---operator%27s-manual---2025.pdf#page=204). The simulation restores the last committed tool and pocket assignment. It does not model manual arm jogging or physical fault diagnosis. Diagnostics also shows startup status and active override locks.
- **Workholding** lets you open the vise, loosen either bolt and remove both parallels. The clamping check requires both bolts and the parallels. The fasteners use seated and loose states without a torque calculation. Loading a job restores a clamped setup. **Fixture CAD** supports dragging an imported fixture on the table and checking placement.
- **Service → Flood nozzle aim** moves the outlet faces and spray origins together. Centering the nozzles restores the CAD positions. Adjustments reserve extra space during collision checks. The pivot and conversion from aim offset to angle are approximate. The surface film now sends coolant downhill over a pocket edge and through open holes. It uses a bounded grid and a splash simulation.
- **Service → Finish and cleaning** previews accumulated wear. Washing removes residue and fingerprints. Refinishing clears table scratches and paint wear. Jobs preserve the wear level. The rate is illustrative.

## Cutting and rendering

Drilling adds a flute pattern, chamfers leave diagonal marks and ball-end passes use the spherical profile for the finish. Feed-dependent shading exaggerates small marks without changing measured heights or removed volume. Chip ejection uses flute count, speed, feed and material. Split packets keep their combined nominal volume. Fragmentation and curl remain visual approximations.

**Camera and air tools → Progressive path tracing** freezes the visible solid geometry and traces a still in a local worker. It uses simplified materials, shadows, reflections, glass and diffuse bounces. Decals, live spray and shader-only finishes can differ from the interactive view. Start at 480 pixels and four samples. Keep the panel open until Save traced PNG appears. Larger widths up to 3840 pixels and up to 64 samples can take substantial time and memory.

## Verification

- All 340 automated tests passed, including angle wrap, nozzle face positions, recovery, workholding and unchanged cut depths. Production build and formatting checks passed.
- Offline Chrome completed the pocket and four holes, feed hold, tool changes, probing, VPS, offsets and stop recovery. The browser resolved all 13 local handbook links with no external requests. The v4 capture also exercised the two-bolt setup, wear controls, coolant and a 480-pixel progressive PNG in both builds of v4.
- Project restore, portable round trip, a 3840-pixel raster image and a 2560-pixel lens image passed. The 3840-pixel progressive preset was not timed or validated.
- Run `node scripts/audit-geometry.mjs` in each checkout and save the reports separately. Run `node scripts/contacts-v4.mjs before.json after.json` to rebuild the CSV. Run `node scripts/capture-v4.mjs path-to-v3-checkout` with both production builds available. Regenerate the panel with `node scripts/annotate.mjs docs/changes/physical-v4.json docs/changes/physical-v4`.
