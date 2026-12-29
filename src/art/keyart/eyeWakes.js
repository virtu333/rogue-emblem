// eyeWakes.js — the living picture before the last battle: the foot of the stair, black water,
// and across it a wall of folds that is not a wall. One eye opens in it, then the rest.
//
// The folds (shut, and open in the eye's light), the iris and the stair are pixel plates traced
// from film stills (tools/art/moments/eye.py). Everything that moves is made here: the lids part
// by bending the folds away from their line, the iris slides and its pupil narrows, every small
// eye is drawn and looks where it likes, and the water is the picture above it upside down. What
// it shows is a plain state object (eyeBeats.js). Seeded, never Math.random; no Phaser, no DOM
// beyond the canvas of makeCanvas.

import { bayer, clamp, makeCanvas, makeNoise, mulberry32, smooth } from './plateKit.js';
import { fillTable, rgbOf, toward, u32 } from './pixelColor.js';

const MARGIN = 5; // the shake moves the picture this far at most
const VOID = [8, 7, 13];
const DEEP = [10, 8, 16];
const AMBER = [240, 170, 58];
const GOLD_RING = ['#5a3410', '#a5671c', '#e0a03a', '#ffd987'].map(rgbOf);

const EYE_X = 417; // the eye's middle, in the stills
const LAMP_X = 702; // the lantern's
const LAMP_Y = 366;
const IRIS_PUPIL = { half: 11, tall: 53 }; // the pupil the iris plate has
const REACH = 96; // how far beside the lids the folds give way

/** The two layouts: which plates, where the water starts and how far the stair is pushed in. */
export function eyeLayout(W, H, plates) {
  const tall = H > W * 1.15 && H >= 470;
  const plate = plates[tall ? 'tall' : 'wide'];
  const k = plate.scale;
  // Upright a strip of dark is left over the wall's own top edge.
  const water = Math.min(plate.water + (tall ? 28 : 0), Math.round(H * (tall ? 0.7 : 0.86)));
  const cropX = clamp(Math.round(EYE_X * k - W / 2), 0, Math.max(0, plate.shut.w - W));
  const lampAt = LAMP_X * k - cropX;
  return {
    tall,
    set: tall ? 'tall' : 'wide',
    scale: k,
    water,
    cropX,
    cropY: plate.water - water,
    stairX: Math.round(plate.stair.x - cropX + Math.min(0, W * (tall ? 0.8 : 0.86) - lampAt)),
  };
}

/**
 * @param {object} o
 * @param {number} o.width   plate px
 * @param {number} o.height
 * @param {object} o.plates  { info: EYE_PLATES, tall|wide: { shut, open, iris, stair } }, each
 *   sprite { w, h, px } with 0 clear and i + 1 a color of the palette
 * @param {() => object} o.state  eyeBeats state
 * @param {{ lids: number, share: number }} o.waking  how much of it wakes (eyeWakingFor)
 */
export function createEyeWakes({
  width: W,
  height: H,
  plates,
  state,
  waking,
  seed = 11,
  reducedMotion = false,
}) {
  const info = plates.info;
  const L = eyeLayout(W, H, info);
  const set = plates[L.set];
  const k = L.scale;
  const BW = W + MARGIN * 2;
  const BH = H + MARGIN * 2;
  const canvas = makeCanvas(BW, BH);
  const bctx = canvas.getContext('2d');
  const image = bctx.createImageData(BW, BH);
  const px = new Uint32Array(image.data.buffer);
  const noise = makeNoise(seed);
  const rng = mulberry32(seed * 613 + 9);
  let still = reducedMotion;

  const water = L.water + MARGIN; // the first row of water, in the buffer
  // Plate coordinates of the buffer's own (0, 0).
  const px0 = L.cropX - MARGIN;
  const py0 = L.cropY - MARGIN;
  const PW = set.shut.w;
  const PH = set.shut.h;
  const mirror = (v, n) => (v < 0 ? -v - 1 : v >= n ? n * 2 - 1 - v : v);

  // ── The lids, in plate px: the shut line, and how far each side opens ────
  const rows = PH;
  const line = new Float32Array(rows);
  const wideL = new Float32Array(rows); // 0 outside the eye's own rows
  const wideR = new Float32Array(rows);
  for (let y = 0; y < rows; y++) {
    const src = (y + 0.5) / k;
    const at = clamp(src, 0, info.slit.length - 1);
    const i = Math.floor(at);
    const f = at - i;
    line[y] = (info.slit[i] * (1 - f) + (info.slit[i + 1] ?? info.slit[i]) * f) * k;
    const e = src - info.top;
    if (e < 0 || e >= info.left.length) continue;
    const j = Math.floor(e);
    wideL[y] = Math.max(0, line[y] - info.left[j] * k);
    wideR[y] = Math.max(0, info.right[j] * k - line[y]);
    // A side whose open edge lies across the shut line opens the other way.
    if (info.left[j] * k > line[y]) wideL[y] = line[y] - info.left[j] * k;
    if (info.right[j] * k < line[y]) wideR[y] = info.right[j] * k - line[y];
  }

  /** How far the lids have parted `up` the eye (0 its top corner, 1 its bottom): the middle leads. */
  const parted = (up, lids) =>
    up > 0 && up < 1 ? smooth(0, 1, clamp(lids * 1.32 - (up * 2 - 1) ** 2 * 0.32, 0, 1)) : 0;

  // ── Maps built once ──────────────────────────────────────────────────────
  const eye = { x: EYE_X * k - px0, y: 222 * k - py0 };
  // Where in its breath each piece of wall is, in PHASES steps: the breath itself is worked out
  // once a frame for each step (`sway`, `heave`), not once for each pixel.
  const PHASES = 1024;
  const PHASE_SPAN = 11 + water / 60;
  const phase = new Uint16Array(BW * water);
  const sway = new Float32Array(PHASES);
  const heave = new Float32Array(PHASES);
  const lit = new Uint8Array(BW * water); // when the eye's light reaches it
  const shade = new Uint8Array(BW * water); // the dark at the top and the edges, in 8 steps
  for (let y = 0; y < water; y++)
    for (let x = 0; x < BW; x++) {
      const i = y * BW + x;
      const p = (noise.fbm2(x / 70, y / 52, 2) * 11 + y / 60) / PHASE_SPAN;
      phase[i] = clamp(Math.round(p * PHASES), 0, PHASES - 1);
      const d = Math.hypot((x - eye.x) / (170 * k), (y - eye.y) / (190 * k));
      lit[i] = clamp(
        (d * 0.72 + (noise.fbm2(x / 22, y / 22, 2) - 0.5) * 0.4 + (bayer(x, y) - 0.5) * 0.1) * 170,
        1,
        254,
      );
      const up = smooth(L.tall ? 104 : 46, L.tall ? 12 : 0, y) * (L.tall ? 0.95 : 0.8);
      const side = smooth(0.62, 1.05, Math.abs(x - eye.x) / (BW * 0.55)) * 0.55;
      shade[i] = clamp(Math.floor((up + side) * 7 + bayer(x, y)), 0, 7);
    }

  // The small eyes, nearest the big one first, each with its own beat. Above the stills' top
  // edge there is no wall, so there are none.
  const small = [];
  for (const [ex, ey, r, a] of info.eyes) {
    const x = ex * k - px0;
    const y = ey * k - py0;
    if (x < -8 || x > BW + 8 || y < -8 || y > water - 3) continue;
    small.push({
      x,
      y,
      r: Math.max(1.5, r * k * 1.06),
      cos: Math.cos(a),
      sin: Math.sin(a),
      far: Math.hypot((x - eye.x) / BW, (y - eye.y) / water) + rng() * 0.22,
      lot: rng(),
      beat: rng() * 60,
      pace: 1.1 + rng() * 1.9,
      blink: 2.2 + rng() * 5,
    });
  }
  // Of each size alike, the ones that open this time; never none.
  small.sort((a, b) => a.lot - b.lot);
  const chosen = small.slice(0, Math.max(5, Math.round(small.length * waking.share)));
  if (waking.share < 0.2) for (const e of chosen) e.r = Math.max(e.r, 3.2 * k + 0.6);
  chosen.sort((a, b) => a.far - b.far);
  chosen.forEach((e, i) => (e.at = i / Math.max(1, chosen.length)));

  const ripples = Array.from({ length: BH - water }, (_, d) => ({
    pace: 0.7 + rng() * 0.9,
    beat: rng() * 7,
    far: clamp(0.35 + d / 60, 0.35, 2.4),
  }));
  const glitter = Array.from({ length: 40 }, () => ({
    x: (rng() + rng() + rng() - 1.5) * 46 * k,
    y: Math.floor(rng() * rng() * 46 * k) + 1,
    w: 2 + Math.floor(rng() * 8 * k),
    beat: rng() * 9,
  }));
  const shakes = Array.from({ length: 40 }, () => [rng() * 2 - 1, rng() * 2 - 1]);

  // ── Color tables ─────────────────────────────────────────────────────────
  const palette = info.palette.map(rgbOf);
  const SHADES = 8;
  const wall = Array.from({ length: SHADES }, () => new Uint32Array(palette.length + 1));
  const iris = new Uint32Array(palette.length + 1);
  const stair = new Uint32Array(palette.length + 1);
  const warm = palette.map(([r, , b]) => smooth(6, 60, r - b));
  const black = u32(VOID[0], VOID[1], VOID[2]);
  const rings = GOLD_RING.map(([r, g, b]) => u32(r, g, b));

  function tables(s, t) {
    const dim = 1 - 0.34 * s.many * Math.min(1, waking.share * 1.6);
    const glow = 0.3 * s.light * s.fire;
    for (let d = 0; d < SHADES; d++) {
      const dark = (1 - (d / (SHADES - 1)) * 0.86) * dim;
      fillTable(wall[d], palette, ([r, g, b], i) => {
        const lift = warm[i] * glow;
        return [r * dark * (1 + lift), g * dark * (1 + lift * 0.8), b * dark];
      });
    }
    const beat = still ? 1 : 0.93 + 0.07 * Math.sin(t * 6.1) * Math.sin(t * 2.3);
    fillTable(iris, palette, ([r, g, b], i) => {
      if (r < 26) return VOID; // the dark around the fire is the dark behind it
      const v = s.fire * beat * (0.35 + 0.65 * smooth(0, 0.5, s.fire - (1 - warm[i]) * 0.3));
      return [
        VOID[0] + (r * 1.06 - VOID[0]) * v,
        VOID[1] + (g * 1.02 - VOID[1]) * v,
        VOID[2] + (b - VOID[2]) * v,
      ];
    });
    const flicker = still ? 1 : 0.9 + 0.1 * Math.sin(t * 9.7 + Math.sin(t * 4.1) * 2);
    const lamp = s.lamp * flicker;
    fillTable(stair, palette, ([r, g, b], i) => {
      // With the lantern out its light is gone from the steps, and what is left is violet.
      const l = 0.3 * r + 0.59 * g + 0.11 * b;
      const out = warm[i] * (1 - lamp);
      const cold = 0.78 + 0.22 * s.lamp;
      return [
        (r + (l * 0.34 - r) * out) * cold,
        (g + (l * 0.26 - g) * out) * cold,
        (b + (l * 0.46 - b) * out) * cold,
      ];
    });
  }

  // ── Drawing ──────────────────────────────────────────────────────────────
  function paintWall(s, t) {
    const shut = set.shut.px;
    const open = set.open.px;
    const bright = s.light * 255;
    const lids = s.open * waking.lids;
    const reach = REACH * k;
    const amp = 0.4 + s.breath * 1.15;
    const slow = t * (0.8 + s.breath * 0.35);
    for (let n = 0; n < PHASES; n++) {
      const p = (n / PHASES) * PHASE_SPAN;
      sway[n] = still ? 0 : Math.sin(p + slow) * amp;
      heave[n] = still ? 0 : Math.cos(p * 0.8 + slow * 0.9) * amp * 0.8;
    }
    for (let y = 0; y < water; y++) {
      const wy = y + py0; // above the wall's own top edge it goes on, mirrored, in the dark
      const py = clamp(wy, 0, PH - 1);
      // The lids part from the middle: the corners follow.
      const up = (py / k - info.top) / info.left.length;
      const part = parted(up, lids);
      const x0 = line[py];
      const l = x0 - wideL[py] * part;
      const r = x0 + wideR[py] * part;
      const gape = part > 0.01;
      for (let x = 0; x < BW; x++) {
        const i = y * BW + x;
        const at = x + px0;
        if (gape && at > l && at < r) {
          px[i] = black;
          continue;
        }
        const seen = lit[i] <= bright;
        // Where on the plate this piece of fold lies, before the lids pushed it aside.
        let sx = at;
        if (gape) {
          const left = at <= l;
          const d = left ? l - at : at - r;
          if (d < reach) {
            const from = seen ? (left ? x0 - wideL[py] : x0 + wideR[py]) : x0;
            const edge = left ? l : r;
            const give = 1 - d / reach;
            sx = at + (from - edge) * give * give * (3 - 2 * give);
          }
        }
        const p = phase[i];
        let u = Math.round(sx + sway[p]);
        let v = Math.round(wy + heave[p]);
        u = mirror(u, PW);
        v = v < 0 ? -v - 1 : v >= PH ? PH - 1 : v;
        const c = (seen ? open : shut)[v * PW + u] || shut[v * PW + u];
        px[i] = c ? wall[shade[i]][c] : black;
      }
    }
    // Light in the shut line, before there is an eye.
    const seam =
      s.seam * (1 - smooth(0.02, 0.3, s.open)) * (still ? 1 : 0.8 + 0.2 * Math.sin(t * 8));
    if (seam > 0.02)
      for (let y = Math.max(0, Math.round(info.top * k) - py0); y < water; y++) {
        const up = ((y + py0) / k - info.top) / info.left.length;
        const v = seam * Math.sin(clamp(up, 0, 1) * Math.PI);
        const x = Math.round(line[clamp(y + py0, 0, PH - 1)] - px0);
        for (let d = -3; d <= 3; d++) {
          const q = v * (1 - Math.abs(d) / 4);
          if (q > bayer(x + d, y) * 0.8 && x + d >= 0 && x + d < BW) {
            const i = y * BW + x + d;
            px[i] = toward(px[i], AMBER[0], AMBER[1], AMBER[2], d ? 0.28 : 0.85);
          }
        }
      }
    if (lids > 0.02) paintIris(s, t, lids);
  }

  function paintIris(s, t, lids) {
    const f = set.iris;
    const home = info[L.set].iris;
    if (s.fire <= 0.01) return;
    const cx = (home.x + f.w / 2 + s.lookX * 17 * k) | 0;
    const cy = (home.y + f.h / 2 + s.lookY * 22 * k) | 0;
    const rx = f.w / 2;
    const ry = f.h / 2;
    const half0 = IRIS_PUPIL.half * k;
    const tall0 = IRIS_PUPIL.tall * k;
    const half = half0 * (2.1 - 1.32 * s.narrow + (still ? 0 : 0.05 * Math.sin(t * 2.6)));
    const tallNow = tall0 * (1.02 + 0.1 * s.narrow);
    const spark = Math.round(1.6 * k);
    for (let dy = -Math.floor(ry); dy < ry; dy++) {
      const y = cy + dy - py0;
      if (y < 0 || y >= water) continue;
      const py = y + py0;
      const up = (py / k - info.top) / info.left.length;
      if (up <= 0 || up >= 1) continue;
      const part = parted(up, lids);
      const l = line[py] - wideL[py] * part;
      const r = line[py] + wideR[py] * part;
      const outer = rx * Math.sqrt(Math.max(0, 1 - (dy / ry) ** 2));
      const slit0 = half0 * Math.max(0, 1 - (dy / tall0) ** 2);
      const slit = half * Math.max(0, 1 - (dy / tallNow) ** 2);
      for (let dx = -Math.floor(outer); dx <= outer; dx++) {
        const at = cx + dx;
        if (at <= l + 1 || at >= r - 1) continue;
        const x = at - px0;
        if (x < 0 || x >= BW) continue;
        const a = Math.abs(dx);
        const i = y * BW + x;
        if (a < slit) {
          if (s.narrow > 0.5 && a <= spark - Math.abs(dy) && Math.abs(dy) <= spark)
            px[i] = rings[a + Math.abs(dy) < 1 ? 3 : 1];
          continue;
        }
        // The fire keeps its place between the pupil's rim and its own; it only burns there.
        const v = (a - slit) / Math.max(1, outer - slit);
        const sa = slit0 + 1 + v * (outer - slit0 - 1);
        const lick = still ? 0 : Math.sin(t * 4.3 + dy * 0.21 + sa * 0.33) * 1.3 * k;
        const u = clamp(Math.round(rx + Math.sign(dx || 1) * sa), 0, f.w - 1);
        const w = clamp(Math.round(ry + dy + lick), 0, f.h - 1);
        const c = f.px[w * f.w + u];
        // It catches from the pupil outward.
        if (!c || v > s.fire * 1.5 - 0.2 + bayer(x, y) * 0.3) continue;
        px[i] = iris[c];
      }
    }
  }

  function paintSmall(s, t) {
    if (s.many <= 0) return;
    for (const e of chosen) {
      let o = smooth(0, 0.1, s.many * 1.1 - e.at);
      if (o <= 0) continue;
      // They look about, each in its own time, until they all look at us.
      let lx = 0;
      let ly = 0;
      if (!still) {
        const turn = Math.floor(t * e.pace + e.beat);
        lx = noise.n1(turn * 7.3 + e.beat) * 2 - 1;
        ly = noise.n1(turn * 5.1 + e.beat + 90) * 2 - 1;
        const free = 1 - s.stare;
        lx *= free * 0.5;
        ly *= free * 0.4;
        const lid = (t + e.beat) % e.blink;
        if (lid < 0.16) o *= Math.abs(lid - 0.08) / 0.08;
      }
      const { r } = e;
      const w = r * 2.5;
      const h = r * 1.22 * o;
      const span = Math.ceil(w) + 1;
      const x0 = Math.round(e.x);
      const y0 = Math.round(e.y);
      const tiny = r < 2.2;
      for (let dy = -span; dy <= span; dy++) {
        const y = y0 + dy;
        if (y < 0 || y >= water) continue;
        for (let dx = -span; dx <= span; dx++) {
          const x = x0 + dx;
          if (x < 0 || x >= BW) continue;
          const u = dx * e.cos + dy * e.sin;
          const v = -dx * e.sin + dy * e.cos;
          const q = 1 - Math.abs(u / w) ** 1.6;
          if (q <= 0 || Math.abs(v) > Math.max(h * q, 0.5)) continue;
          const i = y * BW + x;
          const d = Math.hypot(dx - lx * r, dy - ly * r) / r;
          if (d > 1 || d < 0.5) px[i] = black;
          else px[i] = rings[tiny ? (dx + dy < 0 ? 2 : 1) : d > 0.86 ? 0 : d > 0.7 ? 1 : dy < 0 ? 3 : 2]; // prettier-ignore
        }
      }
    }
  }

  /** The water: the wall upside down, darker the nearer it comes, broken into slow rows. */
  function paintWater(s, t) {
    for (let y = water; y < BH; y++) {
      const d = y - water;
      const row = ripples[d];
      const shift = still ? 0 : Math.round(Math.sin(t * row.pace + row.beat + d * 0.5) * row.far);
      const from = clamp(water - 1 - Math.round(d * 1.04), 0, water - 1) * BW;
      const dark = 0.62 + 0.3 * smooth(0, (BH - water) * 0.8, d);
      for (let x = 0; x < BW; x++) {
        const c = px[from + clamp(x + shift, 0, BW - 1)];
        const q = Math.floor(dark * 12 + bayer(x, y)) / 12;
        px[y * BW + x] = toward(c, DEEP[0], DEEP[1], DEEP[2], Math.min(1, q));
      }
    }
    const edge = u32(62, 50, 84);
    for (let x = 0; x < BW; x++) if (bayer(x, 0) > 0.3) px[water * BW + x] = edge;
    // The eye's fire lies on the water in short broken strokes.
    const shine = s.fire * smooth(0.15, 0.6, s.open * waking.lids);
    if (shine > 0.02)
      for (const g of glitter) {
        const v = shine * (still ? 0.7 : 0.5 + 0.5 * Math.sin(t * 2.2 + g.beat));
        if (v < 0.35) continue;
        const y = water + g.y;
        if (y >= BH) continue;
        const x = Math.round(eye.x - 10 * k + g.x);
        for (let n = 0; n < g.w; n++) {
          if (x + n < 0 || x + n >= BW) continue;
          const i = y * BW + x + n;
          px[i] = toward(px[i], AMBER[0], AMBER[1], AMBER[2], v * (g.y < 10 ? 0.8 : 0.5));
        }
      }
  }

  function paintStair(s) {
    const f = set.stair;
    const x0 = L.stairX + MARGIN;
    const y0 = water - info[L.set].water;
    const end = y0 + f.h;
    for (let y = 0; y < BH; y++) {
      // Past the still's own edges the stones go on, into the dark.
      const sy = y < end ? Math.max(y - y0, y0 - y - 1) : f.h * 2 - 1 - (y - y0);
      const under = y < end ? smooth(y0 + 70, y0 - 6, y) * (L.tall ? 1 : 0) : (y - end) / 34;
      if (sy < 0) {
        px.fill(black, y * BW, (y + 1) * BW);
        continue;
      }
      for (let x = Math.max(0, x0); x < BW; x++) {
        const sx = Math.min(f.w - 1, x - x0);
        const c = f.px[sy * f.w + sx];
        if (!c) {
          if (y >= end && under > bayer(x, y)) px[y * BW + x] = black;
          continue;
        }
        px[y * BW + x] = under > bayer(x, y) ? black : stair[c];
      }
      if (y >= end) for (let x = 0; x < Math.max(0, x0); x++) if (under > bayer(x, y)) px[y * BW + x] = black; // prettier-ignore
    }
    // The lantern's own small light, on the wall behind it.
    if (s.lamp > 0.05) {
      const lx = Math.round(x0 + LAMP_X * k - info[L.set].stair.x);
      const ly = Math.round(y0 + LAMP_Y * k);
      const reach = 26 * k;
      for (let dy = -Math.ceil(reach); dy <= reach; dy++)
        for (let dx = -Math.ceil(reach); dx <= reach; dx++) {
          const x = lx + dx;
          const y = ly + dy;
          if (x < 0 || x >= BW || y < 0 || y >= BH) continue;
          const v = (1 - Math.hypot(dx, dy) / reach) * s.lamp;
          if (v * 0.9 > bayer(x, y)) {
            const i = y * BW + x;
            px[i] = toward(px[i], AMBER[0], AMBER[1], AMBER[2], 0.12);
          }
        }
    }
  }

  return {
    layout: L,
    count: chosen.length,
    render(ctx, timeMs) {
      const s = state();
      const t = still ? 2 : timeMs / 1000;
      tables(s, t);
      paintWall(s, t);
      paintSmall(s, t);
      paintWater(s, t);
      paintStair(s);
      bctx.putImageData(image, 0, 0);
      let sx = 0;
      let sy = 0;
      if (!still && s.quake > 0.02) {
        const [a, b] = shakes[Math.floor(timeMs / 42) % shakes.length];
        sx = Math.round(a * s.quake * 3);
        sy = Math.round(b * s.quake * 4);
      }
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(canvas, sx - MARGIN, sy - MARGIN);
    },
    setReducedMotion(value) {
      still = !!value;
    },
    destroy() {
      canvas.width = 0;
      canvas.height = 0;
    },
  };
}
