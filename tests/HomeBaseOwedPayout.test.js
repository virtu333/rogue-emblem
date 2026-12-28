// Begin Run on Home Base while the last run's rewards could not be written: the run save is
// the only record of them, so no new run may replace it until they are credited.
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('phaser', () => ({ default: { Scene: class {} } }));
vi.mock('../src/ui/HintDisplay.js', () => ({
  showImportantHint: vi.fn(async () => true),
  showMinorHint: vi.fn(),
}));
vi.mock('../src/utils/firstRunFastPath.js', () => ({
  startFirstRunFastPath: vi.fn(async () => true),
  startPrologueRun: vi.fn(async () => true),
  skipPrologueToFirstRun: vi.fn(async () => true),
}));
vi.mock('../src/utils/SceneRouter.js', async (importOriginal) => ({
  ...(await importOriginal()),
  transitionToScene: vi.fn(async () => true),
}));
vi.mock('../src/utils/audioUnlock.js', () => ({ ensureAudioUnlocked: async () => {} }));

import { HomeBaseScene } from '../src/scenes/HomeBaseScene.js';
import { showImportantHint } from '../src/ui/HintDisplay.js';
import { startFirstRunFastPath } from '../src/utils/firstRunFastPath.js';
import { transitionToScene } from '../src/utils/SceneRouter.js';
import { BEGIN_RUN_CANCELLED } from '../src/engine/PrologueRouting.js';
import { MetaProgressionManager } from '../src/engine/MetaProgressionManager.js';
import { RunManager, saveRun, settleAndPersistEndRun } from '../src/engine/RunManager.js';
import { getMetaKey, getRunKey } from '../src/engine/SlotManager.js';
import { installFakeStorage } from './helpers/fakeStorage.js';
import { loadGameData } from './testData.js';

const gameData = loadGameData();
let store, metaWritesFail;

const freshMeta = () => new MetaProgressionManager(gameData.metaUpgrades, getMetaKey(1));

/** Home Base on slot 1, its last run lost with `valor` it could not write. */
function homeBaseWithOwedRun() {
  const rm = new RunManager(gameData);
  rm.startRun({ runSeed: 11 });
  rm.completedBattles = 3;
  rm.metaBattlePoints = 40;
  rm.failRun();
  const { valor } = rm.previewEndRunRewards('defeat');
  expect(valor).toBeGreaterThan(0);
  const meta = freshMeta();
  metaWritesFail = true;
  settleAndPersistEndRun(rm, meta, 'defeat', { slot: 1 });
  const registry = new Map(Object.entries({ meta, activeSlot: 1 }));
  const scene = Object.assign(new HomeBaseScene(), {
    gameData,
    registry,
    sys: { isActive: () => true },
    input: { enabled: true },
    _sceneLifecycleGeneration: 1,
    showTransientMessage: vi.fn(),
  });
  return { scene, valor };
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  store = installFakeStorage();
  metaWritesFail = false;
  const write = store.setItem.getMockImplementation();
  store.setItem.mockImplementation((key, value) => {
    if (metaWritesFail && key.endsWith('_meta')) throw new DOMException('', 'QuotaExceededError');
    return write(key, value);
  });
});

describe('Begin Run with rewards still owed', () => {
  it('starts nothing, says why and keeps the record while they cannot be written', async () => {
    const { scene } = homeBaseWithOwedRun();
    const result = await scene.runTransition(() => scene.startRunFromHomeBase());
    expect(result).toBe(BEGIN_RUN_CANCELLED);
    expect(showImportantHint).toHaveBeenCalledTimes(1);
    expect(transitionToScene).not.toHaveBeenCalled();
    expect(startFirstRunFastPath).not.toHaveBeenCalled();
    expect(scene.isTransitioning).toBe(false);
    expect(scene.input.enabled).toBe(true);
    expect(JSON.parse(store.getItem(getRunKey(1))).endRunRewards.appliedToMeta).toBe(false);
  });

  it('pays them once storage works again, then begins', async () => {
    const { scene, valor } = homeBaseWithOwedRun();
    await scene.startRunFromHomeBase();
    metaWritesFail = false;
    expect(await scene.startRunFromHomeBase()).toBe(true);
    expect(freshMeta().totalValor).toBe(valor);
    expect(store.getItem(getRunKey(1))).toBeNull();
    expect(showImportantHint).toHaveBeenCalledTimes(1);
  });

  it('leaves a run still being played in the slot alone', async () => {
    const { scene } = homeBaseWithOwedRun();
    metaWritesFail = false;
    const rm = new RunManager(gameData);
    rm.startRun({ runSeed: 4 });
    saveRun(rm, null, 1);
    const kept = store.getItem(getRunKey(1));
    expect(await scene.startRunFromHomeBase()).toBe(true);
    expect(store.getItem(getRunKey(1))).toBe(kept);
    expect(freshMeta().totalValor).toBe(0);
  });
});
