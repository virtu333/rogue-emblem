// The four difficulty banners' skies: one road, one horizon, one sun, and the Hollow Sun a
// little further across it on each rung (First Light clear, Dusk bitten, Nightfall a thread of
// light, Black Sun covered). Pure and seeded: the same bytes on every build.
import {
  PALETTE,
  Raster,
  bayer,
  circlePixels,
  clamp,
  curvePixels,
  hash2,
  hollowSun,
  makeNoise,
  mulberry32,
  pack,
  pick,
  profile,
  smooth,
} from '../../../src/art/keyart/plateKit.js';

const ramps = Object.fromEntries(Object.entries(PALETTE).map(([k, v]) => [k, v.map(pack)]));
const { ink: INK, ember: EMB, blood: BLD, steel: STL, verdigris: VER, unlight: UNL } = ramps;

const SEED = 11;

/**
 * A rung's light. `sky` runs from far above to the glow at the sun; `moon` is how far the
 * black disc stands off the sun's centre, in radii (null: no eclipse yet).
 */
export const RUNGS = Object.freeze({
  normal: {
    sky: [STL[1], STL[2], UNL[3], BLD[4], BLD[5], EMB[4], EMB[5], EMB[5]],
    glow: 0.84,
    moon: null,
    far: [UNL[2], BLD[3], BLD[4]],
    mid: [VER[0], VER[1], VER[2], VER[3]],
    near: [INK[1], VER[0], VER[1], VER[2]],
    rim: EMB[5],
    road: [EMB[2], EMB[4], EMB[5]],
  },
  dusk: {
    sky: [UNL[0], UNL[1], UNL[2], BLD[2], BLD[3], BLD[4], EMB[3], EMB[5]],
    glow: 0.86,
    moon: [0.62, -0.5],
    far: [UNL[1], BLD[1], BLD[2]],
    mid: [INK[1], UNL[0], UNL[1], BLD[1]],
    near: [INK[0], INK[1], UNL[0], BLD[0]],
    rim: BLD[4],
    road: [BLD[1], BLD[3], EMB[3]],
  },
  hard: {
    sky: [INK[0], INK[1], STL[0], UNL[0], UNL[1], UNL[2], UNL[3], UNL[4]],
    glow: 0.7,
    moon: [0.17, -0.13],
    far: [INK[1], UNL[0], UNL[1]],
    mid: [INK[0], INK[1], STL[0], UNL[0]],
    near: [INK[0], INK[0], INK[1], STL[0]],
    rim: UNL[3],
    road: [INK[2], UNL[1], UNL[2]],
  },
  lunatic: {
    sky: [INK[0], INK[0], BLD[0], BLD[0], BLD[1], BLD[2], BLD[3], BLD[4]],
    glow: 0.74,
    moon: [0, 0],
    far: [INK[0], BLD[0], BLD[1]],
    mid: [INK[0], INK[0], INK[1], BLD[0]],
    near: [INK[0], INK[0], INK[0], INK[1]],
    rim: BLD[3],
    road: [INK[1], BLD[0], BLD[2]],
  },
});

/** Where things stand: `tall` hangs (landscape, desktop), `wide` lies on its side (upright). */
export const SHAPES = Object.freeze({
  tall: { w: 160, h: 180, sun: [80, 52], r: 25, horizon: 92, road: 80 },
  wide: { w: 176, h: 52, sun: [139, 21], r: 13, horizon: 37, road: 142 },
});

function castle(R, x, y, k, body, rim, lit) {
  const towers = [
    [-9, 7, 5],
    [-4, 12, 4],
    [1, 17, 5],
    [7, 10, 4],
  ];
  R.rect(x - 9 * k, y - 5 * k, 20 * k, 9 * k, body);
  for (const [dx, height, width] of towers) {
    const left = x + dx * k;
    const top = y - height * k;
    R.rect(left, top, width * k, height * k + 3, body);
    for (let i = 0; i < width * k; i += 2) R.set(left + i, top - 1, body);
    for (let j = 0; j < height * k; j++) R.set(left, top + j, rim);
    if (lit) R.set(left + ((width * k) >> 1), top + 3 * k, lit);
  }
}

export function paintRung(id, shape = 'tall') {
  const rung = RUNGS[id];
  const { w: W, h: H, sun, r, horizon, road } = SHAPES[shape];
  const [sx, sy] = sun;
  const tall = shape === 'tall';
  const R = new Raster(W, H);
  const noise = makeNoise(SEED);
  const rng = mulberry32(SEED * 97);
  const far = tall ? H * 0.72 : W * 0.62;
  const top = rung.sky.length - 1;

  // Sky: light falls off from the sun, with long cloud bands lit from it.
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const d = Math.hypot((x - sx) * (tall ? 0.95 : 0.8), y - sy) - r;
      const low = smooth(horizon * 0.35, horizon, y) * 0.16;
      let L = (1 - clamp(d / far, 0, 1)) ** 1.55 * rung.glow + low * rung.glow;
      const band = noise.fbm2(x / 34 + 3, y / 5.5, 4);
      const cloud = smooth(0.5, 0.66, band);
      L += cloud * (d < r * 1.4 ? -0.1 : 0.09) - (1 - cloud) * 0.02;
      R.px[y * W + x] = pick(rung.sky, clamp(L, 0, 1) * top, x, y);
    }

  if (id === 'hard' || id === 'lunatic')
    for (let i = 0; i < (tall ? 46 : 20); i++) {
      const x = Math.floor(rng() * W);
      const y = Math.floor(rng() * horizon * 0.8);
      if (Math.hypot(x - sx, y - sy) > r * 1.9)
        R.set(x, y, id === 'hard' ? [INK[8], STL[4], INK[6]][i % 3] : [BLD[2], BLD[3]][i % 2]);
    }

  // The sun, and the dark across it.
  if (id === 'lunatic') {
    hollowSun(R, noise, sx, sy, r, {
      ring: EMB[6],
      hot: EMB[6],
      corona: [BLD[4], EMB[4]],
      reach: r * 1.7,
    });
  } else {
    const [mx, my] = rung.moon ? [sx + rung.moon[0] * r, sy + rung.moon[1] * r] : [0, 0];
    for (let y = sy - r - 12; y <= sy + r + 12; y++)
      for (let x = sx - r - 12; x <= sx + r + 12; x++) {
        const d = Math.hypot(x - sx, y - sy);
        const covered = rung.moon && Math.hypot(x - mx, y - my) <= r + 0.3;
        if (d <= r + 0.3) {
          const v = 1 - d / r;
          const disc = id === 'normal' ? [EMB[6], EMB[6], INK[11]] : [EMB[4], EMB[5], EMB[6]];
          R.set(x, y, covered ? INK[id === 'hard' ? 0 : 1] : pick(disc, 0.5 + v * 1.9, x, y));
        } else if (!covered && Math.exp(-(d - r) / 4.5) > bayer(x, y) + 0.12) {
          R.set(x, y, id === 'normal' ? EMB[6] : id === 'dusk' ? EMB[4] : UNL[4]);
        }
      }
    if (id === 'hard')
      for (const [dx, dy] of circlePixels(r)) {
        const lit = (-dx + dy) / (r * 1.42);
        if (lit > bayer(dx, dy) * 0.9 - 0.35) R.set(sx + dx, sy + dy, lit > 0.45 ? EMB[6] : EMB[4]);
      }
  }

  // Black Sun: every thread drawn taut, from the edges of the world into the dark.
  if (id === 'lunatic') {
    const anchors = tall
      ? [
          [-2, 8],
          [-2, 44],
          [-2, 82],
          [22, -2],
          [W + 1, 16],
          [W + 1, 58],
          [W + 1, 88],
          [124, -2],
        ]
      : [
          [-2, 4],
          [-2, 26],
          [60, -2],
          [W + 1, 3],
          [W + 1, 34],
        ];
    for (const [ax, ay] of anchors) {
      const a = Math.atan2(ay - sy, ax - sx);
      const ex = sx + Math.cos(a) * (r + 1);
      const ey = sy + Math.sin(a) * (r + 1);
      const line = curvePixels((t) => [ax + (ex - ax) * t, ay + (ey - ay) * t], 260);
      line.forEach(([x, y], i) => R.set(x, y, i > line.length * 0.62 ? EMB[5] : EMB[3]));
    }
  }

  // First Light: a few birds up early.
  if (id === 'normal')
    for (const [bx, by] of tall
      ? [
          [34, 30],
          [42, 25],
          [28, 38],
          [122, 34],
        ]
      : [
          [104, 12],
          [110, 9],
        ]) {
      for (const [dx, dy] of [
        [-2, -1],
        [-1, 0],
        [0, 1],
        [1, 0],
        [2, -1],
      ])
        R.set(bx + dx, by + dy, UNL[1]);
    }

  // Far range, then the hills, each edged by the sun behind it.
  const layer = (tops, ramp, rim, grain = 0.7) => {
    for (let x = 0; x < W; x++) {
      const y0 = Math.round(tops[x]);
      const near = 1 - clamp(Math.abs(x - sx) / (tall ? 70 : 46), 0, 1);
      for (let y = Math.max(0, y0); y < H; y++) {
        const L = near * (ramp.length - 1) * (1 - smooth(0, tall ? 26 : 14, y - y0) * 0.75);
        R.px[y * W + x] = pick(ramp, L + (hash2(x, y, 5) - 0.5) * grain, x, y);
      }
      if (rim && near > bayer(x, y0) * 0.9) R.set(x, y0, rim);
    }
  };
  const k = tall ? 1 : 0.5;
  layer(
    profile(W, (x) => horizon + 5 * k - noise.ridge1(x / (tall ? 46 : 40) + 2, 4) * 24 * k),
    rung.far,
    null,
    0.3,
  );
  const hill = profile(W, (x) => horizon + 13 * k - noise.fbm1(x / 30 + 8, 3) * 14 * k);
  const keepX = tall ? 124 : 118;
  castle(
    R,
    keepX,
    Math.round(hill[keepX]) + 2,
    1,
    rung.mid[1],
    rung.mid[3],
    {
      normal: 0,
      dusk: EMB[4],
      hard: EMB[4],
      lunatic: BLD[4],
    }[id],
  );
  layer(hill, rung.mid, rung.rim);
  const ground = profile(W, (x) => horizon + 25 * k - noise.fbm1(x / 44 + 21, 3) * 11 * k);
  layer(ground, rung.near, null, 0.9);

  // The road, from the horizon to the foot of the banner.
  const start = Math.round(hill[road]) + 1;
  for (let y = start; y < H; y++) {
    const t = (y - start) / (H - start);
    const cx = road + Math.sin(t * 5.2 + 0.4) * (tall ? 17 : 9) * (0.25 + t) - 3 * t;
    const half = (tall ? 0.8 : 0.6) + t * t * (tall ? 13 : 7) + t * (tall ? 3 : 2);
    for (let x = Math.round(cx - half); x <= cx + half; x++) {
      const edge = 1 - Math.abs(x - cx) / (half + 0.5);
      const L = (1 - t * 0.85) * 2 + edge * 0.5 + (hash2(x, y, 9) - 0.5) * 0.8;
      R.set(x, y, pick(rung.road, L - 0.35, x, y));
    }
  }

  // Nightfall: the empire's torches, coming down the road.
  if (id === 'hard' || id === 'dusk') {
    const lights = id === 'hard' ? (tall ? 22 : 11) : tall ? 4 : 2;
    for (let i = 0; i < lights; i++) {
      const x = Math.floor(road + (rng() - 0.5) * (tall ? 96 : 60));
      if (x < 1 || x >= W - 1) continue;
      const y = Math.round(ground[x]) + Math.floor(rng() * 6 * k) - 1;
      R.set(x, y, EMB[5]);
      R.set(x, y + 1, EMB[3]);
      if (tall && i % 3 === 0) R.set(x, y - 1, EMB[4]);
    }
  }
  return R;
}
