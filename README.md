# Haas Super Mini Mill simulator

**Physical accuracy v6** · [Annotated comparisons](docs/changes/physical-v6.png) · [Reference frames, controls and tests](docs/physical-v6.md) · [Contact audit](docs/contacts-v6.csv)

**Physical accuracy v5** · [8 annotated comparisons](docs/changes/physical-v5.png) · [Controls, sources and verification](docs/physical-v5.md) · [Contact audit](docs/contacts-v5.csv)

**Physical accuracy v4** · [9 annotated comparisons](docs/changes/physical-v4.png) · [Controls, sources and verification](docs/physical-v4.md) · [Contact audit](docs/contacts-v4.csv)

**Physical accuracy v3** · [12 annotated comparisons](docs/changes/physical-v3.png) · [Geometry checks, source notes and limitations](docs/physical-v3.md)

**[Open the simulator](https://dataisfire.github.io/haas-super-mini-mill-web/)** · [Mist and drainage comparison](docs/changes/flow.png) · [Coolant comparison](docs/changes/spray.png) · [Previous comparison](docs/changes/cutting.png) · [Handle, cutting and chip simulation](docs/cutting.md) · [Test results](docs/verification.md)

**Accuracy preview** · [SMTC spindle close-up](docs/changes/collar.png) · [Spindle cable carrier comparison](docs/changes/crown.png) · [Annotated changes](docs/changes/accuracy.png) · [Controls and assumptions](docs/accuracy-v2.md) · [185 CAD bodies](docs/cad-audit.csv)

Open either window from **Machine → Side windows** to see the matching [folded sheet-metal pulls](docs/changes/right-pull.png) and [covered latch recesses](docs/changes/header.png). The [sliding roof panel](docs/changes/roof.png) travels with the front door. Close the window, start O01001 and select **Cut** to watch the chips and five coolant jets. After the cycle, use **Workshop → Service → Clear chips and coolant** to inspect the machined part.

**Doors and flood coolant** · [11 circled comparisons](docs/changes/doors-coolant.png) · [Window controls](docs/changes/doors-coolant-details.png) · [5 mobile comparisons](docs/changes/mobile-access.png) · [Drawing and model review](docs/doors-coolant-review.md)

To run offline on Windows, install Node.js 22.14 or later and run `npm.cmd ci` followed by `npm.cmd run standalone` from the checkout. Open `release/Super-Mini-Mill-Simulator.html` in Chrome or Edge. Keep the optional `release/references` folder next to it for the local handbook links.

**Eugene collaboration** · [15 earlier changes](docs/changes/eugene-merge.png) · [All 29 VPS forms](docs/vps-forms.md) · [Verification and limits](docs/eugene-integration.md)

To try the integration, open **VPS → PROBING → TOOL SETTING → Probe Manual Length**, enter **2**, press **Enter** and choose **Generate Gcode → Save new program**. Select **MEMORY → CYCLE START** to measure T02.

[Assembly, coolant and finish comparison](docs/changes/polish.png)

[Door clearance and pendant visibility comparison](docs/changes/clearance.png)

[First CAD and Eugene integration checkpoint](docs/changes/eugene-integration.png)

**[Annotated comparison](docs/changes/proveout.png)** · **[Ten Workshop views](docs/changes/proveout-details.png)** · [Run a complete setup](docs/operation.md#workshop) · [Test results](docs/verification.md)

**[Open the simulator on GitHub Pages](https://dataisfire.github.io/haas-super-mini-mill-web/)** and try **Workshop → Verify → Verify program** to check the sample on a copy of the stock.

[Part verification changes](docs/changes/verification.png) · [Annotated Workshop views](docs/changes/verification-details.png) · [Workshop guide](docs/operation.md#workshop)

[Workshop comparison](docs/changes/workshop.png) · [STEP import and work probing](docs/operation.md#import-and-probe-a-step-workpiece) · [Example STEP plate](tests/bore-32.step)

[Annotated before-and-after screenshots for the physical fidelity update](docs/changes/physical-fidelity.png)

An independent fork of [neka-nat/haasvf2-web](https://github.com/neka-nat/haasvf2-web/tree/422b43a) for the **redesigned 2024 Super Mini Mill (SMINIMILL)**. The simulator pairs a three-axis machine with a working control pendant, stock removal, a side-mount tool changer and an English guide.

![The enclosed Super Mini Mill with its operator pendant](docs/simulator.png)

## Open it on Windows

For offline use, double-click **Super-Mini-Mill-Simulator.html** in the `release` folder. From a fresh checkout, run `npm.cmd ci` and `npm.cmd run standalone` to create it. Use a modern Edge or Chrome browser with WebGL 2. The simulation runs from the file with no network, account, installer or server.

If you have the optional reference PDFs, place them in `release/references` before building. Keep the folder beside the HTML to use the offline links in **Machine specs → Haas sources**. The HTML alone contains the code, geometry, fonts, programs and notices. Online source links require a connection.

## Try it

1. Press **CYCLE START** to run O01001. The first tool mills a pocket. The second drills four holes. **FEED HOLD** pauses motion and **CYCLE START** resumes.
2. Select **Top → Measure surface**. Pick the pocket floor, then an uncut point on the plate. The difference should be **5.00 mm**.
3. Open the program list at bottom left and choose **O01005**. Use **Inside** for the full X/Y travel and **SMTC** for the exchange between T01 and T31. Select **CURRENT COMMANDS → Tool Table** to watch pocket 30.
4. Open **Machine specs** to check axis positions, clearance, spindle rating and pocket assignments. The default spindle is 10,000 rpm. The modeled option is 15,000 rpm. All six examples expect Setting 9 **MM**.

5. Try **Workshop → Verify → Verify program** on fresh stock. After the cut, review **Report**, then use **Probe → Rectangular pocket · XY** to measure the center. **Workholding** lets you turn the same part over for a second operation.
6. **O01006** demonstrates a macro-driven bolt circle. **Workshop → Fusion → Try G84 / G74** stages a pilot drill and two opposite-hand taps. **Practice** offers six independent exercises.

![A paused tool exchange in the side-mount changer with the pocket table open](docs/changer.png)

The fixture uses Haas’s original 05-0002 STEP assembly with two bolts through its mounting bores and a right-hand Renishaw OTS. The vise retains all 14 CAD solids. The OTS and mounting hardware are dimensioned models. Open **Machine specs → Probe cycle** for tool measurement, reference height, length checks and T31 work probing. See [operation](docs/operation.md) and [model assumptions](docs/machine.md#physical-model). [Fixture dimensions and mounting notes](docs/machine.md#virtual-fixtures-and-limits) explain the selected parallels and mounting positions.

![Haas vise and right-hand OTS mounted on the table](docs/fixture.png)

## Which machine is this?

The [Haas redesign brochure](https://pub-aem.haascnc.com/content/dam/haascnc/assets/seriesflyers/mini-mill-reboot/23_12_MiniMill_4Pager.pdf) distinguishes this model from earlier Super Mini Mills. It has 16 × 14 × 15 in of travel, a 36 × 12 in T-slot table, a 40-taper spindle and 30 magazine pockets plus the spindle. Older carousel machines, the Super Mini Mill 2 and the Mini Mill have different specifications.

- [Machine data and source notes](docs/machine.md) map the model to the Haas datasheet, dimensioned drawing and NGC operator’s manual. They explain the differing Z dimensions.
- [Functional verification report](docs/verification.md) documents the checks, the inch-mode probe fix and remaining simulation limits.
- [Simulator guide](docs/operation.md) covers setup, offsets, keyboard commands, supported NC blocks and limitations.
- [日本語の概要](README.ja.md) gives a short Japanese introduction.

**For visualization and practice only.** The machine geometry, motion, cutting, alarms and timing are simulations. This application cannot control a mill or establish that a program, setup or cutting condition is safe. The included programs target only the virtual fixture.

## Build and test

Use Node.js 22.14 or later and npm. In PowerShell, from this folder, run

```powershell
npm.cmd ci
npm.cmd run dev
```

Open the loopback address printed by Vite. The following commands also work from the project root.

| Command | Result |
| --- | --- |
| `npm.cmd test` | Run controller, geometry, collision, NC and pendant tests |
| `npm.cmd run build` | Check TypeScript and build the static app in `dist` |
| `npm.cmd run preview` | Serve the production build on loopback |
| `npm.cmd run standalone` | Build the self-contained HTML in `release` |
| `npm.cmd run format:check` | Check formatting |

The browser tests use Playwright. Set `$env:CHROME_CHANNEL = 'chrome'` or `'msedge'` to use an installed browser. With the variable unset, install Playwright Chromium with `npx.cmd playwright install chromium`.

```powershell
$env:CHROME_CHANNEL = 'chrome'
npm.cmd run build
npm.cmd run test:browser
npm.cmd run test:advanced
npm.cmd run standalone
npm.cmd run test:standalone
npm.cmd run test:advanced -- --standalone
npm.cmd run test:collab
npm.cmd run test:collab -- --standalone
node scripts/capture-access.mjs
node scripts/capture-access.mjs --standalone
```

Screenshots go to `test-results`. The standalone test disables networking. The optional Haas and Renishaw PDFs stay outside Git and are never fetched by the build. See the [reference file list](docs/machine.md#local-reference-files) to restore PDF links in another checkout.

## Project layout and provenance

- [Machine constants](src/cnc/machine.ts), [settings](src/cnc/settings.ts), [planner](src/cnc/planner.ts), [controller](src/cnc/controller.ts) and [stock model](src/cnc/stock.ts) define the simulation.
- [Scene](src/scene), [pendant](src/panel) and [interface](src/ui) implement the machine, keyboard, control display, editor and reference panel.
- The Eugene integration was developed on `eugene-doors-coolant-preview`. The original repository is the `upstream` remote. Its original commit history remains intact. GitHub Pages builds the public site from the fork’s main branch with the workflow in `.github/workflows/pages.yml`.
- Haas and the machine names identify the equipment being simulated. This project is independent of Haas Automation. The upstream snapshot contains no project license file. [Third-party notices](public/third-party.txt) credit the included libraries, fonts, machine CAD and [Eugene’s simulator](https://super-mini-mill-sim.vercel.app/). Haas publications remain the property of their publisher.

## Physical realism

[Annotated comparison](docs/changes/realism.png) · [Controls, audio credits and simulation limits](docs/realism.md)
