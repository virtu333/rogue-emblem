import { battleSession } from './BattleSession.js';
import { showArrivalMenu } from './PartyMenus.js';
/**
 * LordArrivalOverlay — Post-battle overlay for the Power of Friendship meta upgrade:
 * the draft (PartyMenus.showArrivalMenu) when a third lord joins mid-run.
 */
import { prepareThirdLord, rerollThirdLord } from '../engine/PendingThirdLord.js';
import { saveServiceRun } from './serviceSave.js';

export class LordArrivalOverlay {
  /**
   * @param {object} scene — the BattleScene (or mock)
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
   * Render the lord arrival UI.
   * @param {(selectedUnit: object|null) => void} onComplete — called once with the selected unit or null
   */
  show(onComplete) {
    // The arrival rolled when it fell due (PendingThirdLord) is the one shown, on
    // every resume; one that is not on the run yet is rolled here and saved
    // before it is drawn.
    const hadOffer = Boolean(this.runManager.pendingThirdLord);
    const result = prepareThirdLord(this.runManager, this.gameData);
    if (!hadOffer && result) this._save();
    const mode = result?.mode || 'random';

    // No candidates available — resolve immediately
    if (!result) {
      onComplete(null);
      return;
    }

    const { candidates } = result;

    // One-shot resolution guard
    let _resolved = false;
    const resolve = (unit) => {
      if (_resolved) return;
      _resolved = true;
      this._cleanup();
      onComplete(unit);
    };

    showArrivalMenu(this, 'Lord arrival', candidates, resolve, {
      reroll:
        mode !== 'random' && this.runManager.canRerollThirdLord()
          ? () => {
              if (this.runManager.canRerollThirdLord()) this._handleReroll(onComplete);
            }
          : null,
    });
  }

  _handleReroll(onComplete) {
    this._cleanup();
    // The reroll is spent and the new cards are saved before they are drawn.
    rerollThirdLord(this.runManager);
    this.show(onComplete);
  }

  _save() {
    const scene = this.scene;
    const session = battleSession(scene);
    if (typeof scene?._persistBattleRunState === 'function')
      scene._persistBattleRunState(null, { session: session });
    else if (scene?.registry?.get) saveServiceRun(scene);
  }

  _cleanup() {
    this.domMenu?.destroy();
    this.domMenu = null;
    if (typeof this.scene.hideLootRoster === 'function') this.scene.hideLootRoster();
  }
}
