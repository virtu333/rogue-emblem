// hollowSunEnding.js — the living picture of the prologue's ending: the four heroes from
// behind at the quarry gate, looking east while the sun goes hollow; the pale man on his
// ridge; the Marches coming apart; and the week run backward by Sera's thread to a night with a
// campfire, where the first run opens. And one more, `watch`: the same man far off on a hill by
// day, small against a whole sun, for the time he is seen in Act I.
//
// The shots are painted for the box they are given (keyArtBackdrop `fit: 'compose'`). The land
// and the figures are pixel plates traced from paintings (tools/art/hollow-sun/build.py):
// the land three times over, at dawn, hollow and broken, aligned to the pixel, so a pixel
// can change world on its own and a shadow can cross the country. They stand at the gate by
// day, so the dawn plate is shown in daylight (`byDay`), at dusk in its own colors and by
// night in `byNight`'s. Sky, sun, light, birds, wind and thread are
// drawn here. What the picture shows is a plain state object
// (hollowSunBeats.js); the painter keeps none of its own but the last cut's dissolve.
//
// Everything is one Uint32 buffer, a few color tables rebuilt per frame and per-pixel maps
// built once: about 4 ms a frame on a desktop. Seeded, never Math.random; no Phaser, no DOM
// beyond the canvas of makeCanvas.

import { bayer, clamp, makeCanvas, makeNoise, mulberry32, smooth } from './plateKit.js';
import { fillTable as fill, mix, rgbOf, toward, u32 } from './pixelColor.js';

const CREAM = rgbOf('#fff4d6');
const FIRE = rgbOf('#f0913c');
const COAL = rgbOf('#8a3a24');
const VOID = rgbOf('#07060b');
const PALE = rgbOf('#e9dcff');
const UNLIGHT = rgbOf('#9c62d6');
const GOLD = rgbOf('#f3cb6c');
const BONE = rgbOf('#fff0bd');

/** The sky of a clear day, top to skyline. */
const DAY_SKY = Object.freeze([
  '#6283b2', '#6687b5', '#6b8cb8', '#7191bb', '#7796be', '#7e9cc1', '#85a2c5', '#8da8c8', '#95afcb',
  '#9db5ce', '#a5bcd1', '#adc2d4', '#b5c8d6', '#bdced8', '#c5d3da', '#ccd8db', '#d3dcdb', '#d9dfda',
  '#dee2d9', '#e2e4d8',
]); // prettier-ignore

/** A color of the dawn plate by day: greener, clearer, and the gold gone from the water. */
function byDay([r, g, b]) {
  const l = 0.3 * r + 0.59 * g + 0.11 * b;
  const gilt = smooth(0, 44, r - b) * smooth(116, 190, l);
  const day = [r * 1.07 + 3, g * 1.14 + 5, b * 1.02 + 1];
  const water = [l * 0.96, l * 1.04, l * 1.11];
  return day.map((v, i) => clamp(v + (water[i] - v) * gilt, 0, 255));
}

/** The night's sky, top to skyline. */
const NIGHT_SKY = Object.freeze([
  '#080a16', '#090c1a', '#0a0e1e', '#0c1022', '#0d1226', '#0f152b', '#11182f', '#131b34', '#151e39',
  '#17213d', '#1a2541', '#1c2845', '#1f2c49', '#22304d', '#253450', '#283753', '#2b3a55', '#2e3d57',
  '#303f58', '#324158',
]); // prettier-ignore
const STARLIGHT = rgbOf('#c9d6f2');
const FLAME = Object.freeze(['#7d2b1f', '#c2482a', '#f0913c', '#f8c463', '#fff4d6'].map(rgbOf));

/** A color under the stars: most of its light and nearly all its warmth gone. */
function byNight([r, g, b]) {
  const l = 0.3 * r + 0.59 * g + 0.11 * b;
  return [l * 0.17 + r * 0.05 + 4, l * 0.22 + g * 0.06 + 7, l * 0.34 + b * 0.08 + 16];
}

const MARGIN = 6; // the shake moves the picture this far at most
const STONES = Object.freeze({ x: 342, y: 21 }); // the ring's middle, on the land plates
const SKY_BANDS = 20;
const SKY_RINGS = 18;

/**
 * Who stands where, by how many are there: x from the middle of the picture, left to
 * right. A gap stays open near the middle for the road and the light on the water.
 */
const PLACES = Object.freeze({
  1: [-46],
  2: [-54, 50],
  3: [-100, -40, 54],
  4: [-103, -40, 42, 107],
});
export const CAST = Object.freeze(['gaspar', 'edric', 'sera', 'tamsin']); // left to right
const FRONT = Object.freeze({ edric: 4, sera: 3 }); // a step nearer, so drawn over the others

/**
 * What the wind moves: boxes on each figure (fractions of its sprite), how far (px), and
 * where the cloth is held (`from`: 'top' or 'left'). Lances, bows and hands stay out.
 */
const CLOTH = Object.freeze({
  gaspar: [{ x0: 0.27, x1: 1.02, y0: 0.36, y1: 0.95, far: 2.2, from: 'top' }],
  edric: [{ x0: -0.02, x1: 0.8, y0: 0.24, y1: 0.8, far: 2.4, from: 'top' }],
  sera: [
    { x0: 0, x1: 1, y0: 0.1, y1: 0.45, far: 1.5, from: 'top' },
    { x0: -0.02, x1: 1.02, y0: 0.55, y1: 0.95, far: 1.4, from: 'top' },
  ],
  tamsin: [{ x0: 0.36, x1: 0.66, y0: 0.24, y1: 0.43, far: 1.2, from: 'top' }],
  'pale-man': [
    { x0: 0.5, x1: 1.02, y0: 0.18, y1: 0.47, far: 5, from: 'left' },
    { x0: 0.46, x1: 1.02, y0: 0.47, y1: 0.75, far: 3.4, from: 'left' },
    { x0: 0.28, x1: 0.52, y0: -0.01, y1: 0.075, far: 1.3, from: 'left' },
  ],
});

/** How far, 0..1, each pixel of a sprite follows the wind, and which way it hangs. */
function clothMap(name, w, h) {
  const pull = new Float32Array(w * h);
  const across = new Uint8Array(w * h);
  for (const box of CLOTH[name] || [])
    for (let y = Math.max(0, Math.floor(box.y0 * h)); y < Math.min(h, box.y1 * h); y++)
      for (let x = Math.max(0, Math.floor(box.x0 * w)); x < Math.min(w, box.x1 * w); x++) {
        const fx = (x / w - box.x0) / (box.x1 - box.x0);
        const fy = (y / h - box.y0) / (box.y1 - box.y0);
        const held = box.from === 'left' ? fx : fy;
        const edge =
          box.from === 'left'
            ? smooth(0, 0.12, fy) * smooth(0, 0.08, 1 - fy)
            : smooth(0, 0.1, fx) * smooth(0, 0.1, 1 - fx);
        const v = box.far * held * Math.sqrt(held) * edge;
        const i = y * w + x;
        if (v > pull[i]) {
          pull[i] = v;
          across[i] = box.from === 'left' ? 1 : 0;
        }
      }
  return { pull, across };
}

/** How much a color of the broken land is the light from below, 0..1. */
const glowOf = ([, g, b]) => smooth(24, 70, b - g) * smooth(80, 170, b);

/** A figure's colors with the morning gone: drained, violet, the lit edge gone cold. */
function hollowed([r, g, b]) {
  const l = 0.3 * r + 0.59 * g + 0.11 * b;
  const lit = smooth(150, 235, l);
  const d = 0.34;
  return [
    (r + (l - r) * d) * (0.64 + lit * 0.2) + 5,
    (g + (l - g) * d) * (0.58 + lit * 0.18) + 4,
    (b + (l - b) * d) * (0.78 + lit * 0.14) + 15,
  ];
}

/** The two layouts: a phone held upright gets a tall sky, everything else a low, wide one. */
export function endingLayout(W, H, landRows = 284, skyline = 9) {
  const tall = H > W * 1.15;
  const least = H - (landRows - skyline);
  const horizon = Math.max(least, Math.round(H * (tall ? 0.545 : 0.37)));
  const R = tall
    ? clamp(Math.round(W * 0.115), 22, 40)
    : clamp(Math.round(Math.min(H * 0.105, W * 0.08)), 20, 40);
  return {
    tall,
    horizon,
    landTop: horizon - skyline,
    sun: { x: W >> 1, y: Math.round(horizon * (tall ? 0.56 : 0.5)), r: R },
    feet: Math.min(H - 6, horizon + (tall ? 212 : 172)),
    spread: tall ? clamp(W / 293, 0.8, 1.25) : clamp(W / 420, 1, 1.5),
    ridge: {
      sun: {
        x: Math.round(W * (tall ? 0.45 : 0.47)),
        y: Math.round(H * (tall ? 0.36 : 0.36)),
        r: Math.round(tall ? W * 0.36 : H * 0.36),
      },
      man: { x: Math.round(W * (tall ? 0.53 : 0.52)), top: Math.round(H * (tall ? 0.255 : 0.04)) },
    },
    // The day he is only seen: small, on a crest clear of the words, the sun low behind him.
    watch: {
      man: {
        x: Math.round(W * 0.56),
        foot: Math.round(H * (tall ? 0.46 : 0.5)),
        h: clamp(Math.round(tall ? H * 0.105 : H * 0.19), 34, 64),
      },
      sun: {
        x: Math.round(W * 0.53),
        y: Math.round(H * (tall ? 0.395 : 0.36)),
        r: Math.round(tall ? W * 0.15 : H * 0.125),
      },
    },
  };
}

/**
 * @param {object} o
 * @param {number} o.width   plate px
 * @param {number} o.height
 * @param {object} o.plates  { info, land: { dawn, hollow, apart }, figures: { name: sprite } },
 *   each { w, h, px: Uint8Array } with 0 clear and i + 1 a color of its palette
 * @param {() => object} o.state  hollowSunBeats state
 * @param {string[]} [o.cast]  who is at the gate (names of CAST)
 * @param {number} [o.seed]
 * @param {boolean} [o.reducedMotion]
 */
export function createHollowSunEnding({
  width: W,
  height: H,
  plates,
  state,
  cast = CAST,
  seed = 7,
  reducedMotion = false,
}) {
  const info = plates.info;
  const land = plates.land;
  const LW = land.dawn.w;
  const LH = land.dawn.h;
  const L = endingLayout(W, H, LH, info.land.skyline);
  const BW = W + MARGIN * 2;
  const BH = H + MARGIN * 2;
  const px = new Uint32Array(BW * BH);
  const before = new Uint32Array(BW * BH); // the last picture of the shot being left
  const canvas = makeCanvas(BW, BH);
  const bctx = canvas.getContext('2d');
  const image = bctx.createImageData(BW, BH);
  const out = new Uint32Array(image.data.buffer);
  const noise = makeNoise(seed);
  const rng = mulberry32(seed * 977 + 5);
  let still = reducedMotion;
  let shownShot = null;
  let dissolving = false;

  // Buffer coordinates of the picture's own (0, 0).
  const ox = MARGIN;
  const oy = MARGIN;
  const sun = { x: L.sun.x + ox, y: L.sun.y + oy, r: L.sun.r };
  const horizon = L.horizon + oy;
  const landTop = L.landTop + oy;
  const cropX = clamp(STONES.x - (W >> 1) - ox, 0, Math.max(0, LW - BW));
  const stoneX = STONES.x - cropX;
  const stoneY = STONES.y + landTop;

  // ── Maps built once ──────────────────────────────────────────────────────
  // Sky: which step of the gradient, and how far from the sun (the order it drains in).
  const skyMap = new Uint16Array(BW * BH);
  const farthest = Math.hypot(Math.max(sun.x, BW - sun.x), Math.max(sun.y, horizon - sun.y));
  for (let y = 0; y < BH; y++)
    for (let x = 0; x < BW; x++) {
      const b = bayer(x, y);
      const band = clamp(Math.floor((y / horizon) * (SKY_BANDS - 1) + b), 0, SKY_BANDS - 1);
      const d = Math.hypot(x - sun.x, y - sun.y) / farthest;
      const ring = clamp(Math.floor(d * (SKY_RINGS - 1) + b), 0, SKY_RINGS - 1);
      skyMap[y * BW + x] = ring * SKY_BANDS + band;
    }
  // Land: when the shadow arrives (a wave over flat ground: slow at the horizon, then a
  // rush toward us), and when the ground breaks (outward from the stones).
  const LN = BW * LH;
  const arrive = new Uint8Array(LN);
  const breaks = new Uint8Array(LN);
  const NEAR = 0.16;
  const reach = 1 / NEAR - 1 / (1 + NEAR);
  for (let y = 0; y < LH; y++) {
    const depth = clamp((y - 4) / (BH - landTop), 0, 1);
    const come = (1 / NEAR - 1 / (depth + NEAR)) / reach;
    for (let x = 0; x < BW; x++) {
      const i = y * BW + x;
      const n = noise.fbm2(x / 34, y / 9, 3) - 0.5;
      const b = bayer(x, y) - 0.5;
      const side = Math.abs(x - stoneX) / BW;
      arrive[i] = clamp((come * 0.9 + side * 0.12 + n * 0.1 + b * 0.07) * 238 + 8, 0, 255);
      // The ground breaks outward from the stones, raggedly, and far off where it is thin
      // on the picture more raggedly still. The light in the cracks runs ahead of it.
      const gx = (x - stoneX) / (58 + depth * 400);
      const gy = come * 1.05;
      const torn = noise.fbm2(x / 13 + 40, y / 5, 3) - 0.5;
      const c = land.apart.px[y * LW + x + cropX];
      const lit = c ? glowOf(rgbOf(info.land.apart.palette[c - 1])) : 0;
      const at =
        Math.hypot(gx * 0.7, gy) * 0.8 +
        torn * (0.42 + 0.5 * (1 - smooth(0, 0.12, depth))) +
        b * (0.1 + 0.3 * (1 - smooth(0, 0.1, depth))) -
        lit * 0.26;
      breaks[i] = clamp(at * 230 + 20, 0, 255);
    }
  }
  // Water that catches the light: the bright pixels of the pools, each with its own beat.
  const glints = [];
  for (let y = 14; y < Math.min(LH, 170); y++)
    for (let x = 0; x < BW; x++) {
      const c = land.dawn.px[y * LW + x + cropX];
      if (!c) continue;
      const [r, g, b] = rgbOf(info.land.dawn.palette[c - 1]);
      if (r > 205 && r - b > 34 && g > 160 && rng() < 0.1)
        glints.push({
          x,
          y: y + landTop,
          at: y * BW + x,
          beat: rng() * 9,
          pace: 1.2 + rng() * 2.4,
        });
    }
  const lights = Array.from({ length: 9 }, (_, i) => {
    const a = (i / 9) * Math.PI * 2 + 0.3;
    return { x: Math.round(Math.cos(a) * 27), y: Math.round(Math.sin(a) * 3.4), beat: rng() * 40 };
  });
  const birds = Array.from({ length: 19 }, (_, i) => {
    const side = i % 3 ? (i % 2 ? 1 : -1) : rng() < 0.5 ? 1 : -1;
    return {
      x: stoneX + side * (14 + rng() * W * 0.3),
      y: stoneY + 8 + rng() * 34,
      vx: side * (0.1 + rng() * 0.34) * W,
      vy: -(0.34 + rng() * 0.5) * (horizon * 0.9),
      late: rng() * 0.22,
      flap: 5 + rng() * 4,
      beat: rng() * 7,
    };
  });
  const motes = Array.from({ length: 54 }, () => ({
    x: rng() * BW,
    y: rng() * BH,
    pace: 5 + rng() * 11,
    sway: rng() * 7,
    size: rng() < 0.2 ? 2 : 1,
  }));
  const dust = Array.from({ length: 46 }, () => ({
    x: rng() * BW,
    y: stoneY + 26 + rng() * rng() * (BH - stoneY - 30),
    beat: rng(),
    rise: 5 + rng() * 11,
  }));
  const stars = Array.from({ length: 90 }, () => ({
    x: Math.floor(rng() * BW),
    y: Math.floor(rng() ** 1.35 * (horizon - 10)),
    bright: 0.35 + rng() * 0.65,
    pace: 0.5 + rng() * 1.3,
    beat: rng() * 7,
  }));
  const sparks = Array.from({ length: 11 }, () => ({
    late: rng(),
    drift: (rng() - 0.5) * 26,
    pace: 0.3 + rng() * 0.22,
  }));
  // The shake: a fixed list of whole-pixel offsets, so a frame is a function of time alone.
  const shakes = Array.from({ length: 40 }, () => [rng() * 2 - 1, rng() * 2 - 1]);

  // A sun's own map: how far each pixel around it is, and in which direction.
  const TURN = 720;
  const edges = new Float32Array(TURN);
  const rays = new Float32Array(TURN);
  const discOf = (at, span) => {
    const half = Math.ceil(span);
    const size = half * 2 + 1;
    const far = new Float32Array(size * size);
    const way = new Uint16Array(size * size);
    for (let y = -half; y <= half; y++)
      for (let x = -half; x <= half; x++) {
        const m = (y + half) * size + x + half;
        far[m] = Math.hypot(x, y);
        way[m] = Math.floor(((Math.atan2(y, x) / (Math.PI * 2) + 1) % 1) * TURN) % TURN;
      }
    return { at, span, half, size, far, way };
  };
  const day = discOf(sun, Math.min(sun.r * 3.9, Math.hypot(BW, BH)));
  let ridgeSun = null; // made when the ridge is first shown

  // ── Color tables ─────────────────────────────────────────────────────────
  const dawnSky = Array.from({ length: SKY_BANDS }, (_, i) =>
    rgbOf(sampleRamp(info.land.dawnSky, i)),
  );
  const daySky = DAY_SKY.map(rgbOf);
  const nightSky = NIGHT_SKY.map(rgbOf);
  const deadSky = Array.from({ length: SKY_BANDS }, (_, i) =>
    rgbOf(sampleRamp(info.land.hollowSky, i)),
  );
  const skyLut = new Uint32Array(SKY_BANDS * SKY_RINGS);
  const palettes = {
    dawn: info.land.dawn.palette.map(rgbOf),
    day: info.land.dawn.palette.map((hex) => byDay(rgbOf(hex))),
    hollow: info.land.hollow.palette.map(rgbOf),
    apart: info.land.apart.palette.map(rgbOf),
  };
  const lut = {
    dawn: new Uint32Array(palettes.dawn.length + 1),
    dawnShade: new Uint32Array(palettes.dawn.length + 1),
    hollow: new Uint32Array(palettes.hollow.length + 1),
    hollowShade: new Uint32Array(palettes.hollow.length + 1),
    apart: new Uint32Array(palettes.apart.length + 1),
    apartFlash: new Uint32Array(palettes.apart.length + 1),
  };
  fill(lut.hollow, palettes.hollow, (c) => c);
  fill(lut.hollowShade, palettes.hollow, ([r, g, b]) => [r * 0.42, g * 0.4, b * 0.56]);
  fill(lut.apartFlash, palettes.apart, (c) => {
    const k = 0.22 + glowOf(c) * 0.5;
    return [c[0] + (214 - c[0]) * k, c[1] + (180 - c[1]) * k, c[2] + (255 - c[2]) * k];
  });

  const figure = (name) => {
    const sprite = plates.figures[name];
    if (!sprite) return null;
    const palette = (name === 'pale-man' ? info.pale : info.heroes[name]).palette.map(rgbOf);
    return {
      name,
      ...sprite,
      palette,
      cold: palette.map(hollowed),
      // By night they are lit from the fire between them: dim, and a little warm.
      dark: palette.map(([r, g, b]) => [r * 0.5 + 12, g * 0.42 + 7, b * 0.5 + 14]),
      table: new Uint32Array(palette.length + 1),
      ...clothMap(name, sprite.w, sprite.h),
    };
  };
  const present = CAST.filter((name) => cast.includes(name));
  const places = PLACES[present.length] || [];
  const group = present
    .map((name, i) => {
      const f = figure(name);
      if (!f) return null;
      return {
        ...f,
        x: Math.round((W >> 1) + places[i] * L.spread - f.w / 2) + ox,
        y: L.feet + (FRONT[name] || 0) - f.h + oy,
        beat: i * 1.7,
      };
    })
    .filter(Boolean)
    .sort((a, b) => a.y + a.h - b.y - b.h);
  const paleMan = figure('pale-man');
  const weaver = group.find((f) => f.name === 'sera');

  // Her thread: up from her hands, across to the sun, once and a quarter around its ring.
  const threadPath = (() => {
    const x0 = weaver ? weaver.x + weaver.w * 0.5 : sun.x;
    const y0 = weaver ? weaver.y + weaver.h * 0.36 : BH;
    const r = sun.r + 5;
    const x1 = sun.x + r;
    const points = [];
    const push = (x, y) => {
      const p = [Math.round(x), Math.round(y)];
      const q = points[points.length - 1];
      if (!q || q[0] !== p[0] || q[1] !== p[1]) points.push(p);
    };
    for (let i = 0; i <= 500; i++) {
      const t = i / 500;
      const u = 1 - t;
      const cx1 = x0 + W * 0.3;
      const cy1 = y0 - (y0 - sun.y) * 0.25;
      const cx2 = x1 + 4;
      const cy2 = sun.y + (y0 - sun.y) * 0.45;
      push(
        u * u * u * x0 + 3 * u * u * t * cx1 + 3 * u * t * t * cx2 + t * t * t * x1,
        u * u * u * y0 + 3 * u * u * t * cy1 + 3 * u * t * t * cy2 + t * t * t * sun.y,
      );
    }
    for (let i = 0; i <= 700; i++) {
      const a = -(i / 700) * Math.PI * 2.5;
      const w = r + (i / 700) * 3;
      push(sun.x + Math.cos(a) * w, sun.y + Math.sin(a) * w);
    }
    return points;
  })();

  // ── Drawing ──────────────────────────────────────────────────────────────
  const put = (x, y, c) => {
    if (x >= 0 && y >= 0 && x < BW && y < BH) px[y * BW + x] = c;
  };
  /** How much of the dusk's gold there is, as the sun goes down or comes up. */
  const duskOf = (s) => smooth(0, 0.3, s.night) * (1 - smooth(0.3, 0.85, s.night));
  const tint = (x, y, [r, g, b], k) => {
    if (x < 0 || y < 0 || x >= BW || y >= BH) return;
    const i = y * BW + x;
    px[i] = toward(px[i], r, g, b, k);
  };

  function paintSky(s) {
    const dim = 1 - 0.3 * s.eat * (1 - s.drain);
    const dusk = duskOf(s);
    const dark = smooth(0.25, 1, s.night);
    for (let ring = 0; ring < SKY_RINGS; ring++) {
      // The color leaves from around the sun outward.
      const k = smooth(0, 1, clamp(s.drain * 1.9 - (ring / SKY_RINGS) * 0.9, 0, 1));
      for (let b = 0; b < SKY_BANDS; b++) {
        const a = mix(mix(daySky[b], dawnSky[b], dusk), nightSky[b], dark);
        const z = deadSky[b];
        skyLut[ring * SKY_BANDS + b] = u32(
          (a[0] * dim + (z[0] - a[0] * dim) * k) | 0,
          (a[1] * dim + (z[1] - a[1] * dim) * k) | 0,
          (a[2] * dim + (z[2] - a[2] * dim) * k) | 0,
        );
      }
    }
    const end = Math.min(BH, horizon + 6) * BW;
    for (let i = 0; i < end; i++) px[i] = skyLut[skyMap[i]];
  }

  /**
   * The sun, whole to hollow. Whole: a cream disc in a pale halo. The black grows from
   * its middle, never quite round while it feeds, and leaves a ring; then the ring burns.
   */
  function paintSun(disc, s, t) {
    const { r } = disc.at;
    const lit = 1 - s.drain;
    const hole = s.eat * (r - Math.max(2.4, r * 0.09));
    const ragged = 2.2 * Math.min(1, s.eat * 6) * smooth(1, 0.82, s.eat);
    // The fire, by direction: a few long streamers, and fine rays that shimmer in them.
    const fire = s.drain * (0.86 + s.flare * 0.5);
    for (let k = 0; k < TURN; k++) {
      const a = (k / TURN) * Math.PI * 2;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      edges[k] =
        hole + (ragged ? (noise.n2(ca * 2.3 + 5, sa * 2.3 + t * 0.7) - 0.5) * 2 * ragged : 0);
      const long = noise.n2(ca * 1.7 + 11, sa * 1.7 + 3 + t * 0.16);
      const fine = noise.n2(k * 0.31, t * 1.1 + 40);
      const ray = noise.n2(k * 0.083 + 60, t * 0.4);
      rays[k] =
        r * (0.1 + long * long * 0.62 + s.flare * 0.34 * long) * (0.42 + ray * 0.8 + fine * 0.34);
    }
    const span = Math.min(disc.span, r * (lit > 0.02 ? 3.5 : 2.6 + s.flare * 1.3));
    const y0 = Math.max(0, disc.at.y - Math.ceil(span));
    const y1 = Math.min(BH - 1, disc.at.y + Math.ceil(span));
    const x0 = Math.max(0, disc.at.x - Math.ceil(span));
    const x1 = Math.min(BW - 1, disc.at.x + Math.ceil(span));
    const halo = Math.exp(-2.5 / 0.72);
    const black = u32(VOID[0], VOID[1], VOID[2]);
    const cream = u32(CREAM[0], CREAM[1], CREAM[2]);
    for (let y = y0; y <= y1; y++)
      for (let x = x0; x <= x1; x++) {
        const m = (y - disc.at.y + disc.half) * disc.size + (x - disc.at.x + disc.half);
        const d = disc.far[m];
        if (d > span) continue;
        const i = y * BW + x;
        const k = disc.way[m];
        if (d <= r) {
          const edge = edges[k];
          if (d < edge) px[i] = black;
          else {
            // The rim nearest the black is hottest once it is only a ring.
            const heat = s.eat * smooth(2.6, 0, d - edge) * 0.5 * (0.4 + s.drain * 0.6);
            px[i] = toward(cream, FIRE[0], FIRE[1], FIRE[2], heat);
          }
          continue;
        }
        const b = bayer(x, y);
        const away = d - r;
        if (lit > 0.02 && away < r * 2.5) {
          const v = ((Math.exp(-away / (r * 0.72)) - halo) / (1 - halo)) * lit * (1 - s.eat * 0.45);
          const q = Math.floor(v * 6 + b) / 6;
          if (q > 0) px[i] = toward(px[i], CREAM[0], CREAM[1], CREAM[2], Math.min(0.92, q));
        }
        if (fire > 0.02) {
          // Gone before the edge of what is drawn: a cut there reads as a dark wall.
          const burn = fire * smooth(span, span * 0.62, d);
          const v = Math.exp(-away / rays[k]) * burn;
          const glow = Math.exp(-away / (r * (0.5 + s.flare * 0.35))) * burn;
          if (glow > b * 1.5 + 0.06) px[i] = toward(px[i], COAL[0], COAL[1], COAL[2], 0.42);
          if (v > 0.66 + b * 0.24) px[i] = toward(px[i], CREAM[0], CREAM[1], CREAM[2], 0.86);
          else if (v > 0.22 + b * 0.34) px[i] = toward(px[i], FIRE[0], FIRE[1], FIRE[2], 0.84);
          else if (v > 0.05 + b * 0.2) px[i] = toward(px[i], COAL[0], COAL[1], COAL[2], 0.8);
        }
      }
  }

  /** A pale column from the ring of stones to the sun, thickening as it climbs. */
  function paintColumn(s, t) {
    if (s.column <= 0.01) return;
    const foot = stoneY - 2;
    const goal = sun.y + Math.round(sun.r * (s.eat > 0.05 ? s.eat * 0.86 : 1));
    const top = Math.round(foot - (foot - goal) * s.column);
    for (let y = foot; y >= top; y--) {
      const up = (foot - y) / Math.max(1, foot - goal);
      const pulse = 0.72 + 0.28 * Math.sin((y + t * 70) / 9);
      const half = 5 + Math.round(up * 2);
      for (let dx = -half; dx <= half; dx++) {
        const v = (1 - Math.abs(dx) / (half + 1)) ** 2 * pulse;
        if (dx === 0) tint(stoneX, y, PALE, 0.9);
        else if (v > bayer(stoneX + dx, y + Math.floor(t * 18)) * 0.95)
          tint(stoneX + dx, y, Math.abs(dx) < 2 ? PALE : UNLIGHT, 0.62);
      }
    }
  }

  function paintLand(s, t) {
    // The daylit land darkens as the sun is eaten; the broken one breathes.
    const dim = 1 - 0.42 * s.eat;
    const grey = 0.34 * s.eat;
    const dusk = duskOf(s);
    const live = palettes.day.map((c, i) => mix(c, palettes.dawn[i], dusk));
    fill(lut.dawn, live, (c) => {
      const [r, g, b] = s.night > 0 ? mix(c, byNight(c), s.night) : c;
      const l = 0.3 * r + 0.59 * g + 0.11 * b;
      return [
        (r + (l - r) * grey) * dim,
        (g + (l - g) * grey) * dim,
        (b + (l - b) * grey) * (dim + 0.05),
      ];
    });
    fill(lut.dawnShade, palettes.dawn, ([r, g, b]) => [r * 0.3, g * 0.28, b * 0.42]);
    const breath = still ? 0.5 : 0.5 + 0.5 * Math.sin(t * 1.7);
    fill(lut.apart, palettes.apart, (c) => {
      const k = 1 + glowOf(c) * (0.06 + breath * 0.24);
      return [c[0] * k, c[1] * (1 + (k - 1) * 0.5), c[2] * k];
    });
    const front = 46;
    const wave = s.wave * (255 + front + 2) - 1;
    const crack = s.crack * (255 + 18) - 1;
    for (let y = landTop; y < BH; y++) {
      // The margin the shake shows below the plate is the plate's last rows, mirrored.
      const row = y - landTop < LH ? y - landTop : 2 * LH - 1 - (y - landTop);
      let i = row * BW;
      let o = y * BW;
      let p = row * LW + cropX;
      for (let x = 0; x < BW; x++, i++, o++, p++) {
        const a = arrive[i];
        if (a > wave) {
          const c = land.dawn.px[p];
          if (c) px[o] = lut.dawn[c];
          continue;
        }
        if (a > wave - front) {
          // Inside the front: the shadow's own dark, then the drained country behind it.
          const c = wave - a < front * 0.34 ? land.dawn.px[p] : land.hollow.px[p];
          if (c) px[o] = wave - a < front * 0.34 ? lut.dawnShade[c] : lut.hollowShade[c];
          continue;
        }
        const k = breaks[i];
        if (k > crack) {
          const c = land.hollow.px[p];
          if (c) px[o] = lut.hollow[c];
        } else {
          const c = land.apart.px[p];
          if (c) px[o] = k > crack - 18 && s.crack < 1 ? lut.apartFlash[c] : lut.apart[c];
        }
      }
    }
    if (s.stir > 0.01) heave(s, t);
  }

  /** What they fed turns over: the ground around the stones swells, slides and settles.
   *  It lifts what is painted there already (rows are read from below, so nothing is read
   *  twice), whichever of the plates that is. */
  function heave(s, t) {
    const slow = still ? 0.8 : t * 0.9;
    const half = Math.min(150, W * 0.46);
    for (let y = -9; y < 52; y++)
      for (let dx = -half; dx <= half; dx++) {
        const x = Math.round(stoneX + dx);
        const far = Math.exp(-((dx / (half * 0.46)) ** 2)) * Math.exp(-(((y - 12) / 17) ** 2));
        const roll = 0.62 + 0.38 * Math.sin(dx / 23 - slow * 1.6);
        const lift = Math.round(s.stir * 7.5 * far * roll);
        if (lift < 1) continue;
        const from = y + lift;
        if (from < 0 || from >= LH || x < 0 || x >= BW || from + landTop >= BH) continue;
        put(x, y + landTop, px[(from + landTop) * BW + x]);
        // Unlight leaks where the ground is stretched thinnest.
        const seam = noise.n2(dx / 9 - slow * 0.4, from / 2.6);
        if (y > 13 && seam > 0.6 && bayer(x, y) < (seam - 0.5) * 3 * far * s.stir)
          tint(x, y + landTop, UNLIGHT, 0.6);
      }
  }

  /** The lights between the stones, and the ring they close into. */
  function paintStones(s, t) {
    if (s.light > 0.01) {
      for (const l of lights) {
        const flick = still ? 0.8 : noise.n1(t * 3.4 + l.beat);
        const v = s.light * (0.35 + flick * 0.8);
        if (v < 0.42) continue;
        const x = stoneX + l.x;
        const y = stoneY + l.y;
        tint(x, y, PALE, Math.min(1, v + 0.2));
        tint(x, y - 1, PALE, v * 0.8);
        for (const [dx, dy] of [[-1, 0], [1, 0], [0, 1], [0, -2]]) tint(x + dx, y + dy, UNLIGHT, v * 0.6); // prettier-ignore
        // and in the water below
        for (let d = 7; d < 15; d += 2)
          if (bayer(x + d, y + Math.floor(t * 5)) < v * 0.6) tint(x, y + d, UNLIGHT, 0.45);
      }
      // A low glow over the island.
      for (let dy = -9; dy <= 7; dy++)
        for (let dx = -52; dx <= 52; dx++) {
          const v = Math.exp(-((dx / 26) ** 2) - (dy / 4.6) ** 2) * s.light * (0.5 + s.ring * 0.5);
          if (v > bayer(stoneX + dx, stoneY + dy) * 0.9 + 0.08)
            tint(stoneX + dx, stoneY + dy, UNLIGHT, 0.3);
        }
    }
    if (s.ring > 0.01) {
      const rx = 32;
      const ry = 4.6;
      const steps = 220;
      for (let i = 0; i <= steps * s.ring; i++) {
        // Both ends run from the far side and meet in front.
        for (const side of [1, -1]) {
          const a = -Math.PI / 2 + side * (i / steps) * Math.PI;
          const x = Math.round(stoneX + Math.cos(a) * rx);
          const y = Math.round(stoneY + 1 + Math.sin(a) * ry);
          tint(x, y, PALE, 0.95);
          if (i % 3 === 0) tint(x, y - 1, UNLIGHT, 0.7);
          if (i % 4 === 0) tint(x, y + 1, UNLIGHT, 0.55);
        }
      }
    }
  }

  function paintGlints(s, t) {
    const wave = s.wave * 303 - 1;
    for (const g of glints) {
      const v = still ? 0.4 : 0.5 + 0.5 * Math.sin(t * g.pace + g.beat);
      if (v < 0.62) continue;
      if (arrive[g.at] > wave)
        tint(g.x, g.y, s.night > 0.5 ? STARLIGHT : BONE, (v - 0.5) * (1 - s.eat * 0.7) * (1 - s.night * 0.55)); // prettier-ignore
      else if (breaks[g.at] > s.crack * 273 - 1 && Math.abs(g.x - stoneX) < 26)
        tint(g.x, g.y, s.flare > 0.1 ? FIRE : PALE, (v - 0.5) * 0.7);
    }
  }

  function paintBirds(s) {
    if (s.birds <= 0 || s.birds >= 1) return;
    const dark = u32(28, 24, 40);
    for (const b of birds) {
      const f = (s.birds - b.late) / (1 - b.late);
      if (f <= 0) continue;
      const x = Math.round(b.x + b.vx * f * (0.5 + f * 0.9));
      const y = Math.round(b.y + b.vy * f * (1.5 - f * 0.5));
      const up = Math.sin(f * 26 * (b.flap / 6) + b.beat) > 0;
      put(x, y, dark);
      put(x - 1, y - (up ? 1 : 0), dark);
      put(x + 1, y - (up ? 1 : 0), dark);
      if (f < 0.75) {
        put(x - 2, y - (up ? 2 : -1), dark);
        put(x + 2, y - (up ? 2 : -1), dark);
      }
    }
  }

  function paintDust(s, t) {
    if (still || s.quake < 0.1) return;
    for (const d of dust) {
      const f = (t * 0.8 + d.beat) % 1;
      if (d.beat > s.quake) continue;
      const y = Math.round(d.y - f * d.rise);
      const c = s.wave > 0.6 ? PALE : BONE;
      const k = 0.3 * (1 - f);
      tint(Math.round(d.x + f * 3), y, c, k);
      tint(Math.round(d.x + f * 3) + 1, y, c, k * 0.7);
      if (f > 0.35) tint(Math.round(d.x + f * 3), y - 1, c, k * 0.7);
    }
  }

  /** Ash, drawn up toward the ring. */
  function paintMotes(s, t, at) {
    if (still || s.drain < 0.4) return;
    const k = (s.drain - 0.4) / 0.6;
    for (const m of motes) {
      const y = BH - ((BH - m.y + t * m.pace) % BH);
      const pull = clamp(1 - Math.abs(y - at.y) / BH, 0, 1);
      const x = m.x + Math.sin(t * 0.6 + m.sway) * 5 + (at.x - m.x) * 0.22 * pull;
      if (Math.hypot(x - at.x, y - at.y) < at.r + 2) continue; // gone into it
      tint(Math.round(x), Math.round(y), PALE, 0.42 * k);
      if (m.size > 1) tint(Math.round(x) + 1, Math.round(y), PALE, 0.26 * k);
    }
  }

  /** One figure; its cloth follows the wind by moving where each pixel is read from. */
  function paintFigure(f, x0, y0, { cold, wind, bias, t, rim, dark = 0, seen = 1 }) {
    for (let i = 0; i < f.palette.length; i++) {
      const a = dark > 0 ? mix(f.palette[i], f.dark[i], dark) : f.palette[i];
      const b = f.cold[i];
      f.table[i + 1] = u32(
        clamp(a[0] + (b[0] - a[0]) * cold, 0, 255) | 0,
        clamp(a[1] + (b[1] - a[1]) * cold, 0, 255) | 0,
        clamp(a[2] + (b[2] - a[2]) * cold, 0, 255) | 0,
      );
    }
    const { w, h, px: src, pull, across, table } = f;
    const reachX = 8; // cloth may leave its box by this much
    for (let y = -4; y < h + 4; y++) {
      const py = y + y0;
      if (py < 0 || py >= BH) continue;
      const sy = clamp(y, 0, h - 1);
      for (let x = -reachX; x < w + reachX; x++) {
        const pxX = x + x0;
        if (pxX < 0 || pxX >= BW) continue;
        const sx = clamp(x, 0, w - 1);
        const p = pull[sy * w + sx];
        let fx = x;
        let fy = y;
        if (p > 0) {
          if (across[sy * w + sx]) {
            fy = Math.round(y - p * wind * Math.sin(x / 13 - t * 5.2 + y / 40));
            fx = Math.round(x - p * wind * 0.4 * Math.sin(x / 19 - t * 3.1));
          } else fx = Math.round(x - p * (bias + wind * Math.sin(t * 2.3 + y / 17 + f.beat)));
        }
        if (fx < 0 || fy < 0 || fx >= w || fy >= h) continue;
        const c = src[fy * w + fx];
        if (!c) continue;
        if (seen < 1 && bayer(fx, fy) >= seen) continue;
        const i = py * BW + pxX;
        px[i] = table[c];
        if (rim > 0) {
          const open =
            fy === 0 ||
            !src[(fy - 1) * w + fx] ||
            (fx > 0 && !src[fy * w + fx - 1] && fy < h * 0.6);
          if (open) px[i] = toward(px[i], 255, 206, 150, rim);
        }
      }
    }
  }

  /** Their shadows fall toward us, away from the sun; with no light there is only a pool. */
  function paintShadow(f, s) {
    const long = Math.round(26 * (1 - s.drain * 0.7) * (1 - s.night));
    for (let d = 0; d < long; d++) {
      const y = f.y + f.h - 3 + d;
      if (y >= BH) break;
      const sy = Math.max(0, f.h - 1 - Math.round((d / long) * f.h * 0.9));
      for (let x = 0; x < f.w; x++)
        if (f.px[sy * f.w + x] && bayer(x + f.x, y) > 0.18 + (d / long) * 0.4)
          tint(x + f.x, y, VOID, 0.36);
    }
  }

  function paintThread(s, t) {
    if (s.thread <= 0) return;
    const n = Math.floor(threadPath.length * s.thread);
    for (let i = 0; i < n; i++) {
      const [x, y] = threadPath[i];
      const shine = Math.sin(i / 7 - t * 9) > 0.72;
      put(x, y, shine ? u32(BONE[0], BONE[1], BONE[2]) : u32(GOLD[0], GOLD[1], GOLD[2]));
      if (i % 2 === 0) tint(x + 1, y, GOLD, 0.35);
      if (i % 3 === 0) tint(x, y + 1, GOLD, 0.35);
    }
    const head = threadPath[Math.min(threadPath.length - 1, n)];
    if (s.thread < 1)
      for (let d = 1; d <= 4; d++)
        for (const [dx, dy] of [[d, 0], [-d, 0], [0, d], [0, -d]]) tint(head[0] + dx, head[1] + dy, BONE, 1 - d * 0.2); // prettier-ignore
  }

  function paintStars(s, t) {
    if (s.night < 0.35) return;
    const k = smooth(0.35, 1, s.night);
    for (const star of stars) {
      const v = star.bright * (still ? 0.8 : 0.62 + 0.38 * Math.sin(t * star.pace + star.beat));
      tint(star.x, star.y, STARLIGHT, v * k);
    }
  }

  /** The campfire, in the gap between them, and what it lights. */
  const hearth = { x: (W >> 1) + ox + 4, y: Math.min(BH - 8, L.feet + oy + 5) };
  function paintFirelight(s, t) {
    if (s.fire <= 0.01) return;
    const live = still ? 1 : 0.9 + 0.1 * noise.n1(t * 7);
    const rx = 118 * live;
    const ry = 40 * live;
    for (let y = Math.max(landTop + 8, Math.round(hearth.y - ry)); y < BH; y++)
      for (let x = Math.max(0, Math.round(hearth.x - rx)); x < Math.min(BW, hearth.x + rx); x++) {
        const v = 1 - Math.hypot((x - hearth.x) / rx, (y - hearth.y) / ry);
        if (v <= 0) continue;
        const q = Math.floor(v * 6 + bayer(x, y)) / 6;
        if (q > 0) tint(x, y, FLAME[2], Math.min(0.5, q * 0.52) * s.fire);
      }
  }
  function paintFire(s, t) {
    if (s.fire <= 0.01) return;
    const { x, y } = hearth;
    for (let dx = -9; dx <= 9; dx++)
      for (let dy = 0; dy < 3; dy++)
        if (Math.abs(dx) + dy * 2 < 11)
          put(x + dx, y + dy, (dx + dy) & 2 ? u32(32, 20, 26) : u32(64, 39, 44));
    for (let dx = -7; dx <= 7; dx++) {
      const wide = 1 - Math.abs(dx) / 8;
      const lick = still ? 0.72 : 0.5 + 0.5 * noise.n2(dx * 0.42 + 9, t * 3.1);
      const tall = Math.round((4 + 21 * wide * wide) * lick * s.fire);
      const lean = still ? 0 : (noise.n1(t * 1.9) - 0.5) * 5;
      for (let h = 0; h < tall; h++) {
        const up = h / Math.max(1, tall);
        const heat = clamp((1 - up) * (0.45 + wide * 0.75), 0, 0.999);
        const c = FLAME[Math.floor(heat * FLAME.length)];
        put(Math.round(x + dx + lean * up * up), y - h, u32(c[0], c[1], c[2]));
      }
    }
    if (still) return;
    for (const spark of sparks) {
      const f = (t * spark.pace + spark.late) % 1;
      if (f > 0.9) continue;
      const c = FLAME[f < 0.35 ? 3 : 2];
      tint(Math.round(x + spark.drift * f), Math.round(y - 18 - f * 62), c, (1 - f) * s.fire);
    }
  }

  function paintFens(s, t) {
    paintSky(s);
    paintStars(s, t);
    // It sets behind the far country, and comes up again there.
    day.at = { ...sun, y: sun.y + Math.round(s.night * (horizon - sun.y + sun.r * 3.6)) };
    if (s.night < 0.98) paintSun(day, s, t);
    paintColumn(s, t);
    paintLand(s, t);
    paintGlints(s, t);
    paintStones(s, t);
    paintBirds(s);
    paintMotes(s, t, sun);
    const cold = smooth(0.8, 1, s.wave);
    const wind = 0.42 + s.gust * 1.25;
    for (const f of group) paintShadow(f, s);
    paintFirelight(s, t);
    const glow = s.fire * s.night * 0.55;
    for (const f of group) {
      const here = f.name === 'sera' || f.name === 'tamsin' ? s.met : 1;
      if (here <= 0) continue;
      // Out of the dark beside them, or back into it.
      const from = Math.round((1 - here) * 34);
      paintFigure(f, f.x + from, f.y, {
        cold,
        wind,
        bias: s.gust * 1.4,
        t,
        rim: Math.max(cold * (0.3 + s.flare * 0.4), glow),
        dark: s.night,
        seen: smooth(0, 0.6, here),
      });
    }
    paintFire(s, t);
    paintDust(s, t);
    paintThread(s, t);
  }

  // The ridge: he stands before the ring, closer than anyone could be to see him.
  const RIDGE = { eat: 1, drain: 1, flare: 0 }; // hollow and burning, whatever the fens do
  const crest = [0, 1].map((k) =>
    Float32Array.from({ length: BW }, (_, x) => {
      const away = Math.abs(x - BW * 0.5) / BW;
      const n = noise.ridge1(x / (90 - k * 34) + k * 7 + 3, 4);
      return H * (L.tall ? 0.665 : 0.9) + k * H * 0.05 - n * 30 - away * (k ? 34 : 60) + oy;
    }),
  );
  const crestTone = [u32(58, 34, 74), u32(31, 20, 44)];
  const crestEdge = [u32(112, 70, 124), u32(84, 52, 96)];
  function paintRidge(s, t) {
    const slide = Math.round(s.near * 9);
    RIDGE.flare = 0.12 + (still ? 0 : 0.08 * Math.sin(t * 1.3));
    for (let y = 0; y < BH; y++) {
      const band = clamp(y / (H * (L.tall ? 0.7 : 0.95)), 0, 1) * (SKY_BANDS - 1);
      for (let x = 0; x < BW; x++) {
        const b = deadSky[clamp(Math.floor(band + bayer(x, y)), 0, SKY_BANDS - 1)];
        px[y * BW + x] = u32(b[0], b[1], b[2]);
      }
    }
    const at = { x: L.ridge.sun.x + ox, y: L.ridge.sun.y + oy + slide, r: L.ridge.sun.r };
    ridgeSun ||= discOf(at, at.r * 2.4);
    ridgeSun.at = at;
    paintSun(ridgeSun, RIDGE, t);
    for (let k = 0; k < 2; k++)
      for (let x = 0; x < BW; x++) {
        const top = Math.round(crest[k][x] + slide * (k ? 0.2 : 0.55));
        for (let y = Math.max(0, top); y < BH; y++)
          px[y * BW + x] = y - top < 1 + k ? crestEdge[k] : crestTone[k];
      }
    paintMotes(RIDGE, t, at);
    if (paleMan) {
      const x0 = Math.round(L.ridge.man.x - paleMan.w * 0.42) + ox;
      const y0 = L.ridge.man.top + oy - Math.round(s.near * 3);
      paintFigure(paleMan, x0, y0, { cold: 0, wind: 0.95, bias: 0, t, rim: 0.4 });
      // His rock goes down into the dark of the ridge.
      const foot = y0 + paleMan.h;
      for (let y = foot - 44; y < Math.min(BH, foot); y++)
        for (let x = x0 - 2; x < x0 + paleMan.w + 2; x++)
          if (x >= 0 && x < BW && (y - foot + 44) / 38 > bayer(x, y)) put(x, y, crestTone[1]);
    }
  }

  // The watch: a long way off across the hills, by day. Made when it is first shown.
  const WHOLE = { eat: 0, drain: 0, flare: 0 };
  const makeWatch = () => {
    const { man, sun: low } = L.watch;
    const at = { x: low.x + ox, y: low.y + oy, r: low.r };
    const hill = (k) =>
      Float32Array.from({ length: BW }, (_, x) => {
        const off = (x - ox - man.x) / W;
        const rough = noise.ridge1(x / (64 - k * 12) + k * 9 + 4, 4);
        // The far crest climbs to where he stands.
        if (k === 0) {
          const near = Math.exp(-(((x - ox - man.x) / (man.h * 0.45)) ** 2)); // level under his feet
          const climb = H * 0.11 * (1 - Math.exp(-((off / 0.24) ** 2)));
          return man.foot + climb - (rough - 0.4) * 16 * (1 - near) + oy;
        }
        return man.foot + H * (k === 1 ? 0.15 : 0.27) - rough * (20 + k * 8) + oy;
      });
    return {
      sun: discOf(at, at.r * 3.5),
      hills: [0, 1, 2].map(hill),
      far: paleMan && smaller(paleMan, man.h),
    };
  };
  let watching = null;
  const hillTone = [rgbOf('#5f5480'), rgbOf('#403660'), rgbOf('#1f1830')];
  const hillHaze = [rgbOf('#8f7f9c'), rgbOf('#5b4d78'), rgbOf('#1f1830')];
  const hillEdge = [rgbOf('#f0c69a'), rgbOf('#85709a'), rgbOf('#3f3158')];
  function paintWatch(s, t) {
    watching ||= makeWatch();
    for (let y = 0; y < BH; y++) {
      const band = clamp(y / (L.watch.man.foot + H * 0.1), 0, 1) * (SKY_BANDS - 1);
      for (let x = 0; x < BW; x++) {
        const b = dawnSky[clamp(Math.floor(band + bayer(x, y)), 0, SKY_BANDS - 1)];
        px[y * BW + x] = u32(b[0], b[1], b[2]);
      }
    }
    paintSun(watching.sun, WHOLE, t);
    if (watching.far) {
      const { far } = watching;
      const x0 = L.watch.man.x - Math.round(far.w * 0.42) + ox;
      // The crest is drawn over the foot of his rock.
      const y0 = L.watch.man.foot - Math.round(far.h * 0.93) + oy;
      paintFigure(far, x0, y0, { cold: 0, wind: 0.5, bias: 0, t, rim: 0.3 });
    }
    const under = (x) => Math.abs(x - ox - L.watch.man.x) < L.watch.man.h * 0.5;
    // The nearer a hill is, the more the slow camera moves it; haze lies at the foot of each.
    watching.hills.forEach((top, k) => {
      const sink = Math.round(s.near * k * 4);
      const tone = hillTone[k];
      const haze = hillHaze[k];
      for (let x = 0; x < BW; x++) {
        const y0 = Math.round(top[x]) + sink;
        for (let y = Math.max(0, y0); y < BH; y++) {
          const d = y - y0;
          const c =
            d < 1 && !(k === 0 && under(x))
              ? hillEdge[k]
              : bayer(x, y) < clamp(d / (H * 0.2), 0, 0.9)
                ? haze
                : tone;
          px[y * BW + x] = u32(c[0], c[1], c[2]);
        }
      }
    });
  }

  return {
    layout: L,
    render(ctx, timeMs) {
      const s = state();
      const t = still ? 3 : timeMs / 1000;
      if (shownShot !== null && s.shot !== shownShot) {
        before.set(px);
        dissolving = true;
      }
      shownShot = s.shot;
      if (s.shot === 'fens') paintFens(s, t);
      else if (s.shot === 'watch') paintWatch(s, t);
      else paintRidge(s, t);
      // A cut is a short dissolve, pixel by pixel.
      const cut = s.sinceCut / 420;
      if (dissolving && cut < 1) {
        for (let y = 0; y < BH; y++)
          for (let x = 0; x < BW; x++) {
            const i = y * BW + x;
            out[i] = bayer(x, y) < cut ? px[i] : before[i];
          }
      } else {
        dissolving = false;
        out.set(px);
      }
      bctx.putImageData(image, 0, 0);
      let sx = 0;
      let sy = 0;
      if (!still && s.quake > 0.02) {
        const [a, b] = shakes[Math.floor(timeMs / 42) % shakes.length];
        sx = Math.round(a * s.quake * 3.4);
        sy = Math.round(b * s.quake * 4.4);
      }
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(canvas, sx - ox, sy - oy);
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

/** A figure `h` pixels tall: each of its pixels is the color most of what it covers has. */
function smaller(f, h) {
  const k = f.h / h;
  const w = Math.max(1, Math.round(f.w / k));
  const px = new Uint8Array(w * h);
  const pull = new Float32Array(w * h);
  const across = new Uint8Array(w * h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const votes = new Map();
      for (let sy = Math.floor(y * k); sy < Math.min(f.h, (y + 1) * k); sy++)
        for (let sx = Math.floor(x * k); sx < Math.min(f.w, (x + 1) * k); sx++) {
          const c = f.px[sy * f.w + sx];
          votes.set(c, (votes.get(c) || 0) + 1);
        }
      const clear = votes.get(0) || 0;
      votes.delete(0);
      const drawn = [...votes.values()].reduce((a, b) => a + b, 0);
      if (drawn > clear) px[y * w + x] = [...votes].sort((a, b) => b[1] - a[1])[0][0];
      const m = Math.min(f.h - 1, Math.round(y * k)) * f.w + Math.min(f.w - 1, Math.round(x * k));
      pull[y * w + x] = f.pull[m];
      across[y * w + x] = f.across[m];
    }
  return { ...f, w, h, px, pull, across };
}

/** Step `i` of SKY_BANDS from a ramp of any length. */
function sampleRamp(ramp, i) {
  return ramp[Math.round((i / (SKY_BANDS - 1)) * (ramp.length - 1))];
}
