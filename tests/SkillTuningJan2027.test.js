// The skill and axe art numbers the owner set in January 2027 (docs/specs/balance-2027-01.md), as a
// fight reads them.
import { describe, expect, it, afterEach, vi } from 'vitest';
import {
  getActivationChance,
  getSkillCombatMods,
  rollDefenseSkills,
} from '../src/engine/SkillSystem.js';
import { getCombatForecast } from '../src/engine/Combat.js';
import { createLordUnit } from '../src/engine/UnitManager.js';
import { getWeaponArtCombatMods } from '../src/engine/WeaponArtSystem.js';
import { loadGameData } from './testData.js';

const data = loadGameData();
afterEach(() => vi.restoreAllMocks());

const unit = (skills, stats = {}) => ({
  name: 'Hero',
  faction: 'player',
  skills,
  stats: { HP: 20, STR: 5, MAG: 5, SKL: 10, SPD: 10, DEF: 5, RES: 5, LCK: 5, ...stats },
  currentHP: 20,
});
const foe = () => ({ ...unit([]), name: 'Foe', faction: 'enemy' });
const mods = (skillId, attacking) =>
  getSkillCombatMods(unit([skillId]), foe(), [], [], data.skills, null, attacking);

describe('Spellward', () => {
  it('halves magic at twice Skill plus 20, never over 100', () => {
    const { activation } = data.skills.find((s) => s.id === 'aegis');
    expect(getActivationChance(unit([], { SKL: 10 }), activation)).toBe(40);
    expect(getActivationChance(unit([], { SKL: 18 }), activation)).toBe(56);
    expect(getActivationChance(unit([], { SKL: 45 }), activation)).toBe(100);
  });

  it('at 10 Skill a roll of 39 halves the spell, 40 does not, and a blade is never halved', () => {
    const hit = (roll, physical) => {
      vi.spyOn(Math, 'random').mockReturnValue(roll / 100);
      return rollDefenseSkills(unit(['aegis']), 15, physical, data.skills).modifiedDamage;
    };
    expect(hit(39, false)).toBe(7);
    expect(hit(40, false)).toBe(15);
    expect(hit(0, true)).toBe(15);
  });
});

describe('the others', () => {
  it('Unyielding gives 1 Defense and Resistance at all times and still stops a double', () => {
    for (const attacking of [true, false])
      expect(mods('unyielding', attacking)).toMatchObject({
        defBonus: 1,
        resBonus: 1,
        preventEnemyDouble: true,
      });
  });

  it('Juggernaut adds 2 damage whoever started the fight', () => {
    for (const attacking of [true, false]) expect(mods('colossus', attacking).atkBonus).toBe(2);
  });

  it('Astrid starts with 10 Speed', () => {
    const lord = data.lords.find((l) => l.name === 'Astrid');
    const cls = data.classes.find((c) => c.name === lord.class);
    expect(createLordUnit(lord, cls, data.weapons).stats.SPD).toBe(10);
  });
});

describe('the two axe arts', () => {
  const swing = (weaponName, artId) => {
    const fighter = (faction, stats) => ({
      ...unit([], stats),
      faction,
      currentHP: 30,
      weapon: data.weapons.find((w) => w.name === (faction === 'player' ? weaponName : 'Iron Axe')),
      inventory: [],
      proficiencies: [{ type: 'Axe', rank: 'Prof' }],
      moveType: 'Infantry',
    });
    const hero = fighter('player', { HP: 30, STR: 10, DEF: 5 });
    const enemy = fighter('enemy', { HP: 30, STR: 12, SPD: 12, DEF: 6 });
    const plain = data.terrain.find((t) => t.name === 'Plain');
    const art = data.weaponArts.arts.find((a) => a.id === artId);
    return getCombatForecast(hero, hero.weapon, enemy, enemy.weapon, 1, plain, plain, {
      atkWeaponArtMods: getWeaponArtCombatMods(art),
    });
  };

  it('Gamble adds 10 Attack for 15 Hit', () => {
    // 10 STR + 7 Might + 10 - 6 DEF; 80 + 20 + 5 - 15, less 29 Avoid.
    expect(swing('Iron Axe', 'axe_gamble').attacker).toMatchObject({ damage: 21, hit: 61 });
  });

  it('Shieldwall Strike adds 4 Attack and still halves the answer', () => {
    // 10 STR + 13 Might + 4 - 6 DEF. The answer is 12 STR + 7 Might - 5 DEF = 14, halved.
    const fight = swing('Silver Axe', 'axe_pavise_strike');
    expect(fight.attacker.damage).toBe(21);
    expect(fight.defender.damage).toBe(7);
  });
});
