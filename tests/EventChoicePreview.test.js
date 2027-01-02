// What an event choice can do, said before it is made (docs/specs/event-nodes.md §10 "Choice
// previews"; engine/EventChoicePreview.js). The owner's rule (2026-10-10): every result a choice
// can have on this rung is shown, from the data; which one the seed holds, and the odds, never.
//
// Ways this can fail, a test (or a group) each:
//   1. a result that can happen on this rung is missing, or one that cannot (a weight-0 outcome
//      of another rung) is listed;
//   2. the preview leaks the seed: it differs between two runs that roll differently, names an
//      outcome's own words, or says a chance;
//   3. a number disagrees with what the engine then applies (gold for the act, a Debt's sum, a
//      rung's HP share, a burden's count);
//   4. a check reads as a sure thing, or its stats are not named;
//   5. a shadow change is promised while the Eclipse is off (it would do nothing), or a story
//      flag is said;
//   6. a fallback (what happens when the outcome's effect has nothing to work on) is hidden;
//   7. the page does not draw it inside the choice, its terms go unexplained, or the
//      confirmation leaves something out (tests/EventConfirm.test.js holds the drawing);
//   8. an HP share is previewed as another number than the one the choice then takes.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import './harness/JourneyTestSetup.js';
import { JourneyStorage } from './harness/RunDriver.js';
import { EventDriver, nodeText } from './harness/EventDriver.js';
import { addUnit, arriveAs, baseData, fallAlly, newRun } from './eventKit.js';
import { chooseEventOption, eventView } from '../src/engine/EventCommands.js';
import { choicePreview, effectPreview } from '../src/engine/EventChoicePreview.js';
import { EVENT_EFFECT_TYPES, applyPlan, planEffects } from '../src/engine/EventEffects.js';
import { DIFFICULTY_IDS } from '../src/engine/DifficultyEngine.js';
import { withCommas } from '../src/utils/numberText.js';

vi.mock('../src/ui/MobileRosterSheet.js', () => ({
  MobileRosterSheet: class {
    destroy() {}
  },
}));

let storage;
beforeEach(() => {
  storage = new JourneyStorage();
  vi.stubGlobal('localStorage', storage);
  vi.stubGlobal('document', { activeElement: null });
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const eventById = (id) => baseData.events.events.find((e) => e.id === id);
const choiceOf = (eventId, choiceId, face = null) =>
  (face === 'dark' ? eventById(eventId).dark : eventById(eventId)).choices.find(
    (c) => c.id === choiceId,
  );
const preview = (run, eventId, choiceId, extra = {}) =>
  choicePreview(run, choiceOf(eventId, choiceId, extra.face), {
    event: eventById(eventId),
    ...extra,
  });
const noteText = (notes) => notes.map((n) => `${n.term}: ${n.text}`);
const words = (lines) =>
  lines.map((l) => `${l.lead}: ${l.text} ${noteText(l.notes).join(' ')}`).join('\n');
const CONTRACT_LEADS = ['Kept', 'Broken'];

/** Every choice of every page of every face of every event. */
function everyChoice() {
  const out = [];
  for (const event of baseData.events.events)
    for (const face of [event, event.dark].filter(Boolean)) {
      const pages = [face.choices, ...Object.values(face.pages || {}).map((p) => p.choices)];
      for (const choices of pages) for (const choice of choices) out.push({ event, choice });
    }
  return out;
}

/**
 * The outcomes of a choice that can happen on a rung, read from the data here (not through
 * the engine): an outcome's `weightByRung` entry of the highest rung at or below the run's,
 * else its `weight`.
 */
function weightOn(outcome, difficultyId) {
  const rank = DIFFICULTY_IDS.indexOf(difficultyId);
  let weight = Number(outcome.weight) || 0;
  for (const [rung, value] of Object.entries(outcome.weightByRung || {}))
    if (DIFFICULTY_IDS.indexOf(rung) <= rank) weight = value;
  return weight;
}

function possibleOutcomes(choice, difficultyId) {
  return (choice.outcomes || []).filter((outcome) => weightOn(outcome, difficultyId) > 0);
}

/** The lead of a line that states a chance: "70%" -> 70, else null. */
const percentOf = (line) => (/^\d+%$/.test(line.lead) ? parseInt(line.lead, 10) : null);

describe('what a choice can do: one line per result that can happen here', () => {
  it('lists exactly the outcomes this rung can roll, each with its chance when there are several (every choice, every rung)', () => {
    for (const difficulty of DIFFICULTY_IDS) {
      const run = newRun({ difficulty });
      for (const { event, choice } of everyChoice()) {
        const lines = choicePreview(run, choice, { event, state: { fallen: { name: 'Rook' } } });
        const where = `${difficulty} ${event.id}/${choice.id}`;
        if (choice.check) {
          expect(
            lines.map((l) => l.lead).filter((l) => l !== ''),
            where,
          ).toEqual(['Test', 'Pass', 'Fail']);
          continue;
        }
        if (choice.outcomes.some((o) => o.effects?.some((e) => e.type === 'contract'))) {
          // A bargain's two ends are both said: what keeping it pays, what breaking it costs.
          expect(lines.map((l) => l.lead).filter(Boolean), where).toEqual(CONTRACT_LEADS);
          continue;
        }
        const outcomeLines = lines.filter((l) => percentOf(l) !== null);
        const possible = possibleOutcomes(choice, difficulty);
        for (const line of lines) expect(line.lead, where).not.toMatch(/^(Either|Or)$/);
        if (possible.length > 1) expect(outcomeLines.length, where).toBe(possible.length);
        else expect(outcomeLines, where).toEqual([]);
        for (const line of lines) expect(line.text, where).toMatch(/^\S/);
      }
    }
  });

  it("shows each outcome's chance: the data's weights, normalised, summing to 100 (every choice, every rung)", () => {
    let gambles = 0;
    for (const difficulty of DIFFICULTY_IDS) {
      const run = newRun({ difficulty });
      for (const { event, choice } of everyChoice()) {
        if (choice.check) continue;
        const where = `${difficulty} ${event.id}/${choice.id}`;
        const weights = possibleOutcomes(choice, difficulty).map((o) => weightOn(o, difficulty));
        const shown = choicePreview(run, choice, { event, state: { fallen: { name: 'Rook' } } })
          .map(percentOf)
          .filter((p) => p !== null);
        if (weights.length <= 1) {
          expect(shown, where).toEqual([]);
          continue;
        }
        gambles++;
        const total = weights.reduce((a, b) => a + b, 0);
        expect(shown.length, where).toBe(weights.length);
        expect(
          shown.reduce((a, b) => a + b, 0),
          where,
        ).toBe(100);
        // Whole percentages: each is its exact share rounded down or up.
        shown.forEach((p, i) => {
          const exact = (weights[i] / total) * 100;
          expect(p, where).toBeGreaterThanOrEqual(Math.floor(exact));
          expect(p, where).toBeLessThanOrEqual(Math.ceil(exact));
        });
      }
    }
    expect(gambles).toBeGreaterThan(20);
  });

  it('rounds by largest remainder: 1/1/1 reads 34/33/33, 5/3/2 reads 50/30/20, 1/6 reads 14/86', () => {
    const run = newRun();
    const choice = (weights) => ({
      id: 'x',
      outcomes: weights.map((weight, i) => ({
        id: `o${i}`,
        weight,
        effects: [{ type: 'vision', value: i + 1 }],
      })),
    });
    const leads = (weights) => choicePreview(run, choice(weights)).map((l) => l.lead);
    expect(leads([1, 1, 1])).toEqual(['34%', '33%', '33%']);
    expect(leads([5, 3, 2])).toEqual(['50%', '30%', '20%']);
    expect(leads([1, 6])).toEqual(['14%', '86%']);
  });

  it('a check never shows a chance: no percentage on Test, Pass or Fail', () => {
    const run = newRun();
    for (const { event, choice } of everyChoice()) {
      if (!choice.check) continue;
      const lines = choicePreview(run, choice, { event, state: { fallen: { name: 'Rook' } } });
      for (const line of lines) {
        const where = `${event.id}/${choice.id}`;
        expect(percentOf(line), where).toBeNull();
        expect(`${line.lead} ${line.text}`, where).not.toMatch(/\d+%/);
      }
    }
  });

  it("a weight-0 outcome of another rung is never listed: Black Sun's spy, its lying map, the Dawn's omen", () => {
    const first = newRun({ difficulty: 'normal' });
    const black = newRun({ difficulty: 'lunatic' });
    expect(words(preview(first, 'turncoat', 'take'))).not.toMatch(/Hunted/);
    expect(words(preview(black, 'turncoat', 'take'))).toMatch(/35%: Hunted/);
    expect(words(preview(first, 'cartographer', 'ask'))).not.toMatch(/becomes a battle/);
    expect(words(preview(black, 'cartographer', 'ask'))).toMatch(
      /30%: A place ahead becomes a battle/,
    );
    expect(words(preview(first, 'twin_altar', 'dawn'))).not.toMatch(/Ill Omen/);
    expect(words(preview(black, 'twin_altar', 'dawn'))).toMatch(/Ill Omen/);
  });

  it('a choice that does nothing but cost or leave says nothing; a gamble that may do nothing says so', () => {
    const run = newRun();
    expect(preview(run, 'wandering_smith', 'leave')).toEqual([]);
    expect(preview(run, 'toll_bridge', 'pay')).toEqual([]);
    const dawn = preview(run, 'twin_altar', 'dawn');
    expect(dawn.map((l) => [l.lead, l.text])).toEqual([
      ['80%', 'Random Tier I blessing'],
      ['20%', 'Nothing happens'],
    ]);
  });

  it("the choice's own effects are a line of their own, before the outcomes", () => {
    const lines = preview(newRun(), 'wounded_courier', 'tend');
    expect(lines.map((l) => [l.lead, l.text])).toEqual([
      ['', 'Spends a Poultice use'],
      ['70%', '+1 Vision'],
      // { base: -50, perAct: -50 } in Act I.
      ['30%', '−100 gold'],
    ]);
  });

  it('a loss of gold is never more than the purse holds, and is what the choice then takes', () => {
    const lost = { 0: 'Nothing happens', 10: '−10 gold', 100: '−100 gold', 500: '−100 gold' };
    for (const [gold, says] of Object.entries(lost)) {
      const run = newRun();
      run.gold = Number(gold);
      const bad = () => preview(run, 'wounded_courier', 'tend').find((l) => l.lead === '30%').text;
      expect(bad(), gold).toBe(says);
      run.gold = JSON.parse(JSON.stringify(run.toJSON())).gold; // as a reload reads it
      expect(bad(), gold).toBe(says);
      const robbed = choiceOf('wounded_courier', 'tend').outcomes[1];
      const ctx = { run, choice: {}, catalog: baseData.events };
      applyPlan(
        ctx,
        planEffects(
          ctx,
          robbed.effects.filter((e) => e.type === 'gold'),
        ).steps,
      );
      expect(Number(gold) - run.gold, gold).toBe(Number(says.match(/\d+/)?.[0] || 0));
    }
  });

  it('a loss still to come keeps its full terms: the purse may be fuller by then', () => {
    const run = newRun();
    run.gold = 0;
    const effect = { type: 'gold', value: -80 };
    const say = (e) => effectPreview(e, { run, catalog: baseData.events, choice: {} }).text;
    expect(say(effect)).toBe('');
    expect(say({ type: 'battle', afterVictory: [effect] })).toContain('−80 gold');
  });

  it("the Wandering Smith's choices say what they do", () => {
    const run = newRun();
    expect(preview(run, 'wandering_smith', 'mend')[0].text).toBe(
      "Chosen unit's worn weapons are repaired",
    );
    const temper = preview(run, 'wandering_smith', 'temper');
    expect(temper.map((l) => [l.lead, l.tone, l.text])).toEqual([
      ['70%', 'good', 'Chosen unit gets a free forge'],
      ['30%', 'bad', "Chosen unit's weapon gets a flaw"],
    ]);
    expect(noteText(temper[0].notes)).toEqual([
      'Free forge: One of +1 Might, +5 Hit, +5 Crit or −1 Weight, at random, on the weapon they have equipped.',
    ]);
    // A flaw is a forge step undone, and what stands in for a weapon that can take none is said.
    expect(noteText(temper[1].notes)).toEqual([
      "Flaw: One random flaw: −1 Might, −5 Hit, −5 Crit or +1 Weight. A shop's forge repairs it.",
      "If the weapon can't take a flaw: Chosen unit −15% HP instead.",
    ]);
    const covenant = baseData.blessings.blessings.find((b) => b.id === 'smiths_covenant');
    const [sworn, ...rest] = preview(run, 'wandering_smith', 'covenant');
    expect(rest).toEqual([]);
    expect(sworn).toMatchObject({
      lead: '',
      text: "Blessing: Smith's Covenant",
      notes: [{ term: "Smith's Covenant", text: covenant.description }],
    });
  });
});

describe('the preview never tells the seed', () => {
  it('is the same for runs that roll differently, and never quotes an outcome', () => {
    const a = newRun({ seed: 3 });
    const b = newRun({ seed: 90210 });
    for (const { event, choice } of everyChoice()) {
      const ctx = { event, state: { fallen: { name: 'Rook' } } };
      const here = choicePreview(a, choice, ctx);
      expect(choicePreview(b, choice, ctx), `${event.id}/${choice.id}`).toEqual(here);
      // The chance leads of a gamble are the one number said; the words never are.
      // (Nor are a skill's or a blessing's own words, which say their proc rates.)
      const catalog = new Set(
        [...baseData.skills, ...baseData.blessings.blessings].map((entry) => entry.description),
      );
      const said = words(
        here.map((l) => ({
          ...l,
          lead: percentOf(l) === null ? l.lead : '',
          notes: l.notes.filter((n) => !catalog.has(n.text)),
        })),
      );
      for (const outcome of choice.outcomes || []) {
        for (const secret of [outcome.text, outcome.fallbackText].filter(Boolean))
          expect(said).not.toContain(secret);
      }
      expect(said).not.toMatch(
        /odds|chance|probab|likely|usually|rarely|\d+\s?%(?! (HP|of each victory's gold))/i,
      );
    }
  });

  it('two runs whose Turncoat rolls differ on Black Sun read the same', () => {
    // Find two seeds that roll the two outcomes, so the test holds whichever the data's weights are.
    const rolled = new Map();
    for (let seed = 1; seed < 80 && rolled.size < 2; seed++) {
      const run = newRun({ seed, difficulty: 'lunatic' });
      const node = arriveAs(run, 'turncoat');
      const before = choicePreview(run, choiceOf('turncoat', 'take'), {
        event: eventById('turncoat'),
      });
      const result = chooseEventOption(run, node.id, 'take');
      expect(result.ok).toBe(true);
      if (!rolled.has(result.outcomeId)) rolled.set(result.outcomeId, before);
    }
    expect([...rolled.keys()].sort()).toEqual(['joined', 'spy']);
    expect(rolled.get('joined')).toEqual(rolled.get('spy'));
  });
});

describe('the numbers are the ones the engine applies', () => {
  it('gold is the act amount (a reward is never rung-scaled)', () => {
    const offerings = choiceOf('twin_altar', 'offerings').outcomes[0].effects[0].value;
    for (const difficulty of ['normal', 'hard']) {
      const run = newRun({ difficulty });
      const node = arriveAs(run, 'twin_altar');
      const said = preview(run, 'twin_altar', 'offerings')[0].text;
      const expected = offerings.byAct.act1; // Act I
      expect(said).toContain(`+${expected} gold`);
      const result = chooseEventOption(run, node.id, 'offerings');
      expect(result.results.find((r) => r.kind === 'gold').value).toBe(expected);
    }
  });

  it("a Debt says the sum it will owe, and the lender's share on this rung", () => {
    for (const [difficulty, share] of [
      ['normal', 25],
      ['hard', 50],
    ]) {
      const run = newRun({ difficulty, seed: 5 });
      const node = arriveAs(run, 'collectors');
      const lines = preview(run, 'collectors', 'slip');
      const owed = choiceOf('collectors', 'slip').outcomes[0].effects[0].params.owed;
      const sum = owed.base + owed.perAct;
      expect(lines[0].text).toBe(`Debt of ${sum} gold`);
      expect(noteText(lines[0].notes)[0]).toBe(
        `Debt: The lender takes ${share}% of each victory's gold until it is paid.`,
      );
      expect(chooseEventOption(run, node.id, 'slip').ok).toBe(true);
      const debt = run.burdens.find((b) => b.id === 'debt');
      expect(debt.owed).toBe(sum);
      expect(Math.round(debt.garnish * 100)).toBe(share);
    }
  });

  it('two outcomes that differ only by their terms are both listed (the gouged loan)', () => {
    const lines = preview(newRun(), 'moneylender', 'borrow');
    const debts = choiceOf('moneylender', 'borrow').outcomes.map(
      (o) => o.effects[1].params.owed.base + o.effects[1].params.owed.perAct,
    );
    expect(lines.map((l) => l.text)).toEqual(
      debts.map((sum) => `+500 gold, Debt of ${withCommas(sum)} gold`),
    );
  });

  it("an HP share reads the rung's own figure (fording on Nightfall)", () => {
    expect(preview(newRun({ difficulty: 'normal' }), 'toll_bridge', 'ford')[0].text).toBe(
      'Everyone −20% HP',
    );
    expect(preview(newRun({ difficulty: 'hard' }), 'toll_bridge', 'ford')[0].text).toBe(
      'Everyone −30% HP',
    );
  });

  it("a burden's count is the rung's (Ill Omen: 2 victories on First Light, 3 above)", () => {
    const detail = (difficulty) =>
      noteText(preview(newRun({ difficulty }), 'plague_village', 'loot')[0].notes)[0];
    expect(detail('normal')).toBe('Ill Omen: +1 shadow on each of the next 2 victories.');
    expect(detail('hard')).toBe('Ill Omen: +1 shadow on each of the next 3 victories.');
  });

  it("a weapon names the tier the act's pool draws from", () => {
    const run = newRun();
    expect(preview(run, 'abandoned_armory', 'racks')[0].text).toBe('Iron weapon');
    run.actIndex = run.actSequence.indexOf('act3');
    expect(run.currentAct).toBe('act3');
    expect(preview(run, 'abandoned_armory', 'racks')[0].text).toBe('Silver weapon');
  });

  it('a fight says its foes, an elite and what winning gives', () => {
    const run = newRun();
    expect(preview(run, 'collectors', 'fight')[0].text).toBe(
      "An elite fight, foes +1 level. Win: +700 gold, blessing: Thief's Lantern",
    );
    expect(preview(run, 'old_faces', 'ride')[0].text).toMatch(
      /^A fight\. A Mercenary, Soldier, Fighter or Archer there can join you\. Win: /,
    );
  });

  it('a contract says its goal and both its terms', () => {
    const lines = preview(newRun(), 'merc_contract', 'par');
    expect(lines.map((l) => [l.lead, l.tone, l.text])).toEqual([
      ['Kept', 'good', '+450 gold'],
      ['Broken', 'bad', 'Debt of 350 gold'],
    ]);
    expect(noteText(lines.flatMap((l) => l.notes))).toEqual([
      'Contract: Win the next battle by turn par or sooner.',
      "Par: A battle's target turn count, shown as you fight.",
      "Debt: The lender takes 25% of each victory's gold until it is paid.",
    ]);
  });
});

describe('a check, the Eclipse, flags and fallbacks', () => {
  it('a check names whose stats it reads and both its sides, and no number', () => {
    const spar = preview(newRun(), 'old_swordmaster', 'spar');
    expect(spar[0]).toMatchObject({
      lead: 'Test',
      text: "Chosen unit's SKL + SPD",
      notes: [{ term: 'Test', text: 'Higher is better.' }],
    });
    expect(spar.map((l) => l.lead)).toEqual(['Test', 'Pass', 'Fail']);
    expect(spar[2].text).toBe('Chosen unit drops to 1 HP');
    expect(preview(newRun(), 'toll_bridge', 'bluff')[0].text).toBe("Your army's best LCK");
  });

  it('a shadow change is said only while the Eclipse runs', () => {
    const run = newRun();
    expect(run.isEclipseActive()).toBe(true);
    expect(preview(run, 'chained_shelf', 'burn')[0].text).toBe('−4 shadow');
    run.isEclipseActive = () => false;
    expect(preview(run, 'chained_shelf', 'burn')).toEqual([]);
    expect(preview(run, 'twin_altar', 'offerings')[0].text).toBe('+250 gold');
  });

  it('a story flag is never said', () => {
    expect(preview(newRun(), 'wounded_courier', 'sell').map((l) => l.text)).toEqual(['+250 gold']);
  });

  it("a fallback is a note that says when it stands in, and 'Just' when it is part of the outcome", () => {
    const run = newRun();
    const pass = preview(run, 'old_swordmaster', 'spar')[1];
    expect(pass.text).toBe('Chosen unit learns a sword, lance or axe skill, Steel weapon');
    expect(noteText(pass.notes)).toContain('If nothing is left to learn: Just the Steel weapon.');
    expect(pass.fallback).toEqual(pass.notes.find((n) => n.term.startsWith('If nothing')));
    const [guide] = preview(run, 'cartographer', 'guide');
    expect(guide.text).toBe('A new road opens from here');
    expect(noteText(guide.notes)).toEqual(['If no road can be added: Your gold back instead.']);
  });

  it('the Echo names the fallen ally the event recorded', () => {
    const run = newRun();
    const rook = addUnit(run, 'Cavalier', { name: 'Rook', level: 5 });
    fallAlly(run, rook);
    const node = arriveAs(run, 'the_echo');
    const view = eventView(run, node.id);
    expect(view.choices.find((c) => c.id === 'rest').preview[0].text).toBe(
      'Rook can never be revived, −6 shadow',
    );
  });
});

describe('the Sunken Mine hoard in Act IV', () => {
  const hoard = (owned) => {
    const run = newRun({ difficulty: 'hard' });
    run.actIndex = 3;
    run.legendaryGrants = owned;
    const effect = { type: 'item', to: 'army', pool: { kind: 'epic' } };
    return effectPreview(effect, { run, event: eventById('sunken_mine'), state: {} });
  };

  it('promises an epic only while one is left, and says what comes if no one can use it', () => {
    const open = hoard([]);
    expect(open.text).toBe('Epic weapon');
    expect(noteText(open.notes)[0]).toMatch(/If no one left can use one, an accessory instead\.$/);
  });

  it('promises the accessory once the run owns every epic', () => {
    const everyEpic = baseData.weapons.filter((w) => w.tier === 'Epic').map((w) => w.name);
    const spent = hoard(everyEpic);
    expect(spent.text).toMatch(/ accessory$/);
    expect(spent.text).not.toMatch(/epic/i);
  });
});

describe('the Echo under a pact that forbids revival', () => {
  const walkOn = (pact) => {
    const run = newRun();
    fallAlly(run, addUnit(run, 'Cavalier', { name: 'Rook', level: 5 }));
    if (pact) run.blessingRuntimeModifiers.churchReviveDisabled = true;
    const node = arriveAs(run, 'the_echo');
    return eventView(run, node.id).choices.find((c) => c.id === 'walk_on').hint;
  };

  it('promises a church revival only when a church would do it', () => {
    expect(walkOn(false)).toBe('A church can still bring them back.');
    expect(walkOn(true)).toBe('Your pact will not let a church bring them back.');
  });
});

describe('the page', () => {
  it('draws each choice its preview inside its button, and an ⓘ for what the words mean', () => {
    const d = new EventDriver({ eventId: 'wandering_smith' });
    d.open();
    const temper = d.choice('temper');
    const text = nodeText(temper);
    expect(text).toContain('70% Chosen unit gets a free forge');
    expect(text).toContain("30% Chosen unit's weapon gets a flaw");
    // What a flaw is waits behind the ⓘ, named for a screen reader.
    expect(text).not.toContain('One random flaw');
    const row = d.body.all().find((n) => n.children?.includes?.(temper));
    const info = row.children[1];
    expect(info.classList.contains('ev-info')).toBe(true);
    expect(info.attributes['aria-label']).toMatch(/^Explain Free forge, Flaw/);
    // The view's preview is the one the page drew.
    const view = eventView(d.run, d.node.id);
    for (const line of view.choices.find((c) => c.id === 'temper').preview)
      expect(text).toContain(line.text);
    // A choice with nothing to say draws no preview box and no ⓘ.
    const leave = d.choice('leave');
    expect(leave.all().some((n) => n.className === 'ev-preview')).toBe(false);
    expect(d.body.all().find((n) => n.children?.includes?.(leave)).children).toHaveLength(1);
  });
});

describe('every effect has words', () => {
  /** Every effect definition in the shipped data, nested ones (spoils, contract terms) included. */
  function shippedEffects() {
    const out = [];
    const walk = (effects) => {
      for (const effect of effects || []) {
        out.push(effect);
        walk(effect.afterVictory);
        walk(effect.reward);
        walk(effect.penalty);
      }
    };
    for (const { choice } of everyChoice()) {
      walk(choice.effects);
      for (const outcome of choice.outcomes || []) {
        walk(outcome.effects);
        walk(outcome.fallback);
      }
    }
    return out;
  }

  it('every shipped effect but a story flag says something', () => {
    const run = newRun();
    const ctx = { run, event: eventById('sunken_mine'), state: { fallen: { name: 'Rook' } } };
    const effects = shippedEffects();
    expect(effects.length).toBeGreaterThan(50);
    for (const effect of effects) {
      const { text } = effectPreview(effect, ctx);
      if (effect.type === 'flag') expect(text).toBe('');
      else expect(text, JSON.stringify(effect)).not.toBe('');
    }
  });

  it('every effect type the engine knows has a phrase (a new type must add one)', () => {
    const run = newRun();
    const ctx = { run, event: eventById('sunken_mine'), state: { fallen: { name: 'Rook' } } };
    const sample = {
      gold: { type: 'gold', value: 10 },
      item: { type: 'item', name: 'Poultice' },
      learnSkill: { type: 'learnSkill', to: 'target', skillId: 'vantage' },
      fallenSkill: { type: 'fallenSkill', to: 'target' },
      hp: { type: 'hp', mode: 'heal', percent: 10, scope: 'all' },
      shadow: { type: 'shadow', value: 1 },
      vision: { type: 'vision', value: 1 },
      blessing: { type: 'blessing', tier: 1 },
      burden: { type: 'burden', id: 'hunted' },
      layToRest: { type: 'layToRest' },
      consume: { type: 'consume', name: 'Poultice', uses: 1 },
      stat: { type: 'stat', stat: 'STR', value: 1, scope: 'target' },
      battle: { type: 'battle', enemyLevelBonus: 0, afterVictory: [] },
      counter: { type: 'counter', key: 'torches', delta: -1 },
      join: { type: 'join', class: 'Cleric' },
      contract: { type: 'contract', goal: 'noLosses', reward: [], penalty: [] },
      routeEdit: { type: 'routeEdit', op: 'addRoad' },
      forge: { type: 'forge', stat: 'might' },
      wear: { type: 'wear' },
      mend: { type: 'mend' },
      earnedBlessing: { type: 'earnedBlessing', id: 'smiths_covenant' },
      rite: { type: 'rite', delta: -1 },
    };
    for (const type of EVENT_EFFECT_TYPES) {
      if (type === 'flag') continue;
      expect(sample[type], `add a sample (and a phrase) for "${type}"`).toBeTruthy();
      expect(effectPreview(sample[type], ctx).text, type).not.toBe('');
    }
  });
});
