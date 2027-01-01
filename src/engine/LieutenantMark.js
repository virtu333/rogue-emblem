// LieutenantMark.js — the Lieutenant's marked stop (docs/specs/lieutenant-marks.md).
// Pure: no Phaser, no unseeded randomness.
//
// He sees the road before the army walks it. On the rungs whose difficulty.json names acts in
// `lieutenantMarkActs`, each of those acts' route maps opens with one ordinary battle already his:
// it is an elite seize fight (a captain on the throne, the elite loot) held by his own hooded
// soldiers. The mark is set once, as the act's map is drawn, and stays where it is. It always
// stands beside another stop of its row, so a road can go round it, and never in the act's first
// two rows.
//
// It is stored as `battleParams.lieutenantMark: true` on the node. Every other param is an elite
// battle's own, so an older client plays the fight as it is and only misses whose it is.
//
// The Eclipse never takes a marked stop, and the Cartographer never redraws one (both through
// EclipseSystem.nodeFallExemption). A redrawn road (RouteRedraw.js) that threw the mark away sets
// one on the new road: Valor buys another road, not one he has not seen.

import { NODE_TYPES } from '../utils/constants.js';
import { isAuthoredNode, isDescentMap } from './Descent.js';
import { withEclipseSeed } from './EclipseSystem.js';
import { convertNodeToRoutBattle } from './NodeMapGenerator.js';
import { isPrologueRun } from './ScriptedBattle.js';

/** Rows a mark prefers to keep clear at each end of an act: [from the start, from the boss]. */
const PREFERRED_MARGIN = Object.freeze([3, 4]);
/** Rows it always keeps clear: the opening fights, and the Ruins and the boss. */
const LEAST_MARGIN = Object.freeze([2, 3]);

/** True for the Lieutenant's stop (and for its battle params). */
export function isLieutenantMark(nodeOrParams) {
  return (nodeOrParams?.battleParams || nodeOrParams)?.lieutenantMark === true;
}

/** True when this run's rung sets a mark in `actId`. */
export function actHasLieutenantMark(run, actId) {
  if (!run || isPrologueRun(run)) return false;
  const acts = run.difficultyModifiers?.lieutenantMarkActs;
  return Array.isArray(acts) && acts.includes(actId);
}

/** Every node a road from `fromIds` can still come to. */
function reachableFrom(byId, fromIds) {
  const seen = new Set();
  const queue = [...fromIds];
  while (queue.length) {
    for (const id of byId.get(queue.pop())?.edges || [])
      if (byId.has(id) && !seen.has(id)) {
        seen.add(id);
        queue.push(id);
      }
  }
  return seen;
}

/**
 * The stops he could take, the best list that is not empty: an ordinary battle (never an elite,
 * an ambush, an event's fight or a set piece) that the party can reach and can also pass by. He
 * leaves a battle with a village or a caravan alone while there is another, because those would
 * go with the fight he replaces, and would rather not stand next to another elite on a road.
 * @param {object} nodeMap
 * @param {{ fromId?: string|null }} [options] where the party stands (default: the start)
 */
export function lieutenantMarkCandidates(nodeMap, { fromId = null } = {}) {
  const nodes = Array.isArray(nodeMap?.nodes) ? nodeMap.nodes : [];
  const byId = new Map(nodes.map((node) => [node.id, node]));
  const from = byId.has(fromId) ? fromId : nodeMap?.startNodeId;
  const reachable = reachableFrom(byId, [from]);
  const rows = nodes.length ? Math.max(...nodes.map((node) => node.row)) + 1 : 0;
  // Every road steps one row at a time, so a stop can be passed by when its row holds another
  // the party can reach.
  const passable = (node) =>
    nodes.some((other) => other !== node && other.row === node.row && reachable.has(other.id));
  const open = nodes.filter((node) => {
    const params = node.battleParams;
    return (
      node.type === NODE_TYPES.BATTLE &&
      !!params &&
      params.isElite !== true &&
      !params.setPiece &&
      !node.isAmbush &&
      !node.eventBattle &&
      !node.eclipse &&
      !node.completed &&
      !node.encounterLocked &&
      !isAuthoredNode(node) &&
      reachable.has(node.id) &&
      passable(node)
    );
  });
  const within = ([first, last]) => open.filter((n) => n.row >= first && n.row <= rows - last);
  const plain = (list) =>
    list.filter((n) => !n.battleParams.hasVillage && !n.battleParams.hasCaravan);
  const elite = (node) => node?.battleParams?.isElite === true;
  const alone = (list) =>
    list.filter(
      (n) =>
        !n.edges.some((id) => elite(byId.get(id))) &&
        !nodes.some((parent) => elite(parent) && parent.edges.includes(n.id)),
    );
  const near = within(PREFERRED_MARGIN);
  const wide = within(LEAST_MARGIN);
  return (
    [alone(plain(near)), plain(near), plain(wide), near, wide].find((list) => list.length > 0) || []
  );
}

/**
 * Set the act's mark on `nodeMap`, in place, when the run's rung has one there. `draw` counts the
 * times the road was drawn, so a redrawn road's mark is its own. Changes nothing on a map that
 * holds a mark ahead already, or that leaves him no battle a road could pass by.
 * @returns {string|null} the marked node's id
 */
export function markLieutenantStop(run, nodeMap, { draw = 0, fromId = null } = {}) {
  const actId = nodeMap?.actId;
  if (!actHasLieutenantMark(run, actId) || isDescentMap(nodeMap)) return null;
  if (nodeMap.nodes.some((node) => isLieutenantMark(node) && !node.completed)) return null;
  const candidates = lieutenantMarkCandidates(nodeMap, { fromId });
  if (!candidates.length) return null;
  const key = `lieutenant-mark:${Number(run.runSeed) >>> 0}:${actId}:${draw}`;
  return withEclipseSeed(key, () => {
    const node = candidates[Math.floor(Math.random() * candidates.length)];
    convertNodeToRoutBattle(node, actId, run.gameData?.mapTemplates, {
      objective: 'seize',
      fogChanceBonus: run.getDifficultyModifier('fogChanceBonus', 0),
      halfFogChance: run.difficultyId === 'normal',
      extraParams: { isElite: true, lieutenantMark: true },
    });
    return node.id;
  });
}
