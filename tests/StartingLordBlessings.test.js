// "Your starting lords" blessings taken mid-run (the Twin Altar): the commander and the partner
// only (owner, 2026-12-28), never a lord recruited on the road, before or after the take.
import { describe, expect, it } from 'vitest';
import { createLordUnit } from '../src/engine/UnitManager.js';
import { baseData, fallAlly, newRun } from './eventKit.js';

function runWithThirdLord() {
  const run = newRun({ seed: 7 });
  const pair = run.getStartingLordNames();
  const def = baseData.lords.find((l) => !pair.includes(l.name));
  const third = createLordUnit(
    def,
    baseData.classes.find((c) => c.name === def.class),
    baseData.weapons,
  );
  run.assignUnitUid(third);
  run.roster.push(third);
  return { run, third, pair: run.roster.filter((u) => pair.includes(u.name)) };
}
const read = (units, get) => units.map(get);

describe('a starting-lord blessing taken mid-run', () => {
  it.each([
    ['blessed_vigor', (u) => u.stats.HP, 4],
    ['iron_oath', (u) => u.stats.DEF, 2],
    ['focused_curriculum', (u) => u.growths.SPD, 12],
  ])('%s reaches the starting pair and not a lord met on the road', (id, get, gain) => {
    const { run, third, pair } = runWithThirdLord();
    expect(pair).toHaveLength(2);
    const before = read([...pair, third], get);
    expect(run.addBlessingMidRun(id)).toBe(true);
    expect(read([...pair, third], get)).toEqual([before[0] + gain, before[1] + gain, before[2]]);
  });

  it('Focused Curriculum gives nothing to a lord who joins after it', () => {
    const { run } = runWithThirdLord();
    const before = run.getEffectiveLordGrowthBonuses();
    run.addBlessingMidRun('focused_curriculum');
    expect(run.getEffectiveLordGrowthBonuses()).toEqual(before);
  });

  it('a fallen starting lord has it when revived, and stays at 0 HP until then', () => {
    const { run, pair } = runWithThirdLord();
    const partner = fallAlly(run, pair[1]);
    const hp = partner.stats.HP;
    run.addBlessingMidRun('blessed_vigor');
    expect(partner.stats.HP).toBe(hp + 4);
    expect(partner.currentHP).toBe(0);
  });
});
