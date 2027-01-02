// The boss's reward draft (BossRecruitOverlay over PartyMenus.showArrivalMenu): the offer it
// shows, the one answer it hands back, and what it takes down with it.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { generateBossRecruitCandidatesMock } = vi.hoisted(() => ({
  generateBossRecruitCandidatesMock: vi.fn(),
}));

vi.mock('phaser', () => ({ default: { Scene: class {} } }));
vi.mock('../src/engine/BossRecruitSystem.js', async () => {
  const actual = await vi.importActual('../src/engine/BossRecruitSystem.js');
  return {
    ...actual,
    generateBossRecruitCandidates: generateBossRecruitCandidatesMock,
  };
});

import { buttonNamed, installMenuDom, press, makeEmitter } from './helpers/menuDom.js';
import { BossRecruitOverlay } from '../src/ui/BossRecruitOverlay.js';
import { _resetInputFocus } from '../src/utils/inputFocus.js';

function makeScene() {
  return {
    events: makeEmitter(),
    // Reduced motion: the seal's short beat is skipped, so Recruit answers at once.
    registry: { get: (key) => (key === 'settings' ? { getReduceMotion: () => true } : null) },
  };
}

function makeRunManager(overrides = {}) {
  return {
    currentAct: 'act1',
    roster: [],
    fallenUnits: [],
    getEffectiveMetaEffects: () => ({}),
    ...overrides,
  };
}

function makeCandidate(name, className, isLord = false) {
  return {
    unit: {
      name,
      className,
      level: 5,
      currentHP: 20,
      stats: { HP: 20, STR: 8, MAG: 3, SKL: 6, SPD: 7, DEF: 5, RES: 3, LCK: 4, MOV: 5 },
      proficiencies: [{ type: 'Sword', rank: 'Prof' }],
      skills: [],
      consumables: [],
      inventory: [],
      faction: 'player',
      isLord,
    },
    isLord,
    className,
    displayName: name,
  };
}

function makeGameData() {
  return {
    classes: [{ name: 'Myrmidon', tier: 'base', description: 'A swift blade.' }],
    weapons: [],
    recruits: {},
    skills: [],
    lords: [],
  };
}

describe('BossRecruitOverlay', () => {
  let scene;
  let runManager;
  let gameData;
  let overlay;

  beforeEach(() => {
    installMenuDom(vi);
    _resetInputFocus();
    scene = makeScene();
    runManager = makeRunManager();
    gameData = makeGameData();
    overlay = new BossRecruitOverlay(scene, runManager, gameData);
    generateBossRecruitCandidatesMock.mockReset();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    _resetInputFocus();
  });

  /** Offer these candidates; returns the menu as the player sees it. */
  function offer(...candidates) {
    generateBossRecruitCandidatesMock.mockReturnValue(candidates);
    return shown();
  }
  function shown() {
    const cb = vi.fn();
    overlay.show(cb);
    const { root } = overlay.domMenu;
    const cards = () => root.querySelectorAll('.ch-card');
    return { cb, root, cards, card: (name) => cards().find((c) => c.dataset.choiceCard === name) };
  }

  it('shows a card per candidate and Take nobody, and waits for the player', () => {
    const { cb, root, cards } = offer(
      makeCandidate('Arin', 'Myrmidon'),
      makeCandidate('Bran', 'Fighter'),
      makeCandidate('Cora', 'Archer'),
    );
    expect(cards().map((c) => c.dataset.choiceCard)).toEqual(['Arin', 'Bran', 'Cora']);
    expect(buttonNamed(root, 'Take nobody')).toBeTruthy();
    expect(cb).not.toHaveBeenCalled();
  });

  it('Recruit hands back the chosen candidate; choosing alone does not', () => {
    const picked = makeCandidate('Bran', 'Fighter');
    const { cb, root, card } = offer(makeCandidate('Arin', 'Myrmidon'), picked);
    card('Bran').click();
    expect(cb).not.toHaveBeenCalled();
    press(root, 'Recruit');
    expect(cb).toHaveBeenCalledTimes(1);
    expect(cb).toHaveBeenCalledWith(picked.unit);
  });

  it('Take nobody hands back null', () => {
    const { cb, root } = offer(makeCandidate('Arin', 'Myrmidon'), makeCandidate('Bran', 'Fighter'));
    press(root, 'Take nobody');
    expect(cb).toHaveBeenCalledTimes(1);
    expect(cb).toHaveBeenCalledWith(null);
  });

  it('a second Recruit press after the answer does nothing', () => {
    const { cb, root } = offer(makeCandidate('Arin', 'Myrmidon'));
    const recruit = buttonNamed(root, 'Recruit');
    recruit.click();
    recruit.click();
    expect(cb).toHaveBeenCalledTimes(1);
  });

  it('Skip after a recruit does nothing', () => {
    const arin = makeCandidate('Arin', 'Myrmidon');
    const { cb, root } = offer(arin, makeCandidate('Bran', 'Fighter'));
    const skip = buttonNamed(root, 'Take nobody');
    press(root, 'Recruit');
    skip.click();
    expect(cb).toHaveBeenCalledTimes(1);
    expect(cb).toHaveBeenCalledWith(arin.unit);
  });

  it('_cleanup() takes the menu off the page', () => {
    const { root } = offer(makeCandidate('Arin', 'Myrmidon'));
    expect(root.isConnected).toBe(true);
    overlay._cleanup();
    expect(root.isConnected).toBe(false);
  });

  it('the answer cleans up first', () => {
    generateBossRecruitCandidatesMock.mockReturnValue([makeCandidate('Arin', 'Myrmidon')]);
    const onPage = [];
    overlay.show(() => onPage.push(root.isConnected));
    const { root } = overlay.domMenu;
    press(root, 'Recruit');
    expect(onPage).toEqual([false]);
  });

  it('shows the offer already saved on the run and does not roll another', () => {
    const saved = [makeCandidate('Dara', 'Myrmidon'), makeCandidate('Eno', 'Fighter')];
    runManager.pendingBossRecruit = { version: 1, actId: 'act1', candidates: saved };
    generateBossRecruitCandidatesMock.mockReturnValue([makeCandidate('Other', 'Archer')]);
    scene._persistBattleRunState = vi.fn();

    const { cb, root, card } = shown();
    card('Eno').click();
    press(root, 'Recruit');

    expect(generateBossRecruitCandidatesMock).not.toHaveBeenCalled();
    expect(cb).toHaveBeenCalledWith(saved[1].unit);
    expect(scene._persistBattleRunState).not.toHaveBeenCalled(); // nothing new to save
  });

  it('a draft rolled here is kept on the run and saved before it is drawn', () => {
    const rolled = [makeCandidate('Arin', 'Myrmidon')];
    generateBossRecruitCandidatesMock.mockReturnValue(rolled);
    let heldWhenSaved = null;
    let drawnWhenSaved = null;
    scene._persistBattleRunState = vi.fn(() => {
      heldWhenSaved = runManager.pendingBossRecruit?.candidates;
      drawnWhenSaved = document.querySelectorAll('.ch-card').length;
    });

    const { cards } = shown();

    expect(scene._persistBattleRunState).toHaveBeenCalledTimes(1);
    expect(heldWhenSaved).toBe(rolled);
    expect(drawnWhenSaved).toBe(0);
    expect(cards()).toHaveLength(1);
  });

  it.each([
    ['null', null],
    ['an empty list', []],
  ])('with no candidates (%s) it answers null at once and draws nothing', (_label, none) => {
    generateBossRecruitCandidatesMock.mockReturnValue(none);
    const cb = vi.fn();
    overlay.show(cb);
    expect(cb).toHaveBeenCalledTimes(1);
    expect(cb).toHaveBeenCalledWith(null);
    expect(overlay.domMenu).toBeFalsy();
    expect(document.querySelectorAll('.re-screen')).toHaveLength(0);
  });

  it('passes correct args to generateBossRecruitCandidates', () => {
    const meta = { goldBonus: 50 };
    const fallen = [{ name: 'FallenHero' }];
    const roster = [{ name: 'Edric', className: 'Lord' }];
    runManager.currentAct = 'act2';
    runManager.roster = roster;
    runManager.fallenUnits = fallen;
    runManager.getEffectiveMetaEffects = () => meta;
    // Names promised by pending recruit nodes (and every other taken name) are
    // reserved: a boss recruit never takes them.
    runManager.getTakenUnitNames = () => new Set(['Edric', 'FallenHero', 'Linnet']);
    // The run's seed keys the candidates' Mark roll (UnitManager.createRecruitUnit).
    runManager.runSeed = 4242;

    generateBossRecruitCandidatesMock.mockReturnValue(null);

    const cb = vi.fn();
    overlay.show(cb);

    expect(generateBossRecruitCandidatesMock).toHaveBeenCalledWith(
      'act2',
      roster,
      gameData,
      meta,
      fallen,
      ['Edric', 'FallenHero', 'Linnet'],
      4242,
      { recruitLevelBonus: 0, lordOdds: null },
    );
  });

  it("passes Nomad's Pact's levels to the draft, and none for a penalty", () => {
    generateBossRecruitCandidatesMock.mockReturnValue(null);
    for (const [held, asked] of [
      [2, 2],
      [-1, 0],
    ]) {
      generateBossRecruitCandidatesMock.mockClear();
      runManager.currentAct = 'act2';
      runManager.pendingBossRecruit = null;
      runManager.getRecruitLevelBonus = () => held;
      overlay.show(vi.fn());
      expect(generateBossRecruitCandidatesMock.mock.calls[0][7]).toEqual({
        recruitLevelBonus: asked,
        lordOdds: null,
      });
    }
  });

  it('the recruit the player called is marked Remembered, and nobody else', () => {
    const saved = [makeCandidate('Dara', 'Myrmidon'), makeCandidate('Eno', 'Fighter')];
    runManager.pendingBossRecruit = { version: 1, actId: 'act1', candidates: saved };
    runManager.calledNames = { v: 1, acts: { act1: { name: 'Eno' } }, book: ['Eno', 'Dara'] };
    const { card } = shown();
    expect(card('Eno').querySelector('.ch-kicker').textContent).toBe('Remembered');
    expect(card('Dara').textContent).not.toContain('Remembered');
  });

  it('a lord among the candidates is marked as one', () => {
    const { card } = offer(
      makeCandidate('Kira', 'Ranger', true),
      makeCandidate('Arin', 'Myrmidon'),
    );
    expect(card('Kira').querySelector('.ch-kicker').textContent).toContain('Lord');
    expect(card('Arin').textContent).not.toContain('Lord');
  });
});
