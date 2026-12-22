// LevelUpPopup.js — a level-up's or promotion's gains, shown until dismissed: the level-up
// ceremony card, else the plain result sheet (promotions, or no ceremony layer).

import { progressionResult } from './ProgressionMenus.js';
import { growthCeremonies } from './GrowthCeremonyController.js';

export class LevelUpPopup {
  /**
   * @param {Phaser.Scene} scene
   * @param {object} unit - unit that leveled up
   * @param {object} levelUpResult - { gains: {HP:1,...}, newLevel: 3 }
   * @param {boolean} isPromotion - if true, shows "PROMOTION" title instead of level-up
   * @param {string[]} learnedSkills - names of skills learned this level-up
   * @param {object} [growthBonuses] - optional {stat: bonus%} from promoted class
   * @param {{ reroll?: { state: () => object, run: () => object } | null }} [options]
   *   `reroll`: Branching Threads' Reroll for this level (ui/LevelUpRerollController.js);
   *   the card shows the button and calls it, never touching the unit itself.
   */
  constructor(
    scene,
    unit,
    levelUpResult,
    isPromotion = false,
    learnedSkills = [],
    growthBonuses = null,
    { reroll = null } = {},
  ) {
    this.scene = scene;
    this.unit = unit;
    this.levelUpResult = levelUpResult;
    this.isPromotion = isPromotion;
    this.learnedSkills = learnedSkills;
    this.growthBonuses = growthBonuses;
    this.reroll = isPromotion ? null : reroll;
  }

  /**
   * Show the popup. Returns a Promise that resolves when dismissed.
   * Always resolves: destroy() (including via scene shutdown) settles the
   * promise so awaiting callers can never hang on a popup that no longer
   * exists.
   */
  show() {
    return new Promise((resolve) => {
      this._resolve = resolve;
      // Level-ups are a ceremony card: portrait, crest, ember pips, and a
      // beat of their own for perfect or lean levels. Promotions have the rite.
      const growth = this.isPromotion ? null : growthCeremonies(this.scene);
      if (growth) {
        this._growthHandle = {};
        void growth
          .showLevelUp({
            unit: this.unit,
            result: this.levelUpResult,
            learnedNames: this.learnedSkills,
            handle: this._growthHandle,
            reroll: this.reroll,
          })
          .then(
            () => this.destroy(),
            () => this.destroy(),
          );
      } else
        this.surface = progressionResult(
          this.scene,
          this.unit,
          this.levelUpResult,
          this.isPromotion,
          this.learnedSkills,
          this.growthBonuses,
          () => this.destroy(),
        );
      // Hook shutdown only once the card is built: a throw above (a dead scene) must not
      // leave a stale listener behind.
      this._onSceneShutdown = () => this.destroy();
      this.scene.events?.once?.('shutdown', this._onSceneShutdown);
    });
  }

  destroy() {
    this.surface?.destroy();
    this.surface = null;
    const growthHandle = this._growthHandle;
    this._growthHandle = null;
    growthHandle?.cancel?.();
    if (this._onSceneShutdown) {
      this.scene?.events?.off?.('shutdown', this._onSceneShutdown);
      this._onSceneShutdown = null;
    }
    const resolve = this._resolve;
    this._resolve = null;
    if (resolve) resolve();
  }
}
