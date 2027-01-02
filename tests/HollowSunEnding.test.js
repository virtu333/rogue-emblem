// The prologue's ending as a living picture: its beats (art/keyart/hollowSunBeats.js), its
// painter (art/keyart/hollowSunEnding.js) and its plates (assets/ui/moments/hollow-sun).
//
// Ways this can fail, a test each:
//   1. a beat the data may name does not exist, moves a value nobody reads, or asks for a
//      sound, cue or buzz the game has not got (silence, or a throw mid-ending);
//   2. a player who taps through sees the picture jump, or ends somewhere a slow reader does not;
//   3. the rewind leaves something of the ruin standing, or does not reach the night before
//      the banner, where the first run's own picture takes over;
//   4. Reduce motion shows a half-done moment, or keeps moving;
//   5. the painter draws on Math.random (the battle stream), or differs between two runs;
//   6. on some screen the sun is off it, behind a hero, or someone is missing or added;
//   7. a plate was rebuilt but not synced, or its size, colors or cache key no longer match;
//   8. the week at the gate passes without its nights, a fire burns by day, or the night
//      before shows Sera before she has walked in.
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  BEATS,
  EASES,
  NIGHT_BEATS,
  NIGHT_REST,
  WATCH_BEATS,
  HURRY_MS,
  REST,
  beatLength,
  createBeatPlayer,
  createNightPlayer,
  createWatchPlayer,
} from '../src/art/keyart/hollowSunBeats.js';
import { CAST, createHollowSunEnding, endingLayout } from '../src/art/keyart/hollowSunEnding.js';
import { HOLLOW_SUN_PLATES } from '../src/art/keyart/hollowSunPlates.js';
import { indexPixels } from '../src/ui/HollowSunPicture.js';
import { ENDING_BEATS } from '../src/engine/Prologue.js';
import { MUSIC_STINGERS } from '../src/utils/musicStingers.js';
import { ALL_SFX } from '../src/utils/sfxConfig.js';
import { HAPTIC_KINDS } from '../src/utils/haptics.js';
import { decodePng } from '../tools/art/icons/lib/png.mjs';
import prologue from '../data/prologue.json';

const DIR = 'assets/ui/moments/hollow-sun';
const INFO = HOLLOW_SUN_PLATES;
const LANDS = ['dawn', 'hollow', 'apart'];
const infoOf = (name) =>
  LANDS.includes(name) ? INFO.land[name] : name === 'pale-man' ? INFO.pale : INFO.heroes[name];

/** Every beat of the ending in the order the data plays them. */
const SCRIPT = prologue.ending.scenes.flatMap((s) => [
  ...(s.beats || []).flat().filter(Boolean),
  ...(s.after ? [s.after] : []),
]);

describe('the beats', () => {
  it('are the ones the data may name, and the ending uses every one once', () => {
    expect([...ENDING_BEATS].sort()).toEqual(Object.keys(BEATS).sort());
    expect([...SCRIPT].sort()).toEqual(Object.keys(BEATS).sort());
  });

  it('move only what the picture reads, with sounds the game has', () => {
    for (const [name, beat] of Object.entries(BEATS)) {
      for (const [key, to, after, over, ease] of beat.moves) {
        expect(Object.keys(REST), name).toContain(key);
        expect(Object.keys(EASES), name).toContain(ease);
        expect(to >= 0 && to <= 1 && after >= 0 && over > 0, `${name}.${key}`).toBe(true);
      }
      if (beat.cue) expect(MUSIC_STINGERS, name).toHaveProperty(beat.cue[0]);
      if (beat.sfx) expect(ALL_SFX, name).toContain(beat.sfx[0]);
      if (beat.buzz) expect(HAPTIC_KINDS, name).toContain(beat.buzz[0]);
      // A wordless beat is over before the words come back; the others say how long they
      // are shown when their line is not.
      if (beat.hold) expect(beat.hold, name).toBeGreaterThanOrEqual(beatLength(name));
      else expect(beat.glance, name).toBeGreaterThan(0);
    }
  });

  it('never jump, however fast the player taps, and end where a slow reader ends', () => {
    const ends = [];
    for (const pace of [60, 240, 700, 1900, 9000, 20_000]) {
      let now = 0;
      const player = createBeatPlayer({ now: () => now });
      let last = player.state();
      const jumps = [];
      const watch = (label) => {
        const s = player.state();
        // The fastest thing here takes 90 ms from end to end; a look is every 8.
        for (const key in REST)
          if (Math.abs(s[key] - last[key]) > (key === 'column' ? 1 : 0.42))
            jumps.push(`${label}: ${key} ${last[key]} -> ${s[key]}`);
        last = s;
      };
      for (const name of SCRIPT) {
        player.play(name);
        watch(`${name} begins`);
        const hold = BEATS[name].hold;
        for (let left = Math.min(pace, hold ?? pace); left > 0; left -= 8) {
          now += 8;
          watch(name);
        }
        if (hold && pace < hold) {
          player.finish(); // the tap that cuts a wordless beat short
          watch(`${name} cut short`);
        }
      }
      expect(jumps, `at ${pace} ms a line`).toEqual([]);
      now += 30_000;
      ends.push(player.state());
    }
    for (const end of ends) expect({ ...end, sinceCut: 0 }).toEqual({ ...ends[0], sinceCut: 0 });
  });

  it('a wordless beat cut short arrives at once', () => {
    let now = 0;
    const player = createBeatPlayer({ now: () => now });
    player.play('hollow');
    now = 300;
    player.finish();
    now += HURRY_MS;
    expect(player.state()).toMatchObject({ eat: 1, drain: 1, wave: 1, column: 0 });
  });

  it('the rewind runs back through the week to the night before, and leaves nothing undone', () => {
    let now = 0;
    const player = createBeatPlayer({ now: () => now });
    for (const name of SCRIPT) {
      player.play(name);
      now += 6000;
    }
    const s = player.state();
    expect(s.shot).toBe('fens');
    // The first run opens on this same country: what differs is what is never seen again
    // there (birds long gone, the ridge's camera).
    const { birds, near, ...night } = NIGHT_REST;
    expect([birds, near]).toEqual([0, 0]);
    for (const [key, at] of Object.entries(night)) expect(s[key], key).toBe(at);
    expect(s).toMatchObject({ night: 1, fire: 1, met: 0, thread: 0, eat: 0, drain: 0 });
  });

  /** How often `key` rises past half while a beat plays. */
  const risesOf = (name, key, before = []) => {
    let now = 0;
    const player = createBeatPlayer({ now: () => now });
    for (const b of before) {
      player.play(b);
      now += 9000;
    }
    player.play(name);
    let up = player.state()[key] > 0.5;
    let rises = 0;
    for (let ms = 0; ms < BEATS[name].hold; ms += 5) {
      now += 5;
      const is = player.state()[key] > 0.5;
      if (is && !up) rises++;
      up = is;
    }
    return rises;
  };

  it('two nights pass to day three, four more to day seven, and the rewind takes them back', () => {
    expect([risesOf('nights', 'night'), risesOf('nights', 'fire')]).toEqual([2, 2]);
    expect([risesOf('week', 'night'), risesOf('week', 'fire')]).toEqual([4, 4]);
    // Backward: nights flicker past, and the last one stays.
    const back = risesOf('rewind', 'night', SCRIPT.slice(0, -1));
    expect(back).toBeGreaterThanOrEqual(3);
  });

  it('a fire is never lit by day', () => {
    for (const name of ['nights', 'week', 'rewind']) {
      let now = 0;
      const player = createBeatPlayer({ now: () => now });
      player.play(name);
      for (let ms = 0; ms < BEATS[name].hold; ms += 10) {
        now += 10;
        const s = player.state();
        if (s.fire > 0.6) expect(s.night, `${name} at ${ms} ms`).toBeGreaterThan(0.3);
      }
    }
  });

  it('the night before: a fire, two at it, and she walks in; the watch: only the camera moves', () => {
    let now = 0;
    const night = createNightPlayer({ now: () => now });
    expect(night.state()).toMatchObject({ shot: 'fens', night: 1, fire: 1, met: 0 });
    night.play('arrive');
    now += NIGHT_BEATS.arrive.hold;
    expect(night.state()).toMatchObject({ night: 1, fire: 1, met: 1 });
    const watch = createWatchPlayer({ now: () => now });
    const first = watch.state();
    expect(first).toMatchObject({ shot: 'watch', night: 0, eat: 0, near: 0 });
    watch.play('watch');
    now += 30_000;
    expect({ ...watch.state(), sinceCut: first.sinceCut }).toEqual({ ...first, near: 1 });
    for (const beat of [...Object.values(NIGHT_BEATS), ...Object.values(WATCH_BEATS)])
      for (const [key] of beat.moves) expect(Object.keys(REST)).toContain(key);
  });

  it('under Reduce motion every beat is already done, and a cut is a cut', () => {
    const player = createBeatPlayer({ now: () => 0, still: () => true });
    for (const name of ['light', 'ring', 'quake', 'bite', 'hollow']) player.play(name);
    expect(player.state()).toMatchObject({ eat: 1, wave: 1, quake: 0, ring: 0.35 });
    player.play('ridge');
    expect(player.state()).toMatchObject({ shot: 'ridge', sinceCut: Infinity });
  });

  it('an unknown beat is nothing', () => {
    const player = createBeatPlayer({ now: () => 0 });
    for (const name of ['nova', 'constructor', undefined]) expect(player.play(name)).toBeNull();
  });
});

describe('the plates', () => {
  const files = readdirSync(DIR).sort();

  it('are synced, sized and colored as the module says, and small', () => {
    expect(files).toEqual([...LANDS, ...CAST, 'pale-man'].map((n) => `${n}.png`).sort());
    let bytes = 0;
    const digest = createHash('sha256');
    for (const file of files) {
      const buf = readFileSync(`${DIR}/${file}`);
      expect(readFileSync(`public/${DIR}/${file}`).equals(buf), `${file} (sync-assets)`).toBe(true);
      bytes += buf.length;
      digest.update(buf);
      const name = file.replace('.png', '');
      const png = decodePng(buf);
      const { w, h, palette } = infoOf(name);
      expect([png.width, png.height], file).toEqual([w, h]);
      const known = new Set(palette.map((hex) => parseInt(hex.slice(1), 16)));
      const stray = new Set();
      for (let i = 0; i < png.rgba.length; i += 4) {
        if (png.rgba[i + 3] === 0) continue;
        const c = (png.rgba[i] << 16) | (png.rgba[i + 1] << 8) | png.rgba[i + 2];
        if (!known.has(c)) stray.add(c);
      }
      expect([...stray], file).toEqual([]);
    }
    expect(bytes).toBeLessThan(260 * 1024);
    // The URLs' cache key: a rebuilt plate is never an old one's stale copy.
    expect(digest.digest('hex').slice(0, 8)).toBe(INFO.version);
  });

  it('a browser that smudges canvas reads still gets the plate, by the nearest color', () => {
    const palette = ['#102030', '#e0c080'];
    const rgba = [0x10, 0x20, 0x30, 255, 0xe1, 0xbf, 0x82, 255, 9, 9, 9, 0];
    expect([...indexPixels(new Uint8ClampedArray(rgba), palette)]).toEqual([1, 2, 0]);
  });
});

describe('the painter', () => {
  let plates;
  let painted; // the last picture put on the painter's own canvas

  beforeAll(() => {
    const load = (name) => {
      const png = decodePng(readFileSync(`${DIR}/${name}.png`));
      return { w: png.width, h: png.height, px: indexPixels(png.rgba, infoOf(name).palette) };
    };
    plates = {
      info: INFO,
      land: Object.fromEntries(LANDS.map((n) => [n, load(n)])),
      figures: Object.fromEntries([...CAST, 'pale-man'].map((n) => [n, load(n)])),
    };
  });
  beforeEach(() => {
    vi.stubGlobal('document', {
      createElement: () => ({
        getContext: () => ({
          createImageData: (w, h) => ({
            width: w,
            height: h,
            data: new Uint8ClampedArray(w * h * 4),
          }),
          putImageData: (image) => (painted = image),
        }),
      }),
    });
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  const screen = { drawImage: vi.fn() };
  const at = (beats, ms = 20_000) => {
    let now = 0;
    const player = createBeatPlayer({ now: () => now });
    for (const name of beats) {
      player.play(name);
      now += ms;
    }
    return player.state();
  };
  const paint = (state, { size = [195, 422], cast = CAST, ms = 4000, still = false } = {}) => {
    const scene = createHollowSunEnding({
      width: size[0],
      height: size[1],
      plates,
      cast,
      state: () => state,
      reducedMotion: still,
    });
    scene.render(screen, ms);
    return { scene, w: painted.width, h: painted.height, data: painted.data.slice() };
  };
  const same = (a, b) => Buffer.from(a.data.buffer).equals(Buffer.from(b.data.buffer));
  const lumaAt = ({ w, data }, x, y) => {
    const i = (y * w + x) * 4;
    return 0.3 * data[i] + 0.59 * data[i + 1] + 0.11 * data[i + 2];
  };

  it('never draws on Math.random, and paints the same moment the same way twice', () => {
    const dice = vi.spyOn(Math, 'random');
    for (const beats of [
      [],
      ['light', 'ring', 'quake'],
      ['hollow'],
      ['ridge'],
      ['hollow', 'apart'],
      ['rewind'],
      ['nights'],
      ['week'],
    ]) {
      // prettier-ignore
      const s = at(beats, 700);
      expect(same(paint(s), paint(s)), beats.join()).toBe(true);
    }
    expect(dice).not.toHaveBeenCalled();
  });

  it('the watch: he is small, far off and above the words; no pixel is empty', () => {
    const state = createWatchPlayer({ now: () => 0 }).state();
    for (const size of [
      [195, 422],
      [422, 195],
      [320, 200],
      [640, 400],
    ]) {
      // prettier-ignore
      const H = size[1];
      const him = paint(state, { size, cast: [], still: true });
      const nobody = (() => {
        const full = plates.figures['pale-man'];
        plates.figures['pale-man'] = { ...full, px: new Uint8Array(full.px.length) };
        try {
          return paint(state, { size, cast: [], still: true });
        } finally {
          plates.figures['pale-man'] = full;
        }
      })();
      const rows = new Set();
      let empty = 0;
      for (let i = 0; i < him.data.length; i += 4) {
        if (him.data[i + 3] !== 255) empty++;
        if (him.data[i] !== nobody.data[i]) rows.add(Math.floor(i / 4 / him.w));
      }
      expect(empty, `empty pixels at ${size}`).toBe(0);
      const top = Math.min(...rows) - (him.h - H) / 2;
      const foot = Math.max(...rows) - (him.h - H) / 2;
      expect(foot - top, `his height at ${size}`).toBeGreaterThan(24);
      expect(foot - top, `his height at ${size}`).toBeLessThan(H * 0.25);
      // The words lie over the lowest two fifths of the picture.
      expect(foot, `his feet at ${size}`).toBeLessThan(H * 0.6);
    }
  });

  it('leaves no pixel empty, upright, sideways and on a desktop', () => {
    for (const size of [[195, 422], [422, 195], [320, 200]]) // prettier-ignore
      for (const beats of [[], ['hollow'], ['ridge'], ['hollow', 'apart']]) {
        const { data } = paint(at(beats), { size });
        let empty = 0;
        for (let i = 3; i < data.length; i += 4) if (data[i] !== 255) empty++;
        expect(empty, `${size} ${beats}`).toBe(0);
      }
  });

  it('by day there are no stars and no fire; by night the sun is down and a fire lights them', () => {
    for (const size of [
      [293, 633],
      [633, 293],
    ]) {
      const day = paint(at([]), { size, still: true });
      const night = paint({ ...at([]), night: 1 }, { size, still: true });
      const lit = paint({ ...at([]), night: 1, fire: 1 }, { size, still: true });
      const { sun } = day.scene.layout;
      const pad = (day.w - size[0]) / 2;
      expect(lumaAt(day, sun.x + pad, sun.y + pad), `${size} sun`).toBeGreaterThan(220);
      expect(lumaAt(night, sun.x + pad, sun.y + pad), `${size} no sun`).toBeLessThan(90);
      const mean = (p) => {
        let sum = 0;
        for (let i = 0; i < p.data.length; i += 4) sum += p.data[i] + p.data[i + 1] + p.data[i + 2];
        return sum / (p.data.length / 4) / 3;
      };
      expect(mean(night), `${size} dark`).toBeLessThan(mean(day) * 0.5);
      // The fire warms what is near it: red well over blue, on more than a speck.
      const warm = (p) => {
        let n = 0;
        for (let i = 0; i < p.data.length; i += 4) if (p.data[i] - p.data[i + 2] > 90) n++;
        return n;
      };
      expect(warm(lit) - warm(night), `${size} firelight`).toBeGreaterThan(60);
    }
  });

  it('who is not met yet is not in the picture, and Edric and Gaspar are', () => {
    const size = [293, 633];
    const base = { ...at([]), night: 1, fire: 1 };
    const both = paint(
      { ...base, met: 0 },
      { size, cast: ['gaspar', 'edric', 'sera'], still: true },
    );
    const two = paint({ ...base, met: 0 }, { size, cast: ['gaspar', 'edric'], still: true });
    const all = paint(
      { ...base, met: 1 },
      { size, cast: ['gaspar', 'edric', 'sera'], still: true },
    );
    const none = paint({ ...base, met: 0 }, { size, cast: [], still: true });
    const differs = (a, b) => {
      let n = 0;
      for (let i = 0; i < a.data.length; i += 4) if (a.data[i] !== b.data[i]) n++;
      return n;
    };
    expect(differs(both, all)).toBeGreaterThan(300);
    expect(differs(both, none)).toBeGreaterThan(600);
    expect(two.data.length).toBe(both.data.length);
  });

  it('a bright sun by day, a black one in a ring of fire when it is hollow', () => {
    for (const size of [
      [293, 633],
      [633, 293],
      [426, 320],
    ]) {
      // prettier-ignore
      const whole = paint(at([]), { size, ms: 0 });
      const hollow = paint(at(['hollow']), { size, ms: 0 });
      const { sun } = whole.scene.layout;
      const pad = (whole.w - size[0]) / 2;
      const [x, y] = [sun.x + pad, sun.y + pad];
      expect(sun.y - sun.r, `${size} the sun is on the screen`).toBeGreaterThan(0);
      expect(lumaAt(whole, x, y)).toBeGreaterThan(220);
      expect(lumaAt(hollow, x, y)).toBeLessThan(20);
      // The ring of the hollow sun is the brightest thing on the screen.
      let ring = 0;
      for (let a = 0; a < 64; a++) {
        const t = (a / 64) * Math.PI * 2;
        for (let r = sun.r - 3; r <= sun.r + 3; r++)
          ring = Math.max(ring, lumaAt(hollow, Math.round(x + Math.cos(t) * r), Math.round(y + Math.sin(t) * r))); // prettier-ignore
      }
      expect(ring).toBeGreaterThan(200);
      // The land goes dark with it.
      const land = (p) => {
        let sum = 0;
        for (let i = 0; i < 400; i++) sum += lumaAt(p, (i * 37) % p.w, p.h - 40 - ((i * 13) % 60));
        return sum / 400;
      };
      expect(land(hollow)).toBeLessThan(land(whole) * 0.75);
    }
  });

  it('the fire round the sun dies out in the sky, it is never cut off', () => {
    for (const size of [[293, 633], [633, 293]]) // prettier-ignore
      for (const beats of [['hollow'], ['ridge']])
        for (const ms of [0, 4000, 40000]) {
          const p = paint(at(beats), { size, ms });
          const pad = (p.w - size[0]) / 2;
          const { layout } = p.scene;
          const { x, y } = beats[0] === 'ridge' ? layout.ridge.sun : layout.sun;
          const burning = []; // warm pixels of the sky over the sun's middle, by distance
          for (let py = 0; py < y + pad; py++)
            for (let px = 0; px < p.w; px++) {
              const i = (py * p.w + px) * 4;
              if (p.data[i] < p.data[i + 2] + 10) continue;
              const far = Math.round(Math.hypot(px - x - pad, py - y - pad));
              burning[far] = (burning[far] || 0) + 1;
            }
          expect(burning.length, `${size} ${beats} it burns`).toBeGreaterThan(40);
          // Pixels here and there at its edge, not an arc of them.
          const edge = burning.slice(-6).reduce((sum, n) => sum + (n || 0), 0);
          expect(edge, `${size} ${beats} ${ms}`).toBeLessThan(100);
        }
  });

  it('nobody stands in front of the sun, and their heads are above the dialogue', () => {
    for (const [w, h] of [
      [293, 633],
      [320, 568],
      [633, 293],
      [568, 320],
      [426, 320],
    ]) {
      // prettier-ignore
      const L = endingLayout(w, h);
      const tallest = Math.max(...CAST.map((name) => INFO.heroes[name].h));
      if (L.tall) expect(L.feet - tallest, `${w}x${h}`).toBeGreaterThan(L.sun.y + L.sun.r);
      expect(L.feet - tallest, `${w}x${h}`).toBeLessThan(h * 0.62);
      expect(L.feet, `${w}x${h}`).toBeLessThan(h);
    }
  });

  it('only this army stands at the gate', () => {
    const s = at([]);
    const empty = paint(s, { cast: [] });
    const changed = (cast) => {
      const p = paint(s, { cast });
      let n = 0;
      let left = Infinity;
      for (let i = 0; i < p.data.length; i += 4)
        if (p.data[i] !== empty.data[i] || p.data[i + 1] !== empty.data[i + 1]) {
          n++;
          left = Math.min(left, (i / 4) % p.w);
        }
      return { n, left };
    };
    const alone = changed(['edric']);
    const all = changed(CAST);
    expect(alone.n).toBeGreaterThan(1500);
    expect(all.n).toBeGreaterThan(alone.n * 2.2);
    expect(all.left).toBeLessThan(alone.left); // Gaspar on the left end
  });

  it('Reduce motion shows one still picture', () => {
    const s = at(['light', 'ring', 'quake', 'hollow']);
    const a = paint(s, { still: true, ms: 1000 });
    const b = paint(s, { still: true, ms: 9000 });
    expect(same(a, b)).toBe(true);
    expect(same(paint(s, { ms: 1000 }), paint(s, { ms: 9000 }))).toBe(false);
  });
});
