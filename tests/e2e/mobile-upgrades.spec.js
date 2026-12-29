import { test, expect, devices } from '@playwright/test';
import { waitForScene } from './helpers.js';
test.use({ ...devices['iPhone 13'], viewport: { width: 667, height: 375 } });
async function boot(page) {
  await page.goto('/?devScene=homebase&mobilePreview=1');
  await waitForScene(page, 'HomeBase');
  await page.getByRole('button', { name: 'Upgrades', exact: true }).tap();
  await expect(page.getByRole('dialog', { name: 'Army upgrades' })).toBeVisible();
}
test('real purchase, refund fee, selection, scroll and saved reload', async ({ page }) => {
  await boot(page);
  await page.evaluate(() => {
    const s = window.__emblemRogueGame.scene.getScene('HomeBase');
    s.meta.totalSupply = 1000;
    s.meta._save();
    s.mobileUpgrades.render();
  });
  // Price from the data, so a rebalance doesn't break the flow under test.
  const cost = await page.evaluate(() =>
    window.__emblemRogueGame.scene.getScene('HomeBase').meta.getNextCost('recruit_hp_growth'),
  );
  const row = page.locator('[data-upgrade="recruit_hp_growth"]');
  await row.tap();
  await expect(page.locator('.mu-effects')).toContainText('Next: +3%');
  await page.getByRole('button', { name: `Buy · ${cost} Supply`, exact: true }).tap();
  await expect(row).toHaveAttribute('aria-pressed', 'true');
  await expect(row).toContainText('Tier 1 / 5');
  await expect(page.locator('.mu-currency.active')).toContainText(String(1000 - cost));
  await page.reload();
  await waitForScene(page, 'HomeBase');
  await page.getByRole('button', { name: 'Upgrades', exact: true }).tap();
  await expect(row).toContainText('Tier 1 / 5');
  await page.getByRole('button', { name: 'Refund one tier', exact: true }).tap();
  await expect(page.locator('.mu-refund-info')).toContainText('less 20 fee');
  await page.getByRole('button', { name: 'Keep upgrade' }).tap();
  await expect(row).toContainText('Tier 1 / 5');
  await page.getByRole('button', { name: 'Refund one tier' }).tap();
  await page.getByRole('button', { name: 'Confirm refund' }).tap();
  // Nothing is owned again, so the row recommends itself where its tier would read.
  await expect(row).toContainText('Good first buy');
  // Refund returns the tier's cost less the flat 20 fee.
  await expect(page.locator('.mu-currency.active')).toContainText('980');
  await page.evaluate(() => {
    const s = window.__emblemRogueGame.scene.getScene('HomeBase');
    // Unlock recruit_lck_flat, near the foot of the list, so its buy button is live.
    for (let i = 0; i < 3; i++) s.meta.purchaseUpgrade('recruit_lck_growth');
    s.mobileUpgrades.render();
  });
  // By id, not as the last row: the rows below it (Marked Blood) need a milestone.
  const last = page.locator('[data-upgrade="recruit_lck_flat"]');
  await last.click();
  const offset = await page.locator('.mu-list').evaluate((e) => e.scrollTop);
  await page.locator('.mu-buy').tap();
  expect(await page.locator('.mu-list').evaluate((e) => e.scrollTop)).toBeCloseTo(offset, 0);
  await page.getByRole('button', { name: 'Economy', exact: true }).tap();
  await page.getByRole('button', { name: 'Recruits', exact: true }).tap();
  expect(await page.locator('.mu-list').evaluate((e) => e.scrollTop)).toBeCloseTo(offset, 0);
  await page.getByRole('button', { name: 'Home base', exact: true }).tap();
  await expect(page.getByRole('dialog', { name: 'Army upgrades' })).toHaveCount(0);
  expect(
    await page.evaluate(() => window.__emblemRogueGame.scene.getScene('HomeBase').input.enabled),
  ).toBe(false);
  await page.getByRole('button', { name: 'Upgrades', exact: true }).tap();
  await expect(page.getByRole('dialog', { name: 'Army upgrades' })).toBeVisible();
  await page.evaluate(() =>
    window.__emblemRogueGame.scene.getScene('HomeBase').scene.start('Title'),
  );
  await expect(page.locator('.mu-screen,.mu-launch')).toHaveCount(0);
});
for (const width of [640, 844])
  test(`categories, locks and readable layout at ${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height: width === 640 ? 480 : 390 });
    await boot(page);
    for (const label of ['Recruits', 'Lords', 'Economy', 'Battalion', 'Equipment', 'Skills']) {
      await page.getByRole('button', { name: label, exact: true }).tap();
      await expect(page.locator('.mu-row').first()).toBeVisible();
      const sizes = await page.locator('.mu-screen').evaluate((e) => ({
        w: e.clientWidth,
        sw: e.scrollWidth,
        h: e.clientHeight,
        sh: e.scrollHeight,
      }));
      expect(sizes.sw).toBeLessThanOrEqual(sizes.w);
      expect(sizes.sh).toBeLessThanOrEqual(sizes.h);
    }
    await page.getByRole('button', { name: 'Recruits', exact: true }).tap();
    const locked = page.locator('.mu-row').filter({ hasText: 'Locked' }).first();
    if (await locked.count()) {
      await locked.click();
      await expect(page.locator('.mu-requirements')).toContainText('Requires:');
      await expect(page.locator('.mu-buy')).toBeDisabled();
    }
    await page.screenshot({ path: `test-results/mobile-upgrades-${width}.png` });
  });

test('each price and its note end on the same right edge', async ({ page }) => {
  await boot(page);
  // A new save's Economy tab holds every kind of row: a note wider than its price ("Good first
  // buy", "Tap for requirements") and one narrower ("Tier 0 / 2").
  await page.getByRole('button', { name: 'Economy', exact: true }).tap();
  const rows = await page.locator('.mu-row:not(.is-blocked)').evaluateAll((els) =>
    els.map((el) => {
      const right = (node) => {
        const words = document.createRange();
        words.selectNodeContents(node);
        return words.getBoundingClientRect().right;
      };
      const note = el.querySelector('small');
      return {
        note: note.textContent,
        gap: right(note) - right(el.querySelector('.mu-row-state')),
      };
    }),
  );
  const notes = rows.map((r) => r.note);
  for (const note of ['Good first buy', 'Tap for requirements', 'Tier 0 / 2'])
    expect(notes).toContain(note);
  for (const { note, gap } of rows) expect(Math.abs(gap), note).toBeLessThan(1);
});

test('unaffordable, maxed and milestone-locked upgrades explain their state', async ({ page }) => {
  await boot(page);
  await page.evaluate(() => {
    const s = window.__emblemRogueGame.scene.getScene('HomeBase');
    s.meta.totalSupply = 0;
    s.mobileUpgrades.render();
  });
  await expect(page.locator('.mu-buy')).toBeDisabled();
  await expect(page.locator('.mu-requirements')).toContainText('Not enough Supply');
  await page.evaluate(() => {
    const s = window.__emblemRogueGame.scene.getScene('HomeBase');
    s.meta.purchasedUpgrades.recruit_hp_growth = 5;
    s.mobileUpgrades.render();
  });
  await expect(page.locator('.mu-buy')).toHaveText('Fully upgraded');
  await expect(page.locator('[data-upgrade="recruit_hp_growth"]')).toContainText('MAX');
  const id = await page.evaluate(() => {
    const s = window.__emblemRogueGame.scene.getScene('HomeBase');
    s.meta.milestones.clear();
    const u = s.meta.upgradesData.find((u) => u.requires?.milestones?.length);
    s.mobileUpgrades.selectCategory(u.category);
    return u.id;
  });
  await page.locator(`[data-upgrade="${id}"]`).click();
  await expect(page.locator('.mu-detail h2')).toHaveText('Unknown upgrade');
  await expect(page.locator('.mu-requirements')).toContainText('Requires:');
  await expect(page.locator('.mu-buy')).toBeDisabled();
  const buy = await page.locator('.mu-buy').boundingBox();
  expect(buy.y + buy.height).toBeLessThanOrEqual(375);
});
test('Branching Threads repeats past its listed tiers: Tier 6, 400 a tier, refund 400', async ({
  page,
}, info) => {
  await boot(page);
  await page.evaluate(() => {
    const s = window.__emblemRogueGame.scene.getScene('HomeBase');
    s.meta.totalSupply = 2000;
    s.meta.purchasedUpgrades.branching_threads = 4;
    s.meta._save();
    s.mobileUpgrades.render();
  });
  await page.getByRole('button', { name: 'Economy', exact: true }).tap();
  const row = page.locator('[data-upgrade="branching_threads"]');
  await row.tap();
  // Tier 4 of the list is not the last tier: no MAX, no "/ 4", the next tier on sale.
  await expect(row).toContainText('Tier 4');
  await expect(row).not.toContainText('/ 4');
  await expect(row).toContainText('400 Supply');
  await expect(page.locator('.mu-effects')).toContainText(
    'Next: 5 rerolls per run: battle rewards or level-ups',
  );
  await page.getByRole('button', { name: 'Buy · 400 Supply', exact: true }).tap();
  await page.getByRole('button', { name: 'Buy · 400 Supply', exact: true }).tap();
  await expect(row).toContainText('Tier 6');
  await expect(row.locator('.mu-pips-more')).toHaveText('+2');
  await expect(page.locator('.mu-currency.active')).toContainText('1200');
  await expect(page.locator('.mu-effects')).toContainText('Current: 6 rerolls per run');
  await page.screenshot({ path: info.outputPath('branching-threads-tier6.png') });
  await page.getByRole('button', { name: 'Refund one tier', exact: true }).tap();
  await expect(page.locator('.mu-refund-info')).toContainText('Return 400 Supply, less 20 fee');
  await page.getByRole('button', { name: 'Confirm refund' }).tap();
  await expect(row).toContainText('Tier 5');
  await expect(page.locator('.mu-currency.active')).toContainText('1580');
  const saved = await page.evaluate(() =>
    window.__emblemRogueGame.scene.getScene('HomeBase').meta.getActiveEffects(),
  );
  expect(saved.rewardRerolls).toBe(5);
});
