// His door (docs/specs/last-thread.md): with all four keepsakes nobody strikes first, so Sera can
// walk up and talk. Ways it breaks: a foe that moves or strikes anyway, a red zone or a red thread
// that says it will, a wave that arrives in the middle of it, a blow that leaves half of them
// standing still, or a save that forgets it.

import { beforeEach, describe, expect, it, vi } from 'vitest';
import { loadGameData } from './testData.js';
import { AIController } from '../src/engine/AIController.js';
import { serializeBattleUnit } from '../src/engine/BattleUnitState.js';
import { sightView } from '../src/engine/LieutenantSight.js';
import { resolveBattleReinforcements } from '../src/engine/ReinforcementSpawns.js';
import { enemyThreatTiles } from '../src/engine/ThreatForecast.js';
import { callTruce, keepsTruce, partTheWay, settleTruce, truceHolds } from '../src/engine/Truce.js';
import { damageUnit } from '../src/engine/UnitHealth.js';
import { applyCondition } from '../src/engine/StatusConditionSystem.js';

const gameData = loadGameData();
const sword = () => ({ name: 'Iron Sword', type: 'Sword', might: 5, hit: 90, crit: 0, weight: 5, range: '1' }); // prettier-ignore
const unit = (name, col, row, over = {}) => {
  const weapon = sword();
  return {
    name,
    faction: 'enemy',
    className: 'Hero',
    col,
    row,
    mov: 5,
    moveType: 'Infantry',
    stats: { HP: 30, STR: 10, MAG: 0, SKL: 8, SPD: 8, DEF: 5, RES: 5, LCK: 3 },
    currentHP: 30,
    weapon,
    inventory: [weapon],
    proficiencies: [{ type: 'Sword', rank: 'Mast' }],
    skills: [],
    ...over,
  };
};
const grid = {
  cols: 12,
  rows: 9,
  mapLayout: Array.from({ length: 9 }, () => Array(12).fill(12)),
  getMovementRange: (col, row) => new Map([[`${col},${row}`, 0]]),
  getAttackRange: (col, row) => [
    { col: col - 1, row },
    { col: col + 1, row },
  ],
  findPath: () => null,
  getMoveCost: () => 1,
  getTerrainAt: () => ({ name: 'Floor', moveCost: { Infantry: 1 } }),
};

describe('a truce', () => {
  let boss, guard, far, all;
  beforeEach(() => {
    boss = unit('The Lieutenant', 1, 4, { isBoss: true });
    guard = unit('Hero', 4, 4);
    far = unit('Sniper', 8, 2);
    all = [boss, guard, far];
    callTruce(all);
  });

  const phase = async () => {
    const acts = { onMoveUnit: vi.fn(), onAttack: vi.fn(), onUnitDone: vi.fn() };
    const ai = new AIController(grid, gameData, { objective: 'rout' });
    ai._delay = async () => {};
    const army = [unit('Sera', 5, 4, { faction: 'player' })]; // right beside the guard
    await ai.processEnemyPhase(all, army, [], { ...acts, turnNumber: 3 });
    return acts;
  };

  it('keeps every foe still and harmless, and the guard fights again once one is hurt', async () => {
    const held = await phase();
    expect(held.onAttack).not.toHaveBeenCalled();
    expect(held.onMoveUnit).not.toHaveBeenCalled();
    expect(held.onUnitDone).toHaveBeenCalledTimes(3);
    for (const foe of all) foe.hasActed = false;
    damageUnit(far, 4); // the one farthest away
    expect((await phase()).onAttack).toHaveBeenCalledTimes(1);
  });

  it('shows no red zone for them until it ends', () => {
    const ctx = { grid, enemyUnits: all, positions: () => new Map() };
    expect(enemyThreatTiles(ctx, guard, new Map()).damage.size).toBe(0);
    damageUnit(boss, 1);
    expect(settleTruce(all)).toBe(true);
    expect(enemyThreatTiles(ctx, guard, new Map()).damage.size).toBeGreaterThan(0);
  });

  it.each([
    ['a wound', () => damageUnit(guard, 1)],
    ['a status', () => applyCondition(guard, 'sleep', { turns: 2 })],
    ['a death', () => (guard.currentHP = 0)],
    ['one gone from the field', () => all.splice(1, 1)],
  ])('ends for all of them, once, with %s', (_, hurt) => {
    expect(settleTruce(all)).toBe(false);
    hurt();
    expect(settleTruce(all)).toBe(true);
    expect(truceHolds(all)).toBe(false);
    expect(settleTruce(all)).toBe(false);
  });

  it('is in the save', () => {
    const back = all.map((u) => serializeBattleUnit(u));
    expect(back.every(keepsTruce)).toBe(true);
    expect(settleTruce(back)).toBe(false);
  });

  it('lets no wave in and foresees no double turn', () => {
    const battleConfig = {
      mapLayout: grid.mapLayout,
      reinforcements: { waves: [{ turn: 2, count: [2, 2], edges: ['left'] }], spawnEdges: ['left'] }, // prettier-ignore
    };
    const wave = () =>
      resolveBattleReinforcements({ turn: 2, battleConfig, battleParams: {}, gameData, enemyUnits: all }); // prettier-ignore
    const sight = { by: 'lieutenant', doubleTurn: { every: 3, from: 3 }, threads: true };
    const seen = () => sightView({ sight, state: null, enemyUnits: all, turn: 1 }).turnsLeft;
    expect(wave().spawns).toHaveLength(0);
    expect(seen()).toBeNull();
    damageUnit(boss, 1);
    settleTruce(all);
    expect(wave().spawns).toHaveLength(2);
    expect(seen()).toBe(2);
  });

  it('clears the boss’s own row, and puts nobody on a wall or on somebody', () => {
    const walls = new Set(['4,3', '4,5']);
    const next = unit('Hero', 6, 4);
    const other = unit('Paladin', 6, 5);
    all.push(next, other);
    const taken = (col, row) => all.some((u) => u.col === col && u.row === row);
    const moves = partTheWay({
      enemyUnits: all,
      boss,
      board: {
        cols: 12,
        rows: 9,
        isOccupied: taken,
        moveCostAt: (col, row) => (walls.has(`${col},${row}`) ? '--' : 1),
      },
    });
    expect(all.filter((u) => u.row === 4)).toEqual([boss]);
    expect(moves.map((m) => m.unit)).toEqual([guard, next]);
    expect(walls.has(`${guard.col},${guard.row}`)).toBe(false);
    expect(new Set(all.map((u) => `${u.col},${u.row}`)).size).toBe(all.length);
  });
});
