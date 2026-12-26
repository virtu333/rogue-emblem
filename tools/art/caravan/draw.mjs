// draw.mjs — the Merchant Caravan's map sprite, drawn in code on the Ink & Ember ramps.
//
//   node tools/art/caravan/draw.mjs [out.png]
//
// A bow-top wagon with its side hatch open for trade: striped canvas in the ally's verdigris,
// lit wares inside, a lantern on the tail. 128x128 art px at the traced sprites' density (2 a
// world px), feet on their foot row, so BattleScene shows it at 64x64 like any unit. Run
// `npm run sync-assets` after writing it.
import sharp from 'sharp';
import { PALETTE } from '../../../src/art/keyart/plateKit.js';

const SIZE = 128;
const FOOT = 88; // first row under the feet (TracedSpriteManifest.json footRow)
const { ink, ember, steel, verdigris, blood } = PALETTE;
const px = new Array(SIZE * SIZE).fill(null);
const at = (x, y) => (x < 0 || y < 0 || x >= SIZE || y >= SIZE ? null : px[y * SIZE + x]);
const set = (x, y, c) => {
  if (x >= 0 && y >= 0 && x < SIZE && y < SIZE) px[y * SIZE + x] = c;
};
const rect = (x, y, w, h, c) => {
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) set(x + i, y + j, c);
};
const line = (x0, y0, x1, y1, c) => {
  const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1);
  for (let i = 0; i <= n; i++)
    set(Math.round(x0 + ((x1 - x0) * i) / n), Math.round(y0 + ((y1 - y0) * i) / n), c);
};
/** Rows of characters, each a colour of `key`; anything else is left alone. */
const stamp = (x, y, rows, key) =>
  rows.forEach((r, j) => [...r].forEach((c, i) => key[c] && set(x + i, y + j, key[c])));

const LEFT = 34;
const RIGHT = 93;
const EAVES = 47;
const FLOOR = 74;

/** Top of the bowed canvas over column x. */
const bow = (x) => {
  const u = (x - (LEFT + RIGHT) / 2) / ((RIGHT - LEFT) / 2 + 3);
  return Math.round(EAVES - 24 * Math.sqrt(Math.max(0, 1 - u * u * u * u)) + 0.5);
};

function shafts() {
  for (const d of [0, 1, 2]) line(92, 73 + d, 108, 85 + d, ember[2 - d]);
  rect(109, 86, 2, 2, ember[2]);
}

function body() {
  for (let y = EAVES; y <= FLOOR; y++) {
    const inset = Math.floor((y - EAVES) / 8);
    for (let x = LEFT + inset; x <= RIGHT - inset; x++) {
      const plank = (y - EAVES) % 7;
      let c = plank === 0 ? ember[2] : plank === 6 ? ember[0] : ember[1];
      if (x > RIGHT - 12) c = plank === 6 ? ink[1] : plank === 0 ? ember[1] : ember[0];
      set(x, y, c);
    }
  }
  // Corner posts and the sill, picked out in brass.
  for (const [x, lean] of [
    [LEFT + 1, 1],
    [RIGHT - 3, -1],
  ])
    for (let y = EAVES; y < FLOOR; y++) {
      const at = x + lean * Math.floor((y - EAVES) / 8);
      rect(at, y, 2, 1, ember[3]);
      set(at + 1, y, ember[2]);
    }
  rect(LEFT + 3, FLOOR - 3, RIGHT - LEFT - 5, 1, ember[4]);
  rect(LEFT + 3, FLOOR - 2, RIGHT - LEFT - 5, 1, ember[2]);
  rect(LEFT + 4, FLOOR - 1, RIGHT - LEFT - 7, 2, ember[0]);
}

function hatch() {
  const x = 47;
  const w = 33;
  const y = 51;
  const h = 13;
  rect(x - 2, y, w + 4, h, ink[0]);
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      // Lamplight inside: brightest by the lamp, stepping down to the corners.
      const d = Math.hypot(i - 18, (j - 4) * 1.5);
      set(x + i, y + j, d < 6.5 ? ember[4] : d < 11.5 ? ember[3] : d < 16 ? ember[2] : ember[1]);
    }
  // Wares: a hung blade, a round shield, flasks, against the light.
  stamp(
    x + 3,
    y + 1,
    ['.lm.', '.lm.', '.lm.', '.lm.', '.lm.', '.lm.', '.lm.', 'gggg', '.hh.', '.hh.'],
    {
      l: steel[5],
      m: steel[3],
      g: ink[1],
      h: ember[0],
    },
  );
  stamp(
    x + 9,
    y + 3,
    ['..aab..', '.aaabb.', 'aaabbbc', 'aabobbc', 'abbbbbc', '.bbbbc.', '..bcc..'],
    {
      a: blood[4],
      b: blood[3],
      c: blood[2],
      o: ember[5],
    },
  );
  for (const [i, dark, mid, lit] of [
    [19, verdigris[1], verdigris[2], verdigris[4]],
    [24, blood[1], blood[2], blood[4]],
    [29, steel[1], steel[2], steel[4]],
  ])
    stamp(x + i, y + 5, ['.cc.', '.nn.', 'lmmd', 'lmmd', 'mmmd', 'mddd', 'mddd'], {
      c: ink[8],
      n: ink[2],
      l: lit,
      m: mid,
      d: dark,
    });
  // The counter let down on its chains.
  rect(x - 3, y + h, w + 6, 1, ember[5]);
  rect(x - 3, y + h + 1, w + 6, 1, ember[3]);
  rect(x - 3, y + h + 2, w + 6, 1, ember[2]);
  rect(x - 2, y + h + 3, w + 4, 1, ink[0]);
}

function canopy() {
  for (let x = LEFT - 4; x <= RIGHT + 4; x++) {
    const top = bow(x);
    const u = (x - LEFT + 4) / (RIGHT - LEFT + 8);
    const stripe = Math.floor((x - LEFT + 4) / 8) % 2;
    // Scalloped hem.
    const s = (x - LEFT + 4) % 8;
    const hem = EAVES + (s === 0 || s === 7 ? 1 : s === 1 || s === 6 ? 2 : 3);
    for (let y = top; y <= hem; y++) {
      const v = (y - top) / Math.max(1, hem - top);
      // Light falls from the upper left; the far end of the bow turns away from it.
      let k = 1 - v * 0.75 - Math.max(0, u - 0.45) * 1.1 - Math.max(0, 0.12 - u) * 2;
      k += s === 0 ? -0.2 : s === 7 ? -0.1 : s === 2 || s === 3 ? 0.08 : 0;
      const ramp = stripe
        ? [ink[6], ink[7], ink[8], ink[9], ink[10], ink[11]]
        : [verdigris[0], verdigris[1], verdigris[2], verdigris[3], verdigris[3], verdigris[4]];
      set(x, y, ramp[Math.max(0, Math.min(5, Math.floor(k * 6)))]);
    }
    set(x, hem, stripe ? ink[7] : verdigris[0]);
  }
  // Shadow the canvas throws on the boards.
  for (let x = LEFT; x <= RIGHT; x++)
    for (let y = EAVES + 2; y <= EAVES + 4; y++) if (!canvasAt(x, y) && at(x, y)) set(x, y, ink[0]);
}
/** Is (x, y) on the hem's scallops? */
function canvasAt(x, y) {
  const s = (x - LEFT + 4) % 8;
  return y <= EAVES + (s === 0 || s === 7 ? 1 : s === 1 || s === 6 ? 2 : 3);
}

function wheel(cx, cy, r) {
  for (let y = -r; y <= r; y++)
    for (let x = -r; x <= r; x++) {
      const d = Math.hypot(x, y);
      if (d > r + 0.35) continue;
      const rim = d <= r - 0.8 && d > r - 3.2;
      set(cx + x, cy + y, !rim ? ink[1] : x + y < -4 ? ember[4] : x + y < 5 ? ember[3] : ember[2]);
    }
  for (let a = 0; a < 8; a++) {
    const t = (a * Math.PI) / 4 + 0.2;
    const tx = cx + Math.cos(t) * (r - 3);
    const ty = cy + Math.sin(t) * (r - 3);
    line(cx, cy, tx, ty, a > 1 && a < 6 ? ember[3] : ember[2]);
  }
  rect(cx - 2, cy - 1, 5, 3, ember[3]);
  rect(cx - 1, cy - 2, 3, 5, ember[3]);
  rect(cx - 1, cy - 1, 2, 2, ember[5]);
}

function lantern() {
  line(LEFT - 4, 52, LEFT - 10, 52, ember[2]);
  rect(LEFT - 10, 53, 1, 2, ink[1]);
  rect(LEFT - 12, 55, 6, 1, ink[1]);
  rect(LEFT - 13, 56, 8, 6, ember[4]);
  rect(LEFT - 12, 56, 6, 6, ember[5]);
  rect(LEFT - 10, 57, 2, 4, ember[6]);
  rect(LEFT - 13, 62, 8, 1, ink[1]);
}

function goods() {
  // A tied sack and a strapped crate set down by the tail.
  stamp(
    18,
    FOOT - 10,
    [
      '..llm...',
      '..llm...',
      '..ttt...',
      '.llmmd..',
      'llllmmd.',
      'lllmmmdd',
      'lllmmmdd',
      'llmmmddd',
      'mmmmdddd',
      '.mmdddd.',
    ],
    { l: ink[9], m: ink[8], d: ink[6], t: blood[3] },
  );
  rect(61, FOOT - 10, 12, 10, ember[2]);
  rect(61, FOOT - 10, 12, 1, ember[4]);
  rect(61, FOOT - 5, 12, 1, ember[1]);
  rect(62, FOOT - 9, 2, 9, ember[3]);
  rect(70, FOOT - 9, 3, 9, ember[1]);
}

/** One dark pixel round the whole silhouette, as the traced sprites carry. */
function outline() {
  const edge = [];
  for (let y = 0; y < SIZE; y++)
    for (let x = 0; x < SIZE; x++)
      if (!at(x, y) && (at(x - 1, y) || at(x + 1, y) || at(x, y - 1) || at(x, y + 1)))
        edge.push([x, y]);
  for (const [x, y] of edge) if (y < FOOT) set(x, y, ink[0]);
}

shafts();
body();
hatch();
canopy();
goods();
wheel(45, FOOT - 12, 11);
wheel(84, FOOT - 11, 10);
lantern();
outline();

const data = Buffer.alloc(SIZE * SIZE * 4);
px.forEach((c, i) => {
  if (!c) return;
  const n = parseInt(c.slice(1), 16);
  data.set([n >> 16, (n >> 8) & 255, n & 255, 255], i * 4);
});
const out = process.argv[2] || 'assets/sprites/characters/merchant_caravan.png';
await sharp(data, { raw: { width: SIZE, height: SIZE, channels: 4 } })
  .png()
  .toFile(out);
console.log(`wrote ${out}`);
