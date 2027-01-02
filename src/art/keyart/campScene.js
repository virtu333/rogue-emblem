// campScene.js — the army's camp at nightfall, for Home Base: one painting (its plates come from
// tools/art/camp/build.py) and the few things in it that move: the fire, sparks, the far watch
// fires, the pennant, some stars, and the hollow sun, which hangs where the box leaves it sky.
//
// Pure Canvas2D, no Phaser and no Math.random: every frame is a function of the time. Each frame
// repaints only the boxes that move. Reduced motion shows one frozen frame.

import { CAMP_PLATES } from './campPlates.js';
import { PALETTE, clamp, hash2, mulberry32 } from './plateKit.js';

const S = CAMP_PLATES.side;
const { ember: EMBER, blood: BLOOD, ink: INK } = PALETTE;

export const CAMP_SIDE = S;
export const CAMP_FROZEN_TIME = 5200;

/** Where things are in the painting, in its own pixels. */
export const CAMP_PLACES = {
  /** The fire's foot, between the stones. */
  fire: { x: 281, y: 399 },
  /** The top of the pavilion's pole. */
  pole: { x: 365, y: 168 },
  watchFires: [
    { x: 124, y: 240 },
    { x: 506, y: 240 },
  ],
};
const FLAME_MS = 105;
const PENNANT_LEN = 38;

/**
 * The sun's corner when the painting is cut off above `top` (plate px): a little below the top of
 * what shows. In a wide box, which keeps only a strip of sky, the trees on the right reach that
 * high, so it hangs over the hills left of the pavilion instead.
 */
export function sunPlace(top = 0) {
  const { x, y } = CAMP_PLATES.sun;
  const low = Math.max(y, Math.round(top + 9));
  return low <= 100 ? { x, y: low } : { x: 292, y: Math.min(low, 150) };
}

/** The pennant at `t`: one column of cloth per pixel, as [x, y, w, h, colour]. */
export function pennantRects(t) {
  const { x, y } = CAMP_PLACES.pole;
  const out = [];
  for (let i = 0; i < PENNANT_LEN; i++) {
    const far = i / PENNANT_LEN;
    const phase = t * 0.0036 - i * 0.24;
    const top = y + Math.round(Math.sin(phase) * 3.2 * far + far * 3);
    const tall = Math.round(13 - far * 4);
    const slope = Math.cos(phase);
    const cloth = slope > 0.45 ? BLOOD[4] : slope > -0.45 ? BLOOD[3] : BLOOD[2];
    // The fly end is cut to two points.
    const notch = Math.max(0, Math.round((i - PENNANT_LEN * 0.68) * 0.5));
    const halves = notch
      ? [
          [top, Math.floor(tall / 2) - notch],
          [top + Math.ceil(tall / 2) + notch, Math.floor(tall / 2) - notch],
        ]
      : [[top, tall]];
    for (const [at, h] of halves) {
      if (h < 1) continue;
      out.push([x + 1 + i, at - 1, 1, h + 2, INK[1]], [x + 1 + i, at, 1, h, cloth]);
    }
  }
  return out;
}

const rng = mulberry32(4211);
const STARS = Array.from({ length: 46 }, () => ({
  x: Math.floor(rng() * S),
  y: Math.floor(rng() ** 1.3 * 130),
  rate: 0.5 + rng() * 1.3,
  phase: rng() * 6.28,
  bright: rng(),
}));
const SPARKS = Array.from({ length: 9 }, () => ({
  phase: rng(),
  drift: (rng() - 0.5) * 30,
  rate: 0.75 + rng() * 0.5,
}));

const FIRE_BOX = [CAMP_PLACES.fire.x - 34, CAMP_PLACES.fire.y - 128, 68, 130];
const PENNANT_BOX = [CAMP_PLACES.pole.x, CAMP_PLACES.pole.y - 6, PENNANT_LEN + 3, 28];

/** Everything small that moves, over the ground: [x, y, w, h, colour]. */
export function campRects(t, { top = 0 } = {}) {
  const out = [];
  const sun = sunPlace(top);
  for (const s of STARS) {
    const near = Math.abs(s.x - sun.x - 24) < 32 && Math.abs(s.y - sun.y - 25) < 32;
    if (near) continue;
    const lit = Math.sin(t * 0.0011 * s.rate + s.phase);
    const colour = lit > 0.7 ? INK[11] : s.bright > 0.6 ? INK[8] : INK[6];
    out.push([s.x, s.y, 1, 1, colour]);
  }
  const { fire } = CAMP_PLACES;
  for (const s of SPARKS) {
    const life = (t * 0.00036 * s.rate + s.phase) % 1;
    if (life > 0.85) continue;
    const x = Math.round(fire.x + s.drift * life + Math.sin(life * 10 + s.phase * 20) * 3);
    const y = Math.round(fire.y - 34 - life * 90);
    const big = life < 0.35 ? 2 : 1;
    out.push([x, y, 1, big, life < 0.3 ? EMBER[5] : life < 0.6 ? EMBER[4] : EMBER[3]]);
  }
  CAMP_PLACES.watchFires.forEach((f, i) => {
    const beat = hash2(Math.floor(t / 150), i, 9);
    out.push([f.x - 1, f.y - 5 - Math.round(beat * 3), 2, 4, beat > 0.5 ? EMBER[5] : EMBER[4]]);
    if (beat > 0.4) out.push([f.x + (beat > 0.7 ? 1 : -1), f.y - 11, 1, 1, EMBER[3]]);
  });
  out.push(...pennantRects(t));
  return out;
}

/**
 * The camp as something to draw: `render(ctx, timeMs)` in the painting's own pixels.
 * @param {{ ground: CanvasImageSource, flames: CanvasImageSource, sun: CanvasImageSource }} plates
 */
export function createCampScene(plates) {
  let top = 0;
  let whole = true;
  const ground = (ctx, x, y, w, h) => ctx.drawImage(plates.ground, x, y, w, h, x, y, w, h);
  return {
    /** The painting is cut off above `value` (plate px); the next frame is drawn whole. */
    setTop(value) {
      top = value;
      whole = true;
    },
    render(ctx, timeMs) {
      const t = Math.max(0, timeMs || 0);
      if (whole) {
        ground(ctx, 0, 0, S, S);
        const at = sunPlace(top);
        ctx.drawImage(plates.sun, at.x, at.y);
        whole = false;
      } else {
        ground(ctx, ...FIRE_BOX);
        ground(ctx, ...PENNANT_BOX);
        for (const f of CAMP_PLACES.watchFires) ground(ctx, f.x - 4, f.y - 14, 9, 15);
      }
      const { w, h, frames } = CAMP_PLATES.flames;
      const frame = Math.floor(t / FLAME_MS) % frames;
      const { fire } = CAMP_PLACES;
      ctx.drawImage(plates.flames, frame * w, 0, w, h, fire.x - w / 2, fire.y - h, w, h);
      for (const [x, y, rw, rh, colour] of campRects(t, { top })) {
        ctx.fillStyle = colour;
        ctx.fillRect(x, y, rw, rh);
      }
    },
  };
}
