// The forecast table's effect rows (src/ui/forecastEffects.js): Thorns, the Briar Cloak, a drain,
// poison and a blow turned aside, on the side each happens to. Every number shown is checked
// against the resolved combat, all blows landing without a crit, so the table can't promise
// one thing and the fight do another.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { getCombatForecast, resolveCombat } from '../src/engine/Combat.js';
import { rollDefenseAffixes } from '../src/engine/AffixSystem.js';
import { applyCondition } from '../src/engine/StatusConditionSystem.js';
import { forecastNotes } from '../src/ui/forecastDisplay.js';
import { forecastEffectRows } from '../src/ui/forecastEffects.js';
import { loadGameData } from './testData.js';

const data = loadGameData();
const plain = { name: 'Plain', avoidBonus: 0, defBonus: 0 };
afterEach(() => vi.restoreAllMocks());

const weapon = (name) => ({ ...structuredClone(data.weapons.find((w) => w.name === name)), hit: 100, crit: 0, weight: 0 }); // prettier-ignore
const accessory = (name) => structuredClone(data.accessories.find((a) => a.name === name));
const sword = weapon.bind(null, 'Iron Sword');
const unit = (name, extra = {}) => ({
  name,
  faction: 'player',
  className: 'Myrmidon',
  stats: { HP: 60, STR: 12, MAG: 12, SKL: 0, SPD: 5, DEF: 5, RES: 5, LCK: 0, MOV: 5 },
  currentHP: 40,
  skills: [],
  affixes: [],
  proficiencies: [{ type: 'Sword', rank: 'Prof' }],
  ...extra,
});
const mods = () => ({ hitBonus: 0, avoidBonus: 0, critBonus: 0, atkBonus: 0, defBonus: 0, resBonus: 0, activated: [] }); // prettier-ignore
const ctx = (atk = {}) => ({
  atkMods: { ...mods(), ...atk },
  defMods: mods(),
  rollStrikeSkills: (s, dmg) => ({ modifiedDamage: dmg, activated: [] }),
  rollDefenseAffixes,
  affixData: data.affixes,
  skillsData: [],
});

function both(attacker, atkWeapon, defender, defWeapon, { distance = 1, atk = {} } = {}) {
  const args = [attacker, atkWeapon, defender, defWeapon, distance, plain, plain];
  const forecast = getCombatForecast(...args, ctx(atk));
  vi.spyOn(Math, 'random').mockReturnValue(0.01);
  const result = resolveCombat(...args, ctx(atk));
  const strikes = (side) =>
    result.events.filter((e) => e.type === 'strike' && e.attackerSide === side && !e.miss);
  const rows = forecastEffectRows(forecast, data.affixes);
  const shown = Object.fromEntries(
    rows.map((r) => [r.name, [r.attacker?.value ?? null, r.defender?.value ?? null]]),
  );
  return { forecast, result, strikes, rows, shown };
}

describe("the forecast's effect rows", () => {
  it('a plain exchange has none', () => {
    expect(both(unit('Edric'), sword(), unit('Foe'), sword()).rows).toEqual([]);
  });

  it('Thorns and the Briar Cloak: what each landed hit costs its striker, on their side', () => {
    const foe = unit('Foe', { affixes: ['thorns'], accessory: accessory('Briar Cloak') });
    const { rows, shown, strikes } = both(unit('Edric'), sword(), foe, sword());
    const reflected = strikes('attacker')[0].reflectDamage;
    const [thorns, briar] = ['Thorns', 'Briar Cloak'].map((n) => Number(shown[n][0].match(/\d+/)));
    expect(thorns).toBeGreaterThan(0);
    expect(briar).toBeGreaterThan(0);
    expect(thorns + briar).toBe(reflected);
    expect(shown.Thorns).toEqual([`−${thorns} HP a hit`, null]);
    expect(rows[0].attacker.tone).toBe('loss');
    expect(rows[0].attacker.text).toBe(
      `Edric loses ${thorns} HP for each hit that lands, never the last HP`,
    );
  });

  it('a drain shows what a landed hit gives back, from a weapon, an art or an accessory', () => {
    const shard = accessory("Vampire's Bloodshard");
    for (const [hero, held, atk] of [
      [unit('Edric'), weapon('Namethief'), {}],
      [unit('Edric'), sword(), { drainPercent: 0.5 }],
      [unit('Edric'), sword(), { drainPercent: 0.5, drainMaxPerHit: 2 }],
      [unit('Edric'), sword(), { drainPerHit: 1 }],
      [unit('Edric', { accessory: shard }), sword(), { drainPercent: 0.5 }],
    ]) {
      const { shown, strikes } = both(hero, held, unit('Foe'), sword(), { atk });
      const healed = strikes('attacker')[0].heal;
      expect(healed).toBeGreaterThan(0);
      expect(shown).toEqual({ Drain: [`+${healed} HP a hit`, null] });
      vi.restoreAllMocks();
    }
  });

  it('no drain for a Wounded striker, as none comes', () => {
    const hero = unit('Edric');
    applyCondition(hero, 'wounded', 2, { recoveryChance: 0 });
    const held = weapon('Namethief');
    const { shown, strikes, forecast } = both(hero, held, unit('Foe'), sword());
    expect(strikes('attacker')[0].heal ?? 0).toBe(0);
    expect(forecast.attacker.healPerHit).toBeUndefined();
    expect(shown).toEqual({});
  });

  it('poison stands on the side it takes from, even one that cannot answer', () => {
    const far = both(unit('Edric'), weapon('Adder Bow'), unit('Foe'), sword(), { distance: 2 });
    expect(far.forecast.defender.canCounter).toBe(false);
    expect(far.shown).toEqual({ Poison: [null, `−${far.result.poisonDamage} HP after`] });
    const back = both(unit('Edric'), sword(), unit('Foe'), weapon('Adder Blade'));
    expect(back.shown).toEqual({ Poison: ['−5 HP after', null] });
    // Out of its reach, the foe's blade poisons nobody.
    const safe = both(unit('Edric'), weapon('Iron Bow'), unit('Foe'), weapon('Adder Blade'), { distance: 2 }); // prettier-ignore
    expect(safe.shown).toEqual({});
  });

  it("a Shielded foe and a ready Warden's Buckler: the striker's first hit", () => {
    const foe = unit('Foe', { affixes: ['shielded'] });
    const hero = unit('Edric', { accessory: accessory("Warden's Buckler") });
    const { shown, strikes } = both(hero, sword(), foe, sword());
    expect(strikes('attacker')[0].damage).toBe(0);
    expect(strikes('defender')[0].damage).toBe(1);
    expect(shown).toEqual({
      "Warden's Buckler": [null, 'first hit 1'],
      Shielded: ['first hit 0', null],
    });
  });

  it("a Toxic foe's after-combat blow is on the side it hits", () => {
    const foe = unit('Foe', { affixes: ['venomous'] });
    expect(both(unit('Edric'), sword(), foe, sword()).shown).toEqual({
      Toxic: ['−5 HP after', null],
    });
  });

  it('the notes leave out what the table says, and still say it where there is no table', () => {
    const foe = unit('Foe', { affixes: ['thorns'] });
    const { forecast } = both(unit('Edric'), weapon('Adder Blade'), foe, sword());
    const says = (options) =>
      [true, false].flatMap((side) => forecastNotes(forecast, side, 40, null, options)).join(' | ');
    expect(says()).toMatch(/Thorns: −\d+ HP per hit landed/);
    expect(says()).toMatch(/Poison: −5 HP after combat if hit/);
    expect(says({ tabled: true })).not.toMatch(/Thorns|Poison/);
  });
});
