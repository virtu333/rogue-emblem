// shoreShots.js — under the water, and the lake the morning after: the last shots of the last
// thread, for ui/lastThread/FilmStage.js (docs/specs/last-thread.md). The lake is painted here;
// the two shots under water are stand-ins made from the films and free clips.

import { makeNoise } from '../keyart/plateKit.js';
import {
  bayer,
  clamp,
  copy,
  dim,
  dot,
  ease,
  glow,
  H,
  lerp,
  mix,
  put,
  ramp,
  reflect,
  rgb,
  scale,
  sheetFrame,
  W,
  wash,
} from './pixelKit.js';

const WHITE = rgb(255, 250, 240);
const PALE = rgb(255, 240, 196);
const SUN = rgb(255, 226, 138);
const COLS = 5;

const BUBBLES = Array.from({ length: 26 }, (_, i) => {
  const q = (v) => v - Math.floor(v);
  return {
    x: 60 + q(Math.sin(i * 91.7) * 9631.1) * 210,
    y: q(Math.sin(i * 37.3) * 5471.9) * 300,
    speed: 20 + q(Math.sin(i * 17.9) * 7177.3) * 26,
    big: i % 5 === 0,
  };
});

/** 1: he goes down on his back, and the light gets smaller. */
export const heSinks = {
  ms: 4000,
  rest: 2,
  focus: (t) => [lerp(170, 210, ease(t, 0, 4)), 130],
  sounds: [[0, 'sfx_sword_sinks', 0.5]],
  paint(f, t, { plates }) {
    sheetFrame(f, plates['water-sinks'], clamp(Math.floor(t * 2.6), 0, 9), COLS);
    for (const { x, y, speed, big } of BUBBLES) {
      const at = H + 10 - ((y + t * speed) % 300);
      const px = x + 2 * Math.sin(t * 2 + y);
      dot(f, px, at, rgb(206, 180, 236), 0.7);
      if (!big) continue;
      dot(f, px + 2, at, rgb(206, 180, 236), 0.5);
      dot(f, px + 1, at - 1, rgb(240, 220, 255), 0.7);
      dot(f, px + 1, at + 1, rgb(150, 120, 190), 0.6);
    }
    dim(f, Math.min(ramp(t, 0, 0.5), 1 - 0.25 * ramp(t, 2, 4)));
  },
};

/** Who else has hold of him: the arm's picture, which way it comes, and when. */
const ARMS = [
  { plate: 'arm-steel', flip: true, x: -128, y: -44, at: 2.15 },
  { plate: 'arm-teal', flip: false, x: 196, y: -76, at: 2.5 },
  { plate: 'arm-rust', flip: true, x: -214, y: -8, at: 2.85 },
  { plate: 'arm-olive', flip: false, x: 262, y: -104, at: 3.15 },
];

/** 2: a hand has his wrist, then another, then a chain of them up to the light; they pull. */
export const theyTakeHim = {
  ms: 5200,
  rest: 3.6,
  focus: (t) => [lerp(270, 200, ease(t, 0.4, 2)), 130],
  sounds: [
    [1900, 'sfx_equip', 0.7],
    [2450, 'sfx_equip', 0.5],
    [2900, 'sfx_equip', 0.5],
    [3500, 'sfx_light', 0.8],
  ],
  paint(f, t, { plates }) {
    sheetFrame(f, plates['water-grip'], clamp(Math.floor(t * 6), 0, 12), COLS);
    for (const { plate, flip, x, y, at } of ARMS) {
      if (t < at || !plates[plate]) continue;
      const p = 1 - ease(t, at, at + 0.32);
      put(f, plates[plate], x + (flip ? -1 : 1) * p * 70, y - p * 120, { flip, shade: under });
    }
    const up = ease(t, 3.5, 5) * 96;
    if (up > 0) {
      const d = Math.round(up);
      for (let y = 0; y < H; y++) {
        const from = Math.min(H - 1, y + d);
        f.copyWithin(y * W, from * W, from * W + W);
      }
    }
    const white = ramp(t, 3.4, 5);
    glow(f, 240, -10, 90 + 260 * white, PALE, 0.25 + white);
    wash(f, WHITE, (x, y) => white * 2.1 - clamp(y / H, 0, 1) * 0.9);
    dim(f, ramp(t, 0, 0.3));
  },
};
/** What is under water is its colour. */
const DEEP = rgb(88, 58, 128);
const under = (c, x, y) => mix(c, DEEP, 0.2 + 0.3 * clamp(y / H, 0, 1));

// ── The lake at dawn ──────────────────────────────────────────────────────

/** The painted lake is taller than the window: the picture can look up from the stones. */
const TALL = 320;
const LINE = 168;
const SUN_AT = [240, LINE - 27];
const SUN_R = 21;
const SKY = [
  [0, [92, 92, 156]],
  [0.3, [142, 112, 172]],
  [0.52, [206, 132, 164]],
  [0.72, [244, 158, 138]],
  [0.88, [255, 192, 130]],
  [1, [255, 222, 158]],
];
const LAKE = [
  [0, [246, 190, 140]],
  [0.1, [222, 146, 146]],
  [0.3, [164, 110, 158]],
  [0.62, [100, 84, 142]],
  [1, [66, 60, 112]],
];
const along = (stops, p) => {
  const i = Math.max(
    1,
    stops.findIndex(([at]) => at >= p),
  );
  const [a, from] = stops[i - 1];
  const [b, to] = stops[i];
  const k = clamp((p - a) / (b - a), 0, 1);
  return rgb(...from.map((v, c) => (v + (to[c] - v) * k) | 0));
};
const banded = (stops, p, n, x, y) =>
  along(stops, clamp((Math.floor(p * n + bayer(x, y)) + 0.5) / n, 0, 1));

/** Hills on the far shore: how high each stands at x. */
const hillFar = (x, n) => 7 + 5 * n(x / 60, 3.3) + 4 * n(x / 19, 8.1);
const hillNear = (x, n) =>
  34 * Math.exp(-(((x - 378) / 54) ** 2)) +
  15 * Math.exp(-(((x - 452) / 46) ** 2)) +
  11 * Math.exp(-(((x - 70) / 88) ** 2)) +
  3.5 * n(x / 11, 1.7) -
  3;

const painted = new Map();
/** The lake with its shore's edge at row `shore`; `ledge` rows of stone, and water below again. */
function lake(shore, ledge = TALL) {
  const key = `${shore}:${ledge}`;
  if (painted.has(key)) return painted.get(key);
  const { fbm2 } = makeNoise(5);
  const n = (x, y) => fbm2(x, y, 3);
  const px = new Uint32Array(W * TALL);
  for (let y = 0; y < TALL; y++)
    for (let x = 0; x < W; x++) {
      let c;
      if (y < LINE) {
        const p = y / LINE;
        c = banded(SKY, p, 15, x, y);
        // Long thin cloud, lit from under.
        const v = n(x / 92 + 4, y / 9 + 2) - 0.5 + 0.1 * Math.sin(y / 13);
        const k = clamp(v * 4.2 - 0.28, 0, 1) * ramp(p, 0.05, 0.3) * (1 - 0.6 * ramp(p, 0.84, 1));
        if (k > bayer(x, y) * 0.9)
          c = mix(c, v > 0.22 ? rgb(255, 196, 150) : rgb(196, 112, 150), 0.62);
        const d = Math.hypot(x - SUN_AT[0], y - SUN_AT[1]);
        if (d <= SUN_R) c = d < SUN_R - 5 ? rgb(255, 247, 206) : SUN;
        else {
          const h = clamp(1 - (d - SUN_R) / 104, 0, 1) ** 2.1;
          const q = Math.floor(h * 7 + bayer(x, y)) / 7;
          if (q > 0) c = mix(c, rgb(255, 232, 160), q * 0.8);
        }
        if (LINE - y < hillFar(x, n))
          c = bayer(x, y) < 0.5 ? rgb(176, 112, 142) : rgb(186, 120, 144);
        const near = hillNear(x, n);
        if (LINE - y < near)
          c =
            LINE - y > near - 1.6 && x < 378
              ? rgb(214, 128, 130)
              : mix(rgb(96, 66, 112), rgb(132, 84, 126), bayer(x, y) > 0.7 ? 1 : 0);
      } else {
        const p = (y - LINE) / (TALL - LINE);
        c = banded(LAKE, p, 13, x, y);
        const far = y - LINE;
        const hill = hillNear(x, n) * 0.8;
        if (far < hill && far > 0) c = mix(c, rgb(104, 70, 116), 0.72);
        const v = n(x / (26 + far * 0.9), y / 2.1 + 40);
        if (v > 0.66) c = mix(c, rgb(255, 186, 150), 0.34 * (1 - p * 0.6));
        else if (v < 0.34) c = mix(c, rgb(78, 66, 124), 0.34);
        if (y === LINE) c = rgb(255, 226, 170);
      }
      // The stones.
      const edge = shore + 2.4 * n(x / 30, 20) * 2 + (x % 97 < 2 ? 1 : 0);
      if (y >= edge && y < shore + ledge) {
        const deep = y - edge;
        const row = Math.floor(deep / 15);
        const joint = (x + row * 41 + 12 * n(row * 3, 7)) % 74;
        let v = 0.34 + 0.3 * n(x / 9, y / 5) - deep * 0.0016;
        if (deep < 2) v = 1;
        else if (deep % 15 < 1.2) v = 0.72;
        if (joint < 1.3 || deep % 15 > 13.6) v *= 0.45;
        const warm = clamp(1 - Math.abs(x - 240) / 300, 0, 1);
        const lit = Math.floor(v * 7 + bayer(x, y)) / 7;
        c = mix(
          rgb(44, 34, 62),
          mix(rgb(150, 112, 148), rgb(255, 196, 142), warm * (deep < 2 ? 1 : 0.35)),
          lit,
        );
      }
      px[y * W + x] = c;
    }
  const plate = { w: W, h: TALL, px };
  painted.set(key, plate);
  return plate;
}

/** The sun on the water, breaking and closing again. */
function glitter(f, y0, to, t, oy) {
  for (let y = Math.max(0, LINE + 1 - oy); y < Math.min(H, to - oy); y++) {
    const far = y + oy - LINE;
    const wide = 12 + far * 0.16 + 3 * Math.sin(far * 0.9);
    const beat = Math.sin(y * 2.3 + t * 1.6) * Math.sin(y * 0.71 - t * 1.1);
    const half = Math.round(wide * (0.55 + 0.45 * beat));
    const off = Math.round(2.4 * Math.sin(y * 1.9 + t * 1.3));
    const k = clamp(0.95 - far / 190, 0.25, 1);
    for (let x = 240 + off - half; x <= 240 + off + half; x++) {
      if (x < 0 || x >= W) continue;
      const q = 1 - Math.abs(x - 240 - off) / (half + 1);
      if (q * k * 1.5 > bayer(x, y))
        f[y * W + x] = mix(f[y * W + x], q > 0.5 ? WHITE : SUN, 0.4 + 0.4 * q);
    }
  }
}
/** Light that catches here and there on still water. */
function glints(f, oy, to, t) {
  for (let i = 0; i < 46; i++) {
    const a = Math.sin(i * 53.1) * 1000;
    const b = Math.sin(i * 97.7) * 1000;
    const x = (a - Math.floor(a)) * W;
    const y = LINE + 4 + (b - Math.floor(b)) ** 1.6 * (to - LINE - 8) - oy;
    const k = Math.sin(t * 1.3 + i * 2.1);
    if (k < 0.35) continue;
    const n = Math.round(2 + k * 4);
    for (let d = -n; d <= n; d++) dot(f, x + d, y, PALE, 0.5 * k * (1 - Math.abs(d) / (n + 1)));
  }
}

const SHORE = 284;
/** The lake from its shore: what they talk over. It comes up out of white. */
export const lakeAtDawn = {
  ms: 5200,
  rest: 5,
  focus: [240, 135],
  paint(f, t) {
    const oy = Math.round(lerp(50, 42, ease(t, 0.6, 5)));
    copy(f, lake(SHORE), 0, oy);
    glitter(f, 0, SHORE, t, oy);
    glints(f, oy, SHORE, t);
    wash(f, WHITE, 1 - ease(t, 0, 1.8));
  },
};

/** Left to right: where each stands on the stones, by the middle of their feet. */
const STAND = [
  ['cael', 42],
  ['voss', 94],
  ['kira', 142],
  ['edric', 198],
  ['sera', 248],
  ['rowan', 304],
  ['astrid', 368],
  ['emrys', 428],
];
const LEDGE = 232;
const STONES = 12;
/** Where he and those who came for him stand, with the reed boat by him; and who the water has. */
export const lastPicture = {
  ms: 11000,
  rest: 9,
  /** An upright phone sees them one after another, then the middle. */
  focus: (t) => [
    t < 7.5 ? lerp(128, 352, ease(t, 1.2, 7.5)) : lerp(352, 262, ease(t, 7.5, 9.5)),
    135,
  ],
  paint(f, t, { plates }) {
    const oy = Math.round(lerp(8, 42, ease(t, 0.5, 6.5)));
    copy(f, lake(LEDGE, STONES), 0, oy);
    glitter(f, 0, LEDGE, t, oy);
    glints(f, oy, LEDGE, t);
    const foot = LEDGE + 6 - oy;
    for (const [who, x] of STAND) {
      const cut = plates[`on-shore-${who}`];
      if (!cut) continue;
      const seen = who === 'emrys' ? plates.boy || cut : cut;
      reflect(f, seen, x - seen.w / 2, foot + STONES - 5, t, {
        shade: (c, was, p) =>
          mix(was, scale(c, 0.9), who === 'emrys' ? 0.84 - 0.3 * p : 0.5 - 0.3 * p),
      });
    }
    for (const [who, x] of STAND) {
      const cut = plates[`on-shore-${who}`];
      if (cut) put(f, cut, x - cut.w / 2, foot - cut.h + 1, { shade: dawnOn(x) });
    }
    if (plates.boat) put(f, plates.boat, 452, foot - 7);
    dim(f, ramp(t, 0, 1.2));
  },
};
/** Low sun behind them: each is a little darker, and warm. */
const dawnOn = () => (c) => mix(scale(c, 0.86), rgb(232, 142, 120), 0.16);

export const RESCUE_SHOTS = [heSinks, theyTakeHim];
export const RESCUE_PLATES = ['water-sinks', 'water-grip', 'arm-steel', 'arm-teal', 'arm-rust', 'arm-olive']; // prettier-ignore
export const SHORE_PLATES = ['figures', 'boy'];
