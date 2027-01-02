// The critical hits drawn for a class or a lord (art/critMoves/, ui/critSheets.js,
// ui/CritMoves.js): who has one and with which weapon, that every moment of each can be
// painted from the sheets that ship, where it is played from, and that the unit is back and
// nothing is left over however the strike ends. Real sheets and sprites on a recording stage.
import { describe, it, expect, vi, beforeAll, beforeEach, afterEach } from 'vitest';
vi.mock('phaser', () => ({ default: { BlendModes: { ADD: 1, NORMAL: 0 } } }));
import sharp from 'sharp';
import CASTS from '../src/art/critMoves/casts.json';
import {
  BODIES,
  MOVES,
  CritStage,
  SHARED,
  STILL,
  sharedPoses,
  castOf,
  colourSheet,
  critFor,
  lengthOf,
  sharedFor,
} from '../src/art/critMoves/index.js';
import { getFootprint } from '../src/engine/EntitySystem.js';
import { planStrike } from '../src/art/combatFx/strikePlan.js';
import { CombatChoreography } from '../src/ui/CombatChoreography.js';
import { readyCrit, releaseCritSheets, warmCritSheets } from '../src/ui/critSheets.js';
import { loadUnitPoses, releaseUnitPoses } from '../src/ui/unitPoses.js';
import { rigFor } from '../src/art/spriteRig/index.js';
import { CRIT_SHOW, SHARED_SHOW } from '../src/utils/devCritShow.js';
import { makeScene, unit } from './helpers/combatStage.js';
import { PixelCanvas } from './helpers/pixelCanvas.js';
import { SPRITE_KEYS, restPicture, tracedTexture } from './helpers/tracedAtlas.js';
import { loadGameData } from './testData.js';

const NAMES = Object.keys(BODIES);
const moveOf = (name) => MOVES[BODIES[name].move ?? name];
const LORDS = ['edric', 'rowan', 'cael', 'voss', 'kira', 'sera', 'astrid'];
const lookOf = (name) => Object.keys(CASTS.looks).find((key) => CASTS.looks[key].body === name);
const isFar = (name) => ['Bow', 'Tome', 'Light'].includes(moveOf(name).weapon);

const files = new Map();
/** A body's sheet as it ships: colour numbers in the red channel. */
async function sheetFile(name) {
  if (!files.has(name)) {
    const path = new URL(`../assets/sprites/crits/${name}.webp`, import.meta.url).pathname;
    const { data, info } = await sharp(path)
      .ensureAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });
    const px = new Uint32Array(data.buffer.slice(data.byteOffset, data.byteOffset + data.length));
    files.set(name, { width: info.width, height: info.height, pixels: () => px });
  }
  return files.get(name);
}

/** A canvas that keeps what is drawn on it as a list, and refuses what no browser can draw. */
class Painting extends PixelCanvas {
  constructor(width, height, keep = false) {
    super(width, height);
    this.drawn = [];
    const ctx = super.getContext();
    const real = ctx.drawImage.bind(ctx);
    const note = (what, args) => {
      if (args.some((v) => typeof v === 'number' && !Number.isFinite(v)))
        throw new Error(`${what}(${args.filter((v) => typeof v === 'number').join(', ')})`);
      this.drawn.push([what, ...args]);
    };
    for (const what of ['fillRect', 'translate', 'scale', 'rotate'])
      ctx[what] = (...args) => note(what, args);
    ctx.save = ctx.restore = () => {};
    ctx.createRadialGradient = () => ({ addColorStop: () => {} });
    ctx.clearRect = () => (this.drawn.length = 0);
    ctx.drawImage = (source, ...at) => {
      note('drawImage', [source, ...at]);
      const [sx, sy, w, h] = at;
      if (sx < 0 || sy < 0 || sx + w > source.width || sy + h > source.height)
        throw new Error(`outside the sheet: ${at.slice(0, 4)}`);
      if (keep) real(source, ...at);
    };
  }

  /** The figures on it: [sheet, x, y, width, height there, x, y here]. */
  get figures() {
    return this.drawn.filter(([what]) => what === 'drawImage').map((d) => d.slice(1, 8));
  }
}
/** The middle of what is seen in part of a picture, its lowest row, and how tall it is. */
function bodyIn({ width, px }, sx, sy, w, h) {
  let [sum, n, low, high] = [0, 0, 0, h];
  for (let row = 0; row < h; row++)
    for (let col = 0; col < w; col++)
      if (px[(sy + row) * width + sx + col] >>> 24) {
        sum += col + 0.5;
        n++;
        low = row + 1;
        high = Math.min(high, row);
      }
  return { x: sum / n, y: low, tall: low - high };
}

const canvasOf = (width = 1, height = 1) => new Painting(width, height, true);

let rng;
let warned; // a drawing that threw is swallowed in play and must not be here
beforeEach(async () => {
  vi.stubGlobal('document', { createElement: () => canvasOf() });
  vi.stubGlobal(
    'Image',
    class {
      async decode() {
        const file = await sheetFile(/crits\/([\w-]+)\.webp$/.exec(this.src)[1]);
        Object.assign(this, file);
      }
    },
  );
  await loadUnitPoses();
  warned = vi.spyOn(console, 'warn');
  rng = vi.spyOn(Math, 'random');
});
afterEach(() => {
  expect(rng).not.toHaveBeenCalled(); // the battle's own dice
  expect(warned).not.toHaveBeenCalled();
  releaseUnitPoses();
  releaseCritSheets();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('who has a critical hit of their own', () => {
  it('gives every drawn body a move and a sprite, and every sprite one the game has', () => {
    // every move is some body's, by its name or by `move`
    const used = new Set(NAMES.map((name) => BODIES[name].move ?? name));
    expect([...used].sort()).toEqual(Object.keys(MOVES).sort());
    const bodies = new Set(Object.values(CASTS.looks).map((look) => look.body));
    expect([...bodies].sort()).toEqual([...NAMES].sort());
    for (const key of Object.keys(CASTS.looks)) expect(SPRITE_KEYS, key).toContain(key);
  });

  it('is made for a weapon the fighter can use', () => {
    const { classes, lords } = loadGameData();
    const title = (key) => key.replace(/^(npc|enemy)_/, '').split('-')[0];
    for (const [key, { body }] of Object.entries(CASTS.looks)) {
      if (key.startsWith('boss_') || key.startsWith('lord_')) continue;
      const cls = classes.find((c) => c.name.toLowerCase().replaceAll(' ', '_') === title(key));
      expect(cls, key).toBeTruthy();
      const { weapon, also } = moveOf(body);
      for (const type of also ? [weapon, also] : [weapon])
        expect(JSON.stringify(cls.weaponProficiencies), key).toContain(
          { Tome: 'Tomes', Light: 'Light' }[type] ?? `${type}s`,
        );
    }
    // a lord's is for the weapon that lord begins with
    for (const name of LORDS) {
      const lord = lords.find((l) => l.name.toLowerCase() === name);
      const { weapon } = moveOf(name);
      expect(JSON.stringify(lord), name).toContain(weapon);
    }
  });

  it('is there for every look of every class a recruit can have', () => {
    const { classes } = loadGameData();
    const id = (name) => name.toLowerCase().replaceAll(' ', '_');
    const without = ['cleric', 'bow_knight']; // never attacks; a bow in the saddle, not drawn
    const of = (key) => key.split('-')[0];
    const known = new Set(classes.map((c) => id(c.name)));
    const looks = SPRITE_KEYS.filter((key) => key.includes('-') && known.has(of(key)));
    expect(looks.length).toBeGreaterThan(150);
    expect(looks.filter((key) => !castOf(key) && !without.includes(of(key)))).toEqual([]);
  });

  it('is played only with that weapon, and only as far as it reaches', () => {
    expect(critFor('lord_edric', { weaponType: 'Sword' })?.name).toBe('edric');
    expect(critFor('lord_edric', { weaponType: 'Lance' })).toBeNull();
    expect(critFor('lord_edric', { weaponType: 'Sword', distance: 2 })).toBeNull();
    expect(critFor('lord_edric__ashen_crown', { weaponType: 'Sword' })?.name).toBe('edric');
    expect(critFor('archer-archer_a', { weaponType: 'Bow', distance: 3 })?.name).toBe('bow');
    // a Longbow with every bonus there is, and Breachbolt
    expect(critFor('archer-archer_a', { weaponType: 'Bow', distance: 5 })?.name).toBe('bow');
    expect(critFor('mage-mage_a', { weaponType: 'Tome', distance: 10 })?.name).toBe('mage');
    expect(critFor('archer-archer_a', { weaponType: 'Bow', distance: 2, steep: 'up' })).toBeNull();
    // a Sage reads both kinds of book
    for (const weaponType of ['Tome', 'Light'])
      expect(critFor('sage-mage_b', { weaponType, distance: 2 })?.move).toBe(MOVES.sage);
    expect(critFor('sage-mage_b', { weaponType: 'Staff', distance: 1 })).toBeNull();
    expect(critFor('bishop-cleric_b', { weaponType: 'Tome', distance: 2 })).toBeNull();
    for (const key of ['lord_nobody', 'constructor', '', null, undefined])
      expect(critFor(key, { weaponType: 'Sword' })).toBeNull();
  });

  it("paints a spell in the spell's own colours", () => {
    const tone = (familyId) =>
      critFor('mage-mage_a', { weaponType: 'Tome', familyId, distance: 2 }).tone;
    expect(new Set(['fire', 'thunder', 'wind', 'ice', 'dark'].map((f) => tone(f)[1])).size).toBe(5);
    expect(tone('something new')).toEqual(tone('fire'));
  });
});

describe.each(NAMES)('the drawings of %s', (name) => {
  it('fill the sheet, and every colour number in it has a colour in each look', async () => {
    const { cell, across, count, feet, frames } = BODIES[name];
    const sheet = await sheetFile(name);
    expect(sheet.width).toBe(cell[0] * across);
    expect(sheet.height).toBe(cell[1] * Math.ceil(count / across));
    if (frames) expect(frames.length).toBe(count);
    expect(feet[0]).toBeLessThan(cell[0]);
    expect(feet[1]).toBeLessThanOrEqual(cell[1] + 1); // the line under the last row
    const numbers = sheet.pixels().reduce((most, c) => Math.max(most, c & 255), 0);
    for (const [key, look] of Object.entries(CASTS.looks))
      if (look.body === name) expect(look.colours.length, key).toBeGreaterThanOrEqual(numbers * 6);
  });
});

describe.each(NAMES)('the move of %s', (name) => {
  const { move, body, colours } = castOf(lookOf(name));
  let sheet;
  let rest;
  beforeAll(async () => {
    const file = await sheetFile(name);
    sheet = canvasOf(file.width, file.height);
    sheet.pixels().set(file.pixels());
    rest = await restPicture(lookOf(name));
    colourSheet(new Uint8ClampedArray(sheet.pixels().buffer), colours);
  });
  const stageAt = (foe, more = {}) =>
    new CritStage({ move, body, sheet, foe, tone: null, makeCanvas: canvasOf, ...more });
  /** How far the fighter as drawn now is from its own sprite in its place, in sprite pixels. */
  const offPlace = (front, stage) => {
    const i = front.drawn.findLastIndex(([what, from]) => what === 'drawImage' && from === sheet);
    const [, , sx, sy, w, h, x, y] = front.drawn[i];
    const body = bodyIn({ width: sheet.width, px: sheet.pixels() }, sx, sy, w, h);
    const turn = front.drawn[i - 2]; // translate, scale, translate: mirrored about a line
    const mirrored = turn?.[0] === 'scale' && turn[1] === -1;
    const own = bodyIn({ width: rest.w, px: rest.px }, 0, 0, rest.w, rest.h);
    const at = mirrored ? 2 * front.drawn[i - 3][1] - (x + body.x) : x + body.x;
    // a sprite's own feet are in the middle of its cell, 24 px under its centre (56 in a 2x2 body's)
    const foot = rest.h === 192 ? 56 : 24;
    return [
      at - stage.canvas.x - (own.x - rest.w / 2),
      y + body.y - stage.canvas.y - (own.y - rest.h / 2 - foot),
    ];
  };
  const foes = isFar(name)
    ? [
        { x: 64, y: 0 },
        { x: 192, y: 0 },
        { x: 64, y: -64 },
        ...(move.anywhere ? [{ x: 0, y: 128 }] : []),
      ]
    : name === 'guardian' // beside either of its rows, above it and below it
      ? [
          { x: 96, y: 0 },
          { x: 96, y: -64 },
          { x: 32, y: -128 },
          { x: 32, y: 64 },
        ]
      : [{ x: 64, y: 0 }];

  it('can be painted at every moment, in place and from another tile', () => {
    const tone = ['#111111', '#222222', '#333333', '#444444'];
    for (const foe of foes)
      for (const away of isFar(name) ? [false] : [false, true]) {
        const stage = stageAt(foe, { away, tone });
        const [front, back] = [0, 1].map(
          () => new Painting(stage.canvas.width, stage.canvas.height),
        );
        let seen = 0;
        for (let ms = 0; ms < stage.length + 60; ms += 24) {
          stage.paint(front.getContext(), back.getContext(), ms);
          if (front.figures.length) seen++;
        }
        expect(seen).toBeGreaterThan(8);
        // it is over: gone from a tile that is not its own, or standing where it began
        if (away) expect(front.figures).toEqual([]);
        else {
          const [across, down] = offPlace(front, stage);
          expect(Math.abs(across)).toBeLessThan(6);
          expect(Math.abs(down)).toBeLessThan(3);
        }
      }
  });

  it('starts where the unit stands and takes between half a second and two', () => {
    const stage = stageAt(foes[0], { tone: ['#111', '#222', '#333', '#444'] });
    const [front, back] = [0, 1].map(() => new Painting(stage.canvas.width, stage.canvas.height));
    stage.paint(front.getContext(), back.getContext(), 0);
    const [across, down] = offPlace(front, stage);
    expect(Math.abs(across)).toBeLessThan(12);
    expect(Math.abs(down)).toBeLessThan(3);
    expect(move.hit).toBeGreaterThanOrEqual(350);
    expect(lengthOf(move)).toBeGreaterThan(move.hit + 300);
    expect(lengthOf(move)).toBeLessThan(2000);
  });
});

describe('a fighter in a critical hit', () => {
  // the clips of Rowan and Astrid end before they stand still
  const STANDING = NAMES.filter((name) => !['rowan', 'astrid'].includes(name));
  it.each(STANDING)('is as tall at the end as the sprite on the map: %s', async (name) => {
    const { cell, across, count, home = [10, 11], frames } = BODIES[name];
    const pose = frames ? count - 1 : home[1];
    const at = [(pose % across) * cell[0], Math.floor(pose / across) * cell[1]];
    const { width, pixels } = await sheetFile(name);
    const inked = Uint32Array.from(pixels(), (c) => (c & 255 ? c : 0)); // 0 is no colour's number
    const { tall } = bodyIn({ width, px: inked }, ...at, ...cell);
    const own = await restPicture(lookOf(name));
    const off = tall - bodyIn({ width: own.w, px: own.px }, 0, 0, own.w, own.h).tall;
    expect(Math.abs(off)).toBeLessThanOrEqual(4);
  });
});

describe('the sheet of a fighter', () => {
  it('is coloured bit by bit, and until then the crit is the ordinary one', async () => {
    const u = await fighter('Edric', 'lord_edric', 'player', 2, 2, { type: 'Sword' });
    const blow = { weaponType: 'Sword', familyId: null, distance: 1 };
    expect(readyCrit(u, blow)).toBeNull();
    await readied(u);
    const crit = readyCrit(u, blow);
    expect(crit.name).toBe('edric');
    // the first pixel drawn in his sheet has the colour behind its number
    const file = (await sheetFile('edric')).pixels();
    const at = file.findIndex((c) => (c & 255) > 0);
    const hex = CASTS.looks.lord_edric.colours.slice(((file[at] & 255) - 1) * 6).slice(0, 6);
    const c = crit.sheet.pixels()[at];
    const rgb = [c & 255, (c >> 8) & 255, (c >> 16) & 255];
    expect(rgb.map((v) => v.toString(16).padStart(2, '0')).join('')).toBe(hex);
    expect(c >>> 24).toBe(255);
    const empty = file.findIndex((v) => (v & 255) === 0);
    expect(crit.sheet.pixels()[empty] >>> 24).toBe(0);
    releaseCritSheets();
    expect(readyCrit(u, blow)).toBeNull();
    expect(crit.sheet.width).toBe(0);
  });

  it('is not looked for again when it cannot be had', async () => {
    const tries = [];
    vi.stubGlobal(
      'Image',
      class {
        async decode() {
          tries.push(this.src);
          throw new Error('offline');
        }
      },
    );
    const u = await fighter('Edric', 'lord_edric', 'player', 2, 2, { type: 'Sword' });
    await readied(u);
    expect(tries.length).toBe(1);
    expect(readyCrit(u, { weaponType: 'Sword', distance: 1 })).toBeNull();
  });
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

/** The idle ticker's rounds, until everyone's sheet is done. */
async function readied(...units) {
  for (let i = 0; i < 60; i++) {
    warmCritSheets(units);
    await new Promise((done) => setTimeout(done, 0));
  }
}

/** A battle whose clock runs, whose canvases are kept, and a strike in it. */
async function battle({
  settings = {},
  name = 'edric',
  key = lookOf(name),
  weapon = { name: 'X', type: moveOf(name).weapon },
  to = isFar(name) ? [4, 2] : [3, 2],
  others = [],
  event = {},
  warm = true,
  columns = 6,
} = {}) {
  const scene = makeScene(settings);
  const textures = new Map();
  scene.textures = {
    exists: (key) => key === 'fx_atlas' || textures.has(key),
    createCanvas: vi.fn((key, w, h) => {
      const painting = new Painting(w, h);
      const texture = {
        key,
        painting,
        getContext: () => painting.getContext(),
        refresh: vi.fn(),
        setFilter: vi.fn(),
        source: [],
      };
      textures.set(key, texture);
      return texture;
    }),
    remove: (key) => textures.delete(key),
  };
  const onFrame = new Set();
  scene.events.on.mockImplementation((id, fn) => id === 'postupdate' && onFrame.add(fn));
  scene.events.off.mockImplementation((id, fn) => id === 'postupdate' && onFrame.delete(fn));
  const look = { each: () => {} };
  const timers = [];
  scene.time.delayedCall.mockImplementation((ms, cb) => {
    const timer = { at: scene.time.now + ms, cb, remove: () => (timer.removed = true) };
    timers.push(timer);
    return timer;
  });
  scene._awaitSceneDelay.mockImplementation(async (ms, { label } = {}) => {
    scene.labels.push(label);
    const from = scene.time.now;
    for (let t = 16; t < ms + 16; t += 16) {
      scene.time.now = from + Math.min(t, ms);
      for (const timer of timers)
        if (!timer.removed && timer.at <= scene.time.now) ((timer.removed = true), timer.cb());
      for (const fn of [...onFrame]) fn();
      look.each(label);
    }
  });
  Object.assign(scene.grid, {
    pixelToGrid: (x, y) => {
      const [col, row] = [Math.floor(x / 32), Math.floor(y / 32)];
      return col >= 0 && row >= 0 && col < columns && row < 6 ? { col, row } : null;
    },
    getMoveCost: () => 1,
    isVisible: () => true,
  });
  const [col, row] = to;
  const who = name[0].toUpperCase() + name.slice(1);
  const striker = await fighter(who, key, 'player', 2, 2, weapon);
  const target = await fighter('Fighter', 'enemy_fighter', 'enemy', col, row, null);
  scene.playerUnits = [striker];
  scene.enemyUnits = [target, ...others.map(([c, r]) => unit('Other', 'enemy', c, r))];
  scene.npcUnits = [];
  await readied(...(warm ? [striker] : []));
  const choreo = new CombatChoreography(scene);
  const calls = [];
  const strike = {
    event: { damage: 5, isCrit: true, miss: false, ...event },
    striker,
    target,
    split: { striker: [], target: [] },
    windUp: false,
    strikeIndex: 0,
    onStrikeSound: () => calls.push(['sound', scene.time.now]),
    onContact: () => calls.push(['contact', scene.time.now]),
    onMiss: () => calls.push(['miss', scene.time.now]),
  };
  return { scene, choreo, fx: choreo.fx, striker, target, strike, calls, look, textures, onFrame };
}
const rest = (g) => [g.x, g.y, g.depth, g.flipX, g.frame.name, g.isTinted];
const runTimers = (scene) => {
  for (const { value: t } of scene.time.delayedCall.mock.results) if (!t.removed) t.cb();
};
const leftOver = (b) => [...b.textures.keys()].filter((key) => key.startsWith('crit-move'));
const own = (b) => b.scene.labels.includes('combat_fx_crit_move');

describe('a critical strike with a move of its own', () => {
  it.each(NAMES)('%s: plays it, is heard once, lands it and is home again', async (name) => {
    const b = await battle({ name });
    const g = b.striker.graphic;
    const home = [rest(g), rest(b.target.graphic)];
    const shown = new Set();
    b.look.each = (label) => label === 'combat_fx_crit_move' && shown.add(g.frame.name);
    await b.choreo.playStrike(b.strike);
    expect(own(b)).toBe(true);
    expect(b.scene.labels).not.toContain('combat_fx_lunge_forward');
    expect(b.scene.labels).not.toContain('combat_fx_travel');
    expect([...shown]).toEqual(['pose-none']); // the sprite itself is never seen beside it
    expect(b.calls.find(([what]) => what === 'contact')[1]).toBe(moveOf(name).hit);
    expect(leftOver(b)).toEqual([]);
    expect(b.onFrame.size).toBe(0);
    b.fx.finishStrike(b.striker, b.target);
    runTimers(b.scene);
    expect(b.calls.filter(([what]) => what === 'sound').length).toBe(1);
    expect([rest(g), rest(b.target.graphic)]).toEqual(home);
  });

  it('cut short, before the blow or after it, leaves nothing behind', async () => {
    for (const frame of [5, 50]) {
      const b = await battle();
      const home = rest(b.striker.graphic);
      let n = 0;
      b.look.each = (label) => label === 'combat_fx_crit_move' && ++n === frame && b.fx.reset();
      await b.choreo.playStrike(b.strike);
      expect(n).toBeGreaterThanOrEqual(frame);
      expect(leftOver(b)).toEqual([]);
      expect(b.onFrame.size).toBe(0);
      expect(rest(b.striker.graphic)).toEqual(home);
    }
  });

  it('hurries with the strike: a blow that lands early is drawn landing', async () => {
    const b = await battle();
    // a press that skips the wait
    b.scene._awaitSceneDelay.mockImplementation(async (_ms, { label } = {}) => {
      b.scene.labels.push(label);
    });
    await b.choreo.playStrike(b.strike);
    expect(own(b)).toBe(true);
    expect(leftOver(b)).toEqual([]);
  });

  it.each([
    ['a plain hit', { event: { isCrit: false } }],
    ['a miss', { event: { miss: true } }],
    ['Fast', { settings: { speed: 'fast' } }],
    ['Instant', { settings: { speed: 'instant' } }],
    ['Reduce motion', { settings: { reduced: true } }],
    ['low effects', { settings: { quality: 'low' } }],
  ])('is not played for %s', async (_, how) => {
    const b = await battle(how);
    await b.choreo.playStrike(b.strike);
    expect(own(b)).toBe(false);
    const made = b.scene.textures.createCanvas.mock.calls.map(([key]) => key);
    expect(made.filter((key) => key.startsWith('crit-move'))).toEqual([]);
  });

  it('is not played with a weapon art, for the second blow, or out of the fog', async () => {
    for (const more of [{ artStrike: true }, { followUp: true }]) {
      const b = await battle();
      await b.choreo.playStrike({ ...b.strike, ...more });
      expect(own(b)).toBe(false);
    }
    const b = await battle();
    b.striker.graphic.visible = false;
    await b.choreo.playStrike(b.strike);
    expect(own(b)).toBe(false);
  });
});

describe('a critical strike that cannot be drawn', () => {
  beforeEach(() => {
    warned.mockImplementation(() => {});
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });
  const broken = () => {
    throw new Error('no canvas left');
  };
  /** Each breaks one thing, as a phone short of memory would. */
  const faults = {
    'the second canvas': (b) => {
      const make = b.scene.textures.createCanvas.getMockImplementation();
      let n = 0;
      b.scene.textures.createCanvas.mockImplementation((...args) =>
        ++n === 2 ? broken() : make(...args),
      );
    },
    'the picture on it': (b) => b.scene.add.image.mockImplementationOnce(broken),
    'the first frame': () => vi.spyOn(CritStage.prototype, 'paint').mockImplementation(broken),
    'a later frame': () => {
      const real = CritStage.prototype.paint;
      let n = 0;
      vi.spyOn(CritStage.prototype, 'paint').mockImplementation(function (...args) {
        return ++n > 20 ? broken() : real.apply(this, args);
      });
    },
    'a frame after the blow': (b) => {
      const real = CritStage.prototype.paint;
      vi.spyOn(CritStage.prototype, 'paint').mockImplementation(function (...args) {
        return b.calls.length > 1 ? broken() : real.apply(this, args);
      });
    },
    'the upload of a frame': (b) => {
      const make = b.scene.textures.createCanvas.getMockImplementation();
      b.scene.textures.createCanvas.mockImplementation((...args) =>
        Object.assign(make(...args), args[0].startsWith('crit-move') && { refresh: broken }),
      );
    },
  };

  it.each(Object.entries(faults))(
    '%s: the blow lands all the same, and nothing is left over',
    async (_, fault) => {
      const b = await battle();
      const g = b.striker.graphic;
      const home = [rest(g), rest(b.target.graphic)];
      fault(b);
      // an error out of a frame callback would stop the game's loop: here it would reject this
      await b.choreo.playStrike(b.strike);
      expect(b.calls.map(([what]) => what)).toEqual(['sound', 'contact']);
      expect(leftOver(b)).toEqual([]);
      expect(b.onFrame.size).toBe(0);
      b.fx.finishStrike(b.striker, b.target);
      runTimers(b.scene);
      expect([rest(g), rest(b.target.graphic)]).toEqual(home);
      // the next is the ordinary one, and does not try again
      b.scene.labels.length = 0;
      await b.choreo.playStrike(b.strike);
      expect(own(b)).toBe(false);
      expect(b.scene.labels).toContain('combat_fx_lunge_forward');
      expect(warned).toHaveBeenCalled();
      warned.mockClear();
    },
  );

  it('a unit whose poses cannot be made crits as ever', async () => {
    const createElement = () => {
      const canvas = canvasOf();
      canvas.getContext().putImageData = broken;
      return canvas;
    };
    for (const type of ['Sword', 'Axe']) {
      const u = await fighter('Edric', 'lord_edric', 'player', 2, 2, { type });
      await readied(); // the moves are loaded
      vi.stubGlobal('document', { createElement });
      await readied(u);
      expect(readyCrit(u, { weaponType: type, distance: 1 }, { finish: true })).toBeNull();
      expect(warned).toHaveBeenCalledTimes(1); // once, and not tried again
      warned.mockClear();
      releaseCritSheets();
    }
  });
});

describe('a critical strike before its sheet is made', () => {
  const javelin = { name: 'Javelin', type: 'Lance', range: '1-2' };
  const thrown = { key: 'soldier-soldier_a', weapon: javelin, to: [4, 2], warm: false };

  it('a Javelin thrown at once is the thrown move', async () => {
    const b = await battle(thrown);
    expect(readyCrit(b.striker, { weaponType: 'Lance', distance: 2 })).toBeNull();
    await b.choreo.playStrike(b.strike);
    expect(own(b)).toBe(true);
  });

  it.each([
    ['one cut from the map sprite', thrown],
    ['one with a picture to load', { name: 'edric', warm: false }],
  ])('has it by the end of the cut-in: %s', async (_, how) => {
    const b = await battle(how);
    b.choreo.prepare(b.strike);
    await vi.waitFor(() => {
      const distance = b.target.col - b.striker.col;
      expect(readyCrit(b.striker, { weaponType: b.striker.weapon.type, distance })).not.toBeNull();
    });
  });

  it('makes nothing for a strike that plays no such move', async () => {
    const b = await battle(thrown);
    for (const more of [{ followUp: true }, { artStrike: true }, { event: { isCrit: false } }])
      b.choreo.prepare({ ...b.strike, ...more });
    await new Promise((done) => setTimeout(done, 60));
    expect(readyCrit(b.striker, { weaponType: 'Lance', distance: 2 })).toBeNull();
  });
});

describe('what the sheets take', () => {
  const LIMIT = 12 * 1024 * 1024;
  const WEAPONS = ['Sword', 'Lance', 'Axe', 'Bow'].map((type) => ({ type, range: '1' }));
  const army = (n, inventory) =>
    Promise.all(
      SPRITE_KEYS.filter((key) => /-\w+_a$/.test(key) && rigFor(key)?.size === 128)
        .slice(0, n)
        .map(async (key, i) => {
          const u = await fighter(key, key, 'player', i % 6, 1, WEAPONS[i % 3]);
          return Object.assign(u, { inventory });
        }),
    );
  const sheetsOf = (units) => {
    const out = new Set();
    for (const u of units)
      for (const { type } of WEAPONS) {
        const crit = readyCrit(u, { weaponType: type, distance: type === 'Bow' ? 2 : 1 });
        if (crit) out.add(crit.sheet);
      }
    return [...out].reduce((sum, { width, height }) => sum + width * height * 4, 0);
  };
  const warm = async (units, rounds) => {
    for (let i = 0; i < rounds; i++) {
      warmCritSheets(units);
      if (i % 5 === 0) await new Promise((done) => setTimeout(done, 0));
    }
  };

  it('stays within bounds however many weapons are carried, those in hand first', async () => {
    const units = await army(12, WEAPONS);
    await readied();
    await warm(units, 1500);
    for (const u of units)
      expect(readyCrit(u, { weaponType: u.weapon.type, distance: 1 }), u.name).not.toBeNull();
    const made = sheetsOf(units);
    expect(made).toBeGreaterThan(LIMIT / 2);
    expect(made).toBeLessThan(LIMIT + 4 * 1024 * 1024);
    // one more made for a blow pushes others out, and is there
    for (const u of units)
      for (const { type } of WEAPONS) {
        const blow = { weaponType: type, distance: type === 'Bow' ? 2 : 1 };
        const crit = readyCrit(u, blow, { finish: true });
        if (crit) expect(crit.sheet.width).toBeGreaterThan(0);
        expect(sheetsOf(units)).toBeLessThanOrEqual(LIMIT);
      }
  }, 30_000);
});

describe('a critical strike anyone can play', () => {
  const cases = SHARED_SHOW.map(([who, key, name, type, far]) => [who, key, { name, type }, far]);

  it.each(cases)('%s: plays it, lands it and is home again', async (_, key, weapon, far) => {
    const range = far > 1 ? '1-2' : '1';
    const b = await battle({ key, weapon: { ...weapon, range }, to: [2 + far, 2] });
    const home = [rest(b.striker.graphic), rest(b.target.graphic)];
    await b.choreo.playStrike(b.strike);
    expect(own(b)).toBe(true);
    const { move } = sharedFor(rigFor(key), { weaponType: weapon.type, distance: far });
    expect(b.calls.find(([what]) => what === 'contact')[1]).toBe(move.hit);
    expect(leftOver(b)).toEqual([]);
    b.fx.finishStrike(b.striker, b.target);
    runTimers(b.scene);
    expect([rest(b.striker.graphic), rest(b.target.graphic)]).toEqual(home);
  });

  it('is the one for the weapon and the distance', () => {
    const name = (key, weaponType, distance = 1) =>
      sharedFor(rigFor(key), { weaponType, distance })?.name ?? null;
    expect(name('hunter-mercenary_a', 'Bow', 2)).toBe('bow');
    expect(name('hunter-mercenary_a', 'Sword')).toBe('sword');
    expect(name('hero-mercenary_a', 'Axe')).toBe('axe');
    expect(name('enemy_soldier', 'Lance')).toBe('lance');
    for (const weapon of ['Sword', 'Lance', 'Axe'])
      expect(name('paladin-soldier_a', weapon), weapon).toBe('ride');
    expect(name('soldier-soldier_a', 'Lance', 2)).toBe('hurl');
    expect(name('fighter-fighter_a', 'Axe', 2)).toBe('whirl');
    expect(name('lord_edric', 'Sword', 2)).toBe('gale');
    for (const weapon of ['Tome', 'Light'])
      expect(name('dark_knight-cavalier_a', weapon, 2), weapon).toBe('spell');
    expect(name('archer-archer_a', 'Bow', 5)).toBe('bow');
    for (const weapon of ['Staff', 'Breath', undefined])
      expect(name('dragon', weapon), weapon).toBeNull();
  });

  it('is not played by a body that is not cut like the others', async () => {
    const b = await battle({ key: 'enemy_iron_guardian', weapon: { name: 'X', type: 'Sword' } });
    await b.choreo.playStrike(b.strike);
    expect(own(b)).toBe(false);
  });

  it('a thrown weapon finds its foe anywhere', async () => {
    for (const [key, type] of [
      ['soldier-soldier_a', 'Lance'],
      ['fighter-fighter_a', 'Axe'],
      ['lord_edric', 'Sword'],
    ])
      for (const to of [
        [2, 4],
        [3, 1],
        [0, 2],
      ]) {
        const b = await battle({ key, weapon: { name: 'X', type, range: '1-2' }, to });
        await b.choreo.playStrike(b.strike);
        expect(own(b), `${key} ${to}`).toBe(true);
      }
  });

  it('is ready with every weapon an ally carries, and an enemy has in hand', async () => {
    const sword = { name: 'A', type: 'Sword', range: '1' };
    const bow = { name: 'B', type: 'Bow', range: '2' };
    const blow = { weaponType: 'Bow', familyId: null, distance: 2 };
    for (const [faction, ready] of [
      ['player', true],
      ['enemy', false],
    ]) {
      const u = await fighter('Hunter', 'hunter-mercenary_a', faction, 2, 2, sword);
      u.inventory = [sword, bow, { name: 'Vulnerary', type: 'Consumable' }];
      await readied(u);
      expect(Boolean(readyCrit(u, blow)), faction).toBe(ready);
      releaseCritSheets();
    }
  });

  describe.each(Object.keys(SHARED))('%s', (name) => {
    const move = SHARED[name];
    const far = move.anywhere || name === 'bow';
    const poses = sharedPoses(name.startsWith('bow') ? 'bow' : 'sword');
    it('can be painted at every moment, and ends where it began', () => {
      const size = 128;
      const sheet = canvasOf(size * poses.length, size);
      poses.forEach((_, i) => sheet.getContext().fillRect(i * size + 54, 30, 20, 58));
      const body = {
        cell: [size, size],
        across: poses.length,
        count: poses.length,
        frames: poses,
        feet: [64, 88],
        home: ['follow', 'rest'],
      };
      const spots = far
        ? [
            { x: 128, y: 0 },
            { x: 64, y: 64 },
            { x: 0, y: -128 },
            { x: 192, y: 0 },
          ]
        : [{ x: 64, y: 0 }];
      for (const foe of spots)
        for (const tone of [null, ['#111111', '#222222', '#333333', '#444444']]) {
          if (name === 'spell' && !tone) continue; // a spell always has its colours
          const stage = new CritStage({ move, body, sheet, foe, tone, makeCanvas: canvasOf });
          const [front, back] = [0, 1].map(
            () => new Painting(stage.canvas.width, stage.canvas.height),
          );
          for (let ms = 0; ms < stage.length + 60; ms += 24)
            stage.paint(front.getContext(), back.getContext(), ms);
          // standing, its feet on its own tile
          const [, sx, , w, , x, y] = front.figures.at(-1);
          expect([poses[sx / w], x + 64, y + 88]).toEqual(['rest', stage.canvas.x, stage.canvas.y]);
        }
      expect(lengthOf(move)).toBeGreaterThan(move.hit + 300);
      expect(lengthOf(move)).toBeLessThan(2000);
    });

    it('asks only for poses that are cut', () => {
      for (const [, pose] of move.poses(move.hit)) expect(poses).toContain(pose);
    });
  });
});

describe('with someone past the foe and someone behind', () => {
  const FOE = { x: 64, y: 0 };
  /** Where a move's figures on the ground stand, from its own tile, and for how long it plays. */
  async function steps({ move, body, sheet, rest }, shut) {
    const stage = new CritStage({ move, body, sheet, foe: FOE, shut, makeCanvas: canvasOf });
    const [front, back] = [0, 1].map(() => new Painting(stage.canvas.width, stage.canvas.height));
    const at = [];
    for (let ms = 0; ms < stage.length; ms += 12) {
      stage.paint(front.getContext(), back.getContext(), ms);
      for (const [what, , , , w, h, x, y] of front.drawn) {
        if (what !== 'drawImage' || w !== body.cell[0] || h !== body.cell[1]) continue;
        const feet = y + body.feet[1] - stage.canvas.y;
        if (feet > -12) at.push(x + body.feet[0] - stage.canvas.x);
      }
    }
    return { far: Math.max(...at), back: Math.min(...at), length: stage.length, rest };
  }
  const made = async (name) => {
    const { move, body } = castOf(lookOf(name));
    const file = await sheetFile(name);
    const sheet = canvasOf(file.width, file.height);
    sheet.pixels().set(file.pixels());
    return { move, body, sheet };
  };
  const THROUGH = NAMES.filter(
    // who flies is over their heads, and the Iron Captain sends shades
    (name) => !isFar(name) && !/pegasus|wyvern|falcon|astrid|captain/.test(name),
  );

  it('the Iron Captain himself never leaves his post', async () => {
    const { move, body, sheet } = await made('captain');
    for (const foe of [FOE, { x: 0, y: 64 }, { x: 0, y: -64 }]) {
      const stage = new CritStage({ move, body, sheet, foe, makeCanvas: canvasOf });
      const [front, back] = [0, 1].map(() => new Painting(stage.canvas.width, stage.canvas.height));
      for (let ms = 0; ms < stage.length; ms += 24) {
        stage.paint(front.getContext(), back.getContext(), ms);
        // the shades are drawn from canvases of their own
        const himself = front.figures.filter(([from]) => from === sheet);
        expect(himself.map((f) => f.slice(5))).toEqual([
          [stage.canvas.x - body.feet[0], stage.canvas.y - body.feet[1]],
        ]);
      }
    }
  });

  it.each(THROUGH)('%s stands in neither of their tiles', async (name) => {
    const fighter = await made(name);
    const [open, shut] = [
      await steps(fighter, {}),
      await steps(fighter, { past: true, behind: true }),
    ];
    // the next tile's middle is 128 from its own: no nearer to it than a third of a tile to spare
    expect(shut.far, 'past').toBeLessThan(64 + 32);
    expect(shut.back, 'behind').toBeGreaterThan(-32);
    expect(shut.length).toBe(open.length);
  });

  it('leaves the others, and room that is there, as they were', async () => {
    const sword = await made('edric');
    expect((await steps(sword, {})).far).toBeGreaterThan(64 + 32); // onto the tile past it
    const rowan = await made('rowan');
    expect((await steps(rowan, {})).back).toBeLessThan(-64);
  });
});

describe('where it is played from', () => {
  const placed = async (how) => {
    const b = await battle(how);
    await b.choreo.playStrike(b.strike);
    const image = b.scene.created.find((o) => o.kind === 'image');
    return own(b) ? { flip: image.setFlipX.mock.calls[0][0], x: image.x } : null;
  };

  it('strikes to the side it is on, mirrored to the left', async () => {
    const [right, left] = [await placed({ to: [3, 2] }), await placed({ to: [1, 2] })];
    expect([right.flip, left.flip]).toEqual([false, true]);
  });

  it('comes at a foe above or below from the free tile beside it', async () => {
    // Edric stands at (2, 2) and the foe at (2, 1): from (1, 1), facing right, 32 px over
    const beside = await placed({ to: [2, 1] });
    const level = await placed({ to: [3, 2] });
    expect(beside.flip).toBe(false);
    expect(beside.x).toBe(level.x - 32);
    // that one taken: from (3, 1), facing left
    expect((await placed({ to: [2, 1], others: [[1, 1]] })).flip).toBe(true);
    // both taken: the ordinary crit
    expect(
      await placed({
        to: [2, 1],
        others: [
          [1, 1],
          [3, 1],
        ],
      }),
    ).toBeNull();
  });

  it('never comes out of a tile that is walled or fogged', async () => {
    for (const rule of [{ getMoveCost: () => Infinity }, { isVisible: () => false }]) {
      const b = await battle({ to: [2, 3] });
      Object.assign(b.scene.grid, rule);
      await b.choreo.playStrike(b.strike);
      expect(own(b)).toBe(false);
    }
  });

  it('counts every tile of a large body, hidden ones not', async () => {
    // one of 2 by 2 whose corner alone is beside the foe, its picture's middle on no tile
    const large = async (visible) => {
      const b = await battle({ to: [2, 1], others: [[0, 0]] });
      const big = b.scene.enemyUnits[1];
      big.footprint = { width: 2, height: 2 };
      Object.assign(big.graphic, { x: 32, y: 32, visible });
      expect(getFootprint(big)).toContainEqual({ col: 1, row: 1 });
      await b.choreo.playStrike(b.strike);
      return b.scene.created.find((o) => o.kind === 'image').setFlipX.mock.calls[0][0];
    };
    expect(await large(true)).toBe(true); // from the other side
    expect(await large(false)).toBe(false); // as if nobody were there: nothing is given away
  });

  it('asks whether the fighter itself could stand there', async () => {
    const b = await battle({ name: 'falcon_knight-wyvern_e', to: [2, 3] });
    b.striker.moveType = 'Flying';
    b.scene.grid.getMoveCost = (col, row, type) => (type === 'Flying' ? 1 : Infinity);
    await b.choreo.playStrike(b.strike);
    expect(own(b)).toBe(true);
  });

  it('is the ordinary one against a body of several tiles', async () => {
    const b = await battle();
    b.target.footprint = { width: 2, height: 2 };
    await b.choreo.playStrike(b.strike);
    expect(own(b)).toBe(false);
  });

  it('a sword swung at the tile beside it is no thrown one, however far its corner', async () => {
    const weapon = { name: 'Steel Sword', type: 'Sword', range: '1' };
    const b = await battle({ weapon, to: [0, 2] }); // fills (0..1, 2..3); Edric is at (2, 2)
    b.target.footprint = { width: 2, height: 2 };
    Object.assign(b.target.graphic, { x: 32, y: 96 });
    expect(b.choreo.describe(b.strike).critMove).toBeFalsy();
  });

  it('the Emperor strikes from where he stands, whoever is beside his foe', async () => {
    const both = [
      [1, 1],
      [3, 1],
      [1, 3],
      [3, 3],
    ];
    const level = await placed({ name: 'emperor', to: [3, 2], others: both });
    for (const to of [
      [2, 1],
      [2, 3],
    ]) {
      const at = await placed({ name: 'emperor', to, others: both });
      expect(at, `${to}`).toEqual(level); // in the same place as for a foe beside him
    }
  });

  const shut = async (how) => {
    const b = await battle(how);
    let seen;
    const paint = vi.spyOn(CritStage.prototype, 'paint').mockImplementation(function () {
      seen = this.shut;
    });
    await b.choreo.playStrike(b.strike);
    paint.mockRestore();
    return seen;
  };

  it('the Dark Rider comes down beside a foe below where there is room', async () => {
    const rider = (...others) => ({ name: 'rider', to: [2, 3], others });
    expect((await placed(rider())).flip).toBe(false); // on the left of it, facing right
    expect((await placed(rider([1, 3]))).flip).toBe(true); // that is taken: on the right
    expect(await shut(rider([1, 3]))).toEqual({});
    expect(await shut(rider([1, 3], [3, 3]))).toEqual({ near: true });
    const at = async (near) => {
      const { move, body } = castOf('boss_dark_rider');
      const file = await sheetFile('rider');
      const sheet = canvasOf(file.width, file.height);
      const stage = new CritStage({ move, body, sheet, foe: { x: 0, y: 64 }, shut: { near }, makeCanvas: canvasOf }); // prettier-ignore
      const front = new Painting(stage.canvas.width, stage.canvas.height);
      stage.paint(front.getContext(), canvasOf().getContext(), move.hit + move.freeze + 60);
      return front.figures.at(-1)[5] + body.feet[0] - stage.canvas.x;
    };
    expect(await at(false)).toBeLessThan(-32);
    expect(await at(true)).toBeGreaterThan(-32); // on the foe's own tile
  });

  it('knows whether there is room past the foe, and behind', async () => {
    expect(await shut({ to: [3, 2] })).toEqual({ past: false, behind: false });
    expect(await shut({ to: [3, 2], others: [[4, 2]] })).toEqual({ past: true, behind: false });
    expect(await shut({ to: [3, 2], others: [[1, 2]] })).toEqual({ past: false, behind: true });
    expect(await shut({ to: [1, 2], others: [[0, 2]] })).toEqual({ past: true, behind: false });
    // nor is there any at the board's edge, which is like a wall
    expect(await shut({ to: [3, 2], columns: 4 })).toEqual({ past: true, behind: false });
    // from beside a foe above: (1, 1) to (3, 1), with (0, 1) behind
    expect(await shut({ to: [2, 1], others: [[3, 1]] })).toEqual({ past: true, behind: false });
  });

  it('a spell finds its foe anywhere, and so does an arrow', async () => {
    for (const name of ['mage', 'kira', 'sera'])
      expect(await placed({ name, to: [2, 4] }), name).not.toBeNull();
    // to one side as it is drawn for the archer; straight up or down the one anybody plays
    for (const name of ['bow', 'voss'])
      for (const to of [
        [2, 4],
        [2, 0],
        [3, 3],
      ])
        expect(await placed({ name, to }), `${name} ${to}`).not.toBeNull();
  });
});

describe('what it costs in time', () => {
  it('is the length of the move, and nothing for a strike that has none', () => {
    const settings = { speed: 'normal', reduced: false, quality: 'high' };
    const strike = { crit: true, distance: 1 };
    const plain = planStrike(strike, settings);
    expect(planStrike({ ...strike, critMove: null }, settings)).toEqual(plain);
    const plan = planStrike({ ...strike, critMove: { ms: 600, length: 1500 } }, settings);
    expect(plan.totalMs).toBe(1500);
    for (const other of [{ speed: 'fast' }, { speed: 'instant' }, { reduced: true }]) {
      const all = { ...settings, ...other };
      expect(planStrike({ ...strike, critMove: { ms: 600, length: 1500 } }, all)).toEqual(
        planStrike(strike, all),
      );
    }
  });
});

describe('the critical hit of the Iron Guardian, which fills 2x2 tiles', () => {
  /** It stands on (2, 2) to (3, 3), its sprite (192 px, at half size) over the middle of them. */
  const stand = (b) => {
    Object.assign(b.striker, { col: 2, row: 2, footprint: { width: 2, height: 2 } });
    Object.assign(b.striker.graphic, { x: 96, y: 96, scaleX: 0.5, scaleY: 0.5 });
  };
  const ALL_ROUND = [
    [4, 2],
    [4, 3],
    [1, 2],
    [1, 3],
    [2, 1],
    [3, 1],
    [2, 4],
    [3, 4],
  ];

  it.each(ALL_ROUND)('goes through the ground to a foe at (%i, %i)', async (col, row) => {
    const b = await battle({ name: 'guardian', to: [col, row] });
    stand(b);
    let stage = null;
    let image = null;
    b.look.each = () => {
      const now = b.fx.crits._now;
      if (now) ({ stage, image } = { stage: now.stage, image: now.layers[0].image });
    };
    await b.choreo.playStrike(b.strike);
    expect(own(b)).toBe(true);
    // on the map its feet are 28 px under its middle; a foe's are 12 px under its own
    const across = (x) => (b.striker.graphic.flipX ? stage.width - x : x) * 0.5 + image.x;
    expect(across(stage.x)).toBe(96);
    expect(image.y + stage.y * 0.5).toBe(96 + 28);
    expect(across(stage.x + stage.foe.x)).toBe(col * 32 + 16);
    expect(image.y + (stage.y + stage.foe.y) * 0.5).toBe(row * 32 + 16 + 12);
    expect(rest(b.striker.graphic).slice(0, 2)).toEqual([96, 96]);
  });

  it('breaks the ground open under its foe, and not before the maul is down', () => {
    const { move, body, colours } = castOf('enemy_iron_guardian');
    expect(move.anywhere).toBe(true);
    const sheet = canvasOf(body.cell[0] * body.across, body.cell[1] * 2);
    const foe = { x: 32, y: -128 };
    const stage = new CritStage({ move, body, sheet, colours, foe, makeCanvas: canvasOf });
    const [front, back] = [0, 1].map(() => new Painting(stage.canvas.width, stage.canvas.height));
    /** What is painted on the ground within a tile of the foe's feet. */
    const under = (q) => {
      stage.paint(front.getContext(), back.getContext(), q);
      return back.drawn.filter(
        ([what, x, y]) =>
          what === 'fillRect' &&
          Math.abs(x - stage.x - foe.x) < 32 &&
          Math.abs(y - stage.y - foe.y) < 12,
      ).length;
    };
    expect(under(700)).toBe(0);
    expect(under(move.hit - 1)).toBeGreaterThan(50);
    expect(under(stage.length - 1)).toBeLessThan(under(move.hit - 1));
  });
});

describe('the critical hit of the Entity, which has no poses', () => {
  const strike = (type, more = {}) =>
    battle({ key: 'boss_the_entity', weapon: { name: 'X', type }, to: [5, 2], ...more });

  it.each(['Sword', 'Tome'])('with a %s happens where its foe stands', async (type) => {
    for (const to of [
      [5, 2],
      [2, 5],
      [3, 1],
    ]) {
      const b = await strike(type, { to });
      b.striker.isEntity = true;
      const g = b.striker.graphic;
      const before = [g.x, g.y, g.flipX, g.frame.name];
      const seen = new Set();
      let painted = 0;
      b.look.each = (label) => {
        if (label !== 'combat_fx_crit_move') return;
        seen.add(JSON.stringify([g.x, g.y, g.flipX, g.frame.name]));
        for (const { painting } of b.textures.values()) painted += painting?.drawn.length ?? 0;
      };
      await b.choreo.playStrike(b.strike);
      expect(own(b)).toBe(true);
      // it does not stir, and it is there to be seen all the while
      expect([...seen]).toEqual([JSON.stringify(before)]);
      expect(painted).toBeGreaterThan(5000);
      const [front, back] = b.scene.created.filter((o) => o.kind === 'image');
      expect([front.x, front.y]).toEqual([back.x, back.y]);
      // its middle is the foe's: it paints as far to the left as to the right
      expect(front.x + STILL.boss_the_entity.reach[0] / 2).toBe(b.target.graphic.x);
      b.fx.finishStrike(b.striker, b.target);
      runTimers(b.scene);
      expect(leftOver(b)).toEqual([]);
      expect([g.x, g.y, g.flipX, g.frame.name]).toEqual(before);
    }
  });

  it('is an eye that opens under the foe, and lids that close over it', () => {
    const stage = new CritStage({
      move: STILL.boss_the_entity,
      foe: { x: 0, y: 0 },
      makeCanvas: canvasOf,
    });
    const [front, back] = [0, 1].map(() => new Painting(stage.canvas.width, stage.canvas.height));
    const { hit } = STILL.boss_the_entity;
    /** What stands in front of the foe's body, and what lies behind it, at `ms`. */
    const at = (ms) => {
      stage.paint(front.getContext(), back.getContext(), ms);
      const body = ([what, x, y]) =>
        what === 'fillRect' && Math.abs(x - stage.x) < 12 && y < stage.y - 20 && y > stage.y - 50;
      return [front.drawn.filter(body).length, back.drawn.length];
    };
    expect(at(0)[1]).toBe(0);
    const [near, far] = at(hit - 200); // it looks at its foe, whom nothing hides
    expect(near).toBeLessThan(6);
    expect(far).toBeGreaterThan(500);
    expect(at(hit)[0]).toBeGreaterThan(300); // shut
    stage.paint(front.getContext(), back.getContext(), stage.length - 1);
    expect(back.drawn.length).toBe(0);
  });

  it('is not what the Entity suffers', async () => {
    const b = await battle();
    b.target.isEntity = true;
    await b.choreo.playStrike(b.strike);
    expect(own(b)).toBe(false);
  });
});

it('the review page shows each of them once', () => {
  const nameOf = (sprite) => castOf(sprite)?.name ?? (STILL[sprite] && 'still');
  expect(CRIT_SHOW.map(([, sprite]) => nameOf(sprite)).sort()).toEqual([...NAMES, 'still'].sort());
  const weapons = new Map(loadGameData().weapons.map((w) => [w.name, w.type]));
  for (const [who, sprite, weapon, type] of CRIT_SHOW)
    expect(weapons.get(weapon), who).toBe(type ?? castOf(sprite).move.weapon);
  for (const [who, sprite, weapon, type, distance] of SHARED_SHOW) {
    expect(weapons.get(weapon), who).toBe(type);
    expect(critFor(sprite, { weaponType: type, distance }), who).toBeNull();
  }
  const shown = SHARED_SHOW.map(
    ([, key, , weaponType, distance]) => sharedFor(rigFor(key), { weaponType, distance }).name,
  );
  expect(new Set(shown)).toEqual(
    new Set(Object.keys(SHARED).filter((name) => !/Up|Down/.test(name))),
  );
});
