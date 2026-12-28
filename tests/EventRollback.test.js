// A choice whose effects throw half way is put back whole (EventEffects.snapshotRunState). The
// fields it saves are a hand-kept list, so this plays every shipped choice for real, puts the
// run back, and compares the whole saved run: a field missing from the list shows up here.
import { describe, expect, it } from 'vitest';
import { chooseEventOption, completeEventBattle, eventView } from '../src/engine/EventCommands.js';
import { restoreRunState, snapshotRunState } from '../src/engine/EventEffects.js';
import { addUnit, arriveAs, baseData, fallAlly, newRun } from './eventKit.js';

const saved = (run) => {
  const json = JSON.parse(JSON.stringify(run.toJSON()));
  // Written only once every effect has been applied (the page's counters are put back apart).
  delete json.eventStateByNodeId;
  delete json.eventLog;
  delete json.savedAt;
  return json;
};

function richRun(seed) {
  const run = newRun({ seed, difficulty: 'hard', gold: 20000 });
  run.actIndex = 3;
  for (const [className, name] of [
    ['Archer', 'Hale'],
    ['Fighter', 'Brant'],
    ['Mage', 'Iona'],
    ['Thief', 'Tess'],
  ])
    addUnit(run, className, { name, level: 6 });
  fallAlly(run, addUnit(run, 'Cavalier', { name: 'Rook', level: 5 }));
  return run;
}

describe('putting an event choice back', () => {
  it('restores the whole run after every shipped choice', () => {
    const played = new Set();
    for (const event of baseData.events.events.filter((e) => !e.pool)) {
      for (const choice of event.choices) {
        for (let seed = 1; seed <= 6; seed++) {
          const run = richRun(seed);
          const node = arriveAs(run, event.id);
          const row = eventView(run, node.id).choices.find((c) => c.id === choice.id);
          const targetUid = row?.targets?.find((t) => !t.block)?.uid;
          const before = saved(run);
          const copy = snapshotRunState(run);
          if (!chooseEventOption(run, node.id, choice.id, { targetUid }).ok) continue;
          played.add(`${event.id}:${choice.id}`);
          restoreRunState(run, copy);
          expect(saved(run), `${event.id}:${choice.id} seed ${seed}`).toEqual(before);
        }
      }
    }
    expect(played.size).toBeGreaterThan(30);
  });

  it('forgets an epic weapon that was granted and then put back', () => {
    const run = richRun(1);
    const node = arriveAs(run, 'sunken_mine');
    const state = run.eventStateByNodeId[node.id];
    Object.assign(state, {
      battle: 'pending',
      afterVictory: [{ type: 'item', to: 'army', pool: { kind: 'epic' } }],
    });
    const before = saved(run);
    const copy = snapshotRunState(run);
    node.completed = true;
    const settled = completeEventBattle(run, node.id);
    expect(settled.results.some((r) => r.tier === 'Epic')).toBe(true);
    expect(run.legendaryGrants).toHaveLength(1);
    restoreRunState(run, copy);
    expect(saved(run)).toEqual(before);
  });
});
