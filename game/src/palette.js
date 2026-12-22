// palette.js — Lantern Loop Grand Prix visual identity tokens.
// Dusk-festival identity: deep indigo night, ember orange, lantern amber,
// teal and coral accents, cream text on dark translucent HUD panels.
// Contrast rule: cream (#fff6e5) text only on indigo panels or sky-dark
// areas; amber is an accent, never body text on a light ground.

export const INK = {
  indigoDeep: '#1b1440',
  indigoNight: '#120d2e',
  indigoPanel: 'rgba(24,17,58,0.82)',
  indigoPanelSoft: 'rgba(24,17,58,0.62)',
  ember: '#ff8a3d',
  amber: '#ffc94d',
  amberSoft: '#ffe3a3',
  teal: '#2ec4b6',
  coral: '#ef476f',
  cream: '#fff6e5',
  creamDim: '#e8dcc4',
  asphalt: '#3a3f5c',
  asphaltDark: '#333857',
  curbRed: '#d64550',
  curbCream: '#f4ead2',
  shadow: 'rgba(10,6,32,0.45)',
};

export const FONT = {
  display: '"Trebuchet MS", "Segoe UI", system-ui, sans-serif',
  heavy: (px) => `900 ${px}px "Trebuchet MS", "Segoe UI", system-ui, sans-serif`,
  bold: (px) => `700 ${px}px "Trebuchet MS", "Segoe UI", system-ui, sans-serif`,
  body: (px) => `600 ${px}px "Trebuchet MS", "Segoe UI", system-ui, sans-serif`,
};

// The eight festival racers. The player is always index 0 ("You").
// skill / aggression drive the AI; lane is each driver's preferred offset.
export const RACER_DEFS = [
  { name: 'You',      body: '#ff8a3d', trim: '#ffc94d', helmet: '#ef476f', suit: '#1b1440', number: 7,  skill: 0,    aggression: 0,    lane: 0 },
  { name: 'Mira',     body: '#2ec4b6', trim: '#fff6e5', helmet: '#ffc94d', suit: '#123a4a', number: 3,  skill: 0.96, aggression: 0.7,  lane: -0.35 },
  { name: 'Kaito',    body: '#ef476f', trim: '#1b1440', helmet: '#fff6e5', suit: '#3d1030', number: 11, skill: 0.93, aggression: 0.9,  lane: 0.4 },
  { name: 'Pippa',    body: '#ffc94d', trim: '#ef476f', helmet: '#2ec4b6', suit: '#4a2c10', number: 5,  skill: 0.9,  aggression: 0.5,  lane: -0.55 },
  { name: 'Rocco',    body: '#7b5cff', trim: '#ffc94d', helmet: '#ff8a3d', suit: '#241447', number: 9,  skill: 0.87, aggression: 0.85, lane: 0.55 },
  { name: 'Suki',     body: '#4cc9f0', trim: '#ef476f', helmet: '#fff6e5', suit: '#10304a', number: 2,  skill: 0.84, aggression: 0.45, lane: -0.2 },
  { name: 'Barnaby',  body: '#8ac926', trim: '#1b1440', helmet: '#ffc94d', suit: '#24400f', number: 14, skill: 0.8,  aggression: 0.6,  lane: 0.25 },
  { name: 'Noor',     body: '#f4ead2', trim: '#2ec4b6', helmet: '#7b5cff', suit: '#3a2c14', number: 6,  skill: 0.77, aggression: 0.4,  lane: -0.45 },
];

// Original item set. `kind` drives the effect code in race.js.
export const ITEM_DEFS = {
  pepper:  { id: 'pepper',  name: 'Turbo Pepper',  kind: 'boost',  blurb: 'A fiery burst of speed' },
  triple:  { id: 'triple',  name: 'Triple Peppers', kind: 'boost3', blurb: 'Three boosts, one at a time' },
  shield:  { id: 'shield',  name: 'Bubble Shield', kind: 'shield', blurb: 'Blocks one hit or slick' },
  slick:   { id: 'slick',   name: 'Slick Pod',     kind: 'drop',   blurb: 'Drops a slippery pod behind you' },
  seeker:  { id: 'seeker',  name: 'Seeker Spark',  kind: 'seek',   blurb: 'Homes in on the kart ahead' },
};
export const ITEM_IDS = Object.keys(ITEM_DEFS);

// Championship points for places 1..8.
export const POINTS_TABLE = [15, 12, 10, 8, 6, 4, 2, 1];

export function ordinal(n) {
  const s = ['th', 'st', 'nd', 'rd'];
  const v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
}

export function formatRaceTime(seconds) {
  if (!Number.isFinite(seconds) || seconds < 0) return '--:--.---';
  const m = Math.floor(seconds / 60);
  const s = seconds - m * 60;
  return `${m}:${s.toFixed(3).padStart(6, '0')}`;
}

export function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
export function lerp(a, b, t) { return a + (b - a) * t; }

// Deterministic RNG so screenshot staging and tests are reproducible.
export function mulberry32(seed) {
  let a = (seed >>> 0) || 1;
  return function next() {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
