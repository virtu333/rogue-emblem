// How a run opens on the route map (ui/RunOpening.js): a save's first run, and its second after
// a loss, on the night before the banner; every other run on its act card.
//
// Ways this can fail, a test each:
//   1. the map, or the act card, is seen before the night: the ending's picture fades into the
//      wrong place;
//   2. the run start plays again on a resume, or is not saved before its first line;
//   3. without the picture (no plates, or an old browser) the lines are lost or the run stalls;
//   4. Gaspar speaks at the fire in a run he does not ride with, or a later run hears it again;
//   5. the dark, the caption or the picture outlives the opening, or blocks the map under it;
//   6. "Skip conversation" at the fire leads to another conversation, not to the map.
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mounts = [];
vi.mock('../src/art/keyart/keyArtBackdrop.js', async (original) => ({
  ...(await original()),
  mountKeyArtBackdrop: (stage, opts) => {
    const mount = { stage, opts, refreshMotion: () => {}, destroy: vi.fn() };
    mounts.push(mount);
    setTimeout(() => opts.onPaint(true), 0);
    return mount;
  },
}));

import { RunOpening, NIGHT_CAPTION, runStartLines } from '../src/ui/RunOpening.js';
import '../src/ui/HollowSunPicture.js'; // its chunk, here from the start: loading it is no fake time
import { PICTURE_WAIT_MS } from '../src/ui/openPicture.js';
import { DialogueOverlay } from '../src/ui/DialogueOverlay.js';
import { RunManager } from '../src/engine/RunManager.js';
import { installFakeDom } from './helpers/fakeDom.js';
import { loadGameData } from './testData.js';

const gameData = {
  ...loadGameData(),
  dialogue: JSON.parse(readFileSync(new URL('../data/dialogue.json', import.meta.url), 'utf8')),
};
const FIRST = "Your father's banner is in your pack. You mean to raise it at dawn.";
const LAST_AT_FIRE = 'We need an army to get past him. That is why he is hunting it.';
const MARCH =
  'Deserters are robbing people on the quarry road. We start there. Everyone count off.';
const SECOND = "Your father's banner is in your pack. Bring it. We can't wait for people here.";

let dom;
let plates; // 'ok' | 'broken'
const q = (selector) => dom.doc.querySelector(selector);

beforeEach(() => {
  vi.useFakeTimers();
  dom = installFakeDom(vi);
  const create = dom.doc.createElement.bind(dom.doc);
  dom.doc.createElement = (tag) => {
    const node = create(tag);
    if (tag === 'canvas')
      node.getContext = () => ({
        drawImage() {},
        getImageData: (x, y, w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }),
      });
    return node;
  };
  plates = 'ok';
  mounts.length = 0;
  vi.stubGlobal(
    'Image',
    class {
      decode() {
        return plates === 'ok' ? Promise.resolve() : Promise.reject(new Error('404'));
      }
    },
  );
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

/** A real run on a save that has started `runsStarted` runs, the last of them ending `lastRun`. */
function makeScene({ runsStarted = 1, lastRun = null, chapters = [], pair = null } = {}) {
  const runManager = new RunManager(gameData, null);
  runManager.startRun({
    difficultyId: 'normal',
    ...(pair ? { startingLords: pair } : {}),
  });
  const log = [];
  const meta = {
    getRunsStarted: () => runsStarted,
    getStoryFlags: () => ({ lastRun }),
    getPrologue: () => ({ chaptersCompleted: chapters }),
    recordLinesPlayed: vi.fn(),
  };
  const scene = {
    log,
    meta,
    gameData,
    runManager,
    sys: { isActive: () => true },
    events: { once() {}, on() {}, off() {} },
    textures: { exists: () => false },
    registry: { get: (key) => (key === 'meta' ? meta : null) },
    persistRunSave: vi.fn(() => log.push(['saved', runManager.hasShownDialogue('runStart')])),
    dialogueOverlay: {
      async showSequence(entries, { beforeLine } = {}) {
        for (let i = 0; i < entries.length; i++) {
          await beforeLine?.(i);
          log.push([
            entries[i].line,
            {
              speaker: entries[i].speaker,
              picture: Boolean(q('.ce-picture-layer')),
              card: Boolean(q('.ce-story-layer')),
              dark: Boolean(q('.ce-veil-layer--night')),
              caption: q('.ce-caption')?.textContent ?? null,
            },
          ]);
          await new Promise((resolve) => setTimeout(resolve, 500));
        }
      },
    },
  };
  return scene;
}
async function open(scene, live = () => true) {
  const opening = new RunOpening(scene, live);
  opening.cover();
  const covered = Boolean(q('.ce-veil-layer--night.is-blocking'));
  let done = false;
  void opening.play().then(() => (done = true));
  for (let left = 60_000; left > 0 && !done; left -= 50) await vi.advanceTimersByTimeAsync(50);
  expect(done, 'the run opens').toBe(true);
  await vi.advanceTimersByTimeAsync(5000); // the act card fades on its own
  return { covered };
}
const said = (scene) => scene.log.filter(([line]) => line !== 'saved');

describe('a save’s first run', () => {
  it('opens in the dark, on the fire, then on the act card with the commander’s word', async () => {
    const scene = makeScene({ chapters: ['p1_banner_at_dawn'] });
    const { covered } = await open(scene);
    expect(covered).toBe(true);
    const lines = said(scene);
    expect(lines[0][0]).toBe(FIRST);
    const fire = lines.findIndex(([line]) => line === LAST_AT_FIRE);
    expect(fire).toBe(lines.findIndex(([line]) => line === MARCH) - 1);
    for (const [line, at] of lines.slice(0, fire + 1))
      expect(at, line).toMatchObject({ picture: true, card: false, caption: NIGHT_CAPTION });
    expect(lines.at(-1)[0]).toBe(MARCH);
    expect(lines.at(-1)[1]).toMatchObject({ picture: false, card: true, caption: null });
    // Nothing is left over the map.
    expect(q('.ce-layer')).toBeNull();
    expect(mounts[0].destroy).toHaveBeenCalled();
    expect(scene._storyDialogueActive).toBe(false);
  });

  it('is saved as shown before its first line, and never plays again', async () => {
    const scene = makeScene();
    await open(scene);
    expect(scene.log[0]).toEqual(['saved', true]);
    const count = scene.log.length;
    const { covered } = await open(scene);
    expect(covered).toBe(false);
    expect(scene.log).toHaveLength(count);
  });

  it('without its plates: the same lines over the dark, and on it goes', async () => {
    plates = 'broken';
    const scene = makeScene();
    const began = performance.now();
    await open(scene);
    const lines = said(scene);
    expect(lines[0][0]).toBe(FIRST);
    expect(lines[0][1]).toMatchObject({ picture: false, dark: true, caption: NIGHT_CAPTION });
    expect(lines.map(([line]) => line)).toContain(MARCH);
    expect(performance.now() - began).toBeLessThan(PICTURE_WAIT_MS + 15_000);
    expect(q('.ce-layer')).toBeNull();
  });

  it('one "Skip conversation" at the fire goes to the map: no more lines, no card, no dark', async () => {
    const scene = makeScene();
    const overlay = new DialogueOverlay(scene);
    const shown = [];
    overlay._showEntry = async (speaker, line, portrait, keep, { onSkip }) => {
      shown.push(line);
      if (shown.length === 2) onSkip();
      return true;
    };
    scene.dialogueOverlay = overlay;
    await open(scene);
    expect(shown).toHaveLength(2);
    expect(shown[0]).toBe(FIRST);
    expect(q('.ce-layer')).toBeNull();
    expect(scene._storyDialogueActive).toBe(false);
  });

  it('a player who leaves the map while it opens leaves nothing up', async () => {
    const scene = makeScene();
    let here = true;
    scene.dialogueOverlay.showSequence = async () => void (here = false);
    await open(scene, () => here);
    expect(q('.ce-layer')).toBeNull();
  });

  it('Gaspar is introduced only to who skipped the prologue, and speaks only if he rides along', () => {
    const intro = gameData.dialogue.specialChars.old_knight.intro[0];
    const words = (scene) => runStartLines(scene).words.map((e) => e.line);
    expect(words(makeScene())).toContain(intro);
    expect(words(makeScene({ chapters: ['p1_banner_at_dawn'] }))).not.toContain(intro);
    const alone = makeScene();
    alone.runManager.roster = alone.runManager.roster.filter((u) => u.name !== 'Gaspar');
    const fire = runStartLines(alone).night.map((e) => e.speaker);
    expect(fire).toContain('Sera');
    expect(fire).not.toContain('Gaspar');
  });
});

it('a run opened further on (a review route) has its act card, never the night', () => {
  for (const further of [{ actIndex: 2 }, { completedBattles: 1 }]) {
    const scene = makeScene();
    Object.assign(scene.runManager, further);
    const { night, words } = runStartLines(scene);
    expect(night, JSON.stringify(further)).toEqual([]);
    expect(words.map((e) => e.line)).toContain(MARCH);
    expect(words.map((e) => e.line)).not.toContain(FIRST);
  }
});

describe('later runs', () => {
  const lost = { result: 'defeat' };

  it('the second, after a loss, opens on the same night: she has done this before', async () => {
    const scene = makeScene({ runsStarted: 2, lastRun: lost });
    expect((await open(scene)).covered).toBe(true);
    const lines = said(scene).map(([line]) => line);
    expect(lines[0]).toBe(SECOND);
    expect(lines).toContain('You showed me. It went badly, and I came back to tonight.');
    expect(lines).toContain('Then tell me the rest on the road. Everyone count off.');
  });

  it('every other run opens on its act card at once: no dark, no night', async () => {
    for (const how of [
      { runsStarted: 2, lastRun: { result: 'victory' } },
      { runsStarted: 3, lastRun: lost },
      { runsStarted: 2, lastRun: lost, pair: ['Kira', 'Voss'] },
    ]) {
      const scene = makeScene(how);
      if (how.pair) scene.runManager.getStartingLordNames = () => how.pair;
      const { covered } = await open(scene);
      expect(covered, JSON.stringify(how)).toBe(false);
      expect(said(scene)[0][1]).toMatchObject({ picture: false, card: true, caption: null });
    }
    expect(mounts).toHaveLength(0);
  });
});
