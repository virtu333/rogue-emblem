import { test, expect } from '@playwright/test';
import { collectErrors, stepBeside, waitForScene } from './helpers.js';
import { phoneSizes } from './sizes.js';

// Remembered names (docs/specs/remembered-names.md), from the run that leaves them to the run
// that meets them: the choice on the run-end screen, the Names tab, a recruit stop's card, and
// the choice after the act's boss. Desktop, phone sideways and phone upright.

test.setTimeout(120_000);
const SIZES = phoneSizes([
  { label: 'desktop', width: 1280, height: 720 },
  { label: 'phone sideways', width: 844, height: 390, mobile: true },
  { label: 'phone upright', width: 390, height: 844, mobile: true },
]);

async function open(page, size, query) {
  await page.setViewportSize({ width: size.width, height: size.height });
  await page.addInitScript(() =>
    localStorage.setItem(
      'emblem_rogue_settings',
      JSON.stringify({ musicVolume: 0, sfxVolume: 0, hints: false }),
    ),
  );
  await page.goto(`/?${query}`);
}

/** Nothing the player has to press or read is off the side of the screen. */
async function fitsAcross(locator) {
  const over = await locator.evaluate((el) => el.scrollWidth - el.clientWidth);
  expect(over).toBeLessThanOrEqual(1);
}

for (const size of SIZES) {
  test(`a recruit remembered at the run's end is called from Home Base (${size.label})`, async ({
    page,
  }) => {
    const errors = collectErrors(page);
    await open(page, size, 'devScene=victory&preset=names');
    await waitForScene(page, 'RunComplete');
    await page.getByRole('button', { name: 'Skip conversation', exact: true }).click();
    const summary = page.locator('.rs-summary');
    await summary.getByRole('button', { name: 'Who will you remember?' }).click();

    // The book is full: Petra takes Bram's place, and nothing is done until both are chosen.
    const choice = page.getByRole('dialog', { name: 'Who will you remember?' });
    await fitsAcross(choice);
    await choice.getByRole('button', { name: /^Petra/ }).click();
    const commit = choice.getByRole('button', { name: 'Remember Petra' });
    await expect(commit).toBeDisabled();
    await choice.getByRole('button', { name: /^Bram/ }).click();
    await commit.click();
    await expect(choice).toBeHidden();
    await expect(summary).toContainText('Petra is remembered.');

    await summary.getByRole('button', { name: 'Home Base' }).click();
    await waitForScene(page, 'HomeBase');
    const home = page.getByRole('dialog', { name: 'Home base' });
    await home.getByRole('button', { name: 'Remembered names' }).click();
    await fitsAcross(home);
    await expect(home.getByRole('button', { name: /^Bram/ })).toHaveCount(0);

    // Two are called already: Petra can take an act from one of them, not a third.
    await home.getByRole('button', { name: /^Petra/ }).click();
    await expect(home.getByRole('button', { name: 'Act III', exact: true })).toBeDisabled();
    await home.getByRole('button', { name: 'Act II, replaces Lenka' }).click();
    const called = () =>
      page.evaluate(() => window.__emblemRogueGame.registry.get('meta').getRememberedNames().calls);
    expect(await called()).toEqual({ act1: 'Ilse', act2: 'Petra' });

    // The third name is bought in two taps, and then Act III is open.
    await home.getByRole('button', { name: /Call a third name/ }).click();
    await home.getByRole('button', { name: 'Spend 600 Supply?' }).click();
    await home.getByRole('button', { name: /^Lenka/ }).click();
    await home.getByRole('button', { name: 'Act III', exact: true }).click();
    expect(await called()).toEqual({ act1: 'Ilse', act2: 'Petra', act3: 'Lenka' });
    expect(errors).toEqual([]);
  });

  test(`a called recruit is met at a stop, or after the boss (${size.label})`, async ({ page }) => {
    const errors = collectErrors(page);
    await open(page, size, 'devScene=nodemap&preset=names&seed=2');
    await waitForScene(page, 'NodeMap');
    await page.getByRole('button', { name: 'Skip conversation', exact: true }).click();
    const route = page.locator('.re-node-map');
    await expect(route).toBeVisible();
    const stop = await page.evaluate(() => {
      const rm = window.__emblemRogueGame.scene.getScene('NodeMap').runManager;
      const node = rm.nodeMap.nodes.find((n) => n.type === 'recruit');
      return { id: node.id, name: rm.getRecruitNodeUnit(node).unit.name };
    });

    // From afar the card says they can be met there; beside it, the swap goes both ways.
    const knot = route.locator(`.re-node[data-node="${stop.id}"]`);
    const card = route.locator('.re-loom-card');
    await knot.click();
    await expect(card).toContainText('Ilse the Untouched can be met here.');
    expect(await stepBeside(page, stop.id)).toBe(true);
    await knot.click();
    const waiting = card.locator('.re-loom-recruit-name');
    await expect(waiting).toHaveText(stop.name);
    await card.getByRole('button', { name: 'Meet Ilse instead' }).click();
    await expect(waiting).toHaveText('Ilse the Untouched');
    await fitsAcross(card);
    await card.getByRole('button', { name: `Meet ${stop.name} instead` }).click();
    await expect(waiting).toHaveText(stop.name);

    // Passed by, Ilse is in the draft after the boss.
    const drafted = await page.evaluate(async () => {
      const { prepareBossRecruit } = await import('/src/engine/PendingBossRecruit.js');
      const scene = window.__emblemRogueGame.scene.getScene('NodeMap');
      return prepareBossRecruit(scene.runManager, scene.gameData).map((c) => c.displayName);
    });
    expect(drafted).toContain('Ilse');
    expect(errors).toEqual([]);
  });
}
