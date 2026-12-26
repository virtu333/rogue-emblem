import {
  STATUS_CONDITIONS,
  STATUS_HIT_MIN,
  STATUS_HIT_MAX,
  STATUS_MAG_MULT,
  STATUS_RES_MULT,
} from '../utils/constants.js';
import { markHoldDisturbed } from './HoldDisturbance.js';

// --- Condition storage helpers ---

export function applyCondition(unit, conditionId, turnsRemaining, options = {}) {
  if (!unit || !conditionId) return false;
  const config = STATUS_CONDITIONS[conditionId];
  if (!config) return false;
  // Single engine-level immunity gate: staves, weapon arts, acid terrain, and
  // the headless harness all apply conditions through here.
  if (isStatusImmune(unit)) return false;
  if (!Array.isArray(unit._conditions)) unit._conditions = [];
  // Don't stack — replace existing condition of same type. A burn the old one carried
  // (Threadbind's, engine/ThreadBind.js) stays: a fresh root never puts it out.
  const burn = options.burn ?? unit._conditions.find((c) => c.id === conditionId)?.burn;
  unit._conditions = unit._conditions.filter((c) => c.id !== conditionId);
  const condition = { id: conditionId, turnsRemaining: turnsRemaining ?? config.maxTurns };
  // Per-instance recovery override (weapon arts inflict deterministic durations;
  // staves keep the config's random early-recovery chance)
  if (typeof options.recoveryChance === 'number') {
    condition.recoveryChance = Math.max(0, Math.min(1, options.recoveryChance));
  }
  if (burn) condition.burn = burn;
  unit._conditions.push(condition);
  // A holder hexed wakes its pack, even once cured; acid from its own ground does not.
  if (options.disturbs !== false) markHoldDisturbed(unit, 'status');
  return true;
}

export function removeCondition(unit, conditionId) {
  if (!unit || !Array.isArray(unit._conditions)) return;
  unit._conditions = unit._conditions.filter((c) => c.id !== conditionId);
}

export function clearAllConditions(unit) {
  if (!unit) return;
  unit._conditions = [];
}

export function hasCondition(unit, conditionId) {
  if (!unit || !Array.isArray(unit._conditions)) return false;
  return unit._conditions.some((c) => c.id === conditionId);
}

export function getConditions(unit) {
  if (!unit || !Array.isArray(unit._conditions)) return [];
  return unit._conditions;
}

export function isSleeping(unit) {
  return hasCondition(unit, 'sleep');
}

export function isSilenced(unit) {
  return hasCondition(unit, 'silence');
}

/** Wounded: the unit recovers no HP except from a staff (UnitHealth, Combat drain). */
export function isWounded(unit) {
  return hasCondition(unit, 'wounded');
}

export function isAcidPoisoned(unit) {
  return hasCondition(unit, 'acid');
}

export function isRooted(unit) {
  return hasCondition(unit, 'root');
}

/**
 * True if the unit will still be rooted when its side's NEXT phase begins.
 * Recovery decrements turnsRemaining at phase start before the unit acts, so
 * a condition at 1 turn remaining (viewed outside the unit's own phase)
 * expires before the unit next moves. Use this for threat previews (danger
 * zone, enemy inspection); use isRooted for the unit's own current phase.
 */
export function willRemainRootedNextPhase(unit) {
  if (!unit || !Array.isArray(unit._conditions)) return false;
  const condition = unit._conditions.find((c) => c.id === 'root');
  if (!condition) return false;
  return (condition.turnsRemaining ?? 1) >= 2;
}

/**
 * Blocks NEW condition applications while a statusImmunity accessory is
 * equipped. Does not cleanse conditions that were present before equipping.
 */
export function isStatusImmune(unit) {
  return Boolean(unit?.accessory?.combatEffects?.statusImmunity);
}

// --- Weapon classification ---

export function isStatusStaff(weapon) {
  return weapon?.type === 'Staff' && Boolean(weapon.statusEffect);
}

export function isCureStaff(weapon) {
  return weapon?.type === 'Staff' && Boolean(weapon.cureConditions);
}

export function isHealStaff(weapon) {
  return (
    weapon?.type === 'Staff' && !weapon.statusEffect && !weapon.cureConditions && !weapon.relocate
  );
}

// --- Hit formula ---

export function calculateStatusHit(staff, caster, target) {
  const baseHit = staff?.hit ?? 0;
  const casterMag = caster?.stats?.MAG ?? 0;
  const targetRes = target?.stats?.RES ?? 0;
  const raw = baseHit + casterMag * STATUS_MAG_MULT - targetRes * STATUS_RES_MULT;
  return Math.max(STATUS_HIT_MIN, Math.min(STATUS_HIT_MAX, raw));
}

// --- Resolution ---

export function resolveStatusStaff(staff, caster, target, rng = Math.random) {
  if (!staff || !staff.statusEffect) return { hit: false, hitChance: 0, conditionId: null };
  const conditionId = staff.statusEffect;
  if (isStatusImmune(target)) {
    return { hit: false, hitChance: 0, conditionId, immune: true };
  }
  const hitChance = calculateStatusHit(staff, caster, target);
  const roll = rng() * 100;
  const hit = roll < hitChance;
  if (hit) {
    const config = STATUS_CONDITIONS[conditionId];
    applyCondition(target, conditionId, config?.maxTurns ?? 3);
  }
  return { hit, hitChance, conditionId };
}

// --- Turn-start recovery ---

export function processConditionRecovery(units, rng = Math.random) {
  const events = [];
  if (!Array.isArray(units)) return events;
  for (const unit of units) {
    if (!unit || !Array.isArray(unit._conditions)) continue;
    const recovered = [];
    for (const cond of unit._conditions) {
      cond.turnsRemaining = (cond.turnsRemaining ?? 1) - 1;
      const config = STATUS_CONDITIONS[cond.id];
      const chance =
        typeof cond.recoveryChance === 'number'
          ? cond.recoveryChance
          : (config?.recoveryChance ?? 0);
      if (cond.turnsRemaining <= 0 || rng() < chance) {
        recovered.push(cond.id);
      }
    }
    for (const condId of recovered) {
      removeCondition(unit, condId);
      events.push({ unit, conditionId: condId });
    }
  }
  return events;
}

// --- Staff range parsing ---

export function parseStaffRange(rangeStr) {
  if (!rangeStr || typeof rangeStr !== 'string') return { min: 1, max: 1 };
  const parts = rangeStr.split('-');
  if (parts.length === 2) {
    return { min: parseInt(parts[0], 10) || 1, max: parseInt(parts[1], 10) || 1 };
  }
  const val = parseInt(parts[0], 10) || 1;
  return { min: val, max: val };
}
