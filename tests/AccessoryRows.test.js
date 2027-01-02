// Buying or winning a ring: each unit's row says what the ring changes for that unit.
import { describe, expect, it } from 'vitest';
import { MobileRewards } from '../src/ui/MobileRewards.js';
import accessories from '../data/accessories.json';

const ring = (name) => structuredClone(accessories.find((a) => a.name === name));

describe('the accessory rows', () => {
  const rows = (item) => {
    let step = null;
    MobileRewards.prototype.startChoice.call(
      { scene: { runManager: { roster: [] } }, pushStep: (next) => (step = next) },
      { type: 'accessory', item },
    );
    return step;
  };

  it('says the change for the unit, counting the ring it takes off', () => {
    const edric = { name: 'Edric', stats: { RES: 3, SPD: 8 }, accessory: ring('Speed Ring') };
    const sera = { name: 'Sera', stats: { RES: 6, SPD: 7 } };
    const step = rows(ring('Barrier Ring'));
    expect(step.describe(sera)).toBe('RES 6 → 8.');
    expect(step.describe(edric)).toBe(
      'RES 3 → 5 · SPD 8 → 6; Speed Ring returns to the shared pool.',
    );
  });

  it('a ring that only acts in battle still says Equip now', () => {
    expect(rows(ring('Pursuit Ring')).describe({ name: 'Sera', stats: {} })).toBe('Equip now.');
  });
});
