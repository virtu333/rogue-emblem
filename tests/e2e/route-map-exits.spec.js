// A run whose app closed between the final boss's saved win and the run's end still gets its
// ending when it is resumed.
import { test, expect } from '@playwright/test';
import { quietSettings } from './portraitHelpers.js';
import { waitForGame, waitForScene } from './helpers.js';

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
