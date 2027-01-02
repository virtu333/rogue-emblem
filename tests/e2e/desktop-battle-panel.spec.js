// The desktop battle screen (docs/specs/desktop-battle.md): the map fills the window beside one
// side panel, and everything that used to lie over it (menus, forecast, HUD) is in that panel.
import { test, expect } from '@playwright/test';
import { waitForScene } from './helpers.js';

const SIZES = [
  { width: 1440, height: 900 },
  { width: 1280, height: 720 },
  { width: 1920, height: 1080 },
  { width: 640, height: 480 },
];

const battle = (page, fn, arg) =>
  page.evaluate(
    ([source, a]) =>
      new Function('s', 'a', source)(window.__emblemRogueGame.scene.getScene('Battle'), a),
    [fn, arg],
  );
const state = (page) => battle(page, 'return s.battleState');
const panel = (page) => page.getByRole('complementary', { name: 'Battle commands' });
const row = (page, name) => panel(page).getByRole('button', { name, exact: true });

/** Page coordinates of a tile's centre. */
const tile = (page, at) =>
  battle(
    page,
    `const w = s.grid.gridToPixel(a[0], a[1]), p = s._worldToScreen(w.x, w.y);
     const r = s.game.canvas.getBoundingClientRect();
     return { x: r.x + p.x * r.width / s.scale.width, y: r.y + p.y * r.height / s.scale.height };`,
    at,
  );
const click = async (page, at) => {
  const p = await tile(page, at);
  await page.mouse.click(p.x, p.y);
};

/** Edric (Iron Sword, Steel Sword) at 4,4 with a Fighter beside him and one he cannot reach. */
async function boot(page) {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.addInitScript(() =>
    localStorage.setItem(
      'emblem_rogue_settings',
      JSON.stringify({ musicVolume: 0, sfxVolume: 0, hints: false, battlePace: 'instant' }),
    ),
  );
  await page.goto('/?devScene=battle&preset=battle_smoke&seed=42');
  await waitForScene(page, 'Battle');
  await page.waitForFunction(
    () => window.__emblemRogueGame.scene.getScene('Battle').battleState === 'PLAYER_IDLE',
  );
  await battle(
    page,
    `const edric = s.playerUnits.find((u) => u.name === 'Edric');
     const item = (name) => structuredClone(s.gameData.weapons.find((w) => w.name === name));
     edric.proficiencies = [{ type: 'Sword', rank: 'Prof' }];
     edric.inventory = [item('Iron Sword'), item('Steel Sword')];
     edric.weapon = edric.inventory[0];
     const put = (u, col, row) => { u.col = col; u.row = row; s.updateUnitPosition(u); };
     s.playerUnits.filter((u) => u !== edric).forEach((u, i) => put(u, 0, i));
     put(edric, 4, 4);
     s.enemyUnits.forEach((u, i) => put(u, s.grid.cols - 1, s.grid.rows - 1 - i));
     put(s.enemyUnits[0], 5, 4);
     for (const [c, r] of [[4, 4], [5, 4], [3, 4]]) s.grid.setTerrainAt?.(c, r, 0);`,
  );
  return errors;
}

for (const size of SIZES)
  test(`${size.width}x${size.height}: the whole board stands beside the panel, under nothing`, async ({
    page,
  }) => {
    await page.setViewportSize(size);
    const errors = await boot(page);
    const box = async () => {
      const first = await tile(page, [0, 0]);
      const last = await tile(
        page,
        await battle(page, 'return [s.grid.cols - 1, s.grid.rows - 1]'),
      );
      const second = await tile(page, [1, 0]);
      const half = (second.x - first.x) / 2;
      return {
        left: first.x - half,
        top: first.y - half,
        right: last.x + half,
        bottom: last.y + half,
      };
    };
    const rail = await panel(page).boundingBox();
    const board = await box();
    expect(board.left).toBeGreaterThanOrEqual(0);
    expect(board.top).toBeGreaterThanOrEqual(0);
    expect(board.bottom).toBeLessThanOrEqual(size.height);
    expect(board.right).toBeLessThanOrEqual(rail.x);
    expect(rail.x + rail.width).toBeCloseTo(size.width, 0);
    // It is as large as that space allows: one side reaches the margin.
    // (22 px, and the camera stops on whole canvas pixels, two or three of the page's).
    const spare = Math.min(board.left, board.top);
    expect(spare).toBeLessThanOrEqual(25);
    // Nothing drawn on the canvas lies over it: the HUD's words are the panel's.
    expect(
      await battle(
        page,
        `return ['infoText', 'objectiveText', 'turnCounterText', 'visionHudText', 'dangerButton',
          'rosterButton', 'endTurnButton', 'cancelButton', 'instructionText2']
          .filter((key) => s[key]?.visible)`,
      ),
    ).toEqual([]);
    // No word of the commands is cut, and none of them is off the page.
    for (const name of ['Danger', 'Roster', 'Menu', 'End turn']) {
      const at = await row(page, name).boundingBox();
      expect(at.y + at.height, name).toBeLessThanOrEqual(size.height);
      expect(await row(page, name).evaluate((b) => b.scrollWidth <= b.clientWidth + 1), name).toBe(
        true,
      );
    }
    expect(errors).toEqual([]);
  });

test.describe('1280x800', () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  test('number keys play a whole attack from the panel', async ({ page }) => {
    const errors = await boot(page);
    await click(page, [4, 4]);
    await expect(panel(page)).toContainText('or Edric to act here');
    await click(page, [4, 4]);
    await expect.poll(() => state(page)).toBe('UNIT_ACTION_MENU');
    await expect(row(page, 'Attack')).toContainText('1');
    // The unit's card stays above its menu, and the map shows neither.
    await expect(panel(page).locator('.dk-unit')).toContainText('Iron Sword');

    await page.keyboard.press('1');
    await expect.poll(() => state(page)).toBe('SELECTING_TARGET');
    await page.keyboard.press('1');
    await expect.poll(() => state(page)).toBe('SHOWING_FORECAST');
    const table = panel(page).getByRole('table');
    await expect(table.getByRole('row')).toHaveCount(4); // damage, hit, crit, attack speed
    const weapon = panel(page).getByRole('group', { name: 'Weapon' });
    await expect(weapon).toContainText('Weapon 1 of 2');
    const before = await table.innerText();
    await page.keyboard.press('ArrowRight');
    await expect(weapon).toContainText('Weapon 2 of 2');
    expect(await table.innerText()).not.toBe(before);

    // Esc goes back a step at a time; clicking the target again confirms, as Enter does.
    await page.keyboard.press('Escape');
    await expect.poll(() => state(page)).toBe('SELECTING_TARGET');
    await click(page, [5, 4]);
    await expect.poll(() => state(page)).toBe('SHOWING_FORECAST');
    await click(page, [5, 4]);
    await expect
      .poll(() => battle(page, `return s.playerUnits.find((u) => u.name === 'Edric').hasActed`), {
        timeout: 20_000,
      })
      .toBe(true);
    expect(errors).toEqual([]);
  });

  test('arrows walk the two-column menu, and a click on a row is the same command', async ({
    page,
  }) => {
    await boot(page);
    await click(page, [4, 4]);
    await click(page, [4, 4]);
    await expect.poll(() => state(page)).toBe('UNIT_ACTION_MENU');
    await page.mouse.move(5, 5);
    const focused = () =>
      battle(page, 'return s._menuFocus.items[s._menuFocus.index].label.trim()');
    const labels = await battle(page, 'return s._desktopPanel.menuRows.map((i) => i.label)');
    expect(labels[0]).toBe('Attack');
    expect(await focused()).toBe('Attack');
    await page.keyboard.press('ArrowRight');
    expect(await focused()).toBe(labels[1]);
    await page.keyboard.press('ArrowDown');
    expect(await focused()).toBe(labels[3]);
    await row(page, 'Equip').click();
    await expect(row(page, 'Back')).toBeVisible();
    // The list opened under a mouse that has not moved: the keys' row keeps the cursor.
    await expect.poll(focused).toContain('Iron Sword');
    await expect(panel(page)).toContainText('Steel Sword');
    // The row under the cursor has its full text above the list.
    await panel(page)
      .getByRole('button', { name: /^Steel Sword/ })
      .hover();
    await expect(panel(page).locator('.dk-detail')).toContainText('Steel Sword');
    await row(page, 'Back').click();
    await expect(row(page, 'Wait')).toBeVisible();
  });

  test('the mouse shows a foe, its tile and nothing the fog hides', async ({ page }) => {
    await boot(page);
    const foe = await battle(page, 'return s.enemyUnits[0].name');
    const over = await tile(page, [5, 4]);
    await page.mouse.move(over.x, over.y);
    const card = panel(page).locator('.dk-unit');
    await expect(card).toHaveAttribute('data-unit', foe);
    await expect(panel(page).locator('.dk-tile')).toBeVisible();
    await battle(
      page,
      `s.grid.fogEnabled = true; s.grid.visibleSet = new Set(['4,4']);
       s._inputController.invalidateHover?.(); s._desktopPanel.sync();`,
    );
    await expect(card).toHaveCount(0);
  });

  test('a face in the army strip selects that unit', async ({ page }) => {
    await boot(page);
    const who = await battle(page, `return s.playerUnits.find((u) => u.name !== 'Edric').name`);
    await panel(page)
      .getByRole('button', { name: new RegExp(`^${who}, \\d+ of \\d+ HP$`) })
      .click();
    await expect.poll(() => state(page)).toBe('UNIT_SELECTED');
    expect(await battle(page, 'return s.selectedUnit.name')).toBe(who);
    await expect(row(page, 'Back')).toBeVisible();
  });

  test('a resized window keeps the whole board; leaving the battle gives the canvas back', async ({
    page,
  }) => {
    const errors = await boot(page);
    await page.setViewportSize({ width: 1000, height: 640 });
    await expect
      .poll(
        async () => (await panel(page).boundingBox()).x + (await panel(page).boundingBox()).width,
      )
      .toBeCloseTo(1000, 0);
    // A click still lands on the tile under it.
    await click(page, [4, 4]);
    await expect.poll(() => battle(page, 'return s.selectedUnit?.name')).toBe('Edric');
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: /^Save & Return to Title/ }).click();
    await page.getByRole('button', { name: 'Save & return', exact: true }).click();
    await waitForScene(page, 'Title');
    await expect(page.locator('.desk-panel')).toHaveCount(0);
    expect(
      await page.evaluate(() => {
        const g = window.__emblemRogueGame;
        const r = g.canvas.getBoundingClientRect();
        return [g.scale.width, g.scale.height, Math.round((100 * r.width) / r.height)];
      }),
    ).toEqual([640, 480, 133]);
    expect(errors).toEqual([]);
  });
});
