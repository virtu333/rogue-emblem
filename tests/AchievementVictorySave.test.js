import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('phaser', () => ({
  default: {
    Scene: class {},
  },
}));

vi.mock('../src/engine/Grid.js', () => ({
  Grid: class {
    constructor() {
      this.fogEnabled = false;
      this.gridToPixel = (col, row) => ({ x: col * 16, y: row * 16 });
      this.updateFogOfWar = vi.fn();
      this.clearHighlights = vi.fn();
    }
  },
  computeEffectivePath: vi.fn(),
}));

vi.mock('../src/engine/TurnManager.js', () => ({
  TurnManager: vi.fn(function () {
    this.init = vi.fn();
    this.startBattle = vi.fn();
  }),
}));

vi.mock('../src/engine/AIController.js', () => ({
  AIController: vi.fn(function () {}),
}));

vi.mock('../src/utils/SceneRouter.js', async () => {
  const actual = await vi.importActual('../src/utils/SceneRouter.js');
  return {
    ...actual,
    transitionToScene: vi.fn(async () => true),
    transitionToSceneWithBlockedRetry: vi.fn(async () => ({ status: 'started' })),
  };
});

import { installFakeDom } from './helpers/fakeDom.js';
import { BattleScene } from '../src/scenes/BattleScene.js';
import { recordRunAchievements } from '../src/engine/AchievementFacts.js';

// A battle's achievements are recorded only once the victory's run save has landed
// (PostCombatController). Recorded before it, a refused save (Keep playing) or a crash
// between the two would replay the battle on resume with its achievements already earned.

/** The won battles handed to the meta save. */
const battlesRecorded = (meta) =>
  meta.recordAchievementFacts.mock.calls.map(([facts]) => facts.battle).filter(Boolean);

/** A won ordinary battle, as the victory flow sees it, with a meta that counts records. */
function wonBattle(saveResult) {
  const scene = new BattleScene();
  scene.battleState = 'PLAYER_IDLE';
  scene.battleParams = { act: 'act1' };
  scene.scene = { isActive: () => true };
  scene.cameras = { main: { centerX: 320, centerY: 240 } };
  scene.add = {
    text: vi.fn(() => ({
      setOrigin() {
        return this;
      },
      setDepth() {
        return this;
      },
      destroy: vi.fn(),
    })),
  };
  const pending = [];
  scene.time = { delayedCall: vi.fn((_ms, cb) => pending.push(cb())) };
  const meta = {
    recordAchievementFacts: vi.fn((_facts, options) => {
      options?.onSaved?.();
      return ['first_blood'];
    }),
    getDefeatedByCount: () => 0,
  };
  const audio = { playMusic: vi.fn() };
  scene.registry = { get: (key) => ({ audio, meta })[key] ?? null };
  scene.clearBattleScopedDeltas = vi.fn();
  scene.playerUnits = [{ name: 'Edric', isCommander: true, stats: { HP: 20 }, currentHP: 20 }];
  scene.nonDeployedUnits = [];
  scene.getTurnPressureState = vi.fn(() => ({ goldMultiplier: 1 }));
  scene.goldEarned = 50;
  scene.nodeId = 'act1_2_1';
  scene.gameData = {};
  scene.isBoss = false;
  scene.showLootScreen = vi.fn();
  scene.transitionAfterBattle = vi.fn(async () => true);
  scene._persistBattleRunState = vi.fn(() => saveResult);
  scene.runManager = {
    mode: 'standard',
    roster: [],
    completeBattle: vi.fn(() => true),
    isRunComplete: vi.fn(() => false),
    isActComplete: vi.fn(() => false),
    shouldTriggerThirdLord: vi.fn(() => false),
  };
  return { scene, pending, meta };
}

describe('a victory records its achievements only once its save lands', () => {
  beforeEach(() => vi.clearAllMocks());

  it('records them when the victory save succeeds', async () => {
    const { scene, pending, meta } = wonBattle({ ok: true });
    BattleScene.prototype.onVictory.call(scene);
    await Promise.all(pending);
    expect(scene._persistBattleRunState).toHaveBeenCalled();
    expect(battlesRecorded(meta)).toHaveLength(1);
    // Paid: the route map's next save has nothing left to record for it.
    recordRunAchievements(meta, scene.runManager, scene.gameData);
    expect(battlesRecorded(meta)).toHaveLength(1);
  });

  it('records nothing when the device refuses the save', async () => {
    for (const reason of ['quota', 'write_error', 'missing_slot']) {
      const { scene, pending, meta } = wonBattle({ ok: false, reason });
      BattleScene.prototype.onVictory.call(scene);
      await Promise.all(pending);
      expect(scene._persistBattleRunState, reason).toHaveBeenCalled();
      expect(meta.recordAchievementFacts, reason).not.toHaveBeenCalled();
    }
  });

  it('a refused victory save leaves them owed, and the next save that lands records them once', async () => {
    const { scene, pending, meta } = wonBattle({ ok: false, reason: 'quota' });
    BattleScene.prototype.onVictory.call(scene);
    await Promise.all(pending);
    expect(battlesRecorded(meta)).toEqual([]);
    // The route map saves the run (NodeMapScene.persistRunSave), then calls this.
    recordRunAchievements(meta, scene.runManager, scene.gameData);
    expect(battlesRecorded(meta)).toEqual([expect.objectContaining({ standard: true })]);
    recordRunAchievements(meta, scene.runManager, scene.gameData);
    expect(battlesRecorded(meta)).toHaveLength(1);
  });

  it('records nothing when the win did not stand', async () => {
    const { scene, pending, meta } = wonBattle({ ok: true });
    scene.runManager.completeBattle = vi.fn(() => false);
    BattleScene.prototype.onVictory.call(scene);
    await Promise.all(pending);
    recordRunAchievements(meta, scene.runManager, scene.gameData);
    expect(battlesRecorded(meta)).toEqual([]);
  });
});

// What unlocks a boss's trophy weapon and its rematch lines. Recorded only once the victory
// band had gone, a game closed on the band lost the kill for good: the win was already saved.
describe('a boss kill is remembered with the saved win', () => {
  beforeEach(() => vi.clearAllMocks());

  function wonBossBattle(saveResult) {
    const won = wonBattle(saveResult);
    const { scene, meta } = won;
    const steps = [];
    let slain = 0;
    meta.recordBossSlain = vi.fn(() => {
      slain += 1;
      steps.push('recorded');
    });
    meta.getBossSlainCount = () => slain;
    scene.isBoss = true;
    scene._bossName = 'Warchief';
    const says = (text) => [{ speaker: 'Warchief', text }];
    const defeat = {
      variants: [{ when: { bossSlainBefore: true }, entries: says('Again.') }],
      base: says('You?'),
    };
    scene.gameData = { dialogue: { bossEncounters: { Warchief: { defeat } } } };
    scene._persistBattleRunState = vi.fn(() => {
      steps.push('saved');
      return saveResult;
    });
    scene._showStoryDialogueOnce = vi.fn(async () => steps.push('spoke'));
    scene.showBossRecruitScreen = vi.fn(async () => {});
    // The band is still up: what waits for it has not run.
    const afterBand = [];
    scene.time = { delayedCall: vi.fn((_ms, cb) => afterBand.push(cb)) };
    return { ...won, steps, endBand: () => Promise.all(afterBand.map((cb) => cb())) };
  }

  it('is recorded before the band ends, once, and a first kill still hears its first words', async () => {
    const { scene, meta, steps, endBand } = wonBossBattle({ ok: true });
    BattleScene.prototype.onVictory.call(scene);
    expect(steps).toEqual(['saved', 'recorded']);
    expect(meta.recordBossSlain).toHaveBeenCalledWith('Warchief');
    await endBand();
    expect(steps).toEqual(['saved', 'recorded', 'spoke']);
    expect(scene._showStoryDialogueOnce).toHaveBeenCalledWith('boss_defeat_Warchief', [
      { speaker: 'Warchief', text: 'You?' },
    ]);
  });

  it('saved by a second try, is recorded at once too: the band is still up', async () => {
    installFakeDom(vi);
    try {
      const { scene, meta, steps, endBand } = wonBossBattle({ ok: true });
      scene._getCeremonies = () => null;
      scene.runManager.isRunComplete = () => true; // no rewards to roll
      const save = scene._persistBattleRunState;
      scene._persistBattleRunState = vi
        .fn(save)
        .mockReturnValueOnce({ ok: false, reason: 'quota' });
      BattleScene.prototype.onVictory.call(scene);
      await vi.waitFor(() => expect(scene.time.delayedCall).toHaveBeenCalled());
      expect(steps).toEqual(['saved', 'recorded']);
      expect(battlesRecorded(meta)).toHaveLength(1);
      await endBand();
      expect(steps).toEqual(['saved', 'recorded', 'spoke']);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('waits for the band when the save was refused, and is never recorded in the prologue', async () => {
    const refused = wonBossBattle({ ok: false, reason: 'quota' });
    BattleScene.prototype.onVictory.call(refused.scene);
    expect(refused.steps).toEqual(['saved']);
    await refused.endBand();
    expect(refused.steps).toEqual(['saved', 'recorded', 'spoke']);

    const prologue = wonBossBattle({ ok: true });
    prologue.scene.runManager.mode = 'prologue';
    BattleScene.prototype.onVictory.call(prologue.scene);
    await prologue.endBand();
    expect(prologue.meta.recordBossSlain).not.toHaveBeenCalled();
    expect(prologue.steps).toContain('spoke');
  });
});
