// MoveSlow - a slow a weapon's hit leaves on a foe (the ice tomes, docs/specs/ice-tomes.md). Pure.
//
// The slow is a timed MOV cut (TimedWeaponArtBuffs), written into the unit's own `mov`, so the
// AI's walk, the danger area, the attack preview and every reach read it with no rule of their
// own, and it rides checkpoints and rewinds with the unit. It lasts through the foe's next whole
// phase and ends as the striker's side's phase after it starts: it is never gone before the walk
// the player was shown.
import { isLargeUnit } from './EntitySystem.js';
import { slowOnHit } from './EpicWeapons.js';
import { isStatusImmune } from './StatusConditionSystem.js';
import { applyTimedBuffEntry } from './TimedWeaponArtBuffs.js';

/** One key for every weapon's slow: a second hit refreshes it, two never add up. */
const SLOW_KEY = 'weapon_slow';

function liveCuts(unit) {
  return (unit?._battleTimedWeaponArtBuffs || []).filter((entry) => entry?.stats?.MOV < 0);
}

/** The Move `unit` is short of while slowed (by a tome, or Holder of the Breach), else 0. */
export function moveLostToSlow(unit) {
  if (!unit || !(unit.currentHP > 0)) return 0;
  return liveCuts(unit).reduce((most, entry) => Math.max(most, -entry.stats.MOV), 0);
}

/**
 * The Move a slow of `mov` (below 0) would leave `unit`, or null for one it does nothing to:
 * a body that never walks (the Entity, the Iron Guardian, a Grasping Limb) and a unit whose
 * accessory turns statuses aside.
 */
export function moveAfterSlow(unit, mov) {
  if (!unit || isLargeUnit(unit) || isStatusImmune(unit)) return null;
  const now = Number(unit.mov ?? unit.stats?.MOV) || 0;
  const applied = Math.min(0, unit._battleTimedWeaponArtAppliedStats?.MOV || 0);
  const free = now - applied;
  if (free <= 1) return null;
  return Math.max(1, Math.min(now, free + mov));
}

/**
 * Slow `unit` by `mov` after a combat with `source`. `initiated`: the source struck in its own
 * phase, so the foe's next phase is this turn's; a counter lands in the foe's phase, and its
 * next one comes a turn later (for a foe of the enemy side, whose phase closes the turn, the
 * player's next phase is already the turn after). Returns true when it took.
 */
export function slowUnit(unit, { mov, source, initiated, turn }) {
  if (moveAfterSlow(unit, mov) === null) return false;
  const now = Math.max(1, Math.trunc(Number(turn) || 1));
  const enemySource = source?.faction === 'enemy';
  applyTimedBuffEntry(unit, {
    key: SLOW_KEY,
    sourceName: source?.weapon?.name || null,
    sourceFaction: source?.faction || null,
    expiryPhase: enemySource ? 'enemy' : 'player',
    expiryTurn: now + (initiated || enemySource ? 1 : 2),
    stats: { MOV: mov },
  });
  return true;
}

/** What a hit with `weapon` would do to `foe`'s Move, for the forecast: `{ from, to }`, or null. */
export function slowForecast(weapon, foe) {
  const mov = slowOnHit(weapon);
  const to = mov < 0 ? moveAfterSlow(foe, mov) : null;
  if (to === null) return null;
  return { from: Number(foe.mov ?? foe.stats.MOV) || 0, to };
}
