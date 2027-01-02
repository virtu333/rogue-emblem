// Battle rewards on an upright phone: a list of one-line spoils over the chosen one in full
// (ui/rewardChosen.js). Sideways the cards say it all and that panel stays away.
import { test, expect } from '@playwright/test';
import { waitForBattleState, waitForScene } from './helpers.js';

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

/** Win the smoke battle and lay these spoils out; a Mage joins, so a tome has a reader. */
async function openRewards(page, names) {
  await page.goto('/?devScene=battle&preset=battle_smoke&seed=42&battleLab=1&mobilePreview=1');
  await waitForScene(page, 'Battle');
  await waitForBattleState(page, 'PLAYER_IDLE');
  await page.evaluate(() => window.__emblemRogueGame.scene.getScene('Battle').onVictory());
  const dialog = page.getByRole('dialog', { name: 'Battle rewards', exact: true });
  await expect(dialog).toBeVisible();
  await page.evaluate(async (names) => {
    const s = window.__emblemRogueGame.scene.getScene('Battle');
    const { createUnit } = await import('/src/engine/UnitManager.js');
    const find = (name) => structuredClone(s.gameData.weapons.find((w) => w.name === name));
    const mage = createUnit(
      s.gameData.classes.find((c) => c.name === 'Mage'),
      1,
      s.gameData.weapons,
      {},
    );
    const tome = find('Silver Thunder') || find('Thunder') || mage.weapon;
    Object.assign(mage, { name: 'Ysolde', faction: 'player', inventory: [tome], weapon: tome });
    mage.proficiencies = [{ type: 'Tome', rank: 'Mast' }];
    s.runManager.roster.push(mage);
    const r = s._lootController.mobileRewards;
    r.reveal?.skip();
    r.choices.splice(0, r.choices.length, ...names.map((n) => ({ type: 'weapon', item: find(n) })));
    r.selected = 0;
    r.render();
  }, names);
  return dialog;
}

const openFolds = (dialog, selector) =>
  dialog.locator(selector).evaluateAll((all) => all.map((card) => card.open));

test('a legendary with two arts: its rule, who gains, and each art behind its price', async ({
  page,
}, info) => {
  const dialog = await openRewards(page, ['Breachbolt', 'Steel Sword']);
  const chosen = dialog.locator('.rw-chosen');
  await expect(chosen.getByRole('heading', { name: 'Breachbolt' })).toBeVisible();
  await expect(chosen).toContainText('Siege magic');
  await expect(chosen.locator('.rw-compare strong')).toHaveText(['Ysolde']);
  const arts = dialog.locator('.ch-notes .item-art-details');
  await expect(arts.locator('summary')).toHaveText(['Cataclysm Bolt−7 HP', 'Stormcall−8 HP']);
  await expect(dialog.locator('.item-art-heading')).toHaveText('Weapon arts');

  // The second art opens alone, and all of it can be scrolled to above the gold button.
  await arts.nth(1).locator('summary').tap();
  expect(await openFolds(dialog, '.ch-notes .item-art-details')).toEqual([false, true]);
  const card = arts.nth(1).locator('.wa-card');
  await card.evaluate((el) => el.scrollIntoView({ block: 'end' }));
  const [cardBox, claimBox] = await Promise.all([
    card.boundingBox(),
    dialog.locator('[data-focus="claim"]').boundingBox(),
  ]);
  expect(cardBox.y + cardBox.height).toBeLessThanOrEqual(claimBox.y + 0.5);
  await page.screenshot({ path: info.outputPath('legendary-two-arts.png') });
});

test('comparisons open together and stay open for the next spoil; the button names it', async ({
  page,
}) => {
  const dialog = await openRewards(page, ['Steel Sword', 'Silver Sword']);
  const claim = dialog.locator('[data-focus="claim"]');
  await expect(claim).toHaveText('Take Steel Sword');
  const compares = '.rw-compare';
  await expect(dialog.locator(compares)).toHaveCount(2);
  await dialog.locator(`${compares} summary`).first().tap();
  expect(await openFolds(dialog, compares)).toEqual([true, true]);
  await dialog.locator('[data-focus="reward-1"]').tap();
  await expect(claim).toHaveText('Take Silver Sword');
  expect(await openFolds(dialog, compares)).toEqual([true, true]);
  // The ⓘ beside the name reads the whole sheet and hands the list back untouched.
  await dialog.getByRole('button', { name: 'Details: Silver Sword', exact: true }).tap();
  const sheet = page.getByRole('dialog', { name: 'Silver Sword', exact: true });
  await expect(sheet).toBeVisible();
  await sheet.getByRole('button', { name: 'Close', exact: true }).tap();
  await expect(dialog.locator('[data-focus="reward-1"]')).toHaveAttribute('aria-pressed', 'true');
});

test('what the battle paid sits behind the ⓘ by the gold; sideways the cards return', async ({
  page,
}) => {
  const dialog = await openRewards(page, ['Steel Sword', 'Silver Sword']);
  await dialog.getByRole('button', { name: 'About battle earnings' }).tap();
  const help = page.getByRole('dialog', { name: 'Battle earnings, already added', exact: true });
  await expect(help).toContainText(/gold|G\b/i);
  await help.getByRole('button', { name: 'Close', exact: true }).tap();
  await expect(dialog.locator('.rw-chosen')).toBeVisible();
  await page.setViewportSize({ width: 844, height: 390 });
  await expect(dialog.locator('.rw-chosen')).toBeHidden();
  await expect(dialog.locator('.ch-reward .ch-forwhom').first()).toBeVisible();
});

test('sideways, notes never squash the cards: each comparison shows whole', async ({
  page,
}, info) => {
  const dialog = await openRewards(page, ['Breachbolt', 'Steel Sword']);
  for (const viewport of [
    { width: 844, height: 390 },
    { width: 667, height: 375 },
  ]) {
    await page.setViewportSize(viewport);
    await expect(dialog.locator('.ch-notes .item-art-details').first()).toBeVisible();
    const cut = await dialog.locator('.ch-reward').evaluateAll((cards) =>
      cards
        .filter((card) => {
          const box = card.getBoundingClientRect();
          const who = card.querySelector('.ch-forwhom')?.getBoundingClientRect();
          const lines = card.querySelector('.ch-lines');
          return (
            (who && who.bottom > box.bottom) ||
            (lines && lines.scrollHeight > lines.clientHeight + 1)
          );
        })
        .map((card) => card.getAttribute('aria-label')),
    );
    expect(cut).toEqual([]);
    await page.screenshot({ path: info.outputPath(`sideways-notes-${viewport.width}.png`) });
  }
});
