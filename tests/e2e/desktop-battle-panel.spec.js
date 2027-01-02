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

  test('E asks once when nobody has acted, in its own button', async ({ page }) => {
    const errors = await boot(page);
    const turn = () =>
      battle(page, 'return [s.turnManager.turnNumber, s.turnManager.currentPhase]');
    const asking = row(page, 'No one has acted. End turn?');
    await page.keyboard.press('e');
    await expect(asking).toBeVisible();
    expect(await asking.evaluate((b) => b.scrollWidth <= b.clientWidth + 1)).toBe(true);
    // Esc takes it back and opens nothing.
    await page.keyboard.press('Escape');
    await expect(row(page, 'End turn')).toBeVisible();
    expect(await state(page)).toBe('PLAYER_IDLE');
    expect(await turn()).toEqual([1, 'player']);
    await page.keyboard.press('e');
    await page.keyboard.press('e');
    await expect.poll(turn).not.toEqual([1, 'player']);
    expect(errors).toEqual([]);
  });

  test('holding Danger pins it: it stays on when a unit is picked up', async ({ page }) => {
    const errors = await boot(page);
    const danger = page.locator('.desk-panel [data-command="danger"]');
    const shown = () => battle(page, 'return s.dangerZone.visible');
    const holdUntil = async (name) => {
      await danger.hover();
      await page.mouse.down();
      await expect(danger).toHaveAccessibleName(name);
      await page.mouse.up();
    };
    // A plain press shows it until a unit is picked up.
    await danger.click();
    expect(await shown()).toBe(true);
    await click(page, [4, 4]);
    expect(await shown()).toBe(false);
    await page.keyboard.press('Escape');
    await holdUntil('Danger, pinned');
    await expect(danger).toContainText('Pinned');
    await click(page, [4, 4]);
    await expect.poll(() => state(page)).toBe('UNIT_SELECTED');
    expect(await shown()).toBe(true);
    await page.screenshot({ path: 'test-results/desktop-danger-pinned.png' });
    await page.keyboard.press('Escape');
    await holdUntil('Danger');
    await click(page, [4, 4]);
    expect(await shown()).toBe(false);
    expect(errors).toEqual([]);
  });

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

  test('a double click on Back never reaches End turn, and E works only where End turn shows', async ({
    page,
  }) => {
    await boot(page);
    const menu = async () => {
      await click(page, [4, 4]);
      await click(page, [4, 5]);
      await expect.poll(() => state(page)).toBe('UNIT_ACTION_MENU');
    };
    await menu();
    await page.keyboard.press('e');
    expect(await state(page)).toBe('UNIT_ACTION_MENU');
    const back = await row(page, 'Back').boundingBox();
    const at = [back.x + back.width / 2, back.y + back.height / 2];
    await page.mouse.dblclick(...at);
    expect(await state(page)).toBe('UNIT_SELECTED');
    // End turn is under the mouse now; a second click there is still the same hand.
    const under = ([x, y]) => document.elementFromPoint(x, y).closest('button')?.dataset.command;
    expect(await page.evaluate(under, at)).toBe('end-turn');
    await page.mouse.click(...at);
    expect(await battle(page, 'return s.turnManager.currentPhase')).toBe('player');
    await expect(row(page, 'End turn')).toBeVisible();
    // Once the mouse has moved, the button is a button: it asks, as nobody has acted, then ends.
    await page.mouse.move(at[0] + 20, at[1]);
    await page.mouse.click(at[0] + 20, at[1]);
    await expect(row(page, 'No one has acted. End turn?')).toBeVisible();
    await page.mouse.click(at[0] + 20, at[1]);
    await expect
      .poll(() =>
        battle(
          page,
          `return s.turnManager.turnNumber > 1 || s.turnManager.currentPhase === 'enemy'`,
        ),
      )
      .toBe(true);
  });

  test('allies to trade with are rows like any target: numbers, arrows, Enter, one cursor', async ({
    page,
  }) => {
    await boot(page);
    const allies = await battle(
      page,
      `const put = (u, c, r) => { u.col = c; u.row = r; s.updateUnitPosition(u); };
       const others = s.playerUnits.filter((u) => u.name !== 'Edric').slice(0, 2);
       s.grid.setTerrainAt(4, 3, 0);
       put(others[0], 3, 4); put(others[1], 4, 3);
       return others.map((u) => u.name);`,
    );
    const trade = async () => {
      await click(page, [4, 4]);
      await click(page, [4, 4]);
      await row(page, 'Trade').click();
      await expect.poll(() => state(page)).toBe('SELECTING_TRADE_TARGET');
    };
    await trade();
    const rows = panel(page).locator('.dk-target');
    await expect(rows).toHaveCount(2);
    for (const name of allies) await expect(rows.filter({ hasText: name })).toHaveCount(1);
    const lit = () =>
      rows.evaluateAll((all) => {
        const edge = all.map((b) => getComputedStyle(b).borderTopColor);
        return all.flatMap((b, i) => (b.classList.contains('is-focused') ? [[i, edge[i]]] : []));
      });
    const first = await lit();
    expect(first.map(([i]) => i)).toEqual([0]);
    await page.keyboard.press('ArrowDown');
    expect((await lit()).map(([i]) => i)).toEqual([1]);
    // The mouse takes the cursor; left still there, it lights nothing once the keys go on.
    await rows.nth(0).hover();
    expect((await lit()).map(([i]) => i)).toEqual([0]);
    await page.keyboard.press('ArrowDown');
    expect((await lit()).map(([i]) => i)).toEqual([1]);
    const edges = await rows.evaluateAll((all) =>
      all.map((b) => getComputedStyle(b).borderTopColor),
    );
    expect(edges[1]).toBe(first[0][1]);
    expect(edges[0]).not.toBe(edges[1]);
    const chosen = (await rows.nth(1).locator('.dk-label').innerText()).trim();
    await page.keyboard.press('Enter');
    await expect.poll(() => state(page)).toBe('TRADING');
    await expect(page.getByRole('dialog')).toContainText(chosen);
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

  test('a treasure chest: break it, then end an action on it for the item', async ({ page }) => {
    await page.goto('/?devScene=battle&preset=fresh&template=open_field&act=1&chest=1&seed=7');
    await waitForScene(page, 'Battle');
    await page.waitForFunction(
      () => window.__emblemRogueGame.scene.getScene('Battle').battleState === 'PLAYER_IDLE',
    );
    // Edric two tiles to the chest's left with the Thief above it, and every foe out of the way.
    const at = await battle(
      page,
      `const { col, row } = s._chestState;
       const put = (u, c, r) => { u.col = c; u.row = r; s.updateUnitPosition(u); };
       s.enemyUnits.forEach((u, i) => put(u, s.grid.cols - 1, s.grid.rows - 1 - i));
       for (const [c, r] of [[col - 1, row], [col - 2, row], [col, row - 1]]) s.grid.setTerrainAt(c, r, 0);
       put(s.playerUnits.find((u) => u.name === 'Edric'), col - 2, row);
       put(s.playerUnits.find((u) => u.className === 'Thief'), col, row - 1);
       return [col, row];`,
    );
    const over = await tile(page, at);
    await page.mouse.move(over.x, over.y);
    await expect(panel(page).locator('.dk-tile')).toContainText('closed treasure chest');
    await click(page, [at[0] - 2, at[1]]);
    await click(page, [at[0] - 1, at[1]]);
    await panel(page).locator('[data-command="breakChest"]').click();
    await expect.poll(() => battle(page, 'return s._chestState.status')).toBe('open');
    await click(page, [at[0], at[1] - 1]);
    await click(page, at);
    const wait = panel(page).locator('[data-command="wait"]');
    await expect(wait).toContainText('Takes the item');
    // The note stands under the name, not over it.
    const [name, note] = [wait.locator('.dk-label'), wait.locator('.dk-sub')];
    const bottom = await name.boundingBox().then((b) => b.y + b.height);
    expect((await note.boundingBox()).y).toBeGreaterThanOrEqual(bottom - 1);
    await wait.click();
    await expect.poll(() => battle(page, 'return s._chestState.status')).toBe('taken');
    await expect(page.getByText(/^Chest: /)).toBeVisible();
  });

  test('a hidden shop: look for free, buy one item with the unit’s action', async ({ page }) => {
    await page.goto('/?devScene=battle&preset=fresh&template=open_field&act=1&shop=1&seed=7');
    await waitForScene(page, 'Battle');
    await page.waitForFunction(
      () => window.__emblemRogueGame.scene.getScene('Battle').battleState === 'PLAYER_IDLE',
    );
    const [col, row, gold] = await battle(
      page,
      `const { col, row } = s._hiddenShopState;
       const put = (u, c, r) => { u.col = c; u.row = r; s.updateUnitPosition(u); };
       s.enemyUnits.forEach((u, i) => put(u, s.grid.cols - 1, s.grid.rows - 1 - i));
       s.grid.setTerrainAt(col - 1, row, 0);
       put(s.playerUnits.find((u) => u.name === 'Edric'), col - 1, row);
       return [col, row, s.runManager.gold];`,
    );
    await click(page, [col - 1, row]);
    await click(page, [col, row]);
    const shop = panel(page).locator('[data-command="hiddenShop"]');
    await shop.click();
    const menu = page.locator('.hidden-shop-menu');
    await expect(menu.locator('.shop-row')).toHaveCount(3);
    // The whole menu is on screen, its buy button included.
    await expect(menu.locator('.shop-commit button')).toBeInViewport({ ratio: 1 });
    await menu.getByRole('button', { name: 'Leave' }).click();
    await expect(menu).toHaveCount(0);
    await shop.click();
    await menu.locator('.shop-row').nth(1).click();
    const buy = menu.locator('.shop-commit button');
    const price = Number((await buy.textContent()).replace(/\D/g, ''));
    expect(price).toBeGreaterThan(0);
    await buy.click();
    await expect(menu).toHaveCount(0);
    const after = await battle(
      page,
      `return [s._hiddenShopState.status, s.runManager.gold, s.playerUnits.find((u) => u.name === 'Edric').hasActed];`,
    );
    expect(after).toEqual(['sold', gold - price, true]);
  });

  test('a smith’s village: its tile and Wait say what the visit gives', async ({ page }) => {
    await page.goto(
      '/?devScene=battle&preset=fresh&template=open_field&act=1&village=smith&seed=7',
    );
    await waitForScene(page, 'Battle');
    await page.waitForFunction(
      () => window.__emblemRogueGame.scene.getScene('Battle').battleState === 'PLAYER_IDLE',
    );
    const [col, row, might] = await battle(
      page,
      `const { col, row } = s._villageState;
       const put = (u, c, r) => { u.col = c; u.row = r; s.updateUnitPosition(u); };
       s.enemyUnits.forEach((u, i) => put(u, s.grid.cols - 1, s.grid.rows - 1 - i));
       s.grid.setTerrainAt(col - 1, row, 0);
       const edric = s.playerUnits.find((u) => u.name === 'Edric');
       put(edric, col - 1, row);
       return [col, row, edric.weapon.might];`,
    );
    const over = await tile(page, [col, row]);
    await page.mouse.move(over.x, over.y);
    await expect(panel(page).locator('.dk-tile')).toContainText('The smith forges +1 Might');
    await expect(panel(page)).toContainText('Smith village intact');
    await click(page, [col - 1, row]);
    await click(page, [col, row]);
    const wait = panel(page).locator('[data-command="wait"]');
    await expect(wait).toContainText('Free +1 Might');
    await wait.click();
    await expect(page.getByText('Iron Sword forged: +1 Might')).toBeVisible();
    await expect
      .poll(() => battle(page, `return s.playerUnits.find((u) => u.name === 'Edric').weapon.might`))
      .toBe(might + 1);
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
