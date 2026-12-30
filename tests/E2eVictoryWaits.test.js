// Browser specs that win a battle by calling the scene's onVictory(). Called while the battle is
// still opening, the victory and the first turn's banner run over each other, and the spec then
// fails on the runs where the opening was slow (#327, #336, #338). So each of these calls must
// come after a wait for the player's turn, in the same test or in a helper it called first.
//
// They must also win on a road they chose. A dev route with no seed draws its run from the
// clock, so the stop it fights at is a different named place each time, and at about one first
// stop in eleven an ally speaks before the rewards (data/places.json `after`) and waits for a tap.
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const DIR = 'tests/e2e';
const WIN = /\bonVictory\(\)/g;
const TURN = /PLAYER_IDLE/g;
const ENDS = /\b(?:onVictory|checkBattleEnd)\(\)/;
const ROAD = /[?&]devScene=(?:nodemap|homebase|battle)\b.*/g;
const BLOCK = /^(?:export )?(?:async )?function (\w+)|^\s*(?:test|test\.\w+)\(/gm;

/** A source without comments, as its functions and tests: `{ name, text }` (a test has no name). */
function blocksOf(source) {
  const code = source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
  const starts = [...code.matchAll(BLOCK)];
  return starts.map((m, i) => ({
    name: m[1] || null,
    text: code.slice(m.index, starts[i + 1]?.index ?? code.length),
  }));
}

/** Where `block` calls onVictory with no wait for the player's turn since its start or last win. */
function unwaitedWins(blocks) {
  const helpers = new Map(blocks.filter((b) => b.name).map((b) => [b.name, b.text]));
  /** The block's waits and wins in order, its helpers' own in the place they are called. */
  const steps = (block, seen) => {
    const found = [
      ...[...block.text.matchAll(TURN)].map((m) => [m.index, ['turn']]),
      ...[...block.text.matchAll(WIN)].map((m) => [m.index, ['win']]),
    ];
    for (const m of block.text.matchAll(/\b(\w+)\(/g)) {
      const name = m[1];
      if (!helpers.has(name) || seen.has(name)) continue;
      found.push([m.index, steps({ text: helpers.get(name) }, new Set([...seen, name]))]);
    }
    return found.sort((a, b) => a[0] - b[0]).flatMap(([, list]) => list);
  };
  let count = 0;
  for (const block of blocks) {
    if (block.name) continue;
    let ready = false;
    for (const step of steps(block, new Set())) {
      if (step === 'win' && !ready) count++;
      ready = step === 'turn';
    }
  }
  return count;
}

/**
 * The dev-route roads with no seed that the tests of `blocks` end a battle on. A query handed
 * to a helper (`&${query}`) is its caller's to seed.
 */
function unpinnedRoads(blocks) {
  const helpers = new Map(blocks.filter((b) => b.name).map((b) => [b.name, b.text]));
  /** A block's text with the text of every helper it calls. */
  const whole = (text, seen) => {
    let all = text;
    for (const [, name] of text.matchAll(/\b(\w+)\(/g)) {
      if (!helpers.has(name) || seen.has(name)) continue;
      seen.add(name);
      all += whole(helpers.get(name), seen);
    }
    return all;
  };
  return blocks
    .filter((b) => !b.name)
    .map((b) => whole(b.text, new Set()))
    .filter((text) => ENDS.test(text))
    .flatMap((text) => [...text.matchAll(ROAD)].map(([road]) => road))
    .filter((road) => !/[?&](?:seed|runSeed)=|&\$\{query\}/.test(road));
}

const files = fs.readdirSync(DIR).filter((f) => f.endsWith('.js'));
const read = (f) => fs.readFileSync(path.join(DIR, f), 'utf8');
// A spec's own helpers win over a shared one of the same name.
const shared = files.filter((f) => !f.endsWith('.spec.js')).flatMap((f) => blocksOf(read(f)));

describe('browser specs that win a battle by hand', () => {
  it('tells a win that waited from one that did not', () => {
    const wait = "await waitForBattleState(page, 'PLAYER_IDLE');\n";
    const win = 'await page.evaluate(() => battle().onVictory());\n';
    const count = (text) => unwaitedWins(blocksOf(text));
    expect(count(`test('a', () => {\n${wait}${win}});`)).toBe(0);
    expect(count(`test('a', () => {\n${win}${wait}});`)).toBe(1);
    expect(count(`test('a', () => {\n${wait}${win}${win}});`)).toBe(1);
    // Through helpers, and never thanks to another test's wait.
    const open = `async function open(page) {\n${wait}}\n`;
    const finish = `async function finish(page) {\n${win}}\n`;
    expect(count(`${open}${finish}test('a', () => {\nopen(page);\nfinish(page);\n});`)).toBe(0);
    expect(count(`${open}${finish}test('a', () => {\nfinish(page);\n});`)).toBe(1);
    expect(count(`test('a', () => {\n${wait}});\ntest('b', () => {\n${win}});`)).toBe(1);
  });

  it("each wait for the player's turn first", () => {
    const specs = files.filter((f) => f.endsWith('.spec.js'));
    expect(specs.length).toBeGreaterThan(10);
    const wrong = specs
      .map((f) => [f, unwaitedWins([...shared, ...blocksOf(read(f))])])
      .filter(([, count]) => count > 0);
    expect(wrong).toEqual([]);
  });

  it('tells a road with a seed from one drawn from the clock', () => {
    const roads = (text) => unpinnedRoads(blocksOf(text)).length;
    const go = (query) => `await page.goto('/?devScene=${query}');\n`;
    const win = 'await page.evaluate(() => battle().checkBattleEnd());\n';
    expect(roads(`test('a', () => {\n${go('nodemap&seed=42')}${win}});`)).toBe(0);
    expect(roads(`test('a', () => {\n${go('homebase&runSeed=42')}${win}});`)).toBe(0);
    expect(roads(`test('a', () => {\n${go('nodemap&mobilePreview=1')}${win}});`)).toBe(1);
    // A road nobody fights on may be any road, and a helper's road is its test's.
    expect(roads(`test('a', () => {\n${go('nodemap')}});\ntest('b', () => {\n${win}});`)).toBe(0);
    const open = `async function open(page) {\n${go('nodemap')}}\n`;
    expect(roads(`${open}test('a', () => {\nopen(page);\n${win}});`)).toBe(1);
  });

  it('each on a road with a seed', () => {
    const wrong = files
      .filter((f) => f.endsWith('.spec.js'))
      .map((f) => [f, unpinnedRoads([...shared, ...blocksOf(read(f))])])
      .filter(([, roads]) => roads.length > 0);
    expect(wrong).toEqual([]);
  });
});
