// corruption — "the image splits": the corrupted sprites' treatment, taken off and put back
// (pure). tools/art/sprite-trace/lib/treat.mjs `splitImage` bakes it into the shipped frames:
// two thin slices of the figure slide a pixel sideways with a lit violet tear at the leading
// edge, over a faint after-image. A pose is cut from the figure underneath, then split again
// where the same seed says. tests/SpriteRig.test.js holds the two files to each other.
import { makeImage, pixelAt, packRgba } from './rigPixels.js';

const GHOST = packRgba(74, 34, 112, 110);
const TEAR = packRgba(168, 99, 204);

// FNV-1a, the tracer's seed for a sprite's own key (tools/art/sprite-trace/lib/identity.mjs)
function hashString(text) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0;
}

const solid = (c) => c >>> 24 === 255;

function solidRows(img) {
  let top = -1;
  let bottom = -1;
  for (let y = 0; y < img.h; y++)
    for (let x = 0; x < img.w; x++)
      if (solid(img.px[y * img.w + x])) {
        if (top < 0) top = y;
        bottom = y;
        break;
      }
  return top < 0 ? null : { top, span: bottom - top + 1 };
}

/** The two slices for a sprite key: [first row, rows, px moved]. */
export function splitBands(key, { top, span }) {
  let st = (hashString(key) * 7919 + 13) >>> 0;
  const rnd = () => {
    st = (st + 0x6d2b79f5) >>> 0;
    let t = st;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return [
    [top + Math.floor(span * (0.28 + rnd() * 0.1)), 2, 1],
    [top + Math.floor(span * (0.58 + rnd() * 0.12)), 2, -1],
  ];
}

const shiftAt = (bands, y) => bands.find(([by, n]) => y >= by && y < by + n)?.[2] || 0;

/** The figure under the split. The tear's own pixel takes the outline beside it. */
export function mendSplit(img, key) {
  const rows = solidRows(img);
  const out = makeImage(img.w, img.h);
  if (!rows) return out;
  const bands = splitBands(key, rows);
  for (let y = 0; y < img.h; y++) {
    const dx = shiftAt(bands, y);
    for (let x = 0; x < img.w; x++) {
      const c = pixelAt(img, x + dx, y);
      if (solid(c)) out.px[y * img.w + x] = c;
    }
  }
  for (const [by, n, dx] of bands)
    for (let y = by; y < by + n; y++) {
      const from = dx > 0 ? 0 : img.w - 1;
      for (let x = from; x >= 0 && x < img.w; x += dx) {
        const i = y * img.w + x;
        if (!out.px[i]) continue;
        if (out.px[i] === TEAR)
          out.px[i] = [-1, 1].map((d) => edgeInk(out, y + d * n, dx)).find(Boolean) || out.px[i];
        break;
      }
    }
  return out;
}

/** The outline colour a row begins with, seen from the side its slice tore on. */
function edgeInk(img, y, dx) {
  if (y < 0 || y >= img.h) return 0;
  for (let x = dx > 0 ? 0 : img.w - 1; x >= 0 && x < img.w; x += dx) {
    const c = img.px[y * img.w + x];
    if (c) return c;
  }
  return 0;
}

/** Split a figure again, exactly as the baked frames are. */
export function splitAgain(img, key) {
  const rows = solidRows(img);
  const out = makeImage(img.w, img.h);
  if (!rows) return out;
  const { w, h } = img;
  const bands = splitBands(key, rows);
  for (let y = 0; y < h; y++)
    for (let x = 1; x < w; x++) if (img.px[y * w + x]) out.px[y * w + x - 1] = GHOST;
  for (let y = 0; y < h; y++) {
    const dx = shiftAt(bands, y);
    for (let x = 0; x < w; x++) {
      const c = pixelAt(img, x - dx, y);
      if (c) out.px[y * w + x] = c;
    }
    if (!dx) continue;
    for (let x = dx > 0 ? 0 : w - 1; x >= 0 && x < w; x += dx)
      if (solid(out.px[y * w + x])) {
        out.px[y * w + x] = TEAR;
        break;
      }
  }
  return out;
}
