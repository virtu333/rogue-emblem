// Weapon-art effects: what the shared art choreographies (src/art/combatFx/artMoves.js) draw
// besides the weapon's own impact. One gilt set for every art, so the 93 of them cost eight
// effects. Bodies are solid (as the higher tomes' are) so they read on a lit meadow; the glow
// layer is only their light.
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
  jagged,
  chip,
  field,
  grain,
} from '../draw.mjs';
import { ART_RAMPS } from '../../../../../src/art/combatFx/fxPalette.js';
import { bodyFrame, paintBody, flameTongue, heatShade, puff } from '../body.mjs';
import { FIRE_BODY, FIRE_STOPS } from './magic.mjs';

const R = ART_RAMPS;
const GILT_BODY = [R.ember[2], R.ember[4], R.ember[5], R.ink[11]];
const GILT_STOPS = [0.12, 0.42, 0.68, 0.92];
const DUST_BODY = [R.earth[2], R.earth[3], R.earth[4], R.earth[5]];
const DUST_STOPS = [0.2, 0.45, 0.65, 0.85];

// ---------------------------------------------------------------- the spin ------

// The blade's path once round the body, seen from above and to the side. It is drawn in two
// halves: the far one goes behind the unit, the near one in front. Drawn turning clockwise
// from behind the shoulder; a strike to the left mirrors it.
const SPIN = { rx: 31, ry: 15, w: 78, h: 48, from: -130, turn: 505 };
const SPIN_AT = [0.22, 0.42, 0.62, 0.8, 0.94, 1, 1, 1];

function spin(key, near) {
  return {
    key,
    size: [SPIN.w, SPIN.h],
    ramp: 'gilt',
    role: 'overlay',
    solidOnTop: false,
    durations: [30, 30, 30, 30, 32, 40, 46, 52],
    draw(f, i) {
      const cx = SPIN.w / 2;
      const cy = SPIN.h / 2;
      const deg = Math.PI / 180;
      const head = (SPIN.from + SPIN.turn * SPIN_AT[i]) * deg;
      const fade = i <= 4 ? 1 : [0.74, 0.44, 0.2][i - 5];
      const span = [120, 190, 230, 250, 240, 210, 170, 130][i] * deg;
      const b = bodyFrame(f);
      const flat = SPIN.ry / SPIN.rx;
      const shape = (px, py) => {
        const dx = px - cx;
        const dy = (py - cy) / flat;
        if (near ? dy < 0 : dy >= 0) return 0;
        const r = Math.hypot(dx, dy);
        let back = head - Math.atan2(dy, dx);
        back = ((back % TAU) + TAU) % TAU;
        if (back > span) return 0;
        const u = 1 - back / span; // 0 at the tail, 1 at the blade
        const thick = (0.8 + 9.5 * u ** 1.4) * (0.4 + 0.6 * fade);
        const s = (r - (SPIN.rx - thick)) / thick;
        if (s < 0 || s > 1) return 0;
        return (0.18 + 0.9 * u ** 1.3) * (0.5 + 0.6 * s) * (0.35 + 0.65 * fade);
      };
      field(b, 0, 0, f.w, f.h, shape);
      paintBody(f, b, GILT_BODY, GILT_STOPS, { dither: i >= 6 ? fade * 1.6 : null });
      if (i <= 5) field(f, 0, 0, f.w, f.h, (px, py) => 0.62 * shape(px, py));
      const hx = cx + Math.cos(head) * (SPIN.rx - 2);
      const hy = cy + Math.sin(head) * (SPIN.ry - 1);
      if (i <= 4 && near === Math.sin(head) >= 0) sparkle(f, hx, hy, 3, 1.1);
    },
  };
}

// ---------------------------------------------------------------- the landing ---

// Feet and steel come down together: a ring runs out over the ground, the earth cracks under
// it and dust stands up on both sides.
const land = {
  key: 'fx_art_land',
  size: [84, 40],
  anchor: [0.5, 26 / 40],
  ramp: 'gilt',
  role: 'overlay',
  solidOnTop: false,
  durations: [40, 36, 40, 46, 56, 64, 72],
  setup: (rng) => ({
    cracks: Array.from({ length: 7 }, (_, k) => {
      const a = (k / 7) * TAU + rng.range(-0.3, 0.3);
      const l = rng.range(15, 25);
      return jagged(42, 26, 42 + Math.cos(a) * l, 26 + Math.sin(a) * l * 0.4, 4, 2.4, () =>
        rng.range(0, 1),
      );
    }),
    dust: Array.from({ length: 10 }, (_, k) => ({
      side: k % 2 ? 1 : -1,
      d: rng.range(0.55, 1),
      r: rng.range(3, 5.2),
      rise: rng.range(3, 9),
    })),
    chips: Array.from({ length: 6 }, () => ({
      a: rng.range(-2.7, -0.45),
      v: rng.range(14, 26),
      s: rng.int(1, 2),
    })),
  }),
  draw(f, i, { t, p }) {
    const cx = 42;
    const cy = 26;
    const k = ease.outCubic(clamp01((i + 0.6) / 5));
    if (i <= 5) {
      const reach = Math.min(1, 0.5 + i * 0.3);
      for (const pts of p.cracks)
        for (let j = 0; j + 1 < pts.length; j++) {
          if (j / (pts.length - 1) > reach) break;
          const [a, c] = [pts[j], pts[j + 1]];
          const steps = Math.ceil(Math.hypot(c[0] - a[0], c[1] - a[1]));
          for (let q = 0; q <= steps; q++) {
            const x = lerp(a[0], c[0], q / steps);
            const y = lerp(a[1], c[1], q / steps);
            if (i >= 4 && grain(x, y, 3) > 0.75 - (i - 4) * 0.3) continue;
            f.s(Math.floor(x), Math.floor(y), R.ink[1]);
          }
          if (i <= 2) gline(f, a[0], a[1], c[0], c[1], [1, 0.8, 0.5][i]);
        }
    }
    const d = bodyFrame(f);
    for (const q of p.dust) {
      const r = q.r * (0.75 + 0.5 * k) * (i >= 5 ? 0.8 : 1);
      const x = cx + q.side * (8 + 30 * k * q.d);
      puff(d, x, cy + 2 - q.rise * ease.outQuad(t), r, 0.95, { lit: 0.4, seed: q.r * 9 });
    }
    paintBody(f, d, DUST_BODY, DUST_STOPS, { dither: i >= 3 ? 0.9 - (i - 3) * 0.24 : null });
    const b = bodyFrame(f);
    const v = [1.1, 1, 0.85, 0.66, 0.42, 0.22, 0][i];
    if (v > 0) ring(b, cx, cy, 8 + 30 * k, 3 + 9.5 * k, 3.2 - 2 * k, v);
    paintBody(f, b, GILT_BODY, GILT_STOPS, { dither: i >= 2 ? 0.86 - (i - 2) * 0.2 : null });
    if (i <= 1) {
      disc(f, cx, cy - 1, 7 - i * 2, 1.1, 0.5);
      ring(f, cx, cy, 8 + 30 * k, 3 + 9.5 * k, 2, 0.7);
    }
    if (i <= 4)
      for (const c of p.chips) {
        const s = (i + 1) / 5;
        const x = cx + Math.cos(c.a) * c.v * s;
        const y = cy + Math.sin(c.a) * c.v * s + 18 * s * s;
        if (y < cy + 4) chip(f, x, y, c.s, [R.earth[1], R.earth[3], R.earth[5]], 0, c.s > 1);
      }
  },
};

// ---------------------------------------------------------------- the gathering -

// Light drawn in to a point before a held blow, ending in a star that says "now".
const gather = {
  key: 'fx_art_gather',
  size: [46, 46],
  ramp: 'gilt',
  role: 'overlay',
  solidOnTop: false,
  durations: [32, 32, 34, 36, 36, 34, 44],
  setup: (rng) => ({
    motes: Array.from({ length: 14 }, (_, k) => ({
      a: (k / 14) * TAU + rng.range(-0.2, 0.2),
      d: rng.range(13, 22),
      ph: rng.range(0, 0.45),
    })),
  }),
  draw(f, i, { p }) {
    const c = 23;
    const t = i / 5;
    if (i <= 5)
      for (const m of p.motes) {
        const k = clamp01(t * 1.25 - m.ph * 0.6);
        if (k >= 1 || k <= 0) continue;
        const d = m.d * (1 - ease.inQuad(k));
        const x = c + Math.cos(m.a) * d;
        const y = c + Math.sin(m.a) * d;
        const tail = 2 + 5 * k;
        const b = 0.6 + 0.5 * k;
        gline(f, x + Math.cos(m.a) * tail, y + Math.sin(m.a) * tail, x, y, b * 0.4, b);
        f.s(Math.round(x), Math.round(y), k > 0.5 ? R.ember[6] : R.ember[5]);
      }
    if (i <= 4) {
      const r = lerp(19, 5, ease.inQuad(t));
      ring(f, c, c, r, r, 1.2, 0.3 + 0.5 * t, { dash: 16, dashPhase: i * 0.5 });
    }
    const arm = [0, 1, 2, 4, 6, 11, 7][i];
    if (arm > 0) {
      sparkle(f, c, c, arm, i === 6 ? 0.7 : 1.15);
      const core = Math.min(3, Math.floor(arm / 2));
      for (let k = -core; k <= core; k++) {
        f.s(c + k, c, R.ink[11]);
        f.s(c, c + k, R.ink[11]);
      }
    }
    if (i === 5) disc(f, c, c, 5, 1.1, 0.5);
  },
};

// ---------------------------------------------------------------- the rush ------

// Wind torn along a charge, drawn pointing right with its head at the right edge.
const dash = {
  key: 'fx_art_dash',
  size: [60, 30],
  anchor: [0.62, 0.5],
  ramp: 'gilt',
  role: 'overlay',
  directional: true,
  solidOnTop: false,
  durations: [30, 34, 40, 50, 60],
  setup: (rng) => ({
    lines: [-11, -7, -3, 2, 6, 11].map((y, k) => ({
      y: y + rng.range(-0.8, 0.8),
      x: rng.range(0, 9),
      len: [26, 36, 46, 44, 34, 24][k],
      w: [1, 1.7, 2.6, 2.4, 1.7, 1][k],
    })),
  }),
  draw(f, i, { p }) {
    const v = [0.9, 1.1, 0.95, 0.6, 0.32][i];
    const grow = [0.45, 0.9, 1, 1, 1][i];
    const eat = [0, 0, 0.18, 0.5, 0.78][i];
    const b = bodyFrame(f);
    for (const l of p.lines) {
      const head = 6 + l.x + l.len * grow;
      const tail = 2 + l.x + l.len * eat;
      if (head - tail < 2) continue;
      stroke(b, tail, 15 + l.y, head, 15 + l.y, 0.6, l.w * (i >= 3 ? 0.7 : 1), v * 0.45, v);
    }
    paintBody(f, b, GILT_BODY, GILT_STOPS, { dither: i >= 3 ? 0.85 - (i - 3) * 0.3 : null });
    if (i <= 2)
      for (const l of p.lines) {
        const head = 6 + l.x + l.len * grow;
        gline(f, 2 + l.x + l.len * eat, 15 + l.y, head, 15 + l.y, 0.25 * v, 0.7 * v);
      }
  },
};

// ---------------------------------------------------------------- the rain ------

// One arrow out of the sky: a falling streak, the pock it makes, its shaft left standing a
// moment. A volley is several of these, so it is small. It lands on frame 3.
const RAIN_GROUND = 66;
const rain = {
  key: 'fx_art_rain',
  size: [26, 74],
  anchor: [0.5, RAIN_GROUND / 74],
  ramp: 'gilt',
  role: 'overlay',
  solidOnTop: false,
  durations: [26, 26, 26, 40, 48, 60, 80],
  setup: (rng) => ({
    sparks: Array.from({ length: 6 }, () => ({ a: rng.range(-2.9, -0.25), v: rng.range(5, 11) })),
  }),
  draw(f, i, { p }) {
    const gx = 13;
    const gy = RAIN_GROUND;
    if (i <= 2) {
      const y = [16, 38, 60][i];
      const x = gx - (gy - y) * 0.12;
      const b = bodyFrame(f);
      stroke(b, x - 4, y - 24, x, y, 0.8, 2.6, 0.3, 1.05);
      paintBody(f, b, GILT_BODY, GILT_STOPS);
      gline(f, x - 4, y - 24, x, y, 0.2, 0.9);
      f.s(Math.round(x), y, R.ink[11]);
      return;
    }
    const k = (i - 3) / 3;
    const b = bodyFrame(f);
    const v = [1.1, 0.85, 0.5, 0][i - 3];
    if (v > 0) ring(b, gx, gy, 4 + 7 * ease.outCubic(k), 1.8 + 2.8 * ease.outCubic(k), 1.6, v);
    paintBody(f, b, GILT_BODY, GILT_STOPS, { dither: i === 5 ? 0.6 : null });
    const shaft = i === 6 ? 7 : 11;
    for (let q = 0; q < shaft; q++) {
      const x = Math.round(gx - q * 0.16);
      if (i === 6 && grain(x, q, 5) > 0.55) continue;
      f.s(x, gy - q, q >= shaft - 3 ? R.ink[10] : R.earth[3]);
      if (q >= shaft - 3) f.s(x - 1, gy - q, R.ink[8]);
      else f.s(x + 1, gy - q, R.ink[1]);
    }
    if (i === 3) disc(f, gx, gy - 1, 4.5, 1.1, 0.5);
    if (i <= 5)
      for (const s of p.sparks) {
        const d = s.v * (0.4 + 0.7 * k);
        spark(f, gx + Math.cos(s.a) * d, gy + Math.sin(s.a) * d, s.a, 2, 1 - k * 0.8);
      }
  },
};

// ---------------------------------------------------------------- the eruption --

// The ground opens under a foe: slabs heave up on both sides and fire stands in the gap.
const erupt = {
  key: 'fx_art_erupt',
  size: [76, 76],
  anchor: [0.5, 60 / 76],
  ramp: 'ember',
  role: 'overlay',
  solidOnTop: false,
  durations: [40, 36, 38, 42, 48, 54, 62, 70],
  setup: (rng) => ({
    slabs: [-24, -14, -5, 6, 15, 25].map((x, k) => ({
      x,
      w: rng.range(5, 7.5),
      h: [13, 21, 11, 12, 22, 14][k],
      lean: x * 0.3 + rng.range(-1.5, 1.5),
    })),
    tongues: [-15, -8, 0, 8, 15].map((x, k) => ({
      x,
      h: [0.5, 0.82, 1, 0.78, 0.54][k],
      sway: rng.range(-4, 4),
      ph: rng.range(0, TAU),
      seed: rng.int(1, 999),
    })),
    embers: Array.from({ length: 14 }, () => ({
      a: rng.range(-2.5, -0.6),
      v: rng.range(20, 46),
      s: rng.int(1, 2),
    })),
  }),
  draw(f, i, { p }) {
    const cx = 38;
    const gy = 60;
    const up = [0.45, 0.85, 1, 1, 0.92, 0.72, 0.4, 0.12][i];
    const heat = [0.8, 1.1, 1.15, 1, 0.8, 0.55, 0.3, 0][i];
    // the fire in the gap
    if (heat > 0) {
      const b = bodyFrame(f);
      const h = [18, 38, 48, 47, 40, 30, 18, 0][i];
      for (const q of p.tongues)
        flameTongue(b, cx + q.x, gy + 1, h * q.h, 6.5 - Math.abs(q.x) * 0.12, {
          sway: q.sway + i * 0.4,
          wob: 1.8,
          ph: q.ph + i,
          seed: q.seed + i,
        });
      heatShade(b, cx, gy - 5, 24, h * 0.95 + 6, heat);
      paintBody(f, b, FIRE_BODY, FIRE_STOPS, { dither: i >= 5 ? 0.85 - (i - 5) * 0.3 : null });
    }
    // slabs of earth, lit on their left faces
    for (const s of p.slabs) {
      const h = s.h * up;
      if (h < 2) continue;
      const x0 = cx + s.x;
      for (let y = 0; y <= h; y++) {
        const v = y / h;
        const half = (s.w / 2) * (1 - v * 0.72);
        const mid = x0 + s.lean * v;
        for (let x = Math.floor(mid - half); x <= Math.ceil(mid + half); x++) {
          if (i >= 6 && grain(x, y, 7) > 0.8 - (i - 6) * 0.35) continue;
          const u = (x - mid + half) / (2 * half + 0.01);
          const edge = x === Math.floor(mid - half) || x === Math.ceil(mid + half) || y >= h - 1;
          f.s(
            x,
            Math.round(gy + 3 - y),
            edge ? R.ink[1] : u < 0.4 ? R.earth[4] : u < 0.7 ? R.earth[2] : R.earth[1],
          );
        }
      }
    }
    const fr = [0.5, 0.8, 1, 1, 1, 1, 1, 1][i];
    if (i <= 4) ring(f, cx, gy + 1, 30 * fr, 8 * fr, 2, [1.1, 0.95, 0.7, 0.45, 0.25][i]);
    if (i <= 1) disc(f, cx, gy - 3, 11 - i * 3, 1.05, 0.4);
    const s = (i + 1) / 8;
    if (i <= 6)
      for (const e of p.embers) {
        const x = cx + Math.cos(e.a) * e.v * s * 1.4;
        const y = gy - 6 + Math.sin(e.a) * e.v * s * 1.5 + 34 * s * s;
        mote(f, x, y, e.s, 1.1 - 0.9 * s);
      }
  },
};

// ---------------------------------------------------------------- the cut -------

// One light cut of a flurry, corner to corner. The next one is the same, mirrored.
const cut = {
  key: 'fx_art_cut',
  size: [46, 46],
  ramp: 'gilt',
  role: 'overlay',
  solidOnTop: false,
  durations: [26, 28, 34, 44, 54],
  draw(f, i) {
    const a = [5, 34];
    const z = [41, 11];
    const to = [0.6, 1, 1, 1, 1][i];
    const from = [0, 0, 0.12, 0.42, 0.7][i];
    const w = [4.2, 4.6, 3.2, 2, 1.2][i];
    const v = [1.1, 1.1, 0.9, 0.62, 0.36][i];
    const at = (u) => [lerp(a[0], z[0], u), lerp(a[1], z[1], u) - 5 * Math.sin(Math.PI * u)];
    const b = bodyFrame(f);
    const n = 9;
    for (let k = 0; k < n; k++) {
      const u0 = lerp(from, to, k / n);
      const u1 = lerp(from, to, (k + 1) / n);
      const fat = (u) => w * Math.sin(Math.PI * clamp01((u - from) / (to - from + 0.001))) ** 0.6;
      stroke(b, ...at(u0), ...at(u1), Math.max(0.7, fat(u0)), Math.max(0.7, fat(u1)), v);
    }
    paintBody(f, b, GILT_BODY, GILT_STOPS, { dither: i === 4 ? 0.7 : null });
    if (i <= 2)
      for (let k = 0; k < n; k++)
        gline(f, ...at(lerp(from, to, k / n)), ...at(lerp(from, to, (k + 1) / n)), v * 0.7);
    if (i <= 1) sparkle(f, ...at(to), 4 - i, 1.1);
  },
};

// ---------------------------------------------------------------- the shadow ----

// What a leaping unit leaves on the ground: frame 0 standing, 2 at the top of the leap.
const shadow = {
  key: 'fx_art_shadow',
  size: [28, 10],
  ramp: null,
  role: 'shadow',
  durations: [60, 60, 60],
  draw(f, i) {
    const [rx, ry] = [
      [12, 4],
      [10, 3.4],
      [8, 2.7],
    ][i];
    for (let y = 0; y < 10; y++)
      for (let x = 0; x < 28; x++)
        if (Math.hypot((x + 0.5 - 14) / rx, (y + 0.5 - 5) / ry) <= 1) f.s(x, y, R.ink[0]);
  },
};

export const ART_ANIMS = [
  spin('fx_art_spin_back', false),
  spin('fx_art_spin', true),
  land,
  gather,
  dash,
  rain,
  erupt,
  cut,
  shadow,
];
