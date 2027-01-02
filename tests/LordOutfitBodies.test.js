// Edric's Ashen Crown is his own sprite in other colours and Voss wears one face on the bodies he
// had (owner, 2026-12-29: figures drawn anew looked "too polished compared to our existing
// sprites", and Edric "younger and skinnier"). The ways this comes back: a recolour that moves a
// pixel or tints the face or blade, teal left in the burnt cloak, an attack rig that no longer
// matches, a look of Voss's with another head.
import { describe, it, expect } from 'vitest';
import { marksAt } from '../tools/art/sprite-trace/lib/figureSize.mjs';
import { traceId } from '../tools/art/sprite-trace/lib/pipeline.mjs';
import rigs from '../src/art/spriteRig/rigs.json';

const pixels = async (id, as) => {
  const { sprite } = await traceId(id, as);
  const at = new Map();
  for (let y = 0; y < sprite.h; y++)
    for (let x = 0; x < sprite.w; x++)
      if (sprite.at(x, y)) at.set(`${x},${y}`, [...sprite.labAt(x, y)].map(Math.round));
  return at;
};
/** Where a box or a corner of the drawing is on the figure at its size on the map. */
const onMap = async (id, place) => marksAt({ place }, (await traceId(id)).point).place;
const area = (at, [x0, y0, x1, y1]) =>
  [...at].filter(([k]) => {
    const [x, y] = k.split(',').map(Number);
    return x >= x0 && x <= x1 && y >= y0 && y <= y1;
  });
const rigOf = (key) => {
  const { source: _s, ...rig } = rigs.bodies[rigs.sprites[key]];
  return rig;
};

describe.each([
  ['edric', 'edric__ashen_crown', 'lord_edric', [66, 31, 72, 36], [33, 60, 46, 76]],
  [
    'edric_promoted_s',
    'edric_promoted__ashen_crown',
    'lord_edric_promoted',
    [69, 26, 75, 30],
    [27, 58, 44, 76],
  ],
])('%s in the Ashen Crown', (own, outfit, key, face, blade) => {
  it('is the same figure but for the torn hem', async () => {
    const [a, b] = [await pixels(own), await pixels(outfit)];
    const moved = [...a.keys()]
      .filter((k) => !b.has(k))
      .concat([...b.keys()].filter((k) => !a.has(k)));
    expect(moved.length).toBeLessThan(20);
    // only the cloak's last rows
    expect(moved.filter((k) => Number(k.split(',')[1]) < 64)).toEqual([]);
  });

  it('keeps his face and his sword as they were', async () => {
    const [a, b] = [await pixels(own), await pixels(outfit)];
    for (const part of [face, blade]) {
      const [x0, y0, x1, y1] = await onMap(own, part);
      const kept = area(a, [x0, y0, x1, y1]);
      expect(kept.length).toBeGreaterThan(20);
      expect(area(b, [x0, y0, x1, y1])).toEqual(kept);
    }
  });

  it('leaves no teal in the cloak', async () => {
    const teal = ([L, a, b]) => L > 8 && a < -4 && b < -4;
    const drawn = { drawn: true };
    expect([...(await pixels(own, drawn)).values()].filter(teal).length).toBeGreaterThan(200);
    expect([...(await pixels(outfit, drawn)).values()].filter(teal)).toEqual([]);
    expect([...(await pixels(outfit)).values()].filter(teal)).toEqual([]);
  });

  it('attacks with his own rig', () => {
    expect(rigOf(`${key}__ashen_crown`)).toEqual(rigOf(key));
  });
});

describe('Voss', () => {
  // the face's corner in the drawing of each look: brow, eye, nose and jaw of one drawing
  const FACES = {
    voss_g: [58, 23],
    voss_promoted_g: [60, 22],
    voss__winter_ranger: [63, 24],
    voss_promoted__winter_ranger: [62, 24],
  };
  it('wears one face in all four looks', async () => {
    const seen = [];
    for (const [id, [x, y]] of Object.entries(FACES)) {
      for (const as of [{ drawn: true }, {}]) {
        const at = await pixels(id, as);
        const box = [x, y, x + 8, y + 7];
        const [x0, y0, x1, y1] = as.drawn ? box : await onMap(id, box);
        const face = Array.from({ length: y1 - y0 + 1 }, (_, j) =>
          Array.from({ length: x1 - x0 + 1 }, (_, i) => at.get(`${x0 + i},${y0 + j}`) || null),
        );
        seen.push({ as, face });
      }
    }
    for (const size of [true, undefined]) {
      const faces = seen.filter(({ as }) => as.drawn === size).map(({ face }) => face);
      expect(faces).toHaveLength(4);
      for (const face of faces.slice(1)) expect(face).toEqual(faces[0]);
    }
  });
});
