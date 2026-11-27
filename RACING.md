# Hero racing simulation

The homepage runs a single autonomous car on an original closed circuit. The original SVG uses the [2024 Mercedes-AMG W15](https://www.mercedesamgf1.com/news/mercedes-amg-f1-w15-e-performance-launch) as a reference for the silver nose, carbon bodywork and turquoise accents. The telemetry comes from the local simulation. The F1Hub link opens the separate portfolio project.

## Files

| File | Responsibility |
| --- | --- |
| `index.html` | Car artwork, SVG track layers and semantic telemetry markup |
| `race-model.js` | Circuit geometry and cached samples, curvature and braking envelope, driving state and lap timing |
| `race.js` | Vehicle rendering, trail and telemetry presentation, and animation lifecycle |
| `race.css` | Hero layout, vehicle scale, track styling and responsive telemetry |
| `swarm.js` | Existing intro choreography that places the car before handing it to the simulation |

## Configuration

| Change | Location |
| --- | --- |
| Car size | Edit `--race-car-width` in `race.css`. The compact layout has its own value. |
| Circuit shape | Edit `layouts.full.path` or `layouts.compact.path` in `race-model.js`. Start both paths on a right-facing straight, keep the final tangent aligned with the start, and keep sharp turns away from the scene edges to leave room for the car. If the design dimensions change, update the corresponding `.race-scene` aspect ratio in `race.css`. |
| DRS and sectors | Edit each layout’s `drs` start and end in SVG units measured along the path. Edit `sectorBounds` as fractions of a lap. Kerb entries use start and end lap fractions followed by a signed offset from the racing line in SVG units. |
| Pace and braking | Tune `lapDistance` (meters), `topSpeed` (m/s), `driveAcceleration`, `braking`, and `lateralGrip` (m/s²) in `settings`. A longer simulated lap reduces on-screen speed at the same km/h. Corner radius and straight length determine the speeds actually reached. The `shiftSpeeds` thresholds are in km/h. |
| Telemetry visibility and rate | Set `settings.showTelemetry` to `false` to hide measurements while retaining the pause control. `telemetryInterval` sets the time in seconds between readings. The graph is shown in the two-column desktop hero. |
| Trail | Adjust `trailDuration` in seconds or set it to `0` to disable the trail. Tune its colors in `race.css` under `--race-accent` and `--race-brake`. |

The simulation measures path curvature once per circuit variant and plans braking backward from tight corners. The car, steering, rear wing, readings, and trail all use that driving state. Changing viewport size preserves lap progress and time, including when the circuit switches to the compact geometry. Best lap is session-local and resets on reload. Both layouts represent the same simulated distance, with different corner shapes.

The car stays parked by default with reduced motion. The race button lets visitors explicitly start it while the trail stays hidden. The simulation clock stops during the intro, while paused, when the racing area is offscreen, and while the document is hidden.

## Preview and checks

Open `index.html` directly or serve the repository with `python3 -m http.server`. Use `#hero` to bypass intro autoplay for layout checks. The Playwright regression suite covers the intro handoff, driving model and responsive controls. With Playwright available on `NODE_PATH`, run:

```sh
SWARM_BROWSER_CHANNEL=chrome node --test tests/swarm.test.cjs
node --check race-model.js
node --check race.js
```
