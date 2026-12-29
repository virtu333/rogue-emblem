import { test, expect } from '@playwright/test';
import {
  waitForGame,
  waitForScene,
  assertNoInvariantErrors,
  attachSceneCrashArtifacts,
  collectErrors,
  openRosterUnit,
} from './helpers.js';

test.afterEach(async ({ page }, testInfo) => {
  await attachSceneCrashArtifacts(page, testInfo);
});

/** The route map past its opening lines, taking clicks. */
async function openRouteMap(page) {
  await page.goto('/?devScene=nodemap&preset=weapon_arts');
  await waitForGame(page);
  await waitForScene(page, 'NodeMap');
  // The run-start lines open after the act card; wait for them or for a
  // ready map instead of sampling once, then wait until nodes take clicks.
  const skip = page.getByRole('button', { name: 'Skip conversation', exact: true });
  const mapReady = () =>
    page.waitForFunction(
      () => window.__emblemRogueGame.scene.getScene('NodeMap')?.isSceneReady === true,
    );
  await Promise.race([skip.waitFor({ state: 'visible' }), mapReady()]);
  if (await skip.isVisible().catch(() => false)) await skip.click();
  await mapReady();
}

test.describe('Accessory UI smoke', () => {
  test('shop scroll/accessory purchases land in the shared pools', async ({ page }) => {
    const errors = collectErrors(page);

    await openRouteMap(page);

    const before = await page.evaluate(() => {
      const s = window.__emblemRogueGame.scene.getScene('NodeMap');
      const n = s.runManager.getAvailableNodes()[0];
      n.type = 'shop';
      n.isAmbush = false;
      s.runManager.gold = 10000;
      s.onNodeClick(n);
      s.shopBuyItems = [
        { type: 'scroll', price: 100, item: { name: 'Reclaim Scroll', type: 'Scroll' } },
        {
          type: 'accessory',
          price: 100,
          item: { name: 'Fatethread Pendant', type: 'Accessory', effects: { LCK: 5 } },
        },
      ];
      s._shopController.refreshShop();
      const rm = s.runManager;
      return { scrolls: rm.scrolls?.length || 0, accessories: rm.accessories?.length || 0 };
    });

    const shop = page.getByRole('dialog', { name: 'Village', exact: true });
    await expect(shop).toBeVisible();
    const status = shop.getByRole('status');

    await shop.locator('.shop-row', { hasText: 'Reclaim Scroll' }).click();
    await shop.getByRole('button', { name: 'Buy for 100 gold', exact: true }).click();
    const confirm = page.getByRole('dialog', { name: 'Buy Reclaim Scroll?', exact: true });
    await confirm.getByRole('button', { name: 'Confirm', exact: true }).click();
    await expect(status).toContainText('Reclaim Scroll → Scroll pool.');

    await shop.locator('.shop-row', { hasText: 'Fatethread Pendant' }).click();
    await shop.getByRole('button', { name: 'Buy for 100 gold', exact: true }).click();
    const picker = page.getByRole('dialog', {
      name: 'Buy and equip Fatethread Pendant',
      exact: true,
    });
    await picker.getByRole('button', { name: /Keep in shared pool/ }).click();
    await picker.getByRole('button', { name: 'Confirm', exact: true }).click();
    await expect(status).toContainText('Fatethread Pendant → Accessory pool.');

    const after = await page.evaluate(() => {
      const rm = window.__emblemRogueGame.scene.getScene('NodeMap').runManager;
      return { scrolls: rm.scrolls?.length || 0, accessories: rm.accessories?.length || 0 };
    });
    expect(after.scrolls - before.scrolls).toBe(1);
    expect(after.accessories - before.accessories).toBe(1);

    await assertNoInvariantErrors(page);
    expect(errors).toEqual([]);
  });

  test('the Equipment page lists the whole accessory pool, and its last one can be worn', async ({
    page,
  }) => {
    const errors = collectErrors(page);

    await openRouteMap(page);
    const name = await page.evaluate(() => {
      const s = window.__emblemRogueGame.scene.getScene('NodeMap');
      const unit = s.runManager.roster[0];
      unit.accessory = null;
      s.runManager.accessories = Array.from({ length: 10 }, (_v, i) => ({
        name: `Acc ${i + 1}`,
        type: 'Accessory',
        uid: `acc_${i + 1}`,
        effects: { STR: 1 },
      }));
      return unit.name;
    });
    await page.locator('.re-node-map').getByRole('button', { name: 'Roster', exact: true }).click();
    const roster = page.getByRole('dialog', { name: 'Manage roster', exact: true });
    await openRosterUnit(roster, name);
    await roster.getByRole('button', { name: 'Equipment', exact: true }).click();

    const equip = roster.getByRole('button', { name: 'Equip accessory', exact: true });
    await expect(equip).toHaveCount(10);
    await roster
      .locator('.mr-item-card', { has: page.getByRole('heading', { name: /^Acc 10/ }) })
      .getByRole('button', { name: 'Equip accessory', exact: true })
      .click();
    await expect(equip).toHaveCount(9);
    const state = await page.evaluate(() => {
      const rm = window.__emblemRogueGame.scene.getScene('NodeMap').runManager;
      return { worn: rm.roster[0].accessory?.name, pool: rm.accessories.length };
    });
    expect(state).toEqual({ worn: 'Acc 10', pool: 9 });

    await assertNoInvariantErrors(page);
    expect(errors).toEqual([]);
  });
});
