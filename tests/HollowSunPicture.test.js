// The prologue's ending with its living picture (ui/HollowSunPicture.js) under the lines:
// the real ending, ceremonies and picture on a fake page; only the painter's canvas and the
// dialogue box are stand-ins.
//
// Ways this can fail, a test each:
//   1. a line shows before its wordless moment is over, or the moment never ends (soft-lock);
//   2. the bell, the rumble or the rewind's cue is missing, doubled, or plays after a tap
//      has passed its moment;
//   3. a hero who is not in the army takes their beat with them (no quake without Tamsin);
//   4. "Skip conversation" or skipped seen lines leave the sun whole: the story is lost;
//   5. the plates fail or hang and the ending waits for ever, or shows neither picture nor veil;
//   6. the layer, the canvas loop or a timer outlives the ending;
//   7. the day at the gate is missing, wrong, or said to a player who never held the gate.
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mounts = [];
let painterFails = false;
vi.mock('../src/art/keyart/keyArtBackdrop.js', async (original) => ({
  ...(await original()),
  mountKeyArtBackdrop: (stage, opts) => {
    const mount = { stage, opts, refreshMotion: () => {}, destroy: vi.fn() };
    mounts.push(mount);
    setTimeout(() => opts.onPaint(!painterFails), 0);
    return mount;
  },
}));

import { presentPrologueEnding, warmEndingPicture } from '../src/ui/PrologueEnding.js';
import '../src/ui/HollowSunPicture.js'; // its chunk, here from the start: loading it is no fake time
import { PICTURE_WAIT_MS } from '../src/ui/openPicture.js';
import { BEATS } from '../src/art/keyart/hollowSunBeats.js';
import { prologueFinalNodeId } from '../src/engine/Prologue.js';
import { installFakeDom } from './helpers/fakeDom.js';
import { loadGameData } from './testData.js';

const gameData = {
  ...loadGameData(),
  dialogue: JSON.parse(readFileSync(new URL('../data/dialogue.json', import.meta.url), 'utf8')),
};
const READING_MS = 700; // a quick reader
const ARMY = ['Edric', 'Gaspar', 'Tamsin', 'Sera'];

let dom;
let images; // how the plates load: 'ok' | 'broken' | 'never'
let asked; // the plates asked for
let log; // what the player meets, in order: [ms, what]
const q = (selector) => dom.doc.querySelector(selector);
const note = (what) => log.push([Math.round(performance.now()), what]);
const timeOf = (what) => log.find(([, w]) => w === what)?.[0];
const order = () => log.map(([, w]) => w);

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
  images = 'ok';
  painterFails = false;
  asked = [];
  log = [];
  mounts.length = 0;
  vi.stubGlobal(
    'Image',
    class {
      set src(url) {
        asked.push(url.match(/([\w-]+)\.png/)[1]);
      }
      decode() {
        if (images === 'never') return new Promise(() => {});
        return images === 'ok' ? Promise.resolve() : Promise.reject(new Error('404'));
      }
    },
  );
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

/** `read(line, i)`: what the player does with a line; 'skip' leaves the rest of its scene. */
function makeScene({
  army = ARMY,
  won = true,
  reduceMotion = false,
  seen = false,
  read = () => {},
} = {}) {
  // prettier-ignore
  const id = prologueFinalNodeId(gameData.prologue);
  const audio = {
    playMusic: vi.fn(async () => {}),
    playStinger: vi.fn(async (name) => note(`cue ${name}`)),
    playSFX: vi.fn((name) => note(name)),
    preloadStingers: vi.fn(),
  };
  return {
    audio,
    gameData,
    sys: { isActive: () => true },
    events: { once() {}, off() {} },
    textures: { exists: () => false },
    shakeScreen: vi.fn(),
    runManager: {
      roster: army.map((name) => ({ name, isLord: true, isCommander: name === 'Edric' })),
      nodeMap: { nodes: [{ id, completed: won }] },
    },
    registry: {
      get: (key) =>
        key === 'audio'
          ? audio
          : key === 'settings'
            ? { getReduceMotion: () => reduceMotion, getBattleSpeed: () => 'normal' }
            : null,
    },
    dialogueOverlay: {
      async showSequence(entries, { beforeLine } = {}) {
        if (seen) return;
        for (let i = 0; i < entries.length; i++) {
          await beforeLine?.(i);
          expect(q('.ce-picture-layer.is-blocking'), entries[i].line).toBeNull();
          note(entries[i].line);
          const answer = read(entries[i].line, i);
          await new Promise((resolve) => setTimeout(resolve, READING_MS));
          if (answer === 'skip') return;
        }
      },
    },
  };
}
async function play(scene, ms = 60_000) {
  let done = false;
  let drop = null;
  void presentPrologueEnding(scene).then((fn) => {
    drop = fn;
    done = true;
  });
  for (let left = ms; left > 0 && !done; left -= 50) await vi.advanceTimersByTimeAsync(50);
  expect(done, 'the ending ended').toBe(true);
  return drop;
}
const tap = () =>
  q('.ce-picture-layer').dispatchEvent(
    new dom.FakeEvent('pointerdown', { button: 0, pointerId: 1 }),
  );
const HOLLOW = 'The Hollow Sun. Under the stones, what they fed is turning over.';
const EATEN = 'The sun. Something is eating the sun.';
const LAST = 'Then this time we go. Hold on to me. I can take us back to the night before.';

describe('the ending over its living picture', () => {
  it('holds the sun going out and the week running back without words, each with its sound', async () => {
    const scene = makeScene({
      read: (line) => {
        if (line === LAST) expect(q('.ce-runend-word').textContent).toBe('THE THREAD BREAKS');
      },
    });
    const drop = await play(scene);
    // The picture stands until the first run has the screen, so nothing flashes between.
    expect(q('.ce-picture-layer')).not.toBeNull();
    // The picture stands for the drawn veil and the canvas shake.
    expect(q('.ce-hollow-sun')).toBeNull();
    expect(scene.shakeScreen).not.toHaveBeenCalled();
    expect(
      order().filter((w) => /^(cue|sfx)/.test(w) || [EATEN, HOLLOW, LAST].includes(w)),
    ).toEqual([
      // prettier-ignore
      'cue sealed', // PROLOGUE COMPLETE
      'sfx_quake', // "the ground is moving!"
      EATEN,
      'cue eclipse',
      'sfx_quake',
      HOLLOW,
      'sfx_quake', // the Marches come apart
      LAST,
      'cue rewind',
    ]);
    expect(timeOf(HOLLOW) - timeOf(EATEN) - READING_MS).toBeGreaterThanOrEqual(BEATS.hollow.hold);
    // Nothing is left behind.
    drop();
    expect(q('.ce-layer')).toBeNull();
    expect(mounts).toHaveLength(1);
    expect(mounts[0].destroy).toHaveBeenCalled();
  });

  it('the cues are decoded ahead, in the key of the ending’s own track', async () => {
    const scene = makeScene();
    await play(scene);
    expect(scene.audio.preloadStingers).toHaveBeenCalledWith(['eclipse', 'rewind'], expect.any(String)); // prettier-ignore
  });

  it('a tap passes a wordless moment, and its sounds with it', async () => {
    let done = false;
    const scene = makeScene();
    void presentPrologueEnding(scene).then(() => (done = true));
    // The nights at the gate, the rest of the week, then the sun going out.
    for (const next of [/^Three villages/, /^Edric\. Look east/, HOLLOW]) {
      for (let i = 0; i < 400 && !q('.ce-picture-layer.is-blocking'); i++)
        await vi.advanceTimersByTimeAsync(50);
      await vi.advanceTimersByTimeAsync(600); // past the press that closed the last line
      const heard = order().length;
      tap();
      await vi.advanceTimersByTimeAsync(20);
      // A tap that ends a scene's last moment: the next scene's line may be a beat away.
      for (let i = 0; i < 20 && order().length === heard; i++)
        await vi.advanceTimersByTimeAsync(50);
      expect(order()[heard]).toMatch(next);
    }
    for (let i = 0; i < 400 && !done; i++) await vi.advanceTimersByTimeAsync(50);
    expect(done).toBe(true);
    expect(order()).not.toContain('cue eclipse');
  });

  it('a hero who is not there leaves their moment to the next line', async () => {
    // A skip from the first chapter: Edric and the voice of Sera, no Tamsin to feel the ground.
    const scene = makeScene({ army: ['Edric'], won: false });
    await play(scene);
    expect(order().join()).not.toContain('the ground is moving');
    // The rumble comes with the line after hers.
    expect(Math.abs(timeOf('sfx_quake') - timeOf(EATEN))).toBeLessThan(20);
    expect(asked.sort()).toEqual(['apart', 'dawn', 'edric', 'hollow', 'pale-man']);
  });

  it('lines skipped or seen before still show the sun going out and the week coming back', async () => {
    for (const how of [{ read: () => 'skip' }, { seen: true }]) {
      log = [];
      await play(makeScene(how));
      const cues = order().filter((w) => /^cue/.test(w));
      expect(cues).toEqual(['cue sealed', 'cue eclipse', 'cue rewind']);
    }
  });

  it('says which day it is at the gate, and nothing of it after a skip', async () => {
    const days = async (how) => {
      const seen = [];
      const read = (line) => seen.push([q('.ce-caption')?.textContent ?? null, line]);
      (await play(makeScene({ ...how, read })))();
      return seen;
    };
    const won = await days({});
    const on = (line) => won.find(([, l]) => l === line)[0];
    expect(on('Now we wait here. Everyone who saw the banner knows where to find us.')).toBeNull();
    expect(on('Then we go out and meet the rest.')).toBe('Day three');
    expect(on(EATEN)).toBe('Day seven');
    expect(on(LAST)).toBeNull();
    expect((await days({ won: false })).every(([day]) => day === null)).toBe(true);
  });

  it('under Reduce motion each moment is a still, held shorter', async () => {
    let still = null;
    const scene = makeScene({
      reduceMotion: true,
      read: () => (still = mounts[0].opts.reducedMotion()),
    });
    await play(scene);
    const held = timeOf(HOLLOW) - timeOf(EATEN) - READING_MS;
    expect(held).toBeGreaterThanOrEqual(BEATS.hollow.still);
    expect(held).toBeLessThan(BEATS.hollow.hold);
    expect(still).toBe(true);
  });

  it('plates that fail or never come, or a painter that fails: the drawn veil, its cue and its shake, and on it goes', async () => {
    for (const how of ['broken', 'never', 'painter']) {
      painterFails = how === 'painter';
      images = painterFails ? 'ok' : how;
      log = [];
      const began = performance.now();
      let veiled = false;
      const scene = makeScene({
        read: (line) => {
          if (line === HOLLOW) veiled = Boolean(q('.ce-hollow-sun'));
        },
      });
      (await play(scene))();
      expect(log[0][0] - began, how).toBeLessThanOrEqual(PICTURE_WAIT_MS + 50);
      expect(veiled, how).toBe(true);
      expect(q('.ce-picture-layer'), how).toBeNull();
      expect(scene.shakeScreen, how).toHaveBeenCalledTimes(1);
      expect(order().filter((w) => /^cue/.test(w)), how).toEqual(['cue sealed', 'cue eclipse', 'cue rewind']); // prettier-ignore
    }
    expect(mounts).toHaveLength(1); // the painter's
  });

  it('winning the last chapter fetches this army’s plates ahead, and only those', async () => {
    warmEndingPicture(makeScene({ army: ['Edric', 'Sera'] }));
    await vi.dynamicImportSettled();
    expect(asked.sort()).toEqual(['apart', 'dawn', 'edric', 'hollow', 'pale-man', 'sera']);
  });
});
