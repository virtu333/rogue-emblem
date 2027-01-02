// The shared weapon-art choreographies (art/combatFx/artMoves.js, ui/ArtMoves.js): which art
// is performed how, what it costs in time, and that a unit always comes home from one, at
// every speed, cut short or not. Real sprites and poses on a recording stage.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
vi.mock('phaser', () => ({ default: { BlendModes: { ADD: 1, NORMAL: 0 } } }));
import { ART_FAMILY, ART_MOVES, artFamilyFor, sampleMove } from '../src/art/combatFx/artMoves.js';
import { planStrike } from '../src/art/combatFx/strikePlan.js';
import FX_TABLE from '../src/art/combatFx/fxAnims.json';
import { CombatChoreography } from '../src/ui/CombatChoreography.js';
import { loadUnitPoses, releaseUnitPoses } from '../src/ui/unitPoses.js';
import {
  leapPresentation,
  presentAreaBlow,
  presentAreaCast,
  presentLanding,
} from '../src/ui/areaArtCast.js';
import { makeScene, unit } from './helpers/combatStage.js';
import { installPixelDocument } from './helpers/pixelCanvas.js';
import { tracedTexture } from './helpers/tracedAtlas.js';
import { loadGameData } from './testData.js';

const ARTS = loadGameData().weaponArts.arts;
const FAMILIES = Object.keys(ART_MOVES);
const artNamed = (id) => ARTS.find((a) => a.id === id);
/** One art for each family, with the weapon it is used with. */
const SAMPLE = {
  leap: ['axe_smash', { name: 'Iron Axe', type: 'Axe', tier: 'Iron' }],
  spin: ['sword_grounder', { name: 'Iron Sword', type: 'Sword', tier: 'Iron' }],
  dash: ['lance_piercing_drive', { name: 'Iron Lance', type: 'Lance', tier: 'Iron' }],
  flurry: ['sword_comet_edge', { name: 'Iron Sword', type: 'Sword', tier: 'Iron' }],
  focus: ['sword_precise_cut', { name: 'Iron Sword', type: 'Sword', tier: 'Iron' }],
  aim: ['bow_longshot', { name: 'Iron Bow', type: 'Bow', tier: 'Iron' }],
  volley: ['bow_curved_shot', { name: 'Iron Bow', type: 'Bow', tier: 'Iron' }],
  eruption: ['magic_burning_quake', { name: 'Fire', type: 'Tome', tier: 'Iron' }],
};
const isRanged = (family) => ['aim', 'volley', 'eruption'].includes(family);

let rng;
let warned; // a drawing that threw is swallowed in play and must not be here
beforeEach(async () => {
  warned = vi.spyOn(console, 'warn');
  installPixelDocument(vi);
  await loadUnitPoses();
  rng = vi.spyOn(Math, 'random');
});
afterEach(() => {
  expect(rng).not.toHaveBeenCalled(); // the battle's own dice
  expect(warned).not.toHaveBeenCalled();
  releaseUnitPoses();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

async function fighter(name, key, faction, col, row, weapon) {
  const u = unit(name, faction, col, row);
  const g = u.graphic;
  g.texture = await tracedTexture(key);
  g.frame = g.texture.get('idle0');
  g.flipX = false;
  g.depth = 10.2;
  g.setFlipX.mockImplementation((v) => {
    g.flipX = v;
    return g;
  });
  g.setFrame.mockImplementation((f) => {
    g.frame = g.texture.get(f);
    return g;
  });
  u.weapon = weapon;
  return u;
}

/** A stage whose tweens pass through every share of the way; `look` sees each step. */
function stage(settings, look = () => {}) {
  const scene = makeScene(settings);
  const settle = scene._awaitSceneTween.getMockImplementation();
  scene._awaitSceneTween.mockImplementation(async (cfg, opts = {}) => {
    for (let i = 0; i <= 20; i++) {
      cfg.onUpdate?.({ progress: i / 20 });
      look(i / 20, opts.label);
    }
    await settle({ ...cfg, onUpdate: () => cfg.onUpdate?.({ progress: 1 }) }, opts);
  });
  return scene;
}

/** Two units a family can be played between, and the strike that plays it. */
async function strikeOf(scene, family, { event = {}, to = null, more = {} } = {}) {
  const [id, weapon] = SAMPLE[family];
  const [col, row] = to || (isRanged(family) ? [4, 2] : [3, 2]);
  const striker = await fighter('Edric', 'lord_edric', 'player', 2, 2, weapon);
  const target = await fighter('Fighter', 'enemy_fighter', 'enemy', col, row, null);
  const art = artNamed(id);
  const onStrikeSound = vi.fn();
  const choreo = new CombatChoreography(scene);
  scene._combatFx = choreo.fx;
  const strike = {
    event: { damage: 5, ...event },
    striker,
    target,
    split: { striker: [{ id: 'weapon_art', name: art.name }], target: [] },
    artStrike: true,
    artCatalog: ARTS,
    windUp: true,
    strikeIndex: 0,
    onStrikeSound,
    ...more,
  };
  return { choreo, fx: choreo.fx, striker, target, strike, onStrikeSound };
}

const rest = (g) => [g.x, g.y, g.depth, g.flipX, g.frame.name, g.isTinted];
const runTimers = (scene) => {
  for (const { value: t } of scene.time.delayedCall.mock.results) if (!t.removed) t.cb();
};
const drawn = (scene) =>
  [...scene.add.sprite.mock.calls, ...scene.add.image.mock.calls].map(
    ([, , key, frame]) => String(frame ?? key).split('/')[0],
  );

describe('which art is performed how', () => {
  it('gives every weapon art in the game a family, and leaves no family or id unused', () => {
    expect(Object.keys(ART_FAMILY).sort()).toEqual(ARTS.map((a) => a.id).sort());
    expect([...new Set(Object.values(ART_FAMILY))].sort()).toEqual([...FAMILIES].sort());
  });

  it('never sends a unit across the map for a shot, nor a shot from a sword', () => {
    for (const art of ARTS) {
      expect(isRanged(artFamilyFor(art, { ranged: true, bow: true })), art.id).toBe(true);
      expect(isRanged(artFamilyFor(art, { ranged: false })), art.id).toBe(false);
    }
    // arrows fall only from a bow
    expect(artFamilyFor(artNamed('bow_curved_shot'), { ranged: true, bow: true })).toBe('volley');
    expect(artFamilyFor(artNamed('bow_curved_shot'), { ranged: true })).toBe('aim');
    // an art this table does not know yet is still performed; no art is no performance
    expect(artFamilyFor({ id: 'brand_new' }, {})).toBe('focus');
    expect(artFamilyFor(null)).toBeNull();
  });

  it('starts every move at rest and lands it on the ground', () => {
    for (const [name, move] of Object.entries(ART_MOVES)) {
      expect(sampleMove(move, 0), name).toMatchObject({ along: 0, side: 0, lift: 0 });
      expect(sampleMove(move, 1), name).toMatchObject({ side: 0, lift: 0 });
      expect(sampleMove(move, 1).along, name).toBeGreaterThan(0);
      const at = move.keys.map((k) => k.at);
      expect(at, name).toEqual([...at].sort((a, b) => a - b));
      expect([at[0], at.at(-1)], name).toEqual([0, 1]);
    }
  });

  it('is drawn with effects the atlas holds', () => {
    const effects = FX_TABLE.anims || FX_TABLE.effects;
    for (const id of ['spin', 'spin_back', 'land', 'gather', 'dash', 'rain', 'erupt', 'cut'])
      expect(effects, id).toHaveProperty(`fx_art_${id}`);
  });
});

describe('what an art costs in time', () => {
  const projectileOf = (family) =>
    isRanged(family) ? { kind: family === 'eruption' ? 'stream' : 'arc', slow: false } : null;
  const plans = (family, settings) => {
    const strike = {
      distance: isRanged(family) ? 2 : 1,
      projectile: projectileOf(family),
      windUp: true,
    };
    const all = { reduced: false, quality: 'high', ...settings };
    return [planStrike({ ...strike, artMove: ART_MOVES[family] }, all), planStrike(strike, all)];
  };

  it.each(FAMILIES)('%s adds under a fifth of a second, half that at Fast', (family) => {
    const [art, plain] = plans(family, { speed: 'normal' });
    expect(art.totalMs - plain.totalMs).toBeGreaterThan(0);
    expect(art.totalMs - plain.totalMs).toBeLessThanOrEqual(200);
    const [fast] = plans(family, { speed: 'fast' });
    expect(fast.totalMs).toBeCloseTo(art.totalMs / 2, 5);
  });

  it.each(FAMILIES)('%s adds nothing at Instant or with Reduce motion', (family) => {
    for (const settings of [{ speed: 'instant' }, { speed: 'normal', reduced: true }]) {
      const [art, plain] = plans(family, settings);
      expect(art).toEqual(plain);
    }
  });

  it('is paid once: the second blow of a double is an ordinary one', () => {
    const settings = { speed: 'normal', reduced: false, quality: 'high' };
    const plain = planStrike({ followUp: true, distance: 1 }, settings);
    const art = planStrike({ followUp: true, distance: 1, artMove: ART_MOVES.leap }, settings);
    expect(art).toEqual(plain);
  });
});

describe('a strike with a weapon art', () => {
  it.each(FAMILIES)('%s moves the striker, sounds once and brings it home', async (family) => {
    const seen = [];
    let g;
    const scene = stage({}, (u, label) => {
      if (label === 'combat_fx_art_move') seen.push([g.x, g.y, g.frame.name]);
    });
    const s = await strikeOf(scene, family);
    g = s.striker.graphic;
    const home = [rest(g), rest(s.target.graphic)];
    await s.choreo.playStrike(s.strike);
    expect(scene.labels).toContain('combat_fx_art_move');
    expect(scene.labels).not.toContain('combat_fx_lunge_forward');
    expect(new Set(seen.map(([x, y]) => `${x},${y}`)).size).toBeGreaterThan(3);
    if (!isRanged(family)) expect(new Set(seen.map(([, , f]) => f)).size).toBeGreaterThan(1);
    expect(s.onStrikeSound).toHaveBeenCalledTimes(1);
    s.fx.finishStrike(s.striker, s.target);
    runTimers(scene);
    expect([rest(g), rest(s.target.graphic)]).toEqual(home);
  });

  it.each(FAMILIES)('%s cut short halfway leaves nothing behind', async (family) => {
    let s;
    let at = null;
    const scene = stage({}, (u, label) => {
      if (label !== 'combat_fx_art_move' || u !== 0.7) return;
      at = [s.striker.graphic.x, s.striker.graphic.y];
      s.fx.reset();
    });
    s = await strikeOf(scene, family);
    const home = [rest(s.striker.graphic), rest(s.target.graphic)];
    await s.choreo.playStrike(s.strike);
    expect(at).not.toEqual(home[0].slice(0, 2)); // it was on its way
    runTimers(scene);
    // the stage's tween still runs to its end; the real one is stopped by the reset
    const now = rest(s.striker.graphic);
    expect(now.slice(2)).toEqual(home[0].slice(2));
    expect(rest(s.target.graphic)).toEqual(home[1]);
    expect(scene.created.filter((o) => !o.destroyed)).toEqual([]);
  });

  it('leaps over other units and comes back down among them', async () => {
    const depths = [];
    const heights = [];
    const lifts = [];
    const grounds = [];
    let g;
    const scene = stage({}, (u, label) => {
      if (label !== 'combat_fx_art_move') return;
      depths.push(g.depth);
      heights.push(g.y);
      lifts.push(g._fxLift);
      grounds.push(g.y + g._fxLift);
    });
    const s = await strikeOf(scene, 'leap');
    g = s.striker.graphic;
    const { y, depth } = g;
    await s.choreo.playStrike(s.strike);
    expect(Math.min(...heights)).toBeLessThan(y - 20);
    expect(Math.max(...depths)).toBeGreaterThan(depth + 0.5);
    expect(g.depth).toBe(depth);
    // Its ground shadow is told how high it is, so it stays below: the ground never moves.
    expect(Math.max(...lifts)).toBeGreaterThan(20);
    expect(grounds.every((at) => Math.abs(at - y) < 1)).toBe(true);
    expect(g._fxLift).toBe(0);
    expect(drawn(scene)).toContain('fx_art_land');
  });

  it.each([
    ['right', [3, 2], 1],
    ['left', [1, 2], -1],
  ])("gathers the light of a held blow on the blade's point, facing %s", async (_, to, way) => {
    const scene = stage({});
    const { choreo, striker, strike } = await strikeOf(scene, 'focus', { to });
    const g = striker.graphic;
    Object.assign(g, { scaleX: 0.5, scaleY: 0.5 });
    const { x, y } = g;
    await choreo.playStrike(strike);
    const light = scene.created.find((o) => o.play?.mock.calls[0]?.[0].key === 'fx_art_gather');
    // Edric holds his sword high and behind him: as drawn, its point is 38 px behind the cell's
    // middle and 82 above the ground (row 88). He stands at 0.87 of that on the map, so it is 33
    // behind and 71 above the ground, 47 above the middle (row 64), shown here at half size; and
    // he leans back a few more.
    expect((light.x - x) * -way).toBeGreaterThan(15);
    expect((light.x - x) * -way).toBeLessThan(24);
    expect(light.y).toBeLessThan(y - 22);
    expect(light.y).toBeGreaterThan(y - 26);
  });

  it('strikes a foe above it upward, and one behind it facing it', async () => {
    const frames = [];
    let g;
    const scene = stage({}, () => frames.push([g.frame.name, g.flipX]));
    const up = await strikeOf(scene, 'leap', { to: [2, 1] });
    g = up.striker.graphic;
    await up.choreo.playStrike(up.strike);
    expect(frames.some(([f]) => /pose-([a-z-]+\.)?up-/.test(f))).toBe(true);
    expect(frames.some(([f]) => /pose-([a-z-]+\.)?down-/.test(f))).toBe(false);

    frames.length = 0;
    const left = await strikeOf(scene, 'dash', { to: [1, 2] });
    g = left.striker.graphic;
    const x = g.x;
    await left.choreo.playStrike(left.strike);
    expect(frames.every(([, flip]) => flip)).toBe(true);
    expect(g.x).toBeLessThanOrEqual(x);
  });

  it.each([
    ['Reduce motion', { reduced: true }],
    ['Instant', { speed: 'instant' }],
  ])('stands still with %s', async (_, settings) => {
    let g;
    const places = new Set();
    const scene = stage(settings, () => places.add(`${g.x},${g.y}`));
    const s = await strikeOf(scene, 'leap');
    g = s.striker.graphic;
    const { y } = g;
    await s.choreo.playStrike(s.strike);
    expect(scene.labels).not.toContain('combat_fx_art_move');
    expect([...places].every((p) => Number(p.split(',')[1]) >= y - 1)).toBe(true);
    expect(g._fxLift ?? 0).toBe(0);
    expect(s.onStrikeSound).toHaveBeenCalledTimes(1);
  });

  it('draws the movement but no extra effects with effects set low', async () => {
    const scene = stage({ quality: 'low' });
    const s = await strikeOf(scene, 'spin');
    await s.choreo.playStrike(s.strike);
    expect(scene.labels).toContain('combat_fx_art_move');
    expect(drawn(scene).filter((k) => k.startsWith('fx_art_'))).toEqual([]);
  });

  it('draws nothing of a striker the fog hides', async () => {
    const scene = stage();
    const s = await strikeOf(scene, 'spin');
    s.striker.graphic.visible = false;
    await s.choreo.playStrike(s.strike);
    expect(drawn(scene)).not.toContain('fx_art_spin');
  });

  it('a strike with no art lunges as before', async () => {
    const scene = stage();
    const s = await strikeOf(scene, 'leap', {
      more: { artStrike: false, split: { striker: [], target: [] } },
    });
    await s.choreo.playStrike(s.strike);
    expect(scene.labels).toContain('combat_fx_lunge_forward');
    expect(scene.labels).not.toContain('combat_fx_art_move');
  });
});

describe('the foes an area art catches', () => {
  async function caught(settings) {
    const scene = stage(settings);
    const { fx, striker } = await strikeOf(scene, 'spin');
    const foe = await fighter('Archer', 'enemy_archer', 'enemy', 3, 3, null);
    return { scene, fx, striker, foe, home: rest(foe.graphic) };
  }

  it('reel past the end of the strike, without moving, then stand up', async () => {
    const { scene, fx, foe, striker, home } = await caught();
    fx.arts.areaHit(foe);
    const hurt = foe.graphic.frame.name;
    expect(hurt).not.toBe(home[4]);
    fx.finishStrike(striker, foe); // the strike the area came with ends in the same instant
    expect(foe.graphic.frame.name).toBe(hurt);
    expect(foe.graphic.isTinted).toBe(true);
    expect(rest(foe.graphic).slice(0, 2)).toEqual(home.slice(0, 2));
    runTimers(scene);
    expect(rest(foe.graphic)).toEqual(home);
  });

  it.each(['reset', 'releaseUnit'])('are let go by %s', async (how) => {
    const { fx, foe, home } = await caught();
    fx.arts.areaHit(foe);
    fx[how](foe);
    expect(rest(foe.graphic)).toEqual(home);
    fx.finishStrike();
    expect(rest(foe.graphic)).toEqual(home);
  });

  it('keep their pose with Reduce motion, and are not drawn in fog', async () => {
    const still = await caught({ reduced: true });
    still.fx.arts.areaHit(still.foe);
    expect(rest(still.foe.graphic)).toEqual(still.home);
    const fog = await caught();
    fog.foe.graphic.visible = false;
    fog.fx.arts.areaHit(fog.foe);
    expect(fog.scene.created).toEqual([]);
  });

  it('show what they lost as a number, one above the other for a second blow', async () => {
    const { scene, foe, fx } = await caught();
    const texts = [];
    scene.add.text = vi.fn((x, y, text) => {
      const o = scene.add.image(x, y);
      Object.assign(o, { text, setText: () => o, setStroke: () => o, setShadow: () => o });
      texts.push([text, y]);
      return o;
    });
    const hit = vi.spyOn(fx.arts, 'areaHit');
    presentAreaBlow(scene, foe, 13);
    presentAreaBlow(scene, foe, 7);
    expect(texts.map(([t]) => t).join(' ')).toMatch(/13.*7/);
    expect(texts.at(-1)[1]).toBeLessThan(texts[0][1]);
    expect(hit).toHaveBeenCalledTimes(1);
  });
});

describe('an art aimed at the ground', () => {
  const STARFALL = artNamed('legend_starfall_volley');
  const LIONHEART = ARTS.find((a) => a.area?.leap || /Lionheart/.test(a.name));

  async function castOf(settings, art = STARFALL) {
    const scene = stage(settings);
    const s = await strikeOf(scene, 'volley');
    scene.grid.cols = scene.grid.rows = 12;
    const showCutIn = vi.fn(async () => {});
    const showStrikeProcChips = vi.fn();
    scene._procBanner = { showCutIn, showStrikeProcChips };
    scene._battleSession = 1;
    const go = () =>
      presentAreaCast(scene, {
        unit: s.striker,
        weapon: s.striker.weapon,
        art,
        center: { col: 5, row: 3 },
        session: scene._battleSession,
      });
    return { ...s, scene, go, showCutIn, showStrikeProcChips };
  }

  it('is named, shows its user and rains on the blast before the blows', async () => {
    const c = await castOf();
    const home = rest(c.striker.graphic);
    await c.go();
    expect(c.showStrikeProcChips.mock.calls[0][0].striker[0].name).toBe(STARFALL.name);
    expect(c.showCutIn).toHaveBeenCalledTimes(1);
    expect(c.scene.labels).toEqual(['combat_fx_art_move', 'combat_fx_travel']);
    runTimers(c.scene);
    expect(drawn(c.scene).filter((k) => k === 'fx_art_rain').length).toBeGreaterThan(5);
    expect(rest(c.striker.graphic)).toEqual(home);
  });

  it('waits for nothing at Instant or with Reduce motion', async () => {
    for (const settings of [{ speed: 'instant' }, { reduced: true }]) {
      const c = await castOf(settings);
      const home = rest(c.striker.graphic);
      await c.go();
      expect(c.scene.labels).toEqual([]);
      expect(rest(c.striker.graphic)).toEqual(home);
    }
  });

  it('goes straight to the blows where falling arrows are not drawn (effects set low)', async () => {
    const c = await castOf({ quality: 'low' });
    await c.go();
    expect(c.scene.labels).not.toContain('combat_fx_travel');
  });

  it('is dropped when the battle is replaced during the portrait', async () => {
    const c = await castOf();
    c.showCutIn.mockImplementation(async () => {
      c.scene._battleSession = 2;
    });
    await c.go();
    expect(drawn(c.scene)).toEqual([]);
  });

  it('a leap goes over the field and lands its user where the rules put it', async () => {
    expect(LIONHEART).toBeTruthy();
    const c = await castOf({}, LIONHEART);
    await c.go();
    expect(c.scene.labels).toEqual([]); // the leap itself is the performance
    const g = c.striker.graphic;
    const { y, depth } = g;
    const flight = leapPresentation(c.scene, c.striker, { col: 5, row: 2 });
    const heights = [];
    for (let i = 0; i <= 10; i++) {
      flight.onStep(i / 10);
      heights.push(g.y);
    }
    expect(Math.min(...heights)).toBeLessThan(y - 30);
    expect([g.x, g.y]).toEqual([5 * 32 + 16, 2 * 32 + 16]);
    presentLanding(c.scene, c.striker);
    expect(g.depth).toBe(depth);
    expect(drawn(c.scene)).toContain('fx_art_land');
    runTimers(c.scene);
    runTimers(c.scene);
    expect([g.x, g.y]).toEqual([5 * 32 + 16, 2 * 32 + 16]);
    expect(g.frame.name).toBe('idle0');

    const still = await castOf({ reduced: true }, LIONHEART);
    expect(leapPresentation(still.scene, still.striker, { col: 5, row: 2 }).onStep).toBeUndefined();
  });
});
