import { describe, it, expect, beforeEach, vi } from 'vitest';

// Mock the scene router + cloud so the helper can run without Phaser. The
// helper still constructs a REAL RunManager so we can assert its committed
// state matches the Blessing-skip path.
const { transitionToSceneMock, deleteRunSaveMock, playDueFilmMock } = vi.hoisted(() => ({
  playDueFilmMock: vi.fn(async () => false),
  transitionToSceneMock: vi.fn(),
  deleteRunSaveMock: vi.fn(),
}));

vi.mock('../src/utils/SceneRouter.js', () => ({
  TRANSITION_REASONS: { BEGIN_RUN: 'begin_run', NEW_GAME: 'new_game' },
  transitionToScene: transitionToSceneMock,
}));

vi.mock('../src/cloud/CloudSync.js', () => ({
  deleteRunSave: deleteRunSaveMock,
}));

vi.mock('../src/ui/FilmPlayer.js', () => ({ playDueFilm: playDueFilmMock }));

import { noteSlotOpened } from '../src/engine/RunSaveOwnership.js';
import {
  isFirstRunSlot,
  startFirstRunFastPath,
  startPrologueRun,
  skipPrologueToFirstRun,
  prologueBattleLaunchData,
} from '../src/utils/firstRunFastPath.js';
import { isPrologueRun } from '../src/engine/ScriptedBattle.js';
import { RunManager } from '../src/engine/RunManager.js';
import { MetaProgressionManager } from '../src/engine/MetaProgressionManager.js';
import { loadGameData } from './testData.js';
import { createFakeStorage } from './helpers/fakeStorage.js';

// Minimal localStorage so RunManager.clearSavedRun / MetaProgressionManager work.
const localStorageMock = createFakeStorage();
Object.defineProperty(globalThis, 'localStorage', { value: localStorageMock, writable: true });

function makeScene({ meta, cloud } = {}) {
  const reg = new Map();
  if (meta !== undefined) reg.set('meta', meta);
  if (cloud !== undefined) reg.set('cloud', cloud);
  return { registry: { get: (k) => reg.get(k) } };
}

describe('isFirstRunSlot detection matrix', () => {
  it('treats an empty slot (null summary) as fresh', () => {
    expect(isFirstRunSlot(null)).toBe(true);
    expect(isFirstRunSlot(undefined)).toBe(true);
  });

  it('treats a used slot with zero started/completed runs as fresh', () => {
    expect(
      isFirstRunSlot({ hasActiveRun: false, runCorrupt: false, runsStarted: 0, runsCompleted: 0 }),
    ).toBe(true);
  });

  it('is NOT fresh once a run has been started', () => {
    expect(
      isFirstRunSlot({ hasActiveRun: false, runCorrupt: false, runsStarted: 1, runsCompleted: 0 }),
    ).toBe(false);
  });

  it('is NOT fresh once a run has been completed', () => {
    expect(
      isFirstRunSlot({ hasActiveRun: false, runCorrupt: false, runsStarted: 0, runsCompleted: 1 }),
    ).toBe(false);
  });

  it('is NOT fresh when a run is active', () => {
    expect(isFirstRunSlot({ hasActiveRun: true, runsStarted: 0, runsCompleted: 0 })).toBe(false);
  });

  it('is NOT fresh when the run save is corrupt', () => {
    expect(isFirstRunSlot({ hasActiveRun: false, runCorrupt: true, runsStarted: 0 })).toBe(false);
  });
});

describe('startFirstRunFastPath', () => {
  let gameData;
  let meta;

  beforeEach(() => {
    localStorageMock.clear();
    vi.clearAllMocks();
    transitionToSceneMock.mockResolvedValue(true);
    gameData = loadGameData();
    meta = new MetaProgressionManager(gameData.metaUpgrades, 'test_slot_meta');
  });

  it('transitions to NodeMap with a committed normal/no-blessing run', async () => {
    const scene = makeScene({ meta });

    const ok = await startFirstRunFastPath(scene, { gameData, slot: 1 });

    expect(ok).toBe(true);
    expect(transitionToSceneMock).toHaveBeenCalledTimes(1);
    const [callScene, key, data, opts] = transitionToSceneMock.mock.calls[0];
    expect(callScene).toBe(scene);
    expect(key).toBe('NodeMap');
    expect(data.firstRun).toBe(true);
    expect(data.gameData).toBe(gameData);
    // A New Game tap inside the router cooldown must retry, not vanish.
    expect(opts).toEqual({ reason: 'begin_run', retryBlocked: true });

    // Committed RunManager state matches the Blessing-skip path exactly.
    const rm = data.runManager;
    expect(rm).toBeInstanceOf(RunManager);
    expect(rm.difficultyId).toBe('normal');
    expect(rm.activeBlessings).toEqual([]);
    expect(rm._blessingChosen).toBe(true);
    expect(rm.roster.length).toBe(3); // Edric + partner lord + Gaspar
    expect(rm.nodeMap?.nodes?.length).toBeGreaterThan(0);
  });

  it('mirrors a directly-built Blessing-skip RunManager', async () => {
    const scene = makeScene({ meta });
    await startFirstRunFastPath(scene, { gameData, slot: 1 });
    const fastRm = transitionToSceneMock.mock.calls[0][2].runManager;

    // Reference: the exact recipe BlessingSelectScene uses when the player skips.
    const refRm = new RunManager(gameData, meta.getActiveEffects({ weaponArtCatalog: [] }));
    refRm.startRun({ difficultyId: 'normal', applyBlessingsAtStart: false });
    refRm.chooseBlessing(null);

    expect(fastRm.difficultyId).toBe(refRm.difficultyId);
    expect(fastRm.activeBlessings).toEqual(refRm.activeBlessings);
    expect(fastRm._blessingChosen).toBe(refRm._blessingChosen);
    expect(fastRm.roster.length).toBe(refRm.roster.length);
  });

  it('increments runsStarted exactly once on success', async () => {
    const scene = makeScene({ meta });
    expect(meta.runsStarted).toBe(0);

    await startFirstRunFastPath(scene, { gameData, slot: 1 });

    expect(meta.runsStarted).toBe(1);
  });

  it('does not increment runsStarted or clear the save when the transition is rejected', async () => {
    transitionToSceneMock.mockResolvedValue(false);
    const scene = makeScene({ meta });

    const ok = await startFirstRunFastPath(scene, { gameData, slot: 1 });

    expect(ok).toBe(false);
    expect(meta.runsStarted).toBe(0);
    expect(deleteRunSaveMock).not.toHaveBeenCalled();
  });

  it('works without meta (dev/standalone route) and still transitions', async () => {
    const scene = makeScene({ meta: undefined });

    const ok = await startFirstRunFastPath(scene, { gameData, slot: 1 });

    expect(ok).toBe(true);
    const rm = transitionToSceneMock.mock.calls[0][2].runManager;
    expect(rm.difficultyId).toBe('normal');
  });

  it('routes the cloud delete callback only when a cloud session exists', async () => {
    const cloud = { userId: 'user-123' };
    const scene = makeScene({ meta, cloud });

    await startFirstRunFastPath(scene, { gameData, slot: 2 });

    expect(deleteRunSaveMock).toHaveBeenCalledWith('user-123', 2, null);
  });
});

describe('the prologue starts (docs/specs/prologue-chapter.md §4, §9)', () => {
  let gameData;
  let meta;

  beforeEach(() => {
    localStorageMock.clear();
    vi.clearAllMocks();
    transitionToSceneMock.mockResolvedValue(true);
    gameData = loadGameData();
    meta = new MetaProgressionManager(gameData.metaUpgrades, 'test_slot_meta');
  });

  it('startPrologueRun opens the first chapter at once, clears the stale save and records in_progress', async () => {
    localStorageMock.setItem('emblem_rogue_slot_1_run', '{"stale":true}');
    noteSlotOpened(1); // the slot as the player opened it
    const scene = makeScene({ meta });
    const ok = await startPrologueRun(scene, { gameData, slot: 1 });
    expect(ok).toBe(true);
    const [callScene, key, payload, opts] = transitionToSceneMock.mock.calls[0];
    expect(callScene).toBe(scene);
    expect(key).toBe('Battle');
    expect(opts).toEqual({ reason: 'new_game', retryBlocked: true });
    expect(isPrologueRun(payload.runManager)).toBe(true);
    expect(payload.nodeId).toBe('prologue_0');
    expect(payload.isBoss).toBe(false);
    expect(payload.isElite).toBe(false);
    expect(payload.battleParams).toMatchObject({ prologueChapter: 'p1_banner_at_dawn' });
    expect(payload.roster.map((u) => u.name)).toEqual(['Edric']);
    expect(localStorageMock.getItem('emblem_rogue_slot_1_run')).toBeNull();
    expect(meta.getPrologueState()).toBe('in_progress');
    // Nothing counts: the prologue is not a run started.
    expect(meta.runsStarted).toBe(0);
    expect(payload.runManager.visionChargesRemaining).toBe(0);
  });

  it('The Far Side plays to its end before the first chapter opens, and before a skipped one', async () => {
    for (const begin of [startPrologueRun, skipPrologueToFirstRun]) {
      transitionToSceneMock.mockClear();
      let endFilm;
      playDueFilmMock.mockImplementationOnce(() => new Promise((done) => (endFilm = done)));
      const scene = makeScene({ meta });
      const started = begin(scene, { gameData, slot: 1 });
      expect(playDueFilmMock).toHaveBeenLastCalledWith(scene, 'farSide');
      await Promise.resolve();
      expect(transitionToSceneMock).not.toHaveBeenCalled();
      endFilm(true);
      expect(await started).toBe(true);
      expect(transitionToSceneMock).toHaveBeenCalledTimes(1);
    }
  });

  it('startPrologueRun leaves the meta alone when the transition is rejected', async () => {
    transitionToSceneMock.mockResolvedValue(false);
    const scene = makeScene({ meta });
    expect(await startPrologueRun(scene, { gameData, slot: 1 })).toBe(false);
    expect(meta.getPrologueState()).toBe('none');
  });

  it('startPrologueRun refuses a build without a prologue route', async () => {
    const scene = makeScene({ meta });
    expect(await startPrologueRun(scene, { gameData: { ...gameData, prologue: null }, slot: 1 })).toBe(false); // prettier-ignore
    expect(transitionToSceneMock).not.toHaveBeenCalled();
  });

  it("skipPrologueToFirstRun is today's fast path plus the slot's skip record", async () => {
    const scene = makeScene({ meta });
    expect(await skipPrologueToFirstRun(scene, { gameData, slot: 1 })).toBe(true);
    const [, key, payload] = transitionToSceneMock.mock.calls[0];
    expect(key).toBe('NodeMap');
    expect(payload.firstRun).toBe(true);
    expect(isPrologueRun(payload.runManager)).toBe(false);
    expect(meta.getPrologueState()).toBe('skipped');
    expect(meta.runsStarted).toBe(1);
  });

  it('skipPrologueToFirstRun records nothing when the transition is rejected', async () => {
    transitionToSceneMock.mockResolvedValue(false);
    const scene = makeScene({ meta });
    expect(await skipPrologueToFirstRun(scene, { gameData, slot: 1 })).toBe(false);
    expect(meta.getPrologueState()).toBe('none');
    expect(meta.runsStarted).toBe(0);
  });

  it('prologueBattleLaunchData re-enters a chapter with the same shape the first start used', async () => {
    const scene = makeScene({ meta });
    await startPrologueRun(scene, { gameData, slot: 1 });
    const [, , first] = transitionToSceneMock.mock.calls[0];
    const rm = first.runManager;
    const again = prologueBattleLaunchData(rm, rm.nodeMap.nodes[0], gameData);
    expect(Object.keys(again).sort()).toEqual(Object.keys(first).sort());
    expect(again.battleParams).toEqual(first.battleParams);
    expect(again.nodeId).toBe(first.nodeId);
  });
});
