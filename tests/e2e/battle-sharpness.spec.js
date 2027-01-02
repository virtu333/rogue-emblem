// The battle draws more pixels than its layout counts (utils/canvasDensity.js). CI's
// software renderer keeps the layout's size, so ?renderScale pins the density here: the
// picture must stay where it was, whole, with the colour grade on, and a tap must still
// land on the tile under the finger. That renderer pays for every pixel (a frame at 1.6
// costs it 2.6 times one at 1), so a battle opens at 1 and only then goes to SHARP: a
// buffer left at the layout's size still moves the picture by far more than the limit.
import { test, expect } from '@playwright/test';
import { keepAtmosphere } from './helpers.js';
import {
  PORTRAIT_PHONES,
  moveAndWait,
  openDevBattle,
  pageErrors,
  phone,
  quietSettings,
  tileOnScreen,
} from './portraitHelpers.js';

const SHARP = 1.25;

const canvasSize = (page) =>
  page.evaluate(() => {
    const { canvas, scale } = window.__emblemRogueGame;
    const grade = scale.game.scene.getScene('Battle').cameras.main.postPipelines[0];
    return {
      layout: [scale.width, scale.height],
      drawn: [canvas.width, canvas.height],
      graded: grade && [grade.renderTargets[0].width, grade.renderTargets[0].height],
    };
  });

/** Change the density under the same battle, as a resize would. */
const pin = (page, density) =>
  page.evaluate((density) => {
    const url = new URL(location.href);
    url.searchParams.set('renderScale', density);
    history.replaceState(null, '', url);
    window.__emblemRogueGame.scene.getScene('Battle')._canvasDensity.refresh();
    return new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
  }, density);

/** The largest difference (0-255) between two pictures on a coarse grid of averages. */
async function difference(page, a, b) {
  return page.evaluate(
    async (shots) => {
      const [x, y] = await Promise.all(
        shots.map(async (shot) => {
          const image = new Image();
          image.src = `data:image/png;base64,${shot}`;
          await image.decode();
          const canvas = new OffscreenCanvas(24, 24);
          const ctx = canvas.getContext('2d');
          ctx.imageSmoothingQuality = 'high';
          ctx.drawImage(image, 0, 0, 24, 24);
          return ctx.getImageData(0, 0, 24, 24).data;
        }),
      );
      return x.reduce((most, value, i) => Math.max(most, Math.abs(value - y[i])), 0);
    },
    [a, b].map((shot) => shot.toString('base64')),
  );
}

/** Draw the lanterns and the Danger area into their textures again, as a move does. */
const stampAgain = (page) =>
  page.evaluate(() => {
    const battle = window.__emblemRogueGame.scene.getScene('Battle');
    battle._atmosphere.light.invalidate();
    battle.refreshVisibleDangerZone();
    return new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
  });

async function sameAtEveryDensity(page, { limit = 16, redraw = async () => {} } = {}) {
  const canvas = page.locator('#game-container canvas');
  const plain = await canvasSize(page);
  expect(plain.drawn).toEqual(plain.layout);
  // The turn's band is a page element over the canvas: it must be in neither picture.
  await expect(page.locator('.ce-phase')).toHaveCount(0);
  const before = await canvas.screenshot();
  await pin(page, SHARP);
  await redraw(page);
  const sharp = await canvasSize(page);
  expect(sharp.layout).toEqual(plain.layout);
  expect(sharp.drawn).toEqual(plain.layout.map((side) => Math.round(side * SHARP)));
  expect(sharp.graded).toEqual(sharp.drawn);
  const after = await canvas.screenshot();
  expect(await difference(page, before, after)).toBeLessThan(limit);
}

test.beforeEach(async ({ page }) => {
  await keepAtmosphere(page);
  await quietSettings(page, { atmosphere: 'full', reduceMotion: true });
});

test.describe('on an upright phone', () => {
  test.use(phone(PORTRAIT_PHONES[1]));

  test('the battle keeps its place, and taps land where they look', async ({ page }) => {
    test.slow(); // boot, two pictures and a move, with the lighting on
    const errors = pageErrors(page);
    await openDevBattle(page, { slot: null, query: '&renderScale=1' });
    const name = await page.evaluate(
      () => window.__emblemRogueGame.scene.getScene('Battle').playerUnits[0].name,
    );
    await sameAtEveryDensity(page);
    const [col, row] = await moveAndWait(page, name);
    const unit = await page.evaluate((name) => {
      const b = window.__emblemRogueGame.scene.getScene('Battle');
      const u = b.playerUnits.find((x) => x.name === name);
      return [u.col, u.row];
    }, name);
    expect(unit).toEqual([col, row]);
    expect(errors).toEqual([]);
  });
});

test.describe('on a desktop', () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  test('the battle keeps its place, and the canvas is handed back after it', async ({ page }) => {
    test.slow(); // boot, two pictures and a change of scene, with the lighting on
    const errors = pageErrors(page);
    await openDevBattle(page, { slot: null, query: '&renderScale=1' });
    await sameAtEveryDensity(page);
    const at = await page.evaluate(() => {
      const [u] = window.__emblemRogueGame.scene.getScene('Battle').playerUnits;
      return { name: u.name, col: u.col, row: u.row };
    });
    const point = await tileOnScreen(page, at.col, at.row);
    await page.mouse.click(point.x, point.y);
    await expect
      .poll(() =>
        page.evaluate(
          () => window.__emblemRogueGame.scene.getScene('Battle').selectedUnit?.name ?? null,
        ),
      )
      .toBe(at.name);
    await page.evaluate(() => {
      const game = window.__emblemRogueGame;
      game.scene.getScene('Battle').scene.start('Title', { gameData: null });
    });
    await expect.poll(() => page.evaluate(() => window.__emblemRogueGame.canvas.width)).toBe(640);
    expect(errors).toEqual([]);
  });

  // Anything drawn into a texture first (lanterns, cloud shadows, the Danger area) once left
  // the map black, or its light and its warning on the wrong tiles.
  test('a night battle keeps its map, its light and its Danger area', async ({ page }) => {
    test.slow(); // boot and two pictures, with the lighting on
    const errors = pageErrors(page);
    await openDevBattle(page, { slot: null, query: '&renderScale=1&timeOfDay=night' });
    const shown = await page.evaluate(() => {
      const battle = window.__emblemRogueGame.scene.getScene('Battle');
      battle.togglePersistentDanger();
      return { night: Boolean(battle._atmosphere.light?.light), danger: battle.dangerZone.visible };
    });
    expect(shown).toEqual({ night: true, danger: true });
    await stampAgain(page);
    // The Danger area's fine hatching shifts a little under SHARP; a wrong tile is far more.
    await sameAtEveryDensity(page, { limit: 32, redraw: stampAgain });
    expect(errors).toEqual([]);
  });
});
