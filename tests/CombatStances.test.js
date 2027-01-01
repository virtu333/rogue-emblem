// How two units stand while they fight (ui/CombatStances.js), played through a whole strike:
// which way they face, the poses in order, the streak, and what each speed and motion
// setting leaves out. Real sprites and poses on a recording stage.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
vi.mock('phaser', () => ({ default: { BlendModes: { ADD: 1, NORMAL: 0 } } }));
import { CombatChoreography } from '../src/ui/CombatChoreography.js';
import { loadUnitPoses, releaseUnitPoses } from '../src/ui/unitPoses.js';
import { makeScene, unit } from './helpers/combatStage.js';
import { rigFor, rigSprite } from '../src/art/spriteRig/index.js';
import { PixelCanvas, installPixelDocument } from './helpers/pixelCanvas.js';
import { loadGameData } from './testData.js';
import { restPicture, tracedTexture } from './helpers/tracedAtlas.js';

let rng;
beforeEach(async () => {
  installPixelDocument(vi);
  await loadUnitPoses();
  rng = vi.spyOn(Math, 'random');
});
afterEach(() => {
  expect(rng).not.toHaveBeenCalled(); // the battle's own dice
  releaseUnitPoses();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/** A unit wearing a shipped sprite; `poses` keeps every frame it was given. */
async function fighter(name, key, faction, col, row, weapon) {
  const u = unit(name, faction, col, row);
  const g = u.graphic;
  g.texture = await tracedTexture(key);
  g.frame = g.texture.get('idle0');
  g.flipX = false;
  g.setFlipX.mockImplementation((v) => {
    g.flipX = v;
    return g;
  });
  u.poses = [];
  g.setFrame.mockImplementation((f) => {
    g.frame = g.texture.get(f);
    u.poses.push(f);
    return g;
  });
  u.weapon = weapon;
  return u;
}

const SWORD = { name: 'Iron Sword', type: 'Sword', tier: 'Iron' };
const edric = (col = 2, row = 2) => fighter('Edric', 'lord_edric', 'player', col, row, SWORD);
const foe = (col = 3, row = 2) =>
  fighter('Fighter', 'enemy_fighter', 'enemy', col, row, { name: 'Iron Axe', type: 'Axe' });

function play(scene, striker, target, more = {}) {
  return new CombatChoreography(scene).playStrike({
    event: { damage: 5, ...more.event },
    striker,
    target,
    split: { striker: [], target: more.guard ? [{ id: 'aegis' }] : [] },
    followUp: Boolean(more.followUp),
    windUp: false,
    strikeIndex: 0,
    ...more.opts,
  });
}

const streaksOf = (scene) =>
  scene.add.image.mock.calls.filter(([, , , frame]) => String(frame).startsWith('smear-'));
/** Run the timers still waiting (facing is given back a moment after a strike). */
const runTimers = (scene) => {
  for (const { value: t } of scene.time.delayedCall.mock.results) if (!t.removed) t.cb();
};

describe('the poses of a strike', () => {
  it('are drawn back, struck and followed through; the struck unit is hurt; both end at rest', async () => {
    const scene = makeScene();
    const [a, b] = [await edric(), await foe()];
    await play(scene, a, b);
    expect(a.poses).toEqual([
      'pose-side-cock',
      'pose-side-hit',
      'pose-side-follow',
      'pose-side-recover',
      'idle0',
    ]);
    expect(b.poses).toEqual(['pose-body-hurt', 'idle0']);
    expect(streaksOf(scene).map(([, , , f]) => f)).toContain('smear-side-hit');
  });

  it('are aimed at a foe above or below', async () => {
    for (const [row, set] of [
      [1, 'up'],
      [3, 'down'],
    ]) {
      const [a, b] = [await edric(2, 2), await foe(2, row)];
      await play(makeScene(), a, b);
      expect(a.poses).toContain(`pose-${set}-hit`);
      expect(a.graphic.setFlipX).not.toHaveBeenCalled(); // neither side is the nearer
    }
  });

  it('come back the other way on the second blow of a double', async () => {
    const scene = makeScene();
    const [a, b] = [await edric(), await foe()];
    await play(scene, a, b);
    a.poses.length = 0;
    await play(scene, a, b, { followUp: true });
    expect(a.poses).toEqual([
      'pose-side-cock2',
      'pose-side-hit2',
      'pose-side-follow2',
      'pose-side-recover',
      'idle0',
    ]);
  });

  it('pass through the steps drawn for Edric, each once, and only his', async () => {
    const scene = makeScene();
    const settle = scene._awaitSceneTween.getMockImplementation();
    scene._awaitSceneTween.mockImplementation(async (cfg, opts) => {
      for (let i = 0; i <= 20; i++) cfg.onUpdate?.({ progress: i / 20 });
      await settle({ ...cfg, onUpdate: undefined }, opts);
    });
    const steps = (names) => [...names.map((n) => `pose-side-${n}`), 'idle0'];
    const [a, b] = [await edric(), await foe()];
    await play(scene, a, b);
    expect(a.poses).toEqual(steps(['cock', 'coil', 'swing', 'hit', 'follow', 'recover']));
    b.poses.length = 0;
    await play(scene, b, a);
    expect(b.poses).toEqual(steps(['cock', 'swing', 'hit', 'follow']));
  });

  it('duck a miss and guard behind a defensive skill', async () => {
    const [a, b] = [await edric(), await foe()];
    await play(makeScene(), a, b, { event: { miss: true, damage: 0 } });
    expect(b.poses[0]).toBe('pose-body-duck');
    b.poses.length = 0;
    await play(makeScene(), a, b, { guard: true });
    expect(b.poses[0]).toBe('pose-body-guard');
  });

  it('are left out before the poses are there: the unit lunges as it stood', async () => {
    const [a, b] = [await edric(), await foe()];
    a.graphic.texture.key = 'traced-no_such_rig';
    b.graphic.texture.key = 'traced-no_such_rig';
    const scene = makeScene();
    await play(scene, a, b);
    expect(a.poses).toEqual([]);
    expect(b.poses).toEqual([]);
    expect(scene.tweens.add).toHaveBeenCalled();
    expect(streaksOf(scene)).toEqual([]);
  });
});

describe('the weapon in the hand', () => {
  const LANCE = { name: 'Iron Lance', type: 'Lance', range: '1' };
  const BOW = { name: 'Iron Bow', type: 'Bow', range: '2' };
  const AXE = { name: 'Iron Axe', type: 'Axe', range: '1' };
  const JAVELIN = { name: 'Javelin', type: 'Lance', range: '1-2' };
  const hunter = (weapon) => fighter('Hunter', 'hunter-mercenary_a', 'player', 2, 2, weapon);
  const swing = (arm, set = 'side', after = arm) => [
    `pose-${arm}${set}-cock`,
    `pose-${arm}${set}-hit`,
    `pose-${after}${set}-follow`,
    'idle0',
  ];

  it('is the one the fighter strikes with: a Hunter cuts up close and shoots from afar', async () => {
    const [near, far] = [await hunter(SWORD), await hunter(BOW)];
    await play(makeScene(), near, await foe(3, 2));
    await play(makeScene(), far, await foe(4, 2));
    expect(near.poses).toEqual(swing(''));
    expect(far.poses).toEqual(swing('bow.'));
  });

  it('is aimed up and down as its own is, and strikes twice', async () => {
    const scene = makeScene();
    const [a, b] = [await hunter(BOW), await foe(2, 0)];
    await play(scene, a, b);
    expect(a.poses).toEqual(swing('bow.', 'up'));
    const general = await fighter('General', 'general-knight_a', 'player', 2, 2, AXE);
    await play(scene, general, await foe());
    general.poses.length = 0;
    await play(scene, general, await foe(), { followUp: true });
    expect(general.poses).toEqual(swing('axe.')); // an axe has one way to strike
    expect(streaksOf(scene).map(([, , , f]) => f)).toContain('smear-axe.side-hit');
  });

  it('leaves the hand when it is thrown, and not at a foe beside it', async () => {
    const at = async (weapon, col) => {
      const a = await fighter('Soldier', 'soldier-soldier_a', 'player', 2, 2, weapon);
      await play(makeScene(), a, await foe(col));
      return a.poses;
    };
    expect(await at(JAVELIN, 4)).toEqual([
      'pose-side-cock',
      'pose-open-lance.side-hit',
      'pose-open-lance.side-follow',
      'idle0',
    ]);
    expect(await at(JAVELIN, 3)).toEqual(swing(''));
    expect(await at(LANCE, 3)).toEqual(swing(''));
  });

  it('is shown in the one still pose of Reduce motion', async () => {
    const a = await hunter(BOW);
    await play(makeScene({ reduced: true }), a, await foe(4, 2));
    expect(a.poses).toEqual(['pose-bow.side-hit', 'idle0']);
  });
});

describe('the colour of a swing', () => {
  /** [the streak's colour, the blow's glow] of one strike with `weapon`. */
  async function colours(weapon, more) {
    const scene = makeScene();
    const [a, b] = [await edric(), await foe()];
    a.weapon = weapon;
    await play(scene, a, b, more);
    const { calls, results } = scene.add.image.mock;
    const streak = results[calls.findIndex(([, , , f]) => f === 'smear-side-hit')].value;
    const blow = scene.created.filter((o) => String(o._fxLayer).startsWith('fx_slash'));
    expect(blow.length).toBeGreaterThan(0);
    return [streak.tint, blow.map((o) => o.tint).find((t) => t !== null) ?? null];
  }
  const redder = (c) => c >> 16 > 2 * ((c >> 8) & 255) && c >> 16 > 2 * (c & 255);

  it("is red for the Lieutenant's blade, streak and blow, and steel for any other sword", async () => {
    const foregone = loadGameData().weapons.find((w) => w.name === 'Foregone');
    const [streak, blow] = await colours(foregone);
    expect(redder(streak)).toBe(true);
    expect(redder(blow)).toBe(true);
    expect(await colours(SWORD)).toEqual([null, null]);
  });

  it('is still gilt for a weapon art', async () => {
    const art = await colours({ name: 'Foregone', type: 'Sword' }, { opts: { artStrike: true } });
    expect(redder(art[0])).toBe(false);
  });
});

describe('facing', () => {
  it('turns both units to each other and gives each its own facing back', async () => {
    const scene = makeScene();
    const [a, b] = [await edric(3, 2), await foe(2, 2)];
    a.graphic.flipX = false;
    b.graphic.flipX = true; // as the map had it
    await play(scene, a, b);
    expect([a.graphic.flipX, b.graphic.flipX]).toEqual([true, false]); // still squared up
    runTimers(scene);
    expect([a.graphic.flipX, b.graphic.flipX]).toEqual([false, true]);
  });

  it('is given back after a counter, not left where the first strike turned it', async () => {
    const scene = makeScene();
    const [a, b] = [await edric(3, 2), await foe(2, 2)];
    await play(scene, a, b);
    await play(scene, b, a);
    runTimers(scene);
    expect([a.graphic.flipX, b.graphic.flipX]).toEqual([false, false]);
  });

  it('is given back at once by a rewind', async () => {
    const scene = makeScene();
    const [a, b] = [await edric(3, 2), await foe(2, 2)];
    await play(scene, a, b);
    scene._combatFx.reset();
    expect([a.graphic.flipX, b.graphic.flipX]).toEqual([false, false]);
    expect(a.graphic.frame.name).toBe('idle0');
  });
});

describe('a fall', () => {
  /** Every unit on the map stands in a trimmed frame; the dissolve once refused those. */
  it('burns away the pose the blow left, in the place it stood', async () => {
    const scene = makeScene();
    const b = await foe();
    const g = b.graphic;
    g.setTexture = vi.fn(() => g);
    let first = null; // the canvas as the dissolve took the sprite's place
    scene.textures.createCanvas = vi.fn((_key, w, h) => {
      const canvas = new PixelCanvas(w, h);
      g.setTexture.mockImplementationOnce(() => {
        first = canvas.pixels().slice();
        return g;
      });
      return { getContext: () => canvas.getContext(), refresh: vi.fn(), update: vi.fn() };
    });
    scene.textures.remove = vi.fn();
    await new CombatChoreography(scene).fx.deathFade(b);
    expect(b.poses[0]).toBe('pose-body-hurt');
    const rig = rigSprite(await restPicture('enemy_fighter'), rigFor('enemy_fighter'));
    expect(first).toEqual(rig.pose('body', 'hurt').img.px);
  });

  it('fades without a pose under Reduce motion', async () => {
    const scene = makeScene({ reduced: true });
    scene.textures.createCanvas = vi.fn();
    const b = await foe();
    await new CombatChoreography(scene).fx.deathFade(b);
    expect(b.poses).toEqual([]);
    expect(scene.textures.createCanvas).not.toHaveBeenCalled();
    expect(b.graphic.alpha).toBe(0);
  });
});

describe('settings', () => {
  it('Reduce motion shows one still pose: no turn, no swing, no streak, no hurt', async () => {
    const scene = makeScene({ reduced: true });
    const [a, b] = [await edric(3, 2), await foe(2, 2)];
    await play(scene, a, b);
    expect(a.poses).toEqual(['pose-side-hit', 'idle0']);
    expect(b.poses).toEqual([]);
    expect(a.graphic.setFlipX).not.toHaveBeenCalled();
    expect(streaksOf(scene)).toEqual([]);
  });

  it('Instant builds nothing', async () => {
    const scene = makeScene({ speed: 'instant' });
    const [a, b] = [await edric(), await foe()];
    await play(scene, a, b);
    expect(a.poses).toEqual([]);
    expect(b.poses).toEqual([]);
    expect(a.graphic.texture.source).toHaveLength(1);
  });

  it('low effects keep the poses and drop the streaks', async () => {
    const scene = makeScene({ quality: 'low' });
    const [a, b] = [await edric(), await foe()];
    await play(scene, a, b);
    expect(a.poses).toContain('pose-side-hit');
    expect(streaksOf(scene)).toEqual([]);
  });
});

describe('a healer', () => {
  const healer = (key) => fighter('Healer', key, 'player', 3, 2, { name: 'Mend', type: 'Staff' });

  it('turns to its ally and raises a staff, then lowers it and turns back', async () => {
    const scene = makeScene();
    const [by, to] = [await healer('cleric-cleric_a'), await edric(2, 2)];
    new CombatChoreography(scene).fx.stances.cast(by, to);
    expect(by.graphic.flipX).toBe(true);
    expect(by.graphic.frame.name).toBe('pose-side-hit');
    new CombatChoreography(scene).fx.finishStrike();
    runTimers(scene);
    expect(by.graphic.frame.name).toBe('idle0');
    expect(by.graphic.flipX).toBe(false);
  });

  it('drawn with a blade keeps it down: a swing at an ally would read as a blow', async () => {
    const scene = makeScene();
    const [by, to] = [await healer('lord_edric'), await edric(2, 2)];
    expect(new CombatChoreography(scene).fx.stances.cast(by, to)).toBe(false);
    expect(by.poses).toEqual([]);
    expect(by.graphic.setFlipX).not.toHaveBeenCalled();
  });
});

describe('the circles under a spell', () => {
  const tome = (name, tier) => ({ name, tier, type: 'Tome' });
  const playedKeys = (scene) =>
    scene.created.filter((o) => o.kind === 'sprite').flatMap((o) => o.play.mock.calls.flat());

  async function cast(weapon, { settings, hide } = {}) {
    const scene = makeScene(settings);
    scene.anims.exists = () => true;
    const a = await fighter('Mage', 'mage-mage_a', 'player', 2, 2, weapon);
    const b = await foe(4, 2);
    if (hide) ({ a, b })[hide].graphic.visible = false;
    await play(scene, a, b);
    return playedKeys(scene).map((k) => (typeof k === 'string' ? k : k?.key));
  }

  it('open at the caster’s feet, and round the target of the greatest tomes', async () => {
    const fire = await cast(tome('Fire', 'Iron'));
    expect(fire).toContain('fx_cast_fire');
    expect(fire).not.toContain('fx_mark_fire');
    const great = await cast(tome('Conflagration', 'Silver'));
    expect(great).toEqual(expect.arrayContaining(['fx_cast_fire', 'fx_mark_fire']));
  });

  it('never give away a unit the fog hides', async () => {
    const great = tome('Conflagration', 'Silver');
    expect(await cast(great, { hide: 'a' })).not.toContain('fx_cast_fire');
    expect(await cast(great, { hide: 'b' })).not.toContain('fx_mark_fire');
  });

  it.each([{ reduced: true }, { speed: 'instant' }, { quality: 'low' }])(
    'are left out with %o',
    async (settings) => {
      const played = await cast(tome('Conflagration', 'Silver'), { settings });
      expect(played.filter((k) => /fx_(cast|mark)_/.test(k))).toEqual([]);
    },
  );
});
