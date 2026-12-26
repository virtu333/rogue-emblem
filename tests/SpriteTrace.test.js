import { describe, it, expect } from 'vitest';
import { Raster } from '../tools/art/sprite-trace/lib/raster.mjs';
import {
  recoverGrid,
  edgeProfile,
  estimatePitch,
  autocorr,
  pitchFromAutocorr,
} from '../tools/art/sprite-trace/lib/grid.mjs';
import { splitFigures } from '../tools/art/sprite-trace/lib/figures.mjs';
import { traceNative } from '../tools/art/sprite-trace/lib/trace.mjs';
import { render } from '../tools/art/sprite-trace/lib/render.mjs';
import { paletteFor, unlightGrade } from '../tools/art/sprite-trace/lib/treat.mjs';
import { BIBLE_RAMPS, rampFromSamples } from '../tools/art/sprite-trace/lib/ramps.mjs';
import { rgbToLab } from '../tools/art/sprite-trace/lib/color.mjs';
import { SLOT } from '../tools/art/sprite-trace/lib/slots.mjs';
import { KINDS, footRow, textureSize, fitScale } from '../tools/art/sprite-trace/lib/place.mjs';
import { idleFrames, weaponOf } from '../tools/art/sprite-trace/lib/motion.mjs';
import { packAtlas } from '../tools/art/sprite-trace/lib/atlas.mjs';
import { rollIdentity, hashString, addHeadband } from '../tools/art/sprite-trace/lib/identity.mjs';
import { removeDust } from '../tools/art/sprite-trace/lib/cleanup.mjs';
import { fewColours } from '../tools/art/sprite-trace/lib/fewColours.mjs';
import { paint } from '../tools/art/sprite-trace/lib/paint.mjs';
import { IndexedSprite } from '../tools/art/sprite-trace/lib/indexed.mjs';

// --- synthetic fixtures ---------------------------------------------------------

function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Blocky native pixel art: coloured rectangles on transparency, 1 px dark outline. */
function nativeArt(w, h, seed = 1) {
  const r = new Raster(w, h);
  const rand = rng(seed);
  const palette = [
    [60, 90, 150],
    [200, 150, 110],
    [120, 70, 40],
    [220, 220, 230],
    [160, 40, 50],
    [230, 190, 70],
  ];
  r.fillRect(2, 1, w - 4, h - 2, [30, 30, 40, 255]);
  r.fillRect(3, 2, w - 6, h - 4, palette[0]);
  for (let k = 0; k < 14; k++) {
    const x = 3 + Math.floor(rand() * (w - 8)),
      y = 2 + Math.floor(rand() * (h - 6));
    const c = palette[Math.floor(rand() * palette.length)];
    r.fillRect(x, y, 1 + Math.floor(rand() * 4), 1 + Math.floor(rand() * 4), c);
  }
  // pixel-level shading clusters, as drawn sprites have
  for (let y = 2; y < h - 2; y++)
    for (let x = 3; x < w - 3; x++)
      if (rand() < 0.3) {
        const c = r.get(x, y);
        r.set(x, y, [c[0] * 0.75, c[1] * 0.75, c[2] * 0.75, 255].map(Math.round));
      }
  return r;
}

/**
 * Fake pixel art: each native pixel drawn as a block of `px` x `py` screen pixels
 * (non-integer pitch, so blocks alternate in size) with blended edges, the way image
 * models draw "pixel art".
 */
function fakePixels(native, px, py, { blend = 0.18 } = {}) {
  const W = Math.round(native.w * px),
    H = Math.round(native.h * py);
  const out = new Raster(W, H);
  for (let Y = 0; Y < H; Y++)
    for (let X = 0; X < W; X++) {
      const sx = (X + 0.5) / px,
        sy = (Y + 0.5) / py;
      const ix = Math.min(native.w - 1, Math.floor(sx)),
        iy = Math.min(native.h - 1, Math.floor(sy));
      let c = native.get(ix, iy);
      const fx = sx - ix,
        fy = sy - iy;
      // soften block edges toward the neighbour (resampling blur)
      const nx = fx < blend ? ix - 1 : fx > 1 - blend ? ix + 1 : ix;
      const ny = fy < blend ? iy - 1 : fy > 1 - blend ? iy + 1 : iy;
      if ((nx !== ix || ny !== iy) && native.inside(nx, ny)) {
        const d = native.get(nx, ny);
        c = c.map((v, k) => Math.round(v * 0.55 + d[k] * 0.45));
      }
      out.set(X, Y, c);
    }
  return out;
}

function matchRatio(a, b, tol = 6) {
  if (a.w !== b.w || a.h !== b.h) return 0;
  let same = 0;
  for (let i = 0; i < a.w * a.h; i++) {
    const o = i * 4;
    const ta = a.d[o + 3] > 0,
      tb = b.d[o + 3] > 0;
    if (!ta && !tb) same++;
    else if (ta && tb) {
      const d = Math.max(...[0, 1, 2].map((k) => Math.abs(a.d[o + k] - b.d[o + k])));
      if (d <= tol) same++;
    }
  }
  return same / (a.w * a.h);
}

// --- grid recovery ----------------------------------------------------------------

describe('grid recovery', () => {
  it('recovers native pixels from square fake pixels with a non-integer pitch', () => {
    const native = nativeArt(24, 30, 3);
    const fake = fakePixels(native, 6.4, 6.4);
    const res = recoverGrid(fake);
    expect(res.mode).toBe('grid');
    expect(res.pitch.x).toBeGreaterThan(6.1);
    expect(res.pitch.x).toBeLessThan(6.7);
    const b = res.native.alphaBounds(0);
    const got = res.native.crop(b.x, b.y, b.width, b.height);
    const want = native.crop(2, 1, native.w - 4, native.h - 2);
    expect([got.w, got.h]).toEqual([want.w, want.h]);
    // structure exact; colours: blended block edges may shift a shade on a few pixels
    expect(matchRatio(got, want, 40)).toBeGreaterThan(0.97);
    expect(matchRatio(got, want, 6)).toBeGreaterThan(0.85);
  });

  it('keeps separate pitches when a sheet was resized anisotropically', () => {
    const native = nativeArt(20, 26, 7);
    const fake = fakePixels(native, 7.0, 5.4);
    const res = recoverGrid(fake);
    expect(res.pitch.x).toBeGreaterThan(6.6);
    expect(res.pitch.y).toBeLessThan(5.8);
    const b = res.native.alphaBounds(0);
    expect([b.width, b.height]).toEqual([native.w - 4, native.h - 2]);
  });

  it('estimates the pitch of a periodic edge profile and rejects a smooth one', () => {
    const periodic = Float64Array.from({ length: 300 }, (_, i) => (i % 7 === 0 ? 100 : 3));
    expect(estimatePitch(periodic).pitch).toBeCloseTo(7, 0);
    expect(estimatePitch(periodic).confidence).toBeGreaterThan(0.5);
    const smooth = Float64Array.from({ length: 300 }, (_, i) => 50 + 40 * Math.sin(i / 23));
    expect(pitchFromAutocorr(autocorr(smooth, 30)).confidence).toBeLessThan(0.25);
  });

  it('falls back to a quality downscale for continuous-tone illustrations', () => {
    const img = new Raster(160, 200);
    for (let y = 0; y < 200; y++)
      for (let x = 0; x < 160; x++)
        img.set(x, y, [
          Math.round(128 + 100 * Math.sin(x / 17 + y / 29)),
          Math.round(128 + 90 * Math.cos(y / 13)),
          Math.round(128 + 80 * Math.sin((x + y) / 31)),
          255,
        ]);
    expect(recoverGrid(img).mode).toBe('downscale');
  });

  it('edge profiles are deterministic and sized to the box', () => {
    const fake = fakePixels(nativeArt(12, 12, 5), 5, 5);
    const a = edgeProfile(fake, 'x');
    const b = edgeProfile(fake, 'x');
    expect(a.E.length).toBe(fake.w + 1);
    expect(Array.from(a.E)).toEqual(Array.from(b.E));
  });

  it('splits a sheet into figures along transparent gutters', () => {
    const sheet = new Raster(120, 40);
    sheet.fillRect(5, 5, 20, 30, [200, 0, 0, 255]);
    sheet.fillRect(50, 2, 18, 35, [0, 200, 0, 255]);
    sheet.fillRect(26, 20, 2, 2, [0, 0, 200, 255]); // a sword tip poking into the gutter
    sheet.fillRect(95, 8, 20, 28, [0, 0, 200, 255]);
    const figs = splitFigures(sheet, 3);
    expect(figs).toHaveLength(3);
    expect(figs[0]).toEqual({ x: 5, y: 5, width: 23, height: 30 });
    expect(figs[1].x).toBe(50);
    expect(figs[2].x).toBe(95);
  });
});

// --- tracing, palette and placement ------------------------------------------------

/** A small figure with known materials: hair cap, face, blue tunic, boots, a blade. */
function figureNative() {
  const r = new Raster(40, 64);
  const ink = [14, 12, 20, 255];
  r.fillRect(13, 2, 14, 60, ink); // silhouette outline block
  r.fillRect(14, 3, 12, 6, [110, 62, 40, 255]); // hair
  r.fillRect(15, 9, 10, 7, [226, 178, 136, 255]); // face
  r.set(21, 11, [20, 18, 26, 255]); // eye
  r.set(21, 12, [20, 18, 26, 255]);
  r.fillRect(14, 17, 12, 24, [58, 91, 164, 255]); // blue tunic
  r.fillRect(16, 25, 8, 3, [90, 128, 196, 255]); // tunic highlight
  r.fillRect(14, 42, 12, 19, [48, 44, 60, 255]); // trousers
  r.fillRect(14, 55, 12, 6, [120, 72, 44, 255]); // boots
  for (let k = 0; k < 16; k++) r.fillRect(26 + (k >> 1), 30 + k, 2, 1, [226, 230, 238, 255]); // blade
  return r;
}

describe('trace', () => {
  const recipe = { kind: 'infantry', main: 'blue', hair: 'brown', head: [0, 0, 1, 0.26] };

  it('is deterministic', () => {
    const a = traceNative(figureNative(), recipe);
    const b = traceNative(figureNative(), recipe);
    expect(Array.from(a.sprite.slot)).toEqual(Array.from(b.sprite.slot));
    expect(Array.from(a.sprite.shade)).toEqual(Array.from(b.sprite.shade));
    const ra = render(a.sprite, paletteFor(a, { faction: 'player' }));
    const rb = render(b.sprite, paletteFor(b, { faction: 'player' }));
    expect(Buffer.from(ra.d).equals(Buffer.from(rb.d))).toBe(true);
  });

  it('keeps the foot baseline, the texture size and the per-kind bounds', () => {
    for (const density of [1, 1.5, 2]) {
      const t = traceNative(figureNative(), recipe, { density });
      const img = render(t.sprite, { ramps: t.ramps });
      expect(img.w).toBe(textureSize(density));
      const b = img.alphaBounds(0);
      expect(b.y + b.height).toBe(footRow(density)); // lowest opaque row = footRow - 1
      expect(b.height).toBeLessThanOrEqual(Math.round(KINDS.infantry.maxH * density) + 1);
      expect(b.width).toBeLessThanOrEqual(Math.round(KINDS.infantry.maxW * density));
      // the body (not the weapon) is centred on the tile
      const body = t.sprite.bounds((s) => s !== SLOT.metal && s !== SLOT.wood);
      expect(Math.abs(body.x + body.width / 2 - img.w / 2)).toBeLessThanOrEqual(1);
    }
  });

  it('keeps the reviewed proportions when a sheet had non-square pixels', () => {
    const base = figureNative();
    const tall = base.resizeNearest(base.w, Math.round(base.h * 1.5)); // rows 1.5x too many
    // (both resized: a drawing copied 1:1 may stand up to 15% off its kind's height)
    const resized = { ...recipe, exact: false };
    const ta = traceNative(base, resized),
      tb = traceNative(tall, resized, { aspect: 1 / 1.5 });
    const a = render(ta.sprite, { ramps: ta.ramps }).alphaBounds(0);
    const b = render(tb.sprite, { ramps: tb.ramps }).alphaBounds(0);
    expect(Math.abs(a.width - b.width)).toBeLessThanOrEqual(2);
    expect(Math.abs(a.height - b.height)).toBeLessThanOrEqual(2);
  });

  it('fits the body height, not the weapon, to the kind', () => {
    // a tall lance must not shrink its wielder
    expect(fitScale(60, 40, 75, 'infantry', 1.5)).toBeCloseTo(49 / 60, 5);
    // ...unless the whole figure would leave the texture above the baseline
    expect(fitScale(60, 40, 90, 'infantry', 1.5)).toBeCloseTo(64 / 90, 5);
    // very wide figures respect the kind's max width
    expect(fitScale(60, 200, 60, 'infantry', 1.5)).toBeCloseTo(55 / 200, 5);
  });

  it("scales a broad body down to its kind's mass, never a slight one", () => {
    // mounted at D = 1.5: body 40 world px -> 58 px of fill under a 2 px outline
    const height = 58 / 100;
    // a slight horse (2000 native px of body at 0.58 is ~673 px, inside the budget)
    expect(fitScale(100, 70, 100, 'mounted', 1.5, 2, 2000)).toBeCloseTo(height, 5);
    // a broad one would cover ~1682 px: it shrinks until it covers the budget exactly
    const broad = fitScale(100, 70, 100, 'mounted', 1.5, 2, 5000);
    expect(broad).toBeLessThan(height);
    expect(5000 * broad * broad).toBeCloseTo(KINDS.mounted.mass * 1.5 * 1.5, 3);
    // no area given (a recipe with `mass: false`), no cap
    expect(fitScale(100, 70, 100, 'mounted', 1.5, 2)).toBeCloseTo(height, 5);
    // bosses carry no budget
    expect(KINDS.boss.mass).toBeUndefined();
  });

  it('segments the materials the treatments need', () => {
    const t = traceNative(figureNative(), recipe);
    const slots = new Set(t.sprite.slot);
    for (const s of [SLOT.hair, SLOT.skin, SLOT.main, SLOT.metal, SLOT.eye])
      expect(slots.has(s)).toBe(true);
  });

  it('faction and identity are ramp swaps of the same drawing', () => {
    const t = traceNative(figureNative(), recipe);
    const player = paletteFor(t, { faction: 'player' });
    const enemy = paletteFor(t, { faction: 'enemy' });
    const npc = paletteFor(t, { faction: 'npc' });
    expect(player.ramps[SLOT.main]).toEqual(BIBLE_RAMPS.steelCloth);
    expect(enemy.ramps[SLOT.main]).toEqual(BIBLE_RAMPS.lacquer);
    expect(npc.ramps[SLOT.main]).toEqual(BIBLE_RAMPS.verdigris);
    expect(paletteFor(t, { faction: 'player', keepMain: true }).ramps[SLOT.main]).toEqual(
      t.ramps[SLOT.main],
    );
    const recruit = paletteFor(t, {
      faction: 'player',
      identity: { hair: 'hairSilver', skin: 'skinDeep' },
    });
    expect(recruit.ramps[SLOT.hair]).toEqual(BIBLE_RAMPS.hairSilver);
    expect(recruit.ramps[SLOT.skin]).toEqual(BIBLE_RAMPS.skinDeep);
    // same silhouette in every state
    const a = render(t.sprite, player).alphaBounds(0);
    const b = render(t.sprite, enemy).alphaBounds(0);
    expect(a).toEqual(b);
    // every faction-cloth pixel of the player render is on the steel ramp: one of its five
    // colours, or a tone between two neighbours
    const img = render(t.sprite, player);
    const steel = BIBLE_RAMPS.steelCloth.map(rgbToLab);
    const offRamp = (lab) =>
      Math.min(
        ...steel.slice(1).map((to, k) => {
          const from = steel[k];
          const step = to.map((v, c) => v - from[c]);
          const along = step.reduce((a, v, c) => a + v * (lab[c] - from[c]), 0);
          const f = Math.max(0, Math.min(1, along / step.reduce((a, v) => a + v * v, 0)));
          return Math.hypot(...lab.map((v, c) => v - from[c] - step[c] * f));
        }),
      );
    let cloth = 0;
    for (let i = 0; i < t.sprite.w * t.sprite.h; i++) {
      if (t.sprite.slot[i] !== SLOT.main) continue;
      cloth++;
      expect(offRamp(rgbToLab(Array.from(img.d.slice(i * 4, i * 4 + 3))))).toBeLessThan(1);
    }
    expect(cloth).toBeGreaterThan(200);
  });

  it('corruption drains colour toward unlight violet', () => {
    const g = unlightGrade();
    const [r, , b] = g([204, 64, 56], SLOT.main, 3);
    expect(b).toBeGreaterThan(r * 0.35); // blue climbs relative to red
    expect(r).toBeLessThan(204);
  });

  it('builds five-step ramps ordered dark to light', () => {
    const labs = [
      [20, 5, -20],
      [22, 5, -20],
      [45, 4, -25],
      [60, 2, -28],
      [80, 0, -10],
    ];
    const ramp = rampFromSamples(labs);
    expect(ramp).toHaveLength(5);
    const lum = ramp.map(([r, g, b]) => 0.2126 * r + 0.7152 * g + 0.0722 * b);
    for (let k = 1; k < 5; k++) expect(lum[k]).toBeGreaterThan(lum[k - 1]);
  });
});

// --- the drawing's own pixels --------------------------------------------------------

/** What a traced figure looks like, as the bake draws it. */
function drawn(native, recipe, options = {}, faction = 'player') {
  const t = traceNative(native, recipe, options);
  const { swaps, ...palette } = paletteFor(t, { faction });
  const painted = paint(t.sprite, { ramps: t.ramps, swaps });
  palette.paint = painted.paint;
  return { t, sprite: painted.sprite, palette, img: render(painted.sprite, palette) };
}

const lightness = ([r, g, b]) => 0.2126 * r + 0.7152 * g + 0.0722 * b;

describe("a sprite keeps the drawing's own pixels", () => {
  const recipe = { kind: 'infantry', main: 'blue', hair: 'brown', head: [0, 0, 1, 0.26] };

  /** The figure with long boots that brighten a little every row: a soft fold, not five steps. */
  const soft = () => {
    const r = figureNative();
    for (let y = 44; y < 61; y++)
      r.fillRect(14, y, 12, 1, [70 + (y - 44) * 5, 42 + (y - 44) * 3, 26 + (y - 44) * 2, 255]);
    return r;
  };

  it('copies a drawing that is map size already, pixel for pixel', () => {
    const native = soft();
    const { t, img } = drawn(native, recipe);
    expect(t.sprite.meta.scale).toBe(1);
    const b = img.alphaBounds(0);
    // hair, face, trousers and boots are the drawn colours; only the cloth is the faction's
    const at = (x, y) => Array.from(img.get(b.x + x - 13, b.y + y - 2).slice(0, 3));
    let same = 0;
    let seen = 0;
    for (const [y0, y1] of [
      [4, 8],
      [10, 15],
      [45, 60],
    ])
      for (let y = y0; y < y1; y++)
        for (let x = 15; x < 25; x++) {
          const want = native.get(x, y);
          const got = at(x, y);
          seen++;
          if (want.slice(0, 3).every((v, c) => Math.abs(v - got[c]) <= 6)) same++;
        }
    expect(same / seen).toBeGreaterThan(0.95);
    // the blade is as long as it was drawn (each of its 16 rows is still there)
    const blade = t.sprite.bounds((slot) => slot === SLOT.metal);
    expect(blade.height).toBeGreaterThanOrEqual(15);
  });

  it('keeps a soft fold soft when a drawing has to be shrunk', () => {
    const native = soft();
    const big = native.resizeNearest(native.w * 2, native.h * 2);
    const { t, sprite, img } = drawn(big, recipe);
    expect(t.sprite.meta.scale).toBeLessThan(0.7);
    const boots = sprite.bounds((slot) => slot === SLOT.leather);
    const column = [];
    for (let y = boots.y; y < boots.y + boots.height; y++) {
      const x = boots.x + (boots.width >> 1);
      if (sprite.at(x, y) === SLOT.leather) column.push(img.get(x, y).slice(0, 3));
    }
    expect(column.length).toBeGreaterThan(10);
    // more tones than the five steps of a ramp, in the order they were drawn
    expect(new Set(column.map((c) => c.join(','))).size).toBeGreaterThan(6);
    for (let i = 1; i < column.length - 1; i++)
      expect(lightness(column[i])).toBeGreaterThan(lightness(column[i - 1]) - 4);
  });

  it("recolours the faction's cloth and keeps its light and shade", () => {
    const { t, img, sprite } = drawn(figureNative(), recipe, {}, 'enemy');
    const cloth = { light: [], deep: [] };
    for (let i = 0; i < sprite.w * sprite.h; i++) {
      if (sprite.slot[i] !== SLOT.main) continue;
      const drawnLight = t.sprite.lab[i * 3];
      const c = Array.from(img.d.slice(i * 4, i * 4 + 3));
      expect(c[0]).toBeGreaterThan(c[2]); // lacquer red, no longer blue
      cloth[drawnLight > 48 ? 'light' : 'deep'].push(lightness(c));
    }
    const mean = (v) => v.reduce((a, x) => a + x, 0) / v.length;
    expect(cloth.light.length).toBeGreaterThan(5);
    expect(mean(cloth.light)).toBeGreaterThan(mean(cloth.deep) + 8);
  });

  it('steps up the light and shade of cloth and steel, and leaves a face as drawn', () => {
    // folds one pixel wide on the tunic, and a shaded cheek
    const native = figureNative();
    for (let y = 18; y < 40; y += 2) native.fillRect(14, y, 12, 1, [48, 78, 146, 255]);
    native.fillRect(15, 14, 10, 2, [206, 156, 116, 255]);
    const as = (more) => drawn(native, { ...recipe, colours: 999, ...more }).t.sprite;
    const plain = as({ sharpen: 0 });
    const crisp = as({});
    expect(Array.from(crisp.slot)).toEqual(Array.from(plain.slot)); // no pixel added or lost

    const lights = (sp, slot) => {
      const L = [];
      for (let i = 0; i < sp.w * sp.h; i++) if (sp.slot[i] === slot) L.push(sp.lab[i * 3]);
      return L;
    };
    const spread = (L) => {
      const mean = L.reduce((a, v) => a + v, 0) / L.length;
      return Math.sqrt(L.reduce((a, v) => a + (v - mean) ** 2, 0) / L.length);
    };
    const [cloth, face] = [SLOT.main, SLOT.skin];
    expect(spread(lights(crisp, cloth))).toBeGreaterThan(spread(lights(plain, cloth)) * 1.2);
    expect(lights(plain, face).length).toBeGreaterThan(30);
    expect(lights(crisp, face)).toEqual(lights(plain, face));
  });

  it('is painted in a few dozen colours at most, as a pixel artist would', () => {
    const native = figureNative();
    const rand = rng(5);
    for (let y = 17; y < 61; y++)
      for (let x = 14; x < 26; x++)
        if (rand() < 0.6) {
          const by = 0.7 + rand() * 0.6;
          const c = native.get(x, y);
          native.set(x, y, [...[0, 1, 2].map((k) => Math.min(255, Math.round(c[k] * by))), 255]);
        }
    const { sprite } = drawn(native, recipe).t;
    const colours = new Set();
    for (let i = 0; i < sprite.w * sprite.h; i++)
      if (sprite.slot[i] && Number.isFinite(sprite.lab[i * 3]))
        colours.add(Array.from(sprite.lab.slice(i * 3, i * 3 + 3)).join(','));
    expect(colours.size).toBeGreaterThan(12);
    expect(colours.size).toBeLessThanOrEqual(32);
  });

  it('gathers a drawing into a small palette without moving any colour far', () => {
    const sp = new IndexedSprite(40, 40);
    sp.lab = new Float32Array(40 * 40 * 3).fill(NaN);
    const before = [];
    for (let y = 0; y < 40; y++)
      for (let x = 0; x < 40; x++) {
        const lab = [20 + x * 1.5, y - 20, (x + y) / 4];
        sp.set(x, y, SLOT.main, 2, lab);
        before.push(lab);
      }
    fewColours(sp, 64);
    const colours = new Set();
    let worst = 0;
    before.forEach((lab, i) => {
      const now = Array.from(sp.lab.slice(i * 3, i * 3 + 3));
      colours.add(now.join(','));
      worst = Math.max(worst, Math.hypot(...now.map((v, c) => v - lab[c])));
    });
    expect(colours.size).toBeLessThanOrEqual(64);
    expect(colours.size).toBeGreaterThan(40);
    expect(worst).toBeLessThan(12);
  });
});

describe('cleanup', () => {
  it('sweeps up loose dark flecks and keeps sparks and shards', () => {
    const sp = new IndexedSprite(30, 30);
    sp.lab = new Float32Array(30 * 30 * 3).fill(NaN);
    const put = (x, y, slot, L) => sp.set(x, y, slot, 2, [L, 0, 0]);
    for (let y = 10; y < 20; y++) for (let x = 10; x < 20; x++) put(x, y, SLOT.main, 40);
    put(2, 2, SLOT.ink, 5); // a scrap of outline
    put(3, 3, SLOT.leather, 20);
    put(25, 5, SLOT.metal, 80); // one bright pixel of nothing
    put(25, 25, SLOT.glow, 90); // a spark
    for (let k = 0; k < 5; k++) put(3 + k, 25, SLOT.metal, 85); // a shard
    for (let k = 0; k < 9; k++) put(14 + k, 27, SLOT.leather, 15); // a trailing strap
    removeDust(sp);
    expect([sp.at(2, 2), sp.at(3, 3), sp.at(25, 5)]).toEqual([0, 0, 0]);
    expect(sp.at(25, 25)).toBe(SLOT.glow);
    expect(sp.at(5, 25)).toBe(SLOT.metal);
    expect(sp.at(18, 27)).toBe(SLOT.leather);
    expect(sp.bounds((s) => s === SLOT.main)).toEqual({ x: 10, y: 10, width: 10, height: 10 });
  });
});

describe('motion', () => {
  it('idle frames never move the feet', () => {
    const t = traceNative(figureNative(), { kind: 'infantry', main: 'blue', hair: 'brown' });
    const feet = (sp) => {
      const out = [];
      const b = sp.bounds();
      for (let x = 0; x < sp.w; x++) out.push(sp.at(x, b.y + b.height - 1));
      return out.join(',');
    };
    const base = feet(t.sprite);
    const [f0, f1, ...rest] = idleFrames(t.sprite);
    for (const f of [f0, f1, ...rest]) expect(feet(f)).toBe(base);
    // the breath frame differs from rest
    expect(Array.from(f1.slot)).not.toEqual(Array.from(f0.slot));
  });

  it('a breath never opens a gap between the head and the body', () => {
    const sp = armed('sword');
    // a scarf half over the neck, so the seam has the sky beside it
    for (let x = 36; x <= 39; x++) sp.set(x, 30, SLOT.accent, 2);
    for (const f of idleFrames(sp)) {
      for (let x = 44; x <= 51; x++) {
        let gone = 0;
        for (let y = 20; y <= 50; y++) if (!f.at(x, y)) gone++;
        expect(gone).toBe(0);
      }
      // the blade crosses the same seam and stays one blade
      for (let y = 16; y <= 43; y++) expect(f.at(58, y)).toBe(SLOT.metal);
    }
  });

  // a standing figure facing right: torso, head, two legs, a fist at the right hip holding
  // a vertical weapon (steel blade, or a shaft with a steel head for the lance)
  const armed = (weapon) => {
    const sp = new IndexedSprite(96, 96);
    const fill = (x0, y0, x1, y1, slot, shade = 2) => {
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) sp.set(x, y, slot, shade);
    };
    fill(44, 20, 51, 29, SLOT.skin); // head
    fill(42, 18, 52, 21, SLOT.hair);
    fill(40, 30, 55, 50, SLOT.main); // torso
    fill(41, 51, 45, 65, SLOT.sub); // legs
    fill(50, 51, 54, 65, SLOT.sub);
    fill(56, 40, 57, 42, SLOT.skin); // fist
    if (weapon === 'lance') {
      fill(58, 12, 58, 16, SLOT.metal, 4);
      fill(58, 17, 58, 60, SLOT.wood, 2);
    } else fill(58, 14, 59, 44, SLOT.metal, 3);
    return sp;
  };
  it('finds a weapon by the hand that holds it', () => {
    const w = weaponOf(armed('sword'));
    expect(w).not.toBe(null);
    // the grip is by the fist, the tip is the far (upper) end
    expect(Math.abs(w.grip[1] - 41)).toBeLessThanOrEqual(4);
    expect(w.tip[1]).toBeLessThan(20);
    const lance = weaponOf(armed('lance'), undefined, { type: 'lance' });
    expect(lance.tip[1]).toBeLessThan(17);
    expect(lance.length).toBeGreaterThan(24);
  });

  it('a blade does not run on into a limb or a boot in line with it', () => {
    const sp = armed('sword');
    // a boot in line with the blade's axis, beyond a gap below the fist
    for (let y = 52; y <= 64; y++) sp.set(58, y, SLOT.leather, 2);
    const w = weaponOf(sp);
    expect(w.pts.every(([, y]) => y < 50)).toBe(true);
  });

  it('the idle loop is deterministic and never leaves specks floating', () => {
    const sp = armed('sword');
    const frames = idleFrames(sp);
    idleFrames(sp).forEach((f, i) =>
      expect(Array.from(f.slot)).toEqual(Array.from(frames[i].slot)),
    );
    for (const f of frames) {
      // every filled pixel belongs to a component larger than three pixels
      const seen = new Uint8Array(f.w * f.h);
      for (let i = 0; i < f.w * f.h; i++) {
        if (!f.slot[i] || seen[i]) continue;
        const comp = [i];
        seen[i] = 1;
        for (let k = 0; k < comp.length; k++) {
          const x = comp[k] % f.w,
            y = (comp[k] / f.w) | 0;
          for (let dy = -1; dy <= 1; dy++)
            for (let dx = -1; dx <= 1; dx++) {
              const j = (y + dy) * f.w + x + dx;
              if (f.inside(x + dx, y + dy) && f.slot[j] && !seen[j]) {
                seen[j] = 1;
                comp.push(j);
              }
            }
        }
        expect(comp.length).toBeGreaterThan(3);
      }
    }
  });
});

describe('identity and atlas', () => {
  it('rolls a stable identity per seed with no faction hues', () => {
    const a = rollIdentity(hashString('20260924:recruit:0'));
    expect(rollIdentity(hashString('20260924:recruit:0'))).toEqual(a);
    const seen = new Set();
    for (let i = 0; i < 40; i++) {
      const id = rollIdentity(hashString(`seed:${i}`));
      expect(['steelCloth', 'lacquer', 'verdigris']).not.toContain(id.band);
      seen.add(`${id.hair}/${id.skin}/${id.design}`);
    }
    expect(seen.size).toBeGreaterThan(10);
  });

  it('ties a headband round the head, not along loose hair or over a bare shoulder', () => {
    const sp = new IndexedSprite(96, 96);
    const fill = (x0, y0, x1, y1, slot) => {
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) sp.set(x, y, slot, 2);
    };
    fill(24, 22, 54, 34, SLOT.hair); // a mane streaming back from the head
    fill(48, 27, 54, 34, SLOT.skin); // the face, at the front
    fill(28, 28, 38, 34, SLOT.skin); // a bare shoulder behind it
    const out = addHeadband(sp);
    const band = [];
    for (let x = 0; x < 96; x++) if (out.at(x, 26) === SLOT.accent) band.push(x);
    expect(band.length).toBeGreaterThan(6);
    expect(band[0]).toBeGreaterThanOrEqual(40);
    expect(band[band.length - 1]).toBe(54);
  });

  it('packs trimmed strips into 2048 px pages with a trim-aware manifest', () => {
    // a 10x20 figure standing on the foot row (65) of a 96 px frame, at a per-sprite spot
    const frame = (i) => {
      const r = new Raster(96, 96);
      r.fillRect(40 + (i % 7), 46, 10, 20, [200, 100, 50, 255]);
      return r;
    };
    const baked = Array.from({ length: 400 }, (_, i) => ({
      key: `k${i}`,
      kind: 'infantry',
      frames: Array.from({ length: 4 }, () => frame(i)),
    }));
    const { pages, manifest } = packAtlas(baked, { density: 1.5 });
    expect(manifest.version).toBe(2);
    expect(manifest.cell).toBe(96);
    expect(manifest.footRow).toBe(66);
    expect(manifest.pages).toHaveLength(pages.length);
    for (const p of pages) {
      expect(p.w).toBeLessThanOrEqual(2048);
      expect(p.h).toBeLessThanOrEqual(2048);
    }
    const spots = new Set();
    for (const [k, s] of Object.entries(manifest.sprites)) {
      const i = +k.slice(1);
      // trimmed to the figure, logical frame and offset kept
      expect([s.w, s.h, s.size, s.ox, s.oy]).toEqual([10, 20, 96, 40 + (i % 7), 46]);
      expect(s.oy + s.h).toBe(manifest.footRow);
      // pixels are really there, with a transparent gutter between frames
      const page = pages[s.page];
      for (let f = 0; f < 4; f++) {
        expect(page.get(s.x + f * s.step, s.y)[3]).toBe(255);
        expect(page.get(s.x + f * s.step + s.w, s.y)[3]).toBe(0);
      }
      spots.add(`${s.page}:${s.x},${s.y}`);
    }
    expect(spots.size).toBe(400);
    // a small page size spills into more pages, every sprite still placed once
    const small = packAtlas(baked, { density: 1.5, maxSide: 256 });
    expect(small.pages.length).toBeGreaterThan(1);
    expect(Object.keys(small.manifest.sprites)).toHaveLength(400);
    for (const s of Object.values(small.manifest.sprites))
      expect(s.x + 3 * s.step + s.w).toBeLessThanOrEqual(small.pages[s.page].w);
    // deterministic
    expect(JSON.stringify(packAtlas(baked, { density: 1.5 }).manifest)).toBe(
      JSON.stringify(manifest),
    );
  });
});
