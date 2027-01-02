// The Iron Guardian's critical hit. It fills 2x2 tiles and never leaves them, so the blow goes to
// its foe through the ground: from where the maul comes down, to whichever side the foe is on.
import { D1, D2, burst, cut, dust, ease, lerp, ring, rng, seg, slab, star, through } from './brush.js'; // prettier-ignore

const IRON = ['#f4f7fb', '#b9c4d6', '#76839b', '#4b566b'];
const EMBER = ['#fff0bd', '#ff9a4a', '#e0452b', '#8f1f1a'];
const STONE = ['#efe3ba', '#b3a475', '#8a7a52', '#675b3d'];

const HEAVE = 190; // the maul leaves the ground
const ALOFT = 400; // and is over its head
const FALLS = 730;
const LANDS = 775;
const HEAD = [67, -4]; // where its head lies then
const OPENS = 110; // ms before the blow: the crack is at its foe

/** What the ground throws up under the foe: [x, how far back, how high, how broad, lean]. */
const SLABS = [
  [-25, -6, 70, 13, -27],
  [26, -7, 80, 14, 30],
  [1, -10, 54, 15, 4],
  [-27, 7, 36, 12, -24],
  [27, 8, 42, 13, 26],
];

/** The crack's way from the maul to the foe and a little past it: [[x, y], ...], in steps of 2. */
function way(s) {
  const [x0, y0] = HEAD;
  const { x, y } = s.foe;
  const n = Math.max(12, Math.round(Math.hypot(x - x0, y - y0) / 2));
  const r = rng(11);
  let off = 0;
  return Array.from({ length: n + 1 }, (_, i) => {
    // it strays, and comes out where the foe stands
    off += i % 4 ? 0 : (r() - 0.5) * 9;
    const k = i / n;
    const stray = off * Math.sin(k * Math.PI);
    const steep = Math.abs(y - y0) > Math.abs(x - x0);
    return [lerp(x0, x, k) + (steep ? stray : 0), lerp(y0, y, k) + (steep ? 0 : stray * 0.6)];
  });
}

/** The ground split along `path`, `grown` of it, `o` solid. */
function crack(s, path, grown, o, heat) {
  const { ctx } = s;
  const n = Math.floor(path.length * grown);
  ctx.globalAlpha = o;
  // straight up or down it is as narrow as it is flat to the side
  const steep = Math.abs(s.foe.y - HEAD[1]) > Math.abs(s.foe.x - HEAD[0]);
  const hot = heat > 0.5 ? EMBER[1] : EMBER[2];
  for (const [wide, tall, colour] of [
    steep ? [8, 3, '#6b5f40'] : [9, 5, '#6b5f40'],
    steep ? [6, 3, '#2a1d14'] : [7, 3, '#2a1d14'],
    steep ? [2, 3, hot] : [3, 1, hot],
  ]) {
    ctx.fillStyle = colour;
    for (const [i, [x, y]] of path.slice(0, n).entries()) {
      const w = Math.max(2, Math.round(wide * (0.85 + 0.25 * Math.sin(i * 0.9))));
      ctx.fillRect(Math.round(s.x + x - w / 2), Math.round(s.y + y - tall / 2), w, tall);
    }
  }
  ctx.globalAlpha = 1;
}

/** Short cracks that run out from (x, y). */
function forks(s, x, y, grown, o, reach, heat) {
  if (grown <= 0 || o <= 0) return;
  for (const [a, b, d] of D1.slice(0, 9)) {
    const path = [];
    let [px, py] = [x, y];
    for (let i = 0; i < (7 + 9 * b) * reach; i++) {
      const angle = a * 2 * Math.PI + Math.sin(i * 1.3 + d * 9) * 0.6;
      px += Math.cos(angle) * 2;
      py += Math.sin(angle) * 0.9;
      path.push([px, py]);
    }
    const { ctx } = s;
    ctx.globalAlpha = o;
    for (const [i, [cx, cy]] of path.slice(0, Math.ceil(path.length * grown)).entries()) {
      ctx.fillStyle = '#2a1d14';
      ctx.fillRect(Math.round(s.x + cx - 1), Math.round(s.y + cy - 1), 3, 2);
      if (i > path.length * 0.5 * heat) continue;
      ctx.fillStyle = EMBER[2];
      ctx.fillRect(Math.round(s.x + cx), Math.round(s.y + cy), 2, 1);
    }
  }
  s.ctx.globalAlpha = 1;
}

/** Stones in the air from (x, y), `t` ms after they left it. */
function stones(s, t, x, y, list, { wide, tall }) {
  const { ctx } = s;
  for (const [a, b, d, e] of list) {
    const u = t / (330 + 240 * d);
    if (u <= 0 || u >= 1) continue;
    const size = 2 + Math.round(4 * e);
    const px = Math.round(s.x + x + (a - 0.5) * (16 + wide * u));
    const py = Math.round(s.y + y - 4 * (0.35 + 0.65 * b) * tall * u * (1 - u));
    ctx.fillStyle = STONE[3];
    ctx.fillRect(px, py, size, size);
    ctx.fillStyle = STONE[1];
    ctx.fillRect(px, py, Math.max(1, size - 2), Math.max(1, size - 2));
    ctx.fillStyle = STONE[0];
    ctx.fillRect(px, py, Math.max(1, size - 3), 1);
  }
}

const upAt = (q, H, i) =>
  through(
    [
      [H - 45 + i * 9, 0],
      [H + 15 + i * 9, 1.1],
      [H + 60 + i * 9, 1],
      [H + 360 + i * 12, 1],
      [H + 490 + i * 12, 0],
    ],
    q,
  );

function slabs(s, q, front) {
  for (const [i, [x, back, tall, half, lean]] of SLABS.entries()) {
    const up = upAt(q, s.H, i);
    if (back > 0 !== front || up <= 0) continue;
    const at = [Math.round(s.x + s.foe.x + x), Math.round(s.y + s.foe.y + back)];
    slab(s.ctx, ...at, tall, half, lean, up, STONE[3]);
  }
}

export default {
  guardian: {
    weapon: 'Axe',
    anywhere: true,
    foot: 56,
    hit: 1010,
    after: 620,
    freeze: 70,
    sky: 190,
    reach: [110, 130],
    back(s, q) {
      const { H, ctx, foe } = s;
      const o = 1 - seg(q, H + 380, H + 560);
      // where the maul came down
      const k = seg(q, LANDS, LANDS + 260);
      if (k > 0 && k < 1)
        for (const r of [52, 84])
          ring(ctx, s.x + HEAD[0], s.y + HEAD[1], r * ease(k), 0.34, 1 - k, STONE);
      const heat = 1 - seg(q, H, H + 260);
      forks(s, ...HEAD, seg(q, LANDS, LANDS + 70), o, 1, heat);
      s.memo ||= way(s);
      const grown = seg(q, LANDS + 15, H - OPENS);
      if (grown > 0 && o > 0) crack(s, s.memo, grown, o, heat);
      forks(s, foe.x, foe.y, seg(q, H - OPENS, H - 30), o, 1.5, heat);
      const wave = seg(q, H, H + 280);
      if (wave > 0 && wave < 1)
        for (const r of [56, 92])
          ring(ctx, s.x + foe.x, s.y + foe.y - 1, r * ease(wave), 0.34, 1 - wave, EMBER.slice(0, 3)); // prettier-ignore
      slabs(s, q, false);
    },
    draw(s, q) {
      const { H, ctx, foe } = s;
      const poses = [
        [0, 5],
        [HEAVE, 1],
        [ALOFT, 2],
        [FALLS, 3],
        [LANDS + 90, 4],
        [H + 390, 1],
        [H + 500, 5],
      ];
      const pose = poses.findLast(([t]) => t <= q)[1];
      // it is heavy: a tremble before it lifts and while it holds the thing up
      const strain = (q > HEAVE - 90 && q < HEAVE) || (q > FALLS - 150 && q < FALLS);
      const sink = pose === 2 ? -Math.round(3 * ease(seg(q, ALOFT, ALOFT + 110))) : 0;
      slabs(s, q, true);
      s.cell(pose, strain ? Math.round(Math.sin(q / 9)) : 0, Math.min(0, sink + 2));
      // an ember in the visor
      const lit = seg(q, 60, 330);
      if (lit > 0 && lit < 1 && pose === 5) star(ctx, s.x + 1, s.y - 107, Math.round(9 * Math.sin(lit * Math.PI))); // prettier-ignore
      // light on the maul's head, and the way it falls
      const glint = seg(q, ALOFT + 110, FALLS - 20);
      if (glint > 0 && glint < 1) star(ctx, s.x - 30, s.y - 137, Math.round(15 * Math.sin(glint * Math.PI))); // prettier-ignore
      cut(ctx, seg(q, FALLS, LANDS + 130), s.x + 8, s.y - 62, 64, 74, -2.05, 0.82, 12, IRON);
      dust(ctx, s.x + HEAD[0], s.y + 2, q, LANDS, D2.slice(0, 34), STONE);
      stones(s, q - LANDS, HEAD[0], HEAD[1], D2.slice(34, 46), { wide: 60, tall: 34 });
      // dirt leaps along the crack as it runs
      const path = s.memo;
      if (path)
        for (const [i, [a, b, d, e]] of D1.slice(0, 26).entries()) {
          const at = Math.min(path.length - 1, Math.floor(((i + a) / 26) * path.length));
          const u = (q - lerp(LANDS + 15, H - OPENS, at / path.length)) / (150 + 120 * d);
          if (u <= 0 || u >= 1) continue;
          const z = 2 + Math.round(2 * e);
          ctx.globalAlpha = 1 - u * u;
          ctx.fillStyle = e < 0.3 ? EMBER[1] : STONE[Math.floor(b * 3)];
          ctx.fillRect(
            Math.round(s.x + path[at][0] + (a - 0.5) * 14),
            Math.round(s.y + path[at][1] - (8 + 22 * b) * 4 * u * (1 - u)),
            z,
            z,
          );
        }
      ctx.globalAlpha = 1;
      // and under its foe the ground comes up
      const [x, y] = [s.x + foe.x, s.y + foe.y];
      dust(ctx, x, y + 4, q, H - 10, D2.slice(30), STONE);
      stones(s, q - H + 20, foe.x, foe.y, D2.slice(0, 30), { wide: 130, tall: 78 });
      burst(ctx, q - H, x, y - 14, [EMBER[0], EMBER[1], EMBER[2], STONE[0]], { wide: 90 });
      s.sparks(foe.x, foe.y - 36, q);
    },
  },
};
