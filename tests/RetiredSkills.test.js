// A retired skill (skills.json `retired`: Stifle and Warded Advance) is taught, lent and granted
// by nothing a run can meet. The entry stays so a hero, a scroll or an accessory in an older save
// keeps working, and the Compendium lists it only for a save that has met it.
import { describe, expect, it } from 'vitest';
import { RECRUIT_SKILL_POOL } from '../src/utils/constants.js';
import { CompendiumOverlay, TAB_DEFS } from '../src/ui/CompendiumOverlay.js';
import { discoveryView } from '../src/engine/CompendiumDiscovery.js';
import { getSkillCombatMods } from '../src/engine/SkillSystem.js';
import { loadGameData } from './testData.js';

const gameData = loadGameData();
const retired = gameData.skills.filter((s) => s.retired === true);
const scrolls = gameData.weapons.filter((w) => retired.some((s) => s.id === w.skillId));

/** Every string anywhere inside `value`. */
function strings(value, out = new Set()) {
  if (typeof value === 'string') out.add(value);
  else if (value && typeof value === 'object') Object.values(value).forEach((v) => strings(v, out));
  return out;
}

describe('retired skills', () => {
  it('are Stifle and Warded Advance, each with a scroll older saves may hold', () => {
    expect(retired.map((s) => s.name).sort()).toEqual(['Stifle', 'Warded Advance']);
    expect(scrolls.map((w) => w.name).sort()).toEqual(['Stifle Scroll', 'Warded Advance Scroll']);
  });

  it('no loot, event, class, deed, upgrade, recruit or lord gives one', () => {
    const gone = [...retired.map((s) => s.id), ...scrolls.map((w) => w.name)];
    const giversOf = {
      lootTables: gameData.lootTables,
      events: gameData.events,
      classes: gameData.classes,
      deeds: gameData.deeds,
      metaUpgrades: gameData.metaUpgrades,
      recruits: gameData.recruits,
      lords: gameData.lords,
      enemies: gameData.enemies,
      accessories: gameData.accessories,
      recruitPool: RECRUIT_SKILL_POOL,
    };
    for (const [place, value] of Object.entries(giversOf)) {
      const held = strings(value);
      expect(held.size, place).toBeGreaterThan(0);
      for (const name of gone) expect(held.has(name), `${place} ${name}`).toBe(false);
    }
  });

  it('a hero who already knows one keeps its effect', () => {
    const hero = {
      skills: ['warding_blow'],
      stats: { HP: 20, SPD: 10 },
      currentHP: 20,
      faction: 'player',
    };
    const foe = { skills: [], stats: { HP: 20 }, currentHP: 20, faction: 'enemy' };
    expect(getSkillCombatMods(hero, foe, [], [], gameData.skills, null, true).resBonus).toBe(6);
  });

  it('the Compendium lists one only for a save that has met it', () => {
    const listed = (key, seen) => {
      const view = Object.create(CompendiumOverlay.prototype);
      view.gameData = gameData;
      view.searchQuery = '';
      view._discovery = discoveryView(seen);
      return view._getItemsForTab(TAB_DEFS.findIndex((t) => t.key === key)).map((i) => i.name);
    };
    expect(listed('skills', {})).not.toContain('Stifle');
    expect(listed('skills', {})).toContain('Defiant');
    expect(listed('skills', { skills: ['cancel'] })).toContain('Stifle');
    expect(listed('weapons', {})).not.toContain('Stifle Scroll');
    expect(listed('weapons', { items: ['Stifle Scroll'] })).toContain('Stifle Scroll');
  });
});
