// Writes src/art/spriteRig/arms.json: a sword, an axe, a lance and a bow, cut from the map
// sprites that hold them, for fighters who take up a weapon their own sprite does not have.
//   node tools/art/crit-poses/arms.mjs
import { readFile, writeFile } from 'node:fs/promises';
import sharp from 'sharp';
import { indicesOf } from '../../../src/art/spriteRig/spriteRig.js';
import { splitOutline } from '../../../src/art/spriteRig/rigPixels.js';

const FROM = {
  sword: 'myrmidon-myrmidon_c',
  axe: 'fighter-fighter_a',
  lance: 'soldier-soldier_a',
  bow: 'archer-archer_a',
};
const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
const root = new URL('../../../', import.meta.url);
const json = async (path) => JSON.parse(await readFile(new URL(path, root), 'utf8'));
const manifest = await json('src/ui/TracedSpriteManifest.json');
const rigs = await json('src/art/spriteRig/rigs.json');

async function restPicture(key) {
  const s = manifest.sprites[key];
  const file = new URL(`assets/sprites/traced/${manifest.pages[s.page]}`, root).pathname;
  const { data } = await sharp(file)
    .extract({ left: s.x, top: s.y, width: s.w, height: s.h })
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const from = new Uint32Array(data.buffer.slice(data.byteOffset, data.byteOffset + data.length));
  const px = new Uint32Array(s.size * s.size);
  for (let y = 0; y < s.h; y++)
    px.set(from.subarray(y * s.w, (y + 1) * s.w), (s.oy + y) * s.size + s.ox);
  return { w: s.size, h: s.size, px };
}

const arms = {};
for (const [kind, key] of Object.entries(FROM)) {
  const rig = rigs.bodies[rigs.sprites[key]];
  const img = await restPicture(key);
  const { fill } = splitOutline(img);
  const own = indicesOf(rig.weapon).filter((i) => fill.px[i]);
  const colours = [...new Set(own.map((i) => fill.px[i]))];
  const xs = own.map((i) => i % img.w);
  const ys = own.map((i) => Math.floor(i / img.w));
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const rows = Array.from({ length: y1 - y0 + 1 }, () => Array(x1 - x0 + 1).fill('.'));
  for (const i of own)
    rows[Math.floor(i / img.w) - y0][(i % img.w) - x0] = LETTERS[colours.indexOf(fill.px[i])];
  const hex = (c) =>
    [c & 255, (c >> 8) & 255, (c >> 16) & 255].map((v) => v.toString(16).padStart(2, '0')).join('');
  arms[kind] = {
    from: key,
    grip: [rig.grip[0] - x0, rig.grip[1] - y0],
    tip: [rig.tip[0] - x0, rig.tip[1] - y0],
    colours: colours.map(hex),
    rows: rows.map((r) => r.join('')),
  };
  console.log(kind, key, own.length, 'px', colours.length, 'colours');
}
await writeFile(new URL('src/art/spriteRig/arms.json', root), JSON.stringify(arms, null, 2) + '\n');
