// A prologue begun before the second item rename (#473) must still be playable. Its authored
// loot and shop stock are saved as bare item names, in the locked battle configs and on the
// nodes; a name the walk misses made the P2 victory throw before it saved (the game hung) and
// the shops refuse to open. The fixture is a real save written by the build before #473.
//
// Also: such a save already opened (and stamped revision 2) by a build that missed those names
// must be walked again.
import { readFileSync } from 'fs';
import { describe, expect, it } from 'vitest';
import { RunManager } from '../src/engine/RunManager.js';
import { deployLimitsForParams, runDeployLimits } from '../src/engine/BattleDeployCount.js';
import { prepareBattleRewards } from '../src/engine/PendingBattleRewards.js';
import { buildPrologueShopStock } from '../src/engine/Prologue.js';
import { ITEM_RENAMES } from '../src/engine/ItemNameMigration.js';
import { loadGameData } from './testData.js';

const data = loadGameData();
const oldSave = (edit = {}) => ({
  ...JSON.parse(
    readFileSync(new URL('./fixtures/saves/pre473-prologue-start.json', import.meta.url), 'utf8'),
  ),
  ...edit,
});

/** Every string in `node` that is an item's old name, by its path. */
function oldNames(node, path = '', out = []) {
  if (typeof node === 'string') {
    if (Object.hasOwn(ITEM_RENAMES, node)) out.push(`${path} = ${node}`);
  } else if (node && typeof node === 'object')
    for (const key of Object.keys(node)) oldNames(node[key], `${path}.${key}`, out);
  return out;
}

it('a prologue begun when P4 fielded three of its four opens it with a start tile for everyone', () => {
  // The fixture locked P4's map with three start tiles, which would bring back the choice of
  // who stays behind.
  expect(oldSave().battleConfigsByNodeId.prologue_5.playerSpawns).toHaveLength(3);
  const run = RunManager.fromJSON(oldSave(), data);
  const army = data.prologue.chapters.find((c) => c.id === 'p4_quarry_gate').roster;
  const { max } = runDeployLimits(run, deployLimitsForParams({ act: 'act1' }), {
    lockedSpawnCount: run.getLockedSpawnCount('prologue_5'),
  });
  expect(max).toBeGreaterThanOrEqual(army.length);
  // Every start and spare tile is one of its own.
  const { playerSpawns, formationSpares } = run.battleConfigsByNodeId.prologue_5;
  const tiles = [...playerSpawns, ...formationSpares].map((t) => `${t.col},${t.row}`);
  expect(new Set(tiles).size).toBe(tiles.length);
});

describe.each([
  ['as the old build saved it', {}],
  ['already stamped by a build that missed these names', { itemNamesRevision: 2 }],
])('a prologue save from before the renames, %s', (_label, edit) => {
  it('holds old names in its loot and stock, and none once loaded', () => {
    expect(oldNames(oldSave(edit)).length).toBeGreaterThan(0);
    const run = RunManager.fromJSON(oldSave(edit), data);
    expect(oldNames(JSON.parse(JSON.stringify(run.toJSON())))).toEqual([]);
  });

  it('every chapter with loot can prepare its victory reward', () => {
    const run = RunManager.fromJSON(oldSave(edit), data);
    const chapters = Object.entries(run.battleConfigsByNodeId).filter(([, c]) => c.loot);
    expect(chapters.length).toBeGreaterThan(0);
    for (const [nodeId, config] of chapters) {
      run.pendingBattleReward = null;
      prepareBattleRewards(run, data, { nodeId, authoredLoot: config.loot });
      expect(run.pendingBattleReward.choices, nodeId).toHaveLength(config.loot.length);
    }
  });

  it('both prologue shops can open', () => {
    const run = RunManager.fromJSON(oldSave(edit), data);
    const shops = run.nodeMap.nodes.filter((n) => n.prologueStock);
    expect(shops.length).toBe(2);
    for (const node of shops)
      expect(buildPrologueShopStock(node.prologueStock, data), node.id).toHaveLength(
        node.prologueStock.length,
      );
  });
});
