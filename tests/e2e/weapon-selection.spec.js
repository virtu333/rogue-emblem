// E2E: Weapon selection by mouse, in the desktop's side panel.
// Attack is target-first: it goes straight to target selection (no weapon submenu) and weapons
// are switched inside the forecast. A list that opens under the mouse must not take the same
// press, and a press let go somewhere else must do nothing.

import { test, expect } from '@playwright/test';
import { waitForGame, waitForScene, attachSceneCrashArtifacts } from './helpers.js';

// --- Battle setup helpers ---

/**
 * Advance past DEPLOY_SELECTION to PLAYER_IDLE via deploy confirm button.
 */
async function advancePastDeploy(page) {
  await page.evaluate(() => {
    const battle = window.__emblemRogueGame?.scene?.getScene?.('Battle');
    if (!battle || battle.battleState !== 'DEPLOY_SELECTION') return;
    const objects = battle.children?.list || [];
    const rects = objects.filter(
      (o) =>
        o?.type === 'Rectangle' &&
        o.input?.enabled === true &&
        o.listenerCount?.('pointerdown') > 0,
    );
    const confirmBtn = rects[rects.length - 1];
    if (confirmBtn) confirmBtn.emit('pointerdown');
  });
}

/**
 * Wait for battle to reach PLAYER_IDLE, auto-advancing DEPLOY_SELECTION if needed.
 */
async function ensurePlayerIdle(page) {
  await page.waitForFunction(
    (allowed) => allowed.includes(window.__sceneState?.battle?.state),
    ['PLAYER_IDLE', 'DEPLOY_SELECTION'],
    { timeout: 15_000 },
  );
  const state = await page.evaluate(() => window.__sceneState?.battle?.state);
  if (state === 'DEPLOY_SELECTION') {
    await advancePastDeploy(page);
    await page.waitForFunction(() => window.__sceneState?.battle?.state === 'PLAYER_IDLE', null, {
      timeout: 12_000,
    });
  }
}

/**
 * Navigate to battle scene and wait until battle is idle.
 */
async function setupBattle(page) {
  await page.goto('/?devScene=battle&preset=battle_smoke');
  await waitForGame(page);
  await waitForScene(page, 'Battle');
  await ensurePlayerIdle(page);
}

/**
 * Open action menu for first unmoved player unit.
 */
async function openActionMenuForFirstUnit(page) {
  await page.evaluate(() => {
    const battle = window.__emblemRogueGame.scene.getScene('Battle');
    const unit = battle.playerUnits.find((u) => !u.hasMoved);
    if (!unit) return;
    battle.selectUnit(unit);
    battle.preMoveLoc = { col: unit.col, row: unit.row };
    battle.showActionMenu(unit);
  });
}

/**
 * Force one enemy adjacent to first unmoved unit so Attack becomes available.
 * If needed, equip melee weapon first.
 */
async function forceAttackableEnemy(page) {
  await page.evaluate(() => {
    const battle = window.__emblemRogueGame.scene.getScene('Battle');
    const unit = battle.playerUnits.find((u) => !u.hasMoved);
    if (!unit || !battle.enemyUnits?.length) return;

    const rangeStr = String(unit.weapon?.range || '1');
    const minRange = parseInt(rangeStr.split('-')[0], 10) || 1;

    if (minRange > 1) {
      const ironSword = {
        name: 'Iron Sword',
        type: 'Sword',
        tier: 'Iron',
        rankRequired: 'Prof',
        might: 5,
        hit: 90,
        crit: 0,
        weight: 5,
        range: '1',
        special: '',
        price: 500,
      };
      unit.inventory.unshift(ironSword);
      unit.weapon = ironSword;
    }

    const enemy = battle.enemyUnits[0];
    enemy.col = unit.col + 1;
    enemy.row = unit.row;
    if (enemy.graphic && battle.grid) {
      const pos = battle.grid.gridToPixel(enemy.col, enemy.row);
      enemy.graphic.x = pos.x;
      enemy.graphic.y = pos.y;
    }
  });
}

/**
 * Ensure first unmoved unit has at least 2 combat weapons.
 */
async function ensureTwoCombatWeapons(page) {
  await page.evaluate(() => {
    const battle = window.__emblemRogueGame.scene.getScene('Battle');
    const unit = battle.playerUnits.find((u) => !u.hasMoved);
    if (!unit?.weapon) return;
    const combatWeapons = unit.inventory.filter(
      (w) => w.type !== 'Consumable' && w.type !== 'Staff' && w.type !== 'Scroll',
    );
    if (combatWeapons.length < 2) {
      const clone = structuredClone(unit.weapon);
      clone.name = clone.name + ' (2)';
      unit.inventory.push(clone);
    }
  });
}

/** Open the forecast for the first unmoved unit: Attack, then the adjacent enemy. */
async function openForecastForFirstUnit(page) {
  await forceAttackableEnemy(page);
  await ensureTwoCombatWeapons(page);
  await openActionMenuForFirstUnit(page);
  await row(page, 'Attack').click();
  await page.keyboard.press('Enter');
  await expect(row(page, 'Next weapon')).toBeVisible();
}

const panel = (page) => page.getByRole('complementary', { name: 'Battle commands' });
const row = (page, name) => panel(page).getByRole('button', { name, exact: true });
/** The weapons on offer, without the one in hand. */
const otherWeapons = (page) => panel(page).locator('.dk-cmd .dk-item:not(:has-text("Equipped"))');

/** The battle's state, and what the first unmoved unit has. */
const read = (page) =>
  page.evaluate(() => {
    const battle = window.__emblemRogueGame.scene.getScene('Battle');
    const unit = battle.selectedUnit || battle.playerUnits.find((u) => !u.hasMoved);
    return {
      state: battle.battleState,
      inEquipMenu: battle.inEquipMenu,
      weapon: unit.weapon.name,
      bag: unit.inventory.map((w) => w.name),
      planned: battle._forecastWeapon?.name ?? null,
      targets: battle.attackTargets?.length ?? 0,
    };
  });

/** Press on one place and let go on another. */
async function pressAndRelease(page, from, to) {
  const centre = async (locator) => {
    const box = await locator.boundingBox();
    return [box.x + box.width / 2, box.y + box.height / 2];
  };
  await page.mouse.move(...(await centre(from)));
  await page.mouse.down();
  await page.mouse.move(...(await centre(to)));
  await page.mouse.up();
}

test.afterEach(async ({ page }, testInfo) => {
  await attachSceneCrashArtifacts(page, testInfo);
});

test.describe('Weapon selection smoke', () => {
  test('Equip opens the list without choosing from it; a click on a weapon equips it', async ({
    page,
  }) => {
    await setupBattle(page);
    await ensureTwoCombatWeapons(page);
    await openActionMenuForFirstUnit(page);
    const before = await read(page);

    await row(page, 'Equip').click();
    await expect.poll(async () => (await read(page)).inEquipMenu).toBe(true);
    // The list is where the menu was: the press that opened it chose nothing in it.
    expect(await read(page)).toMatchObject({ state: 'UNIT_ACTION_MENU', weapon: before.weapon });

    const other = otherWeapons(page).first();
    const name = before.bag.find((weapon) => weapon !== before.weapon);
    await expect(other).toContainText(name);
    await other.click();
    await expect.poll(async () => (await read(page)).weapon).toBe(name);
    expect(await read(page)).toMatchObject({ state: 'UNIT_ACTION_MENU', inEquipMenu: false });
    await expect(row(page, 'Wait')).toBeVisible();
  });

  test('a press that is let go on another row equips nothing', async ({ page }) => {
    await setupBattle(page);
    await ensureTwoCombatWeapons(page);
    await openActionMenuForFirstUnit(page);
    const before = await read(page);
    await row(page, 'Equip').click();
    await expect(row(page, 'Back')).toBeVisible();
    await pressAndRelease(page, otherWeapons(page).first(), row(page, 'Back'));
    expect(await read(page)).toMatchObject({ inEquipMenu: true, weapon: before.weapon });
  });

  test('Attack opens the choice of target without picking one', async ({ page }) => {
    await setupBattle(page);
    await forceAttackableEnemy(page);
    await ensureTwoCombatWeapons(page);
    await openActionMenuForFirstUnit(page);
    await row(page, 'Attack').click();
    await expect.poll(async () => (await read(page)).state).toBe('SELECTING_TARGET');
    const shown = await read(page);
    expect(shown.inEquipMenu).toBe(false);
    expect(shown.targets).toBeGreaterThan(0);
  });

  test('the forecast’s weapon arrow changes the plan, not the equipment', async ({ page }) => {
    await setupBattle(page);
    await openForecastForFirstUnit(page);
    const before = await read(page);

    // Let go elsewhere, the press does nothing.
    await pressAndRelease(page, row(page, 'Next weapon'), row(page, 'Back'));
    expect(await read(page)).toEqual(before);

    await row(page, 'Next weapon').click();
    await expect.poll(async () => (await read(page)).planned).not.toBe(before.planned);
    // Only confirming the attack equips it.
    expect(await read(page)).toMatchObject({
      state: 'SHOWING_FORECAST',
      weapon: before.weapon,
      bag: before.bag,
    });
  });
});
