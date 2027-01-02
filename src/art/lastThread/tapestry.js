// tapestry.js — the cloth on the loom at camp (ui/lastThread/CampLoom.js): one ring of it for
// each lord who came home from a hard winter, drawn in from the outside, so the gap left in the
// middle is an eye that closes as they come. Once it is whole the gap is sewn shut. Painted in
// code, in the lords' own colours. Pure: no Phaser, no canvas; its noise is seeded.
//
// `small` is the same cloth at a third of the size, for the camp itself.

import { clamp } from './pixelKit.js';

const W = 184;
const H = 150;
const SMALL = 3;
const [CX, CY, X0, X1, Y0, Y1] = [92, 76, 18, 165, 26, 124];

const hex = (s) => [1, 3, 5].map((i) => parseInt(s.slice(i, i + 2), 16));
const ramp = (...colours) => colours.map(hex);
const INK = ramp('#07060b', '#0e0c14', '#16131e', '#211d2b', '#2e293a', '#403949', '#58505e', '#766b77', '#978b94', '#bdb0aa', '#ddd0bd', '#f4ecdb'); // prettier-ignore
const EMBER = ramp('#2a170e', '#4f2c16', '#80461f', '#b3702c', '#dca044', '#f3cb6c', '#fff0bd');
const SKY = INK.slice(0, 5);
const BORDER = ramp('#170c24', '#211533', '#2c1645', '#3a1c5c', '#4a2270', '#5c2c86');
const CREAM = ramp('#403949', '#766b77', '#a89c96', '#cdbfae', '#e6dac6', '#fbf4e4');
const RED = ramp('#22090f', '#44111c', '#6e1a28', '#9e2632', '#cc4038', '#ec7a5c');
const WARP = ramp('#1b1722', '#2e293a', '#58505e', '#978b94', '#ddd0bd');
const WOOD = ramp('#120b0b', '#24140f', '#3d2316', '#5c371f', '#7c4e2b');
const GROUND = ramp('#0e0c14', '#16131e', '#221a20');
const BEHIND = [...ramp('#07060b', '#120a0c'), ...EMBER];
/** Each lord's own colours, dark to light, in the order the rings go in. */
const LORDS = Object.freeze({
  Edric: ramp('#0a1f22', '#0f3538', '#17504f', '#22706a', '#3c958a', '#79c2b2'),
  Sera: ramp('#1d0f30', '#30184a', '#472a66', '#644186', '#8a66a8', '#bd9fd0'),
  Voss: ramp('#141a0f', '#26301a', '#3c4a26', '#586a35', '#7f9150', '#b1bf7c'),
  Kira: ramp('#1f1620', '#3a2a3b', '#5a4a5e', '#847688', '#b0a5b0', '#dcd5da'),
  Rowan: ramp('#2a170e', '#54280f', '#86431a', '#b8682a', '#dd9648', '#f5cd8c'),
  Astrid: ramp('#0c1630', '#162a50', '#234575', '#3a659b', '#6791bf', '#a9c8e2'),
  Cael: ramp('#210f0d', '#3f1a15', '#66291f', '#8c4030', '#b0664b', '#d79a78'),
});
export const LOOM_LORDS = Object.freeze(Object.keys(LORDS));
/** A lord's cloth as the page shows it beside a name: `[dark, light]` CSS colours. */
export const clothColours = (lord) =>
  (LORDS[lord] ? [LORDS[lord][2], LORDS[lord][4]] : []).map((c) => `rgb(${c.join(',')})`);
/** The outer edge of each ring, then of what is left open at seven. */
const EDGES = [1.24, 1.03, 0.85, 0.69, 0.54, 0.4, 0.27, 0.13];
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((v) => v / 16 + 1 / 32);

const hash = (x, y, s) => {
  let h = (x * 374761393 + y * 668265263 + s * 2246822519) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
function noise(x, y, sx, sy, s) {
  const [fx, fy] = [x / sx, y / sy];
  const [ix, iy] = [Math.floor(fx), Math.floor(fy)];
  const tx = (fx - ix) ** 2 * (3 - 2 * (fx - ix));
  const ty = (fy - iy) ** 2 * (3 - 2 * (fy - iy));
  const at = (i, j) => hash(ix + i, iy + j, s);
  const top = at(0, 0) * (1 - tx) + at(1, 0) * tx;
  return top * (1 - ty) + (at(0, 1) * (1 - tx) + at(1, 1) * tx) * ty;
}
/** The closed lid sags a little, as a sleeping eye does. */
const seam = (x) => CY + 7 * (1 - ((x - CX) / 58) ** 2) - 2.5;
/** Half the height of an opening of size `s`, `x` from its middle. */
const almond = (s, x) => (0.5 + 43 * s ** 1.1) * (1 - (Math.abs(x) / (24 + 92 * s ** 0.85)) ** 2.1);

/** Which opening a point lies on the rim of: how far out it is, as the rings count. */
function sizeAt(x, y, mid) {
  const up = Math.abs(y + (noise(x, y, 16, 9, 3) - 0.5) * 4 - mid);
  let lo = 0;
  let hi = 2.6;
  for (let i = 0; i < 13; i++) {
    const half = (lo + hi) / 2;
    if (almond(half, x - CX) >= up) hi = half;
    else lo = half;
  }
  return hi;
}

/**
 * @param {Iterable<string>} lords  whose lengths are on it
 * @param {{ whole?: boolean, small?: boolean }} [o]  `whole`: sewn shut
 * @returns {{ w: number, h: number, px: Uint32Array }}
 */
export function paintTapestry(lords, { whole = false, small = false } = {}) {
  const on = new Set(lords);
  const rings = whole ? LOOM_LORDS : LOOM_LORDS.filter((name) => on.has(name));
  const k = small ? SMALL : 1;
  const [w, h] = [Math.floor(W / k), Math.floor(H / k)];
  const px = new Uint32Array(w * h);
  const put = (x, y, [r, g, b]) => {
    const [i, j] = [Math.floor(x / k), Math.floor(y / k)];
    if (i >= 0 && j >= 0 && i < w && j < h)
      px[j * w + i] = ((255 << 24) | (b << 16) | (g << 8) | r) >>> 0;
  };
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      const x = i * k + (k >> 1);
      const y = j * k + (k >> 1);
      const dither = BAYER[(j % 4) * 4 + (i % 4)];
      const pick = (colours, v) => {
        const f = clamp(v, 0, 1) * (colours.length - 1);
        const n = Math.min(Math.floor(f), colours.length - 1);
        return colours[Math.min(n + (f - n > dither ? 1 : 0), colours.length - 1)];
      };
      let ink = null;
      const beam = (x0, x1, y0, y1, upright) => {
        if (x < x0 || x > x1 || y < y0 || y > y1) return;
        const t = upright ? (x - x0) / (x1 - x0) : (y - y0) / (y1 - y0);
        const grain = (upright ? noise(x, y, 3, 40, 21) : noise(x, y, 40, 3, 22)) - 0.5;
        ink = pick(WOOD, 0.72 - 0.6 * t + 0.5 * grain);
      };
      const cloth = x >= X0 && x <= X1 && y >= Y0 && y <= Y1;
      const strung = small ? i % 2 === 0 : x % 3 === 0;
      if (cloth) {
        const s = sizeAt(x, y, whole ? seam(x) : CY);
        const e = Math.hypot((x - CX) / 23, (y - CY) / 23);
        // What is behind it: a light through bare threads, with something dark down its middle.
        if (!rings.length) {
          const d = Math.hypot((x - CX) / 1.4, y - CY);
          ink = strung
            ? pick(INK.slice(3, 8), 0.35 + 0.5 * Math.exp(-((d / 46) ** 2)))
            : pick([INK[0], INK[1], INK[2], EMBER[0]], 0.55 - d / 110);
        } else if (strung) ink = pick(WARP, 0.16 + 0.75 * Math.exp(-((e / 1.1) ** 2)));
        else {
          const turn = Math.atan2(y - CY, x - CX);
          const streak = 0.5 + 0.5 * Math.sin(turn * 23 + 3 * noise(x, y, 6, 6, 5));
          const lid = Math.sqrt(clamp(1 - ((y - CY) / 19) ** 2, 0, 1));
          ink = Math.abs(x - CX) < 3.6 * lid ? INK[0] : pick(BEHIND, clamp(1.12 - e * 0.92, 0, 1) * (0.72 + 0.28 * streak)); // prettier-ignore
        }
        const tooth = ((i + j) % 2 ? 0 : 0.1) - (j % 3 ? 0 : 0.1) - (i % 3 ? 0 : 0.05);
        const fold = (noise(x, y, 26, 12, 9) - 0.5) * 0.3 + (noise(x, y, 7, 30, 13) - 0.5) * 0.2;
        // A woven band, lit on the edge nearest the gap.
        const lay = (colours, u) => {
          const v = 0.3 + 0.46 * (1 - clamp(u, 0, 1)) ** 1.3 + tooth + fold;
          const shade = (u > 0.88 ? 0.2 : 0) + Math.abs(x - CX) / 800 + (Math.sin(u * 15 + noise(x, y, 20, 9, 17) * 5) > 0.55 ? 0.09 : 0); // prettier-ignore
          ink = pick(colours, v - shade);
        };
        if (rings.length && s > EDGES[0]) lay(BORDER, clamp((s - EDGES[0]) / 0.5, 0, 0.85));
        rings.forEach((name, n) => {
          const inner = whole && n === rings.length - 1 ? 0 : EDGES[n + 1];
          if (s <= EDGES[n] && s > inner) lay(LORDS[name], (s - inner) / (EDGES[n] - inner));
        });
        // Gold catches the edge of what is open.
        const open = EDGES[rings.length];
        const rim = (rings.length < 5 ? 0.032 : 0.022) * (small ? 1.6 : 1);
        if (rings.length && !whole && s > open && s < open + rim && dither < 0.72)
          ink = pick(EMBER.slice(2, 6), 0.8 - Math.abs(x - CX) / 90);
      } else if (y > H - 7) ink = pick(GROUND, 0.4 + 0.4 * noise(x, y, 8, 3, 31));
      beam(7, 11, 12, H - 6, true);
      beam(172, 176, 12, H - 6, true);
      beam(2, 181, 15, 20, false);
      // Behind it all is the camp's own night: the small one is a cut-out.
      if (!ink && !small) ink = pick(SKY, 0.2 + (0.32 * y) / H);
      if (ink) put(x, y, ink);
    }
  const tied = small ? 18 : 12;
  for (let x = X0 + 1; x < X1; x += tied)
    for (let y = 14; y <= Y0; y++) put(x + (small ? 0 : y % 2), y, INK[y % 2 ? 8 : 6]);
  for (let x = X0; x <= X1; x += small ? 6 : 3) {
    const long = 5 + Math.floor(hash(x, 1, 5) * 6);
    for (let n = 0; n < long; n++)
      put(x + (n > long * 0.6 ? Math.floor(hash(x, n, 6) * 3) - 1 : 0), Y1 + 1 + n, rings.length ? INK[n < 3 ? 6 : 5] : INK[4]); // prettier-ignore
  }
  if (whole) sew(put, small);
  return { w, h, px };
}

/** The last thread, across the closed lid: undyed where it holds, red at the end it was left. */
function sew(put, small) {
  const [x0, x1] = [CX - 56, CX + 56];
  for (let x = x0; x <= x1; x++) put(x, Math.round(seam(x)), hex('#120a18'));
  const stitches = small ? 8 : 15;
  let last = x0;
  for (let n = 0; n < stitches; n++) {
    const x = Math.round(x0 + 4 + ((x1 - x0 - 8) * n) / (stitches - 1));
    const y = Math.round(seam(x));
    const red = n - Math.floor(stitches * 0.68);
    for (const [
      way,
      c,
    ] of [[1, red < 0 ? CREAM[3] : RED[3]], [-1, red < 0 ? CREAM[5] : RED[red ? 4 : 5]]]) // prettier-ignore
      for (let q = -4; q <= 4; q++) put(x + way * Math.round(q * 0.6), y + q, c);
    last = x + 3;
  }
  // Its tail hangs from the last stitch, with the needle still on it.
  const y = seam(last);
  let [px, py] = [last, y];
  for (let n = 0; n < 40; n++) {
    px = last + 2.6 * Math.sin(n / 6) + Math.min(n, 6) * 0.7;
    py = y + n;
    put(Math.round(px), Math.round(py), RED[n % 3 ? 4 : 3]);
  }
  for (let n = 0; n < 9; n++)
    put(Math.round(px) + (n >> 2), Math.round(py) + 1 + n, INK[n < 7 ? 11 : 9]);
}
