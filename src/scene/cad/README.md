# Haas 05-0002 CAD mesh

The mesh in `haas-05-0002.json` was tessellated from the original manufacturer STEP assembly downloaded from the **3D Model (STEP)** link on the [Haas product page](https://www.haastooling.com/fr/p/05-0002).

Direct source URL  
https://www.haastooling.com/fr/content/dam/haascnc/ecommerce-assets/3d-models/05-0002.STEP

The STEP header identifies `05-0002_vise_model_STEP_2020-11.STEP`, exported from SolidWorks 2020 on November 24, 2020. Its 14 solids are preserved individually. The converter uses Open Cascade, 0.18 mm linear deflection and 0.22 radian angular deflection, producing 43,925 triangles. Source dimensions are millimeters.

Rendering rotates the original STEP coordinate system to the machine table and centers its 438 mm body on the table. The fixed jaw face stays at table Y146.5 mm. The moving jaw, its fasteners and nut move together. The sheet cover span changes with the opening to avoid passing through the moving jaw. The separate mounting hardware and parallels are dimensioned models. The OTS remains a drawing-based model and is not sourced from this vise STEP.

Manufacturer geometry remains attributable to Haas Automation. This file grants no additional rights to its CAD geometry.
Source STEP SHA-256 is `0a2bd98907dc86b7d2b313663dd89371a14d30f5cb8c7e8196c8b7c433f323fa`. The original file is retained in the local `release/cad` folder. Run `python scripts/convert-step.py input.STEP output.json` with `cadquery-ocp` installed to regenerate the mesh.
