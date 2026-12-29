// fallingSword.js — the Lieutenant's sword once he is gone (hallOfMirrors.js): it stands a
// moment on its point where he knelt, with nobody holding it; then it leans, falls toward us
// and to the right, and the water takes it from the point to the hilt and closes over it.
//
// One upright sprite, turned as a flat thing in space and seen from a little above the water,
// so the sword and its reflection meet where the blade goes in at every moment of the fall.
// `fall` 0 stands, 1 lies in the water; `sunk` runs 0 to 1 from the splash until the last ring
// is gone. Seeded by the caller, never Math.random.

import { bayer, clamp, makeNoise, smooth } from './plateKit.js';
import { rgbOf, toward, u32 } from './pixelColor.js';

/** From the splash to still water. */
export const SINK_MS = 2000;
/** The part of the fall after which the blade is in the water. */
export const STRIKES = 0.95;

const AWAY = (40 * Math.PI) / 180; // it falls to the right, and this much toward us
const FLAT = 0.3; // how flat the water lies: a circle on it is this high
const DEEP = 11.7; // how far its point is under water (large plates' px)
const GATHERS = 4.4; // it leans slowly, then all at once
const LEAN = Math.cosh(GATHERS) - 1;
const DUSK = [58, 36, 74]; // the water's own dark
const COS = Math.cos(AWAY);
const SIN = Math.sin(AWAY);

/** How far over it is, 0 to a right angle. */
const angleAt = (fall) => ((Math.cosh(GATHERS * fall) - 1) / LEAN) * (Math.PI / 2);

/**
 * @param {object} o
 * @param {{ w, h, px }} o.sprite  upright, its point at the bottom; 0 clear, i + 1 a color
 * @param {number} o.axis   the middle of its blade, in sprite px
 * @param {string[]} o.palette
 * @param {number} o.scale  this plate's px in one of the large plates'
 * @param {number[]} o.light  what the water throws up shines in this
 * @param {() => number} o.rng
 */
export function createFallingSword({ sprite, axis, palette, scale: k, light, rng }) {
  const colors = [null, ...palette.map(rgbOf)];
  const deep = DEEP * k;
  const long = sprite.h;
  const [lr, lg, lb] = light;
  const noise = makeNoise(Math.floor(rng() * 1e6));
  const drops = Array.from({ length: 52 }, (_, i) => ({
    a: long * (i % 3 ? 0.55 + rng() * 0.45 : 0.15 + rng() * 0.6), // most at the heavy end
    wait: rng() * 0.09,
    vx: (rng() - 0.42) * 70 * k,
    vz: (rng() - 0.35) * 60 * k,
    vy: (50 + rng() ** 1.6 * 130) * k,
    size: rng() < 0.45 ? 2 : 1,
  }));

  /** Every pixel the turned sprite covers: visit(i, color, height over the water, along). */
  function lay({ W, H, x: ox, y: oy, along, across, up, shift = null }, visit) {
    const [ax, ay] = along;
    const [cx, cy] = across;
    const det = ax * cy - ay * cx;
    const xs = [];
    const ys = [];
    for (const a of [0, long])
      for (const c of [-axis, sprite.w - axis]) {
        xs.push(ox + a * ax + c * cx);
        ys.push(oy + a * ay + c * cy);
      }
    const slack = shift ? 4 : 1;
    const x0 = Math.max(0, Math.floor(Math.min(...xs)) - slack);
    const x1 = Math.min(W - 1, Math.ceil(Math.max(...xs)) + slack);
    const y1 = Math.min(H - 1, Math.ceil(Math.max(...ys)) + 1);
    for (let y = Math.max(0, Math.floor(Math.min(...ys)) - 1); y <= y1; y++) {
      const dy = y + 0.5 - oy;
      const dx = 0.5 - ox + (shift ? shift(y) : 0);
      for (let x = x0; x <= x1; x++) {
        const a = ((x + dx) * cy - dy * cx) / det;
        const c = (ax * dy - ay * (x + dx)) / det;
        const row = Math.floor(long - a);
        const col = Math.floor(c + axis);
        if (row < 0 || col < 0 || row >= long || col >= sprite.w) continue;
        const color = sprite.px[row * sprite.w + col];
        if (color) visit(y * W + x, colors[color], a * up[0] + c * up[1] - deep, a);
      }
    }
  }

  /** The rings of the splash, as long as the sword was, and the water they lift and drop. */
  function rings(p, sunk) {
    const { px, W, H, x: ox, y: oy, water } = p;
    const fade = (1 - sunk) ** 1.4;
    const fronts = [0, 0.13, 0.27]
      .map((late) => sunk - late)
      .filter((age) => age > 0)
      .map((age) => (3 + 128 * age ** 0.72) * k);
    if (!fronts.length) return;
    const R = fronts[0] + 4 + 4 * k;
    const bx = long * COS;
    const bz = long * SIN;
    const x0 = Math.max(0, Math.floor(ox - R));
    const x1 = Math.min(W - 1, Math.ceil(ox + bx + R));
    const y0 = Math.max(0, Math.floor(oy - R * FLAT));
    const y1 = Math.min(H - 1, Math.ceil(oy + (bz + R) * FLAT));
    if (y1 < y0) return;
    const top = Math.max(0, y0 - 2);
    const was = px.slice(top * W, Math.min(H, y1 + 3) * W);
    const rows = was.length / W;
    for (let y = y0; y <= y1; y++)
      for (let x = x0; x <= x1; x++) {
        if (!water(x, y)) continue;
        const gx = x - ox;
        const gz = (y - oy) / FLAT;
        const f = clamp((gx * bx + gz * bz) / (long * long), 0, 1);
        const ux = gx - f * bx;
        const uz = gz - f * bz;
        const d = Math.hypot(ux, uz);
        if (d > R || d < 0.5) continue;
        const thin = Math.hypot(ux / d, uz / d / FLAT) * 0.55; // half a pixel, as it lies here
        const round = Math.atan2(uz, ux) + f * 4; // where along the ring
        const i = y * W + x;
        let crest = 0;
        let dip = 0;
        fronts.forEach((r, n) => {
          // No ring is even: it bulges, and wears through in places first.
          const e = d - r - (noise.n1(round * 1.7 + n * 9) - 0.5) * Math.min(r * 0.5, 7 * k);
          const worn = noise.n1(round * 2.6 + n * 17) * 0.7 + noise.n1(round * 9 + n * 5) * 0.3;
          const stout = thin * (sunk < 0.12 && worn < 0.55 ? 1.8 : 1);
          if (Math.abs(e) < stout && worn < 0.14 + fade * (0.62 - n * 0.08)) crest = 1;
          else if (e < 0 && e > -26 * k) dip += Math.sin(e / (2.6 * k)) * (1 + e / (26 * k));
        });
        if (dip) px[i] = was[clamp(y - top + Math.round(dip * 1.8 * fade), 0, rows - 1) * W + x];
        // Dark behind the crest, so that it shows on bright water as on black.
        if (dip < -0.25) px[i] = toward(px[i], ...DUSK, Math.min(0.5, -dip * 0.62) * fade);
        if (crest) px[i] = toward(px[i], lr, lg, lb, 0.4 + 0.5 * fade);
      }
  }

  /** What it throws up, and the line of broken water where it lay down. */
  function splash({ px, W, H, x: ox, y: oy }, sunk) {
    const dot = (x, y, v) => {
      const i = Math.round(y) * W + Math.round(x);
      if (x >= 0 && Math.round(x) < W && y >= 0 && Math.round(y) < H) px[i] = toward(px[i], lr, lg, lb, v); // prettier-ignore
    };
    const shade = (x, y) => {
      const i = Math.round(y) * W + Math.round(x);
      if (x >= 0 && Math.round(x) < W && y >= 0 && Math.round(y) < H) px[i] = toward(px[i], ...DUSK, 0.45); // prettier-ignore
    };
    const seconds = (sunk * SINK_MS) / 1000;
    const foam = 1 - seconds / 0.34;
    if (foam > 0)
      for (let a = 0; a < long; a += 0.5) {
        const x = ox + a * COS;
        const y = oy + a * SIN * FLAT;
        if (bayer(Math.round(x), Math.round(y)) > foam * 1.2) continue;
        dot(x, y, 0.85);
        if (foam > 0.55) dot(x, y - 1, 0.6);
      }
    for (const q of drops) {
      const t = seconds - q.wait;
      const up = q.vy * t - 230 * k * t * t;
      if (t <= 0 || up < 0) continue;
      const x = ox + q.a * COS + q.vx * t;
      const y = oy + (q.a * SIN + q.vz * t) * FLAT - up;
      // (Two pixels by two, the lower ones in shade: seen before gold and before black.)
      for (let n = 0; n < q.size; n++) dot(x + n, y, 0.95);
      for (let n = 0; n < q.size; n++) shade(x + n, y + 1);
    }
  }

  return {
    /**
     * @param {object} p
     * @param {Uint32Array} p.px  the picture, W by H
     * @param {number} p.x  where the blade stands in the water, on the picture
     * @param {number} p.y
     * @param {number} p.fall
     * @param {number} p.sunk
     * @param {(y: number) => number} p.sway  how far the water moves this row of a reflection
     * @param {(x: number, y: number) => boolean} p.water
     */
    paint(p) {
      const { px, W, H, x, y, fall, sunk } = p;
      if (sunk > 0 && sunk < 1) rings(p, sunk);
      if (sunk < 1) {
        const angle = angleAt(fall);
        const s = Math.sin(angle);
        const c = Math.cos(angle);
        // On the water: along the blade, and along its guard; and how high each of them goes.
        const up = [c, -s * COS];
        const along = [s * COS, s * SIN * FLAT];
        const across = [c * COS * COS + SIN * SIN, (c - 1) * SIN * COS * FLAT];
        const box = { W, H, x, up };
        lay(
          {
            ...box,
            y: y - deep,
            along: [along[0], along[1] + up[0]],
            across: [across[0], across[1] + up[1]],
            shift: p.sway,
          },
          (i, [r, g, b], height) => {
            if (height > 0) px[i] = toward(px[i], r * 0.86, g * 0.8, b * 0.9, 0.8);
          },
        );
        // Under water it is seen only as it goes down.
        const seen = smooth(0.6, 0.97, angle / (Math.PI / 2)) * (1 - sunk) ** 2.2 * 0.72;
        const glint = (fall - 0.56) / 0.3; // light runs down the blade once as it turns
        lay(
          {
            ...box,
            y: y + deep + sunk * 9 * k,
            along: [along[0], along[1] - up[0]],
            across: [across[0], across[1] - up[1]],
          },
          (i, [r, g, b], height, a) => {
            if (height <= 0) {
              if (seen > 0.04) px[i] = toward(px[i], r * 0.8, g * 0.75, b * 0.95, seen);
              return;
            }
            const lit = Math.abs(a / long - (1 - glint)) < 0.035 ? 0.42 : 0;
            px[i] = u32(r + (lr - r) * lit, g + (lg - g) * lit, b + (lb - b) * lit);
          },
        );
        // The water stands up a little round the blade.
        const reach = c > 0.12 ? deep / c : 0;
        if (reach && reach < long) {
          const cx = Math.round(x + reach * along[0]);
          const cy = Math.round(y + reach * along[1]);
          if (cy >= 0 && cy < H)
            for (const side of [-1, 1])
              for (let n = Math.round(3 * k) + 1; n <= Math.round(8 * k) + 1; n++) {
                const at = cx + side * n;
                if (at >= 0 && at < W) px[cy * W + at] = toward(px[cy * W + at], lr, lg, lb, 0.5);
              }
        }
      }
      if (sunk > 0 && sunk < 1) splash(p, sunk);
    },
  };
}
