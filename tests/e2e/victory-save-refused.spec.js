import { test, expect } from '@playwright/test';
import { waitForBattleState, waitForScene } from './helpers.js';

// A win the device refuses to save: the player is told as the victory band opens, so closing the
// game on the band never comes as a surprise. Retry writes the win and its rewards, and only
// then does the place's line play.

/** Win a saved battle with the device refusing run saves. @returns {boolean} told at once? */
async function winRefused(page) {
  await page.goto('/?devScene=battle&preset=battle_smoke&seed=42');
  await waitForScene(page, 'Battle');
  await waitForBattleState(page, 'PLAYER_IDLE');
  return page.evaluate(() => {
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
    // Read before the browser can draw: the band is never seen without the question.
    return Boolean(document.querySelector('[data-victory-save]'));
  });
}

const savedRun = (page) =>
  page.evaluate(() => {
    const run = JSON.parse(localStorage.getItem('emblem_rogue_slot_1_run'));
    return { inBattle: Boolean(run.battleInProgress), rewards: Boolean(run.pendingBattleReward) };
  });

test('a refused victory save is told before the place speaks, and Retry saves the win', async ({
  page,
}) => {
  expect(await winRefused(page)).toBe(true);
  const saved = () => savedRun(page);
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

test('a game closed on the victory band keeps a win saved by Retry', async ({ page }) => {
  expect(await winRefused(page)).toBe(true);
  const band = page.locator('.ce-band-layer--victory');
  await expect(band).toBeVisible();
  // Longer than the band's own time: it waits for the answer.
  await page.waitForTimeout(2000);
  await expect(band).toBeVisible();
  await page.evaluate(() => (window.__refuse = false));
  await page.getByRole('button', { name: 'Retry' }).click();
  await expect(band).toBeVisible();
  await page.goto('about:blank');
  await page.goto('/');
  expect(await savedRun(page)).toEqual({ inBattle: false, rewards: true });
});
