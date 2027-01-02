// The desktop battle camera (docs/specs/large-maps/01-camera-and-navigation.md).
//
// Desktop shows the whole board at one zoom beside the side panel (ui/DesktopBattlefield.js).
// §1.5.1: [N] on a unit near the view's edge used to `centerOn` the main camera, carrying the
// battle off by a quarter of the canvas and leaving it there. [N] must locate the unit and
// leave the view alone.
import { test, expect } from '@playwright/test';
import { waitForScene } from './helpers.js';

test.setTimeout(120000);

async function bootDesktopBattle(page) {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.addInitScript(() =>
    localStorage.setItem(
      'emblem_rogue_settings',
      JSON.stringify({ musicVolume: 0, sfxVolume: 0, hints: false }),
    ),
  );
  await page.goto('/?devScene=battle&preset=combat_actions&seed=42');
  await waitForScene(page, 'Battle');
  await page.waitForFunction(
    () => window.__emblemRogueGame.scene.getScene('Battle').battleState === 'PLAYER_IDLE',
  );
  return errors;
}

/**
 * Re-open the battle on a generated Act IV board (18 columns). The dev routes reach Act II
 * at most (14x10 or 16x10), where column 0 still sits inside the locator's comfortable
 * margin, so they cannot show the drift. No node id: nothing is locked or resumed.
 */
async function reopenOnLargeBoard(page) {
  await page.evaluate(() => {
    const s = window.__emblemRogueGame.scene.getScene('Battle');
    window.__previousGrid = s.grid;
    s.scene.restart({
      ...s.sys.settings.data,
      nodeId: null,
      battleParams: { ...s.battleParams, act: 'act4', objective: 'rout', battleSeed: 7 },
    });
  });
  await page.waitForFunction(() => {
    const s = window.__emblemRogueGame.scene.getScene('Battle');
    return s?.grid && s.grid !== window.__previousGrid && s.battleState === 'PLAYER_IDLE';
  });
}

/** Put `name` on the open column-0 tile nearest where it stands (boardSetup's "open"). */
function placeOnColumnZero(page, name) {
  return page.evaluate((name) => {
    const s = window.__emblemRogueGame.scene.getScene('Battle');
    const grid = s.grid;
    const unit = s.playerUnits.find((u) => u.name === name);
    if (!unit) throw new Error(`no player unit named ${name}`);
    if (unit.col === 0) return { col: 0, row: unit.row };
    const open = (c, r) => {
      const terrain = grid.getTerrainAt(c, r);
      if (!terrain) return false;
      if (!['Infantry', 'Armored', 'Cavalry', 'Flying'].every((t) => terrain.moveCost[t] === '1'))
        return false;
      if (s.getUnitAt(c, r)) return false;
      return !(s.npcUnits || []).some((n) => n.col === c && n.row === r);
    };
    let best = null;
    for (let row = 0; row < grid.rows; row++) {
      if (!open(0, row)) continue;
      const d = Math.abs(row - unit.row);
      if (!best || d < best.d) best = { row, d };
    }
    if (!best) throw new Error('no open tile on column 0');
    unit.col = 0;
    unit.row = best.row;
    s.updateUnitPosition(unit);
    return { col: 0, row: best.row };
  }, name);
}

/** What the main camera shows. */
const readView = (page) =>
  page.evaluate(() => {
    const cam = window.__emblemRogueGame.scene.getScene('Battle').cameras.main;
    const v = cam.worldView;
    return { scrollX: cam.scrollX, scrollY: cam.scrollY, zoom: cam.zoom, x: v.x, y: v.y };
  });

test('desktop: [N] on a column-0 unit keeps the view put', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await context.newPage();
  const errors = await bootDesktopBattle(page);
  await reopenOnLargeBoard(page);

  // The whole 18-column board is in view, at the one zoom the window allows.
  const setup = await page.evaluate(() => {
    const s = window.__emblemRogueGame.scene.getScene('Battle');
    const v = s.cameras.main.worldView;
    const map = s._getBattleMapBounds();
    return {
      cols: s.grid.cols,
      fixed: s._battleCamera.minZoom === s._battleCamera.maxZoom,
      whole:
        v.x <= map.left &&
        v.y <= map.top &&
        v.right >= map.left + map.width &&
        v.bottom >= map.top + map.height,
    };
  });
  expect(setup).toEqual({ cols: 18, fixed: true, whole: true });

  const target = await page.evaluate(() => {
    const s = window.__emblemRogueGame.scene.getScene('Battle');
    return s.playerUnits.find((u) => u.name !== 'Edric' && u.currentHP > 0 && !u.hasActed).name;
  });
  const tile = await placeOnColumnZero(page, target);
  // The test is only meaningful if the locator would judge this unit off-comfort: its
  // tile lies inside the 12% margin of the view (what used to trigger the centring).
  const uncomfortable = await page.evaluate(({ col, row }) => {
    const s = window.__emblemRogueGame.scene.getScene('Battle');
    const p = s.grid.gridToPixel(col, row);
    const v = s.cameras.main.worldView;
    return p.x < v.x + v.width * 0.12;
  }, tile);
  expect(uncomfortable).toBe(true);

  const before = await readView(page);

  // Walk every ready unit with [N] (reading order), cancelling in between; the column-0
  // unit is one of them. After each, the view is exactly where it was.
  const ready = await page.evaluate(
    () =>
      window.__emblemRogueGame.scene
        .getScene('Battle')
        .playerUnits.filter((u) => u.currentHP > 0 && !u.hasActed).length,
  );
  await page.locator('canvas').first().hover();
  const located = [];
  for (let i = 0; i < ready; i++) {
    await page.keyboard.press('n');
    await expect
      .poll(() =>
        page.evaluate(() => {
          const s = window.__emblemRogueGame.scene.getScene('Battle');
          return s.battleState === 'UNIT_SELECTED' && Boolean(s._unitLocator);
        }),
      )
      .toBe(true);
    located.push(
      await page.evaluate(
        () => window.__emblemRogueGame.scene.getScene('Battle').selectedUnit?.name,
      ),
    );
    expect(await readView(page)).toEqual(before);
    await page.keyboard.press('Escape');
    await page.waitForFunction(
      () => window.__emblemRogueGame.scene.getScene('Battle').battleState === 'PLAYER_IDLE',
    );
  }
  // Each press located the next unit: every ready unit once, the column-0 unit among them.
  expect(new Set(located).size).toBe(ready);
  expect(located).toContain(target);
  // Still put once the locator's brackets have faded.
  await page.waitForFunction(() => !window.__emblemRogueGame.scene.getScene('Battle')._unitLocator);
  expect(await readView(page)).toEqual(before);
  expect(errors).toEqual([]);
  await context.close();
});
