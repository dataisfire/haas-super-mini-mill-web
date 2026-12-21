# Super Mini Mill | Enclosure and flood coolant review

[11 circled comparisons](changes/doors-coolant.png) · [Access controls](changes/doors-coolant-details.png) · [Mobile comparisons](changes/mobile-access.png) · [Operating instructions](operation.md#doors-and-windows)

This earlier review covers the door and coolant work through `733dcdf`. See the [folded left pull and chip simulation](cutting.md) for the current version.

The `eugene-doors-coolant-preview` branch combines the dark door and manual window styling from `3947f7c` with Eugene’s flood hardware and the January 2024 Super Mini Mill shell. The gold images show the previous integration at `c0fb6b8`. The teal images show this update.

## What the downloads establish

| Source | What I checked | Decision |
| --- | --- | --- |
| `sminimill_mld_01_2024.pdf` | The six pages match the simulator's offline January 10, 2024 drawing byte for byte. [Page 3](https://pub-aem.haascnc.com/content/dam/haascnc/pdp_feed/mld/sminimill_mld_01_2024.pdf#page=3) calls out a 533 mm front opening, 583 mm auto-window span, 743 and 1,505 mm window levels, 855 mm table and 596 mm spindle depth. Haas allows 13 mm variation from sheet-metal stackup. | Use the opening dimensions as nominal references. Keep the programmable axis limits separate from the drawing's layout clearances. |
| `mm_solid_models_01_2024.zip` | The standard Mini Mill STEP has 174 solids. The two side blanks match the SMM's 647.7 × 914.4 mm blanks. Both models have a 517 × 827 mm front blank. The standard model lacks the matching 30-pocket SMTC and double arm. | Keep the 185-solid Super Mini Mill Rev 2 assembly. The larger file size does not imply a better fit. The part names in the standard model identify the auto window and P-Cool. |
| `haas super mini mill.mch` | The Fusion machine definition gives negative table X and Y directions and positive head Z. Extents are rounded to ±203, ±178 and −381 to 0 mm. It specifies a 483 mm attachment height, 10,000 rpm, 31 positions and 4.2 s. | Retain 406.4 × 355.6 × 381 mm travel, 482.6 mm maximum nose height, 30 pockets plus spindle and 4.2 s chip to chip. The [linked Fusion design](https://cam.autodesk.com/machines/machines/haas%20super%20mini%20mill.f3d) was checked through its embedded previews only. |

## What changed

**Front door.** The previous STEP door moved forward by 82 mm as it opened and covered the badge and rack. The dark frame now slides 533 mm behind the fixed sheet metal. Its outer trim reaches 569 mm from the spindle axis, leaving 2.5 mm to the folded jamb. At full travel the chrome pull clears the left jamb by 10.2 mm. The sill stays fixed. Water and chip marks follow the moving glass.

**Side windows.** Both manual windows move independently. The center actuator on the automatic option is gone. The fitted sheet openings measure 583 mm across. Raycasts on each side put the lower and upper edges within 1 mm of the drawing’s nominal levels. The [Haas installation procedure](https://www.haascnc.com/service/troubleshooting-and-how-to/how-to/mini-mill-super-mini-mill---installation.html) describes the raised and lowered latches. The drawing dimensions refer to the automatic option. For the manual version, the simulated 681 mm lift leaves 6 mm above the pull and about 670 mm clear beneath the glass. The lift, stops, glazing thickness and handle dimensions are estimates.

**Spindle.** The unit on the right was the optional programmable coolant nozzle. The Mini Mill STEP identifies eleven solids with part number 10000247410. [Drawing page 4](https://pub-aem.haascnc.com/content/dam/haascnc/pdp_feed/mld/sminimill_mld_01_2024.pdf#page=4) depicts the hardware. [Haas AD0197](https://www.haascnc.com/service/troubleshooting-and-how-to/how-to/pcool---installation---mini-mill--super-mini-mill---ad0197.html) documents the P-Cool option. This configuration omits that unit and its bracket.

**Flood coolant.** Eugene’s stainless ring and five short nozzles sit 8.9 mm above their original 483 mm reference offset. The five individual fits to the Super Mini Mill outlet faces ranged from 8.896 to 8.910 mm. [One conversion](../src/scene/cad/README.md#flood-coolant) supplies the mesh, stream origins and nozzle clearance envelopes. Three small mounting saddles bridge the gap to the STEP standoffs. These supports are reconstructed. Stream shapes, chip trajectories, timing and interlock behavior are illustrative.

## Verification

- [Geometry tests](../tests/access-cad.test.ts) sweep the sliding frame, pull and both raised panes past the fixed shell, roof and rack. They also check the adjusted return folds for collapsed or inverted triangles.
- [Nozzle tests](../tests/flood-hardware.test.ts) locate the five outlet rims and check every mesh vertex against the clearance envelopes. [Access tests](../tests/manual-access.test.ts) cover reversal, simultaneous openings, coolant shutoff, chip contacts and closing travel.
- The [Chrome checks](verification.md#reproduce) exercise both 3D handles, the panes and the menu in the web build and the standalone file. A running program pauses on opening. Resume stays blocked until all panels finish closing.
- The matched 1280 × 800 captures use the same camera, stock, T01 and program. The cutting views pause O07911 with coolant on at X0 Y−18 Z−5 mm and 4,800 rpm. The [source images](changes/doors-coolant) include seven pairs and three extra views of the manual controls.

To rebuild the panels, use a second checkout of `c0fb6b8` with its production `dist` already built. From the updated checkout, run the following commands in PowerShell.

```powershell
$env:CHROME_CHANNEL = 'chrome'
npm.cmd run build
node scripts/capture-access.mjs ../previous-integration
node scripts/annotate.mjs docs/changes/doors-coolant.json docs/changes/doors-coolant
```

The [five mobile comparisons](changes/mobile-access.png) use `4926037` as their baseline. They show 390, 700 and 990 pixel views in matched 1280 × 800 frames with the right window raised. To reproduce these images, build that commit in a second folder, then run the following from the updated checkout.

```powershell
node scripts/capture-mobile.mjs ../previous-doors
node scripts/annotate.mjs docs/changes/mobile-access.json docs/changes/mobile-access
```

[Machine data and limitations](machine.md) · [Earlier integration](eugene-integration.md)
