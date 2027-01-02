// ContractHudController — the open contract on the battle HUD (create()/destroy() controller;
// docs/specs/event-nodes-phase2.md §2E).
//
// A contract applies to the NEXT battle won, so a player racing par wants it in sight during that
// battle: "Contract · Under par", and "— missed" the moment a victory would break it. The line is
// derived on every read from the run and the live battle (engine/ContractStanding.js: the same
// verdict, losses and node rule the victory commit settles with) and nothing is stored, so a
// suspend/resume, a Vision rewind and a par bump from reinforcements are reflected for free.
// With no contract, or in a battle that settles none, there is no line and no object.
//
// The battle rail reads model() each frame (desktop: DesktopBattlePanel, phone: the counters row of
// MobileBattleHUD), where a press opens the terms.

import { describeContract } from '../engine/Contracts.js';
import { contractStanding } from '../engine/ContractStanding.js';
import { contractHudModel } from './contractHudModel.js';

/**
 * Every unit still in the army, as the victory commit counts survivors
 * (PostCombatController): the units in play and the escaped, the benched who sat the battle out.
 * A unit already dead and fading out is gone for the contract too: its removal is certain.
 */
export function liveSurvivorsOf(scene) {
  const inPlay = [...(scene?.playerUnits || []), ...(scene?.escapedUnits || [])].filter(
    (unit) => !(unit.currentHP <= 0),
  );
  return [...inPlay, ...(scene?.nonDeployedUnits || [])];
}

/** The open contract's standing in this scene's battle, or null (none, or none to settle). */
export function sceneContractStanding(scene) {
  const run = scene?.runManager;
  if (!run?.contract) return null;
  return contractStanding(run, {
    nodeId: scene.nodeId,
    turnCount: scene.turnManager?.turnNumber,
    turnPar: scene.turnPar,
    survivors: liveSurvivorsOf(scene),
    battleRecruits: scene._battleRecruits,
  });
}

/** The HUD line's model for this scene, or null (see contractHudModel). */
export function sceneContractHud(scene) {
  const standing = sceneContractStanding(scene);
  return standing ? contractHudModel(describeContract(scene.runManager), standing) : null;
}

export class ContractHudController {
  constructor(scene) {
    this.scene = scene;
    this.destroyed = false;
  }

  create() {
    return this;
  }

  /** The line and its terms right now, or null. */
  model() {
    return this.destroyed ? null : sceneContractHud(this.scene);
  }

  /** Current line text ('' when there is none). */
  label() {
    return this.model()?.text || '';
  }

  destroy() {
    this.destroyed = true;
  }
}
