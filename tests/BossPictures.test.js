// The living pictures around a boss battle (ui/BossPictures.js): when each is shown, what is
// said over it and what becomes of it. The real pictures, ceremonies and beats on a fake page;
// only the painter's canvas, the images and the dialogue box are stand-ins. What they paint:
// BossPicturePainters.test.js; the real battle around them: e2e/boss-pictures.spec.js.
//
// Ways this can fail, a test each:
//   1. a boss without a picture, a battle that teaches, or a page with no DOM waits for one;
//   2. it plays again on a resume, on the way back from the Roster, or once its lines are known;
//   3. plates that fail or never come hold the battle, or leave it with neither picture nor card;
//   4. a save that has met him sees the long version for ever, or a new one the short;
//   5. the "..." stands over an eye that is there to see, or goes missing where no eye is seen,
//      or the save forgets which exchange it heard;
//   6. his last words are lost, said before the mirrors break, or twice; the wrong road's light;
//   7. a picture is left over the route map, or taken down before the run's end card has the screen;
//   8. a battle that ended while its picture loaded still gets one;
//   9. the boss's card brings its bust and its map frame along over the picture;
//  10. a painter that fails, at its first frame or later, or never draws one, takes the card away;
//  11. the screen's own plates are not fetched ahead, or both sizes are waited for.
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mounts = [];
let painter; // how the backdrop's painter does: 'ok' | 'fails' | 'silent' (no frame ever)
vi.mock('../src/art/keyart/keyArtBackdrop.js', async (original) => ({
  ...(await original()),
  mountKeyArtBackdrop: (stage, opts) => {
    const mount = { stage, opts, refreshMotion: vi.fn(), resize: vi.fn(), destroy: vi.fn() };
    mounts.push(mount);
    if (painter !== 'silent') setTimeout(() => opts.onPaint(painter === 'ok'), 0);
    return mount;
  },
}));

import {
  bossLinesKey,
  dropBossPicture,
  openBossPicture,
  presentBossFall,
  warmBossPicture,
  withoutSilence,
} from '../src/ui/BossPictures.js';
import '../src/ui/bossPictureKinds.js'; // its chunk, here from the start: loading it is no fake time
import { CeremonyController } from '../src/ui/CeremonyController.js';
import { PICTURE_WAIT_MS } from '../src/ui/openPicture.js';
import { MIRROR_BEATS } from '../src/art/keyart/mirrorBeats.js';
import { EYE_BEATS } from '../src/art/keyart/eyeBeats.js';
import { installFakeDom } from './helpers/fakeDom.js';
import { loadGameData } from './testData.js';

const gameData = {
  ...loadGameData(),
  dialogue: JSON.parse(readFileSync(new URL('../data/dialogue.json', import.meta.url), 'utf8')),
};
const READING_MS = 700;
const HE = 'The Lieutenant';
const IT = 'The Entity';
const FINALE = { act: 'finalBoss', bossRole: 'finale' };
const GATE = { act: 'finalBoss', bossRole: 'gate' };
const LAST_WORDS = [{ speaker: HE, line: 'Last words.' }];

let dom;
let images; // how the plates load: 'ok' | 'broken' | 'never'
let asked; // the plates asked for
let log; // what the player meets, in order: [ms, what]
const q = (selector) => dom.doc.querySelector(selector);
const note = (what) => log.push([Math.round(performance.now()), what]);
const order = () => log.map(([, what]) => what);
const timeOf = (what) => log.find(([, w]) => w === what)?.[0];

function page({ width = 390, height = 844 } = {}) {
  dom = installFakeDom(vi);
  dom.doc.documentElement = { clientWidth: width, clientHeight: height };
  vi.stubGlobal('devicePixelRatio', 3);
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
}

beforeEach(() => {
  vi.useFakeTimers();
  page();
  images = 'ok';
  painter = 'ok';
  asked = [];
  log = [];
  mounts.length = 0;
  vi.stubGlobal(
    'Image',
    class {
      set src(url) {
        asked.push(url.match(/moments\/([\w-]+\/[\w-]+)\.png/)[1]);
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

function makeScene({
  boss = HE,
  battleParams = FINALE,
  slain = 0, // how often this save has slain the boss,
  fellTo = 0, // and fallen to it
  shown = [],
  runComplete = false,
  reduceMotion = false,
  ...extra
} = {}) {
  const known = new Set(shown);
  const settings = { getReduceMotion: () => reduceMotion, getBattleSpeed: () => 'normal' };
  const meta = {
    getBossSlainCount: (name) => (name === boss ? slain : 0),
    getDefeatedByCount: (name) => (name === boss ? fellTo : 0),
  };
  const audio = {
    playStinger: vi.fn(async (name) => note(`cue ${name}`)),
    stopStingers: vi.fn(),
    playSFX: vi.fn((name) => note(name)),
    duckMusic: vi.fn((level) => note(`music ${level}`)),
  };
  const leaving = new Set(); // what waits on the scene's shutdown
  const scene = {
    audio,
    gameData,
    isBoss: true,
    battleParams,
    _bossName: boss,
    _battleSession: 1,
    sys: { isActive: () => true },
    time: { timeScale: 1, delayedCall: (ms, run) => setTimeout(run, ms) },
    events: {
      once: (name, run) => name === 'shutdown' && leaving.add(run),
      on() {},
      off: (name, run) => leaving.delete(run),
    },
    textures: { exists: () => false },
    registry: { get: (key) => ({ audio, settings, meta })[key] ?? null },
    runManager: {
      nodeMap: { nodes: [] },
      roster: [{ name: 'Edric', isLord: true, isCommander: true }],
      hasShownDialogue: (key) => known.has(key),
      isRunComplete: () => runComplete,
    },
    _getCeremonies() {
      return (this._ceremonies ||= new CeremonyController(this));
    },
    async _showStoryDialogueOnce(key, entries) {
      if (known.has(key)) return;
      known.add(key);
      for (const { line } of entries) {
        expect(q('.ce-picture-layer.is-blocking'), line).toBeNull();
        note(line);
        await new Promise((resolve) => setTimeout(resolve, READING_MS));
      }
    },
    leave: () => [...leaving].forEach((run) => run()),
    ...extra,
  };
  return scene;
}
/** Let a promise come to its end, `ms` at most; its value. */
async function settle(promise, ms = 30_000) {
  let done = null;
  promise.then((value) => (done = { value }));
  await vi.dynamicImportSettled();
  for (let left = ms; left > 0 && !done; left -= 50) await vi.advanceTimersByTimeAsync(50);
  expect(done, 'it ended').not.toBeNull();
  return done.value;
}
const open = (scene) => settle(openBossPicture(scene));
const fall = (scene, o = {}) =>
  settle(presentBossFall(scene, { bossName: HE, entries: LAST_WORDS, ...o }));
/** How long the wordless moment held the screen. */
async function heldFor(scene) {
  const from = performance.now();
  const picture = await open(scene);
  return { picture, ms: performance.now() - from };
}

describe('before the battle', () => {
  it('only the Lieutenant and the thing below have a picture, and only in a battle of a run', async () => {
    const none = [
      makeScene({ boss: 'Warchief' }),
      makeScene({ isBoss: false }), // seated off a boss node
      makeScene({ runManager: null }),
      makeScene({ battleParams: { ...FINALE, prologueChapter: 'p4' } }),
    ];
    for (const scene of none) {
      expect(await settle(openBossPicture(scene), 100)).toBeNull();
      warmBossPicture(scene);
    }
    await vi.dynamicImportSettled();
    expect(asked).toEqual([]);
    vi.stubGlobal('document', undefined);
    expect(await settle(openBossPicture(makeScene()), 100)).toBeNull();
    page();
    for (const boss of [HE, IT]) expect(await open(makeScene({ boss })), boss).not.toBeNull();
  });

  it('is seen once: not on a resume, back from the Roster, or when his lines are known', async () => {
    const again = [
      { _resumeCheckpoint: { turnNumber: 3 } },
      { _formationReturn: true },
      { shown: [bossLinesKey(HE)] },
    ];
    for (const extra of again)
      expect(await settle(openBossPicture(makeScene(extra)), 100)).toBeNull();
    expect(mounts).toHaveLength(0);
  });

  it('holds its moment without words, then stays under the lines until closed', async () => {
    const scene = makeScene();
    const { picture, ms } = await heldFor(scene);
    expect(ms).toBeGreaterThanOrEqual(MIRROR_BEATS.enter.hold);
    expect(ms).toBeLessThan(MIRROR_BEATS.enter.hold + 300);
    expect(order().filter((w) => w.startsWith('sfx'))).toEqual([
      'sfx_mirror_stir',
      'sfx_cloak_turn',
    ]);
    // The theme gives way to it and is back before he speaks.
    expect(order().filter((w) => w.startsWith('music'))).toEqual(['music 0.22', 'music 1']);
    expect(q('.ce-picture-layer--mirrors')).not.toBeNull();
    expect(scene._ceremonies.isBlocking()).toBe(false);
    await settle(picture.close());
    expect(q('.ce-picture-layer')).toBeNull();
    expect(mounts[0].destroy).toHaveBeenCalled();
  });

  it('a tap passes the moment, and its sounds with it', async () => {
    const scene = makeScene();
    let up = null;
    void openBossPicture(scene).then((picture) => (up = picture));
    await vi.dynamicImportSettled();
    for (let i = 0; i < 40 && !q('.ce-picture-layer.is-blocking'); i++)
      await vi.advanceTimersByTimeAsync(50);
    await vi.advanceTimersByTimeAsync(700);
    q('.ce-picture-layer').dispatchEvent(
      new dom.FakeEvent('pointerdown', { button: 0, pointerId: 1 }),
    );
    await vi.advanceTimersByTimeAsync(20);
    expect(up).not.toBeNull();
    await vi.advanceTimersByTimeAsync(9000);
    expect(order().filter((w) => w.startsWith('sfx'))).toEqual([]);
  });

  it('a save that has met them sees the short version; under Reduce motion it is a still', async () => {
    for (const [boss, told, again] of [
      [HE, MIRROR_BEATS.enter, MIRROR_BEATS.enterAgain],
      [IT, EYE_BEATS.wake, EYE_BEATS.again],
    ]) {
      const about = (ms) => [ms - 1, ms + 300];
      for (const [o, ms] of [
        [{ slain: 0 }, told.hold],
        [{ slain: 2 }, again.hold],
        [{ fellTo: 1 }, again.hold],
        [{ reduceMotion: true }, told.still],
      ]) {
        const held = (await heldFor(makeScene({ boss, ...o }))).ms;
        expect(held, `${boss} ${JSON.stringify(o)}`).toBeGreaterThan(about(ms)[0]);
        expect(held, `${boss} ${JSON.stringify(o)}`).toBeLessThan(about(ms)[1]);
      }
    }
  });

  it('plates that fail or never come: no picture, nothing left behind, and soon', async () => {
    for (const how of ['broken', 'never']) {
      images = how;
      const { picture, ms } = await heldFor(makeScene());
      expect(picture, how).toBeNull();
      expect(ms, how).toBeLessThanOrEqual(PICTURE_WAIT_MS + 100);
      expect(q('.ce-layer'), how).toBeNull();
    }
    expect(order()).toEqual([]);
  });

  it('a painter that fails or never draws a frame: no picture, so his card is shown', async () => {
    for (const how of ['fails', 'silent'])
      for (const boss of [HE, IT]) {
        painter = how;
        const { picture, ms } = await heldFor(makeScene({ boss }));
        expect(picture, `${boss} ${how}`).toBeNull();
        expect(ms, `${boss} ${how}`).toBeLessThanOrEqual(PICTURE_WAIT_MS + 100);
        expect(q('.ce-layer'), `${boss} ${how}`).toBeNull();
      }
    expect(order().filter((w) => !w.startsWith('music'))).toEqual([]);
  });

  it('a painter that fails during the moment: the picture is no card any more', async () => {
    let up;
    void openBossPicture(makeScene({ boss: IT })).then((picture) => (up = picture));
    await vi.dynamicImportSettled();
    for (let i = 0; i < 40 && !q('.ce-picture-layer.is-blocking'); i++)
      await vi.advanceTimersByTimeAsync(50);
    mounts[0].opts.onPaint(false);
    await vi.advanceTimersByTimeAsync(EYE_BEATS.wake.hold + 100);
    expect(up).toBeNull();
    expect(q('.ce-layer')).toBeNull();
  });

  it('a phone turned as it loads gets the picture once the other size is here', async () => {
    painter = 'silent';
    const slow = [];
    const Plate = globalThis.Image;
    vi.stubGlobal('Image', class extends Plate {
      set src(url) {
        super.src = url;
        this.wide = url.includes('wide');
      }
      decode() {
        return this.wide ? new Promise((resolve) => slow.push(resolve)) : super.decode();
      }
    }); // prettier-ignore
    let up;
    void openBossPicture(makeScene()).then((picture) => (up = picture));
    await vi.dynamicImportSettled();
    for (let i = 0; i < 40 && !mounts.length; i++) await vi.advanceTimersByTimeAsync(10);
    const [mount] = mounts;
    mount.opts.onPaint(false); // upright plates, a sideways box
    await vi.advanceTimersByTimeAsync(200);
    expect(up).toBeUndefined();
    mount.resize.mockImplementation(() => mount.opts.onPaint(true));
    slow.forEach((arrive) => arrive());
    await vi.advanceTimersByTimeAsync(100);
    expect(q('.ce-picture-layer.is-blocking')).not.toBeNull();
  });

  it('a battle left while the picture loads never gets it; one left under it takes it along', async () => {
    images = 'never';
    const gone = makeScene();
    let answer;
    void openBossPicture(gone).then((picture) => (answer = picture));
    await vi.dynamicImportSettled();
    await vi.advanceTimersByTimeAsync(300);
    gone._battleSession = 2;
    await vi.advanceTimersByTimeAsync(PICTURE_WAIT_MS + 100);
    expect(answer).toBeNull();
    expect(mounts).toHaveLength(0);

    images = 'ok';
    const scene = makeScene();
    await open(scene);
    scene.leave();
    expect(q('.ce-picture-layer')).toBeNull();
    expect(mounts[0].destroy).toHaveBeenCalled();
  });

  it('the eye stands for its card and its silence; his own words are all said', async () => {
    const lines = [
      { speaker: '', line: '...', lineKey: 'k1' },
      { speaker: 'Edric', line: 'It sees us.' },
    ];
    const eye = await open(makeScene({ boss: IT }));
    expect(eye.isCard).toBe(true);
    // The exchange is remembered by its first entry's key: it moves to the first line said.
    expect(eye.linesOver(lines)).toEqual([
      { speaker: 'Edric', line: 'It sees us.', lineKey: 'k1' },
    ]);
    const he = await open(makeScene());
    expect(he.isCard).toBe(false);
    expect(he.linesOver(lines)).toBe(lines);
  });

  it('only silence is dropped, and never the last thing said', () => {
    const spoken = [{ speaker: IT, line: 'Again.' }, { speaker: 'Edric', line: 'Yes.' }]; // prettier-ignore
    for (const entries of [spoken, [{ line: '...' }], [], null])
      expect(withoutSilence(entries)).toBe(entries);
    // Every way the game opens on it begins with that silence, whoever leads.
    const { preBattle } = gameData.dialogue.bossEncounters[IT];
    for (const variant of preBattle.variants ?? [preBattle]) {
      const entries = variant.entries ?? variant;
      if (Array.isArray(entries) && entries.length > 1)
        expect(withoutSilence(entries).length).toBeLessThanOrEqual(entries.length);
    }
  });
});

describe('his card over the picture', () => {
  it('is its title: the whole screen, not the map’s frame', async () => {
    const scene = makeScene();
    const layers = [];
    const ceremonies = scene._getCeremonies();
    const make = ceremonies._open.bind(ceremonies);
    ceremonies._open = (o) => (layers.push(o), make(o));
    const card = () => settle(ceremonies.showBossIntro({ unit: { name: HE, isBoss: true }, actId: 'finalBoss' })); // prettier-ignore
    await card();
    const picture = await open(scene);
    await card();
    await settle(picture.close());
    await card();
    const frames = layers.filter((o) => /ce-boss-layer/.test(o.className)).map((o) => o.frame);
    expect(frames).toEqual(['map', 'screen', 'map']);
  });
});

describe('after his fall', () => {
  it('the mirrors break, he speaks, and the last one goes; then the picture leaves', async () => {
    const scene = makeScene({ battleParams: GATE });
    await fall(scene);
    const heard = order();
    const said = heard.indexOf('Last words.');
    expect(heard.filter((w) => w === 'Last words.')).toHaveLength(1);
    const breaks = heard
      .map((w, i) => (/^sfx_mirror_break/.test(w) ? i : -1))
      .filter((i) => i >= 0);
    expect(breaks).toHaveLength(7);
    expect(breaks.filter((i) => i < said)).toHaveLength(6);
    expect(heard[breaks[6]]).toBe('sfx_mirror_break_last');
    expect(timeOf('Last words.') - log[0][0]).toBeGreaterThanOrEqual(MIRROR_BEATS.shatter.hold);
    expect(q('.ce-picture-layer')).toBeNull();
    expect(scene._bossPicture).toBeUndefined();
    expect(heard.filter((w) => w.startsWith('music')).at(-1)).toBe('music 1');
  });

  it('behind the last mirror is daylight at the end of a road, and the way down at the gate', async () => {
    for (const [battleParams, plate, sound] of [
      [FINALE, 'day', 'sfx_mirror_day'],
      [GATE, 'door', 'sfx_mirror_door'],
    ]) {
      asked = [];
      log = [];
      await fall(makeScene({ battleParams }));
      expect(asked).toContain(`mirrors/tall-${plate}`);
      expect(asked.filter((name) => /day|door/.test(name)).every((n) => n.endsWith(plate))).toBe(true); // prettier-ignore
      expect(order().filter((w) => /^sfx_mirror_(day|door)/.test(w))).toEqual([sound]);
    }
  });

  it('a save that has slain him before sees it told faster', async () => {
    const time = async (again) => {
      const from = performance.now();
      await fall(makeScene({ battleParams: GATE }), { again });
      return performance.now() - from;
    };
    expect(await time(true)).toBeLessThan((await time(false)) * 0.65);
  });

  it('on a finished run the picture stays for the end card, until dropped or the scene is left', async () => {
    const scene = makeScene({ runComplete: true });
    await fall(scene);
    expect(q('.ce-picture-layer--mirrors')).not.toBeNull();
    dropBossPicture(scene);
    expect(q('.ce-picture-layer')).toBeNull();
    expect(scene._bossPicture).toBeNull();
    expect(() => dropBossPicture(scene)).not.toThrow();

    const left = makeScene({ runComplete: true });
    await fall(left);
    left.leave();
    expect(q('.ce-picture-layer')).toBeNull();
  });

  it('without a picture his last words are still said, once', async () => {
    images = 'broken';
    await fall(makeScene());
    expect(order()).toEqual(['Last words.']);
    // Another boss has none, and says his own at once.
    log = [];
    images = 'ok';
    await settle(
      presentBossFall(makeScene({ boss: 'Warchief' }), { bossName: 'Warchief', entries: LAST_WORDS }), // prettier-ignore
      READING_MS + 100,
    );
    expect(order()).toEqual(['Last words.']);
    // Said before (the win resumed after a crash): not again, and no picture for it.
    log = [];
    mounts.length = 0;
    await fall(makeScene({ shown: [`boss_defeat_${HE}`] }));
    expect(order()).toEqual([]);
    expect(mounts).toHaveLength(0);
  });

  it('a battle left as he speaks ends there', async () => {
    const scene = makeScene({ battleParams: GATE });
    const say = scene._showStoryDialogueOnce;
    scene._showStoryDialogueOnce = async function (...args) {
      await say.apply(this, args);
      this._battleSession = 2;
    };
    await fall(scene);
    expect(order()).not.toContain('sfx_mirror_break_last');
    expect(q('.ce-picture-layer')).toBeNull();
  });
});

describe('the plates', () => {
  it('are fetched ahead for this screen and this road only', async () => {
    warmBossPicture(makeScene({ battleParams: GATE }));
    await vi.dynamicImportSettled();
    const tall = (names) => names.map((name) => `mirrors/tall-${name}`);
    expect(asked).toEqual(tall(['whole', 'half', 'turned', 'broken', 'door', 'sword']));
    asked = [];
    vi.unstubAllGlobals();
    page({ width: 844, height: 390 });
    vi.stubGlobal('Image', class { set src(url) { asked.push(url.match(/moments\/([\w-]+\/[\w-]+)\.png/)[1]); } }); // prettier-ignore
    warmBossPicture(makeScene({ boss: IT }));
    await vi.dynamicImportSettled();
    expect(asked).toEqual(['shut', 'open', 'iris', 'stair'].map((name) => `eye/wide-${name}`));
  });

  it('the other size follows once the picture is up, for a phone turned meanwhile', async () => {
    const scene = makeScene();
    void openBossPicture(scene);
    await vi.dynamicImportSettled();
    for (let i = 0; i < 40 && !mounts.length; i++) await vi.advanceTimersByTimeAsync(20);
    expect(asked.filter((name) => name.includes('wide'))).toEqual(asked.slice(3));
    await vi.advanceTimersByTimeAsync(500);
    expect(asked.filter((name) => name.includes('wide'))).toHaveLength(3);
    expect(mounts[0].resize).toHaveBeenCalled();
  });
});
