// Which cards the battle rewards draw: the plain gold ("Take N gold instead") stands beside the
// items unless a gold card on offer pays more. It keeps the last index either way, so a saved
// draft and the claim command point at the same thing.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RunManager } from '../src/engine/RunManager.js';
import { prepareBattleRewards } from '../src/engine/PendingBattleRewards.js';
import { PendingRewardController } from '../src/ui/PendingRewardController.js';
import { _resetInputFocus } from '../src/utils/inputFocus.js';
import { installMenuDom, makeEmitter } from './helpers/menuDom.js';
import { createFakeStorage } from './helpers/fakeStorage.js';
import { loadGameData } from './testData.js';

const gameData = loadGameData();
const item = (name) => ({
  type: 'weapon',
  item: structuredClone(gameData.weapons.find((w) => w.name === name)),
});

beforeEach(() => {
  installMenuDom(vi);
  const wrapper = document.createElement('div');
  wrapper.id = 'game-wrapper';
  document.body.append(wrapper);
  vi.stubGlobal('localStorage', createFakeStorage());
  _resetInputFocus();
});
afterEach(() => {
  vi.unstubAllGlobals();
  _resetInputFocus();
});

/** The rewards of an elite (two picks) or an ordinary battle, with these choices on offer. */
function open({ goldCard, isElite = false, selected = 0 }) {
  const runManager = new RunManager(gameData);
  runManager.startRun();
  prepareBattleRewards(runManager, gameData, { isElite, goldEarned: 100, completionGoldAward: 0 });
  const record = runManager.pendingBattleReward;
  record.revealed = true;
  record.skipGold = 200;
  record.choices = [
    item('Steel Sword'),
    { type: 'gold', goldAmount: goldCard, xpAmount: 0 },
    item('Steel Lance'),
  ];
  record.draft = { selected, path: [] };
  const scene = {
    gameData,
    runManager,
    registry: { get: (k) => (k === 'activeSlot' ? 1 : null) },
    events: makeEmitter(),
  };
  const controller = new PendingRewardController(scene, { onLeave: vi.fn(), onComplete: vi.fn() });
  // Each claim closes the screen and opens it anew.
  const all = (selector) => controller.mobileRewards.root.querySelectorAll(selector);
  return {
    runManager,
    cards: () => all('.reward-card').map((c) => c.querySelector('strong').textContent),
    chosen: () =>
      all('.reward-card')
        .find((c) => c.getAttribute('aria-pressed') === 'true')
        .querySelector('strong').textContent,
    press: (focus) => all(`[data-focus="${focus}"]`)[0].click(),
  };
}

describe('the gold instead of an item', () => {
  it('is not drawn while a gold card on offer pays more', () => {
    expect(open({ goldCard: 340 }).cards()).toEqual(['Steel Sword', '340 gold', 'Steel Lance']);
  });

  it('is drawn beside a gold card that pays less', () => {
    expect(open({ goldCard: 150 }).cards()).toEqual([
      'Steel Sword',
      '150 gold',
      'Steel Lance',
      '200 gold',
    ]);
  });

  it("comes back for an elite's second pick once the gold card is taken, and pays", () => {
    const view = open({ goldCard: 340, isElite: true });
    const before = view.runManager.gold;
    view.press('reward-1');
    view.press('claim');
    expect(view.runManager.gold).toBe(before + 340);
    expect(view.cards()).toEqual(['Steel Sword', '340 gold', 'Steel Lance', '200 gold']);
    view.press('reward-3');
    view.press('claim');
    expect(view.runManager.gold).toBe(before + 540);
  });

  it('a draft saved on it opens on the first card instead', () => {
    expect(open({ goldCard: 340, selected: 3 }).chosen()).toBe('Steel Sword');
    expect(open({ goldCard: 150, selected: 3 }).chosen()).toBe('200 gold');
  });
});
