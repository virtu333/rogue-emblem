// "Your starting lords" blessings taken mid-run (the Twin Altar): the commander and the partner
// only (owner, 2026-12-28), never a lord recruited on the road, before or after the take.
import { describe, expect, it } from 'vitest';
import { RunManager } from '../src/engine/RunManager.js';
import { prepareThirdLord } from '../src/engine/PendingThirdLord.js';
import { createLordUnit } from '../src/engine/UnitManager.js';
import { installStatefulSeed, restoreStatefulRandom } from '../sim/lib/StatefulRNG.js';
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

describe('Focused Curriculum in a run saved before the fix', () => {
  /** The save of a run holding it, with the scope that build wrote (its card and log too). */
  function savedRun(scope, { held = ['focused_curriculum'], revision = 1 } = {}) {
    const run = newRun({ seed: 16, difficulty: 'lunatic' });
    run.activeBlessings = held.map((id) => ({ id, rolledCost: null }));
    run._runStartBlessingsApplied = false;
    run.applyRunStartBlessingEffects();
    const saved = JSON.parse(JSON.stringify(run.toJSON()));
    saved.blessingBoonRevision = revision;
    const isIt = (e) => e.stats?.length === 2;
    saved.blessingRuntimeModifiers.targetedGrowthsDeltas.filter(isIt).forEach((e) => {
      e.scope = scope;
    });
    saved.blessingHistory
      .filter((e) => e.blessingId === 'focused_curriculum')
      .forEach((e) => {
        e.details.scope = scope;
      });
    return saved;
  }
  const load = (saved) => RunManager.fromJSON(JSON.parse(JSON.stringify(saved)), baseData);
  function offer(run) {
    run.metaEffects = { ...run.metaEffects, thirdLordMode: 'pick3' };
    run.completedBattles = 3;
    installStatefulSeed(16);
    try {
      return prepareThirdLord(run, baseData).candidates.map((c) => [c.unit.name, c.unit.growths]);
    } finally {
      restoreStatefulRandom();
    }
  }

  it.each([[1], [undefined]])(
    'offers the same third lords as a new run (revision %s)',
    (revision) => {
      const fresh = offer(load(savedRun('starting_lords', { revision: 2 })));
      expect(fresh).toHaveLength(3);
      expect(offer(load(savedRun('lords', { revision })))).toEqual(fresh);
    },
  );

  it('keeps what the starting lords have, Forbidden Tome’s reach, and converts once', () => {
    const saved = savedRun('lords', { held: ['focused_curriculum', 'forbidden_tome'] });
    const growths = saved.roster.map((u) => u.growths);
    const once = load(saved);
    expect(once.roster.map((u) => u.growths)).toEqual(growths);
    const scopes = (run) =>
      run.blessingRuntimeModifiers.targetedGrowthsDeltas.map((e) => [e.stats.length, e.scope]);
    expect(scopes(once)).toEqual([
      [2, 'starting_lords'],
      [8, 'lords'],
    ]);
    const twice = load(once.toJSON());
    expect(scopes(twice)).toEqual(scopes(once));
    expect(twice.blessingHistory).toEqual(once.blessingHistory);
  });
});
