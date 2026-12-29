import { test, expect } from '@playwright/test';
import { openRosterUnit, waitForRouteMapReady } from './helpers.js';

// Small marks drawn over or beside text must leave the text readable.
test.use({ viewport: { width: 1280, height: 800 } });

test('the roster card keeps the map sprite off its HP and EXP', async ({ page }) => {
  await page.goto('/?devScene=nodemap&preset=roster_review&seed=42');
  await waitForRouteMapReady(page);
  await page.evaluate(() => window.__emblemRogueGame.scene.getScene('NodeMap')._openRoster());
  const roster = page.getByRole('dialog', { name: 'Manage roster', exact: true });
  await openRosterUnit(roster);
  const box = (selector) => roster.locator(selector).first().boundingBox();
  const sprite = await box('.mr-hero-figure > .ch-sprite');
  const text = await box('.mr-hero-id');
  expect(sprite.width).toBeGreaterThan(0);
  expect(sprite.x + sprite.width).toBeLessThanOrEqual(text.x);
});

test('the equipped mark can be read on the shop’s Sell rows', async ({ page }) => {
  await page.goto('/?devScene=nodemap&preset=battle_smoke&seed=42');
  await waitForRouteMapReady(page);
  await page.evaluate(() => {
    const s = window.__emblemRogueGame.scene.getScene('NodeMap');
    const node = s.runManager.getAvailableNodes()[0];
    node.type = 'shop';
    s.runManager.currentNodeId = node.id;
    const item = structuredClone(s.gameData.weapons.find((w) => w.name === 'Steel Sword'));
    s.showShopOverlay(node, [{ type: 'weapon', item, price: 1000 }]);
  });
  const shop = page.locator('.shop-menu');
  await shop.getByRole('button', { name: 'Sell', exact: true }).click();
  const badge = shop.locator('.shop-row .re-equipped-badge').first();
  await expect(badge).toBeVisible();
  const contrast = await badge.evaluate((el) => {
    const luminance = (css) => {
      const [r, g, b] = css
        .match(/[\d.]+/g)
        .slice(0, 3)
        .map((v) => {
          const c = v / 255;
          return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
        });
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const style = getComputedStyle(el);
    const [hi, lo] = [luminance(style.color), luminance(style.backgroundColor)].sort(
      (a, b) => b - a,
    );
    return (hi + 0.05) / (lo + 0.05);
  });
  expect(contrast).toBeGreaterThanOrEqual(4.5);
});
