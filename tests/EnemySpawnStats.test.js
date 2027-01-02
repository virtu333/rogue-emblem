import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('phaser', () => ({ default: { Scene: class {} } }));

import { BattleScene } from '../src/scenes/BattleScene.js';
import { HeadlessBattle } from './harness/HeadlessBattle.js';
import { generateBattle } from '../src/engine/MapGenerator.js';
import { createEnemyUnit, createPromotedEnemyUnit } from '../src/engine/UnitManager.js';
import { installSeed, restoreMathRandom } from '../sim/lib/SeededRNG.js';
import { loadGameData } from './testData.js';

const data = loadGameData();
afterEach(() => restoreMathRandom());
const classOf = (name) => data.classes.find((c) => c.name === name);

/** The unit its levels alone make, on the same dice as the spawn it is compared with. */
function plain(className, level, act) {
  installSeed(77);
  const cls = classOf(className);
  return cls.tier === 'promoted'
    ? createPromotedEnemyUnit(cls, level, data.weapons, 1, data.skills, act, data.classes)
    : createEnemyUnit(cls, level, data.weapons, 1, data.skills, act);
}

function spawned(spawn, act) {
  const battle = new HeadlessBattle(data, { act, objective: 'rout', row: 2 });
  battle.init();
  installSeed(77);
  return battle._addEnemyFromSpawn({ col: 0, row: 0, ...spawn });
}

/** What the spawn has over its levels, by stat (zeroes left out). */
function gained(spawn, act) {
  const base = plain(spawn.className, spawn.level, act).stats;
  const unit = spawned(spawn, act);
  expect(unit.currentHP).toBe(unit.stats.HP);
  return Object.fromEntries(
    Object.entries(unit.stats)
      .map(([stat, value]) => [stat, value - base[stat]])
      .filter(([, diff]) => diff !== 0),
  );
}

describe('axe fighters keep up from Act II on', () => {
  it.each(['Fighter', 'Warrior', 'Berserker'])('an enemy %s has 4 more Skill', (className) => {
    for (const act of ['act2', 'act3', 'act4', 'finalBoss'])
      expect(gained({ className, level: 14 }, act), act).toEqual({ SKL: 4 });
  });

  it('Act I and every other class are as they were', () => {
    expect(gained({ className: 'Fighter', level: 3 }, 'act1')).toEqual({});
    for (const className of ['Myrmidon', 'Knight', 'General', 'Swordmaster'])
      expect(gained({ className, level: 14 }, 'act3'), className).toEqual({});
  });
});

describe('the Berserker King', () => {
  function throne(bossName) {
    installSeed(5);
    const config = generateBattle(
      { act: 'act3', objective: 'seize', isBoss: true, deployCount: 8, row: 9, bossName },
      data,
    );
    return config.enemySpawns.find((s) => s.isBoss);
  }

  it('gains 10 HP, 3 Defense and 6 Skill over any boss of his level', () => {
    // Every boss has 2 more of each stat; 4 of his 6 Skill is his class's.
    expect(gained(throne('Berserker King'), 'act3')).toEqual({
      HP: 12,
      STR: 2,
      MAG: 2,
      SKL: 8,
      SPD: 2,
      DEF: 5,
      RES: 2,
      LCK: 2,
      MOV: 2, // prettier-ignore
    });
  });

  it('the Iron Wall and the Blade Lord keep only what every boss has', () => {
    for (const name of ['Iron Wall', 'Blade Lord'])
      expect(new Set(Object.values(gained(throne(name), 'act3'))), name).toEqual(new Set([2]));
  });

  it('a throne saved before he had any keeps the boss bonus alone', () => {
    const saved = throne('Berserker King');
    delete saved.statBonus;
    expect(gained(saved, 'act3')).toMatchObject({ HP: 2, DEF: 2, SKL: 6 });
  });
});

it('the scene and the harness give a spawn the same stats', () => {
  const scene = new BattleScene();
  scene.gameData = data;
  scene.battleParams = { act: 'act3' };
  scene.enemyUnits = [];
  scene.addUnitGraphic = () => {};
  const spawn = { className: 'Berserker', level: 17, col: 0, row: 0, isBoss: true, name: 'B', statBonus: { HP: 10 } }; // prettier-ignore
  const base = plain('Berserker', 17, 'act3');
  installSeed(77);
  const drawn = scene.addEnemyFromSpawn(spawn);
  expect(drawn.stats.HP).toBe(base.stats.HP + 12);
  expect(drawn.currentHP).toBe(drawn.stats.HP);
  expect(drawn.stats.SKL).toBe(base.stats.SKL + 6);
  expect(spawned(spawn, 'act3').stats).toEqual(drawn.stats);
});
