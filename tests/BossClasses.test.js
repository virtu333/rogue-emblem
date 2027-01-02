// The Lieutenant's and the Emperor's own classes (docs/specs/boss-classes.md). Ways this breaks:
//   - a rung seats one of them as a Hero or a General again, or anyone else as his class
//   - the class reads like the one it left: the Lieutenant weaker in Magic than in Strength, the
//     Emperor slow and closed to steel alone
//   - a run whose map was locked before the classes keeps a Hero with a Magic blade
//   - the change costs the battle a die, so every saved seed rolls another map
import { afterEach, describe, expect, it, vi } from 'vitest';
import { bossOfClass, isBossOwnClass, reseatLockedBosses } from '../src/engine/BossClasses.js';
import {
  ENEMY_ONLY_CLASS_NAMES,
  createPromotedEnemyUnit,
  grantSecondaryWeapons,
} from '../src/engine/UnitManager.js';
import { isNeverCopiedClass } from '../src/engine/Necromancy.js';
import { planAreaBlows } from '../src/engine/AreaDamage.js';
import { selectEnemyWeaponArt } from '../src/engine/EnemyArtScoring.js';
import { getWeaponArtCombatMods } from '../src/engine/WeaponArtSystem.js';
import { loadGameData } from './testData.js';

const data = loadGameData();
const classOf = (name) => data.classes.find((c) => c.name === name);

/** Park and Miller's generator, so the averages below never move. */
function seeded(seed) {
  let s = seed;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}

/** The average boss of a class on a rung, as the battle builds one, and the dice he took. */
function average(className, rung, act, rolls = 400) {
  const mode = data.difficulty.modes[rung];
  const sum = {};
  const spy = vi.spyOn(Math, 'random').mockImplementation(seeded(7));
  let last;
  for (let i = 0; i < rolls; i++) {
    last = createPromotedEnemyUnit(
      classOf(className),
      20 + mode.bossLevelBonus,
      data.weapons,
      { difficultyMod: 1, enemyStatBonus: mode.enemyStatBonus },
      data.skills,
      act,
      data.classes,
    );
    for (const [stat, v] of Object.entries(last.stats)) sum[stat] = (sum[stat] || 0) + v;
  }
  const dice = spy.mock.calls.length;
  spy.mockRestore();
  return {
    unit: last,
    dice,
    stats: Object.fromEntries(Object.entries(sum).map(([stat, v]) => [stat, v / rolls])),
  };
}

afterEach(() => vi.restoreAllMocks());

describe('who holds them', () => {
  it('the two bosses, and no other boss', () => {
    const held = Object.values(data.enemies.bosses)
      .flat()
      .filter((b) => isBossOwnClass(b.className))
      .map((b) => [b.name, b.className]);
    expect(Object.fromEntries(held)).toEqual({
      'The Emperor': 'Autocrat',
      'The Lieutenant': 'Glasswalker',
    });
    for (const [name, className] of held) expect(bossOfClass(className)).toBe(name);
    expect(bossOfClass('Hero')).toBeNull();
  });

  it('no seal, copy or promotion leads to one', () => {
    for (const name of ['Glasswalker', 'Autocrat']) {
      expect(ENEMY_ONLY_CLASS_NAMES.has(name)).toBe(true);
      expect(isNeverCopiedClass(name)).toBe(true);
      expect(data.classes.flatMap((c) => c.promotesTo || [])).not.toContain(name);
    }
  });
});

describe('what they are, beside the class each left', () => {
  it.each(['normal', 'dusk', 'hard', 'lunatic'])(
    'on %s the Lieutenant has more Magic, Speed and Resistance, less Strength and Skill',
    (rung) => {
      const hero = average('Hero', rung, 'finalBoss').stats;
      const own = average('Glasswalker', rung, 'finalBoss').stats;
      for (const stat of ['MAG', 'SPD', 'RES']) expect(own[stat], stat).toBeGreaterThan(hero[stat]);
      for (const stat of ['STR', 'SKL']) expect(own[stat], stat).toBeLessThan(hero[stat]);
      expect(own.MAG).toBeGreaterThan(own.STR);
      // health is what it was
      expect(Math.abs(own.HP - hero.HP)).toBeLessThan(1);
    },
  );

  it('on Black Sun the Emperor averages about 15 Speed and 30 Defense', () => {
    const { stats } = average('Autocrat', 'lunatic', 'act4');
    expect(Math.abs(stats.SPD + 2 - 15)).toBeLessThan(1); // + 2, the seat's own boss bonus
    expect(Math.abs(stats.DEF + 2 - 30)).toBeLessThan(1);
  });

  it('each knows his skill, and the roll costs the battle the same dice as before', () => {
    const lieutenant = average('Glasswalker', 'hard', 'finalBoss', 1);
    const emperor = average('Autocrat', 'hard', 'act4', 1);
    expect(lieutenant.unit.skills).toContain('vantage');
    expect(emperor.unit.skills).toContain('pavise');
    expect(lieutenant.dice).toBe(average('Hero', 'hard', 'finalBoss', 1).dice);
    expect(emperor.dice).toBe(average('General', 'hard', 'act4', 1).dice);
  });

  it('the Emperor’s second weapon is a tome, where a rung gives him one', () => {
    const { unit } = average('Autocrat', 'hard', 'act4', 1);
    grantSecondaryWeapons(unit, data.weapons, unit.weapon.tier);
    expect(new Set(unit.inventory.map((w) => w.type))).toEqual(new Set(['Lance', 'Tome']));
  });
});

describe('a run locked before they had them', () => {
  const spawn = (name, className, isBoss = true) => ({ name, className, isBoss, level: 24 });

  it('seats the two as their own class and leaves every other spawn alone', () => {
    const configs = {
      a: { enemySpawns: [spawn('The Lieutenant', 'Hero'), { className: 'Hero', level: 20 }] },
      b: { enemySpawns: [spawn('The Emperor', 'General'), spawn('The Blade Lord', 'Swordmaster')] },
      c: { mapLayout: [[0]] },
    };
    expect(reseatLockedBosses(configs)).toBe(2);
    expect(configs.a.enemySpawns).toEqual([
      spawn('The Lieutenant', 'Glasswalker'),
      { className: 'Hero', level: 20 },
    ]);
    expect(configs.b.enemySpawns).toEqual([
      spawn('The Emperor', 'Autocrat'),
      spawn('The Blade Lord', 'Swordmaster'),
    ]);
    expect(reseatLockedBosses(configs)).toBe(0); // a second load changes nothing
    expect(reseatLockedBosses(null)).toBe(0);
  });
});

describe('Every Ending, in his hands', () => {
  const art = data.weaponArts.arts.find((a) => a.id === 'legend_every_ending');
  const unit = (name, faction, col, row, stats = {}) => ({
    name,
    faction,
    col,
    row,
    moveType: 'Infantry',
    currentHP: 40,
    stats: { HP: 40, STR: 0, MAG: 0, SKL: 0, SPD: 0, DEF: 0, RES: 0, LCK: 0, MOV: 5, ...stats },
    skills: [],
    accessory: null,
    inventory: [],
  });
  const blade = structuredClone(data.weapons.find((w) => w.name === 'Foregone'));
  const lieutenant = {
    ...unit('The Lieutenant', 'enemy', 2, 2, { STR: 3, MAG: 20 }),
    weapon: blade,
  };
  const target = unit('Target', 'player', 3, 2, { RES: 4 });
  const above = unit('Above', 'player', 2, 1, { RES: 4, DEF: 30 });
  const behind = unit('Behind', 'player', 1, 2, { RES: 4 });
  const world = {
    cols: 6,
    rows: 6,
    getMoveCost: () => 1,
    getTerrainAt: () => ({}),
    hostilesOf: () => [target, above, behind],
  };

  it('cuts the unit at his side for half, by Magic, and not the one behind him', () => {
    const blows = planAreaBlows({
      source: lieutenant,
      primary: target,
      area: art.area,
      units: [target, above, behind],
      world,
      strikeMods: getWeaponArtCombatMods(art),
    });
    // half of 20 Magic + 11 Might + 8 from the art - 4 Resistance = 35, rounded down; the
    // 30 Defense of the unit above him counts for nothing
    expect(blows.map((b) => [b.unit.name, b.damage])).toEqual([['Above', 17]]);
  });

  it('is an art the enemy picks', () => {
    const pick = (roll) =>
      selectEnemyWeaponArt({
        unit: lieutenant,
        target,
        choices: [{ art }],
        world,
        difficultyId: 'hard',
        roll: () => roll,
      })?.id;
    expect(pick(0.5)).toBe('legend_every_ending');
    expect(pick(0.95)).toBeUndefined(); // Nightfall's foes use an art nine times in ten
  });
});
