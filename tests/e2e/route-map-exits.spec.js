// The two ways off the route map that must never fail quietly: Save & Return to Title when
// the device refuses the save, and the ending of a run whose app closed between the final
// boss's saved win and the run's end.
import { test, expect } from '@playwright/test';
import { quietSettings } from './portraitHelpers.js';
import { waitForGame, waitForScene } from './helpers.js';

const activeScene = (page) => page.evaluate(() => window.__sceneState?.activeScene);

/** A route map whose run is kept in slot 1, as a played one is. */
async function openSavedMap(page) {
  await quietSettings(page);
  await page.goto('/?devScene=nodemap&preset=fresh&seed=42');
  await waitForGame(page);
  await waitForScene(page, 'NodeMap');
  await page.getByRole('button', { name: 'Skip conversation', exact: true }).click();
  await expect(page.locator('.re-node-map')).toBeVisible();
  await page.waitForFunction(
    () => window.__emblemRogueGame.scene.getScene('NodeMap').isSceneReady === true,
  );
  await page.evaluate(async () => {
    const g = window.__emblemRogueGame;
    const { getMetaKey, setActiveSlot } = await import('/src/engine/SlotManager.js');
    const meta = g.registry.get('meta');
    meta.storageKey = getMetaKey(1);
    meta._save();
    g.registry.set('activeSlot', 1);
    setActiveSlot(1);
  });
}

test('Save & Return asks before leaving when the save is refused', async ({ page }) => {
  await openSavedMap(page);
  await page.evaluate(() => {
    const s = window.__emblemRogueGame.scene.getScene('NodeMap');
    s.runManager.gold = 100;
    s.persistRunSave();
    const write = Storage.prototype.setItem;
    window.__refuse = true;
    Storage.prototype.setItem = function (key, value) {
      if (window.__refuse && /^emblem_rogue_slot_\d+_run/.test(key))
        throw new DOMException('Injected quota', 'QuotaExceededError');
      return write.call(this, key, value);
    };
    s.runManager.gold = 777;
  });
  const savedGold = () =>
    page.evaluate(() => JSON.parse(localStorage.getItem('emblem_rogue_slot_1_run')).gold);
  const saveAndReturn = async () => {
    await page.evaluate(() => window.__emblemRogueGame.scene.getScene('NodeMap').showPauseMenu());
    await page.getByRole('button', { name: 'Save & Return to Title' }).click();
  };
  const question = page.locator('[data-map-exit="unsaved"]');

  await saveAndReturn();
  await expect(question).toBeVisible();
  await question.getByRole('button', { name: 'Stay' }).click();
  await expect(question).toHaveCount(0);
  expect(await activeScene(page)).toBe('NodeMap');
  expect(await savedGold()).toBe(100);

  // The map still works: the menu opens again, and the save that lands lets it go.
  await saveAndReturn();
  await expect(question).toBeVisible();
  await page.evaluate(() => (window.__refuse = false));
  await question.getByRole('button', { name: 'Retry' }).click();
  await waitForScene(page, 'Title');
  expect(await savedGold()).toBe(777);
});

test('Save & Return saves on Retry when preparing the save threw an error', async ({ page }) => {
  await openSavedMap(page);
  await page.evaluate(() => {
    const s = window.__emblemRogueGame.scene.getScene('NodeMap');
    s.runManager.gold = 100;
    s.persistRunSave();
    s.runManager.gold = 777;
    s.runManager.toJSON = () => {
      throw new Error('Injected serialization failure');
    };
    s.showPauseMenu();
  });
  await page.getByRole('button', { name: 'Save & Return to Title' }).click();
  const retry = page.getByRole('button', { name: 'Retry', exact: true });
  await expect(retry).toBeVisible();
  await page.evaluate(() => {
    delete window.__emblemRogueGame.scene.getScene('NodeMap').runManager.toJSON;
  });
  await retry.click();
  await waitForScene(page, 'Title');
  expect(
    await page.evaluate(() => JSON.parse(localStorage.getItem('emblem_rogue_slot_1_run')).gold),
  ).toBe(777);
});

test('resuming a run closed right after the final boss plays its ending', async ({ page }) => {
  await openSavedMap(page);
  await page.evaluate(() => {
    const s = window.__emblemRogueGame.scene.getScene('NodeMap');
    const rm = s.runManager;
    while (rm.actIndex < rm.actSequence.length - 1) rm.advanceAct();
    for (const node of rm.nodeMap.nodes) node.completed = true;
    rm.currentNodeId = rm.nodeMap.bossNodeId;
    s.persistRunSave();
  });
  await page.goto('/');
  await waitForGame(page);
  await waitForScene(page, 'Title');
  await page
    .getByRole('button', { name: /^(Resume|Continue)/ })
    .first()
    .click();
  await waitForScene(page, 'RunComplete');
});
