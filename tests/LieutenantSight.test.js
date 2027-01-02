// The Lieutenant's sight (engine/LieutenantSight.js, docs/specs/lieutenant-sight.md): red threads
// that root whoever stands on them, and the double turn he counts down to.
//
// Ways this goes wrong:
//   - the count is off by one (a turn's less warning than the HUD promises), starts late, or goes
//     on after he falls;
//   - the double turn is taken twice, never taken after a resume, or readies nobody;
//   - the threads close on a tile never shown, miss one who stands there, catch one who left, or
//     hold anyone through the turn they need to fall back from a double turn;
//   - a cure or a Warding Charm does nothing against them, or they cost HP;
//   - his sight leaks onto a map without him, or a malformed number in the data is played;
//   - Danger shows one move on the turn two are coming, or two on every other turn.
// Expected values are worked out by hand from the boards below.
import { describe, expect, it, vi } from 'vitest';
import { loadGameData } from './testData.js';
import {
  initialLieutenantSightState,
  sanitizeLieutenantSightState,
  sightPhaseStep,
  sightView,
  takeSecondGo,
  threadTiles,
} from '../src/engine/LieutenantSight.js';
import {
  lieutenantSightParam,
  lieutenantSightSummaryLines,
  sanitizeLieutenantSight,
  validateLieutenantSight,
} from '../src/engine/LieutenantSightConfig.js';
import {
  enemyThreatTiles,
  threatsOnTile,
  threatSummaryText,
} from '../src/engine/ThreatForecast.js';
import { getPerBattleMaxUses } from '../src/engine/Combat.js';
import { Grid } from '../src/engine/Grid.js';
import { doubleTurnHud } from '../src/ui/LieutenantSightController.js';

vi.mock('phaser', () => ({ default: { Scene: class {} } }));
const data = loadGameData();

const NIGHTFALL = { doubleTurn: { every: 4 }, threads: { every: 2 } };
const BLACK_SUN = { doubleTurn: { every: 3 }, threads: { every: 2 } };
const DUSK = { doubleTurn: null, threads: { every: 3 } };

const lieutenant = (over = {}) => ({
  name: 'The Lieutenant',
  isBoss: true,
  faction: 'enemy',
  col: 0,
  row: 4,
  currentHP: 40,
  stats: { HP: 40 },
  ...over,
});
const unit = (name, col, row, over = {}) => ({
  name,
  faction: 'player',
  col,
  row,
  currentHP: 30,
  stats: { HP: 30 },
  ...over,
});
const keys = (tiles) => tiles.map((t) => `${t.col},${t.row}`).sort();
const rooted = (u) => (u._conditions || []).some((c) => c.id === 'root');

/** Enemy phases 1..`turns` with the army standing still: what each did. */
function phases(sight, turns, { enemyUnits = [lieutenant()], army = [unit('Sera', 5, 5)] } = {}) {
  let state = initialLieutenantSightState({ lieutenantSight: sight });
  const log = [];
  for (let turn = 1; turn <= turns; turn++) {
    for (const u of army) u._conditions = [];
    const step = sightPhaseStep({ sight, state, enemyUnits, army, cols: 10, rows: 10, turn });
    state = step.state;
    const again = takeSecondGo({ sight, state, enemyUnits, turn });
    if (again) state = again;
    log.push({
      turn,
      closed: step.closed.length,
      caught: step.caught.map((u) => u.name),
      laid: step.laid.length,
      twice: Boolean(again),
    });
  }
  return log;
}

describe('the count to the double turn', () => {
  const count = (sight, turn, state = null, enemyUnits = [lieutenant()]) =>
    sightView({ sight, state, enemyUnits, turn }).turnsLeft;

  it('is shown from turn 1 and comes round every 4th turn on Nightfall, every 3rd on Black Sun', () => {
    expect([1, 2, 3, 4, 5, 8].map((t) => count(NIGHTFALL, t))).toEqual([3, 2, 1, 0, 3, 0]);
    expect([1, 2, 3, 4].map((t) => count(BLACK_SUN, t))).toEqual([2, 1, 0, 2]);
    expect(count(DUSK, 3)).toBe(null);
  });

  it('matches the phases that are really doubled', () => {
    const doubled = (sight, turns) =>
      phases(sight, turns)
        .filter((p) => p.twice)
        .map((p) => p.turn);
    expect(doubled(NIGHTFALL, 9)).toEqual([4, 8]);
    expect(doubled(BLACK_SUN, 9)).toEqual([3, 6, 9]);
    expect(doubled(DUSK, 9)).toEqual([]);
  });

  it('ends when he falls', () => {
    for (const enemyUnits of [[], [lieutenant({ currentHP: 0 })], [unit('Fighter', 1, 1)]]) {
      expect(count(NIGHTFALL, 4, null, enemyUnits)).toBe(null);
      expect(takeSecondGo({ sight: NIGHTFALL, state: null, enemyUnits, turn: 4 })).toBe(null);
    }
  });

  it('readies every foe once, and still reads as the double turn while they act again', () => {
    const foes = [
      lieutenant({ hasActed: true, hasMoved: true }),
      unit('Fighter', 2, 2, { hasActed: true, hasMoved: true }),
    ];
    const world = { sight: NIGHTFALL, enemyUnits: foes, turn: 4 };
    const state = takeSecondGo({ ...world, state: null });
    expect(foes.map((f) => [f.hasActed, f.hasMoved])).toEqual([
      [false, false],
      [false, false],
    ]);
    foes[0].hasActed = true;
    // Also after a save: the state it was saved with says the second go was taken.
    const saved = sanitizeLieutenantSightState(JSON.parse(JSON.stringify(state)));
    expect(takeSecondGo({ ...world, state: saved })).toBe(null);
    expect(foes[0].hasActed).toBe(true);
    expect(sightView({ ...world, state: saved })).toMatchObject({ turnsLeft: 0, goesTwice: true });
  });

  it('is worded for the HUD', () => {
    const at = (turn, enemyPhase = false) =>
      doubleTurnHud(sightView({ sight: NIGHTFALL, enemyUnits: [lieutenant()], turn }), {
        enemyPhase,
      });
    expect(at(1)).toMatchObject({ text: 'Double turn in 3', tone: 'far' });
    expect(at(3)).toMatchObject({ text: 'Double turn in 1', tone: 'near' });
    expect(at(3).title).toBe('In 1 turn, every foe acts twice');
    expect(at(4)).toMatchObject({ text: 'Double turn next', tone: 'now' });
    expect(at(4, true).text).toBe('Foes act twice');
    expect(doubleTurnHud({ turnsLeft: null })).toBe(null);
  });
});

describe('the red threads', () => {
  it('lie on a tile and its neighbours, where they would catch the most', () => {
    // Around (5,5): Sera, Kira beside her and Voss under her; Edric stands alone.
    const army = [unit('Edric', 1, 1), unit('Sera', 5, 5), unit('Kira', 6, 5), unit('Voss', 5, 6)];
    const at = (over) =>
      keys(threadTiles({ army, holder: lieutenant(), cols: 10, rows: 10, ...over }));
    expect(at()).toEqual(['4,5', '5,4', '5,5', '5,6', '6,5']);
    // A tile nobody can stand on is left out.
    expect(at({ standable: (c, r) => !(c === 4 && r === 5) })).toEqual([
      '5,4',
      '5,5',
      '5,6',
      '6,5',
    ]);
    expect(threadTiles({ army: [], holder: lieutenant(), cols: 10, rows: 10 })).toEqual([]);
  });

  it('show for a turn, then root whoever still stands there and nobody who left', () => {
    const sera = unit('Sera', 5, 5);
    const kira = unit('Kira', 6, 5);
    const world = {
      sight: DUSK,
      enemyUnits: [lieutenant()],
      army: [sera, kira],
      cols: 10,
      rows: 10,
    };
    const first = sightPhaseStep({ ...world, state: null, turn: 1 });
    expect(first.caught).toEqual([]);
    expect([rooted(sera), rooted(kira)]).toEqual([false, false]);
    const shown = sightView({ ...world, state: first.state, turn: 2 }).threads;
    expect(keys(shown)).toEqual(keys(first.laid));
    expect(keys(shown)).toContain('6,5');

    kira.col = 9;
    const second = sightPhaseStep({ ...world, state: first.state, turn: 2 });
    expect(keys(second.closed)).toEqual(keys(shown));
    expect(second.caught).toEqual([sera]);
    expect([rooted(sera), rooted(kira)]).toEqual([true, false]);
    expect(sera.currentHP).toBe(30); // a hold, never a wound
    expect(second.state.threads).toEqual([]);

    // A phase already played (a resume) does nothing again.
    sera._conditions = [];
    expect(sightPhaseStep({ ...world, state: second.state, turn: 2 })).toMatchObject({
      skipped: true,
      caught: [],
    });
    expect(rooted(sera)).toBe(false);
  });

  it('never hold anyone through a double turn or the turn before it', () => {
    for (const [sight, every] of [
      [NIGHTFALL, 4],
      [BLACK_SUN, 3],
    ]) {
      const closings = phases(sight, 24).filter((p) => p.closed > 0);
      expect(closings.length, `every ${every}`).toBeGreaterThan(3);
      for (const { turn, caught } of closings) {
        expect(caught).toEqual(['Sera']);
        // Closing in phase N holds through the army's turn N + 1.
        expect(turn % every, `closed in phase ${turn}`).not.toBe(0);
        expect((turn + 1) % every, `holds into turn ${turn + 1}`).not.toBe(0);
      }
    }
  });

  it('fade with him: nothing closes once he has fallen', () => {
    const sera = unit('Sera', 5, 5);
    const world = { sight: DUSK, army: [sera], cols: 10, rows: 10 };
    const { state } = sightPhaseStep({
      ...world,
      state: null,
      enemyUnits: [lieutenant()],
      turn: 1,
    });
    expect(state.threads).toHaveLength(5);
    expect(sightView({ sight: DUSK, state, enemyUnits: [], turn: 2 }).threads).toEqual([]);
    const after = sightPhaseStep({ ...world, state, enemyUnits: [], turn: 2 });
    expect(after.caught).toEqual([]);
    expect(after.state.threads).toEqual([]);
    expect(rooted(sera)).toBe(false);
  });

  it('are turned aside by a Warding Charm', () => {
    const charm = data.accessories.find((a) => a.name === 'Warding Charm');
    const sera = unit('Sera', 5, 5, { accessory: structuredClone(charm) });
    const world = { sight: DUSK, enemyUnits: [lieutenant()], army: [sera], cols: 10, rows: 10 };
    const { state } = sightPhaseStep({ ...world, state: null, turn: 1 });
    expect(sightPhaseStep({ ...world, state, turn: 2 }).caught).toEqual([]);
    expect(rooted(sera)).toBe(false);
  });

  it('draw no random number', () => {
    const roll = vi.spyOn(Math, 'random');
    phases(BLACK_SUN, 12);
    expect(roll).not.toHaveBeenCalled();
    roll.mockRestore();
  });
});

describe('his sight by rung', () => {
  const of = (id) => data.difficulty.modes[id].lieutenantSight;

  it('First Light has none, Dusk the threads, Nightfall and Black Sun both', () => {
    expect(sanitizeLieutenantSight(of('normal'))).toBe(null);
    expect(sanitizeLieutenantSight(of('dusk'))).toEqual({
      doubleTurn: null,
      threads: { every: 3 },
    });
    expect(sanitizeLieutenantSight(of('hard'))).toEqual(NIGHTFALL);
    expect(sanitizeLieutenantSight(of('lunatic'))).toEqual(BLACK_SUN);
    expect(lieutenantSightSummaryLines(of('normal'))).toEqual([]);
    expect(lieutenantSightSummaryLines(of('lunatic')).at(-1)).toContain('every 3 turns');
  });

  it('refuses a malformed table, and plays nothing of it', () => {
    for (const bad of [
      null,
      { doubleTurn: { every: 2 }, threads: null },
      { doubleTurn: { after: 4 }, threads: null },
      { doubleTurn: null, threads: { every: 0 } },
      { doubleTurn: null, threads: null, hum: true },
    ]) {
      expect(validateLieutenantSight(bad, 'x').length, JSON.stringify(bad)).toBeGreaterThan(0);
      expect(sanitizeLieutenantSight(bad)).toBe(null);
    }
    expect(validateLieutenantSight(NIGHTFALL, 'x')).toEqual([]);
  });
});

describe('at a marked stop, where the captain holds his sight', () => {
  const sight = { ...BLACK_SUN, by: 'captain' };
  const captain = (over = {}) => lieutenant({ name: 'Iron Captain', ...over });

  it('runs while the captain stands, and ends with the captain', () => {
    const log = phases(sight, 6, { enemyUnits: [captain(), unit('Fighter', 2, 2)] });
    expect(log.filter((t) => t.twice).map((t) => t.turn)).toEqual([3, 6]);
    expect(log.some((t) => t.caught.includes('Sera'))).toBe(true);
    const fallen = [captain({ currentHP: 0 }), unit('Fighter', 2, 2)];
    expect(phases(sight, 6, { enemyUnits: fallen }).some((t) => t.twice || t.laid)).toBe(false);
  });

  it('no other boss holds it in his own battle', () => {
    expect(phases(BLACK_SUN, 6, { enemyUnits: [captain()] }).some((t) => t.twice)).toBe(false);
  });

  it('is played only on the marked stop, and by a run that has the table', () => {
    const rung = (id) => data.difficulty.modes[id];
    const at = (id, act, params) => lieutenantSightParam(rung(id), act, params);
    const mark = { lieutenantMark: true };
    expect(at('hard', 'act2', mark)).toEqual({
      doubleTurn: null,
      threads: { every: 2 },
      by: 'captain',
    });
    expect(at('lunatic', 'act1', mark)).toEqual(sight);
    expect(at('lunatic', 'act1', { isElite: true })).toBe(null);
    expect(at('lunatic', 'finalBoss', {})).toEqual(BLACK_SUN);
    for (const id of ['normal', 'dusk']) expect(at(id, 'act2', mark)).toBe(null);
    const { lieutenantMarkSight: _, ...older } = rung('lunatic');
    expect(lieutenantSightParam(older, 'act1', mark)).toBe(null);
  });
});

describe('Danger before a double turn', () => {
  const stub = new Proxy({}, { get: (_, prop) => (prop === 'destroy' ? () => {} : () => stub) });
  const stage = {
    cameras: { main: { width: 640, height: 480 } },
    add: { rectangle: () => stub, image: () => stub, text: () => stub, container: () => stub },
    textures: { exists: () => false },
  };
  // One row of ten plain tiles: a foe at the left end with MOV 2 and a sword.
  const grid = new Grid(stage, 10, 1, data.terrain, [Array(10).fill(0)], false);
  const foe = {
    name: 'Fighter',
    faction: 'enemy',
    col: 0,
    row: 0,
    currentHP: 20,
    mov: 2,
    moveType: 'Infantry',
    stats: { HP: 20, MOV: 2, STR: 5, SPD: 5 },
    weapon: data.weapons.find((w) => w.name === 'Iron Sword'),
    skills: [],
  };
  const ctx = (over) => ({
    grid,
    enemyUnits: [foe],
    positions: () => new Map([['0,0', { faction: 'enemy' }]]),
    ...over,
  });
  const farthest = (c) =>
    Math.max(...[...enemyThreatTiles(c, foe).damage].map((k) => Number(k.split(',')[0])));

  it('reaches as far as both moves and a blow, and no farther than one on other turns', () => {
    expect(data.terrain[0].moveCost.Infantry).toBe('1');
    expect(farthest(ctx())).toBe(3); // 2 + 1
    expect(farthest(ctx({ foesGoTwice: true }))).toBe(5); // 2 + 2 + 1
    expect(threatsOnTile(ctx(), 5, 0).count).toBe(0);
    const twice = threatsOnTile(ctx({ foesGoTwice: true }), 5, 0);
    expect(twice.count).toBe(1);
    expect(threatSummaryText(twice)).toBe('1 foe can reach in two moves');
  });

  // A planted caster whose first go spends its last cast walks on the second. MOV 2, Fire 1-2.
  const caster = (held) => ({ ...foe, name: 'Mage', col: 3, weapon: held, inventory: [held] });
  const fire = data.weapons.find((w) => w.name === 'Fire');
  const row = (tiles) => [...tiles].map((key) => Number(key.split(',')[0])).sort((a, b) => a - b);

  it('follows a caster off its post once the staff that holds it is spent', () => {
    const lullaby = data.weapons.find((w) => w.name === 'Lullaby Staff'); // 3-5, one use in all
    const mage = { ...caster(fire), statusStaff: { ...lullaby, uses: 1 } };
    const reach = (over) => enemyThreatTiles(ctx({ enemyUnits: [mage], ...over }), mage);
    expect(row(reach().status)).toEqual([0, 6, 7, 8]);
    expect(Math.max(...row(reach().damage))).toBe(5); // Fire from its post: 3 + 2
    expect(Math.max(...row(reach({ foesGoTwice: true }).damage))).toBe(7); // 3 + 2 + 2
    const two = { ...mage, statusStaff: { ...lullaby, uses: 2 } };
    const held = enemyThreatTiles(ctx({ enemyUnits: [two], foesGoTwice: true }), two);
    expect(Math.max(...row(held.damage))).toBe(5); // a cast left: it stays
  });

  it('counts the staff a siege caster turns to once its last shot is spent', () => {
    const siege = structuredClone(data.weapons.find((w) => w.name === 'Breachbolt'));
    siege._usesSpent = getPerBattleMaxUses(siege, caster(siege)) - 1;
    const lullaby = data.weapons.find((w) => w.name === 'Lullaby Staff');
    const mage = { ...caster(siege), statusStaff: { ...lullaby, uses: 1 } };
    const status = (over) => row(enemyThreatTiles(ctx({ enemyUnits: [mage], ...over }), mage).status); // prettier-ignore
    expect(status()).toEqual([]);
    expect(status({ foesGoTwice: true })).toEqual([0, 6, 7, 8]);
  });

  it('a foe held in place still goes nowhere', () => {
    const held = { ...foe, _conditions: [{ id: 'root', turnsRemaining: 3, recoveryChance: 0 }] };
    const c = ctx({ foesGoTwice: true, enemyUnits: [held] });
    expect(threatsOnTile(c, 3, 0).count).toBe(0);
    expect(threatsOnTile(c, 1, 0).count).toBe(1);
  });

  it('names a tile the threads close on', () => {
    const c = ctx({ threadTiles: new Set(['8,0']) });
    expect(threatSummaryText(threatsOnTile(c, 8, 0))).toContain('Red threads here: rooted');
    expect(threatSummaryText(threatsOnTile(c, 7, 0))).not.toContain('Red threads');
  });
});
