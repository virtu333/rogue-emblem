// Ground passes. Each pass works on an art-pixel rectangle [x0,x1)x[y0,y1)
// of full-map buffers, reading neighbouring pixels of earlier passes. A full
// render runs every pass over the whole map; a repaint runs every pass over
// the dirty rectangles only.
//
// Locality budget (art px; one cell = 24). A pixel may only depend on cells
// in its own 3x3 neighbourhood, so the dependency reach of every chain must
// stay <= 24 px:
//   materials   box blur 8 + two 1-px spur clean-ups           = 10
//   edges       capped at EDGE_CAP (9) on top of materials     = 19
//   decals      stamp origin <= 5 px away, reads edges there   = 24
//   ground      reads edges / materials at the pixel (+1..2)   <= 21
import { R, down, up } from './palette.js';
import { hash2, jitteredPoints, worley } from './noise.js';
import { G, HARD, MATERIAL_COUNT } from './biomes.js';
import { ART_CELL as CELL } from './state.js';
import { ANIM } from './shimmer.js';
import { cornerShares, fieldAt } from './fields.js';
import { ARCADE_H, paintArcade, paintLake } from './lake.js';

const BLUR = 8; // box radius in art px: corner rounding + wobble range
const sat = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
export const EDGE_CAP = 9;
export const DECAL_REACH = 5;

// Border wobble per material (noise amplitude in blurred-indicator units).
// score difference across a straight border is t / BLUR, so a border moves
// at most about BLUR * (AMP_a + AMP_b) * 0.6 px off the true cell line.
const AMP = new Float32Array(MATERIAL_COUNT).fill(0.2);
AMP[G.WATER] = 0.17;
AMP[G.ICE] = 0.22;
AMP[G.SWAMP] = 0.22;
AMP[G.BOG] = 0.22;
AMP[G.ASWAMP] = 0.22;
AMP[G.ABOG] = 0.22;
// Noise period per material: liquids get long, gentle curves; soft ground
// gets a shorter, more organic wobble.
const PERIOD = new Float32Array(MATERIAL_COUNT).fill(9);
PERIOD[G.WATER] = 14;
PERIOD[G.ICE] = 10;
PERIOD[G.LAVA] = 10;

function boxWeights(u) {
  // Overlap of [u+.5-B, u+.5+B] with the previous / own / next cell.
  const a = u + 0.5 - BLUR,
    b = u + 0.5 + BLUR,
    span = 2 * BLUR;
  const ov = (lo, hi) => Math.max(0, Math.min(b, hi) - Math.max(a, lo)) / span;
  return [ov(-CELL, 0), ov(0, CELL), ov(CELL, 2 * CELL)];
}
const WTS = Array.from({ length: CELL }, (_, u) => boxWeights(u));

// ---------------------------------------------------------------- materials
export function passMaterials(S, x0, y0, x1, y1) {
  const { W, seed, style } = S;
  const def = style.defaultGround;
  const blendDefault = HARD[def] ? 0 : def;
  const scores = new Float32Array(MATERIAL_COUNT);
  const seen = new Uint8Array(9);
  for (let y = y0; y < y1; y++) {
    const r = (y / CELL) | 0,
      wy = WTS[y - r * CELL];
    for (let x = x0; x < x1; x++) {
      const c = (x / CELL) | 0,
        wx = WTS[x - c * CELL];
      const i = y * W + x;
      const own = S.groundAt(c, r);
      if (HARD[own] || (!wx[0] && !wx[2] && !wy[0] && !wy[2])) {
        S.matRaw[i] = own;
        continue;
      }
      let n = 0,
        single = true;
      for (let j = -1; j <= 1; j++) {
        const fy = wy[j + 1];
        if (!fy) continue;
        for (let k = -1; k <= 1; k++) {
          const fx = wx[k + 1];
          if (!fx) continue;
          let g = S.groundAt(c + k, r + j);
          // Hard ground never bleeds; soft ground treats it as the biome's
          // open ground (or as itself in stone biomes).
          if (HARD[g]) g = blendDefault || own;
          if (g !== own) single = false;
          if (scores[g] === 0) seen[n++] = g;
          scores[g] += fx * fy;
        }
      }
      if (single) {
        for (let q = 0; q < n; q++) scores[seen[q]] = 0;
        S.matRaw[i] = own;
        continue;
      }
      let best = own,
        bestS = -1e9;
      for (let q = 0; q < n; q++) {
        const g = seen[q];
        const noise = S.nz.fbm(x, y, PERIOD[g], seed * 31 + g * 977, 2) - 0.5;
        const s = scores[g] + AMP[g] * 2 * noise + (g === own ? 0.001 : 0);
        if (s > bestS) {
          bestS = s;
          best = g;
        }
        scores[g] = 0;
      }
      S.matRaw[i] = best;
    }
  }
}

// Spur clean-up: a pixel with at most one same-material 4-neighbour takes
// the majority material of its neighbours, so borders read as deliberate
// strokes rather than single-pixel noise.
function cleanPass(S, src, dst, x0, y0, x1, y1) {
  const { W, H } = S;
  for (let y = y0; y < y1; y++)
    for (let x = x0; x < x1; x++) {
      const i = y * W + x,
        m = src[i];
      if (HARD[m] || x === 0 || y === 0 || x === W - 1 || y === H - 1) {
        dst[i] = m;
        continue;
      }
      const a = src[i - 1],
        b = src[i + 1],
        c = src[i - W],
        d = src[i + W];
      const same = (a === m) + (b === m) + (c === m) + (d === m);
      if (same > 1) {
        dst[i] = m;
        continue;
      }
      let best = m,
        bestN = 1;
      for (const k of [a, b, c, d]) {
        if (HARD[k]) continue;
        const cnt = (a === k) + (b === k) + (c === k) + (d === k);
        if (cnt > bestN || (cnt === bestN && cnt >= 2 && k < best)) {
          bestN = cnt;
          best = k;
        }
      }
      dst[i] = bestN >= 2 ? best : m;
    }
}
export function passClean1(S, x0, y0, x1, y1) {
  cleanPass(S, S.matRaw, S.mat1, x0, y0, x1, y1);
}
export function passClean2(S, x0, y0, x1, y1) {
  cleanPass(S, S.mat1, S.mat, x0, y0, x1, y1);
}

// ---------------------------------------------------------------- edges
// Edge distances compare material *classes*: acid swamp is the same water as
// swamp and acid bog the same mud as bog, so no bank is drawn between them.
const CLASS = new Uint8Array(MATERIAL_COUNT).map((_, k) => k);
CLASS[G.ASWAMP] = G.SWAMP;
CLASS[G.ABOG] = G.BOG;

/** dU / dL: scan top-down, left-right. Bands must be processed top to bottom. */
export function passEdgesForward(S, x0, y0, x1, y1) {
  const { W, mat, dU, dL } = S;
  for (let y = y0; y < y1; y++)
    for (let x = x0; x < x1; x++) {
      const i = y * W + x,
        m = CLASS[mat[i]];
      dU[i] = y === 0 ? EDGE_CAP : CLASS[mat[i - W]] !== m ? 1 : Math.min(EDGE_CAP, dU[i - W] + 1);
      dL[i] = x === 0 ? EDGE_CAP : CLASS[mat[i - 1]] !== m ? 1 : Math.min(EDGE_CAP, dL[i - 1] + 1);
    }
}

/** dD / dR: scan bottom-up, right-left. Bands must be processed bottom to top. */
export function passEdgesBackward(S, x0, y0, x1, y1) {
  const { W, H, mat, dD, dR } = S;
  for (let y = y1 - 1; y >= y0; y--)
    for (let x = x1 - 1; x >= x0; x--) {
      const i = y * W + x,
        m = CLASS[mat[i]];
      dD[i] =
        y === H - 1 ? EDGE_CAP : CLASS[mat[i + W]] !== m ? 1 : Math.min(EDGE_CAP, dD[i + W] + 1);
      dR[i] =
        x === W - 1 ? EDGE_CAP : CLASS[mat[i + 1]] !== m ? 1 : Math.min(EDGE_CAP, dR[i + 1] + 1);
    }
}

// ---------------------------------------------------------------- ground
const WEAR_SOURCES = new Set(['Fort', 'Village']);

function wearAt(S, x, y) {
  // Trampled ground around lived-in structures (own 3x3 cells only).
  const c = (x / CELL) | 0,
    r = (y / CELL) | 0;
  let w = 0;
  for (let j = -1; j <= 1; j++)
    for (let i = -1; i <= 1; i++) {
      if (!S.inMap(c + i, r + j) || !WEAR_SOURCES.has(S.names[r + j][c + i])) continue;
      const cx = (c + i) * CELL + CELL / 2,
        cy = (r + j) * CELL + CELL * 0.72;
      const dx = (x - cx) * 0.9,
        dy = (y - cy) * 1.3;
      w = Math.max(w, 1 - Math.sqrt(dx * dx + dy * dy) / 15);
      // A worn footpath leaves the door and wanders down into the cell
      // below, fading out before it reaches the next one.
      const doorY = (r + j) * CELL + CELL - 2;
      const run = y - doorY;
      if (run > 0 && run < 26) {
        const phase = (hash2(c + i, r + j, S.seed + 17) % 628) / 100;
        const xc = cx + Math.sin(run / 6 + phase) * 2.6 * Math.min(1, run / 8);
        const width = 2.4 - run * 0.04;
        trailOut = Math.max(trailOut, (1 - Math.abs(x + 0.5 - xc) / width) * (1 - run / 30));
      }
    }
  return w;
}
let trailOut = 0;

// How far the patches of darker and lighter ground wander across and down. The noise they come
// from is a lattice, so without this their sides run straight up and along the map, and a dark
// patch reads as the shadow of something that is not there.
const WANDER = Float32Array.from(
  { length: 1024 },
  (_, i) => Math.sin(i / 11) * 7 + Math.sin(i / 4.3 + 1.7) * 3 + Math.sin(i / 27 + 0.6) * 9,
);

function paintOpenGround(S, x, y, s, wearNear, wood = 0) {
  const st = s.stretch;
  const px = x + WANDER[y & 1023],
    py = y + WANDER[(x + 340) & 1023];
  const n =
    S.nz.fbm(st ? px * st[0] : px, st ? py * st[1] : py, 44, S.seed + 11, 2) +
    (S.nz.vn(x, y, 3, S.seed + 13) - 0.5) * 0.05;
  let t = n < 0.28 ? s.dark : n > 0.72 ? s.light : s.base;
  const dr = s.drift;
  // Wind-shaped drifts (snow) and dunes (ash): long, gently curving crests
  // with a lit lip and a soft shadow below, only in some stretches, broken
  // into dashes so they read as wind-shaped ground, not as contour lines.
  // (Cheapest tests first: most pixels are outside a drift stretch.)
  if (dr && S.nz.fbm(x, y, 38, S.seed + 16, 2) > dr.patch && S.nz.vn(x, y, 7, S.seed + 19) > 0.4) {
    const wave = y + Math.sin(x / dr.len + S.nz.vn(x, y, 30, S.seed + 15) * 5) * 3;
    const band = ((wave % dr.period) + dr.period) % dr.period;
    if (band < 1) t = dr.crest === false ? t : s.light;
    else if (band < 2.2) t = s.dark;
  }
  if (wood > 0.5) {
    // Forest floor: the heart of a wood is in canopy shade, so the gaps
    // between crowns read as depth, not as open grass.
    const k = wood + (S.nz.vn(x, y, 3, S.seed + 14) - 0.5) * 0.18;
    if (k > 0.8) t = s.shade ?? down(s.dark, 1);
    else if (k > 0.62) t = s.dark;
  }
  const carpet = S.style.carpet;
  if (carpet && t !== s.shade) {
    // The leaf carpet: its ragged edge spreads out from under the trees, and drifts cross the open.
    const k =
      Math.max(woodNear(S, x, y) * 0.95, leafDrift(S, x, y) * 0.8) +
      (S.nz.fbm(x, y, 7, S.seed + 285, 2) - 0.5) * 0.7;
    if (k > 0.98) t = carpet[1];
    else if (k > 0.66) t = carpet[0];
  }
  trailOut = 0;
  const wear = wearNear ? wearAt(S, x, y) : 0;
  if (wear > 0) {
    const k = wear + (S.nz.vn(x, y, 5, S.seed + 12) - 0.5) * 0.5;
    const dirt = S.style.dirt || [R('soil', 5), R('soil', 6)];
    if (k > 0.55) t = dirt[1];
    else if (k > 0.42) t = dirt[0];
  }
  if (trailOut > 0) {
    // the footpath: pale, trodden earth, patchy where grass grows back
    const k = trailOut + (S.nz.vn(x, y, 3, S.seed + 18) - 0.5) * 0.3;
    const path = S.style.path || S.style.dirt || [R('soil', 5), R('soil', 6)];
    if (k > 0.5) t = path[1];
    else if (k > 0.3) t = path[0];
  }
  return t;
}

function paintLandLip(S, x, y, i, t) {
  // Land pixels touching open water: dark lip where the land's edge faces
  // away from the light (north / east of the water), bright lip on the lit
  // side. Only reads the 4-neighbours.
  const { W, H, mat } = S;
  if (y > 0 && mat[i - W] === G.WATER) return R('soil', 3);
  if (x < W - 1 && mat[i + 1] === G.WATER) return R('soil', 3);
  if (y < H - 1 && mat[i + W] === G.WATER) return up(t, 1);
  if (x > 0 && mat[i - 1] === G.WATER) return up(t, 1);
  return t;
}

// Painters return a palette index and leave the pixel's palette-cycling
// class in animOut (avoids a per-pixel allocation).
let animOut = 0;

function paintWater(S, x, y, i, open = 0) {
  const seed = S.seed;
  const dAny = S.dAny(i);
  const d = Math.min(dAny, 10) + (S.nz.fbm(x, y, 12, seed + 21, 2) - 0.5) * 2.5;
  // Depth: shallow at the shore, darker toward the middle of wide water
  // (`open` is the share of water cells around, see fields.js).
  const depth = open + (S.nz.fbm(x, y, 36, seed + 24, 2) - 0.5) * 0.5;
  let t = R('tide', 4);
  let anim = 0;
  if (d <= 2.5) t = R('tide', 5);
  else if (dAny >= 9 && depth > 1.08) t = R('tide', 2);
  else if (dAny >= 9 && (depth > 0.84 || S.nz.fbm(x, y, 36, seed + 24, 2) < 0.4)) t = R('tide', 3);
  else if (
    d > 4 &&
    y % 3 === 0 &&
    S.nz.fbm(x * 0.3, y * 1.5, 14, seed + 22, 2) > 0.64 &&
    S.nz.vn(x, y, 3, seed + 25) > 0.35
  ) {
    t = R('tide', 5);
    anim = ANIM.WATER;
  }
  const u = S.dU[i],
    l = S.dL[i];
  animOut = 0;
  // North bank: an earth face (we look from the south), then its shadow.
  if (u <= 2) return u === 1 ? R('soil', 4) : R('soil', 3);
  if (u <= 4) return down(t, 1);
  // West bank: thin dark earth edge, then shadow on the water.
  if (l === 1) return R('soil', 3);
  if (l <= 3) return down(t, 1);
  // South and east shores: broken foam line.
  if ((S.dD[i] === 1 || S.dR[i] === 1) && S.nz.vn(x, y, 4, seed + 23) > 0.34) return R('tide', 7);
  animOut = anim;
  return t;
}

function paintSand(S, x, y) {
  const n = S.nz.fbm(x, y, 30, S.seed + 31, 2);
  let t = n < 0.4 ? R('soil', 6) : R('soil', 7);
  // Wind ripples: gently curving parallel lines, only in patches.
  const wave = y + Math.sin(x / 6 + S.nz.fbm(x, y, 20, S.seed + 32) * 4) * 2.2;
  const band = ((wave % 5) + 5) % 5;
  if (S.nz.fbm(x, y, 16, S.seed + 33) > 0.5) {
    if (band < 1) t = down(t, 1);
    else if (band < 2) t = up(t, 1);
  }
  return t;
}

function paintIce(S, x, y, i) {
  const seed = S.seed;
  const n = S.nz.fbm(x, y, 26, seed + 41, 2);
  let t = n < 0.3 ? R('tide', 6) : n > 0.72 ? R('tide', 8) : R('tide', 7);
  // Long diagonal gleams ("/" strokes) lit from the upper left, sparse.
  const g = (x + y + Math.floor(S.nz.vn(x, y, 12, seed + 42) * 6)) % 15;
  if (g === 0 && S.nz.fbm(x, y, 9, seed + 43) > 0.6) t = R('ink', 11);
  // Partial crack network: dark hairlines, never a full grid.
  const w = worley(x, y, 16, seed + 44);
  if (w.d2 - w.d1 < 0.9 && S.nz.fbm(x, y, 13, seed + 45) > 0.5) t = down(t, 1);
  // Edges: ice sits slightly lower than the ground, north edge shadowed.
  if (S.dU[i] <= 2) t = S.dU[i] === 1 ? R('tide', 4) : R('tide', 5);
  else if (S.dL[i] === 1) t = R('tide', 5);
  else if (S.dD[i] === 1 || S.dR[i] === 1) t = R('tide', 8);
  return t;
}

function paintLava(S, x, y, i) {
  // Cooled basalt crust in bevelled plates; only some seams are live.
  const seed = S.seed;
  const SP = 9;
  const w = worley(x, y, SP, seed + 51);
  const edge = w.d2 - w.d1,
    plate = w.id;
  const inner = S.dAny(i);
  let t = R('ash', 2);
  if (worley(x - 1, y - 1, SP, seed + 51).id !== plate) t = R('ash', 3);
  if (worley(x + 1, y + 1, SP, seed + 51).id !== plate) t = R('ash', 1);
  const live = S.nz.fbm(x, y, 20, seed + 52, 2);
  const heat = Math.min(1, (inner - 1) / 3) * Math.max(0, (live - 0.38) * 2.6);
  let anim = 0;
  if (edge < 0.85 && heat > 0.15) {
    t = heat > 0.9 ? R('ember', 4) : heat > 0.55 ? R('ember', 3) : R('blood', 3);
    anim = heat > 0.55 ? ANIM.LAVA : 0;
  } else if (edge < 1.9 && heat > 0.35) t = R('ember', 1);
  // a few molten vents where seams meet
  const vent = S.nz.fbm(x, y, 6, seed + 53, 1);
  if (vent > 0.86 && heat > 0.6 && inner > 4) {
    t = vent > 0.9 ? R('ember', 5) : R('ember', 3);
    anim = ANIM.VENT;
  }
  animOut = anim;
  return t;
}

function paintSwamp(S, x, y, i, acid) {
  // Marsh water: murky olive pools in the same family as bog mud, told apart
  // by what makes water read as water - horizontal glints, a dark bank line
  // on the north / west edge and a mud lip on the lit south / east edge - so
  // a swamp / bog patchwork reads as one wetland with legible pools.
  const seed = S.seed;
  const n = S.nz.fbm(x, y, 18, seed + 61, 2);
  let t = n < 0.4 ? R('marsh', 3) : n < 0.84 ? R('marsh', 4) : R('marsh', 5);
  let anim = 0;
  if (
    y % 3 === 1 &&
    S.nz.fbm(x * 0.35, y * 1.4, 12, seed + 64, 2) > 0.62 &&
    S.nz.vn(x, y, 3, seed + 65) > 0.36
  )
    t = R('marsh', 6); // glints stay still: the tide cycle is for open water
  if (acid) {
    const a = S.nz.fbm(x, y, 10, seed + 71, 2);
    if (a > 0.74) {
      t = R('acid', 3);
      anim = ANIM.ACID;
    } else if (a > 0.66) {
      t = R('acid', 2);
      anim = 0;
    } else if (a > 0.58) {
      t = R('acid', 1);
      anim = 0;
    }
  }
  const u = S.dU[i];
  if (u === 1 || S.dL[i] === 1) {
    t = R('marsh', 1);
    anim = 0;
  } else if (u <= 3 || S.dL[i] <= 2) {
    t = down(t, 1);
    anim = 0;
  } else if ((S.dD[i] === 1 || S.dR[i] === 1) && S.nz.vn(x, y, 4, seed + 63) > 0.3) {
    t = R('earth', 3);
    anim = 0;
  }
  animOut = anim;
  return t;
}

function paintBog(S, x, y, acid) {
  // Brown-olive mud: broad wet hollows and drier rises, no crack network
  // (it read as paving next to swamp). Puddles and tussocks come from the
  // decals.
  const seed = S.seed;
  const n = S.nz.fbm(x, y, 22, seed + 81, 2) + (S.nz.vn(x, y, 4, seed + 83) - 0.5) * 0.06;
  let t = n < 0.3 ? R('marsh', 5) : n < 0.76 ? R('earth', 3) : R('earth', 4);
  let anim = 0;
  if (acid) {
    const a = S.nz.fbm(x, y, 9, seed + 82, 2);
    if (a > 0.7) {
      t = a > 0.78 ? R('acid', 3) : R('acid', 2);
      anim = a > 0.78 ? ANIM.ACID : 0;
    } else if (a > 0.64) t = R('acid', 0); // glow halo on mud
  }
  animOut = anim;
  return t;
}

// Floor: world-aligned running-bond flagstones with irregular row heights
// and stone widths, so the cell grid never shows through the paving. Row and
// stone boundaries are pure functions of the coordinate and seed (cached per
// state, never per layout).
function floorLayout(S) {
  if (S._floor) return S._floor;
  const P = 6,
    Q = 9;
  const rowOff = (k) => hash2(k, 0, S.seed + 91) % 3;
  const rowA = new Int32Array(S.H),
    rowB = new Int32Array(S.H),
    rowK = new Int32Array(S.H);
  for (let y = 0; y < S.H; y++) {
    let k = Math.floor(y / P);
    if (y < k * P + rowOff(k)) k--;
    rowA[y] = k * P + rowOff(k);
    rowB[y] = (k + 1) * P + rowOff(k + 1);
    rowK[y] = k;
  }
  const kMin = rowK[0],
    kMax = rowK[S.H - 1];
  const stoneA = [],
    stoneB = [],
    stoneS = [];
  for (let k = kMin; k <= kMax; k++) {
    const shift = hash2(k, 1, S.seed + 92) % Q;
    const off = (ss) => hash2(k, ss, S.seed + 93) % 4;
    const A = new Int32Array(S.W),
      B = new Int32Array(S.W),
      I = new Int32Array(S.W);
    for (let x = 0; x < S.W; x++) {
      const xx = x + shift;
      let s2 = Math.floor(xx / Q);
      if (xx < s2 * Q + off(s2)) s2--;
      A[x] = s2 * Q + off(s2) - shift;
      B[x] = (s2 + 1) * Q + off(s2 + 1) - shift;
      I[x] = s2;
    }
    stoneA.push(A);
    stoneB.push(B);
    stoneS.push(I);
  }
  return (S._floor = { rowA, rowB, rowK, kMin, stoneA, stoneB, stoneS });
}

const GRIME = {
  mirror: [R('slate', 1), R('slate', 2)],
  autumn: [R('maple', 4), R('heath', 3)],
  castle: [R('foliage', 4), R('rock', 4)],
  grassland: [R('foliage', 4), R('rock', 4)],
  swamp: [R('foliage', 4), R('marsh', 4)],
  tundra: [R('snow', 7), R('snow', 5)],
  volcano: [R('ash', 3), R('ash', 4)],
  void: [R('unlight', 1), R('ink', 3)],
};

function paintFloor(S, x, y, i, wall = 0) {
  // Mortar is only half a value step darker than its stone, so a big hall
  // reads as one quiet plane (open terrain) instead of a brick texture.
  const [mortarLo, base, alt, lit] = S.masonry.floor;
  const mortarOf = S.masonry.floorMortar;
  const F = floorLayout(S);
  const y0 = F.rowA[y],
    y1 = F.rowB[y],
    rk = F.rowK[y];
  const kk = rk - F.kMin;
  const x0 = F.stoneA[kk][x],
    x1 = F.stoneB[kk][x],
    si = F.stoneS[kk][x];
  const id = hash2(rk, si, S.seed + 94);
  const h = (id % 100) / 100;
  const drift = S.nz.fbm(x, y, 44, S.seed + 95, 2);
  const stone = h < 0.86 ? (drift < 0.26 ? alt : base) : h < 0.97 ? alt : lit;
  let t = stone;
  if (y === y1 - 1 || x === x1 - 1) t = mortarOf[stone] ?? mortarLo;
  else if (id % 17 === 0 && x - x0 === y - y0 + 1) t = mortarOf[stone] ?? mortarLo;
  else if (S.nz.vn(x, y, 40, S.seed + 96) > 0.72) {
    // settled, cracked stretches of paving: a sparse hairline network
    const w = worley(x, y, 11, S.seed + 97);
    if (w.d2 - w.d1 < 0.45) t = mortarOf[stone] ?? mortarLo;
  }
  // Grime, moss or drifted snow gathers where the floor meets a wall.
  // Only in patches along the foot of a wall (below it or beside it), so it
  // never reads as an outline around the masonry.
  if (wall > 0.2) {
    const patch = S.nz.vn(x, y, 13, S.seed + 98);
    if (patch > 0.52) {
      const reach = Math.round((patch - 0.52) * 9 * Math.min(1, wall * 2));
      if (Math.min(S.dU[i], S.dL[i], S.dR[i]) <= reach) {
        const g = GRIME[S.biome] || GRIME.castle;
        const n = S.nz.vn(x, y, 2, S.seed + 99);
        if (n > 0.55) t = g[0];
        else if (n > 0.35) t = g[1];
      }
    }
  }
  // Edge of the paving next to open ground: a dark kerb line.
  const { W, H, mat } = S;
  const soft = (k) => k !== G.FLOOR && k !== G.WALL;
  if (
    (x > 0 && soft(mat[i - 1])) ||
    (y > 0 && soft(mat[i - W])) ||
    (x < W - 1 && soft(mat[i + 1])) ||
    (y < H - 1 && soft(mat[i + W]))
  )
    t = mortarLo;
  return t;
}

const FACE_H = 10;
const lakePx = [0, 0];
function paintWall(S, x, y) {
  const c = (x / CELL) | 0,
    r = (y / CELL) | 0,
    u = x - c * CELL,
    v = y - r * CELL;
  const isWall = (cc, rr) => S.inMap(cc, rr) && S.groundAt(cc, rr) === G.WALL;
  const southOpen = r + 1 < S.rows && !isWall(c, r + 1);
  const northOpen = r > 0 && !isWall(c, r - 1);
  const westOpen = c > 0 && !isWall(c - 1, r);
  const eastOpen = c + 1 < S.cols && !isWall(c + 1, r);
  const T = S.masonry.wallTop,
    Fc = S.masonry.wallFace;
  const faceH = S.style.lake ? ARCADE_H : FACE_H;
  if (southOpen && S.style.lake && v >= CELL - faceH)
    return paintArcade(S, x, u, v - (CELL - faceH), c);
  if (southOpen && v >= CELL - FACE_H) {
    const fr = v - (CELL - FACE_H);
    let t;
    if (fr === 0) t = T[3];
    else if (fr === 1) t = Fc[1];
    else if (fr === FACE_H - 1) t = Fc[0];
    else {
      const course = Math.floor((fr - 2) / 3),
        k = (fr - 2) % 3;
      const off = course % 2 ? 3 : 0;
      const bx = Math.floor((x + off) / 6);
      if (k === 2 || (x + off) % 6 === 0) t = Fc[1];
      else {
        const h = hash2(bx, course + r * 7, S.seed + 101) % 10;
        t = h < 6 ? Fc[2] : h < 9 ? Fc[3] : Fc[4];
      }
    }
    if (westOpen && u === 0) t = fr === 0 ? T[4] : Fc[4];
    if (eastOpen && u === CELL - 1) t = Fc[0];
    return t;
  }
  return paintRampart(S, x, y, u, v, southOpen ? CELL - faceH : CELL, {
    n: northOpen,
    s: southOpen,
    w: westOpen,
    e: eastOpen,
    nw: r > 0 && c > 0 && !isWall(c - 1, r - 1),
    ne: r > 0 && c + 1 < S.cols && !isWall(c + 1, r - 1),
    sw: r + 1 < S.rows && c > 0 && !isWall(c - 1, r + 1),
    se: r + 1 < S.rows && c + 1 < S.cols && !isWall(c + 1, r + 1),
  });
}

const PARAPET = 4; // rim, merlons, inner lip
const TURRET = 9;

/**
 * The top of a wall seen from above: a paved walk sunk behind a crenellated parapet on
 * every exposed side, a raised turret where two exposed sides meet, and the parapet's
 * shadow lying over the walk (light from the upper left). A thick mass is paved in broad
 * slabs, so it reads as a bastion you could stand on, not as a painted square.
 */
function paintRampart(S, x, y, u, v, topH, open) {
  const T = S.masonry.wallTop;
  const { n, s, w, e } = open;
  // Turrets on convex corners; a one-cell wall is a single tower, so it keeps the parapet.
  const lone = n && s && w && e;
  if (!lone) {
    const right = CELL - 1 - u,
      low = topH - 1 - v;
    const corner =
      (n && w && u < TURRET && v < TURRET && [u, v]) ||
      (n && e && right < TURRET && v < TURRET && [TURRET - 1 - right, v]) ||
      (s && w && u < TURRET && low < TURRET && [u, TURRET - 1 - low]) ||
      (s && e && right < TURRET && low < TURRET && [TURRET - 1 - right, TURRET - 1 - low]);
    if (corner) {
      const [a, b] = corner,
        k = TURRET - 1;
      if (a === 0 || b === 0) return a === k || b === k ? T[3] : T[4];
      if (a === k || b === k) return T[0];
      if (a === 1 || b === 1 || a === k - 1 || b === k - 1) return (a + b) % 4 < 2 ? T[3] : T[1]; // merlons round the platform
      if (a === 2 || b === 2) return T[0]; // the platform sits below them, in shade
      return T[2] === T[5] ? T[1] : T[2];
    }
  }
  const dn = n ? v : 99,
    ds = s ? topH - 1 - v : 99,
    dw = w ? u : 99,
    de = e ? CELL - 1 - u : 99;
  const d = Math.min(dn, ds, dw, de);
  if (d < PARAPET) {
    const along = d === dn || d === ds ? x : y;
    const gap = (along + 1) % 6 >= 4; // crenel between merlons
    if (d === 0) return gap ? T[1] : d === dn || d === dw ? T[4] : T[3];
    if (d === PARAPET - 1) return T[0];
    return gap ? T[0] : d === 1 ? T[3] : T[1];
  }
  // Inner corners: the parapets of the two neighbours meet here.
  const right = CELL - 1 - u,
    low = CELL - 1 - v;
  const nook = Math.min(
    open.nw && !n && !w ? Math.max(u, v) : 99,
    open.ne && !n && !e ? Math.max(right, v) : 99,
    open.sw && !s && !w ? Math.max(u, low) : 99,
    open.se && !s && !e ? Math.max(right, low) : 99,
  );
  if (nook < PARAPET) return nook === PARAPET - 1 ? T[0] : nook === 0 ? T[4] : T[3];
  // The walk: broad slabs in a broken bond.
  const course = Math.floor(y / 8),
    off = (hash2(course, 3, S.seed + 103) % 5) + (course % 2 ? 6 : 0);
  const slab = Math.floor((x + off) / 12);
  const h = hash2(slab, course, S.seed + 102) % 16;
  const wear = S.nz.fbm(x, y, 26, S.seed + 104, 2);
  let t = h < 2 ? T[2] : T[1];
  if (y % 8 === 7 || (x + off) % 12 === 11) t = T[0];
  else if (y % 8 === 0 && h > 5) t = T[3]; // lit upper arris
  if (h === 15 && (x + off) % 12 === (y % 8) + 2) t = T[0]; // a cracked slab
  // The parapet's shadow falls down and to the right.
  if (dn < PARAPET + 3 || dw < PARAPET + 2) return down(t, 1);
  // Moss, snow or soot settles in the damp stretches.
  if (wear > 0.7 && S.nz.vn(x, y, 3, S.seed + 105) > 0.5) {
    const g = GRIME[S.biome] || GRIME.castle;
    return wear > 0.76 ? g[0] : g[1];
  }
  return t;
}

// The Abyss: a drop into the dark between platforms. A sheer stone face falls from any ground
// above it (the near lip of the platform, lit at its edge, fading down into the black), thin
// dark rims meet ground beside it, and the depth below is a near-black violet with a few faint
// motes of unlight. Deterministic from the seed; no animation.
const ABYSS_FACE_H = 11;
function paintAbyss(S, x, y) {
  const c = (x / CELL) | 0,
    r = (y / CELL) | 0,
    u = x - c * CELL,
    v = y - r * CELL;
  const ground = (cc, rr) => S.inMap(cc, rr) && S.groundAt(cc, rr) !== G.ABYSS;
  const northGround = ground(c, r - 1);
  const westGround = ground(c - 1, r);
  const eastGround = ground(c + 1, r);
  const southGround = ground(c, r + 1);
  // The face under a platform: masonry courses, lit at the lip, sinking into the dark.
  if (northGround && v < ABYSS_FACE_H) {
    if (v === 0) return R('stone', 4);
    const depth = v / ABYSS_FACE_H;
    const course = Math.floor((v - 1) / 3),
      k = (v - 1) % 3;
    const off = course % 2 ? 4 : 0;
    if (k === 2 || (x + off) % 8 === 0) return depth < 0.5 ? R('stone', 1) : R('ink', 1);
    const h = hash2(Math.floor((x + off) / 8), course + r * 5, S.seed + 141) % 10;
    if (depth < 0.35) return h < 7 ? R('stone', 3) : R('stone', 2);
    if (depth < 0.7) return h < 7 ? R('stone', 2) : R('stone', 1);
    return h < 6 ? R('stone', 1) : R('ink', 2);
  }
  // Rims where ground meets the drop beside or below: one dark line, then a lighter one.
  if (westGround && u === 0) return R('ink', 0);
  if (eastGround && u === CELL - 1) return R('ink', 0);
  if (southGround && v === CELL - 1) return R('stone', 2);
  // The depth: a slow drift of violet over near-black, darker toward the cell's middle.
  const drift = S.nz.vn(x, y, 18, S.seed + 142);
  let t = drift > 0.62 ? R('unlight', 0) : drift > 0.4 ? R('ink', 2) : R('ink', 1);
  // Sparse motes of unlight, one or two a cell at most.
  const mote = hash2(x, y, S.seed + 143) % 997;
  if (mote === 0) t = R('unlight', 3);
  else if (mote < 3) t = R('unlight', 2);
  return t;
}

export function passGround(S, x0, y0, x1, y1) {
  const { W, style, mat, idx, anim, shadow, owner, cols } = S;
  // Per-cell flags for the cells this region touches: lava / lived-in
  // structures anywhere in the cell's 3x3 neighbourhood.
  const c0 = (x0 / CELL) | 0,
    c1 = ((x1 - 1) / CELL) | 0,
    r0 = (y0 / CELL) | 0,
    r1 = ((y1 - 1) / CELL) | 0;
  const fw = c1 - c0 + 1;
  const lavaNear = new Uint8Array(fw * (r1 - r0 + 1));
  const wearNear = new Uint8Array(fw * (r1 - r0 + 1));
  for (let r = r0; r <= r1; r++)
    for (let c = c0; c <= c1; c++) {
      let lava = 0,
        wear = 0;
      for (let j = -1; j <= 1; j++)
        for (let k = -1; k <= 1; k++) {
          if (!S.inMap(c + k, r + j)) continue;
          if (S.ground[(r + j) * cols + c + k] === G.LAVA) lava = 1;
          if (WEAR_SOURCES.has(S.names[r + j][c + k])) wear = 1;
        }
      lavaNear[(r - r0) * fw + c - c0] = lava;
      wearNear[(r - r0) * fw + c - c0] = wear;
    }
  // Region fields (see fields.js), one per cell kind: the share of woodland
  // around a forest cell's corners, of water around a water cell's, of wall
  // around a floor cell's. Zero where the cell has no field.
  const corners = new Float32Array(fw * (r1 - r0 + 1) * 4);
  const isWood = (c, r) => (S.name(c, r) === 'Forest' ? 1 : 0);
  const isWater = (c, r) => (S.groundAt(c, r) === G.WATER ? 1 : 0);
  const isWall = (c, r) => (S.inMap(c, r) && S.groundAt(c, r) === G.WALL ? 1 : 0);
  for (let r = r0; r <= r1; r++)
    for (let c = c0; c <= c1; c++) {
      const o = ((r - r0) * fw + c - c0) * 4,
        g = S.ground[r * cols + c];
      if (S.names[r][c] === 'Forest') cornerShares(isWood, c, r, corners, o);
      else if (g === G.WATER) cornerShares(isWater, c, r, corners, o);
      else if (g === G.FLOOR) cornerShares(isWall, c, r, corners, o);
    }
  const field = (f, x, v) => fieldAt(corners, f * 4, x % CELL, v);
  for (let y = y0; y < y1; y++) {
    const rr = ((y / CELL) | 0) - r0,
      v = y % CELL;
    for (let x = x0; x < x1; x++) {
      const i = y * W + x,
        m = mat[i],
        f = rr * fw + ((x / CELL) | 0) - c0;
      let t;
      animOut = 0;
      switch (m) {
        case G.GRASS:
        case G.FOREST: {
          const wood = S.names[rr + r0][(x / CELL) | 0] === 'Forest' ? field(f, x, v) : 0;
          t = paintLandLip(S, x, y, i, paintOpenGround(S, x, y, style.ground, wearNear[f], wood));
          break;
        }
        case G.ROCK:
          t = paintLandLip(S, x, y, i, paintOpenGround(S, x, y, style.rockGround, wearNear[f]));
          break;
        case G.SAND:
          t = paintLandLip(S, x, y, i, paintSand(S, x, y));
          break;
        case G.WATER:
          t = paintWater(S, x, y, i, field(f, x, v));
          break;
        case G.ICE:
          t = paintIce(S, x, y, i);
          break;
        case G.LAVA:
          t = paintLava(S, x, y, i);
          break;
        case G.SWAMP:
        case G.ASWAMP:
          t = paintSwamp(S, x, y, i, m === G.ASWAMP);
          break;
        case G.BOG:
        case G.ABOG: {
          const b = paintBog(S, x, y, m === G.ABOG);
          t = paintLandLip(S, x, y, i, b);
          if (t !== b) animOut = 0;
          break;
        }
        case G.FLOOR:
          if (style.lake) {
            paintLake(S, x, y, lakePx);
            t = lakePx[0];
            animOut = lakePx[1];
            break;
          }
          t = paintFloor(S, x, y, i, field(f, x, v));
          break;
        case G.WALL:
          t = paintWall(S, x, y);
          break;
        case G.ABYSS:
          t = paintAbyss(S, x, y);
          break;
        default:
          t = R('ink', 5);
      }
      let a = animOut;
      // Emissive spill: lava warms the ground right next to it.
      if (lavaNear[f] && m !== G.LAVA && m !== G.WATER && !HARD[m]) {
        let lava = 9;
        for (let j = -2; j <= 2 && lava > 1; j++)
          for (let k = -2; k <= 2; k++)
            if (S.matAt(x + k, y + j) === G.LAVA)
              lava = Math.min(lava, Math.max(Math.abs(j), Math.abs(k)));
        if (lava === 1 || (lava === 2 && (x + y) % 2 === 0)) {
          t = R('ember', 1);
          a = 0;
        }
      }
      idx[i] = t;
      anim[i] = a;
      shadow[i] = 0;
      owner[i] = 0;
    }
  }
}

// ---------------------------------------------------------------- decals
function stampIf(S, rx0, ry0, rx1, ry1, x, y, rows, pick, allow) {
  const { W, mat, idx } = S;
  for (let j = 0; j < rows.length; j++) {
    const Y = y + j;
    if (Y < ry0 || Y >= ry1) continue;
    const row = rows[j];
    for (let k = 0; k < row.length; k++) {
      const ch = row[k];
      if (ch === '.') continue;
      const X = x + k;
      if (X < rx0 || X >= rx1) continue;
      const i = Y * W + X;
      if (!allow(mat[i], i)) continue;
      idx[i] = pick(ch, idx[i]);
      S.anim[i] = 0;
    }
  }
}

// Tufts are drawn relative to the ground under them: d = one ramp step
// darker, h = one step lighter, b = the biome's blade colour.
const TUFTS = [
  ['d.d', '.d.'],
  ['h..', 'dh.', '.d.'],
  ['..h', '.hd', '.d.'],
];
const DRY_TUFTS = [
  ['b.b', 'hbh', 'd.d'],
  ['.b', 'bh', 'dd'],
];

const LEAVES = [['l'], ['ld'], ['l.', 'dl'], ['.l', 'l.'], ['ll', '.d'], ['l', 'd']];

/** 0..1: a wind-blown drift of leaves lying across open ground (long, low and few). */
function leafDrift(S, x, y) {
  return sat((S.nz.fbm(x * 0.55, y * 1.5, 38, S.seed + 282, 2) - 0.57) / 0.13);
}

/** 0..1: how close an art pixel is to forest cells (its own 3x3 cells only, as a smooth field). */
function woodNear(S, x, y) {
  const c = (x / CELL) | 0,
    r = (y / CELL) | 0;
  let best = 0;
  for (let j = -1; j <= 1; j++)
    for (let k = -1; k <= 1; k++) {
      if (!S.is(c + k, r + j, 'Forest')) continue;
      const dx = Math.max((c + k) * CELL - x, x - ((c + k + 1) * CELL - 1), 0),
        dy = Math.max((r + j) * CELL - y, y - ((r + j + 1) * CELL - 1), 0);
      best = Math.max(best, 1 - Math.sqrt(dx * dx + dy * dy) / 13);
    }
  return best;
}

export function passDecals(S, x0, y0, x1, y1) {
  const { W, H, seed, style, mat } = S;
  const E = DECAL_REACH;
  const px0 = Math.max(0, x0 - E),
    py0 = Math.max(0, y0 - E),
    px1 = Math.min(W, x1 + E),
    py1 = Math.min(H, y1 + E);
  const pts = (spacing, s, jitter) => jitteredPoints(px0, py0, px1, py1, spacing, s, jitter);
  const stamp = (x, y, rows, pick, allow) => stampIf(S, x0, y0, x1, y1, x, y, rows, pick, allow);
  const openGround = (m) => m === G.GRASS || m === G.FOREST || m === G.ROCK;
  const stepPick = (ch, cur) => (ch === 'h' ? up(cur, 1) : ch === 'd' ? down(cur, 1) : cur);

  // Lit clumps: little mounds, lit on top, shaded underneath. They give the
  // ground a directional-light texture without speckle. Sparse: open ground
  // stays a quiet stage for the actors.
  for (const p of pts(11, seed + 201)) {
    const i = p.y * W + p.x,
      m = mat[i];
    if (!openGround(m) || S.dAny(i) < 3 || p.r > 0.3) continue;
    const rows = p.r < 0.12 ? ['.hhh.', 'hbbbd', '.ddd.'] : ['.hh.', 'hbbd', '.dd.'];
    stamp(p.x - 2, p.y - 1, rows, stepPick, (mm, ii) => mm === m && S.dAny(ii) >= 2);
  }
  // Grass tufts.
  if (style.tufts) {
    const set = style.tufts === 'dry' ? DRY_TUFTS : TUFTS;
    for (const p of pts(10, seed + 211)) {
      const i = p.y * W + p.x,
        m = mat[i];
      // Clustered, not sprinkled: a low-frequency field makes lush patches
      // (many tufts) and bare ones (almost none) at the same average.
      const lush = sat((S.nz.fbm(p.x, p.y, 72, seed + 250, 2) - 0.36) / 0.28);
      const limit =
        m === G.SAND ? 0.25 : (style.tufts === 'dry' ? 0.12 : 0.26) * (0.2 + 1.6 * lush * lush);
      if (!(m === G.GRASS || m === G.ROCK || m === G.SAND || m === G.BOG) || p.r > limit) continue;
      if (S.dAny(i) < 2 && m !== G.SAND) continue;
      if (m === G.SAND && S.dAny(i) > 4) continue; // grass creeps in at sand edges only
      const s = m === G.ROCK ? style.rockGround : style.ground;
      const rows = set[hash2(p.gx, p.gy, seed + 212) % set.length];
      const blade =
        m === G.BOG ? R('marsh', 7) : m === G.SAND ? style.ground.light : (s.blade ?? s.hi);
      const hi = m === G.BOG ? R('marsh', 8) : m === G.SAND ? style.ground.hi : up(blade, 1);
      const dry = style.tufts === 'dry' || m === G.BOG || m === G.SAND;
      stamp(
        p.x,
        p.y - 2,
        rows,
        (ch, cur) => (ch === 'b' ? blade : ch === 'h' ? (dry ? hi : up(cur, 1)) : down(cur, 1)),
        (mm) => mm === m || (m === G.SAND && openGround(mm)),
      );
    }
  }
  // Small stones on open ground: a scatter everywhere, gathered into stony
  // patches by a low-frequency field (and plentiful on rocky ground).
  for (const p of pts(13, seed + 221)) {
    const i = p.y * W + p.x,
      m = mat[i];
    if (!(openGround(m) || m === G.SAND) || S.dAny(i) < 3) continue;
    const stony = sat((S.nz.fbm(p.x, p.y, 56, seed + 270, 2) - 0.58) / 0.14);
    if (p.r < (m === G.ROCK ? 0.4 : 0.012 + stony * 0.22)) {
      const stone = style.pebble || [R('ink', 8), R('ink', 7)];
      stamp(
        p.x,
        p.y,
        p.r < 0.05 ? ['ab.', 'bbd'] : ['a.', 'bd'],
        (ch, cur) => (ch === 'a' ? stone[0] : ch === 'b' ? stone[1] : down(cur, 1)),
        (mm) => mm === m,
      );
    }
  }
  // Wildflowers grow in drifts of one colour, not as a uniform sprinkle.
  if (style.flowers)
    for (const p of pts(7, seed + 223)) {
      const i = p.y * W + p.x;
      if (mat[i] !== G.GRASS || S.dAny(i) < 3) continue;
      const drift = sat((S.nz.fbm(p.x, p.y, 64, seed + 260, 2) - 0.6) / 0.12);
      if (p.r > drift * 0.16) continue;
      const k = Math.floor(S.nz.vn(p.x, p.y, 48, seed + 261) * style.flowers.length * 0.999);
      const col = style.flowers[k];
      stamp(
        p.x,
        p.y,
        p.r < drift * 0.07 ? ['f.f', '.f.'] : ['f'],
        () => col,
        (mm) => mm === G.GRASS,
      );
    }
  // Fallen leaves: a carpet under and beside the trees, thinning into the open, with a few
  // wind-blown drifts. One to three pixels each, so they read as leaves, not as noise.
  if (style.litter) {
    const L = style.litter;
    for (const p of pts(3, seed + 281, 1)) {
      const i = p.y * W + p.x;
      if (!openGround(mat[i]) || S.dAny(i) < 2) continue;
      const near = woodNear(S, p.x, p.y);
      const drift = leafDrift(S, p.x, p.y);
      const patch = sat((S.nz.vn(p.x, p.y, 8, seed + 283) - 0.25) / 0.5);
      if (p.r > 0.006 + near * near * 0.5 * patch + drift * 0.34 * (0.3 + 0.7 * patch)) continue;
      const h = hash2(p.gx, p.gy, seed + 284);
      const tone = h % 10;
      const k = tone < 2 ? 0 : tone < 5 ? 1 : tone < 8 ? 2 : tone < 9 ? 3 : 4;
      const body = L[k];
      const under = L[Math.max(0, k - 2)];
      stamp(
        p.x,
        p.y,
        LEAVES[(h >>> 5) % LEAVES.length],
        (ch) => (ch === 'l' ? body : under),
        (mm) => openGround(mm),
      );
    }
  }
  // Water ripples: short horizontal strokes, one ramp step lighter.
  for (const p of pts(8, seed + 231)) {
    const i = p.y * W + p.x;
    if (mat[i] !== G.WATER || S.dAny(i) < 4 || S.dU[i] < 6 || p.r > 0.45) continue;
    const len = 2 + (((p.r * 20) | 0) % 3);
    for (let k = 0; k < len; k++) {
      const X = p.x + k;
      if (X < x0 || X >= x1 || p.y < y0 || p.y >= y1) continue;
      const ii = i + k;
      if (mat[ii] === G.WATER && S.dAny(ii) >= 3) {
        S.idx[ii] = up(S.idx[ii], 1);
        S.anim[ii] = 0;
      }
    }
  }
  // Marsh: lily pads, reeds at the edges; bog: puddles and tussocks;
  // acid: bubbles.
  for (const p of pts(7, seed + 241)) {
    const i = p.y * W + p.x,
      m = mat[i];
    if (m === G.SWAMP && S.dAny(i) >= 3 && p.r < 0.16) {
      stamp(
        p.x - 1,
        p.y - 1,
        ['.hh.', 'hbb.', '.bbd'],
        (ch) => (ch === 'h' ? R('foliage', 7) : ch === 'b' ? R('foliage', 6) : R('marsh', 2)),
        (mm) => mm === G.SWAMP,
      );
    } else if ((m === G.SWAMP || m === G.ASWAMP) && S.dAny(i) <= 4 && p.r < 0.6) {
      // reed cluster
      const n = 2 + (hash2(p.gx, p.gy, seed + 243) % 3);
      for (let k = 0; k < n; k++) {
        const X = p.x + k * 2 - n,
          h = 3 + (hash2(p.x + k, p.y, seed + 242) % 3);
        if (X < x0 || X >= x1) continue;
        for (let j = 0; j < h; j++) {
          const Y = p.y - j;
          if (Y < y0 || Y >= y1) continue;
          S.idx[Y * W + X] = j === h - 1 ? R('earth', 5) : j === 0 ? R('marsh', 2) : R('earth', 4);
          S.anim[Y * W + X] = 0;
        }
      }
    } else if (m === G.ASWAMP && p.r < 0.4 && S.dAny(i) >= 2) {
      stamp(
        p.x - 1,
        p.y - 1,
        p.r < 0.15 ? ['hh', 'hd'] : ['h'],
        (ch) => (ch === 'h' ? R('acid', 4) : R('acid', 2)),
        (mm) => mm === G.ASWAMP,
      );
    } else if ((m === G.BOG || m === G.ABOG) && S.dAny(i) >= 3 && p.r < 0.2) {
      const acid = m === G.ABOG && p.r < 0.22;
      const rows = p.r < 0.2 ? ['.ddd.', 'dwwwl', '.lll.'] : ['.dd.', 'dwwl', '.ll.'];
      stamp(
        p.x - 2,
        p.y - 1,
        rows,
        (ch, cur) =>
          ch === 'd'
            ? acid
              ? R('acid', 1)
              : R('marsh', 3)
            : ch === 'w'
              ? acid
                ? R('acid', 3)
                : R('marsh', 4)
              : acid
                ? R('acid', 2)
                : up(cur, 1),
        (mm) => mm === m,
      );
    }
  }
}
