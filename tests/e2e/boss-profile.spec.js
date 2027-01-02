// The Iron Wall's page in the Compendium and the one talk it leads to (docs/specs/profiles.md),
// played with taps and clicks on a phone held upright and on a computer. The rules are in
// tests/Profiles.test.js; this is that a player can get through it.
import { test, expect } from '@playwright/test';
import { collectErrors, waitForRouteMapReady, waitForScene } from './helpers.js';
import { phone, quietSettings } from './portraitHelpers.js';

test.describe.configure({ timeout: 90_000 });

const openCompendium = (page, sceneKey) =>
  page.evaluate(async (key) => {
    const scene = window.__emblemRogueGame.scene.getScene(key);
    const { CompendiumOverlay } = await import('/src/ui/CompendiumOverlay.js');
    new CompendiumOverlay(scene, scene.gameData).show();
  }, sceneKey);

/** Press the map tile `pick(scene)` names, where the camera draws it. */
async function pressTile(page, pick) {
  const at = await page.evaluate(`(() => {
    const scene = window.__emblemRogueGame.scene.getScene('Battle');
    const { col, row } = (${pick})(scene);
    const world = scene.grid.gridToPixel(col, row);
    const point = scene._battleCamera.worldToScreen(world.x, world.y);
    const box = scene.game.canvas.getBoundingClientRect();
    return {
      x: box.left + (point.x * box.width) / scene.scale.width,
      y: box.top + (point.y * box.height) / scene.scale.height,
    };
  })()`);
  await page.mouse.click(at.x, at.y);
}

const SCREENS = [
  ['upright phone', { ...phone({ width: 390, height: 844 }) }],
  ['computer', { viewport: { width: 1280, height: 800 } }],
];

for (const [name, use] of SCREENS) {
  test.describe(name, () => {
    test.use(use);

    test('the page asks for his skill, and the right answer fills it', async ({ page }, info) => {
      const errors = collectErrors(page);
      await quietSettings(page);
      await page.goto('/?devScene=nodemap&preset=profile&seed=7');
      await waitForScene(page, 'NodeMap');
      await waitForRouteMapReady(page);
      await openCompendium(page, 'NodeMap');
      const book = page.getByRole('dialog', { name: 'Compendium', exact: true });
      await book.getByRole('button', { name: 'Foes', exact: true }).click();
      await book.getByRole('button', { name: /^Iron Wall/ }).click();
      await expect(book.getByText('3 of 5')).toBeVisible();
      await page.screenshot({ path: info.outputPath('page.png') });

      await book.getByRole('button', { name: 'Read the letter', exact: true }).click();
      const letter = page.getByRole('dialog', { name: /A letter with a crown/ });
      await expect(letter.getByText('To Bertil Stane, at the north wall.')).toBeInViewport();
      await page.keyboard.press('Escape');
      await expect(letter).toHaveCount(0);

      await book.getByRole('button', { name: 'Choose a skill', exact: true }).click();
      const question = page.getByRole('dialog', { name: 'What they call his stand' });
      await expect(question.getByText(/Three answers left/)).toBeVisible();
      const rows = question.locator('.pf-choices button');
      const wrong = rows.and(question.locator(':not([data-choice="defiant"])')).first();
      await wrong.click();
      await question.getByRole('button', { name: /^Answer: / }).click();
      await expect(question.getByText(/Not that one\. Two answers left/)).toBeVisible();
      await expect(wrong).toBeDisabled();
      await page.screenshot({ path: info.outputPath('question.png') });
      await question.locator('[data-choice="defiant"]').click(); // scrolls the list to it
      await question.getByRole('button', { name: 'Answer: Defiant', exact: true }).click();
      await expect(question).toHaveCount(0);
      await expect(book.getByText('4 of 5')).toBeVisible();
      await expect(book.getByText(/You know enough to talk/)).toBeVisible();

      const back = book.locator('[data-focus="detail-back"]'); // upright, a page covers the list
      if (await back.isVisible()) await back.click();
      await book.getByRole('button', { name: 'Places', exact: true }).click();
      await expect(book.getByRole('button', { name: /^The Breach/ })).toBeVisible();
      expect(await book.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
      expect(errors).toEqual([]);
    });

    test("the Lieutenant's page takes a place for an answer, and Sera's is under her entry", async ({
      page,
    }, info) => {
      const errors = collectErrors(page);
      await quietSettings(page);
      await page.goto('/?devScene=nodemap&preset=profile&seed=7');
      await waitForScene(page, 'NodeMap');
      await waitForRouteMapReady(page);
      await openCompendium(page, 'NodeMap');
      const book = page.getByRole('dialog', { name: 'Compendium', exact: true });
      await book.getByRole('button', { name: 'Foes', exact: true }).click();
      await book.getByRole('button', { name: /^The Lieutenant/ }).click();
      await expect(book.getByText('0 of 4')).toBeVisible();
      await book.locator('[data-focus="clue-years"]').click();
      const question = page.getByRole('dialog', { name: 'Who still counts the years' });
      await question.locator('[data-choice="a_drowned_village"]').click();
      await page.screenshot({ path: info.outputPath('place.png') });
      await question.getByRole('button', { name: 'Answer: A Drowned Village' }).click();
      await expect(question).toHaveCount(0);
      await expect(book.getByText('1 of 4')).toBeVisible();
      await expect(book.getByText(/Reed boats tied up/)).toBeVisible();

      const back = book.locator('[data-focus="detail-back"]');
      if (await back.isVisible()) await back.click();
      await book.getByRole('button', { name: 'Lords', exact: true }).click();
      await book.getByRole('button', { name: /^Sera/ }).click();
      await expect(book.getByText('2 of 5')).toBeVisible();
      await expect(book.getByText('Who set a place for her')).toBeAttached();
      await page.screenshot({ path: info.outputPath('sera.png') });
      expect(await book.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
      expect(errors).toEqual([]);
    });

    test('beside him a lord can talk, which wins the battle and fills the page', async ({
      page,
    }, info) => {
      const errors = collectErrors(page);
      await quietSettings(page);
      await page.goto('/?devScene=battle&preset=profile&story=ready&seed=7&devNode=boss');
      await waitForScene(page, 'Battle');
      // His card, then whatever is said before the first turn.
      await expect(async () => {
        await page.keyboard.press('Enter');
        const ready = await page.evaluate(() => {
          const s = window.__emblemRogueGame.scene.getScene('Battle');
          return (
            s.battleState === 'PLAYER_IDLE' &&
            Boolean(s._devScenarioResult) &&
            !s.isStoryInputLocked() &&
            !document.querySelector('.ce-layer')
          );
        });
        expect(ready).toBe(true);
      }).toPass({ timeout: 40_000, intervals: [600] });

      // He starts two tiles from Edric: step between them.
      const tile = await page.evaluate(() => {
        const s = window.__emblemRogueGame.scene.getScene('Battle');
        const [lord, boss] = [
          s.playerUnits.find((u) => u.isCommander),
          s.enemyUnits.find((u) => u.isBoss),
        ];
        return {
          from: { col: lord.col, row: lord.row },
          to: { col: (lord.col + boss.col) / 2, row: (lord.row + boss.row) / 2 },
        };
      });
      await pressTile(page, `() => (${JSON.stringify(tile.from)})`);
      await page.waitForFunction(
        () => window.__emblemRogueGame.scene.getScene('Battle').battleState !== 'PLAYER_IDLE',
      );
      await pressTile(page, `() => (${JSON.stringify(tile.to)})`);
      const talk = page.getByRole('button', { name: /^Talk/ });
      await expect(talk).toBeVisible();
      await page.screenshot({ path: info.outputPath('talk.png') });
      await talk.click();
      await expect(page.getByText('Bertil Stane. I have an order for you.')).toBeVisible();
      await page.getByRole('button', { name: 'Skip conversation', exact: true }).click();
      await expect(page.getByText('RELIEVED')).toBeVisible({ timeout: 15_000 });
      await page.screenshot({ path: info.outputPath('relieved.png') });
      await page.waitForFunction(
        () => window.__emblemRogueGame.registry.get('meta').profiles.iron_wall.named === true,
      );
      expect(errors).toEqual([]);
    });
  });
}
