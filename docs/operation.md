# Using the Super Mini Mill simulator

Open `release/Super-Mini-Mill-Simulator.html` in Edge or Chrome, or use the public GitHub Pages site. The default state is powered, homed, in millimeters and ready to run O01001.

Use **CYCLE START** to run, **FEED HOLD** to pause, **RESET** to cancel and **Setup** to exchange stock. **Top → Measure surface** measures the pocket depth after the sample finishes. Choose **SMTC** to view a cutaway of the 30-pocket tool changer. **CURRENT COMMANDS → Tool Table** shows the spindle and numbered pockets. Enter a T number or P number in MDI and press **ATC FWD** to exchange tools.

Open **Machine specs → Probe cycle**. Use the active tool to reference the OTS height, measure length, check length within 0.1 mm or measure a flat end mill diameter. T31 temporarily carries the spindle probe for **Set G54 Z**. Enter X and Y relative to stock center. The simulator samples a flat area twice, retracts, returns the original tool and then writes G54 Z. RESET and E-stop cancel pending writes. If T31 is still mounted after RESET, use MDI to select the original cutter and ATC FWD to exchange it. The spindle is inhibited while the work probe is installed.

O01001 cuts a pocket and four holes. O01002 drills a bolt circle. O01003 follows a helical groove. O01004 shows cutter compensation. O01005 traverses the full X and Y travel at Z home and exchanges T01 and T31 without cutting. Select a program from the file menu at the bottom left. The pencil opens the editor. Files you save remain in this browser’s storage.

The supported NC subset includes G00–G03, G04, G17–G21, G28, G40–G43, G49, G53–G59, G80–G83, G90–G91, G94, G98–G99, M00–M06, M08–M09, M30–M31, M33 and local M97/M99 calls. Unsupported commands generate an alarm. G00 uses a shared acceleration profile with individual axis endpoints. For a local routine, use M97 P100 L2 to run the N100 section twice. Put the section after M30 and end it with M99. Use separate call and return blocks and unique labels. The simulator limits repeats to 1–99 and nesting to five levels. G01–G03 use the programmed feed. M06 retracts to Z home and stops the spindle and coolant. The option to pre-call a tool follows the manual’s 80-line look ahead and its stop barriers.

The app is an educational visualization. The fixture, tool holders, timing, collision tests and cutting do not establish that a real machine can run a program safely. Compare all dimensions and operating procedures against the [machine notes](machine.md) and the specific machine’s documentation.
