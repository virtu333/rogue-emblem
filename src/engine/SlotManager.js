// SlotManager.js — Pure utility module for save slot management
// No Phaser deps.

import { everFallenUnits } from './LaidToRest.js';
import { placeNameHere } from './PlaceNames.js';
import { HintManager } from './HintManager.js';
import { ALWAYS_MET_LORD_NAMES, lordNamesInRun, lordsMetOfMetaSave } from './LordsMet.js';
import {
  discoveriesInRun,
  discoveriesOfMetaSave,
  mergeDiscoveries,
} from './CompendiumDiscovery.js';
import { isPrologueRun } from './ScriptedBattle.js';
import { withoutBalanceRevisionMarker } from './BalanceRevisionMarker.js';
import { runFormatBlock } from './RunFormat.js';
import {
  DEVICE_ACHIEVEMENTS_KEY,
  achievementsOnDevice,
  keepAccountAchievements,
} from './AchievementStore.js';

export const MAX_SLOTS = 3;
// MetaProgressionManager.PROLOGUE_STATES, read raw here (the summary never loads a manager).
const PROLOGUE_SUMMARY_STATES = ['none', 'in_progress', 'skipped', 'complete'];
const META_KEY_PREFIX = 'emblem_rogue_slot_';
const META_KEY_SUFFIX = '_meta';
const RUN_KEY_SUFFIX = '_run';
const RUN_CLOCK_FLOOR_SUFFIX = '_run_clock_floor';
const META_CLOCK_FLOOR_SUFFIX = '_meta_clock_floor';
export const ACTIVE_SLOT_KEY = 'emblem_rogue_active_slot';

// Old keys (pre-slot system)
const OLD_META_KEY = 'emblem_rogue_meta_save';
const OLD_RUN_KEY = 'emblem_rogue_run_save';

export function getMetaKey(slot) {
  return `${META_KEY_PREFIX}${slot}${META_KEY_SUFFIX}`;
}

export function getRunKey(slot) {
  return `${META_KEY_PREFIX}${slot}${RUN_KEY_SUFFIX}`;
}

export function getRunClockFloorKey(slot) {
  return `${META_KEY_PREFIX}${slot}${RUN_CLOCK_FLOOR_SUFFIX}`;
}

export function getMetaClockFloorKey(slot) {
  return `${META_KEY_PREFIX}${slot}${META_CLOCK_FLOOR_SUFFIX}`;
}

export const getSlotQuarantineKey = (slot) => `${META_KEY_PREFIX}${slot}_quarantine`;
export const getSlotPairJournalKey = (slot) => `${META_KEY_PREFIX}${slot}_pair_journal`;
export const getSlotRecoveryOwnerKey = (slot) => `${META_KEY_PREFIX}${slot}_recovery_owner`;
export const getSlotCloudPendingKey = (slot) => `${META_KEY_PREFIX}${slot}_cloud_pending`;
/**
 * The seed of the run the slot's shrine offered but has not begun (utils/pendingRunSeed.js):
 * device-local, never synced or archived; deleteSlot clears it.
 */
export const getSlotPendingSeedKey = (slot) => `${META_KEY_PREFIX}${slot}_pendingSeed`;
/** The Omens the slot chose last (utils/omenChoice.js): device-local; deleteSlot clears it. */
export const getSlotOmensKey = (slot) => `${META_KEY_PREFIX}${slot}_omens`;
export const UNKNOWN_SLOT_RECOVERY_OWNER = Symbol('unknown-slot-recovery-owner');

function parseRecoveryOwner(raw) {
  const record = parseMetaObject(raw);
  return record?.version === 1 && typeof record.userId === 'string' && record.userId.trim()
    ? record.userId
    : UNKNOWN_SLOT_RECOVERY_OWNER;
}

/** An archived copy retains account ownership after its canonical keys are discarded. */
export function getSlotRecoveryOwner(slot, storage = globalThis.localStorage) {
  try {
    const raw = storage.getItem(getSlotRecoveryOwnerKey(slot));
    if (raw !== null) return parseRecoveryOwner(raw);
    const pendingRaw = storage.getItem(getSlotCloudPendingKey(slot));
    if (pendingRaw !== null) return parseRecoveryOwner(pendingRaw);
    const archiveRaw = storage.getItem(getSlotQuarantineKey(slot));
    if (archiveRaw === null) return null;
    const archive = parseMetaObject(archiveRaw);
    if (!archive?.values || typeof archive.values !== 'object') return UNKNOWN_SLOT_RECOVERY_OWNER;
    // Older verified archives predate owner markers. Absence is unassigned;
    // malformed records remain unknown and may never be assigned implicitly.
    if (!Object.hasOwn(archive.values, getSlotRecoveryOwnerKey(slot))) {
      return archive.version === 1 &&
        archive.slot === slot &&
        ['archiving', 'archived'].includes(archive.state) &&
        getSlotDataKeys(slot)
          .filter(
            (key) => ![getSlotRecoveryOwnerKey(slot), getSlotCloudPendingKey(slot)].includes(key),
          )
          .every(
            (key) =>
              Object.hasOwn(archive.values, key) &&
              (archive.values[key] === null || typeof archive.values[key] === 'string'),
          )
        ? null
        : UNKNOWN_SLOT_RECOVERY_OWNER;
    }
    const archivedOwner = archive.values[getSlotRecoveryOwnerKey(slot)];
    if (archivedOwner === null) return null;
    return typeof archivedOwner === 'string'
      ? parseRecoveryOwner(archivedOwner)
      : UNKNOWN_SLOT_RECOVERY_OWNER;
  } catch {
    return UNKNOWN_SLOT_RECOVERY_OWNER;
  }
}

export function isSlotRecoveryOwnedBy(slot, userId, storage = globalThis.localStorage) {
  return typeof userId === 'string' && getSlotRecoveryOwner(slot, storage) === userId;
}

/** The canonical bytes a discard must preserve, including absent keys. */
export function getSlotDataKeys(slot) {
  return [
    getMetaKey(slot),
    getRunKey(slot),
    getRunClockFloorKey(slot),
    getMetaClockFloorKey(slot),
    `${META_KEY_PREFIX}${slot}_cloud_conflict`,
    `${META_KEY_PREFIX}${slot}_hints`,
    getSlotRecoveryOwnerKey(slot),
    getSlotCloudPendingKey(slot),
  ];
}

/** Recovery records reserve their slot, even after its canonical keys were removed. */
export function hasSlotRecoveryRecord(slot) {
  try {
    return [
      getSlotQuarantineKey(slot),
      getSlotPairJournalKey(slot),
      getSlotRecoveryOwnerKey(slot),
      getSlotCloudPendingKey(slot),
    ].some((key) => localStorage.getItem(key) !== null);
  } catch {
    return true;
  }
}

/** Read-only inspection; missing metadata alone is not evidence of an empty slot. */
export function inspectSlot(slot, storage = globalThis.localStorage) {
  let raw = {};
  try {
    for (const key of [
      ...getSlotDataKeys(slot),
      getSlotQuarantineKey(slot),
      getSlotPairJournalKey(slot),
    ])
      raw[key] = storage.getItem(key);
  } catch {
    return { status: 'unreadable', raw, meta: parseMetaObject(raw[getMetaKey(slot)]) };
  }
  const metaObject = parseMetaObject(raw[getMetaKey(slot)]);
  const meta = isReadableMetaShape(metaObject) ? metaObject : null;
  const runObject = parseMetaObject(raw[getRunKey(slot)]);
  const conflictObject = parseMetaObject(raw[`${META_KEY_PREFIX}${slot}_cloud_conflict`]);
  const exportDiscardPending = [meta, runObject, conflictObject].some(
    (record) => record?._exportDiscardPending === true,
  );
  const run = isReadableRunShape(runObject) ? runObject : null;
  const hasRunData = raw[getRunKey(slot)] !== null;
  const recovery =
    raw[getSlotQuarantineKey(slot)] !== null ||
    raw[getSlotPairJournalKey(slot)] !== null ||
    raw[getSlotRecoveryOwnerKey(slot)] !== null ||
    raw[getSlotCloudPendingKey(slot)] !== null;
  const occupied =
    [getMetaKey(slot), getRunKey(slot), `${META_KEY_PREFIX}${slot}_cloud_conflict`].some(
      (key) => raw[key] !== null,
    ) || recovery;
  return {
    status: recovery
      ? 'recovery-required'
      : !occupied
        ? 'empty'
        : meta && !exportDiscardPending && (!hasRunData || run)
          ? 'valid'
          : 'damaged',
    raw,
    meta,
    hasRunData,
    runParseable: Boolean(run),
  };
}

// Legacy saves may omit these fields. If supplied, the fields the slot UI
// reads must retain their container shapes; parsing JSON alone is insufficient.
export function isReadableMetaShape(meta) {
  if (
    !meta ||
    typeof meta !== 'object' ||
    Array.isArray(meta) ||
    meta._exportDiscardPending === true
  )
    return false;
  for (const key of [
    'purchasedUpgrades',
    'skillAssignments',
    'lordSelection',
    'retiredUpgradeRefunds',
  ]) {
    if (meta[key] != null && (typeof meta[key] !== 'object' || Array.isArray(meta[key])))
      return false;
  }
  for (const key of ['milestones', 'runRecords', 'lordsMet', 'deeds']) {
    if (meta[key] != null && !Array.isArray(meta[key])) return false;
  }
  return true;
}

export function isReadableRunShape(run) {
  if (!run || typeof run !== 'object' || Array.isArray(run) || run._exportDiscardPending === true)
    return false;
  if (
    run.roster != null &&
    (!Array.isArray(run.roster) ||
      run.roster.some((unit) => !unit || typeof unit !== 'object' || Array.isArray(unit)))
  )
    return false;
  if (run.nodeMap != null && (typeof run.nodeMap !== 'object' || Array.isArray(run.nodeMap)))
    return false;
  if (
    run.nodeMap?.nodes != null &&
    (!Array.isArray(run.nodeMap.nodes) ||
      run.nodeMap.nodes.some((node) => !node || typeof node !== 'object' || Array.isArray(node)))
  )
    return false;
  return true;
}

/** Count of occupied slots, including damaged and recovery-only saves. */
export function getSlotCount() {
  return getOccupiedSlots().length;
}

/** Array of slot numbers containing save or recovery evidence. */
export function getOccupiedSlots() {
  const occupied = [];
  for (let i = 1; i <= MAX_SLOTS; i++) {
    if (inspectSlot(i).status !== 'empty') occupied.push(i);
  }
  return occupied;
}

/**
 * Parse slot meta JSON and accept only non-null, non-array objects.
 * Returns parsed object for valid meta, otherwise null.
 */
function parseMetaObject(raw) {
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || Array.isArray(parsed) || typeof parsed !== 'object') return null;
    return parsed;
  } catch (_) {
    return null;
  }
}

/** First empty slot number (1-3), or null if all full. */
export function getNextAvailableSlot() {
  for (let i = 1; i <= MAX_SLOTS; i++) {
    if (inspectSlot(i).status === 'empty') return i;
  }
  return null;
}

/**
 * Summary info for a slot. Returns null only when no slot evidence exists.
 * If meta is valid but run JSON is corrupt, returns summary with runCorrupt: true.
 * @returns {{ slot, valor, supply, runsCompleted, runsStarted, upgradesOwned, metaSavedAt, hasActiveRun, actReached, runCorrupt } | null}
 */
export function getSlotSummary(slot, storage = globalThis.localStorage) {
  const inspection = inspectSlot(slot, storage);
  if (inspection.status === 'empty') return null;
  const meta = inspection.meta || {};
  const summary = {
    slot,
    milestones: Array.isArray(meta.milestones) ? meta.milestones.slice() : [],
    valor: meta.totalValor ?? meta.totalRenown ?? 0,
    supply: meta.totalSupply ?? meta.totalRenown ?? 0,
    runsCompleted: meta.runsCompleted || 0,
    // Pre-tracking saves: finished runs are a floor on started runs.
    runsStarted: Math.max(meta.runsStarted || 0, meta.runsCompleted || 0),
    // Home base upgrade levels bought (metaUpgrades), summed across upgrades.
    upgradesOwned: Object.values(
      meta.purchasedUpgrades && typeof meta.purchasedUpgrades === 'object'
        ? withoutBalanceRevisionMarker(meta.purchasedUpgrades)
        : {},
    ).reduce((sum, level) => sum + Math.max(0, Math.trunc(Number(level) || 0)), 0),
    // When this slot's progression last saved (MetaProgressionManager `savedAt`).
    metaSavedAt: Number.isFinite(meta.savedAt) ? meta.savedAt : null,
    // Where the prologue stands on this save (routing: PrologueRouting.js).
    prologue: PROLOGUE_SUMMARY_STATES.includes(meta.prologue?.state) ? meta.prologue.state : 'none',
    hasActiveRun: false,
    actReached: null,
    runCorrupt: false,
  };

  if (inspection.status !== 'valid') {
    return {
      ...summary,
      slotStatus: inspection.status,
      recoveryRequired: true,
      metaDamaged: !inspection.meta,
      runCorrupt:
        inspection.status === 'unreadable' || (inspection.hasRunData && !inspection.runParseable),
      runRecoverable: inspection.runParseable === true,
      savedAt: Number.isFinite(parseMetaObject(inspection.raw[getRunKey(slot)])?.savedAt)
        ? parseMetaObject(inspection.raw[getRunKey(slot)]).savedAt
        : null,
    };
  }

  const runRaw = inspection.raw[getRunKey(slot)];
  if (runRaw !== null) {
    try {
      const run = JSON.parse(runRaw);
      if (!run || typeof run !== 'object' || Array.isArray(run)) throw new Error('Invalid run');
      summary.hasActiveRun = true;
      summary.actReached = (run.actIndex || 0) + 1;
      // The prologue's run (RunManager mode 'prologue'): its cards and Resume say so.
      summary.prologueRun = isPrologueRun(run);
      // A run this client cannot load (engine/RunFormat.js): the card says so, Continue is
      // not offered, and the stored save is never written by this client.
      summary.needsNewerClient = runFormatBlock(run) !== null;
      summary.savedAt = Number.isFinite(run.savedAt) ? run.savedAt : null;
      summary.runRecordId = run.runRecordId ?? null;
      const node = run.nodeMap?.nodes?.find((entry) => entry.id === run.currentNodeId);
      summary.rosterNames = (run.roster || []).slice(0, 3).map((unit) => unit.name);
      // Presentation extras for the save screen (read-only; never written back).
      const roster = Array.isArray(run.roster) ? run.roster : [];
      summary.rosterSize = roster.length;
      summary.roster = roster.slice(0, 4).map((unit) => ({
        name: unit?.name || '',
        className: unit?.className || '',
        isLord: Boolean(unit?.isLord),
        tier: unit?.tier || 'base',
        isCommander: Boolean(unit?.isCommander),
      }));
      summary.actId = Array.isArray(run.actSequence) ? run.actSequence[run.actIndex || 0] : null;
      summary.actCount = Array.isArray(run.actSequence) ? run.actSequence.length : null;
      summary.difficultyId = typeof run.difficultyId === 'string' ? run.difficultyId : null;
      summary.nodeType = node?.type || null;
      summary.stage = node && Number.isFinite(node.row) ? node.row + 1 : null;
      const bip = run.battleInProgress;
      const battleNodeId = bip?.nodeId || run.currentNodeId;
      const templateId =
        bip?.checkpoint?.battleConfig?.templateId ||
        bip?.battleParams?.templateId ||
        run.battleConfigsByNodeId?.[battleNodeId]?.templateId ||
        node?.templateId ||
        node?.battleParams?.templateId;
      summary.templateId = typeof templateId === 'string' ? templateId : null;
      // The named place a battle was left at (its map's name stands in for a stop with none).
      summary.place = placeNameHere(run.nodeMap?.nodes?.find((entry) => entry.id === battleNodeId));
      summary.battleIsBoss = bip?.isBoss === true || node?.type === 'boss';
      summary.battleSuspended = Boolean(run.battleInProgress?.checkpoint);
      summary.completedBattles = run.completedBattles || 0;
      summary.location = node
        ? `${node.type} node${Number.isFinite(node.row) ? ` · stage ${node.row + 1}` : ''}`
        : 'Act start';
    } catch (_) {
      summary.hasActiveRun = false;
      summary.runCorrupt = true;
      summary.recoveryRequired = true;
      summary.slotStatus = 'damaged';
      console.error(`[SlotManager] Corrupt run data in slot ${slot}`);
    }
  }

  return summary;
}

const SEEN_FIELDS = ['runRecordId', 'savedAt', 'valor', 'supply', 'upgradesOwned', 'runsStarted'];

/**
 * Do two summaries of a slot show the player the same save: the same run at the same point,
 * and the same progress? (Bookkeeping that opening a slot may write is not a change.)
 */
export function isSameSlotSave(seen, current) {
  if (!seen || !current) return !seen && !current;
  return SEEN_FIELDS.every((field) => (seen[field] ?? null) === (current[field] ?? null));
}

/** Delete both meta and run data for a slot (and hint state). */
export function deleteSlot(slot) {
  try {
    localStorage.removeItem(getMetaKey(slot));
    localStorage.removeItem(getRunKey(slot));
    localStorage.removeItem(getRunClockFloorKey(slot));
    localStorage.removeItem(getMetaClockFloorKey(slot));
    localStorage.removeItem(`emblem_rogue_slot_${slot}_cloud_conflict`);
    localStorage.removeItem(getSlotRecoveryOwnerKey(slot));
    localStorage.removeItem(getSlotCloudPendingKey(slot));
    localStorage.removeItem(getSlotPendingSeedKey(slot));
    localStorage.removeItem(getSlotOmensKey(slot));
  } catch (err) {
    console.warn('[SlotManager] deleteSlot failed:', err?.message || err);
  }
  HintManager.deleteForSlot(slot);
}

/** Get the currently active slot number (1-3), or null. */
export function getActiveSlot() {
  try {
    const val = localStorage.getItem(ACTIVE_SLOT_KEY);
    return val ? Number(val) : null;
  } catch (_) {
    return null;
  }
}

/** Set the active slot number. */
export function setActiveSlot(slot) {
  try {
    localStorage.setItem(ACTIVE_SLOT_KEY, String(slot));
  } catch (err) {
    console.warn('[SlotManager] setActiveSlot failed:', err?.message || err);
  }
}

/**
 * Migrate old single-save data to slot 1.
 * Safe to call multiple times — only acts if old keys exist.
 */
export function migrateOldSaves() {
  try {
    let migratedAny = false;

    const oldMeta = localStorage.getItem(OLD_META_KEY);
    if (oldMeta && !localStorage.getItem(getMetaKey(1))) {
      localStorage.setItem(getMetaKey(1), oldMeta);
      migratedAny = true;
    }
    if (oldMeta) localStorage.removeItem(OLD_META_KEY);

    const oldRun = localStorage.getItem(OLD_RUN_KEY);
    if (oldRun && !localStorage.getItem(getRunKey(1))) {
      localStorage.setItem(getRunKey(1), oldRun);
      migratedAny = true;
    }
    if (oldRun) localStorage.removeItem(OLD_RUN_KEY);

    if (migratedAny) {
      setActiveSlot(1);
    }
  } catch (err) {
    console.warn('[SlotManager] migrateOldSaves failed:', err?.message || err);
  }
}

/** Check if any slot (1-3) contains the given milestone. */
export function hasAnySlotMilestone(milestone) {
  for (let i = 1; i <= MAX_SLOTS; i++) {
    try {
      const raw = localStorage.getItem(getMetaKey(i));
      if (!raw) continue;
      const saved = JSON.parse(raw);
      if (Array.isArray(saved.milestones) && saved.milestones.includes(milestone)) return true;
    } catch (_) {
      /* ignore */
    }
  }
  return false;
}

/** The meta saves of the slots that hold one, as written. An unreadable slot is left out. */
export function metaSavesInSlots() {
  const saves = [];
  for (let i = 1; i <= MAX_SLOTS; i++) {
    try {
      const meta = JSON.parse(localStorage.getItem(getMetaKey(i)) || 'null');
      if (meta && typeof meta === 'object') saves.push(meta);
    } catch (_) {
      /* an unreadable slot adds nothing */
    }
  }
  return saves;
}

/**
 * Deed ids earned in any slot (1-3): each save's record, plus the deeds on its run's
 * units (living and fallen), so saves from before the record still count. Read
 * cross-slot like hasAnySlotMilestone, so the Title-screen Compendium matches in-run.
 * @returns {Set<string>}
 */
export function earnedDeedIdsAcrossSlots() {
  const ids = new Set();
  const addUnits = (units) => {
    for (const unit of Array.isArray(units) ? units : [])
      for (const entry of Array.isArray(unit?.deeds?.earned) ? unit.deeds.earned : [])
        if (typeof entry?.id === 'string') ids.add(entry.id);
  };
  for (let i = 1; i <= MAX_SLOTS; i++) {
    try {
      const meta = JSON.parse(localStorage.getItem(getMetaKey(i)) || 'null');
      for (const id of Array.isArray(meta?.deedsEarned) ? meta.deedsEarned : [])
        if (typeof id === 'string') ids.add(id);
      const run = JSON.parse(localStorage.getItem(getRunKey(i)) || 'null');
      addUnits(run?.roster);
      addUnits(everFallenUnits(run));
    } catch (_) {
      /* an unreadable slot adds nothing */
    }
  }
  return ids;
}

/**
 * Lords met in any slot (1-3): each save's record (or its backfill for saves from
 * before it) plus the lords of its run, living and fallen. Read cross-slot like
 * earnedDeedIdsAcrossSlots, so the Title-screen Compendium matches in-run. Edric and
 * Sera are always met.
 * @returns {Set<string>}
 */
export function metLordNamesAcrossSlots() {
  const names = new Set(ALWAYS_MET_LORD_NAMES);
  for (let i = 1; i <= MAX_SLOTS; i++) {
    try {
      const meta = JSON.parse(localStorage.getItem(getMetaKey(i)) || 'null');
      if (meta) for (const name of lordsMetOfMetaSave(meta)) names.add(name);
      const run = JSON.parse(localStorage.getItem(getRunKey(i)) || 'null');
      for (const name of lordNamesInRun(run)) names.add(name);
    } catch (_) {
      /* an unreadable slot adds nothing */
    }
  }
  return names;
}

/**
 * Items and skills met in any slot (1-3): each save's lists (or their backfill for saves
 * from before them) plus what its run holds. Read cross-slot like the lords met, so the
 * Title-screen Compendium matches in-run.
 * @returns {{ items: string[], skills: string[] }}
 */
export function discoveriesAcrossSlots() {
  const found = [];
  for (let i = 1; i <= MAX_SLOTS; i++) {
    try {
      const meta = JSON.parse(localStorage.getItem(getMetaKey(i)) || 'null');
      if (meta) found.push(discoveriesOfMetaSave(meta));
      found.push(discoveriesInRun(JSON.parse(localStorage.getItem(getRunKey(i)) || 'null')));
    } catch (_) {
      /* an unreadable slot adds nothing */
    }
  }
  return mergeDiscoveries(...found);
}

/** Tag retained recovery evidence before sign-out; never reassign an existing owner. */
export function prepareRecoveryLogout(userId, storage = globalThis.localStorage) {
  const markers = [];
  try {
    for (let slot = 1; slot <= MAX_SLOTS; slot++) {
      const inspection = inspectSlot(slot, storage);
      if (inspection.status === 'unreadable')
        throw new Error('Could not verify recovery data. Stay signed in and retry.');
      const conflict = inspection.raw[`${META_KEY_PREFIX}${slot}_cloud_conflict`] !== null;
      if (inspection.status === 'empty' || (inspection.status === 'valid' && !conflict)) continue;
      const owner = getSlotRecoveryOwner(slot, storage);
      const key = getSlotRecoveryOwnerKey(slot);
      if (owner !== null) {
        const raw = inspection.raw[key];
        if (raw !== null) markers.push({ key, raw });
        continue;
      }
      if (typeof userId !== 'string' || !userId.trim())
        throw new Error('Could not identify the recovery save owner. Stay signed in and retry.');
      const raw = JSON.stringify({ version: 1, userId, savedAt: Date.now() });
      storage.setItem(key, raw);
      if (storage.getItem(key) !== raw)
        throw new Error('Could not verify recovery ownership. Your saves were kept.');
      markers.push({ key, raw });
    }
    return { ok: true, markers };
  } catch (error) {
    return { ok: false, reason: error?.message || 'Could not preserve recovery ownership.' };
  }
}

/**
 * Whether logout keeps this slot on the device: damaged saves, recovery records and
 * unchosen device/cloud conflicts stay (blocked from play and upload); every other
 * slot is cleared by clearAllSlotData. The one predicate both read, so logout's
 * warning about what it discards (CloudSync.listLocalOnlySaves) names exactly the
 * slots it clears.
 */
export function isSlotKeptAtLogout(slot) {
  const inspection = inspectSlot(slot);
  const summary = getSlotSummary(slot);
  return Boolean(
    summary?.recoveryRequired ||
    summary?.runCorrupt ||
    inspection.raw[`${META_KEY_PREFIX}${slot}_cloud_conflict`] !== null,
  );
}

/**
 * Clear all slot data + active slot key. Used by logout. The device's copy of the
 * achievements goes too: it is the signed-out account's (its slots' metas carried it to the
 * cloud), and the next account to load a slot here would otherwise take it in as its own.
 * `userId`: the account signing out. What it earned is kept under its name for its next
 * sign-in here (with its only slot deleted, no meta carried it to the cloud).
 */
export function clearAllSlotData(userId = null) {
  const earned = achievementsOnDevice();
  let preserved = false;
  for (let i = 1; i <= MAX_SLOTS; i++) {
    if (isSlotKeptAtLogout(i)) {
      preserved = true;
      continue;
    }
    deleteSlot(i);
  }
  try {
    localStorage.removeItem(ACTIVE_SLOT_KEY);
    localStorage.removeItem(DEVICE_ACHIEVEMENTS_KEY);
  } catch (err) {
    console.warn('[SlotManager] clearAllSlotData failed:', err?.message || err);
  }
  keepAccountAchievements(userId, earned); // last: the cleared slots made room for it
  return !preserved;
}
