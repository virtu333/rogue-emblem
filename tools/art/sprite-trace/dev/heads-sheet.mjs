// Dev: every figure's head as it is traced and as it is sized for the map, side by side, with
// the marks of heads.mjs on the traced one (its top row and its middle). For checking the
// marks by eye, and that no head went flat or narrow.
//   node tools/art/sprite-trace/dev/heads-sheet.mjs <out.png> [--only edric,voss_g] [--zoom 5]
import { traceId } from '../lib/pipeline.mjs';
import { HEADS } from '../heads.mjs';
import { writePng, textRaster } from '../lib/io.mjs';
import { Raster } from '../lib/raster.mjs';
import { labToRgb } from '../lib/color.mjs';

const [out, ...args] = process.argv.slice(2);
const flag = (n, d) => (args.includes(`--${n}`) ? args[args.indexOf(`--${n}`) + 1] : d);
const Z = +flag('zoom', 5);
const ids = flag('only', null)?.split(',') ?? Object.keys(HEADS);
const [W, H, ABOVE] = [26, 26, 5]; // px round a head, and how many of them over its top row
const BG = [92, 104, 84, 255];
const MARK = [255, 230, 0, 255];

function headOf(sprite, [cx, top], marked) {
  const [x0, y0] = [Math.round(cx) - W / 2, Math.round(top) - ABOVE];
  const r = new Raster(W, H).fillRect(0, 0, W, H, BG);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      if (!sprite.at(x0 + x, y0 + y)) continue;
      const lab = sprite.labAt(x0 + x, y0 + y);
      r.set(x, y, lab ? [...labToRgb([...lab]), 255] : [16, 14, 20, 255]);
    }
  if (marked) {
    r.set(0, ABOVE, MARK);
    r.set(W - 1, ABOVE, MARK);
    r.set(W / 2, 0, MARK);
  }
  return r.scale(Z);
}

const across = Math.min(5, ids.length);
const [cellW, cellH] = [(W * 2 + 2) * Z, H * Z + 16];
const sheet = new Raster(across * cellW, Math.ceil(ids.length / across) * cellH);
sheet.fillRect(0, 0, sheet.w, sheet.h, [30, 30, 34, 255]);
for (const [i, id] of ids.entries()) {
  const [x, y] = [(i % across) * cellW, Math.floor(i / across) * cellH];
  const drawn = await traceId(id, { drawn: true });
  const { sprite, point = (p) => p } = await traceId(id);
  sheet.draw(headOf(drawn.sprite, HEADS[id], true), x, y + 14);
  sheet.draw(headOf(sprite, point(HEADS[id])), x + W * Z, y + 14);
  sheet.draw(await textRaster(id, { size: 11, color: '#fff' }), x + 2, y + 1);
}
await writePng(sheet, out);
