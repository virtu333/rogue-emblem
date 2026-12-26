// IndexedSprite: the traced map sprite before colour — every pixel is
// (slot, shade 0..4, in quarter steps between the five steps of a ramp). Outline pixels are generated later (render), so `slot`
// holds only the fill. Pure.
import { SLOT } from './slots.mjs';

// A painted sprite (lib/paint.mjs) also remembers which pixel of the rest pose each of its
// pixels is: `shade` then holds OWN * (index + 1) + tone, so a frame that moves a pixel moves
// its colour with it. 0..4 alone is a shade of the material's ramp.
export const OWN = 8;
export const toneIn = (shade) => shade % OWN;
export const ownIndex = (shade) => Math.floor(shade / OWN) - 1;

/** A shade one or more steps lighter or darker, still the same pixel. */
export const stepShade = (shade, by) => {
  const tone = toneIn(shade);
  return shade - tone + Math.max(0, Math.min(4, tone + by));
};

export class IndexedSprite {
  constructor(w, h) {
    this.w = w;
    this.h = h;
    this.slot = new Uint8Array(w * h);
    this.shade = new Float32Array(w * h);
    // the drawing's own colour (Lab) per pixel, NaN where a pixel has none; null once painted
    this.lab = null;
    this.meta = {};
  }

  clone() {
    const o = new IndexedSprite(this.w, this.h);
    o.slot.set(this.slot);
    o.shade.set(this.shade);
    o.lab = this.lab && this.lab.slice();
    o.meta = JSON.parse(JSON.stringify(this.meta));
    return o;
  }

  inside(x, y) {
    return x >= 0 && y >= 0 && x < this.w && y < this.h;
  }

  at(x, y) {
    return this.inside(x, y) ? this.slot[y * this.w + x] : SLOT.empty;
  }

  shadeAt(x, y) {
    return this.inside(x, y) ? this.shade[y * this.w + x] : 0;
  }

  /** The drawing's own colour of a pixel, or null. */
  labAt(x, y) {
    const i = (y * this.w + x) * 3;
    return this.lab && this.inside(x, y) && Number.isFinite(this.lab[i])
      ? this.lab.subarray(i, i + 3)
      : null;
  }

  set(x, y, slot, shade, lab = null) {
    if (!this.inside(x, y)) return;
    const i = y * this.w + x;
    this.slot[i] = slot;
    this.shade[i] = shade;
    if (this.lab) this.lab.set(lab || [NaN, NaN, NaN], i * 3);
  }

  /** Opaque bounds (fill only). */
  bounds(filter = null) {
    let x0 = Infinity,
      y0 = Infinity,
      x1 = -1,
      y1 = -1;
    for (let y = 0; y < this.h; y++)
      for (let x = 0; x < this.w; x++) {
        const s = this.slot[y * this.w + x];
        if (!s || (filter && !filter(s))) continue;
        x0 = Math.min(x0, x);
        x1 = Math.max(x1, x);
        y0 = Math.min(y0, y);
        y1 = Math.max(y1, y);
      }
    if (x1 < 0) return null;
    return { x: x0, y: y0, width: x1 - x0 + 1, height: y1 - y0 + 1 };
  }

  /** Copy into a larger canvas at (dx, dy). */
  placed(W, H, dx, dy) {
    const o = new IndexedSprite(W, H);
    o.meta = JSON.parse(JSON.stringify(this.meta));
    if (this.lab) o.lab = new Float32Array(W * H * 3).fill(NaN);
    for (let y = 0; y < this.h; y++)
      for (let x = 0; x < this.w; x++) {
        const s = this.slot[y * this.w + x];
        if (!s) continue;
        o.set(x + dx, y + dy, s, this.shade[y * this.w + x], this.labAt(x, y));
      }
    return o;
  }

  toJSON() {
    return {
      w: this.w,
      h: this.h,
      slot: Array.from(this.slot),
      shade: Array.from(this.shade),
      meta: this.meta,
    };
  }

  static fromJSON(j) {
    const o = new IndexedSprite(j.w, j.h);
    o.slot.set(j.slot);
    o.shade.set(j.shade);
    o.meta = j.meta || {};
    return o;
  }
}
