// The tracer pipeline for one figure:
//   source crop -> grid recovery (native pixel art) -> material segmentation ->
//   pixel-art-aware reduction -> ramp quantisation -> cleanup -> placed IndexedSprite
// plus the figure's own source ramps (identity colours). Pure given the source raster.
import { recoverGrid } from './grid.mjs';
import { largestComponent } from './figures.mjs';
import { segment } from './segment.mjs';
import {
  prepareNative,
  copyNative,
  reduce,
  sharpen,
  absorbTextureLines,
  thinLines,
} from './reduce.mjs';
import { quantize, remapSlot, fillPinholes, removeSpurs, removeDust } from './cleanup.mjs';
import { rampFromSamples, rampLab, shadeAtL, INK } from './ramps.mjs';
import { SLOT, SLOTS, BODY_EXCLUDE } from './slots.mjs';
import { fewColours } from './fewColours.mjs';
import { DENSITY, KINDS, fitScale, placement } from './place.mjs';
import { abstractNative, conditionRamp } from './simplify.mjs';

/**
 * How far a pixel is pushed away from its neighbours' light: each one shows as a step of its
 * own at map size, as in hand-set pixel art (owner review 2026-12-26: "almost too smooth").
 */
export const CRISP = 0.7;
/** ...but not on a face, where a stronger step reads as a skull. */
const FACE = new Set([SLOT.skin, SLOT.eye]);

/** Trace scales treated as 1:1 (the sprite may stand this much taller or shorter). */
export const EXACT = [0.88, 1.15];
/** ...unless it would then cover this much more of the board than its kind may. */
export const EXACT_MASS = 1.15;

function bbox(w, h, pred) {
  let x0 = Infinity,
    y0 = Infinity,
    x1 = -1,
    y1 = -1;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++)
      if (pred(y * w + x)) {
        x0 = Math.min(x0, x);
        x1 = Math.max(x1, x);
        y0 = Math.min(y0, y);
        y1 = Math.max(y1, y);
      }
  return x1 < 0 ? null : { x: x0, y: y0, width: x1 - x0 + 1, height: y1 - y0 + 1 };
}

/** Recover the native pixel art of a figure crop. */
export function recoverFigure(crop, opts = {}) {
  const clean = largestComponent(crop, { alphaMin: 64, join: opts.join ?? 3 });
  const res = recoverGrid(clean, null, opts.grid || {});
  // trim to content
  const b = res.native.alphaBounds(0);
  const native = res.native.crop(b.x, b.y, b.width, b.height);
  blackenKey(native);
  return { ...res, native };
}

/** Outline pixels still stained by a sheet's magenta key turn back into ink. */
function blackenKey(im) {
  for (let i = 0; i < im.d.length; i += 4) {
    const [r, g, b] = [im.d[i], im.d[i + 1], im.d[i + 2]];
    if (!im.d[i + 3] || Math.min(r, b) < 20) continue;
    if (g < Math.min(r, b) * 0.15 && Math.abs(r - b) < Math.max(r, b) * 0.35) {
      im.d[i] = INK[0];
      im.d[i + 1] = INK[1];
      im.d[i + 2] = INK[2];
    }
  }
}

/** Keep only the largest gold-thread cluster (the belt/buckle); the rest becomes leather. */
function muteTrim(sp) {
  const seen = new Uint8Array(sp.w * sp.h);
  let best = null;
  const comps = [];
  for (let i = 0; i < sp.w * sp.h; i++) {
    if (sp.slot[i] !== SLOT.trim || seen[i]) continue;
    const comp = [i];
    seen[i] = 1;
    for (let k = 0; k < comp.length; k++) {
      const x = comp[k] % sp.w,
        y = (comp[k] / sp.w) | 0;
      for (const [dx, dy] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ]) {
        const j = (y + dy) * sp.w + x + dx;
        if (sp.inside(x + dx, y + dy) && !seen[j] && sp.slot[j] === SLOT.trim) {
          seen[j] = 1;
          comp.push(j);
        }
      }
    }
    comps.push(comp);
    if (!best || comp.length > best.length) best = comp;
  }
  const keep = new Set(best || []);
  const tmp = sp.clone();
  remapSlot(tmp, SLOT.trim, SLOT.leather, 0);
  for (let i = 0; i < sp.w * sp.h; i++)
    if (sp.slot[i] === SLOT.trim && !keep.has(i)) {
      sp.slot[i] = tmp.slot[i];
      sp.shade[i] = tmp.shade[i];
    }
}

/** A material's middle colour (Lab) on the head, or undefined when the head shows none. */
function middleColour(seg, slot) {
  const [x0, y0, x1, y1] = seg.head;
  const seen = [[], [], []];
  for (let p = 0; p < seg.w * seg.h; p++) {
    const x = p % seg.w,
      y = (p / seg.w) | 0;
    if (seg.slot[p] !== slot || x < x0 || x >= x1 || y < y0 || y >= y1) continue;
    for (let c = 0; c < 3; c++) seen[c].push(seg.lab[p * 3 + c]);
  }
  if (seen[0].length < 4) return undefined;
  return seen.map((v) => v.sort((a, b) => a - b)[v.length >> 1]);
}

/**
 * Trace a native figure into an IndexedSprite placed in its texture.
 * recipe: segmentation recipe + { kind, scaleBias? } ; opts: { density }
 */
export function traceNative(native, recipe = {}, { density = DENSITY, aspect = 1 } = {}) {
  const seg = segment(native, recipe);
  const peeling = { peel: recipe.peel !== false, thick: recipe.thick !== false };
  let prep = prepareNative(seg, peeling);
  const { w, h } = seg;
  // source ramps per slot (identity colours come from the figure itself)
  const samples = {};
  for (let p = 0; p < w * h; p++) {
    const s = prep.fill[p];
    if (!s || s === SLOT.ink || s === SLOT.eye) continue;
    (samples[s] ||= []).push([seg.lab[p * 3], seg.lab[p * 3 + 1], seg.lab[p * 3 + 2]]);
  }
  const srcRamps = {};
  for (const [s, labs] of Object.entries(samples)) srcRamps[s] = rampFromSamples(labs);
  const rampLabs = Object.fromEntries(Object.entries(srcRamps).map(([s, r]) => [s, rampLab(r)]));
  // eye colour (mean of eye pixels)
  let eye = null;
  {
    const acc = [0, 0, 0, 0];
    for (let p = 0; p < w * h; p++)
      if (seg.slot[p] === SLOT.eye) {
        acc[0] += native.d[p * 4];
        acc[1] += native.d[p * 4 + 1];
        acc[2] += native.d[p * 4 + 2];
        acc[3]++;
      }
    if (acc[3]) eye = acc.slice(0, 3).map((v) => Math.round(v / acc[3]));
  }

  // scale from the body (weapons excluded) so a long lance never shrinks its wielder
  const body =
    bbox(w, h, (p) => prep.fill[p] && !BODY_EXCLUDE.has(prep.fill[p])) ||
    bbox(w, h, (p) => prep.fill[p]);
  const full = bbox(w, h, (p) => prep.fill[p]);
  const kind = recipe.kind || 'infantry';
  // `aspect` = a native pixel's height / width in the reviewed sheet (1 unless the sheet
  // was resized anisotropically): the sprite keeps the proportions the owner reviewed
  const asp = Math.max(0.5, Math.min(2, recipe.aspect ?? aspect ?? 1));
  let bodyArea = 0;
  if (recipe.mass !== false)
    for (let p = 0; p < w * h; p++) if (prep.fill[p] && !BODY_EXCLUDE.has(prep.fill[p])) bodyArea++;
  let s = fitScale(
    body.height * asp,
    full.width,
    full.height * asp,
    kind,
    density,
    undefined,
    bodyArea * asp,
  );
  s *= recipe.scaleBias ?? 1;
  // a drawing within a few percent of map size is not resized at all: its own pixels are
  // cleaner than any reduction of them
  const massPx = (KINDS[kind]?.mass ?? Infinity) * density * density;
  const exact =
    recipe.exact ??
    (s >= EXACT[0] && s <= EXACT[1] && Math.abs(asp - 1) < 0.08 && bodyArea <= massPx * EXACT_MASS);
  if (exact) s = 1;
  if (s >= 0.6) prep = prepareNative(seg, { ...peeling, gentle: true });
  const sxy = exact || Math.abs(asp - 1) < 0.02 ? s : { x: s, y: s * asp };

  if (s < (recipe.textureBelow ?? 0.8)) absorbTextureLines(prep, w, h);
  const abst = abstractNative(seg, prep, s, recipe.abstract || {});
  const red = (exact ? copyNative : reduce)(
    { ...seg, lab: abst.lab },
    { fill: abst.fill, dark: abst.dark },
    sxy,
    { head: seg.head, share: 0.3, inkShare: 0.7, ...(recipe.reduce || {}) },
  );
  sharpen(red, recipe.sharpen ?? CRISP, { except: FACE });
  const sp = quantize(red, rampLabs);
  // trace thin trims, thread and weapon lines as continuous one-pixel lines
  if (recipe.lines !== false && !exact) {
    const LINE_SLOTS = [SLOT.linen, SLOT.trim, SLOT.metal, SLOT.wood, SLOT.glow, SLOT.leather];
    const weaponish = new Set([SLOT.metal, SLOT.wood, SLOT.glow]);
    for (const t of thinLines(w, h, abst.fill, abst.lab, sxy, red.mapPoint, LINE_SLOTS)) {
      const cur = sp.at(t.x, t.y);
      if (!sp.inside(t.x, t.y) || cur === SLOT.eye) continue;
      if (!cur && !weaponish.has(t.slot) && t.slot !== SLOT.leather) continue; // trims never grow the silhouette
      // a thin leather run (a spear shaft or reins painted brown) only fills what the area
      // vote dropped outside the figure; straps across the body stay as the vote drew them
      if (cur && t.slot === SLOT.leather) continue;
      const ramp = rampLabs[t.slot];
      sp.set(
        t.x,
        t.y,
        t.slot,
        ramp
          ? shadeAtL(
              ramp.map((c) => c[0]),
              t.lab[0],
            )
          : 3,
        t.lab,
      );
    }
  }

  // the silhouette: a hole the vote left is closed, a lone pixel hanging off it goes
  fillPinholes(sp);
  removeSpurs(sp);
  removeDust(sp);
  // art-direction note on a design (owner review): mute the gold trim
  if (recipe.muteTrim) muteTrim(sp);

  fewColours(sp, recipe.colours);

  // place into the texture
  const fb = sp.bounds();
  const bb = sp.bounds((sl) => !BODY_EXCLUDE.has(sl)) || fb;
  const { size, dx, dy } = placement(fb, bb, density, kind);
  // soles drawn in ink are their own outline: nothing is added under them
  const soles = Array.from({ length: fb.width }, (_, i) => sp.at(fb.x + i, fb.y + fb.height - 1));
  const drawn = soles.every((s) => !s || s === SLOT.ink) ? 1 : 0;
  const placed = sp.placed(size, size, dx, dy + drawn);
  placed.meta = {
    kind,
    density,
    scale: s,
    aspect: asp,
    native: { w, h },
    eye,
    slots: [...new Set(placed.slot)].filter(Boolean).map((i) => SLOTS[i]),
  };
  const ramps = {};
  for (const [sl, r] of Object.entries(srcRamps))
    ramps[sl] = recipe.condition === false ? r : conditionRamp(r, +sl);
  const like = { skin: middleColour(seg, SLOT.skin), hair: middleColour(seg, SLOT.hair) };
  return { sprite: placed, ramps, srcRamps, seg, prep, eye, like };
}
