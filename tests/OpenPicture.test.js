// Getting a living picture up in time (ui/openPicture.js), and what is timed while the player is
// away (utils/foregroundClock.js).
//
// Ways this can fail, a test each:
//   1. the picture's own code never arrives and its scene waits for ever (the deadline once
//      began after the import; the real ending: PictureCodeStalled.test.js);
//   2. code or a picture that arrives too late is put up over the scene that went on;
//   3. a player who leaves the app in the middle of a moment comes back to a picture that is
//      over, sounds that all played at once, or a hold that ended (or has yet to begin).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../src/art/keyart/keyArtBackdrop.js', async (original) => ({
  ...(await original()),
  mountKeyArtBackdrop: (stage, opts) => {
    setTimeout(() => opts.onPaint(true), 0);
    return { refreshMotion() {}, resize() {}, destroy() {} };
  },
}));

import { CeremonyController } from '../src/ui/CeremonyController.js';
import { EyePicture, MirrorPicture } from '../src/ui/bossPictureKinds.js';
import { HollowSunPicture } from '../src/ui/HollowSunPicture.js';
import { PICTURE_WAIT_MS, openPictureInTime } from '../src/ui/openPicture.js';
import { EYE_BEATS } from '../src/art/keyart/eyeBeats.js';
import { MIRROR_BEATS } from '../src/art/keyart/mirrorBeats.js';
import { BEATS } from '../src/art/keyart/hollowSunBeats.js';
import { ForegroundClock } from '../src/utils/foregroundClock.js';
import { installFakeDom } from './helpers/fakeDom.js';

let dom;
let heard; // [ms on the player's clock, sound]
let away; // ms spent in another app so far
const seenMs = () => performance.now() - away;

beforeEach(() => {
  vi.useFakeTimers();
  dom = installFakeDom(vi);
  dom.doc.documentElement = { clientWidth: 390, clientHeight: 844 };
  dom.doc.hidden = false;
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
  vi.stubGlobal('Image', class { decode() { return Promise.resolve(); } }); // prettier-ignore
  heard = [];
  away = 0;
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function setHidden(hidden) {
  dom.doc.hidden = hidden;
  dom.doc._fire(new dom.FakeEvent('visibilitychange'), false);
}
async function leaveFor(ms) {
  setHidden(true);
  await vi.advanceTimersByTimeAsync(ms);
  away += ms;
  setHidden(false);
}
function makeScene(extra = {}) {
  const note = (name) => heard.push([Math.round(seenMs()), name]);
  const audio = {
    playMusic: async () => {},
    playStinger: async (name) => note(name),
    playSFX: note,
    preloadStingers() {},
  };
  const settings = { getReduceMotion: () => false, getBattleSpeed: () => 'normal' };
  return {
    sys: { isActive: () => true },
    // Phaser's own clock counts on while the page is hidden, as a timeout does.
    time: { timeScale: 1, delayedCall: (ms, run) => setTimeout(run, ms) },
    events: { once() {}, on() {}, off() {} },
    textures: { exists: () => false },
    registry: { get: (key) => ({ audio, settings })[key] ?? null },
    ...extra,
  };
}

describe('a picture in time', () => {
  const fakePicture = ({ opens = 0 } = {}) => ({
    open: vi.fn(() => new Promise((resolve) => setTimeout(() => resolve({}), opens))),
    destroy: vi.fn(),
  });
  const answerOf = (promise) => {
    const box = { value: undefined };
    void promise.then((value) => (box.value = value));
    return box;
  };

  it('its code counts too: a chunk that never comes is given up on, and is unwanted later', async () => {
    let arrive;
    const make = vi.fn();
    const answer = answerOf(openPictureInTime(() => new Promise((r) => (arrive = r)), make));
    await vi.advanceTimersByTimeAsync(PICTURE_WAIT_MS - 10);
    expect(answer.value).toBeUndefined();
    await vi.advanceTimersByTimeAsync(20);
    expect(answer.value).toBeNull();
    arrive({});
    await vi.advanceTimersByTimeAsync(10);
    expect(make).not.toHaveBeenCalled();
  });

  it('one deadline for all of it: slow code leaves less for the rest', async () => {
    const picture = fakePicture({ opens: 1500 });
    const load = (ms) => () => new Promise((r) => setTimeout(() => r({}), ms));
    const slow = answerOf(openPictureInTime(load(1500), () => picture));
    await vi.advanceTimersByTimeAsync(PICTURE_WAIT_MS + 10);
    expect(slow.value).toBeNull();
    expect(picture.destroy).toHaveBeenCalled();

    const quick = fakePicture({ opens: 500 });
    const answer = answerOf(openPictureInTime(load(500), () => quick));
    await vi.advanceTimersByTimeAsync(PICTURE_WAIT_MS * 2);
    expect(answer.value).toBe(quick);
    expect(quick.destroy).not.toHaveBeenCalled();
  });

  it('code or a picture that fails, or a scene that moved on: null at once', async () => {
    const broken = { ...fakePicture(), open: vi.fn(async () => { throw new Error('x'); }) }; // prettier-ignore
    const ways = [
      openPictureInTime(() => Promise.reject(new Error('404')), vi.fn()),
      openPictureInTime(async () => ({}), () => { throw new Error('x'); }), // prettier-ignore
      openPictureInTime(async () => ({}), () => null), // prettier-ignore
      openPictureInTime(async () => ({}), () => broken), // prettier-ignore
    ].map(answerOf);
    await vi.advanceTimersByTimeAsync(10);
    expect(ways.map((w) => w.value)).toEqual([null, null, null, null]);
    expect(broken.destroy).toHaveBeenCalled();
  });
});

describe('a player who leaves in the middle of a moment', () => {
  const pictures = {
    mirrors: (scene) => new MirrorPicture(scene, new CeremonyController(scene)),
    fallen: (scene) => new MirrorPicture(scene, new CeremonyController(scene), { fallen: true }),
    eye: (scene) => new EyePicture(scene, new CeremonyController(scene)),
    sun: (scene) =>
      new HollowSunPicture(scene, new CeremonyController(scene), { army: ['Tamsin'] }),
  };
  const held = (beats) => Object.keys(beats).filter((name) => beats[name].hold);
  const moments = [
    ...['enter'].map((beat) => ['mirrors', beat, MIRROR_BEATS[beat]]),
    ...['shatter', 'lastDay', 'lastDoor'].map((beat) => ['fallen', beat, MIRROR_BEATS[beat]]),
    ...['wake'].map((beat) => ['eye', beat, EYE_BEATS[beat]]),
    ...held(BEATS).map((beat) => ['sun', beat, BEATS[beat]]),
  ];

  /** Play the moment, leaving for a minute `at` ms in (never, when null); what the player met. */
  async function watch(kind, beat, at) {
    heard = [];
    away = 0;
    const picture = pictures[kind](makeScene());
    const opening = picture.open();
    await vi.advanceTimersByTimeAsync(50);
    expect(await opening).not.toBeNull();
    const from = seenMs();
    let ended = null;
    void picture.play(beat).then(() => (ended = seenMs() - from));
    const frames = [];
    for (let ms = 0; ms < 12_000 && ended === null; ms += 100) {
      if (ms === at) {
        const before = picture.player.state();
        const sounds = heard.length;
        await leaveFor(60_000);
        expect(picture.player.state(), `${beat}: the picture waited`).toEqual(before);
        expect(heard, `${beat}: nothing sounded meanwhile`).toHaveLength(sounds);
        expect(ended, `${beat}: the moment is not over`).toBeNull();
      }
      await vi.advanceTimersByTimeAsync(100);
      frames.push(picture.player.state());
    }
    picture.destroy();
    return { ended, frames, heard: heard.map(([ms, name]) => [Math.round(ms - from), name]) };
  }

  it.each(moments)('%s, %s: it goes on where it was left', async (kind, name, beat) => {
    const whole = await watch(kind, name, null);
    expect(whole.ended).toBeGreaterThanOrEqual(beat.hold);
    for (const share of [0.1, 0.45, 0.8]) {
      const left = await watch(kind, name, Math.round((beat.hold * share) / 100) * 100);
      expect(left, `left at ${share}`).toEqual(whole);
    }
  });

  it('a clock begun while hidden stands still, and a destroyed one lets go of its waits', async () => {
    dom.doc.hidden = true;
    const clock = new ForegroundClock();
    const ran = vi.fn();
    clock.at(100, ran);
    await vi.advanceTimersByTimeAsync(1000);
    expect([clock.now(), ran.mock.calls.length]).toEqual([0, 0]);
    setHidden(false);
    await vi.advanceTimersByTimeAsync(100);
    expect(ran).toHaveBeenCalledTimes(1);
    const drop = clock.at(50, ran);
    drop();
    const waiting = clock.wait(5000);
    clock.destroy();
    expect(await waiting).toBe('cancelled');
    expect(await clock.wait(10)).toBe('cancelled');
    await vi.advanceTimersByTimeAsync(1000);
    expect(ran).toHaveBeenCalledTimes(1);
  });
});
