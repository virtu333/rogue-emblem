/**
 * DeployScreenOverlay — who fights, chosen before a battle. The screen itself is
 * PartyMenus.showDeploymentMenu; this owns its life on the scene and what it opens with
 * (the units of the last battle, unless the caller names its own).
 */
import { resolveDeploymentSelection } from '../engine/DeploymentSelection.js';
import { showDeploymentMenu } from './PartyMenus.js';

export class DeployScreenOverlay {
  /**
   * @param {object} scene     — the BattleScene (or mock) that owns this overlay
   * @param {object} runManager
   * @param {object} gameData
   */
  constructor(scene, runManager, gameData) {
    this.scene = scene;
    this.runManager = runManager;
    this.gameData = gameData;
    this._closed = false;
  }

  /**
   * Render the deploy selection UI.
   * @param {object[]} roster
   * @param {{ min: number, max: number }} limits
   * @param {(selectedRoster: object[]) => void} onConfirm
   * @param {Set<string>|null} initialSelectedNames
   */
  show(roster, limits, onConfirm, initialSelectedNames = null) {
    if (initialSelectedNames === null && this.runManager?.lastDeployment?.length) {
      initialSelectedNames = new Set(
        resolveDeploymentSelection(roster, limits, this.runManager.lastDeployment).map(
          (unit) => unit.name,
        ),
      );
    }
    showDeploymentMenu(this, roster, limits, onConfirm, initialSelectedNames);
  }

  _cleanup() {
    this.domMenu?.destroy();
    this.domMenu = null;
    if (this._closed) return;
    this._closed = true;
    // Clear stale reference on the owning scene.
    if (this.scene?._deployOverlay === this) this.scene._deployOverlay = null;
  }
}
