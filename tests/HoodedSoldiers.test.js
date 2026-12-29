// The Lieutenant's hooded soldiers (docs/specs/hooded-soldiers.md). What could go wrong:
// they turn up where they were not asked for (Act I, the prologue, a boss, a class with no
// drawing), the face and the map sprite disagree, a corrupted one loses its violet, a resume
// changes who wears the hood, or choosing it moves the battle's random stream.
import { afterEach, describe, expect, it, vi } from 'vitest';
import fs from 'fs';
import path from 'path';
import {
  HOODED_CLASSES,
  PORTRAIT_VARIANTS,
  chooseEnemyFace,
  hoodedFaceFor,
} from '../src/engine/PortraitVariants.js';
import { HOODED_SOLDIERS } from '../tools/art/sprite-trace/roster.mjs';
import { placeBattlePortrait } from '../src/ui/BattlePortraitVariants.js';
import { portraitIdForUnit } from '../src/ui/portraitArt.js';
import { tracedKeyFor } from '../src/ui/TracedSprites.js';
import { buildPrologueBattleConfig } from '../src/engine/Prologue.js';
import { applySpawnLoadout } from '../src/engine/EnemySpawnGear.js';
import { loadGameData } from './testData.js';
import rigs from '../src/art/spriteRig/rigs.json';
import manifest from '../src/ui/TracedSpriteManifest.json';

const GLASS = { templateId: 'setpiece:the_glass', setPiece: 'the_glass', act: 'finalBoss' };
const WOODS = { templateId: 'forest_ambush', act: 'act3' };
const FIELD = { templateId: 'open_field', act: 'act3' };

const battle = ({ templateId, ...params }, { seed = 7, node = 'n1' } = {}) => ({
  battleConfig: { templateId },
  battleParams: params,
  runManager: { runSeed: seed },
  nodeId: node,
});
const foe = (className, id = 'e1', more = {}) => ({
  name: className,
  className,
  level: 5,
  faction: 'enemy',
  battleEntityId: id,
  ...more,
});
/** Places a unit as the scene does and says whether it stands on the map in a hood. */
const hooded = (scene, unit) => {
  placeBattlePortrait(scene, unit);
  return /__hood/.test(tracedKeyFor(unit));
};
afterEach(() => vi.restoreAllMocks());

describe('who wears the hood', () => {
  it("dresses the Lieutenant's whole army at his lake, on any road that fights it", () => {
    for (const act of ['finalBoss', 'act4'])
      for (const className of HOODED_CLASSES)
        for (let i = 0; i < 20; i++)
          expect(hooded(battle({ ...GLASS, act }), foe(className, `e${i}`)), className).toBe(true);
  });

  it('dresses them in both red woods, in Act III, among the ordinary troops', () => {
    for (const templateId of ['forest_ambush', 'hunters_woods'])
      for (let seed = 0; seed < 40; seed++) {
        const woods = battle({ templateId, act: 'act3' }, { seed });
        expect(hooded(woods, foe('Soldier'))).toBe(true);
        expect(hooded(woods, foe('Myrmidon'))).toBe(false);
      }
  });

  it('are met in about one other battle in five from Act II on, green woods included', () => {
    for (const where of [FIELD, WOODS])
      for (const act of where === WOODS ? ['act2', 'act4'] : ['act2', 'act3', 'act4']) {
        const met = Array.from({ length: 1000 }, (_, seed) =>
          hooded(battle({ ...where, act }, { seed }), foe('Soldier')),
        ).filter(Boolean).length;
        expect(met, act).toBeGreaterThan(150);
        expect(met, act).toBeLessThan(250);
      }
  });

  it('keeps them out of Act I and the prologue', () => {
    for (let seed = 0; seed < 200; seed++) {
      expect(hooded(battle({ ...FIELD, act: 'act1' }, { seed }), foe('Soldier'))).toBe(false);
      expect(hooded(battle({ ...FIELD, prologueChapter: 'p4' }, { seed }), foe('Soldier'))).toBe(
        false,
      );
    }
  });

  it('never dresses a boss, a named captain, an ally or a class without the drawing', () => {
    const lake = battle(GLASS);
    const boss = foe('Swordmaster', 'b', { name: 'The Lieutenant', isBoss: true });
    expect(hooded(lake, boss)).toBe(false);
    expect(tracedKeyFor(boss)).toBe('boss_the_lieutenant');
    expect(hooded(lake, foe('Hero', 'c', { name: 'The Toll-Keeper', isBoss: true }))).toBe(false);
    expect(hooded(lake, foe('Wyvern Lord'))).toBe(false);
    expect(hooded(lake, foe('Hero', 'p', { faction: 'player' }))).toBe(false);
    expect(hooded(lake, foe('Hero', 'n', { faction: 'npc' }))).toBe(false);
  });

  it("puts P3's Soldiers, after Sera, in the hood, and no one else in the prologue", () => {
    const gameData = loadGameData();
    for (const chapter of gameData.prologue.chapters) {
      const config = buildPrologueBattleConfig(chapter, gameData.terrain);
      const looks = config.enemySpawns.map((spawn) => {
        const enemy = foe(spawn.className, spawn.authoredId, { inventory: [] });
        applySpawnLoadout(enemy, { ...spawn, weapon: undefined });
        placeBattlePortrait(battle({ prologueChapter: chapter.id, act: 'act1' }), enemy);
        return /__hood/.test(tracedKeyFor(enemy));
      });
      const expected = chapter.id === 'p3_seer_on_the_road';
      expect(looks, chapter.id).toEqual(looks.map(() => expected));
      if (expected) expect(looks).toHaveLength(3);
    }
  });

  it('dresses nobody by chance: no ordinary draw of a face can pick a hood', () => {
    for (const faces of Object.values(PORTRAIT_VARIANTS.enemy))
      expect(faces.filter((id) => /__hood$/.test(id))).toEqual([]);
    for (let i = 0; i < 200; i++) expect(chooseEnemyFace('Hero', `k${i}`)).not.toMatch(/__hood/);
  });

  it('gives a unit the same look after a resume, and leaves the battle stream alone', () => {
    const random = vi.spyOn(Math, 'random');
    const plain = foe('Soldier', 'e1');
    const dressed = foe('Soldier', 'e2');
    expect(hooded(battle({ ...FIELD, act: 'act1' }), plain)).toBe(false);
    expect(hooded(battle(WOODS), dressed)).toBe(true);
    // a stored face stands: a battle suspended before the look existed, and one after it
    for (const [unit, scene] of [
      [plain, battle(WOODS)],
      [dressed, battle({ ...FIELD, act: 'act1' })],
    ]) {
      const resumed = JSON.parse(JSON.stringify(unit));
      placeBattlePortrait(scene, resumed);
      expect(resumed.portraitVariant).toBe(unit.portraitVariant);
      expect(tracedKeyFor(resumed)).toBe(tracedKeyFor(unit));
    }
    expect(random).not.toHaveBeenCalled();
  });
});

describe('the drawings', () => {
  it('shows one soldier: the portrait, the map sprite and the corrupted sprite agree', () => {
    for (const className of HOODED_CLASSES) {
      const face = hoodedFaceFor(className);
      const unit = foe(className);
      hooded(battle(GLASS), unit);
      expect(portraitIdForUnit(unit)).toBe(face);
      expect(tracedKeyFor(unit)).toBe(face);
      expect(tracedKeyFor({ ...unit, affixes: ['tough'] })).toBe(`${face}-corrupt`);
    }
  });

  it('exists for every hooded class, in every size, with a body its swings are cut from', () => {
    expect(HOODED_SOLDIERS.map(([cls]) => cls).sort()).toEqual(
      HOODED_CLASSES.map((c) => c.toLowerCase()).sort(),
    );
    const pc98 = JSON.parse(fs.readFileSync('src/ui/Pc98PortraitManifest.json', 'utf8'));
    for (const className of HOODED_CLASSES) {
      const face = hoodedFaceFor(className);
      expect(pc98.portraits[face], face).toMatchObject({ faction: 'blood', variant: true });
      for (const root of ['assets', 'public/assets'])
        for (const size of pc98.sizes)
          expect(
            fs.existsSync(path.join(root, 'portraits/pc98', String(size), `${face}.png`)),
            `${root} ${face} ${size}`,
          ).toBe(true);
      for (const key of [face, `${face}-corrupt`]) {
        expect(manifest.sprites[key], key).toBeTruthy();
        expect(rigs.bodies[rigs.sprites[key]]?.source, key).toBe(`hood_${className.toLowerCase()}`);
      }
    }
  });

  it('falls back to the ordinary soldier where a drawing is missing', () => {
    const { enemy_sage: plain, 'enemy_sage-corrupt': corrupt } = manifest.sprites;
    const unit = foe('Sage', 'e', { portraitVariant: hoodedFaceFor('Sage') });
    const sprites = { enemy_sage: plain, 'enemy_sage-corrupt': corrupt };
    expect(tracedKeyFor(unit, sprites)).toBe('enemy_sage');
    expect(tracedKeyFor({ ...unit, affixes: ['tough'] }, sprites)).toBe('enemy_sage-corrupt');
  });
});
