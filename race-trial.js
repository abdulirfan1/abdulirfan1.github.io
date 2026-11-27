/* Timing gates are finite, directional strips across the paved course. */
const portfolioRaceTrial = typeof portfolioRace === 'undefined' ? null : (() => {
  const { sectorBounds } = portfolioRace;
  const recordVersion = 'technical-v1';

  function createTiming(circuit, layout) {
    const count = Math.ceil(circuit.length / 27);
    const progress = Array.from({ length: count - 1 }, (_, i) => (i + 1) / count)
      .filter(fraction => sectorBounds.every(bound => Math.abs(fraction - bound) * circuit.length > 9));
    const gates = [...sectorBounds, ...progress].sort((a, b) => a - b).map(fraction => {
      const distance = fraction * circuit.length;
      return { ...circuit.position(distance), distance, sector: sectorBounds.indexOf(fraction) };
    });

    return { gates, halfWidth: layout.halfWidth, length: circuit.length, recordKey: `portfolio-race-pb:${recordVersion}:${layout.id}` };
  }

  function createSession(personalBest) {
    return { lap: 1, lapTime: 0, bestTime: null, personalBest, started: false, invalid: false,
      lastValid: null, lastSplits: null, nextGate: 1, sector: 1, samples: [0], splits: [null, null, null], offTrackTime: 0 };
  }

  function crossing(before, after, gate, halfWidth) {
    const from = (before.x - gate.x) * gate.dx + (before.y - gate.y) * gate.dy;
    const to = (after.x - gate.x) * gate.dx + (after.y - gate.y) * gate.dy;
    if (from >= 0 || to < 0) return null;
    const fraction = -from / (to - from);
    const x = before.x + (after.x - before.x) * fraction - gate.x;
    const y = before.y + (after.y - before.y) * fraction - gate.y;
    return Math.abs(y * gate.dx - x * gate.dy) <= halfWidth ? fraction : null;
  }

  function startLap(session, lapTime) {
    Object.assign(session, {
      lapTime, started: true, invalid: false, nextGate: 1, sector: 1,
      samples: [0], splits: [null, null, null], offTrackTime: 0
    });
  }

  function advanceTiming(session, timing, before, after, dt) {
    if (session.started) {
      const lapTime = session.lapTime;
      session.lapTime += dt;
      if (after.track.wheels === 0) session.offTrackTime += dt;
      if (session.offTrackTime >= 0.42) session.invalid = true;

      const gate = timing.gates[session.nextGate];
      const at = gate && crossing(before, after, gate, timing.halfWidth);
      if (gate && at !== null) {
        const time = lapTime + dt * at;
        if (gate.sector > 0) {
          const previous = gate.sector === 2 ? session.splits[0] : 0;
          session.splits[gate.sector - 1] = time - previous;
          session.sector = gate.sector + 1;
        }
        session.samples.push(time);
        session.nextGate++;
      }
    }

    const finish = crossing(before, after, timing.gates[0], timing.halfWidth);
    if (finish === null) return;
    const remaining = dt * (1 - finish);
    if (session.started) {
      const valid = !session.invalid && session.nextGate === timing.gates.length;
      session.lastValid = valid;
      if (valid) {
        const time = session.lapTime - remaining;
        session.splits[2] = time - session.splits[0] - session.splits[1];
        session.lastSplits = session.splits;
        session.bestTime = Math.min(session.bestTime ?? Infinity, time);
        if (time < (session.personalBest?.time ?? Infinity)) {
          session.personalBest = { time, samples: [...session.samples, time] };
        }
      }
      session.lap++;
    }
    startLap(session, remaining);
  }

  function deltaAt(session, timing, distance) {
    const record = session.personalBest;
    if (!record || !session.started || session.invalid || distance == null) return null;
    const index = session.nextGate - 1;
    const from = timing.gates[index].distance;
    const to = timing.gates[index + 1]?.distance ?? timing.length;
    // Treat samples straddling start/finish as adjacent.
    if (from === 0 && distance > timing.length - 15) distance -= timing.length;
    if (to === timing.length && distance < 15) distance += timing.length;
    if (distance < from - 8 || distance > to + 8) return null;
    const fraction = Math.max(0, Math.min(1, (distance - from) / (to - from)));
    const reference = record.samples[index] + (record.samples[index + 1] - record.samples[index]) * fraction;
    return session.lapTime - reference;
  }

  function loadBest(timing) {
    try {
      const record = JSON.parse(localStorage.getItem(timing.recordKey));
      const samples = record?.samples;
      if (!Array.isArray(samples) || samples.length !== timing.gates.length + 1 ||
          samples[0] !== 0 || samples.at(-1) !== record.time ||
          !samples.every((value, i) => Number.isFinite(value) && (!i || value > samples[i - 1]))) return null;
      return record;
    } catch {
      return null;
    }
  }

  function saveBest(timing, record) {
    try {
      const prior = loadBest(timing);
      if (!prior || record.time < prior.time) localStorage.setItem(timing.recordKey, JSON.stringify(record));
    } catch {
      // Storage can be unavailable on file URLs or in private browsing.
    }
  }

  return { createTiming, createSession, advanceTiming, deltaAt, loadBest, saveBest };
})();
