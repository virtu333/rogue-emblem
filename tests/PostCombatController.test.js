import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { transitionToSceneMock } = vi.hoisted(() => ({
  transitionToSceneMock: vi.fn(async () => true),
}));

vi.mock('../src/utils/SceneRouter.js', async () => {
  const actual = await vi.importActual('../src/utils/SceneRouter.js');
  return {
    ...actual,
    transitionToScene: transitionToSceneMock,
    restartScene: vi.fn(),
  };
});

const { finishPrologueMock, offerPrologueLeaveRetryMock } = vi.hoisted(() => ({
  finishPrologueMock: vi.fn(async () => true),
  offerPrologueLeaveRetryMock: vi.fn(async () => false),
}));

vi.mock('../src/ui/PrologueEnding.js', async () => {
  const actual = await vi.importActual('../src/ui/PrologueEnding.js');
  return {
    ...actual,
    finishPrologue: finishPrologueMock,
    offerPrologueLeaveRetry: offerPrologueLeaveRetryMock,
  };
});

// The victory band is a DOM ceremony: a test that wants one turns the host on for itself.
const { domHost } = vi.hoisted(() => ({ domHost: { on: false } }));
vi.mock('../src/utils/domUI.js', async () => {
  const actual = await vi.importActual('../src/utils/domUI.js');
  return { ...actual, hasDOMHost: () => domHost.on || actual.hasDOMHost() };
});

import { TRANSITION_REASONS } from '../src/utils/SceneRouter.js';
import { ChestController } from '../src/ui/ChestController.js';
import { PostCombatController } from '../src/ui/PostCombatController.js';
import { VillageController } from '../src/ui/VillageController.js';
import { VILLAGE_GOLD_BY_ACT } from '../src/utils/constants.js';
import { loadGameData } from './testData.js';

const gameData = loadGameData();

function makeTextObject() {
  return {
    active: true,
    setOrigin() {
      return this;
    },
    setDepth() {
      return this;
    },
    destroy: vi.fn(),
  };
}

function makeScene() {
  const audio = {
    playMusic: vi.fn(),
    stopMusic: vi.fn(),
  };
  return {
    _battleSession: 1,
    battleState: 'PLAYER_IDLE',
    _reinforcementsPendingThisTurn: true,
    _victoryPressureState: null,
    _completionGoldAward: 0,
    _battleCompletionAwardedGold: 0,
    isTransitioningOut: false,
    gameData: {},
    battleParams: { act: 'act1' },
    nodeId: 'node-1',
    goldEarned: 50,
    isBoss: true,
    isElite: false,
    playerUnits: [],
    nonDeployedUnits: [],
    turnPar: 10,
    turnBonusConfig: {
      brackets: [
        { threshold: 0, rating: 'S', bonusMultiplier: 1.0 },
        { threshold: 3, rating: 'A', bonusMultiplier: 0.6 },
        { threshold: Infinity, rating: 'C', bonusMultiplier: 0.0 },
      ],
      baseBonusGold: { act1: 100 },
    },
    turnManager: { turnNumber: 4 },
    cameras: { main: { centerX: 320, centerY: 240, height: 480 } },
    add: {
      text: vi.fn(() => makeTextObject()),
    },
    registry: {
      get: vi.fn((key) => {
        if (key === 'audio') return audio;
        if (key === 'meta') return null;
        return null;
      }),
    },
    scene: {
      isActive: vi.fn(() => true),
    },
    time: {
      delayedCall: vi.fn((_ms, cb) => {
        cb();
      }),
    },
    runManager: {
      gold: 100,
      metaEffects: {},
      completeBattle: vi.fn(() => true),
      isRunComplete: vi.fn(() => true),
      isActComplete: vi.fn(() => false),
      shouldTriggerThirdLord: vi.fn(() => false),
      currentAct: 'act1',
      status: 'active',
      settleEndRunRewards: vi.fn(),
      awardGold: vi.fn(),
      failRun: vi.fn(),
      roster: [],
      resolveThirdLord: vi.fn(),
    },
    getTurnPressureState: vi.fn(() => ({ goldMultiplier: 1, active: false })),
    clearBattleScopedDeltas: vi.fn(),
    _pinToScreen: vi.fn(),
    _resolveBossDialogueName: vi.fn(() => 'boss_a'),
    _showStoryDialogueOnce: vi.fn(async () => {}),
    transitionAfterBattle: vi.fn(async () => true),
    showBossRecruitScreen: vi.fn(),
    showLootScreen: vi.fn(),
    _showThirdLordArrival: vi.fn(),
    showVictoryTransitionRecovery: vi.fn(),
    showLootStatus: vi.fn(),
    reportLootError: vi.fn(),
    forceTransitionAfterBattle: vi.fn(),
    showBriefBanner: vi.fn(() => Promise.resolve()),
  };
}

describe('PostCombatController', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    transitionToSceneMock.mockResolvedValue(true);
  });

  it('onVictory (run complete) pays no turn bonus, however fast, and moves on', async () => {
    const { loadGameData } = await import('./testData.js');
    // Unspendable by then, and the grade counts unspent gold against the run.
    const scene = makeScene();
    scene.turnPar = 12;
    scene.turnBonusConfig = loadGameData().turnBonus;
    const controller = new PostCombatController(scene);

    controller.onVictory();

    expect(scene.battleState).toBe('BATTLE_END');
    expect(scene.runManager.completeBattle).toHaveBeenCalledTimes(1);
    expect(scene.runManager.awardGold).not.toHaveBeenCalled();
    expect(scene.transitionAfterBattle).toHaveBeenCalledTimes(1);
  });

  it('onVictory merges escaped units into the surviving roster (escape objective)', () => {
    const scene = makeScene();
    scene.playerUnits = [
      { name: 'Edric', className: 'Lord', faction: 'player', stats: {}, inventory: [] },
    ];
    scene.escapedUnits = [
      { name: 'Rec1', className: 'Fighter', faction: 'player', stats: {}, inventory: [] },
    ];

    scene.runManager.roster = [{ name: 'Rec1' }, { name: 'Edric' }];
    new PostCombatController(scene).onVictory();

    const [allUnits] = scene.runManager.completeBattle.mock.calls[0];
    expect(allUnits.map((u) => u.name)).toEqual(['Rec1', 'Edric']);
  });

  it('onVictory persists the run right after completeBattle (anti-refresh win lock)', () => {
    const scene = makeScene();
    scene._persistBattleRunState = vi.fn();

    const controller = new PostCombatController(scene);
    controller.onVictory();

    expect(scene._persistBattleRunState).toHaveBeenCalledTimes(1);
    // The save must capture the completed battle, so completion runs first
    const completeOrder = scene.runManager.completeBattle.mock.invocationCallOrder[0];
    const persistOrder = scene._persistBattleRunState.mock.invocationCallOrder[0];
    expect(persistOrder).toBeGreaterThan(completeOrder);
  });

  // The last foe falls before the action's own end, which is where a chest or a village pays.
  describe('a winning blow struck from', () => {
    const winnerAt = (tile) => {
      const scene = makeScene();
      scene.gameData = gameData;
      scene.goldEarned = 0;
      scene.runManager.addToConvoy = vi.fn(() => true);
      const winner = { name: 'Nyx', className: 'Thief', faction: 'player', currentHP: 9, stats: { HP: 20 }, inventory: [], consumables: [], ...tile }; // prettier-ignore
      scene.playerUnits = [winner];
      scene.runManager.roster = [winner];
      return scene;
    };
    const settled = (scene) => scene.runManager.completeBattle.mock.calls[0];

    it('the broken chest takes its item', () => {
      const scene = winnerAt({ col: 1, row: 1 });
      scene.battleConfig = { chest: { col: 1, row: 1, under: 0, rewards: ['Poultice'], uid: 'c' } };
      scene._chestState = { col: 1, row: 1, status: 'open' };
      scene._chestCtrl = new ChestController(scene);
      new PostCombatController(scene).onVictory();
      expect(settled(scene)[0][0].consumables.map((c) => c.name)).toEqual(['Poultice']);
      expect(scene._chestState.status).toBe('taken');
    });

    it('the village visits it', () => {
      const scene = winnerAt({ col: 4, row: 6 });
      scene.battleConfig = { villageTile: { col: 4, row: 6 } };
      scene._villageState = { col: 4, row: 6, status: 'intact' };
      scene._villageController = new VillageController(scene);
      new PostCombatController(scene).onVictory();
      expect(scene._villageState.status).toBe('visited');
      expect(settled(scene)[2]).toBe(VILLAGE_GOLD_BY_ACT.act1);
    });
  });

  it('hands recruits who joined and then fell this battle to completeBattle (fallen allies)', () => {
    const scene = makeScene();
    const unit = (name) => ({
      name,
      className: 'Archer',
      faction: 'player',
      stats: {},
      inventory: [],
    });
    scene.playerUnits = [unit('Edric'), unit('Wren')];
    scene.runManager.roster = [{ name: 'Edric' }];
    scene._battleRecruits = [
      { name: 'Daska', entityId: 'u7', unit: { ...unit('Daska'), stats: { HP: 18 } } },
      { name: 'Wren', entityId: 'u8', unit: { ...unit('Wren'), stats: { HP: 18 } } },
    ];
    new PostCombatController(scene).onVictory();
    const [, , , options] = scene.runManager.completeBattle.mock.calls[0];
    expect(options.fallenRecruits.map((u) => u.name)).toEqual(['Daska']);
  });

  it('a lord who joined this battle (recruit-node Talk) is met once the win is committed', async () => {
    const scene = makeScene();
    const met = [];
    const meta = { recordLordsMet: vi.fn((names) => met.push(...names)) };
    scene.registry.get = vi.fn((key) => (key === 'meta' ? meta : null));
    scene.runManager.roster = [{ name: 'Edric', isLord: true }];
    scene.runManager.completeBattle = vi.fn(() => {
      scene.runManager.roster = [
        { name: 'Edric', isLord: true },
        { name: 'Voss', isLord: true },
        { name: 'Daska', isLord: false },
      ];
      return true;
    });
    new PostCombatController(scene).onVictory();
    expect(met).toContain('Voss');
    expect(met).not.toContain('Daska');

    // A no-op completion (battle already settled) records nothing.
    const again = makeScene();
    const idle = { recordLordsMet: vi.fn() };
    again.registry.get = vi.fn((key) => (key === 'meta' ? idle : null));
    again.runManager.completeBattle = vi.fn(() => false);
    new PostCombatController(again).onVictory();
    expect(idle.recordLordsMet).not.toHaveBeenCalled();
    // The no-op path heads back to the route map after a real-timer retry; wait
    // for it here, or its transition lands in a later test's call counts.
    await vi.waitFor(
      () =>
        expect(transitionToSceneMock).toHaveBeenCalledWith(
          again,
          'NodeMap',
          expect.anything(),
          expect.anything(),
        ),
      { timeout: 5000 },
    );
  });

  it('the Unbroken Banner: the unit it held takes its Lingering Injury through the real victory path', async () => {
    // Failure: the scene serializes its survivors before completeBattle, and serializeUnit drops
    // the banner's stamp, so a commit that only reads the stamp never injures anyone in play.
    const { loadGameData } = await import('./testData.js');
    const { RunManager } = await import('../src/engine/RunManager.js');
    const { absorbLethal } = await import('../src/engine/UnitHealth.js');
    const { createBattleBlessings } = await import('../src/engine/BattleBlessings.js');
    const data = loadGameData();
    const rm = new RunManager(data);
    rm.startRun({ runSeed: 11, difficultyId: 'dusk', autoSelectBlessing: false });
    rm.chooseBlessing(null);
    expect(rm.addBlessingMidRun('unbroken_banner', { earned: true, source: 'act_boss' })).toBe(
      true,
    );
    const node = rm.getAvailableNodes().find((n) => n.type === 'battle');
    const units = rm.getRoster().map((u) => ({ ...structuredClone(u), faction: 'player' }));
    const held = units[1];
    const blessings = createBattleBlessings(rm.getBattleBlessingEffects());
    expect(absorbLethal(held, -4, { blessings }).bannerHeld).toBe(true);
    held.currentHP = 1;

    const scene = makeScene();
    scene.nodeId = node.id;
    scene.isBoss = false;
    scene.playerUnits = units;
    scene.runManager.roster = rm.roster;
    scene.runManager.completeBattle = vi.fn((...args) => rm.completeBattle(...args));
    new PostCombatController(scene).onVictory();

    expect(scene.runManager.completeBattle).toHaveBeenCalledTimes(1);
    const wounded = rm.burdens.filter((b) => b.id === 'wounded');
    expect(wounded).toHaveLength(1);
    expect(wounded[0].unitUid).toBe(held.unitUid);
    expect(rm.lastBurdenSettlement?.bannerWound?.name).toBe(held.name);
  });

  it("hands the fallen's battle records to completeBattle, their deeds already committed", async () => {
    const { loadGameData } = await import('./testData.js');
    const scene = makeScene();
    scene.gameData = { deeds: loadGameData().deeds };
    scene.nodeId = 'n4';
    scene.runManager.completedBattles = 3;
    scene.runManager.roster = [{ name: 'Bo', unitUid: 'u-bo', faction: 'player' }];
    // Bo killed a boss, then fell (DeedController.onUnitRemoved left this record).
    scene._fallenBattleRecords = [
      { name: 'Bo', unitUid: 'u-bo', battleDeeds: { v: 1, kills: 1, bossKills: 1, bossNames: ['Warchief'] } }, // prettier-ignore
    ];
    new PostCombatController(scene).onVictory();
    const [, , , options] = scene.runManager.completeBattle.mock.calls[0];
    expect(options.fallenBattleRecords).toEqual([
      expect.objectContaining({ name: 'Bo', unitUid: 'u-bo', deeds: expect.any(Object) }),
    ]);
    const [record] = options.fallenBattleRecords;
    expect(record.battleDeeds).toBeUndefined();
    expect(record.deeds.earned.map((e) => e.epithet)).toEqual(['Bane of the Warchief']);
    expect(record.deeds.lastBattle).toBe('act1:n4:3');
  });

  it('passes no fallen recruits when nobody joined mid-battle', () => {
    const scene = makeScene();
    new PostCombatController(scene).onVictory();
    const [, , , options] = scene.runManager.completeBattle.mock.calls[0];
    expect(options.fallenRecruits).toEqual([]);
  });

  it('deeds commit before the units are serialized and saved; the rite plays after the save', async () => {
    const { loadGameData } = await import('./testData.js');
    const { DeedController } = await import('../src/ui/DeedController.js');
    const scene = makeScene();
    scene.gameData = { deeds: loadGameData().deeds };
    scene.nodeId = 'n4';
    scene.battleParams = { deployCount: 2 };
    scene.runManager.completedBattles = 3;
    scene.playerUnits = [
      {
        name: 'Edric',
        className: 'Lord',
        faction: 'player',
        isLord: true,
        currentHP: 9,
        stats: { HP: 20 },
        inventory: [],
        _battleDeeds: { v: 1, crits: 3 },
      },
    ];
    const order = [];
    scene.runManager.completeBattle = vi.fn((units) => {
      order.push({ saved: units[0].deeds?.epithet?.text, scratch: '_battleDeeds' in units[0] });
      return true;
    });
    scene._persistBattleRunState = vi.fn(() => order.push('persist'));
    const present = vi
      .spyOn(DeedController.prototype, 'presentVictory')
      .mockImplementation(async function () {
        order.push({ rite: this.scene._newDeeds.map((d) => d.deedId) });
        this.scene._newDeeds = null;
        return true;
      });
    new PostCombatController(scene).onVictory();
    await vi.waitFor(() => expect(scene.transitionAfterBattle).toHaveBeenCalled());
    present.mockRestore();
    expect(order).toEqual([
      { saved: 'the Keen Edge', scratch: false },
      'persist',
      { rite: ['keen_edge'] },
    ]);
    expect(scene.playerUnits[0].deeds.lastBattle).toBe('act1:n4:3');
  });

  describe('what the victory commit settled, on the band', () => {
    // The band has its turn line; a burden's share and a contract's verdict join it as parts
    // (Burdens.settlementLines, ContractSettlement.lines), for THIS battle's node only.
    const bandScene = (settle) => {
      const scene = makeScene();
      const band = { addParts: vi.fn(), addTip: vi.fn(), release: vi.fn() };
      scene._getCeremonies = () => ({ showVictory: vi.fn(() => band) });
      scene.runManager.completeBattle = vi.fn(() => {
        Object.assign(scene.runManager, settle);
        return true;
      });
      return { scene, band };
    };
    beforeEach(() => {
      domHost.on = true;
    });
    afterEach(() => {
      domHost.on = false;
    });

    it('a kept contract adds its line to the band', () => {
      const { scene, band } = bandScene({
        lastContractSettlement: {
          nodeId: 'node-1',
          kept: true,
          lines: ['Contract kept: +600 G'],
        },
      });
      new PostCombatController(scene).onVictory();
      expect(band.addParts).toHaveBeenCalledWith(['Contract kept: +600 G']);
    });

    it("a chapter's closing tip is a tooltip, not part of the result line, and gets its reading time", () => {
      const holds = ['Weapon uses refill after every battle.', null].map((line) => {
        const { scene, band } = bandScene({});
        scene._prologue = { victoryTipText: () => line };
        new PostCombatController(scene).onVictory();
        expect(band.addTip.mock.calls.map(([text]) => text)).toEqual(line ? [line] : []);
        expect(band.addParts).not.toHaveBeenCalled();
        return scene.time.delayedCall.mock.calls[0][0];
      });
      expect(holds).toEqual([3200, 1500]);
    });

    it('a broken contract and a burden both speak, the burden first', () => {
      const { scene, band } = bandScene({
        lastBurdenSettlement: {
          nodeId: 'node-1',
          debt: { paid: 120, remaining: 80, cleared: false },
        },
        lastContractSettlement: {
          nodeId: 'node-1',
          kept: false,
          lines: ['Contract broken: Debt (300 G owed)'],
        },
      });
      new PostCombatController(scene).onVictory();
      expect(band.addParts.mock.calls).toEqual([
        [['Debt −120 G']],
        [['Contract broken: Debt (300 G owed)']],
      ]);
    });

    it("another battle's settlement (an old record on the run) is not this band's", () => {
      const { scene, band } = bandScene({
        lastContractSettlement: { nodeId: 'elsewhere', kept: true, lines: ['Contract kept'] },
      });
      new PostCombatController(scene).onVictory();
      expect(band.addParts).not.toHaveBeenCalled();
    });

    it('no contract, nothing added; a no-op commit adds nothing either', () => {
      const none = bandScene({ lastContractSettlement: null });
      new PostCombatController(none.scene).onVictory();
      expect(none.band.addParts).not.toHaveBeenCalled();
      const failed = bandScene({
        lastContractSettlement: { nodeId: 'node-1', kept: true, lines: ['Contract kept'] },
      });
      failed.scene.runManager.completeBattle = vi.fn(() => false);
      new PostCombatController(failed.scene).onVictory();
      expect(failed.band.addParts).not.toHaveBeenCalled();
    });
  });

  describe('Merchant Caravan reward wiring', () => {
    it('passes caravanSurvived: true to completeBattle when the caravan survived', () => {
      const scene = makeScene();
      scene._caravanController = {
        hadCaravan: vi.fn(() => true),
        caravanSurvived: vi.fn(() => true),
      };

      new PostCombatController(scene).onVictory();

      const [, , , options] = scene.runManager.completeBattle.mock.calls[0];
      expect(options.caravanSurvived).toBe(true);
      expect(scene.showBriefBanner).not.toHaveBeenCalled();
    });

    it('passes caravanSurvived: false and shows a destroyed toast when the caravan died', () => {
      const scene = makeScene();
      scene.showBriefBanner = vi.fn(() => Promise.resolve());
      scene._caravanController = {
        hadCaravan: vi.fn(() => true),
        caravanSurvived: vi.fn(() => false),
      };

      new PostCombatController(scene).onVictory();

      const [, , , options] = scene.runManager.completeBattle.mock.calls[0];
      expect(options.caravanSurvived).toBe(false);
      expect(scene.showBriefBanner).toHaveBeenCalledWith('Caravan destroyed.', expect.any(String));
    });

    it('passes caravanSurvived: false and shows no toast when this battle never had a caravan', () => {
      const scene = makeScene();
      scene.showBriefBanner = vi.fn(() => Promise.resolve());
      scene._caravanController = {
        hadCaravan: vi.fn(() => false),
        caravanSurvived: vi.fn(() => false),
      };

      new PostCombatController(scene).onVictory();

      const [, , , options] = scene.runManager.completeBattle.mock.calls[0];
      expect(options.caravanSurvived).toBe(false);
      expect(scene.showBriefBanner).not.toHaveBeenCalled();
    });

    it('defaults caravanSurvived to false when the scene has no _caravanController', () => {
      const scene = makeScene();
      expect(scene._caravanController).toBeUndefined();

      new PostCombatController(scene).onVictory();

      const [, , , options] = scene.runManager.completeBattle.mock.calls[0];
      expect(options.caravanSurvived).toBe(false);
    });
  });

  it('onDefeat persists the failed run so a banner refresh cannot rewind it', () => {
    const scene = makeScene();
    scene.clearInspectionVisuals = vi.fn();
    scene.hideActionMenu = vi.fn();
    scene._persistBattleRunState = vi.fn();
    scene.transitionToRunCompleteWithRetry = vi.fn(async () => true);

    const controller = new PostCombatController(scene);
    controller.onDefeat();

    expect(scene.runManager.failRun).toHaveBeenCalledTimes(1);
    expect(scene._persistBattleRunState).toHaveBeenCalledTimes(1);
    // The persist must capture the failed status — failRun runs first
    const failOrder = scene.runManager.failRun.mock.invocationCallOrder[0];
    const persistOrder = scene._persistBattleRunState.mock.invocationCallOrder[0];
    expect(persistOrder).toBeGreaterThan(failOrder);
  });

  it('onDefeat says where the run fell', () => {
    const scene = makeScene();
    Object.assign(scene, {
      clearInspectionVisuals: vi.fn(),
      hideActionMenu: vi.fn(),
      _persistBattleRunState: vi.fn(),
      transitionToRunCompleteWithRetry: vi.fn(async () => true),
      nodeId: 'act1_8_2',
      isBoss: true,
      _bossName: 'Warchief',
      _resolveBossDialogueName: (name) => name,
    });
    new PostCombatController(scene).onDefeat();
    expect(scene.runManager.failRun.mock.calls[0][0]).toMatchObject({
      defeatedBy: 'Warchief',
      wasBoss: true,
      nodeId: 'act1_8_2',
    });
  });

  it('transitionAfterBattle reports error and triggers force fallback when transition throws', async () => {
    const scene = makeScene();
    scene.runManager.isActComplete = vi.fn(() => false);
    transitionToSceneMock.mockRejectedValueOnce(new Error('boom'));

    const controller = new PostCombatController(scene);
    const ok = await controller.transitionAfterBattle();

    expect(ok).toBe(false);
    expect(scene.isTransitioningOut).toBe(false);
    expect(scene.reportLootError).toHaveBeenCalledWith(
      'transitionAfterBattle',
      expect.any(Error),
      expect.objectContaining({ nodeId: scene.nodeId }),
    );
    expect(scene.forceTransitionAfterBattle).toHaveBeenCalledTimes(1);
  });

  it('the prologue never opens Run Complete: its failed exit offers its own Retry / Title', async () => {
    for (const fail of [
      () => finishPrologueMock.mockResolvedValueOnce(false),
      () => finishPrologueMock.mockRejectedValueOnce(new Error('boom')),
    ]) {
      vi.clearAllMocks();
      const scene = makeScene();
      scene.runManager.mode = 'prologue';
      scene.runManager.isActComplete = vi.fn(() => true);
      scene.runManager.isRunComplete = vi.fn(() => true);
      fail();
      const controller = new PostCombatController(scene);
      await controller.forceTransitionAfterBattle();
      expect(finishPrologueMock).toHaveBeenCalledTimes(1);
      expect(offerPrologueLeaveRetryMock).toHaveBeenCalledTimes(1);
      expect(scene.showVictoryTransitionRecovery).not.toHaveBeenCalled();
      expect(transitionToSceneMock).not.toHaveBeenCalledWith(
        scene,
        'RunComplete',
        expect.anything(),
        expect.anything(),
      );
    }
  });

  it('transitionToRunCompleteWithRetry resolves false when every attempt hangs (watchdog)', async () => {
    // Regression: a hung transitionToScene used to stall the defeat flow
    // forever — the recovery UI never appeared because the await never settled.
    vi.useFakeTimers();
    try {
      const scene = makeScene();
      transitionToSceneMock.mockImplementation(() => new Promise(() => {}));
      const controller = new PostCombatController(scene);

      const pending = controller.transitionToRunCompleteWithRetry('defeat');
      // 4 attempts × 6s watchdog each (retry waits run synchronously in the mock).
      await vi.advanceTimersByTimeAsync(4 * 6000 + 1000);

      await expect(pending).resolves.toBe(false);
      expect(transitionToSceneMock).toHaveBeenCalledTimes(4);
    } finally {
      vi.useRealTimers();
    }
  });

  it('transitionToRunCompleteWithRetry uses RunComplete + VICTORY reason when result=victory', async () => {
    const scene = makeScene();
    const controller = new PostCombatController(scene);

    const ok = await controller.transitionToRunCompleteWithRetry('victory');

    expect(ok).toBe(true);
    expect(transitionToSceneMock).toHaveBeenCalledWith(
      scene,
      'RunComplete',
      expect.objectContaining({ result: 'victory' }),
      { reason: TRANSITION_REASONS.VICTORY },
    );
  });
});
