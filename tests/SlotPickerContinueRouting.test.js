// Continue routing: a save suspended mid-battle offers Resume-or-Revert; a
// settled defeat routes to the RunComplete game-over flow; everything else
// resumes on the NodeMap.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('phaser', () => ({
  default: { Scene: class {} },
}));

const { transitionToSceneMock, loadRunMock, saveRunMock, clearBattleInProgressInSaveMock } =
  vi.hoisted(() => ({
    transitionToSceneMock: vi.fn(async () => true),
    loadRunMock: vi.fn(),
    saveRunMock: vi.fn(() => ({ ok: true })),
    clearBattleInProgressInSaveMock: vi.fn(() => ({ ok: true })),
  }));
vi.mock('../src/utils/SceneRouter.js', async () => {
  const actual = await vi.importActual('../src/utils/SceneRouter.js');
  return { ...actual, transitionToScene: transitionToSceneMock };
});
vi.mock('../src/engine/RunManager.js', async () => {
  const actual = await vi.importActual('../src/engine/RunManager.js');
  return {
    ...actual,
    loadRun: loadRunMock,
    saveRun: saveRunMock,
    clearBattleInProgressInSave: clearBattleInProgressInSaveMock,
  };
});
vi.mock('../src/utils/audioUnlock.js', () => ({
  ensureAudioUnlocked: vi.fn(async () => {}),
}));

import { SlotPickerScene } from '../src/scenes/SlotPickerScene.js';
import { RunManager } from '../src/engine/RunManager.js';
import { TRANSITION_REASONS } from '../src/utils/SceneRouter.js';
import { _resetInputFocus } from '../src/utils/inputFocus.js';
import { loadGameData } from './testData.js';
import { buttonNames, installMenuDom, makeEmitter, press } from './helpers/menuDom.js';
import { createFakeStorage } from './helpers/fakeStorage.js';

const prologueData = loadGameData();

// Mock localStorage (MetaProgressionManager / HintManager / setActiveSlot)
const store = createFakeStorage();
Object.defineProperty(globalThis, 'localStorage', {
  value: store,
  writable: true,
});

function makeScene() {
  const map = new Map();
  const scene = Object.create(SlotPickerScene.prototype);
  scene.registry = {
    get: (key) => map.get(key),
    set: (key, value) => map.set(key, value),
    remove: (key) => map.delete(key),
  };
  scene.gameData = { metaUpgrades: [] };
  scene.input = null;
  scene.isTransitioning = false;
  scene.events = makeEmitter();
  return scene;
}

describe('SlotPickerScene continue routing', () => {
  let dom;
  beforeEach(() => {
    store.clear();
    vi.clearAllMocks();
    transitionToSceneMock.mockResolvedValue(true);
    _resetInputFocus();
    dom = installMenuDom(vi);
  });
  afterEach(() => {
    _resetInputFocus();
    vi.unstubAllGlobals();
  });

  it('routes a settled defeat to RunComplete', async () => {
    const scene = makeScene();
    const rm = { status: 'defeat' };
    loadRunMock.mockReturnValue(rm);

    await scene.selectSlot(2, { hasActiveRun: true });

    expect(transitionToSceneMock).toHaveBeenCalledWith(
      scene,
      'RunComplete',
      expect.objectContaining({ runManager: rm, result: 'defeat' }),
      { reason: TRANSITION_REASONS.CONTINUE, retryBlocked: true },
    );
  });

  it('resumes an active run on the NodeMap', async () => {
    const scene = makeScene();
    const rm = { status: 'active' };
    loadRunMock.mockReturnValue(rm);

    await scene.selectSlot(1, { hasActiveRun: true });

    expect(transitionToSceneMock).toHaveBeenCalledWith(
      scene,
      'NodeMap',
      expect.objectContaining({ runManager: rm }),
      { reason: TRANSITION_REASONS.CONTINUE, retryBlocked: true },
    );
  });

  it('falls back to HomeBase when the run data is corrupt', async () => {
    const scene = makeScene();
    loadRunMock.mockReturnValue(null);

    await scene.selectSlot(1, { hasActiveRun: true });

    expect(transitionToSceneMock).toHaveBeenCalledWith(
      scene,
      'HomeBase',
      expect.objectContaining({ corruptRunDetected: true }),
      { reason: TRANSITION_REASONS.CONTINUE, retryBlocked: true },
    );
  });

  describe('suspended battle', () => {
    function makeSuspendedRm() {
      return {
        status: 'active',
        currentAct: 'act2',
        visionChargesRemaining: 0,
        visionCount: 2,
        rngSeed: 999,
        battleInProgress: {
          nodeId: 'node_7',
          battleParams: { act: 'act2', objective: 'seize', battleSeed: 42 },
          isBoss: true,
          isElite: false,
          visionChargesAtEntry: 1,
          visionCountAtEntry: 1,
          rngSeedAtEntry: 555,
          checkpoint: { checkpointIndex: 3, rngSeed: 4242, turnNumber: 5 },
        },
        getRoster: vi.fn(() => [{ name: 'Edric' }]),
        clearBattleInProgress: vi.fn(function () {
          this.battleInProgress = null;
        }),
        revertBattleInProgressToEntry: vi.fn(function () {
          return RunManager.prototype.revertBattleInProgressToEntry.call(this);
        }),
        removeFromConvoyByUid: vi.fn(),
        failRun: vi.fn(function (fall) {
          this.defeatContext = fall;
          this.status = 'defeat';
          this.battleInProgress = null;
        }),
      };
    }

    const dialog = () => dom.host.querySelector('.re-live-menu');
    /** The open dialog's choices (its header's Close is always there). */
    const dialogButtons = () => buttonNames(dialog()).filter((name) => name !== 'Close');

    it('shows the Resume-or-Revert choice instead of transitioning', async () => {
      const scene = makeScene();
      loadRunMock.mockReturnValue(makeSuspendedRm());

      await scene.selectSlot(2, { hasActiveRun: true });

      expect(transitionToSceneMock).not.toHaveBeenCalled();
      expect(dialogButtons()).toEqual(['Resume Battle', 'Continue from Map']);
      expect(scene.isTransitioning).toBe(false);

      // Backed out of, it leaves the save as it was; chosen, it closes and goes.
      dom.key('Escape');
      expect(dialog()).toBeNull();
      expect(transitionToSceneMock).not.toHaveBeenCalled();
      await scene.selectSlot(2, { hasActiveRun: true });
      press(dialog(), 'Resume Battle');
      expect(dialog()).toBeNull();
      await vi.waitFor(() => expect(transitionToSceneMock).toHaveBeenCalledTimes(1));
      expect(transitionToSceneMock.mock.calls[0][1]).toBe('Battle');
    });

    it('Resume Battle transitions to Battle with the stored entry data + checkpoint', async () => {
      const scene = makeScene();
      const rm = makeSuspendedRm();

      await scene._continueSuspendedRun(2, rm, 'battle');

      expect(transitionToSceneMock).toHaveBeenCalledWith(
        scene,
        'Battle',
        expect.objectContaining({
          runManager: rm,
          nodeId: 'node_7',
          isBoss: true,
          isElite: false,
          battleParams: rm.battleInProgress.battleParams,
          resumeCheckpoint: rm.battleInProgress.checkpoint,
        }),
        { reason: TRANSITION_REASONS.CONTINUE, retryBlocked: true },
      );
      expect(rm.clearBattleInProgress).not.toHaveBeenCalled();
    });

    it('Continue from Map refunds entry values, scrubs the save, and goes to NodeMap', async () => {
      const scene = makeScene();
      const rm = makeSuspendedRm();

      await scene._continueSuspendedRun(2, rm, 'map');

      expect(rm.visionChargesRemaining).toBe(1);
      expect(rm.visionCount).toBe(1);
      expect(rm.rngSeed).toBe(555);
      expect(rm.battleInProgress).toBeNull();
      expect(clearBattleInProgressInSaveMock).toHaveBeenCalledWith(null, 2, { runManager: rm });
      expect(transitionToSceneMock).toHaveBeenCalledWith(
        scene,
        'NodeMap',
        expect.objectContaining({ runManager: rm }),
        { reason: TRANSITION_REASONS.CONTINUE, retryBlocked: true },
      );
    });

    it('offers Continue from Map (not Resume) for a checkpoint saved by an older build', async () => {
      const scene = makeScene();
      const rm = makeSuspendedRm();
      rm._battleRecoveryInvalid = true;
      rm._battleRecoveryLegacy = true;

      scene._showSuspendedBattleChoice(2, rm);
      expect(dialogButtons()).toEqual(['Continue from Map']);
      expect(dialog().textContent).toMatch(/older version/);

      await scene._continueSuspendedRun(2, rm, 'battle');
      expect(transitionToSceneMock).not.toHaveBeenCalled();

      await scene._continueSuspendedRun(2, rm, 'map');
      expect(rm.visionChargesRemaining).toBe(1);
      expect(rm.rngSeed).toBe(555);
      expect(rm.battleInProgress).toBeNull();
      expect(transitionToSceneMock).toHaveBeenCalledWith(
        scene,
        'NodeMap',
        expect.objectContaining({ runManager: rm }),
        { reason: TRANSITION_REASONS.CONTINUE, retryBlocked: true },
      );
    });

    it('offers Continue from Map for an unreadable non-fatal checkpoint', () => {
      const scene = makeScene();
      const rm = makeSuspendedRm();
      rm._battleRecoveryInvalid = true;

      scene._showSuspendedBattleChoice(2, rm);
      expect(dialogButtons()).toEqual(['Continue from Map']);
    });

    it('settles an unreadable fatal checkpoint as a defeat, never a free map revert', async () => {
      const scene = makeScene();
      const rm = makeSuspendedRm();
      rm._battleRecoveryInvalid = true;
      Object.assign(rm.battleInProgress.checkpoint, {
        recoveryKind: 'fatal_pending',
        bossName: 'The Warden',
      });

      scene._showSuspendedBattleChoice(2, rm);
      expect(dialogButtons()).toEqual(['Accept defeat']);

      await scene._continueSuspendedRun(2, rm, 'map');
      expect(clearBattleInProgressInSaveMock).not.toHaveBeenCalled();
      expect(transitionToSceneMock).not.toHaveBeenCalled();

      await scene._continueSuspendedRun(2, rm, 'defeat');
      expect(rm.failRun).toHaveBeenCalledTimes(1);
      expect(rm.defeatContext).toMatchObject({ defeatedBy: 'The Warden', nodeId: 'node_7' });
      expect(saveRunMock).toHaveBeenCalledWith(rm, null, 2);
      expect(transitionToSceneMock).toHaveBeenCalledWith(
        scene,
        'RunComplete',
        expect.objectContaining({ runManager: rm, result: 'defeat' }),
        { reason: TRANSITION_REASONS.CONTINUE, retryBlocked: true },
      );
    });

    it('keeps the fatal choice when the defeat cannot be saved', async () => {
      const scene = makeScene();
      const rm = makeSuspendedRm();
      rm._battleRecoveryInvalid = true;
      rm.battleInProgress.checkpoint.recoveryKind = 'fatal_pending';
      saveRunMock.mockReturnValueOnce({ ok: false, reason: 'quota' });
      const reloaded = makeSuspendedRm();
      reloaded._battleRecoveryInvalid = true;
      reloaded.battleInProgress.checkpoint.recoveryKind = 'fatal_pending';
      loadRunMock.mockReturnValue(reloaded);

      await scene._continueSuspendedRun(2, rm, 'defeat');

      expect(transitionToSceneMock).not.toHaveBeenCalled();
      expect(scene.isTransitioning).toBe(false);
      expect(dialogButtons()).toContain('Accept defeat');
    });

    it('offers a retry beside Accept defeat after a fatal resume failed once', async () => {
      const scene = makeScene();
      const rm = makeSuspendedRm();
      rm._battleRecoveryRestoreFailed = true;
      rm.battleInProgress.checkpoint.recoveryKind = 'fatal_pending';

      scene._showSuspendedBattleChoice(2, rm);
      expect(dialogButtons()).toEqual(['Resume Battle', 'Accept defeat']);
      expect(dialog().textContent).toMatch(/try again/);

      await scene._continueSuspendedRun(2, rm, 'map');
      expect(clearBattleInProgressInSaveMock).not.toHaveBeenCalled();
      expect(transitionToSceneMock).not.toHaveBeenCalled();
    });

    it('never offers a map revert for a readable fatal checkpoint', () => {
      const scene = makeScene();
      const rm = makeSuspendedRm();
      rm.battleInProgress.checkpoint.recoveryKind = 'fatal_pending';

      scene._showSuspendedBattleChoice(2, rm);
      expect(dialogButtons()).toEqual(['Resume Battle']);
    });

    describe('in the prologue run (a fall restarts the chapter; nothing is ever settled)', () => {
      /** A real prologue run suspended in P1 on a fatal checkpoint (a unit fell). */
      function prologueRm({ invalid = false } = {}) {
        const rm = new RunManager(prologueData, null);
        rm.startPrologue(prologueData, prologueData.prologue);
        const node = rm.getAvailableNodes()[0];
        rm.beginBattleInProgress(node.id, { battleParams: rm.getBattleParams(node) });
        rm.gold = 77; // picked up mid-battle: the restart gives it back
        rm.setBattleCheckpoint({ recoveryKind: 'fatal_pending', checkpointIndex: 2 });
        if (invalid) rm._battleRecoveryInvalid = true;
        rm.failRun = vi.fn(rm.failRun.bind(rm));
        return rm;
      }

      it('an unreadable fatal checkpoint restarts the chapter from the map, never Accept defeat', async () => {
        const scene = makeScene();
        const rm = prologueRm({ invalid: true });
        scene._showSuspendedBattleChoice(2, rm);
        expect(dialogButtons()).toEqual(['Continue from Map']);
        expect(dialog().textContent).toMatch(/restarts the chapter/);

        await scene._continueSuspendedRun(2, rm, 'defeat');
        expect(rm.failRun).not.toHaveBeenCalled();
        expect(transitionToSceneMock).not.toHaveBeenCalled();

        await scene._continueSuspendedRun(2, rm, 'map');
        expect(rm.failRun).not.toHaveBeenCalled();
        expect(rm.status).toBe('active');
        expect(rm.battleInProgress).toBeNull();
        expect(rm.gold).toBe(0);
        expect(clearBattleInProgressInSaveMock).not.toHaveBeenCalled(); // it refuses fatal
        expect(saveRunMock).toHaveBeenCalledWith(rm, null, 2);
        expect(transitionToSceneMock).toHaveBeenCalledWith(
          scene,
          'NodeMap',
          expect.objectContaining({ runManager: rm }),
          { reason: TRANSITION_REASONS.CONTINUE, retryBlocked: true },
        );
        expect(transitionToSceneMock).not.toHaveBeenCalledWith(scene, 'RunComplete', expect.anything(), expect.anything()); // prettier-ignore
      });

      it('a readable fatal checkpoint offers Resume (the rewind prompt) and the restart', () => {
        const scene = makeScene();
        scene._showSuspendedBattleChoice(2, prologueRm());
        expect(dialogButtons()).toEqual(['Resume Battle', 'Continue from Map']);
      });

      it('a restart whose save fails keeps the choice', async () => {
        const scene = makeScene();
        const rm = prologueRm({ invalid: true });
        saveRunMock.mockReturnValueOnce({ ok: false, reason: 'quota' });
        loadRunMock.mockReturnValue(prologueRm({ invalid: true }));
        await scene._continueSuspendedRun(2, rm, 'map');
        expect(transitionToSceneMock).not.toHaveBeenCalled();
        expect(scene.isTransitioning).toBe(false);
        expect(dialogButtons()).toContain('Continue from Map');
      });
    });
  });
});
