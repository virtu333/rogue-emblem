// The double turn's reach (ThreatForecast.eachStop) walks once from every tile a foe can stop on,
// all at the same time. What could go wrong: on some map it reaches a tile the two walks cannot,
// or misses one they can (a long ice slide stops where the allowance runs out, so there the walks
// differ by where they began); or it is as slow as the walk from each tile it stands in for.
import { afterEach, describe, expect, it } from 'vitest';
import { loadGameData } from './testData.js';
import { HeadlessGrid } from './harness/HeadlessGrid.js';
import { installSeed, restoreMathRandom } from '../sim/lib/SeededRNG.js';
import { generateBattle } from '../src/engine/MapGenerator.js';
import { enemyThreatTiles } from '../src/engine/ThreatForecast.js';

const data = loadGameData();
const SWORD = data.weapons.find((w) => w.name === 'Iron Sword');
afterEach(() => restoreMathRandom());

const classOf = (name) => data.classes.find((c) => c.name === name);
// MOV 4 to 7 by turns: a slide cut short needs an allowance that runs out on it.
const foeAt = (spawn, i) => {
  const mov = 4 + (i % 4);
  const cls = classOf(spawn.className);
  return {
    name: spawn.className,
    faction: 'enemy',
    col: spawn.col,
    row: spawn.row,
    currentHP: 20,
    mov,
    moveType: cls.moveType,
    stats: { HP: 20, MOV: mov, STR: 5, SPD: 5 },
    weapon: SWORD,
    inventory: [SWORD],
    skills: [],
  };
};

/** A generated seize battle on `templateId`, its grid counting every search. */
function board(templateId, act, seed) {
  installSeed(seed);
  const config = generateBattle(
    { act, objective: 'seize', templateId, isElite: true, row: 5, levelRange: [5, 8] },
    data,
  );
  restoreMathRandom();
  const grid = new HeadlessGrid(config.cols, config.rows, data.terrain, config.mapLayout);
  const counted = { searches: 0 };
  const walk = grid.getMovementRange.bind(grid);
  grid.getMovementRange = (...args) => {
    counted.searches++;
    return walk(...args);
  };
  const foes = config.enemySpawns.map(foeAt);
  const positions = new Map();
  for (const u of foes) positions.set(`${u.col},${u.row}`, { faction: 'enemy' });
  // The army stands half way up the field, in the way.
  config.playerSpawns.slice(0, 6).forEach((t, i) => {
    const key = `${Math.floor(config.cols / 2)},${(t.row + i * 2) % config.rows}`;
    if (!positions.has(key)) positions.set(key, { faction: 'player' });
  });
  return { config, grid, walk, foes, positions, counted };
}

/** The tiles a foe can strike after two walks, each taken on its own. */
function twoWalks({ walk, positions }, foe) {
  const from = (col, row, held) =>
    [...walk(col, row, foe.mov, foe.moveType, held, 'enemy', 0)]
      .filter(([, entry]) => entry.stoppable !== false)
      .map(([key]) => key.split(',').map(Number));
  const first = from(foe.col, foe.row, positions);
  const stops = new Set(first.map(String));
  if (first.length > 1) {
    const left = new Map(positions);
    left.delete(`${foe.col},${foe.row}`);
    for (const [c, r] of first) for (const stop of from(c, r, left)) stops.add(String(stop));
  }
  return stops;
}
const strikesFrom = (grid, stops) =>
  new Set(
    [...stops].flatMap((key) => {
      const [c, r] = key.split(',').map(Number);
      return grid.getAttackRange(c, r, SWORD).map((t) => `${t.col},${t.row}`);
    }),
  );
const ctxOf = ({ grid, foes, positions }) => ({
  grid,
  enemyUnits: foes,
  positions: () => positions,
  foesGoTwice: true,
});

describe('the second walk', () => {
  // Each map once an act, with what the search costs: [walks from each tile, walks made].
  const cost = { ice: [0, 0], dry: [0, 0], foes: 0 };

  it('reaches just what two walks do, on every seize map', () => {
    for (const template of data.mapTemplates.seize)
      for (const act of template.acts)
        for (const seed of [1, 2]) {
          const b = board(template.id, act, seed);
          const ice = b.config.mapLayout.flat().some((i) => data.terrain[i].name === 'Ice');
          const tally = cost[ice ? 'ice' : 'dry'];
          for (const foe of b.foes) {
            const due = [...strikesFrom(b.grid, twoWalks(b, foe))].sort();
            b.counted.searches = 0;
            const shown = [...enemyThreatTiles(ctxOf(b), foe, b.positions).damage].sort();
            expect(shown, `${template.id} ${act} seed ${seed} ${foe.name}`).toEqual(due);
            tally[0] += 1;
            tally[1] += b.counted.searches;
            cost.foes++;
          }
        }
    expect(cost.foes).toBeGreaterThan(300);
    expect(cost.ice[0]).toBeGreaterThan(20);
  });

  it('takes two searches a foe, whatever the map, unless a slide can stop short', () => {
    expect(cost.dry[1]).toBeLessThanOrEqual(cost.dry[0] * 2);
    // On ice a slide that can stop short is settled walk by walk: 12 or so, where one a tile is 30.
    expect(cost.ice[1]).toBeLessThan(cost.ice[0] * 15);
  });
});
