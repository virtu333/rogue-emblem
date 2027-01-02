// The rules of a Black Sun run's last thread (engine/LastThread.js) and of its last battle
// (engine/LastBattle.js, engine/TakenNames.js). docs/specs/last-thread.md.

import { LastThreadBattle } from '../src/ui/lastThread/LastThreadBattle.js';
import { beforeEach, describe, expect, it } from 'vitest';
import { loadGameData } from './testData.js';
import { RunManager } from '../src/engine/RunManager.js';
import { buildLastThreadRoute } from '../src/utils/devLastThread.js';
import {
  canTieLastThread,
  forgetUndoneOf,
  grantKeepsake,
  holdsEveryKeepsake,
  keepsakesOf,
  lastBattleParams,
  lastThreadOn,
  lordsOnTheLoom,
  payForRewind,
  peopleTakenBack,
  recordUndone,
  recordWholeWin,
  rewindPayerName,
  sanitizeLastThread,
  takeBackRewinds,
  talkAtGate,
  tieLastThread,
  undoneDeaths,
  wholeWinReward,
  winsThatDidNotLast,
  wonWhole,
  writableLastThreadRecord,
} from '../src/engine/LastThread.js';
import {
  buildAlly,
  canRing,
  comeLoose,
  firstBarSpent,
  isEcho,
  isLastVictory,
  openLastBattle,
  reinforce,
  returnName,
  ringBell,
  takeFightBack,
  wayIn,
} from '../src/engine/LastBattle.js';
import { getCombatForecast } from '../src/engine/Combat.js';
import { callTruce } from '../src/engine/Truce.js';
import { lookOf, trueNameOf } from '../src/engine/TakenNames.js';
import { serializeUnit } from '../src/engine/UnitSerialization.js';
import { damageUnit } from '../src/engine/UnitHealth.js';
import { consumeGaleforce } from '../src/engine/GaleforceCharm.js';
import { unitEpithet } from '../src/engine/DeedTitles.js';

const gameData = loadGameData();

function startRun({ difficultyId = 'lunatic', commander = 'Edric', partner = 'Sera' } = {}) {
  const run = new RunManager(gameData, { startingLords: { commander, partner } });
  run.startRun({ runSeed: 42, difficultyId });
  return run;
}

/** The review link's run, standing where `part` stands, and its finale. */
function reviewRun(part, extra = '') {
  const store = new Map();
  const registry = { get: (k) => store.get(k), set: (k, v) => store.set(k, v) };
  const route = buildLastThreadRoute(gameData, registry, {
    lastThread: `devScene=lastthread&part=${part}${extra}`,
  });
  const run = route.data.runManager;
  return {
    run,
    route,
    finale: run?.nodeMap.nodes.find((n) => n.battleParams?.bossRole === 'finale'),
  };
}

describe('who can take the road', () => {
  it('needs Black Sun, Edric and Sera from the start, and Sera alive', () => {
    expect(lastThreadOn(startRun())).toBe(true);
    expect(lastThreadOn(startRun({ commander: 'Sera', partner: 'Edric' }))).toBe(true);
    expect(lastThreadOn(startRun({ difficultyId: 'hard' }))).toBe(false);
    expect(lastThreadOn(startRun({ commander: 'Edric', partner: 'Kira' }))).toBe(false);
    const run = startRun();
    run.roster = run.roster.filter((unit) => unit.name !== 'Sera');
    expect(lastThreadOn(run)).toBe(false);
  });

  it('is not on in a build with the switch off', () => {
    const run = startRun();
    run.gameData = { ...gameData, lastThread: { ...gameData.lastThread, enabled: false } };
    expect(lastThreadOn(run)).toBe(false);
  });
});

describe('what the captains carried', () => {
  it('gives each act its own, once, in act order', () => {
    const run = startRun();
    expect(grantKeepsake(run, 'act2').name).toBe('Reed boat');
    expect(grantKeepsake(run, 'act2')).toBeNull();
    expect(grantKeepsake(run, 'act1').name).toBe('Handbell');
    expect(keepsakesOf(run).map((k) => k.name)).toEqual(['Handbell', 'Reed boat']);
    expect(holdsEveryKeepsake(run)).toBe(false);
    grantKeepsake(run, 'act3');
    grantKeepsake(run, 'act4');
    expect(holdsEveryKeepsake(run)).toBe(true);
  });

  it('gives nothing on another rung, and writes nothing in its save', () => {
    const run = startRun({ difficultyId: 'hard' });
    expect(grantKeepsake(run, 'act1')).toBeNull();
    expect(run.lastThread).toBeNull();
    expect('lastThread' in run.toJSON()).toBe(false);
  });
});

describe('deaths that were taken back', () => {
  const unit = (uid, name, hp = 10) => ({ unitUid: uid, name, currentHP: hp, stats: { HP: 20 } });

  it('are the units the restored turn holds alive and the board did not', () => {
    const target = {
      playerUnits: [unit('ru1', 'Edric'), unit('ru2', 'Sera'), unit('ru3', 'Osric', 0)],
    };
    const board = [unit('ru2', 'Sera'), unit('ru1', 'Edric', 0)];
    expect(undoneDeaths(target, board)).toEqual([{ uid: 'ru1', name: 'Edric' }]);
  });

  it('are kept by person, most often first, and go with a battle taken back to the map', () => {
    const run = startRun();
    recordUndone(run, [{ uid: 'ru1', name: 'Edric' }], 100);
    recordUndone(run, [{ uid: 'ru3', name: 'Osric' }], 200);
    recordUndone(run, [{ uid: 'ru3', name: 'Osric' }], 300);
    expect(peopleTakenBack(run).map(({ name, times }) => [name, times])).toEqual([
      ['Osric', 2],
      ['Edric', 1],
    ]);
    forgetUndoneOf(run, 200);
    expect(peopleTakenBack(run).every(({ times }) => times === 1)).toBe(true);
  });

  it('survive the save', () => {
    const run = startRun();
    recordUndone(run, [{ uid: 'ru1', name: 'Edric' }], 100);
    writableLastThreadRecord(run).promised = false;
    const back = RunManager.fromJSON(JSON.parse(JSON.stringify(run.toJSON())), gameData);
    expect(back.lastThread).toEqual(run.lastThread);
    expect(sanitizeLastThread({ keepsakes: ['act9', 'act1'], undone: [{ uid: 5 }, null] })).toEqual(
      {
        v: 1,
        keepsakes: ['act1'],
        undone: [],
        promised: null,
        named: false,
        tied: false,
        given: false,
        won: null,
      },
    );
  });
});

describe('what a rewind costs', () => {
  const state = (hp, paid) => ({
    playerUnits: [
      {
        unitUid: 'ru2',
        name: 'Sera',
        currentHP: hp,
        stats: { HP: 20 },
        ...(paid ? { _rewindsPaid: paid } : {}),
      },
    ],
  });
  const terms = { payer: 'Sera', mode: 'current', entryCount: 2 };

  it('is 1 HP of hers on Black Sun only, never her last', () => {
    expect(rewindPayerName(startRun())).toBe('Sera');
    expect(rewindPayerName(startRun({ difficultyId: 'hard' }))).toBeNull();
    const one = state(9);
    expect(payForRewind(one, { ...terms, count: 3 }).lost).toBe(1);
    expect(one.playerUnits[0].currentHP).toBe(8);
    const last = state(1);
    expect(payForRewind(last, { ...terms, count: 3 }).lost).toBe(0);
    expect(last.playerUnits[0].currentHP).toBe(1);
  });

  it('stays paid when the turn gone back to is from before the last rewind', () => {
    const early = state(9); // never paid in this battle: owes for both
    payForRewind(early, { ...terms, count: 4 });
    expect(early.playerUnits[0].currentHP).toBe(7);
    const later = state(8, 3); // already paid for the first
    payForRewind(later, { ...terms, count: 4 });
    expect(later.playerUnits[0].currentHP).toBe(7);
  });

  it('can be 1 max HP instead', () => {
    const one = state(20);
    payForRewind(one, { ...terms, mode: 'max', count: 3 });
    expect(one.playerUnits[0]).toMatchObject({ currentHP: 19, stats: { HP: 19 } });
  });
});

describe('the door and the four rewinds', () => {
  it('lets Sera speak beside him, and names him only with all four', () => {
    const { run } = reviewRun('gate');
    const sera = { ...run.roster.find((u) => u.name === 'Sera'), col: 1, row: 1 };
    const boss = { name: 'The Lieutenant', isBoss: true, currentHP: 40, col: 1, row: 2 };
    const ask = (over = {}) =>
      talkAtGate({
        run,
        battleParams: { bossRole: 'gate' },
        unit: sera,
        enemyUnits: [boss],
        distance: (a, b) => Math.abs(a.col - b.col) + Math.abs(a.row - b.row),
        ...over,
      });
    expect(ask()).toEqual({ boss, names: true });
    expect(ask({ unit: { ...sera, col: 4 } })).toBeNull();
    expect(ask({ unit: { ...sera, name: 'Edric' } })).toBeNull();
    // While his guard keeps a truce she needn't get past them: four tiles off is near enough.
    callTruce([boss]);
    expect(ask({ unit: { ...sera, col: 4 } })).toEqual({ boss, names: true });
    expect(ask({ unit: { ...sera, col: 5 } })).toBeNull();
    delete boss._truce;
    run.lastThread.keepsakes.pop();
    expect(ask().names).toBe(false);
  });

  it('ties the corners for four rewinds, once, after he was named', () => {
    const { run, finale } = reviewRun('door');
    run.visionChargesRemaining = 3;
    expect(canTieLastThread(run)).toBe(false);
    run.visionChargesRemaining = 6;
    expect(lastBattleParams(run, finale)).toBeNull();
    expect(tieLastThread(run)).toBe(true);
    expect(run.visionChargesRemaining).toBe(2);
    expect(tieLastThread(run)).toBe(false);
    const params = run.getBattleParams(finale).lastBattle;
    expect(params.people.map((p) => p.name)).toEqual(['Edric', 'Voss', 'Juniper', 'Hazel']);
    expect(params.people[0].times).toBe(2);
  });

  it('hands two rewinds back at the bell, once however often it is rung again', () => {
    const { run } = reviewRun('fight');
    expect(takeBackRewinds(run)).toBe(2);
    expect(run.visionChargesRemaining).toBe(4);
    expect(takeBackRewinds(run)).toBe(0);
    expect(run.visionChargesRemaining).toBe(4);
  });
});

describe('the last battle', () => {
  let params;
  let army;
  let entity;
  let state;
  const board = { cols: 16, rows: 12, isOccupied: () => false, moveCostAt: () => 1 };

  function open(extra = '') {
    const { run, finale } = reviewRun('fight', extra);
    params = run.getBattleParams(finale).lastBattle;
    army = run.getRoster();
    army.forEach((unit, i) => Object.assign(unit, { faction: 'player', col: 1, row: i }));
    entity = {
      name: 'The Entity',
      isBoss: true,
      isEntity: true,
      faction: 'enemy',
      col: 11,
      row: 5,
      stats: { HP: 150 },
      currentHP: 150,
    };
    state = openLastBattle({ params, playerUnits: army, enemyUnits: [entity] });
    return run;
  }
  const named = (name) => army.find((unit) => trueNameOf(unit) === name);
  beforeEach(() => void open());

  it('takes every name, one skill and 1 in each stat, and the face stays', () => {
    const { run } = reviewRun('fight');
    const before = run.roster.find((unit) => unit.name === 'Edric');
    const edric = named('Edric');
    expect(edric.name).toBe('Great Lord');
    expect(lookOf(edric).name).toBe('Edric');
    for (const stat of ['STR', 'MAG', 'SKL', 'SPD', 'DEF', 'RES', 'LCK'])
      expect(edric.stats[stat]).toBe(Math.max(0, before.stats[stat] - 1));
    expect(edric.skills).toHaveLength(before.skills.length - 1);
    expect(unitEpithet({ ...edric, deeds: ['bridge'] })).toBeNull();
    expect(army.every((unit) => unit.name === unit.className)).toBe(true);
  });

  it('stands on a first bar of 63 and cannot be brought to 0', () => {
    expect(entity).toMatchObject({ currentHP: 63, stats: { HP: 63 } });
    damageUnit(entity, 500);
    expect(entity.currentHP).toBe(1);
    expect(firstBarSpent({ state, enemyUnits: [entity] })).toBe(true);
  });

  const world = () => ({
    seed: 42,
    turn: 3,
    classes: gameData.classes,
    weapons: gameData.weapons,
    skills: gameData.skills,
    difficultyConfig: 1,
  });
  const comeIn = (here = []) =>
    reinforce({
      params,
      state,
      here,
      findPerson: (uid) => army.find((unit) => unit.unitUid === uid),
      board,
      playerUnits: army,
      enemyUnits: [entity],
      world: world(),
    });
  const takeBack = (actor = null) =>
    takeFightBack({ params, state, playerUnits: army, enemyUnits: [entity], board, actor });

  it('has nobody come in before the bar is empty', () => {
    expect(comeIn()).toEqual([]);
  });

  it('brings in the people who were taken back, four at most, and four others, in between', () => {
    takeBack();
    const arrivals = comeIn();
    const copies = arrivals.filter(isEcho);
    expect(copies.map((unit) => unit.name)).toEqual(['Edric', 'Voss', 'Juniper', 'Hazel']);
    const others = arrivals.filter((unit) => !isEcho(unit)).map((unit) => unit.className);
    expect(others.sort()).toEqual(['Grasping Limb', 'Grasping Limb', 'Hollowed', 'Hollowed']);
    expect(arrivals.every((unit) => unit.faction === 'enemy' && !unit.hasActed)).toBe(true);
    const [edric, voss] = copies;
    // 70% of the person's HP, however often they were taken back.
    expect(edric.stats.HP).toBe(Math.round(named('Edric').stats.HP * 0.7));
    expect(voss.stats.HP).toBe(Math.round(named('Voss').stats.HP * 0.7));
    expect(edric.skills).toEqual([]);
    expect(edric.isCommander).toBe(false);
    // The army stands in column 1 and the Entity in column 11: everyone is between them.
    const tiles = new Set(arrivals.map(({ col, row }) => `${col},${row}`));
    expect(tiles.size).toBe(8);
    expect(arrivals.every(({ col }) => col > 1 && col < 11)).toBe(true);
    // Its limbs stand against it, at the two ends of the side the army comes from.
    const limbs = arrivals.filter((unit) => unit.className === 'Grasping Limb');
    expect(limbs.map(({ col, row }) => [col, row])).toEqual([[10, 5], [10, 7]]); // prettier-ignore
    // Called again (a replayed turn), nobody comes twice.
    expect(comeIn().filter(isEcho)).toEqual([]);
  });

  it('counts whoever was taken back in this battle within the same four', () => {
    params.people = params.people.slice(0, 1);
    takeBack();
    const here = [{ uid: named('Sera').unitUid, name: 'Sera', times: 1 }];
    expect(comeIn(here).filter(isEcho).map((unit) => unit.name)).toEqual(['Edric', 'Sera']); // prettier-ignore
  });

  it('takes the fight back: a full, longer bar, half the health, and the tile they began on', () => {
    named('Edric').currentHP = 31;
    Object.assign(named('Edric'), { col: 9, row: 5, hasMoved: true, hasActed: true });
    named('Sera').currentHP = 1;
    // Two who traded places with each other go back to their own tiles.
    const [voss, juniper] = [named('Voss'), named('Juniper')];
    const [vossStart, juniperStart] = [voss.row, juniper.row];
    [voss.row, juniper.row] = [juniperStart, vossStart];
    entity.currentHP = 1;
    const moves = takeBack();
    expect(entity).toMatchObject({ currentHP: 150, stats: { HP: 150 } });
    expect(named('Edric')).toMatchObject({ currentHP: 16, col: 1, hasMoved: false, hasActed: false }); // prettier-ignore
    expect(moves.find(({ unit }) => unit === named('Edric'))).toMatchObject({ from: [9, 5], lost: 15 }); // prettier-ignore
    expect(named('Sera').currentHP).toBe(1);
    expect([voss.row, juniper.row]).toEqual([vossStart, juniperStart]);
    damageUnit(entity, 500);
    expect(entity.currentHP).toBe(1);
  });

  it('stands someone beside their tile when a foe has taken it', () => {
    const edric = named('Edric');
    const { col, row } = edric;
    Object.assign(edric, { col: 9, row: 5 });
    const foe = { name: 'Hollowed', faction: 'enemy', currentHP: 10, col, row };
    const withFoe = { ...board, unitAt: (c, r) => (c === col && r === row ? foe : null) };
    takeFightBack({ params, state, playerUnits: army, enemyUnits: [entity], board: withFoe });
    expect([edric.col, edric.row]).not.toEqual([col, row]);
    expect(Math.max(Math.abs(edric.col - col), Math.abs(edric.row - row))).toBe(1);
  });

  it('readies the one whose blow emptied the bar when that action ends', () => {
    const edric = named('Edric');
    takeBack(edric);
    edric.hasActed = true;
    expect(consumeGaleforce(edric)).toBe(true);
    expect(edric.hasActed).toBe(false);
  });

  it('gives everything back at the bell, takes the copies’ names and lets it fall', () => {
    const { run } = reviewRun('fight');
    const edricBefore = run.roster.find((unit) => unit.name === 'Edric');
    const sera = named('Sera');
    expect(canRing({ state, unit: sera })).toBe(false);
    takeFightBack({ params, state, playerUnits: army, enemyUnits: [entity] });
    expect(canRing({ state, unit: sera })).toBe(true);
    expect(canRing({ state, unit: named('Edric') })).toBe(false);
    expect(canRing({ state, unit: { ...sera, hasActed: true } })).toBe(false);
    const echo = { name: 'Edric', className: 'Great Lord', faction: 'enemy', _summonedBy: 'entity:echo', currentHP: 5 }; // prettier-ignore
    const { restored, echoes } = ringBell({ state, playerUnits: army, enemyUnits: [entity, echo] });
    expect(trueNameOf(restored[0])).toBe('Edric');
    expect(trueNameOf(restored.at(-1))).toBe('Sera');
    expect(echoes).toEqual([echo]);
    expect(echo.name).toBe('Great Lord');
    const edric = named('Edric');
    expect(edric.name).toBe('Edric');
    expect(edric.skills).toEqual(edricBefore.skills);
    expect(edric.stats.STR).toBe(edricBefore.stats.STR);
    expect(army.every((unit) => unit.currentHP === unit.stats.HP)).toBe(true);
    expect(sera.name).toBe('Serafen');
    expect(serializeUnit(sera).name).toBe('Sera');
    damageUnit(entity, 500);
    expect(entity.currentHP).toBe(0);
    expect(isLastVictory({ state, playerUnits: army })).toBe(true);
  });

  it('lengthens both bars where the run gives the Entity more', () => {
    Object.assign(entity, { currentHP: 300, stats: { HP: 300 } });
    delete entity._holdsAtOne;
    for (const unit of army) returnName(unit);
    state = openLastBattle({ params, playerUnits: army, enemyUnits: [entity] });
    expect(entity.stats.HP).toBe(126);
    takeBack();
    expect(entity).toMatchObject({ currentHP: 300, stats: { HP: 300 } });
  });

  it('is the ordinary battle from where it stands when she falls on the first bar', () => {
    damageUnit(entity, 20); // 43 of 63
    named('Sera').currentHP = 0;
    expect(comeLoose({ state, enemyUnits: [entity] })).toBe(true);
    expect(entity).toMatchObject({ currentHP: 130, stats: { HP: 150 } });
    damageUnit(entity, 500);
    expect(entity.currentHP).toBe(0);
    expect(isLastVictory({ state, playerUnits: army })).toBe(false);
  });

  it('can still be won the ordinary way when she falls later', () => {
    takeBack();
    named('Sera').currentHP = 0;
    expect(comeLoose({ state, enemyUnits: [entity] })).toBe(true);
    expect(entity).toMatchObject({ currentHP: 150, stats: { HP: 150 } });
    damageUnit(entity, 500);
    expect(entity.currentHP).toBe(0);
    expect(isLastVictory({ state, playerUnits: army })).toBe(false);
  });

  it('is the ordinary battle when she is not on the field', () => {
    army = army.filter((unit) => trueNameOf(unit) !== 'Sera');
    for (const unit of army) returnName(unit);
    Object.assign(entity, { currentHP: 150, stats: { HP: 150 } });
    delete entity._holdsAtOne;
    state = openLastBattle({ params, playerUnits: army, enemyUnits: [entity] });
    expect(entity.currentHP).toBe(150);
    expect(named('Edric').name).toBe('Edric');
    damageUnit(entity, 500);
    expect(entity.currentHP).toBe(0);
  });

  it('never leaves a unit nameless in the run', () => {
    const saved = serializeUnit(named('Voss'));
    expect(saved.name).toBe('Voss');
    expect(saved._taken).toBeUndefined();
    expect(saved.skills).toHaveLength(named('Voss').skills.length + 1);
  });

  it('raises the same ally every time, who holds at 1', () => {
    const ally = () => buildAlly({ seed: 42, ...gameData });
    expect(ally()).toEqual(ally());
    const unit = ally();
    expect(unit).toMatchObject({ name: 'Emrys', faction: 'player', className: 'Glasswalker' });
    expect(unit.weapon.name).toBe('Foregone');
    damageUnit(unit, 999);
    expect(unit.currentHP).toBe(1);
  });

  // His class has to be good at what his blade strikes with (Strength or Magic), whichever that is.
  it('hits the Entity for real damage with the blade he brings', () => {
    const stats = { HP: 150, STR: 28, MAG: 26, SKL: 24, SPD: 16, DEF: 26, RES: 24, LCK: 19 };
    const foe = { name: 'The Entity', faction: 'enemy', skills: [], currentHP: 150, stats };
    const blows = Array.from({ length: 40 }, (_, seed) => {
      const unit = buildAlly({ seed, ...gameData });
      return getCombatForecast(unit, unit.weapon, foe, null, 1, null, null).attacker.damage;
    });
    expect(blows.reduce((sum, n) => sum + n, 0) / blows.length).toBeGreaterThan(8);
  });
});

describe('what earlier wins left', () => {
  const won = (difficulty, ...names) => ({
    difficulty,
    roster: names.map((name) => ({ name, isLord: true })),
  });

  it('counts only Nightfall and Black Sun, at least the one she remembers', () => {
    expect(winsThatDidNotLast([])).toBe(1);
    expect(winsThatDidNotLast([won('normal'), won('hard'), won('lunatic')])).toBe(2);
    expect([...lordsOnTheLoom([won('dusk', 'Kira'), won('hard', 'Edric', 'Sera')])]).toEqual([
      'Edric',
      'Sera',
    ]);
  });
});

describe('what the whole win pays', () => {
  const metaOf = (...earned) => {
    const milestones = new Set(earned);
    const paid = { valor: 0, supply: 0 };
    return {
      milestones,
      paid,
      hasMilestone: (id) => milestones.has(id),
      recordMilestone: (id) => void milestones.add(id),
      addValor: (n) => void (paid.valor += n),
      addSupply: (n) => void (paid.supply += n),
      incrementRunsCompleted: () => {},
    };
  };
  /** A Black Sun run on its last act, won the whole way or only won. */
  const wonRun = (meta, whole = true) => {
    const run = startRun();
    run.metaBattlePoints = 100;
    run.status = 'victory';
    if (whole) recordWholeWin(run, meta);
    return run;
  };

  it('is 500 of each the first time and 150 after, on top of the run and not multiplied', () => {
    const plain = wonRun(metaOf(), false).settleEndRunRewards(metaOf(), 'victory');
    for (const [earned, extra] of [
      [[], 500],
      [['lastThread:done'], 150],
    ]) {
      const meta = metaOf(...earned);
      const pay = wonRun(meta).settleEndRunRewards(meta, 'victory');
      expect([pay.valor - plain.valor, pay.supply - plain.supply]).toEqual([extra, extra]);
      expect(meta.paid).toEqual({ valor: pay.valor, supply: pay.supply });
      expect(meta.milestones.has('lastThread:done')).toBe(true);
    }
  });

  it('is paid once, and the same after a reload', () => {
    const meta = metaOf();
    const run = wonRun(meta);
    const back = RunManager.fromJSON(JSON.parse(JSON.stringify(run.toJSON())), gameData);
    expect(wonWhole(back)).toBe(true);
    const first = back.settleEndRunRewards(meta, 'victory');
    expect(back.settleEndRunRewards(meta, 'victory')).toMatchObject({ valor: first.valor });
    expect(meta.paid.valor).toBe(first.valor);
  });

  it('is nothing for an ordinary win, whose save says so', () => {
    const meta = metaOf();
    const run = wonRun(meta, false);
    expect(wholeWinReward(run)).toBeNull();
    run.settleEndRunRewards(meta, 'victory');
    expect(meta.milestones.has('lastThread:done')).toBe(false);
    expect(wonWhole(run)).toBe(false);
  });
});

describe('a review link that starts further in', () => {
  it.each([
    ['captain', '&act=1', 4],
    ['captain', '&act=3', 7],
    ['blow', '', 8],
    ['ending', '&from=dawn', 8],
  ])('%s%s brings its army in without asking, and nobody speaks first', (part, extra, army) => {
    const { route, run } = reviewRun(part, extra);
    expect(route.data.battleParams.devScenario).toBe(`last_${part}`);
    expect(route.data.formationReturn.deployed).toHaveLength(army);
    expect(run.hasShownDialogue('boss_pre_The Entity')).toBe(true);
  });

  it('leaves the whole opening to the battle and to his door', () => {
    for (const part of ['fight', 'gate']) {
      const { route } = reviewRun(part);
      expect(route.data.formationReturn).toBeUndefined();
      expect(route.data.battleParams.devScenario).toBeUndefined();
    }
  });
});

describe('how the one who answers walks in', () => {
  const ROWS = ['##########', '#........#', '#..e.....#', '#........#', '.........#', '##########'];
  const board = (rows) => ({
    cols: rows[0].length,
    rows: rows.length,
    unitAt: (col, row) =>
      rows[row][col] === 'e' ? { faction: 'enemy' } : rows[row][col] === 'p' ? { faction: 'player' } : null, // prettier-ignore
    moveCostAt: (col, row) => (rows[row][col] === '#' ? '--' : 1),
  });
  const mayPass = (unit) => unit.faction === 'player';
  const step = (a, b) => Math.abs(a.col - b.col) + Math.abs(a.row - b.row);

  it('comes from the edge, one tile at a time, past no wall and no foe, to his own tile', () => {
    const to = { col: 4, row: 2 };
    const way = wayIn(to, board(ROWS), { mayPass });
    expect(way[0]).toEqual({ col: 0, row: 4 }); // the only way in
    expect(way.at(-1)).toEqual(to);
    expect(way).toHaveLength(7);
    for (let i = 1; i < way.length; i++) expect(step(way[i - 1], way[i])).toBe(1);
    expect(way.every(({ col, row }) => !'#e'.includes(ROWS[row][col]))).toBe(true);
  });

  it('walks at least a little where the nearest edge is right there', () => {
    const open = Array(6).fill('........');
    expect(wayIn({ col: 1, row: 3 }, board(open), { mayPass }).length).toBeGreaterThan(4);
  });

  it('is only there when nothing leads to him', () => {
    expect(wayIn({ col: 1, row: 1 }, board(['###', '#.#', '###']))).toEqual([{ col: 1, row: 1 }]);
  });
});

describe('before the first turn', () => {
  it('no turn can be ended while the battle opens, and the opening hands the map back', async () => {
    const scene = { gameData, battleParams: {}, battleState: 'PLAYER_IDLE', _battleSession: 1 };
    const thread = new LastThreadBattle(scene);
    const during = [];
    thread._open = async () => void during.push(scene.battleState);
    await thread.open();
    expect(during).toEqual(['PAUSED']);
    expect(scene.battleState).toBe('PLAYER_IDLE');

    thread._open = async () => Promise.reject(new Error('a picture failed'));
    await expect(thread.open()).rejects.toThrow('a picture failed');
    expect(scene.battleState).toBe('PLAYER_IDLE');
  });
});
