// ChestStops - which stops of a route hold a treasure chest (docs/specs/chests.md) or, where there
// is none, a hidden shop (docs/specs/hidden-shop.md). Pure. Run over the finished road, after its
// goals are set (BattleGoalMix.js); ChestSystem.js and HiddenShop.js put them on the stop's map and
// hold the rules of the battle.
import { fnv1a, mulberry32 } from './CasterGear.js';
import { CHEST_ACTS } from './ChestSystem.js';
import { isAuthoredNode, isDescentMap } from './Descent.js';
import { villageKindFor } from './VillageKinds.js';
import { isPrologueRun, isScriptedBattle } from './ScriptedBattle.js';
import { NODE_TYPES } from '../utils/constants.js';

/** The chance that a battle with nothing else of its own on the map holds a chest. */
export const CHEST_CHANCE = 0.3;
/** The chance that such a battle without a chest holds a hidden shop (the route map never says). */
export const HIDDEN_SHOP_CHANCE = 0.2;
/** The first row that may hold one: a run's opening battle teaches enough as it is. */
export const CHEST_MIN_ROW = 1;
/** An ordinary or elite battle of the road, its map not yet drawn, that no story or rule claims. */
function isOpenStop(node) {
  const params = node?.battleParams;
  return Boolean(
    node?.type === NODE_TYPES.BATTLE &&
    params &&
    CHEST_ACTS.includes(params.act) &&
    !params.hasCaravan &&
    !params.setPiece &&
    !params.lieutenantMark &&
    !params.isRecruitBattle &&
    !params.isAmbush &&
    !node.isAmbush &&
    !node.eventBattle &&
    !node.eclipse &&
    !node.completed &&
    !node.encounterLocked &&
    !isScriptedBattle(params) &&
    !isAuthoredNode(node),
  );
}

/**
 * Mark the stops of `nodeMap` that hold a chest (`battleParams.hasChest`), in place, from
 * `fromRow` on, and a share of the others that hold a hidden shop (`hasHiddenShop`). Each roll
 * comes from the stop's own battle seed, so a redrawn stop rolls anew. A stop with a village holds
 * neither: its village gets a kind instead (`villageKind`, VillageKinds.js).
 * @returns {string[]} the ids of the stops with a chest
 */
export function assignChests(run, nodeMap, { fromRow = 0 } = {}) {
  if (!Array.isArray(nodeMap?.nodes) || isPrologueRun(run) || isDescentMap(nodeMap)) return [];
  const marked = [];
  for (const node of nodeMap.nodes) {
    if (node.row < fromRow || !isOpenStop(node)) continue;
    const seed = Number(node.battleParams.battleSeed) >>> 0;
    if (node.battleParams.hasVillage) {
      const kind = villageKindFor(seed);
      if (kind) node.battleParams.villageKind = kind;
      continue;
    }
    if (node.row < CHEST_MIN_ROW) continue;
    if (mulberry32(fnv1a(`chest:${seed}`))() >= CHEST_CHANCE) {
      if (mulberry32(fnv1a(`hidden-shop:${seed}`))() < HIDDEN_SHOP_CHANCE)
        node.battleParams.hasHiddenShop = true;
      continue;
    }
    node.battleParams.hasChest = true;
    marked.push(node.id);
  }
  return marked;
}
