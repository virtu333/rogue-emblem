// How a finished map sprite is made smaller or larger (tools/art/sprite-trace/lib/figureSize.mjs):
// whole rows and columns go or are drawn twice, so what stays is the drawing's own pixels.
import { describe, it, expect } from 'vitest';
import { figureAt, marksAt } from '../tools/art/sprite-trace/lib/figureSize.mjs';
import { IndexedSprite } from '../tools/art/sprite-trace/lib/indexed.mjs';
import { SLOT } from '../tools/art/sprite-trace/lib/slots.mjs';
import { traceId } from '../tools/art/sprite-trace/lib/pipeline.mjs';
import { HEADS } from '../tools/art/sprite-trace/heads.mjs';

const GROUND = 87; // the last row over the ground

/** A figure 60 px tall and 20 wide on a 128 px cell, its head 14 by 14 on top of it. */
function figure() {
  const sp = new IndexedSprite(128, 128);
  sp.lab = new Float32Array(128 * 128 * 3);
  const fill = (x0, y0, w, h, slot, lab) => {
    for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) sp.set(x, y, slot, 2, lab);
  };
  fill(57, 28, 14, 14, SLOT.hair, [30, 5, 5]);
  fill(60, 34, 9, 6, SLOT.skin, [70, 15, 20]);
  sp.set(62, 36, SLOT.eye, 0, [5, 0, 0]);
  sp.set(66, 36, SLOT.eye, 0, [5, 0, 0]);
  fill(54, 42, 20, 46, SLOT.main, [40, 0, -30]);
  return sp;
}

const box = (sp, slots) => {
  const at = [...sp.slot.keys()].filter((i) => (slots ? slots.includes(sp.slot[i]) : sp.slot[i]));
  const xs = at.map((i) => i % sp.w);
  const ys = at.map((i) => Math.floor(i / sp.w));
  return {
    w: Math.max(...xs) - Math.min(...xs) + 1,
    h: Math.max(...ys) - Math.min(...ys) + 1,
    bottom: Math.max(...ys),
    middle: (Math.max(...xs) + Math.min(...xs) + 1) / 2,
  };
};
const HEAD = [SLOT.hair, SLOT.skin, SLOT.eye];
const sized = (by) => figureAt(figure(), by, { head: [64, 28] });

describe('a map sprite made smaller or larger', () => {
  it.each([
    [0.9, 54, 18],
    [0.8, 48, 16],
    [1.1, 66, 22],
  ])('at %s of its size is %i px tall and %i wide, on the same spot', (by, tall, wide) => {
    const { sprite } = sized(by);
    const now = box(sprite);
    expect([now.h, now.w]).toEqual([tall, wide]);
    expect(now.bottom).toBe(GROUND);
    expect(Math.abs(now.middle - 64)).toBeLessThanOrEqual(1);
  });

  it('keeps the shape of the head: as many rows go as columns', () => {
    for (const by of [0.92, 0.9, 0.85, 0.8]) {
      const head = box(sized(by).sprite, HEAD);
      expect(head.w, `${by}`).toBe(head.h);
      expect(head.h, `${by}`).toBe(14 - Math.round(14 * (1 - by)));
    }
  });

  it('leaves the head as it is drawn for a change too small to share out', () => {
    // the wyvern rider, 5 % smaller, lost one row of his head and no column: it looked flat
    const { sprite } = sized(0.95);
    expect(box(sprite, HEAD)).toMatchObject({ w: 14, h: 14 });
    expect(box(sprite).h).toBe(57);
  });

  it('keeps both eyes, and makes up no colour', () => {
    for (const by of [0.9, 0.8]) {
      const { sprite } = sized(by);
      expect([...sprite.slot].filter((s) => s === SLOT.eye)).toHaveLength(2);
      const lights = new Set();
      for (let i = 0; i < sprite.slot.length; i++)
        if (sprite.slot[i]) lights.add(Math.round(sprite.lab[i * 3]));
      expect([...lights].sort((a, b) => a - b)).toEqual([5, 30, 40, 70]);
    }
  });

  it('says where a pixel has gone, so marks typed on the drawing follow it', () => {
    const { sprite, point } = sized(0.8);
    const from = figure();
    for (const spot of [
      [62, 36],
      [66, 36],
    ]) {
      const [x, y] = point(spot);
      expect(from.at(...spot)).toBe(SLOT.eye);
      expect(sprite.at(x, y)).toBe(SLOT.eye);
    }
    const { face, hand, brow } = marksAt(
      { face: [60, 34, 69, 40], hand: [54, 60], brow: 34 },
      point,
      1,
    );
    const skin = box(sprite, [SLOT.skin, SLOT.eye]);
    expect([face[2] - face[0], face[3] - face[1]]).toEqual([skin.w, skin.h]);
    expect(sprite.at(hand[0], hand[1])).toBe(SLOT.main);
    expect(brow).toBe(face[1]);
  });

  it('keeps a pose off the ground as far over it as its size asks', () => {
    const jump = new IndexedSprite(128, 128);
    jump.lab = new Float32Array(128 * 128 * 3);
    for (let y = 20; y < 68; y++)
      for (let x = 55; x < 73; x++) jump.set(x, y, SLOT.main, 2, [40, 0, 0]);
    // feet 20 px over the ground line: 16 of them at 0.8
    const { sprite } = figureAt(jump, 0.8, { ground: GROUND });
    expect(Math.abs(GROUND - box(sprite).bottom - 16)).toBeLessThanOrEqual(1);
  });

  it('leaves no shipped head flatter or narrower than it is drawn', async () => {
    for (const id of ['edric', 'voss_g', 'wyvern_rider_a', 'fighter_a', 'cavalier_a', 'kira_g']) {
      const { point } = await traceId(id);
      const [x, y] = HEADS[id];
      const [left, top] = point([x - 6, y]);
      const [right, chin] = point([x + 6, y + 14]);
      const lost = { rows: 14 - (chin - top), columns: 12 - (right - left) };
      expect(Math.abs(lost.rows - lost.columns), id).toBeLessThanOrEqual(1);
    }
  });
});
