// Save select (the candle shrine): all three slots fit without scrolling at phone and
// desktop sizes, each card reads where its run stands, one primary action per card,
// a small confirmed delete, and an empty slot begins a new run.
import { test, expect } from '@playwright/test';
import { waitForScene as waitForSceneQuick } from './helpers.js';
import { phoneSizes } from './sizes.js';

// Asset loading can be slow on a busy machine: allow a full minute per scene.
async function waitForScene(page, key) {
  try {
    await waitForSceneQuick(page, key);
  } catch {
    await page.waitForFunction((k) => window.__sceneState?.activeScene === k, key, {
      timeout: 60000,
    });
  }
}

test.setTimeout(120000);

const VIEWPORTS = [
  { width: 640, height: 480, phone: false },
  { width: 844, height: 390, phone: true },
  { width: 667, height: 375, phone: true },
  { width: 1280, height: 800, phone: false },
];

test('damaged and orphaned saves stay occupied; failed archival loses no data', async ({
  page,
}) => {
  await page.setViewportSize({ width: 640, height: 480 });
  const errors = await openPicker(page, { phone: false });
  const raw = await page.evaluate(() => {
    localStorage.setItem('emblem_rogue_slot_1_meta', '{bad original meta');
    localStorage.removeItem('emblem_rogue_slot_2_meta');
    localStorage.setItem('emblem_rogue_slot_2_run', '{"gold":137,"actIndex":0}');
    window.__emblemRogueGame.scene.getScene('SlotPicker').drawSlots();
    const original = Storage.prototype.setItem;
    window.__failRecoveryCopy = true;
    Storage.prototype.setItem = function (key, value) {
      if (window.__failRecoveryCopy && key === 'emblem_rogue_slot_1_quarantine')
        throw new DOMException('Recovery copy quota exceeded', 'QuotaExceededError');
      return original.call(this, key, value);
    };
    return Object.fromEntries(
      Object.keys(localStorage).map((key) => [key, localStorage.getItem(key)]),
    );
  });
  await expect(
    page.getByRole('button', { name: 'Review recovery for Slot 1', exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Review recovery for Slot 2', exact: true }),
  ).toBeVisible();
  await expect(page.getByRole('button', { name: 'New run in Slot 2', exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Review recovery for Slot 1', exact: true }).click();
  await page.getByRole('button', { name: 'Archive and discard…', exact: true }).click();
  await page.getByRole('button', { name: 'Archive and discard', exact: true }).click();
  await expect(page.getByRole('dialog', { name: 'Slot 1 recovery', exact: true })).toContainText(
    'quota exceeded',
  );
  expect(
    await page.evaluate(() =>
      Object.fromEntries(Object.keys(localStorage).map((key) => [key, localStorage.getItem(key)])),
    ),
  ).toEqual(raw);
  await page.evaluate(() => {
    window.__failRecoveryCopy = false;
  });
  await page.getByRole('button', { name: 'Archive and discard…', exact: true }).click();
  await page.getByRole('button', { name: 'Archive and discard', exact: true }).click();
  await expect(page.getByRole('dialog', { name: 'Slot 1 recovery', exact: true })).toContainText(
    'recovery copy holds',
  );
  expect(
    await page.evaluate(
      () => JSON.parse(localStorage.getItem('emblem_rogue_slot_1_quarantine')).values,
    ),
  ).toMatchObject({
    emblem_rogue_slot_1_meta: raw.emblem_rogue_slot_1_meta,
    emblem_rogue_slot_1_run: raw.emblem_rogue_slot_1_run,
  });
  await page.getByRole('button', { name: 'Keep save', exact: true }).click();
  await expect(
    page.getByRole('button', { name: 'Review recovery for Slot 1', exact: true }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Review recovery for Slot 1', exact: true }).click();
  await page.getByRole('button', { name: 'Free slot…', exact: true }).click();
  await page.getByRole('button', { name: 'Keep recovery copy', exact: true }).click();
  expect(
    await page.evaluate(() => localStorage.getItem('emblem_rogue_slot_1_quarantine')),
  ).not.toBeNull();
  await page.getByRole('button', { name: 'Free slot…', exact: true }).click();
  await page.getByRole('button', { name: 'Delete copy and free slot', exact: true }).click();
  await expect(
    page.getByRole('button', { name: 'Review recovery for Slot 1', exact: true }),
  ).toBeVisible();
  await expect(page.getByRole('button', { name: 'New run in Slot 1', exact: true })).toHaveCount(0);
  expect(
    await page.evaluate(async () => {
      const { getSlotCloudPendingKey } = await import('/src/engine/SlotManager.js');
      return {
        archive: localStorage.getItem('emblem_rogue_slot_1_quarantine'),
        reserved: localStorage.getItem(getSlotCloudPendingKey(1)) !== null,
      };
    }),
  ).toEqual({ archive: null, reserved: true });
  await expect(page.getByRole('dialog', { name: 'Slot 1 recovery', exact: true })).toContainText(
    'You are playing offline',
  );
  await page.getByRole('button', { name: 'Release reservation…', exact: true }).click();
  const releaseDialog = page.getByRole('dialog', {
    name: 'Release Slot 1 reservation?',
    exact: true,
  });
  await expect(releaseDialog).toContainText('may replace that cloud copy');
  await expect(
    page.getByRole('button', { name: 'Release reservation', exact: true }),
  ).toBeInViewport();
  await page.getByRole('button', { name: 'Keep reservation', exact: true }).click();
  expect(
    await page.evaluate(() => localStorage.getItem('emblem_rogue_slot_1_cloud_pending')),
  ).not.toBeNull();
  await page.getByRole('button', { name: 'Release reservation…', exact: true }).click();
  await page.getByRole('button', { name: 'Release reservation', exact: true }).click();
  await expect(page.getByRole('button', { name: 'New run in Slot 1', exact: true })).toBeVisible();
  expect(
    await page.evaluate(() => localStorage.getItem('emblem_rogue_slot_1_cloud_pending')),
  ).toBeNull();
  expect(errors).toEqual([]);
});

test('native orphan-owner cleanup failure has a warned local release at 640×480', async ({
  page,
}) => {
  await page.setViewportSize({ width: 640, height: 480 });
  const errors = await openPicker(page, { phone: false });
  const before = await page.evaluate(async () => {
    const { archiveAndDiscardSlot, retireSlotArchive } =
      await import('/src/engine/SlotRecovery.js');
    const ownerKey = 'emblem_rogue_slot_1_recovery_owner';
    const pendingKey = 'emblem_rogue_slot_1_cloud_pending';
    localStorage.setItem('emblem_rogue_slot_1_meta', '{damaged original');
    if (!archiveAndDiscardSlot(1).ok) throw new Error('fixture discard failed');
    localStorage.setItem(ownerKey, '{"version":1,"userId":"original-account"}');
    const remove = Storage.prototype.removeItem;
    let result;
    Storage.prototype.removeItem = function (key) {
      if (key === ownerKey) throw new Error('owner cleanup failed');
      return remove.call(this, key);
    };
    try {
      result = retireSlotArchive(1);
    } finally {
      Storage.prototype.removeItem = remove;
    }
    if (result.ok || localStorage.getItem('emblem_rogue_slot_1_quarantine') !== null)
      throw new Error('fixture did not reproduce failed owner retirement');
    // Browser adapter for native presentation policy. Device storage is absent,
    // so only the separately warned device-only choice acknowledges that risk.
    window.Capacitor = { nativePromise() {}, isNativePlatform: () => true };
    const scene = window.__emblemRogueGame.scene.getScene('SlotPicker');
    scene.drawSlots();
    return { owner: localStorage.getItem(ownerKey), pending: localStorage.getItem(pendingKey) };
  });
  await page.getByRole('button', { name: 'Review recovery for Slot 1', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Export recovery copy', exact: true })).toHaveCount(
    0,
  );
  await page.getByRole('button', { name: 'Release on this device only…', exact: true }).click();
  const confirm = page.getByRole('dialog', { name: 'Release Slot 1 locally?', exact: true });
  await expect(confirm).toContainText('may replace the cloud copy');
  await expect(
    page.getByRole('button', { name: 'Accept risk and release locally', exact: true }),
  ).toBeInViewport();
  await page.getByRole('button', { name: 'Keep reservation', exact: true }).click();
  expect(
    await page.evaluate(() => ({
      owner: localStorage.getItem('emblem_rogue_slot_1_recovery_owner'),
      pending: localStorage.getItem('emblem_rogue_slot_1_cloud_pending'),
    })),
  ).toEqual(before);
  await page.getByRole('button', { name: 'Release on this device only…', exact: true }).click();
  await page.getByRole('button', { name: 'Accept risk and release locally', exact: true }).click();
  await expect(page.getByRole('button', { name: 'New run in Slot 1', exact: true })).toBeVisible();
  expect(
    await page.evaluate(() => ({
      owner: localStorage.getItem('emblem_rogue_slot_1_recovery_owner'),
      pending: localStorage.getItem('emblem_rogue_slot_1_cloud_pending'),
    })),
  ).toEqual({ owner: null, pending: null });
  expect(errors).toEqual([]);
});

test('Title preserves every storage byte and Continue opens the picker when a save needs recovery', async ({
  page,
}) => {
  await page.setViewportSize({ width: 640, height: 480 });
  const errors = await openPicker(page, { phone: false });
  const before = await page.evaluate(async () => {
    localStorage.setItem('emblem_rogue_slot_2_meta', '{broken progression');
    localStorage.setItem(
      'emblem_rogue_slot_2_run',
      JSON.stringify({ savedAt: Date.now(), gold: 999 }),
    );
    const snapshot = Object.fromEntries(
      Object.keys(localStorage).map((key) => [key, localStorage.getItem(key)]),
    );
    const s = window.__emblemRogueGame.scene.getScene('SlotPicker');
    const { ensureSceneLoaded } = await import('/src/utils/sceneLoader.js');
    await ensureSceneLoaded(s, 'Title');
    s.scene.start('Title', { gameData: s.gameData });
    return snapshot;
  });
  await waitForScene(page, 'Title');
  expect(
    await page.evaluate(() =>
      Object.fromEntries(Object.keys(localStorage).map((key) => [key, localStorage.getItem(key)])),
    ),
  ).toEqual(before);
  await page.getByRole('button', { name: 'Continue · Select save', exact: true }).click();
  await waitForScene(page, 'SlotPicker');
  await expect(
    page.getByRole('button', { name: 'Review recovery for Slot 2', exact: true }),
  ).toBeVisible();
  expect(
    await page.evaluate(() =>
      Object.fromEntries(Object.keys(localStorage).map((key) => [key, localStorage.getItem(key)])),
    ),
  ).toEqual(before);
  expect(errors).toEqual([]);
});

async function openPicker(page, { phone, reduceMotion = false }) {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.addInitScript(
    (reduceMotion) =>
      localStorage.setItem(
        'emblem_rogue_settings',
        JSON.stringify({ musicVolume: 0, sfxVolume: 0, reduceMotion }),
      ),
    reduceMotion,
  );
  await page.goto(
    `/?devScene=battle&preset=battle_smoke&seed=42${phone ? '&mobilePreview=1' : ''}`,
  );
  await waitForScene(page, 'Battle');
  await page.evaluate(async () => {
    const s = window.__emblemRogueGame.scene.getScene('Battle');
    const { getMetaKey, getRunKey } = await import('/src/engine/SlotManager.js');
    const metaJson = { totalValor: 1240, totalSupply: 860 };
    const run = s.runManager.toJSON();
    // Slot 1: a veteran slot, suspended mid-battle in Act II.
    const suspended = {
      ...run,
      actIndex: 1,
      completedBattles: 9,
      savedAt: Date.now() - 42 * 60 * 1000,
      nodeMap: {
        ...run.nodeMap,
        nodes: run.nodeMap.nodes.map((node) =>
          node.id === run.currentNodeId ? { ...node, place: 'the_twins_bridge' } : node,
        ),
      },
      battleInProgress: {
        nodeId: null,
        isBoss: false,
        battleParams: { templateId: 'river_crossing' },
        checkpoint: { turn: 3 },
      },
    };
    localStorage.setItem(
      getMetaKey(1),
      JSON.stringify({ ...metaJson, runsStarted: 5, runsCompleted: 4, milestones: ['beatAct1'] }),
    );
    localStorage.setItem(getRunKey(1), JSON.stringify(suspended));
    // Slot 2: between runs.
    localStorage.setItem(
      getMetaKey(2),
      JSON.stringify({ ...metaJson, runsStarted: 3, runsCompleted: 3, milestones: [] }),
    );
    localStorage.removeItem(getRunKey(2));
    // Slot 3: empty.
    localStorage.removeItem(getMetaKey(3));
    localStorage.removeItem(getRunKey(3));
    const { ensureSceneLoaded } = await import('/src/utils/sceneLoader.js');
    await ensureSceneLoaded(s, 'SlotPicker');
    s.scene.start('SlotPicker', { gameData: s.gameData });
  });
  await waitForScene(page, 'SlotPicker');
  await expect(page.getByRole('dialog', { name: 'Select save', exact: true })).toBeVisible();
  return errors;
}

for (const vp of phoneSizes(VIEWPORTS)) {
  test(`all three candles fit without scrolling at ${vp.width}x${vp.height}`, async ({
    browser,
  }) => {
    const context = await browser.newContext({
      viewport: { width: vp.width, height: vp.height },
      ...(vp.phone ? { hasTouch: true, isMobile: true, deviceScaleFactor: 2 } : {}),
    });
    const page = await context.newPage();
    const errors = await openPicker(page, vp);
    const menu = page.getByRole('dialog', { name: 'Select save', exact: true });
    await expect(menu).toContainText("Battle suspended at The Twins' Bridge");
    await expect(menu).toContainText('Edric');
    await expect(menu).toContainText('42 min ago');
    await expect(menu).toContainText('Home Base');
    await expect(menu).toContainText('An unlit candle');
    const layout = await page.evaluate(() => {
      const body = document.querySelector('.sp-shrine .re-menu-body');
      const inView = (el) => {
        const r = el.getBoundingClientRect();
        return (
          r.top >= -0.5 &&
          r.left >= -0.5 &&
          r.bottom <= window.innerHeight + 0.5 &&
          r.right <= window.innerWidth + 0.5
        );
      };
      const cards = [...document.querySelectorAll('.sp-card')];
      return {
        scrolls: body.scrollHeight > body.clientHeight + 1,
        cards: cards.length,
        primaries: cards.map((c) => {
          const b = c.querySelector('.sp-primary');
          const r = b.getBoundingClientRect();
          return { inView: inView(b), height: r.height };
        }),
        deletes: [...document.querySelectorAll('.sp-delete')].map((b) => {
          const r = b.getBoundingClientRect();
          return Math.min(r.width, r.height);
        }),
        cutSaved: [...document.querySelectorAll('.sp-saved')].filter(
          (el) => el.scrollWidth > el.clientWidth + 1,
        ).length,
        // Titles clamp at two lines; nothing spills sideways.
        spill: [...document.querySelectorAll('.sp-card *')].some(
          (el) =>
            el.getBoundingClientRect().right >
            el.closest('.sp-card').getBoundingClientRect().right + 1,
        ),
      };
    });
    expect(layout.scrolls).toBe(false);
    expect(layout.cards).toBe(3);
    expect(layout.primaries.every((p) => p.inView && p.height >= 44)).toBe(true);
    expect(layout.deletes).toHaveLength(2);
    expect(layout.deletes.every((size) => size >= 44)).toBe(true);
    expect(layout.spill).toBe(false);
    expect(layout.cutSaved).toBe(0);
    // Contract names stay: routing tests select and delete by these.
    await expect(page.getByRole('button', { name: 'Select Slot 1', exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Delete Slot 2', exact: true })).toBeVisible();
    await expect(
      page.getByRole('button', { name: 'New run in Slot 3', exact: true }),
    ).toBeVisible();
    expect(errors).toEqual([]);
    await context.close();
  });
}

test('delete asks first; an empty candle begins a new run in that slot', async ({ browser }) => {
  const context = await browser.newContext({
    viewport: { width: 844, height: 390 },
    hasTouch: true,
    isMobile: true,
    deviceScaleFactor: 2,
  });
  const page = await context.newPage();
  const errors = await openPicker(page, { phone: true });
  await page.getByRole('button', { name: 'Delete Slot 2', exact: true }).tap();
  const confirm = page.getByRole('dialog', { name: 'Delete Slot 2?', exact: true });
  await expect(confirm).toBeVisible();
  await confirm.getByRole('button', { name: 'Delete save', exact: true }).tap();
  await expect(confirm).toHaveCount(0);
  await expect(page.locator('.sp-card[data-slot="2"]')).toContainText('An unlit candle');
  expect(await page.evaluate(() => localStorage.getItem('emblem_rogue_slot_2_meta'))).toBeNull();

  await page.getByRole('button', { name: 'New run in Slot 3', exact: true }).tap();
  // An empty slot is offered the prologue first (docs/specs/prologue-chapter.md §4).
  const offer = page.getByRole('dialog', { name: 'Begin the first thread?', exact: true });
  await expect(offer).toBeVisible();
  await offer.getByRole('button', { name: 'Skip to the first run', exact: true }).tap();
  await waitForScene(page, 'NodeMap');
  expect(
    await page.evaluate(() => ({
      meta: localStorage.getItem('emblem_rogue_slot_3_meta') !== null,
      active: window.__emblemRogueGame.registry.get('activeSlot'),
    })),
  ).toEqual({ meta: true, active: 3 });
  expect(errors).toEqual([]);
  await context.close();
});

test('reduced motion stills the embers and the candle flames', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 844, height: 390 } });
  const page = await context.newPage();
  const errors = await openPicker(page, { phone: true, reduceMotion: true });
  const still = await page.evaluate(() => ({
    still: document.querySelector('.sp-shrine').classList.contains('is-still'),
    embers: getComputedStyle(document.querySelector('.sp-embers')).display,
    flame: getComputedStyle(document.querySelector('.sp-candle.is-lit .sp-flame')).animationName,
  }));
  expect(still).toEqual({ still: true, embers: 'none', flame: 'none' });
  await page.getByRole('button', { name: 'Select Slot 2', exact: true }).click();
  await waitForScene(page, 'HomeBase');
  expect(errors).toEqual([]);
  await context.close();
});

// Regression: the router refuses scene starts for 350 ms after the previous one, and
// continuing to Home Base did not retry, so a tap as soon as the picker appeared was
// silently dropped (the flare played and nothing happened).
test('a slot tapped the moment the picker appears still continues', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.addInitScript(() =>
    localStorage.setItem('emblem_rogue_settings', JSON.stringify({ musicVolume: 0, sfxVolume: 0 })),
  );
  await page.goto('/?devScene=homebase');
  await waitForScene(page, 'HomeBase');
  // Slot 1 is between runs (one run started): selecting it goes to Home Base.
  await page.evaluate(async () => {
    const g = window.__emblemRogueGame;
    const { getMetaKey, setActiveSlot } = await import('/src/engine/SlotManager.js');
    const meta = g.registry.get('meta');
    meta.storageKey = getMetaKey(1);
    meta.runsStarted = 1;
    meta._save();
    setActiveSlot(1);
  });
  await page.evaluate(() => history.replaceState(null, '', '/'));
  await page.reload();
  await waitForScene(page, 'Title');
  await page.getByRole('button', { name: 'Save Slots', exact: true }).click();
  // Click on the first frame where the picker is active and its card is on screen.
  await page.evaluate(
    () =>
      new Promise((resolve) => {
        const tick = () => {
          const button = document.querySelector('button[aria-label="Select Slot 1"]');
          if (window.__sceneState?.activeScene === 'SlotPicker' && button) {
            button.click();
            resolve();
          } else requestAnimationFrame(tick);
        };
        tick();
      }),
  );
  await waitForScene(page, 'HomeBase');
  expect(errors).toEqual([]);
});
