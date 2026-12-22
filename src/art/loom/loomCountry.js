// loomCountry.js — the country an act's road crosses, drawn as a chart under the Loom
// (pure pixels; the only DOM use is countryCanvas()).
//
// The route map was threads over a dark void. This lays the act's own land beneath them: a
// surveyor's chart in the Ink & Ember ramps, seen from above so it reads the same whether
// the loom runs sideways or upright, and dim, since the threads and medals are the subject.
//   act1       Border Marches: ploughland, woods, a river, villages, the border forts
//   act2       Old Kingdom Roads: wet moor, a paved road, broken arches, meres
//   act3       Imperial Heartland: walled towns on straight roads, orchards, standards
//   act4       Ashen Frontier: burnt peaks, seams of fire, dead woods
//   finalBoss  The Deep: worked stone going down in terraces, stair by stair
//   secretAct  Beyond the Veil: no land; the weave itself, and what is behind it
// Deterministic for (act, size, seed); never calls Math.random. Baked once per act, box and
// seed and kept, so a selection change redraws the threads over the same picture.

import {
  PALETTE,
  pack,
  hash2,
  makeNoise,
  mulberry32,
  bayer,
  clamp,
  smooth,
  pick,
  Raster,
} from '../keyart/plateKit.js';

const INK = PALETTE.ink.map(pack);
const EMB = PALETTE.ember.map(pack);
const BLD = PALETTE.blood.map(pack);
const STL = PALETTE.steel.map(pack);
const VRD = PALETTE.verdigris.map(pack);
const UNL = PALETTE.unlight.map(pack);

/** CSS px per chart pixel. */
export const COUNTRY_SCALE = 2;
/** The brightest a chart pixel may be (0-255 luma), window lights excepted. */
export const COUNTRY_LUMA_MAX = 84;

export const COUNTRY_IDS = Object.freeze([
  'act1',
  'act2',
  'act3',
  'act4',
  'finalBoss',
  'secretAct',
]);

// Per act: `ground` runs dark to light; `ink` is the drawing (line, body, lit) on it.
const LANDS = {
  act1: {
    ground: [INK[0], INK[1], INK[2], EMB[0], INK[3]],
    base: 1.7,
    relief: 26,
    draw: { dark: INK[0], body: INK[2], lit: EMB[1] },
    wood: { dark: INK[0], body: VRD[0], lit: VRD[1] },
    water: [STL[0], STL[1], STL[2]],
    light: EMB[4],
    river: 1,
    marks: [
      ['village', 0.5, 52],
      ['fort', 0.45, 66],
      ['fields', 0.4, 34],
      ['wood', 0.4, 8],
      ['hill', 0.3, 15],
      ['peak', 0.55, 21, 0.72],
    ],
  },
  act2: {
    ground: [INK[0], INK[1], STL[0], INK[2], INK[3]],
    base: 1.6,
    relief: 24,
    draw: { dark: INK[0], body: INK[2], lit: INK[5] },
    wood: { dark: INK[0], body: STL[0], lit: STL[1] },
    water: [STL[0], STL[1], STL[2]],
    light: EMB[3],
    river: 1,
    paved: true,
    meres: 0.7,
    calm: 0.55, // moor water is dark: the moor has a lot of it
    marks: [
      ['reed', 0.4, 9],
      ['hill', 0.4, 15],
      ['arches', 0.6, 60],
      ['stones', 0.35, 40],
      ['wood', 0.2, 9],
      ['peak', 0.4, 22, 0.8],
    ],
  },
  act3: {
    ground: [INK[1], INK[2], INK[3], INK[3], INK[4]],
    base: 1.5,
    relief: 18,
    draw: { dark: INK[1], body: INK[4], lit: INK[6] },
    wood: { dark: INK[1], body: INK[3], lit: INK[5] },
    water: [STL[0], STL[1], STL[2]],
    light: EMB[4],
    paved: true,
    marks: [
      ['town', 0.8, 58],
      ['fields', 0.55, 32],
      ['orchard', 0.4, 26],
      ['standard', 0.4, 34],
      ['hill', 0.14, 18],
    ],
  },
  act4: {
    ground: [INK[0], INK[1], INK[2], BLD[0], INK[3]],
    base: 1.5,
    relief: 30,
    draw: { dark: INK[0], body: INK[2], lit: BLD[1] },
    wood: { dark: INK[0], body: INK[1], lit: INK[4] },
    light: EMB[3],
    seams: true,
    marks: [
      ['peak', 0.5, 20, 0],
      ['deadwood', 0.3, 13],
      ['crater', 0.3, 52],
      ['fort', 0.16, 80],
    ],
  },
  finalBoss: {
    ground: [INK[0], INK[1], UNL[0], INK[2], UNL[1]],
    base: 1.4,
    relief: 10,
    draw: { dark: INK[0], body: INK[2], lit: INK[4] },
    wood: { dark: INK[0], body: UNL[0], lit: UNL[1] },
    light: UNL[4],
    terraces: true,
    marks: [
      ['column', 0.4, 30],
      ['stones', 0.3, 34],
    ],
  },
  secretAct: {
    ground: [INK[0], INK[0], INK[1], UNL[0], UNL[1]],
    base: 0.9,
    relief: 8,
    draw: { dark: INK[0], body: UNL[0], lit: UNL[1] },
    wood: { dark: INK[0], body: UNL[0], lit: UNL[1] },
    light: UNL[4],
    veil: true,
    marks: [],
  },
};

/** The chart an act id shows (the prologue walks the Border Marches; unknown ids too). */
export function countryId(actId) {
  return COUNTRY_IDS.includes(actId) ? actId : 'act1';
}

// ---------------------------------------------------------------------------
// The chart's marks. (x, y) is a mark's foot; `s` a size roll 0..1; `r` more rolls.
// ---------------------------------------------------------------------------
const MARKS = {
  wood(R, x, y, s, c) {
    const crown = s > 0.55 ? ['.lb.', 'lbbd', 'bbbd', '.bd.'] : ['.l.', 'lbd', 'bbd'];
    crown.forEach((row, j) =>
      [...row].forEach((k, i) => {
        if (k !== '.')
          R.set(
            x + i,
            y - crown.length + j,
            k === 'l' ? c.wood.lit : k === 'b' ? c.wood.body : c.wood.dark,
          );
      }),
    );
    R.set(x + 1, y, c.wood.dark);
  },
  deadwood(R, x, y, s, c) {
    const h = 5 + Math.round(s * 3);
    for (let j = 0; j < h; j++) R.set(x, y - j, c.wood.lit);
    for (const [at, dir] of [
      [0.5, 1],
      [0.7, -1],
    ])
      for (let k = 1; k <= 2; k++) R.set(x + k * dir, y - Math.round(h * at) - k, c.wood.lit);
  },
  reed(R, x, y, s, c) {
    for (const dx of [0, 2, 4]) {
      const h = 2 + ((dx + Math.round(s * 9)) % 3);
      for (let j = 0; j < h; j++) R.set(x + dx, y - j, j === h - 1 ? c.draw.lit : c.wood.lit);
    }
  },
  hill(R, x, y, s, c) {
    const w = 5 + Math.round(s * 5);
    for (let i = -w; i <= w; i++) {
      const top = Math.round(y - (1 - (i / w) ** 2) * w * 0.62);
      R.set(x + i, top, i < w * 0.35 ? c.draw.lit : c.draw.body);
      for (let q = top + 1; q < y; q++)
        if (i > w * 0.25 && (i + q) % 2) R.set(x + i, q, c.draw.dark);
    }
  },
  peak(R, x, y, s, c, noise) {
    const h = 9 + Math.round(s * 9);
    for (let j = 0; j < h; j++) {
      const half = (j + 1) * 0.82;
      const ridge = Math.round((noise.n1((x + j) * 0.5) - 0.5) * 3.4);
      for (let i = -Math.ceil(half); i <= Math.ceil(half); i++) {
        if (Math.abs(i) > half) continue;
        const lit = i <= ridge;
        const edge = i <= -half + 1;
        // Faces dissolve toward the foot, so a range stands on the land and not on a line.
        if (j > h * 0.55 && !edge && bayer(x + i, y - h + j) < (j / h - 0.55) * 2) continue;
        const crease = lit && (i + j * 2) % 5 === 0;
        R.set(x + i, y - h + j, edge ? c.draw.lit : lit && !crease ? c.draw.body : c.draw.dark);
      }
    }
  },
  fields(R, x, y, s, c, noise, r) {
    // A few strips of plough, each patch on its own bearing.
    const w = 13 + Math.round(s * 9);
    const h = 8 + Math.round(r * 5);
    const skew = (r - 0.5) * 1.3;
    const across = hash2(x, y, 5) > 0.5;
    for (let j = 0; j < h; j++)
      for (let i = 0; i < w; i++) {
        const edge = j === 0 || j === h - 1 || i === 0 || i === w - 1;
        const furrow = across ? i % 3 === 0 : j % 3 === 0;
        if (!edge && !furrow) continue;
        R.set(x + i + Math.round(j * skew), y - h + j, edge ? c.draw.body : c.furrow);
      }
  },
  orchard(R, x, y, s, c) {
    for (let j = 0; j < 3; j++)
      for (let i = 0; i < 4 + Math.round(s * 2); i++) {
        R.set(x + i * 4, y - j * 4, c.wood.lit);
        R.set(x + i * 4 + 1, y - j * 4, c.wood.body);
        R.set(x + i * 4, y - j * 4 + 1, c.wood.body);
        R.set(x + i * 4 + 1, y - j * 4 + 1, c.wood.dark);
      }
  },
  village(R, x, y, s, c) {
    for (const [dx, dy, lamp] of [
      [0, 0, s > 0.35],
      [8, -3, false],
      [-7, -4, s > 0.75],
      [3, 5, false],
    ]) {
      const hx = x + dx;
      const hy = y + dy;
      R.rect(hx, hy - 2, 5, 3, c.draw.dark);
      for (let j = 0; j < 3; j++)
        for (let i = j; i < 7 - j; i++)
          R.set(hx - 1 + i, hy - 3 - j, i < 3 ? c.draw.lit : c.draw.body);
      if (lamp) R.set(hx + 2, hy - 1, c.light);
    }
  },
  fort(R, x, y, s, c) {
    for (const [dx, h] of [
      [0, 9],
      [9, 7],
    ])
      for (let j = 0; j < h; j++)
        for (let i = 0; i < 4; i++) {
          if (j === h - 1 && i % 2) continue;
          R.set(x + dx + i, y - j, i === 0 ? c.draw.lit : i < 3 ? c.draw.body : c.draw.dark);
        }
    for (let i = 4; i < 9; i++)
      for (let j = 0; j < 4 + (i % 2); j++) R.set(x + i, y - j, j > 2 ? c.draw.lit : c.draw.body);
    if (s > 0.3) R.set(x + 1, y - 5, c.light);
  },
  town(R, x, y, s, c) {
    // A walled town: ring of wall, a gate, roofs and a spire within.
    const rx = 13 + Math.round(s * 4);
    const ry = Math.round(rx * 0.6);
    for (let j = -ry; j <= ry; j++)
      for (let i = -rx; i <= rx; i++) {
        const d = (i / rx) ** 2 + (j / ry) ** 2;
        if (d > 1) continue;
        const wall = d > 0.76;
        if (wall) R.set(x + i, y + j, j < 0 ? c.draw.body : i % 3 ? c.draw.lit : c.draw.body);
        else R.set(x + i, y + j, c.draw.dark);
      }
    for (let j = -ry + 4; j < ry - 2; j += 4)
      for (let i = -rx + 5; i < rx - 5; i += 5) {
        if ((i / rx) ** 2 + (j / ry) ** 2 > 0.5 || hash2(x + i, y + j, 3) < 0.25) continue;
        R.rect(x + i, y + j, 3, 1, c.draw.lit);
        R.rect(x + i, y + j + 1, 3, 1, c.draw.body);
      }
    for (let j = 0; j < 11; j++) {
      R.set(x, y + 1 - j, c.draw.lit);
      if (j < 7) R.set(x + 1, y + 1 - j, c.draw.body);
    }
    R.set(x, y - 10, c.light);
    R.set(x - 4, y + 3, c.light);
    R.rect(x - 1, y + ry - 2, 3, 3, c.draw.dark);
  },
  standard(R, x, y, s, c) {
    for (let j = 0; j < 9; j++) R.set(x, y - j, c.draw.lit);
    for (let j = 0; j < 4; j++)
      for (let i = 1; i < 5 - (j % 2); i++) R.set(x + i, y - 8 + j, BLD[i < 3 ? 2 : 1]);
  },
  arches(R, x, y, s, c) {
    // A run of the old aqueduct, broken at the far end.
    const n = 3 + Math.round(s * 2);
    for (let k = 0; k <= n; k++) {
      const h = k === n ? 5 : 11;
      for (let j = 0; j < h; j++) {
        R.set(x + k * 8, y - j, c.draw.lit);
        R.set(x + k * 8 + 1, y - j, c.draw.body);
      }
      if (k === n) continue;
      const cut = k === n - 1 ? 4 : 8;
      for (let i = 0; i < cut; i++) {
        R.set(x + k * 8 + i, y - 12, c.draw.lit);
        R.set(x + k * 8 + i, y - 11, c.draw.body);
        if (i < 4 || i > 6) R.set(x + k * 8 + i, y - 10, c.draw.body);
      }
    }
  },
  stones(R, x, y, s, c) {
    for (const [dx, dy, h] of [
      [0, 0, 4],
      [5, -2, 5],
      [10, 0, 3],
    ])
      for (let j = 0; j < h; j++) {
        R.set(x + dx, y + dy - j, c.draw.lit);
        R.set(x + dx + 1, y + dy - j, c.draw.body);
      }
  },
  crater(R, x, y, s, c) {
    const rx = 7 + Math.round(s * 5);
    const ry = Math.round(rx * 0.55);
    for (let j = -ry; j <= ry; j++)
      for (let i = -rx; i <= rx; i++) {
        const d = Math.sqrt((i / rx) ** 2 + (j / ry) ** 2);
        if (d > 1) continue;
        if (d > 0.78) R.set(x + i, y + j, j > 0 ? c.draw.lit : c.draw.body);
        else
          R.set(
            x + i,
            y + j,
            d < 0.42 ? (bayer(x + i, y + j) > 0.45 ? BLD[2] : BLD[1]) : c.draw.dark,
          );
      }
    R.set(x - 1, y, c.light);
  },
  column(R, x, y, s, c) {
    const h = s > 0.6 ? 6 : 13;
    R.rect(x - 1, y, 6, 1, c.draw.lit);
    for (let j = 1; j < h; j++) {
      R.set(x, y - j, c.draw.lit);
      R.set(x + 1, y - j, c.draw.body);
      R.set(x + 2, y - j, c.draw.body);
      R.set(x + 3, y - j, c.draw.dark);
    }
    if (h > 6) R.rect(x - 1, y - h, 6, 1, c.draw.lit);
  },
};

// ---------------------------------------------------------------------------

/**
 * Paint an act's chart (no DOM): a `Raster` of `width` x `height` chart pixels. `axis` says
 * which way the road runs ('horizontal' left to right, 'vertical' bottom to top), for what
 * changes along it (the foothills at the end of an act, the stair going down).
 */
export function paintCountry({ actId, width, height, axis = 'horizontal', seed = 1 } = {}) {
  const id = countryId(actId);
  const land = LANDS[id];
  const W = Math.max(1, Math.round(width) || 1);
  const H = Math.max(1, Math.round(height) || 1);
  const R = new Raster(W, H);
  const s = (seed >>> 0) * 131 + COUNTRY_IDS.indexOf(id) * 977 + 5;
  const noise = makeNoise(s);
  const rng = mulberry32(s);
  const upright = axis === 'vertical';
  /** 0 at the act's first row, 1 at its boss. */
  const along = (x, y) => (upright ? 1 - y / H : x / W);
  const c = { ...land, furrow: land.ground[3] };
  const n = land.ground.length - 1;

  // The river wanders over the road's line and crosses it.
  const len = upright ? H : W;
  const wide = upright ? W : H;
  const phase = noise.n1(7.7) * 6;
  const riverAt = (p) =>
    wide * (0.5 + 0.34 * Math.sin((p / len) * 5.2 + phase)) + (noise.fbm1(p * 0.03, 3) - 0.5) * 34;
  const riverGap = (x, y) => {
    if (!land.river) return Infinity;
    const p = upright ? y : x;
    const q = upright ? x : y;
    const bend = (riverAt(p + 2) - riverAt(p - 2)) / 4;
    return Math.abs(q - riverAt(p)) / Math.hypot(1, bend) - (2 + 1.6 * noise.n1(p * 0.05 + 40));
  };

  const height2 = (x, y) => noise.fbm2(x * 0.021, y * 0.021, 4);
  const wet = new Uint8Array(W * H);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const a = along(x, y);
      const h = height2(x, y);
      // Relief: the slope that faces the upper left is lit.
      const slope = height2(x + 1.5, y + 1.5) - h;
      let L = land.base - slope * land.relief + (h - 0.5) * 1.8;
      if (land.terraces) {
        // Worked stone, one step lower at each course.
        const step = a * 13 + (noise.fbm2(x * 0.01, y * 0.01, 2) - 0.5) * 2.2;
        const f = step - Math.floor(step);
        L = 1.5 + (f < 0.07 ? 1.9 : f < 0.16 ? -1.5 : 0) - a * 0.6 - slope * land.relief;
        const course = Math.floor((upright ? x : y) / 11 + Math.floor(step) * 0.5);
        const next = Math.floor(((upright ? x : y) + 1) / 11 + Math.floor(step) * 0.5);
        if (course !== next && f > 0.16) L -= 0.9;
      }
      if (land.veil) {
        // The weave behind the weave: two sets of fine threads, drawn aside in folds.
        const fold = noise.fbm2(x * 0.012, y * 0.012 + 9, 3) * 60;
        const u = Math.floor(x + fold) % 9 === 0;
        const v = Math.floor(y + fold * 0.7) % 9 === 0;
        L = 0.7 + (h - 0.45) * 3.4 + (u || v ? 1.5 : 0) + (u && v ? 1 : 0);
      }
      const gap = riverGap(x, y);
      const mere = land.meres && noise.fbm2(x * 0.026 + 60, y * 0.034, 3) - land.meres;
      if (gap < 0 || mere > 0) {
        wet[y * W + x] = 1;
        const glint = noise.fbm2(x * 0.05, y * 0.3, 2) > 0.62;
        const shore = gap > -1.2 && gap < 0 ? 1 : mere > 0 && mere < 0.012 ? 1 : 0;
        R.set(x, y, pick(land.water, shore ? 0 : (land.calm ?? 1) * (glint ? 2 : 1), x, y));
        continue;
      }
      if (gap < 1.3 || (land.meres && mere > -0.012)) L -= 1.4; // the bank's shade
      R.set(x, y, pick(land.ground, clamp(L, 0, n), x, y));
    }

  // Seams of fire in the burnt country, thin and mostly dark.
  if (land.seams)
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++) {
        const v = Math.abs(noise.fbm2(x * 0.024 + 80, y * 0.024, 3) - 0.5);
        if (v > 0.007) continue;
        const hot = noise.fbm2(x * 0.05, y * 0.05 + 30, 2);
        R.set(x, y, hot > 0.6 ? BLD[3] : hot > 0.47 ? BLD[2] : BLD[0]);
      }

  // The paved road, straight as the old kingdom built it, dipping under the water.
  if (land.paved)
    for (let p = 0; p < len; p++) {
      const q = Math.round(wide * 0.5 + (noise.fbm1(p * 0.012 + 3, 2) - 0.5) * wide * 0.5);
      for (let k = -2; k <= 2; k++) {
        const x = upright ? q + k : p;
        const y = upright ? p : q + k;
        if (x < 0 || y < 0 || x >= W || y >= H || wet[y * W + x]) continue;
        if (hash2(p >> 2, k, 19) < 0.16) continue; // slabs gone
        R.set(
          x,
          y,
          Math.abs(k) === 2
            ? c.draw.dark
            : (p + (k > 0 ? 2 : 0)) % 5 === 0
              ? c.draw.dark
              : c.draw.body,
        );
      }
    }

  // Marks, on a jittered grid per kind, clustered by low noise, drawn far to near.
  const placed = [];
  const taken = [];
  for (const [kind, share, pitch, from = 0] of land.marks) {
    const big = pitch >= 26;
    const salt = kind.length * 13 + pitch;
    for (let gy = 0; gy * pitch < H + pitch; gy++)
      for (let gx = 0; gx * pitch < W + pitch; gx++) {
        const jx = rng();
        const jy = rng();
        const size = rng();
        const roll = rng();
        const more = rng();
        const x = Math.round((gx + jx * 0.8) * pitch);
        const y = Math.round((gy + jy * 0.8) * pitch);
        if (along(x, y) < from) continue;
        const cluster = noise.fbm2(x * 0.02 + salt, y * 0.02, 3);
        const keep = big ? roll < share : cluster + (roll - 0.5) * 0.16 > 1 - share * 0.62 - 0.22;
        if (!keep) continue;
        const reach = big ? 15 : 5;
        const inWater = [
          [0, 0],
          [reach, 0],
          [-reach, 0],
          [0, -reach],
          [reach, -reach],
        ].some(([dx, dy]) => wet[clamp(y + dy, 0, H - 1) * W + clamp(x + dx, 0, W - 1)]);
        if (inWater && kind !== 'reed') continue;
        if (big) {
          if (taken.some((t) => Math.abs(t.x - x) < 36 && Math.abs(t.y - y) < 24)) continue;
          taken.push({ x, y });
        }
        placed.push({ kind, x, y, size, more, big });
      }
  }
  placed.sort((p, q) => p.y - q.y || p.x - q.x);
  for (const m of placed) {
    if (
      !m.big &&
      taken.some((t) => m.x > t.x - 14 && m.x < t.x + 26 && Math.abs(m.y - t.y + 4) < 14)
    )
      continue;
    MARKS[m.kind](R, m.x, m.y, m.size, c, noise, m.more);
  }

  // The chart's edge is worn away: it sinks into the ink all round.
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const e = Math.min(x, y, W - 1 - x, H - 1 - y);
      const worn = 1 - smooth(-2, 15, e + (noise.fbm2(x * 0.08, y * 0.08, 2) - 0.5) * 11);
      if (worn > bayer(x, y)) R.set(x, y, INK[1]);
    }
  return R;
}

let kept = null; // { key, canvas }: one route map is open at a time

/** The chart as a canvas, baked once for an act, a box, an axis and a seed. */
export function countryCanvas({ actId, width, height, axis, seed }) {
  const w = Math.ceil(width / COUNTRY_SCALE);
  const h = Math.ceil(height / COUNTRY_SCALE);
  const key = [countryId(actId), w, h, axis, seed].join('|');
  if (kept?.key !== key)
    kept = {
      key,
      canvas: paintCountry({ actId, width: w, height: h, axis, seed }).toCanvas(),
    };
  return kept.canvas;
}
