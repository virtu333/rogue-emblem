// RescueObjective.js — a recruit stop where the recruit is a prisoner (docs/specs/map-variety.md).
// Pure: no Phaser, no RNG.
//
// About half of the route's recruit stops carry `battleParams.rescue` (BattleGoalMix.js). Such a
// battle draws a template marked `rescue: true`, whose one captain is the captor, and seats the
// recruit beside them. The locked config says so (`battleConfig.rescue`), and the battle is won
// when the captor has fallen AND the recruit has joined by Talk, in either order; every other foe
// may be left. A recruit who is no longer on the field is waited for by nobody.
//
// Until they join, the recruit is a prisoner (`unit.prisoner`): foes never choose them as a
// target, they wake no holding pack and a Deathburst passes them by (RecruitNpc.enemyTargets).
// The scene and the harness read the same functions here.
import { evaluateObjectives, objectivesOf } from './BattleObjectives.js';
import { pendingRequiredRecruits } from './RoutObjective.js';
import { findRecruitNpc } from './RecruitNpc.js';

/** True for a rescue stop's battle params, and for the config of a battle that is one. */
export function isRescueBattle(paramsOrConfig) {
  return paramsOrConfig?.rescue === true;
}

/** The prisoner still to be freed in this battle, or null. */
export function heldPrisoner(config, npcUnits) {
  return isRescueBattle(config) ? findRecruitNpc(npcUnits) : null;
}

/**
 * Whether a battle with an objectives model is won: its primaries done (BattleObjectives), and on
 * a rescue the prisoner freed too. Null for a battle the legacy rules govern.
 * @param {object} config the battle's config
 * @param {{ enemyUnits?: object[], npcUnits?: object[] }} field
 */
export function objectivesWon(config, field = {}) {
  const objectives = objectivesOf(config);
  if (!objectives) return null;
  return (
    evaluateObjectives(objectives, field).outcome === 'victory' &&
    !heldPrisoner(config, field.npcUnits)
  );
}

/**
 * The recruits the battle's end waits for, by name: a rescue's prisoner, else the rout's
 * required recruits (RoutObjective). A Talk with one of them can end the battle.
 */
export function recruitsOwed(config, routState = {}, npcUnits = []) {
  const prisoner = heldPrisoner(config, npcUnits);
  if (prisoner) return [prisoner.name];
  return pendingRequiredRecruits(
    routState.requiredRecruits,
    routState.playerUnits,
    routState.escapedUnits,
  );
}

/** How far from the captor the prisoner may be seated, in tiles. */
const PRISONER_MAX_DISTANCE = 4;

/**
 * The prisoner's tile: as near the captor as a free tile allows, and among the nearest the one
 * farthest from the army, so the captor stands between them. No draw.
 * @param {{ captor: object, cols: number, rows: number, playerSpawns: object[],
 *   occupied: Set<string>, standable: (col: number, row: number) => boolean }} field
 * @returns {{ col: number, row: number } | null}
 */
export function pickPrisonerTile({ captor, cols, rows, playerSpawns, occupied, standable }) {
  if (!captor) return null;
  const fromArmy = (col, row) =>
    Math.min(...(playerSpawns || []).map((s) => Math.abs(s.col - col) + Math.abs(s.row - row)));
  let best = null;
  for (let row = 0; row < rows; row++)
    for (let col = 0; col < cols; col++) {
      const near = Math.abs(captor.col - col) + Math.abs(captor.row - row);
      if (near < 1 || near > PRISONER_MAX_DISTANCE) continue;
      if (occupied.has(`${col},${row}`) || !standable(col, row)) continue;
      const army = fromArmy(col, row);
      if (!best || near < best.near || (near === best.near && army > best.army))
        best = { col, row, near, army };
    }
  return best && { col: best.col, row: best.row };
}
