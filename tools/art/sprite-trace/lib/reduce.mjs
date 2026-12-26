// Pixel-art-aware reduction of a segmented native figure to map size.
//
// Not an image resize: the native is first split into what a pixel artist would
// redraw rather than shrink —
//   * the exterior outline is peeled (it is regenerated at the target size),
//   * thick near-black areas are shading of the material under them (they become
//     that material's darkest step), thin ones are line work,
// then every target pixel takes the slot with the highest coverage x priority in
// its exact footprint (eyes, gold thread, faces, weapon lines win small contests),
// its colour is the mean of that slot's pixels there, and the sampling phase is
// chosen to keep edges crisp. Pure and deterministic.
import { SLOT, PRIORITY, WEAPON_SLOTS } from './slots.mjs';

const N4 = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
];

/**
 * Split ink into exterior outline (peeled), thick dark fill (absorbed into the
 * neighbouring material) and line work. Returns { fill: Uint8Array slot per pixel
 * (0 = transparent or peeled), dark: Uint8Array (1 = absorbed ink shade) }.
 */
export function prepareNative(seg, { peel = true, thick = true, gentle = false } = {}) {
  const { w, h } = seg;
  const n = w * h;
  const fill = Uint8Array.from(seg.slot);
  const dark = new Uint8Array(n);
  const at = (x, y) => (x < 0 || y < 0 || x >= w || y >= h ? 0 : fill[y * w + x]);
  // 1) peel the exterior ink ring (one layer, plus a second where the ring is doubled)
  for (let pass = 0; pass < (peel ? 2 : 0); pass++) {
    const peelList = [];
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const p = y * w + x;
        if (fill[p] !== SLOT.ink) continue;
        const outside = N4.some(([dx, dy]) => at(x + dx, y + dy) === 0);
        if (!outside) continue;
        // second pass only peels ink that has no non-ink neighbour (a doubled ring)
        if (pass === 1 && N4.some(([dx, dy]) => (at(x + dx, y + dy) || SLOT.ink) !== SLOT.ink))
          continue;
        peelList.push(p);
      }
    for (const p of peelList) fill[p] = 0;
    if (!gentle) continue;
    // at or near its own size a figure keeps its dark parts too (a black shaft, a horse's far
    // legs): only ink that outlines a material is peeled, since the renderer puts that back
    const kept = fill.slice();
    for (const p of peelList) {
      const x = p % w,
        y = (p / w) | 0;
      const outlines = N4.some(([dx, dy]) => {
        const X = x + dx,
          Y = y + dy;
        const t = X < 0 || Y < 0 || X >= w || Y >= h ? 0 : kept[Y * w + X];
        return t && t !== SLOT.ink;
      });
      if (!outlines) fill[p] = SLOT.ink;
    }
    break;
  }
  // 2) thick ink (distance to non-ink >= 2 inside the fill) is dark material, not a line
  const dist = new Float32Array(n).fill(0);
  for (let p = 0; p < n; p++) dist[p] = fill[p] === SLOT.ink ? 99 : 0;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const p = y * w + x;
      if (!dist[p]) continue;
      if (x > 0) dist[p] = Math.min(dist[p], dist[p - 1] + 1);
      if (y > 0) dist[p] = Math.min(dist[p], dist[p - w] + 1);
    }
  for (let y = h - 1; y >= 0; y--)
    for (let x = w - 1; x >= 0; x--) {
      const p = y * w + x;
      if (!dist[p]) continue;
      if (x < w - 1) dist[p] = Math.min(dist[p], dist[p + 1] + 1);
      if (y < h - 1) dist[p] = Math.min(dist[p], dist[p + w] + 1);
    }
  const thickOn = thick;
  thick = new Uint8Array(n);
  for (let p = 0; p < n; p++) if (thickOn && fill[p] === SLOT.ink && dist[p] >= 2) thick[p] = 1;
  // grow cores by one pixel (the core's rim is part of the same dark mass)
  const core = thick.slice();
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const p = y * w + x;
      if (fill[p] !== SLOT.ink || core[p]) continue;
      const nearCore = N4.some(([dx, dy]) => {
        const X = x + dx,
          Y = y + dy;
        return X >= 0 && Y >= 0 && X < w && Y < h && core[Y * w + X];
      });
      if (nearCore) thick[p] = 1;
    }
  // absorb thick ink into the nearest non-ink material (multi-source BFS)
  const queue = [];
  const owner = new Uint8Array(n);
  for (let p = 0; p < n; p++)
    if (fill[p] && fill[p] !== SLOT.ink) {
      owner[p] = fill[p];
      queue.push(p);
    }
  for (let qi = 0; qi < queue.length; qi++) {
    const p = queue[qi];
    const x = p % w,
      y = (p / w) | 0;
    for (const [dx, dy] of N4) {
      const X = x + dx,
        Y = y + dy;
      if (X < 0 || Y < 0 || X >= w || Y >= h) continue;
      const q = Y * w + X;
      if (owner[q] || !thick[q]) continue;
      owner[q] = owner[p];
      queue.push(q);
    }
  }
  for (let p = 0; p < n; p++)
    if (thick[p] && owner[p] && owner[p] !== SLOT.eye) {
      fill[p] = owner[p];
      dark[p] = 1;
    }
  return { fill, dark };
}

/**
 * Texture line work: a thin ink line with the same material on both sides is a fold,
 * strap or seam drawn *inside* one material. Under a strong reduction it cannot stay a
 * line (it would become black confetti), so it becomes that material's darkest step.
 * Contours between different materials stay ink. Mutates prep; returns count.
 */
export function absorbTextureLines(prep, w, h, passes = 2) {
  let count = 0;
  for (let pass = 0; pass < passes; pass++) {
    const snap = prep.fill.slice();
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const p = y * w + x;
        if (snap[p] !== SLOT.ink) continue;
        const seen = new Set();
        let transparent = false;
        for (let dy = -1; dy <= 1; dy++)
          for (let dx = -1; dx <= 1; dx++) {
            if (!dx && !dy) continue;
            const X = x + dx,
              Y = y + dy;
            const t = X < 0 || Y < 0 || X >= w || Y >= h ? 0 : snap[Y * w + X];
            if (!t) transparent = true;
            else if (t !== SLOT.ink) seen.add(t);
          }
        if (transparent || seen.size !== 1) continue;
        const [only] = seen;
        if (only === SLOT.eye) continue;
        prep.fill[p] = only;
        prep.dark[p] = 1;
        count++;
      }
  }
  return count;
}

/**
 * Give back the crispness averaging takes: a pixel moves away from the mean lightness of the
 * filled pixels around it. Empty pixels take no part, so the silhouette gets no halo.
 */
export function sharpen({ lab, slot, w: W, h: H }, amount, { except = new Set() } = {}) {
  const L = Float32Array.from({ length: W * H }, (_, i) => lab[i * 3]);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      if (!slot[i] || except.has(slot[i])) continue;
      let sum = 0,
        n = 0;
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          const X = x + dx,
            Y = y + dy;
          if (X < 0 || Y < 0 || X >= W || Y >= H || !slot[Y * W + X]) continue;
          const wt = dx && dy ? 1 : dx || dy ? 2 : 4;
          sum += L[Y * W + X] * wt;
          n += wt;
        }
      lab[i * 3] = Math.max(0, Math.min(100, L[i] + (L[i] - sum / n) * amount));
    }
}

/** No reduction: the native pixels as drawn (same output shape as reduce()). */
export function copyNative(seg, prep) {
  const { w, h } = seg;
  const W = w + 2,
    H = h + 2;
  const out = {
    w: W,
    h: H,
    slot: new Uint8Array(W * H),
    lab: new Float32Array(W * H * 3),
    dark: new Float32Array(W * H),
    offset: [0, 0],
    scale: 1,
    mapPoint: (x, y) => [x + 1, y + 1],
  };
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const p = y * w + x,
        q = (y + 1) * W + x + 1;
      out.slot[q] = prep.fill[p];
      out.dark[q] = prep.dark[p];
      for (let k = 0; k < 3; k++) out.lab[q * 3 + k] = seg.lab[p * 3 + k];
    }
  return out;
}

/**
 * Reduce to a target scale `s` (target px per native px). Returns
 * { w, h, slot: Uint8Array, lab: Float32Array(3n), dark: Float32Array, offset }
 * where lab is the mean Lab of the winning slot's pixels in each footprint and
 * dark is the fraction of those that were absorbed ink (drives shade 0).
 */
export function reduce(seg, prep, s, opts = {}) {
  const { w, h } = seg;
  // s may be anisotropic ({ x, y }) when a sheet's fake pixels were not square
  const sx = typeof s === 'number' ? s : s.x,
    sy = typeof s === 'number' ? s : s.y;
  const W = Math.ceil(w * sx) + 2,
    H = Math.ceil(h * sy) + 2;
  const alphaMin = opts.alphaMin ?? 0.5;
  const thinMin = opts.thinMin ?? 0.3;
  const invx = 1 / sx,
    invy = 1 / sy;
  const head = opts.head || null; // native head box: skin there wins close contests (faces read)
  const faceBoost = opts.faceBoost ?? 1.6;
  const share = opts.share ?? 0;
  const inkShare = opts.inkShare ?? share;

  const sample = (ox, oy, full) => {
    const slot = new Uint8Array(W * H);
    const lab = full ? new Float32Array(W * H * 3) : null;
    const darkF = full ? new Float32Array(W * H) : null;
    let crisp = 0;
    const cov = new Float64Array(32);
    const score = new Float64Array(32);
    const acc = full ? new Float64Array(32 * 4) : null;
    for (let Y = 0; Y < H; Y++)
      for (let X = 0; X < W; X++) {
        const ax = (X - 1) * invx - ox,
          bx = ax + invx,
          ay = (Y - 1) * invy - oy,
          by = ay + invy;
        cov.fill(0);
        score.fill(0);
        if (acc) acc.fill(0);
        let total = 0;
        for (let y = Math.max(0, Math.floor(ay)); y < Math.min(h, Math.ceil(by)); y++) {
          const fy = Math.min(by, y + 1) - Math.max(ay, y);
          if (fy <= 0) continue;
          for (let x = Math.max(0, Math.floor(ax)); x < Math.min(w, Math.ceil(bx)); x++) {
            const fx = Math.min(bx, x + 1) - Math.max(ax, x);
            if (fx <= 0) continue;
            const p = y * w + x;
            const sl = prep.fill[p];
            if (!sl) continue;
            const a = (fx * fy) / (invx * invy);
            cov[sl] += a;
            const inHead = head && x >= head[0] && x < head[2] && y >= head[1] && y < head[3];
            score[sl] += a * (inHead && (sl === SLOT.skin || sl === SLOT.eye) ? faceBoost : 1);
            total += a;
            if (acc) {
              acc[sl * 4] += seg.lab[p * 3] * a;
              acc[sl * 4 + 1] += seg.lab[p * 3 + 1] * a;
              acc[sl * 4 + 2] += seg.lab[p * 3 + 2] * a;
              acc[sl * 4 + 3] += prep.dark[p] * a;
            }
          }
        }
        let thin = 0;
        for (const t of WEAPON_SLOTS) thin += cov[t];
        crisp += Math.abs(2 * Math.min(1, total) - 1);
        const opaque = total >= alphaMin || thin >= thinMin || cov[SLOT.eye] > 0.2;
        if (!opaque) continue;
        let best = 0,
          bv = 0;
        for (let sl = 1; sl < 32; sl++) {
          const v = score[sl] * (PRIORITY[sl] ?? 1);
          if (v > bv) {
            bv = v;
            best = sl;
          }
        }
        const t = Y * W + X;
        slot[t] = best;
        if (full && cov[best] > 0) {
          // the winning material's colour with some of what it shares the pixel with: edges
          // between materials stay put without the staircase of an all-or-nothing vote
          let sum = 0;
          for (let sl = 1; sl < 32; sl++) {
            if (!cov[sl]) continue;
            const wt = sl === best ? 1 : sl === SLOT.ink ? inkShare : share;
            sum += cov[sl] * wt;
            for (let k = 0; k < 3; k++) lab[t * 3 + k] += acc[sl * 4 + k] * wt;
          }
          for (let k = 0; k < 3; k++) lab[t * 3 + k] /= sum;
          darkF[t] = acc[best * 4 + 3] / cov[best];
        }
      }
    return { slot, lab, dark: darkF, crisp };
  };

  // choose the sampling phase that keeps the silhouette crispest
  let bestPhase = [0, 0],
    bestCrisp = -1;
  const phases = opts.phases ?? 4;
  for (let i = 0; i < phases; i++)
    for (let j = 0; j < phases; j++) {
      const ox = (i / phases) * invx,
        oy = (j / phases) * invy;
      const { crisp } = sample(ox, oy, false);
      if (crisp > bestCrisp + 1e-9) {
        bestCrisp = crisp;
        bestPhase = [ox, oy];
      }
    }
  const out = sample(bestPhase[0], bestPhase[1], true);
  return {
    w: W,
    h: H,
    slot: out.slot,
    lab: out.lab,
    dark: out.dark,
    offset: bestPhase,
    scale: s,
    mapPoint: (x, y) => [(x + bestPhase[0]) * sx + 1, (y + bestPhase[1]) * sy + 1],
  };
}

/**
 * Thin structures (at most two native pixels wide) of line-like materials — trims,
 * hems, gold thread, blades, shafts — lose area contests and come out as broken
 * blotches. Trace them instead: every pixel of a long thin run is mapped to the target
 * grid (`mapPoint`), giving a continuous one-pixel line. Returns [{ x, y, slot, lab }].
 */
export function thinLines(w, h, fill, lab, s, mapPoint, slots, { minLength = null } = {}) {
  const n = w * h;
  const out = [];
  const sm = typeof s === 'number' ? s : Math.min(s.x, s.y);
  const minLen = minLength ?? Math.max(4, Math.ceil(2.2 / sm));
  for (const slot of slots) {
    const M = new Uint8Array(n);
    let any = false;
    for (let p = 0; p < n; p++)
      if (fill[p] === slot) {
        M[p] = 1;
        any = true;
      }
    if (!any) continue;
    // chamfer distance to the outside of M
    const d = new Float32Array(n);
    for (let p = 0; p < n; p++) d[p] = M[p] ? 99 : 0;
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const p = y * w + x;
        if (!d[p]) continue;
        d[p] = Math.min(d[p], x > 0 ? d[p - 1] + 1 : 1, y > 0 ? d[p - w] + 1 : 1);
      }
    for (let y = h - 1; y >= 0; y--)
      for (let x = w - 1; x >= 0; x--) {
        const p = y * w + x;
        if (!d[p]) continue;
        d[p] = Math.min(d[p], x < w - 1 ? d[p + 1] + 1 : 1, y < h - 1 ? d[p + w] + 1 : 1);
      }
    // thin: no pixel of the run within 1 px is 2+ deep
    const thin = new Uint8Array(n);
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const p = y * w + x;
        if (!M[p]) continue;
        let deep = false;
        for (let dy = -1; dy <= 1 && !deep; dy++)
          for (let dx = -1; dx <= 1; dx++) {
            const X = x + dx,
              Y = y + dy;
            if (X >= 0 && Y >= 0 && X < w && Y < h && d[Y * w + X] >= 2) {
              deep = true;
              break;
            }
          }
        if (!deep) thin[p] = 1;
      }
    // long runs only (8-connected)
    const seen = new Uint8Array(n);
    for (let p0 = 0; p0 < n; p0++) {
      if (!thin[p0] || seen[p0]) continue;
      const comp = [p0];
      seen[p0] = 1;
      for (let k = 0; k < comp.length; k++) {
        const x = comp[k] % w,
          y = (comp[k] / w) | 0;
        for (let dy = -1; dy <= 1; dy++)
          for (let dx = -1; dx <= 1; dx++) {
            const X = x + dx,
              Y = y + dy;
            if (X < 0 || Y < 0 || X >= w || Y >= h) continue;
            const q = Y * w + X;
            if (thin[q] && !seen[q]) {
              seen[q] = 1;
              comp.push(q);
            }
          }
      }
      if (comp.length < minLen) continue;
      for (const p of comp) {
        const [X, Y] = mapPoint((p % w) + 0.5, ((p / w) | 0) + 0.5);
        out.push({
          x: Math.floor(X),
          y: Math.floor(Y),
          slot,
          lab: [lab[p * 3], lab[p * 3 + 1], lab[p * 3 + 2]],
        });
      }
    }
  }
  return out;
}
