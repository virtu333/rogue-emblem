// Skipping the prologue part-way, through ordinary play (docs/specs/prologue-chapter.md
// §9 "Exits"): the pause menu is the one way out. Opened on P1's action menu with an attack
// in mind, its confirmation commits nothing and Cancel gives the turn back. Then P1 is
// won, and P2's pause menu skips the rest; another run skips from the fork's route map.
// Each ends with the skip's ending, the handoff, Home Base with the grant, and a refresh
// that pays nothing twice. A standalone replay offers Leave the same way.
import { test, expect } from '@playwright/test';
import { bootDesktop, driver, activeScene, slotMeta, slotRun } from './prologueDriver.js';
import {
  startPrologue,
  playP1,
  playP2,
  claimReward,
  toRoute,
  travel,
  fightOut,
} from './prologueJourney.js';

test.setTimeout(600_000);

/** The skip's ending (no win claimed), the handoff, Home Base, and the grant once. */
async function endingToHomeBase(d) {
  const { page } = d;
  const handoff = await d.dialog('From here, it counts');
  await expect(handoff).toContainText('The prologue ends');
  expect(d.log.some((e) => e.text.includes('PROLOGUE COMPLETE'))).toBe(false);
  await expect(page.locator('.ce-runend-word', { hasText: 'PROLOGUE COMPLETE' })).toHaveCount(0);
  expect((await slotMeta(page)).prologue.state).toBe('in_progress');
  await d.click(handoff.getByRole('button', { name: 'To Home Base', exact: true }));
  await activeScene(page, 'HomeBase');
  const meta = await slotMeta(page);
  expect(meta.prologue).toMatchObject({ state: 'complete', grantPaid: true });
  expect([meta.totalValor, meta.totalSupply, meta.runsStarted]).toEqual([50, 35, 0]);
  expect(await slotRun(page)).toBeNull();
  await page.reload();
  await activeScene(page, 'Title');
  const again = await slotMeta(page);
  expect([again.totalValor, again.totalSupply, again.prologue.grantPaid]).toEqual([50, 35, true]);
  // Home Base again from the title: still the one grant.
  await d.click(page.getByRole('button', { name: /^Save Slots/ }));
  await activeScene(page, 'SlotPicker');
  await d.click(page.getByRole('button', { name: 'Select Slot 1', exact: true }));
  await activeScene(page, 'HomeBase');
  expect([(await slotMeta(page)).totalValor, (await slotMeta(page)).totalSupply]).toEqual([50, 35]); // prettier-ignore
}

const paused = (page) => page.getByRole('dialog', { name: 'Paused', exact: true });

/** Esc closes what is open, a step at a time, until the pause menu is up. */
async function pauseFromBoard(page) {
  await expect(async () => {
    if (!(await paused(page).count())) await page.keyboard.press('Escape');
    await expect(paused(page)).toBeVisible({ timeout: 1000 });
  }).toPass();
}

test('P1: Skip Prologue asks first and Cancel gives the turn back, nothing committed; P2 skips from the pause menu', async ({
  browser,
}) => {
  const { context, page, errors } = await bootDesktop(browser);
  const d = driver(page);
  await startPrologue(d);
  await d.select('Edric');
  await d.moveSelected(3, 2);
  const a = await d.enemy('a');
  const edric = await d.unit('Edric');
  await pauseFromBoard(page);
  await d.click(paused(page).getByRole('button', { name: 'Skip Prologue', exact: true }));
  await expect(paused(page)).toContainText('Skip the rest of the prologue?');
  await d.click(paused(page).getByRole('button', { name: 'Cancel', exact: true }));
  await d.click(paused(page).getByRole('button', { name: 'Resume', exact: true }));
  await expect(paused(page)).toHaveCount(0);
  expect(await d.enemy('a')).toMatchObject({ hp: a.hp });
  expect(await d.unit('Edric')).toMatchObject({ hp: edric.hp, acted: false });
  // P1 played to its end.
  await fightOut(d, ['Edric']);
  await claimReward(d, 'Rapier');
  await toRoute(d);
  // P2: Esc, Skip Prologue, confirm.
  await travel(d, 'prologue_1');
  await activeScene(page, 'Battle');
  await d.idle();
  await page.keyboard.press('Escape');
  await d.click(paused(page).getByRole('button', { name: 'Skip Prologue', exact: true }));
  await d.click(paused(page).getByRole('button', { name: 'Skip prologue', exact: true }));
  await endingToHomeBase(d);
  expect(errors).toEqual([]);
  await context.close();
});

test('the fork: the route map pause skips the rest of the prologue', async ({ browser }) => {
  const { context, page, errors } = await bootDesktop(browser);
  const d = driver(page);
  await startPrologue(d);
  await playP1(d);
  await toRoute(d);
  await playP2(d);
  await toRoute(d);
  await expect(page.locator('.re-node[data-node="prologue_2a"]')).toHaveClass(/is-live/);
  await d.click(page.locator('.re-node-map').getByRole('button', { name: 'Menu', exact: true }));
  await d.click(paused(page).getByRole('button', { name: 'Skip Prologue', exact: true }));
  await d.click(paused(page).getByRole('button', { name: 'Skip prologue', exact: true }));
  await endingToHomeBase(d);
  expect(errors).toEqual([]);
  await context.close();
});

test('a replay leaves from the pause menu, nothing saved', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.addInitScript(() => {
    localStorage.setItem(
      'emblem_rogue_settings',
      JSON.stringify({ musicVolume: 0, sfxVolume: 0, reduceMotion: true, battleSpeed: 'instant' }),
    );
    // A slot that already started a run: the Prologue item offers a new save or a replay.
    localStorage.setItem(
      'emblem_rogue_slot_1_meta',
      JSON.stringify({ totalValor: 12, totalSupply: 3, runsStarted: 1, savedAt: 1 }),
    );
  });
  await page.goto('/');
  await activeScene(page, 'Title');
  const d = driver(page);
  await d.click(page.getByRole('button', { name: /^Prologue/ }));
  await d.click(page.getByRole('button', { name: 'Replay a chapter', exact: true }));
  await d.click(page.getByRole('button', { name: 'Banner at Dawn', exact: true }));
  await activeScene(page, 'Battle');
  await d.idle();
  await pauseFromBoard(page);
  await d.click(paused(page).getByRole('button', { name: 'Leave Prologue', exact: true }));
  await expect(paused(page)).toContainText('Leave the prologue?');
  await d.click(paused(page).getByRole('button', { name: 'Leave prologue', exact: true }));
  await activeScene(page, 'Title');
  expect(await page.evaluate(() => Object.keys(localStorage).filter((k) => /_slot_1_run$/.test(k)))).toEqual([]); // prettier-ignore
  expect(errors).toEqual([]);
  await context.close();
});
