// tone.js — light painted into a place's ground (pure, no DOM).
//
// Some places (placeLooks.js) are lit from one side: warm light pooling at one screen corner,
// the far one in shade. A dawn's or a dusk's low sun says it with the light layer
// (skyWash.js), one map-sized blend a phone pays for on every frame; here it is mixed into the
// palette once, as the picture is written, and costs nothing after. Levels are dithered on the
// art's own pixel grid, so it stays pixel art. A pixel's tone depends only on where it is, so a
// repaint of a few cells matches a full render.
import { PALETTE, PALETTE_SIZE, packRGB } from './palette.js';

const LEVELS = 24;
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
const cache = new Map();

const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

/** One palette per level: 0 is the shaded corner, LEVELS the lit one. */
function tablesFor(tone) {
  if (cache.has(tone)) return cache.get(tone);
  const glow = rgb(tone.glow);
  const shade = rgb(tone.shade);
  const tables = [];
  for (let level = 0; level <= LEVELS; level++) {
    const lit = level / LEVELS;
    const s = tone.shadeAlpha * (1 - lit) ** 1.5;
    const g = tone.glowAlpha * lit ** 1.5;
    const table = new Uint32Array(256);
    for (let i = 0; i < PALETTE_SIZE; i++)
      table[i] = packRGB(
        ...PALETTE[i].map((v, k) =>
          Math.min(255, Math.round(v * (1 - s) + shade[k] * s + glow[k] * g)),
        ),
      );
    tables.push(table);
  }
  cache.set(tone, tables);
  return tables;
}

/**
 * The palette of each pixel of a painted map: `at(x, y)` is a Uint32 table by palette index.
 * `tone.from` is the lit corner of the picture as drawn: 'tl' | 'tr' | 'bl' | 'br'.
 */
export function toneFor(tone, width, height) {
  const tables = tablesFor(tone);
  const right = tone.from.includes('r');
  const top = tone.from.includes('t');
  return (x, y) => {
    const u = right ? x / width : 1 - x / width;
    const v = top ? 1 - y / height : y / height;
    const level = ((u + v) / 2) * LEVELS;
    const base = Math.floor(level);
    const up = level - base > (BAYER[(x & 3) + (y & 3) * 4] + 0.5) / 16 ? 1 : 0;
    return tables[Math.min(LEVELS, base + up)];
  };
}
