// race.js — race simulation: grid, countdown, player physics, AI drivers,
// drift boosts, item boxes and effects, laps, positions and finishing.
// Rendering lives in render.js; this file only moves numbers.

import { RACER_DEFS, ITEM_DEFS, clamp, lerp, mulberry32, ordinal } from './palette.js';
import { buildTrackSegments, segmentAt, curveAhead, SEGMENT_LENGTH } from './tracks.js';

export const MAX_SPEED = SEGMENT_LENGTH * 60; // world units per second
const BOOST_FACTOR = 1.38;

export function createRace(trackDef, seed = 1, opts = {}) {
  const track = buildTrackSegments(trackDef, seed);
  const rng = mulberry32(seed * 7919 + 13);
  const laps = opts.laps || trackDef.laps;

  // Grid: AI sorted roughly by skill into places 1..7, player starts 8th
  // and gets to fight through the field.
  const aiDefs = RACER_DEFS.slice(1)
    .map((d) => ({ d, jitter: d.skill + (rng() - 0.5) * 0.05 }))
    .sort((a, b) => b.jitter - a.jitter)
    .map((e) => e.d);
  const gridDefs = [...aiDefs, RACER_DEFS[0]];

  const racers = gridDefs.map((def, i) => {
    const place = i + 1;
    const row = Math.floor(i / 2);
    const col = i % 2;
    return {
      ...def,
      isPlayer: def.name === 'You',
      gridPlace: place,
      place,
      // Staggered rows so every kart peeks past the one in front.
      x: (col === 0 ? -0.5 : 0.5) + (row % 2 ? -0.16 : 0.16),
      // The player starts a kart-length behind their row-mate so the
      // whole grid is visible from the chase camera.
      z: -(row * 1500 + 850) - (def.name === 'You' ? 460 : 0),
      speed: 0,
      steerVis: 0,
      item: null,
      itemCount: 0,
      rouletteT: 0,
      rouletteShowing: null,
      shield: false,
      boostT: 0,
      spinT: 0,
      spinAngle: 0,
      stallT: 0,
      drift: { active: false, dir: 0, charge: 0, level: 0 },
      slipCharge: 0,          // 0..1 slipstream charge behind a rival
      slipT: 0,               // slipstream boost time remaining
      slipCooldown: 0,
      aiDrift: false,         // AI sliding through a bend (visual + sparks)
      sector: 0,              // current third of the lap (player splits)
      sectorStart: 0,
      bestSectors: [null, null, null],
      finished: false,
      finishTime: null,
      lapTimes: [],
      lapStart: 0,
      lastLap: 1,
      startDelay: def.name === 'You' ? 0 : 0.08 + rng() * 0.4 * (1.2 - def.aggression),
      aiItemT: 0,
      aiPhase: rng() * Math.PI * 2,
      bumpCooldown: 0,
      padCooldown: 0,
      offroad: false,
    };
  });

  return {
    def: trackDef,
    track,
    laps,
    racers,
    player: racers.find((r) => r.isPlayer),
    phase: 'countdown',           // countdown -> race -> finished
    countdownT: 3.6,
    countdownStage: 4,
    time: 0,
    finishCelebrationT: 0,
    slicks: [],                    // {z, x, owner, bornAt}
    seekers: [],                   // {z, x, target, owner, travelled}
    particles: [],                 // world-space sparks / dust
    confetti: [],                  // screen-space celebration pieces
    banner: null,                  // {text, sub, t, ttl}
    splitFlash: null,              // {text, good, t, ttl} sector split delta
    events: [],                    // drained by main.js for sound
    rng,
    seed,
  };
}

export function currentLap(state, racer) {
  if (racer.z < 0) return 1;
  return clamp(Math.floor(racer.z / state.track.length) + 1, 1, state.laps);
}

export function speedKmh(racer) {
  return Math.round(Math.abs(racer.speed) / MAX_SPEED * 168);
}

export function showBanner(state, text, sub = '', ttl = 2.2) {
  state.banner = { text, sub, t: 0, ttl };
}

function emit(state, type, data = {}) {
  state.events.push({ type, ...data });
}

// Position-weighted item odds: leaders get defence, trailers get comebacks.
function rollItem(state, racer) {
  const place = racer.place;
  const table = place <= 2
    ? [['pepper', 30], ['shield', 30], ['slick', 28], ['seeker', 7], ['triple', 5]]
    : place <= 5
      ? [['pepper', 28], ['shield', 20], ['slick', 18], ['seeker', 20], ['triple', 14]]
      : [['pepper', 18], ['shield', 12], ['slick', 10], ['seeker', 30], ['triple', 30]];
  const total = table.reduce((s, e) => s + e[1], 0);
  let roll = state.rng() * total;
  for (const [id, weight] of table) {
    roll -= weight;
    if (roll <= 0) return id;
  }
  return 'pepper';
}

function grantItemRoulette(state, racer) {
  racer.rouletteT = 0.9;
  racer.rouletteShowing = 'pepper';
  if (racer.isPlayer) emit(state, 'pickup');
}

export function useItem(state, racer) {
  if (!racer.item || racer.spinT > 0 || racer.finished) return false;
  const id = racer.item;
  const kind = ITEM_DEFS[id].kind;
  if (kind === 'boost' || kind === 'boost3') {
    racer.boostT = Math.max(racer.boostT, 1.7);
    if (racer.isPlayer) emit(state, 'boost');
    if (kind === 'boost3') {
      racer.itemCount -= 1;
      if (racer.itemCount <= 0) racer.item = null;
    } else racer.item = null;
  } else if (kind === 'shield') {
    racer.shield = true;
    racer.item = null;
    if (racer.isPlayer) emit(state, 'shield');
  } else if (kind === 'drop') {
    state.slicks.push({ z: racer.z - 620, x: racer.x, owner: racer, bornAt: state.time });
    racer.item = null;
    if (racer.isPlayer) emit(state, 'drop');
  } else if (kind === 'seek') {
    const ahead = state.racers
      .filter((r) => r !== racer && !r.finished && r.z > racer.z + 400)
      .sort((a, b) => a.z - b.z)[0] || null;
    state.seekers.push({ z: racer.z + 500, x: racer.x, target: ahead, owner: racer, travelled: 0 });
    racer.item = null;
    if (racer.isPlayer) emit(state, 'seeker');
  }
  return true;
}

function hitRacer(state, victim, source) {
  if (victim.finished || victim.spinT > 0) return;
  if (victim.shield) {
    victim.shield = false;
    emit(state, 'shieldBlock', { player: victim.isPlayer });
    if (victim.isPlayer) showBanner(state, 'Shield saved you!', '', 1.4);
    return;
  }
  victim.spinT = 1.5;
  victim.spinAngle = 0;
  victim.speed *= 0.22;
  victim.boostT = 0;
  victim.drift.active = false;
  emit(state, 'hit', { player: victim.isPlayer, byPlayer: source && source.isPlayer });
  if (victim.isPlayer) showBanner(state, 'Spun out!', '', 1.4);
  else if (source && source.isPlayer) showBanner(state, `You zapped ${victim.name}!`, '', 1.6);
}

function spawnParticles(state, racer, kind, count) {
  for (let i = 0; i < count; i++) {
    const smoke = kind === 'smoke';
    const wind = kind === 'wind';
    state.particles.push({
      kind,
      z: racer.z - 260,
      // Sparks spray from the rear tyres; smoke puffs from the exhausts.
      x: racer.x + (state.rng() < 0.5 ? -0.3 : 0.3) + (state.rng() - 0.5) * 0.16,
      y: smoke ? 24 + state.rng() * 40 : 26 + state.rng() * 110,
      vz: -racer.speed * (wind ? 0.62 : 0.25) - state.rng() * 500,
      vx: (state.rng() - 0.5) * (smoke ? 0.5 : 1.9),
      vy: smoke ? 50 + state.rng() * 80 : 170 + state.rng() * 340,
      life: smoke ? 0.65 + state.rng() * 0.45 : 0.45 + state.rng() * 0.4,
      t: 0,
    });
  }
  if (state.particles.length > 720) state.particles.splice(0, state.particles.length - 720);
}

// Slipstream: tuck in behind a rival at speed and the tow charges up;
// a full charge fires a boost. Rewards close racing and overtakes.
function updateSlipstream(state, racer, dt) {
  if (racer.slipT > 0) racer.slipT -= dt;
  if (racer.slipCooldown > 0) racer.slipCooldown -= dt;
  const inTow = racer.speed > MAX_SPEED * 0.55 && racer.boostT <= 0
    && racer.spinT <= 0 && !racer.finished && state.racers.some((other) => {
      if (other === racer) return false;
      const dz = other.z - racer.z;
      return dz > 520 && dz < 2900 && Math.abs(other.x - racer.x) < 0.38;
    });
  if (inTow && racer.slipCooldown <= 0) {
    racer.slipCharge = Math.min(1, racer.slipCharge + dt / 0.85);
    if (state.rng() < 0.75) spawnParticles(state, racer, 'wind', 1);
    if (racer.slipCharge >= 1) {
      racer.slipCharge = 0;
      racer.slipT = 1.2;
      racer.slipCooldown = 2.6;
      racer.boostT = Math.max(racer.boostT, 1.2);
      if (racer.isPlayer) {
        emit(state, 'slipstream');
        showBanner(state, 'Slipstream boost!', 'The tow slingshots you past', 1.3);
      }
    }
  } else {
    racer.slipCharge = Math.max(0, racer.slipCharge - dt * 0.55);
  }
}

function updatePlayer(state, dt, input) {
  const p = state.player;
  const seg = segmentAt(state.track, p.z);
  const ratio = clamp(Math.abs(p.speed) / MAX_SPEED, 0, 1.4);
  p.offroad = Math.abs(p.x) > 1.02;

  if (p.spinT > 0 || p.stallT > 0) {
    p.speed = lerp(p.speed, 0, Math.min(1, dt * 2.4));
    p.steerVis = lerp(p.steerVis, 0, dt * 6);
  } else {
    const steer = (input.right ? 1 : 0) - (input.left ? 1 : 0);
    // Drift: hold Shift while steering at speed to charge a mini-turbo.
    const wantsDrift = input.drift && steer !== 0 && p.speed > MAX_SPEED * 0.42 && !p.offroad;
    if (wantsDrift && !p.drift.active) {
      p.drift.active = true;
      p.drift.dir = steer;
      p.drift.charge = 0;
      p.drift.level = 0;
    }
    if (p.drift.active) {
      if (!input.drift || p.speed < MAX_SPEED * 0.3) {
        if (p.drift.level >= 1) {
          // Three mini-turbo tiers: blue READY, orange MAX, violet ULTRA.
          p.boostT = Math.max(p.boostT, 0.6 + p.drift.level * 0.6);
          emit(state, 'boost');
          showBanner(state,
            p.drift.level >= 3 ? 'ULTRA mini-turbo!'
              : p.drift.level >= 2 ? 'Super mini-turbo!' : 'Mini-turbo!', '', 1.1);
        }
        p.drift.active = false;
        p.drift.charge = 0;
        p.drift.level = 0;
      } else {
        p.drift.charge += dt * (steer === p.drift.dir ? 1.25 : 0.55);
        const level = p.drift.charge > 2.4 ? 3
          : p.drift.charge > 1.45 ? 2 : p.drift.charge > 0.65 ? 1 : 0;
        if (level > p.drift.level) {
          p.drift.level = level;
          emit(state, 'driftCharge', { level });
        }
        const spark = level >= 3 ? 'sparkViolet' : level >= 2 ? 'sparkOrange' : 'sparkBlue';
        spawnParticles(state, p, spark, 3);
        if (state.rng() < 0.8) spawnParticles(state, p, 'smoke', 1);
      }
    }
    const steerRate = p.drift.active ? 3.1 : 2.35;
    const steerAuthority = 0.3 + 0.7 * Math.min(1, ratio);
    p.x += steer * steerRate * steerAuthority * dt;
    if (p.drift.active) p.x += p.drift.dir * 0.55 * dt;
    p.steerVis = lerp(p.steerVis, p.drift.active ? p.drift.dir * 1.5 : steer, Math.min(1, dt * 9));

    // Centrifugal push on bends: lift off or drift to hold the line.
    p.x -= dt * seg.curve * ratio * ratio * 0.3;

    const boosting = p.boostT > 0;
    let target = MAX_SPEED * (boosting ? BOOST_FACTOR : 1);
    if (p.offroad && !boosting) target = MAX_SPEED * 0.44;
    if (input.up) {
      const rate = boosting ? 9800 : 5600;
      p.speed += clamp(target - p.speed, -rate * dt * 2, rate * dt * (1.15 - ratio * 0.55));
      if (p.speed > target) p.speed = Math.max(target, p.speed - 7000 * dt);
    } else if (input.down) {
      p.speed -= (p.speed > 400 ? 10500 : 2600) * dt;
      p.speed = Math.max(p.speed, -1900);
    } else {
      p.speed = lerp(p.speed, 0, Math.min(1, dt * 0.55));
      if (Math.abs(p.speed) < 30) p.speed = 0;
    }
    if (p.offroad && p.speed > MAX_SPEED * 0.5 && !boosting) {
      p.speed = Math.max(MAX_SPEED * 0.44, p.speed - 8200 * dt);
      spawnParticles(state, p, 'dust', 2);
    }
  }

  // Exhaust puffs under power; denser while boosting.
  if (input.up && p.speed > MAX_SPEED * 0.3 && state.rng() < (p.boostT > 0 ? 0.85 : 0.4)) {
    spawnParticles(state, p, 'smoke', 1);
  }
  p.x = clamp(p.x, -2.6, 2.6);
  p.z += p.speed * dt;
  if (input.itemPressed) useItem(state, p);
  if (input.reset && p.speed < MAX_SPEED * 0.2) {
    p.x = 0;
    p.speed = Math.max(p.speed, MAX_SPEED * 0.25);
    showBanner(state, 'Back on track!', '', 1.1);
  }
}

function updateAI(state, racer, dt) {
  const seg = segmentAt(state.track, racer.z);
  const curve = curveAhead(state.track, racer.z, 7);
  racer.offroad = Math.abs(racer.x) > 1.02;

  if (racer.spinT > 0 || state.time < racer.startDelay) {
    racer.speed = lerp(racer.speed, 0, Math.min(1, dt * 2.2));
    racer.z += racer.speed * dt;
    return;
  }

  // Target speed: skill, bend caution, gentle rubber-banding.
  let target = MAX_SPEED * (0.775 + racer.skill * 0.135);
  target *= 1 - Math.min(0.34, Math.abs(curve) * 0.065 * (1.18 - racer.skill));
  const gapToPlayer = state.player.z - racer.z;
  if (gapToPlayer > 7000) target = Math.min(MAX_SPEED * 0.99, target * 1.07);
  else if (gapToPlayer < -11000) target *= 0.93;
  if (racer.boostT > 0) target = MAX_SPEED * BOOST_FACTOR * 0.96;
  if (racer.offroad) target = Math.min(target, MAX_SPEED * 0.46);
  if (racer.finished) target = Math.min(target, MAX_SPEED * 0.55);

  const accel = racer.boostT > 0 ? 9000 : 4600;
  racer.speed += clamp(target - racer.speed, -9500 * dt, accel * dt);
  racer.speed = Math.max(0, racer.speed);

  // Steering: racing line + preferred lane + wobble, dodging slicks/karts.
  let targetX = clamp(-curve * 0.17, -0.68, 0.68) * 0.72
    + racer.lane * 0.55
    + Math.sin(state.time * 0.65 + racer.aiPhase) * 0.13;
  for (const slick of state.slicks) {
    const dz = slick.z - racer.z;
    if (dz > 300 && dz < 3200 && Math.abs(slick.x - racer.x) < 0.55 && racer.skill > 0.82) {
      targetX = clamp(slick.x + (racer.x >= slick.x ? 0.95 : -0.95), -0.9, 0.9);
    }
  }
  for (const other of state.racers) {
    if (other === racer) continue;
    const dz = other.z - racer.z;
    if (dz > 200 && dz < 1500 && Math.abs(other.x - racer.x) < 0.45) {
      // Overtake: swing out if aggressive, otherwise lift slightly.
      if (racer.aggression > 0.55) {
        targetX = clamp(other.x + (racer.x >= other.x ? 0.85 : -0.85), -0.95, 0.95);
      } else {
        racer.speed = Math.min(racer.speed, other.speed * 1.01);
      }
    }
  }
  const steerRate = 1.15 + racer.skill * 0.9;
  racer.x += clamp(targetX - racer.x, -steerRate * dt, steerRate * dt);
  racer.x -= dt * seg.curve * Math.pow(clamp(racer.speed / MAX_SPEED, 0, 1), 2) * 0.12;
  racer.x = clamp(racer.x, -1.5, 1.5);
  // AI drift through hard bends: big lean, tyre smoke and sparks.
  racer.aiDrift = Math.abs(curve) > 2.4 && racer.speed > MAX_SPEED * 0.68 && !racer.offroad;
  if (racer.aiDrift) {
    racer.steerVis = lerp(racer.steerVis, clamp(curve * 0.42, -1.45, 1.45), Math.min(1, dt * 6));
    if (state.rng() < 0.65) {
      spawnParticles(state, racer, racer.skill > 0.9 ? 'sparkOrange' : 'sparkBlue', 2);
    }
    if (state.rng() < 0.5) spawnParticles(state, racer, 'smoke', 1);
  } else {
    racer.steerVis = lerp(racer.steerVis, clamp((targetX - racer.x) * 2, -1, 1), Math.min(1, dt * 5));
  }
  if (racer.boostT > 0 && state.rng() < 0.6) spawnParticles(state, racer, 'smoke', 1);
  racer.z += racer.speed * dt;

  // Item use with a human-ish delay and simple context checks.
  if (racer.item) {
    racer.aiItemT -= dt;
    if (racer.aiItemT <= 0) {
      const kind = ITEM_DEFS[racer.item].kind;
      const someoneAhead = state.racers.some((r) => r !== racer && r.z > racer.z + 500 && r.z < racer.z + 13000);
      const someoneBehind = state.racers.some((r) => r !== racer && r.z < racer.z - 400 && r.z > racer.z - 6000);
      const straight = Math.abs(curve) < 1.6;
      const useNow =
        (kind === 'seek' && someoneAhead) ||
        (kind === 'drop' && someoneBehind) ||
        ((kind === 'boost' || kind === 'boost3') && straight) ||
        kind === 'shield' ||
        state.rng() < 0.25;
      if (useNow) useItem(state, racer);
      else racer.aiItemT = 0.8;
    }
  }
}

function checkTrackPickups(state, racer) {
  const seg = segmentAt(state.track, racer.z);
  if (seg.itemBoxes && !racer.item && racer.rouletteT <= 0 && !racer.finished) {
    for (const box of seg.itemBoxes) {
      if (box.active && Math.abs(racer.x - box.offset) < 0.4) {
        box.active = false;
        box.respawnAt = state.time + 6;
        grantItemRoulette(state, racer);
        break;
      }
    }
  }
  if (seg.boostPad && Math.abs(racer.x) < 0.78 && racer.spinT <= 0 && racer.padCooldown <= 0) {
    racer.boostT = Math.max(racer.boostT, 0.95);
    racer.padCooldown = 1.2;
    if (racer.isPlayer) emit(state, 'boost');
  }
}

function updateSharedRacer(state, racer, dt) {
  if (racer.boostT > 0) racer.boostT -= dt;
  if (racer.padCooldown > 0) racer.padCooldown -= dt;
  if (racer.bumpCooldown > 0) racer.bumpCooldown -= dt;
  if (racer.stallT > 0) racer.stallT -= dt;
  if (racer.spinT > 0) {
    racer.spinT -= dt;
    racer.spinAngle += dt * 11;
  }
  if (racer.rouletteT > 0) {
    racer.rouletteT -= dt;
    const ids = Object.keys(ITEM_DEFS);
    racer.rouletteShowing = ids[Math.floor(state.time * 11) % ids.length];
    if (racer.isPlayer && Math.floor(state.time * 11) !== Math.floor((state.time - dt) * 11)) {
      emit(state, 'rouletteTick');
    }
    if (racer.rouletteT <= 0) {
      racer.item = rollItem(state, racer);
      racer.itemCount = racer.item === 'triple' ? 3 : 1;
      racer.rouletteShowing = null;
      racer.aiItemT = 1 + state.rng() * 3.2;
      if (racer.isPlayer) {
        showBanner(state, `Got ${ITEM_DEFS[racer.item].name}!`,
          racer.item === 'triple' ? 'Press SPACE three times' : 'Press SPACE to use', 1.7);
        emit(state, 'itemReady');
      }
    }
  }

  // Sector splits (player): three sectors per lap, delta vs personal
  // best sector flashed on the HUD as each boundary is crossed.
  if (racer.isPlayer && racer.z > 0 && !racer.finished && state.phase === 'race') {
    const frac = ((racer.z % state.track.length) + state.track.length) % state.track.length
      / state.track.length;
    const sector = Math.min(2, Math.floor(frac * 3));
    if (sector !== racer.sector) {
      const prev = racer.sector;
      const split = state.time - racer.sectorStart;
      const best = racer.bestSectors[prev];
      if (split > 2) {
        const delta = best === null ? null : split - best;
        state.splitFlash = {
          text: delta === null
            ? `SECTOR ${prev + 1}  ${split.toFixed(2)}s`
            : `SECTOR ${prev + 1}  ${delta <= 0 ? '−' : '+'}${Math.abs(delta).toFixed(2)}s`,
          good: delta === null || delta <= 0,
          t: 0, ttl: 2.4,
        };
        if (best === null || split < best) racer.bestSectors[prev] = split;
      }
      racer.sector = sector;
      racer.sectorStart = state.time;
    }
  }

  // Lap timing and finishing.
  const lap = currentLap(state, racer);
  if (lap > racer.lastLap && racer.z > 0 && !racer.finished) {
    racer.lapTimes.push(state.time - racer.lapStart);
    racer.lapStart = state.time;
    racer.lastLap = lap;
    if (racer.isPlayer) {
      if (lap === state.laps) {
        showBanner(state, 'FINAL LAP!', 'Bring it home', 2.4);
        emit(state, 'lapBell');
      } else {
        showBanner(state, `Lap ${lap} of ${state.laps}`, '', 1.8);
        emit(state, 'lapBell');
      }
    }
  }
  const raceDistance = state.laps * state.track.length;
  if (!racer.finished && racer.z >= raceDistance) {
    racer.finished = true;
    racer.finishTime = state.time;
    racer.lapTimes.push(state.time - racer.lapStart);
    if (racer.isPlayer) {
      state.phase = 'finished';
      state.finishCelebrationT = 0;
      spawnConfetti(state);
      emit(state, 'finish');
    }
  }
}

function spawnConfetti(state) {
  const cols = ['#ffc94d', '#ef476f', '#2ec4b6', '#ff8a3d', '#fff6e5', '#7b5cff'];
  for (let i = 0; i < 170; i++) {
    state.confetti.push({
      x: state.rng() * 1280,
      y: -30 - state.rng() * 320,
      vx: (state.rng() - 0.5) * 130,
      vy: 130 + state.rng() * 220,
      rot: state.rng() * Math.PI * 2,
      vr: (state.rng() - 0.5) * 9,
      w: 6 + state.rng() * 8,
      color: cols[i % cols.length],
    });
  }
}

function updateProjectiles(state, dt) {
  for (const seeker of state.seekers) {
    const step = MAX_SPEED * 1.55 * dt;
    seeker.z += step;
    seeker.travelled += step;
    if (seeker.target && !seeker.target.finished) {
      seeker.x += clamp(seeker.target.x - seeker.x, -dt * 3.2, dt * 3.2);
      if (seeker.z >= seeker.target.z - 240) {
        hitRacer(state, seeker.target, seeker.owner);
        seeker.travelled = Infinity;
      }
    }
  }
  state.seekers = state.seekers.filter((s) => s.travelled < 16000);

  for (const slick of [...state.slicks]) {
    if (state.time - slick.bornAt > 28) {
      state.slicks.splice(state.slicks.indexOf(slick), 1);
      continue;
    }
    for (const racer of state.racers) {
      if (racer.finished || racer.spinT > 0) continue;
      if (racer === slick.owner && state.time - slick.bornAt < 1.1) continue;
      if (Math.abs(racer.z - slick.z) < 330 && Math.abs(racer.x - slick.x) < 0.36) {
        hitRacer(state, racer, slick.owner);
        state.slicks.splice(state.slicks.indexOf(slick), 1);
        break;
      }
    }
  }
}

function updateCollisions(state) {
  const p = state.player;
  for (const other of state.racers) {
    if (other === p || other.finished) continue;
    const dz = other.z - p.z;
    const dx = other.x - p.x;
    if (Math.abs(dz) < 680 && Math.abs(dx) < 0.44) {
      const push = (0.44 - Math.abs(dx)) * (dx >= 0 ? 1 : -1);
      p.x -= push * 0.55;
      other.x += push * 0.45;
      if (dz > 0 && p.speed > other.speed) {
        p.speed = other.speed * 0.94;
        other.speed = Math.min(MAX_SPEED, other.speed * 1.03);
      } else if (dz < 0 && other.speed > p.speed) {
        other.speed = p.speed * 0.96;
      }
      if (p.bumpCooldown <= 0) {
        emit(state, 'bump');
        p.bumpCooldown = 0.35;
      }
    }
  }
}

export function computeRankings(state) {
  const sorted = [...state.racers].sort((a, b) => {
    if (a.finished && b.finished) return a.finishTime - b.finishTime;
    if (a.finished) return -1;
    if (b.finished) return 1;
    return b.z - a.z;
  });
  sorted.forEach((r, i) => { r.place = i + 1; });
  return sorted;
}

// Projected finishing time for racers still running when results show.
export function projectedFinishTime(state, racer) {
  if (racer.finished) return racer.finishTime;
  const remaining = state.laps * state.track.length - racer.z;
  const pace = Math.max(MAX_SPEED * 0.62, racer.speed);
  return state.time + remaining / pace;
}

export function updateRace(state, dt, input) {
  if (state.banner) {
    state.banner.t += dt;
    if (state.banner.t > state.banner.ttl) state.banner = null;
  }
  if (state.splitFlash) {
    state.splitFlash.t += dt;
    if (state.splitFlash.t > state.splitFlash.ttl) state.splitFlash = null;
  }
  // Item boxes respawn.
  for (const seg of state.track.segments) {
    if (seg.itemBoxes) {
      for (const box of seg.itemBoxes) {
        if (!box.active && state.time >= box.respawnAt) box.active = true;
      }
    }
  }

  if (state.phase === 'countdown') {
    state.countdownT -= dt;
    const stage = Math.ceil(state.countdownT - 0.6);
    if (stage !== state.countdownStage && stage >= 0 && stage <= 3) {
      state.countdownStage = stage;
      emit(state, 'countdown', { final: stage === 0 });
    }
    if (state.countdownT <= 0.6) {
      state.phase = 'race';
      state.time = 0;
      for (const r of state.racers) { r.lapStart = 0; r.sectorStart = 0; r.sector = 0; }
      showBanner(state, 'GO!', '', 1.0);
    }
    return;
  }

  state.time += dt;
  if (state.phase === 'finished') state.finishCelebrationT += dt;

  updatePlayer(state, dt, input);
  for (const racer of state.racers) {
    if (!racer.isPlayer) updateAI(state, racer, dt);
  }
  for (const racer of state.racers) updateSlipstream(state, racer, dt);
  for (const racer of state.racers) {
    checkTrackPickups(state, racer);
    updateSharedRacer(state, racer, dt);
  }
  updateProjectiles(state, dt);
  updateCollisions(state);
  computeRankings(state);

  // Particles and confetti age out.
  for (const particle of state.particles) {
    particle.t += dt;
    particle.z += particle.vz * dt;
    particle.x += particle.vx * dt;
    particle.y += particle.vy * dt;
    particle.vy -= 900 * dt;
    if (particle.y < 0) particle.y = 0;
  }
  state.particles = state.particles.filter((pt) => pt.t < pt.life);
  for (const piece of state.confetti) {
    piece.x += piece.vx * dt + Math.sin(state.time * 3 + piece.rot) * 40 * dt;
    piece.y += piece.vy * dt;
    piece.rot += piece.vr * dt;
  }
  state.confetti = state.confetti.filter((c) => c.y < 860);
}

export function placeLabel(place) {
  return ordinal(place);
}
