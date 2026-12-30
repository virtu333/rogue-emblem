// The route map can owe the player several pages at once: levels whose notice is unread (the
// rewards' own screen shows it first), a battle's rewards, a freed village's
// shop or an event's own page, a contract's reward, an earned blessing and the caravan's shop.
// Five separate ways back to the map open them, and each opener keeps its own list of what must
// come first, so a new page or a new way back has repeatedly opened one over another, or a later
// one first (#298, #301, #339, #340).
//
// This drives every combination through every way back, with the real scene methods and a real
// run, and allows only the first page owed to open. The pages themselves are stubs.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('phaser', () => ({
  default: {
    Scene: class {},
    Math: { Clamp: (v, min, max) => Math.max(min, Math.min(max, v)) },
  },
}));
vi.mock('../src/utils/SceneRouter.js', async (importOriginal) => ({
  ...(await importOriginal()),
  transitionToScene: vi.fn(async () => true),
}));
vi.mock('../src/ui/serviceSave.js', () => ({ saveServiceRun: vi.fn(() => '') }));
vi.mock('../src/ui/HintDisplay.js', () => ({
  showImportantHint: vi.fn(async () => true),
  showMinorHint: vi.fn(async () => true),
}));
vi.mock('../src/ui/PendingRewardController.js', () => ({
  PendingRewardController: class {
    constructor(scene, callbacks) {
      scene.opened.push('rewards');
      scene.rewardCallbacks = callbacks;
    }
  },
}));
vi.mock('../src/ui/EarnedBlessingPick.js', () => ({
  EarnedBlessingPick: class {
    constructor(scene, options) {
      this.scene = scene;
      this.options = options;
    }
    create() {
      this.scene.opened.push('pick');
      return true;
    }
    destroy() {}
  },
}));

import { loadGameData } from './testData.js';
import { RunManager } from '../src/engine/RunManager.js';
import { eventSpoilsOwed } from '../src/engine/EventCommands.js';
import { contractRewardOwedAt } from '../src/engine/Contracts.js';
import { oweLevelUpNotice, rewardsOwed } from '../src/engine/LevelUpNotice.js';
import { earnedPickOwed } from '../src/engine/EarnedBlessings.js';
import { NodeMapScene } from '../src/scenes/NodeMapScene.js';

const data = loadGameData();
const ORDER = ['levels', 'rewards', 'village', 'event', 'contract', 'pick', 'caravan'];

beforeEach(() => {
  vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => {}, removeItem: () => {} });
});
afterEach(() => vi.unstubAllGlobals());

/** A run standing on a won node (the act's boss when `boss`), owing exactly `owed`. */
function runOwing(owed, { boss = false } = {}) {
  const rm = new RunManager(structuredClone(data));
  rm.startRun({ runSeed: 5150, difficultyId: 'normal', applyBlessingsAtStart: false });
  const node = boss
    ? rm.nodeMap.nodes.find((n) => n.id === rm.nodeMap.bossNodeId)
    : rm.getAvailableNodes()[0];
  rm.currentNodeId = node.id;
  node.completed = true;
  if (boss) {
    // Settled unless asked for: an act boss rolls its own pick.
    rm.earnedBlessingPicks = { [rm.currentAct]: pickEntry(rm.currentAct, 'skipped') };
  }
  if (owed.includes('rewards')) {
    rm.pendingBattleReward = { nodeId: node.id, choices: [], claimed: [] };
  }
  if (owed.includes('levels')) {
    const [unit] = rm.roster;
    const levelUps = [{ newLevel: 2, gains: { HP: 1 } }];
    oweLevelUpNotice(rm, 'team', [{ unit, fromLevel: 1, toLevel: 2, levelUps }]);
  }
  if (owed.includes('village')) {
    Object.assign(node, { type: 'shop', isAmbush: true, ambushCleared: true });
    rm.pendingAmbushNodeId = node.id;
  }
  if (owed.includes('event')) {
    node.type = 'event';
    rm.eventStateByNodeId = {
      [node.id]: { eventId: 'cartographer', battle: 'pending', results: [], afterVictory: [] },
    };
    rm.pendingEventNodeId = node.id;
  }
  if (owed.includes('contract')) {
    rm.contractOwed = {
      battleNodeId: node.id,
      contractNodeId: 'c1',
      eventId: 'mercenary_contract',
      act: rm.currentAct,
      goal: 'underPar',
      kept: true,
      noPar: false,
      losses: 0,
      effects: [{ type: 'gold', value: 100 }],
      seedKey: 'event-contract:1:c1',
      blocked: null,
      failed: null,
    };
  }
  if (owed.includes('pick')) {
    const key = boss ? rm.currentAct : `elite:${node.id}`;
    rm.earnedBlessingPicks = { ...rm.earnedBlessingPicks, [key]: pickEntry(key, 'owed') };
  }
  if (owed.includes('caravan')) rm.pendingCaravanShop = { actId: rm.currentAct };
  return { rm, node };
}

const EARNED = data.blessings.blessings.find((b) => b.earned && b.weight > 0).id;
function pickEntry(key, status) {
  const act = key.startsWith('act') ? key : 'act1';
  return {
    key,
    act,
    source: key.startsWith('act') ? 'act_boss' : 'eclipsed_elite',
    offered: [EARNED],
    status,
  };
}

function mapScene(rm) {
  const scene = Object.create(NodeMapScene.prototype);
  const page = (name, overlay) => () => {
    scene.opened.push(name);
    scene[overlay] = {};
    return true;
  };
  Object.assign(scene, {
    opened: [],
    runManager: rm,
    gameData: rm.gameData,
    registry: { get: () => null },
    events: { once() {}, on() {}, off() {}, emit() {} },
    sys: { isActive: () => true },
    isSceneReady: true,
    _sceneLifecycleGeneration: 1,
    _earnedPick: null,
    drawMap: vi.fn(),
    persistRunSave: vi.fn(),
    // The act's end is a page too: nothing owed may be left behind it.
    showActCompleteBanner: () => scene.opened.push('act end'),
    handleShop: (node, options) => page(options?.caravan ? 'caravan' : 'village', 'shopOverlay')(),
    handleEvent: page('event', 'eventOverlay'),
    handleContractSettlement: page('contract', 'eventOverlay'),
  });
  return scene;
}

/** Every way back to the route map. `must`: with something owed, it has to open the first page. */
const WAYS_BACK = {
  'the map opens (a battle left, a reload)': {
    must: true,
    go: async (scene) => {
      scene.isSceneReady = false;
      scene.runManager.markDialogueShown('runStart');
      await NodeMapScene.prototype.finalizeSceneReady.call(scene);
      if (rewardsOwed(scene.runManager)) scene.openPendingRewards();
    },
  },
  'the rewards close': {
    must: true,
    skip: (owed) => owed.includes('rewards') || owed.includes('levels'),
    go: (scene) => {
      const rm = scene.runManager;
      rm.pendingBattleReward = { choices: [], claimed: [] };
      scene.openPendingRewards();
      rm.pendingBattleReward = null;
      scene.opened.length = 0;
      scene.rewardCallbacks.onComplete();
    },
  },
  'a page closes': { go: (scene) => scene.checkActComplete() },
  'a menu closes': { go: (scene) => scene._retryOwedEarnedPick() },
  'another place is tapped': {
    go: (scene) => {
      // Somewhere the party has already been, so that the tap itself travels nowhere.
      scene.onNodeClick({ id: 'elsewhere', type: 'battle', completed: true });
    },
  },
  'the event page is asked for': { go: (scene) => scene._maybeOpenPendingEventSettlement() },
  'the contract is asked for': {
    // Its callers are an event's page and a village's shop closing: the shop is never still owed.
    skip: (owed) => owed.includes('village'),
    go: (scene) => scene._maybeOpenPendingContractSettlement(),
  },
  'the pick is asked for': { go: (scene) => scene._maybeOpenEarnedPick() },
  'the caravan is asked for': {
    // Its callers have all just tried the pick.
    skip: (owed) => owed.includes('pick'),
    go: (scene) => scene._maybeOpenPendingCaravanShop(),
  },
};

/**
 * What can be owed together. A node is a village or an event, never both. A village's battle has
 * no caravan and is never eclipsed, and both an owed pick and a caravan open before the party
 * travels on, so neither is ever owed beside a village's shop. A boss is neither.
 */
function combinations({ boss }) {
  return Array.from({ length: 1 << ORDER.length }, (_, bits) =>
    ORDER.filter((_name, i) => bits & (1 << i)),
  ).filter(
    (owed) =>
      !(owed.includes('village') && ['event', 'pick', 'caravan'].some((n) => owed.includes(n))) &&
      !(boss && (owed.includes('village') || owed.includes('event'))),
  );
}

describe('the pages the route map owes', () => {
  it('sets up what it says it owes', () => {
    // Without this, a renamed save key would leave every case below with nothing owed.
    const { rm, node } = runOwing(['event', 'contract', 'pick', 'caravan']);
    expect(rewardsOwed(rm)).toBe(false);
    expect(rewardsOwed(runOwing(['levels']).rm)).toBe(true);
    expect(eventSpoilsOwed(rm, node.id)).toBe(true);
    expect(contractRewardOwedAt(rm, node)).toBeTruthy();
    expect(earnedPickOwed(rm)).toBeTruthy();
    expect(rm.getPendingCaravanShop()).toBeTruthy();
    expect(runOwing(['village']).rm.getAmbushPendingNode()).toBeTruthy();
    expect(earnedPickOwed(runOwing([], { boss: true }).rm)).toBeNull();
    expect(runOwing([], { boss: true }).rm.isActComplete()).toBe(true);
  });

  for (const boss of [false, true]) {
    for (const [name, way] of Object.entries(WAYS_BACK)) {
      it(`${boss ? "after an act's boss, " : ''}${name}: only the first one owed opens`, async () => {
        const wrong = [];
        for (const owed of combinations({ boss })) {
          if (way.skip?.(owed)) continue;
          const scene = mapScene(runOwing(owed, { boss }).rm);
          await way.go(scene);
          const first = owed[0] === 'levels' ? 'rewards' : owed[0]; // one screen for both
          // The act may end only with nothing owed that belongs to it (the caravan carries over).
          const allowed = first ?? (boss ? 'act end' : undefined);
          const carried = boss && first === 'caravan' ? ['caravan', 'act end'] : [allowed];
          const ok =
            scene.opened.length <= 1 &&
            scene.opened.every((page) => carried.includes(page)) &&
            (scene.opened.length === 1 || !way.must || !first);
          if (!ok) wrong.push(`owed ${owed.join(', ') || 'nothing'}: opened ${scene.opened}`);
        }
        expect(wrong).toEqual([]);
      });
    }
  }
});
