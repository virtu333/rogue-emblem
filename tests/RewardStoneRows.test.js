// A whetstone asks which unit: each row names the weapons that unit can have it on.
import { describe, expect, it } from 'vitest';
import { MobileRewards } from '../src/ui/MobileRewards.js';
import weapons from '../data/weapons.json';
import whetstones from '../data/whetstones.json';

const weapon = (name) => structuredClone(weapons.find((w) => w.name === name));

describe('choosing who gets a whetstone', () => {
  it('names the eligible weapons on each row', () => {
    let step = null;
    const edric = { name: 'Edric', inventory: [weapon('Iron Sword'), weapon('Steel Sword')] };
    const sera = { name: 'Sera', inventory: [weapon('Heal')] };
    MobileRewards.prototype.startChoice.call(
      { scene: { runManager: { roster: [edric, sera] } }, pushStep: (next) => (step = next) },
      { type: 'forge', item: whetstones.find((s) => s.name === 'Might Whetstone') },
    );
    expect(step.describe(edric)).toBe('Iron Sword · Steel Sword');
    expect(step.blocked(sera)).toBe('No eligible weapons');
  });
});
