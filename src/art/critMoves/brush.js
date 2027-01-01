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
