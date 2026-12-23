// hud.js — heads-up display and all menu screens: position/lap panels,
// item slot, speedometer, minimap, standings tower, title, track select,
// how-to-play, pause and results. Buttons are registered with main.js.

import { INK, FONT, ITEM_DEFS, clamp, ordinal, formatRaceTime } from './palette.js';
import { currentLap, speedKmh, computeRankings, projectedFinishTime, MAX_SPEED } from './race.js';
import { drawItemIcon, drawKart, roundRect } from './sprites.js';
import { TRACK_DEFS } from './tracks.js';

export function panel(ctx, x, y, w, h, alpha = 0.82) {
  ctx.save();
  ctx.fillStyle = `rgba(24,17,58,${alpha})`;
  roundRect(ctx, x, y, w, h, 16);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,201,77,0.55)';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.restore();
}

export function drawButton(ctx, btn, mouse) {
  const hover = mouse && mouse.x >= btn.x && mouse.x <= btn.x + btn.w
    && mouse.y >= btn.y && mouse.y <= btn.y + btn.h;
  ctx.save();
  const grad = ctx.createLinearGradient(0, btn.y, 0, btn.y + btn.h);
  if (btn.accent) {
    grad.addColorStop(0, hover ? '#ffb26b' : INK.ember);
    grad.addColorStop(1, hover ? INK.ember : '#e56b2d');
  } else {
    grad.addColorStop(0, hover ? 'rgba(74,58,140,0.95)' : 'rgba(43,32,96,0.92)');
    grad.addColorStop(1, hover ? 'rgba(56,42,112,0.95)' : 'rgba(32,23,76,0.92)');
  }
  ctx.fillStyle = grad;
  roundRect(ctx, btn.x, btn.y, btn.w, btn.h, 14);
  ctx.fill();
  ctx.strokeStyle = hover ? INK.cream : 'rgba(255,201,77,0.7)';
  ctx.lineWidth = hover ? 3 : 2;
  ctx.stroke();
  ctx.fillStyle = btn.accent ? '#2a1408' : INK.cream;
  ctx.font = FONT.heavy(btn.fontSize || 24);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(btn.label, btn.x + btn.w / 2, btn.y + btn.h / 2 - (btn.sub ? 12 : 0));
  if (btn.sub) {
    ctx.font = FONT.body(15);
    ctx.fillStyle = btn.accent ? 'rgba(42,20,8,0.8)' : INK.creamDim;
    ctx.fillText(btn.sub, btn.x + btn.w / 2, btn.y + btn.h / 2 + 17);
  }
  ctx.restore();
  return hover;
}

function text(ctx, str, x, y, font, fill, align = 'left') {
  ctx.font = font;
  ctx.fillStyle = fill;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillText(str, x, y);
}

// ------------------------------------------------------------- minimap
const minimapCache = new Map();
function minimapShape(track) {
  if (minimapCache.has(track.def.id)) return minimapCache.get(track.def.id);
  // Stylised circuit outline: a closed loop whose radius breathes with
  // the track's bend rhythm (phase differs per circuit).
  const phase = track.def.id.length * 0.9;
  const points = [];
  const steps = 72;
  for (let i = 0; i < steps; i++) {
    const theta = (i / steps) * Math.PI * 2 - Math.PI / 2;
    const r = 1 + 0.2 * Math.sin(3 * theta + phase) + 0.11 * Math.sin(5 * theta + phase * 2);
    points.push({ x: 0.5 + Math.cos(theta) * r * 0.42, y: 0.5 + Math.sin(theta) * r * 0.42 });
  }
  minimapCache.set(track.def.id, points);
  return points;
}

function drawMinimap(ctx, state, x, y, w, h) {
  panel(ctx, x, y, w, h, 0.72);
  text(ctx, state.def.name.toUpperCase(), x + w / 2, y + 17, FONT.bold(13), INK.amber, 'center');
  const shape = minimapShape(state.track);
  const pad = 16, top = 30;
  const mapW = w - pad * 2, mapH = h - top - 12;
  const toScreen = (p) => [x + pad + p.x * mapW, y + top + p.y * mapH];
  ctx.save();
  ctx.strokeStyle = 'rgba(255,246,229,0.85)';
  ctx.lineWidth = 5;
  ctx.lineJoin = 'round';
  ctx.beginPath();
  shape.forEach((p, i) => {
    const [sx, sy] = toScreen(p);
    if (i === 0) ctx.moveTo(sx, sy); else ctx.lineTo(sx, sy);
  });
  ctx.closePath();
  ctx.stroke();
  ctx.strokeStyle = 'rgba(27,20,64,0.9)';
  ctx.lineWidth = 2;
  ctx.stroke();
  // Start tick
  const [stx, sty] = toScreen(shape[0]);
  ctx.fillStyle = INK.amber;
  ctx.fillRect(stx - 2, sty - 7, 4, 14);
  for (const racer of state.racers) {
    const frac = ((racer.z % state.track.length) + state.track.length) % state.track.length
      / state.track.length;
    const idx = Math.floor(frac * (shape.length - 1));
    const [sx, sy] = toScreen(shape[idx]);
    ctx.beginPath();
    ctx.arc(sx, sy, racer.isPlayer ? 7 : 5, 0, Math.PI * 2);
    ctx.fillStyle = racer.body;
    ctx.fill();
    ctx.strokeStyle = racer.isPlayer ? '#ffffff' : 'rgba(18,13,46,0.8)';
    ctx.lineWidth = racer.isPlayer ? 3 : 1.5;
    ctx.stroke();
  }
  ctx.restore();
}

// ----------------------------------------------------------------- HUD
export function drawHUD(ctx, state, time, muted) {
  const player = state.player;
  const rankings = computeRankings(state);

  // Position + lap (top-left)
  panel(ctx, 22, 22, 216, 118);
  text(ctx, 'POSITION', 42, 44, FONT.bold(14), INK.amber);
  text(ctx, ordinal(player.place), 40, 88, FONT.heavy(52), INK.cream);
  text(ctx, '/ 8', 138, 96, FONT.bold(24), INK.creamDim);
  text(ctx, `LAP ${currentLap(state, player)} / ${state.laps}`, 42, 126, FONT.heavy(21), INK.teal);
  // Sector indicator: three splits per lap, current sector lit.
  for (let s = 0; s < 3; s++) {
    const sx = 158 + s * 26;
    ctx.beginPath();
    ctx.arc(sx, 126, 10, 0, Math.PI * 2);
    ctx.fillStyle = s === player.sector ? INK.amber : 'rgba(255,246,229,0.16)';
    ctx.fill();
    text(ctx, String(s + 1), sx, 127, FONT.heavy(12),
      s === player.sector ? INK.indigoDeep : INK.creamDim, 'center');
  }

  // Standings tower (left)
  panel(ctx, 22, 152, 168, 206, 0.68);
  rankings.forEach((racer, i) => {
    const y = 176 + i * 23;
    if (racer.isPlayer) {
      ctx.fillStyle = 'rgba(255,138,61,0.32)';
      roundRect(ctx, 30, y - 11, 152, 22, 8);
      ctx.fill();
    }
    text(ctx, `${i + 1}`, 44, y, FONT.heavy(15), racer.isPlayer ? INK.amber : INK.creamDim, 'center');
    ctx.beginPath();
    ctx.arc(66, y, 6, 0, Math.PI * 2);
    ctx.fillStyle = racer.body;
    ctx.fill();
    text(ctx, racer.name, 80, y, FONT.bold(15), racer.isPlayer ? INK.cream : INK.creamDim);
    if (racer.finished) {
      text(ctx, 'FIN', 180, y, FONT.bold(11), INK.teal, 'right');
    } else if (i > 0 && state.phase === 'race') {
      // Live gap to the leader, in seconds at race pace.
      const gap = (rankings[0].z - racer.z) / (MAX_SPEED * 0.92);
      if (gap > 0.05 && gap < 99) {
        text(ctx, `+${gap.toFixed(1)}`, 180, y, FONT.bold(12), 'rgba(232,220,196,0.75)', 'right');
      }
    }
  });

  // Race clock + best lap (top-right)
  panel(ctx, 1018, 22, 240, 96);
  text(ctx, 'TIME', 1038, 42, FONT.bold(13), INK.amber);
  text(ctx, formatRaceTime(state.time), 1038, 70, FONT.heavy(30), INK.cream);
  const best = player.lapTimes.length ? Math.min(...player.lapTimes) : null;
  text(ctx, `BEST LAP  ${best ? formatRaceTime(best) : '--:--.---'}`, 1038, 100, FONT.bold(15), INK.teal);
  if (muted) text(ctx, 'MUTED (M)', 1240, 42, FONT.bold(12), INK.coral, 'right');

  drawMinimap(ctx, state, 1068, 130, 190, 148);

  // Item slot (bottom-left)
  panel(ctx, 22, 640, 276, 138);
  text(ctx, 'ITEM', 42, 662, FONT.bold(14), INK.amber);
  const slotX = 92, slotY = 716;
  ctx.save();
  ctx.strokeStyle = player.rouletteT > 0 ? INK.amber : 'rgba(255,246,229,0.4)';
  ctx.lineWidth = 3;
  if (!player.item && player.rouletteT <= 0) ctx.setLineDash([7, 7]);
  roundRect(ctx, slotX - 44, slotY - 44, 88, 88, 16);
  ctx.stroke();
  ctx.restore();
  if (player.rouletteT > 0 && player.rouletteShowing) {
    drawItemIcon(ctx, player.rouletteShowing, slotX, slotY, 78, time);
    text(ctx, '...', 152, 700, FONT.heavy(26), INK.amber);
  } else if (player.item) {
    drawItemIcon(ctx, player.item, slotX, slotY, 82, time);
    text(ctx, ITEM_DEFS[player.item].name, 150, 692, FONT.heavy(18), INK.cream);
    if (player.item === 'triple') {
      text(ctx, `${player.itemCount} left`, 150, 716, FONT.bold(15), INK.amber);
    }
    text(ctx, 'SPACE / CLICK', 150, 742, FONT.bold(14), INK.teal);
  } else if (player.shield) {
    drawItemIcon(ctx, 'shield', slotX, slotY, 76, time);
    text(ctx, 'Shield up!', 150, 700, FONT.heavy(19), INK.cream);
    text(ctx, 'Blocks one hit', 150, 726, FONT.bold(14), INK.creamDim);
  } else {
    text(ctx, '?', slotX, slotY, FONT.heavy(40), 'rgba(255,246,229,0.45)', 'center');
    text(ctx, 'Grab a glowing', 150, 700, FONT.bold(15), INK.creamDim);
    text(ctx, 'item crate!', 150, 722, FONT.bold(15), INK.creamDim);
  }

  // Speedometer (bottom-right)
  panel(ctx, 1026, 640, 232, 138);
  const cx = 1142, cy = 748, r = 74;
  ctx.save();
  ctx.lineWidth = 11;
  ctx.lineCap = 'round';
  ctx.strokeStyle = 'rgba(255,246,229,0.18)';
  ctx.beginPath();
  ctx.arc(cx, cy, r, Math.PI * 0.95, Math.PI * 2.05);
  ctx.stroke();
  const ratio = clamp(Math.abs(player.speed) / (12000 * 1.38), 0, 1);
  ctx.strokeStyle = player.boostT > 0 ? INK.coral : INK.amber;
  ctx.beginPath();
  ctx.arc(cx, cy, r, Math.PI * 0.95, Math.PI * (0.95 + 1.1 * ratio));
  ctx.stroke();
  ctx.restore();
  text(ctx, String(speedKmh(player)), cx, cy - 26, FONT.heavy(46), INK.cream, 'center');
  text(ctx, 'km/h', cx, cy + 4, FONT.bold(15), INK.creamDim, 'center');
  if (player.drift.active) {
    const label = player.drift.level >= 3 ? 'DRIFT ULTRA!'
      : player.drift.level >= 2 ? 'DRIFT MAX!'
        : player.drift.level >= 1 ? 'DRIFT READY' : 'DRIFTING';
    const col = player.drift.level >= 3 ? '#c9a7ff'
      : player.drift.level >= 2 ? INK.ember
        : player.drift.level >= 1 ? '#4cc9f0' : INK.creamDim;
    text(ctx, label, cx, 662, FONT.heavy(17), col, 'center');
  } else if (player.slipT > 0) {
    text(ctx, 'SLIPSTREAM!', cx, 662, FONT.heavy(17), INK.teal, 'center');
  } else if (player.boostT > 0) {
    text(ctx, 'BOOST!', cx, 662, FONT.heavy(17), INK.coral, 'center');
  }

  // Slipstream charge meter: appears while tucked into a rival's tow.
  if (player.slipCharge > 0.02 || player.slipT > 0) {
    panel(ctx, 1026, 594, 232, 38, 0.78);
    text(ctx, 'SLIPSTREAM', 1044, 613, FONT.heavy(13), INK.teal);
    const bx = 1148, bw = 94;
    ctx.fillStyle = 'rgba(255,246,229,0.18)';
    roundRect(ctx, bx, 606, bw, 13, 6); ctx.fill();
    const fill = player.slipT > 0 ? 1 : player.slipCharge;
    ctx.fillStyle = player.slipT > 0 ? INK.amber : INK.teal;
    if (fill > 0.02) {
      roundRect(ctx, bx, 606, Math.max(13, bw * fill), 13, 6); ctx.fill();
    }
  }

  // Early-race control reminder
  if (state.phase === 'race' && state.time < 9) {
    panel(ctx, 390, 744, 500, 40, 0.66);
    text(ctx, 'W / ↑ drive   A D steer   SHIFT drift   SPACE item',
      640, 765, FONT.bold(17), INK.cream, 'center');
  }

  if (state.banner) drawBanner(ctx, state.banner);

  // Sector split flash: delta vs personal best sector, green when up.
  if (state.splitFlash) {
    const flash = state.splitFlash;
    const alpha = clamp(Math.min(flash.t / 0.15, (flash.ttl - flash.t) / 0.4), 0, 1);
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.font = FONT.heavy(24);
    const w = ctx.measureText(flash.text).width + 56;
    panel(ctx, 640 - w / 2, 238, w, 44, 0.85);
    text(ctx, flash.text, 640, 261, FONT.heavy(24),
      flash.good ? '#5eeaa0' : INK.coral, 'center');
    ctx.restore();
  }
}

export function drawBanner(ctx, banner) {
  const fadeIn = clamp(banner.t / 0.18, 0, 1);
  const fadeOut = clamp((banner.ttl - banner.t) / 0.35, 0, 1);
  const alpha = Math.min(fadeIn, fadeOut);
  const scale = 0.85 + 0.15 * fadeIn;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(640, 168);
  ctx.scale(scale, scale);
  ctx.font = FONT.heavy(54);
  const w = Math.max(ctx.measureText(banner.text).width + 90, 340);
  panel(ctx, -w / 2, -46, w, banner.sub ? 104 : 88, 0.85);
  text(ctx, banner.text, 0, banner.sub ? -12 : 0, FONT.heavy(50), INK.amber, 'center');
  if (banner.sub) text(ctx, banner.sub, 0, 30, FONT.bold(20), INK.cream, 'center');
  ctx.restore();
}

export function drawCountdown(ctx, state, time) {
  const t = state.countdownT;
  const stage = Math.ceil(t - 0.6);
  ctx.save();
  panel(ctx, 440, 88, 400, 100, 0.78);
  text(ctx, state.def.name.toUpperCase(), 640, 116, FONT.heavy(30), INK.cream, 'center');
  text(ctx, `${state.laps} laps · 8 racers · finish 1st!`, 640, 146, FONT.bold(17), INK.amber, 'center');
  text(ctx, 'Hold W to rev…', 640, 170, FONT.bold(15), INK.creamDim, 'center');
  if (stage >= 1 && stage <= 3) {
    const frac = (t - 0.6) - (stage - 1);
    const scale = 1 + (1 - frac) * 0.25;
    ctx.translate(640, 296);
    ctx.scale(scale, scale);
    ctx.beginPath();
    ctx.arc(0, 0, 72, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(24,17,58,0.82)';
    ctx.fill();
    ctx.strokeStyle = INK.amber;
    ctx.lineWidth = 6;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, 0, 72, -Math.PI / 2, -Math.PI / 2 + frac * Math.PI * 2);
    ctx.strokeStyle = INK.coral;
    ctx.lineWidth = 8;
    ctx.stroke();
    text(ctx, String(stage), 0, 5, FONT.heavy(82), INK.cream, 'center');
    ctx.restore();
    ctx.save();
  }
  ctx.restore();
}

export function drawConfetti(ctx, state) {
  ctx.save();
  for (const piece of state.confetti) {
    ctx.save();
    ctx.translate(piece.x, piece.y);
    ctx.rotate(piece.rot);
    ctx.fillStyle = piece.color;
    ctx.fillRect(-piece.w / 2, -piece.w / 4, piece.w, piece.w / 2);
    ctx.restore();
  }
  ctx.restore();
}

// ---------------------------------------------------------------- menus
function menuShade(ctx, topAlpha = 0.55) {
  const grad = ctx.createLinearGradient(0, 0, 0, 800);
  grad.addColorStop(0, `rgba(18,13,46,${topAlpha})`);
  grad.addColorStop(0.45, 'rgba(18,13,46,0.18)');
  grad.addColorStop(1, 'rgba(18,13,46,0.78)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 1280, 800);
}

function lanternRow(ctx, y, time) {
  const cols = [INK.amber, INK.coral, INK.teal, INK.ember, '#7b5cff'];
  ctx.save();
  ctx.strokeStyle = 'rgba(18,12,44,0.9)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(-20, y - 26);
  ctx.quadraticCurveTo(640, y + 44, 1300, y - 26);
  ctx.stroke();
  for (let i = 0; i < 13; i++) {
    const t = (i + 0.5) / 13;
    const x = -20 + 1320 * t;
    const py = (1 - t) * (1 - t) * (y - 26) + 2 * (1 - t) * t * (y + 44) + t * t * (y - 26);
    const c = cols[i % cols.length];
    const sway = Math.sin(time * 1.6 + i) * 3;
    const glow = ctx.createRadialGradient(x + sway, py + 22, 2, x + sway, py + 22, 44);
    glow.addColorStop(0, c + 'b3');
    glow.addColorStop(1, c + '00');
    ctx.fillStyle = glow;
    ctx.beginPath(); ctx.arc(x + sway, py + 22, 44, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath();
    ctx.ellipse(x + sway, py + 22, 15, 19, 0, 0, Math.PI * 2);
    ctx.fillStyle = c;
    ctx.fill();
    ctx.fillStyle = 'rgba(58,36,16,0.9)';
    ctx.fillRect(x + sway - 6, py + 1, 12, 5);
    ctx.fillRect(x + sway - 6, py + 38, 12, 5);
  }
  ctx.restore();
}

export function drawTitle(ctx, time, mouse, register, muted, bestSummary) {
  menuShade(ctx, 0.62);
  lanternRow(ctx, 58, time);
  ctx.save();
  ctx.textAlign = 'center';
  ctx.shadowColor = 'rgba(255,138,61,0.75)';
  ctx.shadowBlur = 34;
  text(ctx, 'LANTERN LOOP', 640, 168, FONT.heavy(92), INK.cream, 'center');
  ctx.shadowBlur = 0;
  text(ctx, 'G R A N D   P R I X', 640, 238, FONT.heavy(52), INK.amber, 'center');
  text(ctx, 'A dusk-festival kart racer — 8 racers, 3 circuits, zero mercy',
    640, 288, FONT.bold(21), INK.creamDim, 'center');
  ctx.restore();

  const buttons = [
    { id: 'championship', label: '🏮  Championship', sub: 'All 3 circuits · points decide the crown', accent: true },
    { id: 'single', label: 'Single Race', sub: 'Pick a circuit and go' },
    { id: 'howto', label: 'How to Play', sub: 'Controls, drift and items' },
    { id: 'sound', label: muted ? 'Sound: OFF' : 'Sound: ON', sub: 'Press M anytime' },
  ];
  buttons.forEach((b, i) => {
    const btn = { ...b, x: 440, y: 330 + i * 92, w: 400, h: 78 };
    register(btn);
    drawButton(ctx, btn, mouse);
  });
  if (bestSummary) {
    text(ctx, bestSummary, 640, 716, FONT.bold(16), INK.teal, 'center');
  }
  text(ctx, 'WASD / arrows drive · SHIFT drift · SPACE item · P pause',
    640, 752, FONT.bold(17), 'rgba(255,246,229,0.85)', 'center');
}

export function drawTrackSelect(ctx, time, mouse, register, mode, bestTimes) {
  menuShade(ctx, 0.72);
  lanternRow(ctx, 52, time);
  text(ctx, mode === 'championship' ? 'CHAMPIONSHIP — RACE 1 OF 3' : 'CHOOSE YOUR CIRCUIT',
    640, 128, FONT.heavy(42), INK.cream, 'center');
  text(ctx, mode === 'championship'
    ? 'You will race every circuit in order. Pick where the festival starts:'
    : 'Three festival circuits, three moods. Click a card to race.',
  640, 168, FONT.bold(19), INK.creamDim, 'center');

  TRACK_DEFS.forEach((def, i) => {
    const x = 70 + i * 395, y = 212, w = 365, h = 420;
    const btn = { id: `track:${i}`, x, y, w, h, label: '' };
    register(btn);
    const hover = mouse && mouse.x >= x && mouse.x <= x + w && mouse.y >= y && mouse.y <= y + h;
    ctx.save();
    const theme = def.theme;
    const grad = ctx.createLinearGradient(0, y, 0, y + h);
    grad.addColorStop(0, theme.skyTop);
    grad.addColorStop(0.55, theme.skyMid);
    grad.addColorStop(0.8, theme.skyLow);
    grad.addColorStop(1, theme.groundB);
    ctx.fillStyle = grad;
    roundRect(ctx, x, y, w, h, 20);
    ctx.fill();
    ctx.strokeStyle = hover ? INK.cream : 'rgba(255,201,77,0.65)';
    ctx.lineWidth = hover ? 4 : 2;
    ctx.stroke();
    ctx.beginPath();
    roundRect(ctx, x, y, w, h, 20);
    ctx.clip();
    // Mini road sweeping through the card.
    ctx.fillStyle = theme.roadA;
    ctx.beginPath();
    ctx.moveTo(x + w * 0.32, y + h);
    ctx.quadraticCurveTo(x + w * 0.42, y + h * 0.62, x + w * 0.52, y + h * 0.46);
    ctx.lineTo(x + w * 0.62, y + h * 0.46);
    ctx.quadraticCurveTo(x + w * 0.66, y + h * 0.62, x + w * 0.78, y + h);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,246,229,0.8)';
    ctx.lineWidth = 3;
    ctx.setLineDash([12, 12]);
    ctx.beginPath();
    ctx.moveTo(x + w * 0.55, y + h);
    ctx.quadraticCurveTo(x + w * 0.54, y + h * 0.62, x + w * 0.57, y + h * 0.47);
    ctx.stroke();
    ctx.setLineDash([]);
    // Sun disc + a hero kart.
    ctx.fillStyle = theme.sun;
    ctx.beginPath();
    ctx.arc(x + w * 0.76, y + 92, 34, 0, Math.PI * 2);
    ctx.fill();
    drawKart(ctx, x + w * 0.55, y + h - 46, 150,
      { body: INK.ember, trim: INK.amber, helmet: INK.coral, suit: INK.indigoDeep, number: 7 },
      { time, boost: hover });
    ctx.restore();

    panel(ctx, x + 16, y + h - 118, w - 32, 102, 0.85);
    text(ctx, def.name, x + w / 2, y + h - 88, FONT.heavy(30), INK.cream, 'center');
    // Wrap tagline manually into two lines.
    const words = def.tagline.split(' ');
    let line1 = '', line2 = '';
    for (const word of words) {
      if ((line1 + ' ' + word).trim().length <= 34 && !line2) line1 = (line1 + ' ' + word).trim();
      else line2 = (line2 + ' ' + word).trim();
    }
    text(ctx, line1, x + w / 2, y + h - 56, FONT.body(16), INK.creamDim, 'center');
    if (line2) text(ctx, line2, x + w / 2, y + h - 34, FONT.body(16), INK.creamDim, 'center');
    const best = bestTimes[def.id];
    text(ctx, `${def.laps} laps${best ? ` · best ${formatRaceTime(best)}` : ''}`,
      x + w / 2, y + 34, FONT.bold(16), INK.amber, 'center');
  });

  const back = { id: 'back', x: 540, y: 668, w: 200, h: 58, label: '← Back', fontSize: 21 };
  register(back);
  drawButton(ctx, back, mouse);
}

export function drawHowTo(ctx, time, mouse, register) {
  menuShade(ctx, 0.8);
  lanternRow(ctx, 52, time);
  panel(ctx, 240, 110, 800, 560, 0.92);
  text(ctx, 'HOW TO PLAY', 640, 158, FONT.heavy(40), INK.cream, 'center');
  const rows = [
    ['W / ↑', 'Accelerate'],
    ['S / ↓', 'Brake & reverse'],
    ['A D / ← →', 'Steer (or hold mouse to steer)'],
    ['SHIFT + steer', 'Drift — blue, orange, violet sparks; release for a mini-turbo'],
    ['SPACE / click', 'Use item'],
    ['Tail a rival', 'Slipstream charge builds, then fires a tow boost'],
    ['R', 'Reset to the track if stuck'],
    ['P / M', 'Pause / mute'],
  ];
  rows.forEach(([key, desc], i) => {
    const y = 206 + i * 37;
    panel(ctx, 290, y - 16, 190, 32, 0.7);
    text(ctx, key, 385, y, FONT.heavy(17), INK.amber, 'center');
    text(ctx, desc, 508, y, FONT.body(19), INK.cream);
  });
  text(ctx, 'ITEMS — drive through glowing crates', 640, 512, FONT.heavy(21), INK.amber, 'center');
  const ids = ['pepper', 'triple', 'shield', 'slick', 'seeker'];
  ids.forEach((id, i) => {
    const x = 352 + i * 144;
    drawItemIcon(ctx, id, x, 566, 64, time);
    text(ctx, ITEM_DEFS[id].name, x, 616, FONT.bold(14), INK.cream, 'center');
  });
  const back = { id: 'back', x: 540, y: 694, w: 200, h: 58, label: '← Back', fontSize: 21, accent: true };
  register(back);
  drawButton(ctx, back, mouse);
}

export function drawPause(ctx, mouse, register, muted) {
  ctx.fillStyle = 'rgba(14,10,38,0.66)';
  ctx.fillRect(0, 0, 1280, 800);
  panel(ctx, 440, 190, 400, 420, 0.94);
  text(ctx, 'PAUSED', 640, 248, FONT.heavy(46), INK.cream, 'center');
  const buttons = [
    { id: 'resume', label: 'Resume', accent: true },
    { id: 'restart', label: 'Restart Race' },
    { id: 'sound', label: muted ? 'Sound: OFF' : 'Sound: ON' },
    { id: 'quit', label: 'Quit to Menu' },
  ];
  buttons.forEach((b, i) => {
    const btn = { ...b, x: 500, y: 296 + i * 76, w: 280, h: 62, fontSize: 22 };
    register(btn);
    drawButton(ctx, btn, mouse);
  });
}

export function drawResults(ctx, state, mouse, register, opts) {
  const { mode, championship, isFinal } = opts;
  ctx.fillStyle = 'rgba(14,10,38,0.55)';
  ctx.fillRect(0, 0, 1280, 800);
  panel(ctx, 340, 78, 600, 560, 0.94);
  const player = state.player;
  const title = isFinal
    ? 'CHAMPIONSHIP RESULTS'
    : player.place === 1 ? '🏆 YOU WIN!' : `FINISHED ${ordinal(player.place).toUpperCase()}`;
  text(ctx, title, 640, 128, FONT.heavy(42), player.place === 1 || isFinal ? INK.amber : INK.cream, 'center');
  text(ctx, `${state.def.name} · ${state.laps} laps · your time ${formatRaceTime(player.finishTime)}`,
    640, 166, FONT.bold(18), INK.creamDim, 'center');

  const rankings = computeRankings(state);
  rankings.forEach((racer, i) => {
    const y = 214 + i * 46;
    if (racer.isPlayer) {
      ctx.fillStyle = 'rgba(255,138,61,0.3)';
      roundRect(ctx, 376, y - 20, 528, 40, 10);
      ctx.fill();
    }
    text(ctx, ordinal(i + 1), 424, y, FONT.heavy(22), i === 0 ? INK.amber : INK.creamDim, 'center');
    ctx.beginPath();
    ctx.arc(478, y, 11, 0, Math.PI * 2);
    ctx.fillStyle = racer.body;
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,246,229,0.6)';
    ctx.lineWidth = 2;
    ctx.stroke();
    text(ctx, racer.isPlayer ? 'You' : racer.name, 502, y, FONT.heavy(22),
      racer.isPlayer ? INK.cream : INK.creamDim);
    const t = projectedFinishTime(state, racer);
    text(ctx, formatRaceTime(t) + (racer.finished ? '' : ' *'), 742, y, FONT.bold(19), INK.creamDim, 'right');
    if (mode === 'championship' && championship) {
      const total = championship.points[racer.name] || 0;
      text(ctx, `${total} pts`, 884, y, FONT.heavy(20), INK.teal, 'right');
    }
  });
  if (rankings.some((r) => !r.finished)) {
    text(ctx, '* projected from race pace', 640, 592, FONT.body(14), INK.creamDim, 'center');
  }

  const buttons = [];
  if (mode === 'championship' && !isFinal) {
    buttons.push({ id: 'next', label: `Next: ${championship.nextName} →`, accent: true });
  }
  if (isFinal) buttons.push({ id: 'again', label: 'Race Championship Again', accent: true });
  else buttons.push({ id: 'again', label: 'Race Again' });
  buttons.push({ id: 'menu', label: 'Main Menu' });
  buttons.forEach((b, i) => {
    const w = buttons.length === 1 ? 340 : 272;
    const totalW = w * buttons.length + 20 * (buttons.length - 1);
    const btn = {
      ...b, x: 640 - totalW / 2 + i * (w + 20), y: 662, w, h: 64, fontSize: 21,
    };
    register(btn);
    drawButton(ctx, btn, mouse);
  });
}
