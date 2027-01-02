// What the critical hits paint with: whole sprite pixels on a canvas, and numbers that are the
// same every time (never Math.random: that is the battle's dice).
export const cl = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
/** How far along t is between a and b, 0 to 1. */
export const seg = (t, a, b) => cl((t - a) / (b - a));
export const lerp = (a, b, k) => a + (b - a) * k;
export const ease = (k) => 1 - (1 - k) ** 3;
export const io = (k) => k * k * (3 - 2 * k);

/** A small generator of its own for each effect: the same seed, the same sparks. */
export function rng(s) {
  return () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296;
}

/** n grains of anything: four numbers each that say where, how high, how late and what colour. */
function grains(n, seed) {
  const r = rng(seed);
  return Array.from({ length: n }, () => [r(), r(), r(), r()]);
}
export const D1 = grains(34, 7);
export const D2 = grains(70, 31);
export const D3 = grains(46, 77);

export const EARTH = ['#d9c79a', '#8a7a52', '#f2e6c2'];
export const GROUND = ['#d9c79a', '#8a7a52', '#5f5638', '#f2e6c2'];

/** The path of an edge: thick and pale where the edge is, thin and dark where it was. */
export function arcs(ctx, cx, cy, rx, ry, a0, a1, { from, to }, width, colours) {
  for (let i = 0; i < 90; i++) {
    const v = i / 90;
    if (v < from || v > to) continue;
    const a = lerp(a0, a1, v);
    const k = (v - from) / (to - from || 1);
    const t = Math.max(1, Math.round(width * k));
    ctx.fillStyle = colours[Math.min(colours.length - 1, Math.floor((1 - k) * colours.length))];
    ctx.fillRect(
      Math.round(cx + Math.cos(a) * rx - t / 2),
      Math.round(cy + Math.sin(a) * ry - t / 2),
      t,
      t,
    );
  }
}

/** A glint: two crossed strokes. */
export function star(ctx, cx, cy, reach, thick = 2) {
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(Math.round(cx - reach), Math.round(cy - thick / 2), reach * 2 + 1, thick);
  ctx.fillRect(Math.round(cx - thick / 2), Math.round(cy - reach), thick, reach * 2 + 1);
}

/** What the ground throws up at `t0`. */
export function dust(ctx, x, y, q, t0, list, colours) {
  const s = q - t0;
  if (s < 0) return;
  for (const [a, b, d, e] of list) {
    const u = s / (220 + 260 * d);
    if (u > 1) continue;
    const r = Math.max(1, Math.round((2 + 3 * b) * (1 - u)));
    ctx.globalAlpha = 0.85 * (1 - u);
    ctx.fillStyle = colours[Math.floor(e * colours.length)];
    ctx.fillRect(
      Math.round(x + (a - 0.5) * 2 * (14 + 46 * ease(u))),
      Math.round(y - 2 - b * 20 * ease(u) - r / 2),
      r,
      r,
    );
  }
  ctx.globalAlpha = 1;
}

/** A ring that opens, lying on the ground (`flat` under 1) or facing us. */
export function ring(ctx, cx, cy, r, flat, alpha, colours) {
  ctx.globalAlpha = alpha;
  for (let n = 0; n < 90; n++) {
    const a = (n / 90) * 2 * Math.PI;
    ctx.fillStyle = colours[n % colours.length];
    ctx.fillRect(Math.round(cx + Math.cos(a) * r), Math.round(cy + Math.sin(a) * r * flat), 2, 2);
  }
  ctx.globalAlpha = 1;
}

/** The shadow of one who has left the ground. */
export function shade(ctx, cx, y, r, alpha) {
  ctx.fillStyle = '#0c1020';
  ctx.globalAlpha = alpha;
  for (let j = -Math.round(r * 0.3); j <= r * 0.3; j++) {
    const w = Math.round(r * Math.sqrt(Math.max(0, 1 - (j / (r * 0.3)) ** 2)));
    ctx.fillRect(Math.round(cx - w), Math.round(y - 2 + j), w * 2, 1);
  }
  ctx.globalAlpha = 1;
}

/** The blade's way round the myrmidon: its far half behind him, its near half in front. */
export function spinRing(ctx, q, cx, cy, front) {
  const k = seg(q, 205, 345);
  if (k <= 0 || k >= 1) return;
  const a1 = -2.6 + k * 8.2;
  const len = 3.6 * Math.sin(Math.PI * Math.min(1, k * 1.15 + 0.12));
  for (let i = 0; i < 150; i++) {
    const u = i / 150;
    const a = a1 - u * len;
    if (Math.sin(a) > 0 !== front) continue;
    const w = Math.max(1, Math.round(4 * (1 - u)));
    ctx.fillStyle = u < 0.3 ? '#ffffff' : u < 0.65 ? '#f6e3cf' : '#d79a86';
    ctx.fillRect(
      Math.round(cx + Math.cos(a) * 47),
      Math.round(cy + Math.sin(a) * 13),
      w,
      w > 2 ? 2 : 1,
    );
  }
}

const TURN = 2 * Math.PI;

/** What is drawn into a point before the blow: grains that spiral in, and the glint they make. */
export function gather(ctx, k, x, y, reach, colours, { list = D3, glint = 9, rate = 2.2 } = {}) {
  if (k <= 0 || k >= 1) return;
  for (const [a, , d, e] of list) {
    const u = (k * rate + d) % 1;
    if (k * rate + d < 0.4) continue;
    const r = reach * (1 - u) ** 1.3;
    const z = e < 0.3 ? 3 : e < 0.65 ? 2 : 1;
    ctx.globalAlpha = 0.3 + 0.7 * u;
    ctx.fillStyle = colours[Math.floor(e * colours.length)];
    ctx.fillRect(
      Math.round(x + Math.cos(a * TURN + u * 1.8) * r),
      Math.round(y + Math.sin(a * TURN + u * 1.8) * r),
      z,
      z,
    );
  }
  ctx.globalAlpha = 1;
  if (glint && k > 0.5) star(ctx, x, y, Math.round(glint * Math.sin((k - 0.5) * 2 * Math.PI)));
}

/** A bright bar from (x0, y0) to (x1, y1) that shoots out and then runs after itself. */
export function streak(ctx, u, [x0, y0], [x1, y1], width, [edge, core = '#ffffff']) {
  if (u <= 0 || u >= 1) return;
  const from = ease(seg(u, 0.25, 1));
  const to = ease(cl(u * 4.5));
  const n = Math.ceil(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)));
  const flat = Math.abs(x1 - x0) >= Math.abs(y1 - y0);
  for (const [share, colour] of [
    [1, edge],
    [0.5, core],
  ]) {
    ctx.fillStyle = colour;
    for (let i = Math.round(from * n); i < to * n; i++) {
      const k = i / n;
      const w = Math.round(width * share * (1 - u) * Math.min(1, 6 * k, 6 * (1 - k)) + 0.4);
      if (w < 1) continue;
      const x = Math.round(lerp(x0, x1, k) - (flat ? 0 : w / 2));
      const y = Math.round(lerp(y0, y1, k) - (flat ? w / 2 : 0));
      ctx.fillRect(x, y, flat ? 1 : w, flat ? w : 1);
    }
  }
}

/** The air a rider tears along: level lines that fall behind (x, y). */
export function rush(ctx, k, x, y, colours, { tall = 70, long = 130 } = {}) {
  if (k <= 0 || k >= 1) return;
  for (const [a, b, d, e] of D1.slice(0, 22)) {
    const u = (k * 2.4 + d) % 1;
    ctx.globalAlpha = 0.8 * Math.sin(u * Math.PI);
    ctx.fillStyle = colours[Math.floor(e * colours.length)];
    ctx.fillRect(Math.round(x - u * long), Math.round(y - a * tall), Math.round(6 + b * 18), 1);
  }
  ctx.globalAlpha = 1;
}

/** A cloud of smoke about (x, y), `s` ms after it went up. */
export function puff(ctx, s, x, y, colours = ['#eef1f7', '#aab2c4', '#6b7389']) {
  if (s < 0 || s > 420) return;
  for (const [a, b, d, e] of D2) {
    const u = s / (220 + 200 * d);
    if (u > 1) continue;
    const r = Math.round((3 + 6 * e) * (1 - u * u));
    const cx = Math.round(x + (a - 0.5) * (30 + 50 * ease(u)));
    const cy = Math.round(y - 8 - b * 52 - u * 16);
    ctx.globalAlpha = 0.9 * (1 - u * 0.7);
    ctx.fillStyle = colours[Math.floor(e * colours.length)];
    for (let j = -r; j <= r; j++) {
      const w = Math.round(Math.sqrt(r * r - j * j) + 0.3);
      ctx.fillRect(cx - w, cy + j, w * 2 + 1, 1);
    }
  }
  ctx.globalAlpha = 1;
}

/** The ground breaking open at (x, y): cracks that run out from it, and close again. */
export function cracks(ctx, q, t0, x, y, { reach = 1, lit = '#f3cb6c', stay = 260 } = {}) {
  const grown = seg(q, t0, t0 + 60);
  const o = 1 - seg(q, t0 + stay, t0 + stay + 160);
  if (grown <= 0 || o <= 0) return;
  ctx.globalAlpha = o;
  for (const [a, b, d, e] of D1.slice(0, 12)) {
    let [px, py] = [x, y - 2];
    ctx.fillStyle = e < 0.35 ? lit : '#2b2618';
    for (let i = 0; i < (8 + b * 16) * reach * grown; i++) {
      const way = a * TURN + Math.sin(i * 1.7 + d * 9) * 0.7;
      px += Math.cos(way) * 2;
      py += Math.sin(way) * 0.8;
      ctx.fillRect(Math.round(px), Math.round(py), 2, 1);
    }
  }
  ctx.globalAlpha = 1;
}

/** Spikes that stand up out of the ground: [[x, height, when]], over in `stay` ms. */
export function spikes(
  ctx,
  q,
  t0,
  y,
  list,
  { half = 4.5, lean = 0.006, mid = 66, stay = 200 } = {},
  [tip, lit, dark] = ['#f2e6c2', '#9a8a5e', '#4a4230'],
) {
  for (const [x, tall, late] of list) {
    const up = ease(seg(q, t0 + late, t0 + late + 80));
    const h = Math.round(tall * up * (1 - seg(q, t0 + stay + late, t0 + stay + 140 + late)));
    for (let i = 0; i < h; i++) {
      const w = Math.max(1, Math.round(half * 2 * (1 - i / tall)));
      const left = Math.round(x - w / 2 + (x - mid) * lean * i);
      ctx.fillStyle = i > h - 3 ? tip : dark;
      ctx.fillRect(left, Math.round(y + 1 - i), w, 1);
      ctx.fillStyle = i > h - 3 ? tip : lit;
      ctx.fillRect(left, Math.round(y + 1 - i), Math.max(1, w >> 2), 1);
    }
  }
}

/** A column of light standing on (x, y), `tall` high and `w` wide, in tones dark to light. */
export function column(ctx, q, x, y, tall, w, tone, step = 2) {
  for (const [share, colour] of [
    [1, tone[1]],
    [0.72, tone[2]],
    [0.4, '#ffffff'],
  ]) {
    const width = Math.round(w * share);
    if (width < 1) continue;
    ctx.fillStyle = colour;
    for (let at = y - tall; at < y - 2; at += step) {
      const sway = Math.round(Math.sin(at * 0.23 + q * 0.05 + share * 4) * 2 * (1 - share * 0.6));
      ctx.fillRect(Math.round(x - width / 2 + sway), Math.round(at), width, step);
    }
  }
}

/** Bright grains thrown up from (x, y), `s` ms after the blow. */
export function burst(ctx, s, x, y, colours, { wide = 70, tall = 78 } = {}) {
  if (s <= 0) return;
  for (const [a, b, d, e] of D2) {
    const u = s / (260 + 300 * d);
    if (u > 1) continue;
    const z = e < 0.3 ? 3 : e < 0.6 ? 2 : 1;
    ctx.globalAlpha = 1 - u;
    ctx.fillStyle = colours[Math.floor(e * colours.length)];
    ctx.fillRect(
      Math.round(x + (a - 0.5) * (30 + wide * ease(u))),
      Math.round(y - 4 - b * tall * ease(u) - u * 16),
      z,
      z,
    );
  }
  ctx.globalAlpha = 1;
}

/** An edge's path that opens over `k` and closes behind itself (arcs' angles and colours). */
export function cut(ctx, k, x, y, rx, ry, a0, a1, width, colours) {
  if (k <= 0 || k >= 1) return;
  const open = { from: ease(seg(k, 0.35, 1)), to: ease(seg(k, 0, 0.42)) };
  arcs(ctx, x, y, rx, ry, a0, a1, open, width * (1 - seg(k, 0.4, 1)) + 1, colours);
}

/** Smoothly through [[when, value], ...]. */
export function through(list, q) {
  const i = list.findLastIndex(([t]) => t <= q);
  if (i < 0) return list[0][1];
  if (i === list.length - 1) return list[i][1];
  return lerp(list[i][1], list[i + 1][1], io(seg(q, list[i][0], list[i + 1][0])));
}

/** A broken slab, `up` of it out of the ground: one face in the light, and a slanting top. */
export function slab(ctx, x, y, tall, half, lean, up, rim = '#1d170d') {
  const sunk = Math.round(tall * (1 - up)); // what is under the ground is its foot
  for (let i = Math.max(0, sunk); i < tall; i++) {
    const k = i / tall;
    const w = half * (1 - 0.3 * k);
    const mid = x + lean * k ** 1.2;
    const at = y - (i - sunk);
    // the top is broken off at a slant, high on the side it leans to
    const cut = Math.max(0, i - tall + 13) / 13;
    const left = Math.round(mid - w + (lean > 0 ? cut * w * 1.9 : 0));
    const right = Math.round(mid + w - (lean > 0 ? 0 : cut * w * 1.9));
    const n = Math.max(1, right - left);
    const edge = Math.round(left + n * (0.42 + 0.1 * Math.sin(i * 0.35 + x)));
    ctx.fillStyle = rim;
    ctx.fillRect(left - 1, at - (cut ? 1 : 0), n + 2, cut ? 2 : 1);
    ctx.fillStyle = (i * 3 + x) % 23 < 2 ? '#4b4129' : '#b3a475';
    ctx.fillRect(left, at, Math.max(1, edge - left), 1);
    ctx.fillStyle = (i * 5 + x) % 31 < 3 ? '#3a321f' : '#675b3d';
    ctx.fillRect(edge, at, Math.max(0, right - edge), 1);
    ctx.fillStyle = '#efe3ba';
    if (i > 5) ctx.fillRect(left, at, 1, 1);
  }
}
