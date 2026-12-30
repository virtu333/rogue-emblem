// The download of a living picture's own code is held open for ever (a stalled connection): the
// prologue's ending and a boss battle must go on without the picture (ui/openPicture.js).
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';

vi.mock('../src/ui/HollowSunPicture.js', () => new Promise(() => {}));
vi.mock('../src/ui/bossPictureKinds.js', () => new Promise(() => {}));
vi.mock('../src/ui/PrologueHandoff.js', () => ({ showPrologueHandoff: vi.fn(async () => true) }));

import { presentPrologueEnding } from '../src/ui/PrologueEnding.js';
import { openBossPicture, presentBossFall } from '../src/ui/BossPictures.js';
import { CeremonyController } from '../src/ui/CeremonyController.js';
import { PICTURE_WAIT_MS } from '../src/ui/openPicture.js';
import { prologueFinalNodeId } from '../src/engine/Prologue.js';
import { installFakeDom } from './helpers/fakeDom.js';
import { loadGameData } from './testData.js';

const gameData = {
  ...loadGameData(),
  dialogue: JSON.parse(readFileSync(new URL('../data/dialogue.json', import.meta.url), 'utf8')),
};

beforeEach(() => {
  vi.useFakeTimers();
  installFakeDom(vi);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function makeScene(extra) {
  const said = [];
  return {
    said,
    gameData,
    sys: { isActive: () => true },
    time: { timeScale: 1, delayedCall: (ms, run) => setTimeout(run, ms) },
    events: { once() {}, on() {}, off() {} },
    textures: { exists: () => false },
    registry: { get: () => null },
    shakeScreen() {},
    runManager: {
      roster: [{ name: 'Edric', isLord: true, isCommander: true }],
      nodeMap: { nodes: [{ id: prologueFinalNodeId(gameData.prologue), completed: true }] },
      hasShownDialogue: () => false,
      isRunComplete: () => false,
    },
    dialogueOverlay: {
      async showSequence(entries, { beforeLine } = {}) {
        for (let i = 0; i < entries.length; i++) {
          await beforeLine?.(i);
          said.push(entries[i].line);
        }
      },
    },
    ...extra,
  };
}
/** Ms until the promise ends, and its value. */
async function timed(promise, within) {
  const from = performance.now();
  let done = null;
  void promise.then((value) => (done = { value, ms: performance.now() - from }));
  for (let left = within; left > 0 && !done; left -= 50) await vi.advanceTimersByTimeAsync(50);
  expect(done, 'it went on').not.toBeNull();
  return done;
}

it('the prologue ends, to its last line, without its picture', async () => {
  const scene = makeScene();
  await timed(presentPrologueEnding(scene), 40_000);
  expect(scene.said.join()).toContain('from the morning I reached you');
  expect(document.querySelector('.ce-layer')).toBeNull();
});

it('the Lieutenant’s battle opens and ends without his', async () => {
  const boss = makeScene({
    isBoss: true,
    battleParams: { act: 'finalBoss', bossRole: 'finale' },
    _bossName: 'The Lieutenant',
    _battleSession: 1,
    _getCeremonies() {
      return (this._ceremonies ||= new CeremonyController(this));
    },
    _showStoryDialogueOnce: vi.fn(async () => {}),
  });
  const before = await timed(openBossPicture(boss), PICTURE_WAIT_MS + 200);
  expect(before.value).toBeNull();
  const entries = [{ speaker: 'The Lieutenant', line: 'Last words.' }];
  await timed(
    presentBossFall(boss, { bossName: 'The Lieutenant', entries }),
    PICTURE_WAIT_MS + 200,
  );
  expect(boss._showStoryDialogueOnce).toHaveBeenCalledWith('boss_defeat_The Lieutenant', entries);
});
