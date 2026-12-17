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

The product sheet gives spindle nose to table clearance as **4–19 in** (101.6–482.6 mm). The drawing labels **108–489 mm** on page 4 and **497 mm at Z home** on page 5. These callouts use different references or configurations. The simulation uses the product sheet range and retains exactly 381 mm of Z travel. The geometry follows the drawing visually and is not manufacturing CAD.

## Control behavior

The control models [NGC Setting 9](https://haascnc.com/service/codes-settings.type=setting.machine=mill.value=S9.html) for inch or metric readouts, offsets and jog increments. G20 or G21 in a program must agree with that setting. It also models settings 19–21, 40, 77, 83, 87, 88 and 162. The [2025 mill operator’s manual](https://www.haascnc.com/content/dam/haascnc/en/service/manual/operator/english---mill-ngc---operator%27s-manual---2025.pdf) covers the pendant on PDF pp. 70–82, SMTC on pp. 196–204, G and M codes from pp. 351 and 468, and settings from p. 497.

The 30 pockets hold virtual T02–T31 initially, with T01 in the spindle. T numbers identify tools and P numbers identify physical pockets. M06 returns the outgoing tool to the selected pocket. The animation uses the dimensioned 530 mm arm sweep, 641 mm drum and 112 mm arm lift from the layout drawing. The timing is approximate.

## Virtual fixtures and limits

The sample blank is 160 × 100 × 32 mm in a Haas [05-0002 fixed-jaw vise](https://www.haastooling.com/p/05-0002). The vise now uses [the actual manufacturer STEP assembly](../src/scene/cad/README.md), preserving all 14 solids. Its moving jaw components move together, and the sheet cover adapts to the opening. The assembly’s 152 mm jaw width, 438 mm body length, 230 mm flange width, 73 mm body height and 117.5 mm overall height. Two M12 socket-head bolts pass through the actual 18 mm CAD mounting bores, 195 mm apart, into 16 mm T-nuts in the middle table slot. Washers sit on the 24 mm high mounting pads. Two alignment keys engage that slot at the CAD underside key locations, 133 mm apart. The 39 mm parallels are a chosen setup accessory, placing the support at 112 mm above the table. The CAD mounting-hole pair is aligned with the middle T-slot. This places the body center 74 mm forward of that slot. The rear jaw stays fixed as stock depth changes, shifting the part center without changing G54.

A Renishaw OTS with a 12.7 mm disc stylus is mounted to the right. Its 62.5 mm base uses an M12 screw and T-nut in the back slot at table coordinates X196.1, Y110 mm relative to table center. The stylus is at X152, Y110 mm and Z93 mm above the table. This leaves at least 50.8 mm of axis travel around its stylus, following the [Haas WIPS installation guidance](https://haascnc.com/content/dam/haascnc/en/service/manual/supplement/english--wips-operator%27s-manual-2020.pdf#page=41). Dimensions follow the [Renishaw OTS data sheet](https://www.renishaw.com/resourcecentre/download/data-sheet-ots--87277?userLanguage=en). The modeled half-AA version uses the 44.1 mm stylus offset and 67.8 mm rear extent from the [OTS installation guide, section 2.5](https://cdn11.bigcommerce.com/s-82x61ffcq2/content/machine_tool_probes/tool_setting_probes/OTS_installation_guide.pdf#page=15). Housing contours and surface details are approximate. Its base clears the vise flange by 49.85 mm. The probe is rotated 90° about its mounting axis. The stylus points toward the vise, and its T-nut stays aligned with the table slot.

**Machine specs → Measure tool length with OTS** runs a virtual contact cycle and records the active tool’s geometric length after retracting. The controller captures the trigger plane on the centered Z feed and calculates length from the machine position and disc height. The stylus follows the tool through a simulated 0.1 mm stopping distance and returns on retract. This value is illustrative. Hold/resume works during approach. RESET and E-stop cancel without changing the offset. This cycle models length measurement only. It does not implement WIPS calibration, proprietary macros or diameter measurement. G54 starts at the top center. The fixture details without dimensioned callouts, tool holders and cutter flutes are approximations. The 0.25 mm stock height field computes material removal, and conservative cylinders check the cutter, holder and vise. The simulation does not include full machine collision, deflection, spindle power curves, chip loads, WIPS calibration, work probing, macros or rotary axes. Do not use its outcome to qualify a real setup or program.

## Local reference files

The Windows release includes `release/references/Haas-Mill-Operators-Manual-96-8210-V.pdf`, `SMINIMILL-Layout-2024-01.pdf` and `Mini-Mill-Redefined.pdf`. These Haas publications are retained locally. They are excluded from Git and the public site. Use the official links above for current versions.
![Top view of the two mounting bolts aligned with the CAD holes and middle T-slot](mounting-holes.png)

### Lighting and probe feedback

The [Haas WIPS maintenance guide](https://haascnc.com/service/online-operator-s-manuals/wips---interactive-operator-s-manual-supplement/wips---maintenance.html) describes three synchronized OTS LEDs. In normal operation they flash green when seated and red when triggered, per the [Renishaw guide, section 4.4](https://cdn11.bigcommerce.com/s-82x61ffcq2/content/machine_tool_probes/tool_setting_probes/OTS_installation_guide.pdf#page=38). Standby is dark. The machine beacon follows the Haas mill operator manual pp. 37–38 for idle, running, hold and alarm. Tool expiry, low battery, programming sequences and optical signal faults are outside this simulation. Flash periods, work-light output and scene illumination are illustrative.
