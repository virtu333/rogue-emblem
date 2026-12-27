// Ice: Kira's tome. Crystals run along the ground from the caster's feet, a fan of them
// bursts up round the target, holds for a breath and shatters. The crystals are solid
// (a lit face, a shaded face, a dark edge), so they read as things and not as light;
// the glow layer is only their glint, the frost and the cold air.
import {
  TAU,
  lerp,
  clamp01,
  ease,
  stroke,
  ring,
  disc,
  spark,
  sparkle,
  mote,
  gline,
  polySolid,
  line,
} from '../draw.mjs';
import { ART_RAMPS } from '../../../../../src/art/combatFx/fxPalette.js';
import { bodyFrame, paintBody, puff } from '../body.mjs';

const S = ART_RAMPS.steel;
const WHITE = '#ffffff';
export const ICE_LINE = [S[2], S[3], S[4], S[5]];
const FROST_BODY = [S[3], S[4], S[5], WHITE];
const FROST_STOPS = [0.12, 0.34, 0.6, 0.86];

/** Local (across, along) -> frame, for a crystal rooted at (bx, by) leaning `lean` radians. */
function place(bx, by, lean) {
  const c = Math.cos(lean);
  const s = Math.sin(lean);
  return (v, u) => [bx + v * c + u * s, by + v * s - u * c];
}

/**
 * One crystal: `len` px tall, `w` wide at its shoulder. Light comes from the upper left,
 * so its left face is lit; `glint` 0..1 is where a gleam stands on it (null: none).
 */
function crystal(f, bx, by, len, w, lean, { glint = null, deep = false } = {}) {
  if (len < 3) return;
  const at = place(bx, by, lean);
  const h = w / 2;
  const tip = at(0.12 * w, len);
  const left = at(-h, len * 0.56);
  const right = at(h, len * 0.44);
  const footL = at(-h * 0.86, 0);
  const footR = at(h * 0.86, 0);
  const ridge = at(h * 0.16, len * 0.4);
  const footM = at(h * 0.05, 0);
  const outline = [footL, left, tip, right, footR];
  for (const [ox, oy] of [
    [-1, 0],
    [1, 0],
    [0, -1],
  ])
    polySolid(
      f,
      outline.map(([x, y]) => [x + ox, y + oy]),
      deep ? S[1] : S[2],
    );
  polySolid(f, [footL, left, tip, ridge, footM], deep ? S[4] : S[5]);
  polySolid(f, [footM, ridge, tip, right, footR], deep ? S[2] : S[3]);
  // the shaded face is two planes: the upper one catches the sky
  polySolid(f, [ridge, tip, right], deep ? S[3] : S[4]);
  if (w >= 6) {
    const a = at(-h * 0.62, len * 0.52);
    const b = at(0, len * 0.88);
    line(f, a[0], a[1], b[0], b[1], deep ? S[5] : WHITE);
  }
  if (glint !== null) {
    const g = at(-h * 0.2, len * glint);
    sparkle(f, g[0], g[1], 3, 1.1);
  }
}

/** A loose splinter turning in the air. */
function shard(f, x, y, r, rot, lit) {
  if (r < 0.8) {
    f.s(Math.round(x), Math.round(y), lit ? S[5] : S[4]);
    return;
  }
  const c = Math.cos(rot);
  const s = Math.sin(rot);
  const p = (a, b) => [x + a * c - b * s, y + a * s + b * c];
  const pts = [p(r * 1.7, 0), p(0, r * 0.75), p(-r * 1.1, 0), p(0, -r * 0.75)];
  polySolid(
    f,
    pts.map(([a, b]) => [a + 0.8, b + 0.8]),
    S[2],
  );
  polySolid(f, pts, lit ? S[5] : S[4]);
  polySolid(f, [pts[0], pts[1], pts[2]], lit ? WHITE : S[3]);
}

// ---------------------------------------------------------------- impact ---------

// Back to front: [x at the foot, y at the foot, length, width, lean, when it comes up].
const FAN = [
  [1, -4, 34, 11, 0.02, 0.05],
  [-8, -3, 40, 11, -0.16, 0],
  [8, -3, 46, 12, 0.2, 0],
  [-14, -1, 28, 10, -0.42, 0.1],
  [16, -1, 31, 10, 0.46, 0.1],
  [-19, 2, 15, 7, -0.72, 0.22],
  [21, 2, 18, 7, 0.78, 0.22],
  [-10, 3, 21, 9, -0.24, 0.16],
  [10, 3, 19, 9, 0.3, 0.16],
  [-3, 4, 13, 7, -0.06, 0.26],
  [4, 5, 10, 6, 0.2, 0.3],
];

const ice = {
  key: 'fx_ice',
  size: [76, 72],
  anchor: [0.5, 48 / 72],
  ramp: 'ice',
  role: 'impact',
  solidOnTop: false,
  durations: [48, 34, 36, 42, 48, 42, 44, 46, 48],
  setup: (rng) => ({
    shards: FAN.flatMap(([x, y, len, w, lean], n) =>
      Array.from({ length: len > 26 ? 5 : 3 }, (_, k) => {
        const u = (k + 0.6) / (len > 26 ? 5 : 3);
        return {
          x: x + Math.sin(lean) * len * u,
          y: y - Math.cos(lean) * len * u,
          vx: Math.sin(lean) * rng.range(10, 20) + rng.range(-5, 5),
          vy: -rng.range(3, 12),
          r: (w / 2.7) * rng.range(0.8, 1.2) * (1.15 - 0.45 * u),
          rot: rng.range(0, TAU),
          spin: rng.range(-2.4, 2.4),
          lit: (n + k) % 2 === 0,
        };
      }),
    ),
    snow: Array.from({ length: 16 }, () => ({
      a: rng.range(-Math.PI, 0),
      d: rng.range(14, 30),
      sway: rng.range(-3, 3),
      s: rng() < 0.3 ? 2 : 1,
    })),
  }),
  draw(f, i, { t, p }) {
    const cx = 38;
    const cy = 48;
    const foot = cy + 13;
    const frost = [0.6, 0.9, 1, 1, 1, 1, 1.05, 1.08, 1.1][i];
    const cold = [1, 1, 0.9, 0.9, 0.9, 0.9, 0.62, 0.4, 0.2][i];
    // frost on the ground: a ragged white sheet the crystals stand in
    const g = bodyFrame(f);
    for (let k = 0; k < 11; k++) {
      const a = (k / 11) * TAU + 0.2;
      const far = k % 2 ? 31 : 24;
      stroke(
        g,
        cx,
        foot,
        cx + Math.cos(a) * far * frost,
        foot + Math.sin(a) * far * 0.3 * frost,
        11,
        1,
        cold,
        0.4 * cold,
      );
    }
    paintBody(f, g, FROST_BODY, FROST_STOPS, { dither: i >= 6 ? 0.8 - (i - 6) * 0.26 : null });
    if (i <= 5) {
      const at = [0.62, 1.08, 1, 1, 1, 1][i];
      const gleam = [null, null, 0.3, 0.55, 0.8, null][i];
      FAN.forEach(([x, y, len, w, lean, late], n) => {
        const up = i === 0 ? at * (1 - late) : at;
        crystal(f, cx + x, foot + y, len * up, w * Math.min(1, 0.7 + 0.3 * up), lean, {
          deep: n === 0 || n === 4,
          glint: gleam !== null && (n === 1 || n === 2 || n === 4) ? gleam : null,
        });
      });
    }
    if (i === 0) {
      // the held blow: the cold goes off like a star behind the first points
      for (let k = 0; k < 11; k++) {
        const a = -Math.PI + (k / 10) * Math.PI;
        const d = k % 2 ? 20 : 29;
        gline(f, cx, cy, cx + Math.cos(a) * d, cy + Math.sin(a) * d, 1.1, 0.35);
      }
      disc(f, cx, cy, 4, 1.2, 0.6);
      ring(f, cx, foot, 22, 7.5, 2, 1);
    }
    if (i === 1 || i === 2) {
      const k = i / 2;
      ring(f, cx, foot, lerp(27, 34, k), lerp(9, 11, k), 1.4, 1 - 0.35 * k);
    }
    if (i === 5) {
      // it cracks before it goes
      for (const [x, y, len, w, lean] of FAN.slice(0, 8)) {
        const at = place(cx + x, foot + y, lean);
        const a = at(-w * 0.4, len * 0.3);
        const b = at(w * 0.15, len * 0.45);
        const c = at(-w * 0.2, len * 0.66);
        line(f, a[0], a[1], b[0], b[1], S[1]);
        line(f, b[0], b[1], c[0], c[1], S[1]);
        spark(f, b[0], b[1], lean - Math.PI / 2, 3, 1);
      }
    }
    if (i >= 6) {
      const k = (i - 5) / 3;
      const e = ease.outQuad(k);
      for (const s of p.shards)
        shard(
          f,
          cx + s.x + s.vx * e,
          Math.min(foot + 6, foot + s.y + s.vy * e + 24 * k * k),
          s.r * (1.1 - 0.62 * k),
          s.rot + s.spin * k,
          s.lit,
        );
      const m = bodyFrame(f);
      for (let n = 0; n < 6; n++)
        puff(m, cx - 18 + n * 7, foot - 2 - ((n * 5) % 7) - 4 * k, 4 + 3 * k, 0.8, {
          lit: 0.4,
          seed: n + 1,
        });
      paintBody(f, m, [S[4], S[5]], [0.25, 0.6], { dither: 0.5 - 0.3 * k, block: 2, over: false });
    }
    if (i >= 1) {
      const k = ease.outQuad(clamp01((i - 1) / 7));
      for (const n of p.snow)
        mote(
          f,
          cx + Math.cos(n.a) * n.d * (0.5 + 0.5 * k) + n.sway * k,
          cy + Math.sin(n.a) * n.d * (0.6 + 0.5 * k) + 8 * t,
          k < 0.5 ? n.s : 1,
          1.05 - 0.65 * k,
        );
    }
  },
};

// ---------------------------------------------------------------- wake -----------

// A small stand of crystals: the spell leaves them behind it along the ground.
const spur = {
  key: 'fx_ice_spur',
  size: [22, 26],
  anchor: [0.5, 22 / 26],
  ramp: 'ice',
  role: 'overlay',
  solidOnTop: false,
  durations: [36, 40, 150, 60, 60],
  draw(f, i) {
    const cx = 11;
    const foot = 21;
    const up = [0.6, 1.1, 1, 1, 0][i];
    if (up) {
      crystal(f, cx + 2, foot, 18 * up, 7, 0.26, { deep: true });
      crystal(f, cx - 3, foot + 1, 12 * up, 6, -0.36);
      crystal(f, cx + 6, foot + 1, 9 * up, 5, 0.7);
    }
    if (i === 3) line(f, cx + 1, foot - 5, cx + 6, foot - 9, S[1]);
    if (i === 4)
      for (const [x, y, r] of [
        [3, 15, 1.5],
        [8, 9, 1.8],
        [13, 12, 1.4],
        [18, 8, 1.6],
        [17, 17, 1.2],
      ])
        shard(f, x, y, r, x * 1.3 + y, x % 2 === 0);
    if (i <= 1) sparkle(f, cx + 5, foot - 16 * up, 2, 1);
    mote(f, 3 + i, 9 - i, 1, 0.8 - 0.1 * i);
  },
};

// ---------------------------------------------------------------- in flight ------

// A spear of ice, point first, with splinters and cold air streaming off it.
const projIce = {
  key: 'fx_proj_ice',
  size: [44, 18],
  ramp: 'ice',
  role: 'projectile',
  directional: true,
  loop: true,
  solidOnTop: false,
  anchor: [30 / 44, 0.5],
  durations: [38, 38, 38, 38],
  draw(f, i) {
    const cy = 9;
    for (const [dy, len, v] of [
      [-6, 14, 0.75],
      [-3, 18, 0.9],
      [3, 20, 0.9],
      [6, 13, 0.75],
    ])
      gline(f, 24, cy + dy * 0.7, 21 - len + ((i * 3 + dy) % 5), cy + dy, v, 0.2);
    crystal(f, 12, cy, 30, 7, Math.PI / 2);
    sparkle(f, 39 - i * 2, cy - 1, 2, 1.1);
    for (let k = 0; k < 4; k++)
      shard(
        f,
        4 + k * 5 - ((i + k) % 3),
        cy + [-1, 5, -5, 6][k] + ((i + k) % 2),
        1.3,
        i + k,
        k % 2,
      );
  },
};

export const ICE_ANIMS = [ice, spur, projIce];
