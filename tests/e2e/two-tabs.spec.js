// Two browser tabs on the same save slot (engine/RunSaveOwnership.js). The tab left behind
// must not write over, delete or cash in the run the other tab has played on; it stops and
// says so, and its one button leads to the newer save.
import { test, expect } from '@playwright/test';
import { waitForScene } from './helpers.js';
import { attachSlot, moveAndWait, openDevBattle, quietSettings } from './portraitHelpers.js';

const RUN_KEY = 'emblem_rogue_slot_1_run';
const META_KEY = 'emblem_rogue_slot_1_meta';

test.use({ viewport: { width: 667, height: 375 }, hasTouch: true, isMobile: true });
test.setTimeout(150_000);
test.beforeEach(async ({ context }) => {
  context.setDefaultTimeout(20_000);
  await context.routeWebSocket(/^ws:\/\/(?:127\.0\.0\.1|localhost):\d+/, (socket) =>
    socket.close(),
  );
});

const stored = (page, key = RUN_KEY) => page.evaluate((k) => localStorage.getItem(k), key);
const stopScreen = (page) =>
  page.getByRole('dialog', { name: 'This run was continued in another tab' });
const mapGold = (page) =>
  page.evaluate(() => window.__emblemRogueGame.scene.getScene('NodeMap').runManager.gold);

async function openSaveSlots(page) {
  await waitForScene(page, 'Title');
  const slots = page.getByRole('button', { name: 'Save Slots', exact: true });
  await expect(slots).toBeEnabled();
  await expect(async () => {
    if (await slots.isVisible()) await slots.tap();
    await expect(page.getByRole('button', { name: 'Select Slot 1', exact: true })).toBeVisible({
      timeout: 1500,
    });
  }).toPass();
}

/** From the title to slot 1's run, as a player opens it. */
async function openSlotOne(page) {
  await openSaveSlots(page);
  await page.getByRole('button', { name: 'Select Slot 1', exact: true }).tap();
}

async function openTabOnTitle(context) {
  const page = await context.newPage();
  await page.goto('/');
  return page;
}

/** Tab A on the route map of a saved run; tab B has loaded it and found 2,500 gold. */
async function twoRouteMaps(page, context) {
  await quietSettings(page);
  await page.goto('/?devScene=nodemap&preset=battle_smoke&seed=42&mobilePreview=1');
  await waitForScene(page, 'NodeMap');
  await page.getByRole('button', { name: 'Skip conversation', exact: true }).tap();
  await attachSlot(page);
  await page.evaluate(() => window.__emblemRogueGame.scene.getScene('NodeMap').persistRunSave());
  const gold = await mapGold(page);
  const other = await openTabOnTitle(context);
  await openSlotOne(other);
  await waitForScene(other, 'NodeMap');
  await other.evaluate(() => {
    const map = window.__emblemRogueGame.scene.getScene('NodeMap');
    map.runManager.gold += 2500;
    map.persistRunSave();
  });
  return { other, gold };
}

test('coming back to the older tab stops it, and its button opens the newer save', async ({
  page,
  context,
}) => {
  const { gold } = await twoRouteMaps(page, context);
  const newer = await stored(page);
  await page.bringToFront();
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await expect(stopScreen(page)).toBeVisible();
  await page.waitForFunction(() =>
    document
      .querySelector('.re-stopped')
      .parentElement.getAnimations({ subtree: true })
      .every((a) => a.playState === 'finished' || a.effect.getTiming().iterations === Infinity),
  );
  await page.screenshot({ path: 'test-results/two-tabs-stopped.png' });
  // The dev route would open its own map again; a player's tab has the plain address.
  await page.evaluate(() => history.replaceState(null, '', '/'));
  await stopScreen(page).getByRole('button', { name: 'Load the newer save', exact: true }).tap();
  await expect(stopScreen(page)).toHaveCount(0);
  await openSlotOne(page);
  await waitForScene(page, 'NodeMap');
  expect(await mapGold(page)).toBe(gold + 2500);
  expect(JSON.parse(await stored(page)).runRecordId).toBe(JSON.parse(newer).runRecordId);
});

test('abandoning the run in the older tab neither deletes nor cashes in the newer one', async ({
  page,
  context,
}) => {
  await twoRouteMaps(page, context);
  const newer = await stored(page);
  const paidRuns = async () => JSON.parse(await stored(page, META_KEY)).totalValor;
  const valor = await paidRuns();
  await page.bringToFront();
  await page.getByRole('button', { name: 'Menu', exact: true }).first().tap();
  const pause = page.getByRole('dialog', { name: 'Paused' });
  await pause.getByRole('button', { name: 'Abandon Run', exact: true }).tap();
  await pause.getByRole('button', { name: 'Abandon run', exact: true }).tap();
  await expect(stopScreen(page)).toBeVisible();
  expect(await stored(page)).toBe(newer);
  expect(await paidRuns()).toBe(valor);
});

test('an action in the older battle is not saved over the newer one', async ({ page, context }) => {
  await quietSettings(page);
  await openDevBattle(page, { slot: 1 });
  await page.evaluate(() => {
    const battle = window.__emblemRogueGame.scene.getScene('Battle');
    battle._captureSuspendCheckpoint({ session: battle._battleSession });
  });
  const other = await openTabOnTitle(context);
  await openSlotOne(other);
  await other.getByRole('button', { name: 'Resume Battle', exact: true }).tap();
  await waitForScene(other, 'Battle');
  await other.waitForFunction(() => window.__sceneState?.battle?.state === 'PLAYER_IDLE');
  const before = await stored(other);
  await moveAndWait(other, 'Edric');
  await expect.poll(() => stored(other)).not.toBe(before);
  const newer = await stored(other);
  await page.bringToFront();
  await moveAndWait(page, 'Edric', { toward: false });
  await expect(stopScreen(page)).toBeVisible();
  expect(await stored(page)).toBe(newer);
});

test('a question left open in the older tab cannot take back or delete the newer save', async ({
  page,
  context,
}) => {
  await quietSettings(page);
  await openDevBattle(page, { slot: 1 });
  await page.evaluate(() => {
    const battle = window.__emblemRogueGame.scene.getScene('Battle');
    battle._captureSuspendCheckpoint({ session: battle._battleSession });
  });
  const asking = await openTabOnTitle(context);
  await openSlotOne(asking);
  const toMap = asking.getByRole('button', { name: 'Continue from Map', exact: true });
  await expect(toMap).toBeVisible();
  const deleting = await openTabOnTitle(context);
  await openSaveSlots(deleting);
  await deleting.getByRole('button', { name: 'Delete Slot 1', exact: true }).tap();
  const confirm = deleting.getByRole('button', { name: 'Delete save', exact: true });
  await expect(confirm).toBeVisible();

  const before = await stored(page);
  await page.bringToFront();
  await moveAndWait(page, 'Edric');
  await expect.poll(() => stored(page)).not.toBe(before);
  const newer = await stored(page);
  const progress = await stored(page, META_KEY);

  await asking.bringToFront();
  await toMap.tap();
  await expect(stopScreen(asking)).toBeVisible();
  await deleting.bringToFront();
  await confirm.tap();
  const changed = deleting.getByRole('dialog', { name: 'Slot 1 has changed' });
  await expect(changed).toBeVisible();
  await deleting.screenshot({ path: 'test-results/two-tabs-slot-changed.png' });
  await changed.getByRole('button', { name: 'OK', exact: true }).tap();
  await expect(changed).toHaveCount(0);
  expect(await stored(page)).toBe(newer);
  expect(await stored(page, META_KEY)).toBe(progress);
});
