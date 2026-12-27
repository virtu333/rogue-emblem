// The ice tomes, Hoarfrost and Deepwinter (docs/specs/ice-tomes.md): a hit leaves its foe a tile
// shorter of Move through its next turn. What would hurt a player: a slow that ends before the
// walk it was meant to shorten, one that never ends or takes Move for good, two that add up to a
// foe pinned in place, and a foe that carries one of these against the army.
import { describe, expect, it, vi } from 'vitest';
import { moveAfterSlow, moveLostToSlow, slowForecast, slowUnit } from '../src/engine/MoveSlow.js';
import { applyTimedBuffEntry, expireTimedBuffs } from '../src/engine/TimedWeaponArtBuffs.js';
import { getCombatForecast } from '../src/engine/Combat.js';
import { statusDescriptions } from '../src/engine/BattleInformation.js';
import { createRemains } from '../src/engine/ZombieRemains.js';
import { serializeUnit } from '../src/engine/UnitSerialization.js';
import { getWeaponByTier } from '../src/engine/UnitManager.js';
import { epicKeywordTags, validateWeaponRules } from '../src/engine/EpicWeapons.js';
import { fxFamilyIdForWeapon } from '../src/art/combatFx/fxFamilies.js';
import { forecastNotes } from '../src/ui/forecastDisplay.js';
import { attachSlowBadges } from '../src/ui/SlowBadges.js';
import { loadGameData } from './testData.js';

const data = loadGameData();
const tome = (name) => structuredClone(data.weapons.find((w) => w.name === name));
const ICE = ['Hoarfrost', 'Deepwinter'];

function unit(faction, mov = 5, extra = {}) {
  return {
    name: faction,
    faction,
    className: 'Soldier',
    moveType: 'Infantry',
    level: 5,
    col: 0,
    row: 0,
    currentHP: 30,
    mov,
    stats: { HP: 30, STR: 5, MAG: 8, SKL: 8, SPD: 5, DEF: 4, RES: 3, LCK: 4, MOV: mov },
    skills: [],
    affixes: [],
    inventory: [],
    weapon: null,
    proficiencies: [{ type: 'Tome', rank: 'Prof' }],
    ...extra,
  };
}
const mage = () => unit('player');
const slow = (foe, turn, initiated = true, source = mage()) =>
  slowUnit(foe, { mov: -1, source, initiated, turn });
const moveOf = (u) => [u.stats.MOV, u.mov];

describe('how long the slow lasts', () => {
  it('a hit in the player phase shortens the enemy phase that follows, and only that one', () => {
    const foe = unit('enemy');
    expect(slow(foe, 3)).toBe(true);
    expect(moveOf(foe)).toEqual([4, 4]);
    expireTimedBuffs([foe], 'enemy', 3);
    expect(moveOf(foe)).toEqual([4, 4]);
    expireTimedBuffs([foe], 'player', 4);
    expect(moveOf(foe)).toEqual([5, 5]);
    expect(foe).not.toHaveProperty('_battleTimedWeaponArtBuffs');
  });

  it("a counter lands in the foe's own phase, so it shortens the next one", () => {
    const foe = unit('enemy');
    slow(foe, 3, false);
    expireTimedBuffs([foe], 'player', 4);
    expireTimedBuffs([foe], 'enemy', 4);
    expect(moveOf(foe)).toEqual([4, 4]);
    expireTimedBuffs([foe], 'player', 5);
    expect(moveOf(foe)).toEqual([5, 5]);
  });

  it('a second hit starts it again and takes no more', () => {
    const foe = unit('enemy');
    slow(foe, 3, false);
    slow(foe, 4);
    slow(foe, 4);
    expect(moveOf(foe)).toEqual([4, 4]);
    expireTimedBuffs([foe], 'player', 5);
    expect(moveOf(foe)).toEqual([5, 5]);
  });
});

describe('what the slow does to', () => {
  it('a foe with 2, 1 and no Move: never below 1, and nothing is owed back wrongly', () => {
    const two = unit('enemy', 2);
    expect(slow(two, 1)).toBe(true);
    expect(two.stats.MOV).toBe(1);
    const one = unit('enemy', 1);
    expect(slow(one, 1)).toBe(false);
    const limb = unit('enemy', 0);
    expect(slow(limb, 1)).toBe(false);
    expireTimedBuffs([two, one, limb], 'player', 2);
    expect([two, one, limb].map((u) => u.stats.MOV)).toEqual([2, 1, 0]);
  });

  it('a cut deeper than the Move a foe has: it gets back only what it lost', () => {
    const foe = unit('enemy', 2);
    slowUnit(foe, { mov: -3, source: mage(), initiated: true, turn: 1 });
    expect(foe.stats.MOV).toBe(1);
    expireTimedBuffs([foe], 'player', 2);
    expect(moveOf(foe)).toEqual([2, 2]);
  });

  it('bodies that never walk, and a foe whose accessory turns statuses aside: nothing', () => {
    const entity = unit('enemy', 5, { isEntity: true });
    const warded = unit('enemy', 5, { accessory: { combatEffects: { statusImmunity: true } } });
    for (const foe of [entity, warded]) {
      expect(moveAfterSlow(foe, -1)).toBe(null);
      expect(slow(foe, 1)).toBe(false);
      expect(foe.stats.MOV).toBe(5);
    }
  });

  it('a boss: the same as anyone', () => {
    const boss = unit('enemy', 6, { isBoss: true });
    slow(boss, 1);
    expect(boss.stats.MOV).toBe(5);
  });

  it('a foe Holder of the Breach already slowed by 2: the deeper cut alone counts', () => {
    const foe = unit('enemy');
    slow(foe, 2, false); // ends at the player phase of turn 4
    applyTimedBuffEntry(foe, {
      key: 'breach',
      sourceFaction: 'player',
      expiryPhase: 'player',
      expiryTurn: 3,
      stats: { MOV: -2 }, // prettier-ignore
    });
    expect(foe.stats.MOV).toBe(3);
    expect(moveLostToSlow(foe)).toBe(2);
    expect(slowForecast(tome('Hoarfrost'), foe)).toEqual({ from: 3, to: 3 });
    expireTimedBuffs([foe], 'player', 3);
    expect(foe.stats.MOV).toBe(4);
    expireTimedBuffs([foe], 'player', 4);
    expect(foe.stats.MOV).toBe(5);
  });

  it('a foe with a Move buff: both count', () => {
    const foe = unit('enemy');
    applyTimedBuffEntry(foe, {
      key: 'rally',
      sourceFaction: 'enemy',
      expiryPhase: 'enemy',
      expiryTurn: 4,
      stats: { MOV: 2 }, // prettier-ignore
    });
    slow(foe, 2);
    expect(foe.stats.MOV).toBe(6);
    expireTimedBuffs([foe], 'player', 3);
    expect(foe.stats.MOV).toBe(7);
    expireTimedBuffs([foe], 'enemy', 4);
    expect(foe.stats.MOV).toBe(5);
  });
});

describe('the slow never outlives its turn in a copy of the unit', () => {
  it('a slowed Zombie rises with the Move it had', () => {
    const zombie = unit('enemy', 4, { className: 'Zombie' });
    slow(zombie, 2);
    const { snapshot: remains } = createRemains(zombie, { col: 1, row: 1 });
    expect(remains.stats.MOV).toBe(4);
    expect(remains.mov).toBe(4);
  });

  it('a unit saved after the battle has its whole Move', () => {
    const hero = unit('player');
    slow(hero, 2, true, unit('enemy'));
    expect(hero.stats.MOV).toBe(4);
    const saved = serializeUnit(hero);
    expect([saved.stats.MOV, saved.mov]).toEqual([5, 5]);
  });
});

describe('what the player is told', () => {
  const forecast = (foe, name = 'Hoarfrost') =>
    getCombatForecast(mage(), tome(name), foe, null, 2, null, null, null);

  it("the forecast shows the foe's Move before and after, on the foe's side", () => {
    const shown = forecast(unit('enemy'));
    expect(forecastNotes(shown, false, 30).join(' ')).toMatch(/5 → 4 Move/);
    expect(forecastNotes(shown, true, 30).join(' ')).not.toMatch(/Move/);
    expect(forecastNotes(forecast(unit('enemy'), 'Fire'), false, 30).join(' ')).not.toMatch(/Move/);
    const entity = unit('enemy', 5, { isEntity: true });
    expect(forecastNotes(forecast(entity), false, 30).join(' ')).not.toMatch(/Move/);
  });

  it('a slowed unit says so while it lasts', () => {
    const foe = unit('enemy');
    expect(statusDescriptions(foe)).toEqual([]);
    slow(foe, 1);
    expect(statusDescriptions(foe).join()).toMatch(/Slowed · −1 Move/);
    expireTimedBuffs([foe], 'player', 2);
    expect(statusDescriptions(foe)).toEqual([]);
  });
});

describe('the two tomes', () => {
  it('are weaker than the fire tome of their tier and wear the slow as a tag', () => {
    for (const [name, fire] of [
      ['Hoarfrost', 'Wildfire'],
      ['Deepwinter', 'Conflagration'],
    ]) {
      const ice = tome(name);
      expect(ice.tier).toBe(tome(fire).tier);
      expect(ice.might).toBeLessThan(tome(fire).might);
      expect(epicKeywordTags(ice).map((t) => t.text)).toContain('−1 Move on hit');
      expect(validateWeaponRules(ice)).toEqual([]);
      expect(fxFamilyIdForWeapon(ice)).toBe('ice');
    }
  });

  it('refuse a slow that would give Move', () => {
    const bad = tome('Hoarfrost');
    bad.rules = [{ kind: 'afterCombat', effect: 'slow', mov: 1 }];
    expect(validateWeaponRules(bad)).not.toEqual([]);
  });

  it('are never handed to a foe or a recruit', () => {
    for (const tier of ['Iron', 'Steel', 'Silver'])
      for (let i = 0; i < 60; i++)
        expect(ICE).not.toContain(
          getWeaponByTier([{ type: 'Tome', rank: 'Mast' }], data.weapons, tier)?.name,
        );
  });

  it('are found: Hoarfrost in Acts I and II, Deepwinter in Acts III and IV', () => {
    const acts = (name) =>
      Object.keys(data.lootTables).filter((act) => data.lootTables[act].weapons?.includes(name));
    expect(acts('Hoarfrost')).toEqual(['act1', 'act2']);
    expect(acts('Deepwinter')).toEqual(['act3', 'act4']);
  });
});

describe('the badge on the map', () => {
  function board() {
    const handlers = {};
    const seen = { all: true };
    const scene = {
      grid: { fogEnabled: true, isVisible: () => seen.all, isRevealed: () => seen.all },
      enemyUnits: [],
      playerUnits: [],
      npcUnits: [],
      events: {
        on: (name, fn) => (handlers[name] = fn),
        once: () => {},
        off: (name) => delete handlers[name],
      },
      _addConditionIcon: vi.fn((u, id) => {
        const icon = { visible: true, setVisible: (v) => (icon.visible = v) };
        (u._conditionIcons ||= {})[id] = icon;
      }),
      _removeConditionIcon: vi.fn((u, id) => delete u._conditionIcons[id]),
    };
    attachSlowBadges(scene);
    const foe = unit('enemy', 5, { graphic: {} });
    scene.enemyUnits.push(foe);
    return { scene, foe, seen, frame: () => handlers.postupdate?.() };
  }

  it('comes with the slow, is drawn once, and goes with it', () => {
    const { scene, foe, frame } = board();
    frame();
    expect(foe._conditionIcons).toBeUndefined();
    slow(foe, 1);
    frame();
    frame();
    expect(foe._conditionIcons.slow).toBeTruthy();
    expect(scene._addConditionIcon).toHaveBeenCalledTimes(1);
    expireTimedBuffs([foe], 'player', 2);
    frame();
    expect(foe._conditionIcons.slow).toBeUndefined();
  });

  it('never gives away a foe the fog hides', () => {
    const { foe, seen, frame } = board();
    slow(foe, 1);
    seen.all = false;
    frame();
    expect(foe._conditionIcons.slow.visible).toBe(false);
    seen.all = true;
    frame();
    expect(foe._conditionIcons.slow.visible).toBe(true);
  });

  it('a unit with no sprite asks for nothing, and a failed badge leaves the battle alone', () => {
    const { scene, foe, frame } = board();
    slow(foe, 1);
    delete foe.graphic;
    frame();
    expect(scene._addConditionIcon).not.toHaveBeenCalled();
    foe.graphic = {};
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    scene._addConditionIcon = vi.fn(() => {
      throw new Error('no texture');
    });
    expect(() => (frame(), frame())).not.toThrow();
    expect(scene._addConditionIcon).toHaveBeenCalledTimes(1);
    vi.restoreAllMocks();
  });
});
