// plates.js — the last thread's painted pictures (assets/ui/moments/last-thread): where each is
// served, and its pixels. Sources and how they were made: tools/art/last-thread/README.md.

import { makeCanvas } from '../../art/keyart/plateKit.js';
import { cutOf } from '../../art/lastThread/pixelKit.js';
import { plateUrl } from '../LivingPicture.js';
import { TRACED_MANIFEST } from '../TracedSprites.js';

const FOLDER = 'last-thread';
/** Raise when a picture changes: it is the cache key. */
const VERSION = 1;

/** Cut-outs on figures.png: [x, y, w, h]. */
export const FIGURES = Object.freeze({
  sera: [0, 0, 54, 159],
  sera0: [55, 0, 61, 130],
  sera1: [117, 0, 70, 125],
  him5: [188, 0, 48, 119],
  sera2: [237, 0, 81, 116],
  sera3: [319, 0, 106, 105],
  him2: [426, 0, 62, 101],
  him0: [489, 0, 52, 100],
  him3: [542, 0, 72, 100],
  him4: [0, 160, 49, 100],
  him1: [50, 160, 73, 99],
  bell: [124, 160, 8, 13],
  boat: [133, 160, 19, 10],
  cloth: [153, 160, 16, 8],
});
/** How far in from its left edge each of his drawings has its head. */
export const HIM_HEAD = Object.freeze([44, 49, 43, 46, 39, 17]);

/** Sheets of moving water are saved as webp, everything else as png. */
const fileOf = (name) => (name.startsWith('water-') ? `${name}.webp` : `${name}.png`);

export function lastThreadPlateUrl(name) {
  const [stem, ext] = fileOf(name).split('.');
  return plateUrl(FOLDER, stem, VERSION).replace(`${stem}.png`, `${stem}.${ext}`);
}

async function pixelsOf(url) {
  const img = new Image();
  img.src = url;
  await img.decode();
  const w = img.naturalWidth;
  const h = img.naturalHeight;
  const canvas = makeCanvas(w, h);
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(img, 0, 0);
  const px = new Uint32Array(ctx.getImageData(0, 0, w, h).data.buffer);
  // A clear pixel is 0, a drawn one is opaque.
  for (let i = 0; i < px.length; i++) px[i] = px[i] >>> 24 > 127 ? (px[i] | 0xff000000) >>> 0 : 0;
  canvas.width = canvas.height = 0;
  return { w, h, px };
}

/**
 * Plates by name, those that could be had; `figures` also fills in each cut-out.
 * @returns {Promise<Record<string, { w: number, h: number, px: Uint32Array }>>}
 */
export async function loadPlates(names) {
  const got = await Promise.all(
    names.map((name) => pixelsOf(lastThreadPlateUrl(name)).catch(() => null)),
  );
  const plates = {};
  names.forEach((name, i) => {
    if (got[i]) plates[name] = got[i];
  });
  if (plates.figures)
    for (const [name, box] of Object.entries(FIGURES)) plates[name] = cutOf(plates.figures, box);
  return plates;
}

/** An image file's pixels at its own size (a map sprite's sheet, say). */
export const imagePixels = (url) => pixelsOf(url);

const ON_SHORE = {
  cael: 'lord_cael_promoted',
  voss: 'lord_voss_promoted',
  kira: 'lord_kira_promoted',
  edric: 'lord_edric_promoted',
  sera: 'lord_sera_promoted',
  rowan: 'lord_rowan_promoted',
  astrid: 'lord_astrid_promoted',
  emrys: 'boss_the_lieutenant',
};
/** His sword is at the bottom of the lake: the two reds only its blade has, and its point. */
const BLADE = new Set([0xff5353ff, 0xff22148d]);
const COAT = 0xff42323a;
function withoutSword({ w, h, px }) {
  for (let y = 30; y < Math.min(h, 63); y++)
    for (let x = 0; x < w; x++) {
      const at = y * w + x;
      if (x >= 32 && y >= 47) px[at] = 0;
      else if (BLADE.has(px[at])) px[at] = COAT;
    }
  return { w, h, px };
}

/** The eight on the shore in the last picture, as their map sprites: `on-shore-<name>`. */
export async function loadShoreFigures() {
  const entries = Object.entries(ON_SHORE)
    .map(([name, key]) => [name, TRACED_MANIFEST.sprites[key]])
    .filter(([, sprite]) => sprite);
  const pages = new Map();
  await Promise.all(
    [...new Set(entries.map(([, sprite]) => sprite.page))].map(async (page) => {
      const file = TRACED_MANIFEST.pages[page];
      const plate = await pixelsOf(
        `${import.meta.env.BASE_URL}assets/sprites/traced/${file}`,
      ).catch(() => null);
      if (plate) pages.set(page, plate);
    }),
  );
  const figures = {};
  for (const [name, { page, x, y, w, h }] of entries) {
    if (!pages.has(page)) continue;
    const cut = cutOf(pages.get(page), [x, y, w, h]);
    figures[`on-shore-${name}`] = name === 'emrys' ? withoutSword(cut) : cut;
  }
  return figures;
}
