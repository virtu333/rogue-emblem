// Attack poses drawn for one body (art/spriteRig/drawnPoses.js), from frames of a clip
// (tools/art/video-poses/): the shipped table is what the tool makes, the figure stands where
// the sprite stands and wears its colours, and the blade's streak goes over the head.
import { describe, it, expect, vi } from 'vitest';
import { drawnFor, rigFor } from '../src/art/spriteRig/index.js';
import table from '../src/art/spriteRig/drawnPoses.json';
import { buildDrawnPoses } from '../tools/art/video-poses/build.mjs';
import { restPicture } from './helpers/tracedAtlas.js';

const STEPS = ['cock', 'coil', 'swing', 'hit', 'follow', 'recover'];
const LOOKS = ['lord_edric', 'lord_edric__ashen_crown'];
const solid = ({ img }) => [...img.px.keys()].filter((i) => img.px[i] >>> 24);

describe('drawn poses', () => {
  it('ship as the tool makes them from the frames in the repository', async () => {
    expect(JSON.parse(await buildDrawnPoses())).toEqual(table);
  }, 30000);

  it('are Edric’s strikes to the side, in both outfits of his first class', () => {
    expect(Object.keys(table.sprites)).toEqual(LOOKS);
    for (const key of LOOKS) {
      expect(rigFor(key), key).toBeTruthy(); // strikes up and down, and blows taken
      const drawn = drawnFor(key);
      expect(drawn.has('side')).toBe(true);
      for (const set of ['up', 'down', 'body']) expect(drawn.has(set), set).toBe(false);
      expect(drawn.names('side')).toEqual(expect.arrayContaining(STEPS));
    }
    for (const key of ['lord_edric_promoted', 'enemy_fighter', 'toString'])
      expect(drawnFor(key), key).toBeNull();
  });

  it('keep the figure’s size, ground and colours', async () => {
    for (const key of LOOKS) {
      const rest = await restPicture(key);
      const standing = solid({ img: rest });
      const ground = Math.floor(standing.at(-1) / rest.w);
      const colours = new Set(standing.map((i) => rest.px[i]));
      for (const name of STEPS) {
        const pose = drawnFor(key).pose('side', name);
        const inked = solid(pose);
        const size = inked.length / standing.length;
        expect(size, `${key} ${name}`).toBeGreaterThan(0.65);
        expect(size, `${key} ${name}`).toBeLessThan(1.35);
        // on the ground between his two feet, the nearer of which stands 5 px lower
        const back = ground - (pose.y + pose.img.h - 1);
        expect(back, `${key} ${name}`).toBeGreaterThanOrEqual(0);
        expect(back, `${key} ${name}`).toBeLessThanOrEqual(4);
        const strange = inked.filter((i) => !colours.has(pose.img.px[i]));
        expect(strange.length / inked.length, `${key} ${name}`).toBeLessThan(0.01);
      }
    }
  });

  it('give the Ashen Crown outfit its circlet and burning hem on the same drawing', () => {
    for (const name of STEPS) {
      const [plain, ashen] = LOOKS.map((key) => drawnFor(key).pose('side', name));
      expect(solid(ashen)).toEqual(solid(plain));
      expect(ashen.img.px).not.toEqual(plain.img.px);
      const ember = [0xf0a24a, 0xd2692c, 0x8a3a22];
      const rgb = (c) => ((c & 255) << 16) | (c & 0xff00) | ((c >> 16) & 255);
      const lit = solid(ashen).filter((i) => ember.includes(rgb(ashen.img.px[i])));
      expect(lit.length, name).toBeGreaterThan(5);
    }
  });

  it('sweep the blade over the head and down in front, and draw no dice', () => {
    const random = vi.spyOn(Math, 'random');
    const drawn = drawnFor('lord_edric');
    const smear = drawn.smear('side', 'hit', 128);
    const pad = (smear.w - 128) / 2;
    const inked = [...smear.px.keys()].filter((i) => smear.px[i] >>> 24);
    const at = inked.map((i) => [(i % smear.w) - pad, Math.floor(i / smear.w) - pad]);
    const { grip } = drawn.pose('side', 'hit').weapon;
    // the streak runs ahead of the hand, from above it to below: never round behind his back
    expect(at.some(([x, y]) => x > grip[0] && y < grip[1] - 10)).toBe(true);
    expect(at.filter(([x, y]) => x < grip[0] - 5 && y > grip[1]).length).toBe(0);
    expect(drawn.smear('side', 'cock', 128)).toBeNull();
    expect(random).not.toHaveBeenCalled();
    random.mockRestore();
  });
});
