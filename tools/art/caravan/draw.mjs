// draw.mjs — the Merchant Caravan's map sprite, drawn in code on the Ink & Ember ramps.
//
//   node tools/art/caravan/draw.mjs [out.png]
//
// A bow-top wagon with its side hatch open for trade: striped canvas in the ally's verdigris,
// lit wares inside, a lantern on the tail. 96x96 art px at the traced sprites' density (1.5 a
// world px), feet on their foot row, so BattleScene shows it at 64x64 like any unit. Run
// `npm run sync-assets` after writing it.
import sharp from 'sharp';
import { PALETTE } from '../../../src/art/keyart/plateKit.js';

const SIZE = 96;
const FOOT = 66; // first row under the feet (TracedSpriteManifest.json footRow)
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

const LEFT = 25;
const RIGHT = 70;
const EAVES = 35;
const FLOOR = 55;

/** Top of the bowed canvas over column x. */
const bow = (x) => {
  const u = (x - (LEFT + RIGHT) / 2) / ((RIGHT - LEFT) / 2 + 2);
  return Math.round(EAVES - 18 * Math.sqrt(Math.max(0, 1 - u * u * u * u)) + 0.5);
};

function shafts() {
  for (const d of [0, 1]) line(69, 55 + d, 81, 64 + d, d ? ember[0] : ember[2]);
  set(82, 65, ember[2]);
}

function body() {
  for (let y = EAVES; y <= FLOOR; y++) {
    const inset = Math.floor((y - EAVES) / 6);
    for (let x = LEFT + inset; x <= RIGHT - inset; x++) {
      const plank = (y - EAVES) % 5;
      let c = plank === 0 ? ember[2] : plank === 4 ? ember[0] : ember[1];
      if (x > RIGHT - 9) c = plank === 4 ? ink[1] : plank === 0 ? ember[1] : ember[0];
      set(x, y, c);
    }
  }
  // Corner posts and the sill, picked out in brass.
  for (const x of [LEFT + 1, RIGHT - 3])
    for (let y = EAVES; y < FLOOR; y++) set(x + (y > 48), y, ember[3]);
  rect(LEFT + 1, FLOOR - 2, RIGHT - LEFT - 2, 1, ember[3]);
  rect(LEFT + 2, FLOOR - 1, RIGHT - LEFT - 4, 2, ember[0]);
}

function hatch() {
  const x = 35;
  const w = 25;
  const y = 38;
  const h = 10;
  rect(x - 1, y, w + 2, h, ink[0]);
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      // Lamplight inside: brightest by the lamp, stepping down to the corners.
      const d = Math.hypot(i - 14, (j - 3) * 1.5) + ((i + j) % 2) * 1.4;
      set(x + i, y + j, d < 5 ? ember[4] : d < 9 ? ember[3] : d < 12.5 ? ember[2] : ember[1]);
    }
  // Wares: a hung blade, a round shield, flasks and a bolt of cloth, against the light.
  rect(x + 3, y + 1, 1, 6, steel[4]);
  rect(x + 2, y + 6, 3, 1, ink[1]);
  rect(x + 3, y + 7, 1, 1, ember[0]);
  const shield = ['.###.', '#####', '#####', '#####', '.###.'];
  shield.forEach((r, j) =>
    [...r].forEach(
      (c, i) => c === '#' && set(x + 7 + i, y + 2 + j, i + j < 3 ? blood[4] : blood[2]),
    ),
  );
  set(x + 9, y + 4, ember[5]);
  for (const [i, dark, lit] of [
    [15, verdigris[1], verdigris[4]],
    [19, blood[1], blood[4]],
    [23, steel[1], steel[4]],
  ]) {
    rect(x + i - 1, y + 6, 3, 3, dark);
    set(x + i, y + 5, ink[1]);
    set(x + i - 1, y + 6, lit);
    set(x + i, y + 4, ink[8]);
  }
  // The counter let down on its chains.
  rect(x - 2, y + h, w + 4, 1, ember[4]);
  rect(x - 2, y + h + 1, w + 4, 1, ember[2]);
  rect(x - 1, y + h + 2, w + 2, 1, ink[0]);
}

function canopy() {
  for (let x = LEFT - 3; x <= RIGHT + 3; x++) {
    const top = bow(x);
    const u = (x - LEFT + 3) / (RIGHT - LEFT + 6);
    const stripe = Math.floor((x - LEFT + 3) / 6) % 2;
    // Scalloped hem.
    const s = (x - LEFT + 3) % 6;
    const hem = EAVES + (s === 0 || s === 5 ? 1 : 2);
    for (let y = top; y <= hem; y++) {
      const v = (y - top) / Math.max(1, hem - top);
      // Light falls from the upper left; the far end of the bow turns away from it.
      let k = 1 - v * 0.75 - Math.max(0, u - 0.45) * 1.1 - Math.max(0, 0.12 - u) * 2;
      k += ((x + y) % 2 ? 0.03 : -0.03) + (s === 0 ? -0.22 : s === 1 ? 0.1 : 0);
      const ramp = stripe
        ? [ink[6], ink[7], ink[8], ink[9], ink[10], ink[11]]
        : [verdigris[0], verdigris[1], verdigris[2], verdigris[3], verdigris[3], verdigris[4]];
      set(x, y, ramp[Math.max(0, Math.min(5, Math.floor(k * 6)))]);
    }
    set(x, hem, stripe ? ink[7] : verdigris[0]);
  }
  // Shadow the canvas throws on the boards.
  for (let x = LEFT; x <= RIGHT; x++) if (at(x, EAVES + 3)) set(x, EAVES + 3, ink[0]);
}

function wheel(cx, cy, r) {
  for (let y = -r; y <= r; y++)
    for (let x = -r; x <= r; x++) {
      const d = Math.hypot(x, y);
      if (d > r + 0.35) continue;
      if (d > r - 0.7) set(cx + x, cy + y, ink[1]);
      else if (d > r - 2.3)
        set(cx + x, cy + y, x + y < -2 ? ember[4] : x + y < 4 ? ember[3] : ember[2]);
      else set(cx + x, cy + y, ink[1]);
    }
  for (let a = 0; a < 8; a++) {
    const t = (a * Math.PI) / 4 + 0.2;
    line(
      cx,
      cy,
      cx + Math.cos(t) * (r - 2.4),
      cy + Math.sin(t) * (r - 2.4),
      a > 1 && a < 6 ? ember[3] : ember[2],
    );
  }
  rect(cx - 1, cy - 1, 3, 3, ember[4]);
  set(cx, cy, ember[6]);
}

function lantern() {
  line(LEFT - 3, 39, LEFT - 7, 39, ember[2]);
  set(LEFT - 7, 40, ink[1]);
  rect(LEFT - 9, 41, 5, 1, ink[1]);
  rect(LEFT - 9, 42, 5, 4, ember[4]);
  rect(LEFT - 8, 42, 3, 4, ember[5]);
  rect(LEFT - 7, 43, 1, 2, ember[6]);
  rect(LEFT - 9, 46, 5, 1, ink[1]);
}

function goods() {
  // A tied sack and a strapped crate set down by the tail.
  const sack = ['..##..', '..##..', '.####.', '######', '######', '######', '.####.'];
  sack.forEach((r, j) =>
    [...r].forEach((c, i) => {
      if (c !== '#') return;
      set(
        14 + i,
        FOOT - 7 + j,
        j === 1 ? blood[3] : i < 3 && j < 5 ? ink[9] : i < 5 ? ink[8] : ink[6],
      );
    }),
  );
  rect(46, FOOT - 7, 9, 7, ember[2]);
  rect(46, FOOT - 7, 9, 1, ember[4]);
  rect(46, FOOT - 4, 9, 1, ember[1]);
  rect(47, FOOT - 6, 1, 6, ember[3]);
  rect(53, FOOT - 6, 2, 6, ember[1]);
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
wheel(33, FOOT - 9, 8);
wheel(63, FOOT - 8, 7);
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
