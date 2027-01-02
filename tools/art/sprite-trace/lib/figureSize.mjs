// A finished figure made smaller or larger without blurring it: whole rows and columns of its
// pixels are taken out (or drawn twice), spread evenly over its height and width, each time the
// one that looks most like its neighbour. What stays is the drawing's own pixels, so a face keeps
// its eyes, which averaging a drawing that is already at map size loses. Pure.
import { SLOT } from './slots.mjs';
import { IndexedSprite } from './indexed.mjs';

const FACE = new Set([SLOT.skin, SLOT.eye]);

/** How much would be seen of pixel i's line missing beside pixel j's. */
function contrast(sp, i, j) {
  const [a, b] = [sp.slot[i], sp.slot[j]];
  if (!a && !b) return 0;
  if (!a || !b) return 60; // the silhouette
  const d = [0, 1, 2].map((k) => sp.lab[i * 3 + k] - sp.lab[j * 3 + k]);
  const gap = (d.every(Number.isFinite) ? Math.hypot(...d) : 30) + (a === b ? 0 : 8);
  return gap * (FACE.has(a) || FACE.has(b) ? 8 : 1);
}

/** One line in each of `n` equal stretches of from..to, the dullest there, well apart from `others`. */
function dull(cost, from, to, n, others = []) {
  const out = [];
  const step = (to - from + 1) / n;
  for (let k = 0; k < n; k++) {
    const [lo, hi] = [Math.round(from + k * step), Math.round(from + (k + 1) * step)];
    let best = null;
    for (let v = lo; v < hi; v++) {
      if ([...others, ...out].some((l) => Math.abs(v - l) < 3)) continue;
      const aside = Math.abs(v - (lo + hi - 1) / 2) / (hi - lo);
      const c = cost(v) * (1 + 0.5 * aside);
      if (best === null || c < best.c) best = { v, c };
    }
    if (best) out.push(best.v);
  }
  return out;
}

const HEAD = { w: 12, h: 16, size: 14 }; // px: where to look for its lines, and how large it is about
const LEAST = 0.06; // a smaller change than this leaves a head as it is drawn: one row is a tenth of it

/**
 * `n` lines of from..to, `inHead` of them in the head, which is [first, last]. Left to chance a
 * small change takes a row from a head and no column, and a hat goes flat.
 */
function spread(cost, from, to, n, head, inHead, chosen) {
  if (!head) return dull(cost, from, to, n);
  const [lo, hi] = [Math.max(from, head[0]), Math.min(to, head[1])];
  const own = chosen ?? dull(cost, lo, hi, inHead);
  const [before, after] = [Math.max(0, lo - from), Math.max(0, to - hi)];
  const first = Math.round(((n - own.length) * before) / (before + after || 1));
  return [
    ...dull(cost, from, lo - 1, first, own),
    ...own,
    ...dull(cost, hi + 1, to, n - own.length - first, own),
  ];
}

/**
 * `sprite` at `by` of its size, its feet and its middle where they were. `ground`, the last row
 * over the ground, and `middle` are the sprite's own unless it is a pose that jumps or leans:
 * then how far it is from them changes with it. `head`: [the middle of its head, the top row],
 * which then loses or gains as many rows as columns. Drawings that have to stay alike are given
 * the same lines: `lines`, all of them (one figure in other colours), or `headLines`, from the
 * head's top and middle (one head on several bodies).
 * Returns { sprite, point, lines }: point([x, y]) is where a pixel of the old one is now, and
 * lines the { rows, cols } that went, or are there twice.
 */
export function figureAt(
  sprite,
  by,
  { ground = null, middle = sprite.w / 2, head = null, lines = null, headLines = null } = {},
) {
  const { w } = sprite;
  const b = sprite.bounds();
  const sum = (n, at) => Array.from({ length: n }, (_, i) => at(i)).reduce((a, c) => a + c, 0);
  const row = (y) => sum(b.width, (i) => contrast(sprite, y * w + b.x + i, (y + 1) * w + b.x + i));
  const col = (x) =>
    sum(b.height, (i) => contrast(sprite, (b.y + i) * w + x, (b.y + i) * w + x + 1));
  const grow = by > 1 ? 1 : -1;
  const share = Math.abs(by - 1);
  const inHead = share < LEAST ? 0 : Math.round(HEAD.size * share);
  const choose = (cost, from, to, end, ofHead, chosen) => {
    const n = Math.round((to - from + 1) * share);
    return spread(cost, from + 1, to - end, n, ofHead, inHead, chosen);
  };
  const [x, y] = head ?? [];
  const foot = ground ?? b.y + b.height - 1;
  const rows =
    lines?.rows ??
    choose(
      row,
      Math.min(b.y, foot),
      foot,
      3,
      head && [y, y + HEAD.h - 1],
      headLines?.rows.map((l) => l + y),
    );
  const mid = Math.floor(middle);
  const [left, right] = [Math.min(b.x, mid), Math.max(b.x + b.width - 1, mid)];
  const cols =
    lines?.cols ??
    choose(
      col,
      left,
      right,
      2,
      head && [x - HEAD.w / 2, x + HEAD.w / 2 - 1],
      headLines?.cols.map((l) => l + x),
    );
  const under = (taken, v) => taken.filter((l) => l < v).length;
  const before = under(cols, middle);
  const toY = (y) => y - grow * (rows.length - under(rows, y));
  const toX = (x) => x + grow * (under(cols, x) - before);

  const out = new IndexedSprite(sprite.w, sprite.h);
  out.meta = JSON.parse(JSON.stringify(sprite.meta));
  if (sprite.lab) out.lab = new Float32Array(sprite.w * sprite.h * 3).fill(NaN);
  const [inRows, inCols] = [new Set(rows), new Set(cols)];
  const times = (taken, v) => (taken.has(v) ? 1 + grow : 1);
  for (let y = b.y; y < b.y + b.height; y++)
    for (let x = b.x; x < b.x + b.width; x++) {
      if (!sprite.at(x, y)) continue;
      for (let j = 0; j < times(inRows, y); j++)
        for (let i = 0; i < times(inCols, x); i++)
          out.set(
            toX(x) + i,
            toY(y) + j,
            sprite.at(x, y),
            sprite.shadeAt(x, y),
            sprite.labAt(x, y),
          );
    }
  const point = ([x, y]) => [toX(Math.floor(x)) + (x % 1), toY(Math.floor(y)) + (y % 1)];
  return { sprite: out, point, lines: { rows, cols } };
}

/** The lines `figureAt` takes from a head, [its middle, its top row], counted from there. */
export function headLinesOf(sprite, by, head) {
  const { rows, cols } = figureAt(sprite, by, { head }).lines;
  const [x, y] = head;
  return {
    rows: rows.map((l) => l - y).filter((l) => l >= 0 && l < HEAD.h),
    cols: cols.map((l) => l - x).filter((l) => l >= -HEAD.w / 2 && l < HEAD.w / 2),
  };
}

const isBox = (v) => Array.isArray(v) && v.length === 4 && v.every(Number.isFinite);
const isPoint = (v) => Array.isArray(v) && v.length === 2 && v.every(Number.isFinite);

/**
 * Hand-typed marks (person-marks.mjs, weapon-marks.mjs) moved with the figure they are on.
 * `past`: 1 where a box's far edge is the first pixel outside it.
 */
export function marksAt(marks, point, past = 0) {
  if (!marks || !point) return marks;
  const move = (v, key) => {
    if (isBox(v))
      return [...point([v[0], v[1]]), ...point([v[2] - past, v[3] - past]).map((n) => n + past)];
    if (isPoint(v)) return point(v);
    if (Array.isArray(v)) return v.map((each) => move(each));
    return key === 'brow' || key === 'hem' ? point([0, v])[1] : v;
  };
  return Object.fromEntries(Object.entries(marks).map(([k, v]) => [k, move(v, k)]));
}
