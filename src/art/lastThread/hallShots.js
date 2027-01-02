// hallShots.js — the hall of mirrors when he hears his name, and the last door with four
// corners to tie (docs/specs/last-thread.md). Each is a shot for ui/lastThread/FilmStage.js.

import {
  clamp,
  copy,
  bayer,
  dim,
  dissolve,
  dot,
  ease,
  H,
  lerp,
  put,
  ramp,
  reflect,
  rgb,
  smooth,
  ring,
  shimmer,
  thread,
  W,
  wash,
} from './pixelKit.js';

const GOLD = rgb(255, 222, 140);
const PALE = rgb(255, 240, 196);
/** The hall is 480 high: where the window lies on it. */
const SERA_AT = [144, 244];
const LAKE = 318;
// The mirrors turn from the outermost in.
const COLUMNS = [
  [0, 76],
  [404, 480],
  [76, 134],
  [342, 404],
  [134, 183],
  [299, 342],
  [183, 299],
];
const columnOf = Uint8Array.from({ length: W }, (_, x) =>
  Math.max(
    0,
    COLUMNS.findIndex(([a, b]) => x >= a && x < b),
  ),
);

function hall(f, plate, y, t) {
  copy(f, plate, 0, y);
  const keep = (px, py) => px >= 215 && px < 262 && py + y < 338;
  shimmer(f, LAKE - y, t, 1.2, keep);
}

function sera(f, { sera: cut }, y, t) {
  reflect(f, cut, SERA_AT[0], SERA_AT[1] + cut.h - y, t, { k: 0.45 });
  put(f, cut, SERA_AT[0], SERA_AT[1] - y);
}

/** She walks up to him: the hall from its sun down to the two of them. */
export const hallBefore = {
  ms: 5200,
  rest: 5.2,
  focus: [226, 150],
  paint(f, t, { plates }) {
    const y = 8 + 118 * ease(t, 0.8, 4.8);
    hall(f, plates['hall-many'], y, t);
    sera(f, plates, y, t);
    dim(f, ramp(t, 0, 0.9));
  },
};

/** When each stroke of the handbell falls in `hallNamed`, in seconds: twice, then twice again. */
const STROKES = [0.5, 0.826, 1.804, 2.13];
/** The cue for them starts with the first. */
export const NAMED_BELL_MS = STROKES[0] * 1000;
/**
 * What she carried up to him, as the middle mirror shows it: `cx` is the thing's middle on its
 * picture, `letters` are those of his name that were on it.
 */
const MEMORIES = [
  { plate: 'keepsake-bell', at: 2.8, cx: 33 },
  { plate: 'keepsake-boat', at: 4, cx: 49, letters: [0, 1] },
  { plate: 'keepsake-sleeve', at: 5.4, cx: 54, letters: [2, 3, 4] },
  { plate: 'keepsake-page', at: 6.8, cx: 50 },
];
/** The plates they need besides the hall's. */
export const MEMORY_PLATES = MEMORIES.map(({ plate }) => plate);
const NIGHT = rgb(52, 36, 86); // the water they lie by, all the glass over
const GONE = 8.1; // the last of them leaves the glass, and the boy is in it
const GLYPHS = {
  E: [31, 16, 16, 30, 16, 16, 31],
  M: [17, 27, 21, 21, 17, 17, 17],
  R: [30, 17, 17, 30, 20, 18, 17],
  Y: [17, 17, 10, 4, 4, 4, 4],
  S: [15, 16, 16, 14, 1, 1, 30],
};
const NAME = 'EMRYS';
const MID = 240; // the middle mirror's own middle
/** Is this point of the hall inside the middle mirror's arch? */
const inGlass = (x, q) => {
  if (x < 198 || x > 282 || q > 283) return false;
  return q >= 112 || Math.hypot((x - MID) / 43, (q - 112) / 43) < 1;
};

/** The hall with a boy in every mirror but the middle one, which is clear glass. */
const clearHalls = new WeakMap();
function clearHall(child, many) {
  if (!clearHalls.has(child)) {
    const px = child.px.slice();
    const { w } = child;
    // What both halls share is him, standing in front of the glass; a lone pixel is chance.
    const same = (i) => child.px[i] === many.px[i];
    const isHim = (i) =>
      Math.abs((i % w) - MID) < 26 &&
      same(i) &&
      [-w, w, -1, 1, -w - 1, 1 - w, w - 1, w + 1].filter((d) => same(i + d)).length > 3;
    for (let q = 180; q < 286; q++)
      for (let x = 241; x < 282; x++) {
        const i = q * w + x;
        if (!inGlass(x, q) || isHim(i)) continue;
        const far = 2 * MID - x;
        const own = q * w + far;
        px[i] = child.px[q > 246 && isHim(own) ? (q - 40) * w + far : own];
      }
    clearHalls.set(child, { ...child, px, isHim });
  }
  return clearHalls.get(child);
}

function letters(f, top, lit) {
  const left = MID - 33;
  [...NAME].forEach((letter, i) => {
    const k = lit(i);
    if (k <= 0) return;
    GLYPHS[letter].forEach((row, j) => {
      for (let c = 0; c < 5; c++) {
        if (!(row & (16 >> c))) continue;
        for (let n = 0; n < 4; n++) {
          const x = left + i * 14 + c * 2 + (n & 1);
          const y = top + j * 2 + (n >> 1);
          dot(f, x + 1, y + 1, rgb(74, 40, 66), 0.8 * k);
          dot(f, x, y, j < 3 ? PALE : GOLD, k);
        }
      }
    });
  });
}

/**
 * He hears his name, and it all comes back. At each stroke of the bell a pair of mirrors has a boy
 * in a novice's robe where the man was, and the middle one goes clear. It shows him the four things
 * she carried, the two halves of the name on them come together, and the boy is there too.
 */
export const hallNamed = {
  ms: 10600,
  rest: 9,
  focus: [226, 150],
  sounds: [
    [600, 'sfx_mirror_stir', 0.6],
    ...MEMORIES.map(({ at }) => [at * 1000, 'sfx_mirror_stir', 0.3]),
    [GONE * 1000, 'sfx_chime', 0.5],
  ],
  paint(f, t, { plates }) {
    // Up to the middle mirror, and down again to where he walks off (`hallOpens`).
    const y = Math.round(126 - 66 * (ease(t, 0.3, 2.4) - ease(t, 9.2, 10.5)));
    const many = plates['hall-many'];
    const child = plates['hall-child'];
    hall(f, many, y, t);
    const turned = COLUMNS.map((_, i) => {
      const at = STROKES[i >> 1];
      return ease(t, at, at + 0.5);
    });
    const him = (px, py) => px >= 215 && px < 262 && py + y < 338;
    const clear = clearHall(child, many);
    dissolve(f, clear, (px) => turned[columnOf[px]], 0, y);
    const back = ease(t, GONE, GONE + 0.9);
    if (back > 0) dissolve(f, child, (px, py) => (inGlass(px, py + y) ? back : 0), 0, y);
    const top = 84 - y; // under the arch's round head, and over his
    const night = ease(t, 2.4, 3);
    if (night > 0)
      wash(f, NIGHT, (px, py) => {
        const q = py + y;
        if (!inGlass(px, q) || (q > 246 && clear.isHim(q * child.w + px))) return 0;
        // It clears from the boy's feet up, and stays dark behind the name.
        return night * 0.94 * (1 - 0.55 * smooth(200, 283, q)) * (1 - back * smooth(96, 136, q));
      });
    MEMORIES.forEach(({ plate, at, cx }, i) => {
      const end = MEMORIES[i + 1]?.at ?? GONE;
      const k = ease(t, at, at + 0.35) * (1 - ease(t, end - 0.1, end + 0.3));
      const picture = plates[plate];
      if (k <= 0 || !picture) return;
      const tall = i < 3 ? 78 : picture.h; // above the edge of her open book
      put(f, picture, MID - cx, top + 26, {
        clip: (px, py) => {
          if (!inGlass(px, py + y)) return false;
          // Soft at its edges: it is in the glass, not on it.
          const j = py - top - 26;
          const side = px - MID + cx;
          const fade = Math.min(j / 14, (tall - 1 - j) / 12, side / 12, (picture.w - side) / 12);
          return k * clamp(fade, 0, 1) > bayer(px, py);
        },
      });
    });
    letters(f, top + 4, (i) => {
      const from = MEMORIES.find((memory) => memory.letters?.includes(i)).at;
      const glass = t < GONE ? 0.85 : 1;
      return ease(t, from + 0.35, from + 0.75) * glass;
    });
    for (const at of STROKES)
      for (const late of [0, 0.16])
        if (t > at + late && t < at + late + 1.1)
          ring(f, MID, 334 - y, 5 + (t - at - late) * 90, 1 - (t - at - late) / 1.1, PALE);
    shimmer(f, LAKE - y, t, 1, him);
    sera(f, plates, y, t);
  },
};

const STEP = 0.27;
const WALK = [0, 1, 2, 3, 4, 1, 2, 3, 4];
/** He walks off the middle of the lake, turns his sword in it, and the last mirror opens. */
export const hallOpens = (heads) => ({
  ms: 7600,
  rest: 7.5,
  focus: (t) => [lerp(226, 246, ease(t, 0.5, 3)), 150],
  sounds: [
    [3000, 'sfx_sword_sinks', 0.7],
    [3700, 'sfx_mirror_door', 0.9],
  ],
  paint(f, t, { plates }) {
    const y = lerp(126, 96, ease(t, 4, 7));
    const u = t - 0.4;
    if (u < 0) hall(f, plates['hall-child'], y, t);
    else {
      copy(f, plates['hall-bare'], 0, y);
      const open = ease(t, 3.8, 6.4);
      const half = open * 74;
      const fall = ease(t, 4.1, 6.8) * 180;
      if (open > 0)
        dissolve(
          f,
          plates['hall-open'],
          (px, py) => {
            const q = py + y;
            const inside = px >= 172 && px <= 303 && q >= 52;
            if (!inside) return ease(t, 4, 6);
            if (q < 300) return Math.abs(px - 241.5) <= half ? 1 : 0;
            return q - 300 < fall ? 1 : 0;
          },
          0,
          y,
        );
      if (open > 0 && open < 0.98)
        for (const s of [-1, 1])
          for (let q = 68; q < 285; q++) if (half < 56) dot(f, 241.5 + s * half, q - y, GOLD);
      shimmer(f, LAKE - y, t, 1.2);
    }
    const p = clamp(u / (STEP * 9), 0, 1);
    const moving = u >= 0 && p < 1;
    const pose = u < 0 ? -1 : moving ? WALK[Math.floor(u / STEP) % 9] : 5;
    const x = lerp(240, 330, p);
    const foot = lerp(334, 368, p);
    if (u >= 0)
      for (let j = 1; j < 10; j++) {
        const v = u - j * STEP;
        if (v > 0 && v < 1.3)
          ring(f, lerp(240, 330, j / 9), lerp(334, 368, j / 9) - y, 4 + v * 26, 1 - v / 1.3, PALE);
      }
    if (pose >= 0) {
      const cut = plates[`him${pose}`];
      const left = x - heads[pose];
      reflect(f, cut, left, foot + 1 - y, t, { k: 0.4 });
      put(f, cut, left, foot - cut.h + 1 - y);
    }
    if (t > 3 && t < 4.4)
      for (let k = 0; k < 3; k++)
        ring(f, 314, foot - y, (t - 3 - k * 0.2) * 70, 1 - ramp(t, 3.2, 4.4), rgb(255, 206, 112));
    sera(f, plates, y, t);
  },
});

// ── The last door ─────────────────────────────────────────────────────────

/** Where each corner of the cloth hangs, and the knot on the pillar it is tied to. */
const CORNERS = [
  { cx: 52, cy: 24, kx: 40, ky: 13 },
  { cx: 427, cy: 22, kx: 438, ky: 13 },
  { cx: 44, cy: 181, kx: 30, ky: 190 },
  { cx: 431, cy: 180, kx: 446, ky: 188 },
];
const pulls = CORNERS.map(({ cx, cy }) => {
  const top = cy < 100;
  const out = new Float32Array(W * H);
  for (let y = 0, i = 0; y < H; y++)
    for (let x = 0; x < W; x++, i++)
      out[i] = Math.exp(-(((x - cx) / (top ? 96 : 70)) ** 2 + ((y - cy) / (top ? 58 : 44)) ** 2));
  return out;
});
const inGap = (x, y) => {
  const v = (y - 112) / 72;
  return Math.abs(v) < 1 && Math.abs(x - 240) < 47 * Math.cos((Math.PI / 2) * v) ** 0.8;
};
const VOID = rgb(17, 12, 26);

/** The cloth over the door, each corner hanging by how loose it is (1 loose, 0 tied). */
function hang(f, { px }, t, loose) {
  for (let y = 0, i = 0; y < H; y++) {
    const l = 41 - (11 * y) / 200;
    const r = 437 + (15 * y) / 200;
    for (let x = 0; x < W; x++, i++) {
      if (x < l || x > r || y > 196) {
        f[i] = px[i];
        continue;
      }
      let dx = 0;
      let dy = 0;
      for (let k = 0; k < 4; k++) {
        const q = loose[k];
        if (Math.abs(q) < 0.02) continue;
        const w = pulls[k][i] * q;
        const top = k < 2;
        dx += w * ((k % 2 ? -1 : 1) * (top ? 20 : 11) + 1.6 * Math.sin(t * 1.9 + k * 1.7));
        dy += w * ((top ? 31 : -5) + 1.8 * Math.sin(t * 1.5 + k * 2.1));
      }
      const sy = clamp(Math.round(y - dy), 0, H - 1);
      const sx = Math.round(x - dx);
      const lost = sx < 43 - (11 * sy) / 200 || sx > 435 + (15 * sy) / 200;
      f[i] = lost ? VOID : px[sy * W + clamp(sx, 0, W - 1)];
    }
  }
}

/**
 * The door with `tied` corners done; with `tying`, the next one is being done: a thread flies
 * out of her hand to its pillar and the corner snaps up. With all four, the eye behind it opens
 * by `open`.
 */
export const doorShot = ({ tied = 0, tying = false, open = false } = {}) => ({
  ms: tying ? 1500 : 2400,
  rest: 2,
  focus: (t) => {
    const k = CORNERS[Math.min(3, tied)];
    return tying ? [lerp(240, k.cx < 240 ? 130 : 350, ease(t, 0, 0.5)), 120] : [240, 120];
  },
  sounds: tying
    ? [
        [0, 'sfx_light', 0.5],
        [280, 'sfx_equip', 0.7],
      ]
    : [],
  paint(f, t, { plates }) {
    const loose = CORNERS.map((_, i) => {
      if (i < tied) return 0;
      if (i > tied || !tying) return 1;
      const u = t - 0.3;
      if (u < 0) return 1;
      return u < 0.09
        ? 1 - u / 0.09
        : -0.55 * Math.exp(-(u - 0.09) * 5) * Math.sin((u - 0.09) * 17);
    });
    hang(f, plates['door-loose'], t, loose);
    const full = plates['door-tied'].px;
    CORNERS.forEach((_, i) => {
      if (!(i < tied || (i === tied && tying && t > 0.34))) return;
      const x0 = i % 2 ? 404 : 0;
      const y0 = i < 2 ? 0 : 168;
      for (let y = y0; y < y0 + 40; y++)
        for (let x = x0; x < x0 + 76; x++) f[y * W + x] = full[y * W + x];
    });
    const p = open ? ease(t, 0.5, 2) : 0;
    const near = 2 + p * 70;
    dim(f, (x, y) => {
      // The water under the gap has its light, fading out to either side.
      const mirror = y > 184 && y < 236 ? 1 - smooth(14, 64, Math.abs(x - 240)) : 0;
      const gap = inGap(x, y);
      const plain = 0.9 + 0.1 * p;
      if (!gap && !mirror) return plain;
      const n = clamp(1 - Math.abs(x - 240) / near, 0, 1) ** 0.35;
      const lit = (gap ? 0.07 : 0.2) + 0.9 * p * (p < 1 ? n : 1);
      return gap ? lit : lerp(plain, lit, mirror);
    });
    if (!tying || t > 0.75) return;
    const { kx, ky } = CORNERS[tied];
    const head = ease(t, 0, 0.3);
    const tail = ease(t, 0.3, 0.62);
    const bx = 240 + 0.18 * (kx - 240);
    const mx = (240 + kx) / 2 + (tied % 2 ? 26 : -26);
    const my = Math.max(-10, ky - (tied < 2 ? 30 : 8));
    thread(
      f,
      (q) => [
        (1 - q) ** 2 * bx + 2 * q * (1 - q) * mx + q * q * kx + Math.sin(q * 22 - t * 30) * 2,
        (1 - q) ** 2 * 285 + 2 * q * (1 - q) * my + q * q * ky,
      ],
      { from: tail, to: head, c: GOLD },
    );
    if (t > 0.28) ring(f, kx, ky, 3 + (t - 0.28) * 34, 1 - ramp(t, 0.28, 0.72), PALE, 1);
  },
});
