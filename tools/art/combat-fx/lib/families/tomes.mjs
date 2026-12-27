// The higher tomes, and what a caster does before any of them. Fire and Glimmer (Iron) keep
// the plain burst and shaft in magic.mjs; a Steel tome coils or answers in three, a Silver
// one (and up) writes a circle under its target and erupts out of it. The bodies are solid,
// as fire is there, so they read on a lit meadow; the glow layer is only their light.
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
  line,
} from '../draw.mjs';
import { ART_RAMPS } from '../../../../../src/art/combatFx/fxPalette.js';
import { bodyFrame, paintBody, flameTongue, heatShade, puff } from '../body.mjs';
import { FIRE_BODY, FIRE_STOPS, SMOKE_BODY } from './magic.mjs';
import { ICE_LINE } from './ice.mjs';

const R = ART_RAMPS;
const LINE_STOPS = [0.1, 0.4, 0.62, 0.85];

// ---------------------------------------------------------------- cast circle ----

// Written on the ground under a caster as the spell is drawn: a dashed outer ring that
// turns, a plain inner one, and sparks lifting off it.
function castCircle(key, ramp, lineRamp, { arms = 0 } = {}) {
  return {
    key,
    size: [44, 30],
    anchor: [0.5, 20 / 30],
    ramp,
    role: 'overlay',
    solidOnTop: false,
    durations: [34, 34, 44, 54, 60, 66],
    setup: (rng) => ({
      sparks: Array.from({ length: 7 }, (_, k) => ({
        a: (k / 7) * TAU + rng.range(-0.3, 0.3),
        rise: rng.range(8, 16),
      })),
    }),
    draw(f, i, { t, p }) {
      const cx = 22;
      const cy = 20;
      const open = [0.5, 0.8, 1, 1.04, 1.08, 1.12][i];
      const v = [1, 1, 1, 0.9, 0.62, 0.36][i];
      const rx = 17 * open;
      const ry = 6.4 * open;
      const b = bodyFrame(f);
      ring(b, cx, cy, rx, ry, 1.3, v, { dash: 14, dashPhase: i * 0.6 });
      if (!arms) ring(b, cx, cy, rx - 4, ry - 1.7, 1, v * 0.8);
      // a frost flower: barbed arms in place of the inner ring
      for (let k = 0; k < arms; k++) {
        const a = (k / arms) * TAU;
        const tip = [cx + Math.cos(a) * (rx - 3), cy + Math.sin(a) * (ry - 1.2)];
        gline(b, cx, cy, tip[0], tip[1], v);
        // the barbs, drawn from the arm outward
        for (const side of [-0.34, 0.34])
          gline(
            b,
            cx + Math.cos(a) * rx * 0.5,
            cy + Math.sin(a) * ry * 0.5,
            cx + Math.cos(a + side) * rx * 0.74,
            cy + Math.sin(a + side) * ry * 0.74,
            v * 0.8,
          );
      }
      paintBody(f, b, lineRamp, LINE_STOPS, { dither: i >= 4 ? 0.9 - (i - 3) * 0.25 : null });
      if (i <= 3) ring(f, cx, cy, rx, ry, 1, 0.7 * v, { dash: 14, dashPhase: i * 0.6 });
      for (const s of p.sparks) {
        const x = cx + Math.cos(s.a + t) * rx * 0.85;
        const y = cy + Math.sin(s.a + t) * ry * 0.85 - s.rise * ease.outQuad(t);
        mote(f, x, y, 1, 1.05 - 0.7 * t);
      }
    },
  };
}

// ---------------------------------------------------------------- target circle --

// Written round the target's feet while the spell is still in the air.
function targetCircle(key, ramp, lineRamp, { ticks = 6, star = false } = {}) {
  return {
    key,
    size: [60, 28],
    anchor: [0.5, 0.5],
    ramp,
    role: 'overlay',
    solidOnTop: false,
    durations: [36, 36, 40, 44, 60, 70],
    draw(f, i) {
      const cx = 30;
      const cy = 14;
      const written = [0.4, 0.75, 1, 1, 1, 1][i];
      const v = [1, 1, 1, 1.1, 0.7, 0.36][i];
      const from = -Math.PI / 2;
      const to = from + Math.min(TAU - 0.02, TAU * written);
      const b = bodyFrame(f);
      ring(b, cx, cy, 26, 10, 1.5, v, { a0: from, a1: to });
      if (i >= 1) ring(b, cx, cy, 18, 6.8, 1.1, v * 0.8, { dash: 12, dashPhase: i * 0.5 });
      for (let k = 0; k < ticks; k++) {
        const a = from + (k / ticks) * TAU;
        if (a > to) continue;
        const x = cx + Math.cos(a) * 22;
        const y = cy + Math.sin(a) * 8.4;
        gline(b, x, y - 1, x, y + 1, v);
        if (star && i >= 2) {
          const c = a + TAU / ticks;
          stroke(b, x, y, cx + Math.cos(c) * 22, cy + Math.sin(c) * 8.4, 1, 1, v * 0.7);
        }
      }
      paintBody(f, b, lineRamp, LINE_STOPS, { dither: i >= 4 ? 0.8 - (i - 4) * 0.35 : null });
      if (i < 2) sparkle(f, cx + Math.cos(to) * 26, cy + Math.sin(to) * 10, 3, 1.1);
      if (i === 2 || i === 3) ring(f, cx, cy, 26, 10, 1, 0.75);
    },
  };
}

// ---------------------------------------------------------------- Wildfire -------

// A serpent of fire: it has already wound once round the target when it strikes, climbs the
// body in tightening coils, then goes up in tongues.
const wildfire = {
  key: 'fx_magic_ii',
  size: [60, 72],
  anchor: [0.5, 46 / 72],
  ramp: 'ember',
  role: 'impact',
  solidOnTop: false,
  durations: [48, 34, 36, 38, 42, 46, 48, 48, 48],
  setup: (rng) => ({
    tongues: [-9, -4, 1, 5, 10].map((x, k) => ({
      x,
      h: [0.62, 0.9, 1, 0.86, 0.58][k],
      sway: rng.range(-5, 5),
      ph: rng.range(0, TAU),
      seed: rng.int(1, 999),
    })),
    cinders: Array.from({ length: 14 }, () => ({
      a: rng.range(0, TAU),
      d: rng.range(10, 24),
      rise: rng.range(8, 26),
    })),
  }),
  draw(f, i, { p }) {
    const cx = 30;
    const cy = 46;
    const root = cy + 13;
    const b = bodyFrame(f);
    // the coils: a tapering helix, its head leading upward
    if (i <= 5) {
      const climb = [0.3, 0.5, 0.7, 0.88, 1, 1][i];
      const tail = [0, 0, 0, 0.1, 0.38, 0.7][i];
      const fat = [1, 1, 1, 0.95, 0.85, 0.6][i];
      for (let pass = 0; pass < 2; pass++)
        for (let s = tail; s <= climb; s += 0.012) {
          const a = -0.6 + s * TAU * 2.3 + i * 0.35;
          const front = Math.sin(a) >= -0.15;
          if (front !== (pass === 1)) continue;
          const wide = lerp(21, 9, s);
          const x = cx + Math.cos(a) * wide;
          const y = root - 3 - s * 44 + Math.sin(a) * wide * 0.32;
          const along = (s - tail) / Math.max(0.01, climb - tail);
          const r = (front ? lerp(2, 5.2, along) : lerp(1.3, 3.2, along)) * fat;
          puff(b, x, y, r, front ? 1 : 0.62, { lit: 0.15, seed: 3, scallop: 0.05 });
        }
      const a = -0.6 + climb * TAU * 2.3 + i * 0.35;
      const wide = lerp(21, 9, climb);
      const hx = cx + Math.cos(a) * wide;
      const hy = root - 3 - climb * 44 + Math.sin(a) * wide * 0.32;
      heatShade(b, hx, hy + 4, 34, 34, 1.25);
      paintBody(f, b, FIRE_BODY, FIRE_STOPS);
      if (i <= 4) {
        disc(f, hx, hy, 2.6, 1.15, 0.8);
        sparkle(f, hx, hy, 3, 1);
      }
      if (i === 0) {
        for (let k = 0; k < 8; k++) {
          const q = (k / 8) * TAU + 0.2;
          spark(f, cx + Math.cos(q) * 20, cy + Math.sin(q) * 15, q, 6, 1.05);
        }
        ring(f, cx, root - 2, 22, 7.5, 1.4, 0.8);
      }
    }
    // the coils go up in tongues
    if (i >= 4) {
      const grow = [0.5, 1, 0.8, 0.45, 0.16][i - 4];
      const heat = [1, 1.05, 0.9, 0.7, 0.5][i - 4];
      const up = bodyFrame(f);
      for (const tg of p.tongues)
        flameTongue(
          up,
          cx + tg.x,
          root - 1 - (tg.x * tg.x) / 26,
          52 * tg.h * grow,
          5.4 * (0.55 + 0.45 * grow),
          {
            sway: tg.sway * (1 + (i - 4) * 0.3),
            wob: 2.2,
            ph: tg.ph + i * 1.4,
            seed: tg.seed + i * 5,
          },
        );
      puff(up, cx, root - 9 * grow, 10 * grow + 2, 0.9, { lit: 0.1, seed: 4 + i, scallop: 0.18 });
      heatShade(up, cx, root - 4, 10 * grow + 3, 28 * grow + 6, heat);
      paintBody(f, up, FIRE_BODY, FIRE_STOPS, { dither: i === 8 ? 0.6 : null, block: 2 });
    }
    const k = ease.outQuad(i / 8);
    for (const c of p.cinders)
      mote(
        f,
        cx + Math.cos(c.a + k) * c.d * (0.7 + 0.5 * k),
        cy + Math.sin(c.a) * 8 - c.rise * k,
        k < 0.4 ? 2 : 1,
        1.05 - 0.65 * k,
      );
  },
};

// ---------------------------------------------------------------- Conflagration --

// The circle bursts: a pillar taller than anyone on the field, out of cracked ground.
const conflagration = {
  key: 'fx_magic_iii',
  size: [76, 112],
  anchor: [0.5, 82 / 112],
  ramp: 'ember',
  role: 'impact',
  solidOnTop: false,
  durations: [48, 28, 36, 42, 44, 42, 38, 36, 36, 36],
  setup: (rng) => ({
    cracks: Array.from({ length: 7 }, (_, k) => {
      const a = (k / 7) * TAU + rng.range(-0.25, 0.25);
      const len = rng.range(20, 31);
      return jagged(0, 0, Math.cos(a) * len, Math.sin(a) * len * 0.38, 4, 3, rng);
    }),
    tongues: [
      [0, 1, 9],
      [-8, 0.82, 6.5],
      [8, 0.86, 6.5],
      [-15, 0.46, 4.4],
      [15, 0.5, 4.4],
      [-4, 0.95, 6],
      [4, 0.9, 6],
    ].map(([x, h, w]) => ({ x, h, w, sway: rng.range(-5, 5), ph: rng.range(0, TAU) })),
    flicks: Array.from({ length: 9 }, () => ({
      x: rng.range(-13, 13),
      y: rng.range(34, 74),
      h: rng.range(6, 10),
      sway: rng.range(-3, 3),
    })),
    embers: Array.from({ length: 20 }, () => ({
      a: -Math.PI / 2 + rng.range(-1.25, 1.25),
      d: rng.range(24, 50),
      late: rng.range(0, 0.35),
    })),
  }),
  draw(f, i, { t, p }) {
    const cx = 38;
    const root = 82 + 15; // the target's feet
    const grow = [0.34, 0.86, 1, 0.98, 0.94, 0.8, 0.52, 0.26, 0.1, 0][i];
    const heat = [1.2, 1.2, 1.14, 1.08, 1, 0.92, 0.8, 0.66, 0.52, 0.4][i];
    // cracked ground, glowing while the pillar stands
    const open = Math.min(1, 0.45 + i * 0.3);
    if (i <= 8)
      for (const c of p.cracks)
        for (let k = 0; k + 1 < c.length; k++) {
          if (k / c.length > open) break;
          const [x0, y0] = c[k];
          const [x1, y1] = c[k + 1];
          const hex = i <= 4 ? R.ember[4] : i <= 6 ? R.ember[3] : R.blood[2];
          line(f, cx + x0, root + y0 + 1, cx + x1, root + y1 + 1, R.blood[0]);
          line(f, cx + x0, root + y0, cx + x1, root + y1, hex);
        }
    if (i >= 6) {
      const m = (i - 6) / 3;
      const s = bodyFrame(f);
      for (let k = 0; k < 7; k++)
        puff(s, cx - 12 + k * 4, root - 34 - 26 * m - ((k * 7) % 5) * 5, 4 + 3 * m, 0.8, {
          lit: 0.5,
          seed: k + 2,
        });
      paintBody(f, s, SMOKE_BODY, [0.2, 0.62, 0.9], { dither: 0.7 - 0.42 * m, block: 2 });
    }
    const b = bodyFrame(f);
    if (grow > 0) {
      for (const tg of p.tongues)
        flameTongue(
          b,
          cx + tg.x,
          root + 1 - (tg.x * tg.x) / 48,
          92 * tg.h * grow,
          tg.w * (0.6 + 0.4 * grow),
          {
            sway: tg.sway * (0.5 + 0.2 * i),
            wob: 2.6,
            ph: tg.ph + i * 1.5,
            rim: 2.6,
            seed: 11 + i * 7 + tg.x,
          },
        );
      puff(b, cx, root - 2 - 9 * grow, 9 * grow + 4, 0.95, {
        lit: 0.1,
        seed: 5 + i,
        scallop: 0.22,
      });
    }
    if (i === 0)
      for (let k = 0; k < 9; k++) {
        const a = -Math.PI + (k / 8) * Math.PI;
        stroke(
          b,
          cx,
          root - 4,
          cx + Math.cos(a) * 30,
          root - 4 + Math.sin(a) * 24,
          8,
          0.8,
          1,
          0.7,
          0.8,
        );
      }
    heatShade(b, cx, root - 10, 11 + 4 * grow, 78 * grow + 10, heat);
    if (i >= 5 && i <= 8) {
      const k = (i - 5) / 3;
      const loose = bodyFrame(f);
      for (const fk of p.flicks)
        flameTongue(
          loose,
          cx + fk.x + fk.sway * k,
          root - fk.y - 14 * k,
          fk.h * (1 - 0.6 * k),
          2.2,
          {
            sway: fk.sway,
            rim: 1.2,
            seed: i + (fk.x | 0),
            round: 0.6,
          },
        );
      heatShade(loose, cx, root - 44, 30, 60, 0.95 - 0.4 * k);
      paintBody(f, loose, FIRE_BODY, FIRE_STOPS);
    }
    paintBody(f, b, FIRE_BODY, FIRE_STOPS);
    if (i <= 4) {
      const w = [5, 7, 6, 5, 3.5][i];
      stroke(f, cx, root - 4, cx, root - 64 * grow, w, 1, 1.15, 0.55, 1.2);
    }
    if (i <= 5) {
      const k = ease.outCubic(i / 5);
      ring(f, cx, root, lerp(14, 35, k), lerp(5, 12.5, k), 1.6, 1 - 0.75 * k);
    }
    for (const e of p.embers) {
      const k = clamp01((t - e.late) / (1 - e.late));
      if (k <= 0) continue;
      const x = cx + Math.cos(e.a) * e.d * ease.outQuad(k);
      const y = root - 44 + Math.sin(e.a) * e.d * ease.outQuad(k) + 34 * k * k;
      mote(f, x, y, k < 0.35 ? 2 : 1, 1.08 - 0.7 * k);
    }
  },
};

// ---------------------------------------------------------------- Brilliance -----

/** A falling shaft: wide and pale outside, white-hot down the middle. */
function shaft(f, x, foot, height, w, v) {
  if (v <= 0) return;
  stroke(f, x, foot - height, x, foot, w, w, 0.3 * v, 0.66 * v, 1.2);
  stroke(f, x, foot - height, x, foot, Math.max(1, w * 0.4), Math.max(1, w * 0.4), 0.8 * v, v, 2);
}

const LIGHT_LINE = [R.ember[3], R.ember[4], R.ember[5], R.ember[6]];

// Three shafts, one after another, and a halo thrown out along the ground.
const brilliance = {
  key: 'fx_light_ii',
  size: [64, 80],
  anchor: [0.5, 54 / 80],
  ramp: 'gilt',
  role: 'impact',
  solidOnTop: false,
  durations: [46, 32, 36, 40, 44, 46, 46, 48, 48],
  setup: (rng) => ({
    motes: Array.from({ length: 16 }, () => ({
      x: rng.range(-20, 20),
      y: rng.range(-2, 12),
      rise: rng.range(14, 32),
      spark: rng() < 0.45,
    })),
  }),
  draw(f, i, { t, p }) {
    const cx = 32;
    const cy = 54;
    const foot = cy + 12;
    const at = (n) => [1.1, 0.85, 0.5, 0.2][i - n] ?? 0;
    shaft(f, cx - 15, foot, 60, 5 * Math.min(1, at(1) + 0.2), at(1));
    shaft(f, cx + 15, foot + 1, 62, 5 * Math.min(1, at(2) + 0.2), at(2));
    shaft(f, cx, foot - 4, 64, 8 * Math.min(1, at(0) + 0.2), at(0));
    const k = ease.outCubic(t);
    const b = bodyFrame(f);
    ring(b, cx, foot, lerp(9, 27, k), lerp(3.4, 9.5, k), 1.5, 1 - 0.6 * k);
    paintBody(f, b, LIGHT_LINE, LINE_STOPS, { dither: i >= 6 ? 0.85 - (i - 5) * 0.22 : null });
    ring(f, cx, foot, lerp(9, 27, k), lerp(3.4, 9.5, k), 1.2, 0.9 * (1 - k));
    const flare = [1, 0.8, 0.55, 0.3, 0.12][i] ?? 0;
    if (flare > 0) {
      for (let n = 0; n < 8; n++) {
        const a = (n / 8) * TAU;
        const d = (n % 2 ? 13 : 24) * flare;
        gline(f, cx, cy, cx + Math.cos(a) * d, cy + Math.sin(a) * d, 1.1, 0.35);
      }
      disc(f, cx, cy, 5 * (0.5 + 0.5 * flare), 1.2, 0.8);
    }
    if (i === 1 || i === 2) sparkle(f, cx - 15, foot - 3, 5, 1.1);
    if (i === 2 || i === 3) sparkle(f, cx + 15, foot - 2, 5, 1.1);
    if (i >= 1) {
      const m = ease.outQuad((i - 1) / 7);
      for (const mo of p.motes) {
        const y = foot - 4 + mo.y - mo.rise * m;
        if (mo.spark) sparkle(f, cx + mo.x, y, m < 0.5 ? 2 : 1, 1.05 - 0.65 * m);
        else mote(f, cx + mo.x, y, m < 0.4 ? 2 : 1, 1.05 - 0.6 * m);
      }
    }
  },
};

// ---------------------------------------------------------------- Crownlight -----

// A crown of light closes over the target and comes down as a column of dawn.
const crownlight = {
  key: 'fx_light_iii',
  size: [80, 112],
  anchor: [0.5, 82 / 112],
  ramp: 'gilt',
  role: 'impact',
  solidOnTop: false,
  durations: [48, 28, 36, 42, 44, 42, 38, 36, 36, 36],
  setup: (rng) => ({
    motes: Array.from({ length: 24 }, () => ({
      x: rng.range(-26, 26),
      y: rng.range(-4, 10),
      rise: rng.range(20, 56),
      spark: rng() < 0.5,
    })),
  }),
  draw(f, i, { t, p }) {
    const cx = 40;
    const cy = 82;
    const foot = cy + 15;
    const k = ease.outCubic(t);
    const column = [1.1, 1.08, 1, 0.92, 0.72, 0.46, 0.22][i] ?? 0;
    if (column > 0) {
      const w = [16, 26, 28, 25, 19, 12, 6][i];
      const end = foot - w * 0.36;
      stroke(f, cx, 0, cx, end, w, w * 1.1, 0.26 * column, 0.6 * column, 1.1);
      stroke(f, cx, 0, cx, end, w * 0.42, w * 0.5, 0.7 * column, 1.08 * column, 1.6);
      for (const [dx, v] of [
        [-0.42, 0.75],
        [0.42, 0.75],
      ])
        gline(f, cx + w * dx, 4, cx + w * dx, foot - 3, v * column * 0.6, v * column);
    }
    // the crown: points standing on a hoop that sinks from above the head to the ground
    const sink = [0, 0.12, 0.35, 0.62, 0.86, 1, 1, 1, 1, 1][i];
    const hoop = lerp(cy - 34, foot, ease.inQuad(sink));
    const rx = lerp(17, 34, sink);
    const ry = rx * 0.36;
    const v = [1, 1, 1, 1, 1, 0.85, 0.62, 0.42, 0.26, 0][i];
    if (v > 0) {
      const b = bodyFrame(f);
      ring(b, cx, hoop, rx, ry, 1.7, v);
      for (let n = 0; n < 8; n++) {
        const a = (n / 8) * TAU + 0.39 + i * 0.09;
        const x = cx + Math.cos(a) * rx;
        const y = hoop + Math.sin(a) * ry;
        const h = (n % 2 ? 6 : 11) * (i < 6 ? 1 : 0.5);
        stroke(b, x, y, x, y - h, 5, 0.8, v, v);
        if (i < 5) f.g(Math.round(x), Math.round(y - h), 1.1);
      }
      paintBody(f, b, LIGHT_LINE, LINE_STOPS, { dither: i >= 6 ? 0.85 - (i - 5) * 0.17 : null });
      if (i < 6) ring(f, cx, hoop, rx, ry, 1, 0.8 * v);
    }
    if (i <= 4) {
      const flare = 1 - i * 0.2;
      for (let n = 0; n < 12; n++) {
        const a = (n / 12) * TAU + 0.13;
        const d = (n % 2 ? 17 : 30) * flare;
        gline(f, cx, cy, cx + Math.cos(a) * d, cy + Math.sin(a) * d * 0.9, 1.1, 0.3);
      }
      disc(f, cx, cy, 6.5 * flare + 1, 1.2, 0.85);
    }
    if (i >= 2) {
      const m = ease.outQuad((i - 2) / 7);
      for (const mo of p.motes) {
        const y = foot - 6 + mo.y - mo.rise * m;
        if (mo.spark) sparkle(f, cx + mo.x * (1 + 0.2 * k), y, m < 0.5 ? 2 : 1, 1.05 - 0.65 * m);
        else mote(f, cx + mo.x * (1 + 0.2 * k), y, m < 0.4 ? 2 : 1, 1.05 - 0.6 * m);
      }
    }
  },
};

// ---------------------------------------------------------------- in flight ------

// Wildfire swims: a head on a weaving body.
const projWildfire = {
  key: 'fx_proj_fire_ii',
  size: [38, 22],
  ramp: 'ember',
  role: 'projectile',
  directional: true,
  loop: true,
  solidOnTop: false,
  anchor: [30 / 38, 0.5],
  durations: [38, 38, 38, 38],
  draw(f, i) {
    const cy = 11;
    const b = bodyFrame(f);
    for (let s = 0; s <= 1; s += 0.03) {
      const x = 30 - s * 27;
      const y = cy + Math.sin(s * TAU * 1.15 - (i / 4) * TAU) * 5 * Math.min(1, s * 2.2);
      puff(b, x, y, lerp(4.4, 1, s), 1 - 0.35 * s, { lit: 0.1, seed: 2, scallop: 0.05 });
    }
    heatShade(b, 31, cy, 17, 11, 1.15);
    paintBody(f, b, FIRE_BODY, FIRE_STOPS);
    disc(f, 31, cy, 2.2, 1.15, 0.8);
    mote(f, 5 - (i % 2) * 2, cy + (i % 2 ? 4 : -4), 1, 0.8);
  },
};

// Conflagration's seed: a white-hot heart in a long mane.
const projConflagration = {
  key: 'fx_proj_fire_iii',
  size: [40, 24],
  ramp: 'ember',
  role: 'projectile',
  directional: true,
  loop: true,
  solidOnTop: false,
  anchor: [29 / 40, 0.5],
  durations: [38, 38, 38, 38],
  draw(f, i) {
    const cx = 29;
    const cy = 12;
    const b = bodyFrame(f);
    const wob = [0, 1.5, 0, -1.5][i];
    stroke(b, cx, cy, cx - 25, cy + wob, 13, 1, 1, 0.5, 0.8);
    stroke(b, cx - 2, cy - 4, cx - 19, cy - 8 - wob, 5, 0.6, 0.9, 0.5, 0.8);
    stroke(b, cx - 2, cy + 4, cx - 19, cy + 8 - wob, 5, 0.6, 0.9, 0.5, 0.8);
    puff(b, cx, cy, 7, 1, { lit: 0, seed: i + 1, scallop: 0.12 });
    heatShade(b, cx + 1, cy, 15, 11, 1.2);
    paintBody(f, b, FIRE_BODY, FIRE_STOPS);
    disc(f, cx + 1, cy, 3.8, 1.2, 0.85);
    const a = (i / 4) * TAU;
    mote(f, cx + Math.cos(a) * 9, cy + Math.sin(a) * 9, 2, 1);
    mote(f, cx - Math.cos(a) * 9, cy - Math.sin(a) * 9, 2, 1);
  },
};

function projStar(key, arm, halo) {
  const size = arm * 2 + 5;
  return {
    key,
    size: [size, size],
    ramp: 'gilt',
    role: 'projectile',
    loop: true,
    durations: [45, 45, 45, 45],
    draw(f, i) {
      const c = (size - 1) / 2;
      sparkle(f, c, c, arm - (i % 2), 1.1);
      const d = Math.round(arm * 0.45);
      for (const [sx, sy] of [
        [1, 1],
        [1, -1],
        [-1, 1],
        [-1, -1],
      ])
        gline(f, c, c, c + sx * d, c + sy * d, 0.9, 0.35);
      disc(f, c + 0.5, c + 0.5, halo * 0.45, 1.15);
      ring(f, c + 0.5, c + 0.5, halo, halo, 1, 0.7, { dash: 8, dashPhase: i * 0.5 });
    },
  };
}

const FIRE_LINE = [R.blood[2], R.ember[3], R.ember[4], R.ember[5]];
const DARK_LINE = [R.unlight[1], R.unlight[2], R.unlight[3], R.unlight[4]];
const WIND_LINE = [R.verdigris[1], R.verdigris[2], R.verdigris[3], R.verdigris[4]];

export const TOME_ANIMS = [
  castCircle('fx_cast_fire', 'ember', FIRE_LINE),
  castCircle('fx_cast_light', 'gilt', LIGHT_LINE),
  castCircle('fx_cast_dark', 'unlight', DARK_LINE),
  castCircle('fx_cast_wind', 'wind', WIND_LINE),
  castCircle('fx_cast_ice', 'ice', ICE_LINE, { arms: 6 }),
  castCircle('fx_cast_heal', 'verdigris', WIND_LINE),
  targetCircle('fx_mark_fire', 'ember', FIRE_LINE, { ticks: 6, star: true }),
  targetCircle('fx_mark_light', 'gilt', LIGHT_LINE, { ticks: 8 }),
  wildfire,
  conflagration,
  brilliance,
  crownlight,
  projWildfire,
  projConflagration,
  projStar('fx_proj_light_ii', 7, 4),
  projStar('fx_proj_light_iii', 10, 6),
];
