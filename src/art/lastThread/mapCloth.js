// mapCloth.js — what the end of the last battle lays on the map: the cloth over it, the hole it
// leaves, and the water that fills the hole (ui/lastThread/MapEnding.js). Each painter returns
// { w, h, px } at two texels to a map pixel, like the map's own traced sprites; clear is 0.
// Pure: no Phaser, no canvas, no random numbers.

import { clamp, mix, rgb, scale } from './pixelKit.js';

/** One length of cloth for each lord, in the order they hang at camp. */
const LENGTHS = [
  rgb(122, 34, 38),
  rgb(44, 62, 104),
  rgb(150, 86, 38),
  rgb(104, 104, 112),
  rgb(84, 90, 46),
  rgb(34, 92, 92),
  rgb(84, 50, 104),
];
const GOLD = rgb(236, 184, 84);
const DARK = rgb(20, 14, 24);

const hash = (x, y) => {
  const v = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return v - Math.floor(v);
};

/** Side of the cloth in map pixels: over a body three tiles wide, with its corners pulled out. */
export const CLOTH_SPAN = 128;

/** Square, its sides drawn in toward the middle and its corners tied; open over the eye. */
export function paintCloth() {
  const n = CLOTH_SPAN * 2;
  const px = new Uint32Array(n * n);
  const c = (n - 1) / 2;
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const u = (x - c) / c;
      const v = (y - c) / c;
      const [a, b] = [Math.abs(u), Math.abs(v)];
      const far = Math.max(a, b) || 1e-6;
      const near = Math.min(a, b) / far;
      const edge = 0.76 + 0.24 * near ** 3 + 0.012 * Math.sin((u - v) * 21);
      if (far > edge) continue;
      // The gap is an eye's own shape, a tile high and two wide.
      const lid = 0.33 * Math.cos(clamp(a / 0.52, 0, 1) * (Math.PI / 2)) ** 0.8;
      const open = a < 0.52 ? b / Math.max(0.001, lid) : 9;
      if (open < 1) continue;
      const i = y * n + x;
      const out = a / 1.25 + b;
      const band = Math.floor(out * 9.5);
      let ink = LENGTHS[((band % 7) + 7) % 7];
      const within = out * 9.5 - band;
      // Twisted cord: a lit strand and a dark one, turning.
      const strand = (x + (u * v > 0 ? y : n - y)) >> 1;
      ink = scale(ink, strand % 4 === 0 ? 1.34 : strand % 4 === 2 ? 0.74 : 1);
      if (within < 0.16) ink = scale(ink, 0.5);
      // It hangs from a round back: lit from above, dark where it falls away, in folds.
      const turn = Math.atan2(v, u);
      const round = 1.12 - 0.5 * far ** 2 - 0.16 * v;
      const fold = 1 + 0.2 * Math.sin(turn * 9 + far * 4) * clamp((far - 0.35) * 2, 0, 1);
      ink = scale(ink, round * fold);
      if (open < 1.22 && a < 0.52) ink = open < 1.1 ? GOLD : mix(ink, DARK, 0.55);
      if (edge - far < 0.018) ink = mix(ink, GOLD, 0.7);
      px[i] = ink;
    }
  return { w: n, h: n, px };
}

/** The bed it lay in: a hole with straight stone sides, the far one showing. `span` map pixels. */
export function paintPit(span) {
  const n = span * 2;
  const px = new Uint32Array(n * n);
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const side = Math.min(x, n - 1 - x, n - 1 - y);
      const wall = 34;
      let ink;
      if (y < wall) {
        // The far wall, in courses, going down into the dark.
        const course = Math.floor(y / 9);
        const joint = y % 9 === 0 || (x + course * 13) % 26 === 0;
        ink = mix(rgb(78, 66, 92), rgb(20, 14, 30), y / wall);
        ink = scale(ink, (joint ? 0.55 : 1) * (0.86 + 0.22 * hash(x >> 2, y >> 1)));
        if (y < 2) ink = rgb(122, 104, 128);
      } else {
        const d = clamp((y - wall) / 30, 0, 1);
        ink = mix(rgb(12, 8, 20), rgb(30, 22, 42), d * (0.5 + 0.5 * hash(x >> 2, y >> 2)));
        if ((x >> 1) % 23 === 0 || (y >> 1) % 19 === 0) ink = scale(ink, 0.7);
      }
      if (side < 6) ink = scale(ink, 0.3 + side * 0.1);
      if (n - 1 - y < 3) ink = rgb(64, 54, 78);
      px[y * n + x] = ink;
    }
  return { w: n, h: n, px };
}

/** One tile of the lake come in over the hole, `at` its place in the three by three. */
export function paintWater(tile, [col, row], beat) {
  const n = tile * 2;
  const px = new Uint32Array(n * n);
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const X = x + col * n;
      const Y = y + row * n;
      const long = Math.sin(Y * 0.31 + Math.sin(X * 0.045 + beat * 1.3) * 2.1 + beat * 0.9);
      const short = Math.sin(X * 0.17 - Y * 0.52 + beat * 2.1 + hash(0, Y >> 2) * 6);
      let ink = mix(rgb(34, 24, 58), rgb(62, 42, 96), 0.5 + 0.5 * long);
      if (long > 0.72 && short > 0.1) ink = rgb(126, 92, 158);
      if (long > 0.93 && short > 0.62) ink = rgb(206, 168, 206);
      if (long < -0.86) ink = rgb(22, 14, 42);
      px[y * n + x] = ink;
    }
  return { w: n, h: n, px };
}
