import { battleSession } from './BattleSession.js';
import { showArrivalMenu } from './PartyMenus.js';
/**
 * BossRecruitOverlay — the post-boss recruit draft (PartyMenus.showArrivalMenu).
 * Uses a one-shot resolution guard to prevent double-tap.
 */
import { calledRecord } from '../engine/CalledRecruits.js';
import { prepareBossRecruit } from '../engine/PendingBossRecruit.js';

export class BossRecruitOverlay {
  /**
   * @param {object} scene  — the BattleScene (or mock) that owns this overlay
   * @param {object} runManager
   * @param {object} gameData
   */
  constructor(scene, runManager, gameData) {
    this.scene = scene;
    this.runManager = runManager;
    this.gameData = gameData;
    /** @type {object[]} the scene's `lootGroup` while the draft is up; the menu is DOM, so empty */
    this.displayObjects = [];
  }

  /**
   * Render the boss-recruit card UI.
   * @param {(selectedUnit: object|null) => void} onComplete — called once with the selected unit or null
   */
  show(onComplete) {
    const scene = this.scene;
    const session = battleSession(scene);
    // The offer rolled at the victory save (PendingBossRecruit) is the one
    // shown, on every resume; a run without one rolls it here and saves it
    // before it is drawn.
    const hadOffer = Boolean(this.runManager.pendingBossRecruit);
    const candidates = prepareBossRecruit(this.runManager, this.gameData);
    if (!hadOffer && candidates) scene._persistBattleRunState?.(null, { session: session });

    // Fallback — no candidates
    if (!candidates || candidates.length === 0) {
      onComplete(null);
      return;
    }

    // One-shot resolution guard
    let _resolved = false;
    const resolve = (unit) => {
      if (_resolved) return;
      _resolved = true;
      this._cleanup();
      onComplete(unit);
    };
    // The boss's reward is the player's own call: no draft marks.
    showArrivalMenu(this, 'Boss recruit', candidates, resolve, {
      skip: true,
      hints: false,
      remembered: (unit) => calledRecord(this.runManager, unit.name) !== null,
    });
  }

  _cleanup() {
    this.domMenu?.destroy();
    this.domMenu = null;
  }
}
