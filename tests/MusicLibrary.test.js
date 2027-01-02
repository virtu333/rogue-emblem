import { describe, it, expect } from 'vitest';
import { existsSync, readdirSync, readFileSync } from 'fs';
import { join } from 'path';
import {
  ENTITY_FINALE,
  LIEUTENANT_LAST,
  LORD_CUES,
  MUSIC,
  MUSIC_LAYERS,
  TRUE_FINALE,
  getBossEnrageLayer,
  hasOwnBossTheme,
  getBossMusicKey,
  getMusicLoop,
  homeBaseMusic,
} from '../src/utils/musicConfig.js';
import { selectBattleMusic } from '../src/engine/BattleMusicSelection.js';
import { MUSIC_LOOPS } from '../src/utils/musicLoops.js';
import { MUSIC_STINGERS } from '../src/utils/musicStingers.js';
import { shareAudioTimeline } from '../src/utils/audioAssets.js';

const ROOT = join(import.meta.dirname, '..');
const MUSIC_DIR = join(ROOT, 'assets', 'audio', 'music');
const PUBLIC_DIR = join(ROOT, 'public', 'assets', 'audio', 'music');
const STINGER_DIR = join(ROOT, 'assets', 'audio', 'stingers');
const PUBLIC_STINGER_DIR = join(ROOT, 'public', 'assets', 'audio', 'stingers');
const enemies = JSON.parse(readFileSync(join(ROOT, 'data', 'enemies.json'), 'utf8'));

const setPieces = JSON.parse(readFileSync(join(ROOT, 'data', 'setPieces.json'), 'utf8'));

// A set piece's named captains (the Iron Guardian): a boss of an event battle, in no act's list.
const setPieceCaptains = new Set();
JSON.stringify(setPieces, (key, value) => {
  if (key === 'captain' && value && typeof value.name === 'string')
    setPieceCaptains.add(value.name);
  return value;
});

// Every boss, with the act it is fought in, and the enrage layer of its theme: the acts'
// bosses, and a set piece's captain that has a theme by name (it is fought in any act).
const bossEnrage = [
  ...Object.entries(enemies.bosses).flatMap(([act, list]) =>
    list.map((boss) => ({ name: boss.name, act })),
  ),
  ...[...setPieceCaptains].filter(hasOwnBossTheme).map((name) => ({ name, act: 'act1' })),
].map(({ name, act }) => {
  const theme = getBossMusicKey(name, act);
  return { name, act, theme, layer: getBossEnrageLayer(theme, name) };
});

function collectKeys(value, out = new Set()) {
  if (typeof value === 'string') out.add(value);
  else if (Array.isArray(value)) value.forEach((v) => collectKeys(v, out));
  else if (value && typeof value === 'object')
    Object.values(value).forEach((v) => collectKeys(v, out));
  return out;
}

const referenced = collectKeys(MUSIC);
for (const layers of Object.values(MUSIC_LAYERS)) collectKeys(layers, referenced);
for (const { layer } of bossEnrage) if (layer) referenced.add(layer);
// the Entity's finale and its hum stem (BattleMusicController)
referenced.add(ENTITY_FINALE.track);
referenced.add(ENTITY_FINALE.hum);
// the true ending's last battle, Emrys's name and the camp afterwards
for (const key of ['theme', 'hum', 'track', 'last', 'named', 'camp', 'lent']) {
  referenced.add(TRUE_FINALE[key]);
}
// the opening film's song on the Lieutenant's last health bar
referenced.add(LIEUTENANT_LAST.track);
// the HTML login screen plays this one directly (index.html)
referenced.add('music_login');

describe('music library', () => {
  it('every referenced track exists in assets/ and public/', () => {
    for (const key of referenced) {
      expect(existsSync(join(MUSIC_DIR, `${key}.mp3`)), `${key} in assets`).toBe(true);
      expect(existsSync(join(PUBLIC_DIR, `${key}.mp3`)), `${key} in public`).toBe(true);
    }
  });

  it('ships no orphaned tracks', () => {
    for (const dir of [MUSIC_DIR, PUBLIC_DIR]) {
      const files = readdirSync(dir).filter((f) => f.endsWith('.mp3'));
      for (const f of files) {
        expect(referenced.has(f.replace(/\.mp3$/, '')), `${f} is referenced`).toBe(true);
      }
    }
  });

  it('every track has sane loop points', () => {
    for (const key of referenced) {
      const loop = getMusicLoop(key);
      expect(loop, `${key} has loop points`).toBeTruthy();
      expect(loop.loopStart).toBeGreaterThanOrEqual(0);
      expect(loop.loopEnd).toBeGreaterThan(loop.loopStart + 5);
      expect(loop.loopEnd).toBeLessThanOrEqual(loop.duration);
    }
    expect(Object.keys(MUSIC_LOOPS).length).toBeGreaterThanOrEqual(referenced.size);
  });

  it('adaptive layers share their track timeline exactly', () => {
    for (const [key, layers] of Object.entries(MUSIC_LAYERS)) {
      const base = getMusicLoop(key);
      for (const layerKey of Object.values(layers)) {
        const loop = getMusicLoop(layerKey);
        expect(loop.loopStart, layerKey).toBe(base.loopStart);
        expect(loop.loopEnd, layerKey).toBe(base.loopEnd);
        expect(loop.duration, layerKey).toBe(base.duration);
      }
    }
  });

  it("Home Base plays the opening film's song while the last run that ended was won", () => {
    const after = (result) => homeBaseMusic({ storyFlags: { lastRun: result && { result } } });
    expect(after('victory')).toBe(MUSIC.homeBaseWon);
    expect(after('defeat')).toBe(MUSIC.homeBase);
    expect(after(null)).toBe(MUSIC.homeBase);
    expect(homeBaseMusic(null)).toBe(MUSIC.homeBase);
  });

  it('Home Base keeps its own track for good once the last thread is tied', () => {
    const meta = (result) => ({
      hasMilestone: (id) => id === 'lastThread:done',
      storyFlags: { lastRun: { result } },
    });
    expect(homeBaseMusic(meta('victory'))).toBe('music_home_base_whole');
    expect(homeBaseMusic(meta('defeat'))).toBe('music_home_base_whole');
  });

  it('the login screen track is a whole-file loop (HTML audio loops the file)', () => {
    const loop = getMusicLoop('music_login');
    expect(loop.loopStart).toBe(0);
    expect(Math.abs(loop.loopEnd - loop.duration)).toBeLessThan(0.01);
    const html = readFileSync(join(ROOT, 'index.html'), 'utf8');
    expect(html).toContain("bgMusic.src = '__ER_LOGIN_AUDIO_URL__'");
  });

  it('every boss has its own enrage layer on the theme it is fought to', () => {
    for (const { name, act, theme, layer } of bossEnrage) {
      // the Entity has no enrage layer: turn pressure starts its finale instead
      if (theme === ENTITY_FINALE.theme) {
        expect(layer, name).toBeNull();
        continue;
      }
      expect(layer, `${name} (${act}) has an enrage layer on ${theme}`).toBeTruthy();
      const base = getMusicLoop(theme);
      const loop = getMusicLoop(layer);
      expect(loop.loopStart).toBe(base.loopStart);
      expect(loop.loopEnd).toBe(base.loopEnd);
      expect(loop.duration).toBe(base.duration);
    }
  });

  it("the Entity's finale: hum stem on its timeline, a hinge cue that hands over to it", () => {
    expect(MUSIC.bossByName['The Entity']).toBe(ENTITY_FINALE.theme);
    const finale = getMusicLoop(ENTITY_FINALE.track);
    const hum = getMusicLoop(ENTITY_FINALE.hum);
    expect(finale.tonic).toBe(getMusicLoop(ENTITY_FINALE.theme).tonic);
    expect(hum.loopStart).toBe(finale.loopStart);
    expect(hum.loopEnd).toBe(finale.loopEnd);
    expect(hum.duration).toBe(finale.duration);
    const hinge = MUSIC_STINGERS[ENTITY_FINALE.hinge];
    expect(hinge?.keyed).toBe(false);
    // the finale's downbeat falls as the violin's last note ends, before the tail
    expect(hinge.handoff).toBeGreaterThan(1);
    expect(Math.abs(hinge.handoff - hinge.notesEnd)).toBeLessThan(0.01);
    expect(hinge.handoff).toBeLessThan(hinge.duration);
    expect(ENTITY_FINALE.silenceMs).toBeGreaterThanOrEqual(1000);
  });

  it("the true ending's finale: the hum and the bigger mix run on its timeline, its cues hand over", () => {
    const finale = getMusicLoop(TRUE_FINALE.track);
    for (const key of [TRUE_FINALE.hum, TRUE_FINALE.last]) {
      const loop = getMusicLoop(key);
      for (const field of ['loopStart', 'loopEnd', 'duration']) {
        expect(loop[field], `${key} ${field}`).toBe(finale[field]);
      }
      // the player drops a layer whose recording is not declared on the track's timeline
      expect(shareAudioTimeline(TRUE_FINALE.track, key), key).toBe(true);
    }
    // one violin for two bars at 136 bpm, and the army comes in as its last note ends
    const hinge = MUSIC_STINGERS[TRUE_FINALE.hinge];
    expect(hinge.handoff).toBeCloseTo((8 * 60) / 136, 3);
    expect(Math.abs(hinge.handoff - hinge.notesEnd)).toBeLessThan(0.01);
    // four bars at 136 bpm build up to the whole band
    expect(TRUE_FINALE.fullMs / 1000).toBeCloseTo((16 * 60) / 136, 3);
    // the lords say their tunes over the bed: both in one key
    expect(getMusicLoop(TRUE_FINALE.lent).tonic).toBe('D');
    // the blow is on the third bar at 100 bpm, inside the cue
    expect(TRUE_FINALE.blowMs).toBe(4800);
    expect(MUSIC_STINGERS[TRUE_FINALE.tookBack].duration * 1000).toBeGreaterThan(
      TRUE_FINALE.blowMs,
    );
    expect(MUSIC_STINGERS[TRUE_FINALE.bell]).toBeTruthy();
  });

  it('every field battle theme is adaptive: act pools, places and situations', () => {
    const battleThemes = new Set([
      ...Object.values(MUSIC.battle).flat(),
      ...collectKeys(MUSIC.escape),
      ...collectKeys(MUSIC.battleBiome),
      ...collectKeys(MUSIC.battleSituation),
    ]);
    for (const key of battleThemes) {
      expect(MUSIC_LAYERS[key]?.calm, `${key} has a calm mix`).toBeTruthy();
    }
    // no act pool plays another act's theme twice over, and none repeats within itself
    for (const [act, pool] of Object.entries(MUSIC.battle)) {
      expect(new Set(pool).size, act).toBe(pool.length);
    }
  });

  it('the Act V themes are adaptive battle themes of the length the others are, and are cued', () => {
    const themes = Object.values(MUSIC.descent);
    expect(themes).toHaveLength(2);
    const battleLoops = Object.entries(MUSIC_LOOPS)
      .filter(([k]) => /^music_battle_/.test(k) && !k.endsWith('_calm'))
      .map(([, v]) => v.loopEnd - v.loopStart);
    const shortest = Math.min(...battleLoops);
    const longest = Math.max(...battleLoops);
    for (const key of themes) {
      // field themes are two mixes on one timeline (the layers test checks the timelines)
      expect(MUSIC_LAYERS[key]?.calm, `${key} has a calm mix`).toBe(`${key}_calm`);
      const loop = getMusicLoop(key);
      expect(loop.loopEnd - loop.loopStart, key).toBeGreaterThanOrEqual(shortest);
      expect(loop.loopEnd - loop.loopStart, key).toBeLessThanOrEqual(longest);
    }
    // the Vigil's cue for a fallen Voice sounds in the key the Vigil is in
    const cue = MUSIC_STINGERS.voice_silenced;
    expect(cue?.keyed).toBe(true);
    expect(cue.tonics).toContain(getMusicLoop(MUSIC.descent.vigil).tonic);
    expect(cue.tonics).toContain(getMusicLoop(MUSIC.descent.battle).tonic);
  });

  it("place themes name biomes the map templates use; situations are the selector's", () => {
    const templates = JSON.parse(readFileSync(join(ROOT, 'data', 'mapTemplates.json'), 'utf8'));
    const biomes = new Set(
      Object.values(templates)
        .flat()
        .filter((t) => t && typeof t === 'object')
        .map((t) => t.biome || 'grassland'),
    );
    for (const biome of Object.keys(MUSIC.battleBiome)) {
      expect(biomes.has(biome), `${biome} is a template biome`).toBe(true);
    }
    // escape and place entries may be tables by act too: only real acts
    for (const entry of [MUSIC.escape, ...Object.values(MUSIC.battleBiome)]) {
      if (entry && typeof entry === 'object' && !Array.isArray(entry)) {
        for (const act of Object.keys(entry)) expect(MUSIC.battle, act).toHaveProperty(act);
      }
    }
    const situations = ['eclipsed', 'marked', 'village', 'rescue', 'elite', 'caravan', 'fog'];
    for (const [situation, entry] of Object.entries(MUSIC.battleSituation)) {
      expect(situations).toContain(situation);
      // a table by act names only real acts
      if (entry && typeof entry === 'object' && !Array.isArray(entry)) {
        for (const act of Object.keys(entry)) expect(MUSIC.battle, act).toHaveProperty(act);
      }
    }
    // every act that fights an elite company has its own
    const elite = MUSIC.battleSituation.elite;
    const eliteKeys = ['act1', 'act2', 'act3', 'act4'].map((act) => elite[act]);
    expect(new Set(eliteKeys).size).toBe(4);
  });

  it('eclipsed battles walk two themes: consecutive rows of a path never repeat one', () => {
    const pool = MUSIC.battleSituation.eclipsed;
    expect(pool).toEqual(['music_battle_eclipsed', 'music_battle_eclipsed_2']);
    for (const act of ['act1', 'act2', 'act3', 'act4']) {
      for (const seed of [1, 42, 9001]) {
        const at = (row) =>
          selectBattleMusic(
            { act, seed, row, nodeKey: `${act}|${row}|5`, isEclipsed: true, isElite: true },
            MUSIC,
          );
        for (let row = 1; row < 8; row++) {
          expect(at(row).reason).toBe('eclipsed');
          expect(pool).toContain(at(row).key);
          expect(at(row).key, `${act} seed ${seed} rows ${row}, ${row + 1}`).not.toBe(
            at(row + 1).key,
          );
        }
      }
    }
  });

  it('every boss gets a theme of its own, wherever it is fought', () => {
    const bossNames = new Set([
      ...Object.values(enemies.bosses)
        .flat()
        .map((b) => b.name),
      ...setPieceCaptains,
    ]);
    // no two bosses fight to the same theme (an act's theme belongs to one of its bosses)
    const byTheme = new Map();
    for (const { name, theme } of bossEnrage) {
      expect(byTheme.get(theme), `${name} shares ${theme}`).toBeUndefined();
      byTheme.set(theme, name);
    }
    for (const name of Object.keys(MUSIC.bossByName)) {
      expect(bossNames.has(name), `${name} is a boss in enemies.json`).toBe(true);
      expect(getBossMusicKey(name, 'act1')).toBe(MUSIC.bossByName[name]);
    }
    // a boss with no theme of its own (the prologue's captain) plays the act's
    expect(getBossMusicKey('Captain Varro', 'act1')).toBe(MUSIC.boss.act1);
    expect(getBossMusicKey(null, 'act2')).toBe(MUSIC.boss.act2);
  });
});

const stingerFiles = (name, entry) =>
  entry.keyed ? entry.tonics.map((t) => `stinger_${name}_${t}`) : [`stinger_${name}`];

describe('stinger library', () => {
  const expected = new Set(
    Object.entries(MUSIC_STINGERS).flatMap(([name, entry]) => stingerFiles(name, entry)),
  );

  it('every stinger file exists in assets/ and public/', () => {
    for (const key of expected) {
      expect(existsSync(join(STINGER_DIR, `${key}.mp3`)), `${key} in assets`).toBe(true);
      expect(existsSync(join(PUBLIC_STINGER_DIR, `${key}.mp3`)), `${key} in public`).toBe(true);
    }
  });

  it('ships no orphaned stinger files', () => {
    for (const dir of [STINGER_DIR, PUBLIC_STINGER_DIR]) {
      for (const f of readdirSync(dir).filter((x) => x.endsWith('.mp3'))) {
        expect(expected.has(f.replace(/\.mp3$/, '')), `${f} is in the manifest`).toBe(true);
      }
    }
  });

  it('keyed stingers exist in every key the music is in', () => {
    const tonics = new Set(Object.values(MUSIC_LOOPS).map((e) => e.tonic));
    for (const [name, entry] of Object.entries(MUSIC_STINGERS)) {
      if (!entry.keyed) continue;
      for (const t of tonics) expect(entry.tonics, `${name} in ${t}`).toContain(t);
    }
  });

  it("the level-up's fallback sound is its cue in D (the stinger build copies it)", () => {
    for (const root of [join(ROOT, 'assets'), join(ROOT, 'public', 'assets')]) {
      const sfx = readFileSync(join(root, 'audio', 'sfx', 'sfx_levelup.mp3'));
      const cue = readFileSync(join(root, 'audio', 'stingers', 'stinger_levelup_D.mp3'));
      expect(sfx.equals(cue), root).toBe(true);
    }
  });

  it('every lord has a tune of their own, no longer than a critical hit can hold', () => {
    const lords = JSON.parse(readFileSync(join(ROOT, 'data', 'lords.json'), 'utf8'));
    expect(Object.keys(LORD_CUES).sort()).toEqual(lords.map((lord) => lord.name).sort());
    for (const cue of Object.values(LORD_CUES)) {
      expect(MUSIC_STINGERS[cue]?.keyed, cue).toBe(true);
      expect(MUSIC_STINGERS[cue].notesEnd, cue).toBeLessThan(3.5);
    }
  });

  it("the Lieutenant's double turn is heard in the key of his own battle", () => {
    expect(MUSIC_STINGERS.double_turn?.keyed).toBe(false);
    for (const key of [LIEUTENANT_LAST.theme, LIEUTENANT_LAST.track])
      expect(getMusicLoop(key).tonic, key).toBe('D');
  });

  it('records when the notes of each stinger end, within its length', () => {
    for (const [name, entry] of Object.entries(MUSIC_STINGERS)) {
      expect(entry.notesEnd, name).toBeGreaterThan(0);
      expect(entry.notesEnd, name).toBeLessThanOrEqual(entry.duration);
    }
  });
});
