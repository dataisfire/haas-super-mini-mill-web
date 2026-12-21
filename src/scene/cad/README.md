# Haas 05-0002 CAD mesh

The mesh in `haas-05-0002.json` was tessellated from the original manufacturer STEP assembly downloaded from the **3D Model (STEP)** link on the [Haas product page](https://www.haastooling.com/fr/p/05-0002).

Direct source URL  
https://www.haastooling.com/fr/content/dam/haascnc/ecommerce-assets/3d-models/05-0002.STEP

The STEP header identifies `05-0002_vise_model_STEP_2020-11.STEP`, exported from SolidWorks 2020 on November 24, 2020. Its 14 solids are preserved individually. The converter uses Open Cascade, 0.18 mm linear deflection and 0.22 radian angular deflection, producing 43,925 triangles. Source dimensions are millimeters.

Rendering rotates the original STEP coordinate system to the machine table and aligns its actual mounting-hole pair with the middle T-slot. The fixed jaw face stays at table Y72.5 mm. The moving jaw, its fasteners and nut move together. The sheet cover span changes with the opening to avoid passing through the moving jaw. The separate mounting hardware and parallels are dimensioned models. The OTS remains a drawing-based model and is not sourced from this vise STEP.

Manufacturer geometry remains attributable to Haas Automation. This file grants no additional rights to its CAD geometry.
Source STEP SHA-256 is `0a2bd98907dc86b7d2b313663dd89371a14d30f5cb8c7e8196c8b7c433f323fa`. The original file is retained in the local `release/cad` folder. Run `python scripts/convert-step.py input.STEP output.json` with `cadquery-ocp` installed to regenerate the mesh.
The two mounting bores in base solid 13 have STEP axes X=-145, Z=±97.5 mm. Their radii are 9 mm, with 17 mm radius raised pads at Y22–24 mm. The transformation places these axes directly over the middle table slot, 195 mm apart. Two M12 socket-head screws use washers seated at Y24 mm and T-nuts under the slot lips. The CAD underside M6 alignment-key positions are at Z=±66.5 mm.

## CT40 tooling

Haas STEP sources include the [04-0010 holder and nut](https://www.haastooling.com/p/04-0010), [04-0293 pull stud](https://www.haastooling.com/p/04-0293), [04-0249 ER32 family](https://www.haastooling.com/p/04-0249), [03-0517 end mill](https://www.haastooling.com/p/03-0517) and [03-1336 drill](https://www.haastooling.com/p/03-1336).

Convert each STEP with scripts/convert-step.py into tmp using the part number as basename and ER32 for the collet. Run `python scripts/tool-assembly.py tmp` from the repository root. The converter registers the gauge plane at zero and stores integer micrometres in ct40.json. Nut projection is 63.5 mm. The pull stud omits its internal thread. The visible collet face adapts to shank size. T1 and T2 use the supplied shank envelopes with reconstructed flutes. Other cutters and parked tools use procedural geometry.

The ER25 holder meshes come from Haas [04-0008](https://www.haastooling.com/p/04-0008) and [04-0009](https://www.haastooling.com/p/04-0009) STEP files via scripts/tool-assembly.py. The simulated collet face, cutters and magazine representations are approximations.

## Super Mini Mill Rev 2

The supplied `smm_solid_models_01_2024.zip` contains the Haas assembly `smm_solid_models_01_2024_Rev_2.STEP`. The converter requires SHA-256 `809293fb86665633b4ad77d6487fc32519a31c14abed35ce5895d68d587cbef3` because the assembly indices and cut planes belong to that export.

The browser asset `haas-smm-2024.json.gz` retains 185 named records, source bounds and colors. The simplified meshes contain 598,784 triangles after processing. Coordinate steps are 0.01 mm, independent of the source tolerances. Render geometry is unsuitable for machining or metrology. Material overrides and datums live in [machineCAD.ts](../machineCAD.ts). The assembly omits duplicate fixed representations of moving components and replaces the front keys, controls, carousel, access panels and optional coolant hardware where necessary. A headless [geometry test](../../../tests/eugene-cad.test.ts) decodes the actual asset, checks bounds and raycasts through the table at the three fixture axes.

Regenerate with Python, cadquery-ocp, numpy and fast-simplification. The example assumes the original ZIP was extracted to the adjacent reference folder. The first command creates the intermediate folder if needed.

```powershell
New-Item -ItemType Directory -Force tmp/eugene
py -3.12 scripts/extract-machine.py ../eugene-reference/haas-2024/smm_solid_models_01_2024_Rev_2.STEP tmp/eugene/tessellation.json
py -3.12 scripts/pack-machine.py tmp/eugene/tessellation.json src/scene/cad/haas-smm-2024.json.gz
```

The [Eugene collaboration](../../../docs/eugene-integration.md) adds the supplied reference tool catalogue and model assets. Those sources are separate from the Haas machine and vise assemblies.

## Flood coolant

The ring and its five outlets come from [Eugene’s Super Mini Mill simulator](https://super-mini-mill-sim.vercel.app/), supplied in `mini-mill-main.zip`. Run this from the repository root with the original reference unpacked in the adjacent folder.

```powershell
node scripts/extract-eugene-flood.mjs ../eugene-reference/mini-mill-main/site/assets/smm-model.js
```

The [converter](../../../scripts/extract-eugene-flood.mjs) reads the model as JSON. It keeps indexed triangles and authored normals for `Z-Axis:1` Body5 and Bodies 2, 3, 6, 7 and 8. Body4 belongs to the optional programmable nozzle. The fitted render mesh lives in `eugene-flood.json`. Its 8.9 mm vertical adjustment aligns the outlets to the Rev 2 spindle. Three small mounting saddles are reconstructions.

The same pass writes [five outlet centers and four clearance bands per nozzle](../../cnc/flood-geometry.json). [Geometry tests](../../../tests/flood-hardware.test.ts) check stream origins against the outlet rims and test every mesh vertex against the collision envelopes. See the [drawing review](../../../docs/doors-coolant-review.md) for the door and window fit.
