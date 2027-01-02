// clothShots.js — the seven shots in which the cloth is drawn shut over it, for
// ui/lastThread/FilmStage.js (docs/specs/last-thread.md). The second and third are stand-ins
// made from stills of the films until their own paintings are drawn.

import {
  bayer,
  clamp,
  copy,
  dim,
  dissolve,
  dot,
  ease,
  glow,
  H,
  lerp,
  luma,
  mix,
  put,
  putScaled,
  ramp,
  rgb,
  scale,
  thread,
  W,
  wash,
} from './pixelKit.js';

const GOLD = rgb(255, 214, 120);
const PALE = rgb(255, 240, 196);
const AMBER = rgb(214, 128, 40);
const RED = rgb(226, 52, 48);
const DUSK = rgb(150, 158, 190);

/** The gap left over the eye when the cloth hangs in the door. */
const gapAt = (x, y) => {
  const v = (y - 112) / 72;
  return Math.abs(v) < 1 ? Math.abs(x - 240) / (47 * Math.cos((Math.PI / 2) * v) ** 0.8) : 9;
};
const onCloth = (x, y) =>
  y >= 14 && y <= 196 && x >= 41 - (11 * y) / 200 && x <= 437 + (15 * y) / 200;

/** Gold light that is never quite still. */
const flicker = (t) => 1 + 0.07 * Math.sin(t * 7) + 0.04 * Math.sin(t * 17.3);

/** 1: the hall, the eye open in it; the cloth comes down off the pillars over everything but it. */
export const clothDrops = {
  ms: 5000,
  rest: 3,
  focus: [240, 120],
  sounds: [
    [900, 'sfx_cloak_turn', 1],
    [1450, 'sfx_quake', 0.5],
  ],
  paint(f, t, { plates }) {
    const full = plates['door-tied'];
    copy(f, plates['hall-empty']);
    // The eye with nothing round it, and the light it throws on the water.
    dissolve(f, full, (x, y) => (y > 186 ? ramp(t, 0, 0.5) : clamp(1.5 - gapAt(x, y), 0, 1)));
    const fall = t < 0.9 ? 0 : clamp(((t - 0.9) / 0.56) ** 2, 0, 1);
    glow(f, 240, 112, 120, AMBER, 0.5 * (1 - fall) * flicker(t));
    const u = t - 1.46;
    const { px } = full;
    for (let y = 0, i = 0; y < 198; y++)
      for (let x = 0; x < W; x++, i++) {
        if (!onCloth(x, y)) {
          if (fall > 0 && y < 40) f[i] = px[i];
          continue;
        }
        const sway =
          u > 0
            ? 7 *
              Math.exp(-u * 3.2) *
              Math.cos(u * 15 - Math.abs(x - 240) / 60) *
              Math.sin((Math.PI * y) / 200)
            : 0;
        const from = Math.round(y + 196 * (1 - fall) - sway);
        if (
          from < 15 ||
          (from > 184 && fall < 1) ||
          from > 196 ||
          !onCloth(x, from) ||
          gapAt(x, from) < 1
        )
          continue;
        f[i] = px[from * W + x];
      }
    const k = flicker(t);
    for (let y = 40; y < 236; y++)
      for (let x = 176; x < 304; x++) {
        const i = y * W + x;
        if (luma(f[i]) > 120 && (gapAt(x, y) < 1 || y > 196)) f[i] = scale(f[i], k);
      }
    dim(f, ramp(t, 0, 0.5));
  },
};

/** The dark folds behind them, lit in gold from one side. */
function folds(f, plates, t, side) {
  const { px } = plates['hand-bare'];
  for (let y = 0, i = 0; y < H; y++)
    for (let x = 0; x < W; x++, i++) {
      const d = side > 0 ? W - 1 - x : x;
      const q = (d + Math.round(t * 3)) % 372;
      f[i] = px[y * W + 292 + (q < 186 ? q : 371 - q)];
    }
  const k = flicker(t);
  wash(f, AMBER, (x) => 0.46 * k * ramp(side > 0 ? x : W - x, 190, 560) ** 1.4);
}

/** 2: Sera draws them tight, and they slip, because nothing crosses them. */
export const seraPulls = {
  ms: 5000,
  rest: 2,
  focus: [250, 135],
  sounds: [
    [200, 'sfx_light', 0.6],
    [3000, 'sfx_shatter', 0.25],
  ],
  paint(f, t, { plates }) {
    folds(f, plates, t, 1);
    const slip = ease(t, 2.8, 4.8);
    const x0 = Math.round(-6 + 5 * Math.sin(t * 1.5) * (1 - slip) + 8 * slip);
    const y0 = Math.round(2 * Math.sin(t * 1.5 + 1));
    const far = [x0 + 424, y0 + 176];
    const near = [x0 + 196, y0 + 208];
    const line = (from, k, hand) => {
      const end = [W + 30, 8 + k * 27];
      const sag = slip * (26 + ((k * 37) % 23)) + 3 * Math.sin(t * 2.2 + k);
      const late = ramp(t, 3.4 + ((k * 7) % 10) * 0.11, 4.6 + ((k * 7) % 10) * 0.05);
      const c = mix(GOLD, PALE, 0.5 + 0.5 * Math.sin(t * 5 - k * 1.3));
      thread(
        f,
        (q) => [
          lerp(from[0], end[0], q) + late * 70 * (1 - q),
          lerp(from[1], end[1], q) + Math.sin(Math.PI * q) * sag + late * 40 * (1 - q) * q,
        ],
        { c: scale(c, 1 - 0.55 * late), n: 300, k: hand ? 1 : 0.85 },
      );
    };
    for (let k = 1; k < 10; k += 2) line(near, k, false);
    put(f, plates['sera-weaves'], x0, y0);
    for (let k = 0; k < 10; k += 2) line(far, k, true);
    line(far, 5, true);
    thread(
      f,
      (q) => [
        lerp(near[0], far[0] - 8, q),
        lerp(near[1], far[1] + 2, q) - 5 * Math.sin(Math.PI * q),
      ],
      {
        c: PALE,
        n: 240,
      },
    );
    glow(f, far[0], far[1], 26, GOLD, 0.35 * (1 - slip));
  },
};

/** The threads that hang between him and whoever looks. */
const WARP = Array.from({ length: 15 }, (_, i) => 16 + i * 21);
const STROKES = [0.7, 2.1, 3.5];

/** 3: from the other side Emrys puts a red one through them with his sword, stroke by stroke. */
export const heThrusts = {
  ms: 5000,
  rest: 4.6,
  focus: (t) => [lerp(250, 200, ease(t, 0.5, 3)), 130],
  sounds: STROKES.map((at) => [at * 1000, 'sfx_sword', 0.7]),
  paint(f, t, { plates }) {
    folds(f, plates, t, -1);
    let out = 0;
    let row = 0;
    STROKES.forEach((at, i) => {
      const u = t - at;
      if (u < -0.35) return;
      row = i;
      out = u < 0 ? -0.12 * ease(u, -0.35, 0) : u < 0.1 ? u / 0.1 : 1 - ease(u, 0.35, 0.95);
    });
    const x0 = Math.round(54 - 50 * out);
    const y0 = Math.round(-2 + 3 * out - row * 5);
    const tip = [x0 + 2, y0 + 77];
    const sway = (x, y) => x + Math.round(1.3 * Math.sin(t * 1.7 + x * 0.3 + y / 90));
    const warp = (front) =>
      WARP.forEach((x, k) => {
        const c = scale(GOLD, 0.72 + 0.28 * Math.sin(t * 3.1 + k * 1.9));
        for (let y = 0; y < H; y++) {
          const at = sway(x, y);
          dot(f, at + 1, y, scale(c, 0.35), 0.7);
          dot(f, at, y, c, front ? 1 : 0.9);
        }
      });
    put(f, plates['him-thrusts'], x0, y0);
    warp(true);
    // What the strokes leave: over one thread, under the next.
    STROKES.forEach((at, i) => {
      const u = t - at;
      if (u < 0) return;
      const y = 98 + i * 9;
      const reach = lerp(330, 0, ease(u, 0, 0.2));
      thread(
        f,
        (q) => [lerp(reach, 330, q), y + 1.5 * Math.sin(q * 9 + i) + (1 - ease(u, 0, 0.5)) * 6],
        {
          c: RED,
          edge: rgb(96, 14, 22),
          n: 420,
          clip: (x) => WARP.every((w, k) => Math.abs(x - w) > 2 || (k + i) % 2 === 0),
        },
      );
    });
    // The one on his sword's point, trailing back.
    thread(
      f,
      (q) => [
        lerp(tip[0], 340, q),
        lerp(tip[1], 98 + row * 9, q) + 34 * Math.sin(Math.PI * q) * (1 - 0.7 * out),
      ],
      { c: RED, edge: rgb(96, 14, 22), n: 360 },
    );
  },
};

/** Inside the gap seen close: how far a point is from its middle line, 0..1 inside. */
const SIDES = [
  [3, 238, 254],
  [20, 224, 254],
  [42, 206, 272],
  [70, 186, 292],
  [98, 170, 308],
  [122, 159, 317],
  [134, 158, 319],
  [152, 163, 314],
  [176, 174, 302],
  [202, 190, 286],
  [229, 208, 268],
  [251, 224, 252],
  [264, 234, 240],
];
const SPAN = Array.from({ length: H }, (_, y) => {
  const i = SIDES.findIndex(([row]) => row >= y);
  if (i < 0 || y < 3) return null;
  const [y1, l1, r1] = SIDES[i];
  const [y0, l0, r0] = SIDES[Math.max(0, i - 1)];
  const p = y1 === y0 ? 0 : (y - y0) / (y1 - y0);
  return [lerp(l0, l1, p), lerp(r0, r1, p)];
});
const inside = (x, y) => Boolean(SPAN[y]) && x >= SPAN[y][0] && x <= SPAN[y][1];
const ROW = 6;

/** 4: close to: red goes across gold, row on row from the foot, till only a slit is open. */
export const gapCloses = {
  ms: 5000,
  rest: 4.6,
  focus: [238, 132],
  sounds: [
    [0, 'sfx_equip', 0.35],
    [900, 'sfx_equip', 0.35],
    [1800, 'sfx_equip', 0.35],
    [2700, 'sfx_equip', 0.35],
    [3600, 'sfx_equip', 0.35],
  ],
  paint(f, t, { plates }) {
    const { px } = plates['cloth-near'];
    const red = plates['weave-red'].px;
    const cream = plates['weave-cream'].px;
    const made = clamp(t / 4.5, 0, 1) * 34;
    const level = 264 - Math.floor(made) * ROW;
    const across = made % 1;
    const light = clamp((level - 20) / 230, 0, 1);
    for (let y = 0, i = 0; y < H; y++)
      for (let x = 0; x < W; x++, i++) {
        if (!inside(x, y)) {
          const k = Math.floor((0.62 + 0.38 * light) * 8 + bayer(x, y)) / 8;
          f[i] = k >= 1 ? px[i] : scale(px[i], k);
          continue;
        }
        const laid =
          y >= level ||
          (y >= level - ROW &&
            (Math.floor(made) % 2
              ? x < lerp(SPAN[y][0], SPAN[y][1], across)
              : x > lerp(SPAN[y][1], SPAN[y][0], across)));
        if (laid) {
          const old = clamp((y - level - 20) / 46 + 0.5 * (bayer(x, y) - 0.5), 0, 1);
          f[i] = mix(red[i] || px[i], cream[i] || px[i], Math.round(old * 6) / 6);
          continue;
        }
        // Below the painting's own woven half the light is the upper half's, turned over.
        const from = y < 128 ? y : Math.max(4, 255 - y);
        f[i] = scale(px[from * W + x], (0.3 + 0.7 * light) * flicker(t));
      }
    const y = level - 3;
    if (SPAN[y] && made < 34) {
      const [l, r] = SPAN[y];
      const x = Math.floor(made) % 2 ? lerp(l, r, across) : lerp(r, l, across);
      glow(f, x, y, 9, RED, 0.7);
      dot(f, x, y, PALE);
    }
    dim(f, ramp(t, 0, 0.25));
  },
};

/** 5: the last of them leave her hand. */
export const threadsGo = {
  ms: 4000,
  rest: 3.6,
  focus: [260, 140],
  sounds: [[1300, 'sfx_chime', 0.4]],
  paint(f, t, { plates }) {
    copy(f, plates['hand-threads']);
    for (let y = 0, i = 0; y < H; y++)
      for (let x = 0; x < W; x++, i++) {
        const c = f[i];
        const r = c & 255;
        if (x > 265 && r > 95 && r > ((c >>> 16) & 255) * 1.9)
          f[i] = mix(c, PALE, 0.25 + 0.25 * Math.sin(x * 0.09 - t * 4.2));
      }
    const p = ramp(t, 1.1, 2.7);
    dissolve(f, plates['hand-bare'], (x) => p * 1.9 - (1 - x / W) * 0.9);
    dim(f, ramp(t, 0, 0.3));
  },
};

const MOUND_FOOT = 187;
const LIGHTS = Array.from({ length: 74 }, (_, i) => {
  const a = Math.sin(i * 127.1 + 11.7) * 43758.5453;
  const b = Math.sin(i * 269.5 + 3.1) * 43758.5453;
  const c = Math.sin(i * 83.3 + 7.9) * 43758.5453;
  const q = (v) => v - Math.floor(v);
  return {
    x: 128 + q(a) * 224,
    at: 1.2 + q(b) ** 0.8 * 4.6,
    speed: 34 + q(c) * 30,
    gold: i % 3 > 0,
    turn: q(a * 7) * 6,
  };
});

/** 6: the eye shuts, what it ate goes up out of the top of the cloth, and the cloth sinks. */
export const eyeShuts = {
  ms: 8000,
  rest: 4,
  focus: [240, 130],
  sounds: [
    [500, 'sfx_ward_break', 0.5],
    [1500, 'sfx_heal', 0.45],
    [3600, 'sfx_heal', 0.35],
  ],
  paint(f, t, { plates }) {
    copy(f, plates['hall-empty']);
    const low = ease(t, 2.6, 7.2);
    const tall = lerp(1, 0.1, low) * (1 + 0.02 * Math.sin(t * 2.4) * (1 - low));
    putScaled(f, plates['cloth-lump'], 240, MOUND_FOOT, 240, MOUND_FOOT, 1 + 0.05 * low, tall);
    const top = MOUND_FOOT - 158 * tall;
    // The slit, closing from both ends.
    const open = 1 - ease(t, 0.35, 1.15);
    if (open > 0) {
      const half = 44 * open;
      glow(f, 240, 128, 30 + 60 * open, GOLD, 0.8 * open);
      for (let y = -half; y <= half; y++) {
        const w = 2.6 * open * (1 - (y / half) ** 2);
        for (let x = -Math.ceil(w); x <= w; x++)
          dot(f, 240 + x, 128 + y, Math.abs(x) < w - 1 ? PALE : GOLD);
      }
    }
    for (const { x, at, speed, gold, turn } of LIGHTS) {
      const u = t - at;
      if (u < 0 || u > 4.5) continue;
      const y = MOUND_FOOT - 30 * tall - u * speed;
      const px =
        x + (240 - x) * ramp(y, MOUND_FOOT - 20, top) * 0.35 + 3 * Math.sin(u * 1.7 + turn);
      const k = ramp(u, 0, 0.5) * (1 - ramp(y, 34, -4)) * (y > top ? 0.55 : 1);
      if (k <= 0) continue;
      const c = gold ? GOLD : PALE;
      glow(f, px, y, 7, c, 0.6 * k);
      dot(f, px, y, PALE, k);
      dot(f, px, y + 1, c, 0.8 * k);
      if (y < top) dot(f, px, y + 3, c, 0.35 * k);
    }
    lantern(f, t);
    dim(f, ramp(t, 0, 0.35));
  },
};

/** 7: the same hall, and the cloth flat on the floor of an empty pit. */
export const allQuiet = {
  ms: 3000,
  rest: 2.6,
  focus: [262, 150],
  sounds: [[900, 'sfx_chime', 0.25]],
  paint(f, t, { plates }) {
    copy(f, plates['hall-empty']);
    putScaled(f, plates['cloth-lump'], 240, MOUND_FOOT, 240, MOUND_FOOT, 1.05, 0.1);
    const day = ease(t, 0.3, 2.6);
    wash(
      f,
      DUSK,
      (x, y) =>
        day *
        0.34 *
        clamp(1 - Math.abs(x - 240) / (60 + y * 0.75), 0, 1) *
        clamp(1.1 - y / 330, 0, 1),
    );
    lantern(f, t);
  },
};

function lantern(f, t) {
  glow(f, 390, 226, 26, AMBER, 0.45 * (1 + 0.16 * Math.sin(t * 9) * Math.sin(t * 5.3)));
}

export const CLOTH_SHOTS = [
  clothDrops,
  seraPulls,
  heThrusts,
  gapCloses,
  threadsGo,
  eyeShuts,
  allQuiet,
];
/** The pictures they are made of. */
export const CLOTH_PLATES = [
  'hall-empty',
  'door-tied',
  'hand-bare',
  'sera-weaves',
  'him-thrusts',
  'cloth-near',
  'weave-red',
  'weave-cream',
  'hand-threads',
  'cloth-lump',
];
