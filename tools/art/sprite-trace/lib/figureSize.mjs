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

/** One line in each of `n` equal stretches of from..to, the dullest there. */
function dull(cost, from, to, n) {
  const out = [];
  const step = (to - from + 1) / n;
  for (let k = 0; k < n; k++) {
    const [lo, hi] = [Math.round(from + k * step), Math.round(from + (k + 1) * step)];
    let best = null;
    for (let v = lo; v < hi; v++) {
      if (out.length && v - out.at(-1) < 3) continue;
      const aside = Math.abs(v - (lo + hi - 1) / 2) / (hi - lo);
      const c = cost(v) * (1 + 0.5 * aside);
      if (best === null || c < best.c) best = { v, c };
    }
    if (best) out.push(best.v);
  }
  return out;
}

/**
 * `sprite` at `by` of its size, its feet and its middle where they were.
 * Returns { sprite, point }: point([x, y]) is where a pixel of the old one is now.
 */
export function figureAt(sprite, by) {
  const { w } = sprite;
  const b = sprite.bounds();
  const sum = (n, at) => Array.from({ length: n }, (_, i) => at(i)).reduce((a, c) => a + c, 0);
  const row = (y) => sum(b.width, (i) => contrast(sprite, y * w + b.x + i, (y + 1) * w + b.x + i));
  const col = (x) =>
    sum(b.height, (i) => contrast(sprite, (b.y + i) * w + x, (b.y + i) * w + x + 1));
  const grow = by > 1 ? 1 : -1;
  const rows = dull(row, b.y + 1, b.y + b.height - 4, Math.round(b.height * Math.abs(by - 1)));
  const cols = dull(col, b.x + 1, b.x + b.width - 3, Math.round(b.width * Math.abs(by - 1)));
  const under = (lines, v) => lines.filter((l) => l < v).length;
  const middle = under(cols, sprite.w / 2);
  const toY = (y) => y - grow * (rows.length - under(rows, y));
  const toX = (x) => x + grow * (under(cols, x) - middle);

  const out = new IndexedSprite(sprite.w, sprite.h);
  out.meta = JSON.parse(JSON.stringify(sprite.meta));
  if (sprite.lab) out.lab = new Float32Array(sprite.w * sprite.h * 3).fill(NaN);
  const [inRows, inCols] = [new Set(rows), new Set(cols)];
  const times = (lines, v) => (lines.has(v) ? 1 + grow : 1);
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
  return { sprite: out, point };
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
