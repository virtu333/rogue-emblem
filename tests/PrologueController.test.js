// PrologueController on a fake scene wrapped around the headless P1 battle: the beats
// fire in order and once, the gates block the wrong input, a tip never holds play, the
// lessons recorded are only those read or practised, a fall restarts the chapter without
// ever reaching onDefeat, victory hands off, and (standalone) nothing touches a slot or
// its meta. In the prologue run (a real RunManager in mode 'prologue') a read tip or a
// practised lesson marks the slot's hints, a won chapter is recorded on the meta, and a
// fall restarts the chapter from the run's entry snapshot, a Vision charge offered first.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../src/ui/HintDisplay.js', () => ({
  showImportantHint: vi.fn(async () => true),
  showMinorHint: vi.fn(),
}));
vi.mock('../src/utils/SceneRouter.js', async () => {
  const actual = await vi.importActual('../src/utils/SceneRouter.js');
  return {
    ...actual,
    transitionToScene: vi.fn(async () => true),
    restartScene: vi.fn(() => true),
  };
});

vi.mock('../src/ui/PrologueTip.js', async () => {
  const actual = await vi.importActual('../src/ui/PrologueTip.js');
  const { fakeTipHandle } = await import('./helpers/prologueTipMock.js');
  return { ...actual, showPrologueTip: vi.fn((_scene, opts) => fakeTipHandle(opts)) };
});

import { showImportantHint } from '../src/ui/HintDisplay.js';
import { showPrologueTip } from '../src/ui/PrologueTip.js';
import { restartScene, transitionToScene } from '../src/utils/SceneRouter.js';
import { loadGameData } from './testData.js';
import { HeadlessBattle } from './harness/HeadlessBattle.js';
import { installSeed, restoreMathRandom } from '../sim/lib/SeededRNG.js';
import {
  buildPrologueBattleConfig,
  buildPrologueUnits,
  buildPrologueRoster,
} from '../src/engine/Prologue.js';
import { RunManager } from '../src/engine/RunManager.js';
import { PrologueController } from '../src/ui/PrologueController.js';
import { prologueBattleParams } from '../src/engine/ScriptedBattle.js';
import { TUTORIAL_COMPLETED_KEY, TUTORIAL_LESSONS_KEY } from '../src/ui/prologueLessons.js';
import { readFileSync } from 'fs';

const data = {
  ...loadGameData(),
  dialogue: JSON.parse(readFileSync(new URL('../data/dialogue.json', import.meta.url), 'utf8')),
};
/** A tip about the Fort, for the tip rules P1's own beats no longer use. */
const FORT_TIP = [
  { id: 'fort', on: 'afterMove', terrain: 'Fort', once: true, do: [{ tip: 'battle_danger_zone' }] },
];
const chapter = data.prologue.chapters.find((c) => c.id === 'p1_banner_at_dawn');
const config = buildPrologueBattleConfig(chapter, data.terrain);
const FORT = { col: 3, row: 2 };

let store;
let slotWrites;

/**
 * A fake BattleScene around the real P1 board (units, grid, threat context).
 * `chapterId` plays another chapter standalone; `run: true` wraps the chapter in a
 * real prologue run (RunManager.startPrologue, the battle flag at its entry).
 */
function makeScene({
  battleParams = prologueBattleParams(chapter, { seed: 1209 }),
  chapterId = chapter.id,
  run = false,
  guidance = 'auto',
} = {}) {
  installSeed(7);
  const played = data.prologue.chapters.find((c) => c.id === chapterId);
  let rm = null;
  let roster;
  if (run) {
    rm = new RunManager(data, null);
    rm.startPrologue(data, data.prologue);
    const node = rm.getAvailableNodes()[0];
    battleParams = rm.getBattleParams(node);
    rm.beginBattleInProgress(node.id, { battleParams, isBoss: false, isElite: false });
    roster = rm.getRoster();
  } else {
    roster =
      played === chapter
        ? buildPrologueUnits(data.prologue, data, chapter.roster)
        : buildPrologueRoster(data.prologue, data, played);
    if (played !== chapter) battleParams = prologueBattleParams(played, { seed: 1209 });
  }
  const [edric] = roster;
  const battle = new HeadlessBattle(data, { act: 'act1', objective: 'rout' }, roster);
  battle.init({
    battleConfig: played === chapter ? config : buildPrologueBattleConfig(played, data.terrain),
  });
  const hints = { markSeen: vi.fn(), hasSeen: () => false, shouldShow: () => false };
  // The Guidance setting (Settings → Guidance); `settings.level` can change mid-chapter.
  const settings = { level: guidance, getGuidance: () => settings.level };
  const meta = {
    _save: vi.fn(),
    hintState: null,
    markDialogueSeen: vi.fn(),
    recordPrologueChapter: vi.fn(),
    recordProloguePractised: vi.fn(),
  };
  const events = { handlers: new Map() };
  events.on = vi.fn((name, fn) => events.handlers.set(name, fn));
  events.off = vi.fn((name) => events.handlers.delete(name));
  events.once = vi.fn();
  const markers = [];
  const scene = {
    gameData: data,
    battleParams,
    runManager: rm,
    nodeId: rm?.battleInProgress?.nodeId || null,
    getVisionChargesRemaining: () => rm?.visionChargesRemaining ?? 0,
    _persistBattleRunState: vi.fn(),
    playerUnits: battle.playerUnits,
    enemyUnits: battle.enemyUnits,
    npcUnits: [],
    grid: Object.assign(battle.grid, {
      gridToPixel: (col, row) => ({ x: col * 32 + 16, y: row * 32 + 16 }),
    }),
    threatContext: () => battle._playerThreatContext(),
    turnManager: { turnNumber: 1, currentPhase: 'player' },
    battleState: 'PLAYER_IDLE',
    isMobileInput: false,
    events,
    sys: { isActive: () => true },
    registry: {
      get: (key) =>
        key === 'hints' ? hints : key === 'meta' ? meta : key === 'settings' ? settings : null,
    },
    add: {
      rectangle: vi.fn(() => {
        const marker = {
          setStrokeStyle() {
            return this;
          },
          setDepth() {
            return this;
          },
          destroy: vi.fn(),
        };
        markers.push(marker);
        return marker;
      }),
    },
    tweens: { add: vi.fn() },
    _reduceMotion: () => true,
    refreshEndTurnControl: vi.fn(),
    showBriefBanner: vi.fn(async () => {}),
    isStoryInputLocked: () => false,
    _getPortraitKey: (unit) => `portrait:${unit.specialCharId || unit.name}`,
    dialogueOverlay: { showSequence: vi.fn(async () => true), visible: false },
    onDefeat: vi.fn(),
    showLordDeathVisionPrompt: vi.fn(() => false),
    clearInspectionVisuals: vi.fn(),
    hideActionMenu: vi.fn(),
    dangerZone: { hide: vi.fn() },
    _battleSession: 1,
  };
  return { scene, battle, edric, hints, meta, markers, events, rm, roster, settings };
}

const unitOf = (scene, id) => scene.enemyUnits.find((u) => u.authoredId === id);
const notes = () => showImportantHint.mock.calls.map((call) => call[1]);
/** The tips shown in the coach's strip (text as authored), and their handles. */
const tips = () => showPrologueTip.mock.calls.map((call) => call[1].text);
const tipHandle = (i = -1) => showPrologueTip.mock.results.at(i)?.value;

beforeEach(() => {
  vi.clearAllMocks();
  store = new Map();
  slotWrites = [];
  vi.stubGlobal('localStorage', {
    getItem: (k) => store.get(k) ?? null,
    setItem: (k, v) => {
      if (!/^emblem_rogue_tutorial_/.test(k)) slotWrites.push(k);
      store.set(k, String(v));
    },
    removeItem: (k) => store.delete(k),
  });
});
afterEach(() => {
  restoreMathRandom();
  vi.unstubAllGlobals();
});

describe('PrologueController: the guided steps', () => {
  it('battle start gates the first select to Edric, rings him, and corrects a wrong tap', async () => {
    const { scene, edric } = makeScene();
    const prologue = new PrologueController(scene).create();
    const schedule = vi.fn();
    prologue.onPhaseStart('player', 1, { schedule });
    expect(prologue.gate).toEqual({ kind: 'select', unit: 'Edric' });
    expect(prologue.isGateActive()).toBe(true);
    expect(prologue.scripted()).toMatchObject({ id: 'p1_select_edric', goal: 'Click Edric' });
    expect(scene.add.rectangle).toHaveBeenCalledTimes(1); // the ring on Edric's tile
    expect(schedule).toHaveBeenCalledWith(1500, 'prologue_coach_reveal', expect.any(Function));
    // A wrong tap is refused with the step's correction (a blocking instruction without a coach).
    expect(prologue.allowsSelect(unitOf(scene, 'a'))).toBe(false);
    prologue.rejectSelect();
    await Promise.resolve();
    expect(notes()).toEqual(['Select Edric first.']);
    expect(prologue.allowsSelect(edric)).toBe(true);
  });

  it('selecting Edric moves the gate to the Fort; only that tile is allowed; arrival frees the turn and says nothing', async () => {
    const { scene, edric } = makeScene();
    const prologue = new PrologueController(scene).create();
    prologue.onPhaseStart('player', 1);
    prologue.onUnitSelected(edric);
    expect(prologue.gate).toEqual({ kind: 'move', ...FORT });
    expect(prologue.scripted()).toMatchObject({
      id: 'p1_move_to_fort',
      anchor: { kind: 'tile', ...FORT },
    });
    expect(prologue.allowsMoveTo(2, 2)).toBe(false);
    expect(prologue.allowsMoveTo(FORT.col, FORT.row)).toBe(true);
    // The Fort's ring replaced Edric's.
    expect(scene.add.rectangle).toHaveBeenCalledTimes(2);

    edric.col = FORT.col;
    edric.row = FORT.row;
    expect(await prologue.onAfterMove(edric)).toBe(false);
    // The goal said what cover does, and the preview shows the tile's numbers.
    expect(showImportantHint).not.toHaveBeenCalled();
    expect(showPrologueTip).not.toHaveBeenCalled();
    expect(scene._mobileTerrainFocus).toEqual(FORT);
    expect(scene.battleState).toBe('PLAYER_IDLE');
    expect(prologue.gate).toBeNull();
    expect(prologue.isGateActive()).toBe(false);
    expect(prologue.scripted()).toBeNull();
    expect([...prologue.lessons.shown]).toEqual(['terrain']);
  });

  it('a tip about a unit steps aside unread when that unit moves on or acts', async () => {
    const { scene, edric } = makeScene();
    const prologue = new PrologueController(scene).create();
    prologue.chapter = { ...chapter, beats: FORT_TIP };
    edric.col = FORT.col;
    edric.row = FORT.row;
    expect(await prologue.onAfterMove(edric)).toBe(false); // the move is never held for it
    const handle = tipHandle();
    expect(handle.opts.unit).toBe(edric); // docked away from the unit it is about
    prologue.beforeUnitActionCompletes(edric);
    expect(handle.closed).toBe(false);
    expect(prologue.taught.size).toBe(0);
    // Once only: a second arrival says nothing.
    await prologue.onAfterMove(edric);
    expect(showPrologueTip).toHaveBeenCalledTimes(1);
  });

  it("a scoped tip holds through the unit's own planning, and steps aside when it ends", async () => {
    const { scene, edric } = makeScene();
    const prologue = new PrologueController(scene).create();
    prologue.chapter = { ...chapter, beats: FORT_TIP };
    edric.col = FORT.col;
    edric.row = FORT.row;
    scene.selectedUnit = edric;
    scene.battleState = 'UNIT_MOVING';
    await prologue.onAfterMove(edric);
    const handle = tipHandle();
    // The action menu on the tile it is about: it holds (each frame checks).
    scene.battleState = 'UNIT_ACTION_MENU';
    prologue.syncTip();
    expect(handle.closed).toBeNull();
    // A forecast opens over the move: the moment is over, unread.
    scene.battleState = 'SHOWING_FORECAST';
    prologue.syncTip();
    expect(handle.closed).toBe(false);
    expect(prologue.taught.size).toBe(0);
  });

  it('a tip already read stays read when it steps aside', async () => {
    const { scene, edric } = makeScene();
    const prologue = new PrologueController(scene).create();
    prologue.chapter = { ...chapter, beats: FORT_TIP };
    edric.col = FORT.col;
    edric.row = FORT.row;
    scene.selectedUnit = edric;
    scene.battleState = 'UNIT_ACTION_MENU';
    await prologue.onAfterMove(edric);
    tipHandle().read(); // on screen long enough
    edric.col = 4; // Back, to another tile
    prologue.syncTip();
    expect(tipHandle().closed).toBe(false);
    expect([...prologue.taught]).toEqual(['battle_danger_zone']);
  });

  it('Hide on the coach releases the guided steps for the chapter, and silences its tips', async () => {
    const { scene, edric } = makeScene();
    const prologue = new PrologueController(scene).create();
    prologue.onPhaseStart('player', 1);
    prologue.coach = { folded: true, reveal: vi.fn(), destroy: vi.fn(), nudge: vi.fn() };
    prologue.onCoachFolded(true);
    expect(prologue.gate).toBeNull();
    expect(prologue.scripted()).toBeNull();
    prologue.onUnitSelected(edric); // the move beat still fires, its gate is ignored
    expect(prologue.allowsMoveTo(2, 2)).toBe(true);
    // ...and its goal with it: nothing is left that no gate could complete or clear.
    expect(prologue.coachGoal).toBeNull();
    const triangle = { display: { triangle: { damage: 1, hit: 10 } }, attacker: {}, defender: {} };
    expect(prologue.prepareForecast(edric, unitOf(scene, 'b'), triangle, edric.weapon)).toBeNull();
    prologue.onForecastClosed({ acknowledge: true });
    expect(prologue.taught.has('battle_triangle')).toBe(false); // Act 1 teaches it
    // Opened again: tips and the next tap's name return, the steps that held the board don't.
    prologue.coach.folded = false;
    prologue.onCoachFolded(false);
    expect(prologue.allows('tip')).toBe(true);
    expect(prologue.isGateActive()).toBe(false);
    expect(prologue.basics()).toBe(true);
    expect(prologue.snapshot().gatesSkipped).toBe(true);
  });

  it("the coach names each next tap on P1's first turn only", () => {
    const { scene } = makeScene();
    const p1 = new PrologueController(scene).create();
    expect(p1.basics()).toBe(true);
    scene.turnManager.turnNumber = 2;
    expect(p1.basics()).toBe(false);
    // A chapter with no guided steps never does.
    const p2 = new PrologueController(makeScene({ chapterId: 'p2_old_hands' }).scene).create();
    expect(p2.basics()).toBe(false);
  });

  it("P3: Sera's goals end when she acts (p3_sera_done)", async () => {
    const { scene } = makeScene({ chapterId: 'p3_seer_on_the_road' });
    const prologue = new PrologueController(scene).create();
    prologue.coachGoal = 'p3_sera_acts';
    const sera = { name: 'Sera', faction: 'player', col: 0, row: 0 };
    await prologue.beforeUnitActionCompletes(sera);
    expect(prologue.scripted()).toBeNull();
    // Every time, not once.
    prologue.coachGoal = 'p3_sera_acts';
    await prologue.beforeUnitActionCompletes(sera);
    expect(prologue.coachGoal).toBeNull();
  });
});

describe('PrologueController: forecasts, actions and phases', () => {
  it('the first forecast says one line and allows only Confirm or Cancel; the triangle waits for b', async () => {
    const { scene, edric } = makeScene();
    const prologue = new PrologueController(scene).create();
    const a = unitOf(scene, 'a');
    const b = unitOf(scene, 'b');
    const triangle = { display: { triangle: { damage: 1, hit: 10 } }, attacker: {}, defender: {} };
    expect(prologue.allowsForecastCycling()).toBe(true);
    // Drawn into the forecast's own notes, before it renders; never a modal.
    expect(prologue.prepareForecast(edric, a, triangle, edric.weapon)).toBe(
      'Weapon uses refill after every battle.',
    );
    expect(await prologue.onForecastOpened(edric, a, triangle, edric.weapon)).toBe(false);
    expect(prologue.gate).toEqual({ kind: 'confirm' });
    expect(prologue.allowsForecastCycling()).toBe(false);
    expect(prologue.isGateActive()).toBe(false); // a confirm gate never blocks free play
    prologue.onForecastClosed({ acknowledge: true });
    expect(prologue.allowsForecastCycling()).toBe(true);
    // Against a again: nothing (the triangle beat names b). Against b: the triangle, once.
    expect(prologue.prepareForecast(edric, a, triangle, edric.weapon)).toBeNull();
    await prologue.onForecastOpened(edric, a, triangle, edric.weapon);
    prologue.onForecastClosed({ acknowledge: true });
    expect(prologue.prepareForecast(edric, b, triangle, edric.weapon)).toBe(
      'Swords beat axes, axes beat lances, lances beat swords.',
    );
    expect(await prologue.onForecastOpened(edric, b, triangle, edric.weapon)).toBe(false);
    // Read when the player confirms or cancels.
    expect(prologue.taught.has('battle_triangle')).toBe(false);
    prologue.onForecastClosed({ acknowledge: true });
    expect(prologue.forecastTipText()).toBeNull();
    await prologue.onForecastOpened(edric, b, triangle, edric.weapon);
    expect(prologue.forecastTipText()).toBeNull(); // once
    expect(prologue.taught).toEqual(new Set(['battle_triangle']));
    expect(showImportantHint).not.toHaveBeenCalled();
    expect(showPrologueTip).not.toHaveBeenCalled();
  });

  it('a forecast tip closed without Confirm or Cancel is not read', async () => {
    const { scene, edric } = makeScene();
    const prologue = new PrologueController(scene).create();
    const b = unitOf(scene, 'b');
    const triangle = { display: { triangle: { damage: 1, hit: 10 } }, attacker: {}, defender: {} };
    await prologue.onForecastOpened(edric, unitOf(scene, 'a'), triangle, edric.weapon);
    prologue.onForecastClosed({ acknowledge: true });
    await prologue.onForecastOpened(edric, b, triangle, edric.weapon);
    expect(prologue.forecastTipText()).toContain('Swords beat axes');
    prologue.onForecastClosed(); // End Turn, a rewind, a shutdown
    expect(prologue.taught.has('battle_triangle')).toBe(false);
  });

  it("P1's first turn ends, and the enemy's begins, without a word", async () => {
    const { scene, edric } = makeScene();
    const prologue = new PrologueController(scene).create();
    // Nothing holds the action's completion.
    expect(prologue.beforeUnitActionCompletes(edric)).toBeNull();
    scene.turnManager.currentPhase = 'enemy';
    prologue.onPhaseStart('enemy', 1);
    edric.currentHP = 4;
    expect(await prologue.onCombatResolved(unitOf(scene, 'a'), edric, { initiator: 'enemy' })).toBe(
      false,
    );
    scene.turnManager.currentPhase = 'player';
    scene.turnManager.turnNumber = 2;
    prologue.onPhaseStart('player', 2);
    prologue.flushDeferred();
    await Promise.resolve();
    expect(await prologue.onLevelUp(edric)).toBe(false);
    expect(showImportantHint).not.toHaveBeenCalled();
    expect(showPrologueTip).not.toHaveBeenCalled();
    expect(scene.showBriefBanner).not.toHaveBeenCalled();
  });

  it('a player-started exchange practises the forecast lesson, and that stands in for its Act 1 note', async () => {
    const { scene, edric } = makeScene();
    const prologue = new PrologueController(scene).create();
    await prologue.onCombatResolved(unitOf(scene, 'a'), edric, { initiator: 'enemy' });
    expect(prologue.lessons.practised.size).toBe(0);
    await prologue.onCombatResolved(edric, unitOf(scene, 'a'), { initiator: 'player' });
    expect([...prologue.lessons.practised]).toEqual(['forecast']);
    expect([...prologue.taught]).toEqual(['battle_forecast']);
  });

  it('a tip raised at a phase start waits for a playable turn, and for an unread tip on screen', async () => {
    const { scene, edric } = makeScene();
    const prologue = new PrologueController(scene).create();
    prologue.chapter = {
      ...chapter,
      beats: [
        { id: 'a', on: 'combatResolved', once: true, do: [{ tip: 'p2_veteran_kills' }] },
        { id: 'b', on: 'turnStart', turn: 2, once: true, do: [{ tip: 'battle_danger_zone' }] },
      ],
    };
    await prologue.onCombatResolved(edric, unitOf(scene, 'a'), { initiator: 'player' });
    const first = tipHandle();
    scene.battleState = 'TURN_START_RESOLVING';
    prologue.onPhaseStart('player', 2);
    const flush = async () => {
      prologue.flushDeferred();
      await Promise.resolve();
    };
    await flush();
    scene.battleState = 'PLAYER_IDLE';
    await flush();
    expect(first.closed).toBeNull(); // never replaced
    expect(showPrologueTip).toHaveBeenCalledTimes(1);
    first.read();
    await flush();
    expect(tips().at(-1)).toMatch(/^Danger \[D\] shows/);
    expect(prologue.taught.has('guide_veteran_kills')).toBe(true);
    expect(prologue.pending).toEqual([]); // a tip is never pending
  });
});

describe('PrologueController: the Guidance setting', () => {
  const triangle = { display: { triangle: { damage: 1, hit: 10 } }, attacker: {}, defender: {} };

  it('Full (and Auto on a slot with no finished run) shows the tips and holds the guided steps', () => {
    for (const guidance of ['auto', 'full']) {
      const { scene, edric } = makeScene({ guidance });
      const prologue = new PrologueController(scene).create();
      prologue.onPhaseStart('player', 1);
      expect(prologue.isGateActive()).toBe(true);
      expect(prologue.prepareForecast(edric, unitOf(scene, 'a'), triangle, edric.weapon)).toBe(
        'Weapon uses refill after every battle.',
      );
    }
  });

  it('Light drops the tips (unread, so Act 1 still teaches them) and keeps the guided steps', async () => {
    const { scene, edric } = makeScene({ guidance: 'light' });
    const prologue = new PrologueController(scene).create();
    prologue.onPhaseStart('player', 1);
    expect(prologue.isGateActive()).toBe(true);
    expect(prologue.scripted()).toMatchObject({ goal: 'Click Edric' });
    prologue.onUnitSelected(edric);
    expect(prologue.gate).toEqual({ kind: 'move', ...FORT });
    edric.col = FORT.col;
    edric.row = FORT.row;
    expect(await prologue.onAfterMove(edric)).toBe(false);
    // The first forecast's Confirm-only step still holds, without its line.
    expect(prologue.prepareForecast(edric, unitOf(scene, 'a'), triangle, edric.weapon)).toBeNull();
    await prologue.onForecastOpened(edric, unitOf(scene, 'a'), triangle, edric.weapon);
    expect(prologue.allowsForecastCycling()).toBe(false);
    prologue.onForecastClosed({ acknowledge: true });
    // The triangle's forecast tip: none, and never marked read.
    expect(prologue.prepareForecast(edric, unitOf(scene, 'b'), triangle, edric.weapon)).toBeNull();
    await prologue.onForecastOpened(edric, unitOf(scene, 'b'), triangle, edric.weapon);
    prologue.onForecastClosed({ acknowledge: true });
    expect(prologue.taught.size).toBe(0);
    expect(showPrologueTip).not.toHaveBeenCalled();
  });

  it('Off drops the tips and the guided steps: P1 plays freely from its first turn', async () => {
    const { scene, edric } = makeScene({ guidance: 'off' });
    const prologue = new PrologueController(scene).create();
    prologue.onPhaseStart('player', 1);
    // No ring for a step that is not there (nothing would ever clear it).
    expect(scene.add.rectangle).not.toHaveBeenCalled();
    expect(prologue.gate).toBeNull();
    expect(prologue.isGateActive()).toBe(false);
    expect(prologue.scripted()).toBeNull();
    expect(prologue.allowsSelect(unitOf(scene, 'a'))).toBe(true);
    prologue.onUnitSelected(edric);
    expect(prologue.allowsMoveTo(2, 2)).toBe(true);
    expect(scene.add.rectangle).not.toHaveBeenCalled(); // the Fort's frame: none either
    edric.col = FORT.col;
    edric.row = FORT.row;
    expect(await prologue.onAfterMove(edric)).toBe(false);
    expect(await prologue.onForecastOpened(edric, unitOf(scene, 'a'), triangle, edric.weapon)).toBe(
      false,
    );
    expect(prologue.allowsForecastCycling()).toBe(true);
    prologue.onForecastClosed({ acknowledge: true });
    expect(prologue.basics()).toBe(false);
    expect(prologue.beforeUnitActionCompletes(edric)).toBeNull();
    scene.turnManager.currentPhase = 'enemy';
    prologue.onPhaseStart('enemy', 1);
    await Promise.resolve();
    expect(showImportantHint).not.toHaveBeenCalled();
    expect(showPrologueTip).not.toHaveBeenCalled();
    expect(scene.showBriefBanner).not.toHaveBeenCalled();
    expect(prologue.pending).toEqual([]);
    expect(prologue.taught.size).toBe(0);
  });

  it('a change in Settings mid-chapter applies at once: Off releases the live guided step', () => {
    const { scene, settings } = makeScene({ guidance: 'full' });
    const prologue = new PrologueController(scene).create();
    prologue.onPhaseStart('player', 1);
    expect(prologue.isGateActive()).toBe(true);
    settings.level = 'off';
    expect(prologue.isGateActive()).toBe(false);
    expect(prologue.scripted()).toBeNull();
    expect(prologue.allowsSelect(unitOf(scene, 'a'))).toBe(true);
  });

  it('Off mid-step releases the step for good: its ring goes, and Full again never brings it back', () => {
    const { scene, edric, settings, markers } = makeScene({ guidance: 'full' });
    const prologue = new PrologueController(scene).create();
    prologue.onPhaseStart('player', 1);
    prologue.onUnitSelected(edric);
    expect(prologue.gate).toEqual({ kind: 'move', ...FORT });
    const fortRing = markers.at(-1);
    expect(fortRing.destroy).not.toHaveBeenCalled();
    settings.level = 'off';
    expect(prologue.isGateActive()).toBe(false);
    expect(fortRing.destroy).toHaveBeenCalled();
    expect(markers.every((m) => m.destroy.mock.calls.length > 0)).toBe(true);
    // The release rides the checkpoint, so a resume keeps it too.
    expect(prologue.snapshot()).toMatchObject({ gatesSkipped: true, gate: null, coachGoal: null });
    // Edric walks elsewhere; Guidance back on: the played-past step stays gone.
    edric.col = 1;
    edric.row = 2;
    settings.level = 'full';
    expect(prologue.isGateActive()).toBe(false);
    expect(prologue.allowsMoveTo(2, 2)).toBe(true);
    expect(prologue.scripted()).toBeNull();
  });

  it('a checkpoint saved mid-step and resumed under Off draws no ring and keeps no gate', () => {
    const first = makeScene({ guidance: 'full' });
    const saved = new PrologueController(first.scene).create();
    saved.onPhaseStart('player', 1);
    const state = structuredClone(saved.snapshot());
    expect(state.gate).toEqual({ kind: 'select', unit: 'Edric' });
    const { scene } = makeScene({ guidance: 'off' });
    const resumed = new PrologueController(scene).create();
    resumed.onResume(state, { turn: 1, phase: 'player' });
    expect(scene.add.rectangle).not.toHaveBeenCalled();
    expect(resumed.gate).toBeNull();
    expect(resumed.isGateActive()).toBe(false);
  });

  it('a tip waiting for its turn is dropped when Guidance goes Off meanwhile', async () => {
    const { scene, settings } = makeScene({ guidance: 'full' });
    const prologue = new PrologueController(scene).create();
    prologue.chapter = {
      ...chapter,
      beats: [{ id: 'x', on: 'turnStart', turn: 2, do: [{ tip: 'battle_danger_zone' }] }],
    };
    scene.battleState = 'TURN_START_RESOLVING';
    prologue.onPhaseStart('player', 2);
    settings.level = 'off';
    scene.battleState = 'PLAYER_IDLE';
    prologue.flushDeferred();
    await Promise.resolve();
    expect(showPrologueTip).not.toHaveBeenCalled();
    expect(prologue.taught.size).toBe(0);
  });
});

describe('PrologueController: records, exits and cleanup', () => {
  it('records completion and only the lessons practised or read, and never writes a slot or its meta', async () => {
    const { scene, edric, hints, meta } = makeScene();
    const prologue = new PrologueController(scene).create();
    const triangle = { display: { triangle: { damage: 1, hit: 10 } }, attacker: {}, defender: {} };
    edric.col = FORT.col;
    edric.row = FORT.row;
    await prologue.onAfterMove(edric);
    await prologue.onForecastOpened(edric, unitOf(scene, 'b'), triangle, edric.weapon);
    prologue.onForecastClosed(); // unread
    await prologue.onCombatResolved(edric, unitOf(scene, 'b'));
    await prologue.onVictory();
    expect(scene.dialogueOverlay.showSequence).toHaveBeenCalledWith(
      [
        {
          speaker: 'Edric',
          line: 'Gaspar? You swore you were done with saddles.',
          portrait: 'portrait:Edric',
        },
        {
          speaker: 'Gaspar',
          line: 'The saddle was not consulted.',
          portrait: 'portrait:old_knight',
        },
      ],
      { category: 'prologue', key: 'p1_gaspar_arrives' },
    );
    expect(notes().at(-1)).toContain('Banner at Dawn is yours.');
    expect(store.get(TUTORIAL_COMPLETED_KEY)).toBe('1');
    // The attack was made; the forecast's own line was never read.
    expect(JSON.parse(store.get(TUTORIAL_LESSONS_KEY)).sort()).toEqual([
      'battle_first_turn',
      'battle_forecast',
    ]);
    expect(slotWrites).toEqual([]);
    expect(hints.markSeen).not.toHaveBeenCalled();
    expect(meta._save).not.toHaveBeenCalled();
    expect(transitionToScene).toHaveBeenCalledWith(
      scene,
      'Title',
      { gameData: data },
      expect.objectContaining({ reason: expect.any(String) }),
    );
  });

  it('standalone: the victory handoff offers only the way back to the title', async () => {
    const { scene } = makeScene();
    const prologue = new PrologueController(scene).create();
    showImportantHint.mockImplementationOnce(async (_s, _m, { actions }) => {
      expect(actions.map((a) => a.label)).toEqual(['Back to title']);
      return 'title';
    });
    await prologue.onVictory();
    expect(store.get(TUTORIAL_COMPLETED_KEY)).toBe('1');
    expect(transitionToScene).toHaveBeenCalledWith(
      scene,
      'Title',
      { gameData: data },
      expect.anything(),
    );
  });

  it("the commander's fall never reaches onDefeat: the unnamed line plays, then the chapter restarts fresh", async () => {
    const { scene, edric } = makeScene();
    const prologue = new PrologueController(scene).create();
    edric.currentHP = 0;
    edric.col = 6;
    scene.playerUnits.splice(0, 1);
    expect(prologue.onDefeatIntercept()).toBe(true);
    expect(scene.battleState).toBe('BATTLE_END');
    expect(prologue.onDefeatIntercept()).toBe(true); // idempotent while the line plays
    await Promise.resolve();
    await Promise.resolve();
    expect(scene.dialogueOverlay.showSequence).toHaveBeenCalledWith(
      [
        { speaker: '???', line: 'Not this thread.', portrait: null },
        { speaker: '???', line: 'Stand again where the morning found you.', portrait: null },
      ],
      { category: 'prologue', key: 'not_this_thread' },
    );
    expect(scene.dialogueOverlay.showSequence).toHaveBeenCalledTimes(1);
    expect(scene.onDefeat).not.toHaveBeenCalled();
    expect(scene.showLordDeathVisionPrompt).not.toHaveBeenCalled();
    expect(restartScene).toHaveBeenCalledTimes(1);
    const [target, payload, options] = restartScene.mock.calls[0];
    expect(target).toBe(scene);
    expect(options).toEqual({ reason: 'retry' });
    expect(payload.battleParams).toEqual(scene.battleParams);
    expect(payload.roster).toHaveLength(1);
    const fresh = payload.roster[0];
    expect(fresh).not.toBe(edric);
    expect(fresh.name).toBe('Edric');
    expect(fresh.currentHP).toBe(fresh.stats.HP);
    expect(fresh.col).not.toBe(6);
    expect(store.size).toBe(0);
    expect(transitionToScene).not.toHaveBeenCalled();
  });

  it('pause options: standalone leaves for the title; the run skips the rest of the prologue', () => {
    const standalone = new PrologueController(makeScene().scene).create().pauseOptions();
    expect(standalone.title).toBe('Banner at Dawn');
    expect(typeof standalone.onLeave).toBe('function');
    expect(standalone.onSkipRest).toBeUndefined();
    const run = new PrologueController(makeScene({ run: true }).scene).create().pauseOptions();
    expect(run.title).toBe('Banner at Dawn');
    expect(typeof run.onSkipRest).toBe('function');
    expect(run.onLeave).toBeUndefined();
  });

  it('standalone P2: Gaspar is protected too; his fall restarts the chapter with the authored pair', async () => {
    const { scene, roster } = makeScene({ chapterId: 'p2_old_hands' });
    const prologue = new PrologueController(scene).create();
    const gaspar = roster.find((u) => u.specialCharId);
    expect(gaspar?.name).toBe('Gaspar');
    expect(prologue.isProtected(gaspar)).toBe(true);
    gaspar.currentHP = 0;
    scene.playerUnits.splice(scene.playerUnits.indexOf(gaspar), 1);
    prologue.onUnitDefeated(gaspar);
    expect(scene.battleState).toBe('BATTLE_END');
    // The prompt names Gaspar; the commander's identity is never overwritten.
    expect(scene._prologueFallen).toEqual({ name: 'Gaspar', className: 'Paladin', epithet: null });
    expect(scene._fallenCommander ?? null).toBeNull();
    expect(scene._battleCommanderName ?? null).toBeNull();
    await Promise.resolve();
    await Promise.resolve();
    expect(scene.onDefeat).not.toHaveBeenCalled();
    expect(restartScene).toHaveBeenCalledTimes(1);
    const [, payload] = restartScene.mock.calls[0];
    expect(payload.roster.map((u) => u.name)).toEqual(['Edric', 'Gaspar']);
    expect(payload.roster[1].level).toBe(gaspar.level);
    expect(payload.roster[0].level).toBe(2); // rosterLevels: Edric arrives at P1's reward
    expect(payload.roster[1].currentHP).toBe(payload.roster[1].stats.HP);
    expect(slotWrites).toEqual([]);
  });
});

describe('PrologueController in the prologue run', () => {
  it("a read tip and a practised lesson mark the slot's hints in the run, never in a replay", async () => {
    const triangle = { display: { triangle: { damage: 1, hit: 10 } }, attacker: {}, defender: {} };
    for (const run of [false, true]) {
      const { scene, edric, hints } = makeScene({ run });
      const prologue = new PrologueController(scene).create();
      const [a, b] = [unitOf(scene, 'a'), unitOf(scene, 'b')];
      await prologue.onForecastOpened(edric, a, triangle, edric.weapon);
      prologue.onForecastClosed({ acknowledge: true });
      expect(hints.markSeen).not.toHaveBeenCalled(); // shown is not practised
      await prologue.onCombatResolved(edric, a);
      await prologue.onForecastOpened(edric, b, triangle, edric.weapon);
      prologue.onForecastClosed({ acknowledge: true });
      expect([...prologue.taught]).toEqual(['battle_forecast', 'battle_triangle']);
      expect(hints.markSeen.mock.calls.flat()).toEqual(
        run ? ['battle_forecast', 'battle_triangle'] : [],
      );
    }
  });

  it("victory records the chapter and its practised lessons on the slot's meta and goes on with the run", async () => {
    const { scene, edric, meta } = makeScene({ run: true });
    const prologue = new PrologueController(scene).create();
    await prologue.onForecastOpened(edric, unitOf(scene, 'a'), {}, edric.weapon);
    await prologue.onCombatResolved(edric, unitOf(scene, 'a'));
    await prologue.onVictory();
    expect(meta.recordPrologueChapter).toHaveBeenCalledWith('p1_banner_at_dawn');
    expect(meta.recordProloguePractised).toHaveBeenCalledWith(['forecast']);
    expect(store.get(TUTORIAL_COMPLETED_KEY)).toBe('1');
    expect(JSON.parse(store.get(TUTORIAL_LESSONS_KEY)).sort()).toEqual([
      'battle_first_turn',
      'battle_forecast',
    ]);
    // No handoff, no title: the run's own victory flow (loot, the route map) follows.
    expect(notes().some((n) => n.includes('is yours.'))).toBe(false);
    expect(transitionToScene).not.toHaveBeenCalled();
  });

  it("the commander's fall with no Vision charge restarts the chapter from the run's entry, even past a fatal checkpoint", async () => {
    const { scene, edric, rm } = makeScene({ run: true });
    const prologue = new PrologueController(scene).create();
    const entryGold = rm.gold;
    rm.gold = entryGold + 500; // battle gold the restart must give back
    rm.setBattleCheckpoint({ recoveryKind: 'fatal_pending' });
    expect(rm.revertBattleInProgressToEntry()).toBe(false); // the standard guard holds
    scene._fatalDecision = { kind: 'x' };
    scene._fatalCapturePending = true;
    scene._defeatDecision = { durable: true };
    scene._pendingCommittedAction = { stale: true };
    // A level-up card and an EXP gauge recorded before the fall.
    scene._pendingLevelUpPopups = [{ unitName: 'Edric', levelUp: {} }];
    scene._pendingXpGauges = [{ unitName: 'Edric', gained: 5, segments: [{ from: 0, to: 5 }] }];
    edric.currentHP = 0;
    scene.playerUnits.splice(0, 1);
    expect(prologue.onDefeatIntercept({ fallen: edric })).toBe(true);
    expect(scene.showLordDeathVisionPrompt).not.toHaveBeenCalled();
    await Promise.resolve();
    await Promise.resolve();
    expect(scene.dialogueOverlay.showSequence).toHaveBeenCalledTimes(1);
    expect(scene.onDefeat).not.toHaveBeenCalled();
    expect(rm.battleInProgress).toBeNull();
    expect(rm.gold).toBe(entryGold);
    expect(rm.mode).toBe('prologue');
    expect(scene._fatalDecision).toBeNull();
    expect(scene._fatalCapturePending).toBe(false);
    expect(scene._defeatDecision).toBeNull();
    expect(scene._pendingCommittedAction).toBeNull();
    // Neither plays over the restarted chapter.
    expect(scene._pendingLevelUpPopups).toEqual([]);
    expect(scene._pendingXpGauges).toEqual([]);
    expect(scene._persistBattleRunState).toHaveBeenCalledTimes(1);
    expect(restartScene).toHaveBeenCalledTimes(1);
    const [target, payload, options] = restartScene.mock.calls[0];
    expect(target).toBe(scene);
    expect(options).toEqual({ reason: 'retry' });
    expect(payload.runManager).toBe(rm);
    expect(payload.nodeId).toBe('prologue_0');
    expect(payload.battleParams).toEqual(rm.getBattleParams(rm.nodeMap.nodes[0]));
    expect(payload.roster.map((u) => u.name)).toEqual(['Edric']);
    expect(payload.roster[0].currentHP).toBe(payload.roster[0].stats.HP);
    expect(transitionToScene).not.toHaveBeenCalled();
  });

  it('an unspent Vision charge is offered first; Accept Fate (onDefeat) then restarts', async () => {
    const { scene, edric, rm } = makeScene({ run: true });
    rm.visionChargesRemaining = 1;
    scene.showLordDeathVisionPrompt = vi.fn(() => true);
    const prologue = new PrologueController(scene).create();
    edric.currentHP = 0;
    scene.playerUnits.splice(0, 1);
    expect(prologue.onDefeatIntercept({ fallen: edric })).toBe(true);
    expect(scene.showLordDeathVisionPrompt).toHaveBeenCalledTimes(1);
    expect(scene.battleState).not.toBe('BATTLE_END');
    await Promise.resolve();
    expect(scene.dialogueOverlay.showSequence).not.toHaveBeenCalled();
    expect(restartScene).not.toHaveBeenCalled();
    // Accept Fate: PostCombatController.onDefeat hands the decline back here.
    expect(prologue.onDefeatIntercept({ accepted: true })).toBe(true);
    expect(scene.showLordDeathVisionPrompt).toHaveBeenCalledTimes(1);
    await Promise.resolve();
    await Promise.resolve();
    expect(scene.dialogueOverlay.showSequence).toHaveBeenCalledTimes(1);
    expect(restartScene).toHaveBeenCalledTimes(1);
    expect(rm.battleInProgress).toBeNull();
  });

  it('destroy clears the rings and unhooks the scene', async () => {
    const { scene, edric, markers, events } = makeScene();
    const prologue = new PrologueController(scene).create();
    prologue.onPhaseStart('player', 1);
    expect(markers.length).toBeGreaterThan(0);
    expect(events.handlers.has('update')).toBe(true);
    prologue.destroy();
    for (const marker of markers) expect(marker.destroy).toHaveBeenCalled();
    expect(events.handlers.has('update')).toBe(false);
    expect(prologue.isGateActive()).toBe(false);
    expect(await prologue.onAfterMove(edric)).toBe(false);
  });

  it("the coach's covered strip of the board: top when docked high, bottom when low, none when hidden or clear", () => {
    const { scene } = makeScene();
    const prologue = new PrologueController(scene).create();
    // An upright phone: a 390x565 CSS canvas drawn at 780x1130 game px, the battle
    // camera over all of it; the coach 8..98 CSS px from the top.
    scene.scale = { width: 780, height: 1130 };
    scene.game = { canvas: { getBoundingClientRect: () => ({ top: 0, left: 0, width: 390, height: 565 }) } }; // prettier-ignore
    scene.cameras = { main: { x: 0, y: 0, width: 780, height: 1130 } };
    let box = { top: 8, bottom: 98, left: 8, right: 382, height: 90 };
    const classes = new Set();
    prologue.coach = {
      root: {
        isConnected: true,
        hidden: false,
        getBoundingClientRect: () => box,
        classList: { contains: (c) => classes.has(c) },
      },
    };
    expect(prologue.coveredInsets()).toEqual({ top: 196 }); // 98 CSS px * 2
    classes.add('is-bottom');
    box = { top: 467, bottom: 557, left: 8, right: 382, height: 90 };
    expect(prologue.coveredInsets()).toEqual({ bottom: 196 }); // (565 - 467) * 2
    // Beside the camera's view (the rail's band), or hidden: nothing covered.
    box = { top: 600, bottom: 690, left: 8, right: 382, height: 90 };
    expect(prologue.coveredInsets()).toBeNull();
    prologue.coach.root.hidden = true;
    expect(prologue.coveredInsets()).toBeNull();
    prologue.coach = null;
    expect(prologue.coveredInsets()).toBeNull();
  });
});
