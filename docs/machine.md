# Super Mini Mill data and model

This simulator represents the redesigned 2024 **SMINIMILL** with three axes. The source code retains the exact nominal inch values where a metric figure is rounded.

| Item | Modeled value | Source |
| --- | --- | --- |
| X, Y, Z travel | 16, 14, 15 in (406.4, 355.6, 381 mm) | [Haas specifications](https://www.haascnc.com/machines/vertical-mills/mini-mills/models/sminimill.html), [layout p. 4](https://pub-aem.haascnc.com/content/dam/haascnc/pdp_feed/mld/sminimill_mld_01_2024.pdf#page=4) |
| Table | 36 × 12 in (914.4 × 304.8 mm), three 16 mm T-slots at 110 mm spacing, 500 lb distributed load | Haas specifications, [layout p. 6](https://pub-aem.haascnc.com/content/dam/haascnc/pdp_feed/mld/sminimill_mld_01_2024.pdf#page=6) |
| Spindle | 40 taper, 10,000 rpm standard, 15,000 rpm option, 15 hp and 29.8 Nm at 5,000 rpm standard | Haas specifications, [Haas UK specification](https://www.haas.co.uk/machines/super-mini-mill/) |
| Rapids and cutting feed | 1,200 ipm per axis (30,480 mm/min), 833 ipm maximum cutting feed (21,158.2 mm/min) | Haas specifications, [operator manual G00](https://haascnc.com/service/codes-settings.type=gcode.machine=mill.value=G00.html) |
| Tool changer | 30 magazine pockets plus spindle, 2.8 s average tool to tool, 4.2 s average chip to chip | Haas specifications, [layout pp. 5–6](https://pub-aem.haascnc.com/content/dam/haascnc/pdp_feed/mld/sminimill_mld_01_2024.pdf#page=5) |
| Tool limits | 2.5 in with all pockets full, 5 in with neighbors empty, 7 in gauge length, 12 lb | Haas specifications |
| Coolant tank | 45 US gal (170 L) external | Haas specifications, [redesign brochure](https://pub-aem.haascnc.com/content/dam/haascnc/assets/seriesflyers/mini-mill-reboot/23_12_MiniMill_4Pager.pdf) |
| Layout | 2,119 × 2,215 × 2,565 mm operational width, depth and height, 855 mm table height | [layout pp. 1–3](https://pub-aem.haascnc.com/content/dam/haascnc/pdp_feed/mld/sminimill_mld_01_2024.pdf) |

The product sheet gives spindle nose to table clearance as **4–19 in** (101.6–482.6 mm). The drawing labels **108–489 mm** on page 4 and **497 mm at Z home** on page 5. These callouts use different references or configurations. The simulation uses the product sheet range and retains 381 mm of Z travel. The visual assembly comes from the supplied [January 2024 Rev 2 STEP](../src/scene/cad/README.md#super-mini-mill-rev-2). The simulator preserves its own travel and gauge datums, so translated meshes cannot establish machining clearances.

## Control behavior

The control models [NGC Setting 9](https://haascnc.com/service/codes-settings.type=setting.machine=mill.value=S9.html) for inch or metric readouts, offsets and jog increments. G20 or G21 in a program must agree with that setting. It also models settings 19–21, 40, 77, 83, 87, 88 and 162. The [2025 mill operator’s manual](https://www.haascnc.com/content/dam/haascnc/en/service/manual/operator/english---mill-ngc---operator%27s-manual---2025.pdf) covers the pendant on PDF pp. 70–82, SMTC on pp. 196–204, G and M codes from pp. 351 and 468, and settings from p. 497.

The 30 pockets hold virtual T02–T31 initially, with T01 in the spindle. T numbers identify tools and P numbers identify physical pockets. M06 returns the outgoing tool to the selected pocket. The animation aligns the STEP arm’s grippers to a 530 mm exchange circle and uses the 641 mm drum and 112 mm arm lift from the layout drawing. The motion sequence, latch, pocket hinges and timing are approximations.

## Virtual fixtures and limits

The sample blank is 160 × 100 × 32 mm in a Haas [05-0002 fixed-jaw vise](https://www.haastooling.com/p/05-0002). The vise now uses [the actual manufacturer STEP assembly](../src/scene/cad/README.md), preserving all 14 solids. Its moving jaw components move together, and the sheet cover adapts to the opening. The assembly has a 152 mm jaw width, 438 mm body length, 230 mm flange width, 73 mm body height and 117.5 mm overall height. Two M12 socket-head bolts pass through the actual 18 mm CAD mounting bores, 195 mm apart, into 16 mm T-nuts in the middle table slot. Washers sit on the 24 mm high mounting pads. Two alignment keys engage that slot at the CAD underside key locations, 133 mm apart. The 39 mm parallels are a chosen setup accessory, placing the support at 112 mm above the table. The CAD mounting-hole pair is aligned with the middle T-slot. This places the body center 74 mm forward of that slot. The rear jaw stays fixed as stock depth changes, shifting the part center without changing G54.

The half-AA Renishaw OTS sits to the right, rotated 90° with its stylus pointing toward the vise. An M12 screw and T-nut secure the Ø62.5 mm base to the rear slot at X196.4 Y110 relative to table center. The 44.4 mm offset places the Ø12.7 × 8 mm disc at X152 Y110. Its seated top is **101.75 mm** above the table (68.75 + 33 mm). The 93 mm callout measures the housing. The battery end reaches 67.8 mm behind the axis. The modeled base clears the vise flange by 50.15 mm. These are dimensioned reconstructions based on the [Renishaw installation drawing, PDF p. 19](https://www.renishaw.com/resourcecentre/download/installation-guide-ots-optical-tool-setter--142121?userLanguage=en#page=19), [OTS data sheet](https://www.renishaw.com/resourcecentre/download/data-sheet-ots--87277?userLanguage=en) and [Haas WIPS installation](https://haascnc.com/service/online-operator-s-manuals/wips---interactive-operator-s-manual-supplement/wips---installation.html).

The [virtual probing cycles](operation.md) use ideal geometric contact. The OTS has an illustrative 0.1 mm vertical or lateral overrun. Reference height uses a known tool length. For the available flat end mills the diameter cycle uses reverse rotation at 800 rpm and opposing first and second touches at 128 and 4 mm/min. The spindle probe follows the [Renishaw OMP40-2 drawing](https://www.renishaw.com/resourcecentre/download/installation-guide-omp40-2-optical-machine-probe--148377?userLanguage=en#page=18) with a 40 mm body and a simulated 150 mm gauge length including the adapter. The 6 mm ball probes flat top surfaces and vertical sidewalls. Contact positions are calculated from the model. The simulator omits optical faults, factory WIPS macros, runout and real probe calibration errors.

## Physical model

Sheet 2 of the [Haas layout](https://pub-aem.haascnc.com/content/dam/haascnc/pdp_feed/mld/sminimill_mld_01_2024.pdf#page=2) gives pad spacings of 1104 − 457 = 647 mm and 1310 − 319 = 991 mm. The convenience rack uses a 483 × 336 mm footprint. The machine shell, moving door, table, saddle, head, spindle cartridge, pendant housing and changer arm use simplified STEP solids. The covers, lighting, drawbar, carousel drive, pockets and flexible hardware include reconstructions. Both probes are dimensioned models. [CT40 sources and conversion](../src/scene/cad/README.md) describe the holder meshes.

G00 uses an estimated 5080 mm/s² ramp at full override. Spindle-on G94 moves share an acceleration profile across tangent segments. G95 uses the override-adjusted spindle target. The default spindle ramp is an illustrative 6000 rpm/s. The controller integrates angular position through acceleration, reversal and coast, and M19 orients by the shortest path. Cutting load uses the simulated actual speed. The controller models neither servo lag nor real tapping transients. The 0.25 mm layered grid models flat, ball, slot and drill profiles. Tooth marks exaggerate spacing for visibility and do not change depth. Swept cylinders check the triangulated vise, conservative fixture bounds and sampled stock. The simulator also sweeps offset envelopes for hose sections and nozzles, plus the stepped spindle housing. Tool changes check the lowest tool projection through the arm swing against the highest fixture or stock plane. This conservative test cannot identify every possible interference between moving machine parts. Flexible parts, chip interference, clamping stability and full drive dynamics remain outside the collision solver. Never qualify a physical setup or program from this simulation.

## Load and service estimates

The [Haas torque chart, metric page](https://haascnc.com/content/dam/haascnc/productivity/spindles/torque-chart-jpg/torque-chart-machine-pdp-binder-/SMM_10k_15k_Torque%20Chart_11_2023.pdf#page=2) shows 200% spindle load. The simulator interpolates that curve and compares it with torque estimated from chip volume per second, material and cutting speed. The [cutting model](../src/cnc/dynamics.ts) estimates bending with a cantilever. Material coefficients, coolant influence, tool life, failure thresholds and estimated deflection are illustrative. Deflection does not displace the programmed path. The report uses virtual time and excludes manual waits.

Service checks follow the [Mini Mill maintenance schedule](https://haascnc.com/service/online-manuals/mm-super-mm---service-manual/mm-super-mm---maintenance.html). The 170 L tank and 80 psi minimum air supply follow the machine specifications. Consumption rates and fault thresholds for training are approximations.

## Local reference files

The standalone builder links the available files in `release/references`. The local set contains `Haas-Mill-Operators-Manual-96-8210-V.pdf`, `SMINIMILL-Layout-2024-01.pdf`, `Mini-Mill-Redefined.pdf`, `SMM-Torque-2023-11.pdf`, `Renishaw-OTS.pdf`, `Renishaw-OTS-Guide.pdf` and [`Renishaw-OMP40-2.pdf`](https://www.renishaw.com/resourcecentre/download/data-sheet-omp40-2--131542?userLanguage=en). These optional publications remain outside Git and the public site.

![Top view of the two mounting bolts aligned with the CAD holes and middle T-slot](mounting-holes.png)

### Lighting and probe feedback

The [Renishaw OTS guide](https://www.renishaw.com/resourcecentre/download/installation-guide-ots-optical-tool-setter--142121?userLanguage=en#page=46) identifies the status LED separately from four transmitters. It flashes green when seated and red on trigger. Standby is dark. The machine beacon follows the Haas mill operator manual pp. 37–38 for idle, running, hold and alarm. Tool expiry, low battery, programming sequences and optical signal faults are outside this simulation. Flash periods, work-light output and scene illumination are illustrative.

## Workshop rendering and STEP limits

The lights use a synthetic workshop reflection map. Contact shading at the vise, fastening pads and setter is approximate. Cutting marks change surface roughness and color without displacing measured geometry. Five coolant streams stop at sampled surfaces. Runoff, sliding-door streaks and chip deposits follow the modeled contact, wash and drying state. The auger direction affects chip motion in the tray. These effects are illustrative, with no fluid-pressure or chip-volume model.

The browser uses occt-import-js to tessellate STEP locally. Z-up geometry projects onto a grid with spacing at most 0.25 mm. Pairs of surface crossings define material intervals at each sample, preserving internal gaps and undercuts. Odd crossing counts fall back to a solid column below the highest crossing. Open shells, overlapping solids and features smaller than the grid can give incorrect results. Open columns represent through holes. Keep one workpiece in the file. Width, depth and height round to 0.1 mm and must fit the stock limits. The dimensional Renishaw models remain in use.
