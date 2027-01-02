import { it, expect } from 'vitest';
import consumables from '../data/consumables.json';
import metaUpgrades from '../data/metaUpgrades.json';
import { statReferenceEntries } from '../src/ui/statReference.js';
import reference from '../data/referenceViewer.json';
it('covers each stat and draws booster values from live data', () => {
  const rows = statReferenceEntries({ consumables });
  expect(rows).toHaveLength(18);
  expect(rows.filter((r) => r.type === 'Core')).toHaveLength(9);
  for (const item of consumables.filter((i) => i.effect === 'statBoost')) {
    const entry = rows.find((r) => r.type === 'Core' && r.name.startsWith(item.stat + ' —'));
    expect(entry.referenceLines.join(' ')).toContain(`${item.name} +${item.value}`);
  }
  expect(rows.find((r) => r.name.startsWith('MOV')).description).toContain('never grows');
  expect(rows.find((r) => r.name === 'Attack (Atk)').referenceLines).toContain(
    reference.combat.effectiveDamageRule,
  );
  expect(rows.find((r) => r.name === 'Hit').description).toContain('+15 / -5');
  expect(rows.find((r) => r.name === 'Crit / Crit Avoid').description).toContain('15-point');
});
it('says what the recruit growth upgrades really add', () => {
  // data/metaUpgrades.json: five tiers, +3 each, +15 at the last.
  const entry = (upgrades) =>
    statReferenceEntries({ consumables, metaUpgrades: upgrades })
      .find((r) => r.name === 'Stat Boosters & Meta')
      .referenceLines.join(' ');
  expect(entry(metaUpgrades)).toContain('add 3 percentage points per tier, up to 15.');
  // The number follows the data.
  const dearer = structuredClone(metaUpgrades);
  for (const u of dearer)
    for (const tier of u.effects) if (tier.recruitGrowth) tier.growthValue *= 2;
  expect(entry(dearer)).toContain('add 6 percentage points per tier, up to 30.');
});
