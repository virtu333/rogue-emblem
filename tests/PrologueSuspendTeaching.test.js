// Unfinished teaching survives a suspend as data (review, 2026-10-04; docs/specs/
// prologue-chapter.md §9 "What survives suspend"). The controller keeps every unread line
// set as a pending record (scheduled or displayed), the snapshot carries them, and a
// resume shows them again in order. A tip is never pending, and marks its hint only once
// read. Cancelled deferred tasks settle (false) instead of hanging, and never run against
// a replacement session. Checkpoints saved when chapters had blocking notes still resume.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../src/ui/HintDisplay.js', () => ({
  showImportantHint: vi.fn(async () => true),
  showMinorHint: vi.fn(),
}));
vi.mock('../src/utils/SceneRouter.js', async () => {
  const actual = await vi.importActual('../src/utils/SceneRouter.js');
  return { ...actual, transitionToScene: vi.fn(async () => true), restartScene: vi.fn(() => true) };
});

vi.mock('../src/ui/PrologueTip.js', async () => {
  const actual = await vi.importActual('../src/ui/PrologueTip.js');
  const { fakeTipHandle } = await import('./helpers/prologueTipMock.js');
  return { ...actual, showPrologueTip: vi.fn((_scene, opts) => fakeTipHandle(opts)) };
});

import { showImportantHint } from '../src/ui/HintDisplay.js';
import { showPrologueTip } from '../src/ui/PrologueTip.js';
import { loadGameData } from './testData.js';
import { HeadlessBattle } from './harness/HeadlessBattle.js';
import { installSeed, restoreMathRandom } from '../sim/lib/SeededRNG.js';
import { buildPrologueBattleConfig, buildPrologueRoster } from '../src/engine/Prologue.js';
import { RunManager } from '../src/engine/RunManager.js';
import { PrologueController } from '../src/ui/PrologueController.js';
import { prologueBattleParams } from '../src/engine/ScriptedBattle.js';
import { readFileSync } from 'fs';

const data = {
  ...loadGameData(),
  dialogue: JSON.parse(readFileSync(new URL('../data/dialogue.json', import.meta.url), 'utf8')),
};
const chapterOf = (id) => data.prologue.chapters.find((c) => c.id === id);

const tick = async (n = 8) => {
  for (let i = 0; i < n; i++) await Promise.resolve();
};
async function settled(promise) {
  const token = Symbol('pending');
  return (await Promise.race([promise, Promise.resolve(token)])) !== token;
}

/** A fake BattleScene around the headless board of a chapter, in the prologue run. */
function makeScene(chapterId, { run = true, deploy = null } = {}) {
  installSeed(5);
  const chapter = chapterOf(chapterId);
  const config = buildPrologueBattleConfig(chapter, data.terrain);
  let rm = null;
  let battleParams = prologueBattleParams(chapter, { seed: 1209 });
  let roster = buildPrologueRoster(data.prologue, data, chapter);
  if (run) {
    rm = new RunManager(data, null);
    rm.startPrologue(data, data.prologue);
    rm.completeBattle(rm.roster, 'prologue_0', 0);
    rm.completeBattle(rm.roster, 'prologue_1', 0);
    rm.currentNodeId = 'prologue_2b';
    rm.arriveAtPrologueNode('prologue_2b');
    rm.markNodeComplete('prologue_2b');
    let nodeId = 'prologue_3';
    if (chapterId === 'p4_quarry_gate') {
      const sera = buildPrologueRoster(data.prologue, data, chapter).find((u) => u.name === 'Sera');
      rm.completeBattle([...rm.getRoster(), sera], 'prologue_3', 0);
      rm.currentNodeId = 'prologue_4';
      rm.markNodeComplete('prologue_4');
      nodeId = 'prologue_5';
    }
    const node = rm.nodeMap.nodes.find((n) => n.id === nodeId);
    rm.beginBattleInProgress(node.id, { battleParams: rm.getBattleParams(node) });
    battleParams = rm.getBattleParams(node);
    roster = rm.getRoster();
  }
  const fielded = deploy ? deploy.map((n) => roster.find((u) => u.name === n)) : roster;
  const battle = new HeadlessBattle(data, { act: 'act1', objective: chapter.objective }, fielded);
  battle.init({ battleConfig: config });
  const hints = { markSeen: vi.fn(), hasSeen: () => false, shouldShow: () => false };
  const meta = { recordPrologueChapter: vi.fn(), recordProloguePractised: vi.fn() };
  const lines = [];
  const scene = {
    gameData: data,
    battleParams,
    runManager: rm,
    nodeId: rm?.battleInProgress?.nodeId || null,
    turnPar: battle.turnPar,
    getVisionChargesRemaining: () => rm?.visionChargesRemaining || 0,
    _persistBattleRunState: vi.fn(),
    playerUnits: battle.playerUnits,
    enemyUnits: battle.enemyUnits,
    npcUnits: battle.npcUnits,
    grid: Object.assign(battle.grid, { gridToPixel: (c, r) => ({ x: c * 32, y: r * 32 }) }),
    threatContext: () => battle._playerThreatContext(),
    findAttackTargets: (u) => battle._findAttackTargets(u),
    turnManager: { turnNumber: 1, currentPhase: 'player' },
    battleState: 'PLAYER_IDLE',
    isMobileInput: false,
    events: { on: vi.fn(), off: vi.fn(), once: vi.fn() },
    sys: { isActive: () => true },
    registry: { get: (key) => (key === 'hints' ? hints : key === 'meta' ? meta : null) },
    add: { rectangle: vi.fn(() => ({ setStrokeStyle() { return this; }, setDepth() { return this; }, destroy: vi.fn() })) }, // prettier-ignore
    tweens: { add: vi.fn() },
    _reduceMotion: () => true,
    refreshEndTurnControl: vi.fn(),
    updateVisionHud: vi.fn(),
    showBriefBanner: vi.fn(async () => {}),
    isStoryInputLocked: () => Boolean(scene.dialogueOverlay.visible),
    _getPortraitKey: () => null,
    dialogueOverlay: {
      visible: false,
      showSequence: vi.fn((entries, options) => {
        scene.dialogueOverlay.visible = true;
        return new Promise((resolve) => {
          lines.push({
            key: options?.key,
            entries,
            finish: (completed = true) => {
              scene.dialogueOverlay.visible = false;
              resolve(completed);
            },
          });
        });
      }),
    },
    onDefeat: vi.fn(),
    showLordDeathVisionPrompt: vi.fn(() => false),
    clearInspectionVisuals: vi.fn(),
    hideActionMenu: vi.fn(),
    dangerZone: { hide: vi.fn() },
    _battleSession: 1,
  };
  return { scene, battle, rm, hints, lines };
}

const flush = async (prologue, n = 12) => {
  for (let i = 0; i < n; i++) {
    prologue.flushDeferred();
    await tick(3);
  }
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => {}, removeItem: () => {} });
});
afterEach(() => {
  restoreMathRandom();
  vi.unstubAllGlobals();
});

describe('P3: a reload during the opening conversation', () => {
  it('the checkpoint carries the open lines; the resume replays them whole, once', async () => {
    const { scene, hints, lines } = makeScene('p3_seer_on_the_road');
    scene.battleState = 'TURN_START_RESOLVING';
    const first = new PrologueController(scene).create();
    first.onPhaseStart('player', 1);
    await tick();
    expect(lines.map((l) => l.key)).toEqual(['p3_intro']);
    // The pipeline sets the turn idle under the open lines and captures a checkpoint.
    scene.battleState = 'PLAYER_IDLE';
    await flush(first, 3);
    const state = structuredClone(first.snapshot());
    expect(state.version).toBe(2);
    expect(state.fired).toContain('p3_intro');
    expect(state.coachGoal).toBe('p3_reach_sera');
    expect(state.pending).toEqual([
      { beat: 'p3_intro', kind: 'dialogue', id: 'p3_intro', status: 'displayed' },
    ]);
    expect(state.taught).toEqual([]);
    // The reload tears the scene down mid-line.
    lines[0].finish(false);
    first.destroy();
    await tick();

    const { scene: again, hints: hints2, lines: lines2 } = makeScene('p3_seer_on_the_road');
    const resumed = new PrologueController(again).create();
    resumed.onResume(state, { turn: 1, phase: 'player' });
    expect(resumed.scripted()).toMatchObject({ id: 'p3_reach_sera' });
    await flush(resumed, 3);
    expect(lines2.map((l) => l.key)).toEqual(['p3_intro']);
    expect(lines2[0].entries.map((e) => e.speaker)).toEqual(
      data.dialogue.prologue.p3_intro.map((e) => e.speaker),
    );
    lines2[0].finish(true);
    await flush(resumed, 3);
    expect(resumed.snapshot().pending).toEqual([]);
    expect(resumed.beatState.fired.filter((id) => id === 'p3_intro')).toHaveLength(1);
    expect(again.dialogueOverlay.showSequence).toHaveBeenCalledTimes(1);
    expect(hints.markSeen).not.toHaveBeenCalled();
    expect(hints2.markSeen).not.toHaveBeenCalled();
  });
});

describe('checkpoints from earlier builds', () => {
  it('an unread note of the old chapters is dropped: nothing shows, nothing is marked', async () => {
    const { scene, hints, lines } = makeScene('p3_seer_on_the_road');
    const prologue = new PrologueController(scene).create();
    const old = {
      version: 2,
      started: true,
      fired: ['p3_intro'],
      coachGoal: 'p3_reach_sera',
      pending: [
        { beat: 'p3_intro', kind: 'dialogue', id: 'p3_intro', text: null, event: null, status: 'displayed' }, // prettier-ignore
        { beat: 'p3_intro', kind: 'note', id: 'p3_recruit', text: 'Sera can join you.', event: { type: 'battleStart' }, status: 'scheduled' }, // prettier-ignore
      ],
    };
    prologue.onResume(old, { turn: 1, phase: 'player' });
    await flush(prologue, 3);
    lines[0].finish(true);
    await flush(prologue, 3);
    expect(lines).toHaveLength(1);
    expect(showImportantHint).not.toHaveBeenCalled();
    expect(showPrologueTip).not.toHaveBeenCalled();
    expect(hints.markSeen).not.toHaveBeenCalled();
    expect(prologue.snapshot().pending).toEqual([]);
    expect(prologue.scripted()).toMatchObject({ id: 'p3_reach_sera' });
  });

  it('a goal this build no longer has shows nothing and holds nothing', () => {
    const { scene } = makeScene('p3_seer_on_the_road');
    const prologue = new PrologueController(scene).create();
    prologue.onResume({ version: 2, started: true, fired: [], coachGoal: 'p3_look_is_free' }, { turn: 2, phase: 'player' }); // prettier-ignore
    expect(prologue.scripted()).toBeNull();
    expect(prologue.isGateActive()).toBe(false);
  });

  it('a version-1 checkpoint (no pending list) still resumes', () => {
    const { scene } = makeScene('p4_quarry_gate', { deploy: ['Edric', 'Gaspar', 'Sera'] });
    const prologue = new PrologueController(scene).create();
    prologue.onResume({ version: 1, started: true, fired: ['p4_start'], taught: ['battle_seize'], coachGoal: 'p4_objective' }, { turn: 1, phase: 'player' }); // prettier-ignore
    expect(prologue.scripted()).toMatchObject({ id: 'p4_objective' });
    expect([...prologue.taught]).toEqual(['battle_seize']);
    expect(prologue.snapshot().pending).toEqual([]);
  });
});

describe('P3: a rewind, then a reload before the next action', () => {
  // The rewind saves the restored board before the chapter hears of it, so the checkpoint's own
  // note still says nobody rewound; the run's record of the battle knows better.
  const reloaded = async () => {
    const made = makeScene('p3_seer_on_the_road');
    const { scene, rm } = made;
    const before = new PrologueController(scene).create();
    before.onResume({ version: 2, started: true, fired: ['p3_intro', 'p3_vision'] }, { turn: 2, phase: 'player' }); // prettier-ignore
    const state = structuredClone(before.snapshot());
    before.destroy();
    rm.visionChargesRemaining = 0;
    rm.battleInProgress.rewindRevision = 1;
    const prologue = new PrologueController(scene).create();
    prologue.onResume(state, { turn: 2, phase: 'player' });
    return { ...made, prologue };
  };

  it('is not offered a Rewind again, and the better plan is still watched for', async () => {
    const { scene, prologue } = await reloaded();
    expect(prologue.snapshot().rewound).toBe(true);
    scene.playerUnits[0].currentHP -= 8;
    void prologue.emit({ type: 'turnStart', turn: 3, phase: 'player', wounded: true, afterRewind: prologue.rewound }); // prettier-ignore
    await flush(prologue);
    expect(showPrologueTip).not.toHaveBeenCalled();
  });
});

describe('P3: the Rewind tip and the charge it needs', () => {
  const hurtAtTurnTwo = async (charges) => {
    const { scene } = makeScene('p3_seer_on_the_road');
    const prologue = new PrologueController(scene).create();
    prologue.onResume({ version: 2, started: true, fired: ['p3_intro'] }, { turn: 1, phase: 'player' }); // prettier-ignore
    scene.battleState = 'TURN_START_RESOLVING';
    scene.playerUnits[0].currentHP -= 8;
    void prologue.emit({ type: 'turnStart', turn: 2, phase: 'player', wounded: true, afterRewind: false }); // prettier-ignore
    if (charges !== undefined) scene.runManager.visionChargesRemaining = charges;
    scene.battleState = 'PLAYER_IDLE';
    await flush(prologue);
    return showPrologueTip.mock.calls.map(([, tip]) => tip.id);
  };

  it('comes with the charge granted in the same turn start', async () => {
    expect(await hurtAtTurnTwo()).toEqual(['p3_rewind']);
  });

  it('stays away with none left', async () => {
    expect(await hurtAtTurnTwo(0)).toEqual([]);
  });
});

describe('cancelled teaching settles', () => {
  // The coach's strip waits for the turn: a tip raised at a turn start, deferred.
  const waiting = async () => {
    const made = makeScene('p3_seer_on_the_road');
    made.scene.battleState = 'TURN_START_RESOLVING';
    const prologue = new PrologueController(made.scene).create();
    const ran = vi.fn(async () => true);
    const task = prologue.defer(ran);
    await tick();
    expect(await settled(task)).toBe(false);
    return { ...made, prologue, ran, task };
  };

  it('destroy settles every deferred task as cancelled, and the task never runs', async () => {
    const { scene, prologue, ran, task } = await waiting();
    prologue.destroy();
    expect(await task).toBe(false);
    // A replacement session's frames never run it.
    scene.battleState = 'PLAYER_IDLE';
    prologue.flushDeferred();
    await tick();
    expect(ran).not.toHaveBeenCalled();
  });

  it('a rewind drops the waiting tasks the same way, settled', async () => {
    const { scene, prologue, ran, task } = await waiting();
    await prologue.onRewound();
    expect(await task).toBe(false);
    scene.battleState = 'PLAYER_IDLE';
    await flush(prologue, 2);
    expect(ran).not.toHaveBeenCalled();
  });

  it('a tip is never pending: the checkpoint carries no tip, and a rewind drops one waiting for the turn', async () => {
    const { scene } = makeScene('p3_seer_on_the_road');
    scene.battleState = 'TURN_START_RESOLVING';
    const prologue = new PrologueController(scene).create();
    scene.playerUnits[0].currentHP -= 8;
    // P3's turn 2 with someone hurt: the charge is granted at once, the tip waits.
    void prologue.emit({ type: 'turnStart', turn: 2, phase: 'player', hurt: true });
    await tick();
    expect(prologue.snapshot().pending).toEqual([]);
    await prologue.onRewound();
    scene.battleState = 'PLAYER_IDLE';
    await flush(prologue, 2);
    expect(showPrologueTip).not.toHaveBeenCalled();
  });
});

it('the board settles under a new guide strip once, with nobody picked up', () => {
  const settle = vi.fn(() => true);
  const scene = { battleState: 'UNIT_SELECTED', _battleCamera: { settle } };
  const guide = Object.assign(Object.create(PrologueController.prototype), { scene });
  guide.settleBoard();
  guide.boardUnsettled = true; // the strip came
  guide.settleBoard();
  expect(settle).not.toHaveBeenCalled();
  scene.battleState = 'PLAYER_IDLE';
  settle.mockReturnValueOnce(false); // a finger is down
  guide.settleBoard();
  guide.settleBoard();
  guide.settleBoard();
  expect(settle).toHaveBeenCalledTimes(2);
});
