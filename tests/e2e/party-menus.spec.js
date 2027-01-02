import { test, expect, devices } from '@playwright/test';
import { waitForScene } from './helpers.js';
test.use({ ...devices['iPhone SE'], viewport: { width: 667, height: 375 } });
async function boot(page) {
  await page.goto('/?devScene=battle&preset=battle_smoke&seed=42&mobilePreview=1&battleLab=1');
  await waitForScene(page, 'Battle');
}
test('deployment locks commander, preserves selections through roster and confirms once', async ({
  page,
}) => {
  await boot(page);
  await page.evaluate(() => {
    const s = window.__emblemRogueGame.scene.getScene('Battle');
    s.runManager.lastDeployment = [];
    s.showDeployScreen(s.runManager.roster, { min: 2, max: 2 }, (units) => {
      window.deployedNames = units.map((u) => u.name);
    });
  });
  const dialog = page.getByRole('dialog', { name: 'Deploy units', exact: true });
  await expect(dialog.getByRole('button', { name: 'Choose 1 more', exact: true })).toBeDisabled();
  await dialog.getByRole('button', { name: /Edric/ }).tap({ force: true });
  await expect(dialog).toContainText('1 / 2 selected');
  await dialog.getByRole('button', { name: /Sera/ }).tap();
  await dialog.getByRole('button', { name: 'Roster', exact: true }).tap();
  const sheet = page.getByRole('dialog', { name: 'Manage roster', exact: true });
  await expect(sheet).toBeVisible();
  // The deploy screen's Roster opens on its overview, where Close leaves it.
  await expect(sheet.locator('nav.mr-grid')).toBeVisible();
  await page.getByRole('button', { name: 'Close', exact: true }).tap();
  await expect(dialog).toContainText('2 / 2 selected');
  await page.screenshot({ path: 'test-results/deployment-se.png' });
  await dialog.getByRole('button', { name: 'Deploy', exact: true }).tap();
  await expect(dialog).toHaveCount(0);
  expect(await page.evaluate(() => window.deployedNames)).toEqual(['Edric', 'Sera']);
});
for (const type of ['boss', 'lord'])
  test(`${type} recruitment shows portraits and resolves once`, async ({ page }) => {
    await boot(page);
    await page.evaluate(async (type) => {
      const s = window.__emblemRogueGame.scene.getScene('Battle');
      const module = await import(
        type === 'boss' ? '/src/ui/BossRecruitOverlay.js' : '/src/ui/LordArrivalOverlay.js'
      );
      const Class = type === 'boss' ? module.BossRecruitOverlay : module.LordArrivalOverlay;
      window.arrivalCount = 0;
      new Class(s, s.runManager, s.gameData).show((unit) => {
        window.arrivalCount++;
        window.arrivalName = unit?.name;
      });
    }, type);
    const dialog = page.getByRole('dialog', {
      name: type === 'boss' ? 'Boss recruit' : 'Lord arrival',
      exact: true,
    });
    await expect(dialog).toBeVisible();
    await expect(dialog.locator('img').first()).toBeVisible();
    if (type === 'lord') {
      await page.keyboard.press('Escape');
      await expect(dialog).toContainText('Choose a lord');
    }
    await page.screenshot({ path: `test-results/${type}-arrival-se.png` });
    await dialog
      .getByRole('button', { name: type === 'boss' ? 'Recruit' : 'Welcome', exact: true })
      .tap();
    await expect(dialog).toHaveCount(0);
    expect(await page.evaluate(() => window.arrivalCount)).toBe(1);
    expect(await page.evaluate(() => window.arrivalName)).toBeTruthy();
  });

test('lord reroll is consumed once and shutdown removes the menu', async ({ page }) => {
  await boot(page);
  await page.evaluate(async () => {
    const s = window.__emblemRogueGame.scene.getScene('Battle');
    s.runManager.metaEffects.thirdLordMode = 'pick3_reroll';
    const { LordArrivalOverlay } = await import('/src/ui/LordArrivalOverlay.js');
    new LordArrivalOverlay(s, s.runManager, s.gameData).show(() => {});
  });
  const dialog = page.getByRole('dialog', { name: 'Lord arrival', exact: true });
  await dialog.getByRole('button', { name: 'Reroll', exact: true }).tap();
  await expect(dialog.getByRole('button', { name: 'Reroll', exact: true })).toHaveCount(0);
  expect(
    await page.evaluate(
      () => window.__emblemRogueGame.scene.getScene('Battle').runManager.thirdLordRerolled,
    ),
  ).toBe(true);
  await page.evaluate(() =>
    window.__emblemRogueGame.scene.getScene('Battle').events.emit('shutdown'),
  );
  await expect(dialog).toHaveCount(0);
});

test('arrival details reuse roster and cancel skips only optional recruits', async ({ page }) => {
  await boot(page);
  await page.evaluate(async () => {
    const s = window.__emblemRogueGame.scene.getScene('Battle');
    const { BossRecruitOverlay } = await import('/src/ui/BossRecruitOverlay.js');
    window.skipped = false;
    new BossRecruitOverlay(s, s.runManager, s.gameData).show((unit) => {
      window.skipped = unit === null;
    });
  });
  const dialog = page.getByRole('dialog', { name: 'Boss recruit', exact: true });
  await dialog.getByRole('button', { name: 'Full unit details', exact: true }).tap();
  const inspect = page.getByRole('dialog', { name: 'Inspect roster', exact: true });
  await expect(inspect).toContainText('In battle');
  await inspect.getByRole('button', { name: 'Close', exact: true }).tap();
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  expect(await page.evaluate(() => window.skipped)).toBe(true);
});

test('deployment survives rotation without hiding its confirm control', async ({ page }) => {
  await boot(page);
  await page.evaluate(() => {
    const s = window.__emblemRogueGame.scene.getScene('Battle');
    s.showDeployScreen(s.runManager.roster, { min: 1, max: 2 }, () => {});
  });
  const dialog = page.getByRole('dialog', { name: 'Deploy units', exact: true });
  for (const viewport of [
    { width: 375, height: 667 },
    { width: 667, height: 375 },
  ]) {
    await page.setViewportSize(viewport);
    await expect(
      dialog.getByRole('button', { name: 'Deploy 1 of 2', exact: true }),
    ).toBeInViewport();
    expect(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
  }
});

test('remembered deployment restores survivors, keeps commander, and can clear optional picks', async ({
  page,
}, info) => {
  await boot(page);
  await page.evaluate(() => {
    const s = window.__emblemRogueGame.scene.getScene('Battle');
    s.runManager.lastDeployment = ['Edric', 'Missing recruit', 'Sera'];
    s.showDeployScreen(s.runManager.roster, { min: 2, max: 2 }, (units) => {
      window.deployedNames = units.map((u) => u.name);
    });
  });
  const dialog = page.getByRole('dialog', { name: 'Deploy units', exact: true });
  await expect(dialog).toContainText('2 / 2 selected');
  await dialog.getByRole('button', { name: 'Clear optional selections', exact: true }).tap();
  await expect(dialog).toContainText('1 / 2 selected');
  await expect(dialog.getByRole('button', { name: 'Choose 1 more', exact: true })).toBeDisabled();
  await dialog.getByRole('button', { name: 'Last team', exact: true }).tap();
  await expect(dialog).toContainText('2 / 2 selected');
  await page.screenshot({ path: info.outputPath('deployment-memory.png') });
  await dialog.getByRole('button', { name: 'Deploy', exact: true }).tap();
  expect(await page.evaluate(() => window.deployedNames)).toEqual(['Edric', 'Sera']);
});

// 2026-09-29: the roster has no cap and Act IV deploys up to 8 (+2 with Tactical
// Advantage and the Scout Blessing). A long list must scroll, stop at the max and keep
// its confirm control reachable on a phone.
test('a roster past the old cap deploys ten, and stops at the max', async ({ page }, info) => {
  test.slow(); // ten taps, each re-rendering a sixteen-row list
  await boot(page);
  const reserveCount = await page.evaluate(() => {
    const s = window.__emblemRogueGame.scene.getScene('Battle');
    const base = s.runManager.roster;
    const extra = Array.from({ length: 16 - base.length }, (_, i) => ({
      ...structuredClone(base[base.length - 1]),
      name: `Reserve ${String(i + 1).padStart(2, '0')}`,
      isLord: false,
    }));
    s.runManager.roster = [...base, ...extra];
    s.runManager.lastDeployment = [];
    s.showDeployScreen(s.runManager.roster, { min: 5, max: 10 }, (units) => {
      window.deployedNames = units.map((u) => u.name);
    });
    return extra.length;
  });
  const dialog = page.getByRole('dialog', { name: 'Deploy units', exact: true });
  await expect(dialog).toContainText('/ 10 selected · Minimum 5');
  const reserves = dialog.getByRole('button', { name: /Reserve \d\d/ });
  await expect(reserves).toHaveCount(reserveCount);
  // The commander is pre-selected: nine reserves fill the ten slots.
  await expect(dialog).toContainText('1 / 10 selected');
  for (let i = 0; i < 9; i++) {
    await reserves.nth(i).tap();
    await expect(dialog).toContainText(`${i + 2} / 10 selected`);
  }
  // Full: the unpicked rows are disabled, and a forced eleventh pick is refused.
  await expect(reserves.last()).toHaveAttribute('aria-disabled', 'true');
  await reserves.last().tap({ force: true });
  await expect(reserves.last()).toHaveAttribute('aria-pressed', 'false');
  await expect(dialog).toContainText('10 / 10 selected');
  // The screen says why the press did nothing.
  await expect(dialog.getByRole('alert')).toHaveText(
    'All 10 places are taken. Tap someone to leave them out.',
  );
  const deploy = dialog.getByRole('button', { name: 'Deploy', exact: true });
  await expect(deploy).toBeEnabled();
  await deploy.scrollIntoViewIfNeeded();
  await expect(deploy).toBeInViewport();
  await page.screenshot({ path: info.outputPath('deployment-ten.png') });
  await deploy.tap();
  await expect(dialog).toHaveCount(0);
  expect(await page.evaluate(() => window.deployedNames.length)).toBe(10);
});

test('upright, ten places keep to one row and every card shows its whole text', async ({
  page,
}, info) => {
  await page.setViewportSize({ width: 375, height: 667 });
  await boot(page);
  await page.evaluate(() => {
    const s = window.__emblemRogueGame.scene.getScene('Battle');
    const base = s.runManager.roster;
    const named = [
      // The longest names and classes the game has.
      ['Rosamund', 'Wyvern Lord'],
      ['Constance', 'Pegasus Knight'],
      ['Benedetta', 'Light Priestess'],
      ['Emmeline', 'Swordmaster'],
    ].map(([name, className]) => ({
      ...structuredClone(base[base.length - 1]),
      name,
      className,
      isLord: false,
    }));
    s.runManager.roster = [...base, ...named];
    s.runManager.lastDeployment = [];
    s.showDeployScreen(s.runManager.roster, { min: 4, max: 10 }, () => {});
  });
  const dialog = page.getByRole('dialog', { name: 'Deploy units', exact: true });
  await expect(dialog.locator('.dp-slot')).toHaveCount(10);
  await page.screenshot({ path: info.outputPath('deployment-upright.png') });
  const seen = await dialog.evaluate((el) => ({
    slotRows: new Set([...el.querySelectorAll('.dp-slot')].map((s) => s.offsetTop)).size,
    columns: new Set([...el.querySelectorAll('.dp-unit')].map((c) => c.offsetLeft)).size,
    // Text cut off at its own edge, or poking out of its card.
    cut: [...el.querySelectorAll('.dp-unit')]
      .filter((card) => {
        const box = card.getBoundingClientRect();
        return [...card.querySelectorAll('strong, small, .dp-life')].some((text) => {
          const t = text.getBoundingClientRect();
          return (
            text.scrollWidth > text.clientWidth + 1 || t.bottom > box.bottom || t.top < box.top
          );
        });
      })
      .map((card) => card.querySelector('strong').textContent),
  }));
  expect(seen).toEqual({ slotRows: 1, columns: 2, cut: [] });
  await expect(dialog.getByRole('button', { name: 'Choose 3 more', exact: true })).toBeInViewport();
});
