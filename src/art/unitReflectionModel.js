// unitReflectionModel — pure plan of a map unit's reflection in still water (no Phaser, no DOM).
//
// Where a place's floor is a mirror (placeLooks: the Lieutenant's lake), a unit has a
// reflection in place of its ground shadow: its own sprite upside down below its feet, a
// little shorter, sunk toward the water's violet and broken by a few still ripples. One small
// texture per sprite frame and facing, exactly as unitShadowModel plans shadows.

export const UNIT_REFLECTION = Object.freeze({
  // Baked at the board's own pixel size (sprites carry two of theirs to each of the board's),
  // averaged, so a reflection is never crisper than the unit above it. Half the pixels, too.
  shrink: 2,
  squash: 0.84, // seen from above, a reflection is a little shorter than its unit
  tint: [70, 62, 132],
  mix: 0.24, // how far each colour sinks toward the water
  alphaTop: 0.95,
  alphaEnd: 0.42,
  // Ripples, in baked rows: a band this tall slips a pixel sideways every `every` bands.
  band: 3,
  every: 3,
  slip: 1,
});

/**
 * @param {Uint8ClampedArray} rgba the frame's pixels, row-major
 * @returns {{ width:number, height:number, data:Uint8ClampedArray, foot:number, pad:number,
 *   shrink:number } | null}
 *   `foot` is the frame's ground row (frame pixels); the reflection's first row belongs just
 *   below it. `pad` and the size are in baked pixels.
 */
export function planUnitReflection(rgba, width, height, { flipX = false, threshold = 96 } = {}) {
  const K = UNIT_REFLECTION;
  let foot = -1;
  let top = height;
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++)
      if (rgba[(y * width + x) * 4 + 3] >= threshold) {
        if (y > foot) foot = y;
        if (y < top) top = y;
      }
  if (foot < 0) return null;
  const n = K.shrink;
  const tall = foot - top + 1;
  const h = Math.max(1, Math.round((tall * K.squash) / n));
  const inner = Math.ceil(width / n);
  const pad = K.slip;
  const w = inner + pad * 2;
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    const from = foot - Math.floor((y * n) / K.squash);
    const band = Math.floor(y / K.band);
    const beat = band % (K.every * 2);
    const slip =
      band < 1 ? 0 : beat === K.every - 1 ? K.slip : beat === K.every * 2 - 1 ? -K.slip : 0;
    const fade = K.alphaTop + (K.alphaEnd - K.alphaTop) * (y / h);
    for (let x = 0; x < inner; x++) {
      let r = 0,
        g = 0,
        b = 0,
        a = 0;
      for (let j = 0; j < n; j++)
        for (let i = 0; i < n; i++) {
          const sx = x * n + i;
          const sy = from - j;
          if (sx >= width || sy < top) continue;
          const s = (sy * width + (flipX ? width - 1 - sx : sx)) * 4;
          const v = rgba[s + 3];
          r += rgba[s] * v;
          g += rgba[s + 1] * v;
          b += rgba[s + 2] * v;
          a += v;
        }
      if (!a) continue;
      const d = (y * w + x + pad + slip) * 4;
      data[d] = (r / a) * (1 - K.mix) + K.tint[0] * K.mix;
      data[d + 1] = (g / a) * (1 - K.mix) + K.tint[1] * K.mix;
      data[d + 2] = (b / a) * (1 - K.mix) + K.tint[2] * K.mix;
      data[d + 3] = (a / (n * n)) * fade;
    }
  }
  return { width: w, height: h, data, foot, pad, shrink: n };
}
