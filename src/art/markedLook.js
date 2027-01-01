// markedLook — how a fight at a stop the Lieutenant marked looks (pure data and plans, no Phaser).
//
//   drained   while the captain who holds his sight stands: the colour goes out of the map and
//             red threads hang between its walls, pillars, peaks and trees
//   red       the turn before the foes act twice, and through that enemy phase: a red light, and
//             the shadow of a man who is not on the map falls across it
//   null      the captain has fallen: the battle's own hour again
//
// It is laid over whatever hour the battle has (atmosphereConfig.js): the grade is changed, and
// the light and the shadow go into BattleLightLayer's one light map, so it costs a phone no more
// than a dusk does. Presentation only; the warning it gives is the HUD's own "Double turn next".
// Wired by ui/MarkedLookController.js. Docs: docs/specs/lieutenant-marks.md.

import { createSeededRng } from '../engine/SeededRng.js';
import { hexToInt } from './atmosphereConfig.js';

const LOOKS = Object.freeze({
  drained: Object.freeze({
    grade: Object.freeze({ shadow: '#1c2036', highlight: '#e6e8f4', split: 0.45, sat: 0.62 }),
    light: Object.freeze({ darkness: 0.45, color: '#3a3f5c', unitLight: '#ffc27a' }),
    sky: null,
    shadow: 0,
  }),
  red: Object.freeze({
    grade: Object.freeze({ shadow: '#2c1236', highlight: '#ffc0a8', split: 0.5, sat: 0.78 }),
    light: Object.freeze({ darkness: 0.5, color: '#8c1830', unitLight: '#ffc890' }),
    // The red comes from the upper right, where no lamp or painted shadow has its sun.
    sky: Object.freeze([
      Object.freeze([0.95, 0.72, 0.78]),
      Object.freeze([1.3, 0.98, 0.88]),
      Object.freeze([0.82, 0.66, 0.8]),
      Object.freeze([1.0, 0.8, 0.82]),
    ]),
    shadow: 1,
  }),
});
export const MARKED_MOODS = Object.freeze(Object.keys(LOOKS));

const UNIT_RADIUS = 3.4;
const GLOW = 0.16;
const VIGNETTE = 0.74;
const FLAT_SKY = Object.freeze(Array.from({ length: 4 }, () => Object.freeze([1, 1, 1])));
// A map by plain day has no light layer: this is the same daylight, written as one.
const DAYLIGHT = Object.freeze({
  darkness: 0,
  color: '#ffffff',
  unitRadius: UNIT_RADIUS,
  unitLight: '#ffffff',
  glowStrength: 0,
  emitters: Object.freeze({}),
});

/** The mood of a marked fight (pure): null once nobody holds his sight. */
export function markedMoodFor({ held = false, goesTwice = false } = {}) {
  if (!held) return null;
  return goesTwice ? 'red' : 'drained';
}

/**
 * The battle's own look under a mood (pure): `{ grade, light, sky, shadow }`. `light` is null for
 * plain daylight; `sky` is four corner lights or null; `shadow` is how strongly his falls, 0..1.
 * @param {{ grade: object, light: object|null, sky: number[][]|null }} own
 * @param {string|null} mood one of MARKED_MOODS
 */
export function moodLook(own, mood) {
  const look = LOOKS[mood];
  const light = own.light ? { ...own.light } : null;
  if (!look) return { grade: { ...own.grade }, light, sky: own.sky || null, shadow: 0 };
  const { grade } = own;
  return {
    grade: {
      ...grade,
      ...look.grade,
      // A paler act, or one the Eclipse has drained already, never gets its colour back.
      sat: Math.min(grade.sat, look.grade.sat),
      key: 0,
      vignette: Math.max(grade.vignette, VIGNETTE),
    },
    light: {
      ...(light || { ...DAYLIGHT, glowStrength: GLOW }),
      ...look.light,
      darkness: Math.max(light?.darkness ?? 0, look.light.darkness),
      unitRadius: Math.max(light?.unitRadius ?? 0, UNIT_RADIUS),
    },
    sky: look.sky,
    shadow: look.shadow,
  };
}

const lerp = (a, b, t) => a + (b - a) * t;

function mixColor(a, b, t) {
  const [x, y] = [hexToInt(a), hexToInt(b)];
  const part = (shift) => Math.round(lerp((x >> shift) & 255, (y >> shift) & 255, t));
  return `#${((part(16) << 16) | (part(8) << 8) | part(0)).toString(16).padStart(6, '0')}`;
}

const isHex = (v) => typeof v === 'string' && v.startsWith('#');

/** Numbers and colours go from `a` to `b`; anything else is b's from the first step. */
function mixFields(a, b, t) {
  const out = { ...a, ...b };
  for (const key of Object.keys(out)) {
    if (Number.isFinite(a[key]) && Number.isFinite(b[key])) out[key] = lerp(a[key], b[key], t);
    else if (isHex(a[key]) && isHex(b[key])) out[key] = mixColor(a[key], b[key], t);
  }
  return out;
}

/** One look on its way to another (pure): `t` 0 is `a`, 1 is `b` exactly. */
export function mixLooks(a, b, t) {
  if (t >= 1) return b;
  if (t <= 0) return a;
  const light = a.light || b.light ? mixFields(a.light || DAYLIGHT, b.light || DAYLIGHT, t) : null;
  // The fires belong to the map, not to the mood: they burn all the way through.
  if (light) light.emitters = (b.light || a.light).emitters;
  const from = a.sky || FLAT_SKY;
  const to = b.sky || FLAT_SKY;
  return {
    grade: mixFields(a.grade, b.grade, t),
    light,
    sky: a.sky || b.sky ? from.map((c, i) => c.map((v, k) => lerp(v, to[i][k], t))) : null,
    shadow: lerp(a.shadow, b.shadow, t),
  };
}

// --- The threads in the scenery ---------------------------------------------------------------

/** What a thread can be tied to, and how high on its tile (px above the middle; a wall's face). */
const POSTS = Object.freeze({ Wall: -2, Pillar: 8, Mountain: 6, Forest: 7 });
/** Half the width a thread is wound round, px. */
const WOUND = Object.freeze({ Wall: 7, Pillar: 5, Mountain: 7, Forest: 8 });
const STRANDS = 8;
const PER_POST = 2;
const SPAN = Object.freeze([2, 3.7]); // tiles
const SPAN_BEST = 2.8;
const CLEAR_OF_PARTY = 2.2; // tiles round where the army starts that stay clean
// Where threads come in over the map's edge: [side, how far down].
const FROM_EDGE = Object.freeze([
  Object.freeze([0, 0.12]),
  Object.freeze([1, 0.25]),
  Object.freeze([1, 0.8]),
]);

/**
 * Where the threads hang (pure, in tiles as drawn; seeded, so a resumed battle has the same).
 * Nothing is tied to a fort, a throne or a village: those are tiles with a use.
 * @param {{ cols, rows, nameAt: (col, row) => string|undefined }} map
 * @param {{ seed: number, party?: {col,row}[] }} options
 * @returns {{ strands: { from: object, to: object, sag: number }[], wound: object[] }} ends are
 *   `{ x, y, lift, col?, row? }`: tile units to the middle of the tile, `lift` px above it
 */
export function planStrands(map, { seed = 0, party = [] } = {}) {
  const rng = createSeededRng((Number(seed) ^ 0x7468726d) >>> 0); // 'thrm'
  const posts = [];
  for (let row = 0; row < map.rows; row += 1)
    for (let col = 0; col < map.cols; col += 1) {
      const name = map.nameAt(col, row);
      if (!Object.hasOwn(POSTS, name)) continue;
      // Only a wall's face shows; the thread is wound on that.
      if (name === 'Wall' && (row + 1 >= map.rows || map.nameAt(col, row + 1) === 'Wall')) continue;
      posts.push({ col, row, x: col + 0.5, y: row + 0.5, lift: POSTS[name], name, used: 0 });
    }
  const apart = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const clear = (p) =>
    party.every((t) => apart(p, { x: t.col + 0.5, y: t.row + 0.5 }) > CLEAR_OF_PARTY);
  const order = posts
    .filter(clear)
    // Stone before trees: nobody stands on a wall, so a thread there asks nothing of the player.
    .map((post) => [rng() + (post.name === 'Forest' ? 0.25 : 0), post])
    .sort((a, b) => a[0] - b[0])
    .map(([, post]) => post);
  const strands = [];
  const tie = (from, to) => {
    for (const end of [from, to]) if (end.name) end.used += 1;
    strands.push({ from, to, sag: 4 + rng() * 6 });
  };
  for (const post of order) {
    if (strands.length >= STRANDS) break;
    if (post.used >= PER_POST) continue;
    let best = null;
    for (const other of order) {
      if (other === post || other.used >= PER_POST) continue;
      const span = apart(post, other);
      if (span < SPAN[0] || span > SPAN[1]) continue;
      if (strands.some((s) => s.from === other && s.to === post)) continue;
      const off = Math.abs(span - SPAN_BEST);
      if (!best || off < best.off) best = { other, off };
    }
    if (best) tie(post, best.other);
  }
  for (const [side, down] of FROM_EDGE) {
    const edge = { x: side * map.cols, y: map.rows * down, lift: 20 };
    const near = order
      .filter((p) => Math.abs(p.x - edge.x) > 1.2)
      .sort((a, b) => apart(a, edge) - apart(b, edge))[0];
    if (near && apart(near, edge) <= SPAN[1] + 1) tie(edge, near);
  }
  return {
    strands,
    wound: posts.filter((p) => p.used > 0).map((p) => ({ ...p, half: WOUND[p.name] })),
  };
}

// --- His shadow -------------------------------------------------------------------------------

// A man in a long coat, a blade held low, seen as the shadow he throws: [across, up] from
// between his feet, 1 being his height.
const COAT = [
  [-0.155, 0.02, -0.135, 0.16, -0.1, 0.33, -0.066, 0.5, -0.078, 0.62, -0.112, 0.735, -0.1, 0.765],
  [-0.045, 0.79, -0.024, 0.805, -0.022, 0.84, 0.022, 0.84, 0.024, 0.805, 0.045, 0.79, 0.1, 0.765],
  [0.112, 0.735, 0.078, 0.62, 0.062, 0.5, 0.085, 0.33, 0.125, 0.16, 0.17, 0.04, 0.12, 0.075],
  [0.085, 0.05, 0.05, 0.2, 0.045, -0.05, 0.012, -0.05, 0.006, 0.26, -0.012, 0.26, -0.02, -0.05],
  [-0.056, -0.05, -0.05, 0.18, -0.085, 0.07, -0.115, 0.1],
];
const ARM_DOWN = [
  [-0.112, 0.735, -0.135, 0.6, -0.142, 0.46, -0.128, 0.4, -0.108, 0.41, -0.105, 0.5, -0.07, 0.66],
];
const ARM_OUT = [
  [0.085, 0.76, 0.14, 0.7, 0.185, 0.585, 0.215, 0.5, 0.2, 0.475, 0.18, 0.485, 0.15, 0.575],
  [0.09, 0.66],
];
const GUARD = [[0.19, 0.54, 0.232, 0.5, 0.226, 0.488, 0.184, 0.528]];
const BLADE = [[0.2, 0.5, 0.215, 0.505, 0.372, 0.11, 0.378, 0.07, 0.352, 0.1]];
const HAIR = [
  [-0.046, 0.9, -0.064, 0.84, -0.05, 0.85, -0.058, 0.79, -0.03, 0.83, 0.03, 0.83, 0.056, 0.8],
  [0.05, 0.86, 0.062, 0.87, 0.048, 0.92, 0.034, 0.945, 0.04, 0.965, 0.008, 0.95, -0.012, 0.97],
  [-0.02, 0.945, -0.05, 0.95],
];
const HEAD = Object.freeze({ x: 0, y: 0.885, rx: 0.043, ry: 0.055 });
const pairs = (rows) => {
  const flat = rows.flat();
  return flat.filter((_, i) => i % 2 === 0).map((x, i) => [x, flat[i * 2 + 1]]);
};
const SHAPES = Object.freeze([COAT, ARM_DOWN, ARM_OUT, GUARD, BLADE, HAIR].map(pairs));

const LEAN = 0.07;
const WIDE = 0.92;
const REACH = 0.45; // how far to his right the blade goes, of his height

/**
 * His shadow on a map `width` by `height` (pure, any unit): he stands off its lower edge, so it
 * falls up the map, feet at the bottom and head near the top, and the blade stays on the map.
 * @returns {{ polygons: number[][][], head: { x, y, rx, ry } }}
 */
export function shadowFigure(width, height) {
  const tall = height * 0.97;
  const middle = Math.min(width * 0.5, width - REACH * tall);
  const at = (x, y) => [middle + (x + LEAN * y) * tall * WIDE, height * 1.01 - y * tall];
  const [x, y] = at(HEAD.x, HEAD.y);
  return {
    polygons: SHAPES.map((shape) => shape.map(([px, py]) => at(px, py))),
    head: { x, y, rx: HEAD.rx * tall, ry: HEAD.ry * tall },
  };
}
