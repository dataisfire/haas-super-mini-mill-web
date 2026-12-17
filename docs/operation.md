# Using the Super Mini Mill simulator

Open `release/Super-Mini-Mill-Simulator.html` in Edge or Chrome, or use the public GitHub Pages site. The default state is powered, homed, in millimeters and ready to run O01001.

Use **CYCLE START** to run, **FEED HOLD** to pause, **RESET** to cancel and **Setup** to exchange stock. **Top → Measure surface** measures the pocket depth after the sample finishes. Choose **SMTC** to view a cutaway of the 30-pocket tool changer. **CURRENT COMMANDS → Tool Table** shows the spindle and numbered pockets. Enter a T number or P number in MDI and press **ATC FWD** to exchange tools.

**Machine specs → Measure tool length with OTS** retracts, approaches the right-hand stylus, measures the active tool and updates its length offset after a completed cycle. RESET and E-stop cancel. The fixed rear vise jaw keeps the rear stock face in place when you change stock depth.\n\n**Machine specs** shows travel, table dimensions, spindle options, magazine contents and Haas source links. The companion **SETTING** screen covers the modeled NGC settings. Setting 9 selects MM or INCH. The five supplied examples require MM. Setting 40 changes radius or diameter entry in the tool offset table. Settings 77 and 162 determine how integers without a decimal point are interpreted. Decimal points in NC files remove that ambiguity.

O01001 cuts a pocket and four holes. O01002 drills a bolt circle. O01003 follows a helical groove. O01004 shows cutter compensation. O01005 traverses the full X and Y travel at Z home and exchanges T01 and T31 without cutting. Select a program from the file menu at the bottom left. The pencil opens the editor. Files you save remain in this browser’s storage.

The supported NC subset includes G00–G03, G04, G17–G21, G28, G40–G43, G49, G53–G59, G80–G83, G90–G91, G94, G98–G99, M00–M06, M08–M09, M30–M31 and M33. Unsupported commands generate an alarm. G00 moves each axis at its rapid rate. G01–G03 use the programmed feed. M06 retracts to Z home and stops the spindle and coolant. The option to pre-call a tool follows the manual’s 80-line look ahead and its stop barriers.

The app is an educational visualization. The fixture, tool holders, timing, collision tests and cutting do not establish that a real machine can run a program safely. Compare all dimensions and operating procedures against the [machine notes](machine.md) and the specific machine’s documentation.
