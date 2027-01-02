// What the last thread paints in code: the loom at camp, and the cloth and the water on the
// battle map (docs/specs/last-thread.md). Painted, they never draw from the battle's dice.

import { afterEach, describe, expect, it, vi } from 'vitest';
import { loadGameData } from './testData.js';
import { LOOM_LORDS, paintTapestry } from '../src/art/lastThread/tapestry.js';
import { paintPool, poolDepths, POOL_REACH, POOL_TEXELS } from '../src/art/entityPool.js';
import { CLOTH_SPAN, paintCloth, paintPit, paintWater } from '../src/art/lastThread/mapCloth.js';
import { hallNamed, MEMORY_PLATES } from '../src/art/lastThread/hallShots.js';
import { loomView, wovenLords } from '../src/ui/lastThread/CampLoom.js';

const gameData = loadGameData();
const win = (difficulty, ...names) => ({
  difficulty,
  roster: names.map((name) => ({ name, isLord: true })),
});
const metaOf = (runRecords, done = false) => ({
  runRecords,
  hasMilestone: (id) => done && id === 'lastThread:done',
});
const on = (view) => view.lords.filter((entry) => entry.on).map((entry) => entry.lord);

afterEach(() => vi.restoreAllMocks());

describe('the loom at camp', () => {
  it('is not there before anyone has come home from Nightfall or Black Sun', () => {
    expect(loomView(metaOf([]), gameData)).toBeNull();
    expect(loomView(metaOf([win('normal', 'Edric', 'Sera')]), gameData)).toBeNull();
    expect(loomView(null, gameData)).toBeNull();
  });

  it('has a length for each lord who did', () => {
    const view = loomView(metaOf([win('hard', 'Voss', 'Edric'), win('normal', 'Kira')]), gameData);
    expect(on(view)).toHaveLength(0 + 2);
    expect(on(view)).toEqual(expect.arrayContaining(['Edric', 'Voss']));
    expect(view.whole).toBe(false);
  });

  it('tells who can be chosen from who is in the cloth', () => {
    const meta = {
      ...metaOf([win('hard', 'Edric', 'Voss')]),
      hasMetLord: (name) => ['Edric', 'Sera', 'Voss', 'Kira'].includes(name),
    };
    const view = loomView(meta, gameData);
    const met = view.lords.filter((entry) => entry.met).map((entry) => entry.lord);
    expect(met.sort()).toEqual(['Edric', 'Kira', 'Sera', 'Voss']);
    expect([...wovenLords(view).keys()].sort()).toEqual(['Edric', 'Voss']);
    expect(wovenLords(null).size).toBe(0);
  });

  it('is whole after the ending, whoever came home', () => {
    const view = loomView(metaOf([win('lunatic', 'Edric')], true), gameData);
    expect(view.whole).toBe(true);
    expect(on(view)).toEqual([...LOOM_LORDS]);
    expect(view.text).toBe(gameData.lastThread.loom.done);
  });

  it('looks different for each lord added, and whole', () => {
    const cloths = [[], ['Edric'], ['Edric', 'Sera'], LOOM_LORDS].map((lords) =>
      paintTapestry(lords, { small: true }),
    );
    cloths.push(paintTapestry(LOOM_LORDS, { small: true, whole: true }));
    const { w, h } = cloths[0];
    expect(cloths.every(({ px }) => px.length === w * h)).toBe(true);
    expect(new Set(cloths.map(({ px }) => px.join())).size).toBe(cloths.length);
  });
});

describe('the black water the Entity lies in', () => {
  const tile = 8;
  const t = tile * 2;
  const dryColumn = POOL_REACH + 3; // right beside the body
  const depths = poolDepths({ tile, span: 3, isFloor: (col) => col !== dryColumn });
  const at = (col, row) => depths.depth[Math.floor((row + 0.5) * t) * depths.n + Math.floor((col + 0.5) * t)]; // prettier-ignore

  it('is under the body and on the floor round it, never on a wall', () => {
    expect(at(POOL_REACH + 1, POOL_REACH + 1)).toBeGreaterThan(0.5);
    expect(at(POOL_REACH - 1, POOL_REACH + 1)).toBeGreaterThan(0);
    for (let row = 0; row < 9; row++) expect(at(dryColumn, row)).toBe(0);
  });

  it('runs dry before the painting’s own edge, and takes nothing from the dice', () => {
    const dice = vi.spyOn(Math, 'random');
    const { w, h, px } = paintPool(depths, 1);
    for (let i = 0; i < w; i++)
      expect([px[i], px[(h - 1) * w + i], px[i * w], px[i * w + w - 1]]).toEqual([0, 0, 0, 0]);
    expect(dice).not.toHaveBeenCalled();
  });

  it('fills the hole with the same water, tile for tile, once its eyes are gone', () => {
    const side = tile * POOL_TEXELS;
    const pool = poolDepths({ tile, span: 3, isFloor: () => true });
    const { w, px } = paintPool(pool, 1, { lit: false });
    const flood = paintWater(tile, [1, 1], 1);
    const from = (POOL_REACH + 1) * side;
    const there = [];
    for (let y = 0; y < side; y++)
      for (let x = 0; x < side; x++) there.push(px[(from + y) * w + from + x] & 0xffffff);
    expect([...flood.px].map((ink) => ink & 0xffffff)).toEqual(there);
  });
});

describe('he hears his name', () => {
  const plate = (w, h, ink) => ({ w, h, px: new Uint32Array(w * h).fill(ink) });
  const hall = {
    'hall-many': plate(480, 480, 0xff101010),
    'hall-child': plate(480, 480, 0xffc0c0c0),
    sera: plate(54, 159, 0xff2020a0),
  };
  const frame = (t, plates) => {
    const f = new Uint32Array(480 * 270);
    hallNamed.paint(f, t, { plates });
    return f.join();
  };

  it('each thing she carried is seen in the glass, and the scene plays on without one', () => {
    const dice = vi.spyOn(Math, 'random');
    const all = Object.fromEntries(MEMORY_PLATES.map((name) => [name, plate(96, 96, 0xff00ff00)]));
    const seen = [3.4, 4.9, 6.2, 7.5];
    MEMORY_PLATES.forEach((name, i) => {
      const without = { ...hall, ...all };
      delete without[name];
      for (const [j, t] of seen.entries())
        expect(frame(t, without) === frame(t, { ...hall, ...all })).toBe(i !== j);
    });
    expect(dice).not.toHaveBeenCalled();
  });
});

describe('painted in code', () => {
  it('draws nothing from the dice, and the same picture every time', () => {
    const dice = vi.spyOn(Math, 'random');
    const paint = () => [
      paintTapestry(['Edric', 'Cael'], { whole: false }),
      paintCloth(),
      paintPit(96),
      paintWater(32, [11, 5], 3),
    ];
    const pixels = (pictures) => pictures.map((picture) => [...(picture.px || picture)].join());
    expect(pixels(paint())).toEqual(pixels(paint()));
    expect(dice).not.toHaveBeenCalled();
    expect(CLOTH_SPAN).toBeGreaterThan(96); // it overhangs the nine tiles it covers
  });
});
