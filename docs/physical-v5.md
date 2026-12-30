# Super Mini Mill · physical accuracy V5

[Eight annotated comparisons with V4](changes/physical-v5.png) · [Contact ledger](contacts-v5.csv) · [Spindle section](changes/physical-v5/devNose.png) · [Pocket after three passes](changes/physical-v5/devPasses.png)

The simulator keeps one [Haas 05-0002 vise](https://www.haastooling.com/p/05-0002), both dimensioned probes and the existing enclosure. Use the controls below for virtual practice only. The simulator cannot certify machine clearances, clamping or recovery procedures.

## Tool change and spindle

Open **SMTC**. The magazine plate moves 93 mm outboard relative to V4. A shorter hub and tapered supports preserve the pickup axes while clearing the fixed housing. These changes to the modeled supports are inferred from the January 2024 assembly. The [Haas layout drawing, pages 5–6](https://pub-aem.haascnc.com/content/dam/haascnc/pdp_feed/mld/sminimill_mld_01_2024.pdf#page=5) provides the layout reference. The simulation retains 530 mm between tool axes and 112 mm of extraction.

Zoom in on the nose to see the 7∶24 taper. Six simulated retaining balls meet the angled shoulder of the CT40 pull stud. They descend and then move outward to clear it. The cutaway illustrates the mechanism. Internal dimensions, ball count and motion are estimates.

### Timing evidence

Two storyboard images from a [Super Mini Mill demonstration around 1m02s](https://www.youtube.com/watch?v=e3pM-GqCW3M&t=62s) show the parked arm and then both grippers under the tool axes about two seconds later. The exposed length in the second view is roughly 22 pixels against 198 pixels between tools. Scaling by 530 mm gives about 59 mm. Perspective, editing and the unknown exact start of M06 limit that estimate.

V5 uses that observation as a rough check on the return stroke. The simulated incoming tool is still below the nose at two seconds in a 2.8 second exchange. The return starts more gradually and ends at rest. The timing test allows 12 mm either side of the estimate. This tolerance checks the animation against the chosen reference and does not measure real machine accuracy. Full frame timing remains unverified.

## Sensor practice

In **Workshop → Service → Tool changer · sensor practice**, choose a stuck pocket-down input or a missing arm-home input. Run a simulated tool change such as `T2 M06` from T1. Alarm 626 or 2066 stops the exchange and preserves the last committed pocket assignments. Graphics mode skips the fault.

Restore **Normal**, press **RESET**, then open **RECOVER**. **A** restores the last committed pair. **M** followed by repeated **ENTER** walks backward through the simulated stages. **E** exits the page. Setup changes stay blocked while recovery is pending.

The [Haas NGC mill operator manual](https://www.haascnc.com/content/dam/haascnc/en/service/manual/operator/english---mill-ngc---operator%27s-manual---2025.pdf#page=204) and [Haas carousel and pocket troubleshooting guide](https://haascnc.com/service/troubleshooting-and-how-to/troubleshooting/side-mount-tool-changer---carousel-and-pocket---troubleshooting-.alarm%3Dngc_626-0000.html) inform the key names and alarm labels. The simulated trip phases and reverse steps are illustrative.

## Workholding, cutting and coolant

- Open **Workshop → Workholding** to see the opening and estimated turns to contact. The movable jaw travels at a visual rate of 18 mm/s. The CAD screw rotates around its centerline using an estimated 5 mm lead. Closing checks seating and modeled contact areas. The simulator does not calculate clamp force.
- Pocket walls shelter settled chips from washdown. A spinning cutter that reaches a large enough chip can split it into two smaller fragments with the same combined nominal volume. **Service** reports recuts. The simulation uses a limited particle pool and approximates the chip bed.
- Splash width depends on impact angle and drop size. Thin films resist spreading onto dry areas and spill over lower edges. The raised liquid edge against pocket walls is visual and adds no liquid to the solver.
- Curved tooth marks respond to feed per tooth and rotation direction. Their contrast fades under coolant and with distance. The marks do not change measured stock heights or removed volume.

## Lighting and rendering

The front opening contributes reflected light toward the table. Close views use tighter shadows and the window reflection changes with the viewing angle. These settings approximate the enclosure lighting.

Use **Camera and air tools → Progressive path tracing → 4K UHD** for an exact 3840 × 2160 frame. The export uses active draw ranges, caches transformed indexed vertices and stores compact guide values. One sample per pixel gives a noisy preview. Increase the sample count for a cleaner still. Geometry freezes when tracing starts and some materials are simplified.

## Verification against V4 · 3dba914

The geometry audit samples 27 travel combinations and 103 exchange positions in each of two views. V5 checked 10,082 mesh pairs over 233 poses. The ledger records candidate surface crossings and approximate locations. A contact can represent a fitted joint. The grouping uses pose, part labels and location and needs manual interpretation.

| Candidate group | V4 | V5 |
| --- | ---: | ---: |
| Magazine and fixed housing | 11 | 0 |
| Drum hardware | 7 | 0 |
| Holder exchange | 5 | 3 |
| Forced lower Z limit | 42 | 42 |
| Cutaway hardware | 29 | 29 |
| Other assembly interfaces | 121 | 118 |
| **Total** | **215** | **192** |

The three exchange candidates occur at 39% and 75% around holder and shank interfaces. Their fit remains unverified. The sweep omits hidden surfaces, transparent parts, particles and most instances. It cannot establish continuous clearance between samples.

All 348 automated tests passed. Chrome exercised the standalone build through VPS, probing, cutting, feed hold, workholding, offsets, recovery and unit changes. The matched captures used fresh 1280 × 800 browser contexts, the same camera commands and a pause at the same programmed position. Particle positions vary between runs. The standalone Chrome export produced a 3840 × 2160 PNG at one sample per pixel in 143.6 seconds on the test machine.

### Reproducing the checks

- Run `npm run build` and `npm run standalone`. Set `CHROME_CHANNEL` to `chrome` for installed Chrome.
- Run `node tests/browser.mjs --standalone` and `node scripts/check-uhd.mjs`. The latter verifies PNG dimensions and browser errors.
- Run `node scripts/audit-geometry.mjs` in each checkout. Save each report separately. Run `node scripts/contacts-v5.mjs v4.json v5.json` with those reports.
- Build the prior checkout and run `node scripts/capture-v5.mjs <prior-checkout>` from V5, substituting the prior checkout directory. Run `node scripts/annotate.mjs docs/changes/physical-v5.json docs/changes/physical-v5` to rebuild the panel.
