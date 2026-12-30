import { test, expect } from '@playwright/test';
import { waitForBattleState, waitForScene } from './helpers.js';

// A win the device refuses to save: the player is told before anyone speaks, Retry writes the
// win and its rewards, and only then does the place's line play.
test('a refused victory save is told before the place speaks, and Retry saves the win', async ({
  page,
}) => {
  await page.goto('/?devScene=battle&preset=battle_smoke&seed=42');
  await waitForScene(page, 'Battle');
  await waitForBattleState(page, 'PLAYER_IDLE');
  await page.evaluate(() => {
    const s = window.__emblemRogueGame.scene.getScene('Battle');
    s.registry.set('activeSlot', 1);
    // A place whose line Edric speaks after the win.
    s.runManager.nodeMap.nodes.find((n) => n.id === s.nodeId).place = 'lantern_holt';
    if (!s._captureSuspendCheckpoint({ session: s._battleSession })) throw new Error('no save');
    const write = Storage.prototype.setItem;
    window.__refuse = true;
    Storage.prototype.setItem = function (key, value) {
      if (window.__refuse && key.endsWith('_run'))
        throw new DOMException('full', 'QuotaExceededError');
      return write.call(this, key, value);
    };
    s.onVictory();
  });
  const saved = () =>
    page.evaluate(() => {
      const run = JSON.parse(localStorage.getItem('emblem_rogue_slot_1_run'));
      return { inBattle: Boolean(run.battleInProgress), rewards: Boolean(run.pendingBattleReward) };
    });
  const told = page.getByRole('dialog', { name: 'Victory not saved' });
  const talk = page.locator('.re-dialogue');
  await expect(told).toBeVisible();
  await expect(talk).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(told).toBeVisible();
  expect(await saved()).toEqual({ inBattle: true, rewards: false });

  await page.evaluate(() => (window.__refuse = false));
  await told.getByRole('button', { name: 'Retry' }).click();
  await expect(talk).toBeVisible();
  await expect(told).toHaveCount(0);
  expect(await saved()).toEqual({ inBattle: false, rewards: true });
});
