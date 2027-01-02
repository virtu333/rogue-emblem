// The prologue run (docs/specs/prologue-chapter.md §4, §9): a fresh slot is offered the
// prologue on New Game; Play opens P1 at once as a run in prologue mode (the route map
// stays hidden); P1's win brings Gaspar in on the prologue's own route map; P2 opens
// with the old hands; P2's win pays its authored loot and opens the row-2 fork (its
// note), where Harrow's Market brings Tamsin in (the recruit card, her bow from the
// rack) and the roster lesson's Withdraw is done with the real button; P3 opens with
// Sera green, Edric reaches her and Talks, she acts at once; P3's win opens the
// watchtower (Sera's vision, then Rest behind its confirmation); P4's route preview
// names Varro, its formation opens the chapter, Varro falls and the
// objective turns to the gate; the win plays the ending (the week at the gate, the Hollow
// Sun, the thread breaking) and begins the first run on the night before, the grant paid.
// Skip takes today's fast path. A refresh mid-chapter resumes the chapter or re-opens it from the
// map. Every wait is on state, never on time.
import { test, expect } from '@playwright/test';
import { waitForScene as waitForSceneQuick, closeRoster, skipPrologueOpening } from './helpers.js';

test.setTimeout(480000);

async function waitForScene(page, key) {
  try {
    await waitForSceneQuick(page, key);
  } catch {
    await page.waitForFunction((k) => window.__sceneState?.activeScene === k, key, {
      timeout: 60000,
    });
  }
}

async function boot(browser) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.addInitScript(() =>
    localStorage.setItem(
      'emblem_rogue_settings',
      JSON.stringify({ musicVolume: 0, sfxVolume: 0, reduceMotion: true }),
    ),
  );
  await page.goto('/');
  await waitForScene(page, 'Title');
  return { context, page, errors };
}

const battle = (page) =>
  page.evaluate(() => {
    const s = window.__emblemRogueGame.scene.getScene('Battle');
    return {
      mode: s.runManager?.mode || null,
      chapter: s.battleParams?.prologueChapter || null,
      nodeId: s.nodeId || null,
      turnPar: s.turnPar,
      units: s.playerUnits.map((u) => u.name),
      transitions: (window.__sceneState?.transitionAudits || []).map((a) => a.to),
    };
  });

/** A command in the side panel. */
const command = (page, name) =>
  page
    .getByRole('complementary', { name: 'Battle commands' })
    .getByRole('button', { name, exact: true });

async function prologueIdle(page) {
  await page.waitForFunction(() => {
    const s = window.__emblemRogueGame.scene.getScene('Battle');
    return s.battleState === 'PLAYER_IDLE' && Boolean(s._prologue) && s.playerUnits.length > 0;
  });
}

const slotRun = (page) =>
  page.evaluate(() => JSON.parse(localStorage.getItem('emblem_rogue_slot_1_run') || 'null'));
const slotMeta = (page) =>
  page.evaluate(() => JSON.parse(localStorage.getItem('emblem_rogue_slot_1_meta') || 'null'));

async function waitForSuspendSave(page) {
  await page.waitForFunction(() => {
    const run = JSON.parse(localStorage.getItem('emblem_rogue_slot_1_run') || 'null');
    return Boolean(run?.battleInProgress) && run.mode === 'prologue';
  });
}

/** In the page: how many black pixels lie between two bright ones down the picture's middle. */
function hollowSunSpan() {
  const canvas = document.querySelector('.ce-picture-stage canvas');
  const { data } = canvas.getContext('2d').getImageData(canvas.width >> 1, 0, 1, canvas.height);
  const luma = Array.from({ length: canvas.height }, (_, y) => data[y * 4] + data[y * 4 + 1] + data[y * 4 + 2]); // prettier-ignore
  const top = luma.findIndex((v) => v > 560);
  const black = luma.findIndex((v, y) => y > top && v < 60);
  const end = luma.findIndex((v, y) => y > black && v > 560);
  return top < 0 || black < 0 || end < 0 ? 0 : end - black;
}

async function readLine(page, speaker, text) {
  const line = page.getByRole('dialog', { name: speaker, exact: true });
  await expect(line).toContainText(text);
  await line.getByRole('button', { name: 'Continue', exact: true }).click();
}

/** The reward screen's three cards for Edric (no gold to take instead), one of them taken. */
async function pickForEdric(page, name, offered) {
  const rewards = page.getByRole('dialog', { name: 'Battle rewards', exact: true });
  await expect(rewards).toContainText('Choose one for Edric');
  await expect(rewards.locator('.reward-card .ch-reward-name')).toHaveText(offered);
  await rewards.locator(`.reward-card[aria-label^="${name} ·"]`).click();
  await rewards.locator('[data-focus="claim"]').click();
  await expect(rewards).toHaveCount(0);
}

test('New Game offers the prologue; Play opens P1 as a run, P1 joins Gaspar, the fork joins Tamsin, P3 recruits Sera, the watchtower rests, P4 opens with all four and falls to the ending, and the first run with the grant', async ({
  browser,
}) => {
  const { context, page, errors } = await boot(browser);
  await page.getByRole('button', { name: 'New Game', exact: true }).click();
  const play = page.getByRole('button', { name: /^Play the Prologue/ });
  await expect(play).toBeVisible();
  await expect(play).toHaveText('Play the Prologue · about 30 minutes');
  await expect(play).toHaveClass(/re-btn--primary/);
  await expect(page.getByRole('button', { name: 'Skip to the first run', exact: true })).toBeVisible(); // prettier-ignore
  await play.click();
  await waitForScene(page, 'Battle');
  await skipPrologueOpening(page);
  await prologueIdle(page);
  // P1 as a run in prologue mode: no par, the route map never drawn first.
  const p1 = await battle(page);
  expect(p1).toMatchObject({ mode: 'prologue', chapter: 'p1_banner_at_dawn', turnPar: null });
  expect(p1.nodeId).toBe('prologue_0');
  expect(p1.transitions).not.toContain('NodeMap');
  await expect(page.getByRole('region', { name: 'Prologue guide', exact: true })).toBeVisible();
  expect((await slotMeta(page))?.prologue?.state).toBe('in_progress');
  expect((await slotMeta(page))?.runsStarted ?? 0).toBe(0);
  await waitForSuspendSave(page);

  // P1 won: Gaspar's lines, no handoff; the route map opens with him in the army.
  await page.evaluate(() => window.__emblemRogueGame.scene.getScene('Battle').onVictory());
  await readLine(page, 'Edric', 'You swore you were done with saddles.');
  await readLine(page, 'Gaspar', 'The saddle was not consulted.');
  // Then his first pick: a sword, each card in plain words, in his hand on the tap.
  await pickForEdric(page, 'Steel Sword', ['Steel Sword', 'Rapier', 'Jian']);
  await waitForScene(page, 'NodeMap');
  // One node to tap: the map opens without its first-visit note.
  await expect(page.locator('.re-node-map')).toBeVisible();
  await expect(page.getByRole('dialog', { name: 'Field notes', exact: true })).toHaveCount(0);
  const route = page.locator('.re-node-map');
  await expect(page.locator('.re-loom-title')).toContainText('Prologue');
  await expect(page.locator('.re-loom-title')).toContainText('The Quarry Road');
  const afterP1 = await page.evaluate(() => {
    const s = window.__emblemRogueGame.scene.getScene('NodeMap');
    return {
      roster: s.runManager.roster.map((u) => u.name),
      mode: s.runManager.mode,
      shown: s.runManager.hasShownDialogue('runStart'),
      live: [...document.querySelectorAll('.re-node.is-live')].map((n) => n.dataset.node),
    };
  });
  expect(afterP1).toEqual({
    roster: ['Edric', 'Gaspar'],
    mode: 'prologue',
    shown: true,
    live: ['prologue_1'],
  });
  expect((await slotMeta(page))?.prologue?.chaptersCompleted).toEqual(['p1_banner_at_dawn']);
  // No cold open on the prologue's road.
  expect(await page.getByRole('dialog', { name: 'Sera', exact: true }).count()).toBe(0);

  // P2: the old hands.
  await route.locator('.re-node.is-live').first().click();
  await expect(route.locator('.re-loom-card')).toContainText('Old Hands');
  await route.getByRole('button', { name: 'Travel', exact: true }).click();
  await waitForScene(page, 'Battle');
  await readLine(page, 'Gaspar', 'I will ride ahead.');
  await readLine(page, 'Edric', 'Then I watch.');
  await readLine(page, 'Gaspar', 'I leave the opening.');
  await prologueIdle(page);
  const p2 = await battle(page);
  expect(p2).toMatchObject({ mode: 'prologue', chapter: 'p2_old_hands', turnPar: null });
  expect(p2.units).toEqual(['Edric', 'Gaspar']);
  // The pause menu of the prologue run: skip the rest, never Abandon Run.
  await page.keyboard.press('Escape');
  const pause = page.getByRole('dialog', { name: 'Paused', exact: true });
  await expect(pause.getByRole('button', { name: 'Skip Prologue', exact: true })).toBeVisible();
  await expect(pause.getByRole('button', { name: 'Abandon Run', exact: true })).toHaveCount(0);
  await expect(
    pause.getByRole('button', { name: 'Save & Return to Title', exact: true }),
  ).toBeVisible();
  await pause.getByRole('button', { name: 'Resume', exact: true }).click();

  // P2 won: the victory lines, then what Edric learns (the reward screen explains itself:
  // each card says what it does in a line; the chapter adds no note).
  await page.evaluate(() => window.__emblemRogueGame.scene.getScene('Battle').onVictory());
  await readLine(page, 'Gaspar', 'The ford is ours.');
  await readLine(page, 'Edric', 'Then we ride for it.');
  await expect(
    page
      .getByRole('dialog', { name: 'Field notes', exact: true })
      .filter({ hasText: 'Victory pays' }),
  ).toHaveCount(0);
  await pickForEdric(page, 'Onslaught Scroll', [
    'Guard Scroll',
    'Onslaught Scroll',
    'Grim Stroke Scroll',
  ]);

  // Row 2: the fork. Its own note (never a stop), two service nodes that say what they hold.
  await waitForScene(page, 'NodeMap');
  await expect(page.getByText('Tap a node to see what it holds. Travel is one-way.')).toBeVisible();
  await expect(page.getByRole('dialog', { name: 'Field notes', exact: true })).toHaveCount(0);
  expect(
    await page.evaluate(() => [...document.querySelectorAll('.re-node.is-live')].map((n) => n.dataset.node)), // prettier-ignore
  ).toEqual(['prologue_2a', 'prologue_2b']);
  await route.locator('.re-node[data-node="prologue_2a"]').click();
  await expect(route.locator('.re-loom-card')).toContainText("Harrow's Market");
  await expect(route.locator('.re-loom-card')).toContainText('fixed stock: no restock here');
  await route.getByRole('button', { name: 'Travel', exact: true }).click();
  // Tamsin joins on arrival with the standard recruit card. P2's village was never
  // visited here, so the node hands her a bow and her line says so.
  const card = page.getByRole('dialog', { name: 'Tamsin joins your army', exact: true });
  await expect(card).toContainText('Lend me the one on the rack');
  await expect(async () => {
    if (await card.count()) await card.click({ timeout: 1000 }).catch(() => {});
    await expect(card).toHaveCount(0, { timeout: 1000 });
  }).toPass();
  const shop = page.getByRole('dialog', { name: 'Shop', exact: true });
  await expect(shop).toContainText("This market won't restock.");
  await expect(shop.getByRole('button', { name: /^Restock/ })).toHaveCount(0);
  const atMarket = await page.evaluate(() => {
    const s = window.__emblemRogueGame.scene.getScene('NodeMap');
    return {
      roster: s.runManager.roster.map((u) => u.name),
      convoy: s.runManager.convoy.weapons.map((w) => w.name),
      stock: s.shopBuyItems.map((e) => e.item.name),
    };
  });
  expect(atMarket).toEqual({
    roster: ['Edric', 'Gaspar', 'Tamsin'],
    convoy: ['Iron Bow'],
    stock: ['Poultice', 'Poultice', 'Iron Sword', 'Iron Lance', 'Javelin'],
  });
  // The join is saved before the card: a refresh here keeps her.
  expect((await slotRun(page)).roster.map((u) => u.name)).toContain('Tamsin');
  // Leaving the fork with Tamsin unarmed asks, never blocks: Open Roster or Continue.
  await shop.getByRole('button', { name: 'Leave', exact: true }).click();
  await expect(shop).toHaveCount(0);
  await route.locator('.re-node[data-node="prologue_3"]').click();
  await route.getByRole('button', { name: 'Travel', exact: true }).click();
  const unarmed = page
    .getByRole('dialog', { name: 'Field notes', exact: true })
    .filter({ hasText: 'Tamsin has no usable weapon.' });
  await expect(unarmed).toBeVisible();
  await expect(unarmed.getByRole('button', { name: 'Continue anyway', exact: true })).toBeVisible(); // prettier-ignore
  await unarmed.getByRole('button', { name: 'Open Roster', exact: true }).click();
  await expect(unarmed).toHaveCount(0);
  expect(await page.evaluate(() => window.__emblemRogueGame.scene.getScene('NodeMap').scene.isActive())).toBe(true); // prettier-ignore
  // The roster lesson: Withdraw done with the real button, then the lesson skipped.
  const roster = page.getByRole('dialog', { name: 'Manage roster', exact: true });
  const lesson = roster.getByRole('region', { name: 'Roster lesson', exact: true });
  await expect(lesson).toContainText('Roster lesson · 1 of 2 · Withdraw');
  await expect(lesson).toContainText('Give Tamsin the Iron Bow from the convoy');
  // Open Roster names Tamsin: the sheet opens on her detail, whose unit strip says why.
  await expect(roster.locator('.mr-summary h3')).toContainText('Tamsin');
  await expect(roster.locator('.mr-unit-card', { hasText: 'Tamsin' })).toContainText(
    'No weapon. A bow is in the convoy.',
  );
  await roster.getByRole('button', { name: 'Convoy', exact: true }).click();
  await roster
    .locator('.mr-item-card', { has: page.locator('h4', { hasText: 'Iron Bow' }) })
    .getByRole('button', { name: 'Withdraw', exact: true })
    .click();
  await expect(lesson).toContainText('Withdraw: done.');
  await expect(lesson).toContainText('2 of 2 · Scrolls');
  expect(
    await page.evaluate(() => {
      const rm = window.__emblemRogueGame.scene.getScene('NodeMap').runManager;
      return rm.roster.find((u) => u.name === 'Tamsin').weapon?.name;
    }),
  ).toBe('Iron Bow');
  await lesson.getByRole('button', { name: 'Skip lesson', exact: true }).click();
  await expect(lesson).toHaveCount(0);
  expect((await slotRun(page)).prologueRosterLesson).toMatchObject({ dismissed: true });
  await closeRoster(roster);
  await expect(roster).toHaveCount(0);

  // P3: the seer on the road. Tamsin is armed, but the scroll was never used: Travel asks
  // once more, and Continue anyway rides on. Sera green beside a
  // Soldier; Edric reaches her and Talks.
  await expect(route.locator('.re-node[data-node="prologue_3"]')).toHaveClass(/is-live/);
  await route.locator('.re-node[data-node="prologue_3"]').click();
  await expect(route.locator('.re-loom-card')).toContainText('The Seer on the Road');
  await route.getByRole('button', { name: 'Travel', exact: true }).click();
  const unused = page
    .getByRole('dialog', { name: 'Field notes', exact: true })
    .filter({ hasText: 'The Onslaught Scroll is still unused.' });
  await unused.getByRole('button', { name: 'Continue anyway', exact: true }).click();
  await waitForScene(page, 'Battle');
  await readLine(page, 'Gaspar', 'A robed woman on the road, and soldiers at her heels.');
  await readLine(page, 'Edric', 'Then we reach her first. Count off and ride.');
  await prologueIdle(page);
  const p3 = await battle(page);
  expect(p3).toMatchObject({ mode: 'prologue', chapter: 'p3_seer_on_the_road', turnPar: null });
  expect(p3.units).toEqual(['Edric', 'Gaspar', 'Tamsin']);
  const guide = page.getByRole('region', { name: 'Prologue guide', exact: true });
  await expect(guide).toContainText('Reach Sera and Talk');
  expect(
    await page.evaluate(() =>
      window.__emblemRogueGame.scene
        .getScene('Battle')
        .npcUnits.map((u) => `${u.name}:${u.faction}:${u.col},${u.row}`),
    ),
  ).toEqual(['Sera:npc:4,2']);
  // The chapter requires Sera (requiredRecruits): the three Soldiers falling before the
  // Talk ends nothing. The battle stays playable, the objective and the coach say she
  // must join, and nobody leaves without her.
  await page.evaluate(async () => {
    const s = window.__emblemRogueGame.scene.getScene('Battle');
    const edric = s.playerUnits.find((u) => u.name === 'Edric');
    for (const foe of [...s.enemyUnits]) {
      foe.currentHP = 0;
      await s.removeUnit(foe, { killer: edric });
    }
    if (s.checkBattleEnd()) throw new Error('the rout ended without Sera');
  });
  await prologueIdle(page);
  expect(await battle(page)).toMatchObject({ chapter: 'p3_seer_on_the_road', units: ['Edric', 'Gaspar', 'Tamsin'] }); // prettier-ignore
  expect(
    await page.evaluate(() => {
      const s = window.__emblemRogueGame.scene.getScene('Battle');
      return { enemies: s.enemyUnits.length, objective: s.objectiveText?.text || null };
    }),
  ).toEqual({ enemies: 0, objective: 'Rout: Sera must join to win\nRecruit: reach Sera with a lord · Talk' }); // prettier-ignore
  await expect(guide).toContainText('Reach Sera and Talk');
  // Edric's own move: a tile beside Sera inside his blue range, then Talk.
  await page.evaluate(() => {
    const s = window.__emblemRogueGame.scene.getScene('Battle');
    const edric = s.playerUnits.find((u) => u.name === 'Edric');
    const sera = s.npcUnits.find((u) => u.name === 'Sera');
    s.selectUnit(edric);
    const spot = [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ]
      .map(([dc, dr]) => [sera.col + dc, sera.row + dr])
      .find(([col, row]) => s.movementRange.has(`${col},${row}`) && !s.getUnitAt(col, row));
    if (!spot) throw new Error('Edric cannot reach Sera on turn 1');
    s.moveUnit(edric, ...spot);
  });
  // The action menu offers Talk beside her: choose it.
  await command(page, 'Talk').click();
  const seraCard = page.getByRole('dialog', { name: 'Sera joins your army', exact: true });
  await expect(seraCard).toContainText('I have seen you before, Edric.');
  await expect(async () => {
    if (await seraCard.count()) await seraCard.click({ timeout: 1000 }).catch(() => {});
    await expect(seraCard).toHaveCount(0, { timeout: 1000 });
  }).toPass();
  // Her join is the win: the rout waited on her (no scripted victory here).
  await page.waitForFunction(() => {
    const s = window.__emblemRogueGame.scene.getScene('Battle');
    const sera = s.playerUnits.find((u) => u.name === 'Sera');
    return s.battleState === 'BATTLE_END' && sera && s.npcUnits.length === 0;
  });

  // P3 won: Sera's lines, then the route map again: the watchtower is next.
  await readLine(page, 'Sera', "I don't stand at the front.");
  await readLine(page, 'Edric', 'Then stand behind us.');
  await waitForScene(page, 'NodeMap');
  await expect(route.locator('.re-node[data-node="prologue_4"]')).toHaveClass(/is-live/);
  expect((await slotMeta(page)).prologue.state).toBe('in_progress');

  // Row 4: the Old Watchtower (Ruins). Sera's vision on arrival, then Rest or Scavenge.
  await route.locator('.re-node[data-node="prologue_4"]').click();
  await expect(route.locator('.re-loom-card')).toContainText('The Old Watchtower');
  await route.getByRole('button', { name: 'Travel', exact: true }).click();
  await readLine(page, 'Sera', 'From up here I can see it.');
  // The vision is saved as spoken before its lines play: a refresh never replays it.
  expect((await slotRun(page)).shownDialogueKeys).toContain('prologue_lines:prologue_4');
  await readLine(page, 'Sera', 'A crowned man watches them work.');
  await readLine(page, 'Sera', 'Under the consecrated stones, something sleeps.');
  await readLine(page, 'Edric', 'Then we hold the gate.');
  await readLine(page, 'Sera', 'I have never seen past it.');
  const ruins = page.getByRole('dialog', { name: 'Ruins sanctuary', exact: true });
  await expect(ruins).toContainText('Rest heals everyone. Scavenge opens the old stores.');
  // Rest, behind its confirmation (the choice is final).
  await ruins.getByRole('button', { name: /^Rest — heal everyone/ }).click();
  const restConfirm = page.getByRole('dialog', { name: 'Rest here?', exact: true });
  await restConfirm.getByRole('button', { name: 'Rest', exact: true }).click();
  await expect(ruins).toContainText('healed');
  await expect(ruins.getByRole('button', { name: /^Scavenge/ })).toHaveCount(0);
  await ruins.getByRole('button', { name: 'Leave', exact: true }).click();
  await expect(ruins).toHaveCount(0);

  // P4: the route preview names the boss and his reach.
  await expect(route.locator('.re-node[data-node="prologue_5"]')).toHaveClass(/is-live/);
  await route.locator('.re-node[data-node="prologue_5"]').click();
  await expect(route.locator('.re-loom-card')).toContainText('The Quarry Gate');
  await expect(route.locator('.re-loom-card')).toContainText(
    'Boss · Captain Varro · Fighter · Iron Axe (reach 1)',
  );
  await route.getByRole('button', { name: 'Travel', exact: true }).click();
  await waitForScene(page, 'Battle');
  // Varro's card and lines over the empty field (he is the prologue's own boss).
  await readLine(page, 'Captain Varro', 'There is no border.');
  await readLine(page, 'Edric', 'Then you will have to cross my people');
  // The first formation: the army stands as suggested, with the lesson line, ready to start.
  const formation = page.getByRole('complementary', { name: 'Battle commands' });
  await expect(formation).toContainText('Whoever stands in front takes the first blow.');
  await expect(formation).toContainText('4 / 4 placed');
  await formation.getByRole('button', { name: 'Start battle', exact: true }).click();
  await prologueIdle(page);
  const p4 = await battle(page);
  expect(p4).toMatchObject({ mode: 'prologue', chapter: 'p4_quarry_gate', nodeId: 'prologue_5' });
  expect(p4.turnPar).toBeGreaterThan(0);
  expect(p4.units).toHaveLength(4);
  expect(p4.units).toContain('Edric');
  // The chapter opens on its objective and par, in the guide strip.
  await expect(guide).toContainText('Defeat Captain Varro, then Seize the gate');
  await expect(guide).toContainText(`Bonus gold if you win by turn ${p4.turnPar}.`);
  await waitForSuspendSave(page);
  expect((await slotRun(page)).battleInProgress.nodeId).toBe('prologue_5');

  // Varro falls to a counter on the enemy phase, through ordinary combat: Gaspar stands
  // on the gate's step with his sword, Varro (on 1 HP) strikes him from the throne and
  // the counter kills him. His line then holds the enemy phase (the garrison's other
  // blows wait), the guide turns to the gate holding nothing, and the next
  // player turn still arrives: the sequence owns its interval instead of racing the
  // turn start (review, 2026-10-04).
  await page.evaluate(async () => {
    const { equipWeapon } = await import('/src/engine/UnitManager.js');
    const s = window.__emblemRogueGame.scene.getScene('Battle');
    const varro = s.enemyUnits.find((u) => u.isBoss);
    varro.currentHP = 1;
    const gaspar = s.playerUnits.find((u) => u.name === 'Gaspar');
    const sword = gaspar.inventory.find((w) => w.name === 'Iron Sword');
    if (!sword) throw new Error('Gaspar carries no sword');
    equipWeapon(gaspar, sword);
    Object.assign(gaspar, { col: 9, row: 1 });
    s.updateUnitPosition(gaspar);
    s.forceEndTurn();
  });
  await readLine(page, 'Edric', 'Varro is down. The gate is ours to take');
  // The enemy phase is still under way beneath the line.
  expect(
    await page.evaluate(() => {
      const s = window.__emblemRogueGame.scene.getScene('Battle');
      return {
        phase: s.turnManager.currentPhase,
        turn: s.turnManager.turnNumber,
        varro: s.enemyUnits.some((u) => u.isBoss),
      };
    }),
  ).toEqual({ phase: 'enemy', turn: 1, varro: false });
  // The phase goes on and the turn comes back: no soft-lock.
  await page.waitForFunction(() => {
    const s = window.__emblemRogueGame.scene.getScene('Battle');
    return s.battleState === 'PLAYER_IDLE' && s.turnManager.turnNumber === 2;
  });
  await expect(guide).toContainText('Seize the gate');
  expect(
    await page.evaluate(() => {
      const s = window.__emblemRogueGame.scene.getScene('Battle');
      return {
        gaspar: s.playerUnits.some((u) => u.name === 'Gaspar'),
        units: s.playerUnits.length,
        objective: s.objectiveText?.text || null,
      };
    }),
  ).toEqual({ gaspar: true, units: 4, objective: 'Seize: Capture throne with a Lord!' });

  // The gate seized (scripted): the ending. The win said first (PROLOGUE COMPLETE, the
  // gate held), the week at the gate, then the ritual seen from it, the Hollow Sun, the pale
  // man on the ridge, the thread breaks (not the game over's words), then the first run.
  await page.evaluate(() => window.__emblemRogueGame.scene.getScene('Battle').onVictory());
  // Varro's last words (a boss's defeat lines play at victory), then the ending.
  await readLine(page, 'Captain Varro', 'Nobody said what was coming up the road.');
  await readLine(page, 'Edric', 'Now we see what comes up that road.');
  await expect(page.locator('.ce-runend-word')).toHaveText('PROLOGUE COMPLETE');
  await expect(page.locator('.ce-runend-sub')).toHaveText('The Quarry Gate is held');
  await readLine(page, 'Gaspar', 'The gate is yours, Edric. Well fought.');
  await readLine(page, 'Edric', 'Everyone is still standing.');
  await readLine(page, 'Tamsin', 'Not bad for a hunter');
  await readLine(page, 'Edric', 'Now we wait here.');
  // The week at the gate: two nights pass, then a traveler, and four more.
  const caption = page.locator('.ce-caption');
  await expect(page.getByRole('dialog', { name: 'Traveler', exact: true })).toContainText('Three villages'); // prettier-ignore
  await expect(caption).toHaveText('Day three');
  await readLine(page, 'Traveler', 'Soldiers in hoods took everyone else.');
  await readLine(page, 'Traveler', 'A pale man stood and watched.');
  await readLine(page, 'Edric', 'Then we go out and meet the rest.');
  await readLine(page, 'Gaspar', 'the next ones find an empty gate.');
  await expect(page.getByRole('dialog', { name: 'Gaspar', exact: true })).toContainText('Look east'); // prettier-ignore
  await expect(caption).toHaveText('Day seven');
  await readLine(page, 'Gaspar', 'Look east, past the fens.');
  await readLine(page, 'Sera', 'The ring has closed.');
  await readLine(page, 'Edric', 'The people who were coming to us.');
  await readLine(page, 'Sera', 'They were taken on the road.');
  await readLine(page, 'Tamsin', 'the ground is moving!');
  await readLine(page, 'Edric', 'Something is eating the sun.');
  await expect(page.getByRole('dialog', { name: 'Sera', exact: true })).toContainText('The Hollow Sun.'); // prettier-ignore
  await expect.poll(() => page.evaluate(hollowSunSpan)).toBeGreaterThan(30);
  await readLine(page, 'Sera', 'The Hollow Sun.');
  // The living picture stands under the lines, never the plain veil.
  await expect(page.locator('.ce-hollow-sun')).toHaveCount(0);
  const picture = page.locator('.ce-picture-stage.re-keyart-ready canvas');
  await expect(picture).toHaveCount(1);
  await readLine(page, 'Gaspar', 'A pale man, watching us.');
  await readLine(page, 'Sera', 'He saw you raise an army, so he stopped it on the road.');
  await readLine(page, 'Edric', 'We should have gone to them.');
  await expect(page.locator('.ce-runend-word')).toHaveText('THE THREAD BREAKS');
  await expect(page.locator('.ce-runend-sub')).toHaveText('The gate held. The world did not.');
  // Nothing is written until the last line is read: the run save is still the prologue's.
  await expect(page.getByRole('dialog', { name: 'Sera', exact: true })).toContainText('Then this time we go.'); // prettier-ignore
  expect((await slotMeta(page)).prologue.state).toBe('in_progress');
  await readLine(page, 'Sera', 'I can take us back to the night before.');

  // The first run, at once, and the night it opens on: the same country, a fire, and Sera.
  await expect(caption).toHaveText('The night before the banner', { timeout: 60_000 });
  await expect(page.locator('.ce-picture-stage.re-keyart-ready canvas')).toHaveCount(1);
  await readLine(page, 'Sera', 'You mean to raise it at dawn.');
  const meta = await slotMeta(page);
  expect(meta.prologue).toMatchObject({
    state: 'complete',
    grantPaid: true,
    chaptersCompleted: [
      'p1_banner_at_dawn',
      'p2_old_hands',
      'p3_seer_on_the_road',
      'p4_quarry_gate',
    ],
  });
  expect([meta.totalValor, meta.totalSupply, meta.runsStarted]).toEqual([50, 35, 1]);
  await readLine(page, 'Edric', 'Nobody knows I have that banner.');
  await readLine(page, 'Gaspar', 'Who are you?');
  await readLine(page, 'Sera', 'wait there for people to come.');
  await readLine(page, 'Sera', 'A week later the sun goes out.');
  await readLine(page, 'Edric', 'We carry the banner to them.');
  await readLine(page, 'Gaspar', 'And this Lieutenant?');
  await readLine(page, 'Sera', 'That is why he is hunting it.');
  // Then the act card, with Edric's line, and the map. Gaspar needs no introduction.
  await readLine(page, 'Edric', 'We start there. Everyone count off.');
  await waitForScene(page, 'NodeMap');
  await page.waitForFunction(
    () => window.__emblemRogueGame.scene.getScene('NodeMap').isSceneReady === true,
  );
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.locator('.ce-picture-layer, .ce-veil-layer--night, .ce-caption')).toHaveCount(0); // prettier-ignore
  const firstRun = await page.evaluate(() => {
    const s = window.__emblemRogueGame.scene.getScene('NodeMap');
    return {
      mode: s.runManager.mode,
      difficulty: s.runManager.difficultyId,
      blessings: s.runManager.activeBlessings,
      army: s.runManager.roster.map((u) => u.name),
      transitions: (window.__sceneState?.transitionAudits || []).map((a) => a.to),
    };
  });
  expect(firstRun).toMatchObject({
    mode: 'standard',
    difficulty: 'normal',
    blessings: [],
    army: ['Edric', 'Sera', 'Gaspar'],
  });
  for (const skipped of ['HomeBase', 'DifficultySelect'])
    expect(firstRun.transitions).not.toContain(skipped);
  expect((await slotRun(page)).mode).toBe('standard');
  expect(errors).toEqual([]);
  await context.close();
});

test('Skip to the first run takes the fast path and remembers the skip', async ({ browser }) => {
  const { context, page, errors } = await boot(browser);
  await page.getByRole('button', { name: 'New Game', exact: true }).click();
  await page.getByRole('button', { name: 'Skip to the first run', exact: true }).click();
  await waitForScene(page, 'NodeMap');
  const meta = await slotMeta(page);
  expect(meta.prologue.state).toBe('skipped');
  expect(meta.runsStarted).toBe(1);
  expect(
    await page.evaluate(() => window.__emblemRogueGame.scene.getScene('NodeMap').runManager.mode),
  ).toBe('standard');
  expect(errors).toEqual([]);
  await context.close();
});

test('a refresh mid-P1 offers Resume Battle (the chapter as left) and Continue from Map (the chapter re-opened)', async ({
  browser,
}) => {
  const { context, page, errors } = await boot(browser);
  await page.getByRole('button', { name: /^Prologue/ }).click(); // a fresh device: the run
  await waitForScene(page, 'Battle');
  await skipPrologueOpening(page);
  await prologueIdle(page);
  await waitForSuspendSave(page);
  // Teach one step (select Edric: the gate moves on to the Fort), step back, and
  // checkpoint there: the lesson's place rides the checkpoint.
  const guide = page.getByRole('region', { name: 'Prologue guide', exact: true });
  await expect(guide).toContainText('Click Edric');
  const taught = await page.evaluate(() => {
    const s = window.__emblemRogueGame.scene.getScene('Battle');
    s.selectUnit(s.playerUnits.find((u) => u.name === 'Edric'));
    s.deselectUnit();
    s._captureSuspendCheckpoint({ session: s._battleSession });
    return s._prologue.snapshot();
  });
  expect(taught.started).toBe(true);
  expect(taught.gate).toMatchObject({ kind: 'move' });
  const coachBefore = (await guide.textContent()).trim();
  expect(coachBefore).not.toContain('Click Edric');
  await page.waitForFunction((fired) => {
    const run = JSON.parse(localStorage.getItem('emblem_rogue_slot_1_run') || 'null');
    const state = run?.battleInProgress?.checkpoint?.prologueState;
    return Boolean(state) && state.fired.length === fired;
  }, taught.fired.length);
  await page.reload();
  await waitForScene(page, 'Title');
  await page.getByRole('button', { name: /^Resume.*Prologue/ }).click();
  await page.getByRole('button', { name: 'Resume Battle', exact: true }).click();
  await waitForScene(page, 'Battle');
  await prologueIdle(page);
  // Resume Battle: the coach and the gate as left, and the opening never replays.
  const resumed = await page.evaluate(() =>
    window.__emblemRogueGame.scene.getScene('Battle')._prologue.snapshot(),
  );
  expect(resumed).toMatchObject({
    started: true,
    fired: taught.fired,
    gate: taught.gate,
    coachGoal: taught.coachGoal,
  });
  await expect(guide).toBeVisible();
  expect((await guide.textContent()).trim()).toBe(coachBefore);
  expect(await battle(page)).toMatchObject({
    mode: 'prologue',
    chapter: 'p1_banner_at_dawn',
    nodeId: 'prologue_0',
    turnPar: null,
  });
  await waitForSuspendSave(page);
  await page.reload();
  await waitForScene(page, 'Title');
  await page.getByRole('button', { name: /^Resume.*Prologue/ }).click();
  await page.getByRole('button', { name: 'Continue from Map', exact: true }).click();
  // The map re-opens the chapter at once: the first thread has no map before P1.
  await waitForScene(page, 'Battle');
  await prologueIdle(page);
  const reopened = await battle(page);
  expect(reopened).toMatchObject({ mode: 'prologue', chapter: 'p1_banner_at_dawn' });
  expect(reopened.transitions.filter((t) => t === 'NodeMap').length).toBeLessThanOrEqual(1);
  expect(
    await page.evaluate(
      () => window.__emblemRogueGame.scene.getScene('Battle').runManager.currentNodeId,
    ),
  ).toBeNull();
  await expect(page.getByRole('region', { name: 'Prologue guide', exact: true })).toBeVisible();
  expect(errors).toEqual([]);
  await context.close();
});

test('a refresh at the gate: the formation returns to the route map, a battle under way resumes as left', async ({
  browser,
}) => {
  const { context, page, errors } = await boot(browser);
  // A prologue run standing before the gate (P1-P3 won, the watchtower rested), saved.
  await page.evaluate(async () => {
    const { RunManager, saveRun } = await import('/src/engine/RunManager.js');
    const { buildPrologueRoster } = await import('/src/engine/Prologue.js');
    const gd = window.__emblemRogueGame.scene.getScene('Title').gameData;
    const rm = new RunManager(gd, null);
    rm.startPrologue(gd, gd.prologue);
    rm.completeBattle(rm.getRoster(), 'prologue_0', 0);
    rm.completeBattle(rm.getRoster(), 'prologue_1', 0);
    rm.currentNodeId = 'prologue_2a';
    rm.arriveAtPrologueNode('prologue_2a');
    rm.markNodeComplete('prologue_2a');
    const p4 = gd.prologue.chapters.find((c) => c.id === 'p4_quarry_gate');
    const sera = buildPrologueRoster(gd.prologue, gd, p4).find((u) => u.name === 'Sera');
    rm.completeBattle([...rm.getRoster(), sera], 'prologue_3', 0);
    rm.currentNodeId = 'prologue_4';
    rm.markDialogueShown('prologue_lines:prologue_4');
    rm.markNodeComplete('prologue_4');
    if (!saveRun(rm, null, 1).ok) throw new Error('could not save the run');
    localStorage.setItem(
      'emblem_rogue_slot_1_meta',
      JSON.stringify({
        savedAt: 1,
        prologue: {
          state: 'in_progress',
          grantPaid: false,
          chaptersCompleted: ['p1_banner_at_dawn', 'p2_old_hands', 'p3_seer_on_the_road'],
          practised: [],
        },
      }),
    );
  });
  const resume = async () => {
    await page.reload();
    await waitForScene(page, 'Title');
    // The title names the prologue's run, not an act.
    await page.getByRole('button', { name: /^Resume.*Prologue/ }).click();
  };
  const route = page.locator('.re-node-map');
  const travelToGate = async () => {
    await waitForScene(page, 'NodeMap');
    await expect(route.locator('.re-node[data-node="prologue_5"]')).toHaveClass(/is-live/);
    await route.locator('.re-node[data-node="prologue_5"]').click();
    await route.getByRole('button', { name: 'Travel', exact: true }).click();
    await waitForScene(page, 'Battle');
  };
  await resume();
  await travelToGate();
  // A refresh at the formation: nothing was entered yet, so the map has the gate.
  const formation = page.getByRole('complementary', { name: 'Battle commands' });
  await readLine(page, 'Captain Varro', 'There is no border.');
  await readLine(page, 'Edric', 'Then you will have to cross my people');
  await expect(formation).toContainText('4 / 4 placed');
  await resume();
  await travelToGate();
  await expect(page.getByRole('dialog', { name: 'Field notes', exact: true })).toHaveCount(0);
  await readLine(page, 'Captain Varro', 'There is no border.');
  await readLine(page, 'Edric', 'Then you will have to cross my people');
  // Formation opens with all four placed, so Auto-place has nothing to offer.
  await expect(formation.getByRole('button', { name: 'Auto-place', exact: true })).toHaveCount(0);
  await formation.getByRole('button', { name: 'Start battle', exact: true }).click();
  await prologueIdle(page);
  // One move made, and checkpointed.
  const before = await page.evaluate(() => {
    const s = window.__emblemRogueGame.scene.getScene('Battle');
    const edric = s.playerUnits.find((u) => u.name === 'Edric');
    s.selectUnit(edric);
    const [col, row] = [...s.movementRange.keys()]
      .map((k) => k.split(',').map(Number))
      .find(([c, r]) => (c !== edric.col || r !== edric.row) && !s.getUnitAt(c, r));
    s.moveUnit(edric, col, row);
    return { col, row };
  });
  await page.waitForFunction(() => {
    const s = window.__emblemRogueGame.scene.getScene('Battle');
    return s.battleState === 'UNIT_ACTION_MENU';
  });
  await command(page, 'Wait').click();
  await prologueIdle(page);
  await page.waitForFunction(({ col, row }) => {
    const run = JSON.parse(localStorage.getItem('emblem_rogue_slot_1_run') || 'null');
    const units = run?.battleInProgress?.checkpoint?.playerUnits || [];
    const edric = units.find((u) => u.name === 'Edric');
    return edric && edric.col === col && edric.row === row;
  }, before);
  await resume();
  await page.getByRole('button', { name: 'Resume Battle', exact: true }).click();
  await waitForScene(page, 'Battle');
  await prologueIdle(page);
  const resumed = await page.evaluate(() => {
    const s = window.__emblemRogueGame.scene.getScene('Battle');
    const edric = s.playerUnits.find((u) => u.name === 'Edric');
    return {
      chapter: s.battleParams.prologueChapter,
      units: s.playerUnits.length,
      edric: { col: edric.col, row: edric.row, acted: Boolean(edric.hasActed) },
      formation: Boolean(s._formation?.active),
    };
  });
  expect(resumed).toEqual({
    chapter: 'p4_quarry_gate',
    units: 4,
    edric: { ...before, acted: true },
    formation: false,
  });
  await expect(page.getByRole('region', { name: 'Prologue guide', exact: true })).toContainText(
    'Defeat Captain Varro, then Seize the gate',
  );
  expect(errors).toEqual([]);
  await context.close();
});
