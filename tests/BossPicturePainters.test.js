// The two living pictures around a boss battle, below the page: their beats
// (art/keyart/mirrorBeats.js, eyeBeats.js), painters (hallOfMirrors.js, eyeWakes.js) and
// plates (assets/ui/moments/mirrors, eye). How they are shown: BossPictures.test.js.
//
// Ways this can fail, a test each:
//   1. a beat moves a number no picture has, asks for a sound the game has not got, or is
//      still moving when the words come;
//   2. a player who taps through sees the picture jump, or ends somewhere a slow watcher does not;
//   3. the short version for a later visit ends on another picture than the long one;
//   4. a painter draws on Math.random (the battle stream), differs between two runs, leaves
//      holes, or moves under Reduce motion;
//   5. on some screen he, his reflection or the eye is off it, or under the dialogue;
//   6. his fall shows a mirror still whole, or the same light on every road;
//   7. a Rite that was broken wakes as much as one that was answered;
//   8. his sword is left standing in the last picture, jumps there, or leaves a mark behind;
//   9. a plate was rebuilt but not synced, or its size, colors or cache key no longer match.
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EASES, createPicturePlayer, lengthOf } from '../src/art/keyart/pictureBeats.js';
import { MIRROR_AFTER, MIRROR_BEATS, MIRROR_REST } from '../src/art/keyart/mirrorBeats.js';
import { EYE_BEATS, EYE_REST, eyeBeatsFor, eyeWakingFor } from '../src/art/keyart/eyeBeats.js';
import { createHallOfMirrors, hallLayout } from '../src/art/keyart/hallOfMirrors.js';
import { createEyeWakes, eyeLayout } from '../src/art/keyart/eyeWakes.js';
import { MIRROR_PLATES } from '../src/art/keyart/mirrorPlates.js';
import { EYE_PLATES } from '../src/art/keyart/eyePlates.js';
import { computeComposedFrame } from '../src/art/keyart/keyArtBackdrop.js';
import { PICTURE_FRAME, indexPixels } from '../src/ui/LivingPicture.js';
import { ALL_SFX } from '../src/utils/sfxConfig.js';
import { HAPTIC_KINDS } from '../src/utils/haptics.js';
import { decodePng } from '../tools/art/icons/lib/png.mjs';

const BOOKS = {
  mirrors: { beats: MIRROR_BEATS, rest: MIRROR_REST },
  eye: { beats: EYE_BEATS, rest: EYE_REST },
  'eye, broken': { beats: eyeBeatsFor('broken'), rest: EYE_REST },
};
/** The beats of each scene in the order it plays them, with where it starts. */
const SCENES = {
  before: { beats: MIRROR_BEATS, rest: MIRROR_REST, told: ['enter'], again: ['enterAgain'] },
  day: { beats: MIRROR_BEATS, rest: MIRROR_AFTER, told: ['shatter', 'lastDay'], again: ['shatterAgain', 'lastDayAgain'] }, // prettier-ignore
  door: { beats: MIRROR_BEATS, rest: MIRROR_AFTER, told: ['shatter', 'lastDoor'], again: ['shatterAgain', 'lastDoorAgain'] }, // prettier-ignore
  eye: { beats: EYE_BEATS, rest: EYE_REST, told: ['wake'], again: ['again'] },
};

/** A scene played to its end, or tapped on every `pace` ms; `watch` sees every 8 ms of it. */
function playThrough({ beats, rest }, names, { pace = Infinity, watch = () => {} } = {}) {
  let now = 0;
  const player = createPicturePlayer({ beats, rest, now: () => now });
  for (const name of names) {
    const beat = player.play(name);
    for (let left = Math.min(pace, beat.hold); left > 0; left -= 8) {
      watch(player.state(), name);
      now += 8;
    }
    if (pace < beat.hold) player.finish();
    watch(player.state(), name);
  }
  now += 30_000;
  return { ...player.state(), sinceCut: 0 };
}

describe('the beats', () => {
  it('move only what the picture reads, with sounds the game has, and are over when the words come', () => {
    for (const [book, { beats, rest }] of Object.entries(BOOKS))
      for (const [name, beat] of Object.entries(beats)) {
        const at = `${book}.${name}`;
        const started = {};
        for (const [key, to, after, over, ease] of beat.moves) {
          expect(Object.keys(rest), at).toContain(key);
          expect(Object.keys(EASES), at).toContain(ease);
          expect(Number.isFinite(to) && after >= 0 && over > 0, `${at}.${key}`).toBe(true);
          // The player drops a move that starts after a later one of the same number.
          expect(after, `${at}.${key} in order`).toBeGreaterThan(started[key] ?? -1);
          started[key] = after;
        }
        for (const [sfx, ms] of beat.sfx) {
          expect(ALL_SFX, at).toContain(sfx);
          expect(ms, `${at} ${sfx}`).toBeLessThan(beat.hold);
        }
        for (const [kind, ms] of beat.buzz) {
          expect(HAPTIC_KINDS, at).toContain(kind);
          expect(ms, `${at} ${kind}`).toBeLessThan(beat.hold);
        }
        expect(beat.hold, at).toBeGreaterThanOrEqual(lengthOf(beat));
        expect(beat.still > 0 && beat.still < beat.hold, `${at} still`).toBe(true);
      }
  });

  it('never jump, however fast the player taps, and end where a slow watcher ends', () => {
    // In 8 ms the quickest moves (a flash, a blow's shake, his turn) may take a big step.
    const SUDDEN = new Set(['stark', 'gone', 'beyond', 'quake', 'lookX', 'lookY']);
    for (const [scene, book] of Object.entries(SCENES)) {
      const slow = playThrough(book, book.told);
      for (const pace of [40, 300, 1100, 2600, 5000]) {
        let last = null;
        const jumps = [];
        const watch = (s, name) => {
          for (const key in book.rest)
            if (last && !SUDDEN.has(key) && Math.abs(s[key] - last[key]) > 0.26)
              jumps.push(`${name}: ${key} ${last[key]} -> ${s[key]}`);
          last = s;
        };
        expect(playThrough(book, book.told, { pace, watch }), `${scene} at ${pace}`).toEqual(slow);
        expect(jumps, `${scene} at ${pace}`).toEqual([]);
      }
    }
  });

  it('a later visit is shorter and ends on the same picture', () => {
    for (const [scene, book] of Object.entries(SCENES)) {
      expect(playThrough(book, book.again), scene).toEqual(playThrough(book, book.told));
      const length = (names) => names.reduce((sum, name) => sum + book.beats[name].hold, 0);
      expect(length(book.again), scene).toBeLessThan(length(book.told) * 0.65);
    }
  });

  it('his reflection turns before he does', () => {
    const turned = {};
    let now = 0;
    const watch = (s) => {
      now += 8;
      for (const key of ['big', 'man', 'inner', 'outer'])
        if (s[key] >= (key === 'big' || key === 'man' ? 2 : 1)) turned[key] ??= now;
    };
    for (const name of ['enter', 'enterAgain']) {
      now = 0;
      for (const key in turned) delete turned[key];
      playThrough(SCENES.before, [name], { watch });
      expect(turned.big, name).toBeLessThan(turned.man - 400);
      expect(turned.man, name).toBeLessThan(turned.inner);
      expect(turned.inner, name).toBeLessThan(turned.outer);
    }
  });

  it('few eyes are heard where few open', () => {
    const heard = (band) => eyeBeatsFor(band).wake.sfx.map(([name]) => name);
    expect(heard('broken')).toContain('sfx_eyes_few');
    expect(heard('broken')).not.toContain('sfx_eyes_open');
    for (const band of ['spoken', 'answered', null]) expect(heard(band)).toContain('sfx_eyes_open');
  });
});

// ── Plates ─────────────────────────────────────────────────────────────────
const MIRROR_NAMES = MIRROR_PLATES.names;
const EYE_NAMES = ['shut', 'open', 'iris', 'stair'];
const PLATES = {
  mirrors: { info: MIRROR_PLATES, names: MIRROR_NAMES, budget: 620, size: (set, name) => MIRROR_PLATES[name]?.[set] ?? { w: MIRROR_PLATES.sizes[set], h: MIRROR_PLATES.sizes[set] } }, // prettier-ignore
  eye: { info: EYE_PLATES, names: EYE_NAMES, budget: 320, size: (set, name) => EYE_PLATES[set][name] }, // prettier-ignore
};
const decoded = new Map();
function png(folder, file) {
  const path = `assets/ui/moments/${folder}/${file}.png`;
  if (!decoded.has(path)) {
    const bytes = readFileSync(path);
    decoded.set(path, { bytes, ...decodePng(bytes) });
  }
  return decoded.get(path);
}

describe('the plates', () => {
  it('are synced, sized and colored as their modules say, and small', () => {
    for (const [folder, { info, names, size, budget }] of Object.entries(PLATES)) {
      const files = readdirSync(`assets/ui/moments/${folder}`).sort();
      expect(files).toEqual(['tall', 'wide'].flatMap((s) => names.map((n) => `${s}-${n}.png`)).sort()); // prettier-ignore
      const digest = createHash('sha256');
      const known = new Set(info.palette.map((hex) => parseInt(hex.slice(1), 16)));
      let bytes = 0;
      for (const file of files) {
        const [set, name] = file.replace('.png', '').split('-');
        const plate = png(folder, `${set}-${name}`);
        const copy = readFileSync(`public/assets/ui/moments/${folder}/${file}`);
        expect(copy.equals(plate.bytes), `${folder}/${file} (sync-assets)`).toBe(true);
        bytes += plate.bytes.length;
        digest.update(plate.bytes);
        const { w, h } = size(set, name);
        expect([plate.width, plate.height], file).toEqual([w, h]);
        const stray = new Set();
        for (let i = 0; i < plate.rgba.length; i += 4) {
          if (plate.rgba[i + 3] === 0) continue;
          const c = (plate.rgba[i] << 16) | (plate.rgba[i + 1] << 8) | plate.rgba[i + 2];
          if (!known.has(c)) stray.add(c);
        }
        expect([...stray], file).toEqual([]);
      }
      expect(bytes, folder).toBeLessThan(budget * 1024);
      // The URLs' cache key: a rebuilt plate is never an old one's stale copy.
      expect(digest.digest('hex').slice(0, 8), folder).toBe(info.version);
    }
  });
});

// ── Painters ───────────────────────────────────────────────────────────────
const indexed = new Map();
function plate(folder, file) {
  const key = `${folder}/${file}`;
  if (!indexed.has(key)) {
    const { width: w, height: h, rgba } = png(folder, file);
    indexed.set(key, { w, h, px: indexPixels(rgba, PLATES[folder].info.palette) });
  }
  return indexed.get(key);
}
const platesFor = (folder, set) => ({
  info: PLATES[folder].info,
  [set]: Object.fromEntries(PLATES[folder].names.map((n) => [n, plate(folder, `${set}-${n}`)])),
});
/** Screens as they are held, in the picture's own pixels. */
const SCREENS = [
  [390, 844, 3],
  [844, 390, 3],
  [375, 667, 2],
  [667, 375, 2],
  [320, 568, 2],
  [768, 1024, 2],
  [1024, 768, 2],
  [640, 480, 1],
  [1280, 800, 1],
  [1920, 1080, 1],
  [2560, 1080, 1],
].map(([width, height, dpr]) => {
  const { cw, ch } = computeComposedFrame({ width, height, dpr, ...PICTURE_FRAME });
  return { name: `${width}x${height}`, w: cw, h: ch };
});
const PHONE = SCREENS[0];
const SIDEWAYS = SCREENS[1];

let shown; // what the painter put on its canvas, and where that landed on the screen
beforeEach(() => {
  vi.stubGlobal('document', {
    createElement: () => ({
      getContext: () => ({
        createImageData: (w, h) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }), // prettier-ignore
        putImageData: (image) => (shown = { image, x: 0, y: 0 }),
      }),
    }),
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});
const screen = {
  drawImage: (_canvas, x, y) => {
    if (Number.isFinite(x)) Object.assign(shown, { x, y });
  },
};

const PAINTERS = {
  mirrors: (box, { noSword = false, ...o }) => {
    const { set } = hallLayout(box.w, box.h, MIRROR_PLATES.sizes);
    const plates = platesFor('mirrors', set);
    if (noSword) plates[set].sword = null;
    return createHallOfMirrors({ width: box.w, height: box.h, plates, ...o });
  },
  eye: (box, { band = 'spoken', ...o }) => {
    const { set } = eyeLayout(box.w, box.h, EYE_PLATES);
    return createEyeWakes({ width: box.w, height: box.h, plates: platesFor('eye', set), waking: eyeWakingFor(band), ...o }); // prettier-ignore
  },
};
/**
 * A painter for one screen: `(state, ms) => picture`. Most of a picture's time is setting
 * its painter up, so the last few are kept, as a scene keeps its own through all its beats
 * (the first test of the painters shows that a picture never depends on the one before).
 */
const kept = new Map();
function painterFor(kind, { box = PHONE, still = false, ...o } = {}) {
  const key = JSON.stringify([kind, box.name, still, o]);
  if (!kept.has(key)) {
    if (kept.size >= 12) kept.delete(kept.keys().next().value);
    kept.set(key, newPainter(kind, box, still, o));
  }
  return kept.get(key);
}
function newPainter(kind, box, still, o) {
  let state = null;
  const scene = PAINTERS[kind](box, { state: () => state, reducedMotion: still, ...o });
  return (now, ms) => {
    state = now;
    scene.render(screen, ms);
    return look(box);
  };
}
/** One moment on one screen, as pixels: `at(x, y)` is a screen pixel's [r, g, b, a]. */
const paint = (kind, state, { ms = 4000, ...o } = {}) => painterFor(kind, o)(state, ms);
function look(box) {
  const { image, x: ox, y: oy } = shown;
  const { width } = image;
  const data = image.data.slice(); // the painter paints its next picture into the same one
  const at = (x, y) => {
    const i = ((y - oy) * width + x - ox) * 4;
    return data.subarray(i, i + 4);
  };
  return { box, at, data };
}
const same = (a, b) => Buffer.from(a.data.buffer).equals(Buffer.from(b.data.buffer));
const luma = ([r, g, b]) => 0.3 * r + 0.59 * g + 0.11 * b;
/** Mean of `f` over a rectangle of the screen. */
const over = (p, [x0, y0, x1, y1], f) => {
  let sum = 0;
  let n = 0;
  for (let y = Math.max(0, Math.round(y0)); y < Math.min(p.box.h, y1); y += 2)
    for (let x = Math.max(0, Math.round(x0)); x < Math.min(p.box.w, x1); x += 2, n++)
      sum += f(p.at(x, y));
  return sum / Math.max(1, n);
};
/** Where two pictures of one screen differ. */
const whereDiffer = (p, q) => {
  const [a, b] = [new Uint32Array(p.data.buffer), new Uint32Array(q.data.buffer)];
  const spot = { n: 0, x0: Infinity, x1: -1, y0: Infinity, y1: -1 };
  for (let i = 0; i < a.length; i++) {
    if (a[i] === b[i]) continue;
    const x = i % p.box.w;
    const y = (i - x) / p.box.w;
    spot.n++;
    spot.x0 = Math.min(spot.x0, x);
    spot.x1 = Math.max(spot.x1, x);
    spot.y0 = Math.min(spot.y0, y);
    spot.y1 = Math.max(spot.y1, y);
  }
  return spot;
};
const stateAt = ({ beats, rest }, names, ms = 30_000) => {
  let now = 0;
  const player = createPicturePlayer({ beats, rest, now: () => now });
  names.forEach((name, i) => {
    player.play(name);
    now += i === names.length - 1 ? ms : 30_000;
  });
  return player.state();
};
const MIRRORS = SCENES.before;
const FALLEN = SCENES.day;
const EYE = SCENES.eye;
/** Moments worth looking at: at rest, half way, in the blow, done. */
const MOMENTS = [
  ['mirrors', MIRROR_REST, {}],
  ['mirrors', stateAt(MIRRORS, ['enter'], 3750), {}],
  ['mirrors', stateAt(FALLEN, ['shatter'], 2600), { beyond: 'day' }],
  ['mirrors', stateAt(FALLEN, ['shatter', 'lastDay'], 500), { beyond: 'day' }],
  ['mirrors', stateAt(FALLEN, ['shatter', 'lastDoor'], 1400), { beyond: 'door' }],
  ['mirrors', stateAt(FALLEN, ['shatter', 'lastDay'], 3000), { beyond: 'day' }], // the splash
  ['eye', EYE_REST, {}],
  ['eye', stateAt(EYE, ['wake'], 4000), {}],
  ['eye', stateAt(EYE, ['wake'], 7000), { band: 'answered' }],
];

/** The same, by the painter that paints them. */
const BY_PAINTER = {};
for (const moment of MOMENTS)
  (BY_PAINTER[[moment[0], ...Object.values(moment[2])].join(', ')] ??= []).push(moment);

describe('the painters', () => {
  it.each(Object.entries(BY_PAINTER))(
    '%s: never draws on Math.random, and paints a moment the same way whatever it painted before',
    (_name, moments) => {
      const dice = vi.spyOn(Math, 'random');
      const pictures = (list) => {
        const [kind, , o] = list[0];
        const painter = newPainter(kind, PHONE, false, o);
        // Each moment twice, so a painter with one moment has a past too.
        return [...list, ...list].map(([, state]) => painter(state, 4000)).slice(list.length);
      };
      const there = pictures(moments);
      const back = pictures([...moments].reverse()).reverse();
      const first = newPainter(moments[0][0], PHONE, false, moments[0][2])(moments[0][1], 4000);
      expect(same(first, there[0]), 'the first moment, on a new painter').toBe(true);
      moments.forEach((_, i) => expect(same(there[i], back[i]), `moment ${i}`).toBe(true));
      expect(dice).not.toHaveBeenCalled();
    },
  );

  it.each(Object.entries(BY_PAINTER))(
    '%s: Reduce motion shows one still picture of each moment',
    (_name, moments) => {
      for (const [kind, state, o] of moments) {
        const a = paint(kind, state, { ...o, still: true, ms: 1000 });
        expect(same(a, paint(kind, state, { ...o, still: true, ms: 9000 })), kind).toBe(true);
      }
    },
  );

  it('move while nothing happens, without Reduce motion', () => {
    for (const [kind, state] of [MOMENTS[0], MOMENTS[7]])
      expect(same(paint(kind, state, { ms: 1000 }), paint(kind, state, { ms: 9000 }))).toBe(false);
  });
});

describe('the hall of mirrors', () => {
  /** A rectangle of the hall (in the larger plates' px) on this screen, the camera on him. */
  const onScreen = ({ w, h }, [x0, y0, x1, y1]) => {
    const L = hallLayout(w, h, MIRROR_PLATES.sizes);
    return [x0 * L.scale - L.camX, y0 * L.scale - L.camHim, x1 * L.scale - L.camX, y1 * L.scale - L.camHim]; // prettier-ignore
  };
  const HE = [320, 360, 366, 478]; // head to boots, standing
  const REFLECTION = [300, 175, 384, 330];

  it('he and his reflection are on every screen, its face above the dialogue', () => {
    for (const box of SCREENS) {
      const [x0, y0, x1, y1] = onScreen(box, HE);
      expect(x0 > 0 && x1 < box.w && y0 > 0 && y1 < box.h, box.name).toBe(true);
      const [, top, , chin] = onScreen(box, [300, 175, 384, 258]);
      expect(top, box.name).toBeGreaterThan(0);
      // The dialogue takes the lower half of a screen held sideways, less of an upright one.
      expect(chin, box.name).toBeLessThan(box.h * (box.w > box.h ? 0.5 : 0.66));
    }
  });

  it('the light that slides over the glass never lies on him', () => {
    const him = onScreen(PHONE, [336, 364, 348, 400]).map(Math.round);
    const lookAt = (ms) => {
      const p = paint('mirrors', { ...MIRROR_REST, tilt: 1 }, { ms });
      const of = ([x0, y0, x1, y1]) => {
        const seen = [];
        for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) seen.push(luma(p.at(x, y)));
        return seen.join();
      };
      return { him: of(him), glass: of([him[0], him[1] - 80, him[2], him[1] - 30]) };
    };
    const first = lookAt(6000); // between two slides
    let slid = 0;
    for (let ms = 6500; ms < 8100; ms += 40) {
      const now = lookAt(ms);
      expect(now.him, `${ms}`).toBe(first.him);
      if (now.glass !== first.glass) slid++;
    }
    expect(slid).toBeGreaterThan(0);
  });

  it('turned, every one of him looks another way than before', () => {
    const away = paint('mirrors', { ...MIRROR_REST, tilt: 1 }, { still: true });
    const facing = paint('mirrors', stateAt(MIRRORS, ['enter']), { still: true });
    const changed = (rect) => {
      const box = onScreen(PHONE, rect);
      let n = 0;
      let all = 0;
      for (let y = Math.round(box[1]); y < box[3]; y++)
        for (let x = Math.round(box[0]); x < box[2]; x++, all++)
          if (luma(away.at(x, y)) !== luma(facing.at(x, y))) n++;
      return n / all;
    };
    for (const rect of [HE, REFLECTION, [206, 230, 249, 400], [435, 230, 478, 400]])
      expect(changed(rect), rect.join()).toBeGreaterThan(0.1);
  });

  it('after his fall no mirror is whole, and what the last one hid is not the same on every road', () => {
    const shattered = stateAt(FALLEN, ['shatter']);
    for (let n = 1; n <= 6; n++) expect(shattered[`break${n}`]).toBe(1);
    expect(shattered).toMatchObject({ break7: 0, big: 0, man: 2 });
    for (const box of [PHONE, SIDEWAYS]) {
      const standing = paint('mirrors', shattered, { box, still: true });
      const day = paint('mirrors', stateAt(FALLEN, ['shatter', 'lastDay']), { box, still: true, beyond: 'day' }); // prettier-ignore
      const door = paint('mirrors', stateAt(FALLEN, ['shatter', 'lastDoor']), { box, still: true, beyond: 'door' }); // prettier-ignore
      const glass = onScreen(box, [286, 110, 398, 330]);
      const water = onScreen(box, [250, 520, 434, 600]);
      // Daylight fills the frame and lies on the water; the door stays a dark way down.
      expect(over(day, glass, luma), box.name).toBeGreaterThan(over(standing, glass, luma) + 50);
      expect(over(day, glass, luma), box.name).toBeGreaterThan(over(door, glass, luma) + 50);
      expect(over(day, water, luma), box.name).toBeGreaterThan(over(standing, water, luma) + 15);
      const warm = ([r, , b]) => r - b;
      expect(over(door, glass, warm), box.name).toBeGreaterThan(over(standing, glass, warm) + 10);
    }
  });
});

const ROADS = { day: 'lastDay', door: 'lastDoor' };
describe('his sword, when he is gone', () => {
  const at = (road, ms) => stateAt(SCENES[road], ['shatter', ROADS[road]], ms);
  it.each(Object.keys(ROADS))(
    'stands a moment, falls to one side, and nothing of it is left at the end (%s)',
    (road) => {
      for (const box of [PHONE, SIDEWAYS]) {
        const swordAt = (ms) => {
          const o = { box, beyond: road };
          const state = at(road, ms);
          return whereDiffer(paint('mirrors', state, o), paint('mirrors', state, { ...o, noSword: true })); // prettier-ignore
        };
        const alone = swordAt(1000);
        expect(alone.y1 - alone.y0, box.name).toBeGreaterThan((alone.x1 - alone.x0) * 4);
        const over = swordAt(2700);
        expect(over.x1, box.name).toBeGreaterThan(alone.x1 + (alone.y1 - alone.y0) * 0.2);
        expect(over.y0, box.name).toBeGreaterThan(alone.y0 + (alone.y1 - alone.y0) * 0.2);
        expect(swordAt(30_000).n, box.name).toBe(0);
      }
    },
  );

  it('the plates behind it hold no trace of it: gold water where the blade stood', () => {
    // Before a morning the water there is bright; the blade and its reflection were dark.
    const { at: pixel } = paint('mirrors', at('day', 30_000), { still: true, beyond: 'day' });
    const L = hallLayout(PHONE.w, PHONE.h, MIRROR_PLATES.sizes);
    const mean = (x0, y0, y1) => {
      let sum = 0;
      for (let y = y0; y < y1; y++)
        for (let x = x0; x < x0 + 6; x++) sum += luma(pixel(x - L.camX, y - L.camHim));
      return sum / (6 * (y1 - y0));
    };
    for (const [y0, y1] of [[422, 446], [510, 560]]) // prettier-ignore
      expect(Math.abs(mean(319, y0, y1) - (mean(309, y0, y1) + mean(329, y0, y1)) / 2)).toBeLessThan(12); // prettier-ignore
  });

  it('is heard as it lands, not before', () => {
    for (const name of ['lastDay', 'lastDoor', 'lastDayAgain', 'lastDoorAgain']) {
      const beat = MIRROR_BEATS[name];
      const [, lands] = beat.sfx.find(([sfx]) => sfx === 'sfx_sword_sinks');
      const [, , leans, over] = beat.moves.find(([key]) => key === 'fall');
      const [, , gone] = beat.moves.find(([key]) => key === 'gone');
      const [, , sinks] = beat.moves.find(([key]) => key === 'sunk');
      expect(leans, name).toBeGreaterThan(gone);
      expect(lands, name).toBeGreaterThan(leans + over * 0.9);
      expect(lands, name).toBeLessThanOrEqual(leans + over);
      expect(Math.abs(sinks - lands), name).toBeLessThan(2);
    }
  });
});

const gold = ([r, g, b]) => (r > 150 && r > b + 70 && g > b ? 1 : 0);
describe('the eye below', () => {
  it('the more the Voices got to say, the more of it wakes', () => {
    const awake = stateAt(EYE, ['wake']);
    for (const box of [PHONE, SIDEWAYS]) {
      const L = eyeLayout(box.w, box.h, EYE_PLATES);
      const lit = (band) => {
        const p = paint('eye', awake, { box, band, still: true });
        const alone = paint('eye', { ...awake, many: 0 }, { box, band, still: true });
        let small = 0; // what the small eyes add to the wall
        let gape = 0; // the dark between the great one's lids and its fire
        for (let y = 0; y < L.water; y++)
          for (let x = 0; x < box.w; x++) {
            const near = Math.abs(x + L.cropX - 417 * L.scale) < 75 * L.scale;
            if (near && luma(alone.at(x, y)) < 9) gape++;
            if (gold(p.at(x, y)) && !gold(alone.at(x, y))) small++;
          }
        return { small, gape };
      };
      const [broken, spoken, answered] = ['broken', 'spoken', 'answered'].map(lit);
      expect(broken.small, box.name).toBeGreaterThan(0);
      expect(spoken.small, box.name).toBeGreaterThan(broken.small * 2);
      expect(answered.small, box.name).toBeGreaterThan(spoken.small * 1.8);
      expect(broken.gape, box.name).toBeLessThan(spoken.gape * 0.7);
      // A road without a Rite sees what most roads see.
      expect(lit(null), box.name).toEqual(spoken);
    }
  });
});

// A test for each screen: together they paint some seventy pictures.
describe.each(SCREENS.map((box) => [box.name, box]))('on a %s screen', (_name, box) => {
  it('no pixel is left empty', () => {
    for (const [kind, state, o] of [MOMENTS[2], MOMENTS[4], MOMENTS[5], MOMENTS[8]]) {
      const { at } = paint(kind, state, { box, ...o });
      let empty = 0;
      for (let y = 0; y < box.h; y++)
        for (let x = 0; x < box.w; x++) if (at(x, y)[3] !== 255) empty++;
      expect(empty, kind).toBe(0);
    }
  });

  it('his sword is seen from where it stands to where it falls', () => {
    for (const ms of [1000, 2300, 2650]) {
      const state = stateAt(FALLEN, ['shatter', 'lastDay'], ms);
      const o = { box, beyond: 'day' };
      // Sunk, nothing of it is left ("his sword" above): the difference is the sword.
      const { n, x0, x1, y0 } = whereDiffer(paint('mirrors', state, o), paint('mirrors', { ...state, fall: 1, sunk: 1 }, o)); // prettier-ignore
      expect(n, `at ${ms}`).toBeGreaterThan(60);
      expect(x0 > 0 && x1 < box.w - 1 && y0 > 0, `at ${ms}`).toBe(true);
    }
  });

  it('the eye is dark until it opens, then burns in the middle, above the dialogue', () => {
    const { scale, cropX, cropY } = eyeLayout(box.w, box.h, EYE_PLATES);
    const x = 417 * scale - cropX;
    const y = 222 * scale - cropY;
    expect(x > box.w * 0.25 && x < box.w * 0.75, 'across').toBe(true);
    expect(y > box.h * 0.15 && y < box.h * 0.6, 'down').toBe(true);
    const iris = [x - 55 * scale, y - 60 * scale, x + 55 * scale, y + 60 * scale];
    const o = { box, band: 'answered' };
    expect(over(paint('eye', EYE_REST, o), iris, gold)).toBe(0);
    expect(over(paint('eye', stateAt(EYE, ['wake']), o), iris, gold)).toBeGreaterThan(0.12);
  });
});
