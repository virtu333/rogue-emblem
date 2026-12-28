// Two browser tabs on one slot. Each "tab" is its own copy of the game's modules over one
// shared storage, as in a browser.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { installFakeStorage } from './helpers/fakeStorage.js';
import { loadGameData } from './testData.js';

const gameData = loadGameData();
const RUN_KEY = 'emblem_rogue_slot_1_run';
let store;

async function openTab() {
  vi.resetModules();
  const runs = await import('../src/engine/RunManager.js');
  const ownership = await import('../src/engine/RunSaveOwnership.js');
  const { MetaProgressionManager } = await import('../src/engine/MetaProgressionManager.js');
  const { shedOtherSlotsHistory } = await import('../src/engine/SaveSpace.js');
  const { deleteSlot } = await import('../src/engine/SlotManager.js');
  const notice = vi.fn();
  ownership.onRunSuperseded(notice);
  const meta = () => new MetaProgressionManager(gameData.metaUpgrades, 'emblem_rogue_slot_1_meta');
  return { ...runs, ...ownership, shedOtherSlotsHistory, deleteSlot, meta, notice };
}

const stored = () => JSON.parse(store.getItem(RUN_KEY));

/** A run with something to pay, begun and saved in `tab`. */
function beginRun(tab, gold = 100) {
  const rm = new tab.RunManager(gameData);
  rm.startRun({ runSeed: 7 });
  rm.gold = gold;
  rm.completedBattles = 3;
  rm.metaBattlePoints = 20;
  expect(tab.saveRun(rm, null, 1).ok).toBe(true);
  return rm;
}

/** The old tab holds the run at 100 gold; the new tab has played it on to 900. */
async function twoTabs() {
  const old = await openTab();
  const oldRun = beginRun(old);
  const now = await openTab();
  const newRun = now.loadRun(gameData, 1);
  newRun.gold = 900;
  expect(now.saveRun(newRun, null, 1).ok).toBe(true);
  return { old, oldRun, now, newRun };
}

beforeEach(() => {
  store = installFakeStorage();
});

describe('a tab left behind on an older copy of the run', () => {
  it('cannot save over the newer run, and says so once', async () => {
    const { old, oldRun, now, newRun } = await twoTabs();
    const push = vi.fn();
    expect(old.saveRun(oldRun, push, 1)).toEqual({ ok: false, reason: 'superseded' });
    expect(old.saveRun(oldRun, push, 1).ok).toBe(false);
    expect(stored().gold).toBe(900);
    expect(push).not.toHaveBeenCalled();
    expect(old.notice.mock.calls).toEqual([[{ runRemains: true }]]);
    // The tab in front plays on undisturbed.
    expect(now.saveRun(newRun, null, 1).ok).toBe(true);
    expect(now.notice).not.toHaveBeenCalled();
  });

  it.each(['defeat', 'victory'])(
    'cannot cash the run in (%s) or delete it, and the real win still pays',
    async (result) => {
      const { old, oldRun, now, newRun } = await twoTabs();
      const oldMeta = old.meta();
      const before = store.getItem('emblem_rogue_slot_1_meta');
      old.settleAndPersistEndRun(oldRun, oldMeta, result, { slot: 1 });
      const onClear = vi.fn();
      old.clearSavedRun(onClear, 1, { runManager: oldRun });
      expect(stored().gold).toBe(900);
      expect(onClear).not.toHaveBeenCalled();
      expect(store.getItem('emblem_rogue_slot_1_meta')).toBe(before);

      const meta = now.meta();
      const valor = meta.totalValor;
      const paid = now.settleAndPersistEndRun(newRun, meta, 'victory', { slot: 1 });
      expect(paid.valor).toBeGreaterThan(0);
      expect(now.meta().totalValor).toBe(valor + paid.valor);
      now.clearSavedRun(null, 1, { runManager: newRun });
      expect(store.getItem(RUN_KEY)).toBeNull();
    },
  );

  it('cannot bring back a run that ended or was deleted elsewhere', async () => {
    const { old, oldRun, now } = await twoTabs();
    now.deleteSlot(1);
    expect(old.saveRun(oldRun, null, 1).reason).toBe('superseded');
    expect(store.getItem(RUN_KEY)).toBeNull();
    expect(old.notice).toHaveBeenCalledWith({ runRemains: false });
  });

  it('learns it on returning to the tab, before anything is saved', async () => {
    const { old, oldRun, now, newRun } = await twoTabs();
    expect(now.checkRunOnReturn(newRun)).toBe(false);
    expect(old.checkRunOnReturn(oldRun)).toBe(true);
    expect(old.notice).toHaveBeenCalledTimes(1);
  });
});

/** A run with a battle to resume, saved in slot 1 by `tab`. */
function suspend(tab, run) {
  run.beginBattleInProgress(run.getAvailableNodes()[0].id, {});
  expect(tab.saveRun(run, null, 1).ok).toBe(true);
}

/** A run about to begin in `tab`, not saved yet. */
function newRun(tab, gold) {
  const rm = new tab.RunManager(gameData);
  rm.startRun({ runSeed: 9 });
  rm.gold = gold;
  return rm;
}

describe('a menu left open on an older copy of the slot', () => {
  it.each(['the same run, played on', 'another run'])(
    'Continue from Map leaves the slot alone when it holds %s',
    async (which) => {
      const old = await openTab();
      suspend(old, beginRun(old));
      const chosen = old.loadRun(gameData, 1);
      const now = await openTab();
      const newer = which === 'another run' ? beginRun(now, 900) : now.loadRun(gameData, 1);
      newer.gold = 900;
      suspend(now, newer);
      const kept = store.getItem(RUN_KEY);
      const push = vi.fn();
      expect(old.clearBattleInProgressInSave(push, 1, { runManager: chosen })).toEqual({
        ok: false,
        reason: 'superseded',
      });
      expect(old.saveRun(chosen, push, 1).reason).toBe('superseded');
      expect(store.getItem(RUN_KEY)).toBe(kept);
      expect(push).not.toHaveBeenCalled();
      expect(old.notice.mock.calls).toEqual([[{ runRemains: true }]]);
    },
  );

  it('a new run cannot begin over one begun elsewhere since the slot was opened', async () => {
    const old = await openTab();
    old.noteSlotOpened(1);
    beginRun(await openTab(), 900);
    expect(old.claimSlotForNewRun(1, newRun(old, 55))).toBe(false);
    expect(old.notice.mock.calls).toEqual([[{ runRemains: true, beginning: true }]]);
    expect(stored().gold).toBe(900);
  });

  it('nor after this tab ended its own run and stayed on Home Base', async () => {
    const old = await openTab();
    const run = beginRun(old);
    old.clearSavedRun(null, 1, { runManager: run });
    beginRun(await openTab(), 900);
    expect(old.claimSlotForNewRun(1, newRun(old, 55))).toBe(false);
  });

  it('nor after Home Base looked there for rewards still owed', async () => {
    const old = await openTab();
    const run = beginRun(old);
    old.clearSavedRun(null, 1, { runManager: run });
    beginRun(await openTab(), 900);
    const newer = store.getItem(RUN_KEY);
    expect(old.retryPendingEndRunPayout(gameData, old.meta(), 1)).toBe('none');
    expect(old.claimSlotForNewRun(1, newRun(old, 55))).toBe(false);
    expect(old.notice.mock.calls).toEqual([[{ runRemains: true, beginning: true }]]);
    expect(store.getItem(RUN_KEY)).toBe(newer);
  });

  it('a new run whose first save failed never writes over a run begun meanwhile', async () => {
    const old = await openTab();
    old.noteSlotOpened(1);
    const run = newRun(old, 55);
    expect(old.claimSlotForNewRun(1, run)).toBe(true);
    old.clearSavedRun(null, 1, { runManager: run });
    store.setItem.mockImplementationOnce(() => {
      throw new DOMException('full', 'QuotaExceededError');
    });
    expect(old.saveRun(run, null, 1).reason).toBe('quota');
    beginRun(await openTab(), 900);
    expect(old.saveRun(run, null, 1).reason).toBe('superseded');
    expect(stored().gold).toBe(900);
  });
});

describe('one tab on its own is never stopped', () => {
  it.each([
    ['an empty slot', () => {}],
    ['a run it replaces', (tab) => beginRun(tab)],
    ['a save it cannot read', () => store.setItem(RUN_KEY, '{broken')],
  ])('begins a new run over %s, whichever of clear and first save comes first', async (_, set) => {
    for (const clearFirst of [true, false]) {
      const tab = await openTab();
      store.removeItem(RUN_KEY);
      set(tab);
      tab.noteSlotOpened(1);
      const run = newRun(tab, 55);
      expect(tab.claimSlotForNewRun(1, run)).toBe(true);
      if (!clearFirst) expect(tab.saveRun(run, null, 1).ok).toBe(true);
      tab.clearSavedRun(null, 1, { runManager: run });
      expect(tab.saveRun(run, null, 1).ok).toBe(true);
      expect(stored().gold).toBe(55);
      expect(tab.notice).not.toHaveBeenCalled();
    }
  });

  it('begins and saves a run when the slot could not be read as it was opened', async () => {
    const tab = await openTab();
    beginRun(tab);
    store.getItem.mockImplementationOnce(() => {
      throw new Error('unavailable');
    });
    tab.noteSlotOpened(1);
    const run = newRun(tab, 55);
    expect(tab.claimSlotForNewRun(1, run)).toBe(true);
    expect(tab.saveRun(run, null, 1).ok).toBe(true);
    expect(tab.notice).not.toHaveBeenCalled();
  });

  it('a run saved at the same moment as the one it replaces still gets a later time', async () => {
    const tab = await openTab();
    beginRun(tab);
    const ahead = { ...stored(), savedAt: Date.now() + 60_000 };
    store.setItem(RUN_KEY, JSON.stringify(ahead));
    tab.noteSlotOpened(1);
    const run = newRun(tab, 55);
    tab.claimSlotForNewRun(1, run);
    tab.saveRun(run, null, 1);
    expect(stored().savedAt).toBe(ahead.savedAt + 1);
  });

  it('Continue from Map rewrites the slot under the run already loaded', async () => {
    const tab = await openTab();
    const first = beginRun(tab);
    first.beginBattleInProgress(first.getAvailableNodes()[0].id, {});
    tab.saveRun(first, null, 1);
    const loaded = tab.loadRun(gameData, 1);
    expect(tab.clearBattleInProgressInSave(null, 1, { runManager: loaded }).ok).toBe(true);
    const again = tab.loadRun(gameData, 1);
    expect(tab.saveRun(again, null, 1).ok).toBe(true);
    expect(tab.saveRun(loaded, null, 1).ok).toBe(true);
    expect(tab.notice).not.toHaveBeenCalled();
  });

  it('a new run replaces whatever run the slot held, and is then its owner', async () => {
    const { old } = await twoTabs();
    const fresh = beginRun(old, 55);
    expect(stored().gold).toBe(55);
    // Blessing Select clears the replaced run after the new one's scene has started.
    old.clearSavedRun(null, 1);
    expect(old.saveRun(fresh, null, 1).ok).toBe(true);
    expect(old.notice).not.toHaveBeenCalled();
  });

  it('a finished run keeps its result screen when another tab starts a new one', async () => {
    const tab = await openTab();
    const run = beginRun(tab);
    tab.clearSavedRun(null, 1, { runManager: run });
    beginRun(await openTab());
    expect(tab.checkRunOnReturn(run)).toBe(false);
    expect(tab.notice).not.toHaveBeenCalled();
  });

  it('making room by shedding rewind history elsewhere is not a newer save', async () => {
    const tab = await openTab();
    const run = beginRun(tab);
    tab.meta()._save(); // a slot without its meta counts as damaged and is left alone
    const save = stored();
    save.battleInProgress = { timeline: { entries: [{ id: 1 }] }, checkpoint: {} };
    store.setItem(RUN_KEY, JSON.stringify(save));
    const shedder = await openTab();
    for (const level of [0, 1, 2, 3]) shedder.shedOtherSlotsHistory(2, level, store);
    expect(stored().battleInProgress.timeline?.entries ?? []).toEqual([]);
    expect(stored().savedAt).toBe(save.savedAt);
    expect(tab.saveRun(run, null, 1).ok).toBe(true);
  });

  it('a run with no slot (dev routes, chapter replays) settles as ever', async () => {
    const tab = await openTab();
    const run = new tab.RunManager(gameData);
    run.startRun({ runSeed: 7 });
    run.metaBattlePoints = 20;
    expect(tab.isRunSuperseded(run)).toBe(false);
    expect(run.settleEndRunRewards(tab.meta(), 'defeat').valor).toBeGreaterThan(0);
  });
});
