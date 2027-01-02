// Attack poses drawn by a video model, as sprite frames: reads the chosen frames of a clip
// (recipes.mjs) and writes src/art/spriteRig/drawnPoses.json.
//
//   node tools/art/video-poses/build.mjs [--check] [--sheet OUT.png]
//
// The clip starts from the sprite's own drawing, so one sprite pixel is a fixed number of
// clip pixels. Each is read off the clip, given the nearest of the sprite's own colours, and
// outlined as the standing sprite is. That is the sprite at the size it was drawn: where the
// build stands it smaller on the map (sprite-trace/size-fits.mjs), a finished pose is too.
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  boundsOf,
  drawOutline,
  learnInk,
  packRgba,
  splitOutline,
} from '../../../src/art/spriteRig/rigPixels.js';
import { rgbToLab } from '../sprite-trace/lib/color.mjs';
import { slotsOf } from '../sprite-trace/lib/colourSlots.mjs';
import { figureAt, marksAt } from '../sprite-trace/lib/figureSize.mjs';
import { IndexedSprite } from '../sprite-trace/lib/indexed.mjs';
import { readRaster, writePng } from '../sprite-trace/lib/io.mjs';
import { allEntries, sizeOf, traceId } from '../sprite-trace/lib/pipeline.mjs';
import { Raster } from '../sprite-trace/lib/raster.mjs';
import { SLOT } from '../sprite-trace/lib/slots.mjs';
import { ROSTER } from '../sprite-trace/roster.mjs';
import { VIDEO_POSES } from './recipes.mjs';

const ROOT = fileURLToPath(new URL('../../../', import.meta.url));
const OUT = `${ROOT}src/art/spriteRig/drawnPoses.json`;
const CELL = 128;
const GROUND = 87; // the lowest row of a figure on the ground
/** The working picture is this much bigger than the texture on every side. */
const PAD = 32;
const SIDE = CELL + PAD * 2;
/** One character a colour; '.' is clear. */
const SIGNS =
  'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789!#$%&()*+,-/:;<=>?@[]^_{|}~';
const N4 = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
];
const N8 = [...N4, [1, 1], [1, -1], [-1, 1], [-1, -1]];

const rgb = (c) => [c & 255, (c >>> 8) & 255, (c >>> 16) & 255];
const rgb24 = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const sum = (c) => rgb(c).reduce((a, b) => a + b);
const hexOf = (c) =>
  `#${rgb(c)
    .map((v) => v.toString(16).padStart(2, '0'))
    .join('')}`;
const inBox = (x, y, [x0, y0, x1, y1]) => x >= x0 && x <= x1 && y >= y0 && y <= y1;
const median = (list) => list.sort((a, b) => a - b)[list.length >> 1];
function commonest(list) {
  const tally = new Map();
  for (const c of list) tally.set(c, (tally.get(c) || 0) + 1);
  return [...tally].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0]?.[0];
}

const manifest = JSON.parse(readFileSync(`${ROOT}src/ui/TracedSpriteManifest.json`, 'utf8'));
const pages = new Map();
/** A shipped sprite's rest pose as a whole cell. */
async function standing(key) {
  const s = manifest.sprites[key];
  if (!pages.has(s.page))
    pages.set(s.page, await readRaster(`${ROOT}assets/sprites/traced/${manifest.pages[s.page]}`));
  const page = pages.get(s.page);
  const px = new Uint32Array(CELL * CELL);
  for (let y = 0; y < s.h; y++)
    for (let x = 0; x < s.w; x++) {
      const at = ((s.y + y) * page.w + s.x + x) * 4;
      if (page.d[at + 3])
        px[(s.oy + y) * CELL + s.ox + x] = packRgba(...page.d.subarray(at, at + 3));
    }
  return { w: CELL, h: CELL, px };
}

/** The clip's picture at one value a sprite pixel: its median colour, or null for backdrop. */
function readClip(clip, recipe, shift) {
  const { pitch, corner, backdrop } = recipe;
  const out = new Array(SIDE * SIDE).fill(null);
  const near = [-pitch / 3, 0, pitch / 3];
  for (let y = 0; y < SIDE; y++)
    for (let x = 0; x < SIDE; x++) {
      const cx = corner[0] + shift[0] + (x - PAD + 0.5) * pitch;
      const cy = corner[1] + shift[1] + (y - PAD + 0.5) * pitch;
      if (cx <= 0 || cy <= 0 || cx >= clip.w || cy >= clip.h) continue;
      const seen = [[], [], []];
      for (const dy of near)
        for (const dx of near) {
          const sx = Math.max(0, Math.min(clip.w - 1, Math.round(cx + dx - 0.5)));
          const sy = Math.max(0, Math.min(clip.h - 1, Math.round(cy + dy - 0.5)));
          for (let k = 0; k < 3; k++) seen[k].push(clip.d[(sy * clip.w + sx) * 4 + k]);
        }
      const c = seen.map(median);
      const off = c.reduce((n, v, k) => n + Math.abs(v - backdrop[k]), 0);
      if (stain(c) < 55 && off > 120) out[y * SIDE + x] = c;
    }
  return out;
}
/** How much of the magenta backdrop a colour holds. */
const stain = ([r, g, b]) => Math.min(r, b) - g;

/** Give pixels of `holes` the colour most of their neighbours wear, from the edge inwards. */
function fillFrom(img, holes, least) {
  for (let round = 0; round < 6; round++) {
    const found = [];
    for (const i of holes) {
      const around = N8.map(([dx, dy]) => img.px[i + dy * img.w + dx]).filter(Boolean);
      if (around.length >= least) found.push([i, commonest(around)]);
    }
    for (const [i, c] of found) {
      img.px[i] = c;
      holes.delete(i);
    }
  }
}

function biggestPiece(img) {
  const seen = new Uint8Array(img.px.length);
  let best = [];
  for (let i = 0; i < img.px.length; i++) {
    if (!img.px[i] || seen[i]) continue;
    const piece = [i];
    seen[i] = 1;
    for (let k = 0; k < piece.length; k++)
      for (const [dx, dy] of N8) {
        const j = piece[k] + dy * img.w + dx;
        if (img.px[j] && !seen[j]) {
          seen[j] = 1;
          piece.push(j);
        }
      }
    if (piece.length > best.length) best = piece;
  }
  const keep = new Set(best);
  for (let i = 0; i < img.px.length; i++) if (!keep.has(i)) img.px[i] = 0;
}

/** Each pixel's place by the blade: [px along it from the guard, px beside it, the lit side up]. */
function byBlade({ grip, toward }) {
  const len = Math.hypot(toward[0] - grip[0], toward[1] - grip[1]);
  const u = [(toward[0] - grip[0]) / len, (toward[1] - grip[1]) / len];
  const lit = u[0] < 0 ? 1 : -1;
  return {
    u,
    at: (i) => {
      const x = (i % SIDE) - PAD - grip[0];
      const y = ((i / SIDE) | 0) - PAD - grip[1];
      return [x * u[0] + y * u[1], (-x * u[1] + y * u[0]) * lit];
    },
  };
}

function drawPose(clip, recipe, pose, palette, ink) {
  const read = readClip(clip, recipe, pose.shift);
  const img = { w: SIDE, h: SIDE, px: new Uint32Array(SIDE * SIDE) };
  const stained = new Set();
  const labs = palette.map((c) => rgbToLab(rgb(c)));
  read.forEach((c, i) => {
    if (!c) return;
    if (stain(c) > 22) return stained.add(i);
    const lab = rgbToLab(c);
    const far = labs.map(
      (p) => (p[0] - lab[0]) ** 2 + 1.2 * ((p[1] - lab[1]) ** 2 + (p[2] - lab[2]) ** 2),
    );
    img.px[i] = palette[far.indexOf(Math.min(...far))];
  });
  fillFrom(img, stained, 4);

  const steel = (i) => {
    const [L, a, b] = rgbToLab(rgb(img.px[i]));
    return L > 30 && Math.hypot(a, b) < 13;
  };
  const blade = byBlade(pose);
  const len = recipe.bladeLength;
  for (let i = 0; i < img.px.length; i++) {
    if (!img.px[i]) continue;
    const [s, d] = blade.at(i);
    const reach = s < len + 6;
    const gone = pose.over
      ? s > 0.5 && reach && Math.abs(d) < 4.5 && (steel(i) || s > 14)
      : s > 1.5 && reach && Math.abs(d) < 5.5;
    // the pale trail a clip draws behind a fast blade
    const trail = pose.trail && Math.abs(d) < 18 && (s > 20 || (s > 8 && steel(i)));
    if (gone || trail) img.px[i] = 0;
  }
  const [white, , grey, dark] = [
    ...palette.filter((c) => {
      const [L, a, b] = rgbToLab(rgb(c));
      return L > 36 && Math.hypot(a, b) < 12;
    }),
  ].sort((p, q) => sum(q) - sum(p));
  const isBlade = new Uint8Array(img.px.length);
  for (let i = 0; i < img.px.length; i++) {
    const [s, d] = blade.at(i);
    if (s < -0.5 || s >= len) continue;
    const half = 1.95 * Math.min(1, Math.max(0, (len - s) / 6)) ** 0.8;
    if (Math.abs(d) > half + 0.05) continue;
    img.px[i] = d > -0.15 ? white : d > -1.05 ? grey : dark;
    isBlade[i] = 1;
  }
  if (pose.clear) {
    const [x0, y0, x1, y1] = pose.clear;
    const spot = new Set();
    for (let y = y0; y <= y1; y++)
      for (let x = x0; x <= x1; x++) {
        const i = (y + PAD) * SIDE + x + PAD;
        if (img.px[i] && steel(i)) spot.add(i);
      }
    for (const i of spot) img.px[i] = 0;
    fillFrom(img, spot, 1);
  }
  biggestPiece(img);
  // the clip's own outline, half lost in the backdrop, comes off; the sprite's goes on
  const faint = [];
  for (let i = 0; i < img.px.length; i++)
    if (img.px[i] && sum(img.px[i]) < 140 && N4.some(([dx, dy]) => !img.px[i + dy * SIDE + dx]))
      faint.push(i);
  for (const i of faint) img.px[i] = 0;
  const done = drawOutline(img, ink);
  // the blade's own outline goes with the blade
  for (let i = 0; i < done.px.length; i++)
    if (done.px[i] && !img.px[i] && N4.some(([dx, dy]) => isBlade[i + dy * SIDE + dx]))
      isBlade[i] = 1;
  const round = (v) => Math.round(v * 10) / 10;
  const tip = [0, 1].map((k) => round(pose.grip[k] + blade.u[k] * len));
  return { img: done, isBlade, grip: pose.grip, tip };
}

/** What a colour of the sprite is in another look, by where on the figure it is. */
async function colourMaps(recipe, rest) {
  const part = (x, y) =>
    inBox(x, y, recipe.blade) ? 'blade' : inBox(x, y, recipe.head) ? 'head' : 'body';
  const maps = [];
  for (const key of Object.keys(recipe.looks)) {
    const other = await standing(key);
    const seen = new Map();
    rest.px.forEach((c, i) => {
      if (!c || !other.px[i]) return;
      for (const id of [`${part(i % CELL, (i / CELL) | 0)}${c}`, `any${c}`]) {
        if (!seen.has(id)) seen.set(id, []);
        seen.get(id).push(other.px[i]);
      }
    });
    maps.push((where, c) => commonest(seen.get(where + c) ?? seen.get(`any${c}`) ?? [c]));
  }
  return maps;
}

/** A look's own touches on one pose: pixel -> colour (a circlet, a burning hem). */
function touches(look, name, pose, img) {
  const out = new Map();
  const put = (i, sign) => {
    if (look.colours[sign] && img.px[i]) out.set(i, packRgba(...rgb24(look.colours[sign])));
  };
  const patch = look.patches[name];
  patch?.rows.forEach((row, y) =>
    [...row].forEach((sign, x) =>
      put((patch.at[1] + y + PAD) * SIDE + patch.at[0] + x + PAD, sign),
    ),
  );
  if (!look.hem) return out;
  // the cloak hangs from the neck: its hem is the cloth furthest from there
  const neck = [(pose.head[0] + pose.head[2]) / 2 + PAD, pose.head[3] + PAD];
  const away = (i) => Math.hypot((i % SIDE) - neck[0], ((i / SIDE) | 0) - neck[1]);
  const cloth = [...img.px.keys()].filter((i) => img.px[i] && isCloth(img.px[i]));
  const far = Math.max(...cloth.map(away)) * 0.72;
  const edge = (i) =>
    N4.some(([dx, dy]) => !img.px[i + dy * SIDE + dx] || sum(img.px[i + dy * SIDE + dx]) < 90);
  cloth
    .filter((i) => away(i) > far && edge(i))
    .sort((a, b) => turnOf(a, neck) - turnOf(b, neck) || a - b)
    .forEach((i, n) => put(i, look.hem[n % look.hem.length]));
  return out;
}
const turnOf = (i, [x, y]) => Math.atan2(((i / SIDE) | 0) - y, (i % SIDE) - x);
/** Edric's teal. */
const isCloth = (c) => {
  const [L, a, b] = rgbToLab(rgb(c));
  return a < -6 && b < -4 && L > 18;
};

/** How the standing sprite was resized from its drawing: { by, point }, point for its marks. */
async function sizing(key) {
  const { source } = allEntries().find((e) => e.key === key);
  const { point } = await traceId(source);
  return { by: point ? sizeOf(source, ROSTER.sources[source].kind) : 1, point };
}

/** A finished pose, a row of signs a line, at `by` of its size; `slotOf` a sign. */
function poseAt(pose, by, head, slotOf) {
  const sprite = new IndexedSprite(SIDE, SIDE);
  sprite.lab = new Float32Array(SIDE * SIDE * 3).fill(NaN);
  pose.rows.forEach((row, y) =>
    [...row].forEach((sign, x) => {
      if (sign === '.') return;
      const { slot, lab } = slotOf(sign);
      sprite.set(pose.x + PAD + x, pose.y + PAD + y, slot, SIGNS.indexOf(sign) + 1, lab);
    }),
  );
  const at = { ground: GROUND + PAD, head: [(head[0] + head[2]) / 2 + PAD, head[1] + PAD] };
  const { sprite: sized, point } = figureAt(sprite, by, at);
  const b = sized.bounds();
  const sign = (x, y) => (sized.at(x, y) ? SIGNS[sized.shadeAt(x, y) - 1] : '.');
  const moved = (mark) =>
    point(mark.map((v) => v + PAD)).map((v) => Math.round((v - PAD) * 10) / 10);
  return {
    x: b.x - PAD,
    y: b.y - PAD,
    grip: moved(pose.grip),
    tip: moved(pose.tip),
    rows: Array.from({ length: b.height }, (_, y) =>
      Array.from({ length: b.width }, (_, x) => sign(b.x + x, b.y + y)).join(''),
    ),
  };
}

async function buildBody(drawn) {
  const { by, point } = await sizing(drawn.sprite);
  const recipe = { ...drawn, ...marksAt({ blade: drawn.blade, head: drawn.head }, point) };
  const slots = await slotsOf(recipe.sprite);
  const rest = await standing(recipe.sprite);
  const { fill, inks } = splitOutline(rest);
  const ink = learnInk(rest, fill, inks);
  const palette = [...new Set(rest.px)].filter(Boolean).sort((a, b) => a - b);
  const maps = await colourMaps(recipe, rest);
  const signs = new Map();
  const colours = [recipe.sprite, ...Object.keys(recipe.looks)].map(() => []);
  const looks = Object.values(recipe.looks);
  const signOf = (where, c, own) => {
    const row = [c, ...maps.map((map, k) => own[k] ?? map(where, c))];
    const id = row.join();
    if (!signs.has(id)) {
      if (signs.size >= SIGNS.length) throw new Error('more colours than signs');
      signs.set(id, SIGNS[signs.size]);
      row.forEach((v, k) => colours[k].push(hexOf(v)));
    }
    return signs.get(id);
  };
  const poses = {};
  const pictures = {};
  for (const [name, pose] of Object.entries(recipe.poses)) {
    const clip = await readRaster(`${ROOT}${recipe.source}/${name}.webp`);
    const { img, isBlade, grip, tip } = drawPose(clip, recipe, pose, palette, ink);
    const own = looks.map((look) => touches(look, name, pose, img));
    const b = boundsOf(img);
    const rows = [];
    for (let y = b.y; y < b.y + b.h; y++) {
      let row = '';
      for (let x = b.x; x < b.x + b.w; x++) {
        const i = y * SIDE + x;
        const where = isBlade[i] ? 'blade' : inBox(x - PAD, y - PAD, pose.head) ? 'head' : 'body';
        row += img.px[i]
          ? signOf(
              where,
              img.px[i],
              own.map((m) => m.get(i)),
            )
          : '.';
      }
      rows.push(row);
    }
    const lower = ([x, y]) => [x, Math.round((y + recipe.drop) * 10) / 10];
    poses[name] = {
      x: b.x - PAD,
      y: b.y - PAD + recipe.drop,
      grip: lower(grip),
      tip: lower(tip),
      rows,
    };
    pictures[name] = img;
  }
  if (by !== 1) {
    const slotOf = (sign) => {
      const c = rgb24(colours[0][SIGNS.indexOf(sign)]);
      return { slot: slots[c] ?? SLOT.ink, lab: rgbToLab(c) };
    };
    for (const [name, pose] of Object.entries(poses)) {
      const [x0, y0, x1, y1] = recipe.poses[name].head;
      const head = [x0, y0 + recipe.drop, x1, y1 + recipe.drop];
      poses[name] = poseAt(pose, by, head, slotOf);
    }
  }
  const { again, smears, set } = recipe;
  return {
    body: { sets: { [set]: { poses, again, smears } } },
    looks: Object.fromEntries(
      [recipe.sprite, ...Object.keys(recipe.looks)].map((key, k) => [key, colours[k]]),
    ),
  };
}

export async function buildDrawnPoses() {
  const table = { density: CELL / 64, signs: SIGNS, sprites: {}, bodies: {} };
  for (const [id, recipe] of Object.entries(VIDEO_POSES)) {
    const { body, looks } = await buildBody(recipe);
    table.bodies[id] = body;
    for (const [key, colours] of Object.entries(looks)) table.sprites[key] = { body: id, colours };
  }
  return `${JSON.stringify(table, null, 1)}\n`;
}

/** Every pose of every look on one sheet, to look at. */
async function sheet(table, file) {
  const { drawnSprite } = await import('../../../src/art/spriteRig/drawnPoses.js');
  const Z = 4;
  const W = 124;
  const H = 100;
  const keys = Object.values(VIDEO_POSES).flatMap((r) => [r.sprite, ...Object.keys(r.looks)]);
  const out = new Raster(W * 7 * Z, H * keys.length * Z).fillRect(
    0,
    0,
    W * 7 * Z,
    H * keys.length * Z,
    [92, 104, 84, 255],
  );
  for (const [row, key] of keys.entries()) {
    const put = (img, x, y, col) =>
      out.draw(
        Raster.from(img.w, img.h, Buffer.from(img.px.slice().buffer)).scale(Z),
        (col * W + x - 16) * Z,
        (row * H + y + 8) * Z,
      );
    put(await standing(key), 0, 0, 0);
    const drawn = drawnSprite(table, key);
    drawn
      .names('side')
      .filter((n) => !n.endsWith('2'))
      .forEach((name, k) => {
        const p = drawn.pose('side', name);
        put(p.img, p.x, p.y, k + 1);
      });
  }
  await writePng(out, file);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const text = await buildDrawnPoses();
  if (process.argv.includes('--check')) {
    if (readFileSync(OUT, 'utf8') !== text) {
      console.error('drawnPoses.json is stale: run node tools/art/video-poses/build.mjs');
      process.exit(1);
    }
  } else writeFileSync(OUT, text);
  console.log(`drawn poses: ${(text.length / 1024).toFixed(1)} KB`);
  const at = process.argv.indexOf('--sheet');
  if (at > 0) await sheet(JSON.parse(text), process.argv[at + 1]);
}
