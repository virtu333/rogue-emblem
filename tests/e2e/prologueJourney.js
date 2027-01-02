// The prologue's chapters as a player plays them (docs/specs/prologue-chapter.md §6), on
// top of prologueDriver.js: every step is ordinary input (clicks and taps on the board,
// the action menu by keyboard or the phone's rail, the DOM's buttons). Each chapter
// helper starts where the previous one leaves the run and returns when the next screen
// is ready, so a spec can play the whole first thread or stop anywhere on the way.
// Decisions read the live board (the driver's planner); waits are on state.
import { expect } from '@playwright/test';
import { activeScene, slotMeta, slotRun } from './prologueDriver.js';

/** No dialog on screen (the route map, the board, Home Base at rest). */
export const noDialog = () =>
  ![...document.querySelectorAll('[role="dialog"], [role="alertdialog"]')].some(
    (e) => e.getClientRects().length > 0,
  );

/** A fresh device's title: the promoted Prologue item starts the run. */
export async function startPrologue(d, { via = 'title' } = {}) {
  const { page } = d;
  if (via === 'new-game') {
    await d.click(page.getByRole('button', { name: 'New Game', exact: true }));
    await d.click(page.getByRole('button', { name: /^Play the Prologue/ }));
  } else await d.click(page.getByRole('button', { name: /^Prologue/ }));
  await activeScene(page, 'Battle');
  await d.idle();
}

export function coach(page) {
  return page.getByRole('region', { name: 'Prologue guide', exact: true });
}

/** The route map at rest (its notes read). */
export async function toRoute(d) {
  await d.drain(
    () =>
      window.__sceneState?.activeScene === 'NodeMap' &&
      Boolean(document.querySelector('.re-node-map')) &&
      ![...document.querySelectorAll('[role="dialog"], [role="alertdialog"]')].some(
        (e) => e.getClientRects().length > 0,
      ),
  );
}

/**
 * The ending, read to its last line (nothing is written before that is read), then the first
 * run at once: the night before the banner, the act card, and its route map at rest, with the
 * grant paid and none of the prologue's army.
 */
export async function endingToFirstRun(d, { won = true } = {}) {
  const { page } = d;
  const last = won ? 'Then this time we go.' : 'Not like this. Hold on to me.';
  await d.drain(() => false, null, { stopAt: (top) => top.text.includes(last), timeout: 180_000 });
  expect((await slotMeta(page)).prologue.state).toBe('in_progress');
  await expect(page.getByText('Transition failed')).toHaveCount(0);
  await d.drain(
    () => {
      const map = window.__emblemRogueGame.scene.getScene('NodeMap');
      return (
        window.__sceneState?.activeScene === 'NodeMap' &&
        map.runManager?.mode === 'standard' &&
        map.isSceneReady === true
      );
    },
    null,
    { timeout: 120_000 },
  );
  // The night before is heard once, from its first word to the march.
  for (const text of ['You mean to raise it at dawn.', 'We carry the banner to them.', 'We start there. Everyone count off.']) // prettier-ignore
    expect(
      d.lines().filter((l) => l.includes(text)),
      text,
    ).toHaveLength(1);
  await expect(page.locator('.ce-picture-layer, .ce-veil-layer--night, .ce-caption')).toHaveCount(0); // prettier-ignore
  const run = await page.evaluate(() => {
    const rm = window.__emblemRogueGame.scene.getScene('NodeMap').runManager;
    const edric = rm.roster.find((u) => u.name === 'Edric');
    return {
      difficulty: rm.difficultyId,
      blessings: rm.activeBlessings,
      battles: rm.completedBattles,
      army: rm.roster.map((u) => u.name),
      level: edric.level,
      rapier: edric.inventory.some((item) => item.name === 'Rapier'),
      visited: (window.__sceneState?.transitionAudits || []).map((a) => a.to),
    };
  });
  expect(run).toMatchObject({ difficulty: 'normal', blessings: [], battles: 0, level: 1, rapier: false }); // prettier-ignore
  expect(run.army).toEqual(['Edric', 'Sera', 'Gaspar']);
  expect(run.visited).not.toContain('HomeBase');
  expect((await slotRun(page)).mode).toBe('standard');
  const meta = await slotMeta(page);
  expect(meta.prologue).toMatchObject({ state: 'complete', grantPaid: true });
  expect([meta.totalValor, meta.totalSupply, meta.runsStarted]).toEqual([50, 35, 1]);
  return meta;
}

/** A refresh there pays nothing twice, and the run resumes without its opening. */
export async function resumeFirstRun(d) {
  const { page } = d;
  await page.reload();
  await activeScene(page, 'Title');
  const again = await slotMeta(page);
  expect([again.totalValor, again.totalSupply, again.prologue.grantPaid, again.runsStarted]).toEqual([50, 35, true, 1]); // prettier-ignore
  const heard = d.log.length;
  await d.click(page.getByRole('button', { name: /^Resume/ }));
  await d.drain(
    () =>
      window.__sceneState?.activeScene === 'NodeMap' &&
      window.__emblemRogueGame.scene.getScene('NodeMap').isSceneReady === true,
  );
  expect(d.log.slice(heard).filter((e) => e.kind === 'line')).toEqual([]);
}

/** Choose a route node and Travel (the map's own buttons). */
export async function travel(d, nodeId) {
  const route = d.page.locator('.re-node-map');
  await expect(route.locator(`.re-node[data-node="${nodeId}"]`)).toHaveClass(/is-live/);
  await d.click(route.locator(`.re-node[data-node="${nodeId}"]`));
  await d.click(route.getByRole('button', { name: 'Travel', exact: true }));
}

/** Who is on the board: [name, authored id, col, row, hp]. */
export function board(page) {
  return page.evaluate(() => {
    const b = window.__emblemRogueGame.scene.getScene('Battle');
    return [...b.playerUnits, ...b.enemyUnits, ...(b.npcUnits || [])].map((u) => [
      u.name,
      u.authoredId || '',
      u.col,
      u.row,
      u.currentHP,
    ]);
  });
}

/** Play turns with `order` (and per-unit plan options) until the battle is over. */
export async function fightOut(d, order, optsFor = () => ({}), { maxTurns = 20 } = {}) {
  for (let n = 0; n < maxTurns && !(await d.battleOver()); n++) {
    const s = await d.battleState();
    if (s.phase !== 'player') await d.nextTurn(s.turn);
    else await d.playTurn(order, optsFor);
  }
  expect(await d.battleOver(), 'the battle ended').toBe(true);
}

/**
 * P1, "Banner at Dawn": the guided select and the move onto the Fort, the first
 * forecast confirmed against the near Fighter, then Edric fights it out.
 * `wrongWay`: the wrong tile before each guided step (each is a nudge, nothing moves).
 * `cancels`: the forecast is cancelled and reopened that many times before Confirm.
 * `sword`: the pick after the win, in Edric's hand from then on.
 */
export async function playP1(d, { wrongWay = false, cancels = 0, sword = 'Rapier' } = {}) {
  const { page } = d;
  const goal = coach(page).locator('.re-coach-goal');
  const first = `${d.touch ? 'Tap' : 'Click'} Edric`;
  await expect(goal).toHaveText(first);
  if (wrongWay) {
    // The Fort first, before anyone is selected: nothing is selected, nobody moves, the
    // step still asks for Edric.
    await d.tile(3, 2);
    expect(await d.battleState()).toMatchObject({ state: 'PLAYER_IDLE', selected: null });
    expect(await d.unit('Edric')).toMatchObject({ col: 0, row: 2 });
    await expect(goal).toHaveText(first);
  }
  await d.select('Edric');
  await expect(goal).toHaveText('Move onto the Fort');
  if (wrongWay) {
    // A tile beside the Fort, then one past it: nudges, Edric stays put.
    for (const [col, row] of [
      [2, 2],
      [3, 3],
    ]) {
      await d.tile(col, row);
      await expect(coach(page).locator('.re-coach-nudge')).toHaveText(
        'Move Edric to the gold-framed Fort.',
      );
    }
    expect(await d.unit('Edric')).toMatchObject({ col: 0, row: 2 });
  }
  await d.moveSelected(3, 2);
  await d.menu('Attack');
  await d.drain(() => window.__emblemRogueGame.scene.getScene('Battle').battleState === 'SELECTING_TARGET'); // prettier-ignore
  const a = await d.enemy('a');
  await d.tile(a.col, a.row);
  await d.forecastOpen();
  for (let i = 0; i < cancels; i++) {
    await d.cancelForecast();
    // Looking costs nothing: no strike, no HP moved, the forecast opens again.
    expect((await d.enemy('a')).hp).toBe(a.hp);
    await d.tile(a.col, a.row);
    await d.forecastOpen();
  }
  await d.confirmForecast();
  await d.acted('Edric');
  await fightOut(d, ['Edric']);
  await claimReward(d, sword);
}

/** A prologue pick: its card, then the button that gives it to Edric. Three cards, no gold. */
export async function claimReward(d, name) {
  const rewards = await d.dialog('Battle rewards');
  await expect(rewards).toContainText('Choose one for Edric');
  await expect(rewards.locator('.reward-card')).toHaveCount(3);
  await d.click(rewards.locator(`.reward-card[aria-label^="${name} ·"]`));
  await d.click(rewards.locator('[data-focus="claim"]'));
  await expect(rewards).toHaveCount(0);
}

/**
 * P2, "Old Hands". The lesson's way (default): Gaspar's lance chips the Archer, Edric
 * finishes it, then the two fight it out. `gasparKills`: the player ignores the lesson,
 * Edric only ever chips (never a strike that could kill) and Gaspar takes the kills.
 * `lesson`: the scroll taken after the win, by what it teaches.
 */
export async function playP2(d, { gasparKills = false, lesson = 'Guard' } = {}) {
  await travel(d, 'prologue_1');
  await activeScene(d.page, 'Battle');
  await d.idle();
  if (gasparKills) {
    await fightOut(d, ['Edric', 'Gaspar'], (name) =>
      name === 'Edric' ? { noKill: 'hits', caution: 3 } : {},
    );
  } else {
    await d.act('Gaspar', { targets: ['a'], noKill: 'hits' });
    await d.act('Edric', { targets: ['a'] });
    await fightOut(d, ['Gaspar', 'Edric']);
  }
  await claimReward(d, `${lesson} Scroll`);
}

/**
 * The row-2 fork. `node`: 'market' (Harrow's Market) or 'chapel' (Harrow's Chapel).
 * Tamsin joins on arrival; the roster lesson runs from the service's Roster button:
 * `lesson` 'core' (Withdraw, then the scroll taken after P2, then Done on the offer) or 'skip-withdraw'
 * (Skip lesson at Withdraw: Tamsin stays unarmed). Leaves the service on the route
 * map. `blessing`: the name of the chapel's blessing to take.
 */
export async function forkStop(
  d,
  node,
  { lesson = 'core', healAll = true, blessing = null, onStep = async () => {} } = {},
) {
  const { page } = d;
  const id = node === 'market' ? 'prologue_2a' : 'prologue_2b';
  const route = page.locator('.re-node-map');
  await d.click(route.locator(`.re-node[data-node="${id}"]`));
  await expect(route.locator('.re-loom-card')).toContainText(
    node === 'market' ? "Harrow's Market" : "Harrow's Chapel",
  );
  await d.click(route.getByRole('button', { name: 'Travel', exact: true }));
  const service = await d.dialog(node === 'market' ? 'Shop' : 'Church');
  expect(d.log.some((e) => e.name === 'Tamsin joins your army')).toBe(true);
  if (node === 'chapel' && healAll)
    await d.click(service.getByRole('button', { name: /^Heal all/ }));
  if (blessing) {
    await d.click(service.locator('.church-blessing', { hasText: new RegExp(blessing, 'i') }));
    const confirm = await d.dialog(`Take ${blessing}?`);
    await expect(confirm).toContainText('It lasts until the prologue ends.');
    await d.click(confirm.getByRole('button', { name: 'Take the blessing', exact: true }));
    await expect(service.locator('.church-blessing')).toHaveCount(0);
  }
  await d.click(service.getByRole('button', { name: 'Roster', exact: true }));
  const roster = await d.dialog('Manage roster');
  const strip = roster.getByRole('region', { name: 'Roster lesson', exact: true });
  await expect(strip).toContainText('Roster lesson · 1 of 2 · Withdraw');
  if (lesson === 'core') {
    // The roster opens on the overview (the lesson strip leads it): Tamsin's card first.
    await d.click(roster.locator('nav.mr-grid').getByRole('button', { name: /^Tamsin/ }));
    await d.click(roster.getByRole('button', { name: 'Convoy', exact: true }));
    await d.click(
      roster
        .locator('.mr-item-card', { has: page.locator('h4', { hasText: 'Iron Bow' }) })
        .getByRole('button', { name: 'Withdraw', exact: true }),
    );
    await expect(strip).toContainText('Withdraw: done.');
    await expect(strip).toContainText('2 of 2 · Scrolls');
    await onStep('scroll');
    await useScroll(d, roster);
    await expect(strip).toContainText('Scrolls: done.');
    await expect(strip).toContainText('More, if you like: Equip, Trade and Store');
    await onStep('done');
    await d.click(strip.getByRole('button', { name: 'Done', exact: true }));
  } else {
    await d.click(strip.getByRole('button', { name: 'Skip lesson', exact: true }));
    await expect(strip).toHaveCount(0);
  }
  // From a unit's detail Back returns to the overview, whose Close leaves the sheet.
  const back = roster.locator('button.mr-back');
  if (await back.isVisible()) await d.click(back);
  await d.click(roster.getByRole('button', { name: 'Close', exact: true }).first());
  await expect(roster).toHaveCount(0);
  await d.click(service.getByRole('button', { name: 'Leave', exact: true }));
  await expect(service).toHaveCount(0);
  await toRoute(d);
}

/** Use the army's one scroll as the strip says: a skill to Edric, or an art on the sword in his hand. */
async function useScroll(d, roster) {
  const { page } = d;
  await d.click(roster.getByRole('button', { name: 'Skills', exact: true }));
  const card = roster.locator('.mr-item-card', { has: page.locator('h4', { hasText: 'Scroll' }) });
  await d.click(card.getByRole('button', { name: /^(Teach|Bind to weapon)…$/ }));
  const picker = page.getByRole('dialog', { name: /^(Teach|Choose weapon for) .+ Scroll$/ });
  await d.click(picker.getByRole('button', { name: /^Edric/ }).first());
  await d.click(picker.getByRole('button', { name: 'Confirm', exact: true }));
  await expect(picker).toHaveCount(0);
}

/**
 * P3, "The Seer on the Road". Talk first (default): Edric reaches Sera on turn 1 and
 * Talks, Sera heals the most hurt ally beside her, the rest fight. `routFirst`: nobody
 * Talks until every Soldier is down; then Edric walks to Sera from the east and Talks,
 * which wins the chapter. Returns what the board said along the way.
 */
export async function enterP3(d, { unarmedWarning = false, idle = true } = {}) {
  await travel(d, 'prologue_3');
  if (unarmedWarning) {
    const warning = d.page
      .getByRole('dialog', { name: 'Field notes', exact: true })
      .filter({ hasText: 'Tamsin has no usable weapon.' });
    await expect(warning).toBeVisible();
    await d.click(warning.getByRole('button', { name: 'Continue anyway', exact: true }));
  }
  await activeScene(d.page, 'Battle');
  if (idle) await d.idle();
}

/**
 * P3's army: the fighters first, Sera's staff next (she heals whoever is hurt), Tamsin
 * last, so the frail ones choose their tiles with everyone else already placed.
 */
export const P3_ORDER = ['Gaspar', 'Edric', 'Sera', 'Tamsin'];
export const p3Opts = (name) =>
  name === 'Sera'
    ? { support: { fallback: { caution: 2 } } }
    : name === 'Tamsin'
      ? { caution: 2 }
      : {};

export async function playP3TalkFirst(d) {
  await d.talk('Edric', { col: 3, row: 2 });
  // Sera acts at once: she heals whoever is hurt (Edric, after P2), else she fights.
  await d.support('Sera', { below: 1, fallback: { caution: 2 } });
  await fightOut(d, P3_ORDER, p3Opts);
}

/** Talk to Sera from a free tile beside her, preferring her east side (`side`). */
export async function talkToSera(d, { side = [1, 0] } = {}) {
  const spot = await d.page.evaluate((side) => {
    const b = window.__emblemRogueGame.scene.getScene('Battle');
    const sera = b.npcUnits.find((u) => u.name === 'Sera');
    const sides = [side, [1, 0], [0, 1], [0, -1], [-1, 0]];
    for (const [dc, dr] of sides) {
      const col = sera.col + dc;
      const row = sera.row + dr;
      if (col < 0 || row < 0 || col >= b.grid.cols || row >= b.grid.rows) continue;
      if (!b.getUnitAt(col, row)) return { col, row };
    }
    return null;
  }, side);
  return spot;
}

/**
 * P4 from the watchtower: Rest (or Scavenge), travel to the gate, the formation with the
 * whole army (Start battle as suggested), up to the first player turn.
 */
export async function watchtower(d, { choice = 'rest' } = {}) {
  const { page } = d;
  await travel(d, 'prologue_4');
  const ruins = await d.dialog('Ruins sanctuary');
  if (choice === 'rest') {
    await d.click(ruins.getByRole('button', { name: /^Rest — heal everyone/ }));
    const confirm = await d.dialog('Rest here?');
    await d.click(confirm.getByRole('button', { name: 'Rest', exact: true }));
    await expect(ruins).toContainText('healed');
  } else {
    await d.click(ruins.getByRole('button', { name: /^Scavenge/ }));
    // Scavenge may confirm too, and may hand an item: read past both to the ruins.
    for (let i = 0; i < 4; i++) {
      const top = await page.evaluate(() => {
        const all = [...document.querySelectorAll('[role="dialog"]')].filter((e) => e.getClientRects().length); // prettier-ignore
        const el = all.at(-1);
        return el ? { name: el.getAttribute('aria-label'), buttons: [...el.querySelectorAll('button')].map((b) => b.innerText.trim()) } : null; // prettier-ignore
      });
      if (!top || top.name === 'Ruins sanctuary') break;
      const dialog = page.getByRole('dialog', { name: top.name, exact: true });
      const yes = top.buttons.find((b) => /^(Scavenge|Take|Continue|OK|Return to ruins)/.test(b));
      if (!yes) throw new Error(`Scavenge: no way past ${top.name} (${top.buttons})`);
      await d.click(dialog.getByRole('button', { name: yes, exact: true }));
    }
  }
  await d.click(ruins.getByRole('button', { name: 'Leave', exact: true }));
  await expect(ruins).toHaveCount(0);
  await toRoute(d);
}

export async function enterP4(d) {
  const { page } = d;
  await travel(d, 'prologue_5');
  await activeScene(page, 'Battle');
  await d.drain(
    () =>
      Boolean(document.querySelector('.desk-panel .dk-formation')) &&
      ![...document.querySelectorAll('[role="dialog"]')].some((e) => e.getClientRects().length),
  );
  const formation = page.getByRole('complementary', { name: 'Battle commands' });
  await d.click(formation.getByRole('button', { name: 'Start battle', exact: true }));
  await d.idle();
}

/** Varro still holds the gate. */
export const varroAlive = (page) =>
  page.evaluate(() =>
    window.__emblemRogueGame.scene.getScene('Battle').enemyUnits.some((u) => u.isBoss),
  );

/**
 * After Varro: Edric walks to the gate (everyone else holds their ground, so nobody
 * stands on it) and chooses Seize on it from the real action menu.
 */
export async function seizeWithEdric(d) {
  const throne = { col: 9, row: 0 };
  for (let n = 0; n < 8 && !(await d.battleOver()); n++) {
    const s = await d.battleState();
    if (s.phase !== 'player') {
      await d.nextTurn(s.turn);
      continue;
    }
    const others =
      (await d.page.evaluate(
        () =>
      window.__emblemRogueGame.scene.getScene('Battle').playerUnits.filter((u) => !u.hasActed && u.name !== 'Edric').map((u) => u.name), // prettier-ignore
      )) || [];
    const edric = await d.unit('Edric');
    if (edric && !edric.acted) {
      await d.select('Edric');
      const plan = await d.plan('Edric', { attack: false, toward: throne });
      await d.moveSelected(plan.to.col, plan.to.row);
      if ((await d.menuItems()).includes('Seize')) {
        await d.menu('Seize');
        await d.drain(() => {
          const b = window.__emblemRogueGame?.scene?.getScene('Battle');
          return window.__sceneState?.activeScene !== 'Battle' || b?.battleState === 'BATTLE_END';
        });
        return;
      }
      await d.menu('Wait');
      await d.acted('Edric');
    }
    for (const name of others) {
      const u = await d.unit(name);
      if (u && !u.acted) await d.act(name, { stay: true });
    }
    const after = await d.battleState();
    if (after.phase === 'player' && after.turn === s.turn && !(await d.battleOver())) {
      const all = await d.page.evaluate(() =>
        window.__emblemRogueGame.scene.getScene('Battle').playerUnits.every((u) => u.hasActed),
      );
      if (all) await d.nextTurn(s.turn);
      else await d.endTurn();
    }
  }
}
