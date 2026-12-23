// sprites.js — all procedural canvas art: karts, drivers, scenery,
// item crates, item icons, festival strings and the start gantry.
// No images, no fonts, no network: every pixel is drawn from code.

import { INK, clamp } from './palette.js';

export function roundRect(ctx, x, y, w, h, r) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

function ellipse(ctx, x, y, rx, ry, fill) {
  ctx.beginPath();
  ctx.ellipse(x, y, Math.max(0.1, rx), Math.max(0.1, ry), 0, 0, Math.PI * 2);
  ctx.fillStyle = fill;
  ctx.fill();
}

function shade(hex, amt) {
  // amt in [-1, 1]: negative darkens, positive lightens.
  const n = parseInt(hex.slice(1), 16);
  let r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
  if (amt >= 0) { r += (255 - r) * amt; g += (255 - g) * amt; b += (255 - b) * amt; }
  else { r *= 1 + amt; g *= 1 + amt; b *= 1 + amt; }
  return `rgb(${r | 0},${g | 0},${b | 0})`;
}

// ---------------------------------------------------------------- karts
// Drawn from behind: big rear tyres, livery body, spoiler, driver with
// helmet, exhausts. (x, y) is the ground contact point, w the kart width.
export function drawKart(ctx, x, y, w, racer, opts = {}) {
  const h = w * 0.78;
  const lean = opts.lean || 0;
  const spin = opts.spin || 0;         // radians while spun out
  const boost = !!opts.boost;
  const t = opts.time || 0;

  ctx.save();
  ctx.translate(x, y);
  if (spin) ctx.rotate(Math.sin(spin) * 0.5);
  // Drift tilt: the whole kart yaws and rolls into the slide.
  ctx.rotate(lean * 0.145);
  ctx.scale(1 - Math.abs(lean) * 0.07, 1);

  // Coloured underglow while boosting / drifting at charge tiers.
  if (opts.glow) {
    const glow = ctx.createRadialGradient(0, -h * 0.04, w * 0.08, 0, -h * 0.04, w * 0.72);
    glow.addColorStop(0, opts.glow + 'aa');
    glow.addColorStop(1, opts.glow + '00');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.ellipse(0, -h * 0.04, w * 0.72, h * 0.2, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  // Strong contact shadow grounds the kart on the asphalt.
  ellipse(ctx, 0, -h * 0.015, w * 0.55, h * 0.1, 'rgba(8,5,28,0.62)');
  ellipse(ctx, 0, -h * 0.03, w * 0.42, h * 0.07, 'rgba(8,5,28,0.5)');

  const tyre = '#17142b', tyreEdge = '#2c2850', hub = '#cfc7e8';
  const wheel = (cx, cy, ww, hh) => {
    ctx.fillStyle = tyre;
    roundRect(ctx, cx - ww / 2, cy - hh, ww, hh, ww * 0.32); ctx.fill();
    ctx.fillStyle = tyreEdge;
    roundRect(ctx, cx - ww / 2, cy - hh, ww * 0.34, hh, ww * 0.16); ctx.fill();
    ellipse(ctx, cx, cy - hh * 0.42, ww * 0.2, hh * 0.2, hub);
    ellipse(ctx, cx, cy - hh * 0.42, ww * 0.09, hh * 0.09, '#5a5480');
  };
  // Front wheels (smaller, tucked in), then rear wheels (big).
  wheel(-w * 0.34, -h * 0.1, w * 0.15, h * 0.34);
  wheel(w * 0.34, -h * 0.1, w * 0.15, h * 0.34);
  wheel(-w * 0.42, 0, w * 0.21, h * 0.46);
  wheel(w * 0.42, 0, w * 0.21, h * 0.46);

  // Exhaust flames when boosting: long outer tongue + white-hot core,
  // with a halo so the boost reads at a glance.
  if (boost) {
    for (const sx of [-1, 1]) {
      const fx = sx * w * 0.2, fy = -h * 0.16;
      const flick = 0.85 + 0.4 * Math.sin(t * 42 + sx * 2.4);
      const halo = ctx.createRadialGradient(fx, fy + h * 0.14, 2, fx, fy + h * 0.14, w * 0.3);
      halo.addColorStop(0, 'rgba(255,170,60,0.5)');
      halo.addColorStop(1, 'rgba(255,120,40,0)');
      ctx.fillStyle = halo;
      ctx.beginPath(); ctx.arc(fx, fy + h * 0.14, w * 0.3, 0, Math.PI * 2); ctx.fill();
      const grad = ctx.createLinearGradient(fx, fy, fx, fy + h * 0.52 * flick);
      grad.addColorStop(0, '#fff3c4');
      grad.addColorStop(0.3, INK.amber);
      grad.addColorStop(0.7, INK.ember);
      grad.addColorStop(1, 'rgba(239,71,111,0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(fx - w * 0.075, fy);
      ctx.quadraticCurveTo(fx - w * 0.05, fy + h * 0.23 * flick, fx, fy + h * 0.46 * flick);
      ctx.quadraticCurveTo(fx + w * 0.05, fy + h * 0.23 * flick, fx + w * 0.075, fy);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = 'rgba(255,252,235,0.95)';
      ctx.beginPath();
      ctx.moveTo(fx - w * 0.034, fy);
      ctx.lineTo(fx + w * 0.034, fy);
      ctx.lineTo(fx, fy + h * 0.34 * flick);
      ctx.closePath(); ctx.fill();
    }
  }

  // Chassis / body with livery stripe
  const bodyGrad = ctx.createLinearGradient(0, -h * 0.62, 0, -h * 0.08);
  bodyGrad.addColorStop(0, shade(racer.body, 0.22));
  bodyGrad.addColorStop(0.55, racer.body);
  bodyGrad.addColorStop(1, shade(racer.body, -0.32));
  ctx.fillStyle = bodyGrad;
  ctx.beginPath();
  ctx.moveTo(-w * 0.4, -h * 0.1);
  ctx.lineTo(-w * 0.34, -h * 0.42);
  ctx.quadraticCurveTo(-w * 0.3, -h * 0.56, -w * 0.16, -h * 0.58);
  ctx.lineTo(w * 0.16, -h * 0.58);
  ctx.quadraticCurveTo(w * 0.3, -h * 0.56, w * 0.34, -h * 0.42);
  ctx.lineTo(w * 0.4, -h * 0.1);
  ctx.quadraticCurveTo(0, -h * 0.02, -w * 0.4, -h * 0.1);
  ctx.closePath(); ctx.fill();
  // Centre stripe + side pods
  ctx.fillStyle = racer.trim;
  ctx.beginPath();
  ctx.moveTo(-w * 0.09, -h * 0.58); ctx.lineTo(w * 0.09, -h * 0.58);
  ctx.lineTo(w * 0.13, -h * 0.12); ctx.lineTo(-w * 0.13, -h * 0.12);
  ctx.closePath(); ctx.fill();
  for (const sx of [-1, 1]) {
    ctx.fillStyle = shade(racer.body, -0.18);
    roundRect(ctx, sx * w * 0.3 - w * 0.09, -h * 0.4, w * 0.18, h * 0.24, w * 0.05); ctx.fill();
    ctx.fillStyle = racer.trim;
    roundRect(ctx, sx * w * 0.3 - w * 0.09, -h * 0.4, w * 0.18, h * 0.06, w * 0.03); ctx.fill();
  }
  // Number plate
  ctx.fillStyle = INK.cream;
  roundRect(ctx, -w * 0.11, -h * 0.34, w * 0.22, h * 0.17, w * 0.04); ctx.fill();
  ctx.fillStyle = INK.indigoDeep;
  ctx.font = `900 ${Math.max(6, h * 0.15)}px "Trebuchet MS", sans-serif`;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(String(racer.number), 0, -h * 0.25);
  // Exhaust pipes
  for (const sx of [-1, 1]) {
    ctx.fillStyle = '#8f89b5';
    roundRect(ctx, sx * w * 0.2 - w * 0.045, -h * 0.2, w * 0.09, h * 0.1, w * 0.03); ctx.fill();
    ellipse(ctx, sx * w * 0.2, -h * 0.11, w * 0.032, h * 0.028, '#221d42');
  }

  // Spoiler on struts
  ctx.strokeStyle = shade(racer.body, -0.4);
  ctx.lineWidth = Math.max(1.5, w * 0.03);
  for (const sx of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(sx * w * 0.24, -h * 0.5);
    ctx.lineTo(sx * w * 0.3, -h * 0.72);
    ctx.stroke();
  }
  const wingGrad = ctx.createLinearGradient(0, -h * 0.82, 0, -h * 0.66);
  wingGrad.addColorStop(0, shade(racer.trim, 0.15));
  wingGrad.addColorStop(1, shade(racer.trim, -0.25));
  ctx.fillStyle = wingGrad;
  ctx.beginPath();
  ctx.moveTo(-w * 0.46, -h * 0.7);
  ctx.quadraticCurveTo(0, -h * 0.84, w * 0.46, -h * 0.7);
  ctx.lineTo(w * 0.46, -h * 0.62);
  ctx.quadraticCurveTo(0, -h * 0.74, -w * 0.46, -h * 0.62);
  ctx.closePath(); ctx.fill();

  // Seat back, driver torso, arms
  ctx.fillStyle = '#241d4a';
  roundRect(ctx, -w * 0.17, -h * 0.72, w * 0.34, h * 0.3, w * 0.07); ctx.fill();
  ctx.fillStyle = racer.suit;
  ctx.beginPath();
  ctx.moveTo(-w * 0.16, -h * 0.44);
  ctx.quadraticCurveTo(-w * 0.17, -h * 0.74, -w * 0.08, -h * 0.78);
  ctx.lineTo(w * 0.08, -h * 0.78);
  ctx.quadraticCurveTo(w * 0.17, -h * 0.74, w * 0.16, -h * 0.44);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = racer.trim;
  roundRect(ctx, -w * 0.16, -h * 0.56, w * 0.32, h * 0.05, w * 0.02); ctx.fill();
  ctx.strokeStyle = racer.suit;
  ctx.lineWidth = Math.max(2, w * 0.07);
  ctx.lineCap = 'round';
  for (const sx of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(sx * w * 0.14, -h * 0.7);
    ctx.quadraticCurveTo(sx * w * 0.26, -h * 0.62, sx * w * 0.2, -h * 0.5);
    ctx.stroke();
    ellipse(ctx, sx * w * 0.2, -h * 0.5, w * 0.045, w * 0.045, racer.helmet);
  }
  // Steering wheel rim peeking either side of the driver
  ctx.strokeStyle = '#17142b';
  ctx.lineWidth = Math.max(1.5, w * 0.025);
  ctx.beginPath();
  ctx.ellipse(0, -h * 0.52, w * 0.21, h * 0.09, 0, Math.PI * 0.08, Math.PI * 0.92);
  ctx.stroke();

  // Helmet with stripe and shine
  const hy = -h * 0.9, hr = w * 0.155;
  const helmGrad = ctx.createRadialGradient(-hr * 0.35, hy - hr * 0.4, hr * 0.2, 0, hy, hr * 1.15);
  helmGrad.addColorStop(0, shade(racer.helmet, 0.35));
  helmGrad.addColorStop(0.6, racer.helmet);
  helmGrad.addColorStop(1, shade(racer.helmet, -0.3));
  ellipse(ctx, 0, hy, hr, hr * 1.04, helmGrad);
  ctx.save();
  ctx.beginPath(); ctx.ellipse(0, hy, hr, hr * 1.04, 0, 0, Math.PI * 2); ctx.clip();
  ctx.fillStyle = racer.trim;
  ctx.fillRect(-hr * 0.28, hy - hr * 1.1, hr * 0.56, hr * 2.2);
  ctx.fillStyle = 'rgba(255,255,255,0.5)';
  ctx.beginPath();
  ctx.ellipse(-hr * 0.42, hy - hr * 0.45, hr * 0.3, hr * 0.16, -0.6, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Bubble shield
  if (opts.shield) {
    const pulse = 1 + 0.03 * Math.sin(t * 5);
    ctx.beginPath();
    ctx.ellipse(0, -h * 0.48, w * 0.58 * pulse, h * 0.62 * pulse, 0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(120,220,255,0.16)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(170,235,255,0.85)';
    ctx.lineWidth = Math.max(1.5, w * 0.014);
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(-w * 0.2, -h * 0.82, w * 0.16, h * 0.08, -0.5, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255,255,255,0.35)';
    ctx.fill();
  }

  ctx.restore();
}

// ------------------------------------------------------------- scenery
// (x, y) ground point, w sprite width. Kinds vary per circuit theme.
export function drawScenery(ctx, kind, x, y, w, theme, hue = 0, flip = false, time = 0) {
  if (w < 2) return;
  ctx.save();
  ctx.translate(x, y);
  if (flip) ctx.scale(-1, 1);
  const u = w / 100; // unit

  if (kind === 'lanternPole') {
    ctx.fillStyle = '#2a1c3f';
    ctx.fillRect(-2.2 * u, -150 * u, 4.4 * u, 150 * u);
    ctx.fillRect(-2.2 * u, -150 * u, 34 * u, 4 * u);
    const cols = [INK.amber, INK.coral, INK.teal, INK.ember];
    for (let i = 0; i < 3; i++) {
      const lx = (8 + i * 12) * u, ly = (-138 + i * 4) * u;
      const c = cols[(i + Math.floor(hue * 4)) % 4];
      ctx.strokeStyle = 'rgba(20,12,40,0.8)'; ctx.lineWidth = 1.4 * u;
      ctx.beginPath(); ctx.moveTo(lx, -146 * u); ctx.lineTo(lx, ly - 12 * u); ctx.stroke();
      const glow = ctx.createRadialGradient(lx, ly, 2 * u, lx, ly, 26 * u);
      glow.addColorStop(0, c + 'cc'); glow.addColorStop(1, c + '00');
      ctx.fillStyle = glow;
      ctx.beginPath(); ctx.arc(lx, ly, 26 * u, 0, Math.PI * 2); ctx.fill();
      ellipse(ctx, lx, ly, 9.5 * u, 12 * u, c);
      ctx.strokeStyle = 'rgba(90,40,10,0.55)'; ctx.lineWidth = 1.2 * u;
      for (const dx of [-5, 0, 5]) {
        ctx.beginPath();
        ctx.ellipse(lx, ly, Math.abs(dx) * u + 0.1, 12 * u, 0, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.fillStyle = '#3a2410';
      ctx.fillRect(lx - 4 * u, ly - 14 * u, 8 * u, 3 * u);
      ctx.fillRect(lx - 4 * u, ly + 11 * u, 8 * u, 3 * u);
    }
  } else if (kind === 'bamboo' || kind === 'tree') {
    if (kind === 'bamboo') {
      for (let i = 0; i < 5; i++) {
        const bx = (i - 2) * 13 * u + (hue * 8 - 4) * u;
        const bh = (150 + ((i * 37) % 50)) * u;
        ctx.fillStyle = i % 2 ? '#2f7d5c' : '#3a9a6e';
        ctx.fillRect(bx - 3 * u, -bh, 6 * u, bh);
        ctx.fillStyle = 'rgba(0,0,0,0.25)';
        for (let s = 1; s < 6; s++) ctx.fillRect(bx - 3 * u, -bh + s * bh / 6, 6 * u, 2 * u);
        ctx.fillStyle = '#46b57f';
        for (let l = 0; l < 4; l++) {
          const ly = -bh + l * 16 * u;
          ctx.beginPath();
          ctx.ellipse(bx + (l % 2 ? 14 : -14) * u, ly, 16 * u, 4.5 * u, l % 2 ? 0.5 : -0.5, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    } else {
      ctx.fillStyle = '#3a2a1c';
      ctx.beginPath();
      ctx.moveTo(-6 * u, 0); ctx.lineTo(-3 * u, -70 * u); ctx.lineTo(3 * u, -70 * u); ctx.lineTo(7 * u, 0);
      ctx.closePath(); ctx.fill();
      const greens = ['#1f5c46', '#2a7355', '#359165'];
      for (let i = 0; i < 7; i++) {
        const a = (i / 7) * Math.PI * 2 + hue * 3;
        ellipse(ctx, Math.cos(a) * 30 * u, (-105 + Math.sin(a) * 26) * u,
          (34 - (i % 3) * 6) * u, (28 - (i % 3) * 5) * u, greens[i % 3]);
      }
      ellipse(ctx, 0, -118 * u, 40 * u, 32 * u, '#2f7d5c');
      ctx.fillStyle = INK.amber;
      for (let i = 0; i < 6; i++) {
        const a = hue * 9 + i * 1.7;
        ctx.beginPath();
        ctx.arc(Math.cos(a) * 34 * u, (-108 + Math.sin(a) * 30) * u, 3.2 * u, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  } else if (kind === 'pine') {
    ctx.fillStyle = '#3a2a1c';
    ctx.fillRect(-4 * u, -34 * u, 8 * u, 34 * u);
    const tiers = [[62, -28], [50, -72], [37, -112], [23, -148]];
    for (const [tw, ty] of tiers) {
      ctx.fillStyle = '#1e4d3f';
      ctx.beginPath();
      ctx.moveTo(-tw * u, ty * u); ctx.lineTo(0, (ty - 52) * u); ctx.lineTo(tw * u, ty * u);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = 'rgba(240,248,255,0.9)';
      ctx.beginPath();
      ctx.moveTo(-tw * 0.55 * u, (ty - 24) * u); ctx.lineTo(0, (ty - 52) * u); ctx.lineTo(tw * 0.55 * u, (ty - 24) * u);
      ctx.quadraticCurveTo(0, (ty - 12) * u, -tw * 0.55 * u, (ty - 24) * u);
      ctx.fill();
    }
  } else if (kind === 'palm') {
    ctx.strokeStyle = '#7a5a34'; ctx.lineWidth = 9 * u; ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(10 * u, -80 * u, 34 * u, -138 * u);
    ctx.stroke();
    ctx.strokeStyle = '#2a9d6e'; ctx.lineWidth = 6 * u;
    for (let i = 0; i < 7; i++) {
      const a = -0.2 - i * 0.42;
      const ex = 34 * u + Math.cos(a) * 62 * u;
      const ey = -138 * u + Math.sin(a) * 40 * u + 26 * u;
      ctx.beginPath();
      ctx.moveTo(34 * u, -138 * u);
      ctx.quadraticCurveTo(34 * u + Math.cos(a) * 40 * u, -138 * u + Math.sin(a) * 34 * u - 14 * u, ex, ey);
      ctx.stroke();
    }
    ellipse(ctx, 28 * u, -130 * u, 7 * u, 7 * u, '#5a4020');
    ellipse(ctx, 42 * u, -128 * u, 7 * u, 7 * u, '#6b4c26');
  } else if (kind === 'grandstand') {
    const gw = 190 * u, gh = 105 * u;
    ctx.fillStyle = '#241a4a';
    ctx.fillRect(-gw / 2, -gh, gw, gh);
    ctx.fillStyle = INK.coral;
    ctx.beginPath();
    ctx.moveTo(-gw / 2 - 10 * u, -gh);
    ctx.lineTo(0, -gh - 30 * u);
    ctx.lineTo(gw / 2 + 10 * u, -gh);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = INK.cream;
    ctx.fillRect(-gw / 2 - 10 * u, -gh - 4 * u, gw + 20 * u, 5 * u);
    // Crowd rows: deterministic dots waving in festival colours.
    const cols = [INK.amber, INK.teal, INK.coral, INK.cream, INK.ember, '#7b5cff'];
    for (let row = 0; row < 5; row++) {
      const cy = -gh + (16 + row * 18) * u;
      ctx.fillStyle = row % 2 ? '#2e2260' : '#372a70';
      ctx.fillRect(-gw / 2 + 4 * u, cy - 8 * u, gw - 8 * u, 16 * u);
      for (let i = 0; i < 22; i++) {
        const cx = -gw / 2 + (10 + i * 8.2) * u;
        const bob = Math.sin(time * 4 + i * 1.3 + row) * 1.6 * u;
        ctx.fillStyle = cols[(i * 3 + row * 7 + Math.floor(hue * 6)) % cols.length];
        ctx.beginPath();
        ctx.arc(cx, cy + bob, 3.4 * u, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.fillStyle = '#171038';
    ctx.fillRect(-gw / 2, -12 * u, gw, 12 * u);
  } else if (kind === 'banner') {
    ctx.fillStyle = '#2a1c3f';
    ctx.fillRect(-3 * u, -132 * u, 6 * u, 132 * u);
    const cols = [INK.coral, INK.teal, INK.amber];
    const c = cols[Math.floor(hue * 3) % 3];
    ctx.fillStyle = c;
    ctx.beginPath();
    ctx.moveTo(3 * u, -132 * u);
    ctx.quadraticCurveTo(34 * u, -124 * u, 58 * u, -112 * u);
    ctx.quadraticCurveTo(32 * u, -102 * u, 3 * u, -96 * u);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = 'rgba(255,246,229,0.92)';
    ctx.beginPath();
    ctx.arc(26 * u, -114 * u, 8 * u, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = c;
    ctx.beginPath();
    ctx.arc(26 * u, -114 * u, 4.5 * u, 0, Math.PI * 2);
    ctx.fill();
  } else if (kind === 'lighthouse') {
    ctx.fillStyle = '#5a4a3a';
    ctx.beginPath();
    ctx.moveTo(-34 * u, 0); ctx.lineTo(-18 * u, -18 * u); ctx.lineTo(20 * u, -18 * u); ctx.lineTo(36 * u, 0);
    ctx.closePath(); ctx.fill();
    for (let i = 0; i < 5; i++) {
      ctx.fillStyle = i % 2 ? INK.coral : INK.cream;
      const bw = (30 - i * 2.4) * u;
      ctx.fillRect(-bw / 2, (-18 - (i + 1) * 30) * u, bw, 30 * u);
    }
    ctx.fillStyle = '#241a4a';
    ctx.fillRect(-13 * u, -182 * u, 26 * u, 16 * u);
    const beam = 0.5 + 0.5 * Math.sin(time * 1.4 + hue * 6);
    const grad = ctx.createRadialGradient(0, -174 * u, 2 * u, 0, -174 * u, 60 * u);
    grad.addColorStop(0, `rgba(255,230,160,${0.55 + beam * 0.4})`);
    grad.addColorStop(1, 'rgba(255,230,160,0)');
    ctx.fillStyle = grad;
    ctx.beginPath(); ctx.arc(0, -174 * u, 60 * u, 0, Math.PI * 2); ctx.fill();
    ellipse(ctx, 0, -174 * u, 8 * u, 8 * u, '#ffe9a8');
    ctx.fillStyle = INK.coral;
    ctx.beginPath();
    ctx.moveTo(-16 * u, -182 * u); ctx.lineTo(0, -202 * u); ctx.lineTo(16 * u, -182 * u);
    ctx.closePath(); ctx.fill();
  } else if (kind === 'snowman') {
    ellipse(ctx, 0, -16 * u, 30 * u, 20 * u, '#f4f9fd');
    ellipse(ctx, 0, -48 * u, 21 * u, 18 * u, '#ffffff');
    ellipse(ctx, 0, -76 * u, 15 * u, 14 * u, '#ffffff');
    ctx.fillStyle = INK.coral;
    ctx.fillRect(-15 * u, -66 * u, 30 * u, 7 * u);
    ctx.fillRect(6 * u, -66 * u, 8 * u, 22 * u);
    ctx.fillStyle = '#241a4a';
    ctx.fillRect(-11 * u, -96 * u, 22 * u, 16 * u);
    ctx.fillRect(-17 * u, -82 * u, 34 * u, 5 * u);
    ctx.fillStyle = INK.ember;
    ctx.beginPath();
    ctx.moveTo(0, -74 * u); ctx.lineTo(20 * u, -70 * u); ctx.lineTo(0, -68 * u);
    ctx.closePath(); ctx.fill();
    ellipse(ctx, -5 * u, -80 * u, 2 * u, 2 * u, '#241a4a');
    ellipse(ctx, 5 * u, -80 * u, 2 * u, 2 * u, '#241a4a');
  } else if (kind === 'rock') {
    ctx.fillStyle = '#4a4560';
    ctx.beginPath();
    ctx.moveTo(-42 * u, 0); ctx.lineTo(-30 * u, -34 * u); ctx.lineTo(-6 * u, -52 * u);
    ctx.lineTo(24 * u, -40 * u); ctx.lineTo(42 * u, -12 * u); ctx.lineTo(42 * u, 0);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#605a7d';
    ctx.beginPath();
    ctx.moveTo(-30 * u, -34 * u); ctx.lineTo(-6 * u, -52 * u); ctx.lineTo(10 * u, -30 * u);
    ctx.lineTo(-12 * u, -18 * u);
    ctx.closePath(); ctx.fill();
  } else if (kind === 'stall') {
    // Festival market stall: striped awning, glowing counter, lanterns.
    const cols = [INK.coral, INK.teal, INK.amber, '#7b5cff'];
    const c = cols[Math.floor(hue * 4) % 4];
    ctx.fillStyle = '#2a1c3f';
    ctx.fillRect(-52 * u, -86 * u, 6 * u, 86 * u);
    ctx.fillRect(46 * u, -86 * u, 6 * u, 86 * u);
    ctx.fillStyle = '#3a2a5c';
    ctx.fillRect(-54 * u, -52 * u, 108 * u, 52 * u);
    ctx.fillStyle = 'rgba(255,201,77,0.85)';
    ctx.fillRect(-54 * u, -52 * u, 108 * u, 6 * u);
    // Goods on the counter: bright jars and fruit piles.
    for (let i = 0; i < 7; i++) {
      ellipse(ctx, (-40 + i * 13.5) * u, -60 * u, 6 * u, 7.5 * u, cols[(i + Math.floor(hue * 4)) % 4]);
    }
    // Striped awning with scalloped edge.
    for (let i = 0; i < 6; i++) {
      ctx.fillStyle = i % 2 ? INK.cream : c;
      ctx.beginPath();
      ctx.moveTo((-62 + i * 21) * u, -86 * u);
      ctx.lineTo((-41 + i * 21) * u, -86 * u);
      ctx.lineTo((-36 + i * 21) * u, -112 * u);
      ctx.lineTo((-57 + i * 21) * u, -112 * u);
      ctx.closePath(); ctx.fill();
      ctx.beginPath();
      ctx.arc((-51.5 + i * 21) * u, -86 * u, 10.5 * u, 0, Math.PI);
      ctx.fill();
    }
    // Hanging lanterns under the awning.
    for (const lx of [-38, 0, 38]) {
      const glow = ctx.createRadialGradient(lx * u, -72 * u, 1, lx * u, -72 * u, 20 * u);
      glow.addColorStop(0, 'rgba(255,201,77,0.65)');
      glow.addColorStop(1, 'rgba(255,201,77,0)');
      ctx.fillStyle = glow;
      ctx.beginPath(); ctx.arc(lx * u, -72 * u, 20 * u, 0, Math.PI * 2); ctx.fill();
      ellipse(ctx, lx * u, -72 * u, 7 * u, 9 * u, INK.amber);
    }
  } else if (kind === 'flagPole') {
    // Tall pennant pole, flag snapping in the festival breeze.
    const cols = [INK.coral, INK.teal, INK.amber, INK.ember, '#7b5cff'];
    const c = cols[Math.floor(hue * 5) % 5];
    ctx.fillStyle = '#2a1c3f';
    ctx.fillRect(-2.4 * u, -190 * u, 4.8 * u, 190 * u);
    ellipse(ctx, 0, -196 * u, 6 * u, 6 * u, INK.amber);
    const wave = Math.sin(time * 5 + hue * 9) * 7 * u;
    ctx.fillStyle = c;
    ctx.beginPath();
    ctx.moveTo(2 * u, -190 * u);
    ctx.quadraticCurveTo(38 * u, (-196 + wave / u) * u, 72 * u, (-178 + wave / u * 1.6) * u);
    ctx.quadraticCurveTo(38 * u, (-164 + wave / u) * u, 2 * u, -156 * u);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = 'rgba(255,246,229,0.92)';
    ctx.beginPath();
    ctx.arc(26 * u, -174 * u + wave * 0.5, 9 * u, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = c;
    ctx.beginPath();
    ctx.arc(26 * u, -174 * u + wave * 0.5, 5 * u, 0, Math.PI * 2);
    ctx.fill();
  } else if (kind === 'crowd') {
    // Spectators packed behind the barrier: rows of bobbing heads,
    // waving arms and festival colours, fence in front.
    const cols = [INK.amber, INK.teal, INK.coral, INK.cream, INK.ember, '#7b5cff', '#4cc9f0'];
    const cw = 210 * u;
    ctx.fillStyle = 'rgba(24,17,58,0.55)';
    ctx.fillRect(-cw / 2, -64 * u, cw, 64 * u);
    for (let row = 0; row < 3; row++) {
      const cy = (-52 + row * 17) * u;
      for (let i = 0; i < 17; i++) {
        const cx = -cw / 2 + (8 + i * 12.2 + (row % 2) * 6) * u;
        const bob = Math.sin(time * 5 + i * 1.7 + row * 2.1 + hue * 8) * 2.4 * u;
        const c = cols[(i * 3 + row * 5 + Math.floor(hue * 7)) % cols.length];
        // Body + head + occasional waving arm.
        ctx.fillStyle = c;
        roundRect(ctx, cx - 5 * u, cy + bob, 10 * u, 13 * u, 4 * u); ctx.fill();
        ellipse(ctx, cx, cy - 5 * u + bob, 4.6 * u, 4.6 * u, '#f2c79b');
        if ((i + row) % 3 === 0) {
          ctx.strokeStyle = c;
          ctx.lineWidth = 3 * u; ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(cx + 5 * u, cy + 2 * u + bob);
          ctx.lineTo(cx + 11 * u, cy - 9 * u + bob * 1.6);
          ctx.stroke();
        }
      }
    }
    // Barrier fence.
    ctx.fillStyle = '#241a4a';
    ctx.fillRect(-cw / 2, -16 * u, cw, 16 * u);
    ctx.fillStyle = INK.amber;
    ctx.fillRect(-cw / 2, -16 * u, cw, 3.4 * u);
    for (let i = 0; i <= 10; i++) {
      ctx.fillStyle = 'rgba(255,246,229,0.5)';
      ctx.fillRect(-cw / 2 + i * cw / 10 - 1.2 * u, -13 * u, 2.4 * u, 13 * u);
    }
  } else if (kind === 'marker') {
    ctx.fillStyle = '#2a1c3f';
    ctx.fillRect(-2 * u, -44 * u, 4 * u, 44 * u);
    ellipse(ctx, 0, -50 * u, 8 * u, 10 * u, hue < 0.5 ? INK.amber : INK.teal);
    const glow = ctx.createRadialGradient(0, -50 * u, 1, 0, -50 * u, 20 * u);
    glow.addColorStop(0, 'rgba(255,201,77,0.5)');
    glow.addColorStop(1, 'rgba(255,201,77,0)');
    ctx.fillStyle = glow;
    ctx.beginPath(); ctx.arc(0, -50 * u, 20 * u, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
}

// ---------------------------------------------------------- item crates
export function drawItemBox(ctx, x, y, w, time = 0) {
  if (w < 3) return;
  const bob = Math.sin(time * 3.2 + x * 0.01) * w * 0.07;
  const cy = y - w * 0.62 + bob;
  ctx.save();
  ctx.translate(x, cy);
  // Halo
  const glow = ctx.createRadialGradient(0, 0, w * 0.1, 0, 0, w * 0.95);
  glow.addColorStop(0, 'rgba(255,201,77,0.55)');
  glow.addColorStop(1, 'rgba(255,201,77,0)');
  ctx.fillStyle = glow;
  ctx.beginPath(); ctx.arc(0, 0, w * 0.95, 0, Math.PI * 2); ctx.fill();
  // Spinning diamond crate
  const squash = 0.72 + 0.28 * Math.abs(Math.cos(time * 2.4 + x * 0.005));
  ctx.scale(squash, 1);
  const s = w * 0.5;
  const grad = ctx.createLinearGradient(0, -s, 0, s);
  grad.addColorStop(0, '#ffe3a3');
  grad.addColorStop(0.5, INK.amber);
  grad.addColorStop(1, INK.ember);
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(0, -s); ctx.lineTo(s * 0.82, 0); ctx.lineTo(0, s); ctx.lineTo(-s * 0.82, 0);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = '#fff6e5';
  ctx.lineWidth = Math.max(1.5, w * 0.045);
  ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,0.45)';
  ctx.beginPath();
  ctx.moveTo(0, -s); ctx.lineTo(s * 0.82, 0); ctx.lineTo(0, 0);
  ctx.closePath(); ctx.fill();
  // Star emblem
  ctx.fillStyle = INK.coral;
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const r = (i % 2 ? 0.16 : 0.34) * w;
    const px = Math.cos(a) * r, py = Math.sin(a) * r;
    if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
  }
  ctx.closePath(); ctx.fill();
  ctx.restore();
  // Ground sparkle shadow
  ellipse(ctx, x, y + w * 0.04, w * 0.4, w * 0.08, 'rgba(10,6,32,0.3)');
}

// ------------------------------------------------------------ item icons
export function drawItemIcon(ctx, id, x, y, size, time = 0) {
  ctx.save();
  ctx.translate(x, y);
  const u = size / 100;
  if (id === 'pepper' || id === 'triple') {
    const peppers = id === 'triple' ? [[-26, 8, -0.5], [0, -8, 0], [26, 8, 0.5]] : [[0, 0, 0.25]];
    for (const [ox, oy, rot] of peppers) {
      ctx.save();
      ctx.translate(ox * u, oy * u);
      ctx.rotate(rot);
      const grad = ctx.createLinearGradient(0, -34 * u, 0, 40 * u);
      grad.addColorStop(0, '#ff7a59');
      grad.addColorStop(1, '#d92b4f');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(-13 * u, -26 * u);
      ctx.quadraticCurveTo(-20 * u, 12 * u, 6 * u, 40 * u);
      ctx.quadraticCurveTo(14 * u, 8 * u, 13 * u, -26 * u);
      ctx.quadraticCurveTo(0, -34 * u, -13 * u, -26 * u);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.45)';
      ctx.beginPath();
      ctx.ellipse(-6 * u, -4 * u, 4 * u, 16 * u, 0.25, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#2a9d6e';
      ctx.beginPath();
      ctx.moveTo(-14 * u, -26 * u);
      ctx.quadraticCurveTo(0, -40 * u, 14 * u, -26 * u);
      ctx.quadraticCurveTo(4 * u, -30 * u, 0, -44 * u);
      ctx.quadraticCurveTo(-4 * u, -30 * u, -14 * u, -26 * u);
      ctx.fill();
      ctx.restore();
    }
    // Speed lines
    ctx.strokeStyle = INK.amber;
    ctx.lineWidth = 5 * u; ctx.lineCap = 'round';
    for (const dy of [-22, 0, 22]) {
      ctx.beginPath();
      ctx.moveTo(-48 * u, dy * u);
      ctx.lineTo(-34 * u, dy * u);
      ctx.stroke();
    }
  } else if (id === 'shield') {
    const grad = ctx.createRadialGradient(-14 * u, -16 * u, 6 * u, 0, 0, 46 * u);
    grad.addColorStop(0, 'rgba(255,255,255,0.85)');
    grad.addColorStop(0.35, 'rgba(140,225,255,0.45)');
    grad.addColorStop(1, 'rgba(60,160,255,0.25)');
    ctx.fillStyle = grad;
    ctx.beginPath(); ctx.arc(0, 0, 42 * u, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(190,240,255,0.95)';
    ctx.lineWidth = 4 * u;
    ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.8)';
    ctx.beginPath();
    ctx.ellipse(-16 * u, -20 * u, 13 * u, 7 * u, -0.6, 0, Math.PI * 2);
    ctx.fill();
    ellipse(ctx, 18 * u, 16 * u, 6 * u, 6 * u, 'rgba(255,255,255,0.55)');
  } else if (id === 'slick') {
    ctx.fillStyle = '#241d4a';
    ctx.beginPath();
    ctx.ellipse(0, 18 * u, 44 * u, 16 * u, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(123,92,255,0.65)';
    ctx.beginPath();
    ctx.ellipse(-12 * u, 13 * u, 20 * u, 6 * u, -0.15, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(46,196,182,0.55)';
    ctx.beginPath();
    ctx.ellipse(16 * u, 22 * u, 13 * u, 4.5 * u, 0.1, 0, Math.PI * 2);
    ctx.fill();
    // Pod above the puddle
    const grad = ctx.createRadialGradient(-8 * u, -26 * u, 4 * u, 0, -14 * u, 30 * u);
    grad.addColorStop(0, '#9a7bff');
    grad.addColorStop(1, '#4a2c8c');
    ctx.fillStyle = grad;
    ctx.beginPath(); ctx.arc(0, -14 * u, 24 * u, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#2a9d6e';
    ctx.beginPath();
    ctx.ellipse(4 * u, -40 * u, 12 * u, 5 * u, 0.5, 0, Math.PI * 2);
    ctx.fill();
  } else if (id === 'seeker') {
    const pulse = 1 + 0.08 * Math.sin(time * 9);
    ctx.scale(pulse, pulse);
    const glow = ctx.createRadialGradient(0, 0, 4 * u, 0, 0, 48 * u);
    glow.addColorStop(0, 'rgba(255,240,190,0.95)');
    glow.addColorStop(0.4, 'rgba(255,170,60,0.55)');
    glow.addColorStop(1, 'rgba(255,120,40,0)');
    ctx.fillStyle = glow;
    ctx.beginPath(); ctx.arc(0, 0, 48 * u, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ffd23d';
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4 + time * 2;
      const r = (i % 2 ? 17 : 38) * u;
      const px = Math.cos(a) * r, py = Math.sin(a) * r;
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.closePath(); ctx.fill();
    ellipse(ctx, 0, 0, 13 * u, 13 * u, '#fff6e5');
    ellipse(ctx, 0, 0, 7 * u, 7 * u, INK.coral);
  }
  ctx.restore();
}

// ------------------------------------------- overhead strings & gantry
// A catenary string across the road between screen points (x1,y1)-(x2,y2).
export function drawOverheadString(ctx, x1, y1, x2, y2, kind, time = 0, seed = 0) {
  const span = Math.abs(x2 - x1);
  if (span < 30) return;
  const sag = span * 0.09;
  const cols = [INK.amber, INK.coral, INK.teal, INK.ember, '#7b5cff'];
  ctx.save();
  ctx.strokeStyle = 'rgba(18,12,44,0.85)';
  ctx.lineWidth = clamp(span * 0.006, 1, 3.5);
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.quadraticCurveTo((x1 + x2) / 2, Math.max(y1, y2) + sag * 2, x2, y2);
  ctx.stroke();
  const count = clamp(Math.round(span / 90), 5, 13);
  for (let i = 0; i < count; i++) {
    const t = (i + 0.5) / count;
    const px = x1 + (x2 - x1) * t;
    const py = (1 - t) * (1 - t) * y1 + 2 * (1 - t) * t * (Math.max(y1, y2) + sag * 2) + t * t * y2;
    const c = cols[(i + seed) % cols.length];
    const s = clamp(span * 0.028, 4, 30);
    if (kind === 'lanterns') {
      const glow = ctx.createRadialGradient(px, py + s, 1, px, py + s, s * 2.1);
      glow.addColorStop(0, c + 'b3'); glow.addColorStop(1, c + '00');
      ctx.fillStyle = glow;
      ctx.beginPath(); ctx.arc(px, py + s, s * 2.1, 0, Math.PI * 2); ctx.fill();
      ellipse(ctx, px, py + s, s * 0.72, s * 0.92, c);
      ctx.fillStyle = 'rgba(58,36,16,0.9)';
      ctx.fillRect(px - s * 0.3, py + s * 0.02, s * 0.6, s * 0.16);
      ctx.fillRect(px - s * 0.3, py + s * 1.82, s * 0.6, s * 0.16);
    } else {
      // Triangular bunting / flags
      ctx.fillStyle = c;
      ctx.beginPath();
      ctx.moveTo(px - s * 0.8, py);
      ctx.lineTo(px + s * 0.8, py);
      ctx.lineTo(px, py + s * 1.7);
      ctx.closePath(); ctx.fill();
    }
  }
  ctx.restore();
}

// Start/finish gantry: pillars + chequered banner + title board.
export function drawStartGantry(ctx, cx, roadHalfW, groundY, topY, title) {
  const w = roadHalfW * 2;
  if (w < 40) return;
  const pillarW = Math.max(6, w * 0.045);
  const bannerH = Math.max(14, (groundY - topY) * 0.34);
  ctx.save();
  for (const sx of [-1, 1]) {
    const px = cx + sx * (roadHalfW + pillarW * 0.7);
    const grad = ctx.createLinearGradient(px - pillarW / 2, 0, px + pillarW / 2, 0);
    grad.addColorStop(0, '#241a4a');
    grad.addColorStop(0.5, '#4a3a8c');
    grad.addColorStop(1, '#241a4a');
    ctx.fillStyle = grad;
    ctx.fillRect(px - pillarW / 2, topY, pillarW, groundY - topY);
    ellipse(ctx, px, topY - pillarW * 0.4, pillarW * 0.75, pillarW * 0.75, INK.amber);
    // Pennant flags stacked up each pillar.
    const flagCols = [INK.coral, INK.teal, INK.amber, INK.ember];
    for (let i = 0; i < 4; i++) {
      const fy = topY + (groundY - topY) * (0.3 + i * 0.17);
      ctx.fillStyle = flagCols[i % flagCols.length];
      ctx.beginPath();
      ctx.moveTo(px, fy);
      ctx.lineTo(px + sx * pillarW * 2.1, fy + pillarW * 0.55);
      ctx.lineTo(px, fy + pillarW * 1.1);
      ctx.closePath(); ctx.fill();
    }
  }
  // Chequered banner
  const bx = cx - roadHalfW - pillarW, bw = w + pillarW * 2;
  const cols = 16, rows = 2;
  const cw = bw / cols, ch = bannerH / rows;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      ctx.fillStyle = (r + c) % 2 ? '#17142b' : INK.cream;
      ctx.fillRect(bx + c * cw, topY + r * ch, cw + 1, ch + 1);
    }
  }
  // Title board under the chequers
  const boardH = bannerH * 0.95;
  ctx.fillStyle = INK.indigoDeep;
  roundRect(ctx, bx, topY + bannerH, bw, boardH, Math.min(12, boardH * 0.25)); ctx.fill();
  ctx.strokeStyle = INK.amber;
  ctx.lineWidth = Math.max(1.5, boardH * 0.05);
  ctx.stroke();
  ctx.fillStyle = INK.amber;
  ctx.font = `900 ${boardH * 0.52}px "Trebuchet MS", sans-serif`;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(title, cx, topY + bannerH + boardH * 0.54, bw * 0.94);
  ctx.restore();
}
