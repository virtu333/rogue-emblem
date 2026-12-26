// Threadbind (docs/specs/threadbind.md): Sera's Threadlight holds and burns every foe its
// threads catch. The catalog art and tome, through the headless battle. Numbers are worked by
// hand from the stats quoted inline.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
vi.mock('phaser', () => ({ default: { Scene: class {} } }));
import { loadGameData } from './testData.js';
import { HeadlessBattle } from './harness/HeadlessBattle.js';
import { RunManager } from '../src/engine/RunManager.js';
import { createLordUnit, resolvePromotionTargets } from '../src/engine/UnitManager.js';
import { promoteAtChurch } from '../src/engine/ChurchCommands.js';
import { createBossLordUnit } from '../src/engine/BossRecruitSystem.js';
import { canUseWeaponArt } from '../src/engine/WeaponArtSystem.js';
import { areaStrikeMods } from '../src/engine/AreaStrike.js';
import { areaForecastLines, previewAreaArt } from '../src/engine/AreaPreview.js';
import { applyCondition, isRooted } from '../src/engine/StatusConditionSystem.js';
import { burnThreads, threadsOn } from '../src/engine/ThreadBind.js';
import { serializeBattleUnit } from '../src/engine/BattleUnitState.js';
import { resolveWeaponArtIds } from '../src/ui/WeaponArtVisibility.js';
import { weaponArtDetailLines } from '../src/ui/weaponArtDisplay.js';
import { promotionPathContent } from '../src/ui/growthContent.js';

const data = loadGameData();
const threadbind = data.weaponArts.arts.find((a) => a.id === 'light_threadbind');
const weapon = (name) => structuredClone(data.weapons.find((w) => w.name === name));

const unit = (name, faction, col, row, stats = {}, extra = {}) => ({
  name,
  faction,
  col,
  row,
  level: 5,
  tier: 'base',
  moveType: 'Infantry',
  currentHP: stats.HP ?? 30,
  stats: { HP: 30, STR: 0, MAG: 0, SKL: 0, SPD: 0, DEF: 0, RES: 0, LCK: 0, MOV: 5, ...stats },
  skills: [],
  accessory: null,
  ...extra,
});

// Threadlight: 100 Hit, range 1-2. SKL and LCK 0: her Hit is 100 less a foe's Avoid.
function sera(stats = {}, rank = 'Mast') {
  const tome = weapon('Threadlight');
  return unit(
    'Sera',
    'player',
    2,
    3,
    { MAG: 17, HP: 30, ...stats },
    {
      weapon: tome,
      inventory: [tome],
      weaponRank: rank,
      proficiencies: [{ type: 'Light', rank }],
      _gambitUsedThisTurn: true,
      isCommander: true,
    },
  );
}
const foe = (name, col, row, stats = {}, extra = {}) =>
  unit(name, 'enemy', col, row, { HP: 30, RES: 40, DEF: 40, ...stats }, extra);

function battleWith(units) {
  const battle = new HeadlessBattle(structuredClone(data), { act: 'act1', objective: 'rout' });
  battle.turnManager = { turnNumber: 1, unitActed() {} };
  battle.battleConfig = { objective: 'rout' };
  battle.playerUnits = units.filter((u) => u.faction === 'player');
  battle.enemyUnits = units.filter((u) => u.faction === 'enemy');
  battle.npcUnits = [];
  battle.grid = {
    cols: 16,
    rows: 8,
    fogEnabled: false,
    getTerrainAt: () => ({}),
    getMoveCost: () => 1,
    updateFogOfWar() {},
    tickTemporaryTerrains() {},
  };
  battle.turnPar = 99;
  return battle;
}
/** Every die reads `value` (0..1): a roll lands under a Hit above value × 100. */
const diceAt = (value) => vi.spyOn(Math, 'random').mockReturnValue(value);
const cast = (battle, user, center = { col: 4, row: 3 }) =>
  battle.executeAreaStrike(user, 'light_threadbind', center);

afterEach(() => vi.restoreAllMocks());

describe('the cast', () => {
  it('burns for MAG ÷ 3 whatever their defenses, roots, costs 6 HP and draws no counter', () => {
    diceAt(0.1);
    const user = sera();
    const foes = [foe('Center', 4, 3), foe('North', 4, 2), foe('South', 4, 4)];
    const outside = foe('Outside', 6, 3);
    const friend = unit('Friend', 'player', 5, 3);
    const battle = battleWith([user, ...foes, outside, friend]);
    expect(cast(battle, user)).toBe(true);
    // 17 ÷ 3 = 5.67 → 5, through RES 40 and DEF 40.
    expect(foes.map((f) => f.currentHP)).toEqual([25, 25, 25]);
    expect(foes.every(isRooted)).toBe(true);
    expect([outside.currentHP, friend.currentHP]).toEqual([30, 30]);
    expect([isRooted(outside), isRooted(friend)]).toEqual([false, false]);
    expect(user.currentHP).toBe(24);
    expect(user.hasActed).toBe(true);
  });

  it('rolls each foe beside the aimed tile at 50 less Hit; a miss is neither held nor burned', () => {
    diceAt(0.6); // lands under 100, not under 50
    const user = sera();
    const center = foe('Center', 4, 3);
    const beside = foe('Beside', 5, 3);
    const battle = battleWith([user, center, beside]);
    cast(battle, user);
    expect([center.currentHP, isRooted(center)]).toEqual([25, true]);
    expect([beside.currentHP, isRooted(beside), threadsOn(beside)]).toEqual([30, false, null]);
  });

  it('the aimed foe can be missed too: its Avoid counts', () => {
    diceAt(0.7);
    const user = sera();
    const quick = foe('Quick', 4, 3, { SPD: 20 }); // Avoid 40: Hit 60
    const battle = battleWith([user, quick]);
    cast(battle, user);
    expect([quick.currentHP, isRooted(quick)]).toEqual([30, false]);
  });

  it('two dice per foe in reach and no more, whether or not they hit', () => {
    const dice = diceAt(0.6);
    const user = sera();
    const battle = battleWith([user, foe('A', 4, 3), foe('B', 5, 3), foe('C', 4, 2)]);
    battle._awardCombatXP = () => {};
    cast(battle, user);
    expect(dice).toHaveBeenCalledTimes(6);
  });

  it('never takes the last HP, and a foe at 1 HP is still held', () => {
    diceAt(0.1);
    const user = sera();
    const weak = foe('Weak', 4, 3, {}, { currentHP: 3 });
    const last = foe('Last', 4, 4, {}, { currentHP: 1 });
    const battle = battleWith([user, weak, last]);
    cast(battle, user);
    expect([weak.currentHP, last.currentHP]).toEqual([1, 1]);
    expect([isRooted(weak), isRooted(last)]).toEqual([true, true]);
    expect(battle.enemyUnits).toHaveLength(2);
  });

  it('breaks no Revival Stone', () => {
    diceAt(0.1);
    const user = sera();
    const boss = foe('Boss', 4, 3, {}, { currentHP: 2, isBoss: true, revivalStones: 1 });
    cast(battleWith([user, boss]), user);
    expect([boss.currentHP, boss.revivalStones, isRooted(boss)]).toEqual([1, 1, true]);
  });

  it('a warded Voice is neither burned nor held; a status-immune foe is burned, not held', () => {
    diceAt(0.1);
    const user = sera();
    const voice = foe('Voice', 4, 3, {}, { warded: true });
    const immune = foe(
      'Immune',
      4,
      4,
      {},
      { accessory: { combatEffects: { statusImmunity: true } } },
    );
    cast(battleWith([user, voice, immune]), user);
    expect([voice.currentHP, isRooted(voice)]).toEqual([30, false]);
    expect([immune.currentHP, isRooted(immune)]).toEqual([25, false]);
  });

  it('wakes a pack that was holding', () => {
    diceAt(0.1);
    const user = sera();
    const holder = foe('Holder', 4, 3, {}, { aiMode: 'hold' });
    cast(battleWith([user, holder]), user);
    expect(holder.holdDisturbed).toBeTruthy();
  });
});

describe('the hold', () => {
  const enemyPhase = (battle) => {
    battle._onPhaseChange('enemy', battle.turnManager.turnNumber);
    battle._processTurnStartEffects(battle.enemyUnits);
  };

  it('burns once more as the foes’ phase begins, holds through it, and is gone by the next', () => {
    diceAt(0.1);
    const user = sera();
    const held = foe('Held', 4, 3);
    const battle = battleWith([user, held]);
    cast(battle, user);
    enemyPhase(battle);
    expect([held.currentHP, isRooted(held)]).toEqual([20, true]);
    battle.turnManager.turnNumber = 2;
    enemyPhase(battle);
    expect([held.currentHP, isRooted(held), threadsOn(held)]).toEqual([20, false, null]);
  });

  it('the second burn is the one that was cast, and never kills', () => {
    diceAt(0.1);
    const user = sera();
    const held = foe('Held', 4, 3, {}, { currentHP: 8 });
    const battle = battleWith([user, held]);
    cast(battle, user);
    user.stats.MAG = 60;
    enemyPhase(battle);
    expect(held.currentHP).toBe(1); // 8 - 5 = 3, then 5 more stops at 1
  });

  it('another art’s root on a held foe does not put the burn out; a cure does', () => {
    const held = foe('Held', 4, 3);
    held._conditions = [{ id: 'root', turnsRemaining: 2, burn: { amount: 5, turns: 1 } }];
    applyCondition(held, 'root', 3, { recoveryChance: 0 });
    expect(held._conditions).toEqual([
      { id: 'root', turnsRemaining: 3, recoveryChance: 0, burn: { amount: 5, turns: 1 } },
    ]);
    expect(burnThreads(held)).toBe(5);
    expect(burnThreads(held)).toBe(0);
    held._conditions = [];
    expect(threadsOn(held)).toBe(null);
  });

  it('a plain root burns nothing', () => {
    const pinned = foe('Pinned', 4, 3);
    applyCondition(pinned, 'root', 2, { recoveryChance: 0 });
    expect([burnThreads(pinned), pinned.currentHP]).toEqual([0, 30]);
  });

  it('rides a saved battle unit whole', () => {
    diceAt(0.1);
    const user = sera();
    const held = foe('Held', 4, 3);
    cast(battleWith([user, held]), user);
    const saved = JSON.parse(JSON.stringify(serializeBattleUnit(held)));
    expect(burnThreads(saved)).toBe(5);
    expect(threadsOn(held).turns).toBe(1); // the copy's own, not shared
  });
});

describe('what the player is told', () => {
  it('the preview gives each known foe its own chance and burn, and says what a catch does', () => {
    const user = sera();
    const center = foe('Center', 4, 3, { SPD: 5 }); // Avoid 10: Hit 90
    const beside = foe('Beside', 4, 4); // Hit 100 - 50
    const preview = previewAreaArt({
      attacker: user,
      art: threadbind,
      center: { col: 4, row: 3 },
      knowledge: { units: [user, center, beside] },
      world: { cols: 16, rows: 8, getMoveCost: () => 1 },
      strikeMods: areaStrikeMods(user, threadbind),
    });
    expect(preview.victims.map((v) => [v.unit.name, v.damage, v.hit, v.kills])).toEqual([
      ['Center', 5, 90, false],
      ['Beside', 5, 50, false],
    ]);
    expect(areaForecastLines(preview, { onHit: false })).toEqual([
      'Area: 2 foes',
      'Caught: rooted, burned again next turn',
    ]);
  });

  it('the art’s sheet states the whole rule', () => {
    expect(weaponArtDetailLines(threadbind)).toEqual([
      'Cost: 6 HP · 2 per battle',
      'Aim: pick any tile within your weapon range: rolls to hit the foe on it, and each foe beside it at −50 Hit; no counter',
      'On hit: MAG ÷ 3 damage no defense lowers, now and as each held phase begins (cannot kill)',
      'On hit: root for 1 phase (it cannot move)',
      'Speed: strikes once however fast you are',
      'Needs: Light · Master rank',
      threadbind.description,
    ]);
  });
});

describe('who has it', () => {
  let run;
  beforeEach(() => {
    run = new RunManager(data);
    run.gold = 10000;
  });
  const lordDef = (name) => data.lords.find((l) => l.name === name);
  const classOf = (name) => data.classes.find((c) => c.name === name);
  const newSera = () => {
    const def = lordDef('Sera');
    const u = createLordUnit(def, classOf(def.class), data.weapons);
    u.level = 10;
    return u;
  };
  const promoteSera = (u) =>
    promoteAtChurch(run, u, 'n1', resolvePromotionTargets(u, data.classes, data.lords)[0], data);
  const threadlights = () =>
    [...run.roster.flatMap((u) => u.inventory), ...run.convoy.weapons].filter((w) =>
      w.name.startsWith('Threadlight'),
    );

  it('is locked until her promotion brings Master rank, on any copy of Threadlight', () => {
    const forged = { ...weapon('Threadlight'), name: 'Threadlight +2' };
    delete forged.weaponArtIds; // a copy saved before the art existed
    expect(resolveWeaponArtIds(forged, data.weaponArts.arts)).toEqual(['light_threadbind']);
    const ok = (user) => canUseWeaponArt(user, forged, threadbind, { isInitiating: true }).ok;
    expect(ok(sera({}, 'Prof'))).toBe(false);
    expect(ok(sera({}, 'Mast'))).toBe(true);
  });

  it('her promotion hands her Threadlight, shown before it is chosen, and she can cast from it', () => {
    const u = newSera();
    run.roster = [u];
    const target = resolvePromotionTargets(u, data.classes, data.lords)[0];
    expect(promotionPathContent(u, target, data, { churchRun: run }).grants).toContain(
      'Threadlight',
    );
    const res = promoteSera(u);
    expect(res.message).toContain('Received Threadlight');
    const tome = u.inventory.find((w) => w.name === 'Threadlight');
    expect(canUseWeaponArt(u, tome, threadbind, { isInitiating: true }).ok).toBe(true);
  });

  it.each([
    ['her own bag', (u) => u.inventory.push({ ...weapon('Threadlight'), name: 'Threadlight +1' })],
    ['the convoy', () => run.addToConvoy({ ...weapon('Threadlight'), uid: 'itm_t' })],
    [
      "an ally's bag",
      () => {
        const ally = newSera();
        ally.name = 'Ally';
        ally.inventory = [weapon('Threadlight')];
        run.roster.push(ally);
      },
    ],
  ])('never a second one: a copy already in %s stands', (_where, place) => {
    const u = newSera();
    run.roster = [u];
    place(u);
    expect(promoteSera(u).ok).toBe(true);
    expect(threadlights()).toHaveLength(1);
  });

  it('a full bag sends it to the convoy', () => {
    const u = newSera();
    run.roster = [u];
    while (u.inventory.length < 5) u.inventory.push(weapon('Glimmer'));
    const res = promoteSera(u);
    expect(res.message).toContain('Bag full: Threadlight');
    expect(run.convoy.weapons.map((w) => w.name)).toContain('Threadlight');
  });

  it('a Sera who joins already promoted carries it; one who joins unpromoted does not', () => {
    const def = lordDef('Sera');
    const join = (promoteLord) =>
      createBossLordUnit(def, classOf(def.class), data.weapons, 12, null, {
        promoteLord,
        classes: data.classes,
        skills: data.skills,
        act: 'act3',
      }).inventory.map((w) => w.name);
    expect(join(true)).toContain('Threadlight');
    expect(join(false)).not.toContain('Threadlight');
  });
});
