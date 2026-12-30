// The forecast table's effect rows (src/ui/forecastEffects.js): Thorns, the Briar Cloak, a drain,
// poison and a blow turned aside, on the side each happens to. Every number shown is checked
// against the resolved combat, all blows landing without a crit, so the table can't promise
// one thing and the fight do another.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { getCombatForecast, resolveCombat } from '../src/engine/Combat.js';
import { forecastLandedHits } from '../src/engine/ForecastHits.js';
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
const ctx = (atk = {}, art = null) => ({
  atkWeaponArtMods: art,
  atkMods: { ...mods(), ...atk },
  defMods: mods(),
  rollStrikeSkills: (s, dmg) => ({ modifiedDamage: dmg, activated: [] }),
  rollDefenseAffixes,
  affixData: data.affixes,
  skillsData: [],
});

function both(
  attacker,
  atkWeapon,
  defender,
  defWeapon,
  { distance = 1, atk = {}, art = null } = {},
) {
  const args = [attacker, atkWeapon, defender, defWeapon, distance, plain, plain];
  const forecast = getCombatForecast(...args, ctx(atk, art));
  vi.spyOn(Math, 'random').mockReturnValue(0.01);
  const result = resolveCombat(...args, ctx(atk, art));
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
    expect(rows[0].attacker.text).toBe(`Edric: −${thorns} HP a hit if it lands, never the last HP`);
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
    expect(forecastLandedHits(forecast).every((hit) => hit.heal === 0)).toBe(true);
    expect(shown).toEqual({});
  });

  // The hits of one exchange are not all alike (the outside review of 2026-12-30, finding 3).
  const fast = (extra = {}) => unit('Edric', { stats: { ...unit('x').stats, SPD: 20 }, ...extra });
  const shielded = (extra = {}) => unit('Foe', { affixes: ['shielded'], ...extra });
  it.each([
    ['one hit, turned aside', unit('Edric'), 'Namethief', shielded(), {}, null],
    ['two, the first turned aside', fast(), 'Namethief', shielded(), {}, '+15 HP, 2nd hit'],
    ['the shield already spent', fast(), 'Namethief', shielded({ _hitByPlayerThisPhase: true }), {}, '+15 HP a hit'], // prettier-ignore
    ['the last blow drains what was left', fast(), 'Namethief', unit('Foe', { currentHP: 20 }), {}, '+15, then +5 HP'], // prettier-ignore
    ['the first blow fells it', fast(), 'Namethief', unit('Foe', { currentHP: 4 }), {}, '+4 HP a hit'], // prettier-ignore
    ['a flat drain, the first turned aside', fast(), 'Iron Sword', shielded(), { drainPerHit: 1 }, '+1 HP, 2nd hit'], // prettier-ignore
    ['an accessory’s heal too', fast({ accessory: accessory("Vampire's Bloodshard") }), 'Iron Sword', shielded(), {}, `+${accessory("Vampire's Bloodshard").combatEffects.perHitHeal} HP, 2nd hit`], // prettier-ignore
    [
      'a twin blade’s four hits, the first turned aside',
      fast(),
      'Iron Sword',
      shielded(),
      { drainPerHit: 1, multiHit: { count: 3, damageMultiplier: 0.5 } },
      '+1 HP from 2nd hit',
    ],
    ['a drained foe drains back', fast(), 'Namethief', unit('Foe', { currentHP: 20 }), { foe: 'Namethief' }, null], // prettier-ignore
  ])('%s', (_name, hero, held, foe, { foe: foeWeapon = 'Iron Sword', ...atk }, says) => {
    const { shown, forecast, strikes, result } = both(hero, weapon(held), foe, weapon(foeWeapon), { atk }); // prettier-ignore
    // A foe felled before it could answer has hits only if the blow misses: nothing to compare.
    for (const side of ['attacker', 'defender'].filter(
      (s) => strikes(s).length || s === 'attacker',
    ))
      expect(forecastLandedHits(forecast, side).map((h) => [h.damage, h.heal])).toEqual(
        strikes(side).map((e) => [e.damage, e.heal]),
      );
    if (says) expect(shown.Drain).toEqual([says, null]);
    else if (foe.affixes.length) expect(shown.Drain).toBeUndefined();
    expect(result.events.length).toBeGreaterThan(0);
  });

  it('Thorns too: none from a blow the shield turned aside', () => {
    const { shown, strikes } = both(fast(), sword(), shielded({ affixes: ['shielded', 'thorns'] }), sword()); // prettier-ignore
    const [first, second] = strikes('attacker').map((e) => e.reflectDamage);
    expect(first).toBe(0);
    expect(shown.Thorns).toEqual([`−${second} HP, 2nd hit`, null]);
  });

  it('an art’s drain stops at its own strikes; a weapon’s goes on', () => {
    // Grave Hunger's shape: a full drain on the art's own strike, then a plain follow-up.
    const art = { drainPercent: 1, atkBonus: 3, activated: [{ id: 'weapon_art', name: 'Grave Hunger' }] }; // prettier-ignore
    const drainOf = (held, foe) => {
      const { shown, strikes, forecast } = both(fast(), weapon(held), foe, sword(), { art });
      const heals = strikes('attacker').map((e) => e.heal);
      expect(heals).toHaveLength(2);
      expect(forecastLandedHits(forecast).map((h) => h.heal)).toEqual(heals);
      vi.restoreAllMocks();
      return [shown.Drain?.[0], heals];
    };
    const [plainArt, [first]] = drainOf('Iron Sword', unit('Foe'));
    expect(plainArt).toBe(`+${first} HP, art hit`);
    const [weaponToo, [a, b]] = drainOf('Namethief', unit('Foe'));
    expect(weaponToo).toBe(`+${a}, then +${b} HP`);
    expect(b).toBeGreaterThan(0);
    // The shield eats the art's strike, and the plain one after it drains nothing.
    expect(drainOf('Iron Sword', shielded())).toEqual([undefined, [0, 0]]);
    expect(drainOf('Namethief', shielded())[0]).toBe(`+${b} HP, 2nd hit`);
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
