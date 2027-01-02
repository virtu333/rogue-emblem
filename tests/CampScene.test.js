// The painted Home Base camp: what moves in it, and how it fits the box it is shown in.
import { describe, it, expect, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { CAMP_PLATES } from '../src/art/keyart/campPlates.js';
import { CAMP_SIDE, campRects, createCampScene, sunPlace } from '../src/art/keyart/campScene.js';
import { campStage } from '../src/ui/CampPlateHost.js';
import { campView } from '../src/ui/homeBaseModel.js';

/** A PNG's own width and height. */
const pngSize = (name) => {
  const b = readFileSync(new URL(`../assets/ui/moments/camp/${name}.png`, import.meta.url));
  return [b.readUInt32BE(16), b.readUInt32BE(20)];
};
const LORDS = ['Edric', 'Sera', 'Kira', 'Voss', 'Rowan', 'Astrid', 'Cael'].map((name) => ({
  name,
}));
// Real camp boxes: a phone upright (usual, small, smallest), sideways, desktops, a tall tablet.
const BOXES = [
  [366, 375, 3],
  [351, 236, 2],
  [296, 137, 2],
  [405, 263, 3],
  [838, 853, 1],
  [623, 673, 2],
  [495, 641, 1],
  [367, 1053, 1],
];

describe('the painted camp', () => {
  it('has the plates its builder measured', () => {
    expect(pngSize('ground')).toEqual([560, 560]);
    expect(pngSize('flames')).toEqual([CAMP_PLATES.flames.w * 8, CAMP_PLATES.flames.h]);
    expect(pngSize('sun')).toEqual([CAMP_PLATES.sun.w, CAMP_PLATES.sun.h]);
  });

  it('moves, the same way for the same time, and never draws Math.random', () => {
    const spy = vi.spyOn(Math, 'random');
    expect(campRects(1000)).toEqual(campRects(1000));
    expect(campRects(1000)).not.toEqual(campRects(1400));
    for (const t of [0, 777, 5200, 91234])
      for (const [x, y, w, h, colour] of campRects(t)) {
        expect(x >= 0 && y >= 0 && x + w <= CAMP_SIDE && y + h <= CAMP_SIDE).toBe(true);
        expect(colour).toMatch(/^#[0-9a-f]{6}$/i);
      }
    expect(spy).not.toHaveBeenCalled();
    spy.mockRestore();
  });

  it('repaints every pixel that moved: a frame leaves nothing behind', () => {
    // Which pixels differ from the ground after a run of frames, and after one frame alone.
    const draw = (times) => {
      const px = new Map();
      const ctx = {
        drawImage(image, ...a) {
          if (image !== 'ground') return;
          const [x, y, w, h] = a;
          for (const key of px.keys()) {
            const [cx, cy] = key.split(',').map(Number);
            if (cx >= x && cx < x + w && cy >= y && cy < y + h) px.delete(key);
          }
        },
        fillRect(x, y, w, h) {
          for (let j = y; j < y + h; j++)
            for (let i = x; i < x + w; i++) px.set(`${i},${j}`, this.fillStyle);
        },
      };
      const scene = createCampScene({ ground: 'ground', flames: 'flames', sun: 'sun' });
      for (const t of times) scene.render(ctx, t);
      return [...px].sort();
    };
    const times = Array.from({ length: 60 }, (_, i) => i * 67);
    expect(draw(times)).toEqual(draw([times.at(-1)]));
  });

  it('keeps the hollow sun in whatever sky the box shows, above the trees', () => {
    for (const top of [0, 60, 91, 92, 126, 141]) {
      const { x, y } = sunPlace(top);
      expect(y).toBeGreaterThan(top);
      expect(x + CAMP_PLATES.sun.w).toBeLessThan(CAMP_SIDE);
      // The trees on the right start at 155 px down, the hills in the middle at 205.
      expect(y + CAMP_PLATES.sun.h).toBeLessThan(x > 340 ? 155 : 205);
    }
  });

  it('fills the width of every box without cropping the outer lords', () => {
    for (const [w, h, dpr] of BOXES) {
      const { side, scale } = campStage(w, h, dpr);
      expect(side).toBeGreaterThanOrEqual(w);
      expect(side / w).toBeLessThanOrEqual(1.09);
      expect(CAMP_SIDE * scale).toBeGreaterThanOrEqual(Math.floor(side * dpr));
    }
  });

  it('gives a painted pixel a whole number of screen pixels on an ordinary phone', () => {
    const { side, scale } = campStage(366, 375, 3);
    expect(scale).toBe(2);
    expect((side * 3) / CAMP_SIDE).toBeCloseTo(2);
  });

  it('stands everyone on open ground: clear of each other and of the fire', () => {
    const met = campView(LORDS, { commander: 'Edric', partner: 'Sera' }, () => true);
    const all = [...met.pair, ...met.spares];
    expect(all).toHaveLength(7);
    for (const a of all) {
      // Feet and name below the back tents' feet, and above the flat box's lower edge (87.5%).
      expect(a.y).toBeGreaterThan(58);
      expect(a.y).toBeLessThan(87.5);
      // Nobody in front of the fire, which is between 42% and 58% across at 68% to 75% down.
      if (a.y > 68) expect(Math.abs(a.x - 50)).toBeGreaterThan(14);
      for (const b of all)
        if (a !== b) expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThan(15);
    }
  });
});
