// Everything the game hands out ends up somewhere, or the game says it did not.
//
// A bag holds 5, a belt 3 and the convoy 20 and 15, and most tests start with room in all of
// them. A grant that found none was dropped in silence (Field Medic's Poultices). So each source
// of items is asked by an army with room and by a full one: what the full one is short by must be
// on the record as lost, or refused before anything was paid. The sources are read from the data,
// so a new blessing, gift, event or item is asked too.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { installStatefulSeed, restoreStatefulRandom } from '../../sim/lib/StatefulRNG.js';
import { createSeededRng } from '../../src/engine/SeededRng.js';
import { chooseEventOption, eventChoiceBlock } from '../../src/engine/EventCommands.js';
import { pageOf } from '../../src/engine/EventSystem.js';
import { applyRewardTarget } from '../../src/engine/LootRewardCommands.js';
import { prepareBossRecruit, resolveBossRecruit } from '../../src/engine/PendingBossRecruit.js';
import { purchaseShopItem } from '../../src/engine/ShopCommands.js';
import { chooseStartGift, isGiftEligible } from '../../src/engine/StartGifts.js';
import { CONSUMABLE_MAX, CONVOY_WEAPON_TYPES, INVENTORY_MAX } from '../../src/utils/constants.js';
import { addUnit, arriveAs, baseData as data, fallAlly, newRun } from '../eventKit.js';
import * as walk from '../eventWalk.js';
import { dealNgPlusRun, STEPS } from './ngPlusRuns.js';

beforeEach(() => {
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => {
  restoreStatefulRandom();
  vi.restoreAllMocks();
});

const bagsOf = (unit) => [
  ...(unit.inventory || []),
  ...(unit.consumables || []),
  ...(unit.accessory ? [unit.accessory] : []),
];
/** Every item the run holds, wherever it is: a fallen ally keeps what the convoy had no room for. */
const itemsOf = (run) => [
  ...[...run.roster, ...run.fallenUnits].flatMap(bagsOf),
  ...run.convoy.weapons,
  ...run.convoy.consumables,
  ...run.accessories,
  ...(run.scrolls || []),
];
const countOf = (run) => itemsOf(run).length;

/** Fill every bag, every belt and the convoy, but for `left` places of each kind in the convoy. */
function fill(run, left = 0) {
  const lance = () => structuredClone(data.weapons.find((w) => w.name === 'Iron Lance'));
  const elixir = () => ({ ...run.getConsumableTemplate('Elixir') });
  for (const unit of run.roster) {
    while (unit.inventory.length < INVENTORY_MAX) unit.inventory.push(lance());
    unit.consumables ||= [];
    while (unit.consumables.length < CONSUMABLE_MAX) unit.consumables.push(elixir());
  }
  while (run.addToConvoy(lance()));
  while (run.addToConvoy(elixir()));
  run.convoy.weapons.splice(0, left);
  run.convoy.consumables.splice(0, left);
}

describe('a blessing', () => {
  /** Take it, by a church's or an event's road or else the shrine's, and begin the next act. */
  function take(blessing, full) {
    const run = newRun({ seed: 7, difficulty: 'lunatic' });
    if (full) fill(run);
    const before = countOf(run);
    const earned = blessing.earned === true;
    if (!run.addBlessingMidRun(blessing.id, { earned })) {
      run.blessingSelectionTelemetry = { offeredBlessings: [structuredClone(blessing)] };
      run._blessingChosen = false;
      expect(run.chooseBlessing(blessing.id), blessing.id).toBe(true);
    }
    run.advanceAct();
    const lost = run.blessingHistory
      .filter((record) => record.blessingId === blessing.id)
      .reduce((sum, record) => sum + (record.details?.overflow || 0), 0);
    return { got: countOf(run) - before, lost };
  }

  it('gives a full army every item it gives any other, or records the loss', () => {
    const short = [];
    let giving = 0;
    for (const blessing of data.blessings.blessings) {
      const roomy = take(blessing, false);
      const full = take(blessing, true);
      if (roomy.got > 0) giving++;
      expect(roomy.lost, blessing.id).toBe(0);
      if (full.got + full.lost !== roomy.got)
        short.push(
          `${blessing.id}: ${roomy.got} with room, ${full.got} and ${full.lost} lost full`,
        );
    }
    expect(short).toEqual([]);
    expect(giving).toBeGreaterThanOrEqual(4);
  });
});

describe('a start gift', () => {
  it('gives a full army everything it names, or is not offered', () => {
    let given = 0;
    for (const gift of data.blessings.gifts.list)
      for (const left of [0, 1, 5]) {
        const run = newRun({ seed: 7 });
        fill(run, left);
        run.blessingSelectionTelemetry = { gift: { offeredId: gift.id } };
        const before = countOf(run);
        const eligible = isGiftEligible(run, gift);
        const result = chooseStartGift(run, gift.id);
        expect(result.ok, gift.id).toBe(eligible);
        const items = (result.startGift?.granted || []).filter((g) =>
          ['accessory', 'scroll', 'weapon'].includes(g.kind),
        );
        expect(countOf(run) - before, `${gift.id}, ${left} places`).toBe(items.length);
        given += items.length;
      }
    expect(given).toBeGreaterThan(0);
  });
});

describe('an event', () => {
  // The Poultice, a fallen ally and one of each trade: what the events ask for.
  function army(seed, left) {
    const run = newRun({ seed, gold: 2000 });
    for (const [className, name] of [
      ['Archer', 'Hale'],
      ['Fighter', 'Brant'],
      ['Mage', 'Iona'],
      ['Cleric', 'Mara'],
    ])
      addUnit(run, className, { name, level: 3 });
    fallAlly(run, addUnit(run, 'Cavalier', { name: 'Rook', level: 5 }));
    run.roster[0].consumables = [{ ...run.getConsumableTemplate('Poultice') }];
    fill(run, left);
    return run;
  }
  const uses = (run) =>
    itemsOf(run).reduce((sum, i) => sum + (i.type === 'Consumable' ? i.uses || 0 : 0), 0);

  it('hands over exactly the items its result names, whatever room there is', () => {
    const wrong = new Set();
    let handed = 0;
    let refused = 0;
    for (const event of data.events.events)
      for (const [page, choiceId] of walk.eventTriples(event)) {
        const choice = pageOf(event, page).choices.find((c) => c.id === choiceId);
        for (const left of [0, 1, 9])
          for (let seed = 1; seed <= 4; seed++) {
            const run = army(seed, left);
            const node = arriveAs(run, event.id);
            if (!walk.walkRoute(run, node.id, walk.routesToPages(event).get(page))) continue;
            walk.meetCounterBounds(run, node.id, choice);
            const before = { count: countOf(run), uses: uses(run), units: new Set(run.roster) };
            if (eventChoiceBlock(run, node.id, choiceId)) {
              refused++;
              continue;
            }
            const result = chooseEventOption(run, node.id, choiceId, {
              targetUid: walk.pickTargetUid(run, node.id, choiceId),
            });
            expect(result.ok, `${event.id}.${choiceId}: ${result.reason}`).toBe(true);
            const named = result.results.filter((r) => r.kind === 'item');
            const gone = result.results.flatMap((r) => (r.kind === 'layToRest' && r.lost) || []);
            // A joiner brings a kit of its own. A dose taken may have been the bottle's last.
            const kit = run.roster.filter((u) => !before.units.has(u)).flatMap(bagsOf);
            const drunk = result.results.some((r) => r.kind === 'consume') ? 1 : 0;
            const change = countOf(run) - before.count - kit.length;
            const due = named.length - gone.length;
            if (change !== due && !(drunk && change === due - 1))
              wrong.add(`${event.id}.${choiceId}: ${change} items came, the result names ${due}`);
            handed += named.length;
          }
      }
    expect([...wrong]).toEqual([]);
    expect(handed).toBeGreaterThan(20);
    expect(refused).toBeGreaterThan(20);
  }, 60_000);
});

describe('a reward or a purchase', () => {
  const items = [
    ...data.weapons.filter((w) => CONVOY_WEAPON_TYPES.has(w.type)),
    ...data.consumables.filter((c) => c.effect !== 'statBoost'),
  ];

  it('is refused by a full army before anything is spent, and never half taken', () => {
    const run = newRun({ seed: 7, gold: 1e6 });
    fill(run);
    const before = JSON.stringify([run.roster, run.convoy, run.gold]);
    for (const item of items)
      for (const target of ['convoy', ...run.roster]) {
        const where = `${item.name} to ${target.name || target}`;
        expect(applyRewardTarget(run, item, target).ok, where).toBe(false);
        const stock = [{ item, type: 'weapon', price: 100 }];
        expect(purchaseShopItem(run, stock, stock[0], target).ok, where).toBe(false);
        expect(stock, where).toHaveLength(1);
      }
    expect(JSON.stringify([run.roster, run.convoy, run.gold])).toBe(before);
  });

  it('goes to the convoy when a full buyer has only that', () => {
    for (const item of items) {
      const run = newRun({ seed: 7, gold: 1e6 });
      fill(run, 1);
      const before = countOf(run);
      const stock = [{ item, type: 'weapon', price: 100 }];
      expect(purchaseShopItem(run, stock, stock[0], run.roster[0]).ok, item.name).toBe(true);
      expect(countOf(run), item.name).toBe(before + 1);
    }
  });
});

describe('an army with no room', () => {
  it('keeps every item it has, once each, through forges, falls, recruits and new acts', () => {
    const lost = [];
    let fell = 0;
    for (let seed = 1; seed <= 40; seed++) {
      installStatefulSeed(seed);
      const { run, steps } = dealNgPlusRun(data, seed);
      const recruit = (army) => {
        const [candidate] = prepareBossRecruit(army, data) || [];
        if (candidate) resolveBossRecruit(army, candidate.unit);
      };
      for (const [name, dice] of [...steps, ['recruit', seed]]) {
        const before = itemsOf(run).map((item) => item.uid);
        installStatefulSeed(dice);
        const fallen = run.fallenUnits.length;
        if (name === 'recruit') recruit(run);
        else STEPS[name](run, createSeededRng(dice));
        fell += run.fallenUnits.length - fallen;
        const after = itemsOf(run).map((item) => item.uid);
        const held = new Set(after);
        for (const uid of before)
          if (!held.has(uid)) lost.push(`seed ${seed}: ${uid} gone after ${name}`);
        if (held.size !== after.length) lost.push(`seed ${seed}: two of one item after ${name}`);
      }
    }
    expect(lost).toEqual([]);
    expect(fell).toBeGreaterThan(20);
  }, 60_000);
});
