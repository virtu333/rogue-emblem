// The films (docs/specs/films.md): the opening plays once at the first launch, The Far
// Side of the Glass once before the prologue or a first run that skips it, and the title's Films entry replays
// them. The files are stand-ins: a six second clip answered for both addresses.
import { readFileSync } from 'node:fs';
import { test, expect } from '@playwright/test';
import { skipAuth, waitForScene } from './helpers.js';

const clip = readFileSync(new URL('./fixtures/standin-film.webm', import.meta.url));
const player = (page) => page.locator('.film-player');

async function serveFilms(page) {
  await page.route('**/assets/films/*', (route) =>
    route.fulfill({ body: clip, contentType: 'video/webm' }),
  );
}

async function openTitle(page) {
  await page.goto('/?films=standin');
  await skipAuth(page);
  await waitForScene(page, 'Title');
}

/** The film is running: started by itself, or (sound refused) by the tap it asks for. */
async function startPlaying(page) {
  await expect(player(page)).toBeVisible();
  const started = () =>
    page.evaluate(() => document.querySelector('.film-player video')?.currentTime > 0.2);
  await expect
    .poll(async () => {
      const start = page.locator('.film-player-start');
      if (await start.isVisible()) await start.click();
      return started();
    })
    .toBe(true);
}

test('the opening plays to its end once, and never again by itself', async ({ page }) => {
  await serveFilms(page);
  await openTitle(page);
  await startPlaying(page);
  await expect(player(page)).toHaveCount(0, { timeout: 15_000 });
  await expect(page.locator('.re-title-btn[data-action="newGame"]')).toBeEnabled();

  await page.reload();
  await skipAuth(page);
  await waitForScene(page, 'Title');
  await expect(page.locator('.re-title-btn[data-action="films"]')).toBeVisible();
  await expect(player(page)).toHaveCount(0);
});

test('a film that cannot load leaves the title ready to play', async ({ page }) => {
  await page.route('**/assets/films/*', (route) => route.abort());
  await openTitle(page);
  await expect(player(page)).toHaveCount(0);
  await page.locator('.re-title-btn[data-action="films"]').click();
  await page.getByRole('button', { name: /Steal the Dawn/ }).click();
  await expect(page.getByText('The film could not be loaded')).toBeVisible();
});

test('Skip the prologue: The Far Side plays before the first run, then the run opens', async ({
  page,
}) => {
  await serveFilms(page);
  await openTitle(page);
  await startPlaying(page);
  await page.keyboard.press('Escape');
  await expect(player(page)).toHaveCount(0);

  // Not met yet, so the list does not name it.
  await page.locator('.re-title-btn[data-action="films"]').click();
  await expect(page.getByRole('button', { name: /Steal the Dawn/ })).toBeVisible();
  await expect(page.getByRole('button', { name: /Far Side/ })).toHaveCount(0);
  await page.keyboard.press('Escape');

  await page.locator('.re-title-btn[data-action="newGame"]').click();
  await page.getByRole('button', { name: /^Skip/ }).click();
  await startPlaying(page);
  await expect(player(page)).toHaveAttribute('aria-label', 'The Far Side of the Glass');
  await page.mouse.move(200, 200); // brings the faded button back
  await page.locator('.film-player-skip').click();
  await waitForScene(page, 'NodeMap');
  await expect(player(page)).toHaveCount(0);
  const seen = await page.evaluate(() => localStorage.getItem('emblem_rogue_films_seen'));
  expect(JSON.parse(seen)).toEqual(['opening', 'farSide']);
});

test('Play the Prologue: The Far Side plays first, then the first chapter opens', async ({
  page,
}) => {
  await serveFilms(page);
  await openTitle(page);
  await startPlaying(page);
  await page.keyboard.press('Escape');
  await expect(player(page)).toHaveCount(0);

  await page.locator('.re-title-btn[data-action="newGame"]').click();
  await page.getByRole('button', { name: /^Play the Prologue/ }).click();
  await startPlaying(page);
  await expect(player(page)).toHaveAttribute('aria-label', 'The Far Side of the Glass');
  await page.keyboard.press('Escape');
  await waitForScene(page, 'Battle');
  await expect(player(page)).toHaveCount(0);
});

test('without shipped films nothing plays and nothing is listed', async ({ page }) => {
  await page.goto('/?films=off');
  await skipAuth(page);
  await waitForScene(page, 'Title');
  await expect(player(page)).toHaveCount(0);
  await expect(page.locator('.re-title-btn[data-action="films"]')).toHaveCount(0);
});
