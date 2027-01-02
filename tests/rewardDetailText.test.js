import { describe, expect, it } from 'vitest';
import { rewardDetailText } from '../src/ui/rewardDetailText.js';
import { getImbueStoneItems } from '../src/engine/ImbueSystem.js';
import { loadGameData } from './testData.js';

const gameData = loadGameData();
const poultice = { name: 'Poultice', type: 'Consumable', effect: 'heal', value: 10, uses: 3 };
const lines = (choice, item, data = gameData) => rewardDetailText(data, choice, item).split('\n');

describe('rewardDetailText', () => {
  it('has nothing to say about gold', () => {
    expect(rewardDetailText(gameData, { type: 'gold' }, null)).toBeNull();
  });

  it('a weapon: its type, its numbers and its special', () => {
    const lance = {
      name: 'Steel Lance',
      type: 'Lance',
      might: 12,
      hit: 70,
      crit: 0,
      weight: 9,
      range: 1,
      rankRequired: 'Prof',
      special: 'Strikes twice',
    };
    expect(lines({ type: 'weapon' }, lance)).toEqual([
      'Lance',
      'Mt 12  Hit 70  Crit 0',
      'Wt 9  Range 1  Needs Lance proficiency',
      '',
      'Strikes twice',
    ]);
    // The rank is said in words, never as the data's Prof / Mast code.
    expect(lines({ type: 'weapon' }, { ...lance, rankRequired: 'Mast' })[2]).toBe(
      'Wt 9  Range 1  Needs Lance Master rank',
    );
  });

  it('a staff: no Might, Hit or Crit, only what it costs to carry and what it does', () => {
    const heal = gameData.weapons.find((w) => w.name === 'Heal');
    expect(lines({ type: 'weapon' }, heal)).toEqual([
      'Staff',
      'Wt 1  Range 1  Needs Staff proficiency',
      '',
      'Heals MAG + 5 HP',
    ]);
  });

  it('a supply counts its uses, and a bundle says each copy has its own', () => {
    const one = lines({ type: 'consumable' }, poultice);
    expect(one[0]).toBe('Poultice');
    expect(one[1]).toContain('10 HP');
    expect(one).toContain('3 uses');
    expect(lines({ type: 'consumable', quantity: 3 }, poultice)).toContain('3 uses each');
  });

  it('a remedy says it cures as well as heals', () => {
    const remedy = { name: 'Remedy', type: 'Consumable', effect: 'cureHeal', value: 15, uses: 1 };
    const text = rewardDetailText(gameData, { type: 'consumable' }, remedy);
    expect(text).toContain('Cure conditions & restore 15 HP');
    expect(text).toContain('1 use');
  });

  it('a whetstone names the stat it forges, or that you choose it', () => {
    const stone = (forgeStat) => ({ name: 'Whetstone', type: 'Whetstone', forgeStat });
    expect(lines({ type: 'forge' }, stone('might'))).toContain('+1 Might to a weapon');
    expect(lines({ type: 'forge' }, stone('weight'))).toContain('-1 Weight on a weapon');
    expect(lines({ type: 'forge' }, stone('choice'))).toContain('Choose which stat to forge');
  });

  it('an imbuing stone says what it does and that a weapon holds one', () => {
    const prismatic = getImbueStoneItems(gameData.imbues).find((s) => s.imbueId === 'choice');
    const text = lines({ type: 'forge' }, prismatic);
    expect(text[0]).toBe(prismatic.name);
    expect(text).toContain('Pick a weapon, then one of six imbues');
    expect(text).toContain('One imbue per weapon');
  });

  it('an accessory lists its stats and its effect', () => {
    const ring = {
      name: 'Nullify Ring',
      type: 'Accessory',
      effects: { STR: 2 },
      combatEffects: { negateEffectiveness: true },
    };
    const text = rewardDetailText(gameData, { type: 'accessory' }, ring);
    expect(text).toContain('+2 STR');
    expect(text).toMatch(/Negates/);
  });

  it('a weapon art scroll says which weapons take the art and what it costs', () => {
    const art = {
      id: 'heavy-blade',
      name: 'Heavy Blade',
      weaponType: 'Sword',
      hpCost: 5,
      requiredRank: 'Prof',
      perTurnLimit: 1,
      perMapLimit: 3,
      description: 'A powerful overhead strike.',
      combatMods: { atkBonus: 8, hitBonus: -10 },
    };
    const scroll = {
      teachesWeaponArtId: 'heavy-blade',
      type: 'Scroll',
      name: 'Heavy Blade Scroll',
    };
    expect(lines({ type: 'weaponArtScroll' }, scroll, { weaponArts: { arts: [art] } })).toEqual([
      'Weapon art scroll: binds Heavy Blade to one Sword weapon for this run.',
      'Use: Roster → Skills → Bind to weapon. Kept until bound.',
      '',
      'Cost: 5 HP · 3 per battle · 1 per turn',
      'Effect: +8 Attack · -10 Hit',
      'Needs: Sword · Proficient',
      'A powerful overhead strike.',
    ]);
  });

  it('a skill scroll says what it teaches in words, never the trigger id', () => {
    const skill = {
      id: 'vantage',
      name: 'Forestall',
      description: 'Strike first when below 50% HP.',
      trigger: 'on-combat-start',
    };
    const scroll = { type: 'Scroll', skillId: 'vantage', name: 'Forestall Scroll' };
    const text = rewardDetailText({ skills: [skill] }, { type: 'skillScroll' }, scroll);
    expect(text).toContain('Skill scroll: teaches Forestall to one unit.');
    expect(text).toContain('Strike first when below 50% HP.');
    expect(text).toContain('Roster → Skills → Teach');
    expect(text).not.toContain('on-combat-start');
  });
});
