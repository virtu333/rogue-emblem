// A smaller head on a traced figure (owner, 2026-12-29: "Voss, Kira, Cael heads look a little
// too big on their sprites"). The figure is traced twice from the same drawing, once at its own
// size and once smaller, and the smaller one's head goes on the first one's neck: head and body
// are each reduced once, so neither blurs. Pure.
import { SLOT } from './slots.mjs';

const INK = [3, 1, -3];
const WHITE = [97, 0, 2];

const inside = (poly, x, y) => {
  let hit = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i];
    const [xj, yj] = poly[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) hit = !hit;
  }
  return hit;
};

/** The drawing's point under a sprite pixel's centre, and back (meta.map, lib/trace.mjs). */
const toDrawing = ({ meta: { map } }, x, y) => [
  (x + 0.5 - map.x[1]) / map.x[0],
  (y + 0.5 - map.y[1]) / map.y[0],
];
const toSprite = ({ meta: { map } }, [x, y]) => [x * map.x[0] + map.x[1], y * map.y[0] + map.y[1]];

/** Cloth grown into `holes` (pixel indices) from the pixels round them, never from the head's. */
function growCloth(out, holes, head) {
  // from below first: a collar rises to the jaw
  for (const i of head) holes.delete(i);
  const from = [
    [0, 1],
    [-1, 1],
    [1, 1],
    [-1, 0],
    [1, 0],
  ];
  for (let grew = true; grew; ) {
    grew = false;
    for (const i of [...holes].sort((a, b) => b - a)) {
      const [x, y] = [i % out.w, Math.floor(i / out.w)];
      const next = from
        .map(([ox, oy]) => [x + ox, y + oy])
        .find(([nx, ny]) => {
          const j = ny * out.w + nx;
          return !head.has(j) && !holes.has(j) && ![SLOT.empty, SLOT.ink].includes(out.at(nx, ny));
        });
      if (!next) continue;
      out.set(x, y, out.at(...next), out.shadeAt(...next), out.labAt(...next)?.slice());
      holes.delete(i);
      grew = true;
    }
  }
}

/**
 * `figure` with the head of `small`, both traced from one drawing.
 * fit: { outline, chin, behind, dabs } in the drawing's pixels: the head's outline, the point the
 * two heads share, and the area where what the big head hid is cloth (a hood, a scarf, a
 * shoulder), grown in from the pixels around it. Elsewhere the board shows. `dabs` are single
 * pixels put right by hand, in the sprite's own pixels: [x, y, 'white' | 'ink'] for an eye the
 * reduction lost, or [x, y, [x2, y2]] to copy a neighbour.
 */
export function withHeadOf(figure, small, { outline, chin, behind = null, dabs = [] }) {
  const out = figure.clone();
  const holes = new Set();
  for (let y = 0; y < out.h; y++)
    for (let x = 0; x < out.w; x++) {
      const at = toDrawing(figure, x, y);
      if (!out.at(x, y) || !inside(outline, ...at)) continue;
      out.set(x, y, SLOT.empty, 0);
      if (behind && inside(behind, ...at)) holes.add(y * out.w + x);
    }
  const [ax, ay] = toSprite(figure, chin);
  const [bx, by] = toSprite(small, chin);
  const [dx, dy] = [Math.round(ax - bx), Math.round(ay - by)];
  const head = new Set();
  for (let y = 0; y < small.h; y++)
    for (let x = 0; x < small.w; x++) {
      if (!small.at(x, y) || !inside(outline, ...toDrawing(small, x, y))) continue;
      out.set(x + dx, y + dy, small.at(x, y), small.shadeAt(x, y), small.labAt(x, y));
      head.add((y + dy) * out.w + x + dx);
    }
  growCloth(out, holes, head);
  for (const [x, y, dab] of dabs) {
    if (Array.isArray(dab))
      out.set(x, y, out.at(...dab), out.shadeAt(...dab), out.labAt(...dab)?.slice());
    else out.set(x, y, SLOT[dab === 'ink' ? 'ink' : 'eye'], 0, dab === 'ink' ? INK : WHITE);
  }
  return out;
}

/**
 * `figure` wearing the head of another drawing of the same person, pixel for pixel: the body he
 * had, a face that is his. fit: { outline: the head in `other`, old: the head it replaces, by:
 * [dx, dy] from one to the other, behind: where what the old head hid is cloth }, all in the
 * finished sprites' pixels.
 */
export function wearHead(figure, other, { outline, old, by: [dx, dy], behind }) {
  const out = figure.clone();
  const holes = new Set();
  const head = new Set();
  const under = (poly, x, y) => inside(poly, x + 0.5, y + 0.5);
  for (let y = 0; y < out.h; y++)
    for (let x = 0; x < out.w; x++) {
      if (!out.at(x, y) || !under(old, x, y)) continue;
      out.set(x, y, SLOT.empty, 0);
      if (under(behind, x, y)) holes.add(y * out.w + x);
    }
  for (let y = 0; y < other.h; y++)
    for (let x = 0; x < other.w; x++) {
      if (!other.at(x, y) || !under(outline, x, y)) continue;
      out.set(x + dx, y + dy, other.at(x, y), other.shadeAt(x, y), other.labAt(x, y)?.slice());
      head.add((y + dy) * out.w + x + dx);
    }
  growCloth(out, holes, head);
  return out;
}
