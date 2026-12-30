// Levels given but not yet read (engine/LevelUpNotice.js): their news and their Branching
// Threads reroll are decisions the player is still owed, so every way to them must offer the same.
//
// Ways this can fail, a test each:
//   1. the save of a Team XP reward is refused, Retry writes it, and the screen moves on past
//      the notice; or the app closes while the notice is open and it is gone after the reload;
//   2. the notice comes back once it has been read, or its XP is given twice, or a reroll taken
//      on it is lost or can be taken again after a reload;
//   3. an elite's second pick opens over the notice, or is lost behind it;
//   4. the route map moves on (or shows nothing) while only a notice is owed;
//   5. the same loss for an arena bout's level, or one gained by the counter that won a battle;
//   6. a damaged or older save breaks the load.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { installFakeDom } from './helpers/fakeDom.js';
import { createFakeStorage } from './helpers/fakeStorage.js';
import { RunManager, loadRun, saveRun } from '../src/engine/RunManager.js';
import {
  oweLevelUpNotice,
  owedLevelUpNotice,
  rewardsOwed,
  sanitizeLevelUpNotice,
} from '../src/engine/LevelUpNotice.js';
import { prepareBattleRewards } from '../src/engine/PendingBattleRewards.js';
import { gainExperience } from '../src/engine/UnitManager.js';
import { PendingRewardController } from '../src/ui/PendingRewardController.js';
import { ColosseumOverlay } from '../src/ui/ColosseumOverlay.js';
import { levelReportOf } from '../src/ui/BattlePresentationCheckpoint.js';
import { loadGameData } from './testData.js';

const data = loadGameData();
let dom;
let refuse; // device storage refuses writes
beforeEach(() => {
  dom = installFakeDom(vi);
  const storage = createFakeStorage();
  const write = storage.setItem;
  storage.setItem = (...args) => {
    if (refuse) throw Object.assign(new Error('quota'), { name: 'QuotaExceededError' });
    return write.apply(storage, args);
  };
  refuse = false;
  vi.stubGlobal('localStorage', storage);
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const button = (name) =>
  dom.doc.querySelectorAll('button').find((b) => b.textContent.startsWith(name)) ?? null;
const heading = () => dom.doc.querySelector('h1')?.textContent ?? null;
const lines = () => dom.doc.querySelectorAll('.reward-notice li').map((li) => li._text ?? li.textContent); // prettier-ignore
const xpOf = (run) => run.roster.map((u) => [u.name, u.level, u.xp]);
const statsOf = (run) => run.roster.map((u) => [u.name, { ...u.stats }, u.currentHP]);

/** A run with a Team XP card on offer that levels its first unit; an elite's has two picks. */
function newRun({ rerolls = 2, isElite = false } = {}) {
  const run = new RunManager(structuredClone(data), { rewardRerolls: rerolls });
  run.startRun({ runSeed: 31, applyBlessingsAtStart: false });
  run.currentNodeId = run.nodeMap.nodes[0].id;
  run.roster[0].xp = 90;
  prepareBattleRewards(run, data, { isElite, goldEarned: 0 });
  Object.assign(run.pendingBattleReward, {
    choices: [
      { type: 'gold', goldAmount: 10, xpAmount: 25 },
      { type: 'gold', goldAmount: 20 },
    ],
    picksRemaining: isElite ? 2 : 1,
    revealed: true,
  });
  return run;
}
function screen(run) {
  const onComplete = vi.fn();
  const scene = {
    runManager: run,
    gameData: data,
    events: { once() {}, off() {} },
    registry: { get: (key) => (key === 'activeSlot' ? 1 : null) },
  };
  return { run, onComplete, controller: new PendingRewardController(scene, { onLeave: vi.fn(), onComplete }) }; // prettier-ignore
}
/** The page is gone, whatever was open; the run as the device holds it. */
function reload(open) {
  open.controller.destroy();
  return screen(loadRun(data, 1));
}

/** Claim the Team XP card, and get to its notice each way a player can. */
const WAYS = {
  'saved at once': (open) => (open.controller.activateReward(0), open),
  'the save refused, then retried': (open) => {
    refuse = true;
    open.controller.activateReward(0);
    expect(heading()).toBe('Reward save interrupted');
    button('Retry save').click();
    expect(heading()).toBe('Reward save interrupted');
    refuse = false;
    button('Retry save').click();
    return open;
  },
  'the app closed on the notice': (open) => {
    open.controller.activateReward(0);
    return reload(open);
  },
  'refused, retried, then closed on the notice': (open) => reload(WAYS['the save refused, then retried'](open)), // prettier-ignore
};
const started = {};
const claim = (way, o) => {
  // The same army each time: its growths are rolled as the run starts.
  const key = JSON.stringify(o ?? null);
  started[key] ||= JSON.stringify(newRun(o).toJSON());
  const open = screen(RunManager.fromJSON(JSON.parse(started[key]), data));
  vi.spyOn(Math, 'random').mockReturnValue(0.5);
  const at = WAYS[way](open);
  vi.restoreAllMocks();
  return at;
};

describe('a Team XP reward', () => {
  it('offers the same news, bars and reroll however its notice is reached', () => {
    const seen = Object.keys(WAYS).map((way) => {
      const at = claim(way);
      const met = { title: heading(), lines: lines(), bars: dom.doc.querySelectorAll('.reward-notice-xp').length, reroll: button('Reroll')?.textContent, xp: xpOf(at.run), gold: at.run.gold }; // prettier-ignore
      expect(at.onComplete, way).not.toHaveBeenCalled();
      button('Reroll').click();
      met.after = [lines(), statsOf(at.run), at.run.rewardRerollsSpent];
      button('Continue').click();
      expect(at.onComplete, way).toHaveBeenCalledTimes(1);
      expect(rewardsOwed(at.run), way).toBe(false);
      expect(rewardsOwed(loadRun(data, 1)), way).toBe(false);
      expect(statsOf(loadRun(data, 1)), way).toEqual(statsOf(at.run));
      return met;
    });
    expect(seen[0].title).toBe('Team XP');
    expect(seen[0].lines[0]).toContain('Lv 1 → 2');
    expect(seen[0].bars).toBe(seen[0].lines.length);
    expect(seen[0].reroll).toBe('Reroll (2)');
    expect(seen[0].after[2]).toBe(1);
    for (const met of seen.slice(1)) expect(met).toEqual(seen[0]);
  });

  it('a reroll taken before the app closed stays taken', () => {
    const at = claim('saved at once');
    button('Reroll').click();
    const [shown, stats] = [lines(), statsOf(at.run)];
    const back = reload(at);
    expect(lines()).toEqual(shown);
    expect(statsOf(back.run)).toEqual(stats);
    expect(button('Reroll').textContent).toBe('Reroll (1)');
  });

  it('Continue that can’t be saved is retried, then goes on without the notice', () => {
    const at = claim('saved at once');
    refuse = true;
    button('Continue').click();
    expect(heading()).toBe('Reward save interrupted');
    expect(at.onComplete).not.toHaveBeenCalled();
    refuse = false;
    button('Retry save').click();
    expect(at.onComplete).toHaveBeenCalledTimes(1);
    expect(rewardsOwed(loadRun(data, 1))).toBe(false);
  });

  it('Back on the save failure keeps the notice behind it, with its reroll', () => {
    const before = claim('saved at once');
    before.controller.destroy();
    refuse = true;
    const at = screen(loadRun(data, 1));
    expect(heading()).toBe('Reward save interrupted');
    at.controller.mobileRewards.back();
    expect(heading()).toBe('Reward save interrupted');
    refuse = false;
    button('Retry save').click();
    expect(heading()).toBe('Team XP');
    expect(button('Reroll').textContent).toBe('Reroll (2)');
    expect(rewardsOwed(loadRun(data, 1))).toBe(true);
    expect(at.onComplete).not.toHaveBeenCalled();
  });

  it('an elite’s second pick waits behind the notice and is still there after it', () => {
    for (const way of Object.keys(WAYS)) {
      const at = claim(way, { isElite: true });
      expect(heading(), way).toBe('Team XP');
      button('Continue').click();
      expect(at.onComplete, way).not.toHaveBeenCalled();
      expect(heading(), way).toBe('Choose one more');
      expect(at.controller.isRewardAvailable(0), way).toBe(false);
      expect(at.controller.isRewardAvailable(1), way).toBe(true);
      at.controller.destroy();
    }
  });
});

describe('other levels whose cards were cut off', () => {
  /** After a reload: the map holds the party until the notice is read, and it has the reroll. */
  function expectOwed(stats) {
    const run = loadRun(data, 1);
    expect(rewardsOwed(run)).toBe(true);
    const at = screen(run);
    expect(heading()).toBe('Level up');
    expect(lines()[0]).toContain('Lv 1 → 2');
    expect(statsOf(run)).toEqual(stats);
    expect(at.controller.isRewardAvailable(0)).toBe(false); // there is no reward to take
    expect(button('Reroll').textContent).toBe('Reroll (2)');
    button('Continue').click();
    expect(at.onComplete).toHaveBeenCalledTimes(1);
  }

  it('an arena bout’s: owed from the bout’s own save until its cards are over', async () => {
    const run = newRun();
    run.pendingBattleReward = null;
    const overlay = Object.create(ColosseumOverlay.prototype);
    Object.assign(overlay, {
      scene: { runManager: run, registry: { get: (key) => (key === 'activeSlot' ? 1 : null) } },
      runManager: run,
      gameData: data,
      visible: true,
      _selectedUnit: run.roster[0],
      _levelsGainedThisVisit: {},
      _fightsPerUnit: {},
      _colosseumData: data.colosseum,
      _challenger: { unit: { ...run.roster[0], level: 5 } },
    });
    const { levelUpInfo } = overlay._settleFight('win', {
      name: 'bronze',
      xpMultiplier: 1,
      goldReward: 0,
    });
    expect(levelUpInfo.ups).toHaveLength(1);
    expectOwed(statsOf(run));
    const growth = { showLevelUp: vi.fn(async () => {}) };
    await overlay._playArenaLevelUps(growth, levelUpInfo, { outcome: 'win' });
    expect(growth.showLevelUp).toHaveBeenCalledTimes(1);
    expect(rewardsOwed(loadRun(data, 1))).toBe(false);
  });

  it('those of a counter that won the battle: the cards still queued, by unit', () => {
    const run = newRun();
    run.pendingBattleReward = null;
    const unit = run.roster[0];
    const { levelUps } = gainExperience(unit, 20, { guard: true });
    const scene = {
      playerUnits: [{ ...unit, battleEntityId: 'battle_unit_1' }],
      _pendingLevelUpPopups: levelUps.map((levelUp) => ({ unitName: unit.name, unitId: 'battle_unit_1', levelUp, learnedNames: [] })), // prettier-ignore
    };
    oweLevelUpNotice(run, 'level', levelReportOf(scene));
    saveRun(run, null, 1);
    expectOwed(statsOf(run));
    oweLevelUpNotice(run, 'level', levelReportOf({ playerUnits: [] }));
    expect(rewardsOwed(run)).toBe(false);
  });
});

describe('the saved notice', () => {
  it('survives damage: what can’t be read is dropped, never the run', () => {
    const run = newRun();
    const { levelUps } = gainExperience(run.roster[0], 20, { guard: true });
    oweLevelUpNotice(run, 'team', [{ unit: run.roster[0], fromLevel: 1, toLevel: 2, levelUps }]);
    const good = JSON.parse(JSON.stringify(run.levelUpNotice));
    expect(sanitizeLevelUpNotice(good)).toEqual(good);
    const [entry] = good.entries;
    for (const bad of [
      undefined,
      'x',
      {},
      { ...good, v: 2 },
      { ...good, kind: 'x' },
      { ...good, entries: null },
      { ...good, entries: [null, { ...entry, name: 3 }] },
      { ...good, entries: [{ ...entry, levelUps: [{ newLevel: 2 }, null] }] },
    ])
      expect(sanitizeLevelUpNotice(bad)).toBeNull();
    // Nobody left to tell (a hand-edited roster): nothing is owed, so nothing is held.
    run.pendingBattleReward = null;
    run.roster = [];
    expect(owedLevelUpNotice(run)).toBeNull();
    expect(rewardsOwed(run)).toBe(false);
  });
});
