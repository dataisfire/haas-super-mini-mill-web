# Using the Super Mini Mill simulator

Open the [public simulator](https://dataisfire.github.io/haas-super-mini-mill-web/) or the offline `release/Super-Mini-Mill-Simulator.html` file in Edge or Chrome. The default state is powered, homed, in millimeters and ready to run O01001.

Use **CYCLE START** to run, **FEED HOLD** to pause, **RESET** to cancel and **Setup** to exchange stock. **Top → Measure surface** measures the pocket depth after the sample finishes. Choose **SMTC** to view a cutaway of the 30-pocket tool changer. **CURRENT COMMANDS → Tool Table** shows the spindle and numbered pockets. Enter a T number or P number in MDI and press **ATC FWD** to exchange tools.

Open **Machine specs → Probe cycle**. Use the active tool to reference the OTS height, measure length, check length within 0.1 mm or measure a flat end mill diameter. T31 temporarily carries the spindle probe for **Set G54 Z**. Enter X and Y relative to stock center. The simulator samples a flat area twice, retracts, returns the original tool and then writes G54 Z. RESET and E-stop cancel pending writes. If T31 is still mounted after RESET, use MDI to select the original cutter and ATC FWD to exchange it. The spindle is inhibited while the work probe is installed.

O01001 cuts a pocket and four holes. O01002 drills a bolt circle. O01003 follows a helical groove. O01004 shows cutter compensation. O01005 traverses the full X and Y travel at Z home and exchanges T01 and T31 without cutting. O01006 drills a six-hole circle using WHILE, SIN, COS and G73. Select a program from the file menu at the bottom left. The pencil opens the editor. Files you save remain in this browser’s storage.

The supported NC subset includes G00–G03, G04, G17–G21, G28, G40–G43, G49, G53–G59, G65, G73–G74, G80–G85, G89–G91, G94–G95, G98–G99, G110–G129, G154 P1–P99, M00–M06, M08–M09, M19, M30–M31, M33 and M97/M98/M99 calls. Unsupported commands generate an alarm. G00 uses a shared acceleration profile with individual axis endpoints. For a local routine, use M97 P100 L2 to run the N100 section twice. Put the section after M30 and end it with M99. Use separate call and return blocks and unique labels. The simulator limits repeats to 1–99 and nesting to five levels. G01–G03 use the programmed feed. M06 retracts to Z home and stops the spindle and coolant. The option to pre-call a tool follows the manual’s 80-line look ahead and its stop barriers.

The app is an educational visualization. The fixture, tool holders, timing, collision tests and cutting do not establish that a real machine can run a program safely. Compare all dimensions and operating procedures against the [machine notes](machine.md) and the specific machine’s documentation.

## Doors and windows

Select **Machine**. Click the chrome pull or **Open door** to slide the front door. Choose **Side windows** just below the door button to raise the left or right pane. The camera turns to the selected side. The left pane carries a folded metal rail and spring tab. The right pane has a tubular pull. Click the raised pull to lower either pane. See the [current left handle](changes/cutting.png) and the [window menu](changes/doors-coolant-details.png).

Opening a panel during a simulated cycle puts the control on hold and switches off the spindle command, coolant and auger. Wait for all three panels to close fully and press **CYCLE START** to resume. Closing a panel alone leaves the cycle on hold. These are simulator controls. Follow the specific machine’s handbook for physical operation.

## Cutting and cleanup

Run O01001 and switch to **Cut** to follow the cutter. Choose **Inside** to see chips on the vise, table and pan, or **Machine** to see the wet front door. A chip that sticks to a pane moves with it. **Top → Measure surface** hides particles while you pick the measurement points.

The pendant keys **CHIP FWD**, **CHIP STOP** and **CHIP REV** control the simulated auger. With **CHIP FWD** active, chips in the channel travel toward the left outlet. Once the cycle and all outputs have stopped, choose **Workshop → Service → Clear chips and coolant** to remove debris and liquid while preserving the cut. [How the simulation works](cutting.md)

## Import and probe a STEP workpiece

1. Open **Setup → Import STEP**. Select a Z-up STEP solid up to 25 MiB. For a first run, use [the example with a 32 mm bore](../tests/bore-32.step). The reader runs on your device. The web version loads the STEP library when first needed.
2. Review the top projection and dimensions, choose the material, then use **Open vise → Replace and clamp**. The shape is centered in XY with its highest surface at the top of the stock envelope. Check contact with the jaws and parallels yourself. Existing offsets remain in place.
3. Open **Machine specs → Probe cycle → T31 · Bore center**. Enter 0 for X and Y on the example. Use **Run probe cycle**. After both tool changes, reopen Machine specs for the result. The example should report a 32 mm diameter.
4. For a boss, select a point near its center. For edges and corners, enter a point on the top surface. The probe seeks the first boundary in each selected direction. An intervening pocket may be picked up instead of the outer perimeter. The default 6 mm ball approaches at 3 mm center depth when there is enough clearance. Shallower pockets use a reduced depth. Opposing spans that disagree by more than 0.6 mm trigger an alarm. Round cycles can repeat the X pair after finding Y. Opposing spans cannot establish circularity.
5. Only the selected G54 axes update after successful return. RESET cancels pending writes. If T31 remains mounted, select a cutter in MDI and use ATC FWD before resuming.

Press **CURRENT COMMANDS** repeatedly or use the horizontal cursor keys to select active codes, tool table, timers or Macro Vars. Remaining time uses nominal feed. **Sound** enables locally synthesized spindle, tooth, pump, auger and tool-change audio.

## Workshop

Open **Workshop** in the top toolbar. [See annotated controls](changes/proveout-details.png).

### Verify, cut and turn the part over

1. On the default O01001 setup, choose **Verify → Verify program**. The simulator runs a copy of the current program, offsets, tools, service state and stock. It resumes program stops automatically, lists warnings and stops at the first blocking fault. Review the source line and clearances. Export JSON before leaving this page to keep the result.
2. Close the dialog and press **CYCLE START**. After completion select **Top**. This view uses parallel projection. Drag to pan, zoom to inspect the mounting and choose **Reset view** to center the part.
3. **Inspect** should show a 112 × 48 mm opening, 5 mm depth and 27 mm remaining at the center. Choose **Add to report**. In **Report**, drag across the spindle load plot or use the arrow keys, Home and End. Each sample points to the tool and source line. Export the report before changing setups.
4. In **Probe**, select **Rectangular pocket · XY**, X0 Y0 and **Update G56**. Choose **Start measurement**. Reopen Probe for the returned center and spans. **Measure only** leaves registers alone. Other routines include surfaces, bores, bosses, edges, corners, webs and channels. **Front edge · angle** uses two points to establish the chosen G54–G59 frame within ±10°. Use G17 for arcs in rotated frames.
5. In **Workholding**, open the vise, select **Flip about X**, set **G55 · top center**, and inspect the support map. Try an X shift of 12 mm. **Clamp setup** applies the preview. In **Inspect**, the pocket now appears underneath. Turning 90° requires the new depth to fit the 140 mm limit. Geometric contact alone cannot establish stability.

### Tools, imports and exercises

- **Fixture CAD** places one Z-up STEP accessory on the table alongside the vise. Adjust X, Y and rotation, check placement and select **Mount fixture**. The mesh limit is 150,000 triangles and 400,000 vertices. The virtual model assumes fixation at the table.
- **Fusion** accepts posted three-axis NC and [Fusion tool library JSON](https://help.autodesk.com/cloudhelp/ENU/Fusion-CAM/files/MFG-REF-LIBRARY-EXP-IMP.htm). Review the staged tool numbers, units, holder substitutions and H/D changes. Try the [drill example](../examples/fusion/fixture-plate.nc) or [paired taps](../examples/fusion/thread-pair.nc) on fresh stock. Applying the import fits selected tools. Verify before starting a simulated cycle.
- **Calibrate** imports and exports metric JSON for the disc, spindle probe, rapid run-up, spindle ramp and exchange time. Applying resets the virtual reference height. **Save / load** also retains the profile, accessory, material intervals, offsets and tool state. Recordings and reports are transient.
- **Service** shows air, coolant, filter and lubrication status. Simulate a fault, restore the indicated supply and press RESET. Clear chips and coolant to inspect the cut. **Practice** gives separate exercises for blank height, broken tools, air, H01, overtravel and an angled edge. Check the objective and end practice to restore the original session.
- **Tooling** previews the CT40 holder, cutter, stickout and holder clearance. Set flute length, shank, drill angle or tap pitch and hand as applicable. Fitting a new assembly refreshes the cutting edge. Switching wear off retains existing damage.

### Programming

[Haas macros](https://haascnc.com/service/online-operator-s-manuals/mill-operator-s-manual/mill---macros.html) are modeled as a subset. Use #1–33, #10000–10999 and legacy aliases #100–199, #500–699 and #800–999. M98 calls a numbered program in the library. G65 creates local arguments. M99 returns. IF, GOTO and WHILE/DO/END are bounded. CURRENT COMMANDS → Macro Vars shows the active bank. ALARMS includes the active fault, messages, stop history and recent keys.

For [G84](https://haascnc.com/service/codes-settings.type=gcode.machine=mill.value=G84.html) or G74, use the matching hand, pilot and pitch. G94 uses feed per minute and [G95](https://haascnc.com/service/codes-settings.type=gcode.machine=mill.value=G95.html) feed per revolution. Synchronized strokes retain pitch on reversal. Thread removal is a mean-diameter approximation. The helical crest is visual. See [thread display limits and setup](accuracy-v2.md). G73 retracts locally, G83 returns to R, and G85 and G89 feed back out. Proprietary probing macros and arbitrary Fusion output are outside this subset.

### Other controls

- **VPS** opens [29 forms](vps-forms.md). Double-click a directory and select a form, enter each field and press **Enter**, then select **Generate Gcode**. Choose **Output to MDI** or **Save new program**. The latter returns to the editor. Press **MEMORY** to run the saved program. For measurements, start with a cutter installed, arrange the required feature under the probe and regenerate the whole program after changing a field or switching units. A probing cycle commits its measurements after a successful return. Use these programs only in this simulator.
- **Inspect** shows a section through the selected point. Pick two points to measure distance. Diameter estimates use opposing spans and cannot establish roundness. **Compare STEP** needs a closed Z-up target with matching dimensions and orientation. Gold indicates extra material and red indicates missing material. The sample grid can miss small features.
- **Replay** reconstructs program or MDI motion on a copy of the stock. Drag in either direction. Long runs can discard earlier frames. Use **Replay collision** on a recorded alarm to find the stopped position.
- **Save / load** keeps named projects in this browser for the current site. Select a name, then use Load setup. Save replaces that name. Export a portable copy before clearing browser data. Imported projects replace the current setup.
- **Camera** starts a slow orbit. Drag to take control again. Coolant sheen and contact shading are illustrative.
