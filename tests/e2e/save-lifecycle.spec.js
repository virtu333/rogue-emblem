// Closing the iPhone app: backgrounding (visibilitychange → hidden, pagehide,
// Capacitor App pause) persists what the player just did, and a reload finds
// it intact. The native-mirror case fakes the Capacitor bridge + Filesystem
// plugin and then evicts localStorage the way iOS can under storage pressure.
import { test, expect, devices } from '@playwright/test';
import { waitForScene, openRosterUnit } from './helpers.js';

test.use({ ...devices['iPhone SE'], viewport: { width: 667, height: 375 } });
test.setTimeout(120_000);
test.beforeEach(async ({ page }) => {
  page.setDefaultTimeout(15_000);
  // Source edits by other work must not make Vite refresh a save test.
  await page.routeWebSocket(/^ws:\/\/(?:127\.0\.0\.1|localhost):\d+/, (socket) => socket.close());
});

async function attachSlot(page) {
  await page.evaluate(async () => {
    const game = window.__emblemRogueGame;
    const { getMetaKey, setActiveSlot } = await import('/src/engine/SlotManager.js');
    const meta = game.registry.get('meta');
    meta.storageKey = getMetaKey(1);
    meta._save();
    game.registry.set('activeSlot', 1);
    setActiveSlot(1);
  });
}

/** What iOS does when the app leaves the foreground (no reload). */
async function background(page) {
  await page.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
    document.dispatchEvent(new Event('visibilitychange'));
    window.dispatchEvent(new PageTransitionEvent('pagehide', { persisted: false }));
  });
}

const savedRun = (page) =>
  page.evaluate(() => JSON.parse(localStorage.getItem('emblem_rogue_slot_1_run') || 'null'));

async function relaunch(page, { battle = false } = {}) {
  await page.evaluate(() => history.replaceState(null, '', '/'));
  await page.reload();
  await waitForScene(page, 'Title');
  await page.waitForTimeout(1300);
  const slots = page.getByRole('button', { name: 'Save Slots', exact: true });
  await expect(slots).toBeEnabled();
  await slots.tap();
  await waitForScene(page, 'SlotPicker');
  await page.waitForTimeout(500);
  await page.getByRole('button', { name: 'Select Slot 1', exact: true }).tap();
  if (battle) await page.getByRole('button', { name: 'Resume Battle', exact: true }).tap();
  await waitForScene(page, battle ? 'Battle' : 'NodeMap');
}

async function openRouteMap(page) {
  await page.goto('/?devScene=nodemap&preset=battle_smoke&seed=42&mobilePreview=1');
  await waitForScene(page, 'NodeMap');
  await page.getByRole('button', { name: 'Skip conversation', exact: true }).tap();
  await attachSlot(page);
  await page.evaluate(() => window.__emblemRogueGame.scene.getScene('NodeMap').persistRunSave());
}

test('route map: state still only in memory is saved when the app is backgrounded', async ({
  page,
}) => {
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await openRouteMap(page);
  const gold = await page.evaluate(() => {
    const rm = window.__emblemRogueGame.scene.getScene('NodeMap').runManager;
    rm.gold += 777; // stands in for any change not yet written
    return rm.gold;
  });
  expect((await savedRun(page)).gold).toBe(gold - 777);
  await background(page);
  expect((await savedRun(page)).gold).toBe(gold);
  await relaunch(page);
  expect(
    await page.evaluate(() => window.__emblemRogueGame.scene.getScene('NodeMap').runManager.gold),
  ).toBe(gold);
  expect(errors).toEqual([]);
});

test('web: closing a stale tab never overwrites a newer save or resurrects an ended run', async ({
  page,
  context,
}) => {
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await openRouteMap(page); // tab A: an older session left open on the route map
  const staleGold = await page.evaluate(
    () => window.__emblemRogueGame.scene.getScene('NodeMap').runManager.gold,
  );
  // Tab B (same origin, same storage) plays on and saves the same slot.
  const other = await context.newPage();
  await other.goto('/data/terrain.json');
  const newer = await other.evaluate(() => {
    const run = JSON.parse(localStorage.getItem('emblem_rogue_slot_1_run'));
    run.gold += 2500;
    run.savedAt += 60_000;
    localStorage.setItem('emblem_rogue_slot_1_run', JSON.stringify(run));
    return { gold: run.gold, savedAt: run.savedAt };
  });
  await background(page); // tab A is switched away from or closed (pagehide)
  expect(await savedRun(page)).toMatchObject(newer);
  expect(newer.gold).not.toBe(staleGold);
  // Tab B ends the run; tab A is hidden again: the run must stay ended.
  await other.evaluate(() => localStorage.removeItem('emblem_rogue_slot_1_run'));
  await page.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      get: () => 'visible',
    });
  });
  await page.waitForTimeout(300); // past the duplicate-signal window
  await background(page);
  expect(await savedRun(page)).toBeNull();
  // Nor does a save from play in the stale tab bring it back.
  await page.evaluate(() => window.__emblemRogueGame.scene.getScene('NodeMap').persistRunSave());
  expect(await savedRun(page)).toBeNull();
  await expect(page.getByRole('dialog', { name: 'This run ended in another tab' })).toBeVisible();
  await other.close();
  expect(errors).toEqual([]);
});

test('roster sheet: an accessory change is saved before the sheet closes', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await openRouteMap(page);
  const { unitName, accessory } = await page.evaluate(() => {
    const s = window.__emblemRogueGame.scene.getScene('NodeMap');
    const item = structuredClone(s.gameData.accessories.find((a) => a.combatEffects));
    s.runManager.accessories = [item];
    for (const unit of s.runManager.roster) unit.accessory = null;
    s.persistRunSave();
    return { unitName: s.runManager.roster[0].name, accessory: item.name };
  });
  await page.locator('.re-node-map').getByRole('button', { name: 'Roster', exact: true }).tap();
  const roster = page.locator('.mr-sheet');
  await openRosterUnit(roster, null, { tap: true });
  await roster.getByRole('button', { name: 'Equipment', exact: true }).tap();
  await roster.getByRole('button', { name: 'Equip accessory', exact: true }).first().tap();
  // Saved as it applied — the sheet is still open.
  await expect(roster).toBeVisible();
  const saved = await savedRun(page);
  expect(saved.roster.find((u) => u.name === unitName).accessory?.name).toBe(accessory);
  expect(saved.accessories).toEqual([]);
  await background(page);
  await relaunch(page);
  const after = await page.evaluate(
    (name) =>
      window.__emblemRogueGame.scene
        .getScene('NodeMap')
        .runManager.roster.find((u) => u.name === name)?.accessory?.name,
    unitName,
  );
  expect(after).toBe(accessory);
  expect(errors).toEqual([]);
});

test('shop: a purchase survives backgrounding mid-visit and a reload', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await openRouteMap(page);
  await page.evaluate(() => {
    const s = window.__emblemRogueGame.scene.getScene('NodeMap');
    s.runManager.gold = 5000;
    const n = s.runManager.getAvailableNodes()[0];
    n.type = 'shop';
    n.isAmbush = false;
    window.shopNodeId = n.id;
    s.onNodeClick(n);
  });
  const shop = page.getByRole('dialog', { name: 'Village', exact: true });
  await expect(shop).toBeVisible();
  const vulnerary = shop.locator('.shop-stock button', { hasText: 'Poultice' }).first();
  await vulnerary.tap();
  await shop.getByRole('button', { name: /^Buy for [\d,]+ gold$/ }).tap();
  const picker = page.getByRole('dialog', { name: /^Give Poultice to$/ });
  await picker.getByRole('button', { name: /^Convoy/ }).tap();
  await picker.getByRole('button', { name: 'Confirm', exact: true }).tap();
  await expect(picker).toHaveCount(0);
  const before = await page.evaluate(() => {
    const rm = window.__emblemRogueGame.scene.getScene('NodeMap').runManager;
    return {
      gold: rm.gold,
      convoy: rm.convoy.consumables.map((c) => c.name),
      stock: rm.getShopState(window.shopNodeId),
      currentNodeId: rm.currentNodeId,
    };
  });
  expect(before.gold).toBeLessThan(5000);
  expect(before.convoy).toContain('Poultice');
  await background(page);
  const saved = await savedRun(page);
  expect(saved.gold).toBe(before.gold);
  await relaunch(page);
  const after = await page.evaluate((nodeId) => {
    const rm = window.__emblemRogueGame.scene.getScene('NodeMap').runManager;
    return {
      gold: rm.gold,
      convoy: rm.convoy.consumables.map((c) => c.name),
      stock: rm.getShopState(nodeId),
      currentNodeId: rm.currentNodeId,
    };
  }, before.currentNodeId);
  expect(after).toEqual(before);
  expect(errors).toEqual([]);
});

test('battle: an action taken before backgrounding is there after a reload', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/?devScene=battle&preset=battle_smoke&seed=42&mobilePreview=1');
  await waitForScene(page, 'Battle');
  await page.waitForFunction(
    () => window.__emblemRogueGame.scene.getScene('Battle').battleState === 'PLAYER_IDLE',
  );
  await attachSlot(page);
  const acted = await page.evaluate(async () => {
    const s = window.__emblemRogueGame.scene.getScene('Battle');
    s._captureSuspendCheckpoint({ session: s._battleSession });
    const unit = s.playerUnits[0];
    s.selectUnit(unit);
    s.finishUnitAction(unit, { skipCanto: true, session: s._battleSession }); // Wait in place: a completed action
    await new Promise((resolve) => setTimeout(resolve, 300));
    return { name: unit.name, col: unit.col, row: unit.row, hasActed: unit.hasActed };
  });
  expect(acted.hasActed).toBe(true);
  await background(page);
  await relaunch(page, { battle: true });
  await page.waitForFunction(
    () => window.__emblemRogueGame.scene.getScene('Battle').battleState === 'PLAYER_IDLE',
  );
  const resumed = await page.evaluate((name) => {
    const u = window.__emblemRogueGame.scene
      .getScene('Battle')
      .playerUnits.find((unit) => unit.name === name);
    return { name: u.name, col: u.col, row: u.row, hasActed: u.hasActed };
  }, acted.name);
  expect(resumed).toEqual(acted);
  expect(errors).toEqual([]);
});

// Fake Capacitor bridge: PluginHeaders + nativePromise/addListener, with a
// Filesystem whose files persist across reloads in sessionStorage. When
// `__evictOnLoad` is set, localStorage is wiped before the app starts — iOS
// evicting the WebKit store while the app was closed. When `__unflushedOnLoad`
// holds entries, they are put back before the app starts — WebKit's lazy
// flush never persisted their removal before the process was killed.
const FAKE_NATIVE = () => {
  const FS_KEY = '__fakeNativeFs';
  const read = () => JSON.parse(sessionStorage.getItem(FS_KEY) || '{}');
  const write = (files) => sessionStorage.setItem(FS_KEY, JSON.stringify(files));
  if (sessionStorage.getItem('__evictOnLoad') === '1') {
    sessionStorage.removeItem('__evictOnLoad');
    localStorage.clear();
  }
  const unflushed = sessionStorage.getItem('__unflushedOnLoad');
  if (unflushed) {
    sessionStorage.removeItem('__unflushedOnLoad');
    for (const [key, value] of Object.entries(JSON.parse(unflushed)))
      localStorage.setItem(key, value);
  }
  const listeners = [];
  window.__fakeNativeListeners = listeners;
  window.Capacitor = {
    isNativePlatform: () => true,
    getPlatform: () => 'ios',
    PluginHeaders: [
      { name: 'Filesystem', methods: [] },
      { name: 'App', methods: [] },
    ],
    addListener(plugin, eventName, callback) {
      const entry = { plugin, eventName, callback };
      listeners.push(entry);
      return { remove: async () => listeners.splice(listeners.indexOf(entry), 1) };
    },
    nativePromise(plugin, method, options = {}) {
      if (plugin !== 'Filesystem') return Promise.reject(new Error('not implemented'));
      const files = read();
      // Folders are "<path>/" entries. Like the real plugin, readdir rejects a
      // missing folder, mkdir refuses an existing one, writeFile creates it.
      if (method === 'readdir') {
        const prefix = `${options.path}/`;
        if (!(prefix in files))
          return Promise.reject(new Error(`'readdir' failed because file does not exist.`));
        return Promise.resolve({
          files: Object.keys(files)
            .filter((p) => p.startsWith(prefix) && p !== prefix)
            .map((p) => ({ name: p.slice(prefix.length), type: 'file' })),
        });
      }
      if (method === 'mkdir') {
        const prefix = `${options.path}/`;
        if (prefix in files) return Promise.reject(new Error('Directory already exists.'));
        files[prefix] = '';
        write(files);
        return Promise.resolve();
      }
      if (method === 'readFile')
        return options.path in files && sessionStorage.getItem('__backupUnreadable') !== '1'
          ? Promise.resolve({ data: files[options.path] })
          : Promise.reject(new Error('File does not exist.'));
      if (method === 'writeFile') {
        files[`${options.path.slice(0, options.path.lastIndexOf('/'))}/`] = '';
        files[options.path] = options.data;
        write(files);
        window.__fakeNativeWrites = (window.__fakeNativeWrites || 0) + 1;
        return Promise.resolve({ uri: options.path });
      }
      return Promise.reject(new Error(`unexpected ${method}`));
    },
  };
  window.__fakeCapFire = (plugin, eventName, data) => {
    for (const l of listeners)
      if (l.plugin === plugin && l.eventName === eventName) l.callback(data);
  };
};

test('iOS: saves mirrored to native storage come back after WebKit storage is evicted', async ({
  page,
}) => {
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.addInitScript(FAKE_NATIVE);
  await openRouteMap(page);
  // The App plugin pause event is wired.
  expect(
    await page.evaluate(() =>
      window.__fakeNativeListeners.map((l) => `${l.plugin}.${l.eventName}`).sort(),
    ),
  ).toEqual(['App.appStateChange', 'App.pause']);
  const gold = await page.evaluate(() => {
    const rm = window.__emblemRogueGame.scene.getScene('NodeMap').runManager;
    rm.gold += 4321;
    return rm.gold;
  });
  // App pause: the route state is saved and the mirror write dispatched.
  await page.evaluate(() => window.__fakeCapFire('App', 'pause'));
  await expect
    .poll(() =>
      page.evaluate(() => {
        const files = JSON.parse(sessionStorage.getItem('__fakeNativeFs') || '{}');
        return Object.entries(files)
          .filter(([name]) => name.includes('emblem_rogue_slot_1_run'))
          .map(([, text]) => JSON.parse(text.slice(text.indexOf('\n') + 1)).gold);
      }),
    )
    .toContain(gold);
  // iOS purges the WebKit store while the app is closed.
  await page.evaluate(() => sessionStorage.setItem('__evictOnLoad', '1'));
  await relaunch(page);
  const restored = await page.evaluate(() => ({
    gold: window.__emblemRogueGame.scene.getScene('NodeMap').runManager.gold,
    sentinel: localStorage.getItem('emblem_rogue_storage_sentinel') !== null,
  }));
  expect(restored).toEqual({ gold, sentinel: true });
  expect(errors).toEqual([]);
});

test('iOS: a backup that cannot be read is asked about before the title, and Try again restores it', async ({
  page,
}) => {
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.addInitScript(FAKE_NATIVE);
  await openRouteMap(page);
  const gold = await page.evaluate(
    () => window.__emblemRogueGame.scene.getScene('NodeMap').runManager.gold,
  );
  await page.evaluate(() => window.__fakeCapFire('App', 'pause'));
  await expect
    .poll(() => page.evaluate(() => sessionStorage.getItem('__fakeNativeFs') || ''))
    .toContain('emblem_rogue_slot_1_run');
  // iOS clears the web view's storage, and at the next launch the files can't be read.
  await page.evaluate(() => {
    sessionStorage.setItem('__evictOnLoad', '1');
    sessionStorage.setItem('__backupUnreadable', '1');
    history.replaceState(null, '', '/');
  });
  await page.reload();
  const question = page.getByRole('dialog', { name: 'Save backup not read' });
  await expect(question).toBeVisible();
  await page.screenshot({ path: 'test-results/backup-not-read.png' });
  expect(await page.evaluate(() => Boolean(window.__emblemRogueGame))).toBe(false);
  await question.getByRole('button', { name: 'Try again', exact: true }).tap();
  await expect(question).toContainText('Still not readable');
  await page.evaluate(() => sessionStorage.removeItem('__backupUnreadable'));
  await question.getByRole('button', { name: 'Try again', exact: true }).tap();
  await waitForScene(page, 'Title');
  expect((await savedRun(page)).gold).toBe(gold);
  expect(errors).toEqual([]);
});

test('iOS: an ended run whose removal WebKit lost is not resumable after a relaunch', async ({
  page,
}) => {
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.addInitScript(FAKE_NATIVE);
  await openRouteMap(page);
  const RUN_KEY = 'emblem_rogue_slot_1_run';
  // Newest native record of the run key: { seq, removed, deletedSavedAt }.
  const newestRunRecord = () =>
    page.evaluate((key) => {
      const files = JSON.parse(sessionStorage.getItem('__fakeNativeFs') || '{}');
      return Object.entries(files)
        .filter(([name]) => name.includes(key))
        .map(([, text]) => JSON.parse(text.slice(text.indexOf(' ') + 1, text.indexOf('\n'))))
        .sort((a, b) => b.seq - a.seq)
        .map(({ seq, removed, deletedSavedAt = null }) => ({ seq, removed, deletedSavedAt }))[0];
    }, RUN_KEY);
  await page.evaluate(() => window.__fakeCapFire('App', 'pause'));
  await expect.poll(newestRunRecord).toMatchObject({ removed: false });
  const ended = await page.evaluate((key) => localStorage.getItem(key), RUN_KEY);
  const endedSavedAt = JSON.parse(ended).savedAt;
  // The run ends: RunComplete clears the save, the mirror writes the tombstone.
  await page.evaluate(async () => {
    const { clearSavedRun } = await import('/src/engine/RunManager.js');
    clearSavedRun(null, 1);
  });
  await expect
    .poll(newestRunRecord)
    .toEqual({ seq: 2, removed: true, deletedSavedAt: endedSavedAt });
  // The process is killed before WebKit flushes the removal: at the next
  // launch the old save is back in localStorage, sentinel intact.
  await page.evaluate(
    ([key, value]) => sessionStorage.setItem('__unflushedOnLoad', JSON.stringify({ [key]: value })),
    [RUN_KEY, ended],
  );
  await page.evaluate(() => history.replaceState(null, '', '/'));
  await page.reload();
  await waitForScene(page, 'Title');
  await page.waitForTimeout(1300);
  expect(
    await page.evaluate((key) => localStorage.getItem(key), RUN_KEY),
    'the stale save was removed before boot',
  ).toBeNull();
  await expect.poll(newestRunRecord, 'the tombstone was not overwritten').toEqual({
    seq: 2,
    removed: true,
    deletedSavedAt: endedSavedAt,
  });
  // Slot 1 keeps its progression but offers no run to continue.
  await page.getByRole('button', { name: 'Save Slots', exact: true }).tap();
  await waitForScene(page, 'SlotPicker');
  await expect(page.getByRole('button', { name: 'Select Slot 1', exact: true })).toBeVisible();
  expect(
    await page.evaluate(async () => {
      const { getSlotSummary } = await import('/src/engine/SlotManager.js');
      const summary = getSlotSummary(1);
      return summary && { hasActiveRun: summary.hasActiveRun, runCorrupt: summary.runCorrupt };
    }),
  ).toEqual({ hasActiveRun: false, runCorrupt: false });
  expect(errors).toEqual([]);
});
