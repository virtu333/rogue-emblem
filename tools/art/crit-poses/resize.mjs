// The sheets of the critical hits at the size their fighters have on the map.
//   node tools/art/crit-poses/resize.mjs [--only axe,bow]
//
// A sheet is cut at the size of the drawing it came from (build.py, lords.py). Where the map
// sprite has another size since, recipes.json or lords.json has `by`, the sprite's size against
// the drawing's. This makes the sheet that size, whole rows and columns of a pose at a time as
// the sprite itself was (sprite-trace/lib/figureSize.mjs), and notes it in casts.json, where
// src/art/critMoves/stage.js reads it: a move is written in the drawing's pixels. Running it
// again changes nothing.
import { readFile, writeFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import sharp from 'sharp';
import { figureAt } from '../sprite-trace/lib/figureSize.mjs';
import { IndexedSprite } from '../sprite-trace/lib/indexed.mjs';
import { allEntries, bakeFrames } from '../sprite-trace/lib/pipeline.mjs';
import { rgbToLab } from '../sprite-trace/lib/color.mjs';
import { SLOT } from '../sprite-trace/lib/slots.mjs';

const ROOT = new URL('../../../', import.meta.url);
const CASTS = new URL('src/art/critMoves/casts.json', ROOT);
const MARGIN = 24; // round a pose, for one that grows
const read = async (url) => JSON.parse(await readFile(url, 'utf8'));

/** What each colour of a sprite is mostly used for: { 'r,g,b': slot }. */
async function slotsOf(key) {
  const entry = allEntries().find((e) => e.key === key);
  if (!entry) return {};
  const { still, sprite } = await bakeFrames(entry);
  const seen = {};
  for (let i = 0; i < sprite.slot.length; i++) {
    if (!sprite.slot[i]) continue;
    const uses = (seen[[...still.d.subarray(i * 4, i * 4 + 3)]] ??= {});
    uses[sprite.slot[i]] = (uses[sprite.slot[i]] ?? 0) + 1;
  }
  const most = (uses) => Number(Object.keys(uses).sort((a, b) => uses[b] - uses[a])[0]);
  return Object.fromEntries(Object.entries(seen).map(([rgb, uses]) => [rgb, most(uses)]));
}

/** A sheet's poses as sprites: the colour number of each pixel is its shade. */
function posesOf({ data, info }, body, colours, slots) {
  const [w, h] = body.cell;
  return Array.from({ length: body.count }, (_, n) => {
    const pose = new IndexedSprite(w + MARGIN * 2, h + MARGIN * 2);
    pose.lab = new Float32Array(pose.w * pose.h * 3).fill(NaN);
    const [left, top] = [(n % body.across) * w, Math.floor(n / body.across) * h];
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const number = data[((top + y) * info.width + left + x) * info.channels];
        if (!number) continue;
        const rgb = colours[number - 1];
        const slot = slots[rgb] ?? SLOT.ink;
        pose.set(x + MARGIN, y + MARGIN, slot, number, rgbToLab(rgb));
      }
    return pose;
  });
}

const HEAD = new Set([SLOT.hair, SLOT.skin, SLOT.eye]);

/** Where a pose's head is, [its middle, its top row]: the largest patch of hair and face, if any. */
function headOf(pose) {
  const seen = new Uint8Array(pose.slot.length);
  let best = null;
  for (let start = 0; start < seen.length; start++) {
    if (seen[start] || !HEAD.has(pose.slot[start])) continue;
    const patch = [];
    const queue = [start];
    seen[start] = 1;
    for (let i = queue.pop(); i !== undefined; i = queue.pop()) {
      patch.push(i);
      for (const j of [1, pose.w - 1, pose.w, pose.w + 1].flatMap((d) => [i - d, i + d]))
        if (!seen[j] && HEAD.has(pose.slot[j])) {
          seen[j] = 1;
          queue.push(j);
        }
    }
    const of = (slot) => patch.filter((i) => pose.slot[i] === slot);
    const face = of(SLOT.skin);
    if (face.length < 6 || of(SLOT.hair).length < 12) continue;
    if (!best || patch.length > best.size) {
      const middle = face.reduce((sum, i) => sum + (i % pose.w), 0) / face.length;
      best = {
        size: patch.length,
        at: [Math.round(middle) - 1, Math.floor(Math.min(...patch) / pose.w)],
      };
    }
  }
  return best?.at ?? null;
}

async function resize(name, body, look, by) {
  const file = new URL(`assets/sprites/crits/${name}.webp`, ROOT).pathname;
  const sheet = await sharp(file).raw().toBuffer({ resolveWithObject: true });
  const [key, { colours: hex }] = look;
  const colours = hex
    .match(/.{6}/g)
    .map((c) => [0, 2, 4].map((i) => parseInt(c.slice(i, i + 2), 16)));
  const at = { ground: body.feet[1] + MARGIN - 1, middle: body.feet[0] + MARGIN };
  const poses = posesOf(sheet, body, colours, await slotsOf(key)).map(
    (pose) => figureAt(pose, by, { ...at, head: headOf(pose) }).sprite,
  );
  const all = poses.map((p) => p.bounds());
  const x0 = Math.min(...all.map((b) => b.x));
  const y0 = Math.min(...all.map((b) => b.y));
  const w = Math.max(...all.map((b) => b.x + b.width)) - x0;
  const h = Math.max(...all.map((b) => b.y + b.height)) - y0;
  const width = w * body.across;
  const height = h * Math.ceil(body.count / body.across);
  const out = Buffer.alloc(width * height * 3);
  poses.forEach((pose, n) => {
    const [left, top] = [(n % body.across) * w, Math.floor(n / body.across) * h];
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++)
        out.fill(pose.shadeAt(x + x0, y + y0), ((top + y) * width + left + x) * 3, ((top + y) * width + left + x + 1) * 3); // prettier-ignore
  });
  await sharp(out, { raw: { width, height, channels: 3 } })
    .webp({ lossless: true, quality: 100, effort: 6 })
    .toFile(file);
  return { ...body, cell: [w, h], feet: [body.feet[0] + MARGIN - x0, body.feet[1] + MARGIN - y0] };
}

const { values } = parseArgs({ options: { only: { type: 'string', default: '' } } });
const only = values.only.split(',').filter(Boolean);
const casts = await read(CASTS);
const recipes = {
  ...(await read(new URL('recipes.json', import.meta.url))),
  ...(await read(new URL('lords.json', import.meta.url))),
};
for (const [name, { by = 1, sprite }] of Object.entries(recipes)) {
  const body = casts.bodies[name];
  if (!body || (body.by ?? 1) === by || (only.length && !only.includes(name))) continue;
  const look = [sprite, casts.looks[sprite]];
  casts.bodies[name] = { ...(await resize(name, body, look, by / (body.by ?? 1))), by };
  console.log(name, by, body.cell.join('x'), '->', casts.bodies[name].cell.join('x'));
}
await writeFile(CASTS, JSON.stringify(casts, null, 1) + '\n');
