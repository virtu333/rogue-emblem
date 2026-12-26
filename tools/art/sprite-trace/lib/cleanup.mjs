// Cleanup passes a pixel artist would do after a reduction. All operate on an
// IndexedSprite in place and are deterministic (raster order, snapshot reads).
import { IndexedSprite } from './indexed.mjs';
import { SLOT, WEAPON_SLOTS } from './slots.mjs';
import { shadeAtL } from './ramps.mjs';

const N4 = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
];
const N8 = [...N4, [1, 1], [-1, -1], [1, -1], [-1, 1]];

/** Reduction output (slot + mean Lab) -> IndexedSprite with per-slot ramp shades. */
export function quantize(red, rampLabs) {
  const sp = new IndexedSprite(red.w, red.h);
  sp.lab = Float32Array.from(red.lab);
  for (let i = 0; i < red.w * red.h; i++) {
    const s = red.slot[i];
    if (!s) continue;
    sp.slot[i] = s;
    if (s === SLOT.ink) {
      sp.shade[i] = 0;
      continue;
    }
    const ramp = rampLabs[s];
    const L = red.lab[i * 3];
    let k = ramp
      ? shadeAtL(
          ramp.map((c) => c[0]),
          L,
        )
      : 2;
    if (red.dark[i] >= 0.5) k = 0;
    else if (red.dark[i] >= 0.25) k = Math.min(k, 1);
    sp.shade[i] = k;
  }
  return sp;
}

/** Transparent pixels enclosed on all four sides become the majority neighbour. */
export function fillPinholes(sp) {
  const snap = sp.clone();
  for (let y = 0; y < sp.h; y++)
    for (let x = 0; x < sp.w; x++) {
      if (snap.at(x, y)) continue;
      const ns = N4.map(([dx, dy]) => [x + dx, y + dy]).filter(([X, Y]) => snap.at(X, Y));
      if (ns.length < 4) continue;
      const [X, Y] = ns[0];
      sp.set(x, y, snap.at(X, Y), snap.shadeAt(X, Y), snap.labAt(X, Y));
    }
}

/** Silhouette spurs: a body pixel with at most one opaque 4-neighbour is removed (weapons exempt). */
export function removeSpurs(sp) {
  const snap = sp.clone();
  for (let y = 0; y < sp.h; y++)
    for (let x = 0; x < sp.w; x++) {
      const s = snap.at(x, y);
      if (!s || WEAPON_SLOTS.has(s) || s === SLOT.eye) continue;
      const k = N4.filter(([dx, dy]) => snap.at(x + dx, y + dy)).length;
      const k8 = N8.filter(([dx, dy]) => snap.at(x + dx, y + dy)).length;
      if (k === 0 || (k === 1 && k8 <= 2)) sp.set(x, y, SLOT.empty, 0);
    }
}

/** Darkest lightness a loose fleck can have and still count as leftover outline. */
const DUST_L = 32;

/**
 * Dust: a few dark pixels that touch nothing (a scrap of outline the drawing's shadow or its
 * smoke left beside the figure), or a stray pixel or two of anything that does not glow. A
 * bright loose piece (a spark, a shard, a feather) stays.
 */
export function removeDust(sp, max = 4) {
  const seen = new Uint8Array(sp.w * sp.h);
  for (let i = 0; i < sp.w * sp.h; i++) {
    if (!sp.slot[i] || seen[i]) continue;
    const piece = [i];
    seen[i] = 1;
    for (let k = 0; k < piece.length; k++) {
      const x = piece[k] % sp.w,
        y = (piece[k] / sp.w) | 0;
      for (const [dx, dy] of N8) {
        const j = (y + dy) * sp.w + x + dx;
        if (!sp.inside(x + dx, y + dy) || seen[j] || !sp.slot[j]) continue;
        seen[j] = 1;
        piece.push(j);
      }
    }
    if (piece.length > max) continue;
    const stray = piece.length <= 2 && !piece.some((p) => sp.slot[p] === SLOT.glow);
    if (!stray && piece.some((p) => sp.slot[p] !== SLOT.ink && sp.lab[p * 3] > DUST_L)) continue;
    for (const p of piece) sp.set(p % sp.w, (p / sp.w) | 0, SLOT.empty, 0);
  }
}

/** Recolour a slot to another material (e.g. mute a lord's gold trim to leather). */
export function remapSlot(sp, from, to, shadeShift = 0) {
  for (let i = 0; i < sp.w * sp.h; i++)
    if (sp.slot[i] === from) {
      sp.slot[i] = to;
      sp.shade[i] = Math.max(0, Math.min(4, sp.shade[i] + shadeShift));
    }
}
