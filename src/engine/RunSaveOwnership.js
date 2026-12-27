// Which run save this browser tab is playing.
//
// Two tabs can hold the same slot. The one left behind must never write over the newer
// run, delete it, or cash it in: its loss would mark the shared run id as paid, and the
// real win would then pay nothing. So the tab remembers, for each slot, the save it last
// read or wrote (its stamp: run id and savedAt), and before it saves, clears or settles a
// run it checks that the slot still holds that save.
//
// The memory belongs to the tab, not to one RunManager: Continue from Map rewrites the
// slot and loads a second RunManager from it. A new run is held to it too: opening a slot
// notes what it holds (noteSlotOpened), and the run begun there claims the slot only while
// it still holds that (claimSlotForNewRun), so a menu left open never replaces a run the
// player has not seen. A RunManager that did neither is not checked until its first save.
//
// Stamps are compared, never the saved text: SaveSpace may shed another slot's rewind
// history without changing what run it holds. Two writes at the very same instant can
// still race; localStorage has no lock to prevent that.
import { getRunKey } from './SlotManager.js';

export const SAVE_SUPERSEDED = 'superseded';

const EMPTY = 'empty';
const known = new Map(); // slot -> the stamp this tab last read or wrote, or EMPTY
const knownSavedAt = new Map(); // slot -> that save's savedAt, or null
const slotOf = new WeakMap(); // RunManager -> the slot it was read from or saved to
let listener = null;

function stampOf(run) {
  if (run === null) return EMPTY;
  return `${run?.runRecordId ?? ''}|${Number.isFinite(run?.savedAt) ? run.savedAt : ''}`;
}

/** The stamp the slot holds now; null when it can't be read (which proves nothing). */
function storedStamp(slot) {
  try {
    const raw = localStorage.getItem(getRunKey(slot));
    return stampOf(raw ? JSON.parse(raw) : null);
  } catch {
    return null;
  }
}

/** This tab just read or wrote `run` (the stored object) in `slot`, for `runManager`. */
export function noteRunSave(slot, run, runManager = null) {
  known.set(slot, stampOf(run));
  knownSavedAt.set(slot, Number.isFinite(run?.savedAt) ? run.savedAt : null);
  if (runManager && typeof runManager === 'object') slotOf.set(runManager, slot);
}

/** The player opened `slot`: what it holds now is what a run begun there may replace. */
export function noteSlotOpened(slot) {
  const stamp = storedStamp(slot);
  if (stamp === null) {
    // Unreadable: nothing to compare with later.
    known.delete(slot);
    knownSavedAt.delete(slot);
    return;
  }
  known.set(slot, stamp);
  const savedAt = stamp === EMPTY ? NaN : parseFloat(stamp.slice(stamp.lastIndexOf('|') + 1));
  knownSavedAt.set(slot, Number.isFinite(savedAt) ? savedAt : null);
}

/**
 * A new run is about to begin in `slot`. False, telling the player, when the slot no longer
 * holds what they opened; otherwise the run is the slot's from now on, saved or not.
 */
export function claimSlotForNewRun(slot, runManager) {
  if (!Number.isInteger(slot)) return true; // dev routes
  if (!known.has(slot)) noteSlotOpened(slot);
  const stored = storedStamp(slot);
  if (known.has(slot) && stored !== null && stored !== known.get(slot)) {
    tellPlayer({ runRemains: stored !== EMPTY, beginning: true });
    return false;
  }
  slotOf.set(runManager, slot);
  return true;
}

/** This tab just emptied `slot`. */
export function noteRunCleared(slot) {
  known.set(slot, EMPTY);
  knownSavedAt.set(slot, null);
}

/** True when the slot still holds the save this RunManager was read from or last wrote. */
export function isRunSaveCurrent(runManager, slot) {
  if (!runManager || slotOf.get(runManager) !== slot) return false;
  const expected = known.get(slot);
  return expected !== EMPTY && storedStamp(slot) === expected;
}

/**
 * True when the slot this run lives in was changed by something other than this tab: it
 * was played on, ended or deleted elsewhere. False for a new run and for a run without a
 * slot (dev routes, chapter replays).
 */
export function isRunSuperseded(runManager) {
  const slot = runManager && typeof runManager === 'object' ? slotOf.get(runManager) : undefined;
  if (slot === undefined || !known.has(slot)) return false;
  const stored = storedStamp(slot);
  return stored !== null && stored !== known.get(slot);
}

/**
 * savedAt of the save in `slot`, or null. A run that has just passed isRunSuperseded holds
 * the stored save, so its time is known without parsing the whole save a second time.
 */
export function storedRunSavedAt(slot, runManager = null) {
  if (runManager && slotOf.get(runManager) === slot && knownSavedAt.has(slot))
    return knownSavedAt.get(slot);
  try {
    const savedAt = JSON.parse(localStorage.getItem(getRunKey(slot)))?.savedAt;
    return Number.isFinite(savedAt) ? savedAt : null;
  } catch {
    return null;
  }
}

function tellPlayer(result) {
  const tell = listener;
  listener = null;
  try {
    tell?.(result);
  } catch (error) {
    console.warn('[RunSaveOwnership] notice failed:', error?.message || error);
  }
}

/** isRunSuperseded, telling the player (once a page) when it is. Every refusal asks this. */
export function refuseSupersededRun(runManager) {
  if (!isRunSuperseded(runManager)) return false;
  tellPlayer({ runRemains: storedStamp(slotOf.get(runManager)) !== EMPTY });
  return true;
}

/**
 * For a tab the player comes back to: is the run on screen out of date? A run this tab has
 * itself finished and cleared is not; its result screen may stay up.
 */
export function checkRunOnReturn(runManager) {
  if (known.get(slotOf.get(runManager)) === EMPTY) return false;
  return refuseSupersededRun(runManager);
}

/** Who tells the player: called at most once, with whether a newer run is there to load. */
export function onRunSuperseded(fn) {
  listener = fn;
}
