/* Portfolio hero race. The model has no DOM dependency beyond initial SVG sampling. */
(() => {
  if (typeof portfolioRace === 'undefined') return;

  const { settings, layouts, sectorBounds, createCircuit, createDrive, advanceDrive, engineRPM } = portfolioRace;
  const stage = document.querySelector('.race-stage');
  if (!stage) return;

  const scene = stage.querySelector('.race-scene');
  const circuitArt = scene.querySelector('.race-circuit');
  const line = scene.querySelector('#race-line');
  const car = scene.querySelector('#f1-topdown');
  const steering = [...car.querySelectorAll('.race-steering')];
  const flap = car.querySelector('.race-flap');
  const trail = scene.querySelector('.race-trail');
  const panel = stage.querySelector('.race-telemetry');
  const pause = panel.querySelector('.race-pause');
  const modeButton = panel.querySelector('.race-mode');
  const modeName = panel.querySelector('[data-race-mode-name]');
  const manualPanel = panel.querySelector('.race-manual-panel');
  const pads = stage.querySelector('.race-touch');
  const drsPad = pads.querySelector('[data-race-input="drs"]');
  const shiftLights = [...panel.querySelectorAll('.race-shift-lights i')];
  const manualModel = typeof portfolioRaceManual !== 'undefined' && portfolioRaceManual;
  const input = manualModel && typeof createRaceInput === 'function' ? createRaceInput(scene, pads, {
    enabled: () => inManual() && !isPaused() && !held && visible && pageActive && !document.hidden && !windowBlurred,
    onExit: () => inManual() && exitManual(true)
  }) : null;
  const readouts = Object.fromEntries([...panel.querySelectorAll('[data-race]')].map(node => [node.dataset.race, node]));
  const graph = panel.querySelector('.race-graph-line');
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const compact = matchMedia('(max-width: 680px)');
  const wide = matchMedia('(min-width: 1120px)');
  const svgNS = 'http://www.w3.org/2000/svg';

  const autopilot = createDrive();
  let drive = autopilot;
  let course;
  let autopilotPause;
  let carWidth;
  let windowBlurred = false;
  const courses = new Map();
  const records = new Map();
  const speedHistory = [];
  const trailHistory = [];
  const trailPaths = [];
  const circuits = new Map();
  let layout;
  let circuit;
  let scale;
  let offsetX;
  let offsetY;
  let rearOffset;
  let frame;
  let lastFrame;
  let nextTelemetry = 0;
  let nextTrailSample = 0;
  let visible = false;
  let pageActive = true;
  let userPaused = false;
  let motionOptIn = false;
  const root = document.documentElement;
  let held = root.dataset.swarm === 'pending' || root.dataset.swarm === 'building';

  function createSVG(name, attributes = {}) {
    const element = document.createElementNS(svgNS, name);
    for (const [key, value] of Object.entries(attributes)) element.setAttribute(key, value);
    return element;
  }

  function coordinate(value) {
    return value.toFixed(2);
  }

  function offsetPoint(distance, offset) {
    const { x, y, dx, dy } = circuit.position(distance);
    return [x - dy * offset, y + dx * offset];
  }

  function trace(start, end, offset) {
    const count = Math.ceil((end - start) / 4);
    const points = [];
    for (let i = 0; i <= count; i++) {
      points.push(offsetPoint(start + (end - start) * i / count, offset).map(coordinate).join(' '));
    }
    return 'M' + points.join('L');
  }

  function drawCircuit() {
    const viewBox = `0 0 ${layout.width} ${layout.height}`;
    circuitArt.setAttribute('viewBox', viewBox);
    trail.setAttribute('viewBox', viewBox);
    const [start, end] = layout.drs;
    const edge = layout.halfWidth;
    circuitArt.style.setProperty('--race-track-width', edge * 2);
    circuitArt.querySelector('.race-drs-zone').setAttribute('d', trace(start, end, -edge - 6));
    const kerbs = layout.kerbs.map(([from, to, side]) =>
      trace(from * circuit.length, to * circuit.length, side * (edge - 0.5))).join(' ');
    for (const path of circuitArt.querySelectorAll('.race-kerbs')) path.setAttribute('d', kerbs);
    circuitArt.querySelector('.race-runoff').setAttribute('d', layout.runoff.map(([from, to, side]) =>
      trace(from * circuit.length, to * circuit.length, side * (edge + 3))).join(' '));

    const markers = circuitArt.querySelector('.race-markers');
    markers.replaceChildren();
    const { x, y, angle } = circuit.position(0);
    const finish = createSVG('g', { class: 'race-finish-mark', transform: `translate(${x} ${y}) rotate(${angle})` });
    const rowHeight = edge / 6;
    for (let row = 0; row < 12; row++) {
      finish.append(createSVG('rect', { x: row % 2 ? -rowHeight : 0, y: -edge + row * rowHeight, width: rowHeight, height: rowHeight }));
    }
    markers.append(finish);

    function label(text, distance, offset, className) {
      const [x, y] = offsetPoint(distance, offset);
      const element = createSVG('text', { x, y: y + 3, class: className });
      element.textContent = text;
      markers.append(element);
    }

    sectorBounds.forEach((fraction, i) => {
      const distance = fraction * circuit.length;
      if (i) {
        const [x1, y1] = offsetPoint(distance, -edge + 2);
        const [x2, y2] = offsetPoint(distance, edge - 2);
        markers.append(createSVG('line', { x1, y1, x2, y2, class: 'race-sector-mark' }));
      }
      label(`S${i + 1}`, distance, edge + 10, 'race-sector-label');
    });
    label('DRS ZONE', (start + end) / 2, -edge - 16, 'race-drs-label');
  }

  function resize() {
    const nextLayout = compact.matches ? layouts.compact : layouts.full;
    const changed = nextLayout !== layout;
    if (changed) {
      const progress = circuit ? autopilot.distance / circuit.length : 0;
      layout = nextLayout;
      if (!circuits.has(layout)) circuits.set(layout, createCircuit(line, layout));
      else line.setAttribute('d', layout.path);
      circuit = circuits.get(layout);
      autopilot.distance = progress * circuit.length;
      if (!circuit.canOpenDRS(autopilot.distance)) {
        autopilot.drs = false;
        autopilot.flap = 0;
      }
      drawCircuit();
    }

    const width = scene.clientWidth;
    const height = scene.clientHeight;
    scale = Math.min(width / layout.width, height / layout.height);
    offsetX = (width - layout.width * scale) / 2;
    offsetY = (height - layout.height * scale) / 2;
    carWidth = scale ? parseFloat(getComputedStyle(car).width) / scale : 0;
    rearOffset = carWidth * 0.46;
    if (inManual()) {
      if (changed) startManualSession();
      else {
        drive.carWidth = carWidth;
        drive.track = course.checkTrack(drive.x, drive.y, drive.heading, carWidth);
      }
    }
    trailHistory.length = 0;
    nextTrailSample = drive.elapsed;
    drawTrail();
    drawCar();
    updateReadouts();
  }

  function drawCar() {
    const pose = inManual() ? manualModel.pose(drive) : circuit.position(drive.distance);
    const x = offsetX + pose.x * scale;
    const y = offsetY + pose.y * scale;
    car.style.transform = `translate3d(${coordinate(x)}px, ${coordinate(y)}px, 0) translate(-50%, -50%) rotate(${coordinate(pose.angle)}deg)`;
    const steeringOffset = Math.abs(drive.steering) * 0.11;
    setTransform(steering[0], `rotate(${(drive.steering - steeringOffset).toFixed(1)})`);
    setTransform(steering[1], `rotate(${(drive.steering + steeringOffset).toFixed(1)})`);
    setTransform(flap, `translate(-76 0) scale(${coordinate(1 - drive.flap * 0.7)} 1) translate(76 0)`);
    return pose;
  }

  function setTransform(element, transform) {
    if (element.getAttribute('transform') !== transform) element.setAttribute('transform', transform);
  }

  function sampleTrail(pose) {
    if (drive.speed > 2) {
      trailHistory.push({
        x: coordinate(pose.x - pose.dx * rearOffset),
        y: coordinate(pose.y - pose.dy * rearOffset),
        time: drive.elapsed,
        braking: drive.brake > 0.12
      });
    }

    while (trailHistory.length > trailPaths.length + 1 ||
      (trailHistory.length && drive.elapsed - trailHistory[0].time > settings.trailDuration)) {
      trailHistory.shift();
    }
    drawTrail();
  }

  function drawTrail() {
    trailPaths.forEach((path, i) => {
      const newer = trailHistory.at(-1 - i);
      const older = trailHistory.at(-2 - i);
      if (!older) {
        path.removeAttribute('d');
        return;
      }
      const strength = Math.max(0, 1 - (drive.elapsed - older.time) / settings.trailDuration);
      path.setAttribute('d', `M${newer.x} ${newer.y}L${older.x} ${older.y}`);
      path.setAttribute('opacity', coordinate(0.52 * strength ** 1.6));
      path.toggleAttribute('data-braking', newer.braking);
    });
  }

  function timeLabel(seconds) {
    const ms = Math.floor(seconds * 1000);
    return `${Math.floor(ms / 60000)}:${String(Math.floor(ms / 1000) % 60).padStart(2, '0')}.${String(ms % 1000).padStart(3, '0')}`;
  }

  function writeReadout(name, value) {
    if (readouts[name].textContent !== String(value)) readouts[name].textContent = value;
  }

  function updateReadouts() {
    const manual = inManual();
    if (settings.showTelemetry) {
      const timing = manual ? drive.session : drive;
      const values = {
        speed: Math.round(drive.speed * 3.6),
        gear: drive.gear,
        throttle: `${Math.round(drive.throttle * 100)}%`,
        brake: `${Math.round(drive.brake * 100)}%`,
        lap: String(timing.lap).padStart(2, '0'),
        time: timeLabel(timing.lapTime),
        best: timing.bestTime === null ? '—' : timeLabel(timing.bestTime),
        sector: manual ? timing.sector : circuit.sector(drive.distance),
        drs: drive.drs ? 'Open' : drive.drsAvailable ? 'Ready' : 'Off'
      };
      for (const [name, value] of Object.entries(values)) writeReadout(name, value);
      readouts.drs.toggleAttribute('data-active', drive.drs);
      readouts.drs.toggleAttribute('data-available', Boolean(drive.drsAvailable && !drive.drs));
      readouts['throttle-bar'].style.transform = `scaleX(${coordinate(drive.throttle)})`;
      readouts['brake-bar'].style.transform = `scaleX(${coordinate(drive.brake)})`;
    }
    if (manual) updateManualReadouts();
  }

  function updateManualReadouts() {
    const session = drive.session;
    let status = 'On track';
    if (!manualFocused()) status = 'Focus the circuit to drive';
    else if (session.invalid) status = 'Lap invalid · track limits';
    else if (drive.track.surface === 'grass') status = 'Off track · reduced grip';
    else if (drive.track.surface === 'runoff') status = 'Runoff · reduced grip';
    else if (!session.started) status = 'Cross the start line';
    else if (session.lastValid === false && session.lapTime < 4) status = 'Previous lap invalid';
    writeReadout('status', status);
    readouts.status.toggleAttribute('data-warning', session.invalid || drive.track.surface !== 'track' ||
      (session.lastValid === false && session.lapTime < 4));

    const rpm = engineRPM(drive);
    writeReadout('rpm', Math.round(rpm / 50 * 50).toLocaleString('en-US'));
    shiftLights.forEach((light, i) => light.toggleAttribute('data-lit', rpm >= 5550 + i * 1050));
    drsPad.toggleAttribute('data-active', drive.drsAvailable);
    writeReadout('personal', session.personalBest ? timeLabel(session.personalBest.time) : '—');
    const delta = portfolioRaceTrial.deltaAt(session, course.timing, drive.track.center?.distance);
    writeReadout('delta', delta === null ? '—' : `${delta < -0.005 ? '−' : '+'}${Math.abs(delta).toFixed(2)}s`);
    readouts.delta.toggleAttribute('data-faster', delta !== null && delta < -0.005);
    readouts.delta.toggleAttribute('data-slower', delta !== null && delta > 0.005);
    for (let i = 0; i < 3; i++) {
      const split = session.splits[i] ?? session.lastSplits?.[i];
      writeReadout(`split-${i + 1}`, split == null ? '—' : timeLabel(split));
    }
  }

  function sampleSpeed() {
    const capacity = 48;
    speedHistory.push(drive.speed);
    if (speedHistory.length > capacity) speedHistory.shift();
    if (!wide.matches) return;

    const points = speedHistory.map((speed, index) => {
      const x = (capacity - speedHistory.length + index) * 112 / (capacity - 1);
      const y = 25 - 23 * speed / settings.topSpeed;
      return `${coordinate(x)} ${coordinate(y)}`;
    });
    graph.setAttribute('d', 'M' + points.join('L'));
  }

  function animate(now) {
    if (lastFrame !== undefined) {
      // Avoid a jump after a prolonged main-thread stall.
      const dt = Math.min((now - lastFrame) / 1000, 0.1);
      if (dt > 0) {
        if (inManual()) {
          manualModel.advanceManual(drive, course, input.read(), dt);
          const best = drive.session.personalBest;
          if (best && best !== records.get(course)) {
            records.set(course, best);
            portfolioRaceTrial.saveBest(course.timing, best);
          }
        } else advanceDrive(autopilot, circuit, dt);
      }
      const pose = drawCar();
      if (trailPaths.length && !motion.matches && drive.elapsed >= nextTrailSample) {
        sampleTrail(pose);
        nextTrailSample = drive.elapsed + (compact.matches ? 0.065 : 0.044);
      }
      if (drive.elapsed >= nextTelemetry) {
        updateReadouts();
        if (settings.showTelemetry) sampleSpeed();
        nextTelemetry = drive.elapsed + settings.telemetryInterval;
      }
    }
    lastFrame = now;
    frame = requestAnimationFrame(animate);
  }

  function inManual() {
    return drive !== autopilot;
  }

  function manualFocused() {
    return document.activeElement === scene && !windowBlurred;
  }

  function startManualSession() {
    if (!courses.has(layout)) courses.set(layout, manualModel.createCourse(circuit, layout));
    course = courses.get(layout);
    if (!records.has(course)) records.set(course, portfolioRaceTrial.loadBest(course.timing));
    drive = manualModel.createManualDrive(course, carWidth, records.get(course));
    resetPresentation();
  }

  function resetPresentation() {
    input?.clear();
    speedHistory.length = 0;
    graph.removeAttribute('d');
    trailHistory.length = 0;
    drawTrail();
    nextTrailSample = 0;
    nextTelemetry = 0;
    lastFrame = undefined;
  }

  function enterManual() {
    autopilotPause = { userPaused, motionOptIn };
    userPaused = false;
    motionOptIn = motion.matches;
    startManualSession();
    stage.dataset.mode = 'manual';
    modeButton.textContent = 'Autopilot';
    modeButton.setAttribute('aria-label', 'Return to autopilot');
    modeName.textContent = 'Manual driving';
    manualPanel.hidden = false;
    pads.hidden = false;
    scene.removeAttribute('aria-hidden');
    scene.tabIndex = 0;
    const touch = compact.matches || matchMedia('(pointer: coarse)').matches;
    scene.setAttribute('aria-describedby', touch ? 'race-touch-hint' : 'race-key-hint');
    scene.scrollIntoView({ block: 'nearest', behavior: 'instant' });
    scene.focus({ preventScroll: true });
    drawCar();
    updateReadouts();
    sync();
  }

  function exitManual(restoreFocus) {
    drive = autopilot;
    ({ userPaused, motionOptIn } = autopilotPause);
    autopilotPause = null;
    stage.dataset.mode = 'autopilot';
    modeButton.textContent = 'Drive';
    modeButton.setAttribute('aria-label', 'Drive manually');
    modeName.textContent = 'Autopilot';
    manualPanel.hidden = true;
    pads.hidden = true;
    scene.removeAttribute('tabindex');
    scene.setAttribute('aria-hidden', 'true');
    if (restoreFocus) modeButton.focus({ preventScroll: true });
    resetPresentation();
    drawCar();
    updateReadouts();
    sync();
    return true;
  }

  function isPaused() {
    return userPaused || (motion.matches && !motionOptIn);
  }

  function sync() {
    const paused = isPaused();
    stage.toggleAttribute('data-paused', paused);
    pause.setAttribute('aria-label', paused ? 'Resume racing simulation' : 'Pause racing simulation');

    if (paused || held || !visible || !pageActive || document.hidden || (inManual() && !manualFocused())) {
      input?.clear();
      cancelAnimationFrame(frame);
      frame = undefined;
      lastFrame = undefined;
      updateReadouts();
    } else if (frame === undefined) {
      frame = requestAnimationFrame(animate);
    }
  }

  if (!settings.showTelemetry) {
    panel.querySelector('h2').lastChild.textContent = 'Racing simulation';
    panel.querySelector('.race-readouts').hidden = true;
    panel.querySelector('.race-timing').hidden = true;
  }
  if (settings.trailDuration > 0) {
    for (let i = 0; i < Math.ceil(settings.trailDuration / 0.044); i++) {
      const path = createSVG('path');
      trailPaths.push(path);
      trail.append(path);
    }
  }

  if (input) {
    modeButton.hidden = false;
    modeButton.addEventListener('click', () => inManual() ? exitManual(true) : enterManual());
    manualPanel.querySelector('.race-restart').addEventListener('click', () => {
      userPaused = false;
      motionOptIn = motion.matches;
      startManualSession();
      scene.focus({ preventScroll: true });
      drawCar();
      updateReadouts();
      sync();
    });
    scene.addEventListener('click', () => scene.focus({ preventScroll: true }));
    scene.addEventListener('focus', sync);
    scene.addEventListener('blur', () => {
      input.clear();
      queueMicrotask(sync);
    });
    window.addEventListener('blur', () => {
      windowBlurred = true;
      sync();
    });
    window.addEventListener('focus', () => {
      windowBlurred = false;
      sync();
    });
  }

  stage.dataset.mode = 'autopilot';
  resize();
  stage.dataset.ready = '';
  sync();
  new ResizeObserver(resize).observe(scene);
  new IntersectionObserver(([entry]) => {
    visible = entry.intersectionRatio >= 0.01;
    sync();
  }, { threshold: 0.01 }).observe(scene);

  pause.addEventListener('click', () => {
    if (isPaused()) {
      userPaused = false;
      motionOptIn = motion.matches;
      if (inManual()) scene.focus({ preventScroll: true });
    } else {
      userPaused = true;
    }
    sync();
  });
  motion.addEventListener('change', () => {
    motionOptIn = false;
    if (autopilotPause) autopilotPause.motionOptIn = false;
    trailHistory.length = 0;
    drawTrail();
    sync();
  });
  compact.addEventListener('change', resize);
  document.addEventListener('visibilitychange', sync);
  document.addEventListener('swarm:start', () => {
    held = true;
    if (inManual()) exitManual(false);
    else sync();
  });
  document.addEventListener('swarm:end', () => {
    held = false;
    sync();
  });
  window.addEventListener('pagehide', () => {
    pageActive = false;
    sync();
  });
  window.addEventListener('pageshow', () => {
    pageActive = true;
    sync();
  });
})();
