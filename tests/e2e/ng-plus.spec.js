// NG+ at Home Base (docs/specs/ng-plus.md): buy it, pick who rides again from a Black Sun win,
// bring a veteran, and see the NG+ switch on the difficulty screen. Played by taps on the DOM.
import { test, expect, devices } from '@playwright/test';
import { waitForScene } from './helpers.js';

test.use({ ...devices['iPhone 13'], viewport: { width: 844, height: 390 } });

async function boot(page) {
  await page.goto('/?devScene=homebase&mobilePreview=1');
  await waitForScene(page, 'HomeBase');
  await expect(page.getByRole('dialog', { name: 'Home base', exact: true })).toBeVisible();
}

/** A won Black Sun run's survivors, as the run's end would store them. */
async function seedWin(page) {
  await page.evaluate(() => {
    const s = window.__emblemRogueGame.scene.getScene('HomeBase');
    const { meta } = s;
    for (const m of ['beatGame', 'beatDusk', 'beatHard', 'beatLunatic']) meta.milestones.add(m);
    meta.addValor(2000);
    meta.addSupply(2000);
    const elixir = s.gameData.consumables.find((c) => c.name === 'Elixir');
    const axe = s.gameData.weapons.find((w) => w.name === 'Steel Axe');
    meta.ngPlus.pendingRide = {
      runId: 'run-e2e',
      difficultyId: 'lunatic',
      endedAt: 1,
      candidates: [
        {
          ref: 'u1',
          kind: 'lord',
          name: 'Edric',
          className: 'Lord',
          level: 12,
          tier: 'promoted',
          recordId: null,
          identity: null,
          items: [{ ...elixir, uid: 'itm_e2e_elixir' }],
          skills: ['sol'],
          skillKinds: { sol: 'skill' },
        },
        {
          ref: 'u4',
          kind: 'recruit',
          name: 'Bjorn',
          className: 'Warrior',
          level: 8,
          tier: 'promoted',
          recordId: null,
          identity: {
            className: 'Fighter',
            growths: { HP: 80, STR: 55, MAG: 0, SKL: 40, SPD: 35, DEF: 30, RES: 10, LCK: 30 },
            traits: [],
            traitAttackStat: null,
            markId: null,
            portraitVariant: null,
          },
          items: [{ ...axe, uid: 'itm_e2e_axe' }],
          skills: ['vantage', 'shove'],
          skillKinds: { vantage: 'skill', shove: 'ability' },
        },
      ],
    };
    meta.ngPlus.rev += 1;
    meta._save();
    s.mobileHome.render();
  });
}

test('buy NG+, pick who rides again, bring a veteran, and start NG+ on Black Sun', async ({
  page,
}) => {
  await boot(page);
  // A save that has not won Black Sun has no NG+ tab.
  await expect(page.locator('[data-focus="ngplus"]')).toHaveCount(0);
  await seedWin(page);
  await page.locator('[data-focus="ngplus"]').tap();
  const unlock = page.locator('[data-focus="ng-unlock"]');
  await expect(unlock).toBeEnabled();
  await unlock.tap();
  await expect(page.locator('.mu-status')).toHaveText('New Game+ unlocked.');

  // Who rides again: Bjorn keeps Forestall and the Steel Axe.
  await page.locator('[data-focus="ride-u4"]').tap();
  await expect(page.locator('[data-focus="ride-u4"]')).toHaveAttribute('aria-pressed', 'true');
  await page.locator('[data-focus="keep-skill-vantage"]').tap();
  await page.locator('[data-focus="keep-item-itm_e2e_axe"]').tap();
  await expect(page.locator('[data-focus="keep-skill-vantage"]')).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  // Opening Edric and back never drops Bjorn's choices; Edric leaves the pick by his button.
  await page.locator('[data-focus="ride-u1"]').tap();
  await expect(page.locator('[data-focus="keep-skill-sol"]')).toBeVisible();
  await page.locator('[data-focus="ride-u4"]').tap();
  await expect(page.locator('[data-focus="keep-skill-vantage"]')).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await page.locator('[data-focus="ride-u1"]').tap();
  await page.locator('[data-focus="unpick-u1"]').tap();
  await expect(page.locator('[data-focus="ride-u1"]')).toHaveAttribute('aria-pressed', 'false');

  // Begin Run asks once while the pick is open, and the warning says what is unsent.
  await page.locator('[data-focus="begin"]').tap();
  await expect(page.locator('.mu-status')).toContainText('Who rides again? still has');
  await expect(page.locator('[data-focus="begin"]')).toHaveText('Begin anyway');
  await page.locator('[data-focus="ngplus"]').tap();
  await expect(page.locator('[data-focus="begin"]')).toHaveText('Begin Run');
  await page.locator('[data-focus="ride-u4"]').tap();

  await page.locator('[data-focus="ng-commit"]').tap();
  // The pick stays open for the lord's slot; Bjorn is sent and cannot be sent again.
  await expect(page.locator('.mu-status')).toHaveText(
    'Sent to the Barracks. Pick the rest, or tap Done.',
  );
  await expect(page.locator('[data-focus="ride-u4"]')).toBeDisabled();
  await expect(page.locator('[data-focus="ride-u4"]')).toContainText('Sent to the Barracks');

  // Edric then fills the lord's slot, which closes the pick.
  await page.locator('[data-focus="ride-u1"]').tap();
  await page.locator('[data-focus="keep-skill-sol"]').tap();
  await page.locator('[data-focus="ng-commit"]').tap();
  await expect(page.locator('.mu-status')).toHaveText(
    'The Barracks is ready for the next NG+ run.',
  );
  await expect(page.locator('[data-focus^="ride-"]')).toHaveCount(0);

  // The Barracks: bring Bjorn into the next NG+ run, saved across a reload.
  const vet = page.locator('[data-focus^="vet-vet:"]');
  await expect(vet).toContainText('Bjorn');
  await vet.tap();
  // The Pack: Forestall starts equipped and the axe is held, every NG+ run, set once.
  const packSkill = page.locator('[data-focus="pack-skill-vantage"]');
  await expect(packSkill).toHaveText('Forestall · May wait on the bench');
  await packSkill.tap();
  await expect(packSkill).toHaveText('Forestall · Starts equipped');
  await expect(packSkill).toHaveAttribute('aria-pressed', 'true');
  await page.locator('[data-focus="pack-item-itm_e2e_axe"]').tap();
  await expect(page.locator('[data-focus="pack-item-itm_e2e_axe"]')).toHaveText('Steel Axe · Held');
  await page.locator('[data-focus^="bring-"]').tap();
  await expect(vet).toContainText('Bringing');
  expect(
    await page
      .locator('.mh-screen')
      .evaluate((el) => el.scrollWidth <= el.clientWidth && el.scrollHeight <= el.clientHeight),
  ).toBe(true);
  await page.reload();
  await waitForScene(page, 'HomeBase');
  await page.locator('[data-focus="ngplus"]').tap();
  await expect(page.locator('[data-focus^="vet-vet:"]')).toContainText('Bringing');
  await page.locator('[data-focus^="vet-vet:"]').tap();
  await expect(page.locator('[data-focus="pack-skill-vantage"]')).toHaveAttribute(
    'aria-pressed',
    'true',
  );

  // The difficulty screen offers NG+ on Black Sun only, never on Dusk or Nightfall.
  await page.getByRole('button', { name: 'Begin Run', exact: true }).tap();
  await waitForScene(page, 'DifficultySelect');
  await page.locator('[data-mode="dusk"]').tap();
  await expect(page.locator('[data-focus="ngplus"]')).toHaveCount(0);
  await page.locator('[data-mode="hard"]').tap();
  await expect(page.locator('[data-focus="ngplus"]')).toHaveCount(0);
  await page.locator('[data-mode="lunatic"]').tap();
  const toggle = page.locator('[data-focus="ngplus"]');
  // Bjorn and Edric have ridden once each: the switch names the run's Echo.
  await expect(toggle).toHaveText('New Game+: On · Echo 2');
  await expect(page.locator('.ch-banner-detail')).toContainText('1 veteran rides with you');
  await toggle.tap();
  await expect(toggle).toHaveText('New Game+: Off');
});

for (const [width, height] of [
  [640, 480],
  [844, 390],
  [390, 844],
])
  test(`the NG+ tab fits ${width}x${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await boot(page);
    await seedWin(page);
    await page.locator('[data-focus="ngplus"]').tap();
    await page.locator('[data-focus="ng-unlock"]').tap();
    await page.locator('[data-focus="ride-u4"]').tap();
    expect(
      await page
        .locator('.mh-screen')
        .evaluate((el) => el.scrollWidth <= el.clientWidth && el.scrollHeight <= el.clientHeight),
    ).toBe(true);
    // The list never shrinks to a sliver under a long card.
    const list = await page.locator('.mh-screen .mu-list').boundingBox();
    expect(list.height).toBeGreaterThanOrEqual(100);
    const commit = await page.locator('[data-focus="ng-commit"]').boundingBox();
    expect(commit.height).toBeGreaterThanOrEqual(32);
    await page.screenshot({ path: `test-results/ng-plus-${width}.png` });
  });

test('buy NG+ tab upgrades: a Barracks Wing tier and a Seer’s Lantern tier', async ({ page }) => {
  await boot(page);
  await seedWin(page);
  await page.locator('[data-focus="ngplus"]').tap();
  await page.locator('[data-focus="ng-unlock"]').tap();
  await page.evaluate(() => {
    const { meta } = window.__emblemRogueGame.scene.getScene('HomeBase');
    meta.addValor(2000 - meta.totalValor);
    meta.addSupply(2000 - meta.totalSupply);
  });
  await page.locator('[data-focus="ng-upgrade-barracks_wing"]').tap();
  await expect(page.locator('.mh-screen')).toContainText('Next: 800 Valor + 800 Supply');
  // The Buy button shows (at least a full tap's height) without scrolling the detail pane.
  const buyBox = await page.locator('[data-focus="ng-buy-barracks_wing"]').boundingBox();
  const paneBox = await page.locator('.mu-copy').boundingBox();
  expect(paneBox.y + paneBox.height - buyBox.y).toBeGreaterThanOrEqual(32);
  await page.locator('[data-focus="ng-buy-barracks_wing"]').tap();
  await expect(page.locator('[data-focus="ng-upgrade-barracks_wing"]')).toContainText(
    'Tier 1/4 · Brings 3 recruit veterans.',
  );
  await page.locator('[data-focus="ng-upgrade-seers_lantern"]').tap();
  await page.locator('[data-focus="ng-buy-seers_lantern"]').tap();
  await expect(page.locator('[data-focus="ng-upgrade-seers_lantern"]')).toContainText(
    'Tier 1/5 · +1 Vision charge.',
  );
  // Both currencies paid (800 + 600 of each) and the tiers saved.
  await page.reload();
  await waitForScene(page, 'HomeBase');
  const saved = await page.evaluate(() => {
    const { meta } = window.__emblemRogueGame.scene.getScene('HomeBase');
    return {
      valor: meta.totalValor,
      supply: meta.totalSupply,
      wing: meta.ngPlusUpgradeTier('barracks_wing'),
      lantern: meta.ngPlusUpgradeTier('seers_lantern'),
      vision: meta.getActiveEffects().visionChargesBonus,
    };
  });
  expect(saved).toEqual({ valor: 600, supply: 600, wing: 1, lantern: 1, vision: 1 });
});
