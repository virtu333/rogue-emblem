import { test, expect, devices } from '@playwright/test';
import { waitForBattleState, waitForScene, openRosterUnit } from './helpers.js';

test.use({ ...devices['iPhone 13'], viewport: { width: 667, height: 375 } });

test('mastery help preserves roster focus, scroll and data through keyboard/controller close', async ({
  page,
}) => {
  await page.goto('/?devScene=nodemap&preset=battle_smoke&seed=42');
  await waitForScene(page, 'NodeMap');
  await page.waitForFunction(
    () => window.__emblemRogueGame.scene.getScene('NodeMap').dialogueOverlay?.visible,
  );
  await page.getByRole('button', { name: 'Skip conversation', exact: true }).click();
  await page.evaluate(() => {
    const s = window.__emblemRogueGame.scene.getScene('NodeMap');
    const u = s.runManager.roster[0];
    u.inventory[0].weaponArtIds = ['sword_wrath_strike'];
    u.accessory = { name: 'Blood Gem', combatEffects: { bloodGem: true } };
    s._openRoster();
  });
  const roster = page.locator('.mr-sheet');
  await openRosterUnit(roster);
  await expect(roster).toContainText('0 / 8 battles');
  await expect(roster).toContainText('once mastered');
  await expect(roster.locator('.mr-prof[data-weapon="Sword"]')).toHaveText('Sword Proficient');
  const before = await page.evaluate(() =>
    JSON.stringify(window.__emblemRogueGame.scene.getScene('NodeMap').runManager.roster),
  );
  const trigger = roster.getByRole('button', { name: 'About class mastery', exact: true });
  await trigger.scrollIntoViewIfNeeded();
  await trigger.focus();
  await trigger.click();
  const help = page.getByRole('dialog', { name: 'Class mastery', exact: true });
  await expect(help).toContainText('benched and fallen units do not');
  expect(await roster.evaluate((e) => e.inert)).toBe(true);
  expect(await help.evaluate((e) => e.scrollWidth <= e.clientWidth)).toBe(true);
  await page.setViewportSize({ width: 568, height: 320 });
  await help.getByRole('button', { name: 'Read below' }).click();
  expect(await help.locator('.re-menu-body').evaluate((e) => e.scrollTop)).toBeGreaterThan(0);
  await page.setViewportSize({ width: 667, height: 375 });
  // Read after the resizes: the browser's own scroll anchoring moves the page a little as it
  // reflows, and it is closing the help that must not.
  const scroll = await roster.locator('.mr-content').evaluate((e) => e.scrollTop);
  expect(scroll).toBeGreaterThan(0);
  await page.keyboard.press('Escape');
  await expect(help).toHaveCount(0);
  await expect(trigger).toBeFocused();
  expect(await roster.locator('.mr-content').evaluate((e) => e.scrollTop)).toBe(scroll);
  await trigger.click();
  await page.evaluate(async () => {
    const { dispatchInputAction } = await import('/src/utils/inputFocus.js');
    dispatchInputAction('input:cancel');
  });
  await expect(help).toHaveCount(0);
  await expect(trigger).toBeFocused();
  await roster.getByRole('button', { name: 'Skills', exact: true }).click();
  const art = roster.locator('.wa-card').filter({ hasText: 'usually 3 HP' }).first();
  await expect(art).toContainText('Costs 1 HP');
  await expect(art.locator('.wa-bonuses')).toHaveText('+5Attack+10Hit');
  expect(
    await page.evaluate(() =>
      JSON.stringify(window.__emblemRogueGame.scene.getScene('NodeMap').runManager.roster),
    ),
  ).toBe(before);
  await page.screenshot({ path: '/tmp/contextual-help-skills.png' });
  await roster.getByRole('button', { name: 'About weapon arts' }).click();
  await page.evaluate(() =>
    window.__emblemRogueGame.scene.getScene('NodeMap').rosterOverlay.hide(),
  );
  await expect(page.getByRole('dialog', { name: 'Weapon arts', exact: true })).toHaveCount(0);
});

test('a class mastered is told once the reward is taken, with what it gives and its ⓘ', async ({
  page,
}) => {
  await page.goto('/?devScene=battle&preset=battle_smoke&seed=42&mobilePreview=1&battleLab=1');
  await waitForScene(page, 'Battle');
  await waitForBattleState(page, 'PLAYER_IDLE');
  await page.evaluate(() => {
    const s = window.__emblemRogueGame.scene.getScene('Battle');
    s.playerUnits[0].classBattles = { [s.playerUnits[0].className]: 7 };
    s.onVictory();
  });
  const rewards = page.getByRole('dialog', { name: 'Battle rewards', exact: true });
  await expect(rewards).toBeVisible();
  await expect(rewards).not.toContainText('Mastered Lord');
  await rewards.locator('.reward-card').last().click();
  await rewards.locator('[data-focus="claim"]').click();
  const row = rewards.locator('.reward-notice li', { hasText: 'Mastered Lord' });
  await expect(row.locator('strong')).toHaveText('Edric');
  await expect(row).toContainText('Front Rank');
  await rewards.getByRole('button', { name: 'About class mastery', exact: true }).click();
  await expect(page.getByRole('dialog', { name: 'Class mastery', exact: true })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(
    rewards.getByRole('button', { name: 'About class mastery', exact: true }),
  ).toBeFocused();
});

test('help leads with the answer, shows numbers as tiles and sizes to its text', async ({
  page,
}) => {
  await page.goto('/?devScene=nodemap&preset=battle_smoke&seed=42');
  await waitForScene(page, 'NodeMap');
  await page.waitForFunction(
    () => window.__emblemRogueGame.scene.getScene('NodeMap').dialogueOverlay?.visible,
  );
  await page.getByRole('button', { name: 'Skip conversation', exact: true }).click();
  await page.evaluate(() => window.__emblemRogueGame.scene.getScene('NodeMap')._openRoster());
  const roster = page.locator('.mr-sheet');
  await openRosterUnit(roster);
  const trigger = roster.getByRole('button', { name: 'About combat numbers', exact: true });
  await trigger.scrollIntoViewIfNeeded();
  // The card's number tiles are the help's tiles.
  const card = trigger.locator('xpath=ancestor::*[contains(@class,"mr-card")][1]');
  await expect(card.locator('.mr-tile dt')).toHaveText([
    'Attack',
    'Hit',
    'Crit',
    'Avoid',
    'Atk speed',
  ]);
  const atk = await card.locator('.mr-tile[data-tile="atk"] dd').innerText();
  const hit = await card.locator('.mr-tile[data-tile="hit"] dd').innerText();
  expect(atk).toMatch(/^\d+$/);
  expect(hit).toMatch(/^\d+$/);
  await trigger.click();
  const help = page.getByRole('dialog', { name: 'In battle', exact: true });
  await expect(help.locator('.ch-lead')).toContainText(/^Edric with the /);
  await expect(help.locator('.ch-stat')).toHaveCount(6);
  const tile = (label) =>
    help.locator('.ch-stat', { has: page.locator('.ch-stat-label', { hasText: label }) });
  await expect(tile(/^Attack$/).locator('.ch-stat-value')).toHaveText(atk);
  await expect(tile(/^Hit$/).locator('.ch-stat-value')).toHaveText(hit);
  await expect(help.locator('.ch-points li')).toHaveCount(5);
  // Nothing spills sideways, and the dialog fits the screen.
  const fit = await help.evaluate((e) => {
    const r = e.getBoundingClientRect();
    const overflowing = [...e.querySelectorAll('.ch-stat, li, p')].filter(
      (n) => n.scrollWidth > n.clientWidth + 1,
    ).length;
    return { top: r.top, bottom: r.bottom, vh: innerHeight, overflowing };
  });
  expect(fit.overflowing).toBe(0);
  expect(fit.top).toBeGreaterThanOrEqual(0);
  expect(fit.bottom).toBeLessThanOrEqual(fit.vh);
  await page.keyboard.press('Escape');
  await expect(help).toHaveCount(0);
  await expect(trigger).toBeFocused();

  // A short answer gets a short dialog with no scroll buttons.
  await page.goto('/?devScene=battle&preset=battle_smoke&seed=42&mobilePreview=1');
  await waitForScene(page, 'Battle');
  await page.waitForFunction(() => window.__sceneState?.battle?.state === 'PLAYER_IDLE');
  await page.getByRole('button', { name: /^Objective details:/ }).click();
  const objective = page.getByRole('dialog', { name: 'Battle objective', exact: true });
  await expect(objective.locator('.ch-lead')).toContainText('Rout');
  await expect(objective).toContainText('Defeat every enemy on the map.');
  await expect(objective.getByRole('button', { name: 'Read below' })).toBeHidden();
  const height = await objective.evaluate((e) => e.getBoundingClientRect().height / innerHeight);
  expect(height).toBeLessThan(0.8);
});
