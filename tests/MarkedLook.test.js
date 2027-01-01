import { afterEach, describe, expect, it, vi } from 'vitest';
import { LIGHT_PRESETS, MIN_CONTRAST, resolveAtmosphere } from '../src/art/atmosphereConfig.js';
import {
  MARKED_MOODS,
  markedMoodFor,
  mixLooks,
  moodLook,
  planStrands,
  shadowFigure,
} from '../src/art/markedLook.js';
import { skyWashCorners, skyWashFor } from '../src/art/skyWash.js';
import { MarkedLookController } from '../src/ui/MarkedLookController.js';

// How a fight at a stop the Lieutenant marked looks (docs/specs/lieutenant-marks.md).

const ownLook = (ctx) => {
  const a = resolveAtmosphere(ctx);
  return { grade: a.grade, light: a.lightOptions, sky: skyWashCorners(skyWashFor(a.lighting)) };
};
const HOURS = [
  ['a plain day', { act: 'act1', biome: 'grassland', timeOverride: 'day' }],
  ['a night', { act: 'act2', biome: 'grassland', timeOverride: 'night' }],
  ['a dusk', { act: 'act3', biome: 'grassland', timeOverride: 'dusk' }],
  ['a hall', { act: 'act2', biome: 'castle' }],
  ['the snow', { act: 'act4', biome: 'tundra' }],
  ['the last Eclipse phase', { act: 'act4', biome: 'volcano', eclipsePhase: 4 }],
];

describe('the mood', () => {
  it('drains the map while his sight is held, reddens it before a double turn, then ends', () => {
    expect(markedMoodFor({ held: true })).toBe('drained');
    expect(markedMoodFor({ held: true, goesTwice: true })).toBe('red');
    expect(markedMoodFor({ held: false, goesTwice: true })).toBeNull();
  });

  it.each(HOURS)('over %s: no colour given back, no contrast lost, no light lifted', (_, ctx) => {
    const own = ownLook(ctx);
    for (const mood of MARKED_MOODS) {
      const look = moodLook(own, mood);
      expect(look.grade.sat).toBeLessThanOrEqual(own.grade.sat);
      expect(look.grade.contrast).toBe(own.grade.contrast);
      expect(look.grade.contrast).toBeGreaterThanOrEqual(MIN_CONTRAST);
      expect(look.light.darkness).toBeGreaterThanOrEqual(own.light?.darkness ?? 0);
      // Never darker than the darkest night.
      expect(look.light.darkness).toBeLessThanOrEqual(0.7);
    }
  });

  it('keeps a hall its sconces, and throws his shadow only in the red', () => {
    const own = ownLook({ act: 'act2', biome: 'castle' });
    const drained = moodLook(own, 'drained');
    expect(drained.light.wallTorches).toBe(LIGHT_PRESETS.hall.wallTorches);
    expect(drained.light.emitters).toBe(LIGHT_PRESETS.hall.emitters);
    expect(drained.shadow).toBe(0);
    expect(moodLook(own, 'red').shadow).toBe(1);
  });

  it.each(HOURS)('leaves %s as it was once the captain falls', (_, ctx) => {
    const own = ownLook(ctx);
    expect(moodLook(own, null)).toEqual({ ...own, shadow: 0 });
  });
});

describe('the change from one look to another', () => {
  const own = ownLook({ act: 'act1', biome: 'grassland', timeOverride: 'day' });
  const red = moodLook(own, 'red');
  const day = moodLook(own, null);

  it('starts and ends exactly on each', () => {
    expect(mixLooks(red, day, 0)).toBe(red);
    expect(mixLooks(red, day, 1)).toBe(day);
  });

  it('passes through the middle, from a light to plain daylight that has none', () => {
    const half = mixLooks(red, day, 0.5);
    expect(half.light.darkness).toBeCloseTo(red.light.darkness / 2);
    expect(half.shadow).toBe(0.5);
    expect(half.grade.sat).toBeCloseTo((red.grade.sat + own.grade.sat) / 2);
    expect(half.grade.shadow).toMatch(/^#[0-9a-f]{6}$/);
    // Halfway from the red of the upper right corner to daylight.
    expect(half.sky[1][0]).toBeCloseTo((red.sky[1][0] + 1) / 2);
  });
});

// . open, F forest, W wall, P pillar, T fort
const NAMES = { '.': 'Plain', F: 'Forest', W: 'Wall', P: 'Pillar', T: 'Fort' };
const mapOf = (rows) => ({
  cols: rows[0].length,
  rows: rows.length,
  nameAt: (c, r) => NAMES[rows[r]?.[c]],
});
const HALL = mapOf([
  'WWWWWWWWWWWW',
  '...P....P...',
  '.T........P.',
  '....P..F....',
  '..F......T..',
  '......P.....',
  '.P...F...P..',
  '............',
]);

describe('the threads in the scenery', () => {
  const party = [
    { col: 0, row: 6 },
    { col: 1, row: 5 },
  ];
  const plan = planStrands(HALL, { seed: 7, party });

  it('are the same for the same battle, and another battle has others', () => {
    expect(planStrands(HALL, { seed: 7, party })).toEqual(plan);
    expect(planStrands(HALL, { seed: 8, party })).not.toEqual(plan);
  });

  it('hang from walls, pillars and trees, never from a tile with a use, clear of the party', () => {
    expect(plan.strands.length).toBeGreaterThan(3);
    const ends = plan.strands.flatMap((s) => [s.from, s.to]).filter((e) => e.name);
    for (const end of ends) {
      expect(['Wall', 'Pillar', 'Forest']).toContain(end.name);
      expect(HALL.nameAt(end.col, end.row)).toBe(end.name);
      for (const p of party)
        expect(Math.hypot(end.col - p.col, end.row - p.row)).toBeGreaterThan(2.2);
    }
    // Every post a thread is tied to has it wound round, and no other has.
    const key = (e) => `${e.col},${e.row}`;
    expect(new Set(plan.wound.map(key))).toEqual(new Set(ends.map(key)));
  });

  it('never cross the field, whatever the seed', () => {
    for (let seed = 0; seed < 60; seed += 1)
      for (const { from, to } of planStrands(HALL, { seed }).strands)
        expect(Math.hypot(from.x - to.x, from.y - to.y)).toBeLessThanOrEqual(4.7);
  });

  it('an open field has none', () => {
    expect(planStrands(mapOf(['....', '....']), { seed: 1 })).toEqual({ strands: [], wound: [] });
  });
});

describe('his shadow', () => {
  it.each([
    ['a wide board', 512, 320],
    ['an upright phone', 320, 512],
    ['the smallest board', 384, 256],
  ])('stands inside %s from head to blade', (_, w, h) => {
    const { polygons, head } = shadowFigure(w, h);
    const points = polygons.flat();
    expect(Math.min(...points.map(([x]) => x))).toBeGreaterThanOrEqual(0);
    expect(Math.max(...points.map(([x]) => x))).toBeLessThanOrEqual(w);
    expect(head.y - head.ry).toBeGreaterThanOrEqual(0);
    // His feet are at the edge he stands beyond.
    expect(Math.max(...points.map(([, y]) => y))).toBeGreaterThanOrEqual(h);
  });
});

describe('MarkedLookController', () => {
  afterEach(() => vi.restoreAllMocks());

  function battle({ still = false, mode = 'full', fog = false } = {}) {
    const graphics = [];
    const textures = new Map();
    const listeners = new Set();
    const captain = { name: 'Watch Captain', isBoss: true, currentHP: 20 };
    const terrain = new Map();
    const scene = {
      battleParams: { lieutenantMark: true, battleSeed: 7 },
      battleConfig: { playerSpawns: [{ col: 0, row: 6 }] },
      enemyUnits: [captain, { name: 'Soldier', currentHP: 9 }],
      turnsTwice: false,
      _sightCtrl: { view: () => ({ goesTwice: scene.turnsTwice }) },
      registry: { get: () => ({ getReduceMotion: () => still }) },
      grid: {
        cols: HALL.cols,
        rows: HALL.rows,
        offsetX: 0,
        offsetY: 0,
        terrainRevision: 0,
        fogEnabled: fog,
        getTerrainAt: (c, r) => ({ name: terrain.get(`${c},${r}`) ?? HALL.nameAt(c, r) }),
      },
      events: { on: (_, fn) => listeners.add(fn), off: (_, fn) => listeners.delete(fn) },
      add: {
        graphics: () => {
          Math.random(); // Phaser draws its ids from it
          const g = { lines: 0, destroyed: false };
          for (const name of ['lineStyle', 'beginPath', 'moveTo', 'lineTo']) g[name] = () => g;
          g.strokePath = () => (g.lines += 1);
          g.clear = () => (g.lines = 0);
          g.setAlpha = (a) => (g.alpha = a);
          g.setDepth = (d) => (g.depth = d);
          g.destroy = () => (g.destroyed = true);
          graphics.push(g);
          return g;
        },
      },
      textures: {
        exists: (k) => textures.has(k),
        remove: (k) => textures.delete(k),
        createCanvas: (k) => {
          const ctx = new Proxy({}, { get: () => () => ({ addColorStop() {} }), set: () => true });
          const tex = { getContext: () => ctx, refresh() {}, setFilter() {} };
          textures.set(k, tex);
          return tex;
        },
      },
    };
    const atmosphere = { state: { mode }, setMood: vi.fn(), stepMood: vi.fn() };
    const look = new MarkedLookController(scene, atmosphere).create();
    const frame = (ms = 16) => [...listeners].forEach((fn) => fn(0, ms));
    const moods = () => atmosphere.setMood.mock.calls.map(([mood, o]) => [mood, o.instant]);
    return { scene, captain, atmosphere, look, frame, moods, graphics, textures, terrain };
  }

  it('opens drained at once, with the threads up, and lays nothing more while nothing changes', () => {
    const b = battle();
    for (let i = 0; i < 5; i += 1) b.frame();
    expect(b.moods()).toEqual([['drained', true]]);
    expect(b.graphics).toHaveLength(1);
    expect(b.graphics[0].lines).toBeGreaterThan(0);
  });

  it('turns red before the double turn, step by step, and back after it', () => {
    const b = battle();
    b.scene.turnsTwice = true;
    b.frame();
    expect(b.moods().at(-1)).toEqual(['red', false]);
    const { castKey } = b.atmosphere.setMood.mock.calls.at(-1)[1];
    expect(b.textures.has(castKey)).toBe(true);
    for (let i = 0; i < 60; i += 1) b.frame();
    const steps = b.atmosphere.stepMood.mock.calls.map(([t]) => t);
    expect(steps).toEqual([0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1]);
    b.scene.turnsTwice = false;
    b.frame();
    expect(b.moods().at(-1)).toEqual(['drained', false]);
  });

  it('a long frame still ends the change whole', () => {
    const b = battle();
    b.scene.turnsTwice = true;
    b.frame();
    b.frame(5000);
    expect(b.atmosphere.stepMood.mock.calls).toEqual([[1]]);
  });

  it('lets go when the captain falls: the light returns and the threads drop', () => {
    const b = battle();
    b.captain.currentHP = 0;
    b.frame();
    expect(b.moods().at(-1)).toEqual([null, false]);
    b.frame(450);
    expect(b.graphics[0].destroyed).toBe(false);
    expect(b.graphics[0].alpha).toBeLessThan(0.6);
    b.frame(600);
    expect(b.graphics[0].destroyed).toBe(true);
    b.frame();
    expect(b.graphics).toHaveLength(1);
  });

  it('lets go when he was the last foe standing', () => {
    const b = battle();
    b.scene.enemyUnits = [];
    b.frame();
    expect(b.moods().at(-1)).toEqual([null, false]);
  });

  it('a rewind to before he fell brings it all back at once', () => {
    const b = battle();
    b.scene.enemyUnits.shift();
    b.frame();
    b.frame(2000);
    b.scene.enemyUnits = [{ ...b.captain }];
    b.frame();
    expect(b.moods().at(-1)).toEqual(['drained', true]);
    expect(b.graphics.at(-1).destroyed).toBe(false);
    expect(b.graphics.at(-1).alpha).toBe(1);
  });

  it('a rewind in the middle of the fall hangs the same threads again', () => {
    const b = battle();
    b.captain.currentHP = 0;
    b.frame();
    b.frame(400);
    b.captain.currentHP = 20;
    b.frame();
    expect(b.graphics).toHaveLength(1);
    expect(b.graphics[0].alpha).toBe(1);
  });

  it('a battle resumed after he fell never shows it', () => {
    const b = battle();
    b.look.destroy();
    b.captain.currentHP = 0;
    const again = new MarkedLookController(b.scene, b.atmosphere).create();
    expect(b.moods().at(-1)).toEqual([null, true]);
    expect(b.graphics).toHaveLength(1);
    again.destroy();
  });

  it('with Reduce motion every change is at once, and nothing falls', () => {
    const b = battle({ still: true });
    b.scene.turnsTwice = true;
    b.frame();
    b.captain.currentHP = 0;
    b.frame();
    expect(b.moods()).toEqual([
      ['drained', true],
      ['red', true],
      [null, true],
    ]);
    expect(b.graphics[0].destroyed).toBe(true);
  });

  it('hangs nothing with Atmosphere off, and puts it up when it is turned on', () => {
    const b = battle({ mode: 'off' });
    b.frame();
    expect(b.graphics).toHaveLength(0);
    b.atmosphere.state.mode = 'reduced';
    b.frame();
    expect(b.graphics).toHaveLength(1);
    b.atmosphere.state.mode = 'off';
    b.frame();
    expect(b.graphics[0].destroyed).toBe(true);
  });

  it('a wall broken through lets its threads go', () => {
    const b = battle();
    const before = b.graphics[0].lines;
    for (let c = 0; c < HALL.cols; c += 1) b.terrain.set(`${c},0`, 'Plain');
    b.scene.grid.terrainRevision = 1;
    b.frame();
    expect(b.graphics[0].lines).toBeLessThan(before);
    expect(b.graphics[0].lines).toBeGreaterThan(0);
  });

  it('hangs under the fog on a map that has it', () => {
    expect(battle().graphics[0].depth).toBeGreaterThan(3.5);
    expect(battle({ fog: true }).graphics[0].depth).toBeLessThan(3);
  });

  it('never draws from the battle dice', () => {
    const dice = vi.spyOn(Math, 'random');
    const b = battle();
    b.scene.turnsTwice = true;
    b.frame();
    b.frame(2000);
    b.captain.currentHP = 0;
    b.frame();
    b.frame(2000);
    b.look.destroy();
    expect(dice).not.toHaveBeenCalled();
  });

  it('a failed drawing takes the look away and leaves the battle alone', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const b = battle();
    b.scene.turnsTwice = true;
    b.scene.textures.createCanvas = () => {
      throw new Error('no canvas');
    };
    expect(() => b.frame()).not.toThrow();
    expect(b.moods().at(-1)).toEqual([null, true]);
    expect(b.graphics[0].destroyed).toBe(true);
    b.frame();
    expect(b.moods()).toHaveLength(2);
  });

  it('destroy removes the threads and the shadow', () => {
    const b = battle();
    b.scene.turnsTwice = true;
    b.frame();
    b.look.destroy();
    expect(b.textures.size).toBe(0);
    expect(b.graphics[0].destroyed).toBe(true);
    b.frame();
    expect(b.moods()).toHaveLength(2);
  });
});
