// P1, "Banner at Dawn", on a phone: the title promotes the prologue (a fresh device's
// item starts the prologue run), the guided steps gate the first select and the move to
// the Fort, and everything the chapter says is said in one place, one short line at a
// time: the guide strip, or a line in the open forecast's own notes. Nothing stops play and
// nothing else pops up over the map. A tip marks the slot's hint only once read, and
// victory takes the run on to its route map while recording only the lessons read. The
// Guidance setting thins it: Light drops the tips, Off the guided steps too.
import { test, expect, devices } from '@playwright/test';
import { skipPrologueOpening, waitForScene } from './helpers.js';
test.use({ ...devices['iPhone SE'], viewport: { width: 667, height: 375 } });
test.setTimeout(120000);
async function tapTile(page, col, row) {
  const p = await page.evaluate(
    ({ col, row }) => {
      const s = window.__emblemRogueGame.scene.getScene('Battle'),
        w = s.grid.gridToPixel(col, row),
        p = s._worldToScreen(w.x, w.y),
        r = s.game.canvas.getBoundingClientRect();
      return {
        x: r.x + (p.x * r.width) / s.scale.width,
        y: r.y + (p.y * r.height) / s.scale.height,
      };
    },
    { col, row },
  );
  await page.touchscreen.tap(p.x, p.y);
}
/** Put a foe beside Edric and open his forecast against it. */
async function openForecast(page, target) {
  await page.evaluate((id) => {
    const s = window.__emblemRogueGame.scene.getScene('Battle'),
      attacker = s.playerUnits[0],
      d = s.enemyUnits.find((u) => u.authoredId === id);
    s.hideForecast();
    s.hideActionMenu();
    d.col = attacker.col + 1;
    d.row = attacker.row;
    void s.showForecast(attacker, d);
  }, target);
  const forecast = page.getByRole('dialog', { name: 'Combat forecast', exact: true });
  await expect(forecast).toBeVisible();
  return forecast;
}
test('a fresh prologue says one short thing at a time, in the guide strip or the forecast, and never stops play', async ({
  page,
}, info) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/?mobilePreview=1&battleLab=1');
  await waitForScene(page, 'Title');
  // The title is DOM: the promoted prologue leads the run column with its subtitle
  // inside the same 44px+ tap target.
  const prologue = page.getByRole('button', { name: /^Prologue/ });
  await expect(prologue).toBeVisible();
  await expect(prologue).toHaveClass(/is-primary/);
  await expect(prologue.locator('.re-title-subtext')).toHaveText('Start here');
  const fits = await prologue.evaluate((b) => {
    const box = b.getBoundingClientRect();
    return (
      [...b.querySelectorAll('span')].every((s) => {
        const r = s.getBoundingClientRect();
        return (
          r.left >= box.left && r.right <= box.right && r.top >= box.top && r.bottom <= box.bottom
        );
      }) && box.height >= 44
    );
  });
  if (!fits) throw new Error('Prologue recommendation must fit its tap target');
  await prologue.tap();
  await waitForScene(page, 'Battle');
  await skipPrologueOpening(page);
  // The other voices the prologue once had: a modal note and a note beside the map.
  const otherVoices = page.locator('.re-tutorial-note, .re-guide');
  const coach = page.getByRole('region', { name: 'Prologue guide', exact: true });
  await expect(coach).toBeVisible({ timeout: 15000 });
  await expect(coach.locator('.re-coach-goal')).toHaveText('Tap Edric');
  await expect(coach.locator('.re-coach-detail')).toBeHidden();
  // One control, and it only folds the strip: the ways out are the pause menu's.
  await expect(coach.getByRole('button')).toHaveText(['Hide']);
  expect(
    await page.evaluate(() => window.__emblemRogueGame.scene.getScene('Battle').runManager?.mode),
  ).toBe('prologue');
  await page.waitForFunction(() => {
    const s = window.__emblemRogueGame.scene.getScene('Battle');
    return s._prologue?.gate?.kind === 'select' && s.battleState === 'PLAYER_IDLE';
  });
  // Edric is the only unit to select; the right tap moves the goal to the Fort, and a
  // tap on any other tile is a nudge in the strip.
  await tapTile(page, 0, 2);
  await expect(coach.locator('.re-coach-goal')).toHaveText('Move onto the Fort');
  await expect(coach.locator('.re-coach-detail')).toHaveText('Cover: less damage, harder to hit.');
  await tapTile(page, 2, 2);
  await expect(coach.locator('.re-coach-nudge')).toHaveText('Move Edric to the gold-framed Fort.');
  await expect(coach.locator('.re-coach-detail')).toBeHidden(); // in its place, not under it
  await tapTile(page, 3, 2);
  // On the Fort: the next tap, and the rail live underneath.
  await expect(coach.locator('.re-coach-goal')).toHaveText('Choose Attack');
  await page.waitForFunction(
    () => !window.__emblemRogueGame.scene.getScene('Battle')._prologue.isGateActive(),
  );
  await expect(page.locator('.mobile-battle-hud')).toBeVisible();
  expect(await page.locator('.mobile-battle-hud').evaluate((e) => e.inert)).toBe(false);
  await expect(otherVoices).toHaveCount(0);
  await page.screenshot({ path: info.outputPath('fort.png') });
  const hintSeen = (id) =>
    page.evaluate((hint) => window.__emblemRogueGame.registry.get('hints').hasSeen(hint), id);

  // The first forecast opens on HP, damage and Hit, with one line: why the sword does well
  // here. The buttons work at once.
  const forecast = await openForecast(page, 'a');
  await expect(forecast).toContainText('Swords beat axes, axes beat lances, lances beat swords.');
  const stats = () =>
    forecast
      .locator('.mb-forecast-side')
      .first()
      .locator('.mb-stats > div:visible dt')
      .allInnerTexts();
  expect(await stats()).toEqual(['Damage', 'Hit']);
  expect(await forecast.locator('..').evaluate((e) => e.inert)).toBe(false);
  await expect(otherVoices).toHaveCount(0);
  await page.screenshot({ path: info.outputPath('forecast.png') });
  // The rest is one press away, and one press back.
  await forecast.getByRole('button', { name: 'More numbers', exact: true }).tap();
  expect(await stats()).toEqual(['Damage', 'Hit', 'Crit', 'AS']);
  await forecast.getByRole('button', { name: 'Fewer numbers', exact: true }).tap();
  expect(await stats()).toEqual(['Damage', 'Hit']);
  // Read when the player cancels (or confirms), never when merely shown.
  expect(await hintSeen('battle_triangle')).toBe(false);
  await forecast.getByRole('button', { name: 'Back', exact: true }).tap();
  await expect.poll(() => hintSeen('battle_triangle')).toBe(true);

  // The win says the other thing a player of similar games would get wrong.
  await page.evaluate(() => {
    window.__emblemRogueGame.scene.getScene('Battle').onVictory();
  });
  // A tooltip under the rail's uses count, not another part of the result line.
  const tip = page.locator('.ce-tip');
  await expect(tip).toHaveText('Weapon uses refill after every battle.');
  await expect(tip).toHaveClass(/has-anchor/);
  await expect(page.locator('.ce-band-sub')).not.toContainText('refill');
  const [count, box] = await Promise.all([
    page.locator('.mobile-battle-hud .mb-uses').boundingBox(),
    tip.boundingBox(),
  ]);
  expect(box.y).toBeGreaterThanOrEqual(count.y + count.height);
  expect(box.y - (count.y + count.height)).toBeLessThan(16);
  expect(box.x).toBeLessThan(count.x + count.width / 2);
  expect(box.x + box.width).toBeGreaterThan(count.x + count.width / 2);
  // Gaspar rides in: two lines, then the run goes on to its route map (no handoff).
  const edricLine = page.getByRole('dialog', { name: 'Edric', exact: true });
  await expect(tip).toHaveCount(0); // It leaves with its band.
  await expect(edricLine).toContainText('You swore you were done with saddles.');
  await edricLine.getByRole('button', { name: 'Continue', exact: true }).tap();
  const gasparLine = page.getByRole('dialog', { name: 'Gaspar', exact: true });
  await expect(gasparLine).toContainText('The saddle was not consulted.');
  await gasparLine.getByRole('button', { name: 'Continue', exact: true }).tap();
  // His first pick: each card says what it does in one line, and there is nothing to dismiss.
  const rewards = page.getByRole('dialog', { name: 'Battle rewards', exact: true });
  await expect(rewards).toContainText('Choose one for Edric');
  await expect(rewards.locator('.reward-card')).toHaveCount(3);
  await expect(rewards).toContainText('One strike in three does triple damage.');
  await rewards.locator('[data-focus="claim"]').tap();
  await waitForScene(page, 'NodeMap');
  // One node to tap, so the route map opens without its first-visit note.
  await expect(page.locator('.re-node.is-live')).toHaveCount(1);
  await expect(page.getByRole('dialog')).toHaveCount(0);
  const taught = await page.evaluate(() =>
    JSON.parse(localStorage.getItem('emblem_rogue_tutorial_lessons')),
  );
  // Only what was read: the forecasts here were looked at, never committed.
  expect(taught.sort()).toEqual(['battle_first_turn', 'battle_triangle']);
  const meta = await page.evaluate(() =>
    JSON.parse(localStorage.getItem('emblem_rogue_slot_1_meta')),
  );
  expect(meta.prologue).toMatchObject({
    state: 'in_progress',
    chaptersCompleted: ['p1_banner_at_dawn'],
    practised: [],
  });
  expect(meta.runsStarted).toBe(0);
  expect(errors).toEqual([]);
});

/** A fresh device with a stored Guidance preference, on the prologue run's P1. */
async function openPrologueWithGuidance(page, guidance) {
  await page.addInitScript((level) => {
    localStorage.setItem(
      'emblem_rogue_settings',
      JSON.stringify({ musicVolume: 0, sfxVolume: 0, hints: level !== 'off', guidance: level }),
    );
  }, guidance);
  await page.goto('/?mobilePreview=1&battleLab=1');
  await waitForScene(page, 'Title');
  await page.getByRole('button', { name: /^Prologue/ }).tap();
  await waitForScene(page, 'Battle');
  await skipPrologueOpening(page);
  await page.waitForFunction(() => {
    const s = window.__emblemRogueGame.scene.getScene('Battle');
    return Boolean(s._prologue) && s.battleState === 'PLAYER_IDLE' && !s.isStoryInputLocked();
  });
}

const TRIANGLE = 'Swords beat axes';

test('Guidance Off: the prologue plays without its tips or guided steps; the story stays', async ({
  page,
}) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await openPrologueWithGuidance(page, 'off');
  const coach = page.getByRole('region', { name: 'Prologue guide', exact: true });
  // No guided step: any unit, any tile, no correction, no goal.
  expect(
    await page.evaluate(() =>
      window.__emblemRogueGame.scene.getScene('Battle')._prologue.isGateActive(),
    ),
  ).toBe(false);
  await expect(coach).toBeHidden();
  await tapTile(page, 0, 2);
  await tapTile(page, 3, 2);
  await page.waitForFunction(() => {
    const e = window.__emblemRogueGame.scene.getScene('Battle').playerUnits[0];
    return e.col === 3 && e.row === 2;
  });
  // No guided ring was drawn (on Edric, on the Fort): nothing would ever clear it.
  expect(
    await page.evaluate(
      () => window.__emblemRogueGame.scene.getScene('Battle')._prologue.markers.length,
    ),
  ).toBe(0);
  const forecast = await openForecast(page, 'a');
  await expect(forecast).not.toContainText(TRIANGLE);
  // A player who turned the tips down knows the genre: the whole forecast, no button.
  await expect(forecast.getByRole('button', { name: 'More numbers' })).toHaveCount(0);
  await expect(forecast.locator('.mb-stats > div').nth(2)).toBeVisible();
  await expect(page.locator('.re-tutorial-note, .re-guide')).toHaveCount(0);
  expect(
    await page.evaluate(() =>
      window.__emblemRogueGame.registry.get('hints').hasSeen('battle_forecast'),
    ),
  ).toBe(false);
  expect(errors).toEqual([]);
});

test('Guidance Light: the guided steps stay, the tips do not', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await openPrologueWithGuidance(page, 'light');
  const coach = page.getByRole('region', { name: 'Prologue guide', exact: true });
  await expect(coach.locator('.re-coach-goal')).toHaveText('Tap Edric');
  await tapTile(page, 0, 2);
  await expect(coach.locator('.re-coach-goal')).toHaveText('Move onto the Fort');
  await tapTile(page, 3, 2);
  await page.waitForFunction(
    () => !window.__emblemRogueGame.scene.getScene('Battle')._prologue.isGateActive(),
  );
  const forecast = await openForecast(page, 'a');
  await expect(forecast).not.toContainText(TRIANGLE);
  // A player who turned the tips down knows the genre: the whole forecast, no button.
  await expect(forecast.getByRole('button', { name: 'More numbers' })).toHaveCount(0);
  await expect(forecast.locator('.mb-stats > div').nth(2)).toBeVisible();
  expect(errors).toEqual([]);
});

test("Settings → Guidance Off mid-chapter releases P1's guided step at once", async ({ page }) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await openPrologueWithGuidance(page, 'auto');
  const coach = page.getByRole('region', { name: 'Prologue guide', exact: true });
  await expect(coach.locator('.re-coach-goal')).toHaveText('Tap Edric');
  await page.getByRole('button', { name: 'Menu', exact: true }).tap();
  const pause = page.getByRole('dialog', { name: 'Paused', exact: true });
  await pause.getByRole('button', { name: 'Settings', exact: true }).tap();
  const guidance = page.getByRole('group', { name: 'Guidance', exact: true });
  const option = (name) => guidance.getByRole('button', { name, exact: true });
  // A fresh slot's Auto is Full; Off is one tap away.
  await expect(option('Full')).toHaveAttribute('aria-pressed', 'true');
  await option('Off').tap();
  await expect(option('Off')).toHaveAttribute('aria-pressed', 'true');
  // Released for good: no gate, no ring on Edric, and Full again brings neither back.
  const step = () =>
    page.evaluate(() => {
      const p = window.__emblemRogueGame.scene.getScene('Battle')._prologue;
      return { gated: p.isGateActive(), markers: p.markers.length, skipped: p.gatesSkipped };
    });
  expect(await step()).toEqual({ gated: false, markers: 0, skipped: true });
  await option('Full').tap();
  await expect(option('Full')).toHaveAttribute('aria-pressed', 'true');
  expect(await step()).toEqual({ gated: false, markers: 0, skipped: true });
  expect(errors).toEqual([]);
});
