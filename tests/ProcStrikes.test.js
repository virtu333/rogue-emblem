// What a proc does to the blow it rides on (Combat.PROC_STRIKES) and what a drain gives back.
// Ways this goes wrong: a proc adds to a blow that a wall already floored at 0, so it lands for
// less than its words say; a critical hit, a multi-hit split or a counter forgets the proc; a
// proc lands for less than the plain blow; a drain heals for a blow the foe never felt.
// Worked by hand from the formulas in CLAUDE.md. Might: Iron Lance 6, Iron Sword 5, Glimmer 4,
// Steel Lance 9. SKL 100+ procs every time on a roll of 50; LCK 99 is never crit.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { mergeCombatMods, resolveCombat } from '../src/engine/Combat.js';
import {
  checkAstra,
  getSkillCombatMods,
  rollDefenseSkills,
  rollStrikeSkills,
} from '../src/engine/SkillSystem.js';
import { loadGameData } from './testData.js';

const data = loadGameData();
const named = (list, name) => structuredClone(list.find((item) => item.name === name));
const weapon = (name) => named(data.weapons, name);

function unit(faction, stats, weaponName, over = {}) {
  const held = weapon(weaponName);
  return {
    name: faction,
    faction,
    className: 'Test',
    moveType: 'Infantry',
    col: faction === 'enemy' ? 1 : 0,
    row: 0,
    level: 5,
    stats: { HP: 90, STR: 0, MAG: 0, SKL: 200, SPD: 10, DEF: 0, RES: 0, LCK: 0, MOV: 5, ...stats },
    currentHP: 60,
    weaponRank: 'Prof',
    proficiencies: [],
    weapon: held,
    inventory: [held],
    skills: [],
    accessory: null,
    ...over,
  };
}
const ally = (stats, held, over) => unit('player', stats, held, over);
const foe = (stats, held = 'Iron Lance', over = {}) => unit('enemy', { LCK: 99, ...stats }, held, over); // prettier-ignore

/** The strikes the attacker lands, with every dice roll at 50. */
function strikes(attacker, defender, artMods = null) {
  vi.spyOn(Math, 'random').mockReturnValue(0.5);
  const modsOf = (self, other, initiating) =>
    getSkillCombatMods(self, other, [self], [other], data.skills, null, initiating, data.affixes, {
      classesData: data.classes,
      traitsData: data.traits,
    });
  const atkMods = modsOf(attacker, defender, true);
  const ctx = {
    atkMods: artMods ? mergeCombatMods(atkMods, artMods) : atkMods,
    defMods: modsOf(defender, attacker, false),
    rollStrikeSkills,
    rollDefenseSkills,
    checkAstra,
    skillsData: data.skills,
  };
  return resolveCombat(attacker, attacker.weapon, defender, defender.weapon, 1, null, null, ctx)
    .events.filter((e) => e.type === 'strike' && e.attackerSide === 'attacker'); // prettier-ignore
}
const damages = (...args) => strikes(...args).map((hit) => hit.damage);
afterEach(() => vi.restoreAllMocks());

describe('a proc that changes the defence', () => {
  it('Seraph Strike meets the lower stat, behind a wall of the other: 10 + 6 - 5', () => {
    const attacker = ally({ STR: 10 }, 'Iron Lance', { skills: ['seraph_strike'] });
    expect(damages(attacker, foe({ DEF: 30, RES: 5 }))).toEqual([11]);
  });

  it('Immolation leaves out RES however high it is: 10 + 4', () => {
    const attacker = ally({ MAG: 10 }, 'Glimmer', { skills: ['flare'] });
    expect(damages(attacker, foe({ RES: 30 }))).toEqual([14]);
  });

  it('Immolation with a blade has no RES to leave out: 20 + 5 - 5', () => {
    const attacker = ally({ STR: 20 }, 'Iron Sword', { skills: ['flare'] });
    expect(damages(attacker, foe({ DEF: 5, RES: 20 }, 'Iron Sword'))).toEqual([20]);
  });

  it('a critical Immolation is three times the whole blow: 3 x (10 + 4)', () => {
    const attacker = ally({ MAG: 10 }, 'Glimmer', { skills: ['flare'] });
    const [hit] = strikes(attacker, foe({ RES: 10, LCK: 0 }));
    expect([hit.isCrit, hit.damage]).toEqual([true, 42]);
  });

  it('Constellation splits it five ways: floor((10 + 4) / 2) each', () => {
    const attacker = ally({ MAG: 10 }, 'Glimmer', { skills: ['flare', 'astra'] });
    expect(damages(attacker, foe({ RES: 9 }))).toEqual([7, 7, 7, 7, 7]);
  });

  it('a counter of it lands the same: 10 + 4', () => {
    const healer = foe({ MAG: 10, LCK: 99 }, 'Glimmer', { skills: ['flare'] });
    vi.spyOn(Math, 'random').mockReturnValue(0.5);
    const attacker = ally({ STR: 1, LCK: 99, RES: 30 }, 'Iron Sword');
    const ctx = { rollStrikeSkills, rollDefenseSkills, checkAstra, skillsData: data.skills };
    const counter =
      resolveCombat(attacker, attacker.weapon, healer, healer.weapon, 1, null, null, ctx) // prettier-ignore
        .events.find((e) => e.type === 'strike' && e.attackerSide === 'defender');
    expect(counter.damage).toBe(14);
  });

  // 5 STR + 9 against DEF 40 floors at 0; the art adds floor(0.3 x 40) = 12. Umbra halves DEF to
  // 20: still 0, and the art's share of 20 is only 6.
  it('never lands for less than the plain blow, as Lunar Brace under Umbra would', () => {
    const lunarBrace = data.weaponArts.arts.find((art) => art.id === 'lance_lunar_brace');
    const attacker = ally({ STR: 5 }, 'Steel Lance', { skills: ['luna'] });
    expect(damages(attacker, foe({ DEF: 40 }, 'Iron Lance'), lunarBrace.combatMods)).toEqual([12]);
  });
});

describe('a drain gives back a share of the damage dealt', () => {
  it('Immolation all of it: 20 + 4', () => {
    const [hit] = strikes(ally({ MAG: 20 }, 'Glimmer', { skills: ['flare'] }), foe({ RES: 8 }));
    expect([hit.damage, hit.heal]).toEqual([24, 24]);
  });

  it("Drain at most what a Warden's Buckler let through", () => {
    const attacker = ally({ STR: 30 }, 'Iron Sword', { skills: ['drain'] });
    const buckler = { accessory: named(data.accessories, "Warden's Buckler") };
    const [hit] = strikes(attacker, foe({ SPD: 0 }, 'Iron Bow', buckler));
    expect([hit.damage, hit.heal]).toEqual([1, 1]);
  });

  it('Drain nothing on a blow that dealt nothing', () => {
    const attacker = ally({ STR: 1 }, 'Iron Sword', { skills: ['drain'] });
    const [hit] = strikes(attacker, foe({ DEF: 50 }, 'Iron Bow'));
    expect([hit.damage, hit.heal]).toEqual([0, 0]);
  });
});
