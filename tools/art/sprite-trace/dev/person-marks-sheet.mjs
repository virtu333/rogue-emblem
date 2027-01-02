// The recruit designs' heads as drawn (the marked face boxed in green) beside the slots
// findPerson gives them (skin orange, hair magenta): what to look at after changing
// person-marks.mjs or lib/person.mjs.
//   node tools/art/sprite-trace/dev/person-marks-sheet.mjs <out-prefix> [archer_a,mage_b]
import { traceId, allEntries } from '../lib/pipeline.mjs';
import { writePng } from '../lib/io.mjs';
import { Raster, hstack } from '../lib/raster.mjs';
import { SLOT } from '../lib/slots.mjs';
import { labToRgb } from '../lib/color.mjs';
import { findPerson } from '../lib/person.mjs';
import { PERSON_MARKS } from '../person-marks.mjs';

const [prefix, list] = process.argv.slice(2);
if (!prefix) throw new Error('usage: person-marks-sheet.mjs <out-prefix> [designs]');
const SCALE = 8;
const [W, H] = [30, 26];
const COLOURS = {
  ink: [0, 0, 0],
  eye: [255, 255, 255],
  skin: [255, 170, 120],
  hair: [255, 0, 255],
};
const colourOf = Object.fromEntries(
  Object.entries(SLOT).map(([name, id]) => [id, COLOURS[name] || [90, 100, 130]]),
);
const designs = [
  ...new Set(
    allEntries()
      .filter((e) => e.person && e.faction === 'player')
      .map((e) => e.source),
  ),
]
  .sort()
  .filter((s) => !list || list.split(',').includes(s));

const cells = [];
for (const design of designs) {
  const marks = PERSON_MARKS[design];
  const { sprite } = findPerson((await traceId(design, { drawn: true })).sprite, marks);
  const drawn = new Raster(sprite.w, sprite.h);
  const slots = new Raster(sprite.w, sprite.h);
  for (let y = 0; y < sprite.h; y++)
    for (let x = 0; x < sprite.w; x++) {
      const lab = sprite.at(x, y) && sprite.labAt(x, y);
      if (!lab) continue;
      slots.set(x, y, [...colourOf[sprite.at(x, y)], 255]);
      drawn.set(x, y, [...labToRgb([...lab]).map(Math.round), 255]);
    }
  const f = marks.face || [60, 34, 70, 46];
  const X = Math.max(0, Math.round((f[0] + f[2]) / 2 - W / 2 - 3));
  const Y = Math.max(0, f[1] - 15);
  const left = drawn.crop(X, Y, W, H).scale(SCALE);
  if (marks.face) {
    const [x0, y0, x1, y1] = [f[0] - X, f[1] - Y, f[2] - X, f[3] - Y].map((v) => v * SCALE);
    const green = [0, 255, 0, 255];
    left.fillRect(x0, y0, x1 - x0, 1, green).fillRect(x0, y1 - 1, x1 - x0, 1, green);
    left.fillRect(x0, y0, 1, y1 - y0, green).fillRect(x1 - 1, y0, 1, y1 - y0, green);
  }
  cells.push(hstack([left, slots.crop(X, Y, W, H).scale(SCALE)], 2));
}
const [PER, COLS] = [12, 3];
for (let p = 0; p * PER < cells.length; p++) {
  const page = cells.slice(p * PER, (p + 1) * PER);
  const [w, h] = [page[0].w + 10, page[0].h + 8];
  const sheet = new Raster(w * COLS, h * Math.ceil(page.length / COLS));
  sheet.fillRect(0, 0, sheet.w, sheet.h, [122, 138, 92, 255]);
  page.forEach((c, i) => sheet.draw(c, (i % COLS) * w, Math.floor(i / COLS) * h));
  await writePng(sheet, `${prefix}${p}.png`);
  console.log(`${prefix}${p}.png`, designs.slice(p * PER, (p + 1) * PER).join(' '));
}
