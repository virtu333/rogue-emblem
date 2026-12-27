import { test, expect } from '@playwright/test';
import {
  battleDomainState,
  battleRail,
  openDevBattle,
  pageErrors,
  phone,
  quietSettings,
  tileOnScreen,
} from './portraitHelpers.js';
import { phoneSizes } from './sizes.js';

// Dragging a unit to a tile with one finger (src/ui/UnitDragController.js), with real
// touches on the turned upright board and the sideways one. The rules are unit-tested in
// tests/UnitDrag.test.js; here is what only the real battle can show:
//   - a drop is the move two taps make: same positions, fog, menu and battle stream;
//   - Back undoes it, a drop out of reach costs nothing, a pinch or a pan still works;
//   - a drop on a foe opens its forecast and hurts nobody until Confirm;
//   - a long press still opens the details, as the finger lifts;
//   - before turn 1 a drag swaps two units of the formation.

const battle = (page, read, arg) =>
  page.evaluate(
    ([src, a]) => {
      const s = window.__emblemRogueGame.scene.getScene('Battle');
      return new Function('s', 'a', `return (${src})(s, a)`)(s, a);
    },
    [read.toString(), arg],
  );

async function fingers(page) {
  const cdp = await page.context().newCDPSession(page);
  const send = (type, touchPoints) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints });
  return {
    down: (...points) => send('touchStart', points),
    move: (...points) => send('touchMove', points),
    up: (...points) => send('touchEnd', points),
  };
}

/** One finger down on the first tile, over each of the rest, and up on the last. */
async function dragUnit(page, tiles) {
  const finger = await fingers(page);
  const points = [];
  for (const { col, row } of tiles) points.push(await tileOnScreen(page, col, row));
  await finger.down(points[0]);
  for (const point of points.slice(1)) await finger.move(point);
  await finger.up();
}

const unitState = (page, name) =>
  battle(
    page,
    (s, name) => {
      const u = s.playerUnits.find((p) => p.name === name);
      return { col: u.col, row: u.row, state: s.battleState, solid: u.graphic.alpha === 1 };
    },
    name,
  );

for (const size of phoneSizes([
  { width: 390, height: 844 },
  { width: 844, height: 390 },
  { width: 568, height: 320 },
])) {
  test.describe(`${size.width}x${size.height}`, () => {
    test.use(phone(size));

    test('dropped on a blue tile it makes the move two taps make, and Back undoes it', async ({
      page,
    }) => {
      const errors = pageErrors(page);
      await quietSettings(page);
      await openDevBattle(page, { slot: null });
      const plan = await battle(page, (s) => {
        const u = s.playerUnits[0];
        s.selectUnit(u);
        const reach = [...s.movementRange]
          .filter(([, entry]) => entry.stoppable !== false)
          .map(([key, entry]) => {
            const [col, row] = key.split(',').map(Number);
            return { col, row, cost: entry.cost ?? 0 };
          });
        s.deselectUnit();
        const far = reach.sort((a, b) => b.cost - a.cost || a.col - b.col || a.row - b.row)[0];
        const out = { col: s.grid.cols - 1, row: s.grid.rows - 1 };
        return { name: u.name, from: { col: u.col, row: u.row }, to: far, out };
      });
      const { name, from, to } = plan;
      const back = battleRail(page).getByRole('button', { name: 'Back', exact: true });
      const moved = { col: to.col, row: to.row, state: 'UNIT_ACTION_MENU', solid: true };
      const home = { ...from, state: 'UNIT_SELECTED', solid: true };

      for (const { col, row } of [from, to]) {
        const p = await tileOnScreen(page, col, row);
        await page.touchscreen.tap(p.x, p.y);
      }
      await expect.poll(() => unitState(page, name)).toEqual(moved);
      const tapped = await battleDomainState(page);
      await back.tap();
      await expect.poll(() => unitState(page, name)).toEqual(home);

      await dragUnit(page, [from, to]);
      await expect.poll(() => unitState(page, name)).toEqual(moved);
      expect(await battleDomainState(page)).toEqual(tapped);
      await back.tap();
      await expect.poll(() => unitState(page, name)).toEqual(home);

      // Out of reach: back on its tile, its range still lit.
      await dragUnit(page, [from, to, plan.out]);
      await expect.poll(() => unitState(page, name)).toMatchObject({ ...from, solid: true });
      expect(await battle(page, (s) => s.playerUnits.some((u) => u.hasMoved))).toBe(false);
      expect(await battle(page, (s) => s.selectedUnit?.name)).toBe(name);
      expect(errors).toEqual([]);
    });

    test('a carried unit resting on a tile learns who would attack it there', async ({ page }) => {
      const errors = pageErrors(page);
      await quietSettings(page);
      await openDevBattle(page, { slot: null });
      // The nearest foe set down three tiles from a unit: it can reach some blue tile.
      const plan = await battle(page, (s) => {
        const u = s.playerUnits[0];
        const foe = s.enemyUnits[0];
        for (let row = 0; row < s.grid.rows; row++)
          for (let col = 0; col < s.grid.cols; col++) {
            if (Math.abs(col - u.col) + Math.abs(row - u.row) !== 3 || s.getUnitAt(col, row))
              continue;
            if (s.grid.getTerrainAt(col, row)?.name !== 'Plain') continue;
            Object.assign(foe, { col, row });
            s.updateUnitPosition(foe);
            s.grid.updateFogOfWar?.(s.playerUnits);
            s.updateEnemyVisibility?.();
            s.selectUnit(u);
            const hit = [...s.movementRange]
              .filter(([, entry]) => entry.stoppable !== false)
              .map(([key]) => key.split(',').map(Number))
              .find(
                ([c, r]) =>
                  (c !== u.col || r !== u.row) && s._threatSight.query(u, c, r).damage.length,
              );
            s.deselectUnit();
            if (hit) return { from: { col: u.col, row: u.row }, to: { col: hit[0], row: hit[1] } };
          }
        return null;
      });
      expect(plan).not.toBeNull();
      // Forget what that look worked out: the drag asks afresh.
      await battle(page, (s) => s._threatSight._memo.clear());
      const finger = await fingers(page);
      await finger.down(await tileOnScreen(page, plan.from.col, plan.from.row));
      await finger.move(await tileOnScreen(page, plan.to.col, plan.to.row));
      await expect
        .poll(() =>
          battle(page, (s) => ({
            carried: s._inputController.unitDrag.active,
            tile: `${s._threatSight.current?.col},${s._threatSight.current?.row}`,
            words: /Threat: .*can reach · (none|\d+) targets? you/.test(s.infoText.text),
            drawn: s._threatSight.sigils.length,
          })),
        )
        .toEqual({ carried: true, tile: `${plan.to.col},${plan.to.row}`, words: true, drawn: 0 });
      await finger.up();
      await expect.poll(() => battle(page, (s) => s._threatSight.sigils.length)).toBeGreaterThan(0);
      expect(errors).toEqual([]);
    });

    test('a long press, a pinch and a drag off the unit keep their meaning', async ({ page }) => {
      const errors = pageErrors(page);
      await quietSettings(page);
      await openDevBattle(page, { slot: null });
      const spots = await battle(page, (s) => {
        const u = s.playerUnits[0];
        const taken = (c, r) => s.getUnitAt(c, r) || !s.grid.isVisible(c, r);
        // Bare ground beside the unit, far enough from it to be no near miss.
        for (let c = u.col + 2; c < s.grid.cols; c++)
          if (!taken(c, u.row) && !taken(c - 1, u.row))
            return { name: u.name, unit: { col: u.col, row: u.row }, bare: { col: c, row: u.row } };
        return null;
      });
      const camera = () =>
        battle(page, (s) => {
          const { zoom, scrollX, scrollY } = s.cameras.main;
          return { zoom, scrollX, scrollY };
        });
      const start = await camera();
      const a = await tileOnScreen(page, spots.unit.col, spots.unit.row);
      const b = await tileOnScreen(page, spots.bare.col, spots.bare.row);
      const finger = await fingers(page);
      const details = () => battle(page, (s) => Boolean(s.unitDetailOverlay?.visible));
      const rested = () => battle(page, (s) => s._touchHoldTriggered);

      // Resting on the unit lights its range; its details open as the finger lifts.
      await finger.down(a);
      await expect.poll(rested).toBe(true);
      expect(await details()).toBe(false);
      await finger.up();
      await expect.poll(details).toBe(true);
      await battle(page, (s) => s.unitDetailOverlay.hide());
      await expect.poll(() => unitState(page, spots.name)).toMatchObject({ state: 'PLAYER_IDLE' });

      // Moving on instead carries it, however slowly the drag began.
      await finger.down(a);
      await expect.poll(rested).toBe(true);
      await finger.move(b);
      await finger.up();
      await expect
        .poll(() => unitState(page, spots.name))
        .toEqual({ ...spots.bare, state: 'UNIT_ACTION_MENU', solid: true });
      expect(await details()).toBe(false);
      await battleRail(page).getByRole('button', { name: 'Back', exact: true }).tap();
      await battleRail(page).getByRole('button', { name: 'Back', exact: true }).tap();
      await expect
        .poll(() => unitState(page, spots.name))
        .toEqual({ ...spots.unit, state: 'PLAYER_IDLE', solid: true });

      await finger.down(a);
      await finger.move({ x: a.x + 24, y: a.y - 24 });
      await expect.poll(() => battle(page, (s) => s._inputController.unitDrag.active)).toBe(true);
      const held = { x: a.x + 24, y: a.y - 24, id: 0 };
      await finger.down(held, { ...b, id: 1 });
      const apart = Math.hypot(b.x - held.x, b.y - held.y);
      const spread = (from, to) => to + ((to - from) * 60) / apart;
      await finger.move(held, { x: spread(held.x, b.x), y: spread(held.y, b.y), id: 1 });
      await finger.up(held);
      await finger.up();
      await expect
        .poll(() => unitState(page, spots.name))
        .toMatchObject({ ...spots.unit, solid: true });
      const zoomed = await camera();
      expect(zoomed.zoom).toBeGreaterThan(start.zoom);

      const ground = await tileOnScreen(page, spots.bare.col, spots.bare.row);
      const from = await camera();
      await finger.down(ground);
      await finger.move({ x: ground.x - 30, y: ground.y - 30 });
      await finger.up();
      const panned = await camera();
      expect([panned.scrollX, panned.scrollY]).not.toEqual([from.scrollX, from.scrollY]);
      expect(await unitState(page, spots.name)).toMatchObject(spots.unit);
      expect(errors).toEqual([]);
    });

    test('dropped on a foe it stands where the finger came over and asks first', async ({
      page,
    }) => {
      const errors = pageErrors(page);
      await quietSettings(page);
      await openDevBattle(page, { slot: null });
      // A foe put in the open with two free sides the unit can reach.
      const plan = await battle(page, (s) => {
        const u = s.playerUnits[0];
        const foe = s.enemyUnits[0];
        s.selectUnit(u);
        const free = (c, r) => {
          const entry = s.movementRange.get(`${c},${r}`);
          return Boolean(entry) && entry.stoppable !== false && !s.getUnitAt(c, r);
        };
        let found = null;
        for (let c = 1; c < s.grid.cols - 1 && !found; c++)
          for (let r = 1; r < s.grid.rows - 1 && !found; r++)
            if (free(c, r) && free(c, r - 1) && free(c - 1, r)) found = { col: c, row: r };
        s.deselectUnit();
        Object.assign(foe, found);
        s.updateUnitPosition(foe);
        s.updateEnemyVisibility?.();
        return {
          name: u.name,
          from: { col: u.col, row: u.row },
          foe: { ...found, name: foe.name },
          sides: [
            { col: found.col, row: found.row - 1 },
            { col: found.col - 1, row: found.row },
          ],
          hp: [u.currentHP, foe.currentHP],
        };
      });
      const forecast = () =>
        battle(
          page,
          (s, name) => {
            const u = s.playerUnits.find((p) => p.name === name);
            return {
              state: s.battleState,
              against: s.forecastTarget === s.enemyUnits[0],
              at: { col: u.col, row: u.row },
              hp: [u.currentHP, s.enemyUnits[0].currentHP],
            };
          },
          plan.name,
        );
      // The forecast's Cancel, then the rail's Back, as a player leaves an attack.
      const back = async () => {
        const forecastUp = (await forecast()).state === 'SHOWING_FORECAST';
        const root = forecastUp ? page.getByRole('dialog') : battleRail(page);
        const name = forecastUp ? 'Cancel' : 'Back';
        await root.getByRole('button', { name, exact: true }).tap({ timeout: 2000 });
      };
      for (const side of plan.sides) {
        await dragUnit(page, [plan.from, side, plan.foe]);
        await expect
          .poll(forecast)
          .toEqual({ state: 'SHOWING_FORECAST', against: true, at: side, hp: plan.hp });
        // Back out to the unit choosing its tile, the move taken back.
        await expect(async () => {
          if ((await unitState(page, plan.name)).state !== 'UNIT_SELECTED') await back();
          expect((await unitState(page, plan.name)).state).toBe('UNIT_SELECTED');
        }).toPass();
        expect(await unitState(page, plan.name)).toMatchObject(plan.from);
      }

      // A foe it already stands beside: the forecast, with no move at all.
      await battle(
        page,
        (s, { from }) => {
          const foe = s.enemyUnits[0];
          const beside = [
            [1, 0],
            [0, 1],
            [-1, 0],
            [0, -1],
          ]
            .map(([dc, dr]) => ({ col: from.col + dc, row: from.row + dr }))
            .find(({ col, row }) => s.movementRange.has(`${col},${row}`) && !s.getUnitAt(col, row));
          s.deselectUnit(); // its range was read with the foe elsewhere
          Object.assign(foe, beside);
          s.updateUnitPosition(foe);
        },
        plan,
      );
      const beside = await battle(page, (s) => ({
        col: s.enemyUnits[0].col,
        row: s.enemyUnits[0].row,
      }));
      await dragUnit(page, [plan.from, beside]);
      await expect
        .poll(forecast)
        .toEqual({ state: 'SHOWING_FORECAST', against: true, at: plan.from, hp: plan.hp });
      expect(errors).toEqual([]);
    });

    test('before turn 1 a drag swaps two units of the formation', async ({ page }) => {
      const errors = pageErrors(page);
      await quietSettings(page);
      await page.goto('/?devScene=battle&preset=combat_actions&seed=42&formation=1');
      await page.waitForFunction(
        () => window.__emblemRogueGame?.scene?.getScene('Battle')?._formation?.ready,
        null,
        { timeout: 30_000 },
      );
      const placed = () =>
        battle(page, (s) =>
          s._formation.units.slice(0, 2).map((u) => ({
            col: u.col,
            row: u.row,
            solid: u.graphic.alpha === 1,
          })),
        );
      const [first, second] = await placed();
      await dragUnit(page, [first, second]);
      await expect.poll(placed).toEqual([second, first]);
      expect(await battle(page, (s) => s._formation.heldUnit)).toBeNull();
      expect(errors).toEqual([]);
    });
  });
}
