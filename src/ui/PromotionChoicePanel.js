// PromotionChoicePanel — the battle Sovereign Seal's choice of promotion (PromotionPathChooser)
// as one promise: the chosen class, or null when cancelled or torn down with the scene.
import { PromotionPathChooser } from './PromotionPathChooser.js';

export class PromotionChoicePanel {
  /**
   * @param {Phaser.Scene} scene
   * @param {object} unit - unit being promoted
   * @param {object[]} targets - promoted class data, one per path
   * @param {object[]} skillsData - full skills.json array
   */
  constructor(scene, unit, targets, skillsData) {
    this.scene = scene;
    this.unit = unit;
    this.targets = targets;
    this.skillsData = skillsData;
    this._scenePromotionChoiceGuardRegistered = false;
  }

  /**
   * Show the panel. Returns Promise that resolves to selected class data or null (cancel).
   * @returns {Promise<object|null>}
   */
  show() {
    return new Promise((resolve) => {
      this._resolve = resolve;
      this._registerScenePromotionChoiceGuard();
      this._onShutdown = () => this.destroy();
      this.scene.events?.once?.('shutdown', this._onShutdown);
      // The rite's threshold: crests, portraits, sprites, ranks and bonuses.
      this.surface = new PromotionPathChooser({
        scene: this.scene,
        unit: this.unit,
        targets: this.targets,
        gameData: this.scene.gameData || { skills: this.skillsData },
        title: 'Choose promotion',
        closeLabel: 'Cancel',
        onClose: (cls) => this._finish(cls || null),
      });
    });
  }

  _registerScenePromotionChoiceGuard() {
    if (this._scenePromotionChoiceGuardRegistered) return;
    if (!this.scene || typeof this.scene !== 'object') return;
    const next = Math.max(0, Number(this.scene._promotionChoicePanelOpen) || 0) + 1;
    this.scene._promotionChoicePanelOpen = next;
    this._scenePromotionChoiceGuardRegistered = true;
  }

  _unregisterScenePromotionChoiceGuard() {
    if (!this._scenePromotionChoiceGuardRegistered) return;
    if (!this.scene || typeof this.scene !== 'object') {
      this._scenePromotionChoiceGuardRegistered = false;
      return;
    }
    const current = Math.max(0, Number(this.scene._promotionChoicePanelOpen) || 0);
    this.scene._promotionChoicePanelOpen = Math.max(0, current - 1);
    this._scenePromotionChoiceGuardRegistered = false;
  }

  _finish(value) {
    const resolve = this._resolve;
    this._resolve = null;
    this.destroy();
    resolve?.(value);
  }

  destroy() {
    this.surface?.destroy();
    this.surface = null;
    this.scene.events?.off?.('shutdown', this._onShutdown);
    this._onShutdown = null;
    const resolve = this._resolve;
    this._resolve = null;
    resolve?.(null);
    this._unregisterScenePromotionChoiceGuard();
  }
}
