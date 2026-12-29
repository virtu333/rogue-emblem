import { test, expect, devices } from '@playwright/test';
import {
  waitForGame,
  waitForScene,
  collectErrors,
  openRosterUnit,
  closeRoster,
} from './helpers.js';
import { phoneSizes } from './sizes.js';

test.use({ ...devices['iPhone 13'] });
for (const width of phoneSizes([667, 844], { shapeOf: () => 'sideways' })) {
  test.describe(`shop ${width}`, () => {
    test.use({ viewport: { width, height: 390 } });
    test('read details, buy, sell, forge, return from roster/map, and rotate', async ({ page }) => {
      test.setTimeout(90000);
      const errors = collectErrors(page);
      await page.goto('/?devScene=nodemap&mobilePreview=1');
      await waitForGame(page);
      await waitForScene(page, 'NodeMap');
      const skip = page.getByRole('button', { name: 'Skip conversation', exact: true });
      if (await skip.isVisible()) await skip.tap();
      const shopId = await page.evaluate(() => {
        const s = window.__emblemRogueGame.scene.getScene('NodeMap');
        s.dialogueOverlay?.hide?.();
        s._storyDialogueActive = false;
        s.registry.set('activeSlot', 1);
        s.runManager.gold = 10000;
        const n = s.runManager.getAvailableNodes()[0];
        n.type = 'shop';
        // Entering a service knot makes it the party's (NodeMapScene.onNodeClick).
        s.runManager.currentNodeId = n.id;
        const sword = structuredClone(s.gameData.weapons.find((w) => w.name === 'Steel Sword'));
        const icon = structuredClone(
          s.gameData.accessories.find((w) => w.name === 'Fatethread Pendant'),
        );
        s.showShopOverlay(n, [
          { type: 'weapon', item: sword, price: 1000 },
          { type: 'accessory', item: icon, price: 1000 },
        ]);
        return n.id;
      });
      const shop = page.locator('.shop-menu');
      await expect(shop).toBeVisible();
      await expect(shop.locator('.shop-mechanics')).toContainText('Might8');
      expect(
        await shop
          .locator('.shop-mechanics')
          .evaluate((e) => parseFloat(getComputedStyle(e).fontSize)),
      ).toBeGreaterThanOrEqual(14);
      // The item's story reads under its picture without a disclosure tap.
      await expect(shop.locator('.shop-hero .ia-hero')).toBeVisible();
      await expect(shop.locator('.shop-lore')).toBeVisible();
      await expect(shop.locator('.shop-lore')).not.toBeEmpty();
      await shop.locator('.shop-row').filter({ hasText: 'Fatethread Pendant' }).tap();
      await expect(shop.locator('.shop-mechanics')).toContainText('LCK');
      await page.screenshot({ path: `test-results/shop-${width}-details.png` });
      await shop.locator('.shop-row').filter({ hasText: 'Steel Sword' }).last().tap();
      await shop.getByRole('button', { name: 'Buy for 1,000 gold', exact: true }).tap();
      const picker = page.getByRole('dialog', { name: 'Give Steel Sword to', exact: true });
      await picker.getByRole('button', { name: 'Close', exact: true }).tap();
      await expect(shop.locator('.shop-gold')).toHaveText('10,000 gold');
      await shop.getByRole('button', { name: 'Buy for 1,000 gold', exact: true }).tap();
      await picker.getByRole('button', { name: 'Confirm', exact: true }).tap();
      await expect(shop.locator('.shop-gold')).toHaveText('9,000 gold');
      await expect(shop.locator('.shop-status')).toContainText('Steel Sword');
      await shop.getByRole('button', { name: 'Roster', exact: true }).tap();
      const roster = page.getByRole('dialog', { name: 'Manage roster', exact: true });
      await openRosterUnit(roster, null, { tap: true });
      await roster.getByRole('button', { name: 'Equipment', exact: true }).tap();
      await expect(
        roster.getByRole('heading', { name: 'Steel Sword', exact: true }).first(),
      ).toBeVisible();
      await closeRoster(roster, 'Close', { tap: true });
      await shop.getByRole('button', { name: 'Forge', exact: true }).tap();
      await shop.locator('.shop-row').filter({ hasText: 'Steel Sword' }).last().tap();
      await shop.getByRole('button', { name: 'Choose forge', exact: true }).tap();
      const forge = page.getByRole('dialog', { name: 'Forge Steel Sword', exact: true });
      await forge.getByRole('button', { name: 'Confirm', exact: true }).tap();
      await expect(shop.locator('.shop-copy h3')).toHaveText('Steel Sword +1');
      await shop.getByRole('button', { name: 'Sell', exact: true }).tap();
      await shop.locator('.shop-row').filter({ hasText: 'Steel Sword +1' }).tap();
      await shop.locator('.shop-commit button').tap();
      const sale = page.getByRole('dialog', { name: 'Sell Steel Sword +1?', exact: true });
      await sale.getByRole('button', { name: 'Close', exact: true }).tap();
      await expect(shop.locator('.shop-copy h3')).toHaveText('Steel Sword +1');
      await shop.locator('.shop-commit button').tap();
      await sale.getByRole('button', { name: 'Confirm', exact: true }).tap();
      await expect(shop.locator('.shop-status')).toContainText('Sold Steel Sword +1');
      await shop.getByRole('button', { name: 'Buy', exact: true }).tap();
      await shop.getByRole('button', { name: 'View map', exact: true }).tap();
      const map = page.getByRole('dialog', { name: 'Campaign map', exact: true });
      await expect(map).toBeVisible();
      // A shop is not a battle: the party's knot reads as where it stands.
      await expect(map.locator(`.re-node[data-node="${shopId}"]`)).toHaveAttribute(
        'aria-label',
        /· You are here ·/,
      );
      await expect(map.locator('.re-loom-card .re-loom-state')).toHaveText('The party rests here');
      await map.getByRole('button', { name: 'Close', exact: true }).tap();
      await expect(shop).toBeVisible();
      await page.setViewportSize({ width: 390, height: 844 });
      await expect(shop.locator('.shop-commit button')).toBeInViewport();
      const overflow = await shop.evaluate((e) => e.scrollWidth > e.clientWidth + 1);
      expect(overflow).toBe(false);
      await page.screenshot({ path: `test-results/shop-${width}-portrait.png` });
      await page.setViewportSize({ width, height: 390 });
      await shop.getByRole('button', { name: 'Leave', exact: true }).tap();
      await expect(shop).toHaveCount(0);
      expect(errors).toEqual([]);
    });
  });
}

// Playtest (Oct 2026): an unaffordable price read gold and an affordable one grey, the inverse
// of what a purse means. Affordable prices are the accent gold; a price out of reach is muted.
test.describe('shop prices', () => {
  test.use({ viewport: { width: 667, height: 390 } });
  test('an affordable price reads gold, one out of reach reads grey', async ({ page }) => {
    const errors = collectErrors(page);
    await page.goto('/?devScene=nodemap&mobilePreview=1');
    await waitForGame(page);
    await waitForScene(page, 'NodeMap');
    const skip = page.getByRole('button', { name: 'Skip conversation', exact: true });
    if (await skip.isVisible()) await skip.tap();
    await page.evaluate(() => {
      const s = window.__emblemRogueGame.scene.getScene('NodeMap');
      s.dialogueOverlay?.hide?.();
      s._storyDialogueActive = false;
      s.registry.set('activeSlot', 1);
      s.runManager.gold = 1265;
      const n = s.runManager.getAvailableNodes()[0];
      n.type = 'shop';
      s.runManager.currentNodeId = n.id;
      const weapon = (name) => structuredClone(s.gameData.weapons.find((w) => w.name === name));
      s.showShopOverlay(n, [
        { type: 'weapon', item: weapon('Steel Sword'), price: 1150 },
        { type: 'weapon', item: weapon('Steel Lance'), price: 2300 },
      ]);
    });
    const shop = page.locator('.shop-menu');
    await expect(shop).toBeVisible();
    const colors = await shop.evaluate((menu) => {
      const probe = (name) => {
        const el = document.createElement('span');
        el.style.color = `var(${name})`;
        menu.append(el);
        const c = getComputedStyle(el).color;
        el.remove();
        return c;
      };
      const priceOf = (text) =>
        getComputedStyle(
          [...menu.querySelectorAll('.shop-row')]
            .find((r) => r.textContent.includes(text))
            .querySelector('.shop-price'),
        ).color;
      return {
        accent: probe('--re-accent'),
        muted: probe('--re-muted'),
        affordable: priceOf('Steel Sword'),
        short: priceOf('Steel Lance'),
      };
    });
    expect(colors.accent).not.toBe(colors.muted);
    expect(colors.affordable).toBe(colors.accent);
    expect(colors.short).toBe(colors.muted);
    expect(errors).toEqual([]);
  });
});
