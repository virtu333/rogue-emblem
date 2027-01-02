// The poses a battle cuts from a shipped sprite (src/art/spriteRig), on the real atlas: the
// shipped rig table belongs to the shipped sprites, a blow reaches the way it is aimed, and
// the figure stays whole. The rig table goes stale when a sprite is re-traced without
// `node tools/art/sprite-trace/cli.mjs rigs`.
import { describe, it, expect, vi, beforeAll } from 'vitest';
import table from '../src/art/spriteRig/rigs.json';
import { rigFor, rigSprite, boundsOf } from '../src/art/spriteRig/index.js';
import { armOf, drawArm } from '../src/art/spriteRig/arms.js';
import { splitAgain, mendSplit } from '../src/art/spriteRig/corruption.js';
import {
  indicesOf,
  learnInk,
  packRgba,
  splitOutline,
  streamCloth,
} from '../src/art/spriteRig/rigPixels.js';
import { SMEAR_PAD } from '../src/art/spriteRig/smearPad.js';
import { rigRecord } from '../tools/art/sprite-trace/lib/rigTable.mjs';
import { splitImage } from '../tools/art/sprite-trace/lib/treat.mjs';
import { hashString } from '../tools/art/sprite-trace/lib/identity.mjs';
import { Raster } from '../tools/art/sprite-trace/lib/raster.mjs';
import { SPRITE_KEYS, restPicture, spriteInfo } from './helpers/tracedAtlas.js';

const splitOf = (key) => (key.endsWith('-corrupt') ? key : null);
const count = (img) => img.px.reduce((n, c) => n + (c ? 1 : 0), 0);
const differing = (a, b) => a.px.reduce((n, c, i) => n + (c !== b.px[i] ? 1 : 0), 0);
const raster = (img) =>
  Raster.from(img.w, img.h, Buffer.from(new Uint8Array(img.px.slice().buffer)));
const packed = (r) => ({ w: r.w, h: r.h, px: new Uint32Array(new Uint8Array(r.d).buffer) });

/** One sprite for every body: the first key cut from it. */
const oneEach = table.bodies.map((_, body) => SPRITE_KEYS.find((k) => table.sprites[k] === body));

const rigged = new Map();
beforeAll(async () => {
  for (const key of oneEach)
    rigged.set(key, rigSprite(await restPicture(key), rigFor(key), { split: splitOf(key) }));
}, 60000);

describe('the shipped rig table', () => {
  it('has a body for every shipped sprite, and no body without a sprite', () => {
    expect(SPRITE_KEYS.filter((k) => !rigFor(k))).toEqual([]);
    expect(oneEach.filter((k) => !k)).toEqual([]);
    for (const key of SPRITE_KEYS) expect(rigFor(key).size, key).toBe(spriteInfo(key).size);
  });

  it('marks weapon pixels where each shipped sprite has pixels', async () => {
    for (const key of SPRITE_KEYS) {
      const at = indicesOf(rigFor(key).weapon);
      if (!at.length) continue;
      const shipped = await restPicture(key);
      // the rig is laid over a corrupted figure with its two slid slices put back
      const { px } = splitOf(key) ? mendSplit(shipped, key) : shipped;
      expect(at.filter((i) => !px[i]).length, key).toBe(0);
    }
  }, 30000);

  it('leaves a leg that a low blade crosses to the body', () => {
    // the Lieutenant's blade ends at the shin of his forward leg, 12 rows above the ground
    const { weapon, size, body } = rigFor('boss_the_lieutenant');
    const rows = indicesOf(weapon).map((i) => Math.floor(i / size));
    expect(rows.length).toBeGreaterThan(60);
    expect(Math.max(...rows)).toBeLessThan(body[2] - 8);
  });

  it.each(['special_old_knight', table.bodies[40].source, table.bodies[90].source])(
    'is what the tracer makes of %s today',
    async (source) => {
      const { pose, ...rest } = table.bodies.find((b) => b.source === source);
      expect(await rigRecord(source, pose)).toEqual({ ...rest, pose });
    },
    30000,
  );
});

describe('poses cut from the shipped sprites', () => {
  it('put the rest pose back as it shipped', async () => {
    for (const key of oneEach) {
      const drawn = await restPicture(key);
      const rest = rigged.get(key).rest();
      // the outline is drawn again in one ink where the sprite has a shade or two of it
      expect(differing(rest, drawn) / count(drawn), key).toBeLessThan(0.08);
      if (splitOf(key)) continue;
      const shape = (img) => ({ px: img.px.map((c) => (c ? 1 : 0)) });
      expect(differing(shape(rest), shape(drawn)) / count(drawn), key).toBeLessThan(0.02);
    }
  });

  it('strike the way they are aimed: forward, up and down', () => {
    let aimed = 0;
    for (const [key, sprite] of rigged) {
      if (!['sword', 'axe', 'lance'].includes(sprite.rig.pose) || !sprite.rig.grip) continue;
      aimed++;
      const tip = (set, name) => {
        const { weapon } = sprite.pose(set, name);
        return [weapon.tip[0] - weapon.grip[0], weapon.tip[1] - weapon.grip[1]];
      };
      const [x, y] = tip('side', 'hit');
      expect(x, `${key} forward`).toBeGreaterThan(Math.abs(y));
      const up = tip('up', 'hit');
      expect(-up[1], `${key} up`).toBeGreaterThan(Math.abs(up[0]));
      const down = tip('down', 'hit');
      expect(down[1], `${key} down`).toBeGreaterThan(Math.abs(down[0]));
    }
    expect(aimed).toBeGreaterThan(80);
  }, 60000);

  it('keep the figure whole in every pose', () => {
    for (const [key, sprite] of rigged) {
      const size = count(sprite.rest());
      for (const set of ['side', 'body'])
        for (const name of sprite.names(set)) {
          const n = count(sprite.pose(set, name).img);
          expect(n / size, `${key} ${set} ${name}`).toBeGreaterThan(0.75);
          expect(n / size, `${key} ${set} ${name}`).toBeLessThan(1.35);
        }
    }
  }, 60000);

  it('leave the picture they were cut from alone, and always draw the same', async () => {
    const random = vi.spyOn(Math, 'random');
    const drawn = await restPicture('lord_edric');
    const before = drawn.px.slice();
    const [a, b] = [0, 1].map(() => rigSprite(drawn, rigFor('lord_edric')));
    for (const name of a.names('side'))
      expect(differing(a.pose('side', name).img, b.pose('side', name).img)).toBe(0);
    expect(drawn.px).toEqual(before);
    expect(random).not.toHaveBeenCalled();
    random.mockRestore();
  });

  it('leave a streak only where a blade, a head or a point passes', () => {
    const streak = (key) => {
      const sprite = rigged.get(key);
      const marks = {};
      for (const name of sprite.names('side')) marks[name] = sprite.pose('side', name).weapon;
      return sprite.smear('hit', marks);
    };
    const byKind = (kind) =>
      oneEach.find((k) => rigged.get(k).rig.pose === kind && rigged.get(k).rig.grip);
    for (const kind of ['sword', 'axe', 'lance']) {
      const img = streak(byKind(kind));
      expect(img.w, kind).toBe(rigged.get(byKind(kind)).size + SMEAR_PAD * 2);
      expect(boundsOf(img), kind).toBeTruthy();
    }
    expect(streak(byKind('bow'))).toBeNull();
  });
});

describe('the outline drawn again round a pose', () => {
  it('is the ink most of the line wears, counting near shades of it as one', () => {
    // a 12 by 3 bar, its lit top and left edge 5 px of black and 10 of a grey in three near shades
    const [w, h, bar] = [14, 6, packRgba(200, 200, 210)];
    const black = packRgba(4, 0, 25);
    const greys = [packRgba(76, 78, 89), packRgba(80, 77, 82), packRgba(72, 74, 85)];
    const top = [black, black, black, black, black, ...greys, ...greys, greys[0]];
    const img = { w, h, px: new Uint32Array(w * h) };
    for (let x = 0; x < 12; x++) {
      for (let y = 2; y < 5; y++) img.px[y * w + x + 1] = bar;
      img.px[w + x + 1] = top[x];
      img.px[5 * w + x + 1] = black;
    }
    for (let y = 2; y < 5; y++) {
      img.px[y * w] = greys[y - 2];
      img.px[y * w + 13] = black;
    }
    const { fill, inks } = splitOutline(img);
    const ink = learnInk(img, fill, inks);
    expect(ink.get(bar * 2 + 1)).toBe(greys[0]); // 4 px of it, 3 of each of the others
    expect(ink.get(bar * 2)).toBe(black);
  });
});

describe('a cloak trailing in a strike', () => {
  // the crouch lays rows above the waist over rows below it, and each trailed twice: a spike
  // two rows deep stuck out of Voss's and Edric's backs
  it('trails no row further than the cloth is meant to', () => {
    const [w, h, edge] = [40, 40, 20];
    const img = { w, h, px: new Uint32Array(w * h) };
    for (let y = 0; y < h; y++) for (let x = edge; x < w; x++) img.px[y * w + x] = 0xff112233;
    streamCloth(img, { waist: 20 }, [[10, 20]], 5, 2);
    const back = Array.from({ length: h }, (_, y) =>
      img.px.subarray(y * w, (y + 1) * w).findIndex(Boolean),
    );
    expect(edge - Math.min(...back)).toBe(5);
  });
});

describe('the corrupted sprites’ split', () => {
  it('is the tracer’s own, slice for slice', async () => {
    for (const key of ['enemy_fighter', 'enemy_mage', 'enemy_dragon']) {
      const img = await restPicture(key);
      const theirs = packed(splitImage(raster(img), hashString(`${key}-corrupt`)));
      expect(differing(splitAgain(img, `${key}-corrupt`), theirs), key).toBe(0);
    }
  });

  it('comes off a shipped sprite and goes back on where it was', async () => {
    const corrupted = SPRITE_KEYS.filter((k) => splitOf(k));
    expect(corrupted.length).toBeGreaterThan(20);
    for (const key of corrupted) {
      const img = await restPicture(key);
      const again = splitAgain(mendSplit(img, key), key);
      expect(differing(again, img) / count(img), key).toBeLessThan(0.02);
    }
  });
});

describe('another weapon in the hand', () => {
  const armed = async (key, arm) => rigSprite(await restPicture(key), rigFor(key), { arm });
  it.each([
    ['hunter-mercenary_a', 'bow'],
    ['hero-mercenary_a', 'axe'],
    ['general-knight_a', 'axe'],
    ['paladin-soldier_a', 'sword'],
    ['dark_knight-cavalier_a', 'lance'],
    ['lord_kira_promoted', 'sword'],
  ])('%s takes up the %s and puts its own down', async (key, kind) => {
    const arm = armOf(kind);
    const [own, other] = [await armed(key, null), await armed(key, arm)];
    for (const name of ['cock', 'swing', 'hit', 'follow']) {
      const { img } = other.pose('side', name);
      // most of the weapon is to be seen, in its own colours
      const colours = new Set(arm.pts.map(([, , c]) => c));
      const seen = img.px.reduce((n, c) => n + (colours.has(c) ? 1 : 0), 0);
      expect(seen, `${key} ${name}`).toBeGreaterThan(arm.pts.length * 0.4);
      if (own.resolve('side'))
        expect(differing(img, own.pose('side', name).img)).toBeGreaterThan(60);
    }
  });

  it('holds a bow before the body, where the foe is', async () => {
    const middle = ({ w, px }) => {
      const xs = [...px.keys()].filter((i) => px[i]).map((i) => i % w);
      return xs.reduce((sum, x) => sum + x, 0) / xs.length;
    };
    for (const key of [
      'hunter-mercenary_a',
      'assassin-thief_a',
      'lord_voss',
      'lord_cael_promoted',
    ]) {
      const [bow, hands] = [await armed(key, armOf('bow')), await armed(key, { kind: 'bow' })];
      const ahead = bow.pose('side', 'hit').weapon.grip[0] - middle(hands.pose('side', 'hit').img);
      expect(ahead, key).toBeGreaterThan(8);
      expect(ahead, key).toBeLessThan(34);
    }
  });

  it('moves with empty hands as a weapon does', async () => {
    const key = 'soldier-soldier_a';
    const [full, empty] = [await armed(key, null), await armed(key, { kind: 'lance' })];
    const [a, b] = [full, empty].map((s) => s.pose('side', 'hit'));
    expect(b.weapon).toBeNull();
    expect(count(b.img)).toBeLessThan(count(a.img) - 60);
  });

  it('is drawn in the air turned any way, and no wider than it is long', () => {
    for (const kind of ['sword', 'axe', 'lance', 'bow'])
      for (const angle of [0, 1, 2.5, -2]) {
        const at = [];
        const ctx = { fillRect: (x, y, w, h) => at.push([x, y, w, h]), globalAlpha: 1 };
        drawArm(ctx, kind, 100, 100, angle, {});
        expect(at.length).toBeGreaterThan(40);
        for (const [x, y] of at) expect(Math.hypot(x - 100, y - 100)).toBeLessThan(90);
        expect(ctx.globalAlpha).toBe(1);
      }
  });
});
