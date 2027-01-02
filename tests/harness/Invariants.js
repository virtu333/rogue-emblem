// Invariants — Post-step invariant checks + phase watchdogs.

import { HEADLESS_STATES, CANTO_DISABLED } from './HeadlessBattle.js';
import { evaluateObjectives, objectivesOf } from '../../src/engine/BattleObjectives.js';

const VALID_STATES = new Set(Object.values(HEADLESS_STATES));

/**
 * Check invariants after every step.
 * Returns array of error strings (empty = all pass).
 */
export function checkInvariants(driver, context = {}) {
  const errors = [];
  const b = driver.battle;

  // 1. HP bounds: every unit currentHP in (0, stats.HP]
  for (const u of [...b.playerUnits, ...b.enemyUnits, ...b.npcUnits]) {
    if (u.currentHP <= 0) {
      errors.push(`hp_bounds: ${u.name} has HP=${u.currentHP} (should be dead/removed)`);
    }
    if (u.currentHP > u.stats.HP) {
      errors.push(`hp_bounds: ${u.name} has HP=${u.currentHP} > maxHP=${u.stats.HP}`);
    }
  }

  // 2. No orphan dead — handled by #1 (dead units with HP<=0 still in arrays)

  // 3. Position uniqueness
  const positions = new Map();
  for (const u of [...b.playerUnits, ...b.enemyUnits, ...b.npcUnits]) {
    const key = `${u.col},${u.row}`;
    if (positions.has(key)) {
      errors.push(`position_unique: ${u.name} and ${positions.get(key)} at (${u.col},${u.row})`);
    }
    positions.set(key, u.name);
  }

  // 4. Weapon consistency
  for (const u of [...b.playerUnits, ...b.enemyUnits, ...b.npcUnits]) {
    const hasWeaponMatch =
      !u.weapon ||
      !Array.isArray(u.inventory) ||
      u.inventory.some(
        (item) =>
          item === u.weapon || (item?.name === u.weapon?.name && item?.type === u.weapon?.type),
      );
    if (!hasWeaponMatch) {
      errors.push(
        `weapon_consistency: ${u.name}'s equipped weapon "${u.weapon.name}" not in inventory`,
      );
    }
  }

  // 5. State machine legality
  if (!VALID_STATES.has(b.battleState)) {
    errors.push(`state_legality: invalid state "${b.battleState}"`);
  }

  // 6. Turn/phase monotonicity
  const currentTurn = b.turnManager?.turnNumber || 0;
  const currentPhase = b.turnManager?.currentPhase || 'player';
  if (context.lastTurn !== undefined && currentTurn < context.lastTurn) {
    errors.push(`turn_monotonic: turn went from ${context.lastTurn} to ${currentTurn}`);
  }
  if (context.lastTurn !== undefined && currentTurn > context.lastTurn + 1) {
    errors.push(`turn_monotonic: turn jumped from ${context.lastTurn} to ${currentTurn}`);
  }
  if (context.lastTurn !== undefined && currentTurn === context.lastTurn) {
    if (context.lastPhase === 'enemy' && currentPhase === 'player') {
      errors.push(
        `phase_monotonic: phase changed enemy->player without turn increment (turn=${currentTurn})`,
      );
    }
  }
  if (!['player', 'enemy'].includes(currentPhase)) {
    errors.push(`phase_legality: invalid phase "${currentPhase}"`);
  }
  context.lastTurn = currentTurn;
  context.lastPhase = currentPhase;

  // 7. Commander alive (unless battle ended) — mirrors HeadlessBattle._checkBattleEnd:
  // strict isCommander flag (stamped at setup); a commander in escapedUnits on an
  // escape map is legally alive even though they left the field.
  if (b.battleState !== HEADLESS_STATES.BATTLE_END) {
    const commanderAlive =
      b.playerUnits.some((u) => u.isCommander && u.currentHP > 0) ||
      (b.escapedUnits || []).some((u) => u.isCommander);
    if (!commanderAlive) {
      errors.push(
        `commander_alive: commander not in playerUnits or escapedUnits but battle hasn't ended`,
      );
    }
  }

  // 8. Canto disabled flag
  if (!CANTO_DISABLED) {
    errors.push(`canto_disabled: CANTO_DISABLED flag is false (should be true in MVP)`);
  }

  // 9. Objective consistency
  if (!['rout', 'seize', 'escape'].includes(b.battleConfig?.objective)) {
    errors.push(`objective_consistency: unsupported objective "${b.battleConfig?.objective}"`);
  }
  // A map with an objectives model (BattleObjectives.js: a defeat map) is won by its model,
  // never by its legacy string: its targets down, the rest may stand.
  const objectives = objectivesOf(b.battleConfig);
  if (b.result === 'victory' && objectives) {
    const verdict = evaluateObjectives(objectives, { enemyUnits: b.enemyUnits });
    if (verdict.outcome !== 'victory') {
      const standing = verdict.primary.flatMap((p) => p.remaining.map((r) => r.ref));
      errors.push(`objective_consistency: objectives victory with targets standing (${standing})`);
    }
    // A rescue also waits for its prisoner (RescueObjective.js).
    const held = b.battleConfig.rescue && b.npcUnits?.find((u) => !u.isCaravan && u.currentHP > 0);
    if (held) errors.push(`objective_consistency: rescue won with ${held.name} still held`);
  } else if (b.result === 'victory') {
    if (b.battleConfig?.objective === 'rout' && b.enemyUnits.length > 0) {
      errors.push(`objective_consistency: rout victory but ${b.enemyUnits.length} enemies remain`);
    }
    if (b.battleConfig?.objective === 'seize') {
      const bossAlive = b.enemyUnits.some((u) => u.isBoss);
      if (bossAlive) {
        errors.push('objective_consistency: seize victory while boss is still alive');
      }
      const throne = b.battleConfig?.thronePos;
      const lordOnThrone = throne
        ? b.playerUnits.some((u) => u.isLord && u.col === throne.col && u.row === throne.row)
        : false;
      if (!lordOnThrone) {
        errors.push('objective_consistency: seize victory without lord on throne');
      }
    }
    if (b.battleConfig?.objective === 'escape') {
      const commanderEscaped = (b.escapedUnits || []).some((u) => u.isCommander);
      const lordOnField = b.playerUnits.some((u) => u.isLord);
      if (!commanderEscaped || lordOnField) {
        errors.push('objective_consistency: escape victory without all living lords escaped');
      }
    }
  }
  if (b.result === 'defeat') {
    // Mirrors HeadlessBattle._checkBattleEnd: defeat is only legal when the commander
    // is dead (not on field, not escaped) or the field is empty with nobody escaped.
    const commanderAlive =
      b.playerUnits.some((u) => u.isCommander && u.currentHP > 0) ||
      (b.escapedUnits || []).some((u) => u.isCommander);
    const fieldEmpty = b.playerUnits.length === 0 && !(b.escapedUnits?.length > 0);
    if (commanderAlive && !fieldEmpty) {
      errors.push(
        'objective_consistency: defeat result while the commander and player units are still alive',
      );
    }
  }

  // 9b. Escaped/field disjointness: an escaped unit must not still be on the field.
  for (const u of b.escapedUnits || []) {
    if (b.playerUnits.includes(u)) {
      errors.push(`escaped_disjoint: ${u.name} is in both escapedUnits and playerUnits`);
    }
  }

  // 10. Phase watchdogs
  if (context.enemyPhaseActions !== undefined) {
    const maxExpected = b.enemyUnits.length * 3;
    if (context.enemyPhaseActions > maxExpected) {
      errors.push(
        `enemy_phase_bound: ${context.enemyPhaseActions} actions > expected max ${maxExpected}`,
      );
    }
  }

  // 11. Repeated selection detection
  if (context.selectionCounts) {
    for (const [name, count] of Object.entries(context.selectionCounts)) {
      if (count >= 5 && !context.anyUnitActed) {
        errors.push(`repeated_selection: ${name} selected ${count} times without any unit acting`);
      }
    }
  }

  // 12. Global stuck detection
  if (context.sameHashCount !== undefined && context.sameHashCount >= 30) {
    errors.push(`global_stuck: same state hash for ${context.sameHashCount} consecutive steps`);
  }

  return errors;
}

/**
 * Create a fresh invariant context for tracking phase watchdogs.
 */
export function createInvariantContext() {
  return {
    lastTurn: undefined,
    lastPhase: 'player',
    lastHash: null,
    sameHashCount: 0,
    selectionCounts: {},
    anyUnitActed: false,
    enemyPhaseActions: 0,
  };
}

/**
 * Update context tracking based on the action taken.
 */
export function updateContext(context, action, driver) {
  const hash = driver.stateHash();

  // Track same-hash repetition
  if (hash === context.lastHash) {
    context.sameHashCount++;
  } else {
    context.sameHashCount = 0;
  }
  context.lastHash = hash;

  // Track unit selections
  if (action.type === 'select_unit') {
    const name = action.payload.unitName;
    context.selectionCounts[name] = (context.selectionCounts[name] || 0) + 1;
  }

  // Reset selection tracking when a unit acts
  if (
    action.type === 'choose_action' ||
    action.type === 'choose_target' ||
    action.type === 'end_turn'
  ) {
    context.anyUnitActed = true;
    context.selectionCounts = {};
  }
}
