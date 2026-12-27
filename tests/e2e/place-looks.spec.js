import { test, expect, devices } from '@playwright/test';
import { keepAtmosphere } from './helpers.js';

// The two places from the opening film, in real battles (docs/specs/place-looks.md): the
// Lieutenant's battle on the mirror lake and Forest Ambush red in Act III. What only a browser
// shows: the look reaches the painter, the mood, the weather, the ground and the words, and
// reflections keep to the units the player can see through a move, a rewind and fog.
const { defaultBrowserType: _engine, ...PHONE } = devices['iPhone 13'];
test.use({ ...PHONE, deviceScaleFactor: 1 });
// Each test boots a battle and plays in it.
test.describe.configure({ timeout: 120_000 });
test.beforeEach(async ({ page }) => {
  await keepAtmosphere(page);
  await page.addInitScript(() =>
    localStorage.setItem(
      'emblem_rogue_settings',
      JSON.stringify({ musicVolume: 0, sfxVolume: 0, hints: false, battleSpeed: 'instant' }),
    ),
  );
});

async function boot(page, query) {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(`/?devScene=battle&preset=battle_smoke&seed=7&${query}`);
  // Through the formation and whatever is said before the battle, as a player taps through.
  await page.waitForFunction(
    () => {
      const s = window.__emblemRogueGame?.scene?.getScene?.('Battle');
      if (!s?.grid) return false;
      if (s.battleState === 'DEPLOY_POSITIONING' && s._formation?.ready) {
        s._formation.autoPlace();
        s._formation.start();
      }
      const skip = [...document.querySelectorAll('button')].find(
        (b) =>
          /skip conversation|^skip$|^continue$|^begin$/i.test(
            (b.getAttribute('aria-label') || b.textContent || '').trim(),
          ) && b.getClientRects().length,
      );
      skip?.click();
      return s.battleState === 'PLAYER_IDLE' && s._battlefieldTerrain?.painted === true;
    },
    null,
    { timeout: 60_000, polling: 250 },
  );
  return errors;
}

const reflections = (page) =>
  page.evaluate(() => {
    const s = window.__emblemRogueGame.scene.getScene('Battle');
    const drawn = [...s._unitReflections.units].filter(([, r]) => r.image?.visible);
    return {
      failed: s._unitReflections.failed,
      drawn: drawn.map(([u]) => u.battleEntityId).sort(),
      seen: [...s.playerUnits, ...s.enemyUnits]
        .filter((u) => u.graphic.visible)
        .map((u) => u.battleEntityId)
        .sort(),
    };
  });

/** Every unit the player sees has a reflection, and no other unit has one. */
async function expectReflectionsMatch(page, count) {
  await expect
    .poll(async () => {
      const r = await reflections(page);
      return !r.failed && r.seen.length === count && r.drawn.join() === r.seen.join();
    })
    .toBe(true);
}

test('the Lieutenant is fought on the mirror lake', async ({ page }) => {
  const errors = await boot(page, 'setPiece=the_glass&act=5&difficulty=dusk');
  const units = await page.evaluate(async () => {
    const s = window.__emblemRogueGame.scene.getScene('Battle');
    const { getMetaKey, setActiveSlot } = await import('/src/engine/SlotManager.js');
    const meta = s.registry.get('meta');
    meta.storageKey = getMetaKey(1);
    meta._save();
    s.registry.set('activeSlot', 1);
    setActiveSlot(1);
    s.runManager.visionChargesRemaining = 3;
    s._captureSuspendCheckpoint({ session: s._battleSession });
    return s.playerUnits.length + s.enemyUnits.length;
  });
  expect(units).toBeGreaterThan(8);
  expect(
    await page.evaluate(() => {
      const s = window.__emblemRogueGame.scene.getScene('Battle');
      return {
        mood: s._atmosphere.state.gradeKey,
        shadows: Boolean(s._unitShadows),
        ground: s.grid.getTerrainAt(s.playerUnits[0].col, s.playerUnits[0].row).name,
      };
    }),
  ).toEqual({ mood: 'mirror', shadows: false, ground: 'Floor' });
  await expectReflectionsMatch(page, units);

  // A move: the tile reads as water, and the reflection arrives with the unit.
  const x = () =>
    page.evaluate(() => {
      const s = window.__emblemRogueGame.scene.getScene('Battle');
      const u = s.playerUnits.find((p) => p.name === 'Edric');
      const image = s._unitReflections.units.get(u)?.image;
      return { off: Math.round(image.y - u.graphic.y), at: `${u.col},${u.row}` };
    });
  const before = await x();
  await page.evaluate(() => {
    const s = window.__emblemRogueGame.scene.getScene('Battle');
    const u = s.playerUnits.find((p) => p.name === 'Edric');
    s.selectUnit(u);
    const [col, row] = [...s.movementRange.entries()]
      .filter(([, e]) => e.stoppable !== false)
      .map(([k]) => k.split(',').map(Number))
      .filter(([c, r]) => !s.getUnitAt(c, r) && s.grid.getTerrainAt(c, r).name === 'Floor')
      .at(-1);
    s._mobileTerrainFocus = { col, row };
    s.moveUnit(u, col, row);
  });
  await page.waitForFunction(
    () => window.__emblemRogueGame.scene.getScene('Battle').battleState === 'UNIT_ACTION_MENU',
  );
  await expect(page.locator('.mb-terrain strong')).toHaveText('Still water');
  await expect.poll(async () => (await x()).off).toBe(before.off);
  expect((await x()).at).not.toBe(before.at);

  // A rewind rebuilds the units; fog hides foes. Neither leaves a reflection behind.
  expect(
    await page.evaluate(() =>
      window.__emblemRogueGame.scene.getScene('Battle').executeVisionRewind(),
    ),
  ).toBe(true);
  await expectReflectionsMatch(page, units);
  expect((await x()).at).toBe(before.at);
  const seen = await page.evaluate(() => {
    const s = window.__emblemRogueGame.scene.getScene('Battle');
    s.grid.fogEnabled = true;
    s.grid.updateFogOfWar(s.playerUnits);
    s.updateEnemyVisibility();
    return [...s.playerUnits, ...s.enemyUnits].filter((u) => u.graphic.visible).length;
  });
  expect(seen).toBeLessThan(units);
  await expectReflectionsMatch(page, seen);
  expect(errors).toEqual([]);
});

test('Forest Ambush is red in Act III and rainy green in Act II', async ({ page }) => {
  const read = () =>
    page.evaluate(() => {
      const s = window.__emblemRogueGame.scene.getScene('Battle');
      return {
        mood: s._atmosphere.state.gradeKey,
        darknessLayer: Boolean(s._atmosphere.light),
        shadows: Boolean(s._unitShadows),
        reflections: Boolean(s._unitReflections),
        rulesBiome: s.battleConfig.biome,
        weather: s._weather.kind,
        falling: Boolean(s._weather.field),
      };
    });
  const errors = await boot(page, 'template=forest_ambush&act=3');
  const red = await read();
  expect(red).toMatchObject({
    mood: 'crimson',
    darknessLayer: false,
    shadows: true,
    reflections: false,
  });
  await expect
    .poll(async () => {
      const { weather, falling } = await read();
      return falling && weather;
    })
    .toBe('leaves');
  await boot(page, 'template=forest_ambush&act=2');
  const green = await read();
  expect(green.mood).toBe('act2');
  expect(green.weather).toBe('rain');
  expect(green.rulesBiome).toBe(red.rulesBiome);
  expect(errors).toEqual([]);
});
