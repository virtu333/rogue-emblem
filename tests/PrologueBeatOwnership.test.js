// A blocking tutorial sequence owns its interval of the simulation (review, 2026-10-04;
// docs/specs/prologue-chapter.md §9 "Who owns the screen"). Varro's fall speaks a
// manual-advance line; the contract is pinned on that one and on a longer sequence of two
// line sets (`longFall`). The controller's hook returns a task that settles once every set
// is read, BattleScene.removeUnit awaits it before the death's side effects and before
// combat or the enemy phase go on, and the player turn-start pipeline waits for the
// chapter's presentation instead of mistaking a busy board for a superseded turn (the
// soft-lock: the pipeline returned, and nothing ever handed the turn over).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'fs';

vi.mock('phaser', () => ({ default: { Scene: class {} } }));
vi.mock('../src/ui/HintDisplay.js', () => ({
  showImportantHint: vi.fn(async () => true),
  showMinorHint: vi.fn(),
  showContextualHint: vi.fn(),
}));
vi.mock('../src/utils/errorReporter.js', () => ({ reportAsyncError: vi.fn() }));
vi.mock('../src/ui/PrologueTip.js', async () => {
  const actual = await vi.importActual('../src/ui/PrologueTip.js');
  const { fakeTipHandle } = await import('./helpers/prologueTipMock.js');
  return { ...actual, showPrologueTip: vi.fn((_scene, opts) => fakeTipHandle(opts)) };
});

import { BattleScene } from '../src/scenes/BattleScene.js';
import { PrologueController } from '../src/ui/PrologueController.js';
import { showPrologueTip } from '../src/ui/PrologueTip.js';
import { showImportantHint } from '../src/ui/HintDisplay.js';
import { prologueBattleParams } from '../src/engine/ScriptedBattle.js';
import { loadGameData } from './testData.js';

const data = {
  ...loadGameData(),
  dialogue: JSON.parse(readFileSync(new URL('../data/dialogue.json', import.meta.url), 'utf8')),
};
const p4 = data.prologue.chapters.find((c) => c.id === 'p4_quarry_gate');

/** A promise the test settles. */
function deferred() {
  let resolve;
  const promise = new Promise((r) => (resolve = r));
  return { promise, resolve };
}

/** Settled or not, without waiting. */
async function settled(promise) {
  const token = Symbol('pending');
  const result = await Promise.race([promise, Promise.resolve(token)]);
  return result !== token;
}

/** The fixture: Varro's fall as two line sets, one after the other. */
function longFall(prologue) {
  prologue.chapter = {
    ...prologue.chapter,
    beats: prologue.chapter.beats.map((beat) =>
      beat.id === 'p4_varro_falls'
        ? { ...beat, do: [...beat.do, { dialogue: 'p3_victory' }] }
        : beat,
    ),
  };
  return prologue;
}

const SEIZE = { goal: 'Seize the gate' };

const tick = async (n = 6) => {
  for (let i = 0; i < n; i++) await Promise.resolve();
};

/** A BattleScene around P4 (standalone) with the pieces the hooks and the pipeline read. */
function makeScene() {
  const scene = new BattleScene();
  const lines = [];
  Object.assign(scene, {
    scene: { isActive: () => true },
    sys: { isActive: () => true },
    gameData: data,
    battleParams: prologueBattleParams(p4, { seed: 77 }),
    runManager: null,
    battleConfig: { objective: 'seize', thronePos: { col: 9, row: 0 } },
    battleState: 'PLAYER_IDLE',
    playerUnits: [
      { name: 'Edric', isCommander: true, isLord: true, faction: 'player', currentHP: 20, stats: { HP: 20, MOV: 5 }, col: 0, row: 6, moveType: 'Infantry', _movementSpent: 0 }, // prettier-ignore
    ],
    enemyUnits: [],
    npcUnits: [],
    escapedUnits: [],
    _zombieTombstones: [],
    turnPar: 10,
    turnCounterText: null,
    _latePressureWarningShown: false,
    grid: { fogEnabled: false, updateFogOfWar: vi.fn(), clearTemporaryTerrainsBySource: vi.fn() },
    showPhaseBanner: vi.fn(),
    dangerZone: { hide: vi.fn() },
    _clearCombatRollSession: vi.fn(),
    undimUnit: vi.fn(),
    dimUnit: vi.fn(),
    captureVisionSnapshot: vi.fn(),
    updateVisionHud: vi.fn(),
    refreshEndTurnControl: vi.fn(),
    updateObjectiveText: vi.fn(),
    _showBossDefeatedBanner: vi.fn(),
    removeUnitGraphic: vi.fn(),
    getTurnPressureState: vi.fn(() => ({ active: false })),
    getTurnPressureSummary: vi.fn(() => ''),
    _expireTimedWeaponArtBuffs: vi.fn(),
    processTurnStartEffects: vi.fn(async () => {}),
    processBallistaFire: vi.fn(async () => {}),
    registry: { get: vi.fn(() => null) },
    events: { on: vi.fn(), off: vi.fn(), once: vi.fn() },
    isStoryInputLocked: () => Boolean(scene.dialogueOverlay?.visible),
    _getPortraitKey: () => null,
    _combatFx: { deathFade: vi.fn(async () => {}) },
    dialogueOverlay: {
      visible: false,
      showSequence: vi.fn((entries, options) => {
        const line = deferred();
        scene.dialogueOverlay.visible = true;
        lines.push({
          key: options?.key,
          entries,
          resolve: () => {
            scene.dialogueOverlay.visible = false;
            line.resolve(true);
          },
        });
        return line.promise;
      }),
    },
  });
  const delayedCallbacks = [];
  scene.time = {
    delayedCall: vi.fn((ms, cb) => {
      delayedCallbacks.push({ ms, cb });
      return { remove: vi.fn() };
    }),
  };
  return { scene, lines, delayedCallbacks };
}

const varro = () => ({
  name: 'Captain Varro',
  authoredId: 'v',
  faction: 'enemy',
  isBoss: true,
  currentHP: 0,
  col: 9,
  row: 0,
  battleEntityId: 'e1',
});

beforeEach(() => {
  vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => {}, removeItem: () => {} });
});
afterEach(() => {
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

describe("the controller's fall hook is a task", () => {
  it('a fall settles only once every line set is read, and idle() with it', async () => {
    const { scene, lines } = makeScene();
    const prologue = longFall(new PrologueController(scene).create());
    const task = prologue.onUnitDefeated(varro());
    await tick();
    expect(lines.map((l) => l.key)).toEqual(['p4_gate_open']);
    expect(prologue.isPresenting()).toBe(true);
    const idle = prologue.idle();
    expect(await settled(task)).toBe(false);
    expect(await settled(idle)).toBe(false);
    // The goal and the gate's ring were set at once (sync actions).
    expect(prologue.scripted()).toMatchObject(SEIZE);
    lines[0].resolve();
    await tick();
    // Between the two the chapter still owns the screen.
    expect(lines.map((l) => l.key)).toEqual(['p4_gate_open', 'p3_victory']);
    expect(await settled(task)).toBe(false);
    expect(await settled(idle)).toBe(false);
    lines[1].resolve();
    await tick();
    expect(await task).toBe(true);
    expect(await settled(idle)).toBe(true);
    expect(prologue.isPresenting()).toBe(false);
    expect(scene.battleState).toBe('PLAYER_IDLE');
    // Nothing to say: the task settles at once, false.
    expect(await prologue.onUnitDefeated({ name: 'Fighter', authoredId: 'k', faction: 'enemy' })).toBe(false); // prettier-ignore
    expect(await settled(prologue.idle())).toBe(true);
  });

  it('a destroyed controller releases whoever waits on idle()', async () => {
    const { scene } = makeScene();
    const prologue = longFall(new PrologueController(scene).create());
    void prologue.onUnitDefeated(varro());
    await tick();
    const idle = prologue.idle();
    expect(await settled(idle)).toBe(false);
    prologue.destroy();
    expect(await settled(idle)).toBe(true);
  });
});

describe('the shipped fall: his line, then the board', () => {
  it('the task settles once the line is read; the goal turned to the gate, no note, no tip', async () => {
    const { scene, lines } = makeScene();
    const prologue = new PrologueController(scene).create();
    const task = prologue.onUnitDefeated(varro());
    await tick();
    expect(lines.map((l) => l.key)).toEqual(['p4_gate_open']);
    expect(await settled(task)).toBe(false);
    lines[0].resolve();
    await tick();
    expect(await settled(task)).toBe(true);
    expect(await settled(prologue.idle())).toBe(true);
    expect(scene.battleState).toBe('PLAYER_IDLE');
    expect(showImportantHint).not.toHaveBeenCalled();
    expect(showPrologueTip).not.toHaveBeenCalled();
    expect(prologue.scripted()).toMatchObject(SEIZE);
  });
});

describe('BattleScene.removeUnit awaits the fall beats', () => {
  it("the death's side effects, and so the combat that caused it, wait for the sequence", async () => {
    const { scene, lines } = makeScene();
    const prologue = longFall(new PrologueController(scene).create());
    scene._prologue = prologue;
    const boss = varro();
    scene.enemyUnits = [boss];
    scene.turnManager = { currentPhase: 'enemy', turnNumber: 1 };
    scene.battleState = 'ENEMY_PHASE';
    let after = false;
    const removal = scene.removeUnit(boss, { killer: scene.playerUnits[0] }).then(() => {
      after = true;
    });
    await tick(20);
    // The board is settled (he has left the field) while the line holds the screen.
    expect(scene.enemyUnits).toEqual([]);
    expect(lines.map((l) => l.key)).toEqual(['p4_gate_open']);
    expect(after).toBe(false);
    lines[0].resolve();
    await tick(20);
    expect(lines).toHaveLength(2);
    expect(after).toBe(false);
    lines[1].resolve();
    await removal;
    expect(after).toBe(true);
    expect(scene.battleState).toBe('ENEMY_PHASE');
  });
});

describe("Varro falls to the player's own attack (the turn's final action)", () => {
  it('the combat waits for his lines, and the combat state comes back for the action to complete', async () => {
    const { scene, lines } = makeScene();
    const prologue = longFall(new PrologueController(scene).create());
    scene._prologue = prologue;
    const boss = varro();
    scene.enemyUnits = [boss];
    scene.turnManager = { currentPhase: 'player', turnNumber: 3 };
    // executeCombat's state while the casualties leave, before finishUnitAction.
    scene.battleState = 'COMBAT_RESOLVING';
    let after = false;
    const removal = scene.removeUnit(boss, { killer: scene.playerUnits[0] }).then(() => {
      after = true;
    });
    await tick(20);
    expect(scene.enemyUnits).toEqual([]);
    expect(lines.map((l) => l.key)).toEqual(['p4_gate_open']);
    expect(after).toBe(false);
    lines[0].resolve();
    await tick(20);
    expect(lines).toHaveLength(2);
    expect(after).toBe(false);
    lines[1].resolve();
    await removal;
    expect(after).toBe(true);
    // The action's own completion (finishUnitAction, then the phase's end) runs next,
    // from the state it left: nothing of the sequence turned it into a playable turn.
    expect(scene.battleState).toBe('COMBAT_RESOLVING');
    expect(prologue.isPresenting()).toBe(false);
    expect(prologue.scripted()).toMatchObject(SEIZE);
  });
});

describe('the player turn-start pipeline and a sequence that spans the turn start', () => {
  /**
   * Varro falls on the enemy phase; his line is still open when the player phase
   * begins. The pipeline must reach PLAYER_IDLE whether the player reads both line sets
   * before the pipeline fires, with the first open, or with the second open, and run the
   * turn's effects exactly once.
   */
  async function play(dismissAt) {
    const { scene, lines, delayedCallbacks } = makeScene();
    const prologue = longFall(new PrologueController(scene).create());
    scene._prologue = prologue;
    scene.turnManager = { currentPhase: 'enemy', turnNumber: 1, endPlayerPhase: vi.fn() };
    scene.battleState = 'ENEMY_PHASE';
    const fall = prologue.onUnitDefeated(varro());
    await tick();
    expect(lines).toHaveLength(1);
    const readFirst = async () => {
      lines[0].resolve();
      await tick(10);
      expect(lines).toHaveLength(2);
    };
    const readSecond = async () => {
      lines[1].resolve();
      await tick(10);
    };
    if (dismissAt === 'before') {
      await readFirst();
      await readSecond();
    }
    // The enemy phase ends under the open sequence; the player phase begins.
    scene.turnManager = { currentPhase: 'player', turnNumber: 2, endPlayerPhase: vi.fn() };
    scene.onPhaseChange('player', 2);
    expect(scene.battleState).toBe('TURN_START_RESOLVING');
    if (dismissAt === 'second') await readFirst();
    const pipeline = delayedCallbacks.find((entry) => entry.ms === 1200);
    const run = pipeline.cb();
    await tick(10);
    if (dismissAt === 'second') {
      expect(scene.processTurnStartEffects).not.toHaveBeenCalled();
      await readSecond();
    } else if (dismissAt === 'first') {
      expect(scene.processTurnStartEffects).not.toHaveBeenCalled();
      await readFirst();
      expect(scene.processTurnStartEffects).not.toHaveBeenCalled();
      await readSecond();
    }
    await run;
    await fall;
    expect(scene.processTurnStartEffects).toHaveBeenCalledTimes(1);
    expect(scene.processBallistaFire).toHaveBeenCalledTimes(1);
    expect(scene.battleState).toBe('PLAYER_IDLE');
    expect(scene.turnManager.endPlayerPhase).not.toHaveBeenCalled();
    expect(prologue.scripted()).toMatchObject(SEIZE);
  }

  it('both read before the pipeline fires', () => play('before'));
  it('the first still open when the pipeline fires', () => play('first'));
  it('the second open when the pipeline fires (the soft-lock)', () => play('second'));
});

describe('Seize', () => {
  it("the seize beats are awaited before the victory flow (the chapter's seize lesson)", () => {
    const source = readFileSync(new URL('../src/scenes/BattleScene.js', import.meta.url), 'utf8');
    const start = source.indexOf("command('seize', 'Seize'");
    const body = source.slice(start, source.indexOf('this.onVictory();', start));
    expect(body).toMatch(
      /await safeBattlePresentation\([^)]*\(\) => this\._prologue\.onSeize\(unit\)/,
    );
    expect(body).toMatch(/isCurrentBattleSession\(this, session\)/);
  });
});
