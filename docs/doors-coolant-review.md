# Super Mini Mill | Enclosure and flood coolant review

This local preview starts at `999067f` on its own branch, `eugene-doors-coolant-preview`. The reference comparison uses the earlier `3947f7c` doors, Eugene's supplied spindle and the integrated machine.

## What the downloads establish

| Source | What I checked | Decision |
| --- | --- | --- |
| `sminimill_mld_01_2024.pdf` | The six pages match the simulator's offline January 10, 2024 drawing byte for byte. [Page 3](https://pub-aem.haascnc.com/content/dam/haascnc/pdp_feed/mld/sminimill_mld_01_2024.pdf#page=3) calls out a 533 mm front opening, 583 mm auto-window span, 743 and 1,505 mm window levels, 855 mm table and 596 mm spindle depth. Haas allows 13 mm variation from sheet-metal stackup. | Use the opening dimensions as nominal references. Keep the programmable axis limits separate from the drawing's layout clearances. |
| `mm_solid_models_01_2024.zip` | The standard Mini Mill STEP has 174 solids. The two side blanks match the SMM's 647.7 × 914.4 mm blanks. Both models have a 517 × 827 mm front blank. The standard model lacks the matching 30-pocket SMTC and double arm. | Keep the 185-solid Super Mini Mill Rev 2 assembly. The larger file size does not imply a better fit. The part names in the standard model identify the auto window and P-Cool. |
| `haas super mini mill.mch` | The Fusion machine definition gives negative table X and Y directions and positive head Z. Extents are rounded to ±203, ±178 and −381 to 0 mm. It specifies a 483 mm attachment height, 10,000 rpm, 31 positions and 4.2 s. | Retain 406.4 × 355.6 × 381 mm travel, 482.6 mm maximum nose height, 30 pockets plus spindle and 4.2 s chip to chip. The [linked Fusion design](https://cam.autodesk.com/machines/machines/haas%20super%20mini%20mill.f3d) was checked through its embedded previews only. |

## What to change

1. Reuse the earlier dark sliding door, chrome pull, window reflections and wet glass. The integrated build offsets the parked STEP door forward 82 mm, across the badge and rack. The left jamb returns to 571.5 mm from the spindle axis. There is room to slide the frame behind it and leave just the pull accessible. Keep the sill stationary.
2. Restore the manual side windows and low handles. The extra vertical bar in the right window belongs to the automatic option. The [Haas installation procedure](https://www.haascnc.com/service/troubleshooting-and-how-to/how-to/mini-mill-super-mini-mill---installation.html) describes latches in the raised position and locks in the lowered position. The drawing's automatic window dimensions guide the manual reconstruction. The drawing does not specify manual lift travel or handle dimensions.
3. Omit the right-hand P-Cool unit and bracket for a flood-only machine. The Mini Mill STEP explicitly identifies the eleven solids with part number 10000247410. [Drawing page 4](https://pub-aem.haascnc.com/content/dam/haascnc/pdp_feed/mld/sminimill_mld_01_2024.pdf#page=4) shows this hardware, and [Haas AD0197](https://www.haascnc.com/service/troubleshooting-and-how-to/how-to/pcool---installation---mini-mill--super-mini-mill---ad0197.html) documents the programmable nozzle option separately from flood coolant.
4. Use Eugene's actual stainless ring and five short nozzles. Matching the discharge ends to the SMM export places the supplied mesh 8.9 mm higher than Eugene's 483 mm reference offset. The five independent fits range from 8.896 to 8.910 mm. Use one set of coordinates for the models, stream origins and clearance checks.
5. Check open, closed and cutting states in matching views, inspect the door pocket and window guides, and test cycle holds, coolant shutoff, chip contacts, tool changes and the existing vise and OTS.

[Machine data and limitations](machine.md) · [Earlier integration](eugene-integration.md)
