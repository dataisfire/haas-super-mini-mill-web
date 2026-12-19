# Eugene collaboration plan

Branch `eugene-collab` starts at published commit `3947f7c`. This document plans the integration. Runtime code has not been changed in this branch.

## Reference and scope

Reference archive supplied by the user is `mini-mill-main.zip`. Its SHA-256 is `4687FB9DFD482432B23C163D581368B4AE69E86A5C5BA92A9CA21F7133834E27`. An extracted local copy is in `../eugene-reference/mini-mill-main`.

The archive contains a deployable static site, compiled JavaScript and CSS, machine and tool model modules, a font and README. It does not contain the original editable application source. Preserve this reference outside the application repository. Recover the required application modules into readable source with attribution and record the source of imported assets. Check any additional authorship or asset terms before redistribution. Request original source from Eugene if available, while continuing independent comparison and porting work.

The user wants Eugene's complete VPS, tooling, physical tool magazine, coolant behavior, handwheel and pendant design, and improved machine geometry and shadows. Preserve our single manufacturer CAD vise, mounting, OTS and spindle probe, SMTC camera and inspection view, material finish and reflections, and wet door glass. Extend chip motion to the enclosure walls.

Treat “turret” as the physical mill tool magazine and carousel assembly. Preserve our SMTC view and animation coverage while integrating the preferred magazine geometry and tool presentation.

## What moves and what stays

| Area | Integration decision | Required check |
| --- | --- | --- |
| Vise and mounting | Keep our 05-0002 CAD assembly, two mounting bolts, washers, keys and parallels | Hole centers over middle T-slot, no washer interference, one vise |
| Probes | Keep our OTS and spindle probe geometry and measured contacts | Rear-slot location, 90° rotation, calibrated dimensions and LED response |
| Tooling | Adopt Eugene's tool presentation, library and preferred models | Match physical cutter and holder dimensions, H/D registers and collisions |
| Tool magazine | Adopt Eugene's preferred assembly geometry and installed tool appearance | Preserve the pocket assignment, 30 pockets plus spindle and both grippers |
| SMTC view | Keep our camera, cutaway and ability to follow the exchange | Inspect all exchange phases with the new geometry |
| VPS | Port the complete system, including pendant navigation, forms and generation | Every template has a recorded generation and execution result |
| Coolant | Adopt Eugene's nozzle stream and delivery behavior | Match M08/M09, actual nozzle positions, moving spindle and impacted surfaces |
| Door glass | Keep our wet glass effect | Spray, droplets, runoff, door movement and drying remain visible |
| Pendant and handwheel | Adopt Eugene's preferred arrangement and interaction | Mouse, touch, keyboard, wheel increments and readout all agree |
| Machine and shadows | Use Eugene's preferred machine geometry and shadow treatment where it improves the model | Dimensional audit, moving axes, covers, clearances and matching screenshots |
| Materials and reflections | Preserve our finish and reflection rendering, adapting imported meshes to it | Metals, glass, coolant and shadows remain consistent in all cameras |
| Wall chips | Add cutting-driven trajectories, wall impacts, accumulation and clearing | Plausible destinations, bounded counts and independent rendering state |

Our existing cut stock, second operation, reports, saved jobs, Fusion imports, practice exercises, collision checks and measurement logic remain integration requirements.

## Implementation order

### 1. Capture the two baselines and inventory the reference

Run Eugene's extracted static site locally and capture both editions with matching cameras, stock, tools and cycle states. Make an inventory of his tool types, holders, magazine parts, pendant controls, VPS templates and generated commands. Record dimensions, attachment points, units and model origins. Inspect the actual behavior before marking any apparent difference as an improvement.

Deliver a comparison sheet and a complete VPS checklist. Keep the published simulator as the regression baseline.

### 2. Correct spindle and rapid control behavior

Reproduce the user's speed and rapid-button issues with visible controls. Audit commanded S, target RPM after override, actual ramped RPM, spindle direction and stop behavior. The current code already has separate target and actual speeds and rapid overrides, so identify the failing interaction before replacing logic.

Test S-only blocks, M03/M04/M05, MDI FWD/REV/STOP, 10,000 and 15,000 rpm configurations, spindle override buttons and handwheel mode. Confirm the speed used for cutting, feed per revolution and displayed RPM has the intended source. Preserve rigid-tapping synchronization.

Check every rapid key, including its exact label and low-rapid behavior, against the applicable Haas control reference. Verify the override changes the duration of G00 and the live feed display while keeping endpoints and soft limits consistent. Cover mid-rapid changes, diagonal moves, hold/resume, override locks and resets. Distinguish rapid overrides from cutting-feed overrides and fixed exchange phases.

Deliver focused reproduction cases and browser checks proving that the buttons affect actual motion and displayed values.

### 3. Port the handwheel and control pendant

Bring over Eugene's preferred layout, handle appearance, LCD organization, highlights and input behavior. Bind these to our controller state rather than maintaining two independent controllers. Preserve working keyboard shortcuts, editable offsets, alarm records, work coordinates and responsiveness.

Test continuous wheel rotation, direction changes, jog increments, axis selection, HANDLE FEED and HANDLE SPINDLE, touch input and narrow screens. Make button labels and visible states accurately describe the action.

### 4. Bring in the tooling and magazine

Extract Eugene's tool assets and library into named modules. Normalize millimeter dimensions, gauge planes, cutter tips and spindle attachment points. Map each tool to our tool number, magazine pocket, holder profile, flute length, shank, point angle and tap hand/pitch where applicable.

Use the preferred models throughout the spindle, magazine, active-tool picture and tool selection interface. Integrate the preferred magazine body while retaining our SMTC cutaway camera and exchange logic. Confirm loaded-tool clearance and pre-call behavior through a complete exchange.

Keep the visible model, collision envelope and cutting profile in agreement. A model's appearance alone cannot establish its dimensions. Save and reload the new tool definitions without silently changing existing jobs.

### 5. Port the complete VPS

The inspected reference includes the PROBING, VPS and CUSTOM directory structure. PROBING includes CALIBRATION, SPINDLE PROBE and TOOL SETTING. Machining templates include face milling, rectangular and circular pockets, bolt patterns and straight milling. Port the full inventory, including entries with restrictions, rather than choosing a smaller subset.

Preserve directory navigation, search, field defaults, units, range checks, help text, diagrams, key actions, recently used entries, code preview and output to the editor or execution flow where provided. Keep a single VPS accessible from the pendant and Workshop.

Several templates emit G65 calls such as P9995, P9810–P9814, P9832/P9833 and calibration routines. Add an explicit compatibility layer between their generated code and our probe/tool-setting engine. Audit aliases, arguments, offsets and return behavior. Keep the reference's simulator-specific calibration codes identified in source documentation. Resolve generated work-offset formats such as G154 Pn with either full execution support or an explicit, tested restriction.

For each template record its default and boundary inputs in MM and INCH, generated code, required tools/macros, expected result and execution status. Check no offset is written after an interrupted or failed measurement. Retain the complete interface even where execution support needs work, and make unsupported actions clear. Completion requires every applicable reference workflow to execute, with genuine machine-option restrictions documented.

### 6. Integrate the machine geometry and shadowing

Compare Eugene's enclosure, head, table, covers, magazine and small details against the chosen 2024 machine dimensions and current manufacturer sources. Adopt the better shapes individually. Preserve our vise/probe placement, CNC-to-scene transform, travel limits and table/spindle datums.

Apply our materials and reflections to the imported geometry, then tune shadow casting, receiving, resolution and bias. Inspect slot interiors, mounting pads, tool recesses and the underside of the head. Check moving covers at travel extremes and verify no geometry is duplicated. Both implementations use WebGL rendering; preserve the preferred visual result without claiming a ray-tracing implementation.

### 7. Integrate coolant and preserve wet glass

Study Eugene's stream shape, direction, splash and response to the cutting area. Attach the adopted streams to the actual nozzle outlets. Carry impacts onto stock, vise, table and enclosure surfaces. Preserve our stock film and wet door glass, including door-relative droplets and gradual drying.

Drive these effects from the same M08/M09 and machine state. Check spindle motion, open and closed door, feed hold, restart and cleaning. Tune volume, opacity and reflections against reference footage where available. Record which fluid behaviors are visual approximations.

### 8. Add chip destinations and enclosure buildup

Emit chips from the last cutting contact using cutter type, rotation, engagement and feed direction. Add bounded trajectory variation, gravity and simplified coolant influence. Detect impacts against the actual enclosure surfaces and table, avoiding chips passing through walls.

Use pooled particles and capped instance batches or sparse decals for impacts and accumulated chips. Let chips bounce or settle according to material and surface orientation. Allow coolant to wash deposits toward the tray and auger. Add nearby splash to wet surfaces while preserving the door droplets.

Check pockets, face cuts, drilling, opposite spindle directions, pauses and different simulation speeds. Avoid random buildup when there is no material removal. Cleaning clears the visual residue. Particle counts and visual effects must not change measured stock, collision decisions or simulation timing.

### 9. Verify the integrated workflows and performance

Run the existing controller and browser suites, then add checks covering actual integration failures. Exercise VPS generation through cutting or probing, tool changes with the new assets, spindle and rapid controls, flips and saved-job compatibility. Test MM and INCH, desktop, touch layouts and offline operation.

Compare rendering performance against both baselines, including a long coolant/chip run and repeated tool exchanges. Check particle limits, texture sizes, disposal, lazy model loading and software WebGL behavior. Inspect the result visually in Machine, Inside, Cut, Top and SMTC views.

### 10. Produce the review version

Create annotated 1280 × 800 comparisons with the previous published release using `scripts/annotate.mjs`. Put the old build on the left in gold and the new one on the right in teal, circle the visible differences and explain each in one sentence. Show motion and logic changes with relevant states or verified results.

Provide the local simulator, full VPS coverage checklist, control test results, annotated panels and remaining dimensional assumptions. Keep this work on `eugene-collab` for review. Publish to main only when the user requests this version's release.

## First review checkpoint

Complete the baseline captures, spindle/rapid reproductions and complete VPS inventory first. Show one representative tool in the spindle and magazine, one complete generated VPS workflow and the proposed pendant layout before applying the full visual integration. This gives the user an early review of the most consequential changes.
