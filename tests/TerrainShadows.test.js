import { describe, it, expect } from 'vitest';
import { renderBattlefieldTerrain } from '../src/art/terrain/index.js';
import { UNIT_SHADOW } from '../src/art/unitShadowModel.js';

// The shadows painted under trees, peaks and forts. They were once a single step of the ground's
// color ramp, about a tenth darker, so the map read as flat however strong the units' own shadows
// were.

const CELL = 24;
const COLS = 7;
const ROWS = 5;
const OBJECTS = [
  [2, 2],
  [4, 1],
  [4, 3],
];

const map = (object) => {
  const names = Array.from({ length: ROWS }, () => Array(COLS).fill('Plain'));
  if (object) for (const [c, r] of OBJECTS) names[r][c] = object;
  return names;
};

const paint = (object, biome) =>
  renderBattlefieldTerrain({ names: map(object), biome, seed: 5, cellPx: CELL });

const luma = (pixels, i) =>
  0.2126 * pixels[i * 4] + 0.7152 * pixels[i * 4 + 1] + 0.0722 * pixels[i * 4 + 2];

/** How much of its light the open ground beside an object keeps in the cast shadow (median). */
function keptInShadow(object, biome) {
  const bare = paint(null, biome);
  const { pixels, width, state } = paint(object, biome);
  const kept = [];
  for (let i = 0; i < width * bare.height; i += 1) {
    const cell = [Math.floor((i % width) / CELL), Math.floor(i / width / CELL)];
    // The object's own cell is mostly the object; the shadow is read on the ground beside it.
    if (state.shadow[i] !== 1 || OBJECTS.some(([c, r]) => c === cell[0] && r === cell[1])) continue;
    kept.push(luma(pixels, i) / luma(bare.pixels, i));
  }
  expect(kept.length).toBeGreaterThan(40);
  return kept.sort((a, b) => a - b)[kept.length >> 1];
}

describe('shadows on the painted ground', () => {
  const unitKeeps = 1 - UNIT_SHADOW.castAlpha;

  for (const biome of ['grassland', 'swamp', 'tundra', 'volcano'])
    it(`${biome}: a peak's and a wood's shadow is as deep as a unit's`, () => {
      for (const object of ['Mountain', 'Forest'])
        expect(Math.abs(keptInShadow(object, biome) - unitKeeps)).toBeLessThan(0.12);
    });
});
