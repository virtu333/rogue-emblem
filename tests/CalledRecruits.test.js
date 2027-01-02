// A remembered recruit in a run (docs/specs/remembered-names.md): met at a recruit stop of the
// act they were called to, or else in the draft after its boss; the same person, at the run's own
// level; and nobody else under a remembered name.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  calledSwapAt,
  rememberedRunEnd,
  swapCalledAt,
  waitingCalled,
} from '../src/engine/CalledRecruits.js';
import { unitBaseClassName } from '../src/engine/ClassLineage.js';
import { unitDisplayName } from '../src/engine/DeedTitles.js';
import { MetaProgressionManager } from '../src/engine/MetaProgressionManager.js';
import { normalizeNgPlusState } from '../src/engine/NgPlusState.js';
import { devNgPlusRide } from '../src/utils/devNgPlusFixtures.js';
import { prepareBossRecruit } from '../src/engine/PendingBossRecruit.js';
import { RunManager, loadRun, saveRun } from '../src/engine/RunManager.js';
import { installSeed, restoreMathRandom } from '../sim/lib/SeededRNG.js';
import { createFakeStorage } from './helpers/fakeStorage.js';
import { loadGameData } from './testData.js';

const data = loadGameData();
beforeEach(() => vi.stubGlobal('localStorage', createFakeStorage()));
afterEach(() => vi.unstubAllGlobals());

const person = (name, className, extra = {}) => ({
  name,
  className,
  promotedClass: null,
  traits: ['stalwart'],
  title: { id: 'untouched', text: 'the Untouched', form: 'the' },
  portraitVariant: null,
  from: 'act1',
  times: 1,
  ...extra,
});
const ILSE = person('Ilse', 'Myrmidon');

function runWith(runSeed, calledNames = null) {
  const run = new RunManager(data);
  run.startRun({ runSeed, applyBlessingsAtStart: false, calledNames });
  return run;
}
const called = (acts, book = []) => ({
  acts,
  book: [...Object.values(acts).map((r) => r.name), ...book],
});
const stopsOf = (run) => run.nodeMap.nodes.filter((n) => n.type === 'recruit');
/** What a stop's card shows: who, what and at which level. */
const cardOf = (run, node) => {
  const { unit, isLord } = run.getRecruitNodeUnit(node);
  const { name, className, level, tier, stats, growths, traits, skills } = unit;
  return { name, className, level, tier, stats, growths, traits, skills, isLord };
};
/** A run of `calls` with two stops or more on its first map. */
function runWithStops(calls, min = 2) {
  for (let seed = 1; seed < 60; seed++) {
    const run = runWith(seed, calls);
    if (stopsOf(run).length >= min) return run;
  }
  throw new Error('no such map');
}

describe('at a recruit stop of their act', () => {
  it('is offered at every stop, and comes as the same person at the level of that stop', () => {
    const run = runWithStops(called({ act1: ILSE }));
    for (const node of stopsOf(run)) {
      const before = cardOf(run, node);
      expect(calledSwapAt(run, node.id)).toEqual({
        here: false,
        preview: { v: 1, className: 'Myrmidon', name: 'Ilse' },
      });
      expect(swapCalledAt(run, node.id)).toEqual({ ok: true });
      const { unit } = run.getRecruitNodeUnit(node);
      expect(unitDisplayName(unit, { epithet: true })).toBe('Ilse the Untouched');
      expect(unit).toMatchObject({ className: 'Myrmidon', traits: ['stalwart'], isLord: false });
      if (!before.isLord) expect(unit.level).toBe(before.level);
      // Taken back, the stop holds exactly whom it held.
      swapCalledAt(run, node.id);
      expect(cardOf(run, node)).toEqual(before);
      expect(node).not.toHaveProperty('recruitAside');
    }
  });

  it('waits at one stop at a time, and no other card changes', () => {
    const run = runWithStops(called({ act1: ILSE }));
    const [first, second, ...rest] = stopsOf(run);
    const cards = new Map(stopsOf(run).map((n) => [n.id, cardOf(run, n)]));
    swapCalledAt(run, first.id);
    expect(cardOf(run, second)).toEqual(cards.get(second.id));
    swapCalledAt(run, second.id);
    expect(cardOf(run, first)).toEqual(cards.get(first.id));
    for (const node of rest) expect(cardOf(run, node)).toEqual(cards.get(node.id));
  });

  it('not once they have been met, whether they stand or fell', () => {
    const run = runWithStops(called({ act1: ILSE }));
    const [node] = stopsOf(run);
    const army = { ...run.roster[0], name: 'Ilse', isLord: false };
    run.roster.push(army);
    expect(calledSwapAt(run, node.id)).toBeNull();
    run.roster.pop();
    expect(calledSwapAt(run, node.id)).not.toBeNull();
    run.fallenUnits.push(army);
    expect(calledSwapAt(run, node.id)).toBeNull();
    expect(swapCalledAt(run, node.id).ok).toBe(false);
  });

  it('not in another act, nor where the encounter is already set', () => {
    const run = runWithStops(called({ act2: ILSE }));
    for (const node of stopsOf(run)) expect(calledSwapAt(run, node.id)).toBeNull();
    const here = runWithStops(called({ act1: ILSE }));
    const [node] = stopsOf(here);
    node.encounterLocked = true;
    expect(calledSwapAt(here, node.id)).toBeNull();
  });

  it('the swap and the call are in the saved run', () => {
    const run = runWithStops(called({ act1: ILSE }, ['Bram']));
    const [node] = stopsOf(run);
    const original = { ...node.recruitPreview };
    swapCalledAt(run, node.id);
    const card = cardOf(run, node);
    saveRun(run, null, 1);
    const back = loadRun(data, 1);
    const same = back.nodeMap.nodes.find((n) => n.id === node.id);
    expect(cardOf(back, same)).toEqual(card);
    expect(unitDisplayName(back.getRecruitNodeUnit(same).unit, { epithet: true })).toBe(
      'Ilse the Untouched',
    );
    expect(back.calledNames.book).toEqual(['Ilse', 'Bram']);
    swapCalledAt(back, node.id);
    expect(same.recruitPreview).toMatchObject(original);
  });
});

describe('in the draft after the act’s boss', () => {
  // The draft is dealt from the battle's dice: on one stream, two runs can be compared.
  const draft = (run, stream = 1) => {
    installSeed(stream);
    try {
      return [...prepareBossRecruit(run, data).map((c) => c.displayName), Math.random()];
    } finally {
      restoreMathRandom();
    }
  };

  it('takes one place when no stop brought them; the others, and the dice, are as they were', () => {
    for (let seed = 1; seed <= 12; seed++) {
      const plain = draft(runWith(seed), seed);
      const withIlse = draft(runWith(seed, called({ act1: ILSE })), seed);
      expect(withIlse).toHaveLength(plain.length);
      expect(withIlse.at(-1)).toBe(plain.at(-1));
      expect(withIlse.filter((name) => name === 'Ilse')).toHaveLength(1);
      expect(withIlse.filter((name) => plain.includes(name))).toHaveLength(plain.length - 1);
    }
  });

  it('comes at the level of the draft, with their title', () => {
    const run = runWith(3, called({ act1: ILSE }));
    const drawn = prepareBossRecruit(run, data);
    const ilse = drawn.find((c) => c.displayName === 'Ilse').unit;
    const other = drawn.find((c) => c.displayName !== 'Ilse' && !c.isLord).unit;
    expect(ilse.level).toBe(other.level);
    expect(unitDisplayName(ilse, { epithet: true })).toBe('Ilse the Untouched');
  });

  it('is not in it once they have joined', () => {
    const run = runWith(3, called({ act1: ILSE }));
    run.roster.push({ ...run.roster[0], name: 'Ilse', isLord: false });
    expect(waitingCalled(run)).toBeNull();
    expect(draft(run)).not.toContain('Ilse');
  });

  it('in Act III they come in the class they were remembered in', () => {
    // A Fighter who was a Berserker, which is not the class a Fighter promotes into first.
    const bram = person('Bram', 'Fighter', { promotedClass: 'Berserker' });
    const classes = new Set();
    for (let seed = 1; seed <= 12; seed++) {
      const run = runWith(seed, called({ act3: bram }));
      run.actIndex = run.actSequence.indexOf('act3');
      for (const unit of run.roster) unit.level = 18;
      const { unit } = prepareBossRecruit(run, data).find((c) => c.displayName === 'Bram');
      expect(unit.traits).toEqual(['stalwart']);
      classes.add(unit.className);
    }
    // A recruit late in the road may still be unpromoted, as any other.
    expect(classes).toContain('Berserker');
    classes.delete('Fighter');
    expect([...classes]).toEqual(['Berserker']);
  });
});

describe('every class that can be remembered', () => {
  const baseOf = (name) => data.classes.find((c) => c.name === name)?.promotesFrom || name;
  const ACTS = ['act1', 'act2', 'act3'];
  const lines = [...new Set(ACTS.flatMap((a) => data.recruits[a].classPool).map(baseOf))];

  it.each(lines)('%s comes to every act of theirs, at its stops and after its boss', (line) => {
    const from = ACTS.findIndex((a) => data.recruits[a].classPool.map(baseOf).includes(line));
    for (const act of ACTS.slice(from)) {
      const run = runWith(4, called({ [act]: person('Ilse', line) }));
      while (run.currentAct !== act) run.advanceAct();
      const inDraft = prepareBossRecruit(run, data).find((c) => c.displayName === 'Ilse');
      expect(unitBaseClassName(inDraft.unit, data.classes), `${act} draft`).toBe(line);
      for (const node of stopsOf(run)) {
        expect(swapCalledAt(run, node.id).ok).toBe(true);
        const { unit } = run.getRecruitNodeUnit(node);
        expect(unit.name).toBe('Ilse');
        expect(unitBaseClassName(unit, data.classes), `${act} stop`).toBe(line);
      }
    }
  });
});

describe('a remembered name belongs to one person', () => {
  it('no other recruit takes it, called or not', () => {
    const plain = new Set();
    for (let seed = 1; seed <= 25; seed++)
      for (const n of stopsOf(runWith(seed))) plain.add(n.recruitPreview.name);
    const book = [...plain].slice(0, 5);
    for (let seed = 1; seed <= 25; seed++) {
      const run = runWith(seed, { acts: {}, book });
      const met = [
        ...stopsOf(run).map((n) => n.recruitPreview.name),
        ...prepareBossRecruit(run, data).map((c) => c.displayName),
      ];
      expect(met.filter((name) => book.includes(name))).toEqual([]);
    }
  });

  it('a save with nobody remembered plays the same run as before', () => {
    const run = runWith(9);
    expect(run.calledNames).toBeNull();
    expect(run.toJSON()).not.toHaveProperty('calledNames');
  });
});

describe('with New Game+', () => {
  it('someone riding from the Barracks in this run is not called a second time', () => {
    const run = new RunManager(data);
    const meta = new MetaProgressionManager(data.metaUpgrades, 'test-meta');
    for (const m of ['beatDusk', 'beatHard', 'beatLunatic']) meta.recordMilestone(m);
    meta.addValor(60_000);
    meta.addSupply(60_000);
    meta.ngPlus = normalizeNgPlusState({ ...meta.ngPlus, pendingRide: devNgPlusRide(data) });
    expect(meta.unlockNgPlus().ok).toBe(true);
    const ride = meta.getNgPlus().pendingRide.candidates.find((c) => c.kind === 'recruit');
    expect(meta.chooseNgPlusRide([{ ref: ride.ref, skillId: null, itemUid: null }]).ok).toBe(true);
    expect(meta.setNgPlusBring([meta.getNgPlus().barracks[0].id]).ok).toBe(true);
    const calledNames = called({ act1: person(ride.name, 'Fighter') });
    const ngPlus = meta.ngPlusRunStart('lunatic');
    run.startRun({ runSeed: 4, applyBlessingsAtStart: false, difficultyId: 'lunatic', ngPlus, calledNames }); // prettier-ignore
    expect(run.roster.filter((u) => u.name === ride.name)).toHaveLength(1);
    expect(waitingCalled(run)).toBeNull();
    // Left at home, they are met on the road instead.
    const alone = new RunManager(data);
    alone.startRun({ runSeed: 4, applyBlessingsAtStart: false, difficultyId: 'lunatic', calledNames }); // prettier-ignore
    expect(waitingCalled(alone).name).toBe(ride.name);
  });
});

describe('who a run can be remembered for', () => {
  const recruit = (run, name, className, battles, extra = {}) => ({
    ...structuredClone(run.roster[0]),
    name,
    className,
    isLord: false,
    traits: ['nimble'],
    tier: 'base',
    deeds: { stats: { battles } },
    unitUid: `uid-${name}`,
    ...extra,
  });

  it('recruits who fought three battles, living or fallen, the longest-serving first', () => {
    const run = runWith(2, called({ act1: ILSE }));
    const promoted = 'Sniper';
    run.roster.push(
      recruit(run, 'Two', 'Mage', 2),
      recruit(run, 'Three', 'Mage', 3),
      recruit(run, 'Petra', promoted, 9, { tier: 'promoted' }),
      recruit(run, 'Ilse', 'Myrmidon', 12),
    );
    run.fallenUnits.push(recruit(run, 'Tobias', 'Fighter', 4));
    const end = rememberedRunEnd(run);
    expect(end.candidates.map((c) => [c.name, c.className, c.fallen])).toEqual([
      ['Petra', 'Archer', false],
      ['Tobias', 'Fighter', true],
      ['Three', 'Mage', false],
    ]);
    expect(end.candidates[0].promotedClass).toBe(promoted);
    expect(end.marched.map((m) => m.name)).toEqual(['Ilse']);
  });

  it('the prologue leaves nobody', () => {
    const run = new RunManager(data);
    run.startPrologue(data);
    run.roster.push(recruit(run, 'Petra', 'Archer', 9));
    expect(rememberedRunEnd(run)).toBeNull();
  });
});
