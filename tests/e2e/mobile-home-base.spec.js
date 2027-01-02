import { test, expect, devices } from '@playwright/test';
import { waitForScene } from './helpers.js';
import { phoneSizes } from './sizes.js';
test.use({ ...devices['iPhone 13'], viewport: { width: 844, height: 390 } });
async function boot(page) {
  await page.goto('/?devScene=homebase&mobilePreview=1');
  await waitForScene(page, 'HomeBase');
  await expect(page.getByRole('dialog', { name: 'Home base', exact: true })).toBeVisible();
}
test('lord unlocks, distinct pair, skill limits and persisted loadout', async ({ page }) => {
  await boot(page);
  // A new save has met Edric and Sera only; the others are dark shapes until they join. The
  // pair stands at the fire, ready to read, and nothing on the page is greyed out.
  const camp = page.getByRole('group', { name: 'Lords in camp', exact: true });
  const inCamp = camp.locator('.mh-stand-name');
  const card = page.locator('.mh-screen .mu-detail');
  const lord = (name) => page.locator(`[data-focus="lord-${name}"]`);
  await expect(inCamp).toHaveText(['Edric', 'Sera']);
  await expect(camp.locator('.mh-unmet')).toHaveCount(5);
  await expect(page.locator('.mh-screen button:disabled')).toHaveCount(0);
  await expect(card.locator('h2')).toHaveText('Edric');
  await lord('Sera').tap();
  await expect(card.locator('h2')).toHaveText('Sera');
  await expect(card).toContainText('Partner');
  // Banner of Command alone does not reveal anyone.
  await page.evaluate(() => {
    const s = window.__emblemRogueGame.scene.getScene('HomeBase');
    for (const u of s.meta.upgradesData)
      if (u.effects.some((e) => e.commanderChoiceTier || e.unlockSkill))
        s.meta.purchasedUpgrades[u.id] = 1;
    s.meta._save();
    s.mobileHome.render();
  });
  await expect(inCamp).toHaveText(['Edric', 'Sera']);
  const unmetPortraits = await page
    .locator('.mh-screen img')
    .evaluateAll(
      (imgs) =>
        imgs.filter((img) => /kira|voss|rowan|astrid|cael/i.test(`${img.src} ${img.alt}`)).length,
    );
  expect(unmetPortraits).toBe(0);
  await page.evaluate(() => {
    const s = window.__emblemRogueGame.scene.getScene('HomeBase');
    s.meta.recordLordsMet(['Kira', 'Voss']);
    s.mobileHome.render();
  });
  await expect(inCamp).toHaveText(['Edric', 'Sera', 'Kira', 'Voss']);
  // A lord takes a place from their own card, and moves to the fire.
  await lord('Kira').tap();
  await card.getByRole('button', { name: 'Lead the run', exact: true }).tap();
  await expect(lord('Kira')).toHaveAttribute('data-role', 'commander');
  await expect(card).toContainText('Commander');
  await expect(card.getByRole('button', { name: 'Lead the run', exact: true })).toHaveCount(0);
  await lord('Voss').tap();
  await card.getByRole('button', { name: 'Join as partner', exact: true }).tap();
  await expect(lord('Voss')).toHaveAttribute('data-role', 'partner');
  await page.locator('[data-focus="skills"]').tap();
  const carries = (role) => page.locator(`[data-focus="${role}"]`);
  await expect(carries('commander')).toHaveAttribute(
    'aria-label',
    'Kira, commander, 0 of 1 starting skill',
  );
  await page.locator('.mh-skill').first().tap();
  await expect(page.locator('.mh-skill').first()).toHaveAttribute('aria-pressed', 'true');
  await expect(carries('commander')).toHaveAttribute(
    'aria-label',
    'Kira, commander, 1 of 1 starting skill',
  );
  await expect(page.locator('.mh-skill').nth(1)).toBeDisabled();
  await page.reload();
  await waitForScene(page, 'HomeBase');
  await expect(lord('Kira')).toHaveAttribute('data-role', 'commander');
  await expect(lord('Voss')).toHaveAttribute('data-role', 'partner');
  await expect(inCamp).toHaveText(['Kira', 'Voss', 'Edric', 'Sera']);
  await page.locator('[data-focus="skills"]').tap();
  // Tapping what a lord carries takes it back.
  await expect(page.locator('.mh-skill').first()).toHaveAttribute('aria-pressed', 'true');
  await page.locator('.mh-skill').first().tap();
  await expect(page.locator('.mh-skill').first()).toHaveAttribute('aria-pressed', 'false');
  await expect(page.locator('.mh-skill').nth(1)).toBeEnabled();
  await expect(carries('commander')).toHaveAttribute(
    'aria-label',
    'Kira, commander, 0 of 1 starting skill',
  );
  await page.getByRole('button', { name: 'Upgrades', exact: true }).tap();
  await page.getByRole('button', { name: 'Home base', exact: true }).tap();
  await page.getByRole('button', { name: 'Begin Run', exact: true }).tap();
  await waitForScene(page, 'DifficultySelect');
  await expect(page.locator('.mu-screen,.mu-launch')).toHaveCount(0);
});
for (const width of phoneSizes([640, 667, 844], {
  shapeOf: (width) => (width === 640 ? 'desktop' : 'sideways'),
}))
  test(`home loadout fits ${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height: width === 640 ? 480 : 375 });
    await boot(page);
    for (const tab of ['lords', 'skills']) {
      await page.locator(`[data-focus="${tab}"]`).tap();
      expect(
        await page
          .locator('.mh-screen')
          .evaluate((el) => el.scrollWidth <= el.clientWidth && el.scrollHeight <= el.clientHeight),
      ).toBe(true);
      const begin = await page
        .getByRole('button', { name: 'Begin Run', exact: true })
        .boundingBox();
      expect(begin.height).toBeGreaterThanOrEqual(44);
      expect(begin.y + begin.height).toBeLessThanOrEqual(width === 640 ? 480 : 375);
    }
    await page.locator('[data-focus="lords"]').tap();
    await page.screenshot({ path: `test-results/mobile-home-${width}.png` });
  });
// A won save holds five digits of Valor and Supply. Failures: the two amounts and their names
// pushed the Upgrades row's arrow off an upright phone, and the page scrolled sideways; on the
// smallest phone held sideways the amounts lost their last digits.
for (const [width, height] of phoneSizes([
  [320, 568],
  [568, 320],
  [390, 844],
  [667, 375],
]))
  test(`a full purse stays inside its row at ${width}x${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await boot(page);
    await page.evaluate(() => {
      const home = window.__emblemRogueGame.scene.getScene('HomeBase');
      home.meta.totalValor = 88888;
      home.meta.totalSupply = 88888;
      home.mobileHome.render();
    });
    // How far a purse's amount runs past the box that holds it (0 or less: whole).
    const cut = (screen) =>
      screen.locator('.mu-purse').evaluateAll((purses) =>
        purses.map((purse) => {
          const box = purse.getBoundingClientRect();
          return purse.querySelector('.mu-purse-sum').getBoundingClientRect().right - box.right;
        }),
      );
    const home = page.locator('.mh-screen');
    const door = home.locator('.mh-door');
    expect(await home.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);
    expect(await door.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);
    for (const past of await cut(home)) expect(past).toBeLessThanOrEqual(0.5);

    await door.tap();
    const upgrades = page.locator('.mu-upgrades');
    await expect(upgrades.locator('.mu-purse')).toHaveCount(2);
    for (const past of await cut(upgrades)) expect(past).toBeLessThanOrEqual(0.5);
  });

test('arrow keys walk Home Base, and the upgrade list behind it', async ({ page }) => {
  await boot(page);
  const focus = () => page.evaluate(() => document.activeElement?.dataset.focus);
  const walk = async (screen) => {
    const start = await focus();
    await page.keyboard.press('ArrowDown');
    const next = await focus();
    expect(next, screen).not.toBe(start);
    await page.keyboard.press('ArrowRight');
    expect(await focus(), screen).not.toBe(next);
    await page.keyboard.press('ArrowLeft');
    expect(await focus(), screen).toBe(next);
    await page.keyboard.press('ArrowUp');
    expect(await focus(), screen).toBe(start);
  };
  await page.locator('[data-focus="lord-Edric"]').focus();
  await walk('Home Base');
  await page.getByRole('button', { name: 'Upgrades', exact: true }).tap();
  await page.locator('.mu-row').first().focus();
  await walk('Upgrades');
});
