// The prologue's ending as a living picture: its beats (art/keyart/hollowSunBeats.js), its
// painter (art/keyart/hollowSunEnding.js) and its plates (assets/ui/moments/hollow-sun).
//
// Ways this can fail, a test each:
//   1. a beat the data may name does not exist, moves a value nobody reads, or asks for a
//      sound, cue or buzz the game has not got (silence, or a throw mid-ending);
//   2. a player who taps through sees the picture jump, or ends somewhere a slow reader does not;
//   3. the rewind leaves something of the ruin standing in the restored morning, or shows no
//      morning at all: the gate is won later that day, and she goes back to when it began;
//   4. Reduce motion shows a half-done moment, or keeps moving;
//   5. the painter draws on Math.random (the battle stream), or differs between two runs;
//   6. on some screen the sun is off it, behind a hero, or someone is missing or added;
//   7. a plate was rebuilt but not synced, or its size, colors or cache key no longer match.
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  BEATS,
  EASES,
  HURRY_MS,
  REST,
  beatLength,
  createBeatPlayer,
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

  it('the rewind brings the morning back whole', () => {
    let now = 0;
    const player = createBeatPlayer({ now: () => now });
    for (const name of SCRIPT) {
      player.play(name);
      now += 6000;
    }
    const s = player.state();
    expect(s.shot).toBe('fens');
    // What it does not undo: her own thread and its light, birds long gone, the ridge's camera.
    // And it does not stop at the hour the gate was won: it goes on back to the morning.
    const { thread, gold, birds, near, early, ...whole } = REST;
    expect([thread, gold, birds, near, early]).toEqual([0, 0, 0, 0, 0]);
    for (const [key, at] of Object.entries(whole)) expect(s[key], key).toBe(at);
    expect(s).toMatchObject({ thread: 1, gold: 1, early: 1 });
  });

  it('the morning is seen, over a whole sun, before the light takes the picture', () => {
    let now = 0;
    const player = createBeatPlayer({ now: () => now });
    for (const name of SCRIPT) {
      now += 6000;
      player.play(name);
    }
    let seen = 0;
    for (let ms = 0; ms < BEATS.rewind.hold; ms += 10) {
      now += 10;
      const s = player.state();
      if (s.early > 0.9 && s.gold < 0.2 && s.eat < 0.05 && s.drain < 0.05) seen += 10;
    }
    expect(seen).toBeGreaterThan(400);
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
    ]) {
      // prettier-ignore
      const s = at(beats, 700);
      expect(same(paint(s), paint(s)), beats.join()).toBe(true);
    }
    expect(dice).not.toHaveBeenCalled();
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

  it('the gate is won by day; only the thread leads back to a warm dawn', () => {
    for (const size of [
      [293, 633],
      [633, 293],
    ]) {
      // prettier-ignore
      const day = at([]);
      // How much redder than blue the sky is, low on both sides of the sun.
      const warmth = (p) => {
        const pad = (p.w - size[0]) / 2;
        let sum = 0;
        for (let n = 0; n < 200; n++) {
          const x = pad + ((n % 2 ? size[0] - 2 : 2) + (n % 2 ? -n / 20 : n / 20)) | 0; // prettier-ignore
          const y = pad + p.scene.layout.landTop - 4 - (n % 12);
          const i = (y * p.w + x) * 4;
          sum += p.data[i] - p.data[i + 2];
        }
        return sum / 200;
      };
      expect(warmth(paint(day, { size })), `${size} by day`).toBeLessThan(15);
      expect(warmth(paint({ ...day, early: 1 }, { size })), `${size} at dawn`).toBeGreaterThan(40);
    }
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
