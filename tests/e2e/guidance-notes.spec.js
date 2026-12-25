// Guidance: one-time, dismissible, non-blocking field notes for new players, gated
// by the Guidance setting (Full / Light / Off).
import { test, expect, devices } from '@playwright/test';
import { waitForScene } from './helpers.js';
import { placeEnemiesAround } from './boardSetup.js';

const { defaultBrowserType: _browser, ...iphone } = devices['iPhone 13'];
test.use({ ...iphone, viewport: { width: 844, height: 390 } });

async function openBattle(page, guidance = 'full') {
  await page.addInitScript((level) => {
    localStorage.setItem(
      'emblem_rogue_settings',
      JSON.stringify({ musicVolume: 0, sfxVolume: 0, hints: level !== 'off', guidance: level }),
    );
  }, guidance);
  await page.goto('/?devScene=battle&preset=combat_actions&seed=42');
  await waitForScene(page, 'Battle');
  await page.waitForFunction(() => {
    const s = window.__emblemRogueGame.scene.getScene('Battle');
    return s.battleState === 'PLAYER_IDLE' && Boolean(s._playerTurnStartToken);
  });
  // A fresh save slot's lesson memory; clear any modal note the preset raised.
  await page.evaluate(async () => {
    const { HintManager } = await import('/src/engine/HintManager.js');
    const s = window.__emblemRogueGame.scene.getScene('Battle');
    const hints = new HintManager(1);
    hints.reset();
    // Leave the unrelated first-battle lessons read so they cannot interleave.
    for (const id of ['mobile_battle_camera', 'battle_danger_zone']) hints.markSeen(id);
    s.registry.set('hints', hints);
    s._guidance.note?.close(false);
    s._guidance._key = '';
  });
  const notes = page.getByRole('dialog', { name: 'Field notes' });
  for (let i = 0; i < 3 && (await notes.isVisible().catch(() => false)); i++) {
    await notes.getByRole('button', { name: 'Continue' }).tap();
    await page.waitForTimeout(200);
  }
}

const note = (page) => page.locator('.re-guide');
const seen = (page, id) =>
  page.evaluate(
    (key) => window.__emblemRogueGame.scene.getScene('Battle').registry.get('hints').hasSeen(key),
    id,
  );
const screenOf = (page, col, row) =>
  page.evaluate(
    ([c, r]) => {
      const s = window.__emblemRogueGame.scene.getScene('Battle');
      const w = s.grid.gridToPixel(c, r);
      const p = s._worldToScreen(w.x, w.y);
      const rect = s.game.canvas.getBoundingClientRect();
      return {
        x: rect.x + (p.x * rect.width) / s.scale.width,
        y: rect.y + (p.y * rect.height) / s.scale.height,
      };
    },
    [col, row],
  );

test('first-turn note shows once, is dismissible and never blocks the map', async ({ page }) => {
  await openBattle(page, 'full');
  await expect(note(page)).toBeVisible();
  await expect(note(page)).toHaveAttribute('data-guide', 'guide_first_turn');
  await expect(note(page)).toContainText('red eye');
  // Non-blocking: the battle still takes a tap on a unit while the note is up.
  const sera = await page.evaluate(() => {
    const s = window.__emblemRogueGame.scene.getScene('Battle');
    const u = s.playerUnits.find((p) => p.name === 'Sera');
    return [u.col, u.row];
  });
  const p = await screenOf(page, ...sera);
  await page.touchscreen.tap(p.x, p.y);
  await expect
    .poll(() =>
      page.evaluate(() => window.__emblemRogueGame.scene.getScene('Battle').selectedUnit?.name),
    )
    .toBe('Sera');
  await page.screenshot({ path: test.info().outputPath('guidance-first-turn.png') });
  const firstTurn = page.locator('.re-guide[data-guide="guide_first_turn"]');
  await firstTurn.getByRole('button', { name: 'Got it' }).tap();
  await expect(firstTurn).toHaveCount(0);
  expect(await seen(page, 'guide_first_turn')).toBe(true);
  // Once: going back to idle on turn 1 does not bring it back.
  await page.evaluate(() => {
    const s = window.__emblemRogueGame.scene.getScene('Battle');
    s.deselectUnit();
    s._guidance._key = '';
  });
  await page.waitForTimeout(400);
  await expect(firstTurn).toHaveCount(0);
});

test('Sera moved into reach gets the fragile warning; Attack explains itself', async ({ page }) => {
  await openBattle(page, 'full');
  await page.evaluate(() => {
    const s = window.__emblemRogueGame.scene.getScene('Battle');
    s.registry.get('hints').markSeen('guide_first_turn');
    s.registry.get('hints').markSeen('guide_healer_heals'); // Patient is hurt in this preset
    s._guidance.note?.close(false);
  });
  // Enemies onto open ground round Sera, beyond her 1-2 reach: placed from the map this
  // seed generated, not from where an old layout happened to leave them.
  await placeEnemiesAround(page, 'Sera', { count: 4, minDistance: 3 });
  const sera = await page.evaluate(() => {
    const s = window.__emblemRogueGame.scene.getScene('Battle');
    const u = s.playerUnits.find((p) => p.name === 'Sera');
    return [u.col, u.row];
  });
  let p = await screenOf(page, ...sera);
  await page.touchscreen.tap(p.x, p.y);
  const hud = page.getByRole('complementary', { name: 'Battle commands' });
  const attack = hud.getByRole('button', { name: /^Attack/ });
  await expect(attack).toBeDisabled();
  await expect(attack).toContainText('No target in range 1–2');
  await expect(attack).not.toHaveClass(/mb-primary/);
  const target = await page.evaluate(() => {
    const s = window.__emblemRogueGame.scene.getScene('Battle');
    const u = s.selectedUnit;
    let best = null;
    for (const [key, entry] of s.movementRange) {
      if (entry.stoppable === false || key === `${u.col},${u.row}`) continue;
      const [col, row] = key.split(',').map(Number);
      const count = s._threatSight.query(u, col, row).count;
      if (!best || count > best.count) best = { col, row, count };
    }
    return best;
  });
  expect(target.count).toBeGreaterThan(0);
  p = await screenOf(page, target.col, target.row);
  await page.touchscreen.tap(p.x, p.y);
  await expect(note(page)).toHaveAttribute('data-guide', 'guide_fragile_in_reach');
  const enemies = target.count === 1 ? '1 enemy' : `${target.count} enemies`;
  await expect(note(page)).toContainText(`Sera would be in reach of ${enemies}`);
  await expect(note(page)).toContainText('Tap Back');
  await page.screenshot({ path: test.info().outputPath('guidance-fragile.png') });
  // Tell the controller's dismissal apart from the note's own read-then-fade (which
  // a slow run can reach first): only the controller calls the handle's close().
  await page.evaluate(() => {
    const handle = window.__emblemRogueGame.scene.getScene('Battle')._guidance.note;
    const close = handle.close;
    handle.close = (acknowledged) => {
      window.__fragileNoteClosedBy = acknowledged ? 'answer' : 'moment-over';
      return close(acknowledged);
    };
  });
  // The advice works while the note is up: Back undoes the move.
  await hud.getByRole('button', { name: 'Back', exact: true }).last().tap();
  await expect
    .poll(() =>
      page.evaluate(() => {
        const u = window.__emblemRogueGame.scene.getScene('Battle').selectedUnit;
        return u ? [u.col, u.row] : null;
      }),
    )
    .toEqual(sera);
  // The note was about Sera on that tile: once the move is undone it steps aside
  // (unread, it stays unseen for a later moment: tests/Guidance.test.js).
  await expect(note(page)).toHaveCount(0);
  expect(await page.evaluate(() => window.__fragileNoteClosedBy)).toBe('moment-over');
  // "Fewer tips" steps Guidance down to Light (here on the commander's note, which is
  // about the whole battle and stays until answered).
  await page.evaluate(() => {
    const s = window.__emblemRogueGame.scene.getScene('Battle');
    s.deselectUnit();
    const edric = s.playerUnits.find((u) => u.isCommander) || s.playerUnits[0];
    edric.currentHP = Math.floor(edric.stats.HP / 2);
    s._guidance._key = '';
  });
  await expect(note(page)).toHaveAttribute('data-guide', 'guide_commander_low_hp');
  await note(page)
    .getByRole('button', { name: /Fewer tips/ })
    .tap();
  await expect(note(page)).toHaveCount(0);
  expect(
    await page.evaluate(() =>
      window.__emblemRogueGame.scene.getScene('Battle').registry.get('settings').getGuidance(),
    ),
  ).toBe('light');
  expect(await seen(page, 'guide_commander_low_hp')).toBe(true);
});

test('Light skips coaching but keeps essentials; Off shows nothing', async ({ page }) => {
  await openBattle(page, 'light');
  await page.waitForTimeout(600);
  await expect(note(page)).toHaveCount(0); // first-turn coaching is Full only
  // Commander at half HP is an essential rule: shown on Light.
  await page.evaluate(() => {
    const s = window.__emblemRogueGame.scene.getScene('Battle');
    const edric = s.playerUnits.find((u) => u.isCommander) || s.playerUnits[0];
    edric.currentHP = Math.floor(edric.stats.HP / 2);
    s._guidance._key = '';
  });
  await expect(note(page)).toHaveAttribute('data-guide', 'guide_commander_low_hp');
  await expect(note(page)).toContainText('the run ends');
  // Light keeps Fire Emblem's hidden Attack (no greyed row).
  await note(page).getByRole('button', { name: 'Got it' }).tap();
  await page.evaluate(() => {
    const s = window.__emblemRogueGame.scene.getScene('Battle');
    s.registry.get('settings').setGuidance('off');
    s.registry.get('hints').reset();
    s._guidance._key = '';
  });
  await page.waitForTimeout(600);
  await expect(note(page)).toHaveCount(0);
});

// Recruit battles (playtest 4): the recruit is introduced by the non-blocking field note
// only. Nothing opens a dialog at the start, whatever the setting, and the note is once
// per save slot. A fresh slot's lesson memory is in place before the battle is built, so
// every first-battle lesson (pinch-zoom, par, Rewind) is live too.
async function openRecruitBattle(page, settings) {
  await page.addInitScript((stored) => {
    localStorage.setItem(
      'emblem_rogue_settings',
      JSON.stringify({ musicVolume: 0, sfxVolume: 0, ...stored }),
    );
    const adopt = async () => {
      const game = window.__emblemRogueGame;
      if (!game?.registry) return void setTimeout(adopt, 5);
      const { HintManager } = await import('/src/engine/HintManager.js');
      game.registry.set(
        'hints',
        new HintManager(1, () => game.registry.get('settings')?.getHints?.() !== false),
      );
    };
    adopt();
  }, settings);
  await page.goto('/?devScene=battle&preset=battle_smoke&seed=42&devNode=recruit');
  await waitForScene(page, 'Battle');
  await page.waitForFunction(
    () => window.__emblemRogueGame.scene.getScene('Battle').battleState === 'PLAYER_IDLE',
    null,
    { timeout: 30_000 },
  );
  return page.evaluate(() => {
    const s = window.__emblemRogueGame.scene.getScene('Battle');
    const npc = s.npcUnits[0];
    return { name: npc.name, className: npc.className, hints: Boolean(s.registry.get('hints')) };
  });
}

// Past the turn-1 lesson delay (1.5 s): no dialog, no modal shield.
async function expectNoDialog(page) {
  await page.waitForTimeout(2500);
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.locator('.re-modal-shield')).toHaveCount(0);
}

test('a recruit battle opens with a non-blocking recruit note, once per slot (Full)', async ({
  page,
}) => {
  test.slow(); // two battle boots
  const npc = await openRecruitBattle(page, { hints: true, guidance: 'full' });
  expect(npc.hints).toBe(true);
  const recruitNote = page.locator('.re-guide[data-guide="guide_recruit_on_map"]');
  await expect(recruitNote).toBeVisible();
  await expect(recruitNote).toContainText(
    `${npc.name} (${npc.className}) under the gold banner can join you.`,
  );
  await expect(recruitNote).toContainText('Move a Lord next to them and choose Talk');
  await expect(recruitNote).toContainText('before enemies reach them');
  // Once read (its reading time on screen), a note steps aside on its own after twice
  // that time unless a pointer rests on it (GuidanceNote). Rest the mouse on it (its
  // plate is click-through, so on its button), as a reader would, so the steps below
  // cannot outlast it however slowly they run. The touch tap on the map never moves
  // the mouse: the canvas cancels touch-to-mouse events.
  await recruitNote.getByRole('button', { name: 'Got it' }).hover();
  await expectNoDialog(page);
  await expect(recruitNote).toBeVisible();
  // Non-blocking: a lord can be selected while the note is up.
  const lord = await page.evaluate(() => {
    const s = window.__emblemRogueGame.scene.getScene('Battle');
    const u = s.playerUnits.find((p) => p.isLord);
    return { name: u.name, col: u.col, row: u.row };
  });
  const p = await screenOf(page, lord.col, lord.row);
  await page.touchscreen.tap(p.x, p.y);
  await expect
    .poll(() =>
      page.evaluate(() => window.__emblemRogueGame.scene.getScene('Battle').selectedUnit?.name),
    )
    .toBe(lord.name);
  await page.screenshot({ path: test.info().outputPath('guidance-recruit.png') });
  await recruitNote.getByRole('button', { name: 'Got it' }).tap();
  await expect(recruitNote).toHaveCount(0);
  expect(await seen(page, 'guide_recruit_on_map')).toBe(true);
  // The same slot's next recruit battle: no recruit note, still no dialog.
  await page.reload();
  await waitForScene(page, 'Battle');
  await page.waitForFunction(
    () => window.__emblemRogueGame.scene.getScene('Battle').battleState === 'PLAYER_IDLE',
    null,
    { timeout: 30_000 },
  );
  await expectNoDialog(page);
  await expect(recruitNote).toHaveCount(0);
});

test('Light still names the recruit; Off and legacy helpers-off show nothing', async ({
  browser,
}) => {
  // Three contexts each boot a battle (up to 30 s apiece) and wait out the turn-1
  // lesson delay: the default 30 s budget covers one boot, not three.
  test.setTimeout(120_000);
  for (const [settings, shown] of [
    [{ hints: true, guidance: 'light' }, true],
    [{ hints: false, guidance: 'off' }, false],
    [{ hints: false }, false], // "Contextual helpers: off" from before Guidance
  ]) {
    const context = await browser.newContext({ ...iphone, viewport: { width: 844, height: 390 } });
    const page = await context.newPage();
    const npc = await openRecruitBattle(page, settings);
    await expectNoDialog(page);
    const recruitNote = page.locator('.re-guide[data-guide="guide_recruit_on_map"]');
    if (shown) await expect(recruitNote).toContainText(`${npc.name} (${npc.className})`);
    else await expect(page.locator('.re-guide')).toHaveCount(0);
    await context.close();
  }
});

test('Settings cycles Guidance Full -> Light -> Off', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem(
      'emblem_rogue_settings',
      JSON.stringify({ musicVolume: 0, sfxVolume: 0, hints: true, guidance: 'full' }),
    );
  });
  await page.goto('/');
  await waitForScene(page, 'Title');
  await page.getByRole('button', { name: /^Settings$/ }).tap();
  // Full, Light and Off all in sight; the chosen one is pressed.
  const guidance = page.getByRole('group', { name: 'Guidance', exact: true });
  const option = (name) => guidance.getByRole('button', { name, exact: true });
  await expect(option('Full')).toHaveAttribute('aria-pressed', 'true');
  await option('Light').tap();
  await expect(option('Light')).toHaveAttribute('aria-pressed', 'true');
  await option('Off').tap();
  await expect(option('Off')).toHaveAttribute('aria-pressed', 'true');
  const saved = await page.evaluate(() =>
    JSON.parse(localStorage.getItem('emblem_rogue_settings')),
  );
  expect(saved).toMatchObject({ guidance: 'off', hints: false });
  await option('Full').tap();
  await expect(option('Full')).toHaveAttribute('aria-pressed', 'true');
});
