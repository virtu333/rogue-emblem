// Edric's Ashen Crown is his own sprite in other colours and Voss wears one face on the bodies he
// had (owner, 2026-12-29: figures drawn anew looked "too polished compared to our existing
// sprites", and Edric "younger and skinnier"). The ways this comes back: a recolour that moves a
// pixel or tints the face or blade, teal left in the burnt cloak, an attack rig that no longer
// matches, a look of Voss's with another head.
import { describe, it, expect } from 'vitest';
import { traceId } from '../tools/art/sprite-trace/lib/pipeline.mjs';
import rigs from '../src/art/spriteRig/rigs.json';

const pixels = async (id) => {
  const { sprite } = await traceId(id);
  const at = new Map();
  for (let y = 0; y < sprite.h; y++)
    for (let x = 0; x < sprite.w; x++)
      if (sprite.at(x, y)) at.set(`${x},${y}`, [...sprite.labAt(x, y)].map(Math.round));
  return at;
};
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
    expect(area(b, face)).toEqual(area(a, face));
    expect(area(b, blade)).toEqual(area(a, blade));
  });

  it('leaves no teal in the cloak', async () => {
    const teal = ([L, a, b]) => L > 8 && a < -4 && b < -4;
    expect([...(await pixels(own)).values()].filter(teal).length).toBeGreaterThan(200);
    expect([...(await pixels(outfit)).values()].filter(teal)).toEqual([]);
  });

  it('attacks with his own rig', () => {
    expect(rigOf(`${key}__ashen_crown`)).toEqual(rigOf(key));
  });
});

describe('Voss', () => {
  // the face's corner in each look: brow, eye, nose and jaw of one drawing
  const FACES = {
    voss_g: [58, 23],
    voss_promoted_g: [60, 22],
    voss__winter_ranger: [63, 24],
    voss_promoted__winter_ranger: [62, 24],
  };
  it('wears one face in all four looks', async () => {
    const seen = [];
    for (const [id, [x, y]] of Object.entries(FACES)) {
      const at = await pixels(id);
      seen.push(
        Array.from({ length: 8 }, (_, j) =>
          Array.from({ length: 9 }, (_, i) => at.get(`${x + i},${y + j}`) || null),
        ),
      );
    }
    for (const face of seen.slice(1)) expect(face).toEqual(seen[0]);
  });
});
