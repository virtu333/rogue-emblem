// What the last thread paints in code: the loom at camp, and the cloth and the water on the
// battle map (docs/specs/last-thread.md). Painted, they never draw from the battle's dice.

import { afterEach, describe, expect, it, vi } from 'vitest';
import { loadGameData } from './testData.js';
import { LOOM_LORDS, paintTapestry } from '../src/art/lastThread/tapestry.js';
import { CLOTH_SPAN, paintCloth, paintPit, paintWater } from '../src/art/lastThread/mapCloth.js';
import { loomView } from '../src/ui/lastThread/CampLoom.js';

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
