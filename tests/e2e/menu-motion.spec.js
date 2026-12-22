// Menu motion (the UI polish review's item 7): one Reduce motion switch for every menu.
// The game's setting is mirrored onto <html> as `re-still` (utils/motionRoot.js), and every
// stylesheet asks that, never the device (tests/StillRootCss.test.js holds the CSS to it).
// Ways it can fail in a real browser, one assertion group each:
//   1. the root flag is missing at boot, or does not follow the Settings switch;
//   2. a menu still fades in (or its rows still stagger) with Reduce motion on;
//   3. the device's own preference overrides the game's switch (either way);
//   4. a saved choice is lost on reload (the flag is set before any menu draws);
//   5. a counting number hides its final text from readers, draws the count in the wrong
//      colour, or keeps counting under Reduce motion.
import { test, expect } from '@playwright/test';
import { waitForScene } from './helpers.js';

test.use({ viewport: { width: 844, height: 390 }, reducedMotion: 'no-preference' });

const rootStill = (page) =>
  page.evaluate(() => document.documentElement.classList.contains('re-still'));
const animationOf = (page, selector) =>
  page.evaluate((s) => {
    const el = document.querySelector(s);
    return el ? getComputedStyle(el).animationName : null;
  }, selector);

async function openTitle(page) {
  await page.goto('/?devScene=title');
  await waitForScene(page, 'Title');
}

async function openSettings(page) {
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Settings', exact: true });
  await expect(dialog).toBeVisible();
  return dialog;
}

test('the Settings switch stills every menu, and the game wins over the device', async ({
  page,
}) => {
  // Unsaved settings on the first load only: the reload below must read the saved choice.
  await page.addInitScript(() => {
    if (sessionStorage.getItem('menu-motion-fresh')) return;
    sessionStorage.setItem('menu-motion-fresh', '1');
    localStorage.removeItem('emblem_rogue_settings');
  });
  await openTitle(page);
  // 1. Unsaved, the setting follows the device: motion allowed.
  expect(await rootStill(page)).toBe(false);
  // The fresh profile's "new" badge breathes.
  expect(await animationOf(page, '.re-title-badge')).toBe('re-title-breathe');

  const settings = await openSettings(page);
  // A menu fades in (its shield, or the sheet itself when it fills the screen).
  const opener = await page.evaluate(() => {
    const el =
      document.querySelector('.re-modal-shield') || document.querySelector('.re-live-menu');
    return getComputedStyle(el).animationName;
  });
  expect(opener).toBe('re-menu-in');

  await settings.getByRole('button', { name: 'Reduce motion · Off', exact: true }).click();
  await expect(
    settings.getByRole('button', { name: 'Reduce motion · On', exact: true }),
  ).toBeVisible();
  expect(await rootStill(page)).toBe(true);
  // 2. The open menu and the title behind it stop at once.
  expect(
    await page.evaluate(() =>
      [...document.querySelectorAll('.re-modal-shield, .re-live-menu, .re-setting-item')].map(
        (el) => getComputedStyle(el).animationName,
      ),
    ),
  ).toEqual(expect.arrayContaining(['none']));
  expect(
    await page.evaluate(() =>
      [...document.querySelectorAll('.re-modal-shield, .re-live-menu, .re-setting-item')].every(
        (el) => getComputedStyle(el).animationName === 'none',
      ),
    ),
  ).toBe(true);
  expect(await animationOf(page, '.re-title-badge')).toBe('none');
  await page.keyboard.press('Escape');
  await expect(settings).toHaveCount(0);

  // A menu opened while still: no fade, no stagger.
  const again = await openSettings(page);
  expect(
    await page.evaluate(() =>
      [...document.querySelectorAll('.re-modal-shield, .re-live-menu, .re-setting-item')].every(
        (el) => getComputedStyle(el).animationName === 'none',
      ),
    ),
  ).toBe(true);
  await page.keyboard.press('Escape');
  await expect(again).toHaveCount(0);

  // 4. Saved: still on a reload, before any menu draws.
  await page.reload();
  await waitForScene(page, 'Title');
  expect(await rootStill(page)).toBe(true);

  // 3. The device asks for reduced motion, the player turned it back off: the game wins.
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const turned = await openSettings(page);
  await turned.getByRole('button', { name: 'Reduce motion · On', exact: true }).click();
  await expect(
    turned.getByRole('button', { name: 'Reduce motion · Off', exact: true }),
  ).toBeVisible();
  expect(await rootStill(page)).toBe(false);
  await page.keyboard.press('Escape');
  await expect(turned).toHaveCount(0);
  // The title opened still after the reload; it reads the setting again on its next frames.
  await expect.poll(() => animationOf(page, '.re-title-badge')).toBe('re-title-breathe');
});

test('a counting number keeps its final text and draws the count over it', async ({ page }) => {
  await page.addInitScript(() => localStorage.removeItem('emblem_rogue_settings'));
  await openTitle(page);
  const read = () =>
    page.evaluate(() => {
      const el = document.getElementById('count-probe');
      const after = getComputedStyle(el, '::after');
      return {
        text: el.textContent,
        counting: el.classList.contains('is-counting'),
        ink: getComputedStyle(el).color,
        overlay: after.content,
        overlayInk: after.color,
      };
    });
  const started = await page.evaluate(async () => {
    const { showCount } = await import('/src/ui/countUp.js');
    const el = document.createElement('span');
    el.id = 'count-probe';
    el.style.color = 'rgb(200, 40, 40)';
    el.style.font = '16px sans-serif';
    document.getElementById('game-wrapper').append(el);
    showCount(el, 100, { key: 'probe', format: (n) => `${n} G` });
    return showCount(el, 900, { key: 'probe', format: (n) => `${n} G`, durationMs: 4000 });
  });
  expect(started).toBe(true);
  await expect.poll(async () => (await read()).counting).toBe(true);
  const mid = await read();
  // 5. Readers and tests see the final value; the eye sees the count, in the number's colour.
  expect(mid.text).toBe('900 G');
  expect(mid.ink).toBe('rgba(0, 0, 0, 0)');
  expect(mid.overlayInk).toBe('rgb(200, 40, 40)');
  const shown = Number(/"(\d+) G"/.exec(mid.overlay)?.[1]);
  expect(shown).toBeGreaterThanOrEqual(100);
  expect(shown).toBeLessThan(900);
  await expect.poll(async () => (await read()).counting, { timeout: 8000 }).toBe(false);
  expect(await read()).toMatchObject({ text: '900 G', ink: 'rgb(200, 40, 40)', overlay: 'none' });

  // Under Reduce motion the number simply changes.
  const stillStarted = await page.evaluate(async () => {
    const { showCount } = await import('/src/ui/countUp.js');
    window.__emblemRogueGame.registry.get('settings').setReduceMotion(true);
    const el = document.getElementById('count-probe');
    return showCount(el, 50, { key: 'probe', format: (n) => `${n} G` });
  });
  expect(stillStarted).toBe(false);
  expect(await read()).toMatchObject({ text: '50 G', counting: false });
});
