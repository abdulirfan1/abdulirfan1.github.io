/* Free driving and the chassis footprint use the same design coordinates as the SVG. */
const portfolioRaceManual = typeof portfolioRace === 'undefined' || typeof portfolioRaceTrial === 'undefined' || !portfolioRaceTrial ? null : (() => {
  const { settings, updateGear } = portfolioRace;
  const { createTiming, createSession, advanceTiming } = portfolioRaceTrial;
  const radians = Math.PI / 180;
  const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

  function createCourse(circuit, layout) {
    const cellSize = 32;
    const cells = new Map();
    const margin = layout.halfWidth + 8;
    const count = Math.ceil(circuit.length / 3);
    const spacing = circuit.length / count;
    const cellKey = (x, y) => `${x}|${y}`;
    let from = circuit.position(0);

    // Insert each short section into the cells where it could be the nearest road.
    for (let i = 0; i < count; i++) {
      const to = circuit.position((i + 1) * spacing);
      const dx = to.x - from.x;
      const dy = to.y - from.y;
      const segment = { x: from.x, y: from.y, dx, dy, length: Math.hypot(dx, dy), distance: i * spacing };
      const minX = Math.floor((Math.min(from.x, to.x) - margin) / cellSize);
      const maxX = Math.floor((Math.max(from.x, to.x) + margin) / cellSize);
      const minY = Math.floor((Math.min(from.y, to.y) - margin) / cellSize);
      const maxY = Math.floor((Math.max(from.y, to.y) + margin) / cellSize);
      for (let x = minX; x <= maxX; x++) {
        for (let y = minY; y <= maxY; y++) {
          const key = cellKey(x, y);
          if (!cells.has(key)) cells.set(key, []);
          cells.get(key).push(segment);
        }
      }
      from = to;
    }

    function project(x, y) {
      const segments = cells.get(cellKey(Math.floor(x / cellSize), Math.floor(y / cellSize)));
      if (!segments) return null;
      let squared = margin ** 2;
      let closest;
      let fraction;
      for (const segment of segments) {
        const px = x - segment.x;
        const py = y - segment.y;
        const progress = clamp((px * segment.dx + py * segment.dy) / segment.length ** 2, 0, 1);
        const offset = (px - progress * segment.dx) ** 2 + (py - progress * segment.dy) ** 2;
        if (offset >= squared) continue;
        squared = offset;
        closest = segment;
        fraction = progress;
      }
      return closest ? {
        offset: Math.sqrt(squared),
        distance: (closest.distance + fraction * spacing) % circuit.length,
        dx: closest.dx / closest.length, dy: closest.dy / closest.length
      } : null;
    }

    // Probe the actual four wheel centers rather than classifying the car by its center.
    function checkTrack(x, y, heading, carWidth) {
      const dx = Math.cos(heading);
      const dy = Math.sin(heading);
      const center = project(x, y);
      let wheels = 0;
      for (const forward of [-0.34, 0.28]) {
        for (const lateral of [-0.144, 0.144]) {
          const wheel = project(x + carWidth * (dx * forward - dy * lateral),
            y + carWidth * (dy * forward + dx * lateral));
          if (wheel && wheel.offset <= layout.halfWidth) wheels++;
        }
      }
      const surface = wheels >= 3 ? 'track' : wheels > 0 || center ? 'runoff' : 'grass';
      return { center, surface, wheels, aligned: center ? dx * center.dx + dy * center.dy : 0 };
    }

    return { circuit, layout, checkTrack, timing: createTiming(circuit, layout) };
  }

  function createManualDrive(course, carWidth, best) {
    const position = course.circuit.position(course.circuit.length - 12);
    const heading = position.angle * radians;
    return {
      x: position.x, y: position.y, heading, carWidth, speed: 0, gear: 1, shiftTime: 0,
      steering: 0, throttle: 0, brake: 0, drs: false, drsAvailable: false, flap: 0, elapsed: 0,
      track: course.checkTrack(position.x, position.y, heading, carWidth),
      session: createSession(best)
    };
  }

  function pose(state) {
    return { x: state.x, y: state.y, dx: Math.cos(state.heading), dy: Math.sin(state.heading), angle: state.heading / radians };
  }

  const surfaces = {
    track: { grip: 1, rolling: 0.65, drag: 0.0021 },
    runoff: { grip: 0.61, rolling: 4.4, drag: 0.026 },
    grass: { grip: 0.38, rolling: 7, drag: 0.065 }
  };

  function step(state, course, input, dt) {
    const { speed, track } = state;
    const blend = 1 - Math.exp(-dt / 0.1);
    state.throttle += ((input.brake ? 0 : input.throttle) - state.throttle) * blend;
    state.brake += (input.brake - state.brake) * (1 - Math.exp(-dt / 0.07));
    const steerLimit = 13 + 21 / (1 + (speed / 21) ** 1.4);
    state.steering += (steerLimit * input.steer - state.steering) * (1 - Math.exp(-dt / 0.075));

    const { grip, rolling, drag } = surfaces[track.surface];
    updateGear(state, dt);
    const torque = state.shiftTime ? 0.62 : 1;
    const drive = settings.driveAcceleration * state.throttle * torque;
    const brake = settings.braking * state.brake * grip;
    const acceleration = drive - brake - rolling - drag * speed ** 2 * (state.drs ? 0.86 : 1);
    state.speed = Math.max(0, speed + acceleration * dt);

    // Kinematic bicycle model with a lateral acceleration cap for each surface.
    const averageSpeed = (speed + state.speed) / 2;
    const yaw = averageSpeed * Math.tan(state.steering * radians) / 4.15;
    const yawLimit = settings.lateralGrip * grip / Math.max(1, averageSpeed);
    const turn = clamp(yaw, -yawLimit, yawLimit) * dt;
    const distance = averageSpeed * dt / course.circuit.metersPerUnit;
    const before = { x: state.x, y: state.y };
    const x = state.x + Math.cos(state.heading + turn / 2) * distance;
    const y = state.y + Math.sin(state.heading + turn / 2) * distance;
    state.heading = (state.heading + turn) % (2 * Math.PI);
    const border = state.carWidth * 0.49;
    state.x = clamp(x, border, course.layout.width - border);
    state.y = clamp(y, border, course.layout.height - border);
    if (state.x !== x || state.y !== y) state.speed *= 0.5;

    state.track = course.checkTrack(state.x, state.y, state.heading, state.carWidth);
    state.drsAvailable = state.track.surface === 'track' && state.track.aligned > 0.96 &&
      state.track.center !== null && course.circuit.canOpenDRS(state.track.center.distance) &&
      state.speed > 28 && state.brake < 0.05 && !input.brake;
    state.drs &&= state.drsAvailable;
    state.flap += (Number(state.drs) - state.flap) * (1 - Math.exp(-dt / 0.09));
    advanceTiming(state.session, course.timing, before, state, dt);
    state.elapsed += dt;
  }

  function advanceManual(state, course, input, duration) {
    if (input.toggleDRS && state.drsAvailable && !input.brake) state.drs = !state.drs;
    const steps = Math.max(1, Math.ceil(duration * 120));
    for (let i = 0; i < steps; i++) step(state, course, input, duration / steps);
  }

  return { createCourse, createManualDrive, pose, advanceManual };
})();
