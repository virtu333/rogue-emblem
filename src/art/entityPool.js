// entityPool.js — the black water the Entity lies in, as the map shows it (ui/EntityPool.js). The
// picture of its eye has that water at its foot (bossPictureKinds.js EyePicture), so the floor
// round its body is under a shallow sheet of it, with smaller pools near by. A look only: the tiles
// keep their own terrain. Pure: no Phaser, no canvas, no random numbers but seeded ones.

import { clamp, mix, rgb } from './lastThread/pixelKit.js';

/** Texels to a map pixel, as the map's own traced sprites have. */
export const POOL_TEXELS = 2;
/** How far from the body the painting reaches, in tiles. */
export const POOL_REACH = 3;
export const POOL_BEATS = 3;

const DEEP = rgb(15, 12, 32);
const SHALLOW = rgb(33, 26, 58);
const SHEEN = rgb(78, 64, 122);
const GLINT = rgb(138, 110, 176);
const EMBER = rgb(214, 150, 62);
const LIP = rgb(5, 4, 9);

const hash = (x, y, s) => {
  let h = (x * 374761393 + y * 668265263 + s * 2246822519) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
const smooth = (t) => t * t * (3 - 2 * t);
function noise(x, y, size, s) {
  const [ix, iy] = [Math.floor(x / size), Math.floor(y / size)];
  const [tx, ty] = [smooth(x / size - ix), smooth(y / size - iy)];
  const top = hash(ix, iy, s) * (1 - tx) + hash(ix + 1, iy, s) * tx;
  const low = hash(ix, iy + 1, s) * (1 - tx) + hash(ix + 1, iy + 1, s) * tx;
  return top * (1 - ty) + low * ty;
}

/**
 * How deep the water is at each texel: 0 dry, up to 1. `isFloor(col, row)` is asked in tiles from
 * the painting's own corner; water lies on floor and under the body, and stops at everything else.
 * @param {{ tile: number, span: number, isFloor: (col: number, row: number) => boolean,
 *   seed?: number }} o  `span`: the body's side in tiles
 */
export function poolDepths({ tile, span, isFloor, seed = 1 }) {
  const tiles = span + 2 * POOL_REACH;
  const n = tiles * tile * POOL_TEXELS;
  const t = tile * POOL_TEXELS;
  const [a, b] = [POOL_REACH * t, (POOL_REACH + span) * t];
  // Smaller pools: at most one to a tile of the outer ring, in about one of six.
  const puddles = [];
  for (let row = 0; row < tiles; row++)
    for (let col = 0; col < tiles; col++) {
      const ring = Math.max(POOL_REACH - col, col - POOL_REACH - span + 1, POOL_REACH - row, row - POOL_REACH - span + 1); // prettier-ignore
      if (ring < 2 || !isFloor(col, row) || hash(col, row, seed + 7) > 0.2) continue;
      puddles.push({
        x: (col + 0.5) * t,
        y: (row + 0.5) * t,
        r: t * (0.3 + 0.3 * hash(col, row, seed + 9)),
      });
    }
  const depth = new Float32Array(n * n);
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const [col, row] = [Math.floor(x / t), Math.floor(y / t)];
      const body = x >= a && x < b && y >= a && y < b;
      if (!body && !isFloor(col, row)) continue;
      const out = Math.hypot(Math.max(a - x, 0, x - b), Math.max(a - y, 0, y - b)) / t;
      const ragged = (noise(x, y, t * 0.9, seed) - 0.5) * 1.3 + (noise(x, y, t * 0.28, seed + 1) - 0.5) * 0.34; // prettier-ignore
      let d = (1.15 + ragged - out) / 1.1;
      for (const { x: px, y: py, r } of puddles) {
        const far = Math.hypot((x - px) / 1.35, y - py) / r;
        if (far < 1.5) d = Math.max(d, (1 + ragged * 0.5 - far) * 0.7);
      }
      // At the painting's own edge it has always run dry.
      const rim = Math.min(x, y, n - 1 - x, n - 1 - y) / (t * 0.5);
      depth[y * n + x] = clamp(Math.min(d, rim), 0, 1);
    }
  return { n, depth };
}

/**
 * The colour of the water `d` deep at a texel of the painting: still, with short level dashes of
 * light that slide along their row, and few of them. `glow` (0 to 1) is how much of its eyes' light
 * reaches here: it lies on the water near it, and nowhere else.
 */
export function stillWater(x, y, beat, { d = 1, glow = 0 } = {}) {
  const ink = mix(SHALLOW, DEEP, clamp(d * 1.5, 0, 1));
  const line = y >> 1;
  if (hash(0, line, 21) >= 0.34) return ink;
  const period = 54 + Math.floor(70 * hash(1, line, 22));
  const dash = (x + Math.floor(period * hash(2, line, 23)) + beat * 5) % period;
  const long = 8 + 20 * hash(3, line, 24);
  if (dash >= long) return ink;
  if (hash(line, beat, 25) < 0.22) return glow > 0.2 ? EMBER : GLINT;
  return mix(ink, SHEEN, dash < 2 || dash > long - 3 ? 0.35 : 0.75);
}

/**
 * One of the pictures of it moving. Clear where it is dry; see-through where it is shallow.
 * `lit: false` once its eyes have gone.
 */
export function paintPool({ n, depth }, beat = 0, { lit: eyes = true } = {}) {
  const px = new Uint32Array(n * n);
  const at = (x, y) => (x < 0 || y < 0 || x >= n || y >= n ? 0 : depth[y * n + x]);
  const c = n / 2;
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const d = depth[y * n + x];
      if (d <= 0) continue;
      const edge = !at(x - 2, y) || !at(x + 2, y) || !at(x, y - 2) || !at(x, y + 2);
      const glow = eyes ? clamp(1.5 - Math.hypot(x - c, y - c) / (n * 0.24), 0, 1) : 0;
      let ink = stillWater(x, y, beat, { d, glow });
      let alpha = 0.66 + 0.3 * clamp(d * 2.2, 0, 1);
      if (edge) {
        // The near side catches light; the far side is in the floor's own shadow.
        const lit = !at(x, y + 2);
        ink = lit ? SHEEN : LIP;
        alpha = lit ? 0.85 : 0.7;
      }
      px[y * n + x] = ((Math.round(alpha * 255) << 24) | (ink & 0xffffff)) >>> 0;
    }
  return { w: n, h: n, px };
}
