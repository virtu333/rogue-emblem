// A chest in a headless battle, played through the harness's own menu as an agent plays it
// (docs/specs/chests.md), and the sides of the rule that only movement shows: the foes' turns
// leave it alone, and a unit sent over ice, a push or a warp never lands on it.
import { afterEach, describe, expect, it } from 'vitest';
import { HeadlessBattle } from './HeadlessBattle.js';
import { installSeed, restoreMathRandom } from '../../sim/lib/SeededRNG.js';
import { loadGameData } from '../testData.js';
import { breakChest } from '../../src/engine/ChestSystem.js';
import { RunManager } from '../../src/engine/RunManager.js';
import { learnSkill } from '../../src/engine/UnitManager.js';
import { TERRAIN } from '../../src/utils/constants.js';

const data = loadGameData();
afterEach(() => restoreMathRandom());

function chestBattle(seed = 7) {
  installSeed(seed);
  const run = new RunManager(data);
  run.startRun({ runSeed: seed, applyBlessingsAtStart: false });
  const battle = new HeadlessBattle(
    data,
    {
      act: 'act1',
      objective: 'rout',
      templateId: 'open_field',
      difficultyId: 'normal',
      deployCount: run.roster.length,
      levelRange: [1, 2],
      row: 3,
      battleSeed: seed,
      hasChest: true,
    },
    structuredClone(run.roster),
    { runManager: run },
  );
  battle.init();
  const { chest } = battle.battleConfig;
  expect(chest).toBeTruthy();
  const closed = () => battle.grid.mapLayout[chest.row][chest.col] === TERRAIN.Chest;
  return { battle, run, chest, closed };
}

/** A free tile beside the chest that the unit can stand on. */
function beside(battle, chest) {
  return [[0, 1], [0, -1], [1, 0], [-1, 0]] // prettier-ignore
    .map(([dc, dr]) => ({ col: chest.col + dc, row: chest.row + dr }))
    .find(
      ({ col, row }) =>
        Number.isFinite(battle.grid.getMoveCost(col, row, 'Cavalry')) &&
        ![...battle.playerUnits, ...battle.enemyUnits].some((u) => u.col === col && u.row === row),
    );
}
const labels = (battle) => battle.getAvailableActions().map((a) => a.label);
const holds = (battle, run, uid) =>
  [
    ...battle.playerUnits.flatMap((u) => [...u.inventory, ...u.consumables]),
    ...run.accessories,
    ...run.convoy.weapons,
    ...run.convoy.consumables,
  ].filter((item) => item.uid === uid).length;

describe('a chest in a headless battle', () => {
  it('break it, walk onto it: the item is the army’s, once', () => {
    const { battle, run, chest, closed } = chestBattle();
    const [breaker, taker] = battle.playerUnits.filter((u) => u.weapon?.range === '1');
    battle.enemyUnits = battle.enemyUnits.slice(0, 1);
    Object.assign(battle.enemyUnits[0], { col: 0, row: 0, currentHP: 99 });
    Object.assign(breaker, beside(battle, chest));
    Object.assign(taker, beside(battle, chest));

    battle.selectUnit(taker.name);
    expect(battle.movementRange.has(`${chest.col},${chest.row}`)).toBe(false);
    battle.cancel();

    battle.selectUnit(breaker.name);
    battle.moveTo(breaker.col, breaker.row);
    expect(labels(battle)).toContain('Break Chest');
    expect(labels(battle)).not.toContain('Steal: Chest');
    battle.chooseAction('Break Chest');
    expect(closed()).toBe(false);
    expect(breaker.hasActed).toBe(true);
    expect(holds(battle, run, chest.uid)).toBe(0);

    battle.selectUnit(taker.name);
    battle.moveTo(chest.col, chest.row);
    battle.chooseAction('Wait');
    expect(holds(battle, run, chest.uid)).toBe(1);
    expect(battle._chestState.status).toBe('taken');
  });

  it('the winning blow struck from the broken chest takes the item', () => {
    const { battle, run, chest } = chestBattle();
    breakChest(battle._chestState);
    Object.assign(battle.playerUnits[0], { col: chest.col, row: chest.row });
    battle.enemyUnits.length = 0;
    expect(battle._checkBattleEnd()).toBe(true);
    expect(holds(battle, run, chest.uid)).toBe(1);
  });

  it('a Thief walks onto the closed chest and steals from it in the same action', () => {
    const { battle, run, chest, closed } = chestBattle();
    const thief = battle.playerUnits[0];
    learnSkill(thief, 'steal');
    Object.assign(thief, beside(battle, chest));
    battle.selectUnit(thief.name);
    battle.moveTo(chest.col, chest.row);
    expect(closed()).toBe(true);
    expect(labels(battle)).toContain('Steal: Chest');
    battle.chooseAction('Steal: Chest');
    expect(closed()).toBe(false);
    expect(thief.hasActed).toBe(true);
    expect(holds(battle, run, chest.uid)).toBe(1);
  });

  it('the foes play whole turns and never stand on it, open it or take what lies there', async () => {
    for (const seed of [7, 19, 31]) {
      const { battle, chest, closed } = chestBattle(seed);
      for (const foe of battle.enemyUnits) {
        foe.aiMode = 'chase';
        learnSkill(foe, 'steal');
      }
      for (const unit of battle.playerUnits) unit.stats.HP = unit.currentHP = 999;
      for (let turn = 0; turn < 3; turn++) {
        for (const unit of battle.playerUnits) unit.hasActed = false;
        await battle.endTurn();
        await battle._processEnemyPhase();
        expect(battle.enemyUnits.some((u) => u.col === chest.col && u.row === chest.row)).toBe(
          false,
        );
      }
      expect(closed()).toBe(true);
      expect(battle._chestState.status).toBe('closed');
    }
  });
});
