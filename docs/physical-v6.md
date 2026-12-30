# Super Mini Mill · physical accuracy V6

[Annotated comparisons with V5](changes/physical-v6.png) · [Complete contact ledger](contacts-v6.csv) · [Spindle detail](changes/physical-v6/devCage.png)

This branch builds on 66ee4ab. It keeps one Haas 05-0002 vise, both dimensioned probes and the January 2024 machine assembly. It is a training simulation. Its force estimates, alarms and motion do not qualify a physical setup or describe a real machine recovery procedure.

## Exchange timing

I inspected the [Haas Automation UK Super Mini Mill demonstration](https://www.youtube.com/watch?v=e3pM-GqCW3M&t=62s) in muted playback at 0.1 second intervals. The new timing supersedes the two-image estimate in V5. These times refer to the clip timeline.

| Time in the clip | Visible motion |
| --- | --- |
| 60.0–61.2 s | The magazine moves past the numbered stations and stops. |
| 62.2–62.5 s | The double arm is parked. |
| 62.6–62.8 s | The arm approaches and grips both tools. |
| 62.9–63.2 s | The arm holds position before extraction. |
| 63.3–63.4 s | Both tapers come out of their seats. |
| 63.5–63.9 s | The arm turns through the exchange. |
| 64.0–64.2 s | The incoming tool seats in the spindle. |

The simulator aligns the visible movements to an estimated 62.04 s origin within its 2.8 second exchange. Edits separate the magazine view from the arm view and cut away before the return finishes. An uncut cycle at known playback speed would be needed to verify absolute timing. Indexing takes the shortest route with a distance-dependent ramp. The pocket, gripper and release sequence stays synchronized during holds and recovery. No footage is included in the repository.

The [Haas layout drawing](https://haascnc.com/content/dam/haascnc/pdp_feed/mld/sminimill_mld_01_2024.pdf#page=6) and [SMTC service chapter](https://haascnc.com/service/online-manuals/mm-super-mm---service-manual/mm-super-mm---smtc.html) guide the 30-pocket arrangement and independent drive motions.

## Mechanical fit

- **SMTC** exposes the spindle section. The rolling elements follow an ideal inner-race drive with a stationary outer race. Twenty modeled conical washers meet at alternate edges and compress with the release stroke. The paired motor feet, adjustment screws, fins and shaft geometry share the existing belt center distance. Internal dimensions and screw positions are illustrative.
- The rendered ER32 nut and collet use small polygon clearance allowances where different angular tessellations crossed. The original CAD files are unchanged. The guard flags any new crossing in the assembled M06 sweep.

| Contact candidates | V5 | V6 |
| --- | ---: | ---: |
| Holder or collet during exchange | 3 | 0 |
| Motor and tensioner in section | 5 | 0 |
| Other spindle section joints | 8 | 4 |
| Cutaway enclosure and base | 16 | 16 |
| Forced lower travel limit | 42 | 42 |
| Remaining assembled interfaces | 118 | 116 |
| **Total** | **192** | **178** |

The audit waits for the STEP chip pan and auger to replace the loading geometry. Two fresh runs each checked 9,468 unique mesh pairs at 233 poses and returned the same counts. It classified each witness by view, part identifiers and location. The remaining 116 assembled interfaces include 57 source CAD contacts, 9 changer mounting contacts, 11 tool setter contacts, 4 vise contacts and 35 other enclosure or hardware contacts. These groups guide review. No blanket exclusions were added to clear the report. Surface crossings alone do not distinguish a fitted joint from interference. The test samples discrete poses and omits hidden surfaces, transparent parts, most instances and particles.

## Workholding and cutting

**Workshop → Workholding** shows preload, grip capacity and estimated displacement. Open the simulated jaws to adjust preload. The grip model uses the smaller contact patch, grip height, workpiece overhang, coolant and the lateral component of the estimated cutting force. The default 16 kN and all friction and stiffness coefficients are simulation choices. After simulated slip, reset, use positive Z jog to clear the workpiece, then open and reseat the stock. The simulator keeps lateral moves blocked during that recovery.

Cutter deflection pivots about the collet. Material, chatter and tool bending modulate the finish. A directional highlight approximates a raised exit burr. The bending, jaw lift, shift and burr effects are visual. Stock measurement still follows the nominal swept geometry. Lower chip layers compact in deep piles. Impact speed, alloy and wetness affect rebound and flattening. Saved chips retain position and nominal size, with impact flattening reset on reload.

The workpiece film carries damped flow between neighboring cells. Splash energy disturbs the sheet, and runoff accumulates separately at each edge or hole so residual drops appear near their source. Spray and runoff use bounded particle counts. Glass reflects overhead strips, brushed and painted finishes use different grain scales, and the vise casts a tighter contact shadow.

## Controls and stills

**Workshop → Service → Tool changer · sensor practice** adds missing clamp confirmation. Try a simulated T2 M06 from T1. The controller records alarm 134, transfer phase, target, pocket and switch states. Restore Normal and use RESET and RECOVER. The displayed tool assignments now follow the paused mechanism. Automatic recovery restores the committed pair. Manual recovery steps back through the stages. The [Haas spindle service chapter](https://haascnc.com/service/online-manuals/mm-super-mm---service-manual/mm-super-mm---spindle.html.html.html) supplies the clamp alarm reference. Fault timing is simulated.

In **Camera and air tools → Progressive path tracing**, 16 and 64 samples enable adaptive stopping after at least four samples. Stable pixels retain their mean while noisier pixels continue. The final filter considers color, depth and surface identity. Large renders can use two workers with overlapping filter margins. Memory limits and available cores can keep the render on one worker.

## Verification

The production build and 355 automated tests passed. The tests cover observed motion, bearing travel, spring seating, fault snapshots, restricted slip recovery, chip compression, film transfer and material-dependent finish. The screenshots use fresh 1280 × 800 contexts with identical commands and programmed positions. Individual particles vary across runs.

Chrome completed cutting, probing, workholding and recovery on the standalone build without browser errors or external requests. The 480-pixel adaptive test skipped 28% of the planned primary samples at a 16-sample ceiling. A V6 one-sample 3840 × 2160 export took 101.6 seconds using two workers, compared with 143.6 seconds in V5. Both runs used the same Inside camera on this machine. This is a single observation per build, and the one-sample preview remains grainy.

Run the following checks after building the production and standalone versions.

- `node tests/browser.mjs --standalone`
- `node scripts/check-uhd-v6.mjs` and `node scripts/check-uhd-v6.mjs --adaptive`
- `node scripts/audit-geometry.mjs` in both checkouts, then `node scripts/contacts-v6.mjs v5.json v6.json` with the saved reports
- `node scripts/capture-v6.mjs <prior-checkout>` with the built V5 checkout directory, then `node scripts/annotate.mjs docs/changes/physical-v6.json docs/changes/physical-v6`
