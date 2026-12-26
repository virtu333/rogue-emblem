// ThreadBind — Sera's Threadbind after its cast (docs/specs/threadbind.md): a foe the threads
// caught is rooted, and the blow it took burns again as each phase it is held begins. Pure; the
// scene and the harness call the same two functions.
//
// The burn rides the root condition itself (`{ id: 'root', burn: { amount, turns } }`), so it is
// saved, rewound and cured with the hold, and nothing else has to know about it. `turns` counts
// the burns still to come; a hold whose burn is spent keeps the record at 0, which is what says
// the foe is held by threads (the drawing asks `threadsOn`).

import { applyCondition, getConditions } from './StatusConditionSystem.js';
import { damageUnit } from './UnitHealth.js';

/** What a thread's damage is called where it floats and in the forecast. */
export const THREAD_LABEL = 'Threads';

/** The unit's thread burn `{ amount, turns }` while the threads hold it, or null. */
export function threadsOn(unit) {
  return getConditions(unit).find((c) => c.id === 'root' && c.burn)?.burn ?? null;
}

/**
 * Hold `unit` for `phases` of its own phases, to burn for `burn` as each begins. Recovery
 * counts a turn off as a phase begins, before the unit acts, hence the + 1 (as every art's
 * root). False when an accessory's status immunity turns the hold aside.
 */
export function bindWithThreads(unit, { phases, burn }) {
  return applyCondition(unit, 'root', phases + 1, {
    recoveryChance: 0,
    burn: { amount: burn, turns: phases },
  });
}

/**
 * The burn at the start of the unit's side's phase (after recovery): the HP it lost, 0 for a
 * unit no thread burns. Never the last HP, so it breaks no Revival Stone either.
 */
export function burnThreads(unit) {
  const burn = threadsOn(unit);
  if (!burn || burn.turns <= 0 || !(unit.currentHP > 0)) return 0;
  burn.turns -= 1;
  return damageUnit(unit, burn.amount, { floor: 1 });
}
