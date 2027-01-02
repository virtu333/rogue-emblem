// The row-2 roster lesson (engine/PrologueRosterLesson.js; docs/specs/prologue-chapter.md
// §6 "Route map, row 2"): live only in the prologue run at the node Tamsin joined, a
// core of two goals (Withdraw, then the scroll the army holds), then Equip, Trade and Store offered as more (Show me /
// Done), never required; each goal completed by the real action the roster sheet
// reports (any order: a goal met early counts), a goal the army can't do skipped with
// its reason, Skip step / Skip lesson, never a gate, and the ledger saved with the run.
import { describe, expect, it } from 'vitest';
import { applyRewardFor } from '../src/engine/LootRewardCommands.js';
import { RunManager } from '../src/engine/RunManager.js';
import { loadGameData } from './testData.js';
import {
  ROSTER_LESSON_CORE,
  ROSTER_LESSON_MORE,
  ROSTER_LESSON_STEPS,
  advanceRosterLesson,
  chooseRosterLessonMore,
  dismissRosterLesson,
  isRosterLessonFinished,
  isRosterLessonLive,
  normalizeRosterLesson,
  observeRosterAction,
  rosterLessonSubject,
  rosterLessonView,
  skipRosterLessonStep,
} from '../src/engine/PrologueRosterLesson.js';
import { rosterItemAction } from '../src/engine/RosterInventory.js';
import { bindRosterArt } from '../src/engine/RosterArtCommands.js';
import { teachRosterScroll } from '../src/engine/RosterTransfers.js';
import { applyTrade, CONVOY_HOLDER, unitHolder } from '../src/engine/ItemTrade.js';
import { rosterTradeEvents } from '../src/ui/PrologueRosterCoach.js';

const data = loadGameData();
const weapon = (name) => structuredClone(data.weapons.find((w) => w.name === name));

/** A prologue run that won P1 and P2, at the Market with Tamsin joined (the bow in the convoy). */
function atFork({ nodeId = 'prologue_2a', bow = true, scroll = null } = {}) {
  const rm = new RunManager(data, null);
  rm.startPrologue(data, data.prologue);
  rm.completeBattle(rm.roster, 'prologue_0', 0);
  rm.completeBattle(rm.roster, 'prologue_1', 0);
  if (bow) rm.addToConvoy(weapon('Iron Bow'));
  if (scroll) applyRewardFor(rm, { for: 'Edric', item: weapon(scroll) });
  rm.currentNodeId = nodeId;
  rm.arriveAtPrologueNode(nodeId);
  return rm;
}
const named = (rm, name) => rm.roster.find((u) => u.name === name);
const step = (rm) => rosterLessonView(rm)?.step ?? null;
/** The real Withdraw (the sheet's command), then its report to the lesson. */
function withdrawBow(rm) {
  const tamsin = named(rm, 'Tamsin');
  const bow = rm.getConvoyItems().weapons.find((w) => w.name === 'Iron Bow');
  expect(rosterItemAction(rm, tamsin, bow, 'withdraw')).toBe('');
  return observeRosterAction(rm, { action: 'withdraw', unit: 'Tamsin', item: 'Iron Bow' });
}
/** The real Equip of Gaspar's spare sword, then its report. */
function equipSpare(rm) {
  const gaspar = named(rm, 'Gaspar');
  const sword = gaspar.inventory.find((w) => w.name === 'Iron Sword');
  expect(rosterItemAction(rm, gaspar, sword, 'equip')).toBe('');
  return observeRosterAction(rm, { action: 'equip', unit: 'Gaspar', item: 'Iron Sword' });
}

/** The real Teach (or Bind) of the scroll the lesson names, then its report. */
function useScroll(rm) {
  const scroll = rm.scrolls[0];
  const edric = named(rm, 'Edric');
  const result = scroll.teachesWeaponArtId
    ? bindRosterArt(rm, edric, edric.weapon, scroll, data.weaponArts.arts)
    : teachRosterScroll(rm, edric, scroll, data.skills);
  expect(result).toMatchObject({ ok: true });
  return observeRosterAction(rm, { action: 'learn', unit: 'Edric', item: scroll.name });
}

describe('when the lesson runs', () => {
  it('only in the prologue run, at the node its subject joined', () => {
    const rm = atFork();
    expect(rosterLessonSubject(rm)?.name).toBe('Tamsin');
    expect(isRosterLessonLive(rm)).toBe(true);
    // Travel ends it (the party left the node): never a gate on the road.
    rm.currentNodeId = 'prologue_3';
    expect(isRosterLessonLive(rm)).toBe(false);
    rm.currentNodeId = 'prologue_1';
    expect(isRosterLessonLive(rm)).toBe(false);
    const standard = new RunManager(data, null);
    standard.startRun({ difficultyId: 'normal' });
    expect(isRosterLessonLive(standard)).toBe(false);
    expect(advanceRosterLesson(standard)).toBeNull();
  });

  it('at either fork node', () => {
    expect(isRosterLessonLive(atFork({ nodeId: 'prologue_2b' }))).toBe(true);
  });
});

describe('the steps, each done by its real action', () => {
  it("the sword picked after P1 stays in Edric's hand: Equip practises on Gaspar", () => {
    const rm = atFork();
    applyRewardFor(rm, { for: 'Edric', item: weapon('Steel Sword') });
    advanceRosterLesson(rm);
    withdrawBow(rm);
    chooseRosterLessonMore(rm, true);
    expect(rosterLessonView(rm)).toMatchObject({
      step: 'equip',
      target: { available: true, unit: 'Gaspar', item: 'Iron Sword' },
    });
  });

  it('Withdraw and the scroll (the core), then Equip, Trade and Store once asked for, through the roster commands the sheet runs', () => {
    const rm = atFork({ scroll: 'Guard Scroll' });
    expect(advanceRosterLesson(rm)).toMatchObject({
      phase: 'core',
      step: 'withdraw',
      index: 1,
      total: 2,
      subject: 'Tamsin',
      target: { available: true, unit: 'Tamsin', item: 'Iron Bow' },
    });
    const tamsin = named(rm, 'Tamsin');
    // Withdraw: the bow from the convoy to Tamsin (rosterItemAction auto-equips it).
    const bow = rm.getConvoyItems().weapons.find((w) => w.name === 'Iron Bow');
    expect(rosterItemAction(rm, tamsin, bow, 'withdraw')).toBe('');
    expect(tamsin.weapon?.name).toBe('Iron Bow');
    expect(observeRosterAction(rm, { action: 'withdraw', unit: 'Tamsin', item: 'Iron Bow' })).toEqual(['withdraw']); // prettier-ignore
    // The scroll picked after P2, taught to Edric.
    expect(rosterLessonView(rm)).toMatchObject({
      step: 'learn',
      index: 2,
      total: 2,
      target: { available: true, unit: 'Edric', item: 'Guard Scroll', weapon: null },
    });
    expect(useScroll(rm)).toEqual(['learn']);
    expect(named(rm, 'Edric').skills).toContain('guard');
    // The core is done: the rest is offered, not required.
    expect(rosterLessonView(rm)).toMatchObject({ phase: 'offer', step: null, total: 3 });
    expect(isRosterLessonLive(rm)).toBe(true);
    expect(chooseRosterLessonMore(rm, true)).toMatchObject({ phase: 'more', step: 'equip', index: 1, total: 3 }); // prettier-ignore
    // Equip: the auto-equip is not the practice; Gaspar's spare is the target.
    expect(rosterLessonView(rm)).toMatchObject({
      step: 'equip',
      target: { available: true, unit: 'Gaspar', item: 'Iron Sword' },
    });
    const gaspar = named(rm, 'Gaspar');
    const sword = gaspar.inventory.find((w) => w.name === 'Iron Sword');
    expect(rosterItemAction(rm, gaspar, sword, 'equip')).toBe('');
    expect(observeRosterAction(rm, { action: 'equip', unit: 'Gaspar', item: 'Iron Sword' })).toEqual(['equip']); // prettier-ignore
    // Trade: Edric's Poultice to Tamsin, unit to unit.
    expect(rosterLessonView(rm)).toMatchObject({
      step: 'trade',
      target: { available: true, unit: 'Tamsin', giver: 'Edric', item: 'Poultice' },
    });
    const edric = named(rm, 'Edric');
    const vulnerary = edric.consumables[0];
    const from = { holder: unitHolder(edric), bag: 'consumables', item: vulnerary };
    const to = { holder: unitHolder(tamsin), bag: 'consumables' };
    expect(applyTrade({ context: 'roster', run: rm }, from, to).ok).toBe(true);
    for (const event of rosterTradeEvents(from, to, vulnerary)) observeRosterAction(rm, event);
    expect(tamsin.consumables.map((c) => c.name)).toEqual(['Poultice']);
    // Store: a spare in the convoy.
    expect(rosterLessonView(rm)).toMatchObject({ step: 'store', target: { available: true } });
    const spare = gaspar.inventory.find((w) => w !== gaspar.weapon);
    expect(rosterItemAction(rm, gaspar, spare, 'store')).toBe('');
    expect(observeRosterAction(rm, { action: 'store', unit: 'Gaspar', item: spare.name })).toEqual(['store']); // prettier-ignore
    expect(rosterLessonView(rm)).toBeNull();
    expect(isRosterLessonFinished(rm)).toBe(true);
    expect(isRosterLessonLive(rm)).toBe(false);
    expect(rm.prologueRosterLesson).toEqual({
      completed: ['withdraw', 'learn', 'equip', 'trade', 'store'],
      skipped: [],
      dismissed: false,
      more: 'accepted',
    });
  });

  it('Done at the offer ends the lesson after the core: the rest is never required', () => {
    const rm = atFork({ scroll: 'Guard Scroll' });
    advanceRosterLesson(rm);
    withdrawBow(rm);
    useScroll(rm);
    expect(rosterLessonView(rm).phase).toBe('offer');
    expect(chooseRosterLessonMore(rm, false)).toBeNull();
    expect(isRosterLessonFinished(rm)).toBe(true);
    expect(isRosterLessonLive(rm)).toBe(false);
    expect(rm.prologueRosterLesson).toMatchObject({ completed: ['withdraw', 'learn'], skipped: [], more: 'declined' }); // prettier-ignore
    // The offer answers only at the offer: during the core it does nothing.
    const early = atFork();
    advanceRosterLesson(early);
    expect(chooseRosterLessonMore(early, false)).toBeNull();
    expect(step(early)).toBe('withdraw');
    expect(ROSTER_LESSON_CORE).toEqual(['withdraw', 'learn']);
    expect(ROSTER_LESSON_MORE).toEqual(['equip', 'trade', 'store']);
  });

  it('an art scroll goes on the sword in his hand', () => {
    const rm = atFork({ scroll: 'Grim Stroke Scroll' });
    applyRewardFor(rm, { for: 'Edric', item: weapon('Jian') });
    advanceRosterLesson(rm);
    withdrawBow(rm);
    expect(rosterLessonView(rm).target).toMatchObject({ unit: 'Edric', weapon: 'Jian' });
    expect(useScroll(rm)).toEqual(['learn']);
    expect(named(rm, 'Edric').weapon.weaponArtIds).toContain('sword_wrath_strike');
    expect(rosterLessonView(rm).phase).toBe('offer');
  });

  it('a scroll counts only once it is used up, and whoever learned it', () => {
    const rm = atFork({ scroll: 'Guard Scroll' });
    advanceRosterLesson(rm);
    withdrawBow(rm);
    expect(observeRosterAction(rm, { action: 'learn', unit: 'Edric', item: 'Guard Scroll' })).toEqual([]); // prettier-ignore
    const gaspar = named(rm, 'Gaspar');
    expect(teachRosterScroll(rm, gaspar, rm.scrolls[0], data.skills).ok).toBe(true);
    expect(observeRosterAction(rm, { action: 'learn', unit: 'Gaspar', item: 'Guard Scroll' })).toEqual(['learn']); // prettier-ignore
  });

  it('no scroll to use (taught on the road, or an older prologue): the core is the bow alone', () => {
    const rm = atFork();
    expect(advanceRosterLesson(rm)).toMatchObject({ step: 'withdraw', index: 1, total: 1 });
    withdrawBow(rm);
    expect(rosterLessonView(rm)).toMatchObject({ phase: 'offer', steps: ['equip', 'trade', 'store'] }); // prettier-ignore
    // A lesson finished before the scroll step existed stays finished.
    for (const scroll of [null, 'Guard Scroll']) {
      const old = atFork({ scroll });
      old.prologueRosterLesson = { completed: ['withdraw', 'equip'], skipped: [], dismissed: false, more: 'declined' }; // prettier-ignore
      expect(isRosterLessonLive(old)).toBe(false);
    }
  });

  it('an equip, a trade and a store done during the core leave nothing to offer: the lesson ends with the core', () => {
    const rm = atFork();
    advanceRosterLesson(rm);
    observeRosterAction(rm, { action: 'trade', from: 'Edric', to: 'Tamsin', item: 'Poultice' });
    equipSpare(rm);
    observeRosterAction(rm, { action: 'store', unit: 'Gaspar', item: 'Steel Lance' });
    expect(step(rm)).toBe('withdraw');
    withdrawBow(rm);
    expect(rosterLessonView(rm)).toBeNull();
    expect(isRosterLessonFinished(rm)).toBe(true);
  });

  it('a step only completes on its own action: browsing, using an item or the wrong unit never counts', () => {
    const rm = atFork();
    advanceRosterLesson(rm);
    expect(observeRosterAction(rm, { action: 'use', unit: 'Edric', item: 'Poultice' })).toEqual([]); // prettier-ignore
    expect(observeRosterAction(rm, { action: 'withdraw', unit: 'Edric', item: 'Iron Lance' })).toEqual([]); // prettier-ignore
    expect(observeRosterAction(rm, { action: 'trade', from: 'Edric', to: 'Edric' })).toEqual([]);
    expect(step(rm)).toBe('withdraw');
  });

  it('a goal met early counts, in any order', () => {
    const rm = atFork({ scroll: 'Guard Scroll' });
    advanceRosterLesson(rm);
    expect(useScroll(rm)).toEqual(['learn']);
    expect(step(rm)).toBe('withdraw');
    expect(withdrawBow(rm)).toEqual(['withdraw']);
    expect(rosterLessonView(rm).phase).toBe('offer');
    expect(rm.prologueRosterLesson.completed).toEqual(['learn', 'withdraw']);
  });

  it('Withdraw completes only when a combat weapon she can wield reached her bag (review, 2026-10-04)', () => {
    const rm = atFork();
    rm.addToConvoy(structuredClone(data.consumables.find((c) => c.name === 'Poultice')));
    rm.addToConvoy(weapon('Iron Lance'));
    advanceRosterLesson(rm);
    const tamsin = named(rm, 'Tamsin');
    // A Poultice withdrawn to her is not the lesson.
    const vulnerary = rm.getConvoyItems().consumables.find((c) => c.name === 'Poultice');
    expect(rosterItemAction(rm, tamsin, vulnerary, 'withdraw')).toBe('');
    expect(observeRosterAction(rm, { action: 'withdraw', unit: 'Tamsin', item: 'Poultice' })).toEqual([]); // prettier-ignore
    // Nor a lance an Archer cannot wield.
    const lance = rm.getConvoyItems().weapons.find((w) => w.name === 'Iron Lance');
    expect(rosterItemAction(rm, tamsin, lance, 'withdraw')).toBe('');
    expect(tamsin.inventory.some((w) => w.name === 'Iron Lance')).toBe(true);
    expect(observeRosterAction(rm, { action: 'withdraw', unit: 'Tamsin', item: 'Iron Lance' })).toEqual([]); // prettier-ignore
    // A report with no real withdraw behind it (nothing reached her bag) never counts.
    expect(observeRosterAction(rm, { action: 'withdraw', unit: 'Tamsin', item: 'Steel Bow' })).toEqual([]); // prettier-ignore
    expect(observeRosterAction(rm, { action: 'withdraw', unit: 'Tamsin' })).toEqual([]);
    expect(step(rm)).toBe('withdraw');
    expect(withdrawBow(rm)).toEqual(['withdraw']);
    expect(tamsin.weapon?.name).toBe('Iron Bow');
  });

  it('Equip completes only when the named unit really fights with the named weapon', () => {
    const rm = atFork();
    advanceRosterLesson(rm);
    withdrawBow(rm);
    chooseRosterLessonMore(rm, true);
    expect(step(rm)).toBe('equip');
    const gaspar = named(rm, 'Gaspar');
    // Reported, but nothing equipped: Gaspar still holds his lance.
    expect(observeRosterAction(rm, { action: 'equip', unit: 'Gaspar', item: 'Iron Sword' })).toEqual([]); // prettier-ignore
    expect(gaspar.weapon?.name).toBe('Steel Lance');
    // The weapon he already fights with, re-equipped, is not a change of hands either
    // (the goal names his spare); a consumable can never be the equip.
    expect(observeRosterAction(rm, { action: 'equip', unit: 'Edric', item: 'Poultice' })).toEqual([]); // prettier-ignore
    expect(observeRosterAction(rm, { action: 'equip', unit: 'Nobody', item: 'Iron Sword' })).toEqual([]); // prettier-ignore
    expect(step(rm)).toBe('equip');
    expect(equipSpare(rm)).toEqual(['equip']);
    expect(gaspar.weapon?.name).toBe('Iron Sword');
    expect(step(rm)).toBe('trade');
  });

  it('a trade, a withdraw and a store made in the trade menu are read as such', () => {
    const tamsin = { name: 'Tamsin' };
    const edric = { name: 'Edric' };
    const item = { name: 'Poultice' };
    expect(rosterTradeEvents({ holder: unitHolder(edric) }, { holder: unitHolder(tamsin) }, item)).toEqual([{ action: 'trade', from: 'Edric', to: 'Tamsin', item: 'Poultice' }]); // prettier-ignore
    expect(rosterTradeEvents({ holder: CONVOY_HOLDER }, { holder: unitHolder(tamsin) }, item)).toEqual([{ action: 'withdraw', unit: 'Tamsin', item: 'Poultice' }]); // prettier-ignore
    expect(rosterTradeEvents({ holder: unitHolder(edric) }, { holder: CONVOY_HOLDER }, item)).toEqual([{ action: 'store', unit: 'Edric', item: 'Poultice' }]); // prettier-ignore
    expect(rosterTradeEvents({ holder: unitHolder(edric) }, { holder: unitHolder(edric) }, item)).toEqual([]); // prettier-ignore
  });
});

describe('the army decides what can be taught', () => {
  it('Tamsin armed before the lesson (a bow bought at the Market) has withdrawn: the goal is met', () => {
    const rm = atFork();
    named(rm, 'Tamsin').inventory.push(weapon('Iron Bow'));
    expect(advanceRosterLesson(rm).phase).toBe('offer');
    expect(rm.prologueRosterLesson.completed).toEqual(['withdraw']);
  });

  it('no bow anywhere for her: Withdraw is skipped with its reason', () => {
    const rm = atFork();
    rm.convoy.weapons = rm.convoy.weapons.filter((w) => w.name !== 'Iron Bow');
    expect(rosterLessonView(rm).target).toMatchObject({ available: false, reason: 'no_weapon_in_convoy' }); // prettier-ignore
    expect(advanceRosterLesson(rm).phase).toBe('offer');
    expect(rm.prologueRosterLesson.skipped).toEqual(['withdraw']);
  });

  it('Edric spent his Poultice in P1 or P2: the trade points at any carried item, else it is skipped', () => {
    const rm = atFork();
    advanceRosterLesson(rm);
    withdrawBow(rm);
    chooseRosterLessonMore(rm, true);
    equipSpare(rm);
    named(rm, 'Edric').consumables = [];
    named(rm, 'Gaspar').consumables = [{ name: 'Poultice', type: 'Consumable', uses: 3 }];
    expect(rosterLessonView(rm).target).toMatchObject({ giver: 'Gaspar', item: 'Poultice' });
    for (const u of rm.roster) u.consumables = [];
    expect(rosterLessonView(rm).target).toMatchObject({ available: false, reason: 'no_spare_consumable' }); // prettier-ignore
    expect(advanceRosterLesson(rm).step).toBe('store');
    expect(rm.prologueRosterLesson.skipped).toEqual(['trade']);
  });
});

describe('skip and leave', () => {
  it('Skip step moves on; Skip lesson ends it; neither ever blocks travel', () => {
    const rm = atFork({ scroll: 'Guard Scroll' });
    advanceRosterLesson(rm);
    expect(skipRosterLessonStep(rm)).toBe('withdraw');
    expect(step(rm)).toBe('learn');
    expect(dismissRosterLesson(rm)).toBe(true);
    expect(rosterLessonView(rm)).toBeNull();
    expect(isRosterLessonLive(rm)).toBe(false);
    expect(isRosterLessonFinished(rm)).toBe(true);
    // Travel was available the whole time: the fork's next node.
    rm.markNodeComplete('prologue_2a');
    expect(rm.getAvailableNodes().map((n) => n.id)).toEqual(['prologue_3']);
  });

  it('the ledger is saved with the run and shows once: a finished lesson never comes back', () => {
    const rm = atFork({ scroll: 'Guard Scroll' });
    advanceRosterLesson(rm);
    withdrawBow(rm);
    const loaded = RunManager.fromJSON(rm.toJSON(), data);
    expect(loaded.prologueRosterLesson).toEqual({ completed: ['withdraw'], skipped: [], dismissed: false, more: null }); // prettier-ignore
    expect(step(loaded)).toBe('learn');
    dismissRosterLesson(loaded);
    const again = RunManager.fromJSON(loaded.toJSON(), data);
    expect(isRosterLessonLive(again)).toBe(false);
    expect(advanceRosterLesson(again)).toBeNull();
  });

  it('a saved ledger is cleaned on load', () => {
    expect(normalizeRosterLesson(null)).toBeNull();
    expect(normalizeRosterLesson([])).toBeNull();
    expect(normalizeRosterLesson({ completed: ['withdraw', 'bogus', 'withdraw'], skipped: 'x', dismissed: 1 })).toEqual({ completed: ['withdraw'], skipped: [], dismissed: false, more: null }); // prettier-ignore
    expect(normalizeRosterLesson({ completed: [], skipped: [], more: 'maybe' }).more).toBeNull();
    expect(normalizeRosterLesson({ completed: [], skipped: [], more: 'declined' }).more).toBe('declined'); // prettier-ignore
    expect(ROSTER_LESSON_STEPS).toEqual(['withdraw', 'learn', 'equip', 'trade', 'store']);
  });
});
