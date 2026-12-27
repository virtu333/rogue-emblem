// Foregone, the Lieutenant's red blade: his look, not a new power. Ways this breaks:
//   - on some rung he carries the plain Silver Sword again, or the Silver Axe beside it that the
//     enemy AI used to pick while his sprite swung a sword
//   - its numbers drift from the Silver Sword's he had before it
//   - a tier pick or a loot table hands the blade to anyone else
import { describe, expect, it } from 'vitest';
import { getWeaponByTier } from '../../src/engine/UnitManager.js';
import { baseData, descentRun, nodeOf, playNode, strongArmy } from './DescentAcceptanceKit.js';

const weapon = (name) => baseData.weapons.find((w) => w.name === name);

describe('the Lieutenant and his blade', () => {
  it.each([
    ['normal', 'lieutenant'],
    ['dusk', 'lieutenant'],
    ['hard', 'gate'],
    ['lunatic', 'gate'],
  ])('carries Foregone and nothing else on %s', (rung, key) => {
    const rm = descentRun(rung);
    const { b } = playNode(rm, nodeOf(rm, key), strongArmy(rm));
    const boss = b.enemyUnits.find((u) => u.isBoss);
    expect(boss.name).toBe('The Lieutenant');
    expect(boss.weapon.name).toBe('Foregone');
    expect(boss.inventory.map((w) => w.name)).toEqual(['Foregone']);
    // no other foe of his hall has one
    const others = b.enemyUnits.filter((u) => u !== boss).flatMap((u) => u.inventory);
    expect(others.map((w) => w.name)).not.toContain('Foregone');
  });

  it("fights with the Silver Sword's numbers", () => {
    const rules = (w) =>
      ['type', 'tier', 'rankRequired', 'might', 'hit', 'crit', 'weight', 'range', 'special'].map(
        (key) => w[key],
      );
    expect(rules(weapon('Foregone'))).toEqual(rules(weapon('Silver Sword')));
  });

  it('never reaches anyone else: no tier pick, no loot, no price', () => {
    const swords = [{ type: 'Sword', rank: 'Mast' }];
    expect(getWeaponByTier(swords, baseData.weapons, 'Silver').name).toBe('Silver Sword');
    expect(JSON.stringify(baseData.lootTables)).not.toContain('Foregone');
    expect(weapon('Foregone').price).toBe(0);
  });
});
