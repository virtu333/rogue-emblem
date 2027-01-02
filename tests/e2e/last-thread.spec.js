// The last thread's battle and ending through the real game (docs/specs/last-thread.md), from
// its review links (`?devScene=lastthread&part=…`, src/utils/devLastThread.js). Failure modes:
//   - the first bar empties and the battle is won, or the bar never fills again
//   - the run's save holds a unit by its class, or without what the battle took from it
//   - Ring is not among Sera's commands, or the names do not come back with it
//   - the truce at the Lieutenant's door is not kept, or Sera cannot talk to him from a few tiles off
//   - a scene hangs: the ending never reaches the results, with or without Skip
//   - the results leave out what the ending pays
//   - the loom at camp is missing, or its card cannot be closed
import { test, expect } from '@playwright/test';
import {
  PORTRAIT_PHONES,
  battleRail,
  expectNoSidewaysScroll,
  pageErrors,
  phone,
  quietSettings,
  tapTile,
} from './portraitHelpers.js';

test.setTimeout(150_000);

async function open(page, part) {
  await quietSettings(page);
  await page.goto(`/?devScene=lastthread&part=${part}`);
}

/** Press whatever a scene offers, by its name, until `done` holds in the page. */
async function pressUntil(page, names, done, timeout = 110_000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    if (await page.evaluate(done).catch(() => false)) return;
    await page
      .evaluate((names) => {
        const seen = [...document.querySelectorAll('button')].filter(
          (b) => b.getClientRects().length && !b.disabled,
        );
        for (const name of names) {
          const button = seen.find((b) => b.textContent.trim().startsWith(name));
          if (button) return button.click();
        }
        document.querySelector('.lt-fin')?.click();
      }, names)
      .catch(() => {});
    await page.waitForTimeout(200);
  }
  throw new Error(`still waiting for ${done}`);
}

const idleIn = (phase) => `(() => {
  const s = window.__emblemRogueGame?.scene.getScene('Battle');
  return s?._lastBattleState?.phase === '${phase}' && s.battleState === 'PLAYER_IDLE' &&
    Boolean(s.playerUnits[0]?.graphic) && !document.querySelector('.re-dialogue');
})()`;
const board = (page) =>
  page.evaluate(() => {
    const s = window.__emblemRogueGame.scene.getScene('Battle');
    const entity = s.enemyUnits.find((u) => u.isEntity);
    return {
      names: s.playerUnits.map((u) => u.name),
      saved: s.runManager.toJSON().roster.map((u) => u.name),
      whole: s.playerUnits.every((u) => u.currentHP === u.stats.HP),
      entity: [entity.currentHP, entity.stats.HP],
      turn: s.turnManager.turnNumber,
    };
  });

test.describe('the last battle', () => {
  test.use(phone(PORTRAIT_PHONES[0]));

  test('fills its bar again, and Ring brings the names back', async ({ page }) => {
    const errors = pageErrors(page);
    await open(page, 'bell');
    await pressUntil(page, ['Skip', 'Continue'], idleIn('nameless'));
    const first = await board(page);
    expect(first.names).toContain('Great Lord');
    expect(first.names).not.toContain('Edric');
    expect(first.saved).toEqual(expect.arrayContaining(['Edric', 'Sera']));
    expect(first.entity[1]).toBe(63);

    await page.evaluate(() => {
      const s = window.__emblemRogueGame.scene.getScene('Battle');
      const entity = s.enemyUnits.find((u) => u.isEntity);
      const near = s.playerUnits.find(
        (u) => u._look?.name === 'Edric' && Math.abs(u.col - entity.col) <= 2,
      );
      entity.currentHP = 1;
      s.selectedUnit = near;
      // Certain to land: this is about what an empty bar does, not the roll.
      near.weapon = { ...near.weapon, hit: 999 };
      void s.executeCombat(near, entity);
    });
    await pressUntil(page, ['Skip'], idleIn('taken'));
    const taken = await board(page);
    expect(taken.entity).toEqual([150, 150]);
    expect(taken.turn).toBe(first.turn + 1);
    expect(taken.names).toEqual(first.names);

    const sera = await page.evaluate(() => {
      const s = window.__emblemRogueGame.scene.getScene('Battle');
      const unit = s.playerUnits.find((u) => u._look?.name === 'Sera');
      return [unit.col, unit.row];
    });
    await tapTile(page, ...sera);
    await tapTile(page, ...sera);
    const ring = battleRail(page).getByRole('button', { name: 'Ring', exact: true });
    await expect(ring).toHaveClass(/mb-story/); // gold: the one thing to do here
    await ring.tap();
    await pressUntil(page, ['Skip'], idleIn('named'));
    const named = await board(page);
    expect(named.names).toEqual(expect.arrayContaining(['Edric', 'Serafen', 'Emrys']));
    expect(named.saved).toEqual(expect.arrayContaining(['Edric', 'Sera']));
    expect(named.saved).not.toContain('Emrys');
    expect(named.whole).toBe(true);
    await expectNoSidewaysScroll(page);
    expect(errors).toEqual([]);
  });
});

test.describe('his door', () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  test('nobody strikes first, and Sera talks from four tiles', async ({ page }) => {
    const errors = pageErrors(page);
    const turn = (n) => `(() => {
      const s = window.__emblemRogueGame?.scene.getScene('Battle');
      return s?.battleState === 'PLAYER_IDLE' && s.turnManager.turnNumber === ${n} &&
        Boolean(s.playerUnits[0]?.graphic) && !document.querySelector('.re-dialogue');
    })()`;
    const field = () =>
      page.evaluate(() => {
        const s = window.__emblemRogueGame.scene.getScene('Battle');
        return {
          army: s.playerUnits.map((u) => u.currentHP),
          foes: s.enemyUnits.map((u) => [u.name, u.col, u.row, u.currentHP]),
        };
      });
    await open(page, 'gate');
    // His card, his lines, then the truce: a tap on the map hurries the first of them.
    await expect
      .poll(
        async () => {
          await page.mouse.click(30, 400);
          const next = page.getByRole('button', { name: 'Continue', exact: true });
          if (await next.isVisible()) await next.click({ timeout: 1000 }).catch(() => {});
          return page.evaluate(`${turn(1)} && (() => {
            const s = window.__emblemRogueGame.scene.getScene('Battle');
            return s.enemyUnits.every((u) => u._truce) && !s.isStoryInputLocked();
          })()`);
        },
        { timeout: 60_000, intervals: [400] },
      )
      .toBe(true);
    const before = await field();
    await page.evaluate(() => {
      const s = window.__emblemRogueGame.scene.getScene('Battle');
      s.forceEndTurn();
    });
    await pressUntil(page, [], turn(2));
    expect(await field()).toEqual(before);

    await page.evaluate(() => {
      const s = window.__emblemRogueGame.scene.getScene('Battle');
      const him = s.enemyUnits.find((u) => u.isBoss);
      const sera = s.playerUnits.find((u) => u.name === 'Sera');
      Object.assign(sera, { col: him.col + 4, row: him.row });
      s.updateUnitPosition(sera);
      s.selectUnit(sera);
      s.showActionMenu(sera);
    });
    await page.getByRole('button', { name: /^(\d\s*)?Talk/ }).click();
    await pressUntil(
      page,
      ['Continue', 'Skip'],
      `(() => {
        const s = window.__emblemRogueGame.scene.getScene('Battle');
        return s?.runManager?.lastThread?.named === true && s.battleState === 'BATTLE_END';
      })()`,
    );
    expect(errors).toEqual([]);
  });
});

test.describe('the ending', () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  test('runs to the results with every scene skipped, and pays', async ({ page }) => {
    const errors = pageErrors(page);
    await open(page, 'ending');
    const deed = page.locator('.gr-deed-layer.is-done');
    await pressUntil(
      page,
      ['Skip', 'Go in after', 'Continue'],
      `Boolean(document.querySelector('.gr-deed-layer.is-done'))`,
    );
    await deed.getByRole('button', { name: 'Continue' }).click();
    await expect(page.locator('.rs-purse')).toContainText('+500 Valor and +500 Supply', {
      timeout: 20_000,
    });
    expect(
      await page.evaluate(() =>
        window.__emblemRogueGame.registry.get('meta').hasMilestone('lastThread:done'),
      ),
    ).toBe(true);
    expect(errors).toEqual([]);
  });

  test('leaves the finished cloth at camp', async ({ page }) => {
    const errors = pageErrors(page);
    await open(page, 'camp&seen=1');
    await page.getByRole('button', { name: 'The loom' }).click();
    const card = page.locator('.lt-loom-card');
    // The review camp has met five of the seven: every one is in it, and the others stay unnamed.
    await expect(card).toContainText('The cloth is whole');
    await expect(card.locator('.lt-loom-names .is-on span')).toHaveText([
      'Edric',
      'Sera',
      'Voss',
      'Kira',
      'Rowan',
    ]);
    await expect(card).toContainText('2 still to meet');
    await card.getByRole('button', { name: 'Close' }).click();
    await expect(card).toHaveCount(0);
    expect(errors).toEqual([]);
  });
});
