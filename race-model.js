/* Circuit sampling and the driving model work in design units and simulated meters.
   The browser controller owns rendering, scheduling, and responsive layout. */
const portfolioRace = (() => {
  const settings = {
    lapDistance: 760,           // meters, shared by both layouts
    topSpeed: 320 / 3.6,       // m/s, with DRS open
    driveAcceleration: 17,     // m/s², before speed-dependent drag
    braking: 25,              // m/s², maximum brake force
    lateralGrip: 39,          // m/s², determines the speed limit through corners
    telemetryInterval: 0.1,   // seconds between readout and graph updates
    trailDuration: 0.55,       // seconds of history; set to 0 to hide the trail
    showTelemetry: true
  };

  // The starting point and the end of each DRS zone are on the main straight.
  // DRS bounds and kerb offsets use SVG design units. Sector bounds are lap fractions.
  const layouts = {
    full: {
      width: 560, height: 338,
      path: 'M154 59 H387 C430 59 454 69 473 94 C495 123 503 149 490 171 ' +
        'C477 193 449 194 435 211 C423 226 428 250 415 270 C402 290 382 300 350 300 ' +
        'H164 C139 300 115 289 107 270 C99 251 109 236 128 223 C150 208 152 190 136 179 ' +
        'C123 170 101 176 81 170 C52 161 42 131 53 100 C63 73 92 59 125 59 H154 Z',
      drs: [23, 193],
      kerbs: [[0.245, 0.305, 11], [0.615, 0.676, 11], [0.79, 0.855, -11]]
    },
    compact: {
      width: 380, height: 194,
      path: 'M103 42 H283 C324 42 347 62 342 91 C337 120 312 119 297 134 ' +
        'C285 146 286 164 253 164 H98 C69 164 64 143 73 129 C84 112 67 105 49 103 ' +
        'C27 100 25 75 42 58 C55 45 72 42 103 42 Z',
      drs: [19, 145],
      kerbs: []
    }
  };

  const sectorBounds = [0, 0.36, 0.69];
  const shiftSpeeds = [74, 112, 149, 186, 225, 260, 292];
  const degrees = 180 / Math.PI;
  const clamp = (value, low, high) => Math.max(low, Math.min(value, high));
  const mix = (first, second, fraction) => first + (second - first) * fraction;

  function createCircuit(path, layout) {
    path.setAttribute('d', layout.path);
    const length = path.getTotalLength();
    const count = Math.ceil(length / 2);
    const spacing = length / count;
    const metersPerUnit = settings.lapDistance / length;
    const points = Array.from({ length: count }, (_, i) => {
      const { x, y } = path.getPointAtLength(i * spacing);
      return { x, y };
    });
    const signedCurvature = new Float32Array(count);
    const limits = new Float32Array(count);

    function index(value) {
      return ((value % count) + count) % count;
    }

    // Measure angle change across a short chord to smooth the curvature at Bézier joins.
    const chord = Math.round(10 / spacing);
    for (let i = 0; i < count; i++) {
      const before = points[index(i - chord)];
      const here = points[i];
      const after = points[index(i + chord)];
      const ax = here.x - before.x;
      const ay = here.y - before.y;
      const bx = after.x - here.x;
      const by = after.y - here.y;
      const angle = Math.atan2(ax * by - ay * bx, ax * bx + ay * by);
      signedCurvature[i] = angle / (chord * spacing * metersPerUnit);
      limits[i] = Math.min(settings.topSpeed, Math.sqrt(settings.lateralGrip / Math.max(0.001, Math.abs(signedCurvature[i]))));
    }

    // Walk backwards twice so the braking envelope also covers corners across the seam.
    // Leave some brake capacity in reserve for the smoothed pedal response.
    const brakeAllowance = 2 * settings.braking * 0.66 * spacing * metersPerUnit;
    for (let i = 2 * count - 1; i >= 0; i--) {
      const current = i % count;
      const next = (i + 1) % count;
      limits[current] = Math.min(limits[current], Math.sqrt(limits[next] ** 2 + brakeAllowance));
    }

    function position(distance) {
      const sample = distance / spacing;
      const lower = Math.floor(sample);
      const fraction = sample - lower;
      const first = points[index(lower)];
      const second = points[index(lower + 1)];
      const before = points[index(lower - 1)];
      const after = points[index(lower + 2)];
      const dx = mix(second.x - before.x, after.x - first.x, fraction);
      const dy = mix(second.y - before.y, after.y - first.y, fraction);
      const norm = Math.hypot(dx, dy);
      return {
        x: mix(first.x, second.x, fraction),
        y: mix(first.y, second.y, fraction),
        dx: dx / norm,
        dy: dy / norm,
        angle: Math.atan2(dy, dx) * degrees,
        curvature: mix(signedCurvature[index(lower)], signedCurvature[index(lower + 1)], fraction)
      };
    }

    function speedLimit(distance) {
      const sample = distance / spacing;
      const lower = Math.floor(sample);
      return mix(limits[index(lower)], limits[index(lower + 1)], sample - lower);
    }

    function canOpenDRS(distance) {
      return distance >= layout.drs[0] && distance < layout.drs[1];
    }

    function sector(distance) {
      const fraction = distance / length;
      if (fraction >= sectorBounds[2]) return 3;
      return fraction >= sectorBounds[1] ? 2 : 1;
    }

    return { length, metersPerUnit, position, speedLimit, canOpenDRS, sector };
  }

  function createDrive() {
    return {
      distance: 0, speed: 0, acceleration: 0, throttle: 0, brake: 0,
      gear: 1, shiftTime: 0, drs: false, flap: 0, steering: 0,
      lap: 1, lapTime: 0, bestTime: null, elapsed: 0
    };
  }

  function step(state, circuit, dt) {
    const { speed, distance } = state;
    const lookahead = 6.5;
    const target = circuit.speedLimit(distance + lookahead / circuit.metersPerUnit);
    const demand = (target ** 2 - speed ** 2) / (2 * lookahead);
    const inDRSZone = circuit.canOpenDRS(distance);
    state.drs = inDRSZone && speed > 31 && demand > 0 && state.throttle > 0.48 && state.brake < 0.06;

    const kmh = speed * 3.6;
    state.shiftTime = Math.max(0, state.shiftTime - dt);
    if (!state.shiftTime && state.gear < 8 && kmh >= shiftSpeeds[state.gear - 1]) {
      state.gear++;
      state.shiftTime = 0.15;
    } else if (!state.shiftTime && state.gear > 1 && kmh < shiftSpeeds[state.gear - 2] - 10) {
      state.gear--;
      state.shiftTime = 0.1;
    }

    const topSpeed = settings.topSpeed * (state.drs ? 1 : 0.92);
    const driveForce = settings.driveAcceleration * Math.max(0.04, 1 - (speed / topSpeed) ** 2);
    const torque = state.shiftTime > 0 ? 0.62 : 1;
    const powerLimitedDemand = (Math.min(target, topSpeed) ** 2 - speed ** 2) / (2 * lookahead);
    const acceleration = clamp(powerLimitedDemand, -settings.braking, driveForce * torque);
    state.acceleration = mix(state.acceleration, acceleration, 1 - Math.exp(-dt / 0.13));
    state.throttle = clamp(state.acceleration / (driveForce * torque), 0, 1);
    state.brake = clamp(-state.acceleration / settings.braking, 0, 1);
    state.speed = Math.max(0, speed + state.acceleration * dt);

    const travel = (speed + state.speed) * 0.5 * dt / circuit.metersPerUnit;
    state.elapsed += dt;
    state.lapTime += dt;
    state.distance += travel;

    if (state.distance >= circuit.length) {
      const overshoot = state.distance - circuit.length;
      const nextLapTime = dt * overshoot / travel;
      const completedTime = state.lapTime - nextLapTime;
      state.bestTime = Math.min(state.bestTime ?? Infinity, completedTime);
      state.distance = overshoot;
      state.lapTime = nextLapTime;
      state.lap++;
    }

    state.drs &&= circuit.canOpenDRS(state.distance) && state.brake < 0.06;
    state.flap = mix(state.flap, Number(state.drs), 1 - Math.exp(-dt / 0.09));
    const curvature = circuit.position(state.distance).curvature;
    const steering = clamp(Math.atan(7 * curvature) * degrees, -25, 25);
    state.steering = mix(state.steering, steering, 1 - Math.exp(-dt / 0.08));
  }

  function advanceDrive(state, circuit, duration) {
    // Small substeps keep braking and lap crossings stable at different refresh rates.
    const steps = Math.max(1, Math.ceil(duration * 120));
    for (let i = 0; i < steps; i++) step(state, circuit, duration / steps);
  }

  return { settings, layouts, sectorBounds, createCircuit, createDrive, advanceDrive };
})();
