// hallOfMirrors.js — the living pictures before the Lieutenant's battle and after his fall: a
// ring of tall mirrors on black water, under the hollow sun, and him in every one of them.
//
// Six paintings of one hall, aligned to the pixel and traced to pixel plates with one palette
// (tools/art/moments/mirrors.py), so any pixel can change picture without a seam: a reflection
// turns, a mirror is gone, daylight runs over the water. The game makes what lies between: the
// glass ripples, cracks and falls in pieces cut from the plate, the water moves, the pieces
// splash. What it shows is a plain state object (mirrorBeats.js). Seeded, never Math.random; no
// Phaser, no DOM beyond the canvas of makeCanvas.

import { bayer, clamp, makeCanvas, makeNoise, mulberry32, smooth } from './plateKit.js';
import { fillTable, rgbOf, toward, u32 } from './pixelColor.js';
import { BREAK_MS, CRACKING } from './mirrorBeats.js';
import { createFallingSword } from './fallingSword.js';

const FULL = 684; // every measure below is in plate px of the larger plates
const MIDDLE = 342;
const SUN = { x: 342, y: 45, r: 22 };
// The glass of each mirror, in the order they break: far ones first, the great one last.
const GLASS = [
  { x0: 14, x1: 86, y0: 26, y1: 456, band: [0, 108], parts: 30, turn: 'outer' },
  { x0: 598, x1: 670, y0: 26, y1: 456, band: [576, 684], parts: 30, turn: 'outer' },
  { x0: 123, x1: 178, y0: 120, y1: 427, band: [108, 196], parts: 22, turn: 'middle' },
  { x0: 506, x1: 561, y0: 120, y1: 427, band: [488, 576], parts: 22, turn: 'middle' },
  { x0: 206, x1: 249, y0: 192, y1: 405, band: [196, 258], parts: 16, turn: 'inner' },
  { x0: 435, x1: 478, y0: 192, y1: 405, band: [426, 488], parts: 16, turn: 'inner' },
  { x0: 278, x1: 405, y0: 97, y1: 404, band: [258, 426], parts: 54, turn: 'big' },
];
const GREAT = 6;
const HIM = 8; // the region he stands or kneels in; 1 to 7 are the mirrors', 0 is the rest
// His outline as he kneels, sword and cloak and all; the water's edge is at KNEES.
// prettier-ignore
const KNEELS = [[338, 397], [347, 399], [352, 405], [355, 407], [360, 409], [367, 416], [370, 421], [371, 428], [371, 432], [373, 436], [372, 438], [374, 444], [376, 451], [378, 458], [383, 467], [391, 469], [397, 470], [409, 473], [414, 474], [428, 477], [438, 481], [424, 481], [406, 482], [415, 485], [401, 486], [384, 484], [365, 483], [365, 488], [353, 488], [353, 483], [341, 482], [339, 486], [327, 486], [326, 483], [322, 483], [322, 487], [319, 487], [319, 483], [302, 482], [284, 485], [277, 485], [280, 482], [261, 483], [247, 482], [256, 478], [267, 475], [279, 471], [286, 468], [292, 468], [297, 463], [302, 461], [305, 458], [309, 450], [311, 443], [315, 434], [316, 430], [309, 434], [306, 433], [307, 425], [310, 422], [313, 416], [317, 411], [318, 407], [319, 406], [319, 400], [318, 399], [318, 397], [322, 397], [322, 406], [324, 407], [330, 405], [331, 403], [334, 399]];
const KNEES = 485;
// Where his sword stands in the water: before a morning, or before the door.
const SWORD = { x: 321, day: 486, door: 488.5 };
// Standing, what of him is before the glass: his head, then his shoulders.
const STANDS = [{ y: 360, half: 10 }, { y: 379, half: 22 }]; // prettier-ignore
const STARK = { day: [255, 246, 224], door: [246, 190, 104] };
const INK = [22, 13, 26];
const GOLD = [255, 214, 140];
const AMBER = [246, 160, 62];

/** The two layouts: which plates, and what the camera sees at either end of its tilt. */
export function hallLayout(W, H, sizes) {
  const set = H <= 340 && W > H ? 'wide' : 'tall';
  const size = sizes[set];
  const k = size / FULL;
  const free = Math.max(0, size - H);
  return {
    set,
    size,
    scale: k,
    camX: Math.round(MIDDLE * k - W / 2),
    // Down from the sun until he and the water at his feet are in the picture.
    camTop: 0,
    camHim: Math.min(free, Math.round(clamp(560 * k - H, 20 * k, 92 * k))),
  };
}

const inside = (outline, x, y) => {
  let odd = false;
  for (let i = 0, j = outline.length - 1; i < outline.length; j = i++) {
    const [ax, ay] = outline[i];
    const [bx, by] = outline[j];
    if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) odd = !odd;
  }
  return odd;
};

const mirrored = (v, n) => (v < 0 ? -v - 1 : v >= n ? n * 2 - 1 - v : v);

/** A mirror's glass cut into pieces: which piece every pixel is, and each piece's own fall. */
function cutGlass(g, k, rng) {
  const x0 = Math.round(g.x0 * k);
  const y0 = Math.round(g.y0 * k);
  const w = Math.round(g.x1 * k) - x0;
  const h = Math.round(g.y1 * k) - y0;
  const r = w / 2;
  const hit = { x: w * (0.3 + rng() * 0.4), y: h * (0.3 + rng() * 0.25) };
  // Small pieces near where it was struck, long ones far off.
  const seeds = Array.from({ length: g.parts }, (_, i) => {
    const a = rng() * Math.PI * 2;
    const d = rng();
    if (i % 5 < 2) return { x: rng() * w, y: ((i + rng() * 2) / g.parts) * h };
    return {
      x: clamp(hit.x + Math.cos(a) * d * w * 0.8, 0, w),
      y: clamp(hit.y + Math.sin(a) * d * h * 0.45, 0, h),
    };
  });
  const rough = makeNoise(Math.floor(rng() * 1e6));
  const cell = new Uint8Array(w * h); // 0 is no glass, i + 1 a piece
  const far = Math.hypot(w, h);
  for (let y = 0; y < h; y++) {
    const cut = y < r ? r - Math.sqrt(r * r - (r - y) ** 2) : 0;
    for (let x = 0; x < w; x++) {
      if (x < cut || x > w - 1 - cut) continue;
      let best = 1e9;
      let at = 0;
      const u = x + (rough.n2(x / 11, y / 11) - 0.5) * 7;
      const v = y + x * 0.22 + (rough.n2(x / 9 + 40, y / 13) - 0.5) * 9;
      for (let i = 0; i < seeds.length; i++) {
        const d = (u - seeds[i].x) ** 2 + ((v - seeds[i].y - seeds[i].x * 0.22) * 0.66) ** 2;
        if (d < best) {
          best = d;
          at = i;
        }
      }
      cell[y * w + x] = at + 1;
    }
  }
  const pieces = seeds.map((s) => ({
    ...s,
    l: w,
    r: 0,
    t: h,
    b: 0,
    slipX: Math.round((rng() * 2 - 1) * 2 * Math.max(0.7, k)),
    slipY: Math.round((rng() * 2 - 1) * 2),
    wait: (Math.hypot(s.x - hit.x, s.y - hit.y) / far) * 0.16 + rng() * 0.07, // s
    vx: ((s.x - hit.x) / w) * 60 * k + (rng() - 0.5) * 26 * k, // px/s
    vy: -rng() * 46 * k,
    spin: (rng() - 0.5) * 5,
    flip: 1.5 + rng() * 6,
    glint: rng() * 6.3,
    lands: y0 + h + Math.round((2 + rng() * 15) * k),
  }));
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const c = cell[y * w + x];
      if (!c) continue;
      const p = pieces[c - 1];
      p.l = Math.min(p.l, x);
      p.r = Math.max(p.r, x);
      p.t = Math.min(p.t, y);
      p.b = Math.max(p.b, y);
    }
  return { x0, y0, w, h, hit, far, cell, pieces: pieces.filter((p) => p.r >= p.l) };
}

/**
 * @param {object} o
 * @param {number} o.width   plate px
 * @param {number} o.height
 * @param {object} o.plates  { info: MIRROR_PLATES, tall|wide: { whole, half, turned, broken,
 *   day|door, sword } }, each { w, h, px } with 0 clear and i + 1 a color of the palette
 * @param {() => object} o.state  mirrorBeats state
 * @param {'day'|'door'} [o.beyond]  what is behind the great mirror
 */
export function createHallOfMirrors({
  width: W,
  height: H,
  plates,
  state,
  beyond = 'day',
  seed = 23,
  reducedMotion = false,
}) {
  const L = hallLayout(W, H, plates.info.sizes);
  const N = L.size;
  const k = L.scale;
  const canvas = makeCanvas(W, H);
  const bctx = canvas.getContext('2d');
  const image = bctx.createImageData(W, H);
  const px = new Uint32Array(image.data.buffer);
  const noise = makeNoise(seed);
  const rng = mulberry32(seed * 977 + 5);
  let still = reducedMotion;

  // ── The pictures, each made whole: what a plate leaves clear is as before it ──
  const over = (base, plate) => {
    if (!plate) return base;
    const out = base.slice();
    for (let i = 0; i < out.length; i++) if (plate.px[i]) out[i] = plate.px[i];
    return out;
  };
  const set = plates[L.set];
  const whole = set.whole.px;
  const half = over(whole, set.half);
  const turned = over(whole, set.turned);
  const broken = over(whole, set.broken);
  const after = over(broken, set[beyond]);
  const poses = [whole, half, turned];

  // ── Maps built once, in plate px ─────────────────────────────────────────
  const region = new Uint8Array(N * N);
  const floor = new Uint8Array(N * N); // in front of a mirror, where its pieces come to lie
  const wet = new Uint8Array(N * N); // how far the water moves here: 0 is no water
  const when = new Uint8Array(N * N); // when the light from beyond gets here
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      const i = y * N + x;
      const sx = (x + 0.5) / k;
      const sy = (y + 0.5) / k;
      const n = GLASS.findIndex((g) => sx >= g.band[0] && sx < g.band[1]);
      const g = GLASS[n];
      const his =
        sy < 430
          ? sx > 258 && sx < 426 && sy > 338
          : sy < 604 && Math.abs(sx - MIDDLE) < 102 - Math.max(0, sy - 496) * 0.42;
      region[i] = his ? HIM : n === GREAT && sy >= 338 ? 0 : n + 1;
      floor[i] = sy > g.y1 + 12 ? 1 : 0;
      wet[i] = clamp(1 + (sy - g.y1 - (n === GREAT ? 14 : 18)) / 26, 0, 8);
      const d = Math.hypot((sx - MIDDLE) / 330, (sy - 330) / 420);
      when[i] = clamp((d * 0.8 + (noise.fbm2(x / 26, y / 9, 2) - 0.5) * 0.24) * 215, 1, 236);
    }
  const glass = GLASS.map((g) => cutGlass(g, k, rng));
  const inGlass = new Uint8Array(N * N); // the mirror's number where there is glass
  glass.forEach((g, n) => {
    for (let y = 0; y < g.h; y++)
      for (let x = 0; x < g.w; x++)
        if (g.cell[y * g.w + x]) inGlass[(y + g.y0) * N + x + g.x0] = n + 1;
  });
  // The great mirror's edges hold still while its middle ripples.
  const calm = new Float32Array(N * N);
  for (let i = 0; i < calm.length; i++) {
    if (inGlass[i] !== GREAT + 1) continue;
    let d = 0;
    while (d < 9 && inGlass[i - d - 1] && inGlass[i + d + 1] && inGlass[i - (d + 1) * N]) d++;
    calm[i] = d / 9;
  }
  const drift = Array.from({ length: N }, (_, y) => (noise.n1(y / 5 + 7) - 0.5) * 5);
  const shakes = Array.from({ length: 30 }, () => [rng() * 2 - 1, rng() * 2 - 1]);
  const motes = Array.from({ length: 26 }, () => ({
    x: MIDDLE + (rng() + rng() - 1) * 190,
    y: 250 + rng() * 250,
    pace: 4 + rng() * 9,
    beat: rng() * 9,
    sway: 3 + rng() * 6,
  }));
  const glitter = Array.from({ length: 54 }, () => ({
    x: MIDDLE + (rng() + rng() + rng() - 1.5) * 110,
    y: 420 + rng() * 250,
    w: 2 + Math.floor(rng() * 9),
    beat: rng() * 9,
  }));
  // Which plate column each screen column shows (past the painting's sides the hall goes on,
  // as in a mirror), and how dark it is there.
  const SHADES = 8;
  const column = new Int16Array(W);
  const sides = new Float32Array(W);
  for (let x = 0; x < W; x++) {
    const at = x + L.camX;
    column[x] = clamp(mirrored(at, N), 0, N - 1);
    sides[x] = at < 0 ? -at / (110 * k * 1.5) : at >= N ? (at - N) / (110 * k * 1.5) : 0;
  }

  // ── Color tables ─────────────────────────────────────────────────────────
  const palette = plates.info.palette.map(rgbOf);
  // Stone and cloth are ink in the blow; sky, water and glass, all bluer than red, are light.
  const inked = [0, ...palette.map(([r, , b]) => (b - r < 21 ? 1 : 0))];
  const warm = palette.map(([r, , b]) => smooth(30, 110, r - b));
  const plain = Array.from({ length: SHADES }, (_, d) =>
    fillTable(new Uint32Array(palette.length + 1), palette, ([r, g, b]) => {
      const v = 1 - (d / (SHADES - 1)) * 0.9;
      return [r * v, g * v, b * v + 3];
    }),
  );
  const glow = new Uint32Array(palette.length + 1);
  const sheen = fillTable(new Uint32Array(palette.length + 1), palette, ([r, g, b]) => [
    r + (232 - r) * 0.2,
    g + (226 - g) * 0.2,
    b + (255 - b) * 0.2,
  ]);
  const bright = fillTable(new Uint32Array(palette.length + 1), palette, ([r, g, b]) => [
    r + (250 - r) * 0.55,
    g + (246 - g) * 0.55,
    b + (255 - b) * 0.55,
  ]);
  // Where he kneels, and his reflection under him.
  const kneels = new Uint8Array(N * N);
  for (let y = Math.floor(390 * k); y < 580 * k; y++)
    for (let x = Math.floor(240 * k); x < 446 * k; x++) {
      const sx = (x + 0.5) / k;
      let sy = (y + 0.5) / k;
      if (sy > KNEES) sy = KNEES * 2 - sy;
      kneels[y * N + x] = inside(KNEELS, sx, sy) ? 1 : 0;
    }
  const stands = new Uint8Array(N * N);
  for (const { y: top, half } of STANDS)
    for (let y = Math.floor(top * k); y < 404 * k; y++)
      stands.fill(
        1,
        y * N + Math.floor((MIDDLE - half) * k),
        y * N + Math.ceil((MIDDLE + half) * k),
      );
  // His cloak on the water: rings pass round it.
  const cloth = new Uint8Array(N * N);
  if (set[beyond])
    for (let y = Math.floor(446 * k); y < 490 * k; y++)
      for (let x = Math.floor(224 * k); x < 460 * k; x++) {
        const [r, g, b] = palette[after[y * N + x] - 1];
        if (r > g * 1.75 && b < r * 0.85) cloth[y * N + x] = 1;
      }
  const sword =
    set.sword &&
    createFallingSword({
      sprite: set.sword,
      axis: plates.info.sword[L.set].axis,
      palette: plates.info.palette,
      scale: k,
      light: beyond === 'day' ? [255, 240, 196] : [226, 206, 250],
      rng: mulberry32(seed * 31 + 11),
    });
  const black = u32(...INK);
  const pale = u32(...STARK[beyond]);
  const edge = u32(232, 226, 255);
  const soft = u32(168, 156, 214);

  // ── Drawing ──────────────────────────────────────────────────────────────
  const breaking = (s, n) => s[`break${n + 1}`];

  /** Where the water begins at his feet: standing, kneeling in his cloak, or only the cloak. */
  const feet = (s) => (s.gone > 0.5 ? 500 : s.kneel > 0.5 ? KNEES : 478) * k;

  /** The picture each region shows now, over its mirror and over the floor before it. */
  function pictures(s) {
    const up = [whole];
    const down = [whole];
    GLASS.forEach((g, n) => {
      const pose = n === GREAT ? poses[clamp(Math.round(s.big), 0, 2)] : s[g.turn] > 0.5 ? turned : whole; // prettier-ignore
      const p = breaking(s, n);
      const then = n === GREAT ? after : broken;
      up.push(p >= CRACKING ? then : pose);
      down.push(p >= CRACKING + 0.27 ? then : pose);
    });
    // (Gone, he is gone at once; the last of the water he was mirrored in waits for the light.)
    const him = s.gone > 0.5 ? after : s.kneel > 0.5 ? broken : poses[clamp(Math.round(s.man), 0, 2)]; // prettier-ignore
    up.push(him);
    down.push(him);
    return { up, down };
  }

  function paintHall(s, t, camX, camY) {
    const { up, down } = pictures(s);
    const lit = s.beyond * 255;
    const stark = s.stark > 0.5;
    const stir = still ? 0 : s.stir;
    const dry = feet(s);
    const front = s.kneel > 0.5 ? kneels : stands;
    const pulse = still ? 0.5 : 0.5 + 0.5 * Math.sin(t * 2.1);
    fillTable(glow, palette, ([r, g, b], i) => {
      const v = warm[i] * (0.04 + 0.12 * pulse) * s.beyond;
      return [r + (255 - r) * v, g + (230 - g) * v * 0.7, b + (150 - b) * v * 0.3];
    });
    // A band of light slides over the glass now and then.
    const slide = still ? -1 : ((t % 6.5) / 1.5) * 900 * k - 200 * k;
    for (let y = 0; y < H; y++) {
      const py = clamp(y + camY, 0, N - 1);
      const swing = still ? 0 : Math.sin(t * 1.25 + py * 0.42 + drift[py]);
      const wave = stir ? Math.sin(py * (0.2 / k) - t * 15) * stir * 2.6 * Math.max(0.7, k) : 0;
      for (let x = 0; x < W; x++) {
        const cx = column[clamp(x + camX, 0, W - 1)];
        let i = py * N + cx;
        const w = wet[i];
        if (w && swing && (region[i] !== HIM || py >= dry)) {
          const j = i + Math.round(swing * w * 0.3);
          if (wet[j] && (region[j] !== HIM || py >= dry)) i = j;
        }
        const r = region[i];
        const g = inGlass[i];
        let from = r === 0 || when[i] < lit ? (when[i] < lit ? after : whole) : (floor[i] ? down : up)[r]; // prettier-ignore
        let c;
        let table = plain[0];
        if (g && from !== broken && from !== after) {
          const pane = glass[g - 1];
          let j = i;
          if (g - 1 === GREAT && wave && r !== HIM) {
            j = i + Math.round(wave * calm[i] * (0.6 + 0.4 * Math.sin(cx * 0.13 + t * 6)));
            if (inGlass[j] !== g) j = i;
          }
          const p = breaking(s, g - 1);
          if (p > 0 && r !== HIM) {
            // Cracked: each piece a little out of place, as far as the cracks have run.
            const gx = cx - pane.x0;
            const gy = py - pane.y0;
            const cell = pane.cell[gy * pane.w + gx];
            const run = (p / CRACKING) ** 0.7 * pane.far * 1.05;
            if (cell && Math.hypot(gx - pane.hit.x, gy - pane.hit.y) < run) {
              const right = gx + 1 < pane.w ? pane.cell[gy * pane.w + gx + 1] : cell;
              const under = gy + 1 < pane.h ? pane.cell[(gy + 1) * pane.w + gx] : cell;
              if ((right && right !== cell) || (under && under !== cell)) {
                px[y * W + x] = (cx + py) % 5 ? edge : soft;
                continue;
              }
              const piece = pane.pieces[cell - 1];
              if (piece) {
                const q = i + piece.slipX + piece.slipY * N;
                if (inGlass[q] === g) j = q;
              }
            }
          }
          c = from[j];
          const band = cx + (py - camY) * 0.55 - slide;
          if (band > 0 && !front[i] && (band < 26 * k || (band > 34 * k && band < 40 * k)))
            table = sheen;
        } else c = from[i];
        if (stark) {
          // Stone and he are ink; the great glass, the sky and the water are light.
          const light =
            r === HIM
              ? Math.abs(cx / k - MIDDLE) < 64 || w > 5
              : g === GREAT + 1 || (w && warm[c - 1] > 0.1);
          px[y * W + x] = kneels[i] || (inked[c] && !light) ? black : pale;
          continue;
        }
        if (from === after && s.beyond > 0.02) table = glow;
        const dark = sides[clamp(x + camX, 0, W - 1)];
        if (dark) table = plain[clamp(Math.floor(dark * 6 + bayer(x, y)), 0, SHADES - 1)];
        px[y * W + x] = table[c];
      }
    }
  }

  /** A mirror that has given way: its pieces turn as they drop, and splash where they land. */
  function paintPieces(s, n, camX, camY) {
    const p = breaking(s, n);
    if (still || p <= CRACKING || p >= 1) return;
    const pane = glass[n];
    const g = GLASS[n];
    const from = n === GREAT ? poses[clamp(Math.round(s.big), 0, 2)] : s[g.turn] > 0.5 ? turned : whole; // prettier-ignore
    const time = ((p - CRACKING) * BREAK_MS) / 1000;
    const stark = s.stark > 0.5;
    const shift = -L.camX - camX;
    const drop = 1150 * k;
    for (const q of pane.pieces) {
      const t = time - q.wait;
      const cx = pane.x0 + q.x + (t > 0 ? q.vx * t : 0) + shift;
      const cy = pane.y0 + q.y + (t > 0 ? q.vy * t + (drop * t * t) / 2 : 0);
      if (cy - (q.y - q.t) > q.lands) {
        paintSplash(q, cx, (cy - (q.y - q.t) - q.lands) / (drop * 0.42), camY);
        continue;
      }
      const a = t > 0 ? q.spin * t : 0;
      const cos = Math.cos(a);
      const sin = Math.sin(a);
      const turn = t > 0 ? Math.cos(q.flip * t) : 1;
      const thin = Math.max(0.16, Math.abs(turn));
      const lit = t > 0 && Math.sin(q.glint + t * 13) > 0.72;
      const reach = Math.ceil(Math.max(q.x - q.l, q.r - q.x, q.y - q.t, q.b - q.y)) + 1;
      const bottom = Math.min(q.lands, cy + reach);
      for (let y = Math.floor(cy - reach); y <= bottom; y++) {
        const oy = y - camY;
        if (oy < 0 || oy >= H) continue;
        for (let x = Math.floor(cx - reach); x <= cx + reach; x++) {
          if (x < 0 || x >= W) continue;
          const dx = (x - cx) / thin;
          const dy = y - cy;
          const gx = Math.round(q.x + dx * cos + dy * sin);
          const gy = Math.round(q.y - dx * sin + dy * cos);
          if (gx < 0 || gy < 0 || gx >= pane.w || gy >= pane.h) continue;
          if (pane.pieces[pane.cell[gy * pane.w + gx] - 1] !== q) continue;
          const under = y * N + clamp(x - shift, 0, N - 1);
          if (n === GREAT && s.gone < 0.5 && kneels[under]) continue;
          const right = gx + 1 < pane.w ? pane.cell[gy * pane.w + gx + 1] : 0;
          const rim = pane.pieces[right - 1] !== q;
          const c = from[(gy + pane.y0) * N + gx + pane.x0];
          px[oy * W + x] = stark ? (rim ? black : pale) : rim ? edge : (lit ? bright : plain[0])[c];
        }
      }
    }
  }

  function paintSplash(q, cx, age, camY) {
    if (age > 1) return;
    const y = Math.round(q.lands) - camY;
    const wide = Math.round((2 + 13 * Math.sqrt(age)) * Math.max(0.7, k));
    // A ring on flat water, seen from the side: two strokes that part and wear away.
    const stroke = Math.max(1, Math.round(wide * 0.6 * (1 - age)));
    for (let d = wide - stroke; d <= wide; d++)
      for (const x of [Math.round(cx) - d, Math.round(cx) + d]) {
        if (x < 0 || x >= W || y < 0 || y >= H) continue;
        const i = y * W + x;
        px[i] = toward(px[i], 214, 206, 250, 0.75 - age * 0.45);
      }
    for (let n = 0; n < 3; n++) {
      const u = age * 1.7 - n * 0.1;
      if (u <= 0 || u >= 1) continue;
      const x = Math.round(cx + (n - 1) * (3 + 7 * u) + q.slipX);
      const up = y - Math.round(Math.sin(u * Math.PI) * (6 + n * 4) * k);
      if (x >= 0 && x < W && up >= 0 && up < H) px[up * W + x] = edge;
    }
  }

  /** The hollow sun's rim burns unevenly. */
  function paintSun(s, t, camX, camY) {
    if (s.stark > 0.5) return;
    const cx = SUN.x * k - L.camX - camX;
    const cy = SUN.y * k - camY;
    const r0 = SUN.r * k;
    const out = Math.ceil(r0 * 1.75);
    for (let dy = -out; dy <= out; dy++) {
      const y = Math.round(cy + dy);
      if (y < 0 || y >= H) continue;
      for (let dx = -out; dx <= out; dx++) {
        const x = Math.round(cx + dx);
        if (x < 0 || x >= W) continue;
        const d = Math.hypot(dx, dy);
        if (d < r0 + 1 || d > out) continue;
        const a = Math.atan2(dy, dx);
        const lick = noise.n1(a * 2.2 + 20 + (still ? 0 : t * 0.5)) * 0.6 + noise.n1(a * 5 - (still ? 0 : t * 0.9) + 60) * 0.4; // prettier-ignore
        const v = (1 - (d - r0) / (out - r0)) ** 1.6 * lick * 1.15;
        if (v > bayer(x, y) * 0.9 + 0.08) {
          const i = y * W + x;
          px[i] = toward(px[i], 196, 150, 238, 0.42);
        }
      }
    }
  }

  /** The new light, alive: sparks on the water, and dust in the air before a morning. */
  function paintLight(s, t, camX, camY) {
    if (s.beyond < 0.35 || s.stark > 0.5) return;
    const v = smooth(0.35, 1, s.beyond);
    const [r, g, b] = beyond === 'day' ? GOLD : AMBER;
    const shift = -L.camX - camX;
    for (const f of glitter) {
      const near = beyond === 'day' ? 1 : 0.16;
      const q = still ? 0.6 : 0.5 + 0.5 * Math.sin(t * 2.4 + f.beat);
      if (q * v < 0.55) continue;
      const y = Math.round(f.y * k) - camY;
      const x0 = Math.round((MIDDLE + (f.x - MIDDLE) * near) * k) + shift;
      const w = Math.max(1, Math.round(f.w * k * (beyond === 'day' ? 1 : 0.4)));
      if (y < 0 || y >= H) continue;
      const cloth = f.y > 455 && f.y < 505 && Math.abs(f.x - MIDDLE) < 100;
      if (cloth) continue;
      for (let x = Math.max(0, x0); x < Math.min(W, x0 + w); x++)
        px[y * W + x] = toward(px[y * W + x], r, g, b, 0.7);
    }
    if (still || beyond !== 'day') return;
    for (const m of motes) {
      const y = Math.round((m.y - ((t * m.pace + m.beat * 30) % 150) + 40) * k) - camY;
      const x = Math.round((m.x + Math.sin(t * 0.6 + m.beat) * m.sway) * k) + shift;
      const q = 0.5 + 0.5 * Math.sin(t * 1.3 + m.beat * 2);
      if (q * v < 0.45 || x < 0 || x >= W || y < 0 || y >= H) continue;
      px[y * W + x] = toward(px[y * W + x], r, g, b, 0.75);
    }
  }

  /** Nobody holds it anymore: it stands, falls, and is gone in the water. */
  function paintSword(s, t, camX, camY) {
    if (!sword || s.gone < 0.5 || s.stark > 0.5) return;
    const shift = -L.camX - camX;
    const plateAt = (x, y) => clamp(y + camY, 0, N - 1) * N + clamp(x - shift, 0, N - 1);
    sword.paint({
      px,
      W,
      H,
      x: SWORD.x * k + shift,
      y: SWORD[beyond] * k - camY,
      fall: s.fall,
      sunk: s.sunk,
      sway: (y) => {
        if (still) return 0;
        const row = clamp(y + camY, 0, N - 1);
        const w = wet[row * N + Math.round(SWORD.x * k)];
        return Math.round(Math.sin(t * 1.25 + row * 0.42 + drift[row]) * w * 0.3);
      },
      water: (x, y) => {
        const i = plateAt(x, y);
        return wet[i] > 0 && !cloth[i];
      },
    });
  }

  return {
    layout: L,
    render(ctx, timeMs) {
      const s = state();
      const t = still ? 2 : timeMs / 1000;
      let camX = 0;
      let camY = Math.round(L.camTop + (L.camHim - L.camTop) * s.tilt);
      if (!still && s.quake > 0.02) {
        const [a, b] = shakes[Math.floor(timeMs / 40) % shakes.length];
        camX = Math.round(a * s.quake * 4);
        camY += Math.round(b * s.quake * 5);
      }
      camY = clamp(camY, 0, Math.max(0, N - H));
      paintHall(s, t, camX, camY);
      paintSun(s, t, camX, camY);
      for (let n = 0; n < GLASS.length; n++) paintPieces(s, n, camX, camY);
      paintLight(s, t, camX, camY);
      paintSword(s, t, camX, camY);
      bctx.putImageData(image, 0, 0);
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(canvas, 0, 0);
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
