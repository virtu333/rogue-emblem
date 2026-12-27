// The Lieutenant's hooded soldiers (roster.mjs HOODED_SOLDIERS): what their sprites need after
// the palette. The empire's iron is lifted a step so black-and-plum figures read on dark ground,
// and the one red slash of their eyes, which tracing thins to a stray pixel, is drawn again in
// the black of the hood. Pure.

const WINDOW = 8; // the black of an opened hood, in px of the 128 px cell
const HOT = [255, 58, 48, 255];
const RED = [214, 34, 40, 255];
const DIM = [120, 16, 28, 255];
// a corrupted soldier's eyes are the violet every corrupted unit's are (lib/treat.mjs)
const VIOLET = new Map([
  [HOT, [236, 206, 255, 255]],
  [RED, [190, 122, 226, 255]],
  [DIM, [88, 44, 128, 255]],
]);
const SLASH = [
  [1, 4, DIM],
  [2, 4, RED],
  [3, 3, HOT],
  [4, 3, HOT],
  [5, 3, RED],
  [6, 2, RED],
  [2, 5, DIM],
  [3, 4, RED],
  [4, 4, DIM],
];

const at = (im, x, y) => (y * im.w + x) * 4;

/** 1 on the hood's black, a little on the drawing's own red mark, else 0. */
function blackness(im, x, y) {
  const [r, g, b, a] = im.d.slice(at(im, x, y), at(im, x, y) + 4);
  if (!a) return 0;
  if (r < 36 && g < 26 && b < 36) return 1;
  return r > 60 && g < 60 && g < r * 0.45 && b < r * 0.62 ? 0.4 : 0;
}

/** Top-left of the blackest window: in the figure's head, or within 3 px of `near`. */
function opening(im, near = null) {
  const b = im.alphaBounds(0);
  const xs = near ? [near.x - 2, near.x + 3] : [b.x + 3, b.x + b.width - WINDOW - 2];
  const ys = near ? [near.y - 3, near.y + 4] : [b.y + 4, b.y + Math.floor(b.height * 0.36)];
  let best = { score: -1, x: 0, y: 0 };
  for (let y = ys[0]; y < ys[1]; y++)
    for (let x = xs[0]; x < xs[1]; x++) {
      let score = 0;
      for (let j = 0; j < WINDOW; j++)
        for (let i = 0; i < WINDOW; i++) score += blackness(im, x + i, y + j);
      if (score > best.score) best = { score, x, y };
    }
  return best;
}

function drawEyes(im, { x, y }, corrupt) {
  for (let j = 0; j < WINDOW; j++)
    for (let i = 1; i < WINDOW - 1; i++)
      if (blackness(im, x + i, y + j) === 0.4) im.set(x + i, y + j, [12, 7, 14, 255]);
  for (const [i, j, c] of SLASH) im.set(x + i, y + j, corrupt ? VIOLET.get(c) : c);
}

/** Crimson sash, plum hood and grey plate, each a step brighter. */
function lift(im) {
  for (let i = 0; i < im.d.length; i += 4) {
    if (!im.d[i + 3]) continue;
    const [r, g, b] = im.d.slice(i, i + 3);
    const m = Math.max(r, g, b);
    const mid = m > 38 && m < 150;
    let k = null;
    if (r > 90 && g < r * 0.42 && b < r * 0.52) k = [1.32, 1.15, 1.1];
    else if (mid && r > g * 1.35 && b > g * 1.05) k = [1.32, 1.2, 1.2];
    else if (mid && Math.abs(r - b) < 34) {
      const up = 1.3 - ((m - 38) / 112) * 0.12;
      k = [up, up, up * 1.04];
    }
    if (!k) continue;
    im.d[i] = Math.min(k[0] === 1.32 && r > 90 ? 238 : 255, r * k[0]);
    im.d[i + 1] = Math.min(255, g * k[1]);
    im.d[i + 2] = Math.min(255, b * k[2]);
  }
}

/** Finish a hooded soldier's idle frames in place (the eyes follow the head's bob). */
export function finishHooded(frames, { corrupt = false } = {}) {
  let first = null;
  for (const im of frames) {
    const found = opening(im, first);
    first ??= found;
    if (!corrupt) lift(im);
    drawEyes(im, found, corrupt);
  }
  return frames;
}
