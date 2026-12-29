import { test, expect, devices } from '@playwright/test';
import { waitForScene } from './helpers.js';
test.use({ ...devices['iPhone 13'], viewport: { width: 667, height: 375 } });
/** A row's tiers, as a reader hears its pips: "Tier 1 of 5". */
const tierOf = (row, name) => row.getByRole('img', { name, exact: true });
const purse = (page, currency) =>
  page.locator(`.mu-upgrades .mu-purse[data-currency="${currency}"]`);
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
  await expect(row).toContainText('+3% HP growth');
  await expect(page.locator('.mu-step')).toHaveText('+3%');
  await page.getByRole('button', { name: `Buy for ${cost} Supply`, exact: true }).tap();
  await expect(row).toHaveAttribute('aria-pressed', 'true');
  await expect(tierOf(row, 'Tier 1 of 5')).toBeVisible();
  await expect(row).toContainText('+6% HP growth');
  await expect(page.locator('.mu-step')).toHaveText('+3% to +6%');
  await expect(purse(page, 'supply')).toHaveText(`${1000 - cost} Supply`);
  await page.reload();
  await waitForScene(page, 'HomeBase');
  await page.getByRole('button', { name: 'Upgrades', exact: true }).tap();
  await expect(tierOf(row, 'Tier 1 of 5')).toBeVisible();
  await page.getByRole('button', { name: 'Refund one tier', exact: true }).tap();
  await expect(page.locator('.mu-refund-info')).toHaveText(
    `You get ${cost - 20} Supply back: ${cost} less a 20 fee.`,
  );
  await page.getByRole('button', { name: 'Keep upgrade' }).tap();
  await expect(tierOf(row, 'Tier 1 of 5')).toBeVisible();
  await page.getByRole('button', { name: 'Refund one tier' }).tap();
  await page.getByRole('button', { name: 'Confirm refund' }).tap();
  // Nothing is owned again, so the chosen upgrade says it is a good first buy.
  await expect(tierOf(row, 'Tier 0 of 5')).toBeVisible();
  await expect(page.locator('.mu-copy')).toContainText('A good first buy.');
  // Refund returns the tier's cost less the flat 20 fee.
  await expect(purse(page, 'supply')).toHaveText('980 Supply');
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
    await page.locator('[data-upgrade="recruit_hp_flat"]').click();
    await expect(page.locator('.mu-buy')).toHaveText('Needs Hardy Recruits, tier 3');
    await expect(page.locator('.mu-buy')).toBeDisabled();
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
  await expect(page.locator('.mu-buy')).toHaveText(/^\d+ more Supply needed$/);
  await page.evaluate(() => {
    const s = window.__emblemRogueGame.scene.getScene('HomeBase');
    s.meta.purchasedUpgrades.recruit_hp_growth = 5;
    s.mobileUpgrades.render();
  });
  await expect(page.locator('.mu-buy')).toHaveText('Fully upgraded');
  await expect(page.locator('[data-upgrade="recruit_hp_growth"] .mu-price')).toHaveText('Max');
  const sealed = await page.evaluate(() => {
    const s = window.__emblemRogueGame.scene.getScene('HomeBase');
    s.meta.milestones.clear();
    s.mobileUpgrades.selectCategory('economy');
    return s.meta.upgradesData
      .filter((u) => u.category === 'economy' && u.requires?.milestones?.length)
      .map((u) => u.id);
  });
  // What a milestone still seals is one line, not a row of question marks each.
  for (const id of sealed) await expect(page.locator(`[data-upgrade="${id}"]`)).toHaveCount(0);
  await expect(page.locator('.mu-later')).toHaveText(`${sealed.length} more after you beat Act I`);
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
  await expect(tierOf(row, 'Tier 4')).toBeVisible();
  await expect(row.locator('.mu-price')).toHaveText('400 Supply');
  await expect(row).toContainText('5 rerolls per run');
  await expect(page.locator('.mu-step')).toHaveText('4 rerolls per run to 5 rerolls per run');
  await page.getByRole('button', { name: 'Buy for 400 Supply', exact: true }).tap();
  await page.getByRole('button', { name: 'Buy for 400 Supply', exact: true }).tap();
  await expect(tierOf(row, 'Tier 6')).toBeVisible();
  await expect(row.locator('.mu-pips-more')).toHaveText('+2');
  await expect(purse(page, 'supply')).toHaveText('1200 Supply');
  await expect(page.locator('.mu-step')).toContainText('6 rerolls per run');
  await page.screenshot({ path: info.outputPath('branching-threads-tier6.png') });
  await page.getByRole('button', { name: 'Refund one tier', exact: true }).tap();
  await expect(page.locator('.mu-refund-info')).toHaveText(
    'You get 380 Supply back: 400 less a 20 fee.',
  );
  await page.getByRole('button', { name: 'Confirm refund' }).tap();
  await expect(tierOf(row, 'Tier 5')).toBeVisible();
  await expect(purse(page, 'supply')).toHaveText('1580 Supply');
  const saved = await page.evaluate(() =>
    window.__emblemRogueGame.scene.getScene('HomeBase').meta.getActiveEffects(),
  );
  expect(saved.rewardRerolls).toBe(5);
});

test('a price is gold only when its purse covers it, and the prices keep one right edge', async ({
  page,
}) => {
  await boot(page);
  const read = (supply) =>
    page.evaluate((supply) => {
      const s = window.__emblemRogueGame.scene.getScene('HomeBase');
      s.meta.totalSupply = supply;
      s.mobileUpgrades.render();
      return [...document.querySelectorAll('.mu-row')].map((row) => {
        const price = row.querySelector('.mu-price');
        return {
          cost: s.meta.getNextCost(row.dataset.upgrade),
          open: s.meta.getPrerequisiteInfo(row.dataset.upgrade).met,
          color: getComputedStyle(price).color,
          right: Math.round(price.getBoundingClientRect().right),
        };
      });
    }, supply);
  const rows = await read(36);
  const affordable = rows.filter((r) => r.open && r.cost <= 36);
  const dear = rows.filter((r) => !r.open || r.cost > 36);
  expect(affordable.length).toBeGreaterThan(0);
  expect(dear.length).toBeGreaterThan(0);
  const gold = new Set(affordable.map((r) => r.color));
  expect(gold.size).toBe(1);
  for (const r of dear) expect(gold.has(r.color), `${r.cost}`).toBe(false);
  // Dave's "75 supply looks misaligned": every price ends on one line, whatever its width.
  expect(new Set(rows.map((r) => r.right)).size).toBe(1);
});

test('the leaving button comes first and looks like no other', async ({ page }) => {
  await boot(page);
  const home = page.getByRole('button', { name: 'Home base', exact: true });
  const look = (locator) =>
    locator.evaluate((el) => {
      const style = getComputedStyle(el);
      return `${style.backgroundColor} ${style.backgroundImage}`;
    });
  expect(
    await page
      .locator('.mu-upgrades button')
      .first()
      .evaluate((el) => el.textContent),
  ).toBe('Home base');
  expect(await look(home)).not.toBe(await look(page.locator('.mu-tabs button').first()));
  expect(await look(home)).not.toBe(await look(page.locator('.mu-buy')));
});
