// tracks.js — circuit definitions and road-segment construction.
// Each circuit is a list of sections {enter, hold, leave, curve, hill}.
// buildTrackSegments() expands them into fixed-length segments carrying
// scenery sprites, item-box rows, boost pads and the start/finish line.

import { mulberry32, clamp } from './palette.js';

export const SEGMENT_LENGTH = 200;   // world units per road segment
export const ROAD_WIDTH = 2000;      // half-width of the road, world units
export const RUMBLE = 3;             // segments per curb colour band

const S = (enter, hold, leave, curve, hill) => ({ enter, hold, leave, curve, hill });

export const TRACK_DEFS = [
  {
    id: 'lantern-loop',
    name: 'Lantern Loop',
    tagline: 'Sunset festival streets under strings of paper lanterns',
    laps: 3,
    theme: {
      skyTop: '#1b1440', skyMid: '#5b2a6e', skyLow: '#ff8a3d', skyGlow: '#ffc94d',
      sun: '#ffd98a', sunY: 0.34,
      mountainFar: '#3a2560', mountainNear: '#241447',
      groundA: '#2e5d4b', groundB: '#28523f',
      roadA: '#3a3f5c', roadB: '#343a56',
      fog: 'rgba(255,150,90,',
      scenery: ['lanternPole', 'bamboo', 'grandstand', 'banner', 'tree', 'lanternPole'],
      overhead: 'lanterns',
      ambient: '#ffc94d',
    },
    sections: [
      S(25, 25, 25, 0, 0), S(30, 30, 30, 2, 12), S(25, 25, 25, -3, -6),
      S(20, 20, 20, 0, 18), S(35, 35, 35, 4, -10), S(25, 25, 25, -2, 0),
      S(30, 30, 30, -5, 14), S(20, 20, 20, 1, -18), S(25, 25, 25, 3, 6),
      S(30, 30, 30, 0, 0), S(25, 25, 25, -4, -12), S(20, 20, 20, 2, 10),
    ],
  },
  {
    id: 'frostpine-pass',
    name: 'Frostpine Pass',
    tagline: 'Aurora dusk over snow pines and a frozen lake',
    laps: 3,
    theme: {
      skyTop: '#0a1a3a', skyMid: '#173a5e', skyLow: '#2ec4b6', skyGlow: '#a7f3d0',
      sun: '#e8f6ff', sunY: 0.2,
      mountainFar: '#274b73', mountainNear: '#16283f',
      groundA: '#dfeaf2', groundB: '#cfdfec',
      roadA: '#46506b', roadB: '#3f4963',
      fog: 'rgba(180,220,240,',
      scenery: ['pine', 'pine', 'snowman', 'banner', 'rock', 'pine'],
      overhead: 'flags',
      ambient: '#a7f3d0',
    },
    sections: [
      S(25, 25, 25, 0, 6), S(30, 30, 30, -3, 16), S(25, 25, 25, 4, -8),
      S(20, 20, 20, 0, 22), S(30, 30, 30, -5, -14), S(25, 25, 25, 2, 4),
      S(35, 35, 35, 5, 10), S(20, 20, 20, -1, -20), S(25, 25, 25, -4, 8),
      S(30, 30, 30, 0, -4), S(25, 25, 25, 3, -10), S(20, 20, 20, -2, 6),
    ],
  },
  {
    id: 'coral-coast',
    name: 'Coral Coast',
    tagline: 'Teal sea, palm shade and a striped lighthouse',
    laps: 3,
    theme: {
      skyTop: '#123a6e', skyMid: '#1d7a8c', skyLow: '#ffb26b', skyGlow: '#ffe3a3',
      sun: '#fff3c4', sunY: 0.3,
      mountainFar: '#1d5a73', mountainNear: '#123f52',
      groundA: '#e8cf9a', groundB: '#dec08a',
      roadA: '#4a4a63', roadB: '#43435c',
      fog: 'rgba(255,200,150,',
      scenery: ['palm', 'palm', 'lighthouse', 'banner', 'rock', 'grandstand'],
      overhead: 'bunting',
      ambient: '#2ec4b6',
    },
    sections: [
      S(25, 25, 25, 1, 0), S(30, 30, 30, 3, 10), S(25, 25, 25, -2, -4),
      S(25, 25, 25, 0, 14), S(30, 30, 30, -4, -8), S(20, 20, 20, 2, 0),
      S(35, 35, 35, 5, 12), S(20, 20, 20, -2, -16), S(25, 25, 25, -3, 4),
      S(30, 30, 30, 1, 0), S(25, 25, 25, 4, -10), S(20, 20, 20, -1, 8),
    ],
  },
];

function easeIn(a, b, t) { return a + (b - a) * t * t; }
function easeInOut(a, b, t) { return a + (b - a) * (-Math.cos(t * Math.PI) / 2 + 0.5); }

// Expand one circuit definition into renderable segments.
// Returns { def, segments, length } where length is total world units.
export function buildTrackSegments(def, seed = 7) {
  const rng = mulberry32(seed * 1000 + def.id.length * 131);
  const segments = [];
  let y = 0;

  const pushSegment = (curve, y1, y2) => {
    const n = segments.length;
    segments.push({
      index: n,
      curve,
      p1: { world: { y: y1, z: n * SEGMENT_LENGTH }, camera: {}, screen: {} },
      p2: { world: { y: y2, z: (n + 1) * SEGMENT_LENGTH }, camera: {}, screen: {} },
      sprites: [],
      itemBoxes: null,      // [{offset, active, respawnAt}] on box rows
      boostPad: false,
      overhead: false,      // lantern string / flags across the road
      band: Math.floor(n / RUMBLE) % 2,
    });
  };

  // Sections are stretched so a lap runs about 30 seconds at race pace.
  const STRETCH = 1.7;
  for (const rawSec of def.sections) {
    const sec = {
      enter: Math.round(rawSec.enter * STRETCH),
      hold: Math.round(rawSec.hold * STRETCH),
      leave: Math.round(rawSec.leave * STRETCH),
      curve: rawSec.curve,
      hill: rawSec.hill,
    };
    const total = sec.enter + sec.hold + sec.leave;
    const startY = y;
    const endY = y + sec.hill * SEGMENT_LENGTH * 0.55;
    for (let n = 0; n < sec.enter; n++) {
      const t = n / sec.enter;
      pushSegment(easeIn(0, sec.curve, t),
        easeInOut(startY, endY, n / total), easeInOut(startY, endY, (n + 1) / total));
    }
    for (let n = 0; n < sec.hold; n++) {
      const k = sec.enter + n;
      pushSegment(sec.curve,
        easeInOut(startY, endY, k / total), easeInOut(startY, endY, (k + 1) / total));
    }
    for (let n = 0; n < sec.leave; n++) {
      const k = sec.enter + sec.hold + n;
      const t = n / sec.leave;
      pushSegment(easeInOut(sec.curve, 0, t),
        easeInOut(startY, endY, k / total), easeInOut(startY, endY, (k + 1) / total));
    }
    y = endY;
  }

  // Close the loop vertically: ease the last stretch back to y = 0 so the
  // start straight joins smoothly onto the final corner.
  const tail = Math.min(60, segments.length >> 2);
  for (let i = 0; i < tail; i++) {
    const seg = segments[segments.length - tail + i];
    const t = (i + 1) / tail;
    seg.p2.world.y = seg.p2.world.y * (1 - t * t);
    if (i + 1 < tail) segments[segments.length - tail + i + 1].p1.world.y = seg.p2.world.y;
  }
  segments[segments.length - 1].p2.world.y = 0;

  decorateSegments(def, segments, rng);
  return { def, segments, length: segments.length * SEGMENT_LENGTH };
}

// Roadside scenery, item-box rows, boost pads and overhead strings.
function decorateSegments(def, segments, rng) {
  const kinds = def.theme.scenery;
  const n = segments.length;
  for (let i = 0; i < n; i++) {
    const seg = segments[i];

    // Overhead festival strings every 14 segments (not on the grid).
    if (i % 14 === 6 && i > 20) seg.overhead = true;

    // Item-box rows: three glowing crates across the road.
    if (i % 64 === 30 && i > 40) {
      seg.itemBoxes = [-0.62, 0, 0.62].map((offset) => ({ offset, active: true, respawnAt: 0 }));
    }

    // Boost pads on straighter stretches.
    if (i % 97 === 52 && Math.abs(seg.curve) < 2.2) seg.boostPad = true;

    // Scenery: denser near the start (grandstands), sparser on fast bends.
    const nearStart = i < 26 || i > n - 26;
    if (i % 3 === 0 || nearStart) {
      const side = rng() < 0.5 ? -1 : 1;
      const kind = nearStart && i % 9 === 0
        ? 'grandstand'
        : kinds[Math.floor(rng() * kinds.length)];
      seg.sprites.push({
        kind,
        // Grandstands sit well back so they frame the road, not block it.
        offset: side * (kind === 'grandstand' ? 3.6 + rng() * 1.6 : 1.9 + rng() * 2.1),
        scale: 0.85 + rng() * 0.7,
        flip: rng() < 0.5,
        hue: rng(),
      });
    }
    if (i % 9 === 4) {
      const side = rng() < 0.5 ? -1 : 1;
      const kind = kinds[Math.floor(rng() * kinds.length)];
      seg.sprites.push({
        kind,
        offset: side * (kind === 'grandstand' ? 4.2 + rng() * 1.6 : 2.8 + rng() * 2.4),
        scale: 1.1 + rng() * 0.9,
        flip: rng() < 0.5,
        hue: rng(),
      });
    }
    // Crowd barriers / marker posts hugging the curbs.
    if (i % 6 === 0) {
      seg.sprites.push({ kind: 'marker', offset: -1.28, scale: 1, flip: false, hue: rng() });
      seg.sprites.push({ kind: 'marker', offset: 1.28, scale: 1, flip: true, hue: rng() });
    }
  }
}

export function segmentAt(track, z) {
  const n = track.segments.length;
  const idx = ((Math.floor(z / SEGMENT_LENGTH) % n) + n) % n;
  return track.segments[idx];
}

export function wrapDistance(track, z) {
  const L = track.length;
  return ((z % L) + L) % L;
}

// Shortest signed gap from a to b along the loop (for nearby-kart checks).
export function loopGap(track, a, b) {
  const L = track.length;
  let d = (b - a) % L;
  if (d > L / 2) d -= L;
  if (d < -L / 2) d += L;
  return d;
}

export function curveAhead(track, z, segmentsAhead) {
  let sum = 0;
  for (let i = 0; i < segmentsAhead; i++) {
    sum += segmentAt(track, z + i * SEGMENT_LENGTH).curve;
  }
  return clamp(sum / segmentsAhead, -6, 6);
}
