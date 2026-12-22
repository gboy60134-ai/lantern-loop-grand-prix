// render.js — pseudo-3D scene renderer: sunset sky, parallax mountains,
// segmented road with curves and hills, projected scenery, item crates,
// rival karts and the player's kart in the foreground.

import { INK, clamp, lerp, mulberry32 } from './palette.js';
import { SEGMENT_LENGTH, ROAD_WIDTH, segmentAt, wrapDistance } from './tracks.js';
import { drawKart, drawScenery, drawItemBox, drawOverheadString, drawStartGantry, roundRect } from './sprites.js';

export const VIEW_W = 1280;
export const VIEW_H = 800;
const CAMERA_HEIGHT = 1150;
const CAMERA_DEPTH = 0.84;
const DRAW_DISTANCE = 150;
export const CAMERA_BACK = CAMERA_HEIGHT * CAMERA_DEPTH;

// World-space widths for scenery kinds (kart is ~880).
const SPRITE_WORLD_WIDTH = {
  lanternPole: 780, bamboo: 920, tree: 880, pine: 860, palm: 920,
  grandstand: 1750, banner: 880, lighthouse: 1050, snowman: 640,
  rock: 950, marker: 300,
};

const starRng = mulberry32(4242);
const STARS = Array.from({ length: 130 }, () => ({
  x: starRng(), y: starRng() * 0.42, r: 0.6 + starRng() * 1.7, tw: starRng() * 6.28,
}));
const ridgeRng = mulberry32(777);
const RIDGE_FAR = Array.from({ length: 25 }, () => 0.35 + ridgeRng() * 0.65);
const RIDGE_NEAR = Array.from({ length: 19 }, () => 0.3 + ridgeRng() * 0.7);

function project(point, cameraX, cameraY, cameraZ, worldZ) {
  point.camera.x = -cameraX;
  point.camera.y = point.world.y - cameraY;
  point.camera.z = worldZ - cameraZ;
  point.screen.scale = CAMERA_DEPTH / Math.max(1, point.camera.z);
  point.screen.x = Math.round(VIEW_W / 2 + point.screen.scale * point.camera.x * VIEW_W / 2);
  point.screen.y = Math.round(VIEW_H / 2 - point.screen.scale * point.camera.y * VIEW_H / 2);
  point.screen.w = Math.round(point.screen.scale * ROAD_WIDTH * VIEW_W / 2);
}

function polygon(ctx, x1, y1, x2, y2, x3, y3, x4, y4, fill) {
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.lineTo(x3, y3); ctx.lineTo(x4, y4);
  ctx.closePath(); ctx.fill();
}

function drawSky(ctx, theme, trackId, parallax, time) {
  const horizon = VIEW_H * 0.54;
  const grad = ctx.createLinearGradient(0, 0, 0, horizon * 1.15);
  grad.addColorStop(0, theme.skyTop);
  grad.addColorStop(0.52, theme.skyMid);
  grad.addColorStop(0.85, theme.skyLow);
  grad.addColorStop(1, theme.skyGlow);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);

  // Stars fading toward the horizon glow.
  for (const star of STARS) {
    const sx = ((star.x * VIEW_W - parallax * 0.12) % VIEW_W + VIEW_W) % VIEW_W;
    const alpha = clamp(0.85 - star.y * 1.5, 0.08, 0.85) * (0.7 + 0.3 * Math.sin(time * 2 + star.tw));
    ctx.fillStyle = `rgba(255,246,229,${alpha.toFixed(3)})`;
    ctx.beginPath();
    ctx.arc(sx, star.y * VIEW_H, star.r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Sun / moon disc with halo, drifting slowly against the curves.
  const sunX = VIEW_W * 0.72 - (parallax * 0.35 % 240);
  const sunY = VIEW_H * theme.sunY;
  const halo = ctx.createRadialGradient(sunX, sunY, 10, sunX, sunY, 240);
  halo.addColorStop(0, theme.skyGlow + 'd9');
  halo.addColorStop(0.35, theme.skyLow + '66');
  halo.addColorStop(1, theme.skyLow + '00');
  ctx.fillStyle = halo;
  ctx.fillRect(sunX - 260, sunY - 260, 520, 520);
  ctx.fillStyle = theme.sun;
  ctx.beginPath();
  ctx.arc(sunX, sunY, trackId === 'frostpine-pass' ? 34 : 52, 0, Math.PI * 2);
  ctx.fill();
  if (trackId === 'frostpine-pass') {
    ctx.fillStyle = theme.skyMid;
    ctx.beginPath();
    ctx.arc(sunX + 18, sunY - 8, 30, 0, Math.PI * 2);
    ctx.fill();
    // Aurora ribbons.
    for (let band = 0; band < 3; band++) {
      ctx.beginPath();
      for (let x = 0; x <= VIEW_W; x += 32) {
        const y = 60 + band * 42 + Math.sin(x * 0.004 + time * 0.35 + band * 1.7) * 26;
        if (x === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.strokeStyle = band === 1 ? 'rgba(123,92,255,0.28)' : 'rgba(46,196,182,0.34)';
      ctx.lineWidth = 26 - band * 5;
      ctx.stroke();
    }
  }

  // Layered mountain ridges with parallax.
  const ridge = (peaks, baseY, amp, color, offset) => {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(0, horizon + 4);
    const step = VIEW_W / (peaks.length - 2);
    for (let i = 0; i < peaks.length; i++) {
      const x = i * step - (offset % step);
      const idx = ((i + Math.floor(offset / step)) % peaks.length + peaks.length) % peaks.length;
      ctx.lineTo(x, baseY - peaks[idx] * amp);
    }
    ctx.lineTo(VIEW_W, horizon + 4);
    ctx.closePath();
    ctx.fill();
  };
  ridge(RIDGE_FAR, horizon, 190, theme.mountainFar, parallax * 0.5);
  ridge(RIDGE_NEAR, horizon + 6, 120, theme.mountainNear, parallax * 1.1);

  // Distant sea glint for the coast circuit.
  if (trackId === 'coral-coast') {
    const sea = ctx.createLinearGradient(0, horizon - 26, 0, horizon + 30);
    sea.addColorStop(0, 'rgba(46,196,182,0.0)');
    sea.addColorStop(0.5, 'rgba(46,196,182,0.55)');
    sea.addColorStop(1, 'rgba(46,196,182,0.0)');
    ctx.fillStyle = sea;
    ctx.fillRect(0, horizon - 26, VIEW_W, 56);
  }
  return horizon;
}

function renderRoadSegment(ctx, theme, seg, isStartLine) {
  const p1 = seg.p1.screen, p2 = seg.p2.screen;
  const ground = seg.band ? theme.groundA : theme.groundB;
  ctx.fillStyle = ground;
  ctx.fillRect(0, p2.y, VIEW_W, p1.y - p2.y);

  const r1 = p1.w * 1.16, r2 = p2.w * 1.16;
  const curb = seg.band ? INK.curbRed : INK.curbCream;
  polygon(ctx, p1.x - r1, p1.y, p1.x + r1, p1.y, p2.x + r2, p2.y, p2.x - r2, p2.y, curb);
  polygon(ctx, p1.x - p1.w, p1.y, p1.x + p1.w, p1.y, p2.x + p2.w, p2.y, p2.x - p2.w, p2.y,
    seg.band ? theme.roadA : theme.roadB);

  if (isStartLine) {
    // Chequered start/finish stripe across the full road width.
    const cols = 12;
    for (let c = 0; c < cols; c++) {
      const t0 = c / cols, t1 = (c + 1) / cols;
      const bx1 = lerp(p1.x - p1.w, p1.x + p1.w, t0);
      const bx2 = lerp(p1.x - p1.w, p1.x + p1.w, t1);
      const tx1 = lerp(p2.x - p2.w, p2.x + p2.w, t0);
      const tx2 = lerp(p2.x - p2.w, p2.x + p2.w, t1);
      polygon(ctx, bx1, p1.y, bx2, p1.y, tx2, p2.y, tx1, p2.y,
        c % 2 ? '#17142b' : INK.cream);
    }
  } else if (seg.band) {
    // Dashed lane lines.
    for (const lane of [-1 / 3, 1 / 3]) {
      const lw1 = Math.max(1, p1.w * 0.022), lw2 = Math.max(1, p2.w * 0.022);
      polygon(ctx,
        p1.x + lane * p1.w - lw1, p1.y, p1.x + lane * p1.w + lw1, p1.y,
        p2.x + lane * p2.w + lw2, p2.y, p2.x + lane * p2.w - lw2, p2.y,
        'rgba(255,246,229,0.75)');
    }
  }

  if (seg.boostPad) {
    // Glowing chevron boost pad.
    for (let i = 0; i < 2; i++) {
      const t = 0.18 + i * 0.42;
      const cx = lerp(p1.x, p2.x, t), cy = lerp(p1.y, p2.y, t);
      const w = lerp(p1.w, p2.w, t) * 0.62;
      const h = Math.max(2, (p1.y - p2.y) * 0.3);
      ctx.fillStyle = i ? 'rgba(46,196,182,0.85)' : 'rgba(255,201,77,0.9)';
      ctx.beginPath();
      ctx.moveTo(cx - w, cy);
      ctx.lineTo(cx, cy - h);
      ctx.lineTo(cx + w, cy);
      ctx.lineTo(cx + w * 0.72, cy);
      ctx.lineTo(cx, cy - h * 0.55);
      ctx.lineTo(cx - w * 0.72, cy);
      ctx.closePath();
      ctx.fill();
    }
  }

  if (seg.fog > 0.01) {
    ctx.fillStyle = `${theme.fog}${seg.fog.toFixed(3)})`;
    ctx.fillRect(0, p2.y, VIEW_W, p1.y - p2.y);
  }
}

// Interpolate a projected position inside a segment for sprites/karts.
function segmentPoint(seg, percent, lateralX) {
  const scale = lerp(seg.p1.screen.scale, seg.p2.screen.scale, percent);
  return {
    scale,
    x: lerp(seg.p1.screen.x, seg.p2.screen.x, percent) + scale * lateralX * ROAD_WIDTH * VIEW_W / 2,
    y: lerp(seg.p1.screen.y, seg.p2.screen.y, percent),
    roadHalfW: lerp(seg.p1.screen.w, seg.p2.screen.w, percent),
  };
}

export function renderScene(ctx, state, time, parallax) {
  const { track, player } = state;
  const theme = state.def.theme;
  drawSky(ctx, theme, state.def.id, parallax, time);
  ctx.fillStyle = theme.groundB;
  ctx.fillRect(0, VIEW_H * 0.54, VIEW_W, VIEW_H * 0.46);

  const cameraZ = player.z - CAMERA_BACK;
  const camWrapped = wrapDistance(track, cameraZ);
  const baseSegment = segmentAt(track, cameraZ);
  const basePercent = (((cameraZ % SEGMENT_LENGTH) + SEGMENT_LENGTH) % SEGMENT_LENGTH) / SEGMENT_LENGTH;
  const playerSegment = segmentAt(track, player.z);
  const playerPercent = (((player.z % SEGMENT_LENGTH) + SEGMENT_LENGTH) % SEGMENT_LENGTH) / SEGMENT_LENGTH;
  const playerY = lerp(playerSegment.p1.world.y, playerSegment.p2.world.y, playerPercent);

  let maxy = VIEW_H;
  let x = 0;
  let dx = -(baseSegment.curve * basePercent);
  const drawn = [];
  for (let n = 0; n < DRAW_DISTANCE; n++) {
    const seg = track.segments[(baseSegment.index + n) % track.segments.length];
    const looped = seg.index < baseSegment.index;
    const zOffset = looped ? track.length : 0;
    seg.clip = maxy;
    seg.fog = clamp(Math.pow(n / DRAW_DISTANCE, 2.1) * 0.92, 0, 0.92);
    project(seg.p1, player.x * ROAD_WIDTH - x, CAMERA_HEIGHT + playerY, camWrapped, seg.p1.world.z + zOffset);
    project(seg.p2, player.x * ROAD_WIDTH - x - dx, CAMERA_HEIGHT + playerY, camWrapped, seg.p2.world.z + zOffset);
    x += dx;
    dx += seg.curve;
    if (seg.p1.camera.z <= CAMERA_DEPTH || seg.p2.screen.y >= seg.p1.screen.y || seg.p2.screen.y >= maxy) {
      continue;
    }
    renderRoadSegment(ctx, theme, seg, seg.index === 0);
    maxy = seg.p1.screen.y;
    drawn.push(seg);
  }

  // Group dynamic objects by segment so they paint back-to-front.
  const bySegment = new Map();
  const bucket = (z, entry) => {
    const idx = segmentAt(track, z).index;
    if (!bySegment.has(idx)) bySegment.set(idx, []);
    bySegment.get(idx).push(entry);
  };
  for (const racer of state.racers) {
    if (!racer.isPlayer) bucket(racer.z, { kind: 'kart', racer });
  }
  for (const slick of state.slicks) bucket(slick.z, { kind: 'slick', slick });
  for (const seeker of state.seekers) bucket(seeker.z, { kind: 'seeker', seeker });
  for (const particle of state.particles) bucket(particle.z, { kind: 'particle', particle });

  const percentIn = (z) => (((z % SEGMENT_LENGTH) + SEGMENT_LENGTH) % SEGMENT_LENGTH) / SEGMENT_LENGTH;

  for (let i = drawn.length - 1; i >= 0; i--) {
    const seg = drawn[i];
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, VIEW_W, seg.clip);
    ctx.clip();

    // Scenery, far side first.
    const sprites = [...seg.sprites].sort((a, b) => Math.abs(b.offset) - Math.abs(a.offset));
    for (const sprite of sprites) {
      const pt = segmentPoint(seg, 0, sprite.offset);
      const w = (SPRITE_WORLD_WIDTH[sprite.kind] || 1200) * sprite.scale * pt.scale * VIEW_W / 2;
      if (w > 3 && pt.x > -w && pt.x < VIEW_W + w) {
        drawScenery(ctx, sprite.kind, pt.x, pt.y, w, theme, sprite.hue, sprite.flip, time);
      }
    }

    // Slick pods on the asphalt.
    const entries = bySegment.get(seg.index) || [];
    for (const entry of entries) {
      if (entry.kind === 'slick') {
        const pt = segmentPoint(seg, percentIn(entry.slick.z), entry.slick.x);
        const w = 620 * pt.scale * VIEW_W / 2;
        ctx.fillStyle = 'rgba(24,17,58,0.88)';
        ctx.beginPath();
        ctx.ellipse(pt.x, pt.y, w * 0.5, Math.max(2, w * 0.13), 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = 'rgba(123,92,255,0.55)';
        ctx.beginPath();
        ctx.ellipse(pt.x - w * 0.12, pt.y - w * 0.03, w * 0.24, Math.max(1, w * 0.05), -0.1, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Item crates.
    if (seg.itemBoxes) {
      for (const box of seg.itemBoxes) {
        if (!box.active) continue;
        const pt = segmentPoint(seg, 0.5, box.offset);
        const w = 600 * pt.scale * VIEW_W / 2;
        if (w > 4) drawItemBox(ctx, pt.x, pt.y, w, time);
      }
    }

    // Particles, seekers, rival karts.
    for (const entry of entries) {
      if (entry.kind === 'particle') {
        const pt = segmentPoint(seg, percentIn(entry.particle.z), entry.particle.x);
        const s = Math.max(1.5, 90 * pt.scale * VIEW_W / 2);
        const colors = { sparkBlue: '#4cc9f0', sparkOrange: '#ff8a3d', dust: 'rgba(220,200,160,0.7)' };
        ctx.fillStyle = colors[entry.particle.kind] || '#ffc94d';
        ctx.beginPath();
        ctx.arc(pt.x, pt.y - entry.particle.y * pt.scale * VIEW_H / 2, s, 0, Math.PI * 2);
        ctx.fill();
      } else if (entry.kind === 'seeker') {
        const pt = segmentPoint(seg, percentIn(entry.seeker.z), entry.seeker.x);
        const r = Math.max(4, 340 * pt.scale * VIEW_W / 2);
        const glow = ctx.createRadialGradient(pt.x, pt.y - r, 1, pt.x, pt.y - r, r * 2.2);
        glow.addColorStop(0, 'rgba(255,240,190,0.95)');
        glow.addColorStop(0.45, 'rgba(255,170,60,0.6)');
        glow.addColorStop(1, 'rgba(255,120,40,0)');
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y - r, r * 2.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#ffd23d';
        ctx.beginPath();
        ctx.arc(pt.x, pt.y - r, r * 0.55, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    const karts = entries.filter((e) => e.kind === 'kart')
      .sort((a, b) => b.racer.z - a.racer.z);
    for (const entry of karts) {
      const racer = entry.racer;
      // Skip rivals behind the camera or a lap away in screen terms.
      const rel = racer.z - cameraZ;
      if (rel < SEGMENT_LENGTH * 0.6) continue;
      const pt = segmentPoint(seg, percentIn(racer.z), racer.x);
      const w = 900 * pt.scale * VIEW_W / 2;
      if (w < 5 || pt.x < -w || pt.x > VIEW_W + w) continue;
      const bounce = Math.abs(Math.sin(time * 17 + racer.aiPhase * 4)) * w * 0.012
        * clamp(racer.speed / 12000, 0, 1);
      drawKart(ctx, pt.x, pt.y - bounce, w, racer, {
        lean: racer.steerVis,
        spin: racer.spinT > 0 ? racer.spinAngle : 0,
        boost: racer.boostT > 0,
        shield: racer.shield,
        time,
      });
      if (w > 86) {
        // Name plate above the helmet.
        ctx.font = `700 ${clamp(w * 0.11, 11, 19)}px "Trebuchet MS", sans-serif`;
        const label = `${racer.place}. ${racer.name}`;
        const tw = ctx.measureText(label).width + 16;
        const ly = pt.y - w * 0.86;
        ctx.fillStyle = 'rgba(24,17,58,0.72)';
        roundRect(ctx, pt.x - tw / 2, ly - 13, tw, 24, 12);
        ctx.fill();
        ctx.fillStyle = INK.cream;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(label, pt.x, ly);
      }
    }

    // Overhead festival strings and the start gantry.
    if (seg.overhead && seg.p1.screen.w > 26) {
      const p1 = seg.p1.screen;
      const topY = p1.y - p1.w * 1.02;
      drawOverheadString(ctx, p1.x - p1.w * 1.32, topY, p1.x + p1.w * 1.32, topY,
        theme.overhead, time, seg.index);
    }
    if (seg.index === 0 && seg.p1.screen.w > 30) {
      const p1 = seg.p1.screen;
      drawStartGantry(ctx, p1.x, p1.w, p1.y, p1.y - p1.w * 1.12, 'LANTERN LOOP GRAND PRIX');
    }
    ctx.restore();
  }

  // Player kart, large in the foreground.
  const speedRatio = clamp(Math.abs(player.speed) / 12000, 0, 1.4);
  const shake = player.offroad && player.speed > 2000 ? Math.sin(time * 55) * 3.2 : 0;
  const bounce = Math.abs(Math.sin(time * 16)) * 4 * speedRatio;
  const kartW = 348 * (player.boostT > 0 ? 1.03 : 1);
  drawKart(ctx, VIEW_W / 2 + player.steerVis * 14, VIEW_H - 14 - bounce + shake, kartW, player, {
    lean: player.steerVis,
    spin: player.spinT > 0 ? player.spinAngle : 0,
    boost: player.boostT > 0,
    shield: player.shield,
    time,
  });

  // Boost speed streaks at the screen edges.
  if (player.boostT > 0) {
    ctx.strokeStyle = 'rgba(255,227,163,0.32)';
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    for (let i = 0; i < 10; i++) {
      const side = i % 2 ? 1 : -1;
      const y = ((i * 211 + time * 1700) % VIEW_H);
      const x = side < 0 ? 24 + (i * 37) % 110 : VIEW_W - 24 - (i * 41) % 110;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + side * 16, y + 52);
      ctx.stroke();
    }
  }

  // Gentle vignette to seat the HUD.
  const vig = ctx.createRadialGradient(VIEW_W / 2, VIEW_H / 2, VIEW_H * 0.42, VIEW_W / 2, VIEW_H / 2, VIEW_H * 0.95);
  vig.addColorStop(0, 'rgba(10,6,32,0)');
  vig.addColorStop(1, 'rgba(10,6,32,0.34)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
}
