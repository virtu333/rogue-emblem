import { describe, it, expect, vi, beforeEach } from 'vitest';
import { loadGameData } from './testData.js';
import { rollAndApplyLordTrait } from '../src/engine/TraitSystem.js';
import { RunManager } from '../src/engine/RunManager.js';
import { MetaProgressionManager } from '../src/engine/MetaProgressionManager.js';
import { createSeededRng } from '../src/engine/BlessingEngine.js';
import { createFakeStorage } from './helpers/fakeStorage.js';
const data = loadGameData();
let storage;
beforeEach(() => {
  storage = createFakeStorage();
  vi.stubGlobal('localStorage', storage);
});
function lord() {
  return {
    isLord: true,
    stats: { HP: 20, STR: 5, MAG: 2, DEF: 3 },
    currentHP: 20,
    growths: { HP: 50, SPD: 30 },
    proficiencies: [{ type: 'Sword', rank: 'Prof' }],
  };
}
describe('lord trait creation', () => {
  it('rolls exactly one eligible trait with deterministic seeded outcomes', () => {
    for (let seed = 0; seed < 100; seed++) {
      const a = lord(),
        b = lord();
      rollAndApplyLordTrait(a, data.traits, createSeededRng(seed));
      rollAndApplyLordTrait(b, data.traits, createSeededRng(seed));
      expect(a).toEqual(b);
      expect(a.traits).toHaveLength(1);
      expect(['lazy', 'reckless', 'clever', 'lone_wolf', 'slow_oath']).not.toContain(a.traits[0]);
      expect(data.traits.find((t) => t.id === a.traits[0]).retired).toBeFalsy();
    }
  });
  it('stacks a creation modifier once after meta bonuses and persists it without reapplication', () => {
    const gameData = structuredClone(data);
    gameData.traits = [data.traits.find((t) => t.id === 'nimble')];
    const run = new RunManager(gameData);
    run.metaEffects = { lordStatBonuses: { SPD: 2 }, lordGrowthBonuses: { HP: 5 } };
    run.startRun({ runSeed: 77, applyBlessingsAtStart: false });
    const bare = new RunManager({ ...gameData, traits: [] });
    bare.metaEffects = { lordStatBonuses: { SPD: 2 }, lordGrowthBonuses: { HP: 5 } };
    bare.startRun({ runSeed: 77, applyBlessingsAtStart: false });
    for (const unit of run.roster.filter((u) => u.isLord)) {
      expect(unit.traits).toEqual(['nimble']);
      const plain = bare.roster.find((u) => u.name === unit.name);
      // Meta +2 is in both; the trait adds exactly +1 Spd on top.
      expect(unit.stats.SPD).toBe(plain.stats.SPD + 1);
    }
    const serialized = JSON.parse(JSON.stringify(run.toJSON()));
    const restored = RunManager.fromJSON(serialized, gameData);
    expect(restored.roster.map((u) => [u.traits, u.stats, u.growths])).toEqual(
      run.roster.map((u) => [u.traits, u.stats, u.growths]),
    );
    const unit = restored.roster[0],
      before = structuredClone(unit.stats);
    rollAndApplyLordTrait(unit, data.traits, () => 0);
    expect(unit.stats).toEqual(before);
  });
  it('applies to newly joining third lords without replacing an existing trait', () => {
    const run = new RunManager({ ...data, traits: [data.traits.find((t) => t.id === 'hardy')] });
    const unit = lord();
    run.resolveThirdLord(unit);
    expect(unit.traits).toEqual(['hardy']);
    expect(unit.stats.HP).toBe(23);
  });
});
describe('advanced starting-skill unlocks', () => {
  it.each(['pavise', 'aegis', 'renewal'])(
    'sells %s without a victory, charges currency, persists and applies an assigned slot',
    (skill) => {
      const meta = new MetaProgressionManager(data.metaUpgrades, 'test-meta');
      meta.totalValor = 2000;
      meta.totalSupply = 2000;
      expect(meta.hasMilestone('beatGame')).toBe(false);
      expect(meta.purchaseUpgrade(`unlock_${skill}`)).toBe(true);
      expect(meta.totalValor).toBe(1500);
      expect(meta.assignSkill('Edric', skill)).toBe(true);
      expect(meta.assignSkill('Edric', 'sol')).toBe(false);
      const restored = new MetaProgressionManager(data.metaUpgrades, 'test-meta');
      expect(restored.getUnlockedSkills()).toContain(skill);
      const run = new RunManager(data);
      run.metaEffects = restored.getActiveEffects();
      run.startRun({ runSeed: 8, applyBlessingsAtStart: false });
      expect(run.roster.find((u) => u.name === 'Edric').skills).toContain(skill);
    },
  );
  it('keeps the reduced supply progression total within the prior ceiling', () => {
    // The MAG/LCK stat tracks (added 2026-09-27) are new content priced on
    // their own; the ceiling guards everything that existed before them.
    const isMagLckTrack = (u) => /^(lord|recruit)_(mag|lck)_(growth|flat)$/.test(u.id);
    const sumCosts = (list) => list.reduce((sum, u) => sum + u.costs.reduce((a, b) => a + b, 0), 0);
    const priced = data.metaUpgrades.filter((u) => u.id !== 'legendary_lord_chance');
    const total = sumCosts(priced.filter((u) => !isMagLckTrack(u)));
    // 2026-09-29: the Battalion tab went from 11,575 to 5,600 (Expanded Ranks retired,
    // the rest halved, Broad Front 150): 53,385 - 5,975. Apothecary's Recipe: +200.
    // 2026-10-07: Marked Blood (Phase 3C, 250 + 400): +650.
    // 2026-10-08: SPD tracks +15% (+890), Deadly Arsenal II 1000 (+400), Steel Arms 500
    // (-300), Trade Contacts 60/100 (-240), Lucky Finds / Studied Training / Trinket
    // Collector 120/240 (-270), Hero's Call 120/240/400 (-190): +290.
    // 2026-10-08: Branching Threads (100 + 200 + 250 + 250): +800.
    // 2026-10-10: Branching Threads' listed tiers 100/200/300/350 (+150). Its repeatable
    // tiers past the list (400 Supply each, forever: RepeatableUpgrades.js) are not summed:
    // there is no ceiling to sum, and they buy only one more reroll a run each.
    // 2026-10-11: the growth tracks about 25% off (balance revision 5): -2140 here,
    // and the MAG/LCK growth tracks 4080 -> 3715.
    // 2026-10-11: Lucky Finds 90/180 (balance revision 6): -90.
    // 2026-10-12: Vantage 600, Adept 450, Guard 300 (balance revision 7): +575.
    // 2027-01-01: Power of Friendship 500/250/125/375 (balance revision 8): -1250.
    // 2027-01-02: Long Memory (300 + 600): +900.
    expect(total).toBe(47610 + 650 + 290 + 800 + 150 - 2140 - 90 + 575 - 1250 + 900);
    expect(total / 53428).toBeLessThan(1.03);
    expect(sumCosts(priced.filter(isMagLckTrack))).toBe(3715);
  });
});
