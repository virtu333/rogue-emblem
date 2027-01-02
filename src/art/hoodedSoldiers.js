// hoodedSoldiers — which enemies wear the opening film's hood and red eyes (pure, no Phaser).
//
// The Lieutenant's own soldiers. A look only: a hooded Sniper is a Sniper, with the same
// numbers, and rules, map generation, saves' meaning and the battle RNG never see it. The
// choice is made per battle, from its place or a stable hash of the run and the node. Each unit
// takes it once, as it is placed (ui/BattlePortraitVariants.js), and stores it as its face, so a
// resume or a rewind keeps it.
// Docs: docs/specs/hooded-soldiers.md.
//
// Dev: `?hooded=off` dresses nobody, `?hooded=all` every enemy that has the drawing.
import { hoodedFaceFor, stableHash, wearsOwnPortrait } from '../engine/PortraitVariants.js';
import { isLieutenantMark } from '../engine/LieutenantMark.js';
import { isScriptedBattle } from '../engine/ScriptedBattle.js';
import { devRoutesEnabled } from '../utils/devRoutes.js';
import { placeLookFor } from './placeLooks.js';

/** Any other battle from Act II on: the chance that it is his soldiers' to fight. */
export const PATROL_CHANCE = 0.2;
export const PATROL_ACTS = Object.freeze(['act2', 'act3', 'act4', 'postAct', 'finalBoss']);

/**
 * Whether a battle's soldiers are the Lieutenant's (pure): at his lake and in the red woods
 * always, at a stop he marked and at the run's first recruit stop always (engine/LieutenantMark.js,
 * engine/MarchStory.js), elsewhere now and then. Every enemy with the drawing then wears the
 * hood; on most maps that is two or three among ordinary troops.
 * @param {{templateId?:string, setPiece?:string, act?:string, battleKey?:string, scripted?:boolean,
 *   marked?:boolean}} battle
 */
export function isHoodedBattle({
  templateId,
  setPiece,
  act,
  battleKey = '',
  scripted = false,
  marked = false,
}) {
  if (scripted) return false;
  if (marked) return true;
  if (placeLookFor({ templateId, setPiece, act })) return true;
  if (!PATROL_ACTS.includes(act)) return false;
  return stableHash(`hooded-patrol|${battleKey}`) / 2 ** 32 < PATROL_CHANCE;
}

function requestedHoods() {
  if (!devRoutesEnabled()) return null;
  try {
    return new URLSearchParams(globalThis.location?.search || '').get('hooded');
  } catch {
    return null;
  }
}

/** Whether an enemy being placed in a live battle wears the hood. */
export function wearsHoodInBattle(scene, unit) {
  if (unit?.faction !== 'enemy' || wearsOwnPortrait(unit) || !hoodedFaceFor(unit.className))
    return false;
  const asked = requestedHoods();
  if (asked === 'off') return false;
  if (asked === 'all') return true;
  return isHoodedBattle({
    templateId: scene?.battleConfig?.templateId,
    setPiece: scene?.battleParams?.setPiece,
    act: scene?.battleParams?.act,
    battleKey: `${scene?.runManager?.runSeed ?? 0}|${scene?.nodeId ?? ''}`,
    scripted: isScriptedBattle(scene?.battleParams),
    marked: isLieutenantMark(scene?.battleParams) || scene?.battleParams?.roadHunters === true,
  });
}
