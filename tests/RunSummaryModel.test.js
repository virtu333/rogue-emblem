import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { gradeRun } from '../src/engine/RunGrade.js';
import { displayedPerson } from '../src/engine/PortraitVariants.js';
import { buildTerminalSummary, createRunLedger } from '../src/engine/RunLedger.js';
import {
  RUN_END_PLATES,
  rungLabelOf,
  runEndContextOf,
  runPartyModel,
  runSummaryModel,
  runTiles,
} from '../src/ui/runSummaryModel.js';
import {
  PURSE_COUNT_DELAY_MS,
  PURSE_COUNT_MS,
  RUN_SUMMARY_CROWD,
  mountRunSummaryPlate,
  renderRunSummary,
} from '../src/ui/runSummaryView.js';
import { runCreditsSection } from '../src/ui/runCreditsView.js';
import { installFakeDom } from './helpers/fakeDom.js';

// A run of plain data, as the run manager holds it at the end: no engine runs here, so every
// expected value below is read off this fixture by hand.
const START = 1_000_000;
const NOW = START + 125 * 60 * 1000; // 2 h 05 min of play, all of it active
const unit = (name, className, level) => ({ name, className, level, faction: 'player' });

function run(over = {}) {
  const ledger = {
    ...createRunLedger(START, 500),
    // Every action stamps lastAt; the run was played without a long break.
    lastAt: NOW,
    activeMs: 125 * 60 * 1000,
    parBattles: 8,
    underPar: 5,
    ...(over.ledger || {}),
  };
  return {
    roster: [unit('Edric', 'Lord', 14), unit('Sera', 'Light Sage', 12), unit('Kip', 'Thief', 9)],
    fallenUnits: [unit('Garrow', 'Soldier', 6)],
    laidToRest: [],
    completedBattles: 11,
    totalTurns: 70,
    actIndex: 2,
    actSequence: ['act1', 'act2', 'act3', 'finalBoss'],
    currentAct: 'act3',
    difficultyId: 'normal',
    runSeed: 4242,
    getStartingLordNames: () => ['Edric', 'Sera'],
    isEclipseActive: () => false,
    ...over,
    runLedger: ledger,
  };
}

const gameData = { difficulty: { modes: { normal: { label: 'First Light' } } } };

describe('the run end context', () => {
  it('names the commander, the act and the battles won', () => {
    const ctx = runEndContextOf(run(), 'victory');
    expect(ctx).toMatchObject({
      result: 'victory',
      commander: 'Edric',
      actId: 'act3',
      turn: null,
      defeatContext: null,
      battlesWon: 11,
      eclipse: '',
    });
  });

  it('gives a defeat the turn it was cut on, from the last battle report', () => {
    const rm = run({
      defeatContext: { defeatedBy: 'Warchief', wasBoss: true },
      lastBattleReport: { entries: [{ turnNumber: 3 }, { turnNumber: 6 }], currentTurn: 9 },
    });
    expect(runEndContextOf(rm, 'defeat').turn).toBe(6);
    // The report's own turn stands in when its entries carry none.
    rm.lastBattleReport = { entries: [], currentTurn: 9 };
    expect(runEndContextOf(rm, 'defeat').turn).toBe(9);
  });

  it('an abandoned run (no defeat record) has no turn, and a lordless run no commander', () => {
    const rm = run({
      lastBattleReport: { entries: [{ turnNumber: 4 }] },
      getStartingLordNames: () => {
        throw new Error('no lords');
      },
    });
    const ctx = runEndContextOf(rm, 'defeat');
    expect(ctx.turn).toBeNull();
    expect(ctx.commander).toBeNull();
  });
});

describe('the rung', () => {
  it("reads today's label first, then the run's stored one, then the id", () => {
    expect(rungLabelOf(run(), gameData)).toBe('First Light');
    expect(rungLabelOf(run({ difficultyModifiers: { label: 'Normal' } }), null)).toBe('Normal');
    expect(rungLabelOf(run({ difficultyId: 'hard' }), gameData)).toBe('hard');
    expect(rungLabelOf(null, gameData)).toBe('');
  });
});

describe('the party', () => {
  it('a win shows the army that walked it and everyone who fell, laid to rest too', () => {
    const rm = run({ laidToRest: [unit('Corwin', 'Mercenary', 8)] });
    const party = runPartyModel(rm, 'victory');
    expect(party.label).toBe('Who walked it to the end');
    expect(party.members.map((m) => m.name)).toEqual(['Edric', 'Sera', 'Kip']);
    expect(party.members.every((m) => m.fallen === false)).toBe(true);
    // The whole unit rides along for its face.
    expect(party.members[1].unit).toBe(rm.roster[1]);
    expect(party.fallenLabel).toBe('Fallen on the march');
    expect(party.fallen.map((m) => [m.name, m.className, m.level, m.fallen])).toEqual([
      ['Garrow', 'Soldier', 6, true],
      ['Corwin', 'Mercenary', 8, true],
    ]);
  });

  it('a loss shows the terminal board, not the roster: who stood and who fell in the last fight', () => {
    const rm = run({
      ledger: {
        terminal: {
          turns: 6,
          survivors: [{ name: 'Sera', className: 'Light Sage', level: 12, kills: 2 }],
          fallen: [
            { name: 'Edric', className: 'Lord', level: 14, kills: 9 },
            { name: 'Kip', className: 'Thief', level: 9, kills: 0 },
          ],
        },
      },
    });
    const party = runPartyModel(rm, 'defeat');
    expect(party.label).toBe('Who stood at the end');
    expect(party.members.map((m) => m.name)).toEqual(['Sera']);
    expect(party.fallen.map((m) => m.name)).toEqual(['Garrow', 'Edric', 'Kip']);
    // A terminal entry is looked up in the run for its face.
    expect(party.members[0].unit).toBe(rm.roster[1]);
    expect(party.fallen[1].unit).toBe(rm.roster[0]);
  });

  it('a terminal entry the run no longer holds still gets a plain player unit for its face', () => {
    const rm = run({
      roster: [],
      fallenUnits: [],
      ledger: {
        terminal: {
          turns: 2,
          survivors: [{ name: 'Ilse', className: 'Cleric', level: 4, kills: 0 }],
          fallen: [],
        },
      },
    });
    const [ilse] = runPartyModel(rm, 'defeat').members;
    expect(ilse.unit).toEqual({ name: 'Ilse', className: 'Cleric', faction: 'player' });
  });

  it('a recruit who joined in the battle that lost the run keeps the face they joined with', () => {
    const ilse = {
      name: 'Ilse',
      className: 'Myrmidon',
      level: 2,
      faction: 'player',
      portraitVariant: 'myrmidon_a',
    };
    const terminal = buildTerminalSummary({ turnCount: 3, roster: [], survivors: [ilse] });
    const rm = run({ roster: [], fallenUnits: [], ledger: { terminal } });
    const [shown] = runPartyModel(rm, 'defeat').members;
    expect(displayedPerson(shown.unit)).toBe('myrmidon_a');
  });
});

describe('the run in tiles', () => {
  const labels = (tiles) => tiles.map((t) => [t.key, t.label, t.value]);
  const credits = { details: [{ key: 'turns', value: '70' }] };

  it('a run with par and the Eclipse: battles, turns, par, fallen, phase, then the time', () => {
    const rm = run({
      isEclipseActive: () => true,
      eclipse: { shadow: 0 },
      getEclipseConfig: () => ({ phases: [{ name: 'Pale', from: 0 }] }),
    });
    const tiles = runTiles(rm, { result: 'victory', credits, now: NOW });
    expect(labels(tiles)).toEqual([
      ['battles', 'Battles won', '11'],
      ['turns', 'Turns', '70'],
      ['par', 'Under par', '5 / 8'],
      ['fallen', 'Fallen', '1'],
      ['eclipse', 'Eclipse', 'Pale'],
      ['time', 'Time played', '2h 05m'],
    ]);
  });

  it('a row left short takes the time played; a whole grid does not', () => {
    // No Eclipse: four tiles, so the time follows them.
    const tiles = runTiles(run(), { result: 'victory', credits, now: NOW });
    expect(tiles.map((t) => t.key)).toEqual(['battles', 'turns', 'par', 'fallen', 'time']);
    expect(tiles.at(-1)).toEqual({ key: 'time', label: 'Time played', value: '2h 05m' });
    // Neither par nor the Eclipse: three make a row of their own.
    const three = runTiles(run({ ledger: { parBattles: 0 } }), { credits, now: NOW });
    expect(three.map((t) => t.key)).toEqual(['battles', 'turns', 'fallen']);
  });

  it('no par battles, no par tile; no turns in the credits, no turns tile', () => {
    const rm = run({ ledger: { parBattles: 0, underPar: 0 } });
    const tiles = runTiles(rm, { result: 'victory', credits: { details: [] }, now: NOW });
    expect(tiles.map((t) => t.key)).toEqual(['battles', 'fallen', 'time']);
  });

  it("a loss counts the last fight's fallen", () => {
    const rm = run({
      ledger: {
        terminal: {
          turns: 3,
          survivors: [],
          fallen: [{ name: 'Edric', className: 'Lord', level: 3, kills: 0 }],
        },
      },
    });
    const by = Object.fromEntries(
      runTiles(rm, { result: 'defeat', credits, now: NOW }).map((t) => [t.key, t.value]),
    );
    expect(by.fallen).toBe('2');
  });
});

describe('the whole summary', () => {
  const rewards = { currencyMultiplier: 0.8, valor: 640, supply: 212.7 };
  const meta = { getTotalValor: () => 1900, getTotalSupply: () => 880 };

  it('a win: the thread holds over its rung and place, dawn behind it', () => {
    const model = runSummaryModel(run(), { result: 'victory', rewards, meta, gameData, now: NOW });
    expect(model.tone).toBe('holds');
    expect(model.plate).toBe(RUN_END_PLATES.holds);
    expect(RUN_END_PLATES).toEqual({ holds: 'threadHolds', cut: 'threadCut' });
    expect(model.hero).toEqual({
      word: 'THE THREAD HOLDS',
      sub: 'Edric walked it to the end',
      kicker: ['First Light', 'Imperial Heartland'],
    });
    expect(model.rung).toBe('First Light');
  });

  it('a loss: the thread is cut, and the plate is the Hollow Sun', () => {
    const rm = run({ defeatContext: { defeatedBy: null, wasBoss: false } });
    const model = runSummaryModel(rm, { result: 'defeat', rewards, gameData, now: NOW });
    expect(model.tone).toBe('cut');
    expect(model.plate).toBe('threadCut');
    expect(model.hero.word).toBe('THE THREAD IS CUT');
    expect(model.hero.sub).toBe('Edric fell');
    expect(model.grade).toBeNull();
  });

  it('the purse: the rate and rung in its head, whole coins, the totals once paid', () => {
    const { purse } = runSummaryModel(run(), {
      result: 'victory',
      rewards,
      meta,
      gameData,
      now: NOW,
    });
    expect(purse.heading).toEqual(['Carried home', '×0.80 First Light']);
    expect(purse.coins).toEqual([
      { key: 'valor', label: 'Valor', amount: 640, value: '+640', tier: 'gold' },
      { key: 'supply', label: 'Supply', amount: 212, value: '+212', tier: 'silver' },
    ]);
    expect(purse.total).toBe('Total: 1,900 Valor · 880 Supply');
  });

  it('no totals while the payout is still to be saved, or with no meta; nothing reads negative', () => {
    const unpaid = runSummaryModel(run(), {
      result: 'victory',
      rewards: { ...rewards, appliedToMeta: false },
      meta,
      gameData,
      now: NOW,
    });
    expect(unpaid.purse.total).toBe('');
    // No rate and no rung known: the head is the words alone.
    const bare = runSummaryModel(run({ difficultyId: undefined }), {
      result: 'victory',
      rewards: { valor: -5 },
      now: NOW,
    });
    expect(bare.purse.total).toBe('');
    expect(bare.purse.heading).toEqual(['Carried home']);
    expect(bare.purse.coins.map((c) => c.value)).toEqual(['+0', '+0']);
  });

  it('the ledger folds under the seed: the credits, the rung, the rate, the Eclipse, the seed last', () => {
    const rm = run({
      isEclipseActive: () => true,
      eclipse: { shadow: 0 },
      getEclipseConfig: () => ({ phases: [{ name: 'Pale', from: 0 }] }),
    });
    const { ledger } = runSummaryModel(rm, { result: 'victory', rewards, gameData, now: NOW });
    expect(ledger.summary).toBe('Seed 4242 · Full ledger');
    const keys = ledger.rows.map((r) => r.key);
    expect(keys.slice(-4)).toEqual(['difficulty', 'multiplier', 'eclipse', 'seed']);
    expect(keys.filter((k) => k === 'seed')).toHaveLength(1);
    expect(ledger.rows.find((r) => r.key === 'multiplier').value).toBe('×0.80');
    expect(ledger.rows.at(-1)).toMatchObject({ label: 'Seed', value: '4242' });
    // The credits' own rows lead, as the old screen listed them.
    expect(keys.slice(0, 3)).toEqual(['time', 'turns', 'par']);
  });
});

describe('the summary on the page', () => {
  beforeEach(() => installFakeDom(vi));
  afterEach(() => vi.unstubAllGlobals());

  const menu = () => ({ body: document.createElement('div') });
  // No game data: faces fall back to initials, so no portrait atlas is needed.
  const scene = { gameData: null };
  const press = vi.fn();
  const actions = [
    ['Home Base', press, true],
    ['Title', press],
  ];

  it('builds the word, the people, the tiles, the purse and the way out; returns the primary', () => {
    const m = menu();
    const model = runSummaryModel(run(), {
      result: 'victory',
      rewards: { valor: 10, supply: 4 },
      gameData,
      now: NOW,
    });
    const primary = renderRunSummary(m, scene, model, {
      badge: 'Badge earned: No Meta Victory',
      actions,
    });
    expect(m.body.querySelector('.rs-word').textContent).toBe('THE THREAD HOLDS');
    expect(m.body.querySelector('.rs-road').getAttribute('aria-label')).toBe(
      'The road: walked to its end.',
    );
    expect(m.body.querySelector('.rs-badge').textContent).toBe('Badge earned: No Meta Victory');
    const names = m.body
      .querySelector('.rs-party')
      .querySelectorAll('.rs-name')
      .map((n) => n.textContent);
    expect(names).toEqual(['Edric', 'Sera', 'Kip', 'Garrow']);
    expect(m.body.querySelectorAll('.rs-member.is-fallen')).toHaveLength(1);
    expect(m.body.querySelectorAll('.rs-tile').map((t) => t.dataset.tile)).toEqual(
      model.tiles.map((t) => t.key),
    );
    expect(
      m.body
        .querySelectorAll('.rs-coin')
        .map((c) => c.querySelector('b'))
        .map((b) => b.textContent),
    ).toEqual(['+10', '+4']);
    expect(primary.textContent).toBe('Home Base');
    expect(m.body.querySelector('.rs-actions').querySelectorAll('button')).toHaveLength(2);
    // The ledger is one dt and one dd per row, folded under its summary.
    const ledger = m.body.querySelector('details.rs-ledger');
    expect(ledger.querySelector('summary').textContent).toBe(model.ledger.summary);
    expect(ledger.querySelectorAll('dt')).toHaveLength(model.ledger.rows.length);
    expect(ledger.querySelectorAll('dd')).toHaveLength(model.ledger.rows.length);
  });

  it('the purse counts up from nothing once it has risen, unless the summary is still', () => {
    const frames = [];
    vi.stubGlobal('requestAnimationFrame', (fn) => frames.push(fn));
    vi.stubGlobal('cancelAnimationFrame', () => {});
    const model = runSummaryModel(run(), {
      result: 'victory',
      rewards: { valor: 640, supply: 212 },
      gameData,
      now: NOW,
    });
    const coins = (m) => m.body.querySelectorAll('.rs-coin').map((c) => c.querySelector('b'));
    const moving = menu();
    // On the page, as the scene shows it: a count stops at once for a detached element.
    document.body.append(moving.body);
    renderRunSummary(moving, scene, model, { actions, still: false });
    // The final words are there from the start; the count runs over them.
    expect(coins(moving).map((b) => b.textContent)).toEqual(['+640', '+212']);
    expect(frames).toHaveLength(2);
    frames.splice(0).forEach((step) => step(0));
    expect(coins(moving).map((b) => b.dataset.shown)).toEqual(['+0', '+0']);
    frames.splice(0).forEach((step) => step(PURSE_COUNT_DELAY_MS + PURSE_COUNT_MS / 2));
    const half = coins(moving).map((b) => Number(b.dataset.shown.slice(1)));
    expect(half[0]).toBeGreaterThan(0);
    expect(half[0]).toBeLessThan(640);
    frames.splice(0).forEach((step) => step(PURSE_COUNT_DELAY_MS + PURSE_COUNT_MS));
    expect(coins(moving).map((b) => b.dataset.shown)).toEqual([undefined, undefined]);
    expect(frames).toHaveLength(0);

    const still = menu();
    renderRunSummary(still, scene, model, { actions, still: true });
    expect(coins(still).map((b) => b.textContent)).toEqual(['+640', '+212']);
    expect(frames).toHaveLength(0);
  });

  it(`more than ${RUN_SUMMARY_CROWD} faces take the small slot`, () => {
    const army = Array.from({ length: RUN_SUMMARY_CROWD }, (_, i) => unit(`U${i}`, 'Fighter', 3));
    const few = menu();
    renderRunSummary(
      few,
      scene,
      runSummaryModel(run({ roster: army.slice(0, -1) }), { result: 'victory', now: NOW }),
      { actions },
    );
    expect(few.body.querySelector('.rs-party').classList.contains('is-crowded')).toBe(false);
    expect(few.body.querySelectorAll('.rs-face')).toHaveLength(RUN_SUMMARY_CROWD);
    const many = menu();
    renderRunSummary(
      many,
      scene,
      runSummaryModel(run({ roster: army }), { result: 'victory', now: NOW }),
      { actions },
    );
    expect(many.body.querySelector('.rs-party').classList.contains('is-crowded')).toBe(true);
    expect(many.body.querySelectorAll('.rs-face-small')).toHaveLength(RUN_SUMMARY_CROWD + 1);
  });

  it('the grade card leads with its own title; the letter still names the rung', () => {
    const grade = gradeRun({ result: 'victory', ledger: run().runLedger, gold: 0 });
    const section = runCreditsSection({ grade, details: [] }, 'First Light', {
      title: 'Run grade',
    });
    const head = section.querySelector('.re-credits-grade') || section.children[0];
    expect(head.textContent).toContain(`Run grade · ${grade.score} / 100`);
    expect(head.textContent).not.toContain('on First Light');
    const letter = section
      .querySelectorAll('*')
      .find((n) => n.getAttribute?.('aria-label')?.startsWith('Grade '));
    expect(letter.getAttribute('aria-label')).toBe(
      `Grade ${grade.letter}, ${grade.score} of 100, on First Light`,
    );
    // Without a title the rung stays beside the score, as on the old screen.
    const plain = runCreditsSection({ grade, details: [] }, 'First Light');
    expect(plain.textContent).toContain(`${grade.score} / 100 · on First Light`);
  });

  it('a loss with nobody to show puts the numbers in one centred column', () => {
    const m = menu();
    const rm = run({
      roster: [],
      fallenUnits: [],
      ledger: { terminal: { turns: 1, survivors: [], fallen: [] } },
    });
    renderRunSummary(m, scene, runSummaryModel(rm, { result: 'defeat', now: NOW }), { actions });
    expect(m.body.querySelector('.rs-party')).toBeNull();
    expect(m.body.querySelector('.rs-cols').classList.contains('is-single')).toBe(true);
  });

  it('a plate this build does not paint mounts nothing (the summary keeps its own glow)', () => {
    const root = document.createElement('section');
    expect(mountRunSummaryPlate(root, 'no-such-plate', true)).toBeNull();
    expect(mountRunSummaryPlate(root, '', true)).toBeNull();
    expect(root.querySelector('.rs-vista')).toBeNull();
  });
});
