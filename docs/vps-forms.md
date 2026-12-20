# VPS form checks

The [execution tests](../tests/eugene-matrix.test.ts) run one example per form in each unit system. Select a form below to see the field limits and the generated preview. The [example inputs](../tests/vps-cases.ts) go through the same field parser as the on-screen keypad.

All examples start with T01 in the spindle. Work measurement uses T31 and writes to G154 P99. The fixture is the standard 160 × 100 mm blank, with the specified test feature prepared where needed. Probe Z and XY distances are in millimetres in the results table.

These previews are for simulator review only. Regenerate from the form inside the simulator to run an example. The preview omits the final measurement metadata line. G65 identifiers show what the template emits. The simulator executes its own contact routines.

| Form | MM / INCH | Output | Result checked |
| --- | --- | --- | --- |
| [FACE MILLING](#form-face) | Pass / pass | NC | T01 faces the blank |
| [RECTANGULAR POCKET](#form-rpkt) | Pass / pass | NC | T01 mills a rectangular pocket |
| [CIRCULAR POCKET](#form-cpkt) | Pass / pass | NC | T01 mills a circular pocket |
| [BOLT PATTERN](#form-bolt) | Pass / pass | NC | T02 peck drills four holes |
| [STRAIGHT MILLING](#form-line) | Pass / pass | NC | T01 cuts a straight slot |
| [Bore](#form-p0) | Pass / pass | P9832, P9810, P9814, P9833 | Center a 32 mm bore |
| [Boss](#form-p1) | Pass / pass | P9832, P9810, P9811, P9814, P9833 | Center a 32 mm boss and touch Z |
| [Rectangle Pocket](#form-p2) | Pass / pass | P9832, P9810, P9812, P9833 | Center a 40 × 28 mm pocket |
| [Rectangle Block](#form-p3) | Pass / pass | P9832, P9810, P9811, P9812, P9833 | Center the 160 × 100 mm block and touch Z |
| [Web X Axis](#form-p4) | Pass / pass | P9832, P9810, P9811, P9812, P9833 | Find the outside X center |
| [Pocket X Axis](#form-p5) | Pass / pass | P9832, P9810, P9812, P9833 | Find the inside X center |
| [Web Y Axis](#form-p6) | Pass / pass | P9832, P9810, P9811, P9812, P9833 | Find the outside Y center |
| [Pocket Y Axis](#form-p7) | Pass / pass | P9832, P9810, P9812, P9833 | Find the inside Y center |
| [Outer Corner](#form-p8) | Pass / pass | P9832, P9810, P9811, P9833 | Find the outside corner at (−80, 50) |
| [Inside Corner](#form-p9) | Pass / pass | P9832, P9810, P9811, P9833 | Find the inside corner at (20, −14) |
| [Single Surface](#form-p10) | Pass / pass | P9832, P9810, P9811, P9833 | Touch the blank top |
| [Vise Corner](#form-p11) | Pass / pass | P9832, P9810, P9811, P9833 | Touch the corner at (80, 50) and set Z |
| [Angle Adjustment](#form-p12) | Pass / pass | P9832, P9810, P9843, P9833 | Measure the corner at (−80, −50) and report 0° and 90° |
| [Probe Manual Length](#form-t0) | Pass / pass | P9995 | Set H01 |
| [Auto Length, Non-rotating](#form-t1) | Pass / pass | P9995 | Set H02 without rotation |
| [Auto Length, Rotating](#form-t2) | Pass / pass | P9995 | Set H01 with rotation |
| [Auto Length and Diameter](#form-t3) | Pass / pass | P9995 | Set H01 and restore D01 to 12 mm |
| [Auto Length, Sequential](#form-t4) | Pass / pass | P9995 | Measure T01, T02 and T03 in order |
| [Auto Length, Random](#form-t5) | Pass / pass | P9995 | Measure T03, T01 and T02 in order |
| [Tool Breakage Length, Non-rotating](#form-t6) | Pass / pass | P9995 | Check T01 against a 0.3 mm tolerance |
| [Complete Probe Calibration](#form-c0) | Pass / pass | P9995, P9801, P9802 | Calibrate the right OTS with T01 and the T31 probe against its disc |
| [Tool Probe Calibration](#form-c1) | Pass / pass | P9995 | Recover the OTS reference height with T01 |
| [Spindle Probe Length Calibration](#form-c2) | Pass / pass | P9801 | Recover T31 gauge length |
| [Spindle Probe Diameter Calibration](#form-c3) | Pass / pass | P9802 | Recover the 6 mm ball diameter in a 32 mm bore |

## Input reference

Each table lists the initial value and accepted interval or choices for the fields in that example. Values that depend on the selected axis, tool count or spindle option can change as the form is edited. Feedrates use display units per minute. The spindle limit here is 10,000 rpm.

### Form face

**FACE MILLING**

| Field | MM default · range | INCH default · range |
| --- | --- | --- |
| W · WORK OFFSET | 54 · 54–59 or 154.01–154.99 | 54 · 54–59 or 154.01–154.99 |
| T · T | 1 · 1 to 30 | 1 · 1 to 30 |
| S · S | 5000 · 100 to 10000 | 5000 · 100 to 10000 |
| F · F | 1016 · 2.54 to 20320 | 40 · 0.1 to 800 |
| M · M8 | 1 · 0 to 1 | 1 · 0 to 1 |
| X · X | 0 · -406.4 to 406.4 | 0 · -16 to 16 |
| Y · Y | 0 · -304.8 to 304.8 | 0 · -12 to 12 |
| I · I | 160.02 · 2.54 to 406.4 | 6.3 · 0.1 to 16 |
| J · J | 101.6 · 2.54 to 304.8 | 4 · 0.1 to 12 |
| Z · Z | 0 · -254 to 50.8 | 0 · -10 to 2 |
| D · DEPTH | 0.508 · 0.0254 to 25.4 | 0.02 · 0.001 to 1 |
| C · DOC | 0.508 · 0.0254 to 12.7 | 0.02 · 0.001 to 0.5 |
| P · STEPOVER | 70 · 5 to 95 | 70 · 5 to 95 |

<details><summary>Generated previews in both units</summary>

MM

```text
( VPS FACE MILLING )
( TOOL 1 )
( SPINDLE 5000 RPM / FEED 1016. )
T1 M06
G00 G90 G17 G40 G80 G21 G54
S5000 M03
G00 X-23.5 Y-8.2
G43 H01 Z25. M08
G00 Z25.
G00 X-23.5 Y-8.2
G00 Z2.
G01 Z-0.5 F508.
G01 X23.5 F1016.
G01 Y0.2
G01 X-23.5
G01 Y8.2
G01 X23.5
G00 Z25.
G00 X-23.5 Y-8.2
G00 Z1.5
G01 Z-1. F508.
G01 X23.5 F1016.
G01 Y0.2
G01 X-23.5
G01 Y8.2
G01 X23.5
G00 Z25.
M09
M05
G53 G00 Z0.
M01 ( END VPS FACE MILLING )
```

INCH

```text
( VPS FACE MILLING )
( TOOL 1 )
( SPINDLE 5000 RPM / FEED 40. )
T1 M06
G00 G90 G17 G40 G80 G20 G54
S5000 M03
G00 X-0.9268 Y-0.3228
G43 H01 Z1. M08
G00 Z0.9843
G00 X-0.9268 Y-0.3228
G00 Z0.0803
G01 Z-0.0197 F20.
G01 X0.9268 F40.
G01 Y0.0079
G01 X-0.9268
G01 Y0.3228
G01 X0.9268
G00 Z0.9843
G00 X-0.9268 Y-0.3228
G00 Z0.0606
G01 Z-0.0394 F20.
G01 X0.9268 F40.
G01 Y0.0079
G01 X-0.9268
G01 Y0.3228
G01 X0.9268
G00 Z1.
M09
M05
G53 G00 Z0.
M01 ( END VPS FACE MILLING )
```

</details>

### Form rpkt

**RECTANGULAR POCKET**

| Field | MM default · range | INCH default · range |
| --- | --- | --- |
| W · WORK OFFSET | 54 · 54–59 or 154.01–154.99 | 54 · 54–59 or 154.01–154.99 |
| T · T | 1 · 1 to 30 | 1 · 1 to 30 |
| S · S | 5000 · 100 to 10000 | 5000 · 100 to 10000 |
| F · F | 1016 · 2.54 to 20320 | 40 · 0.1 to 800 |
| E · E | 254 · 2.54 to 10160 | 10 · 0.1 to 400 |
| M · M8 | 1 · 0 to 1 | 1 · 0 to 1 |
| X · X | 0 · -406.4 to 406.4 | 0 · -16 to 16 |
| Y · Y | 0 · -304.8 to 304.8 | 0 · -12 to 12 |
| I · I | 50.8 · 1.27 to 406.4 | 2 · 0.05 to 16 |
| J · J | 38.1 · 1.27 to 304.8 | 1.5 · 0.05 to 12 |
| Z · Z | 0 · -254 to 50.8 | 0 · -10 to 2 |
| D · DEPTH | 6.35 · 0.127 to 101.6 | 0.25 · 0.005 to 4 |
| C · DOC | 2.54 · 0.127 to 50.8 | 0.1 · 0.005 to 2 |
| P · STEPOVER | 50 · 5 to 90 | 50 · 5 to 90 |

<details><summary>Generated previews in both units</summary>

MM

```text
( VPS RECTANGULAR POCKET )
( TOOL 1 )
( SPINDLE 5000 RPM / FEED 1016. )
T1 M06
G00 G90 G17 G40 G80 G21 G54
S5000 M03
G00 X0. Y0.
G43 H01 Z25. M08
G00 X0. Y0.
G00 Z2.5
G01 Z-2. F254.
G01 X-6. Y-4. F1016.
G01 X6.
G01 Y4.
G01 X-6.
G01 Y-4.
G01 X-9. Y-4.
G01 X9.
G01 Y4.
G01 X-9.
G01 Y-4.
G00 Z2.5
G00 X0. Y0.
G00 Z2.5
G01 Z-4. F254.
G01 X-6. Y-4. F1016.
G01 X6.
G01 Y4.
G01 X-6.
G01 Y-4.
G01 X-9. Y-4.
G01 X9.
G01 Y4.
G01 X-9.
G01 Y-4.
G00 Z2.5
G00 Z25.
M09
M05
G53 G00 Z0.
M01 ( END VPS RECTANGULAR POCKET )
```

INCH

```text
( VPS RECTANGULAR POCKET )
( TOOL 1 )
( SPINDLE 5000 RPM / FEED 40. )
T1 M06
G00 G90 G17 G40 G80 G20 G54
S5000 M03
G00 X0. Y0.
G43 H01 Z1. M08
G00 X0. Y0.
G00 Z0.1
G01 Z-0.0787 F10.
G01 X-0.2362 Y-0.1575 F40.
G01 X0.2362
G01 Y0.1575
G01 X-0.2362
G01 Y-0.1575
G01 X-0.3543 Y-0.1575
G01 X0.3543
G01 Y0.1575
G01 X-0.3543
G01 Y-0.1575
G00 Z0.1
G00 X0. Y0.
G00 Z0.1
G01 Z-0.1575 F10.
G01 X-0.2362 Y-0.1575 F40.
G01 X0.2362
G01 Y0.1575
G01 X-0.2362
G01 Y-0.1575
G01 X-0.3543 Y-0.1575
G01 X0.3543
G01 Y0.1575
G01 X-0.3543
G01 Y-0.1575
G00 Z0.1
G00 Z1.
M09
M05
G53 G00 Z0.
M01 ( END VPS RECTANGULAR POCKET )
```

</details>

### Form cpkt

**CIRCULAR POCKET**

| Field | MM default · range | INCH default · range |
| --- | --- | --- |
| W · WORK OFFSET | 54 · 54–59 or 154.01–154.99 | 54 · 54–59 or 154.01–154.99 |
| T · T | 1 · 1 to 30 | 1 · 1 to 30 |
| S · S | 5000 · 100 to 10000 | 5000 · 100 to 10000 |
| F · F | 1016 · 2.54 to 20320 | 40 · 0.1 to 800 |
| E · E | 254 · 2.54 to 10160 | 10 · 0.1 to 400 |
| M · M8 | 1 · 0 to 1 | 1 · 0 to 1 |
| X · X | 0 · -406.4 to 406.4 | 0 · -16 to 16 |
| Y · Y | 0 · -304.8 to 304.8 | 0 · -12 to 12 |
| B · DIAMETER | 38.1 · 2.54 to 304.8 | 1.5 · 0.1 to 12 |
| Z · Z | 0 · -254 to 50.8 | 0 · -10 to 2 |
| D · DEPTH | 6.35 · 0.127 to 101.6 | 0.25 · 0.005 to 4 |
| C · DOC | 2.54 · 0.127 to 50.8 | 0.1 · 0.005 to 2 |
| P · STEPOVER | 50 · 5 to 90 | 50 · 5 to 90 |

<details><summary>Generated previews in both units</summary>

MM

```text
( VPS CIRCULAR POCKET )
( TOOL 1 )
( SPINDLE 5000 RPM / FEED 1016. )
T1 M06
G00 G90 G17 G40 G80 G21 G54
S5000 M03
G00 X0. Y0.
G43 H01 Z25. M08
G00 X0. Y0.
G00 Z2.5
G01 Z-2. F254.
G01 X6. Y0. F1016.
G03 X-6. Y0. I-6. J0.
G03 X6. Y0. I6. J0.
G01 X10. Y0.
G03 X-10. Y0. I-10. J0.
G03 X10. Y0. I10. J0.
G01 X0. Y0.
G00 Z2.5
G00 X0. Y0.
G00 Z2.5
G01 Z-4. F254.
G01 X6. Y0. F1016.
G03 X-6. Y0. I-6. J0.
G03 X6. Y0. I6. J0.
G01 X10. Y0.
G03 X-10. Y0. I-10. J0.
G03 X10. Y0. I10. J0.
G01 X0. Y0.
G00 Z2.5
G00 Z25.
M09
M05
G53 G00 Z0.
M01 ( END VPS CIRCULAR POCKET )
```

INCH

```text
( VPS CIRCULAR POCKET )
( TOOL 1 )
( SPINDLE 5000 RPM / FEED 40. )
T1 M06
G00 G90 G17 G40 G80 G20 G54
S5000 M03
G00 X0. Y0.
G43 H01 Z1. M08
G00 X0. Y0.
G00 Z0.1
G01 Z-0.0787 F10.
G01 X0.2362 Y0. F40.
G03 X-0.2362 Y0. I-0.2362 J0.
G03 X0.2362 Y0. I0.2362 J0.
G01 X0.3937 Y0.
G03 X-0.3937 Y0. I-0.3937 J0.
G03 X0.3937 Y0. I0.3937 J0.
G01 X0. Y0.
G00 Z0.1
G00 X0. Y0.
G00 Z0.1
G01 Z-0.1575 F10.
G01 X0.2362 Y0. F40.
G03 X-0.2362 Y0. I-0.2362 J0.
G03 X0.2362 Y0. I0.2362 J0.
G01 X0.3937 Y0.
G03 X-0.3937 Y0. I-0.3937 J0.
G03 X0.3937 Y0. I0.3937 J0.
G01 X0. Y0.
G00 Z0.1
G00 Z1.
M09
M05
G53 G00 Z0.
M01 ( END VPS CIRCULAR POCKET )
```

</details>

### Form bolt

**BOLT PATTERN**

| Field | MM default · range | INCH default · range |
| --- | --- | --- |
| W · WORK OFFSET | 54 · 54–59 or 154.01–154.99 | 54 · 54–59 or 154.01–154.99 |
| T · T | 13 · 1 to 30 | 13 · 1 to 30 |
| S · S | 3000 · 100 to 10000 | 3000 · 100 to 10000 |
| F · F | 304.8 · 2.54 to 10160 | 12 · 0.1 to 400 |
| M · M8 | 1 · 0 to 1 | 1 · 0 to 1 |
| G · CYCLE | 83 · 73 to 83 | 83 · 73 to 83 |
| X · X | 0 · -406.4 to 406.4 | 0 · -16 to 16 |
| Y · Y | 0 · -304.8 to 304.8 | 0 · -12 to 12 |
| B · DIAMETER | 50.8 · 2.54 to 355.6 | 2 · 0.1 to 14 |
| N · HOLES | 6 · 1 to 72 | 6 · 1 to 72 |
| A · ANGLE | 0 · -360 to 360 | 0 · -360 to 360 |
| Z · Z | -12.7 · -152.4 to 0 | -0.5 · -6 to 0 |
| R · R | 2.54 · -127 to 50.8 | 0.1 · -5 to 2 |
| Q · Q | 2.54 · 0.127 to 50.8 | 0.1 · 0.005 to 2 |

<details><summary>Generated previews in both units</summary>

MM

```text
( VPS BOLT PATTERN )
( TOOL 2 )
( SPINDLE 3000 RPM / FEED 304.8 )
T2 M06
G00 G90 G17 G40 G80 G21 G54
S3000 M03
G00 X18. Y0.
G43 H02 Z28. M08
G99 G83 X18. Y0. Z-6. R3. Q2. F304.8
X0. Y18.
X-18. Y0.
X0. Y-18.
G80
G00 Z28.
M09
M05
G53 G00 Z0.
M01 ( END VPS BOLT PATTERN )
```

INCH

```text
( VPS BOLT PATTERN )
( TOOL 2 )
( SPINDLE 3000 RPM / FEED 12. )
T2 M06
G00 G90 G17 G40 G80 G20 G54
S3000 M03
G00 X0.7087 Y0.
G43 H02 Z1.1181 M08
G99 G83 X0.7087 Y0. Z-0.2362 R0.1181 Q0.0787 F12.
X0. Y0.7087
X-0.7087 Y0.
X0. Y-0.7087
G80
G00 Z1.1181
M09
M05
G53 G00 Z0.
M01 ( END VPS BOLT PATTERN )
```

</details>

### Form line

**STRAIGHT MILLING**

| Field | MM default · range | INCH default · range |
| --- | --- | --- |
| W · WORK OFFSET | 54 · 54–59 or 154.01–154.99 | 54 · 54–59 or 154.01–154.99 |
| T · T | 1 · 1 to 30 | 1 · 1 to 30 |
| S · S | 5000 · 100 to 10000 | 5000 · 100 to 10000 |
| F · F | 1016 · 2.54 to 20320 | 40 · 0.1 to 800 |
| E · E | 254 · 2.54 to 10160 | 10 · 0.1 to 400 |
| M · M8 | 1 · 0 to 1 | 1 · 0 to 1 |
| X · X | -50.8 · -406.4 to 406.4 | -2 · -16 to 16 |
| Y · Y | 0 · -304.8 to 304.8 | 0 · -12 to 12 |
| I · I | 50.8 · -406.4 to 406.4 | 2 · -16 to 16 |
| J · J | 0 · -304.8 to 304.8 | 0 · -12 to 12 |
| Z · Z | 0 · -254 to 50.8 | 0 · -10 to 2 |
| D · DEPTH | 2.54 · 0.127 to 101.6 | 0.1 · 0.005 to 4 |
| C · DOC | 1.27 · 0.127 to 50.8 | 0.05 · 0.005 to 2 |

<details><summary>Generated previews in both units</summary>

MM

```text
( VPS STRAIGHT MILLING )
( TOOL 1 )
( SPINDLE 5000 RPM / FEED 1016. )
T1 M06
G00 G90 G17 G40 G80 G21 G54
S5000 M03
G00 X-12. Y0.
G43 H01 Z25. M08
G00 Z2.5
G01 Z-1. F254.
G01 X12. Y0. F1016.
G01 Z-2. F254.
G01 X-12. Y0. F1016.
G01 Z-3. F254.
G01 X12. Y0. F1016.
G00 Z25.
M09
M05
G53 G00 Z0.
M01 ( END VPS STRAIGHT MILLING )
```

INCH

```text
( VPS STRAIGHT MILLING )
( TOOL 1 )
( SPINDLE 5000 RPM / FEED 40. )
T1 M06
G00 G90 G17 G40 G80 G20 G54
S5000 M03
G00 X-0.4724 Y0.
G43 H01 Z1. M08
G00 Z0.1
G01 Z-0.0394 F10.
G01 X0.4724 Y0. F40.
G01 Z-0.0787 F10.
G01 X-0.4724 Y0. F40.
G01 Z-0.1181 F10.
G01 X0.4724 Y0. F40.
G01 Z-0.1181 F10.
G01 X-0.4724 Y0. F40.
G00 Z1.
M09
M05
G53 G00 Z0.
M01 ( END VPS STRAIGHT MILLING )
```

</details>

### Form p0

**Bore**

| Field | MM default · range | INCH default · range |
| --- | --- | --- |
| W · WORK OFFSETS | 54 · 54–59 or 154.01–154.99 | 54 · 54–59 or 154.01–154.99 |
| D · D | 25.4 · 7.62 to 355.6 | 1 · 0.3 to 14 |
| X · X | 0 · -406.4 to 406.4 | 0 · -16 to 16 |
| Y · Y | 0 · -406.4 to 406.4 | 0 · -16 to 16 |

<details><summary>Generated previews in both units</summary>

MM

```text
(1. BORE)
( PROBE BORE - PROBE TIP INSIDE THE BORE, BELOW THE TOP )
( WORK OFFSET G154 P99 )
( D 32. )
( X 1. )
( Y -2. )
G00 G90 G21 G40 G80 G154 P99
G43 H31
G65 P9832
G65 P9810 X0. Y0. Z20.
G65 P9814 D32. S154.99
G91 G10 L20 P99 X1. Y-2.
G90
G65 P9833
```

INCH

```text
(1. BORE)
( PROBE BORE - PROBE TIP INSIDE THE BORE, BELOW THE TOP )
( WORK OFFSET G154 P99 )
( D 1.2598 )
( X 0.0394 )
( Y -0.0787 )
G00 G90 G20 G40 G80 G154 P99
G43 H31
G65 P9832
G65 P9810 X0. Y0. Z0.7874
G65 P9814 D1.2598 S154.99
G91 G10 L20 P99 X0.0394 Y-0.0787
G90
G65 P9833
```

</details>

### Form p1

**Boss**

| Field | MM default · range | INCH default · range |
| --- | --- | --- |
| W · WORK OFFSETS | 54 · 54–59 or 154.01–154.99 | 54 · 54–59 or 154.01–154.99 |
| JP · JOG POSITION | Jog prompt | Jog prompt |
| PZ · PROBE Z | Y · Y or N | Y · Y or N |
| ZS · ZSURFACE | -12.7 · -355.6 to 0 | -0.5 · -14 to 0 |
| D · D | 25.4 · 1.27 to 355.6 | 1 · 0.05 to 14 |
| Z · Z | -12.7 · -355.6 to -3.175 | -0.5 · -14 to -0.125 |
| X · X | 0 · -406.4 to 406.4 | 0 · -16 to 16 |
| Y · Y | 0 · -406.4 to 406.4 | 0 · -16 to 16 |

<details><summary>Generated previews in both units</summary>

MM

```text
(2. BOSS)
( PROBE BOSS - PROBE TIP ABOVE THE BOSS CENTER )
( WORK OFFSET G154 P99 )
( PROBE_Z Y )
( ZSURFACE -12.7 )
( D 32. )
( Z -4. )
( X 1. )
( Y -2. )
G00 G90 G21 G40 G80 G154 P99
G43 H31
G65 P9832
G65 P9810 X0. Y0. Z20.
G91 G10 L20 P99 Z7.3
G90
G65 P9811 Z0. S154.99
G65 P9814 D32. Z-4. S154.99
G91 G10 L20 P99 X1. Y-2.
G90
G65 P9833
```

INCH

```text
(2. BOSS)
( PROBE BOSS - PROBE TIP ABOVE THE BOSS CENTER )
( WORK OFFSET G154 P99 )
( PROBE_Z Y )
( ZSURFACE -0.5 )
( D 1.2598 )
( Z -0.1575 )
( X 0.0394 )
( Y -0.0787 )
G00 G90 G20 G40 G80 G154 P99
G43 H31
G65 P9832
G65 P9810 X0. Y0. Z0.7874
G91 G10 L20 P99 Z0.2874
G90
G65 P9811 Z0. S154.99
G65 P9814 D1.2598 Z-0.1575 S154.99
G91 G10 L20 P99 X0.0394 Y-0.0787
G90
G65 P9833
```

</details>

### Form p2

**Rectangle Pocket**

| Field | MM default · range | INCH default · range |
| --- | --- | --- |
| W · WORK OFFSETS | 54 · 54–59 or 154.01–154.99 | 54 · 54–59 or 154.01–154.99 |
| X · X | 25.4 · 7.62 to 406.4 | 1 · 0.3 to 16 |
| Y · Y | 25.4 · 7.62 to 355.6 | 1 · 0.3 to 14 |
| H · H | 0 · -406.4 to 406.4 | 0 · -16 to 16 |
| I · I | 0 · -406.4 to 406.4 | 0 · -16 to 16 |

<details><summary>Generated previews in both units</summary>

MM

```text
(3. RECTANGLE POCKET)
( PROBE POCKET - PROBE TIP INSIDE THE POCKET, BELOW THE TOP )
( WORK OFFSET G154 P99 )
( X 40. )
( Y 28. )
( H 1. )
( I -2. )
G00 G90 G21 G40 G80 G154 P99
G43 H31
G65 P9832
G65 P9810 X0. Y0. Z20.
G65 P9812 X40. S154.99
G65 P9812 Y28. S154.99
G91 G10 L20 P99 X1. Y-2.
G90
G65 P9833
```

INCH

```text
(3. RECTANGLE POCKET)
( PROBE POCKET - PROBE TIP INSIDE THE POCKET, BELOW THE TOP )
( WORK OFFSET G154 P99 )
( X 1.5748 )
( Y 1.1024 )
( H 0.0394 )
( I -0.0787 )
G00 G90 G20 G40 G80 G154 P99
G43 H31
G65 P9832
G65 P9810 X0. Y0. Z0.7874
G65 P9812 X1.5748 S154.99
G65 P9812 Y1.1024 S154.99
G91 G10 L20 P99 X0.0394 Y-0.0787
G90
G65 P9833
```

</details>

### Form p3

**Rectangle Block**

| Field | MM default · range | INCH default · range |
| --- | --- | --- |
| W · WORK OFFSETS | 54 · 54–59 or 154.01–154.99 | 54 · 54–59 or 154.01–154.99 |
| JP · JOG POSITION | Jog prompt | Jog prompt |
| PZ · PROBE Z | Y · Y or N | Y · Y or N |
| ZS · ZSURFACE | -12.7 · -355.6 to 0 | -0.5 · -14 to 0 |
| X · X | 25.4 · 1.27 to 406.4 | 1 · 0.05 to 16 |
| Y · Y | 25.4 · 1.27 to 355.6 | 1 · 0.05 to 14 |
| Z · Z | -12.7 · -355.6 to -3.175 | -0.5 · -14 to -0.125 |
| I · I | 0 · -406.4 to 406.4 | 0 · -16 to 16 |
| J · J | 0 · -406.4 to 406.4 | 0 · -16 to 16 |

<details><summary>Generated previews in both units</summary>

MM

```text
(4. RECTANGLE BLOCK)
( PROBE BLOCK - PROBE TIP ABOVE THE BLOCK CENTER )
( WORK OFFSET G154 P99 )
( PROBE_Z Y )
( ZSURFACE -12.7 )
( X 160. )
( Y 100. )
( Z -4. )
( I 1. )
( J -2. )
G00 G90 G21 G40 G80 G154 P99
G43 H31
G65 P9832
G65 P9810 X0. Y0. Z20.
G91 G10 L20 P99 Z7.3
G90
G65 P9811 Z0. S154.99
G65 P9812 X160. Z-4. S154.99
G65 P9812 Y100. Z-4. S154.99
G91 G10 L20 P99 X1. Y-2.
G90
G65 P9833
```

INCH

```text
(4. RECTANGLE BLOCK)
( PROBE BLOCK - PROBE TIP ABOVE THE BLOCK CENTER )
( WORK OFFSET G154 P99 )
( PROBE_Z Y )
( ZSURFACE -0.5 )
( X 6.2992 )
( Y 3.937 )
( Z -0.1575 )
( I 0.0394 )
( J -0.0787 )
G00 G90 G20 G40 G80 G154 P99
G43 H31
G65 P9832
G65 P9810 X0. Y0. Z0.7874
G91 G10 L20 P99 Z0.2874
G90
G65 P9811 Z0. S154.99
G65 P9812 X6.2992 Z-0.1575 S154.99
G65 P9812 Y3.937 Z-0.1575 S154.99
G91 G10 L20 P99 X0.0394 Y-0.0787
G90
G65 P9833
```

</details>

### Form p4

**Web X Axis**

| Field | MM default · range | INCH default · range |
| --- | --- | --- |
| W · WORK OFFSETS | 54 · 54–59 or 154.01–154.99 | 54 · 54–59 or 154.01–154.99 |
| JP · JOG POSITION | Jog prompt | Jog prompt |
| PZ · PROBE Z | Y · Y or N | Y · Y or N |
| ZS · ZSURFACE | -12.7 · -355.6 to 0 | -0.5 · -14 to 0 |
| X · X | 25.4 · 1.27 to 406.4 | 1 · 0.05 to 16 |
| Z · Z | -12.7 · -355.6 to -3.175 | -0.5 · -14 to -0.125 |
| E · E | 0 · -406.4 to 406.4 | 0 · -16 to 16 |

<details><summary>Generated previews in both units</summary>

MM

```text
(5. WEB X AXIS)
( PROBE WEB X - PROBE TIP ABOVE THE WEB CENTER )
( WORK OFFSET G154 P99 )
( PROBE_Z Y )
( ZSURFACE -12.7 )
( X 160. )
( Z -4. )
( E 1. )
G00 G90 G21 G40 G80 G154 P99
G43 H31
G65 P9832
G65 P9810 X0. Y0. Z20.
G91 G10 L20 P99 Z7.3
G90
G65 P9811 Z0. S154.99
G65 P9812 X160. Z-4. S154.99
G91 G10 L20 P99 X1.
G90
G65 P9833
```

INCH

```text
(5. WEB X AXIS)
( PROBE WEB X - PROBE TIP ABOVE THE WEB CENTER )
( WORK OFFSET G154 P99 )
( PROBE_Z Y )
( ZSURFACE -0.5 )
( X 6.2992 )
( Z -0.1575 )
( E 0.0394 )
G00 G90 G20 G40 G80 G154 P99
G43 H31
G65 P9832
G65 P9810 X0. Y0. Z0.7874
G91 G10 L20 P99 Z0.2874
G90
G65 P9811 Z0. S154.99
G65 P9812 X6.2992 Z-0.1575 S154.99
G91 G10 L20 P99 X0.0394
G90
G65 P9833
```

</details>

### Form p5

**Pocket X Axis**

| Field | MM default · range | INCH default · range |
| --- | --- | --- |
| W · WORK OFFSETS | 54 · 54–59 or 154.01–154.99 | 54 · 54–59 or 154.01–154.99 |
| X · X | 25.4 · 7.62 to 406.4 | 1 · 0.3 to 16 |
| E · E | 0 · -406.4 to 406.4 | 0 · -16 to 16 |

<details><summary>Generated previews in both units</summary>

MM

```text
(6. POCKET X AXIS)
( PROBE POCKET X - PROBE TIP INSIDE THE SLOT, BELOW THE TOP )
( WORK OFFSET G154 P99 )
( X 40. )
( E 1. )
G00 G90 G21 G40 G80 G154 P99
G43 H31
G65 P9832
G65 P9810 X0. Y0. Z20.
G65 P9812 X40. S154.99
G91 G10 L20 P99 X1.
G90
G65 P9833
```

INCH

```text
(6. POCKET X AXIS)
( PROBE POCKET X - PROBE TIP INSIDE THE SLOT, BELOW THE TOP )
( WORK OFFSET G154 P99 )
( X 1.5748 )
( E 0.0394 )
G00 G90 G20 G40 G80 G154 P99
G43 H31
G65 P9832
G65 P9810 X0. Y0. Z0.7874
G65 P9812 X1.5748 S154.99
G91 G10 L20 P99 X0.0394
G90
G65 P9833
```

</details>

### Form p6

**Web Y Axis**

| Field | MM default · range | INCH default · range |
| --- | --- | --- |
| W · WORK OFFSETS | 54 · 54–59 or 154.01–154.99 | 54 · 54–59 or 154.01–154.99 |
| JP · JOG POSITION | Jog prompt | Jog prompt |
| PZ · PROBE Z | Y · Y or N | Y · Y or N |
| ZS · ZSURFACE | -12.7 · -355.6 to 0 | -0.5 · -14 to 0 |
| Y · Y | 25.4 · 1.27 to 355.6 | 1 · 0.05 to 14 |
| Z · Z | -12.7 · -355.6 to -3.175 | -0.5 · -14 to -0.125 |
| E · E | 0 · -406.4 to 406.4 | 0 · -16 to 16 |

<details><summary>Generated previews in both units</summary>

MM

```text
(7. WEB Y AXIS)
( PROBE WEB Y - PROBE TIP ABOVE THE WEB CENTER )
( WORK OFFSET G154 P99 )
( PROBE_Z Y )
( ZSURFACE -12.7 )
( Y 100. )
( Z -4. )
( E -2. )
G00 G90 G21 G40 G80 G154 P99
G43 H31
G65 P9832
G65 P9810 X0. Y0. Z20.
G91 G10 L20 P99 Z7.3
G90
G65 P9811 Z0. S154.99
G65 P9812 Y100. Z-4. S154.99
G91 G10 L20 P99 Y-2.
G90
G65 P9833
```

INCH

```text
(7. WEB Y AXIS)
( PROBE WEB Y - PROBE TIP ABOVE THE WEB CENTER )
( WORK OFFSET G154 P99 )
( PROBE_Z Y )
( ZSURFACE -0.5 )
( Y 3.937 )
( Z -0.1575 )
( E -0.0787 )
G00 G90 G20 G40 G80 G154 P99
G43 H31
G65 P9832
G65 P9810 X0. Y0. Z0.7874
G91 G10 L20 P99 Z0.2874
G90
G65 P9811 Z0. S154.99
G65 P9812 Y3.937 Z-0.1575 S154.99
G91 G10 L20 P99 Y-0.0787
G90
G65 P9833
```

</details>

### Form p7

**Pocket Y Axis**

| Field | MM default · range | INCH default · range |
| --- | --- | --- |
| W · WORK OFFSETS | 54 · 54–59 or 154.01–154.99 | 54 · 54–59 or 154.01–154.99 |
| Y · Y | 25.4 · 7.62 to 355.6 | 1 · 0.3 to 14 |
| E · E | 0 · -406.4 to 406.4 | 0 · -16 to 16 |

<details><summary>Generated previews in both units</summary>

MM

```text
(8. POCKET Y AXIS)
( PROBE POCKET Y - PROBE TIP INSIDE THE SLOT, BELOW THE TOP )
( WORK OFFSET G154 P99 )
( Y 28. )
( E -2. )
G00 G90 G21 G40 G80 G154 P99
G43 H31
G65 P9832
G65 P9810 X0. Y0. Z20.
G65 P9812 Y28. S154.99
G91 G10 L20 P99 Y-2.
G90
G65 P9833
```

INCH

```text
(8. POCKET Y AXIS)
( PROBE POCKET Y - PROBE TIP INSIDE THE SLOT, BELOW THE TOP )
( WORK OFFSET G154 P99 )
( Y 1.1024 )
( E -0.0787 )
G00 G90 G20 G40 G80 G154 P99
G43 H31
G65 P9832
G65 P9810 X0. Y0. Z0.7874
G65 P9812 Y1.1024 S154.99
G91 G10 L20 P99 Y-0.0787
G90
G65 P9833
```

</details>

### Form p8

**Outer Corner**

| Field | MM default · range | INCH default · range |
| --- | --- | --- |
| W · WORK OFFSETS | 54 · 54–59 or 154.01–154.99 | 54 · 54–59 or 154.01–154.99 |
| D · D | 1 · 1 to 4 | 1 · 1 to 4 |
| X · X | 25.4 · 6.35 to 406.4 | 1 · 0.25 to 16 |
| Y · Y | 25.4 · 6.35 to 355.6 | 1 · 0.25 to 14 |
| Z · Z | -12.7 · -355.6 to -3.175 | -0.5 · -14 to -0.125 |

<details><summary>Generated previews in both units</summary>

MM

```text
(9. OUTER CORNER)
( PROBE OUTSIDE CORNER - PROBE TIP ABOVE THE CORNER )
( WORK OFFSET G154 P99 )
( D 1 )
( X 25.4 )
( Y 25.4 )
( Z -4. )
G00 G90 G21 G40 G80 G154 P99
G43 H31
G65 P9832
G65 P9810 X0. Y0. Z20.
G65 P9810 X-10. Y-25.4
G65 P9810 Z16.
G65 P9811 X0. S154.99
G65 P9810 Z20.
G65 P9810 X25.4 Y10.
G65 P9810 Z16.
G65 P9811 Y0. S154.99
G65 P9810 Z20.
G65 P9810 X0. Y0.
G65 P9833
```

INCH

```text
(9. OUTER CORNER)
( PROBE OUTSIDE CORNER - PROBE TIP ABOVE THE CORNER )
( WORK OFFSET G154 P99 )
( D 1 )
( X 1. )
( Y 1. )
( Z -0.1575 )
G00 G90 G20 G40 G80 G154 P99
G43 H31
G65 P9832
G65 P9810 X0. Y0. Z0.7874
G65 P9810 X-0.4 Y-1.
G65 P9810 Z0.6299
G65 P9811 X0. S154.99
G65 P9810 Z0.7874
G65 P9810 X1. Y0.4
G65 P9810 Z0.6299
G65 P9811 Y0. S154.99
G65 P9810 Z0.7874
G65 P9810 X0. Y0.
G65 P9833
```

</details>

### Form p9

**Inside Corner**

| Field | MM default · range | INCH default · range |
| --- | --- | --- |
| W · WORK OFFSETS | 54 · 54–59 or 154.01–154.99 | 54 · 54–59 or 154.01–154.99 |
| D · D | 1 · 1 to 4 | 1 · 1 to 4 |
| X · X | 25.4 · 6.35 to 406.4 | 1 · 0.25 to 16 |
| Y · Y | 25.4 · 6.35 to 355.6 | 1 · 0.25 to 14 |
| Z · Z | -12.7 · -355.6 to -3.175 | -0.5 · -14 to -0.125 |

<details><summary>Generated previews in both units</summary>

MM

```text
(10. INSIDE CORNER)
( PROBE INSIDE CORNER - PROBE TIP NEAR THE CORNER, BELOW THE TOP )
( WORK OFFSET G154 P99 )
( D 3 )
( X 20. )
( Y 14. )
( Z -4. )
G00 G90 G21 G40 G80 G154 P99
G43 H31
G65 P9832
G65 P9810 X0. Y0. Z20.
G91 G10 L20 P99 X20. Y-14.
G90
G65 P9810 Z16.
G65 P9811 X0. S154.99
G65 P9811 Y0. S154.99
G65 P9810 Z20.
G65 P9833
```

INCH

```text
(10. INSIDE CORNER)
( PROBE INSIDE CORNER - PROBE TIP NEAR THE CORNER, BELOW THE TOP )
( WORK OFFSET G154 P99 )
( D 3 )
( X 0.7874 )
( Y 0.5512 )
( Z -0.1575 )
G00 G90 G20 G40 G80 G154 P99
G43 H31
G65 P9832
G65 P9810 X0. Y0. Z0.7874
G91 G10 L20 P99 X0.7874 Y-0.5512
G90
G65 P9810 Z0.6299
G65 P9811 X0. S154.99
G65 P9811 Y0. S154.99
G65 P9810 Z0.7874
G65 P9833
```

</details>

### Form p10

**Single Surface**

| Field | MM default · range | INCH default · range |
| --- | --- | --- |
| W · WORK OFFSETS | 54 · 54–59 or 154.01–154.99 | 54 · 54–59 or 154.01–154.99 |
| SA · SELECT AXIS | Select X, Y or Z | Select X, Y or Z |
| Z · Z | -12.7 · -355.6 to -1.27 | -0.5 · -14 to -0.05 |

<details><summary>Generated previews in both units</summary>

MM

```text
(11. SINGLE SURFACE)
( PROBE SINGLE SURFACE - PROBE TIP NEAR THE SURFACE )
( WORK OFFSET G154 P99 )
( SELECT_AXIS Z )
( Z -10. )
G00 G90 G21 G40 G80 G154 P99
G43 H31
G65 P9832
G65 P9810 X0. Y0. Z20.
G91 G10 L20 P99 Z10.
G90
G65 P9811 Z0. S154.99
G65 P9833
```

INCH

```text
(11. SINGLE SURFACE)
( PROBE SINGLE SURFACE - PROBE TIP NEAR THE SURFACE )
( WORK OFFSET G154 P99 )
( SELECT_AXIS Z )
( Z -0.3937 )
G00 G90 G20 G40 G80 G154 P99
G43 H31
G65 P9832
G65 P9810 X0. Y0. Z0.7874
G91 G10 L20 P99 Z0.3937
G90
G65 P9811 Z0. S154.99
G65 P9833
```

</details>

### Form p11

**Vise Corner**

| Field | MM default · range | INCH default · range |
| --- | --- | --- |
| W · WORK OFFSETS | 54 · 54–59 or 154.01–154.99 | 54 · 54–59 or 154.01–154.99 |
| C · C | 4 · 1 to 4 | 4 · 1 to 4 |
| X · X | 25.4 · 6.35 to 406.4 | 1 · 0.25 to 16 |
| Y · Y | 25.4 · 6.35 to 355.6 | 1 · 0.25 to 14 |
| Z · Z | -12.7 · -355.6 to -3.175 | -0.5 · -14 to -0.125 |

<details><summary>Generated previews in both units</summary>

MM

```text
(12. VISE CORNER)
( PROBE VISE CORNER - PROBE TIP LESS THAN 1 IN ABOVE THE PART CORNER )
( WORK OFFSET G154 P99 )
( C 2 )
( X 25.4 )
( Y 25.4 )
( Z -4. )
G00 G90 G21 G40 G80 G154 P99
G43 H31
G65 P9832
G65 P9810 X0. Y0. Z20.
G91 G10 L20 P99 X0. Y0. Z15.
G90
G65 P9810 X-12.7 Y-12.7
G65 P9811 Z0. Q25.4 S154.99
G65 P9810 Z10.
G65 P9810 X10. Y-25.4
G65 P9810 Z-4.
G65 P9811 X0. S154.99
G65 P9810 Z10.
G65 P9810 X-25.4 Y10.
G65 P9810 Z-4.
G65 P9811 Y0. S154.99
G65 P9810 Z10.
G65 P9810 X0. Y0.
G65 P9833
```

INCH

```text
(12. VISE CORNER)
( PROBE VISE CORNER - PROBE TIP LESS THAN 1 IN ABOVE THE PART CORNER )
( WORK OFFSET G154 P99 )
( C 2 )
( X 1. )
( Y 1. )
( Z -0.1575 )
G00 G90 G20 G40 G80 G154 P99
G43 H31
G65 P9832
G65 P9810 X0. Y0. Z0.7874
G91 G10 L20 P99 X0. Y0. Z0.5874
G90
G65 P9810 X-0.5 Y-0.5
G65 P9811 Z0. Q1. S154.99
G65 P9810 Z0.4
G65 P9810 X0.4 Y-1.
G65 P9810 Z-0.1575
G65 P9811 X0. S154.99
G65 P9810 Z0.4
G65 P9810 X-1. Y0.4
G65 P9810 Z-0.1575
G65 P9811 Y0. S154.99
G65 P9810 Z0.4
G65 P9810 X0. Y0.
G65 P9833
```

</details>

### Form p12

**Angle Adjustment**

| Field | MM default · range | INCH default · range |
| --- | --- | --- |
| W · WORK OFFSETS | 54 · 54–59 or 154.01–154.99 | 54 · 54–59 or 154.01–154.99 |
| X · X | 25.4 · 6.35 to 406.4 | 1 · 0.25 to 16 |
| Y · Y | 25.4 · 6.35 to 355.6 | 1 · 0.25 to 14 |
| B · B | 1 · 1 to 4 | 1 · 1 to 4 |

<details><summary>Generated previews in both units</summary>

MM

```text
(ANGLE ADJUSTMENT)
( PROBE CORNER AND ANGLE - PROBE TIP JUST OUTSIDE THE CORNER, BELOW THE TOP )
( WORK OFFSET G154 P99 )
( X 50. )
( Y 36. )
( B 4 )
G00 G90 G21 G40 G80 G154 P99
G43 H31
G65 P9832
G65 P9810 X0. Y0. Z20.
G65 P9810 X0. Y-10.
G65 P9810 X10. Y-10.
G65 P9843 Y0. D40. V189. S154.99
G65 P9810 X-10. Y-10.
G65 P9810 X-10. Y7.2
G65 P9843 X0. D28.8 V192. S154.99
G65 P9810 X-10. Y-10.
G65 P9833
```

INCH

```text
(ANGLE ADJUSTMENT)
( PROBE CORNER AND ANGLE - PROBE TIP JUST OUTSIDE THE CORNER, BELOW THE TOP )
( WORK OFFSET G154 P99 )
( X 1.9685 )
( Y 1.4173 )
( B 4 )
G00 G90 G20 G40 G80 G154 P99
G43 H31
G65 P9832
G65 P9810 X0. Y0. Z0.7874
G65 P9810 X0. Y-0.4
G65 P9810 X0.3937 Y-0.4
G65 P9843 Y0. D1.5748 V189. S154.99
G65 P9810 X-0.4 Y-0.4
G65 P9810 X-0.4 Y0.2835
G65 P9843 X0. D1.1339 V192. S154.99
G65 P9810 X-0.4 Y-0.4
G65 P9833
```

</details>

### Form t0

**Probe Manual Length**

| Field | MM default · range | INCH default · range |
| --- | --- | --- |
| T · T | 1 · 1 to 200 | 1 · 1 to 200 |

<details><summary>Generated previews in both units</summary>

MM

```text
(1. Probe Manual Length)
( SET TOOL LENGTH, MANUAL )
( TOOL = 1 )
G00 G17 G40 G49 G80 G90
G65 P9995 A1. T1.
```

INCH

```text
(1. Probe Manual Length)
( SET TOOL LENGTH, MANUAL )
( TOOL = 1 )
G00 G17 G40 G49 G80 G90
G65 P9995 A1. T1.
```

</details>

### Form t1

**Auto Length, Non-rotating**

| Field | MM default · range | INCH default · range |
| --- | --- | --- |
| T · T | 1 · 1 to 200 | 1 · 1 to 200 |
| T_T · T T | 1 · 1 to 7 | 1 · 1 to 7 |
| L · L | 127 · 0 to 431.8 | 5 · 0 to 17 |
| D · D | 0 · 0 to 76.2 | 0 · 0 to 3 |

<details><summary>Generated previews in both units</summary>

MM

```text
(2. Auto Length, Non-rotating)
( SET TOOL LENGTH, NON-ROTATING )
( TOOL = 2 )
G00 G17 G40 G49 G80 G90
T2 M06
G65 P9995 A0. B1. C2. T2. E0. D8. L120.
```

INCH

```text
(2. Auto Length, Non-rotating)
( SET TOOL LENGTH, NON-ROTATING )
( TOOL = 2 )
G00 G17 G40 G49 G80 G90
T2 M06
G65 P9995 A0. B1. C2. T2. E0. D0.315 L4.7244
```

</details>

### Form t2

**Auto Length, Rotating**

| Field | MM default · range | INCH default · range |
| --- | --- | --- |
| T · T | 1 · 1 to 200 | 1 · 1 to 200 |
| T_T · T T | 4 · 1 to 7 | 4 · 1 to 7 |
| L · L | 127 · 0.254 to 431.8 | 5 · 0.01 to 17 |
| D · D | 12.7 · 0.00254 to 76.2 | 0.5 · 0.0001 to 3 |

<details><summary>Generated previews in both units</summary>

MM

```text
(3. Auto Length, Rotating)
( SET TOOL LENGTH, ROTATING )
( TOOL = 1 )
G00 G17 G40 G49 G80 G90
T1 M06
G65 P9995 A0. B4. C1. T1. E0. D12. L100.
```

INCH

```text
(3. Auto Length, Rotating)
( SET TOOL LENGTH, ROTATING )
( TOOL = 1 )
G00 G17 G40 G49 G80 G90
T1 M06
G65 P9995 A0. B4. C1. T1. E0. D0.4724 L3.937
```

</details>

### Form t3

**Auto Length and Diameter**

| Field | MM default · range | INCH default · range |
| --- | --- | --- |
| T · T | 1 · 1 to 200 | 1 · 1 to 200 |
| T_T · T T | 4 · 1 to 7 | 4 · 1 to 7 |
| L · L | 127 · 0.254 to 431.8 | 5 · 0.01 to 17 |
| D · D | 12.7 · 0.00254 to 76.2 | 0.5 · 0.0001 to 3 |
| K · K | 2.54 · 2.54 to 25.4 | 0.1 · 0.1 to 1 |

<details><summary>Generated previews in both units</summary>

MM

```text
(4. Auto Length and Diameter)
( SET TOOL LENGTH AND DIAMETER )
( TOOL = 1 )
G00 G17 G40 G49 G80 G90
T1 M06
G65 P9995 A0. B4. C3. T1. E3. D12. L100.
```

INCH

```text
(4. Auto Length and Diameter)
( SET TOOL LENGTH AND DIAMETER )
( TOOL = 1 )
G00 G17 G40 G49 G80 G90
T1 M06
G65 P9995 A0. B4. C3. T1. E0.1181 D0.4724 L3.937
```

</details>

### Form t4

**Auto Length, Sequential**

| Field | MM default · range | INCH default · range |
| --- | --- | --- |
| F · F | 1 · 1 to 200 | 1 · 1 to 200 |
| E · E | 2 · 1 to 200 | 2 · 1 to 200 |

<details><summary>Generated previews in both units</summary>

MM

```text
(5. Auto Length, Sequential)
( SET TOOL LENGTHS FROM THE OFFSETS PAGE )
G00 G17 G40 G49 G80 G90
( TOOL = 1 )
T1 M06
G65 P9995 A0. B4. C2. T1. E0. D12.
( TOOL = 2 )
T2 M06
G65 P9995 A0. B1. C2. T2. E0. D8.
( TOOL = 3 )
T3 M06
G65 P9995 A0. B4. C2. T3. E0. D6.
```

INCH

```text
(5. Auto Length, Sequential)
( SET TOOL LENGTHS FROM THE OFFSETS PAGE )
G00 G17 G40 G49 G80 G90
( TOOL = 1 )
T1 M06
G65 P9995 A0. B4. C2. T1. E0. D0.4724
( TOOL = 2 )
T2 M06
G65 P9995 A0. B1. C2. T2. E0. D0.315
( TOOL = 3 )
T3 M06
G65 P9995 A0. B4. C2. T3. E0. D0.2362
```

</details>

### Form t5

**Auto Length, Random**

| Field | MM default · range | INCH default · range |
| --- | --- | --- |
| N · N | 5 · 1 to 12 | 5 · 1 to 12 |
| T1 · T1 | 1 · 1 to 200 | 1 · 1 to 200 |
| T2 · T2 | 2 · 1 to 200 | 2 · 1 to 200 |
| T3 · T3 | 3 · 1 to 200 | 3 · 1 to 200 |

<details><summary>Generated previews in both units</summary>

MM

```text
(6. Auto Length, Random)
( SET TOOL LENGTHS FROM THE OFFSETS PAGE )
G00 G17 G40 G49 G80 G90
( TOOL = 3 )
T3 M06
G65 P9995 A0. B4. C2. T3. E0. D6.
( TOOL = 1 )
T1 M06
G65 P9995 A0. B4. C2. T1. E0. D12.
( TOOL = 2 )
T2 M06
G65 P9995 A0. B1. C2. T2. E0. D8.
```

INCH

```text
(6. Auto Length, Random)
( SET TOOL LENGTHS FROM THE OFFSETS PAGE )
G00 G17 G40 G49 G80 G90
( TOOL = 3 )
T3 M06
G65 P9995 A0. B4. C2. T3. E0. D0.2362
( TOOL = 1 )
T1 M06
G65 P9995 A0. B4. C2. T1. E0. D0.4724
( TOOL = 2 )
T2 M06
G65 P9995 A0. B1. C2. T2. E0. D0.315
```

</details>

### Form t6

**Tool Breakage Length, Non-rotating**

| Field | MM default · range | INCH default · range |
| --- | --- | --- |
| T · T | 1 · 1 to 200 | 1 · 1 to 200 |
| H · H | 0.254 · 0.254 to 25.4 | 0.01 · 0.01 to 1 |

<details><summary>Generated previews in both units</summary>

MM

```text
(7. Tool Breakage Length, Non-rotating)
( CHECK TOOL LENGTH FOR BREAKAGE/WEAR )
( TOOL = 1 )
G00 G17 G40 G49 G80 G90
T1 M06
G65 P9995 A2. B4. C2. T1. H0.3
```

INCH

```text
(7. Tool Breakage Length, Non-rotating)
( CHECK TOOL LENGTH FOR BREAKAGE/WEAR )
( TOOL = 1 )
G00 G17 G40 G49 G80 G90
T1 M06
G65 P9995 A2. B4. C2. T1. H0.0118
```

</details>

### Form c0

**Complete Probe Calibration**

| Field | MM default · range | INCH default · range |
| --- | --- | --- |
| J · JOG ABOVE TOOL SETTER | Jog prompt | Jog prompt |
| L · LENGTH | 127 · 25.4 to 381 | 5 · 1 to 15 |
| D · DIAMETER | 12.7 · 2.54 to 76.2 | 0.5 · 0.1 to 3 |
| C · CALIBRATION TOOL NUMBER | 0 · 1 to 200 | 0 · 1 to 200 |
| O · ORIENTATION | 3 · 0, 1, 2, 3 | 3 · 0, 1, 2, 3 |
| P · PROBE TOOL NUMBER | 31 · 1 to 200 | 31 · 1 to 200 |

<details><summary>Generated previews in both units</summary>

MM

```text
(1. Complete Probe Calibration)
( CALIBRATE THE TOOL SETTER, THEN THE SPINDLE PROBE )
G00 G17 G40 G49 G80 G90
G65 P9995 A3. T1. L100. S12. D3.
T31 M06
G65 P9801 T31.
G65 P9802 Q1.
G53 G00 Z0.
```

INCH

```text
(1. Complete Probe Calibration)
( CALIBRATE THE TOOL SETTER, THEN THE SPINDLE PROBE )
G00 G17 G40 G49 G80 G90
G65 P9995 A3. T1. L3.937 S0.4724 D3.
T31 M06
G65 P9801 T31.
G65 P9802 Q1.
G53 G00 Z0.
```

</details>

### Form c1

**Tool Probe Calibration**

| Field | MM default · range | INCH default · range |
| --- | --- | --- |
| L · L | 127 · 76.2 to 431.8 | 5 · 3 to 17 |
| S · S | 12.7 · 2.54 to 76.2 | 0.5 · 0.1 to 3 |
| D · D | 2 · -2, 1, 2, -1 | 2 · -2, 1, 2, -1 |

<details><summary>Generated previews in both units</summary>

MM

```text
(2. Tool Probe Calibration)
( CALIBRATE THE TOOL SETTER WITH THE BAR IN THE SPINDLE )
G00 G17 G40 G49 G80 G90
G65 P9995 A3. L100. S12. D2.
```

INCH

```text
(2. Tool Probe Calibration)
( CALIBRATE THE TOOL SETTER WITH THE BAR IN THE SPINDLE )
G00 G17 G40 G49 G80 G90
G65 P9995 A3. L3.937 S0.4724 D2.
```

</details>

### Form c2

**Spindle Probe Length Calibration**

| Field | MM default · range | INCH default · range |
| --- | --- | --- |
| T · T | 31 · 1 to 200 | 31 · 1 to 200 |

<details><summary>Generated previews in both units</summary>

MM

```text
(3. Spindle Probe Length Calibration)
( CALIBRATE THE SPINDLE PROBE LENGTH ON THE TOOL SETTER )
G00 G17 G40 G49 G80 G90
T31 M06
G65 P9801 T31.
G53 G00 Z0.
```

INCH

```text
(3. Spindle Probe Length Calibration)
( CALIBRATE THE SPINDLE PROBE LENGTH ON THE TOOL SETTER )
G00 G17 G40 G49 G80 G90
T31 M06
G65 P9801 T31.
G53 G00 Z0.
```

</details>

### Form c3

**Spindle Probe Diameter Calibration**

| Field | MM default · range | INCH default · range |
| --- | --- | --- |
| D · D | 25.4 · 7.62 to 304.8 | 1 · 0.3 to 12 |

<details><summary>Generated previews in both units</summary>

MM

```text
(4. Spindle Probe Diameter Calibration)
( CALIBRATE THE STYLUS DIAMETER IN A RING GAUGE )
( START WITH THE PROBE CENTERED IN THE RING )
G00 G17 G40 G49 G80 G90
G65 P9802 D32.
```

INCH

```text
(4. Spindle Probe Diameter Calibration)
( CALIBRATE THE STYLUS DIAMETER IN A RING GAUGE )
( START WITH THE PROBE CENTERED IN THE RING )
G00 G17 G40 G49 G80 G90
G65 P9802 D1.2598
```

</details>
