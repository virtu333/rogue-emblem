// unitShadowModel — pure plan of a map unit's ground shadow (no Phaser, no DOM).
//
// The terrain's trees, forts and pillars cast a billboard shadow toward the bottom-right
// (a low sun from the upper-left, src/art/terrain/sprite.js). A unit casts the same kind
// of shadow from its own silhouette, so it stands on the ground the trees stand on: a
// pixel h rows above the feet lands h*(a, b) from its foot, one flat ink step, and the
// rows that touch the ground leave a deeper contact pool under the feet. Pixel-crisp:
// two flat alphas, no blur.

export const UNIT_SHADOW = Object.freeze({
  // The same sun as the trees (bottom-right), cast a little longer: a unit's feet sit
  // under its ring and HP bar, so a tree-length shadow would hide beneath them.
  a: 0.55,
  b: 0.3,
  ink: [11, 10, 20],
  castAlpha: 0.34,
  contactAlpha: 0.52,
  // Rows above the feet that count as touching the ground.
  contactRows: 3,
});

/**
 * Project a sprite's alpha mask into its shadow.
 * @param {Uint8ClampedArray|Uint8Array} alpha one byte per pixel, row-major
 * @param {number} width
 * @param {number} height
 * @param {{ flipX?: boolean, threshold?: number }} [options]
 * @returns {{ width:number, height:number, data:Uint8ClampedArray, foot:number } | null}
 *   RGBA in the sprite's own pixel grid, top-left aligned with the sprite.
 */
export function planUnitShadow(alpha, width, height, { flipX = false, threshold = 96 } = {}) {
  const { a, b, ink, castAlpha, contactAlpha, contactRows } = UNIT_SHADOW;
  const solid = (x, y) => alpha[y * width + (flipX ? width - 1 - x : x)] >= threshold;
  let foot = -1;
  let top = height;
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++)
      if (solid(x, y)) {
        if (y > foot) foot = y;
        if (y < top) top = y;
      }
  if (foot < 0) return null;
  const maxH = foot - top;
  const outW = width + Math.ceil(maxH * a) + 3;
  const outH = Math.max(height, foot + Math.ceil(maxH * b) + 3);
  const level = new Uint8Array(outW * outH);
  const put = (x, y, v) => {
    if (x < 0 || y < 0 || x >= outW || y >= outH) return;
    const i = y * outW + x;
    if (level[i] < v) level[i] = v;
  };
  for (let y = top; y <= foot; y++)
    for (let x = 0; x < width; x++) {
      if (!solid(x, y)) continue;
      const h = foot - y;
      const sx = Math.round(x + h * a);
      const sy = Math.round(foot + h * b);
      // Two pixels wide, as the trees' shadows, so a thin silhouette leaves no gaps.
      put(sx, sy, 1);
      put(sx + 1, sy, 1);
      if (h < contactRows) {
        // The contact pool: under the foot and one row beyond it on either side.
        for (let dx = -1; dx <= 2; dx++) put(x + dx, foot + 1, 2);
        put(x, foot + 2, 2);
        put(x + 1, foot + 2, 2);
      }
    }
  const data = new Uint8ClampedArray(outW * outH * 4);
  for (let i = 0; i < level.length; i++) {
    if (!level[i]) continue;
    data[i * 4] = ink[0];
    data[i * 4 + 1] = ink[1];
    data[i * 4 + 2] = ink[2];
    data[i * 4 + 3] = Math.round((level[i] === 2 ? contactAlpha : castAlpha) * 255);
  }
  return { width: outW, height: outH, data, foot };
}
