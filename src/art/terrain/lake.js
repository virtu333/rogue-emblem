// The mirror lake: the floor of a drowned hall. A hand's depth of black water lies over dark
// slabs and holds a sunrise that is not in the sky: cloud banks lit from below, a small sun in
// front of the throne, and the ruins doubled in it.
//
// Pure and deterministic like every ground painter. The sky is laid out once per state from
// the throne's place on the map as drawn, so a portrait board keeps its sun under the throne.
import { R, down } from './palette.js';
import { G } from './biomes.js';
import { ART_CELL as CELL } from './state.js';
import { ANIM } from './shimmer.js';
import { hash2 } from './noise.js';

export const ARCADE_H = 17; // height of a wall's arcade face, art px
const SUN_R = 8.5;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

/** Where the false sun lies: a little in front of the throne, toward the middle of the hall. */
export function lakeSun(S) {
  if (S._sun) return S._sun;
  let tc = S.cols / 2,
    tr = S.rows * 0.25;
  for (let r = 0; r < S.rows; r++)
    for (let c = 0; c < S.cols; c++)
      if (S.names[r][c] === 'Throne') {
        tc = c;
        tr = r;
      }
  const dx = (S.cols - 1) / 2 - tc,
    dy = (S.rows - 1) / 2 - tr,
    len = Math.hypot(dx, dy) || 1;
  const reach = 2.05;
  return (S._sun = {
    x: Math.round((tc + 0.5 + (dx / len) * reach) * CELL),
    y: Math.round((tr + 0.62 + (dy / len) * reach) * CELL),
  });
}

/** How warm the water is here: 1 at the sun, falling away across the hall. */
function warmth(sun, x, y) {
  const dx = (x - sun.x) / CELL,
    dy = (y - sun.y) / CELL;
  const d2 = dx * dx * 0.62 + dy * dy;
  return 1 / (1 + d2 / 11);
}

function cloud(S, sun, x, y) {
  // Long banks that bow round the sun.
  const dx = x - sun.x;
  const bow = y + (dx * dx) / 900;
  return S.nz.fbm(x * 0.42 + 400, Math.max(0, bow + 300), 21, S.seed + 311, 3);
}

/** The reflected sky at an art pixel: [palette index, anim class]. */
export function paintSky(S, x, y, out) {
  const sun = lakeSun(S);
  const w = warmth(sun, x, y);
  // still water: every few rows a line slips a pixel sideways
  const slip = hash2(y >> 1, 0, S.seed + 312) % 7 === 0 ? (y & 2 ? 1 : -1) : 0;
  const X = x + slip;
  const n = cloud(S, sun, X, y);
  const T = 0.535 - w * 0.05;
  let t,
    anim = 0;
  if (n > T) {
    // a bank: brightest along the edge that faces the sun, deep in its body
    const ux = sun.x - X,
      uy = sun.y - y,
      ul = Math.hypot(ux, uy) || 1;
    const toward = cloud(S, sun, X + (ux / ul) * 5, y + (uy / ul) * 3);
    const edge = n - toward;
    const thick = clamp((n - T) / 0.16, 0, 1);
    let k = 1 + w * 5.7 - thick * 1.1 + clamp(edge * 22, -0.8, 2.1) * (0.45 + w);
    k = Math.round(k);
    t = R('dawn', clamp(k, 1, 8));
  } else {
    const k = 2 + w * 3.4 + (S.nz.fbm(x * 0.5, y * 1.3, 34, S.seed + 313, 2) - 0.5) * 1.6;
    t = R('lake', clamp(Math.round(k), 1, 6));
  }
  // The sun, its disc cut by ripples, and the bright path it lays toward the viewer.
  const sx = X - sun.x,
    sy = y - sun.y,
    sd = Math.hypot(sx, sy);
  if (sd < SUN_R) {
    const cut = sy > 2 && (sy | 0) % 3 === 0 && hash2(y, 3, S.seed) % 3 > 0;
    t = cut ? R('dawn', 7) : sd < SUN_R - 2.5 ? R('dawn', 9) : R('dawn', 8);
  } else if (sd < SUN_R + 3) t = R('dawn', 7);
  else if (sd < SUN_R + 6 && (x + y) % 2 === 0) t = R('dawn', 6);
  else if (sy > 0 && sy < CELL * 6) {
    const half = 5 + sy * 0.05,
      fade = 1 - sy / (CELL * 6);
    if (
      Math.abs(sx) < half &&
      y % 3 === 0 &&
      S.nz.vn(x * 0.55, y, 3, S.seed + 315) > 0.34 + (1 - fade) * 0.4
    ) {
      t = fade > 0.55 ? R('dawn', 8) : fade > 0.25 ? R('dawn', 7) : R('dawn', 6);
      anim = ANIM.DAWN;
    }
  }
  // Quiet glints elsewhere, one ramp step up.
  if (
    !anim &&
    y % 5 === 2 &&
    S.nz.vn(x * 0.3, y, 4, S.seed + 316) > 0.8 &&
    S.nz.vn(x, y, 23, S.seed + 317) > 0.45
  )
    anim = w > 0.42 ? ANIM.DAWN : ANIM.DUSKGLINT;
  out[0] = t;
  out[1] = anim;
}

/** One arch of the arcade: 'pane', 'rim', 'post' or 'sill' at (u, v) of the face. */
function arch(u, v) {
  const x = u - (CELL - 1) / 2,
    ax = Math.abs(x);
  if (v >= ARCADE_H - 2) return 'sill';
  if (v < 1) return 'cap';
  const half = 7.5,
    spring = 7.5; // where the arch leaves its posts
  const inside =
    v >= spring ? ax < half : ax * ax + (v - spring) * (v - spring) * 1.35 < half * half;
  if (inside) return 'pane';
  const o = 1.6;
  const rim =
    v >= spring
      ? ax < half + o
      : ax * ax + (v - spring) * (v - spring) * 1.35 < (half + o) * (half + o);
  return rim ? 'rim' : 'post';
}

/** The arcade face of a wall: standing mirrors under round arches, the dawn in each. */
export function paintArcade(S, x, u, fv, c) {
  const Fc = S.masonry.wallFace;
  const part = arch(u, fv);
  if (part === 'pane') {
    // Each mirror a little late: the same sunrise, a step out from its neighbour.
    const h = hash2(c, 5, S.seed + 321) % 3;
    const depth = (fv - 1) / (ARCADE_H - 3);
    const streak = (u + fv * 2 + h * 5) % 17 < 2 ? 1 : 0;
    const wave = S.nz.fbm(x * 0.6, fv * 3 + h * 40, 9, S.seed + 322, 2) - 0.5;
    const k = Math.round(1 + depth * 5.4 + wave * 2.4) + streak;
    if (h === 2 && (u - 6) * 2 === fv + 3) return R('slate', 7); // a cracked one
    return R('dawn', clamp(k, 1, 7));
  }
  if (part === 'rim') return u < CELL / 2 ? R('slate', 7) : R('slate', 5);
  if (part === 'cap') return R('slate', 6);
  if (part === 'sill') return fv === ARCADE_H - 1 ? Fc[0] : R('slate', 5);
  const course = (fv / 4) | 0;
  if (fv % 4 === 3 || (x + course * 5) % 9 === 0) return Fc[1];
  return hash2(((x + course * 5) / 9) | 0, course, S.seed + 323) % 4 ? Fc[2] : Fc[3];
}

const sky = [0, 0];
/** A floor cell of the lake: [palette index, anim class] in `out`. */
export function paintLake(S, x, y, out) {
  const c = (x / CELL) | 0,
    r = (y / CELL) | 0,
    u = x - c * CELL,
    v = y - r * CELL;
  const isWall = (cc, rr) => S.inMap(cc, rr) && S.groundAt(cc, rr) === G.WALL;
  paintSky(S, x, y, sky);
  let t = sky[0],
    anim = sky[1];
  // The slabs under the water: one faint seam per tile, broken, so the board can be counted.
  if ((u === 0 || v === 0) && hash2(x >> 1, y >> 1, S.seed + 331) % 8 > 1) {
    t = down(t, 1);
    anim = 0;
  }
  // The arcade stands in the water: its mirrors again, upside down and darker.
  if (isWall(c, r - 1) && v < ARCADE_H - 2) {
    const k = (v >> 1) % 3 === 0 ? 1 : 0;
    const uu = clamp(u + (k ? ((v >> 2) & 1 ? 1 : -1) : 0), 0, CELL - 1);
    const src = paintArcade(S, x, uu, ARCADE_H - 1 - v, c);
    const fade = v / (ARCADE_H - 2);
    if (v < 1) t = R('slate', 0);
    else if (hash2(x >> 1, y, S.seed + 332) % 100 > fade * 95) t = down(src, 2);
    anim = 0;
  }
  // A pale lip of wet stone where the water meets a wall's side.
  if ((isWall(c - 1, r) && u === 0) || (isWall(c + 1, r) && u === CELL - 1)) {
    t = R('slate', 1);
    anim = 0;
  }
  out[0] = t;
  out[1] = anim;
}

/** Whether a painted part doubles in the water (everything standing in it does). */
export function castReflection(S, part, x0, y0, x1, y1) {
  const { W, H, mat, idx, anim } = S;
  part.forEach((x, y, col) => {
    const h = part.baseY - y;
    if (h < 0) return;
    const ry = part.baseY + 1 + Math.round(h * 0.86);
    if (ry < y0 || ry >= y1 || ry >= H) return;
    const row = ry - part.baseY;
    const slip = row > 2 && row % 4 === 1 ? (row % 8 === 1 ? 1 : -1) : 0;
    const X = x + slip;
    if (X < x0 || X >= x1) return;
    const i = ry * W + X;
    if (mat[i] !== G.FLOOR) return;
    if (row % 5 === 4 && hash2(X >> 1, ry, S.seed + 341) % 3 === 0) return; // the water shows through
    idx[i] = down(col, row < 4 ? 2 : 3);
    anim[i] = 0;
  });
}
