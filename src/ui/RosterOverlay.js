// RosterOverlay — the between-battles Roster: which unit it opens on, the sheet that shows it
// (MobileRosterSheet), and the close the scene is told about.
import { unitUidOf } from '../engine/UnitIdentity.js';
import { unitPortraitKey } from './RebuiltPortraits.js';
import { MobileRosterSheet } from './MobileRosterSheet.js';

export class RosterOverlay {
  /**
   * @param {Phaser.Scene} scene
   * @param {import('../engine/RunManager.js').RunManager} runManager
   * @param {object} gameData
   * @param {{ onClose?: Function, initialUnit?: object }} [callbacks]
   */
  constructor(scene, runManager, gameData, callbacks = {}) {
    this.scene = scene;
    this.runManager = runManager;
    this.gameData = gameData;
    this.onClose = callbacks.onClose || null;
    this.visible = false;
    this._mobileSheet = null;

    const initial = callbacks.initialUnit;
    const roster = runManager.roster || [];
    const identityIndex = roster.indexOf(initial);
    const index =
      identityIndex >= 0
        ? identityIndex
        : roster.findIndex((u) => unitUidOf(initial) && unitUidOf(u) === unitUidOf(initial));
    this.initialIndex = Math.max(0, index);
    // A lord chip names its unit: the Roster opens on that unit, the overview behind Back.
    this._openOnUnit = index >= 0;
  }

  show() {
    if (this.visible) this.hide();
    this.visible = true;
    this._mobileSheet = new MobileRosterSheet({
      scene: this.scene,
      units: this.runManager.roster,
      index: this.initialIndex,
      gameData: this.gameData,
      // One resolver for every portrait surface (variant faces included).
      portraitKey: (unit) => unitPortraitKey(this.scene, unit, this.gameData),
      run: this.runManager,
      overview: true,
      startInDetail: this._openOnUnit,
      onClose: () => this.hide(),
    });
  }

  hide() {
    if (!this.visible) return;
    this._mobileSheet?.destroy();
    this._mobileSheet = null;
    this.visible = false;
    if (this.onClose) this.onClose();
  }
}
