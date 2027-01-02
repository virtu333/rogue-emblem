// BattleGoalMix.js — what the battles of an act's route ask for (docs/specs/map-variety.md).
// Pure: no Phaser, no unseeded randomness.
//
// NodeMapGenerator draws the road: where the battles are, their maps, and the elite Seize and
// Escape fights of an act's later rows. Left at that, nearly every ordinary battle is "defeat
// everyone". This pass goes over the finished road on a keyed stream of its own, so no road, map
// or loot of an existing seed moves, and changes only what a stop asks for:
//   - some ordinary battles become an Escape, at an ordinary battle's rewards (not an elite);
//   - about half the recruit stops become a Rescue (`battleParams.rescue`, RescueObjective.js).
// The captain maps (the Warband, the Bandit Camp, Two Camps...) need no pass: they are templates
// of the ordinary pool.
//
// A stop that holds something of its own is left alone: a village or a caravan (an Escape has
// neither), an elite, an ambush, an event's fight, a set piece, a marked or an authored stop.
import { NODE_TYPES } from '../utils/constants.js';
import { isAuthoredNode, isDescentMap } from './Descent.js';
import { withEclipseSeed } from './EclipseSystem.js';
import { convertNodeToRoutBattle } from './NodeMapGenerator.js';
import { isPrologueRun } from './ScriptedBattle.js';

/** An ordinary battle's chance of becoming an Escape. */
export const EXTRA_ESCAPE_CHANCE = 0.2;
/** The first row that may, by act: a run's first fights are on a field the army can hold. */
export const EXTRA_ESCAPE_MIN_ROW = Object.freeze({ act1: 3, default: 2 });
/** A recruit stop's chance of being a Rescue. */
export const RESCUE_CHANCE = 0.5;

const isEscape = (node) => node?.battleParams?.objective === 'escape';

/** An ordinary "defeat everyone" stop that holds nothing else. */
function isPlainRout(node) {
  const params = node.battleParams;
  return (
    node.type === NODE_TYPES.BATTLE &&
    params?.objective === 'rout' &&
    params.isElite !== true &&
    !params.hasVillage &&
    !params.hasCaravan &&
    !params.setPiece &&
    !node.isAmbush &&
    !node.eventBattle &&
    !node.eclipse &&
    !node.completed &&
    !node.encounterLocked &&
    !isAuthoredNode(node)
  );
}

/**
 * Set the goals of `nodeMap`'s stops, in place. `draw` counts the times the road was drawn (a
 * redrawn road's goals are its own) and `fromRow` leaves the rows before it as they are.
 * Every stop takes its one roll whether or not it can change, so one stop never moves another's.
 * @returns {{ escapes: string[], rescues: string[] }} the changed stops' ids
 */
export function mixBattleGoals(run, nodeMap, { draw = 0, fromRow = 0 } = {}) {
  const changed = { escapes: [], rescues: [] };
  const actId = nodeMap?.actId;
  if (!run || !Array.isArray(nodeMap?.nodes) || isPrologueRun(run) || isDescentMap(nodeMap))
    return changed;
  const { nodes } = nodeMap;
  const byId = new Map(nodes.map((node) => [node.id, node]));
  // Two Escapes in a row ask the same thing twice.
  const besideEscape = (node) =>
    node.edges.some((id) => isEscape(byId.get(id))) ||
    nodes.some((other) => isEscape(other) && other.edges.includes(node.id));
  const seed = Number(run.runSeed) >>> 0;
  const minRow = EXTRA_ESCAPE_MIN_ROW[actId] ?? EXTRA_ESCAPE_MIN_ROW.default;
  for (const node of nodes) {
    if (node.row < fromRow) continue;
    withEclipseSeed(`battle-goals:${seed}:${actId}:${draw}:${node.id}`, () => {
      const roll = Math.random();
      if (node.type === NODE_TYPES.RECRUIT) {
        if (roll >= RESCUE_CHANCE || !node.battleParams || node.eclipse || node.encounterLocked)
          return;
        node.battleParams.rescue = true;
        changed.rescues.push(node.id);
        return;
      }
      if (roll >= EXTRA_ESCAPE_CHANCE || node.row < minRow) return;
      if (!isPlainRout(node) || besideEscape(node)) return;
      const { battleSeed } = node.battleParams;
      convertNodeToRoutBattle(node, actId, run.gameData?.mapTemplates, {
        objective: 'escape',
        fogChanceBonus: run.getDifficultyModifier('fogChanceBonus', 0),
        halfFogChance: run.difficultyId === 'normal',
      });
      node.battleParams.battleSeed = battleSeed;
      changed.escapes.push(node.id);
    });
  }
  return changed;
}
