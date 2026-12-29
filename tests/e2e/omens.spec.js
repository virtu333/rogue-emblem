// Omens on the difficulty screen (docs/specs/omens.md): closed until a Black Sun win, chosen in
// the picker by taps, carried into the run, and laid out inside the phone and the 640x480 screen.
import { test, expect, devices } from '@playwright/test';
import { waitForScene } from './helpers.js';
import { emulateSafeArea, expectWholeInViewport, NOTCH_LANDSCAPE } from './portraitHelpers.js';
import { phoneSizes } from './sizes.js';

async function openDifficulty(page, { won = true } = {}) {
  await page.goto('/?devScene=homebase&mobilePreview=1');
  await waitForScene(page, 'HomeBase');
  await page.evaluate((winBlackSun) => {
    const { meta } = window.__emblemRogueGame.scene.getScene('HomeBase');
    const marks = ['beatGame', 'beatDusk', 'beatHard'];
    if (winBlackSun) marks.push('beatLunatic', 'heat:hard:5');
    for (const m of marks) meta.milestones.add(m);
  }, won);
  await page.getByRole('button', { name: 'Begin Run', exact: true }).click();
  await waitForScene(page, 'DifficultySelect');
}

/** The rank text the data gives an Omen at a rank (1-based), and its heat. */
const omenRank = (page, id, rank) =>
  page.evaluate(
    ([omenId, r]) => {
      const { gameData } = window.__emblemRogueGame.scene.getScene('DifficultySelect');
      const omen = gameData.difficulty.omens.list.find((o) => o.id === omenId);
      return omen.ranks[r - 1];
    },
    [id, rank],
  );

/** A landscape phone's page (a context of its own: a device preset in test.use forces a worker). */
async function phonePage(browser) {
  const context = await browser.newContext({
    ...devices['iPhone 13'],
    viewport: { width: 844, height: 390 },
  });
  return { context, page: await context.newPage() };
}

test.describe('phone', () => {
  test('Knots stay closed until a Black Sun win', async ({ browser }) => {
    const { context, page } = await phonePage(browser);
    await openDifficulty(page, { won: false });
    await page.locator('[data-mode="hard"]').tap();
    await expect(page.locator('[data-focus="omens"]')).toHaveCount(0);
    await context.close();
  });

  test('the picker raises ranks, sums Heat, and the run starts with them', async ({ browser }) => {
    const { context, page } = await phonePage(browser);
    await openDifficulty(page);
    await page.locator('[data-mode="dusk"]').tap();
    await expect(page.locator('[data-focus="omens"]')).toHaveCount(0);
    await page.locator('[data-mode="hard"]').tap();
    const opener = page.locator('[data-focus="omens"]');
    await expect(opener).toHaveText('Knots: Heat 0');
    await opener.tap();

    const picker = page.getByRole('dialog', { name: 'Knots' });
    await expect(picker).toBeVisible();
    await expect(picker.locator('.om-summary')).toContainText('Best: 5');
    const hardened = picker.locator('[data-focus="omen-hardened"]');
    await hardened.tap();
    await hardened.tap();
    const rank2 = await omenRank(page, 'hardened', 2);
    await expect(hardened).toHaveAttribute('data-rank', '2');
    await expect(hardened).toContainText(rank2.text);
    const grave = picker.locator('[data-focus="omen-grave_road"]');
    await grave.tap();
    const graveRank = await omenRank(page, 'grave_road', 1);
    const heat = rank2.heat + graveRank.heat;
    await expect(picker.locator('.om-summary')).toContainText(`Heat ${heat}`);

    await picker.locator('[data-focus="omens-done"]').tap();
    await expect(picker).toHaveCount(0);
    await expect(opener).toHaveText(`Knots: Heat ${heat}`);

    await page.getByRole('button', { name: 'Confirm', exact: true }).tap();
    await waitForScene(page, 'BlessingSelect');
    const omens = await page.evaluate(
      () => window.__emblemRogueGame.scene.getScene('BlessingSelect').runManager.omens,
    );
    expect(omens.ranks).toEqual({ hardened: 2, grave_road: 1 });
    expect(omens.heat).toBe(heat);
    await context.close();
  });
});

test.describe('phone', () => {
  test('a rank changed low in the list keeps the list where it was', async ({ browser }) => {
    // Failure (the #444 review): each tap rebuilt the list and threw it back to the top.
    const { context, page } = await phonePage(browser);
    await openDifficulty(page);
    await page.locator('[data-mode="lunatic"]').tap();
    await page.locator('[data-focus="omens"]').tap();
    const picker = page.getByRole('dialog', { name: 'Knots' });
    const list = picker.locator('.om-list');
    const last = picker.locator('.om-row').last();
    await last.scrollIntoViewIfNeeded();
    const before = await list.evaluate((el) => el.scrollTop);
    expect(before).toBeGreaterThan(0);
    await last.tap();
    await expect(last).toHaveAttribute('data-rank', '1');
    expect(await list.evaluate((el) => el.scrollTop)).toBe(before);
    await context.close();
  });

  test('Spent Thread offers only the ranks a start can pay', async ({ browser }) => {
    // Failure: a rank that takes no more Vision adds Heat.
    const { context, page } = await phonePage(browser);
    await openDifficulty(page);
    await page.locator('[data-mode="lunatic"]').tap();
    await page.locator('[data-focus="omens"]').tap();
    const picker = page.getByRole('dialog', { name: 'Knots' });
    const spent = picker.locator('[data-focus="omen-spent_thread"]');
    // The dev save starts with 1 Vision charge: rank 1 is the top, a second tap turns it off.
    await spent.scrollIntoViewIfNeeded();
    await spent.tap();
    await expect(spent).toHaveAttribute('data-rank', '1');
    await expect(spent).toContainText('Rank 1/1');
    const rank1 = await omenRank(page, 'spent_thread', 1);
    await expect(picker.locator('.om-summary')).toContainText(`Heat ${rank1.heat}`);
    await spent.tap();
    await expect(spent).toHaveAttribute('data-rank', '0');
    await context.close();
  });
});

// With New Game+ bought and the Knots open the footer holds up to six controls (the terms'
// scroll pair, Army upgrades, New Game+, Knots, Confirm). Failure: on a phone held sideways the row
// ran past the screen's edge, Confirm cut on an iPhone 13 (its notch's safe areas) and gone
// altogether at 568x320, where the player could not start the run.
for (const [width, height, insets] of phoneSizes([
  [844, 390, NOTCH_LANDSCAPE],
  [667, 375, null],
  [568, 320, null],
]))
  test(`every difficulty control stays on a ${width}x${height} phone held sideways, NG+ and Knots open`, async ({
    browser,
  }) => {
    const context = await browser.newContext({
      ...devices['iPhone 13'],
      viewport: { width, height },
      screen: { width: height, height: width },
    });
    const page = await context.newPage();
    if (insets) await emulateSafeArea(page, insets);
    await page.goto('/?devScene=homebase');
    await waitForScene(page, 'HomeBase');
    await page.evaluate(() => {
      const { meta } = window.__emblemRogueGame.scene.getScene('HomeBase');
      for (const m of ['beatGame', 'beatDusk', 'beatHard', 'beatLunatic']) meta.milestones.add(m);
      meta.purchasedUpgrades.ng_plus = 1;
    });
    await page.getByRole('button', { name: 'Begin Run', exact: true }).tap();
    await waitForScene(page, 'DifficultySelect');
    await page.locator('[data-mode="lunatic"]').tap();
    const footer = page.locator('.ch-footer');
    await expect(footer.locator('[data-focus="ngplus"]')).toBeVisible();
    await expect(footer.locator('[data-focus="omens"]')).toBeVisible();
    // Terms that do not fit scroll, and then the arrows are there for them.
    const scrolls = await page
      .locator('.ch-banner-detail')
      .evaluate((el) => el.scrollHeight - el.clientHeight > 1);
    await expect(footer.getByRole('button', { name: 'Scroll details down' })).toBeVisible({
      visible: scrolls,
    });
    // Failure: the footer's second row took the banners' height and cut the rungs' names off.
    for (const words of await page
      .locator('.ch-banner :is(.ch-banner-name, .ch-banner-reward)')
      .all())
      expect(
        await words.evaluate((el) => {
          const plate = el.closest('.ch-plate').getBoundingClientRect();
          const box = el.getBoundingClientRect();
          return Math.max(plate.top - box.top, box.bottom - plate.bottom);
        }),
      ).toBeLessThanOrEqual(0);
    expect(await footer.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);
    for (const control of await footer.locator('button:visible').all())
      await expectWholeInViewport(control);
    // Confirm still starts the run from there.
    await footer.getByRole('button', { name: 'Confirm', exact: true }).tap();
    await waitForScene(page, 'BlessingSelect');
    await context.close();
  });

for (const [width, height, label] of phoneSizes([
  [640, 480, 'desktop 640x480'],
  [390, 844, 'upright phone'],
]))
  test(`the picker fits the ${label}`, async ({ browser }) => {
    const context = await browser.newContext(
      width < height
        ? { ...devices['iPhone 13'], viewport: { width, height } }
        : { viewport: { width, height } },
    );
    const page = await context.newPage();
    await openDifficulty(page);
    await page.locator('[data-mode="lunatic"]').click();
    await page.locator('[data-focus="omens"]').click();
    const picker = page.getByRole('dialog', { name: 'Knots' });
    await expect(picker).toBeVisible();
    // Nothing spills sideways, and Done can be reached.
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
    for (const row of await picker.locator('.om-row').all()) {
      const fits = await row.evaluate((el) => el.scrollWidth <= el.clientWidth + 1);
      expect(fits).toBe(true);
    }
    const done = picker.locator('[data-focus="omens-done"]');
    await done.scrollIntoViewIfNeeded();
    const box = await done.boundingBox();
    expect(box.y + box.height).toBeLessThanOrEqual(height);
    await done.click();
    await expect(picker).toHaveCount(0);
    await context.close();
  });
