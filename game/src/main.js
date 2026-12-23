// main.js — Lantern Loop Grand Prix entry point: screen state machine,
// keyboard/mouse input, fixed-timestep loop, championship flow,
// best-time storage and deterministic screenshot staging (?shot=...).

import { TRACK_DEFS, segmentAt } from './tracks.js';
import {
  createRace, updateRace, computeRankings, currentLap, speedKmh,
  showBanner, MAX_SPEED,
} from './race.js';
import { renderScene, VIEW_W, VIEW_H } from './render.js';
import {
  drawHUD, drawCountdown, drawConfetti, drawTitle, drawTrackSelect,
  drawHowTo, drawPause, drawResults,
} from './hud.js';
import { SoundEngine } from './audio.js';
import { POINTS_TABLE, clamp, mulberry32 } from './palette.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const sound = new SoundEngine();

const params = new URLSearchParams(window.location.search);
const shotMode = params.get('shot');
const seed = Number.parseInt(params.get('seed') || '7', 10) || 7;

let screen = 'title'; // title | select | howto | race | pause | results
let mode = 'single';  // single | championship
let state = null;     // active race
let demoState = null; // menu background race
let parallax = 0;
let elapsed = 0;
let buttons = [];
let mouse = { x: -100, y: -100, down: false };
let championship = null;
let lastAwarded = null;
let resultsAwarded = false;
let frozenShot = false;

const keys = new Set();
let itemQueued = false;
let resetQueued = false;

const errors = [];
window.addEventListener('error', (event) => {
  errors.push(String(event.message || event.error || 'unknown error'));
});

// ------------------------------------------------------------ best times
function loadBestTimes() {
  try {
    return JSON.parse(window.localStorage.getItem('lanternLoopBest') || '{}');
  } catch {
    return {};
  }
}
function saveBestTime(trackId, time) {
  try {
    const best = loadBestTimes();
    if (!best[trackId] || time < best[trackId]) {
      best[trackId] = time;
      window.localStorage.setItem('lanternLoopBest', JSON.stringify(best));
    }
  } catch { /* storage unavailable: best times are a nicety */ }
}
function bestSummary() {
  const best = loadBestTimes();
  const parts = TRACK_DEFS
    .filter((d) => best[d.id])
    .map((d) => `${d.name} best ${Math.floor(best[d.id] / 60)}:${(best[d.id] % 60).toFixed(1).padStart(4, '0')}`);
  return parts.length ? `★ ${parts.join('  ·  ')}` : '';
}

// ------------------------------------------------------------- race flow
function startRace(trackIndex, raceSeed = seed + Math.floor(Math.random() * 100000)) {
  state = createRace(TRACK_DEFS[trackIndex], raceSeed);
  state.trackIndex = trackIndex;
  parallax = 0;
  resultsAwarded = false;
  lastAwarded = null;
  screen = 'race';
}

function startChampionship(firstTrackIndex) {
  const order = [firstTrackIndex, ...TRACK_DEFS.map((_, i) => i).filter((i) => i !== firstTrackIndex)];
  championship = { order, raceIndex: 0, points: {} };
  mode = 'championship';
  startRace(order[0]);
}

function awardChampionshipPoints() {
  if (!championship || resultsAwarded) return;
  lastAwarded = {};
  computeRankings(state).forEach((racer, i) => {
    const pts = POINTS_TABLE[i] || 0;
    championship.points[racer.name] = (championship.points[racer.name] || 0) + pts;
    lastAwarded[racer.name] = pts;
  });
  resultsAwarded = true;
}

function unawardChampionshipPoints() {
  if (!championship || !lastAwarded) return;
  for (const [name, pts] of Object.entries(lastAwarded)) {
    championship.points[name] = (championship.points[name] || 0) - pts;
  }
  lastAwarded = null;
  resultsAwarded = false;
}

function enterResults() {
  if (mode === 'championship') awardChampionshipPoints();
  if (state.player.finishTime) saveBestTime(state.def.id, state.player.finishTime);
  screen = 'results';
}

function handleButton(id) {
  sound.unlock();
  sound.uiClick();
  if (id === 'championship') { mode = 'championship'; screen = 'select'; }
  else if (id === 'single') { mode = 'single'; screen = 'select'; }
  else if (id === 'howto') screen = 'howto';
  else if (id === 'sound') sound.toggleMute();
  else if (id === 'back') screen = 'title';
  else if (id.startsWith('track:')) {
    const idx = Number(id.split(':')[1]);
    if (mode === 'championship') startChampionship(idx);
    else startRace(idx);
  } else if (id === 'resume') screen = 'race';
  else if (id === 'restart') {
    unawardChampionshipPoints();
    startRace(state.trackIndex);
  } else if (id === 'quit' || id === 'menu') {
    championship = null;
    mode = 'single';
    screen = 'title';
    resetDemo();
  } else if (id === 'next' && championship) {
    championship.raceIndex += 1;
    startRace(championship.order[championship.raceIndex]);
  } else if (id === 'again') {
    if (mode === 'championship' && championship && championship.raceIndex >= 2) {
      startChampionship(championship.order[0]);
    } else {
      unawardChampionshipPoints();
      startRace(state.trackIndex);
    }
  }
}

// ----------------------------------------------------------------- input
function canvasPoint(event) {
  const rect = canvas.getBoundingClientRect();
  return {
    x: (event.clientX - rect.left) / rect.width * VIEW_W,
    y: (event.clientY - rect.top) / rect.height * VIEW_H,
  };
}

canvas.addEventListener('pointermove', (event) => {
  const p = canvasPoint(event);
  mouse.x = p.x; mouse.y = p.y;
});
canvas.addEventListener('pointerdown', (event) => {
  const p = canvasPoint(event);
  mouse.x = p.x; mouse.y = p.y; mouse.down = true;
  sound.unlock();
  const hit = [...buttons].reverse().find((b) =>
    p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h);
  if (hit) {
    handleButton(hit.id);
    return;
  }
  if (screen === 'race') itemQueued = true; // click uses the held item
});
window.addEventListener('pointerup', () => { mouse.down = false; });

window.addEventListener('keydown', (event) => {
  const key = event.key.toLowerCase();
  if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(key)) {
    event.preventDefault();
  }
  sound.unlock();
  if (key === ' ' && !event.repeat && screen === 'race') itemQueued = true;
  if (key === 'r' && screen === 'race') resetQueued = true;
  if (key === 'm' && !event.repeat) sound.toggleMute();
  if ((key === 'p' || key === 'escape') && !event.repeat) {
    if (screen === 'race') screen = 'pause';
    else if (screen === 'pause') screen = 'race';
    else if (screen === 'select' || screen === 'howto') screen = 'title';
  }
  if (key === 'enter' && screen === 'title') { mode = 'championship'; screen = 'select'; }
  keys.add(key);
});
window.addEventListener('keyup', (event) => keys.delete(event.key.toLowerCase()));
window.addEventListener('blur', () => keys.clear());

function readInput(autoDrive = false) {
  if (autoDrive) {
    const p = state.player;
    return {
      up: true, down: false,
      left: p.x > 0.12, right: p.x < -0.12,
      drift: false, itemPressed: false, reset: false,
    };
  }
  const steerByMouse = mouse.down && screen === 'race';
  return {
    up: keys.has('w') || keys.has('arrowup'),
    down: keys.has('s') || keys.has('arrowdown'),
    left: keys.has('a') || keys.has('arrowleft') || (steerByMouse && mouse.x < VIEW_W * 0.38),
    right: keys.has('d') || keys.has('arrowright') || (steerByMouse && mouse.x > VIEW_W * 0.62),
    drift: keys.has('shift'),
    itemPressed: itemQueued,
    reset: resetQueued,
  };
}

// ----------------------------------------------------------------- sound
function drainEvents(raceState) {
  for (const event of raceState.events.splice(0)) {
    if (frozenShot) continue;
    switch (event.type) {
      case 'countdown': sound.countdownBeep(event.final); break;
      case 'pickup': sound.itemPickup(); break;
      case 'rouletteTick': sound.rouletteTick(); break;
      case 'itemReady': sound.itemPickup(); break;
      case 'boost': sound.boost(); break;
      case 'slipstream': sound.boost(); break;
      case 'shield': sound.shieldUp(); break;
      case 'drop': sound.dropSlick(); break;
      case 'seeker': sound.seekerLaunch(); break;
      case 'hit': sound.hit(); break;
      case 'shieldBlock': sound.shieldBlock(); break;
      case 'bump': sound.bump(); break;
      case 'driftCharge': sound.driftCharge(event.level); break;
      case 'lapBell': sound.lapBell(); break;
      case 'finish': sound.finishFanfare(); break;
      default: break;
    }
  }
}

// ------------------------------------------------------------ demo field
function resetDemo() {
  demoState = createRace(TRACK_DEFS[0], 99);
  demoState.phase = 'race';
  demoState.time = 30;
  const rng = mulberry32(1234);
  demoState.racers.forEach((racer, i) => {
    racer.z = 4000 + i * 2600 + rng() * 900;
    racer.x = (rng() - 0.5) * 1.1;
    racer.speed = MAX_SPEED * (0.86 + rng() * 0.1);
    racer.lapStart = 0;
    racer.lastLap = currentLap(demoState, racer);
  });
  demoState.player.z = 2500;
  demoState.player.x = 0;
  demoState.player.speed = MAX_SPEED * 0.95;
  demoState.banner = null;
}
resetDemo();

function updateDemo(dt) {
  const saved = state;
  state = demoState;
  const p = demoState.player;
  updateRace(demoState, dt, {
    up: true, down: false,
    left: p.x > 0.15, right: p.x < -0.15,
    drift: false, itemPressed: false, reset: false,
  });
  demoState.banner = null;
  demoState.events.length = 0;
  if (p.z > demoState.track.length * 0.92 || p.finished) resetDemo();
  state = saved;
}

// ------------------------------------------------------- shot staging
// Deterministic staged scenes for screenshots: real game state, real
// simulation steps, then frozen for the capture. Never composited.
function findItemRowSegment(raceState, preferIndex) {
  let best = null;
  let bestScore = Infinity;
  for (const seg of raceState.track.segments) {
    if (!seg.itemBoxes) continue;
    const score = Math.abs(seg.index - preferIndex) + Math.abs(seg.curve) * 22;
    if (score < bestScore) { bestScore = score; best = seg; }
  }
  return best;
}

// Cover-shot spot: a crate row just past a proper bend, so the staged
// drift happens on a visibly curving road with the crates ahead.
function findBendRowSegment(raceState, preferIndex) {
  let best = null;
  let bestScore = Infinity;
  for (const seg of raceState.track.segments) {
    if (!seg.itemBoxes) continue;
    let bend = 0;
    for (let i = 1; i <= 26; i++) {
      const s = raceState.track.segments[(seg.index - i + raceState.track.segments.length)
        % raceState.track.segments.length];
      bend = Math.max(bend, Math.abs(s.curve));
    }
    const score = Math.abs(seg.index - preferIndex) + Math.abs(bend - 3.4) * 46;
    if (score < bestScore) { bestScore = score; best = seg; }
  }
  return best;
}

function placeRacer(raceState, name, z, x, speedRatio = 0.92) {
  const racer = raceState.racers.find((r) => r.name === name);
  racer.z = z;
  racer.x = x;
  racer.speed = MAX_SPEED * speedRatio;
  racer.lastLap = currentLap(raceState, racer);
  racer.lapStart = raceState.time - 42;
  return racer;
}

function simulate(raceState, steps, input) {
  for (let i = 0; i < steps; i++) updateRace(raceState, 1 / 60, input);
  raceState.events.length = 0;
}

function stageShot(kind) {
  frozenShot = true;
  screen = 'race';
  const drive = { up: true, down: false, left: false, right: false, drift: false, itemPressed: false, reset: false };

  if (kind === 'grid') {
    state = createRace(TRACK_DEFS[0], seed);
    state.trackIndex = 0;
    state.countdownT = 3.3; // big "3" over the full grid
    state.countdownStage = 3;
    computeRankings(state);
    return;
  }

  if (kind === 'race') {
    // Cover: lap 2, mid-drift at orange charge with a slipstream boost
    // lit, three rivals close ahead and the crate row beyond them.
    state = createRace(TRACK_DEFS[0], seed);
    state.trackIndex = 0;
    state.phase = 'race';
    state.time = 68.4;
    const row = findBendRowSegment(state, 300);
    const baseZ = state.track.length + (row.index - 23) * 200; // lap 2, crates ahead
    const bendDir = segmentAt(state.track, baseZ).curve >= 0 ? 1 : -1;
    placeRacer(state, 'You', baseZ, -bendDir * 0.38, 1.12);
    placeRacer(state, 'Mira', baseZ + 2500, -0.8, 0.95);
    placeRacer(state, 'Kaito', baseZ + 3600, 0.62, 0.94);
    placeRacer(state, 'Pippa', baseZ + 3950, -0.95, 0.92);
    placeRacer(state, 'Rocco', baseZ - 1500, 0.55, 0.9);
    placeRacer(state, 'Suki', baseZ - 3100, 0.3, 0.88);
    placeRacer(state, 'Barnaby', baseZ - 5000, -0.45, 0.86);
    placeRacer(state, 'Noor', baseZ - 7000, 0.15, 0.84);
    const p = state.player;
    p.lapTimes = [34.284];
    p.item = 'triple';
    p.itemCount = 2;
    // Real drift state, charged to the orange tier; slipstream tow just
    // fired, so boost flames and the HUD meter are live too.
    p.drift = { active: true, dir: bendDir, charge: 1.7, level: 2 };
    p.steerVis = bendDir * 1.45;
    p.boostT = 1.05;
    p.slipT = 1.05;
    p.slipCharge = 0;
    p.sector = 1;
    p.bestSectors = [11.42, null, null];
    const mira = state.racers.find((r) => r.name === 'Mira');
    mira.boostT = 0.9; // rival ahead is boosting away
    simulate(state, 12, {
      ...drive, right: bendDir > 0, left: bendDir < 0, drift: true,
    });
    p.item = 'triple';
    p.itemCount = 2;
    p.rouletteT = 0;
    p.drift.active = true;
    p.drift.dir = bendDir;
    p.drift.level = 2;
    p.steerVis = bendDir * 1.45;
    state.banner = null;
    p.sector = 1; // sector 1 just completed, split flash is showing it
    state.splitFlash = { text: 'SECTOR 1  −0.38s', good: true, t: 0.4, ttl: 2.4 };
    computeRankings(state);
    return;
  }

  if (kind === 'item') {
    state = createRace(TRACK_DEFS[2], seed);
    state.trackIndex = 2;
    state.phase = 'race';
    state.time = 24.6;
    const row = findItemRowSegment(state, 250);
    const baseZ = (row.index - 22) * 200; // next crate row ahead
    placeRacer(state, 'You', baseZ, 0.1, 0.98);
    placeRacer(state, 'Pippa', baseZ + 2400, -0.52, 0.92);
    placeRacer(state, 'Mira', baseZ + 4600, 0.64, 0.94);
    placeRacer(state, 'Kaito', baseZ + 6400, -0.16, 0.93);
    placeRacer(state, 'Suki', baseZ - 1700, -0.55, 0.88);
    placeRacer(state, 'Rocco', baseZ - 3200, 0.25, 0.9);
    placeRacer(state, 'Noor', baseZ - 4800, 0.4, 0.84);
    placeRacer(state, 'Barnaby', baseZ - 6500, -0.2, 0.86);
    simulate(state, 8, drive);
    // The pickup moment: pepper in the slot, boost flames lit, banner up,
    // a Seeker Spark already hunting the kart ahead, slipstream charging.
    state.player.item = 'pepper';
    state.player.itemCount = 1;
    state.player.rouletteT = 0;
    state.player.boostT = 1.4;
    state.player.slipCharge = 0.68;
    const pippa = state.racers.find((r) => r.name === 'Pippa');
    pippa.boostT = 0.8;
    state.seekers.push({
      z: state.player.z + 1700, x: -0.58, target: pippa,
      owner: state.player, travelled: 900,
    });
    showBanner(state, 'Got Turbo Pepper!', 'Press SPACE to use', 3);
    state.banner.t = 0.4;
    computeRankings(state);
    return;
  }

  if (kind === 'finish') {
    // Frostpine Pass finale: aurora sky, snow verges, confetti and
    // fireworks over the gantry — the third circuit on show.
    state = createRace(TRACK_DEFS[1], seed);
    state.trackIndex = 1;
    state.phase = 'finished';
    state.time = 98.42;
    const lineZ = state.laps * state.track.length;
    placeRacer(state, 'You', lineZ - 4400, -0.08, 1.0);
    placeRacer(state, 'Mira', lineZ - 5250, 0.62, 0.95);
    placeRacer(state, 'Kaito', lineZ - 6100, -0.6, 0.94);
    placeRacer(state, 'Pippa', lineZ - 8200, 0.2, 0.91);
    placeRacer(state, 'Rocco', lineZ - 10400, -0.4, 0.9);
    placeRacer(state, 'Suki', lineZ - 12800, 0.5, 0.88);
    placeRacer(state, 'Barnaby', lineZ - 15400, -0.25, 0.86);
    placeRacer(state, 'Noor', lineZ - 18100, 0.1, 0.84);
    state.player.finished = true;
    state.player.finishTime = state.time;
    state.player.lapTimes = [33.41, 32.87, 32.14];
    state.player.boostT = 1.2;
    state.player.sector = 2;
    state.player.item = null;
    const rng = mulberry32(seed * 31 + 5);
    const cols = ['#ffc94d', '#ef476f', '#2ec4b6', '#ff8a3d', '#fff6e5', '#7b5cff'];
    for (let i = 0; i < 210; i++) {
      state.confetti.push({
        x: rng() * VIEW_W, y: rng() * 430,
        vx: 0, vy: 160, rot: rng() * 6.28, vr: 0,
        w: 6 + rng() * 8, color: cols[i % cols.length],
      });
    }
    showBanner(state, 'FINISH — 1st place!', `Your time ${Math.floor(state.time / 60)}:${(state.time % 60).toFixed(3).padStart(6, '0')}`, 4);
    state.banner.t = 0.5;
    computeRankings(state);
    return;
  }

  // Unknown shot name: fall back to the title screen.
  frozenShot = false;
  screen = 'title';
}

// ------------------------------------------------------------------ loop
const STEP = 1 / 60;
let accumulator = 0;
let lastTimestamp = performance.now();

function stepSimulation(dt) {
  if (frozenShot) return;
  elapsed += dt;
  if (screen === 'title' || screen === 'select' || screen === 'howto') {
    updateDemo(dt);
    const seg = segmentAt(demoState.track, demoState.player.z);
    parallax += seg.curve * clamp(demoState.player.speed / MAX_SPEED, 0, 1.3) * dt * 42;
    return;
  }
  if (screen !== 'race' || !state) return;
  const input = readInput(false);
  itemQueued = false;
  resetQueued = false;
  updateRace(state, dt, input);
  drainEvents(state);
  const seg = segmentAt(state.track, state.player.z);
  parallax += seg.curve * clamp(state.player.speed / MAX_SPEED, 0, 1.3) * dt * 42;
  sound.updateEngine(
    clamp(state.player.speed / MAX_SPEED, 0, 1.4),
    state.phase === 'race' || state.phase === 'finished',
    state.player.drift.active,
  );
  if (state.phase === 'finished' && state.finishCelebrationT > 3.6) {
    enterResults();
  }
}

function render() {
  buttons = [];
  const register = (btn) => buttons.push(btn);
  const inMenu = screen === 'title' || screen === 'select' || screen === 'howto';
  const sceneState = inMenu ? demoState : state;
  const renderTime = frozenShot ? 12.34 : elapsed;
  if (sceneState) renderScene(ctx, sceneState, renderTime, parallax);

  if (screen === 'title') {
    drawTitle(ctx, elapsed, mouse, register, sound.muted, bestSummary());
  } else if (screen === 'select') {
    drawTrackSelect(ctx, elapsed, mouse, register, mode, loadBestTimes());
  } else if (screen === 'howto') {
    drawHowTo(ctx, elapsed, mouse, register);
  } else if (state) {
    drawHUD(ctx, state, renderTime, sound.muted);
    if (state.phase === 'countdown') drawCountdown(ctx, state, renderTime);
    drawConfetti(ctx, state);
    if (screen === 'pause') drawPause(ctx, mouse, register, sound.muted);
    if (screen === 'results') {
      const isFinal = mode === 'championship' && championship && championship.raceIndex >= 2;
      drawResults(ctx, state, mouse, register, {
        mode,
        isFinal,
        championship: championship ? {
          points: championship.points,
          nextName: championship.raceIndex < 2
            ? TRACK_DEFS[championship.order[championship.raceIndex + 1]].name
            : '',
        } : null,
      });
    }
  }
}

function frame(now) {
  const frameDt = Math.min(0.1, (now - lastTimestamp) / 1000);
  lastTimestamp = now;
  accumulator += frameDt;
  while (accumulator >= STEP) {
    stepSimulation(STEP);
    accumulator -= STEP;
  }
  render();
  publishDebugState();
  requestAnimationFrame(frame);
}

// Debug / test surface: lets headless checks verify boot and race state.
function publishDebugState() {
  const active = (screen === 'title' || screen === 'select' || screen === 'howto')
    ? demoState : state;
  window.__lantern = {
    ready: true,
    screen,
    mode,
    phase: active ? active.phase : null,
    track: active ? active.def.id : null,
    place: active ? active.player.place : null,
    lap: active ? currentLap(active, active.player) : null,
    laps: active ? active.laps : null,
    speedKmh: active ? speedKmh(active.player) : null,
    item: active ? active.player.item : null,
    driftLevel: active ? active.player.drift.level : null,
    slipCharge: active ? Number(active.player.slipCharge.toFixed(3)) : null,
    sector: active ? active.player.sector : null,
    playerZ: active ? Math.round(active.player.z) : null,
    playerX: active ? Number(active.player.x.toFixed(3)) : null,
    countdownT: active ? Number(active.countdownT.toFixed(2)) : null,
    racers: active ? active.racers.map((r) => ({ name: r.name, place: r.place, z: Math.round(r.z) })) : [],
    errors: [...errors],
    startRace: (i) => { mode = 'single'; startRace(i || 0, seed); },
    pressItem: () => { itemQueued = true; },
  };
}

if (shotMode) stageShot(shotMode);
publishDebugState();
requestAnimationFrame(frame);
