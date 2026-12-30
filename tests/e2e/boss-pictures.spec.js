// The living pictures around a boss battle in the real game (ui/BossPictures.js,
// docs/specs/living-pictures.md). When each plays is held by tests/BossPictures.test.js; what
// only a browser shows is here:
//   - the picture is painted, over the whole screen (the phone's rail too), under the card and
//     the dialogue, and gone when the battle begins;
//   - it follows a phone turned while it is up;
//   - after his fall it stays until the run's end card has the screen, and never past it;
//   - plates that can't be had, or code whose download never answers: his card over the map,
//     with his bust, as ever.
import { test, expect } from '@playwright/test';
import { battleIdle, phone, quietSettings } from './portraitHelpers.js';

test.setTimeout(120_000);
test.use(phone({ width: 390, height: 844 }));

async function openBoss(page, query) {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await quietSettings(page);
  await page.goto(`/?devScene=battle&preset=late_act&seed=42&descent=1&devNode=boss&${query}`);
  // (This preset's army is three: no deploy screen, the battle opens at once.)
  return errors;
}

const picture = (page) => page.locator('.ce-picture-layer');
const canvas = (page) => page.locator('.ce-picture-stage canvas');
const stageReady = (page) => page.locator('.ce-picture-stage.re-keyart-ready');

/** The picture is painted (not one flat color) and covers the screen. */
async function expectPainted(page) {
  await expect(stageReady(page)).toBeVisible({ timeout: 30_000 });
  await expect
    .poll(() =>
      canvas(page).evaluate((el) => {
        const { width, height } = el;
        const { data } = el.getContext('2d').getImageData(0, 0, width, height);
        const colors = new Set();
        for (let i = 0; i < data.length; i += 4 * 997)
          colors.add((data[i] << 16) | (data[i + 1] << 8) | data[i + 2]);
        return colors.size;
      }),
    )
    .toBeGreaterThan(20);
  const box = await canvas(page).boundingBox();
  const { width, height } = page.viewportSize();
  expect(box.x).toBeLessThanOrEqual(0);
  expect(box.y).toBeLessThanOrEqual(0);
  expect(box.x + box.width).toBeGreaterThanOrEqual(width);
  expect(box.y + box.height).toBeGreaterThanOrEqual(height);
  // It is what a finger would touch, wherever the rail or the map is under it.
  for (const [x, y] of [[8, 60], [width - 12, height / 2], [width / 2, height - 40]]) // prettier-ignore
    expect(
      await page.evaluate(
        ([px, py]) => Boolean(document.elementFromPoint(px, py)?.closest('.ce-picture-layer')),
        [x, y],
      ),
      `${x},${y}`,
    ).toBe(true);
}
/** Tap past the wordless moment (a tap in its first instant is the last press's own). */
async function passMoment(page) {
  await expect(picture(page)).toHaveClass(/is-blocking/);
  await expect(async () => {
    await page.touchscreen.tap(195, 200);
    await expect(picture(page)).not.toHaveClass(/is-blocking/, { timeout: 400 });
  }).toPass({ timeout: 15_000 });
}
const line = (page) => page.locator('.re-dialogue p');
/** Leave a conversation: skip it, or, where there is only one line, go on. */
const passTalk = (page) =>
  page
    .getByRole('button', { name: /^(Skip conversation|Continue)$/ })
    .first()
    .tap();

test('the Lieutenant is met among his mirrors, and they break when he falls', async ({ page }) => {
  const errors = await openBoss(page, 'difficulty=dusk');
  await expectPainted(page);
  // Turned while it is up: the other plates, over the other screen; and back.
  await page.setViewportSize({ width: 844, height: 390 });
  await expect.poll(() => canvas(page).evaluate((el) => el.width > el.height)).toBe(true);
  await expectPainted(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await expect.poll(() => canvas(page).evaluate((el) => el.height > el.width)).toBe(true);
  if (await page.locator('.ce-picture-layer.is-blocking').count()) await passMoment(page);

  // His name lies over it, across the whole screen and without his bust: he is right there.
  const card = page.locator('.ce-boss-layer');
  await expect(card.locator('.ce-boss-name')).toHaveText('The Lieutenant');
  expect((await card.boundingBox()).width).toBe(390);
  await expect(card.locator('.ce-boss-portrait')).toBeHidden();
  await expect(line(page)).toBeVisible({ timeout: 20_000 });
  await expect(picture(page)).toBeVisible();
  await passTalk(page);
  await expect(picture(page)).toHaveCount(0);
  await battleIdle(page);

  // The end of a Dusk run: the picture hands over to the run's end card.
  await page.evaluate(() => {
    const b = window.__emblemRogueGame.scene.getScene('Battle');
    b.enemyUnits.find((u) => u.isBoss).currentHP = 0;
    // The picture must never be gone while the battle still has the screen.
    window.__bare = false;
    const watch = setInterval(() => {
      const up = document.querySelector('.ce-picture-layer');
      if (up) window.__pictureSeen = true;
      if (window.__sceneState?.activeScene !== 'Battle') clearInterval(watch);
      else if (window.__pictureSeen && !up) window.__bare = true;
    }, 30);
    b.onVictory();
  });
  await expectPainted(page);
  await passMoment(page);
  await expect(line(page)).toBeVisible();
  await passTalk(page);
  await passMoment(page);
  await page.waitForFunction(() => window.__sceneState?.activeScene === 'RunComplete', null, {
    timeout: 30_000,
  });
  await expect(page.locator('.ce-runend-word')).toBeVisible({ timeout: 20_000 });
  await expect(picture(page)).toHaveCount(0);
  expect(await page.evaluate(() => window.__bare)).toBe(false);
  expect(errors).toEqual([]);
});

test('the thing below is its own card: it opens, and the army speaks', async ({ page }) => {
  const errors = await openBoss(page, 'difficulty=hard&rite=12');
  await expect(page.locator('.ce-picture-layer--eye')).toBeVisible({ timeout: 30_000 });
  await expectPainted(page);
  await passMoment(page);
  await expect(line(page)).toBeVisible();
  await expect(line(page)).toHaveText(/\w/); // not the silence that stands for it unseen
  await expect(page.locator('.ce-boss-layer')).toHaveCount(0);
  await passTalk(page);
  await expect(picture(page)).toHaveCount(0);
  await battleIdle(page);
  expect(errors).toEqual([]);
});

test('without its plates the battle opens on his card over the map', async ({ page }) => {
  await page.route('**/moments/mirrors/**', (route) => route.abort());
  const errors = await openBoss(page, 'difficulty=dusk');
  const card = page.locator('.ce-boss-layer');
  await expect(card.locator('.ce-boss-portrait')).toBeVisible({ timeout: 30_000 });
  await expect(picture(page)).toHaveCount(0);
  await expect(line(page)).toBeVisible({ timeout: 20_000 });
  await passTalk(page);
  await battleIdle(page);
  expect(errors).toEqual([]);
});

test('a picture whose code never finishes downloading holds nothing up', async ({ page }) => {
  let held = 0;
  // Never answered: neither loaded nor refused, as a stalled connection leaves it.
  await page.route(/bossPictureKinds/, () => {
    held++;
  });
  const errors = await openBoss(page, 'difficulty=dusk');
  await expect(page.locator('.ce-boss-layer .ce-boss-portrait')).toBeVisible({ timeout: 30_000 });
  expect(held).toBe(1);
  await expect(picture(page)).toHaveCount(0);
  await expect(line(page)).toBeVisible({ timeout: 20_000 });
  await passTalk(page);
  await battleIdle(page);
  expect(errors).toEqual([]);
});
