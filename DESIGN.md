# Lantern Loop Grand Prix — Design System

Dusk-festival identity: a kart racer that always feels like golden hour
turning into lantern-lit night. Every surface is procedural canvas art;
this document is the token sheet the code implements in
`game/src/palette.js`.

## Palette

| Token | Hex | Role |
| --- | --- | --- |
| indigo-deep | `#1b1440` | Sky top, panel base, ink |
| indigo-night | `#120d2e` | Page background, vignette |
| ember | `#ff8a3d` | Sunset, primary buttons, player kart |
| lantern-amber | `#ffc94d` | Accents, item crates, highlights |
| amber-soft | `#ffe3a3` | Glows, boost streaks |
| teal | `#2ec4b6` | Secondary accent, lap counter, boost pads |
| coral | `#ef476f` | Danger, boost state, rival accents |
| cream | `#fff6e5` | Primary text on dark |
| cream-dim | `#e8dcc4` | Secondary text on dark |
| asphalt | `#3a3f5c` | Road surface |
| curb-red | `#d64550` | Rumble strips (alternates with cream) |

Per-circuit skies reuse the same accent family: Lantern Loop is
indigo → violet → ember; Frostpine Pass is navy → teal with aurora
ribbons; Coral Coast is deep blue → teal → peach. Accents (amber, coral,
teal) stay constant so the HUD reads identically on every track.

## Contrast rules

- Cream `#fff6e5` text only on indigo panels (`rgba(24,17,58,0.82)`) or
  dark sky — never on the road or ground.
- Amber is an accent (labels, borders, numbers that matter), never body
  text on a light ground.
- Every HUD panel carries a 2px amber border at 55% alpha so panels stay
  legible over bright scenery.
- Racer liveries pair a saturated body with a contrasting trim and
  helmet so karts are distinguishable at distance and in the minimap.

## Typography

- Family: `"Trebuchet MS", "Segoe UI", system-ui, sans-serif` (system
  fonts only — no network loads).
- Display: weight 900, tight, uppercase for titles and banners.
- HUD numbers: weight 900 at 46–54px (position, speed); labels weight
  700 at 13–15px uppercase amber.
- Body/menu text: weight 600–700 at 15–21px cream.

## HUD rules

- Position + lap top-left; standings tower beneath it; clock, best lap
  and minimap top-right; item slot bottom-left; speedometer bottom-right.
- The centre of the screen stays clear for racing; banners appear in the
  upper third and fade within ~2 seconds.
- Item slot always shows state: dashed empty, spinning roulette, held
  item with name and use hint, or active shield.
- Speedometer arc turns coral while boosting; drift state is labelled
  (DRIFTING / DRIFT READY / DRIFT MAX) above the dial.

## Scene composition

- Pseudo-3D chase camera; the player kart is large in the lower centre
  (~29% of screen width) so cover screenshots read as racing instantly.
  The countdown camera pulls back so the whole staggered grid and the
  gantry fit; name plates hide until GO so they never fight the sign.
- Overhead lantern strings every 10 segments, crowd rows behind the
  barriers, market stalls, pennant poles and grandstands dress both
  verges; a chequered start gantry anchors the lap.
- The road carries worn tyre tracks, skid arcs on the bends, glowing
  amber/teal edge strips and a festival runoff carpet beyond the curbs.
- Item crates are glowing amber diamonds with a coral star, floating
  and spinning — readable from several kart-lengths away, never on the
  start straight and never looming over the camera.
- Fireworks bloom on offset cycles and sky lanterns drift up over
  every circuit; fog colour matches each sky's horizon so distant road
  melts into the sunset instead of popping.

## Motion

- Fixed 60 Hz simulation; rendering interpolates nothing it does not
  need to — karts bounce and roll into drifts (camera rolls with them),
  lanterns sway, crates bob and spin, crowd rows wave, confetti falls
  on the finish.
- Boost adds exhaust flames, radial speed lines and a coloured
  underglow; drift sparks and underglow go blue → orange → violet
  across the three mini-turbo tiers, with tyre-smoke puffs; slipstream
  charging shows wind streaks and a HUD meter before the tow fires.
