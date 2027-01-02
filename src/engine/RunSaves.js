// RunSaves.js — a run's save in its slot: write, read, clear, take a suspended battle back to
// the map, and pay a finished run whose payout could not be written. Moved out of
// RunManager.js, which re-exports these (callers import them from there).

import { forgetUndoneOf } from './LastThread.js';
import { runFormatBlock } from './RunFormat.js';
import {
  SAVE_SUPERSEDED,
  noteRunCleared,
  noteRunSave,
  refuseSupersededRun,
  storedRunSavedAt,
} from './RunSaveOwnership.js';
import { isQuotaExceededError, setItemFreeingSpace } from './SaveSpace.js';
import { getActiveSlot, getRunClockFloorKey, getRunKey, MAX_SLOTS } from './SlotManager.js';
import { markStartup } from '../utils/startupTelemetry.js';

/** Resolve the storage key for a slot. Returns null if slotNumber is missing (callers must handle). */
function isValidSlotNumber(slotNumber) {
  return Number.isInteger(slotNumber) && slotNumber >= 1 && slotNumber <= MAX_SLOTS;
}

function resolveRunKey(slotNumber) {
  if (!isValidSlotNumber(slotNumber)) {
    console.warn('[RunManager] resolveRunKey called with invalid slotNumber — this is a bug');
    return null;
  }
  return getRunKey(slotNumber);
}

function readRunClockFloorSavedAt(slotNumber) {
  try {
    const raw = localStorage.getItem(getRunClockFloorKey(slotNumber));
    if (raw == null) return null;
    const value = Number(raw);
    return Number.isFinite(value) ? value : null;
  } catch (_) {
    return null;
  }
}

function computeNextRunSavedAt(slotNumber, runManager = null) {
  const now = Date.now();
  const previousLocalSavedAt = storedRunSavedAt(slotNumber, runManager);
  const remoteFloorSavedAt = readRunClockFloorSavedAt(slotNumber);

  let nextSavedAt = now;
  if (Number.isFinite(previousLocalSavedAt)) {
    nextSavedAt = Math.max(nextSavedAt, previousLocalSavedAt + 1);
  }
  if (Number.isFinite(remoteFloorSavedAt)) {
    nextSavedAt = Math.max(nextSavedAt, remoteFloorSavedAt + 1);
  }
  return nextSavedAt;
}

function resolveSlotNumberForClear(slotNumber) {
  if (isValidSlotNumber(slotNumber)) {
    return {
      slot: slotNumber,
      usedFallback: false,
      persistedActiveSlot: null,
    };
  }
  const persistedActiveSlot = getActiveSlot();
  if (isValidSlotNumber(persistedActiveSlot)) {
    return {
      slot: persistedActiveSlot,
      usedFallback: true,
      persistedActiveSlot,
    };
  }
  return {
    slot: null,
    usedFallback: false,
    persistedActiveSlot: Number.isFinite(persistedActiveSlot) ? persistedActiveSlot : null,
  };
}

export function saveRun(runManager, onSave, slotNumber, { candidate = null } = {}) {
  const key = resolveRunKey(slotNumber);
  if (!key) return { ok: false, reason: 'missing_slot' };
  if (refuseSupersededRun(runManager)) return { ok: false, reason: SAVE_SUPERSEDED };
  const json = {
    ...(candidate ?? runManager.toJSON()),
    savedAt: computeNextRunSavedAt(slotNumber, runManager),
  };
  let localOk = false;
  try {
    // On a full store, other slots' optional battle history makes room first.
    setItemFreeingSpace(key, JSON.stringify(json), slotNumber);
    localOk = true;
    noteRunSave(slotNumber, json, runManager);
  } catch (err) {
    const isQuota = isQuotaExceededError(err);
    console.warn('[RunManager] localStorage write failed:', err?.message || err);
    return { ok: false, reason: isQuota ? 'quota' : 'write_error', isQuotaError: isQuota };
  }

  let cloud = { queued: false, reason: 'offline' };
  if (localOk && onSave) {
    try {
      cloud = onSave(json) ?? { queued: true };
    } catch (err) {
      console.warn('[RunManager] onSave callback error:', err?.message || err);
      cloud = { queued: false, reason: 'callback_error' };
    }
  }

  return { ok: true, cloud };
}

/**
 * Watcher's Grace on a battle flag that never reached its first checkpoint: restore the entry
 * Vision the flag recorded (the grant is the only Vision write before that checkpoint). Does
 * nothing for a flag that granted nothing or recorded no entry.
 */
export function restoreUncheckpointedBossVision(run, flag) {
  if (!(Number(flag?.bossVisionGranted) > 0)) return;
  if (!Number.isFinite(flag.visionChargesAtEntry)) return;
  run.visionChargesRemaining = Math.max(0, Math.trunc(flag.visionChargesAtEntry));
  if (Number.isFinite(flag.visionCountAtEntry)) run.visionCount = flag.visionCountAtEntry;
}

/**
 * Fields a "Continue from Map" revert restores from a battle-in-progress flag.
 * Pure: reads the flag, returns clones. Pre-v2 flags carry no entry snapshot;
 * the only mid-battle run write that era made was the village reward item,
 * whose uid the legacy checkpoint recorded, so it is scrubbed by uid instead.
 */
export function battleEntryRevertPatch(flag) {
  const patch = {};
  if (!flag || typeof flag !== 'object') return patch;
  const entry = flag.entryBattleState;
  if (entry && typeof entry === 'object') {
    if (entry.convoy && typeof entry.convoy === 'object')
      patch.convoy = structuredClone(entry.convoy);
    if (Array.isArray(entry.accessories)) patch.accessories = structuredClone(entry.accessories);
    if (Array.isArray(entry.scrolls)) patch.scrolls = structuredClone(entry.scrolls);
    if (Number.isFinite(entry.gold)) patch.gold = entry.gold;
  } else {
    const uid = flag.checkpoint?.villageState?.rewardItemUid;
    if (typeof uid === 'string' && uid) patch.removeConvoyUid = uid;
  }
  if (Number.isFinite(flag.visionChargesAtEntry))
    patch.visionChargesRemaining = flag.visionChargesAtEntry;
  if (Number.isFinite(flag.visionCountAtEntry)) patch.visionCount = flag.visionCountAtEntry;
  if (Number.isFinite(flag.rngSeedAtEntry)) patch.rngSeed = flag.rngSeedAtEntry;
  if (Number.isInteger(flag.rewardRerollsSpentAtEntry) && flag.rewardRerollsSpentAtEntry >= 0)
    patch.rewardRerollsSpent = flag.rewardRerollsSpentAtEntry;
  if (typeof flag.prologueVisionGrantedAtEntry === 'boolean')
    patch.prologueVisionGranted = flag.prologueVisionGrantedAtEntry;
  return patch;
}

/**
 * Scrub the suspended battle from the persisted save without re-serializing
 * live state ("Continue from map" — the sanctioned FE-reset full revert).
 * Entry-time Vision charges and RNG seed recorded on the flag are restored so
 * the revert is complete: mid-battle Vision spends and reseeds are refunded;
 * everything else stays byte-for-byte. `runManager` is the run the player chose to take
 * back to the map: nothing is written once the slot has moved on without it.
 */
export function clearBattleInProgressInSave(onSave, slotNumber, { runManager = null } = {}) {
  const key = resolveRunKey(slotNumber);
  if (!key) return { ok: false, reason: 'missing_slot' };
  if (refuseSupersededRun(runManager)) return { ok: false, reason: SAVE_SUPERSEDED };
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return { ok: true, reason: 'no_save' };
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return { ok: false, reason: 'corrupt' };
    if (parsed.battleInProgress == null) return { ok: true, reason: 'already_clear' };
    const flag = parsed.battleInProgress;
    if (flag?.checkpoint?.recoveryKind === 'fatal_pending')
      return { ok: false, reason: 'fatal_pending' };
    const patch = battleEntryRevertPatch(flag);
    if (patch.convoy) parsed.convoy = patch.convoy;
    if (patch.accessories) parsed.accessories = patch.accessories;
    if (patch.scrolls) parsed.scrolls = patch.scrolls;
    if (patch.gold !== undefined) parsed.gold = patch.gold;
    if (patch.visionChargesRemaining !== undefined)
      parsed.visionChargesRemaining = patch.visionChargesRemaining;
    if (patch.visionCount !== undefined) parsed.visionCount = patch.visionCount;
    if (patch.rngSeed !== undefined) parsed.rngSeed = patch.rngSeed;
    if (patch.rewardRerollsSpent !== undefined)
      parsed.rewardRerollsSpent = patch.rewardRerollsSpent;
    if (patch.prologueVisionGranted !== undefined)
      parsed.prologueVisionGranted = patch.prologueVisionGranted;
    if (patch.removeConvoyUid && parsed.convoy && typeof parsed.convoy === 'object') {
      for (const bucket of ['consumables', 'weapons']) {
        if (Array.isArray(parsed.convoy[bucket]))
          parsed.convoy[bucket] = parsed.convoy[bucket].filter(
            (item) => item?.uid !== patch.removeConvoyUid,
          );
      }
    }
    forgetUndoneOf(parsed, flag.startedAt);
    parsed.battleInProgress = null;
    parsed.savedAt = computeNextRunSavedAt(slotNumber);
    setItemFreeingSpace(key, JSON.stringify(parsed), slotNumber);
    noteRunSave(slotNumber, parsed);
    if (onSave) {
      try {
        onSave(parsed);
      } catch (err) {
        console.warn('[RunManager] onSave callback error:', err?.message || err);
      }
    }
    return { ok: true };
  } catch (err) {
    const isQuota = isQuotaExceededError(err);
    console.warn('[RunManager] clearBattleInProgressInSave failed:', err?.message || err);
    return { ok: false, reason: isQuota ? 'quota' : 'write_error', isQuotaError: isQuota };
  }
}

/**
 * Read the slot's run. `restore` is `RunManager.fromJSON`, handed in by RunManager.js's
 * `loadRun`, so this file never imports the class.
 */
export function loadRunWith(restore, gameData, slotNumber) {
  const key = resolveRunKey(slotNumber);
  if (!key) return null;
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    const saved = JSON.parse(raw);
    // A run that needs a newer client is left exactly as stored (engine/RunFormat.js).
    const formatBlock = runFormatBlock(saved);
    if (formatBlock) {
      console.warn(
        `[RunManager] slot ${slotNumber ?? '(legacy)'} needs a newer client:`,
        formatBlock.missing.join(', ') || `format ${formatBlock.format}`,
      );
      return null;
    }
    const { savedAt, runRecordId } = saved; // fromJSON may take the object over
    const rm = restore(saved, gameData);
    noteRunSave(slotNumber, { savedAt, runRecordId }, rm);
    return rm;
  } catch (err) {
    console.error(
      `[RunManager] loadRun failed for slot ${slotNumber ?? '(legacy)'}:`,
      err?.message || err,
    );
    return null;
  }
}

export function hasSavedRun(slotNumber) {
  const key = resolveRunKey(slotNumber);
  if (!key) return false;
  try {
    return localStorage.getItem(key) !== null;
  } catch (_) {
    return false;
  }
}

/**
 * True while a settled run's payout has not reached meta on disk (the meta
 * write failed). The run save must then be kept: it is the only record the
 * payout can be retried from (RunComplete retries on the next Continue).
 */
export function endRunPayoutPending(runManager, meta) {
  const rewards = runManager?.endRunRewards;
  return Boolean(meta && rewards && rewards.appliedToMeta !== true);
}

/** True when the slot's stored save is a finished run. Reads only: this tab takes nothing over. */
function holdsFinishedRun(slot) {
  try {
    return Boolean(JSON.parse(localStorage.getItem(getRunKey(slot)))?.endRunRewards);
  } catch {
    return false;
  }
}

/**
 * Retry a kept run's pending payout (its meta write failed at run end), then
 * drop the save once paid. Called where the player lands between runs and again as they
 * begin one, so a new run never replaces a save whose rewards were not credited yet.
 * A run still being played is another tab's: loading it here would make it this tab's to
 * replace (RunSaveOwnership), so only a finished one is loaded.
 * @returns {'none' | 'paid' | 'owed'} 'paid': credited and the save cleared; 'owed': the
 *   rewards still can't be written, and the save must stay
 */
export function retryPendingEndRunPayoutWith(
  restore,
  gameData,
  meta,
  slot,
  { onClear = null } = {},
) {
  if (!meta || !isValidSlotNumber(slot) || !holdsFinishedRun(slot)) return 'none';
  const rm = loadRunWith(restore, gameData, slot);
  if (!rm?.endRunRewards) return 'none';
  rm.settleEndRunRewards(meta, rm.endRunRewards.result);
  if (endRunPayoutPending(rm, meta)) return 'owed';
  clearSavedRun(onClear, slot, { runManager: rm });
  return 'paid';
}

/**
 * Settle end-of-run rewards into meta, then immediately persist the run with
 * endRunRewards.appliedToMeta so a reload before RunComplete clears the save
 * re-reads the settled record instead of paying valor/supply a second time.
 * Without a slot (dev/QA routes, tutorial) there is nothing to persist.
 * @returns {object} the settled rewards summary
 */
export function settleAndPersistEndRun(runManager, meta, result, { onSave = null, slot } = {}) {
  const rewards = runManager.settleEndRunRewards(meta, result);
  if (isValidSlotNumber(slot)) {
    const saved = saveRun(runManager, onSave, slot);
    if (!saved?.ok)
      console.warn('[RunManager] settled run could not be persisted:', saved?.reason || saved);
  }
  return rewards;
}

/**
 * Remove the slot's run save. A caller ending a run passes its `runManager`, and nothing is
 * removed when the slot has moved on without it; a caller starting a new run passes the new
 * run, which has claimed the slot (claimSlotForNewRun).
 */
export function clearSavedRun(onClear, slotNumber, { runManager = null } = {}) {
  if (refuseSupersededRun(runManager)) return;
  const { slot, usedFallback, persistedActiveSlot } = resolveSlotNumberForClear(slotNumber);
  if (!slot) {
    markStartup('run_clear_missing_slot_resolution_failed', {
      slot: null,
      requestedSlot: Number.isFinite(slotNumber) ? slotNumber : null,
      persistedActiveSlot,
      usedFallback: false,
    });
    return;
  }
  if (usedFallback) {
    markStartup('run_clear_slot_fallback_used', {
      slot,
      usedFallback: true,
    });
  }
  const key = getRunKey(slot);
  const floorKey = getRunClockFloorKey(slot);
  let abandonedRun = null;
  try {
    const raw = localStorage.getItem(key);
    if (raw !== null) abandonedRun = JSON.parse(raw);
  } catch {
    /* Unknown run identity cannot authorize a cloud deletion. */
  }
  try {
    localStorage.removeItem(key);
    localStorage.removeItem(floorKey);
    noteRunCleared(slot);
  } catch (_) {
    /* ignore */
  }
  if (onClear) onClear(slot, abandonedRun);
}

/**
 * Restore a run's entry-time state from its battle flag (Continue from Map, and the
 * prologue's restart): convoy, accessories, scrolls, gold, Vision, RNG, then the flag cleared.
 * A function of the run, not a method, so a borrowed `revertBattleInProgressToEntry`
 * works on any run-shaped object.
 */
export function applyBattleEntryRevert(run, flag) {
  const patch = battleEntryRevertPatch(flag);
  if (patch.convoy) run.convoy = patch.convoy;
  if (patch.accessories) run.accessories = patch.accessories;
  if (patch.scrolls) run.scrolls = patch.scrolls;
  if (patch.gold !== undefined) run.gold = patch.gold;
  if (patch.visionChargesRemaining !== undefined)
    run.visionChargesRemaining = patch.visionChargesRemaining;
  if (patch.visionCount !== undefined) run.visionCount = patch.visionCount;
  if (patch.rngSeed !== undefined) run.rngSeed = patch.rngSeed;
  if (patch.rewardRerollsSpent !== undefined) run.rewardRerollsSpent = patch.rewardRerollsSpent;
  if (patch.prologueVisionGranted !== undefined)
    run.prologueVisionGranted = patch.prologueVisionGranted;
  if (patch.removeConvoyUid) run.removeFromConvoyByUid(patch.removeConvoyUid);
  run.battleInProgress = null;
  return true;
}
