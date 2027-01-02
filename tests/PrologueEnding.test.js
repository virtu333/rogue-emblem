// The prologue's ending (docs/specs/prologue-chapter.md §5 beats 7-8, §9): its scenes
// (music, cues, the shake, PROLOGUE COMPLETE after a win, the days at the gate, the veils,
// the lines) play, then one meta write (state complete, the grant paid once), the
// device's lesson record, the run save cleared, then the first run at once. A refresh
// after the meta write finds the grant paid and only clears the save; a meta write that
// fails keeps the run save and never transitions.
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../src/ui/HintDisplay.js', () => ({
  showImportantHint: vi.fn(async () => true),
  showMinorHint: vi.fn(),
}));
vi.mock('../src/utils/domUI.js', async (importOriginal) => ({
  ...(await importOriginal()),
  hasDOMHost: () => true,
}));
vi.mock('../src/utils/SceneRouter.js', async () => {
  const actual = await vi.importActual('../src/utils/SceneRouter.js');
  return { ...actual, transitionToScene: vi.fn(async () => true) };
});
vi.mock('../src/cloud/CloudSync.js', () => ({ deleteRunSave: vi.fn() }));
vi.mock('../src/ui/FilmPlayer.js', async (importOriginal) => ({
  ...(await importOriginal()),
  playDueFilm: vi.fn(async () => true),
}));
const ceremonyCalls = [];
vi.mock('../src/ui/CeremonyController.js', () => ({
  CeremonyController: class {
    static available() {
      return true;
    }
    showVeil(kind) {
      ceremonyCalls.push(['veil', kind]);
      return { close: vi.fn() };
    }
    showCaption(text) {
      ceremonyCalls.push(['caption', text]);
      return { close: vi.fn() };
    }
    showRunEnd(args, opts) {
      ceremonyCalls.push(['runEnd', opts]);
      return { close: vi.fn() };
    }
    destroy() {
      ceremonyCalls.push(['destroy']);
    }
  },
}));

import { showImportantHint, showMinorHint } from '../src/ui/HintDisplay.js';
import '../src/ui/HollowSunPicture.js'; // the ending's own chunk: loaded here, never late into another file
import { playDueFilm } from '../src/ui/FilmPlayer.js';
import { transitionToScene } from '../src/utils/SceneRouter.js';
import { deleteRunSave } from '../src/cloud/CloudSync.js';
import { RunManager, saveRun, loadRun } from '../src/engine/RunManager.js';
import { MetaProgressionManager } from '../src/engine/MetaProgressionManager.js';
import {
  commitPrologueEnd,
  finishPrologue,
  prologueChaptersWon,
  endingLinesFor,
  endingScript,
  prologueEndingScenes,
  prologueWasWon,
} from '../src/ui/PrologueEnding.js';
import { prologueCompleteCard, prologueThreadCard } from '../src/data/prologueContent.js';
import { TUTORIAL_COMPLETED_KEY, TUTORIAL_LESSONS_KEY } from '../src/ui/prologueLessons.js';
import { loadGameData } from './testData.js';
import { readFileSync } from 'fs';
import { createFakeStorage } from './helpers/fakeStorage.js';

const localStorageMock = createFakeStorage();
const realSetItem = localStorageMock.setItem.getMockImplementation();
Object.defineProperty(globalThis, 'localStorage', { value: localStorageMock, writable: true });

const data = {
  ...loadGameData(),
  dialogue: JSON.parse(readFileSync(new URL('../data/dialogue.json', import.meta.url), 'utf8')),
};
const META_KEY = 'emblem_rogue_slot_1_meta';

function makeScene({ cloud = null, won = true, reduceMotion = false } = {}) {
  const rm = new RunManager(data, null);
  rm.startPrologue(data, data.prologue);
  if (won) {
    rm.completeBattle(rm.roster, 'prologue_0', 0);
    rm.completeBattle(rm.roster, 'prologue_1', 0);
    rm.currentNodeId = 'prologue_2b';
    rm.markNodeComplete('prologue_2b');
    rm.completeBattle(rm.roster, 'prologue_3', 0);
    rm.currentNodeId = 'prologue_4';
    rm.markNodeComplete('prologue_4');
    rm.completeBattle(rm.roster, 'prologue_5', 0);
  }
  expect(saveRun(rm, null, 1).ok).toBe(true);
  const meta = new MetaProgressionManager(data.metaUpgrades, META_KEY);
  const registry = new Map([
    ['meta', meta],
    ['activeSlot', 1],
    [
      'audio',
      {
        stopMusic: vi.fn(),
        playMusic: vi.fn(async () => {}),
        playStinger: vi.fn(async () => null),
      },
    ],
    ['settings', { getReduceMotion: () => reduceMotion }],
  ]);
  if (cloud) registry.set('cloud', cloud);
  const scene = {
    runManager: rm,
    gameData: data,
    registry: { get: (k) => registry.get(k) },
    dialogueOverlay: { showSequence: vi.fn(async () => true) },
    sys: { isActive: () => true },
    shakeScreen: vi.fn(),
  };
  return { scene, rm, meta, registry };
}

beforeEach(() => {
  vi.clearAllMocks();
  ceremonyCalls.length = 0;
  localStorageMock.clear();
});

describe('commitPrologueEnd', () => {
  it('records the slot (state, grant once, chapters, practised), the device, and clears the save', () => {
    const { scene, meta } = makeScene();
    expect(prologueChaptersWon(scene.runManager)).toEqual([
      'p1_banner_at_dawn',
      'p2_old_hands',
      'p3_seer_on_the_road',
      'p4_quarry_gate',
    ]);
    const result = commitPrologueEnd(scene, {
      taught: ['battle_terrain'],
      practised: ['forecast'],
    });
    expect(result).toEqual({ ok: true, paid: true, grant: data.prologue.grant });
    expect(meta.getPrologue()).toEqual({
      state: 'complete',
      grantPaid: true,
      chaptersCompleted: [
        'p1_banner_at_dawn',
        'p2_old_hands',
        'p3_seer_on_the_road',
        'p4_quarry_gate',
      ],
      practised: ['forecast'],
    });
    expect(meta.totalValor).toBe(data.prologue.grant.valor);
    expect(meta.totalSupply).toBe(data.prologue.grant.supply);
    expect(meta.runsStarted).toBe(0);
    expect(localStorageMock.getItem(TUTORIAL_COMPLETED_KEY)).toBe('1');
    expect(JSON.parse(localStorageMock.getItem(TUTORIAL_LESSONS_KEY))).toEqual(['battle_terrain']);
    expect(loadRun(data, 1)).toBeNull();
  });

  it('a refresh after the meta write (the save still there) pays nothing and clears the save', () => {
    const { scene } = makeScene();
    commitPrologueEnd(scene);
    const saved = JSON.parse(localStorageMock.getItem(META_KEY));
    expect(saved.prologue.grantPaid).toBe(true);
    // The reload: a fresh meta reads the paid ledger; the run save is back on disk.
    const { scene: again, meta } = makeScene();
    expect(loadRun(data, 1)).not.toBeNull();
    const result = commitPrologueEnd(again);
    expect(result).toMatchObject({ ok: true, paid: false });
    expect(meta.totalValor).toBe(data.prologue.grant.valor);
    expect(loadRun(data, 1)).toBeNull();
  });

  it('a meta write that fails keeps the run save and reports it', () => {
    const { scene, meta } = makeScene();
    localStorageMock.setItem.mockImplementation((key, val) => {
      if (key === META_KEY) throw new Error('storage refused the write');
      realSetItem(key, String(val));
    });
    expect(commitPrologueEnd(scene)).toEqual({ ok: false, reason: 'meta_write_failed' });
    expect(meta.getPrologueState()).toBe('none');
    expect(meta.totalValor).toBe(0);
    expect(loadRun(data, 1)).not.toBeNull();
    localStorageMock.setItem.mockImplementation((key, val) => {
      realSetItem(key, String(val));
    });
  });

  it('routes the cloud delete only with a cloud session', () => {
    const { scene } = makeScene({ cloud: { userId: 'u-1' } });
    commitPrologueEnd(scene);
    expect(deleteRunSave).toHaveBeenCalledWith(
      'u-1',
      1,
      expect.objectContaining({ mode: 'prologue' }),
    );
    const { scene: offline } = makeScene();
    commitPrologueEnd(offline);
    expect(deleteRunSave).toHaveBeenCalledTimes(1);
  });
});

describe('finishPrologue', () => {
  it('plays the scenes, commits, stops the music and begins the first run', async () => {
    const { scene, meta, registry } = makeScene();
    // The whole army of a finished prologue (Tamsin and Sera joined on the road).
    scene.runManager.roster.push(
      { name: 'Tamsin', className: 'Archer', faction: 'player' },
      { name: 'Sera', className: 'Light Sage', isLord: true, faction: 'player' },
    );
    expect(await finishPrologue(scene, { taught: new Set(['battle_loot']) })).toBe(true);
    // The scenes' lines, in order (the gate and the week at it first: it was won), each
    // speaker with a lord's portrait.
    expect(prologueWasWon(scene.runManager, data.prologue)).toBe(true);
    const keys = ['ending_gate_held', 'ending_wait', 'ending_east', 'ending_ridge', 'ending_thread']; // prettier-ignore
    expect(scene.dialogueOverlay.showSequence.mock.calls.map(([, opts]) => opts)).toEqual(
      keys.map((key) => ({ category: 'prologue', key })),
    );
    // Lords speak with their own faces, Gaspar with his (Tamsin's class face needs the
    // atlas, which a test has none of).
    const face = { Edric: 'portrait_lord_edric', Sera: 'portrait_lord_sera' };
    face.Gaspar = 'portrait_special_old_knight';
    for (const [i, key] of keys.entries()) {
      const shown = scene.dialogueOverlay.showSequence.mock.calls[i][0];
      expect(shown.map(({ speaker, line }) => ({ speaker, line }))).toEqual(
        data.dialogue.prologue[key]
          .filter((e) => e.won !== false)
          .map((e) => ({ speaker: e.speaker, line: e.line })),
      );
      for (const entry of shown)
        if (face[entry.speaker]) expect(entry.portrait).toBe(face[entry.speaker]);
    }
    // The last line is Sera's, and says where the first run opens.
    expect(scene.dialogueOverlay.showSequence.mock.calls.at(-1)[0].at(-1)).toMatchObject({
      speaker: 'Sera',
      line: 'Then this time we go. Hold on to me. I can take us back to the night before.',
    });
    const audio = registry.get('audio');
    expect(audio.playMusic).toHaveBeenCalledWith('music_explore_deep', scene, expect.any(Number));
    expect(audio.playStinger.mock.calls.map(([name]) => name)).toEqual([
      'sealed',
      'eclipse',
      'rewind',
    ]);
    // This page can't show the living picture (tests/HollowSunPicture.test.js): the shake
    // and the drawn hollow sun stand in for it.
    expect(scene.shakeScreen.mock.calls).toEqual([['crash']]);
    // PROLOGUE COMPLETE (the win, said first), the hollow sun, then the thread breaking
    // (the run-end card in the prologue's words: the gate held, never the game over's).
    expect(ceremonyCalls).toEqual([
      ['runEnd', { withLines: true, content: prologueCompleteCard({ chapters: 4 }) }],
      ['caption', 'Day three'],
      ['veil', 'hollow_sun'],
      ['caption', 'Day seven'],
      ['runEnd', { withLines: true, content: prologueThreadCard({ won: true }) }],
      ['destroy'],
    ]);
    expect(prologueThreadCard({ won: true })).toMatchObject({
      word: 'THE THREAD BREAKS',
      sub: 'The gate held. The world did not.',
    });
    expect(showImportantHint).not.toHaveBeenCalled();
    expect(meta.getPrologueState()).toBe('complete');
    expect(JSON.parse(localStorageMock.getItem(TUTORIAL_LESSONS_KEY))).toEqual(['battle_loot']);
    expect(audio.stopMusic).toHaveBeenCalled();
    // The first run, at once: its own army, its route map, and no film in between.
    expect(transitionToScene).toHaveBeenCalledTimes(1);
    const [from, to, handed, options] = transitionToScene.mock.calls[0];
    expect([from, to]).toEqual([scene, 'NodeMap']);
    expect(handed).toMatchObject({ gameData: data, firstRun: true });
    expect(options).toMatchObject({ retryBlocked: true });
    const run = handed.runManager;
    expect(run).not.toBe(scene.runManager);
    expect(run).toMatchObject({ mode: 'standard', difficultyId: 'normal', completedBattles: 0 });
    // Nothing of the prologue's army goes along: no rapier, no skill, no levels, no hunter.
    const plain = new RunManager(data, null);
    plain.startRun({ difficultyId: 'normal' });
    const kit = (rm) => rm.roster.map((u) => [u.name, u.level, u.skills, u.inventory.map((i) => i.name)]); // prettier-ignore
    expect(kit(run)).toEqual(kit(plain));
    expect(run.roster.map((u) => u.name)).toEqual(['Edric', 'Sera', 'Gaspar']);
    expect(meta.runsStarted).toBe(1);
    expect(playDueFilm).not.toHaveBeenCalled();
    expect(loadRun(data, 1)).toBeNull();
  });

  it('after a skip: no PROLOGUE COMPLETE, no gate held, the card says only that the world broke', async () => {
    const { scene } = makeScene({ won: false });
    expect(prologueWasWon(scene.runManager, data.prologue)).toBe(false);
    expect(await finishPrologue(scene)).toBe(true);
    const keys = scene.dialogueOverlay.showSequence.mock.calls.map(([, opts]) => opts.key);
    expect(keys).not.toContain('ending_gate_held');
    expect(keys).not.toContain('ending_wait');
    expect(ceremonyCalls).toEqual([
      ['veil', 'hollow_sun'],
      ['runEnd', { withLines: true, content: prologueThreadCard({ won: false }) }],
      ['destroy'],
    ]);
    expect(JSON.stringify(ceremonyCalls)).not.toContain('PROLOGUE COMPLETE');
    // Nobody held a gate, so nobody waited a week at it.
    const said = scene.dialogueOverlay.showSequence.mock.calls.flatMap(([e]) => e.map((l) => l.line)); // prettier-ignore
    expect(said.join()).not.toMatch(/coming to us|taken on the road|stopped it|gone to them/);
    expect(transitionToScene.mock.calls[0][1]).toBe('NodeMap');
  });

  it('a scene leaving mid-ending stops the ending and writes nothing', async () => {
    const { scene, meta } = makeScene();
    let active = true;
    scene.sys.isActive = () => active;
    scene.dialogueOverlay.showSequence = vi.fn(async () => {
      active = false;
    });
    expect(await finishPrologue(scene)).toBe(false);
    expect(scene.dialogueOverlay.showSequence).toHaveBeenCalledTimes(1);
    expect(transitionToScene).not.toHaveBeenCalled();
    expect(meta.getPrologueState()).toBe('none');
    expect(loadRun(data, 1)).not.toBeNull();
  });

  it('a failed meta write says so, keeps the save and never transitions', async () => {
    const { scene } = makeScene();
    localStorageMock.setItem.mockImplementation((key, val) => {
      if (key === META_KEY) throw new Error('storage refused the write');
      realSetItem(key, String(val));
    });
    expect(await finishPrologue(scene)).toBe(false);
    expect(showMinorHint).toHaveBeenCalledWith(scene, expect.stringContaining('Save failed'));
    expect(transitionToScene).not.toHaveBeenCalled();
    expect(loadRun(data, 1)).not.toBeNull();
    localStorageMock.setItem.mockImplementation((key, val) => {
      realSetItem(key, String(val));
    });
  });

  it('the ending plays once: a retry after a failed meta write or transition only commits and leaves', async () => {
    const { scene, meta } = makeScene();
    // First attempt: the meta write fails after the lines and the card.
    localStorageMock.setItem.mockImplementation((key, val) => {
      if (key === META_KEY) throw new Error('storage refused the write');
      realSetItem(key, String(val));
    });
    expect(await finishPrologue(scene)).toBe(false);
    expect(scene.dialogueOverlay.showSequence).toHaveBeenCalledTimes(5);
    localStorageMock.setItem.mockImplementation((key, val) => {
      realSetItem(key, String(val));
    });
    // Second attempt: the write lands but the transition doesn't start.
    vi.mocked(transitionToScene).mockResolvedValueOnce(false);
    expect(await finishPrologue(scene)).toBe(false);
    expect(meta.getPrologueState()).toBe('complete');
    expect(meta.runsStarted).toBe(0);
    // Third attempt (the force path): commits again (already paid) and leaves.
    expect(await finishPrologue(scene)).toBe(true);
    expect(transitionToScene).toHaveBeenCalledTimes(2);
    expect(meta.totalValor).toBe(data.prologue.grant.valor);
    expect(meta.runsStarted).toBe(1);
    // The lines never replayed: shown once.
    expect(scene.dialogueOverlay.showSequence).toHaveBeenCalledTimes(5);
  });

  it('a second prologue in the same sitting plays its own ending (the scene object is reused)', async () => {
    const { scene } = makeScene();
    expect(await finishPrologue(scene)).toBe(true);
    expect(scene.dialogueOverlay.showSequence).toHaveBeenCalledTimes(5);
    scene.runManager = makeScene().rm;
    expect(await finishPrologue(scene)).toBe(true);
    expect(scene.dialogueOverlay.showSequence).toHaveBeenCalledTimes(10);
  });

  it('a second call while the ending plays joins it: one ending, one commit, one first run', async () => {
    const { scene, meta } = makeScene();
    // The player is still reading the first scene when the second call comes.
    let readOn;
    const lines = scene.dialogueOverlay.showSequence;
    lines.mockImplementationOnce(() => new Promise((resolve) => (readOn = resolve)));
    const first = finishPrologue(scene);
    await vi.waitFor(() => expect(lines).toHaveBeenCalledTimes(1));
    const second = finishPrologue(scene);
    expect(second).toBe(first);
    readOn(true);
    expect(await first).toBe(true);
    expect(await second).toBe(true);
    expect(lines).toHaveBeenCalledTimes(5);
    expect(transitionToScene).toHaveBeenCalledTimes(1);
    expect(meta.runsStarted).toBe(1);
    expect(meta.totalValor).toBe(data.prologue.grant.valor);
    // Settled: a later retry may run again (it only commits and leaves).
    expect(await finishPrologue(scene)).toBe(true);
    expect(lines).toHaveBeenCalledTimes(5);
  });

  it('refuses outside the prologue run', async () => {
    const rm = new RunManager(data, null);
    rm.startRun({ difficultyId: 'normal' });
    const scene = { runManager: rm, gameData: data, registry: { get: () => null } };
    expect(await finishPrologue(scene)).toBe(false);
    expect(transitionToScene).not.toHaveBeenCalled();
  });
});

describe('the grant under faults (one grant, a recoverable continuation, the first run in the end)', () => {
  const grant = () => data.prologue.grant.valor;

  it('a device that refuses the lesson record (before the meta write) never blocks the ending', async () => {
    const { scene, meta } = makeScene();
    localStorageMock.setItem.mockImplementation((key, val) => {
      if (key === TUTORIAL_COMPLETED_KEY || key === TUTORIAL_LESSONS_KEY)
        throw new Error('storage refused the write');
      realSetItem(key, String(val));
    });
    expect(await finishPrologue(scene, { taught: new Set(['battle_loot']) })).toBe(true);
    expect(meta.getPrologueState()).toBe('complete');
    expect(meta.totalValor).toBe(grant());
    expect(transitionToScene).toHaveBeenCalledTimes(1);
    expect(loadRun(data, 1)).toBeNull();
    localStorageMock.setItem.mockImplementation((key, val) => {
      realSetItem(key, String(val));
    });
  });

  it('a meta write that throws (not merely refuses) pays nothing; the retry pays once', async () => {
    const { scene, meta } = makeScene();
    const real = meta.completePrologue.bind(meta);
    meta.completePrologue = vi.fn(() => {
      throw new Error('quota');
    });
    expect(await finishPrologue(scene)).toBe(false);
    expect(meta.getPrologueState()).toBe('none');
    expect(meta.totalValor).toBe(0);
    expect(transitionToScene).not.toHaveBeenCalled();
    expect(loadRun(data, 1)).not.toBeNull();
    meta.completePrologue = real;
    expect(await finishPrologue(scene)).toBe(true);
    expect(meta.totalValor).toBe(grant());
    expect(loadRun(data, 1)).toBeNull();
  });

  it('the transition throws after the payment: nothing is thrown, no second grant, the retry leaves', async () => {
    const { scene, meta } = makeScene();
    vi.mocked(transitionToScene).mockRejectedValueOnce(new Error('scene manager down'));
    expect(await finishPrologue(scene)).toBe(false);
    expect(meta.getPrologueState()).toBe('complete');
    expect(meta.totalValor).toBe(grant());
    expect(loadRun(data, 1)).toBeNull();
    expect(await finishPrologue(scene)).toBe(true);
    expect(meta.totalValor).toBe(grant());
    expect(transitionToScene).toHaveBeenCalledTimes(2);
    // The ending's lines never replayed on the retry.
    expect(scene.dialogueOverlay.showSequence).toHaveBeenCalledTimes(5);
  });

  it('a crash after the payment, before the save cleared: the route map reaches the ending again, pays nothing, leaves', async () => {
    const { scene, meta, rm } = makeScene();
    expect(commitPrologueEnd(scene).paid).toBe(true);
    // The clear never landed (the tab died): the run save is still there on reload.
    expect(saveRun(rm, null, 1).ok).toBe(true);
    expect(loadRun(data, 1)).not.toBeNull();
    const again = makeScene({ won: true });
    again.scene.registry = scene.registry; // the same slot's meta
    expect(await finishPrologue(again.scene)).toBe(true);
    expect(meta.totalValor).toBe(grant());
    expect(meta.getPrologueState()).toBe('complete');
    expect(loadRun(data, 1)).toBeNull();
    expect(transitionToScene).toHaveBeenCalledTimes(1);
  });

  it('a commit that throws after the payment resolves false (the retry, never a crash); the retry pays nothing and leaves', async () => {
    const { scene, meta } = makeScene();
    const get = scene.registry.get.bind(scene.registry);
    let broken = true;
    scene.registry.get = (key) => {
      if (broken && key === 'cloud') throw new Error('registry torn down');
      return get(key);
    };
    const err = vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(await finishPrologue(scene)).toBe(false);
    err.mockRestore();
    expect(meta.getPrologueState()).toBe('complete');
    expect(transitionToScene).not.toHaveBeenCalled();
    broken = false;
    expect(await finishPrologue(scene)).toBe(true);
    expect(meta.totalValor).toBe(grant());
    expect(loadRun(data, 1)).toBeNull();
  });

  it('two completion attempts in flight at once pay once', async () => {
    const { scene, meta } = makeScene();
    const [a, b] = await Promise.all([finishPrologue(scene), finishPrologue(scene)]);
    expect(a).toBe(true);
    expect(b).toBe(true);
    expect(meta.totalValor).toBe(grant());
    expect(meta.totalSupply).toBe(data.prologue.grant.supply);
    expect(loadRun(data, 1)).toBeNull();
  });
});

describe('prologueEndingScenes', () => {
  it("reads the data's scenes; a lone dialogue key (the Phase 2 shape) is one scene", () => {
    const plain = { card: null, won: false, caption: null, beats: null, after: null };
    const [, wait, east, ridge, thread] = data.prologue.ending.scenes;
    expect(prologueEndingScenes(data.prologue)).toEqual([
      { dialogue: 'ending_gate_held', cue: 'sealed', shake: false, veil: null, ...plain, card: 'complete', won: true }, // prettier-ignore
      { dialogue: 'ending_wait', cue: null, shake: false, veil: null, ...plain, won: true, caption: 'Day three', beats: wait.beats, after: 'week' }, // prettier-ignore
      { dialogue: 'ending_east', cue: 'eclipse', shake: true, veil: 'hollow_sun', ...plain, caption: 'Day seven', beats: east.beats }, // prettier-ignore
      { dialogue: 'ending_ridge', cue: null, shake: false, veil: null, ...plain, beats: ridge.beats }, // prettier-ignore
      { dialogue: 'ending_thread', cue: 'rewind', shake: false, veil: 'thread', ...plain, beats: thread.beats, after: 'rewind' }, // prettier-ignore
    ]);
    expect(prologueEndingScenes({ ending: { dialogue: 'ending' } })).toEqual([
      { dialogue: 'ending', cue: null, shake: false, veil: null, ...plain },
    ]);
    expect(prologueEndingScenes({ ending: { scenes: [null, {}, { shake: 'yes' }] } })).toEqual([]);
    expect(prologueEndingScenes(null)).toEqual([]);
  });
});

describe('endingLinesFor (a skip plays the ending before the army met everyone)', () => {
  const lines = data.dialogue.prologue;
  const cast = ['ending_east', 'ending_ridge', 'ending_thread'].flatMap((k) =>
    lines[k].map((e) => e.speaker),
  );
  const play = (army, won = false) =>
    ['ending_east', 'ending_ridge', 'ending_thread'].flatMap((k) =>
      endingLinesFor(lines[k], army, cast, { won }).map((e) => `${e.speaker}: ${e.line}`),
    );
  const everyone = ['Edric', 'Gaspar', 'Tamsin', 'Sera'];

  it('won: who came to the gate, and who took them, is said to the whole army', () => {
    const all = play(everyone, true);
    expect(all).toHaveLength(11);
    expect(all).toContain('Edric: The people who were coming to us.');
    expect(all).toContain('Sera: Yes. They were taken on the road.');
    expect(all.at(-2)).toBe('Edric: The Marches are coming apart. We should have gone to them.');
    expect(all.at(-1)).toBe(
      'Sera: Then this time we go. Hold on to me. I can take us back to the night before.',
    );
  });

  it('skipped late: the same break, without a gate or the week at it', () => {
    const all = play(everyone);
    expect(all).toHaveLength(9);
    expect(all).toContain(
      "Sera: The Emperor's Lieutenant. He has been watching you since you raised that banner.",
    );
    expect(all.at(-1)).toBe(
      'Sera: Not like this. Hold on to me. I can take us back to the night before.',
    );
  });

  it('a traveler at the gate is in no army and always speaks', () => {
    const wait = endingLinesFor(lines.ending_wait, ['Edric'], ['Edric', 'Gaspar'], { won: true });
    expect(wait.map((e) => e.speaker)).toEqual(['Traveler', 'Traveler', 'Edric']);
  });

  it('skipped in P1 (Edric alone): Sera is a voice not yet met, nobody unmet speaks or is named', () => {
    expect(play(['Edric'])).toEqual([
      '???: The ring has closed. They have the names to finish it.',
      'Edric: The sun. Something is eating the sun.',
      '???: The Hollow Sun. Under the stones, what they fed is turning over.',
      '???: Not like this. Hold on to me. I can take us back to the night before.',
    ]);
  });

  it('skipped before P3 (no Sera yet): Gaspar and Tamsin speak; Edric never names Sera', () => {
    const heard = play(['Edric', 'Gaspar', 'Tamsin']);
    expect(heard.some((l) => l.startsWith('Sera:'))).toBe(false);
    expect(heard.some((l) => l.includes('Sera,'))).toBe(false);
    expect(heard).toContain('Gaspar: On the far ridge. A pale man, watching us. He does not run.');
    expect(heard.at(-1)).toMatch(/^\?\?\?: Not like this/);
  });

  it("a line left out leaves its moment of the picture to the next line, or to the scene's end", () => {
    const scenes = prologueEndingScenes(data.prologue);
    const script = (key, army, won = false) => {
      const scene = scenes.find((s) => s.dialogue === key);
      const { lines: spoken, rest } = endingScript(scene, lines[key], army, cast, { won });
      return { beats: spoken.map((e) => e.beats), rest };
    };
    expect(script('ending_east', everyone, true)).toEqual({
      beats: [['light'], ['ring'], [], [], ['quake'], ['bite'], ['hollow', 'stir']],
      rest: [],
    });
    expect(script('ending_east', everyone)).toEqual({
      beats: [['light'], ['ring'], ['quake'], ['bite'], ['hollow', 'stir']],
      rest: [],
    });
    expect(script('ending_east', ['Edric'])).toEqual({
      beats: [
        ['light', 'ring'],
        ['quake', 'bite'],
        ['hollow', 'stir'],
      ],
      rest: [],
    });
    expect(script('ending_ridge', ['Edric'])).toEqual({ beats: [], rest: ['ridge'] });
  });
});
