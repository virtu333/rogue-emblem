// Floating lines between lords, and from a boss, in a real battle (src/ui/BattleBeatsController.js,
// src/engine/BattleBanter.js) on desktop and both ways up on a phone. Failure modes:
//   - a real combat with a boss, or a real kill beside a friend, that draws no line at all
//   - a bubble hanging off the screen, or a name tab over its own words
//   - two bubbles of one exchange up at once (neighbours' bubbles would cover each other)
//   - the talk holding the battle: the player must be able to act while it plays
//   - a bubble left behind when the board moves under it
import { test, expect } from '@playwright/test';
import { battleIdle, openDevBattle, phone, quietSettings } from './portraitHelpers.js';
import { phoneSizes } from './sizes.js';

test.setTimeout(90_000);

const VIEWPORTS = [
  ['desktop 1280x800', { viewport: { width: 1280, height: 800 } }],
  ...phoneSizes([{ width: 844, height: 390 }]).map((v) => [
    `phone ${v.width}x${v.height}`,
    phone(v),
  ]),
  ...phoneSizes([{ width: 390, height: 844 }]).map((v) => [
    `upright ${v.width}x${v.height}`,
    phone(v),
  ]),
];

// Stand `names` on free open tiles in a row, the first beside the foe; returns nothing. Then
// have the first strike the foe through the scene's own combat.
async function stageStrike(page, { names, foeHP, boss }) {
  await page.evaluate(
    ({ names, foeHP, boss, hold }) => {
      const s = window.__emblemRogueGame.scene.getScene('Battle');
      const foe = boss
        ? s.enemyUnits.find((u) => u.isBoss)
        : s.enemyUnits.find((u) => !u.isBoss && !u.affixes?.length);
      const taken = (c, r) =>
        [...s.playerUnits, ...s.enemyUnits, ...(s.npcUnits || [])].some(
          (u) => u !== foe && !names.includes(u.name) && u.col === c && u.row === r,
        );
      const free = (c, r) =>
        c >= 0 &&
        r >= 0 &&
        c < s.grid.cols &&
        r < s.grid.rows &&
        !taken(c, r) &&
        !(Number(s.grid.getTerrainAt(c, r)?.defBonus) > 0) &&
        Number(s.grid.getTerrainAt(c, r)?.moveCost?.Infantry) === 1;
      const width = names.length + 1;
      let spot = null;
      const middle = (s.grid.rows - 1) / 2;
      const rows = [...Array(s.grid.rows).keys()].sort(
        (a, b) => Math.abs(a - middle) - Math.abs(b - middle),
      );
      for (const r of rows)
        for (let c = 1; !spot && c + width < s.grid.cols; c++)
          if ([...Array(width).keys()].every((i) => free(c + i, r))) spot = { c, r };
      if (!spot) throw new Error('no open row on this map');
      const put = (u, col, row) => {
        u.col = col;
        u.row = row;
        s.updateUnitPosition(u);
      };
      names.forEach((name, i) =>
        put(
          s.playerUnits.find((u) => u.name === name),
          spot.c + names.length - 1 - i,
          spot.r,
        ),
      );
      put(foe, spot.c + names.length, spot.r);
      if (foeHP) foe.currentHP = foeHP;
      const lord = s.playerUnits.find((u) => u.name === names[0]);
      lord.stats.SKL = 60; // it lands
      // Both sides outlive the blow, the boss still above half.
      for (const u of boss ? [lord, foe] : [lord]) u.currentHP = u.stats.HP = 90;
      const beats = s._battleBeats;
      if (beats) beats._lastQuipAt = -Infinity;
      window.__spoken = [];
      const controller = import('/src/ui/BattleBeatsController.js');
      window.__strike = controller.then(({ battleBeatsOf }) => {
        const own = battleBeatsOf(s);
        own._random = () => 0; // the chance roll says yes
        const speak = own.speakOver.bind(own);
        own.speakOver = (unit, line, options) => {
          const clear = speak(unit, line, options);
          if (hold)
            s.time.delayedCall(250, () => {
              s.scene.pause();
              window.__held = true;
            });
          window.__spoken.push({
            who: unit.name,
            line,
            // Other bubbles still readable as this one starts.
            over: [...own._live]
              .filter((o) => o.scene && o.text && o.alpha > 0.05)
              .map((o) => o.text.replace(/\n/g, ' '))
              .filter((words) => ![line, unit.name].includes(words)),
          });
          return clear;
        };
        return s.executeCombat(lord, foe);
      });
    },
    { names, foeHP, boss, hold: Boolean(process.env.BANTER_SHOTS) },
  );
}

/** The boss's opening words are a dialogue of their own, over before the first blow. */
async function skipConversation(page) {
  const skip = page.getByRole('button', { name: 'Skip conversation', exact: true });
  await skip.click({ timeout: 20_000 });
  await expect(skip).toBeHidden();
  await battleIdle(page);
}

const spoken = (page) => page.evaluate(() => window.__spoken);

/**
 * The bubble's words and name tab where the canvas shows them (through the camera that draws
 * each), the speaker's tile there too, and the canvas's size.
 */
const bubble = (page, speaker) =>
  page.evaluate((speaker) => {
    const s = window.__emblemRogueGame.scene.getScene('Battle');
    const main = s.cameras.main;
    const boxes = [...s._battleBeats._live]
      .filter((o) => o.scene && o.text)
      .map((o) => {
        const b = o.getBounds();
        const drawn = s.cameras.cameras.filter((c) => (o.cameraFilter & c.id) === 0);
        const cam = drawn.at(-1);
        const at = (x, y) =>
          cam === main && o.scrollFactorX !== 0
            ? s._worldToScreen(x, y)
            : { x: cam.x + x * cam.zoom, y: cam.y + y * cam.zoom };
        const [p, q] = [at(b.x, b.y), at(b.right, b.bottom)];
        return { x: p.x, y: p.y, right: q.x, bottom: q.y, text: o.text.replace(/\n/g, ' ') };
      });
    const unit = [...s.playerUnits, ...s.enemyUnits].find((u) => u.name === speaker);
    const world = s.grid.gridToPixel(unit.col, unit.row);
    return {
      boxes,
      unit: s._worldToScreen(world.x, world.y),
      width: s.scale.width,
      height: s.scale.height,
      css: s.game.canvas.clientWidth / s.scale.width,
      fontPx: parseFloat([...s._battleBeats._live].find((o) => o.text)?.style.fontSize),
    };
  }, speaker);

async function expectBubbleOnScreen(page, name) {
  const { boxes, unit, width, height, css, fontPx } = await bubble(page, name);
  const tab = boxes.find((b) => b.text === name);
  const words = boxes.find((b) => b.text !== name);
  expect(tab, `${name}'s name tab`).toBeTruthy();
  for (const box of [tab, words]) {
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.y).toBeGreaterThanOrEqual(0);
    expect(box.right).toBeLessThanOrEqual(width);
    expect(box.bottom).toBeLessThanOrEqual(height);
  }
  expect(tab.bottom).toBeLessThanOrEqual(words.y + 6); // on the card's top edge
  // Over its speaker: across it, above it, and close by.
  expect(words.x).toBeLessThan(unit.x);
  expect(words.right).toBeGreaterThan(unit.x);
  expect(words.bottom).toBeLessThanOrEqual(unit.y);
  expect(unit.y - words.bottom).toBeLessThan(110);
  expect(fontPx * css, 'the words on the page, in CSS px').toBeGreaterThanOrEqual(11);
}

for (const [name, use] of VIEWPORTS) {
  test.describe(name, () => {
    // eslint-disable-next-line no-unused-vars
    const { defaultBrowserType, ...context } = use;
    test.use(context);

    test.beforeEach(async ({ page }) => quietSettings(page));

    test('a boss and Edric trade words after their first blows', async ({ page }) => {
      // A boss with words for Edric: two of Act II's three have none (data/dialogue.json).
      await openDevBattle(page, { query: '&boss=knight-commander&army=0' });
      await skipConversation(page);
      await stageStrike(page, { names: ['Edric'], boss: true });
      await expect.poll(() => spoken(page).then((l) => l.length), { timeout: 20_000 }).toBe(1);
      const boss = (await spoken(page))[0].who;
      await expectBubbleOnScreen(page, boss);
      await shot(page, 'boss', name);
      // The talk holds nothing: the battle is back with the player while it plays.
      await page.evaluate(() => window.__strike);
      await battleIdle(page);
      await expect.poll(() => spoken(page).then((l) => l.length), { timeout: 10_000 }).toBe(2);
      const [, answer] = await spoken(page);
      expect(answer.who).toBe('Edric');
      expect(answer.over).toEqual([]); // the boss's words have gone
      await expectBubbleOnScreen(page, 'Edric');
      await shot(page, 'boss-answer', name);
    });

    test('a kill beside Sera: they speak, Edric answers', async ({ page }) => {
      await openDevBattle(page);
      await stageStrike(page, { names: ['Edric', 'Sera'], foeHP: 1 });
      await expect.poll(() => spoken(page).then((l) => l.length), { timeout: 20_000 }).toBe(1);
      expect((await spoken(page))[0].who).toBe('Sera');
      await expectBubbleOnScreen(page, 'Sera');
      await shot(page, 'kill', name);
      await expect.poll(() => spoken(page).then((l) => l.length), { timeout: 10_000 }).toBe(2);
      const [, answer] = await spoken(page);
      expect(answer).toMatchObject({ who: 'Edric', over: [] });
      await expectBubbleOnScreen(page, 'Edric');
      await shot(page, 'kill-answer', name);
    });
  });
}

// BANTER_SHOTS=<dir> keeps a screenshot of each line for a review: the battle is held once the
// bubble has faded in (stageStrike), then let go.
async function shot(page, what, name) {
  const dir = process.env.BANTER_SHOTS;
  if (!dir) return;
  await page.waitForFunction(() => window.__held === true);
  await page.screenshot({ path: `${dir}/${what}-${name.replace(/\W+/g, '-')}.png` });
  await page.evaluate(() => {
    window.__held = false;
    window.__emblemRogueGame.scene.getScene('Battle').scene.resume();
  });
}
