// pixelColor.js — colors as the living pictures' painters use them: packed pixels of a Uint32
// view over ImageData, and their plain [r, g, b] triples. Pure.

const LITTLE = new Uint8Array(new Uint32Array([1]).buffer)[0] === 1;

/** Pack whole 0..255 channels as an opaque pixel. */
export const u32 = LITTLE
  ? (r, g, b) => ((255 << 24) | (b << 16) | (g << 8) | r) >>> 0
  : (r, g, b) => ((r << 24) | (g << 16) | (b << 8) | 255) >>> 0;
export const red = LITTLE ? (c) => c & 255 : (c) => c >>> 24;
export const green = LITTLE ? (c) => (c >>> 8) & 255 : (c) => (c >>> 16) & 255;
export const blue = LITTLE ? (c) => (c >>> 16) & 255 : (c) => (c >>> 8) & 255;

/** '#rrggbb' as [r, g, b]. */
export const rgbOf = (hex) => {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};

export const mix = (a, b, k) => a.map((v, i) => v + (b[i] - v) * k);

/** The packed pixel `c` moved toward (r, g, b) by k. */
export const toward = (c, r, g, b, k) =>
  u32(
    (red(c) + (r - red(c)) * k) | 0,
    (green(c) + (g - green(c)) * k) | 0,
    (blue(c) + (b - blue(c)) * k) | 0,
  );

const byte = (v) => (v < 0 ? 0 : v > 255 ? 255 : v | 0);

/** Fill `table` (place 0 stays clear) with a palette of triples, each changed by `f`. */
export function fillTable(table, palette, f) {
  for (let i = 0; i < palette.length; i++) {
    const [r, g, b] = f(palette[i], i);
    table[i + 1] = u32(byte(r), byte(g), byte(b));
  }
  return table;
}
