import { test, expect } from '@playwright/test';
import { waitForScene } from './helpers.js';
test.use({ viewport: { width: 1280, height: 800 } });
test('the item list supports keyboard selection and consumes one charge', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/?devScene=battle&preset=battle_smoke&seed=42');
  await waitForScene(page, 'Battle');
  await page.waitForFunction(
    () => window.__emblemRogueGame.scene.getScene('Battle').battleState === 'PLAYER_IDLE',
  );
  await page.evaluate(() => {
    const s = window.__emblemRogueGame.scene.getScene('Battle');
    const u = s.playerUnits[0];
    u.currentHP = 1;
    u.consumables = [{ name: 'Poultice', type: 'Consumable', effect: 'heal', value: 10, uses: 3 }];
    s.selectUnit(u);
    s.showActionMenu(u);
    s.showItemMenu(u);
    window.testUnit = u;
  });
  expect(
    await page.evaluate(() =>
      Boolean(window.__emblemRogueGame.scene.getScene('Battle')._mobileBattleHud),
    ),
  ).toBe(false);
  const panel = page.getByRole('complementary', { name: 'Battle commands' });
  const item = panel.getByRole('button', { name: /^Poultice/ });
  await expect(item).toContainText('Restore 10 HP');
  await expect(panel).toContainText('ends this unit’s action');
  await expect(panel).toContainText('uses do not refill');
  await expect(item).toHaveClass(/is-focused/);
  await page.keyboard.press('ArrowDown');
  await expect(panel.getByRole('button', { name: 'Back', exact: true })).toHaveClass(/is-focused/);
  await expect(item).not.toHaveClass(/is-focused/);
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('Enter');
  await expect.poll(() => page.evaluate(() => window.testUnit.hasActed)).toBe(true);
  expect(
    await page.evaluate(() => ({
      hp: window.testUnit.currentHP,
      uses: window.testUnit.consumables[0].uses,
    })),
  ).toEqual({ hp: 11, uses: 2 });
  expect(errors).toEqual([]);
});

test('stationary tile information follows HP and unit movement', async ({ page }) => {
  await page.goto('/?devScene=battle&preset=battle_smoke&seed=42');
  await waitForScene(page, 'Battle');
  await page.waitForFunction(
    () => window.__emblemRogueGame.scene.getScene('Battle').battleState === 'PLAYER_IDLE',
  );
  const at = await page.evaluate(() => {
    const s = window.__emblemRogueGame.scene.getScene('Battle');
    const unit = s.playerUnits[0];
    const w = s.grid.gridToPixel(unit.col, unit.row);
    const p = s._worldToScreen(w.x, w.y);
    const r = s.game.canvas.getBoundingClientRect();
    return {
      name: unit.name,
      x: r.x + (p.x * r.width) / s.scale.width,
      y: r.y + (p.y * r.height) / s.scale.height,
    };
  });
  await page.mouse.move(at.x, at.y);
  const card = page.locator('.desk-panel .dk-unit');
  await expect(card).toHaveAttribute('data-unit', at.name);
  // The mouse stays; the unit is hurt, then walks off the tile.
  const hp = await page.evaluate(() => {
    const s = window.__emblemRogueGame.scene.getScene('Battle');
    const unit = s.playerUnits[0];
    unit.currentHP -= 3;
    s.updateHPBar(unit);
    return `${unit.currentHP} / ${unit.stats.HP}`;
  });
  await expect(card.locator('.dk-hp')).toContainText(hp);
  await page.evaluate(() => {
    const s = window.__emblemRogueGame.scene.getScene('Battle');
    const unit = s.playerUnits[0];
    unit.col += 1;
    s.updateUnitPosition(unit);
  });
  await expect(card).toHaveCount(0);
  await expect(page.locator('.desk-panel .dk-tile')).toBeVisible();
});

test('desktop: a staff heals the caravan Merchant by hover and click', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/?devScene=battle&preset=battle_smoke&seed=42');
  await waitForScene(page, 'Battle');
  await page.waitForFunction(
    () => window.__emblemRogueGame.scene.getScene('Battle').battleState === 'PLAYER_IDLE',
  );
  await page.evaluate(async () => {
    const { createCaravanUnit } = await import('/src/engine/CaravanSystem.js');
    const s = window.__emblemRogueGame.scene.getScene('Battle');
    s.registry.get('settings')?.setHints?.(false);
    const healer = s.playerUnits.find((u) => u.name === 'Sera') || s.playerUnits[0];
    for (const u of s.playerUnits) u.currentHP = u.stats.HP; // only the Merchant is hurt
    healer.stats.MAG = 1;
    const staff = { ...s.gameData.weapons.find((w) => w.name === 'Heal') };
    healer.inventory = healer.inventory.filter((w) => w.type !== 'Staff');
    healer.inventory.push(staff);
    const tile = [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ]
      .map(([dc, dr]) => ({ col: healer.col + dc, row: healer.row + dr }))
      .find(
        ({ col, row }) =>
          col >= 0 &&
          row >= 0 &&
          col < s.grid.cols &&
          row < s.grid.rows &&
          !s.getUnitAt(col, row) &&
          s.grid.getMoveCost(col, row, 'Infantry') !== Infinity,
      );
    const caravan = createCaravanUnit('act2', tile); // 18 + 4 × 2 = 26 HP
    caravan.currentHP = 12;
    s.npcUnits.push(caravan);
    s.addUnitGraphic(caravan);
    s.selectUnit(healer);
    s.showActionMenu(healer);
    window.caravanCase = { healer, staff, caravan };
  });
  // Choose the staff from the side panel with its number key.
  const staff = page
    .getByRole('complementary', { name: 'Battle commands' })
    .getByRole('button', { name: /^Staff \(/ });
  await page.keyboard.press(await staff.getAttribute('aria-keyshortcuts'));
  await expect
    .poll(() =>
      page.evaluate(() => {
        const s = window.__emblemRogueGame.scene.getScene('Battle');
        return {
          state: s.battleState,
          targets: (s.healTargets || []).map((u) => u.name),
        };
      }),
    )
    .toEqual({ state: 'SELECTING_HEAL_TARGET', targets: ['Merchant'] });
  const point = await page.evaluate(() => {
    const s = window.__emblemRogueGame.scene.getScene('Battle');
    const { caravan } = window.caravanCase;
    const w = s.grid.gridToPixel(caravan.col, caravan.row),
      p = s._worldToScreen(w.x, w.y),
      r = s.game.canvas.getBoundingClientRect();
    return {
      x: r.x + (p.x * r.width) / s.scale.width,
      y: r.y + (p.y * r.height) / s.scale.height,
    };
  });
  // The panel previews the heal (Heal: MAG 1 + 5 = 6), and the card is the Merchant's.
  await page.mouse.move(point.x, point.y);
  const panel = page.getByRole('complementary', { name: 'Battle commands' });
  await expect(panel.getByRole('button', { name: /^Merchant/ })).toContainText('HP 12 → 18 / 26');
  await expect(panel.locator('.dk-unit')).toHaveAttribute('data-unit', 'Merchant');
  await page.mouse.click(point.x, point.y);
  await expect.poll(() => page.evaluate(() => window.caravanCase.healer.hasActed)).toBe(true);
  expect(
    await page.evaluate(() => {
      const { caravan, staff } = window.caravanCase;
      const s = window.__emblemRogueGame.scene.getScene('Battle');
      return {
        hp: caravan.currentHP,
        spent: staff._usesSpent,
        npc: s.npcUnits.includes(caravan) && caravan.faction === 'npc',
      };
    }),
  ).toEqual({ hp: 18, spent: 1, npc: true });
  expect(errors).toEqual([]);
});
