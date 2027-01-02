import { isBattleRngState } from './BattleRng.js';
import { BATTLE_UNIT_GROUPS, isBattleEntityId } from './BattleEntityIdentity.js';
import { readActionContinuation } from './ActionContinuation.js';
import { sanitizeChestState } from './ChestSystem.js';
import { sanitizeHiddenShopState } from './HiddenShop.js';

export const BATTLE_STATE_VERSION = 2;
export const MAX_BATTLE_STATE_BYTES = 2 * 1024 * 1024;

export function serializedBytes(value) {
  return new TextEncoder().encode(JSON.stringify(value)).byteLength;
}

const record = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const items = (v) =>
  Array.isArray(v) && v.length <= 512 && v.every((i) => record(i) && typeof i.name === 'string');
const nonnegative = (v) => Number.isFinite(v) && v >= 0;
const integer = (v, minimum = 0) => Number.isSafeInteger(v) && v >= minimum;
const text = (v) => typeof v === 'string' && v.length <= 8192;
const entityId = isBattleEntityId;
const list = (v, check, limit = 512) => Array.isArray(v) && v.length <= limit && v.every(check);
const stats = (v) =>
  record(v) &&
  ['HP', 'STR', 'MAG', 'SKL', 'SPD', 'DEF', 'RES', 'LCK', 'MOV'].every((key) =>
    nonnegative(v[key]),
  );
const optional = (object, key, check) => object[key] === undefined || check(object[key]);

// Validate values actually consumed by reconstruction, not just the enclosing
// arrays. A malformed optional history must fail before a charge is committed.
function validRestoreFields(state, width, height) {
  const tile = (v) =>
    record(v) && integer(v.col) && v.col < width && integer(v.row) && v.row < height;
  const tileKey = (key) => {
    if (typeof key !== 'string' || !/^\d+,\d+$/.test(key)) return false;
    const [col, row] = key.split(',').map(Number);
    return tile({ col, row });
  };
  if (
    state.fog != null &&
    (!record(state.fog) ||
      !list(state.fog.visible, tileKey, width * height) ||
      !list(state.fog.everSeen, tileKey, width * height) ||
      !optional(state.fog, 'contacts', (value) => list(value, tileKey, width * height)))
  )
    return false;
  if (
    !optional(state, 'ballistas', (value) =>
      list(
        value,
        (b) =>
          tile(b) &&
          ['player', 'enemy'].includes(b.owner) &&
          typeof b.captured === 'boolean' &&
          (b.range === undefined || (Number.isInteger(b.range) && b.range >= 1)),
      ),
    )
  )
    return false;
  if (
    !optional(state, 'temporaryTerrains', (value) =>
      list(
        value,
        (entry) => {
          if (
            !tile(entry) ||
            entry.key !== `${entry.col},${entry.row}` ||
            !integer(entry.originalIndex) ||
            entry.originalIndex > 255 ||
            !integer(entry.temporaryIndex) ||
            entry.temporaryIndex > 255 ||
            !integer(entry.remainingTurns, 1)
          )
            return false;
          const ref = entry.sourceRef;
          return (
            ref === null ||
            (record(ref) &&
              ['playerUnits', 'enemyUnits', 'npcUnits'].includes(ref.group) &&
              integer(ref.index) &&
              ref.index < state[ref.group].length)
          );
        },
        width * height,
      ),
    )
  )
    return false;
  if (
    !optional(state, 'pendingHybridOverrideTiles', (value) =>
      list(
        value,
        (entry) => tile(entry) && integer(entry.turn, 1) && text(entry.terrain),
        width * height,
      ),
    )
  )
    return false;
  if (
    !optional(state, 'zombieTombstones', (value) =>
      list(value, (tomb) => {
        const saved = tomb?.snapshot;
        return (
          tile(tomb) &&
          integer(tomb.turnsRemaining, 1) &&
          // Optional: records saved before the flag existed read as seen (ZombieRemains).
          optional(tomb, 'seen', (v) => typeof v === 'boolean') &&
          record(saved) &&
          text(saved.className) &&
          integer(saved.level, 1) &&
          stats(saved.stats) &&
          list(saved.skills, text) &&
          (saved.weapon == null || (record(saved.weapon) && text(saved.weapon.name))) &&
          optional(saved, 'inventory', items) &&
          optional(saved, 'proficiencies', (v) =>
            list(v, (p) => record(p) && text(p.type) && text(p.rank)),
          ) &&
          optional(saved, 'moveType', text) &&
          optional(saved, 'mov', nonnegative)
        );
      }),
    )
  )
    return false;
  if (state.antiTurtleState !== undefined) {
    const pressure = state.antiTurtleState;
    if (!record(pressure)) return false;
    for (const key of ['noProgressTurns', 'bestEnemyCount', 'bestEscapedCount'])
      if (!optional(pressure, key, integer)) return false;
    for (const key of ['aggressiveMode', 'turnEnrageActive'])
      if (!optional(pressure, key, (v) => typeof v === 'boolean')) return false;
    // A non-applicable objective has Infinity in live state and null after JSON.
    for (const key of ['bestLordThroneDistance', 'bestLordEscapeDistance'])
      if (!optional(pressure, key, (v) => v === null || v === Infinity || nonnegative(v)))
        return false;
  }
  if (
    state.pendingActionCompletion != null &&
    readActionContinuation(state.pendingActionCompletion) === null
  )
    return false;
  if (
    state.villageState != null &&
    (!tile(state.villageState) ||
      !['intact', 'visited', 'razed'].includes(state.villageState.status) ||
      !optional(state.villageState, 'rewardItemUid', text))
  )
    return false;
  if (state.chestState != null && sanitizeChestState(state.chestState) === null) return false;
  if (state.hiddenShopState != null && sanitizeHiddenShopState(state.hiddenShopState) === null)
    return false;
  if (
    !optional(state, 'battleRecruits', (value) =>
      list(
        value,
        (entry) =>
          record(entry) &&
          text(entry.name) &&
          record(entry.unit) &&
          entry.unit.name === entry.name &&
          stats(entry.unit.stats),
        32,
      ),
    )
  )
    return false;
  if (
    !optional(state, 'fallenBattleRecords', (value) =>
      list(
        value,
        (entry) =>
          record(entry) &&
          text(entry.name) &&
          optional(entry, 'unitUid', text) &&
          optional(entry, 'battleDeeds', record) &&
          optional(
            entry,
            'bags',
            (bags) =>
              record(bags) &&
              items(bags.inventory) &&
              optional(bags, 'consumables', items) &&
              (bags.weapon == null || integer(bags.weapon) || record(bags.weapon)),
          ),
        64,
      ),
    )
  )
    return false;
  if (!optional(state, 'appliedHybridOverrideTurns', (v) => list(v, (turn) => integer(turn, 1))))
    return false;
  // The Vigil's counts (engine/Vigil.js): whole numbers, and id-keyed maps of whole numbers.
  const idCounts = (map) =>
    record(map) &&
    Object.keys(map).length <= 32 &&
    Object.entries(map).every(([id, n]) => id.length > 0 && id.length <= 64 && integer(n));
  if (
    !optional(
      state,
      'vigilState',
      (vigil) =>
        record(vigil) &&
        ['words', 'summoned', 'lastProcessedTurn'].every((key) => integer(vigil[key])) &&
        idCounts(vigil.byVoice) &&
        idCounts(vigil.byCircle) &&
        // The circles a ward rework's battle has broken, by the turn each broke.
        (vigil.broken === undefined || idCounts(vigil.broken)),
    )
  )
    return false;
  // The achievements' battle counters (engine/BattleFeats.js): whole numbers.
  if (
    !optional(
      state,
      'battleFeats',
      (feats) =>
        record(feats) &&
        Object.entries(feats).every(([key, value]) => key.length <= 32 && integer(value)),
    )
  )
    return false;
  // The Entity's limbs (engine/EntityKit.js): counts, and the tiles struck from.
  if (
    !optional(
      state,
      'entityKitState',
      (kit) =>
        record(kit) &&
        ['sprouted', 'severed', 'lastProcessedTurn'].every((key) => integer(kit[key])) &&
        list(kit.strikes, tile, 16),
    )
  )
    return false;
  // The Iron Guardian's marks (engine/IronGuardian.js): counts, patterns and the marked tiles.
  if (
    !optional(
      state,
      'hammerfallState',
      (hf) =>
        record(hf) &&
        ['slams', 'lastProcessedTurn'].every((key) => integer(hf[key])) &&
        ['front', 'shock'].includes(hf.next) &&
        (hf.pattern === null || ['front', 'shock'].includes(hf.pattern)) &&
        list(hf.marks, tile, 64),
    )
  )
    return false;
  // The Lieutenant's threads and count (engine/LieutenantSight.js).
  if (
    !optional(
      state,
      'lieutenantSightState',
      (sight) =>
        record(sight) &&
        ['doubled', 'laidOn', 'lastProcessedTurn'].every((key) => integer(sight[key])) &&
        list(sight.threads, tile, 5),
    )
  )
    return false;
  for (const key of ['playerDeathsThisBattle', 'goldEarned', 'checkpointIndex'])
    if (!optional(state, key, integer)) return false;
  for (const key of ['latePressureWarningShown', 'caravanExited'])
    if (!optional(state, key, (v) => typeof v === 'boolean')) return false;
  if (state.decisionRngState != null && !isBattleRngState(state.decisionRngState)) return false;
  if (state.commanderEntityId != null && !entityId(state.commanderEntityId)) return false;
  return true;
}

// This validator is for canonical historical states, not the legacy suspend
// compatibility envelope (which deliberately still contains Vision anchors).
export function validateBattleState(state) {
  try {
    if (!state || state.version !== BATTLE_STATE_VERSION) return false;
    if (state.rewindPolicy === 'fixed-v1' && !isBattleRngState(state.rngState)) return false;
    if (!['player', 'enemy'].includes(state.phase)) return false;
    if (!Number.isInteger(state.turnNumber) || state.turnNumber < 1) return false;
    if (!Number.isInteger(state.rngSeed) || state.rngSeed < 0 || state.rngSeed > 0xffffffff)
      return false;
    for (const key of ['timeline', 'visionSnapshot', 'pendingVisionSnapshot', 'battleInProgress']) {
      if (key in state) return false;
    }
    if (!Number.isSafeInteger(state.nextEntityId) || state.nextEntityId < 1) return false;
    if (!Array.isArray(state.mapLayout) || !state.mapLayout.length || state.mapLayout.length > 128)
      return false;
    const width = state.mapLayout[0]?.length;
    if (
      !width ||
      width > 128 ||
      state.mapLayout.some(
        (row) =>
          !Array.isArray(row) ||
          row.length !== width ||
          row.some((tile) => !Number.isInteger(tile) || tile < 0 || tile > 255),
      )
    )
      return false;
    const ids = new Set();
    for (const group of BATTLE_UNIT_GROUPS) {
      if (!Array.isArray(state[group]) || state[group].length > 512) return false;
      for (const unit of state[group]) {
        if (!unit || !isBattleEntityId(unit.battleEntityId)) return false;
        if (ids.has(unit.battleEntityId)) return false;
        ids.add(unit.battleEntityId);
        if (
          !record(unit.stats) ||
          !['HP', 'STR', 'MAG', 'SKL', 'SPD', 'DEF', 'RES', 'LCK', 'MOV'].every((key) =>
            nonnegative(unit.stats[key]),
          ) ||
          !nonnegative(unit.currentHP)
        )
          return false;
        if (!Number.isInteger(unit.col) || !Number.isInteger(unit.row)) return false;
        if (
          ['playerUnits', 'enemyUnits', 'npcUnits'].includes(group) &&
          (unit.col < 0 || unit.row < 0 || unit.col >= width || unit.row >= state.mapLayout.length)
        )
          return false;
        if (!items(unit.inventory) || !items(unit.consumables)) return false;
        if (
          !Number.isInteger(unit.equippedInventoryIndex) ||
          unit.equippedInventoryIndex < -1 ||
          unit.equippedInventoryIndex >= unit.inventory.length
        )
          return false;
        if (unit.weapon !== null && unit.weapon !== undefined && !record(unit.weapon)) return false;
        if (
          !optional(unit, '_conditions', (value) =>
            list(
              value,
              (condition) =>
                record(condition) &&
                text(condition.id) &&
                integer(condition.turnsRemaining) &&
                optional(condition, 'recoveryChance', (v) => nonnegative(v) && v <= 1) &&
                optional(
                  condition,
                  'burn', // Threadbind's (engine/ThreadBind.js)
                  (v) => record(v) && integer(v.amount) && integer(v.turns),
                ),
            ),
          )
        )
          return false;
        if (unit.inventory.length > 64 || unit.consumables.length > 64) return false;
      }
    }
    if (!validRestoreFields(state, width, state.mapLayout.length)) return false;
    if (state.runBattleState !== null) {
      const domain = state.runBattleState;
      if (
        !record(domain) ||
        !nonnegative(domain.gold) ||
        !items(domain.accessories) ||
        (domain.scrolls !== undefined && !items(domain.scrolls)) ||
        !items(domain.convoy?.weapons) ||
        !items(domain.convoy?.consumables) ||
        (domain.rewardRerollsSpent !== undefined &&
          !(Number.isInteger(domain.rewardRerollsSpent) && domain.rewardRerollsSpent >= 0))
      )
        return false;
    }
    return serializedBytes(state) <= MAX_BATTLE_STATE_BYTES;
  } catch (_) {
    return false;
  }
}
