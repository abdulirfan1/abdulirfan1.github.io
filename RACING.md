# Hero racing simulation

Autopilot runs by default on the portfolio homepage. The original SVG uses the [Mercedes-AMG W15](https://www.mercedesamgf1.com/news/mercedes-amg-f1-w15-e-performance-launch) as a reference for its silver, carbon, and turquoise bodywork. The original circuit combines a sweeping first sector, a technical chicane, and a tighter final sector. Telemetry comes from the simulation. The F1Hub link opens the separate portfolio project.

## Driving a time trial

Select **Drive** to start a fresh manual session. Timing begins when the car crosses the start line in the forward direction. Hold W or Up to accelerate, S or Down to brake, and A/D or Left/Right to steer. Press Space to toggle DRS once the dashboard shows **Ready**. Transmission is automatic. On touchscreens, hold a steering pad and the throttle or brake together. The **Restart session** button resets the current run.

The circuit needs keyboard focus for the driving keys to work. Click it or tab back to it to resume after moving focus away. Press Escape while the circuit is focused, or select **Autopilot**, to return to the demo. Both modes pause while the circuit is offscreen or the tab is hidden. The car starts parked with reduced motion enabled. Selecting **Drive** or **Resume** opts into motion for that visit.

A valid lap passes every directional checkpoint and stays within the track-limit allowance. Four wheel probes determine pavement, runoff, and grass grip. The session best resets when a run restarts. Valid manual personal bests are stored in this browser by circuit layout and timing version. The live delta compares progress between checkpoints against that reference. It appears green when ahead and yellow when behind. Switching between full and compact geometry starts a fresh manual session on the new course.

## Files

| File | Responsibility |
| --- | --- |
| `index.html` | SVG car, track layers, controls, and telemetry markup |
| `race-model.js` | Circuit geometry, cached curvature, automatic gearing, and autopilot |
| `race-manual.js` | Free-driving physics, surface grip, and track projection |
| `race-trial.js` | Checkpoint validation, time deltas, and browser-local records |
| `race-input.js` | Keyboard and touch input |
| `race.js` | Vehicle rendering, dashboard updates, mode transitions, and animation lifecycle |
| `race.css` | Track and hero styling and responsive controls |
| `swarm.js` | Existing intro choreography and handoff |

## Configuration

| Change | Location |
| --- | --- |
| Car size | Edit `--race-car-width` in `race.css`. Both values are percentages of scene width. The manual wheel probes follow the rendered scale. |
| Circuit shape and width | Edit `layouts.full` or `layouts.compact` in `race-model.js`. Start each path on a right-facing straight and align the final tangent with it. `halfWidth` sets both the drawn pavement and the legal track limit in SVG units. Update the corresponding CSS aspect ratio if the design dimensions change. |
| DRS, kerbs, and sectors | The `drs` bounds use SVG distance from the start line. Kerbs and painted runoff use start/end lap fractions and a signed side. `sectorBounds` sets the three sector starts. |
| Pace and handling | Tune `lapDistance`, `topSpeed`, `driveAcceleration`, `braking`, and `lateralGrip` in `race-model.js`. `shiftSpeeds` uses km/h. Surface grip, resistance, steering response, and wheelbase are in `race-manual.js`. |
| Track limits and records | `race-trial.js` sets the 0.42-second cumulative four-wheels-off allowance and the gate spacing. Bump `recordVersion` when changing geometry, handling, or timing rules that affect lap comparisons. |
| Telemetry and trail | `settings.showTelemetry` controls the standard readings. `telemetryInterval` sets their update cadence in seconds. Set `trailDuration` to `0` to hide the trail. The speed graph is shown in the two-column desktop hero. |

## Preview and checks

Open `index.html` directly or serve the repository with `python3 -m http.server`. Load `#hero` to bypass intro autoplay during layout checks. With Playwright available on `NODE_PATH`, run:

```sh
SWARM_BROWSER_CHANNEL=chrome node --test tests/swarm.test.cjs
```
