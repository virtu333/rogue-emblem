// A critical hit is written in the pixels of the drawing it was made with; a fighter who stands
// smaller on the map since is painted through this (src/art/critMoves/scaled.js).
import { describe, it, expect } from 'vitest';
import { ScaledCanvas } from '../src/art/critMoves/scaled.js';
import casts from '../src/art/critMoves/casts.json';
import recipes from '../tools/art/crit-poses/recipes.json';
import lords from '../tools/art/crit-poses/lords.json';

/** A canvas by `by` and the whole pixels painted on it, as 'x,y'. */
function painted(by, paint, globalAlpha = 1) {
  const spots = [];
  const raw = {
    globalAlpha,
    fillRect(x, y, w, h) {
      for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) spots.push(`${i},${j}`);
    },
  };
  paint(new ScaledCanvas(raw, by));
  return spots;
}

describe('a canvas for a smaller fighter', () => {
  it('puts a streak where the smaller weapon is, that much shorter', () => {
    const spots = painted(0.8, (ctx) => ctx.fillRect(50, 20, 10, 5));
    expect(spots).toHaveLength(8 * 4);
    expect([spots[0], spots.at(-1)]).toEqual(['40,16', '47,19']);
  });

  it('leaves no gap between rows that touch', () => {
    const rows = (ctx) => {
      for (let y = 0; y < 40; y++) ctx.fillRect(3, y, 1, 1);
    };
    for (const by of [0.83, 0.9, 1.07]) {
      const seen = new Set(painted(by, rows).map((spot) => Number(spot.split(',')[1])));
      expect(seen.size, `${by}`).toBe(Math.round(40 * by));
    }
  });

  it('keeps a spark of one pixel, and paints nothing for no size', () => {
    for (let x = 0; x < 20; x++)
      expect(painted(0.5, (ctx) => ctx.fillRect(x, 3, 1, 1), 0.4)).toHaveLength(1);
    expect(painted(0.5, (ctx) => ctx.fillRect(4, 4, 0, 3))).toEqual([]);
  });

  it('lays no row of something half clear on its neighbour’s: that would show as a band', () => {
    const rows = (ctx) => {
      for (let y = 0; y < 30; y++) ctx.fillRect(0, y, 12, 1);
    };
    const spots = painted(0.8, rows, 0.5);
    expect(new Set(spots).size).toBe(spots.length);
  });
});

describe('the sheets of the critical hits', () => {
  it('are at the size their recipe asks (tools/art/crit-poses/resize.mjs)', () => {
    const stale = Object.entries({ ...recipes, ...lords })
      .filter(([name, { by = 1 }]) => (casts.bodies[name].by ?? 1) !== by)
      .map(([name]) => name);
    expect(stale).toEqual([]);
  });
});
