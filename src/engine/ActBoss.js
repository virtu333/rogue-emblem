// ActBoss.js - who waits at the end of an act, and the ground and soldiers he likes
// (docs/specs/act-bosses.md). Pure: no Phaser, no unseeded randomness.
//
// The act's boss is chosen as its route map is drawn, on a keyed stream of his own, and kept on
// the boss stop as `battleParams.actBoss` (SeatedBoss.js seats him by that name). So the road can
// say who he is from the act's first stop, and his fight can be shaped to him:
//
// * `usualMaps` (enemies.json `bosses.<act>`): the seize maps he holds `usualMapChance` of the
//   time. The act's other maps still come up, in their own proportions.
// * `soldierWeights`: how much likelier his soldiers are to be of his own kind (BossSoldiers.js).
//   The foe count, levels, gear and reinforcements are the act's, and every class of the act can
//   still turn up.
//
// A route map saved before this has no `actBoss`: its boss is drawn when the battle is built and
// the fight is the act's plain one.

import { NODE_TYPES } from '../utils/constants.js';
import { keyedBattleRandom } from './BattleRng.js';
import { isAuthoredNode, isDescentMap } from './Descent.js';
import { withEclipseSeed } from './EclipseSystem.js';
import { rollBiome } from './MapGenerator.js';
import { pickTemplateForNode } from './NodeMapGenerator.js';
import { isPrologueRun } from './ScriptedBattle.js';
import { possibleSeats } from './SeatedBoss.js';
import { isTemplateDrawable } from './TemplateLayout.js';

/** Draws before a fight on other ground settles for the map it has (an act with only his). */
const OTHER_MAP_DRAWS = 24;

/** The act's seize maps a boss calls his own, in the order his entry lists them. */
function usualMapsOf(boss, mapTemplates, actId) {
  const names = Array.isArray(boss?.usualMaps) ? boss.usualMaps : [];
  return names.filter((id) =>
    (mapTemplates?.seize || []).some(
      (t) =>
        t.id === id && isTemplateDrawable(t) && (!Array.isArray(t.acts) || t.acts.includes(actId)),
    ),
  );
}

/** A map of the act that is not one of his: the road's own draw when it will do, else a new one. */
function otherMap(run, node, actId, usual, key) {
  if (node.templateId && !usual.includes(node.templateId)) return node.templateId;
  return withEclipseSeed(key, () => {
    for (let i = 0; i < OTHER_MAP_DRAWS; i++) {
      const biome = rollBiome(actId);
      const template = pickTemplateForNode(
        'seize',
        run.gameData?.mapTemplates,
        actId,
        true,
        biome,
        {
          row: node.row,
        },
      );
      if (template && !usual.includes(template.id)) return template.id;
    }
    return node.templateId;
  });
}

/**
 * Choose the act's boss and his ground on a freshly drawn route map, in place. Nothing but the
 * boss stop changes. An act whose bosses name no maps (the finale), the prologue and the Descent
 * are left alone.
 * @param {object} run a RunManager (runSeed, difficultyId, gameData)
 * @param {object} nodeMap the act's new route map
 * @returns {string|null} the boss's name
 */
export function seatActBoss(run, nodeMap) {
  const actId = nodeMap?.actId;
  if (!run || !actId || isPrologueRun(run) || isDescentMap(nodeMap)) return null;
  const node = (nodeMap.nodes || []).find((n) => n.id === nodeMap.bossNodeId);
  if (node?.type !== NODE_TYPES.BOSS || !node.battleParams || isAuthoredNode(node)) return null;
  const seats = possibleSeats(
    { act: actId, isBoss: true, difficultyId: run.difficultyId },
    { enemies: run.gameData?.enemies },
  );
  if (!seats.some((boss) => Array.isArray(boss.usualMaps))) return null;

  const key = `act-boss:${actId}`;
  const random = keyedBattleRandom(Number(run.runSeed) >>> 0, key);
  const [whoRoll, groundRoll, mapRoll] = [random(), random(), random()];
  const boss = seats[Math.floor(whoRoll * seats.length)];
  node.battleParams.actBoss = boss.name;

  const usual = usualMapsOf(boss, run.gameData?.mapTemplates, actId);
  if (usual.length) {
    const templateId =
      groundRoll < (boss.usualMapChance ?? 1)
        ? usual[Math.floor(mapRoll * usual.length)]
        : otherMap(run, node, actId, usual, `${key}:${Number(run.runSeed) >>> 0}`);
    node.templateId = templateId;
    node.battleParams.templateId = templateId;
  }
  return boss.name;
}
