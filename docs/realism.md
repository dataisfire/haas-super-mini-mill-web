# Physical realism

[View the annotated comparison with 8a80054](changes/realism.png)

## Try a cut

1. In Setup, choose aluminum, brass, steel or stainless. Run a pocket with coolant and switch to Cut.
2. Open the camera icon. Try Macro cut, Follow spindle and 0.1× playback. Watch the load and chatter estimates as the cutter enters and leaves the stock.
3. Stop the coolant and watch the tool drip. Liquid collects in recesses, spills at edges and drains through open cuts. Inspect the slot after retracting. Feed, speed, path spacing and tool shape influence the finish.
4. Once motion stops, choose Air gun and click a patch of debris. Look for chips lodged near the jaws and in the table slots. Use Clear chips and coolant to clean up the scene.

The renderer approximates aluminum curls, short brass fragments, stainless strands and heat tint on steel. Contact shadows, wet highlights, fingerprints and oil marks are visual effects. Water uses a grid tied to the cut surface. Neither fluid nor chips change the measured stock geometry.

## Machine and controls

- In Workshop → Service, check the coolant gauge, filter and spindle temperature. Running the spindle warms it and idle time lets it cool. Applying thermal growth to tool length is off by default.
- With the simulator idle, unload to the hand rack and load again from Service. In SMTC view, watch spindle orientation, drawbar release, arm transfer and air purge.
- Simulate impact damage is off by default. With it enabled, a direct collision can damage the cutter or stock. Reset clears the alarm while damage persists. Move clear in the simulator, refit the tool and replace damaged stock as needed.
- In Workshop → Inspect, compare against a matching STEP reference, set a tolerance and use Locate peak error. Pick a column to see excess or missing material. This samples the stock grid and can miss features smaller than its spacing.

## Audio and accuracy

Enable sound for startup, homing, spindle acceleration, cutting, chatter, coolant and pneumatic tool changes. The mix includes a trimmed, filtered and looped excerpt from [CNC machine by soundsofscienceupf](https://freesound.org/people/soundsofscienceupf/sounds/460830/) under [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/). The recording comes from another CNC machine. The simulator generates the changing motor, cutting and actuator sounds.

Chatter, thermal growth, damage, surface finish and fluid behavior are training estimates. They have not been calibrated against measurements from a Haas Super Mini Mill. Use the comparison for appearance and the automated tests for timing, interlocks, drainage and recovery.
