// Units that joined the army mid-battle (Talk recruits).
//
// A roster unit that falls is recorded from the run roster as it entered the
// battle (RunManager.completeBattle diffs the roster against the survivors).
// A mid-battle recruit has no roster entry yet, so the battle keeps the same
// kind of record for it: the unit as it joined the army. The list is part of
// the battle world state (BattleSnapshotState), so suspend/resume keeps it and
// every rewind restores it together with the units — a rewind to before the
// recruitment forgets the recruit, a rewind to before the death keeps the
// record while the unit lives again.
//
// Records are matched by unit identity (`unitUid`, UnitIdentity.js), never by the
// name alone: a mercenary can share a recruit's name (legacy saves), and a living
// namesake must not hide the recruit's death.
//
// Record helpers draw no RNG and take no scene. Joining delegates uid and
// blessing grants to the run manager; item-uid draws belong to settlement.
import { isRecruitNpc } from './RecruitNpc.js';
import { serializeUnit } from './UnitSerialization.js';
import { stampTurnAnchors } from './BlessingCombatMods.js';
import { applyBattleJoinBoons } from './BattleJoinBoons.js';
import { applyTradeBattleParams, stampArmyBattleRules } from './TradeBoons.js';
import { matchUnitsToSurvivors, unitUidOf } from './UnitIdentity.js';

const MAX_BATTLE_RECRUITS = 32;

function copyWithoutBattleDeltas(unit) {
  const data = structuredClone({
    ...unit,
    graphic: null,
    label: null,
    hpBar: null,
    factionIndicator: null,
    _conditionIcons: null,
    affixPips: null,
    _lastAiDecision: null,
  });
  // Mirror BattleScene.clearBattleScopedDeltas: battle-scoped stat changes
  // never reach the roster (serializeUnit reverts timed weapon-art buffs).
  if (data._battleDeltas && data.stats && typeof data.stats === 'object') {
    for (const [stat, delta] of Object.entries(data._battleDeltas)) {
      if (!Number.isFinite(delta) || delta === 0) continue;
      data.stats[stat] = (data.stats[stat] || 0) - delta;
      data.stats[stat] =
        stat === 'MOV' ? Math.max(1, data.stats[stat]) : Math.max(0, data.stats[stat]);
    }
    if (Number.isFinite(data.stats.MOV)) data.mov = data.stats.MOV;
  }
  delete data._battleDeltas;
  delete data._battleDeltaSources;
  delete data._speedtakerStacks;
  delete data._rangedReachBonus;
  delete data._weaponSwapLocked;
  delete data._inBattle;
  // Status conditions are battle-scoped; structuredClone keeps weapon ===
  // inventory[i], which serializeUnit relies on to relink the equipped item.
  data._conditions = [];
  return data;
}

function validEntry(entry) {
  return Boolean(
    entry &&
    typeof entry === 'object' &&
    typeof entry.name === 'string' &&
    entry.name &&
    entry.unit &&
    typeof entry.unit === 'object' &&
    entry.unit.name === entry.name &&
    entry.unit.stats &&
    typeof entry.unit.stats === 'object',
  );
}

/** Normalized copy of a stored list (legacy snapshots/checkpoints have none). */
export function normalizeBattleRecruits(value) {
  if (!Array.isArray(value)) return [];
  return structuredClone(value.filter(validEntry).slice(0, MAX_BATTLE_RECRUITS));
}

/** Does a stored record describe `unit`? uid, then battle entity, then (legacy) name. */
function recordIsUnit(entry, unit) {
  const a = unitUidOf(entry.unit);
  const b = unitUidOf(unit);
  if (a && b) return a === b;
  const entityId = typeof unit?.battleEntityId === 'string' ? unit.battleEntityId : null;
  if (entry.entityId && entityId) return entry.entityId === entityId;
  return entry.name === unit?.name;
}

/**
 * Record a unit that just joined the player army. Returns the new list; a record
 * for the same unit (same identity) is replaced by the newer one.
 */
export function recordBattleRecruit(list, unit) {
  const current = normalizeBattleRecruits(list);
  if (!unit || typeof unit.name !== 'string' || !unit.name || !unit.stats) return current;
  const entry = {
    name: unit.name,
    entityId: typeof unit.battleEntityId === 'string' ? unit.battleEntityId : null,
    unit: serializeUnit(copyWithoutBattleDeltas(unit)),
  };
  return [...current.filter((e) => !recordIsUnit(e, unit)), entry].slice(-MAX_BATTLE_RECRUITS);
}

/**
 * Serialized recruits that joined during this battle and are not among the
 * survivors (deployed, escaped or benched) — they fell after joining.
 *
 * `roster` is the run roster as the battle began: its units are matched to the
 * survivors first, one survivor per unit (UnitIdentity.matchUnitsToSurvivors), so a
 * surviving roster unit that shares a recruit's name does not count as the recruit.
 */
export function fallenBattleRecruits(list, survivors = [], roster = []) {
  const records = normalizeBattleRecruits(list);
  const entrants = (Array.isArray(roster) ? roster : []).filter((u) => u && typeof u === 'object');
  const units = records.map((entry) => entry.unit);
  const { unmatched } = matchUnitsToSurvivors([...entrants, ...units], survivors);
  const fallen = new Set(unmatched);
  return units.filter((unit) => fallen.has(unit));
}

/** Repair legacy Talk identities using battle IDs before serialization drops them.
 * Reserve every existing identity first: snapshots may be ahead of the run counter.
 * The injected allocator is the run's bound assignUnitUid; never match by name alone.
 */
export function reconcileRecruitIdentities(records, battleUnits = [], allocate) {
  if (typeof allocate !== 'function') return;
  const entries = (Array.isArray(records) ? records : []).filter((e) => e?.unit);
  const units = (Array.isArray(battleUnits) ? battleUnits : []).filter(Boolean);
  for (const unit of [...units, ...entries.map((e) => e.unit)]) {
    if (unitUidOf(unit)) allocate(unit);
  }
  for (const entry of entries) {
    const unit =
      typeof entry.entityId === 'string' && entry.entityId.length > 0
        ? units.find((u) => u.battleEntityId === entry.entityId && u.name === entry.name)
        : null;
    if (unitUidOf(unit)) entry.unit.unitUid = allocate(unit);
    else {
      const uid = allocate(entry.unit);
      if (unit) unit.unitUid = uid;
    }
  }
}

/** Validate roster identity before changing a recruit's faction or granting items. */
export function validateRecruitJoin(npc, npcUnits, playerUnits) {
  return (
    isRecruitNpc(npc) &&
    npc.faction === 'npc' &&
    Array.isArray(npcUnits) &&
    npcUnits.includes(npc) &&
    Array.isArray(playerUnits) &&
    !playerUnits.includes(npc)
  );
}

/**
 * Join an already validated adjacent recruit, independently of its ceremony. The scene
 * (MovementActionController.executeTalk) and the harness (HeadlessBattle._executeTalk) both call
 * it, so a recruit joins with the same grants either way: its run identity first (the grants and
 * the battle's deltas below are keyed by it), the run's joiner grants
 * (RunManager.grantRecruitBlessingConsumables: Field Medic, Blood Covenant, the act's stat cards),
 * then what the army was given as the battle began (engine/BattleJoinBoons.js: Cavalier's Hour,
 * Captain's Whistle on turn 1), as battle-scoped state the battle's end takes back.
 * `battleBlessings` is the battle's earned-blessing state (engine/BattleBlessings.js).
 */
export function settleRecruitJoin({
  npc,
  npcUnits,
  playerUnits,
  battleRecruits,
  runManager,
  turn = null,
  battleBlessings = null,
}) {
  if (!validateRecruitJoin(npc, npcUnits, playerUnits)) return null;
  npcUnits.splice(npcUnits.indexOf(npc), 1);
  npc.faction = 'player';
  delete npc.prisoner; // free: the foes see a soldier now (RescueObjective.js)
  runManager?.assignUnitUid?.(npc);
  runManager?.grantRecruitBlessingConsumables?.(npc);
  playerUnits.push(npc);
  npc.hasMoved = false;
  npc.hasActed = false;
  npc._movementSpent = 0;
  // It stands where it joined and has not moved this turn: Hold the Line holds from here, as for
  // any unit anchored when the player phase began (a join is always a player-phase act).
  if (Number.isFinite(turn)) stampTurnAnchors([npc], turn);
  applyBattleJoinBoons(npc, { run: runManager || null, battleBlessings, turn });
  // Siegebreaker's reach and Oathbound Steel's lock reach a joiner too (TradeBoons).
  if (runManager) stampArmyBattleRules([npc], applyTradeBattleParams(runManager, {}));
  // The record is the unit as it joined the army: recordBattleRecruit takes the battle-scoped
  // deltas and buffs back out of its copy.
  return { npc, battleRecruits: recordBattleRecruit(battleRecruits, npc) };
}
