// runEndVista.js — the two plates behind the end-of-run card (pure Canvas2D, no Phaser),
// painters for actVista.js in the same technique and with the same contract.
//   threadHolds   dawn at last: a whole sun over the marches, smoke from the chimneys, the
//                 army's banner planted, and the gold thread running from it to the light
//   threadCut     the Hollow Sun, near and huge, over a field of planted blades; the thread
//                 hangs out of the dark, frayed, short of the end lying by the fallen banner
//
// The card's words lie over the top; a story line's panel covers the bottom (on a phone held
// sideways the whole lower half), so everything that matters stands in the band between.

import {
  PALETTE,
  pack,
  hash2,
  bayer,
  clamp,
  smooth,
  pick,
  circlePixels,
  curvePixels,
  bezier,
  fillSky,
  fillLayer,
  hollowSun,
  stars,
  profile,
} from './plateKit.js';

const INK = PALETTE.ink.map(pack);
const EMB = PALETTE.ember.map(pack);
const BLD = PALETTE.blood.map(pack);
const STL = PALETTE.steel.map(pack);
const UNL = PALETTE.unlight.map(pack);

export const RUN_END_VISTA_IDS = Object.freeze(['threadHolds', 'threadCut']);

/**
 * A blade planted point down, `h` px of it showing. A small one is a stroke with a guard; a
 * near one has a grip, a pommel and a lit edge to its steel.
 */
function plantedSword(R, x, y, h, lean, { lit, steel, hilt }) {
  const at = (j) => Math.round(x + (h - j) * lean);
  const near = h > 11;
  const g = Math.round(h * 0.26);
  for (let j = 0; j < h; j++) {
    const px = at(j);
    const yy = y - h + j;
    R.set(px, yy, j < g ? hilt : steel);
    if (near && j > g) R.set(px + 1, yy, lit);
  }
  const arm = h > 18 ? 3 : near ? 2 : 1;
  for (let i = -arm; i <= arm + (near ? 1 : 0); i++) {
    R.set(at(g) + i, y - h + g, i > 0 ? lit : hilt);
    if (h > 18) R.set(at(g) + i, y - h + g + 1, INK[0]);
  }
  R.set(at(0), y - h - 1, lit);
  if (h > 18) R.set(at(0) + 1, y - h - 1, hilt);
}

// ---------------------------------------------------------------------------
// THE THREAD HOLDS — dawn
// ---------------------------------------------------------------------------
const DAWN_SKY = [INK[1], STL[0], STL[1], STL[1], UNL[1], BLD[2], BLD[3], EMB[3], EMB[4], EMB[5]];
const DAWN_HILL = [INK[1], STL[0], STL[1], UNL[1], BLD[2], BLD[3], EMB[3], EMB[4]];
const DAWN_BLADE = { lit: EMB[4], steel: INK[5], hilt: INK[0] };
const DAWN_LAND = [INK[0], INK[1], STL[0], INK[2], EMB[0], EMB[1], EMB[2], EMB[3]];

export function paintThreadHolds(R, ctx) {
  const { W, H, wide, noise, rng } = ctx;
  const n = DAWN_SKY.length - 1;
  const hz = Math.round(H * (wide ? 0.5 : 0.52));
  const sun = { x: Math.round(W * 0.5), y: hz - (wide ? 7 : 12), r: wide ? 13 : 20 };
  const skyTop = wide ? 0.1 : 0.34;

  fillSky(R, DAWN_SKY, (x, y) => {
    const t = clamp((y / hz - skyTop) / (1 - skyTop), 0, 1.2);
    const dx = (x - sun.x) / (W * 0.5);
    const d = Math.hypot(x - sun.x, (y - sun.y) * 1.5);
    // Long rays, dithered into the dark above.
    const a = Math.atan2(y - sun.y, x - sun.x);
    const ray = noise.n1(a * 11 + 5) > 0.56 ? 0.9 * Math.exp(-d / (W * 0.34)) : 0;
    const glow = 3.2 * Math.exp(-d / (W * 0.15));
    const band = (noise.fbm2(x * 0.007, y * 0.07, 3) - 0.5) * 0.8;
    return clamp(0.5 + t ** 1.9 * (6.4 - dx * dx * 2.2) + ray + glow + band * (0.4 + t), 0, n);
  });
  stars(R, rng, Math.round((W * hz) / 1100), hz * 0.34, [INK[6], INK[8], STL[4]]);

  // Thin clouds over the horizon, their bellies alight.
  for (let y = Math.round(hz * 0.42); y < hz - 2; y++)
    for (let x = 0; x < W; x++) {
      const c = (yy) => noise.fbm2(x * 0.012 + 70, yy * 0.12, 4);
      if (c(y) < 0.6) continue;
      const t = y / hz;
      const near = Math.exp(-Math.abs(x - sun.x) / (W * 0.3));
      const under = c(y + 1.5) < 0.6;
      const L = under ? 5.4 + t * 2 + near * 2 : 3.2 + near * 1.6;
      R.set(x, y, pick(DAWN_SKY, clamp(L, 2, n), x, y));
    }

  // The sun, whole again: no black at its heart.
  for (let dy = -sun.r; dy <= sun.r; dy++)
    for (let dx = -sun.r; dx <= sun.r; dx++) {
      const d = Math.hypot(dx, dy);
      if (d > sun.r) continue;
      const hot = d < sun.r - 3 || (d < sun.r - 1 && bayer(sun.x + dx, sun.y + dy) > 0.5);
      R.set(sun.x + dx, sun.y + dy, hot ? EMB[6] : EMB[5]);
    }

  // Four ranges, each nearer and darker, mist lying between them.
  const light = (x) => Math.exp(-(((x - sun.x) / (W * 0.24)) ** 2));
  const range = (top, base, mist) => {
    for (let x = 0; x < W; x++) {
      const y0 = Math.round(top[x]);
      for (let y = Math.max(0, y0); y < H; y++) {
        const d = y - y0;
        const L = base + light(x) * 1.7 + (d === 0 ? 1.1 : 0) + mist * smooth(1, 13, d);
        R.set(x, y, pick(DAWN_HILL, clamp(L, 0, 7), x, y));
      }
    }
  };
  const k = wide ? 0.8 : 1.15;
  range(
    profile(W, (x) => hz - 2 - noise.ridge1(x * 0.016 + 2, 3) * 34 * k * (1 - light(x) * 0.8)),
    3.4,
    1.9,
  );
  range(
    profile(W, (x) => hz + 5 - noise.fbm1(x * 0.019 + 21, 3) * 22 * k * (1 - light(x) * 0.5)),
    2.3,
    1.7,
  );
  range(
    profile(W, (x) => hz + 13 * k - noise.fbm1(x * 0.024 + 44, 3) * 13 * k),
    1.3,
    1.2,
  );

  // The valley floor and the river that carries the sun down it.
  const floorY = Math.round(hz + 13 * k);
  const land = profile(W, (x) => floorY + (noise.fbm1(x * 0.03 + 7, 3) - 0.5) * 5);
  fillLayer(R, land, DAWN_LAND, { base: 5.2, rim: 1.2, haze: -3.4, hazeSpan: wide ? 34 : 86 });
  // Strips of field following the ground, and poplars along the lanes.
  for (let x = 0; x < W; x++)
    for (let d = 2; d < (wide ? 34 : 80); d++) {
      const y = Math.round(land[x]) + d;
      const row = Math.floor((d + noise.fbm1(x * 0.02 + 3, 2) * 9) / (2 + d * 0.09));
      const plot = Math.floor((x - sun.x) / (17 + d * 0.9)); // lanes fan from the sun
      if (hash2(plot, Math.floor(d / 11), 61) < 0.4 || row % 2) continue;
      if (light(x) * 0.7 + 0.55 - d / (wide ? 40 : 90) > bayer(x, y))
        R.set(x, y, d < 14 ? EMB[3] : d < 34 ? EMB[2] : EMB[1]);
    }
  for (let i = 0; i < Math.round(W / 17); i++) {
    const x = Math.floor(rng() * W);
    if (Math.abs(x - sun.x) < W * 0.07) continue;
    const h = 5 + Math.floor(rng() * (wide ? 6 : 9));
    const y = Math.round(land[x]) + 2 + Math.floor(rng() * 4);
    for (let j = 0; j < h; j++) {
      const w = j < 1 || j > h - 3 ? 0 : 1;
      for (let q = -w; q <= w; q++)
        R.set(x + q, y - j, q === (x < sun.x ? w : -w) && w ? EMB[2] : INK[0]);
    }
  }
  const glints = [];
  for (let y = floorY - 1; y < H; y++) {
    const t = (y - floorY + 1) / (H - floorY);
    const cx = sun.x + Math.sin(t * 5.4 + 0.3) * W * (0.03 + t * 0.12);
    const half = 1.2 + t * W * (wide ? 0.07 : 0.13);
    for (let x = Math.round(cx - half); x <= cx + half; x++) {
      const edge = x - (cx - half) < 1 || cx + half - x < 1;
      const near = 1 - Math.abs(x - cx) / (half + 1);
      const w = noise.fbm2(x * 0.09, y * 0.5, 2);
      const L = 5.1 + near * 2.4 - t * 3.2 + (w - 0.5) * 3;
      R.set(x, y, edge ? INK[1] : pick(DAWN_SKY, clamp(L, 2, 9), x, y));
      if (!edge && w > 0.62 && hash2(x, y, 9) > 0.8) glints.push({ x, y });
    }
  }

  // A village that will see the morning: roofs rimmed with light, windows, smoke.
  const smokes = [];
  const house = (hx, s) => {
    const by = Math.round(land[clamp(hx, 0, W - 1)]) + Math.round(5 + s * 2);
    const w = 3 + s;
    for (let j = 0; j < 2 + s; j++)
      for (let i = -w; i <= w; i++) R.set(hx + i, by - j, i < 0 ? INK[2] : INK[1]);
    for (let j = 0; j <= w; j++)
      for (let i = -(w + 1 - j); i <= w + 1 - j; i++) {
        const lit = hx < sun.x ? i === w + 1 - j : i === -(w + 1 - j);
        R.set(hx + i, by - 2 - s - j, lit ? EMB[4] : INK[0]);
      }
    R.set(hx + (hx < sun.x ? 1 : -1), by - 1, EMB[5]);
    if (s > 0) {
      R.rect(hx - 2, by - 5 - s - w + 2, 1, 4, INK[0]);
      smokes.push({ x: hx - 2, y: by - 4 - s - w });
    }
  };
  for (const [u, s] of wide
    ? [
        [0.24, 0],
        [0.2, 1],
        [0.28, 1],
        [0.77, 0],
        [0.8, 1],
        [0.85, 0],
      ]
    : [
        [0.72, 0],
        [0.79, 1],
        [0.88, 1],
        [0.95, 0],
        [0.17, 0],
      ])
    house(Math.round(W * u), s);

  // The army's rise, its banner planted among blades nobody needs this morning.
  const bx = Math.round(W * (wide ? 0.072 : 0.17));
  const riseY = Math.round(H * (wide ? 0.68 : 0.71));
  const rise = profile(
    W,
    (x) =>
      riseY +
      (wide ? 26 : 34) * (1 - Math.exp(-(((x - bx) / (W * (wide ? 0.12 : 0.34))) ** 2))) +
      (noise.fbm1(x * 0.05 + 90, 3) - 0.5) * 5 -
      (wide ? 14 * Math.exp(-(((x - W * 0.96) / (W * 0.08)) ** 2)) : 0),
  );
  fillLayer(R, rise, DAWN_LAND, { base: 0.5, rim: 5.4, rimDepth: 1, light: wide ? 0 : 1 });
  const ground = (x) => Math.round(rise[clamp(Math.round(x), 0, W - 1)]) + 1;
  for (let x = 0; x < W; x++) {
    if (hash2(x, 3, 41) < 0.5) continue;
    const h = 1 + Math.floor(hash2(x, 4, 41) * 4);
    for (let j = 0; j < h; j++) R.set(x, ground(x) - j, j === h - 1 && h > 2 ? EMB[2] : INK[0]);
  }
  const unit = wide ? 1 : 1.35;
  for (const [off, h, lean] of [
    [-15, 12, 0.12],
    [15, 14, -0.1],
    [24, 11, 0.16],
    [38, 13, -0.05],
  ]) {
    const x = bx + Math.round(off * unit);
    if (x > 2) plantedSword(R, x, ground(x), Math.round(h * unit), lean, DAWN_BLADE);
  }
  for (let i = glints.length - 1; i >= 0; i--)
    if (glints[i].y >= rise[glints[i].x] - 1) glints.splice(i, 1);
  // A round shield laid against the pole.
  const sr = wide ? 5 : 7;
  for (let dy = -sr; dy <= sr; dy++)
    for (let dx = -sr; dx <= sr; dx++) {
      const d = Math.hypot(dx, dy);
      if (d > sr) continue;
      const c = d > sr - 1.2 ? (dx > 0 ? EMB[4] : EMB[2]) : dx - dy > 0 ? STL[2] : STL[1];
      R.set(bx - sr + dx, ground(bx) - sr + 2 + dy, d < 1.5 ? EMB[5] : c);
    }
  const poleH = Math.round(H * (wide ? 0.37 : 0.19));
  const top = { x: bx, y: ground(bx) - poleH };
  for (let j = 0; j < poleH; j++) {
    R.set(bx, top.y + j, INK[0]);
    R.set(bx + 1, top.y + j, EMB[4]);
  }
  R.rect(bx - 1, top.y - 2, 3, 3, EMB[5]);
  R.set(bx, top.y - 3, EMB[6]);

  // The cloth and the thread move, so both are drawn a frame at a time.
  const clothW = wide ? 19 : 27;
  const clothH = wide ? 15 : 22;
  const cloth = (t, out) => {
    for (let i = 0; i < clothW; i++) {
      const wave = Math.sin(t * 0.0032 - i * 0.42);
      const dy = Math.round((wave * 1.7 * i) / clothW + i * 0.06);
      const notch = Math.max(0, i - (clothW - 6));
      const shade = Math.cos(t * 0.0032 - i * 0.42);
      const c = shade > 0.35 ? STL[3] : shade > -0.5 ? STL[2] : STL[1];
      const x = bx - 1 - i;
      const y = top.y + 1 + dy;
      const mid = Math.floor(clothH / 2);
      out.push([x, y, 1, mid - notch, c]);
      out.push([x, y + mid + notch, 1, clothH - mid - notch, c]);
      out.push([x, y, 1, 1, EMB[4]], [x, y + clothH - 1, 1, 1, EMB[3]]);
      // the sun on the cloth, whole
      const e = i - clothW * 0.4;
      const er = clothH * 0.24;
      if (Math.abs(e) < er) {
        const half = Math.round(Math.sqrt(er * er - e * e));
        out.push([x, y + mid - half, 1, half * 2, EMB[5]]);
      }
    }
  };
  const thread = (t) => {
    const sag = (wide ? 16 : 22) + Math.sin(t * 0.0009) * 2.4;
    const end = [sun.x, sun.y];
    const from = [bx, top.y - 2];
    return curvePixels(
      bezier(
        from,
        [from[0] + (end[0] - from[0]) * 0.3, from[1] + sag],
        [from[0] + (end[0] - from[0]) * 0.72, end[1] + sag * 0.75],
        end,
      ),
      160,
    );
  };
  const motes = [];
  for (let i = 0; i < Math.round((W * H) / 3600); i++)
    motes.push({ x: rng() * W, y: hz + rng() * (H - hz), p: rng() * 6.28, v: 0.5 + rng() });
  const birds = [0, 1, 2, 3, 4].map((i) => ({ i, dx: i * 7 - 14, dy: Math.abs(i - 2) * 4 }));

  return (t, out) => {
    for (const s of smokes)
      for (let j = 0; j < 9; j++) {
        const rise2 = (t * 0.004 + j * 3) % 27;
        const x = Math.round(
          s.x + Math.sin(rise2 * 0.22 + t * 0.0006) * rise2 * 0.14 + rise2 * 0.2,
        );
        out.push([x, Math.round(s.y - rise2), rise2 > 12 ? 2 : 1, 1, rise2 < 15 ? INK[6] : INK[5]]);
      }
    for (let i = 0; i < glints.length; i++) {
      if (hash2(Math.floor(t / 360 + i * 0.37), i, 5) > 0.72)
        out.push([glints[i].x, glints[i].y, 2, 1, EMB[6]]);
    }
    const px = thread(t);
    const bead = Math.floor((t * 0.05) % (px.length + 90));
    for (let i = 0; i < px.length; i++) {
      const near = bead - i;
      const c = near >= 0 && near < 9 ? EMB[6] : i % 5 === 4 ? EMB[3] : EMB[5];
      out.push([px[i][0], px[i][1], 1, 1, c]);
    }
    cloth(t, out);
    for (const b of birds) {
      const x = Math.round(((W * 0.2 + t * 0.007) % (W + 60)) - 30 + b.dx);
      const y = Math.round(hz * (wide ? 0.66 : 0.72) + b.dy + Math.sin(t * 0.001 + b.i) * 1.5);
      const flap = Math.floor(t / 260 + b.i * 0.7) % 2;
      out.push(
        [x - 1, y - flap, 1, 1, INK[0]],
        [x, y, 1, 1, INK[0]],
        [x + 1, y - flap, 1, 1, INK[0]],
      );
    }
    for (const m of motes) {
      const blink = Math.sin(t * 0.0014 * m.v + m.p);
      if (blink < 0.3) continue;
      const x = Math.round(m.x + Math.sin(t * 0.0004 * m.v + m.p) * 7);
      const y = Math.round(hz + ((((m.y - hz - t * 0.004 * m.v) % (H - hz)) + H - hz) % (H - hz)));
      out.push([x, y, 1, 1, blink > 0.8 ? EMB[6] : EMB[4]]);
    }
  };
}

// ---------------------------------------------------------------------------
// THE THREAD IS CUT — the Hollow Sun close over the field
// ---------------------------------------------------------------------------
const CUT_SKY = [INK[0], INK[1], UNL[0], UNL[0], BLD[0], BLD[1], BLD[1], BLD[2], BLD[3]];
const NEAR_BLADE = { lit: BLD[4], steel: INK[4], hilt: BLD[1] };
const FAR_BLADE = { lit: BLD[2], steel: BLD[1], hilt: INK[0] };
const CUT_HILL = [INK[0], INK[1], INK[2], BLD[0], BLD[1], BLD[2], BLD[3], BLD[4]];

export function paintThreadCut(R, ctx) {
  const { W, H, wide, noise, rng } = ctx;
  const n = CUT_SKY.length - 1;
  const hz = Math.round(H * (wide ? 0.5 : 0.62));
  const r = Math.round(wide ? H * 0.34 : W * 0.36);
  const sun = { x: Math.round(W * 0.5), y: Math.round(wide ? H * 0.36 : H * 0.44) };

  fillSky(R, CUT_SKY, (x, y) => {
    const t = clamp(y / hz, 0, 1.15);
    const d = Math.hypot(x - sun.x, y - sun.y) - r;
    const smoke = (noise.fbm2(x * 0.012, y * 0.05, 5) - 0.5) * 4.4;
    return clamp(0.5 + t ** 2.6 * 4.6 + 2.2 * Math.exp(-Math.max(0, d) / (r * 0.7)) + smoke, 0, n);
  });
  hollowSun(R, noise, sun.x, sun.y, r, {
    ring: BLD[4],
    hot: EMB[5],
    corona: [BLD[2], BLD[3]],
    reach: r * 0.62,
  });
  // A second, broken ring just inside: the light that does not reach the middle.
  for (const [dx, dy] of circlePixels(r - 2))
    if (noise.n1(Math.atan2(dy, dx) * 5 + 2) > 0.55) R.set(sun.x + dx, sun.y + dy, BLD[1]);

  // Smoke dragged across the disc's lower limb.
  for (let y = sun.y + Math.round(r * 0.35); y < hz + 4; y++)
    for (let x = 0; x < W; x++) {
      const c = noise.fbm2(x * 0.014 + 12, y * 0.11, 4) + smooth(sun.y, hz, y) * 0.12;
      if (c < 0.6) continue;
      const lit = noise.fbm2(x * 0.014 + 12, (y - 1.4) * 0.11, 4) < 0.56;
      R.set(x, y, pick(CUT_SKY, lit ? 6.4 : 3.4 + (c - 0.6) * 6, x, y));
    }

  // Burnt ridges, then the field.
  const far = profile(W, (x) => hz - 2 - noise.ridge1(x * 0.02 + 9, 3) * (wide ? 11 : 17));
  fillLayer(R, far, CUT_HILL, { base: 2.4, rim: 2.6, haze: 1.7, hazeSpan: 12 });
  const mid = profile(W, (x) => hz + 7 - noise.fbm1(x * 0.028 + 30, 3) * 11);
  fillLayer(R, mid, CUT_HILL, { base: 1.2, rim: 3.4, haze: 0.8, hazeSpan: 16 });
  // Fires still going out along the ridge.
  const fires = [];
  for (let i = 0; i < Math.round(W / 40) + 2; i++) {
    const x = Math.floor(rng() * W);
    const y = Math.round(mid[x]);
    R.set(x, y, EMB[4]);
    R.set(x + 1, y, BLD[4]);
    fires.push({ x, y });
  }
  const fieldY = Math.round(hz + (wide ? 11 : 15));
  const field = profile(W, (x) => fieldY + (noise.fbm1(x * 0.035 + 51, 3) - 0.5) * 9);
  fillLayer(R, field, CUT_HILL, {
    base: 1.5,
    rim: 3.4,
    haze: -1.3,
    hazeSpan: wide ? 40 : 90,
    grain: 0.6,
  });
  // What light there is pools under the ring.
  for (let x = 0; x < W; x++)
    for (let y = Math.round(field[x]) + 1; y < H; y++) {
      const d = y - field[x];
      const v = Math.exp(-(((x - sun.x) / (r * 1.1)) ** 2)) * Math.exp(-d / (wide ? 12 : 30));
      const streak = noise.fbm2(x * 0.06, y * 0.5 + 60, 2);
      if (v * (0.2 + streak) > 0.24 + bayer(x, y) * 0.4) R.set(x, y, v > 0.6 ? BLD[2] : BLD[1]);
    }
  const ground = (x) => Math.round(field[clamp(Math.round(x), 0, W - 1)]) + 1;

  // One blade for everyone who walked here: small along the crest, tall in front.
  const blades = [];
  for (let i = 0; i < Math.round(W / 11); i++)
    blades.push({ x: Math.round((i + 0.2 + rng() * 0.6) * 11), d: rng() ** 1.4 });
  blades.sort((a, b) => a.d - b.d);
  const bannerX = Math.round(W * (wide ? 0.9 : 0.73));
  const tallest = wide ? 18 : 30;
  for (const { x, d } of blades) {
    if (Math.abs(x - bannerX) < 9) continue;
    const h = Math.round(6 + d * tallest);
    const y = ground(x) + Math.round(d * (wide ? 15 : 46));
    plantedSword(R, x, y, h, (rng() - 0.5) * 0.36, d > 0.35 ? NEAR_BLADE : FAR_BLADE);
  }
  // The army's banner, down on its last few feet of pole, the cloth in rags.
  const poleH = Math.round(H * (wide ? 0.25 : 0.17));
  const by = ground(bannerX) + (wide ? 5 : 20);
  const lean = 0.3;
  const poleAt = (j) => Math.round(bannerX + j * lean);
  for (let j = 0; j < poleH; j++) {
    R.set(poleAt(j), by - j, INK[0]);
    R.set(poleAt(j) - 1, by - j, j % 7 === 0 ? BLD[4] : BLD[2]);
  }
  const tip = { x: poleAt(poleH - 1), y: by - poleH };
  const ragH = wide ? 20 : 32;
  const ragW = wide ? 15 : 23;
  for (let j = 0; j < ragH; j++) {
    const torn = 0.45 + hash2(j >> 1, 2, 77) * 0.35 + 0.3 * Math.sin(j * 0.31 + 1);
    const w = Math.round(ragW * clamp(torn, 0.25, 1) * (1 - (j / ragH) ** 3 * 0.7));
    for (let i = 0; i < w; i++) {
      if (hash2(i >> 1, j >> 1, 78) > 0.9 && j > 4) continue; // burnt through
      const x = poleAt(poleH - 3 - j) - 2 - i;
      const fold = Math.sin(i * 0.75 + j * 0.16);
      const seal = Math.hypot(i - ragW * 0.36, j - ragH * 0.32) < ragW * 0.2;
      const c = i === w - 1 ? BLD[3] : seal ? EMB[2] : STL[fold > 0.4 ? 3 : fold > -0.5 ? 2 : 1];
      R.set(x, by - poleH + 3 + j, c);
    }
  }

  const cutEnd = wide ? { x: W * 0.63, y: H * 0.47 } : { x: W * 0.4, y: H * 0.47 };
  // The end still held, wherever it is held from.
  const upper = (t) => {
    const sway = Math.sin(t * 0.0011) * (wide ? 4 : 7);
    return curvePixels(
      bezier(
        [W * (wide ? 0.99 : 1.01), H * (wide ? 0.02 : 0.22)],
        [W * (wide ? 0.86 : 0.8), H * (wide ? 0.3 : 0.24)],
        [cutEnd.x + (wide ? 14 : 10) + sway * 0.6, cutEnd.y - H * (wide ? 0.16 : 0.13)],
        [cutEnd.x + sway, cutEnd.y],
      ),
      140,
    );
  };
  // And the end that was theirs: from the pole, down and across the ground.
  const lower = curvePixels(
    bezier(
      [tip.x, tip.y + 2],
      [tip.x - W * 0.08, by - 4],
      [W * (wide ? 0.78 : 0.56), by + (wide ? 6 : 14)],
      [W * (wide ? 0.72 : 0.42), by + (wide ? 1 : 5)],
    ),
    140,
  );
  lower.forEach(([x, y], i) =>
    R.set(x, y, i % 5 === 4 ? EMB[1] : i > lower.length - 12 ? EMB[2] : EMB[3]),
  );
  for (const [dx, dy] of [
    [-1, -1],
    [-2, -2],
    [-1, 1],
    [-3, 0],
    [-2, 0],
  ]) {
    const [x, y] = lower[lower.length - 1];
    R.set(x + dx, y + dy, EMB[2]);
  }

  // --- animation ---
  const ash = [];
  for (let i = 0; i < Math.round((W * H) / 1500); i++)
    ash.push({
      x: rng() * W,
      y: rng() * H,
      p: rng() * 6.28,
      v: 0.5 + rng() * 0.8,
      hot: i % 5 === 0,
    });
  return (t, out) => {
    for (let i = 0; i < fires.length; i++) {
      const f = fires[i];
      const s = hash2(Math.floor(t / 170), i, 4);
      out.push([f.x, f.y - (s > 0.5 ? 1 : 0), 1, s > 0.5 ? 2 : 1, s > 0.75 ? EMB[5] : EMB[3]]);
    }
    for (const a of ash) {
      const x = (((a.x - t * 0.006 * a.v + Math.sin(t * 0.0008 + a.p) * 6) % W) + W) % W;
      const y = a.hot
        ? (((a.y - t * 0.009 * a.v) % H) + H) % H
        : (((a.y + t * 0.007 * a.v) % H) + H) % H;
      out.push([Math.floor(x), Math.floor(y), 1, 1, a.hot ? BLD[4] : INK[5]]);
    }
    const px = upper(t);
    for (let i = 0; i < px.length; i++)
      out.push([px[i][0], px[i][1], 1, 1, i % 5 === 4 ? EMB[3] : EMB[5]]);
    // The frayed end: four strands that never quite lie together, and a last glint.
    const [ex, ey] = px[px.length - 1];
    for (let s = 0; s < 4; s++) {
      const spread = (s - 1.5) * 0.8 + Math.sin(t * 0.002 + s * 1.7) * 0.35;
      for (let j = 1; j <= 5 + (s % 2) * 2; j++)
        out.push([Math.round(ex + spread * j * 0.55), ey + j, 1, 1, j > 4 ? EMB[2] : EMB[4]]);
    }
    if (Math.floor(t / 700) % 3 === 0) out.push([ex, ey, 1, 1, EMB[6]]);
  };
}

export const RUN_END_PAINTERS = Object.freeze({
  threadHolds: paintThreadHolds,
  threadCut: paintThreadCut,
});
