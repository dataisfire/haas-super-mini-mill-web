# Super Mini Mill accuracy review

[Body inventory](cad-audit.csv) covers all 185 tessellated solids in the January 2024 Rev 2 file. Bounds are in the export coordinate system, in mm. The base mesh already contains the four leveling stations, so the separate single pad example (59–62) is excluded. The pad clusters around X ±324 and Z −213 / 778 agree with the [layout, p. 2](https://pub-aem.haascnc.com/content/dam/haascnc/pdp_feed/mld/sminimill_mld_01_2024.pdf#page=2) spacing within drawing precision.

The Z cover uses solid 32’s 373.412 mm envelope and ten fold positions. It follows Z instead of leaving the extended export fixed. Y leaves retain overlap over the full stroke. The replacement wipers and opposed spindle keys are approximations. The keys follow the X slots of the supplied CT40 holder. Custom holder meshes may have different slots.

[Haas SMTC alignment](https://haascnc.com/service/troubleshooting-and-how-to/how-to/vmc---smtc---double-arm---alignment.html) and drawing pp. 5–6 inform the arm registration. The index marker now follows actual drum rotation. The gates have equal opening and closing times and the pocket waits for arm release. Phase durations are simulator estimates, without frame timing from this machine.
