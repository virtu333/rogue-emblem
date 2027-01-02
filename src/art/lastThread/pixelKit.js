// pixelKit.js — drawing into one 480x270 picture, whole pixels only: the last thread's scenes
// (docs/specs/last-thread.md). A picture is a Uint32Array of RGBA pixels; a plate is
// { w, h, px } of the same, 0 where it is clear. Everything fades and dims through ordered
// dithering, as the game's other living pictures do. Pure: no DOM, no Phaser, no Math.random.

import { bayer, clamp, smooth } from '../keyart/plateKit.js';

export const W = 480;
export const H = 270;
export { bayer, clamp, smooth };

/** 0..1 as `t` goes from `a` to `b`. */
export const ramp = (t, a, b) => clamp((t - a) / (b - a), 0, 1);
/** The same with a soft start and stop. */
export const ease = (t, a = 0, b = 1) => smooth(a, b, t);
export const lerp = (a, b, p) => a + (b - a) * p;

export const rgb = (r, g, b) => ((255 << 24) | (b << 16) | (g << 8) | r) >>> 0;
const R = (c) => c & 255;
const G = (c) => (c >>> 8) & 255;
const B = (c) => (c >>> 16) & 255;
export const luma = (c) => R(c) * 0.3 + G(c) * 0.59 + B(c) * 0.11;
export const scale = (c, k) =>
  rgb(Math.min(255, R(c) * k) | 0, Math.min(255, G(c) * k) | 0, Math.min(255, B(c) * k) | 0);
export const mix = (a, b, k) =>
  rgb(
    (R(a) + (R(b) - R(a)) * k) | 0,
    (G(a) + (G(b) - G(a)) * k) | 0,
    (B(a) + (B(b) - B(a)) * k) | 0,
  );

const field = (p) => (typeof p === 'function' ? p : () => p);

/** A plate under the picture's window, its corner at (ox, oy); past its edge the edge goes on. */
export function copy(f, plate, ox = 0, oy = 0) {
  const { w, h, px } = plate;
  ox = Math.round(ox);
  oy = Math.round(oy);
  for (let y = 0; y < H; y++) {
    const row = clamp(y + oy, 0, h - 1) * w;
    if (ox >= 0 && ox + W <= w) f.set(px.subarray(row + ox, row + ox + W), y * W);
    else for (let x = 0; x < W; x++) f[y * W + x] = px[row + clamp(x + ox, 0, w - 1)];
  }
}

export const fill = (f, c) => f.fill(c);

/** Another plate over it where `p` (0..1, or p(x, y)) has passed the dither. */
export function dissolve(f, plate, p, ox = 0, oy = 0) {
  if (typeof p === 'number') {
    if (p <= 0) return;
    if (p >= 1) return void copy(f, plate, ox, oy);
  }
  const at = field(p);
  const { w, h, px } = plate;
  ox = Math.round(ox);
  oy = Math.round(oy);
  for (let y = 0, i = 0; y < H; y++) {
    const row = clamp(y + oy, 0, h - 1) * w;
    for (let x = 0; x < W; x++, i++)
      if (at(x, y) > bayer(x, y)) f[i] = px[row + clamp(x + ox, 0, w - 1)];
  }
}

/** Darken to `k` of itself in dithered steps. */
export function dim(f, k, steps = 8) {
  if (k === 1) return;
  const at = field(k);
  for (let y = 0, i = 0; y < H; y++)
    for (let x = 0; x < W; x++, i++) {
      const v = Math.floor(clamp(at(x, y), 0, 1) * steps + bayer(x, y)) / steps;
      if (v < 1) f[i] = v <= 0 ? 0xff000000 : scale(f[i], v);
    }
}

/** Toward a colour by `k`, dithered (a flash, deep water). */
export function wash(f, c, k, steps = 10) {
  const at = field(k);
  for (let y = 0, i = 0; y < H; y++)
    for (let x = 0; x < W; x++, i++) {
      const v = Math.floor(clamp(at(x, y), 0, 1) * steps + bayer(x, y)) / steps;
      if (v > 0) f[i] = mix(f[i], c, v);
    }
}

export function dot(f, x, y, c, k = 1) {
  x = Math.round(x);
  y = Math.round(y);
  if (x < 0 || y < 0 || x >= W || y >= H) return;
  const i = y * W + x;
  f[i] = k >= 1 ? c : mix(f[i], c, k);
}

/**
 * A cut-out with its corner at (x, y). `shade` turns each of its pixels; `p` shows it in part
 * (dithered); `clip(x, y)` says where it may be drawn.
 */
export function put(f, cut, x, y, { flip = false, shade = null, p = 1, clip = null } = {}) {
  const { w, h, px } = cut;
  x = Math.round(x);
  y = Math.round(y);
  for (let j = Math.max(0, -y); j < h && y + j < H; j++)
    for (let i = Math.max(0, -x); i < w && x + i < W; i++) {
      const c = px[j * w + (flip ? w - 1 - i : i)];
      if (!c || (p < 1 && p <= bayer(x + i, y + j)) || (clip && !clip(x + i, y + j))) continue;
      f[(y + j) * W + x + i] = shade ? shade(c, x + i, y + j) : c;
    }
}

/** A cut-out drawn smaller or larger about the point (x, y) of its own (ax, ay). */
export function putScaled(f, cut, x, y, ax, ay, sx, sy = sx, { shade = null, p = 1 } = {}) {
  const x0 = Math.max(0, Math.floor(x - ax * sx));
  const y0 = Math.max(0, Math.floor(y - ay * sy));
  const x1 = Math.min(W, Math.ceil(x + (cut.w - ax) * sx));
  const y1 = Math.min(H, Math.ceil(y + (cut.h - ay) * sy));
  for (let j = y0; j < y1; j++) {
    const v = Math.floor((j + 0.5 - y) / sy + ay);
    if (v < 0 || v >= cut.h) continue;
    for (let i = x0; i < x1; i++) {
      const u = Math.floor((i + 0.5 - x) / sx + ax);
      const c = u < 0 || u >= cut.w ? 0 : cut.px[v * cut.w + u];
      if (c && p > bayer(i, j)) f[j * W + i] = shade ? shade(c, i, j) : c;
    }
  }
}

/** Its reflection: upside down below `foot`, dark, and moving with the water. */
export function reflect(f, cut, x, foot, t, { flip = false, k = 0.5, p = 1, shade = null } = {}) {
  const { w, h, px } = cut;
  x = Math.round(x);
  foot = Math.round(foot);
  for (let j = 0; j < h && foot + j < H; j++) {
    const y = foot + j;
    if (y < 0) continue;
    const d = Math.round(
      1.2 * Math.sin(y * 1.7 + t * 2.6) * Math.sin(y * 0.37 - t * 1.3) * Math.min(1, j / 20),
    );
    for (let i = 0; i < w; i++) {
      const c = px[(h - 1 - j) * w + (flip ? w - 1 - i : i)];
      const q = x + i + d;
      if (!c || q < 0 || q >= W || p <= bayer(q, y)) continue;
      const at = y * W + q;
      f[at] = shade ? shade(c, f[at], j / h) : mix(f[at], scale(c, 0.7), k);
    }
  }
}

/** One ring on water seen at a slant. */
export function ring(f, cx, cy, r, k, c, slant = 0.34) {
  if (r <= 1 || k <= 0) return;
  const n = Math.ceil(r * 5);
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    const x = Math.round(cx + Math.cos(a) * r);
    const y = Math.round(cy + Math.sin(a) * r * slant);
    if (k > bayer(x, y)) dot(f, x, y, c, 0.6);
  }
}

/** A soft light about a point, in the picture's own colours. */
export function glow(f, cx, cy, r, c, k) {
  for (let y = Math.max(0, Math.floor(cy - r)); y < Math.min(H, cy + r); y++)
    for (let x = Math.max(0, Math.floor(cx - r)); x < Math.min(W, cx + r); x++) {
      const d = Math.hypot(x - cx, y - cy) / r;
      if (d >= 1) continue;
      const v = Math.floor((1 - d) ** 2 * k * 8 + bayer(x, y)) / 8;
      if (v > 0) f[y * W + x] = mix(f[y * W + x], c, v);
    }
}

/**
 * A thread: `at(q)` is its point for q in 0..1, drawn between `from` and `to`. `c` is its
 * colour, with a darker edge under it; `clip(x, y)` says where it shows.
 */
export function thread(f, at, { from = 0, to = 1, c, edge = null, n = 420, clip = null, k = 1 }) {
  let px = NaN;
  let py = NaN;
  const under = edge ?? scale(c, 0.5);
  for (let i = 0; i <= n; i++) {
    const q = lerp(from, to, i / n);
    const [fx, fy] = at(q);
    const x = Math.round(fx);
    const y = Math.round(fy);
    if (x === px && y === py) continue;
    px = x;
    py = y;
    if (clip && !clip(x, y)) continue;
    dot(f, x + 1, y + 1, under, 0.6 * k);
    dot(f, x, y, c, k);
  }
}

/** Two bends between two points. */
export const curve = (p0, p1, p2, p3) => (q) => {
  const s = 1 - q;
  const a = s * s * s;
  const b = 3 * s * s * q;
  const c = 3 * s * q * q;
  const d = q * q * q;
  return [
    a * p0[0] + b * p1[0] + c * p2[0] + d * p3[0],
    a * p0[1] + b * p1[1] + c * p2[1] + d * p3[1],
  ];
};

/** Water from row `y0` down moves sideways in whole pixels. */
export function shimmer(f, y0, t, amp = 1.2, keep = null) {
  const row = new Uint32Array(W);
  for (let y = Math.max(0, Math.round(y0)); y < H; y++) {
    const d = Math.round(
      amp * Math.sin(y * 1.7 + t * 2.6) * Math.sin(y * 0.37 - t * 1.3) * clamp((y - y0) / 30, 0, 1),
    );
    if (!d) continue;
    row.set(f.subarray(y * W, y * W + W));
    for (let x = 0; x < W; x++)
      if (!keep || !keep(x, y)) f[y * W + x] = row[clamp(x - d, 0, W - 1)];
  }
}

/** One frame out of a sheet of them, `cols` across. */
export function sheetFrame(f, sheet, index, cols) {
  const x0 = (index % cols) * W;
  const y0 = Math.floor(index / cols) * H;
  for (let y = 0; y < H; y++)
    f.set(sheet.px.subarray((y0 + y) * sheet.w + x0, (y0 + y) * sheet.w + x0 + W), y * W);
}

/** A cut-out taken from a larger plate. */
export function cutOf(plate, [x, y, w, h]) {
  const px = new Uint32Array(w * h);
  for (let j = 0; j < h; j++)
    px.set(plate.px.subarray((y + j) * plate.w + x, (y + j) * plate.w + x + w), j * w);
  return { w, h, px };
}
