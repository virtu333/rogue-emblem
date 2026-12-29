// What an item card says against what the fight does.
//
// The whole card is read, the numbers and the words together: a card once showed a spent staff as
// having two casts left, right above the line that said it was spent. `readCard.js` works out the
// fight a player would expect from the card alone, and here the engine is asked for the same one.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('phaser', () => ({ default: { Scene: class {} } }));
vi.mock('../../src/ui/serviceSave.js', () => ({ saveServiceRun: vi.fn(() => '') }));

import { stampTurnAnchors } from '../../src/engine/BlessingCombatMods.js';
import { getAttackRange } from '../../src/engine/AttackOptions.js';
import { getCombatForecast, isMagical } from '../../src/engine/Combat.js';
import { getConditions } from '../../src/engine/StatusConditionSystem.js';
import {
  applyWeaponArtCost,
  canUseWeaponArt,
  recordWeaponArtUse,
  weaponArtRunOptions,
} from '../../src/engine/WeaponArtSystem.js';
import { RunManager } from '../../src/engine/RunManager.js';
import { MobileRosterSheet } from '../../src/ui/MobileRosterSheet.js';
import { installFakeDom } from '../helpers/fakeDom.js';
import { loadGameData } from '../testData.js';
import { HeadlessBattle } from './HeadlessBattle.js';
import { aftermath, promise, reachOf, readWeaponCard } from './readCard.js';

const data = loadGameData();
const named = (name) => structuredClone(data.weapons.find((w) => w.name === name));
const MAGIC = new Set(['Tome', 'Light', 'Breath']);

// Flavour, and the weapon's own name: nothing on them is a rule.
const LORE = [
  ...data.weaponArts.arts.map((a) => a.description),
  ...data.weapons.flatMap((w) => [w.name, w.lore]),
].filter(Boolean);

beforeEach(() => installFakeDom(vi));
afterEach(() => vi.unstubAllGlobals());

const USER = { HP: 60, STR: 26, MAG: 21, SKL: 13, SPD: 21, LCK: 6, DEF: 7, RES: 4, MOV: 5 };
const FOE = { HP: 90, STR: 27, MAG: 23, SKL: 12, SPD: 10, LCK: 5, DEF: 11, RES: 7, MOV: 5 };
const unit = (name, faction, stats, weapon, more = {}) => ({
  name,
  faction,
  className: 'Test',
  moveType: 'Infantry',
  col: 0,
  row: 0,
  level: 5,
  currentHP: stats.HP,
  stats: { ...stats },
  weaponRank: faction === 'player' ? 'Mast' : 'Prof',
  proficiencies: weapon
    ? [{ type: weapon.type, rank: faction === 'player' ? 'Mast' : 'Prof' }]
    : [],
  weapon,
  inventory: weapon ? [weapon] : [],
  consumables: [],
  skills: [],
  accessory: null,
  ...more,
});

/** The gear card of the only weapon `holder` carries, as the Roster draws it. */
function gearCard(holder) {
  const run = new RunManager(data);
  run.startRun();
  run.roster = [holder];
  const none = () => {};
  const sheet = new MobileRosterSheet({
    scene: {
      gameData: data,
      runManager: run,
      events: { once: none, on: none, off: none, emit: none },
      registry: { get: () => null },
      textures: { exists: () => false },
      sys: { settings: { key: 'NodeMap' } },
    },
    units: run.roster,
    run,
    gameData: data,
    persist: null,
    onClose: none,
  });
  sheet.tab = 'gear';
  sheet.render();
  const card = readWeaponCard(sheet.root.querySelectorAll('.mr-item-card')[0], { lore: LORE });
  sheet.destroy();
  return card;
}

function battleOf(players, enemies, { forest = false } = {}) {
  const battle = new HeadlessBattle(data, { act: 'act1', objective: 'rout' });
  battle.turnManager = { turnNumber: 2, currentPhase: 'player', unitActed() {} };
  battle.battleConfig = { objective: 'rout' };
  Object.assign(battle, { playerUnits: players, enemyUnits: enemies, npcUnits: [] });
  const terrain = data.terrain.find((t) => t.name === (forest ? 'Forest' : 'Plain'));
  battle.grid = {
    cols: 24,
    rows: 12,
    fogEnabled: false,
    getTerrainAt: () => terrain,
    getMoveCost: () => 1,
    updateFogOfWar() {},
  };
  return battle;
}

const KINDS = [
  ['infantry', { moveType: 'Infantry' }],
  ['armored', { moveType: 'Armored' }],
  ['cavalry', { moveType: 'Cavalry' }],
  ['flying', { moveType: 'Flying' }],
  ['dark', { moveType: 'Infantry', className: 'Necromancer' }],
  ['dragons dark', { moveType: 'Flying', className: 'Dragon' }],
  ['undead dark', { moveType: 'Infantry', className: 'Zombie' }],
];
const FOE_ARMS = { 1: ['Iron Sword', 'Iron Axe', 'Iron Lance', 'Fire'], 2: ['Fire', 'Javelin'] };
const farArms = ['Breachbolt'];

/** Every weapon with its own arts, then every other art on a weapon that can bear it. */
function* bearers() {
  const combat = data.weapons.filter((w) => !['Scroll', 'Staff'].includes(w.type));
  for (const weapon of combat) yield structuredClone(weapon);
  for (const art of data.weaponArts.arts.filter((a) => !a.legendaryWeaponIds)) {
    const [type] = art.allowedTypes?.length ? art.allowedTypes : [art.weaponType];
    const weapon = structuredClone(combat.find((w) => w.type === type && w.tier === 'Steel'));
    yield Object.assign(weapon, { weaponArtIds: [art.id], weaponArtSources: ['scroll'] });
  }
}
const artOf = (weapon, name) =>
  data.weaponArts.arts.find(
    (a) =>
      a.name === name &&
      (weapon.weaponArtIds?.includes(a.id) || a.legendaryWeaponIds?.includes(weapon.name)),
  );
const cardOf = (weapon) => ({
  ...gearCard(unit('Reader', 'player', USER, weapon)),
  magic: MAGIC.has(weapon.type),
  type: weapon.type,
});

/** One moment to fight in; `at` changes it from the plain one. */
const MOMENTS = [
  {},
  { forest: true },
  { now: 24 },
  { now: USER.HP },
  { foeNow: 60 },
  { moved: true },
  { beside: 1 },
  { beside: 3 },
  { kills: 2 },
  { kills: 5 },
];

describe('weapon and weapon-art cards', () => {
  it('every word on them is one this check can read', () => {
    const unread = new Set();
    for (const weapon of bearers()) {
      const card = cardOf(weapon);
      for (const words of card.unread) unread.add(`${weapon.name}: ${words}`);
      for (const art of card.arts)
        for (const words of art.unread) unread.add(`${art.name}: ${words}`);
    }
    expect([...unread]).toEqual([]);
  });

  it('the reach and price on them are what the engine asks', () => {
    for (const weapon of bearers()) {
      const card = cardOf(weapon);
      const holder = () => unit('Reader', 'player', USER, structuredClone(weapon));
      for (const art of [null, ...card.arts]) {
        const source = art && artOf(weapon, art.name);
        const name = `${weapon.name} ${art?.name || ''}`;
        const { min, max } = getAttackRange(holder(), weapon, { weaponArt: source });
        expect([name, ...reachOf(card, art)]).toEqual([name, min, max]);
        if (!art) continue;
        const user = holder();
        const said = Object.assign({}, ...art.claims);
        const may = (turnNumber) =>
          canUseWeaponArt(user, user.weapon, source, {
            turnNumber,
            isInitiating: true,
            actorFaction: 'player',
            ...weaponArtRunOptions(null),
          }).ok;
        const uses = [0, 0];
        for (const turn of [0, 1, 2, 3, 4])
          for (let n = 0; n < 9 && may(turn + 1); n++) {
            const before = user.currentHP;
            applyWeaponArtCost(user, source, weaponArtRunOptions(null));
            expect([name, before - user.currentHP]).toEqual([name, said.cost]);
            recordWeaponArtUse(user, source, { turnNumber: turn + 1 });
            user.currentHP = 60;
            uses[0]++;
            if (turn === 0) uses[1]++;
          }
        expect([name, uses[0]]).toEqual([
          name,
          Math.min(said.perBattle ?? 99, 5 * (said.perTurn ?? 9)),
        ]);
        expect([name, uses[1]]).toEqual([name, Math.min(said.perBattle ?? 9, said.perTurn ?? 9)]);
      }
    }
  });

  it('the fight a card promises is the fight the engine gives', () => {
    const wrong = new Map();
    let fights = 0;
    for (const weapon of bearers()) {
      const card = cardOf(weapon);
      for (const art of [null, ...card.arts]) {
        const source = art && artOf(weapon, art.name);
        if (source?.targeting === 'chosen_center') continue; // no exchange: see the aftermath
        for (const defending of art ? [false] : [false, true])
          for (const moment of MOMENTS) {
            const { min, max } = getAttackRange(unit('R', 'player', USER, weapon), weapon, {
              weaponArt: source,
            });
            for (const distance of new Set([min, max]))
              for (const armName of FOE_ARMS[distance] || farArms)
                for (const [kind, body] of KINDS)
                  for (const SPD of [4, 12, 25]) {
                    fights++;
                    const found = compare({
                      weapon,
                      card,
                      art,
                      source,
                      defending,
                      distance,
                      armName,
                      kind,
                      body,
                      SPD,
                      ...moment,
                    });
                    for (const [key, note] of found) {
                      const name = `${weapon.name} ${art?.name || ''} ${key}`;
                      if (!wrong.has(name)) wrong.set(name, note);
                    }
                  }
          }
      }
    }
    expect([...wrong].map((w) => w.join(': '))).toEqual([]);
    expect(fights).toBeGreaterThan(10_000);
  }, 120_000);
});

const inWords = (v) => JSON.stringify(v?.constructor === Object ? Object.entries(v).sort() : v);

/** Everyone the fight can touch, by name: HP, tile, what changed in their stats and conditions. */
function look(units, before) {
  return Object.fromEntries(
    units.map((u) => {
      const was = before?.[u.name].stats;
      const changed = was
        ? Object.fromEntries(
            Object.keys(was)
              .filter((k) => u.stats[k] !== was[k])
              .map((k) => [k, u.stats[k] - was[k]]),
          )
        : { ...u.stats };
      for (const { stats } of u._battleTimedWeaponArtBuffs || [])
        for (const [key, amount] of Object.entries(stats))
          if (!(key in u.stats)) changed[key] = amount; // Hit, Crit and Avoid live beside the stats
      const held = getConditions(u).map((c) => c.id);
      return [u.name, { hp: u.currentHP, at: [u.col, u.row], stats: changed, held }];
    }),
  );
}

describe('what a card says happens after the fight', () => {
  it.each(['lives', 'falls'])('is what happens, when the target %s', (fate) => {
    vi.spyOn(Math, 'random').mockReturnValue(0.45); // every blow below lands, none is a critical
    const wrong = new Map();
    for (const weapon of bearers()) {
      const card = cardOf(weapon);
      for (const art of [null, ...card.arts]) {
        const source = art && artOf(weapon, art.name);
        const { min, max } = getAttackRange(unit('R', 'player', USER, weapon), weapon, {
          weaponArt: source,
        });
        const [near, far] = art?.claims.find((c) => Array.isArray(c.aim) && !c.leap)?.aim || [
          min,
          max,
        ];
        for (const distance of new Set([near, far])) {
          const { due, got } = playOut({ weapon, card, art, source, distance, fate });
          for (const name of Object.keys(got))
            for (const key of Object.keys(got[name])) {
              const [a, b] = [due[name][key], got[name][key]].map(inWords);
              if (a !== b)
                wrong.set(
                  `${weapon.name} ${art?.name || ''} at ${distance}, ${name}'s ${key}`,
                  `card ${a}, fight ${b}`,
                );
            }
        }
      }
    }
    expect([...wrong].map((w) => w.join(': '))).toEqual([]);
  });
});

const TOUGH = { ...USER, HP: 200, SKL: 40 };
function playOut({ weapon, card, art, source, distance, fate }) {
  const arm = named(distance > 2 ? 'Breachbolt' : 'Fire');
  const spot = { col: 5, row: 5 };
  const user = unit('Reader', 'player', TOUGH, structuredClone(weapon), {
    currentHP: 150,
    ...spot,
  });
  const foeStats = { ...FOE, HP: 400, SPD: 18, LCK: 25 };
  const now = fate === 'falls' ? 1 : 390;
  const foe = unit('Foe', 'enemy', foeStats, arm, { currentHP: now, col: 5 + distance, row: 5 });
  const ally = unit('Ally', 'player', TOUGH, null, { currentHP: 20, col: 5, row: 6 });
  const crowd = [];
  // A crowd for an area art. One that also moves somebody needs free tiles past its line.
  const claims = art?.claims || [];
  const line = claims.find((c) => c.line)?.line;
  const ends = line && claims.some((c) => c.user || c.push) ? foe.col + line : 24;
  if (claims.some((c) => c.area))
    for (let col = 2; col <= Math.min(ends, foe.col + 4); col++)
      for (let row = 1; row <= 9; row++) {
        const taken = [user, foe, ally].some((u) => u.col === col && u.row === row);
        if (taken || (row === 5 && col === 4) || (row === 4 && col === 5)) continue; // room to move
        const body = unit(`${col},${row}`, 'enemy', foeStats, structuredClone(arm), { col, row });
        // One is worse off than the rest, for the art that seeks it out.
        crowd.push(Object.assign(body, { currentHP: col === foe.col && row === 4 ? 300 : 390 }));
      }
  const battle = battleOf([user, ally], [foe, ...crowd], {});
  stampTurnAnchors([user], 2);
  battle.selectedUnit = user;
  battle.grantXP = false;
  const everyone = [user, ally, foe, ...crowd];
  const before = look(everyone);
  const fight = {
    user: { ...TOUGH, now: 150, kinds: ['infantry'] },
    foe: { ...foeStats, now, kinds: ['infantry'], weapon: { ...arm, magic: isMagical(arm) } },
    defending: false,
    forest: false,
    moved: false,
    beside: 1,
    kills: 0,
  };
  const leap = art?.claims.some((c) => c.leap);
  const aim = leap ? { col: 5, row: 4 } : { col: foe.col, row: foe.row };
  if (source?.targeting === 'chosen_center') battle.executeAreaStrike(user, source.id, aim);
  else {
    if (source) battle._setSelectedWeaponArt(user, source.id, user.weapon);
    battle._executeCombat(user, foe);
  }
  return {
    due: aftermath(card, art, fight, { before, distance, aim }),
    got: look(everyone, before),
  };
}

function compare(at) {
  const { weapon, card, art, source, defending, distance, armName, kind, body, SPD } = at;
  const { forest = false, now = 41, foeNow = FOE.HP, moved = false, beside = 0, kills = 0 } = at;
  const arm = named(armName);
  const user = unit('Reader', 'player', USER, weapon, { currentHP: now, col: 5, row: 5 });
  if (moved) Object.assign(user, { hasMoved: true, _movementSpent: 2 });
  if (kills) user._epicBattleKills = kills;
  const foe = unit('Foe', 'enemy', { ...FOE, SPD }, arm, {
    ...body,
    currentHP: foeNow,
    col: 5 + distance,
    row: 5,
  });
  const friends = [
    [4, 5],
    [5, 4],
    [5, 6],
  ].slice(0, beside);
  const allies = friends.map(([col, row], i) =>
    unit(`Ally ${i}`, 'player', USER, null, { col, row }),
  );
  const battle = battleOf([user, ...allies], [foe], { forest });
  if (!moved) stampTurnAnchors([user], battle.turnManager.turnNumber);
  const terrain = battle.grid.getTerrainAt();
  const [a, b] = defending ? [foe, user] : [user, foe];
  const ctx = battle._buildSkillCtx(a, b, source);
  const forecast = getCombatForecast(a, a.weapon, b, b.weapon, distance, terrain, terrain, ctx);
  const [mine, theirs] = defending
    ? [forecast.defender, forecast.attacker]
    : [forecast.attacker, forecast.defender];
  const kinds = kind.split(' ');
  if (body.moveType === 'Flying') kinds.push('flying');
  if (body.className) kinds.push(body.className.toLowerCase());
  const due = promise(card, art, {
    user: { ...USER, now, kinds: ['infantry'] },
    foe: { ...FOE, SPD, now: foeNow, kinds, weapon: { ...arm, magic: isMagical(arm) } },
    defending,
    forest,
    moved,
    beside,
    kills,
  });
  const got = { damage: mine.damage, hit: mine.hit, crit: mine.crit, strikes: mine.attackCount };
  if (!defending) got.counters = theirs.canCounter;
  if (defending || due.counters)
    Object.assign(got, {
      taken: theirs.damage,
      foeHit: theirs.hit,
      foeStrikes: theirs.attackCount,
    });
  const where = `${defending ? 'attacked' : 'attacks'} ${armName} ${kind} SPD ${SPD} ${JSON.stringify({ forest, now, foeNow, moved, beside, kills })}`;
  return Object.keys(got)
    .filter((key) => got[key] !== due[key])
    .map((key) => [key, `card ${due[key]}, fight ${got[key]} (${where})`]);
}
