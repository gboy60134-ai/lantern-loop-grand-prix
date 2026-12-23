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
  grandstand: 1150, banner: 880, lighthouse: 1050, snowman: 640,
  rock: 950, marker: 300, stall: 920, flagPole: 620, crowd: 780,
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

  // Drifting dusk clouds, lit from below by the horizon glow.
  for (let i = 0; i < 7; i++) {
    const cx = ((i * 337 + 120 - parallax * 0.22 - time * (4 + i)) % (VIEW_W + 420) + VIEW_W + 420)
      % (VIEW_W + 420) - 210;
    const cy = 40 + (i % 3) * 42 + Math.sin(i * 2.3) * 12;
    const cw = 150 + (i % 4) * 55;
    ctx.fillStyle = 'rgba(58,38,96,0.22)';
    for (const [ox, oy, rx, ry] of [[0, 0, cw * 0.42, 12], [-cw * 0.3, 7, cw * 0.28, 9], [cw * 0.32, 6, cw * 0.3, 10], [cw * 0.08, -9, cw * 0.26, 10]]) {
      ctx.beginPath();
      ctx.ellipse(cx + ox, cy + oy, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = 'rgba(255,150,90,0.20)';
    ctx.beginPath();
    ctx.ellipse(cx, cy + 13, cw * 0.44, 8, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // Festival fireworks: three launchers on offset cycles, each burst a
  // ring of falling sparks. Pure function of render time, so the sky is
  // alive in menus, countdown, racing and the finish alike.
  const burstCols = ['#ffc94d', '#ef476f', '#2ec4b6', '#ff8a3d', '#b388ff', '#4cc9f0'];
  const launchers = [
    { x: 0.26, y: 112, off: 0.265, col: 0 },
    { x: 0.58, y: 78, off: 0.465, col: 1 },
    { x: 0.87, y: 128, off: 0.05, col: 2 },
  ];
  for (const [li, L] of launchers.entries()) {
    const age = ((time / 4.0 + L.off) % 1 + 1) % 1; // 0..1 of a 4s cycle
    const bx = L.x * VIEW_W - (parallax * 0.08 % 60);
    if (age < 0.16) {
      // Rising shell with a spark trail.
      const t = age / 0.16;
      const sy = VIEW_H * 0.52 - (VIEW_H * 0.52 - L.y) * t;
      ctx.strokeStyle = 'rgba(255,227,163,0.75)';
      ctx.lineWidth = 2.4;
      ctx.beginPath(); ctx.moveTo(bx, sy + 34); ctx.lineTo(bx, sy); ctx.stroke();
      ctx.fillStyle = '#fff3c4';
      ctx.beginPath(); ctx.arc(bx, sy, 3.2, 0, Math.PI * 2); ctx.fill();
    } else if (age < 0.82) {
      const t = (age - 0.16) / 0.66;             // bloom progress
      const radius = 34 + t * 152;
      const alpha = Math.max(0, 1 - t * 0.95);
      const col = burstCols[(L.col + Math.floor(time / 4.0 + L.off) * 2) % burstCols.length];
      const col2 = burstCols[(L.col + 3 + Math.floor(time / 4.0 + L.off) * 2) % burstCols.length];
      ctx.save();
      ctx.globalAlpha = alpha;
      for (let ring = 0; ring < 2; ring++) {
        const rr = radius * (ring ? 0.58 : 1);
        const sparks = ring ? 14 : 22;
        ctx.fillStyle = ring ? col2 : col;
        for (let i = 0; i < sparks; i++) {
          const a = (i / sparks) * Math.PI * 2 + li * 0.7 + ring * 0.3;
          const droop = t * t * 46;
          const sx = bx + Math.cos(a) * rr;
          const sy = L.y + Math.sin(a) * rr * 0.92 + droop;
          ctx.beginPath();
          ctx.arc(sx, sy, ring ? 3.2 : 4.3, 0, Math.PI * 2);
          ctx.fill();
          // Spark trail toward the burst centre.
          ctx.strokeStyle = ring ? col2 : col;
          ctx.lineWidth = 2.1;
          ctx.beginPath();
          ctx.moveTo(sx - Math.cos(a) * 13 * (1 - t * 0.5), sy - Math.sin(a) * 12 * (1 - t * 0.5));
          ctx.lineTo(sx, sy);
          ctx.stroke();
        }
      }
      ctx.restore();
    }
  }

  // Sky lanterns drifting up over the festival (all circuits: the whole
  // championship is one travelling night market).
  for (let i = 0; i < 16; i++) {
    const cycle = ((time * 0.016 * (0.7 + (i % 5) * 0.13) + i * 0.618) % 1 + 1) % 1;
    const lx = ((i * 173 + 60 - parallax * 0.15) % VIEW_W + VIEW_W) % VIEW_W
      + Math.sin(time * 0.7 + i * 2.1) * 12;
    const ly = VIEW_H * 0.55 - cycle * VIEW_H * 0.52;
    const s = 3.4 + (i % 4) * 1.5;
    const a = Math.sin(cycle * Math.PI) * 0.85;
    const glow = ctx.createRadialGradient(lx, ly, 1, lx, ly, s * 4.2);
    glow.addColorStop(0, `rgba(255,201,77,${(a * 0.75).toFixed(3)})`);
    glow.addColorStop(1, 'rgba(255,201,77,0)');
    ctx.fillStyle = glow;
    ctx.beginPath(); ctx.arc(lx, ly, s * 4.2, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = `rgba(255,214,120,${a.toFixed(3)})`;
    ctx.beginPath();
    ctx.ellipse(lx, ly, s * 0.78, s, 0, 0, Math.PI * 2);
    ctx.fill();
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
  // Festival runoff carpet beyond the curbs, alternating deep tones so
  // the verges read as dressed ground, not empty flat colour.
  const o1 = p1.w * 1.52, o2 = p2.w * 1.52;
  polygon(ctx, p1.x - o1, p1.y, p1.x + o1, p1.y, p2.x + o2, p2.y, p2.x - o2, p2.y,
    seg.band ? 'rgba(20,14,52,0.34)' : 'rgba(255,201,77,0.10)');
  const curb = seg.band ? INK.curbRed : INK.curbCream;
  polygon(ctx, p1.x - r1, p1.y, p1.x + r1, p1.y, p2.x + r2, p2.y, p2.x - r2, p2.y, curb);
  polygon(ctx, p1.x - p1.w, p1.y, p1.x + p1.w, p1.y, p2.x + p2.w, p2.y, p2.x - p2.w, p2.y,
    seg.band ? theme.roadA : theme.roadB);

  // Worn tyre tracks where the field runs, plus dark skid arcs baked
  // into the bends from a thousand drifts.
  for (const lane of [-0.44, 0.44]) {
    const tw1 = p1.w * 0.17, tw2 = p2.w * 0.17;
    polygon(ctx,
      p1.x + lane * p1.w - tw1, p1.y, p1.x + lane * p1.w + tw1, p1.y,
      p2.x + lane * p2.w + tw2, p2.y, p2.x + lane * p2.w - tw2, p2.y,
      'rgba(12,10,34,0.20)');
  }
  if (Math.abs(seg.curve) > 1.8) {
    const side = seg.curve > 0 ? -1 : 1; // skids on the loaded outside
    for (const off of [0.18, 0.52]) {
      const lane = side * off;
      const sw1 = p1.w * 0.045, sw2 = p2.w * 0.045;
      polygon(ctx,
        p1.x + lane * p1.w - sw1, p1.y, p1.x + lane * p1.w + sw1, p1.y,
        p2.x + lane * p2.w + sw2, p2.y, p2.x + lane * p2.w - sw2, p2.y,
        'rgba(8,6,26,0.42)');
    }
  }
  // Glowing edge strips just inside the curbs: amber one side, teal the
  // other, so speed streaks past in peripheral vision.
  for (const [lane, col] of [[-0.965, 'rgba(255,201,77,0.8)'], [0.965, 'rgba(46,196,182,0.8)']]) {
    const ew1 = Math.max(1, p1.w * 0.02), ew2 = Math.max(1, p2.w * 0.02);
    polygon(ctx,
      p1.x + lane * p1.w - ew1, p1.y, p1.x + lane * p1.w + ew1, p1.y,
      p2.x + lane * p2.w + ew2, p2.y, p2.x + lane * p2.w - ew2, p2.y, col);
  }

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
  // Camera roll into drifts and hard steering sells the slide; scaled up
  // slightly so the rotation never exposes the frame edges.
  const roll = clamp(player.steerVis, -1.6, 1.6) * 0.013
    * clamp(Math.abs(player.speed) / 12000, 0, 1);
  ctx.save();
  if (Math.abs(roll) > 0.001) {
    ctx.translate(VIEW_W / 2, VIEW_H * 0.62);
    ctx.rotate(roll);
    ctx.scale(1.045, 1.045);
    ctx.translate(-VIEW_W / 2, -VIEW_H * 0.62);
  }
  drawSky(ctx, theme, state.def.id, parallax, time);
  ctx.fillStyle = theme.groundB;
  ctx.fillRect(0, VIEW_H * 0.54, VIEW_W, VIEW_H * 0.46);

  // Countdown camera sits further back so the whole grid and gantry
  // fit in frame; it pushes in to the chase position at GO.
  const cameraBack = state.phase === 'countdown' ? CAMERA_BACK * 1.88 : CAMERA_BACK;
  const cameraZ = player.z - cameraBack;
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
  const tagRects = []; // placed name plates, for de-overlapping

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
      // Crowd rows / stalls / stands stop being drawn once the camera is
      // alongside them, instead of looming over the frame edges.
      const cap = sprite.kind === 'crowd' ? 430 : sprite.kind === 'stall' ? 560 : 860;
      if (w > 3 && w < cap && pt.x > -w && pt.x < VIEW_W + w) {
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

    // Item crates. Sized to read from a distance without ever looming
    // over the camera: a crate about to be collected stops growing.
    if (seg.itemBoxes) {
      for (const box of seg.itemBoxes) {
        if (!box.active) continue;
        const pt = segmentPoint(seg, 0.5, box.offset);
        const w = 470 * pt.scale * VIEW_W / 2;
        if (w > 4 && w < 205) drawItemBox(ctx, pt.x, pt.y, w, time);
      }
    }

    // Particles, seekers, rival karts.
    for (const entry of entries) {
      if (entry.kind === 'particle') {
        const particle = entry.particle;
        const pt = segmentPoint(seg, percentIn(particle.z), particle.x);
        const py = pt.y - particle.y * pt.scale * VIEW_H / 2;
        const fade = clamp(1 - particle.t / particle.life, 0, 1);
        if (particle.kind === 'smoke') {
          // Soft exhaust / tyre-smoke puff that grows as it fades.
          const s = clamp(150 * pt.scale * VIEW_W / 2, 2, 34) * (1.6 - fade * 0.7);
          ctx.fillStyle = `rgba(226,218,240,${(0.26 * fade).toFixed(3)})`;
          ctx.beginPath();
          ctx.ellipse(pt.x, py, s, s * 0.62, 0, 0, Math.PI * 2);
          ctx.fill();
        } else if (particle.kind === 'wind') {
          // Slipstream wind streak rushing past the kart.
          ctx.strokeStyle = `rgba(190,245,235,${(0.65 * fade).toFixed(3)})`;
          ctx.lineWidth = 2.4;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(pt.x, py);
          ctx.lineTo(pt.x + (particle.x >= player.x ? 16 : -16), py + 30);
          ctx.stroke();
        } else {
          const s = clamp(40 * pt.scale * VIEW_W / 2, 1.5, 5.5);
          const colors = {
            sparkBlue: '#4cc9f0', sparkOrange: '#ff8a3d',
            sparkViolet: '#c9a7ff', dust: 'rgba(220,200,160,0.7)',
          };
          ctx.globalAlpha = 0.35 + fade * 0.65;
          ctx.fillStyle = colors[particle.kind] || '#ffc94d';
          ctx.beginPath();
          ctx.arc(pt.x, py, s, 0, Math.PI * 2);
          ctx.fill();
          ctx.globalAlpha = 1;
        }
      } else if (entry.kind === 'seeker') {
        const pt = segmentPoint(seg, percentIn(entry.seeker.z), entry.seeker.x);
        const r = clamp(200 * pt.scale * VIEW_W / 2, 4, 44);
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
        glow: racer.aiDrift ? '#4cc9f0' : racer.slipT > 0 ? '#2ec4b6'
          : racer.boostT > 0 ? '#ff8a3d' : null,
        time,
      });
      // Name plates only while racing: on the grid they collide with the
      // gantry title board, and the standings tower already names everyone.
      if (w > 86 && state.phase !== 'countdown') {
        // Name plate above the helmet.
        ctx.font = `700 ${clamp(w * 0.11, 11, 19)}px "Trebuchet MS", sans-serif`;
        const label = `${racer.place}. ${racer.name}`;
        const tw = ctx.measureText(label).width + 16;
        let ly = pt.y - w * 0.86;
        // Nudge plates up until they clear any plate already placed.
        for (let guard = 0; guard < 4; guard++) {
          const clash = tagRects.some((r) =>
            Math.abs(r.x - pt.x) < (r.w + tw) / 2 && Math.abs(r.y - ly) < 26);
          if (!clash) break;
          ly -= 27;
        }
        tagRects.push({ x: pt.x, y: ly, w: tw });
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
      drawStartGantry(ctx, p1.x, p1.w, p1.y, p1.y - p1.w * 1.3, 'LANTERN LOOP GRAND PRIX');
    }
    ctx.restore();
  }

  // Player kart, large in the foreground. Drift tier / boost / slipstream
  // tint the underglow so the state reads without looking at the HUD.
  const speedRatio = clamp(Math.abs(player.speed) / 12000, 0, 1.4);
  const shake = player.offroad && player.speed > 2000 ? Math.sin(time * 55) * 3.2 : 0;
  const bounce = Math.abs(Math.sin(time * 16)) * 4 * speedRatio;
  const kartW = 372 * (player.boostT > 0 ? 1.04 : 1);
  const kartX = VIEW_W / 2 + player.steerVis * 16;
  const kartY = VIEW_H - 80 - bounce + shake;
  const driftGlow = player.drift.active
    ? (player.drift.level >= 3 ? '#b388ff' : player.drift.level >= 2 ? '#ff8a3d' : '#4cc9f0')
    : player.slipT > 0 ? '#2ec4b6' : player.boostT > 0 ? '#ff8a3d' : null;
  drawKart(ctx, kartX, kartY, kartW, player, {
    lean: player.steerVis,
    spin: player.spinT > 0 ? player.spinAngle : 0,
    boost: player.boostT > 0,
    shield: player.shield,
    glow: driftGlow,
    time,
  });

  // Drift spark spray + tyre smoke at the rear wheels (screen space, so
  // it stays glued to the kart at any speed).
  if (player.drift.active && player.speed > 3000) {
    const sparkCol = player.drift.level >= 3 ? '#c9a7ff'
      : player.drift.level >= 2 ? '#ffb26b' : '#7fdcff';
    const dir = player.drift.dir || 1;
    for (let i = 0; i < 40; i++) {
      const phase = ((time * 3.1 + i * 0.618) % 1 + 1) % 1;
      const side = i % 2 ? 1 : -1;
      const wx = kartX + side * kartW * 0.42;
      const wy = kartY - 8;
      const sx = wx - dir * phase * 210 + Math.sin(i * 12.9) * 34 * phase;
      const sy = wy - phase * phase * 96 + Math.cos(i * 7.7) * 12 * phase;
      ctx.strokeStyle = sparkCol;
      ctx.globalAlpha = (1 - phase * 0.75) * 0.98;
      ctx.lineWidth = 4 - phase * 2;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(sx + dir * (20 + phase * 30), sy + 6 + phase * 12);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    for (let i = 0; i < 7; i++) {
      const phase = ((time * 1.7 + i * 0.37) % 1 + 1) % 1;
      const side = i % 2 ? 1 : -1;
      const px = kartX + side * kartW * 0.44 - dir * phase * 120;
      const py = kartY - 16 - phase * 46;
      ctx.fillStyle = `rgba(226,218,240,${(0.3 * (1 - phase)).toFixed(3)})`;
      ctx.beginPath();
      ctx.ellipse(px, py, 22 + phase * 44, 13 + phase * 24, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Radial speed lines: faint at full speed, strong while boosting or
  // slipstreaming, always clear of the centre of the screen.
  const speedFx = clamp((speedRatio - 0.88) * 1.6, 0, 0.5)
    + (player.boostT > 0 ? 0.45 : 0) + (player.slipT > 0 ? 0.3 : 0);
  if (speedFx > 0.04 && state.phase !== 'countdown') {
    ctx.lineCap = 'round';
    for (let i = 0; i < 30; i++) {
      const a = (i / 30) * Math.PI * 2 + Math.sin(i * 3.7) * 0.08;
      const phase = ((time * (1.5 + speedFx) + i * 0.618) % 1 + 1) % 1;
      const r0 = 330 + phase * 430;
      const r1 = r0 + 46 + phase * 90;
      const cx = VIEW_W / 2, cy = VIEW_H * 0.54;
      ctx.strokeStyle = `rgba(255,240,210,${(speedFx * (1 - phase) * 0.85).toFixed(3)})`;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * r0 * 1.25, cy + Math.sin(a) * r0 * 0.78);
      ctx.lineTo(cx + Math.cos(a) * r1 * 1.25, cy + Math.sin(a) * r1 * 0.78);
      ctx.stroke();
    }
  }

  // Gentle vignette to seat the HUD.
  const vig = ctx.createRadialGradient(VIEW_W / 2, VIEW_H / 2, VIEW_H * 0.42, VIEW_W / 2, VIEW_H / 2, VIEW_H * 0.95);
  vig.addColorStop(0, 'rgba(10,6,32,0)');
  vig.addColorStop(1, 'rgba(10,6,32,0.34)');
  ctx.fillStyle = vig;
  ctx.fillRect(-40, -40, VIEW_W + 80, VIEW_H + 80);
  ctx.restore();
}
