// Church lifecycle only. ChurchMenu owns rendering and input on every device.
import { nextLineFor } from '../engine/RoadLines.js';
import { ChurchMenu } from './ChurchMenu.js';
import { MUSIC, getMusicKey, pickTrack } from '../utils/musicConfig.js';
import { showMinorHint } from './HintDisplay.js';
import { clearTrackedSceneTimer } from '../utils/sceneTimers.js';
import { saveServiceRun } from './serviceSave.js';
import { openSanctum, sanctumLedgerKey } from '../engine/EarnedBlessings.js';
import { payChurchTithe } from '../engine/ChurchTithe.js';

export class ChurchController {
  constructor(scene) {
    this.scene = scene;
  }
  handleChurch(node, options = {}) {
    const scene = this.scene;
    const ruinsMode = options?.ruinsMode === true;
    const audio = scene.registry.get('audio');
    if (audio) audio.playMusic(pickTrack(MUSIC.rest), scene, 300); // Peaceful music

    scene._churchPromotionsThisVisit = ruinsMode
      ? 0
      : scene.runManager.getChurchPromotionCount(node.id);
    scene._currentChurchNodeId = node.id;
    // A church's door (never the Ruins'): the Old Sanctum rolls its pair the first time it opens
    // and the Tithe Box pays once a church (engine/EarnedBlessings.js, engine/ChurchTithe.js).
    // Both are saved now, so a reload shows the same pair and never pays twice.
    this.entryStatus = ruinsMode ? '' : this._enterChurch(node);
    scene.showChurchOverlay(node, { ruinsMode });
  }

  /** The church's door: the sanctum's pair and the tithe, saved. Returns a status line or ''. */
  _enterChurch(node) {
    const scene = this.scene;
    const run = scene.runManager;
    const sanctumBefore = run.earnedBlessingPicks?.[sanctumLedgerKey(node.id)];
    const sanctum = openSanctum(run, node.id);
    const tithe = payChurchTithe(run, node.id);
    if ((sanctum && sanctum !== sanctumBefore) || tithe.paid) {
      const warning = saveServiceRun(scene);
      if (warning) showMinorHint(scene, warning.trim());
    }
    return tithe.message;
  }

  handleRuins(node) {
    this.handleChurch(node, { ruinsMode: true });
  }

  showChurchOverlay(node, options = {}) {
    const scene = this.scene;
    scene._churchRuinsMode = options?.ruinsMode === true;
    scene.churchOverlay = [];
    scene._churchNode = node;
    scene._churchViewingMap = false;
    this.nativeMenu?.destroy();
    this.nativeMenu = new ChurchMenu(this);
  }

  leaveChurchNode() {
    const scene = this.scene;
    if (!scene.churchOverlay) return;
    if (typeof scene.sound?.stopByKey === 'function') scene.sound.stopByKey('sfx_levelup');
    const node = scene._churchNode;
    const audio = scene.registry.get('audio');
    if (audio) audio.playMusic(getMusicKey('nodeMap', scene.runManager.currentAct), scene, 300);
    scene.closeChurchOverlay();
    if (node) {
      scene.runManager.markNodeComplete(node.id);
      const warning = saveServiceRun(scene);
      if (warning) showMinorHint(scene, warning.trim());
      scene.checkActComplete();
    }
  }

  /**
   * What the priest or the page says over a revival or a promotion, or '' (the Ruins have no
   * priest). Asked for before the visit is saved, so the save remembers the line was heard.
   * @param {'revival'|'promotion'} service
   */
  flavorLine(service) {
    const scene = this.scene;
    if (scene._churchRuinsMode) return '';
    const run = scene.runManager;
    const pools = scene.gameData?.dialogue?.churchFlavor?.[service];
    const act = pools?.[run.currentAct] ? run.currentAct : 'act3';
    return nextLineFor(run, pools?.[act], `church:${service}:${act}`, scene._churchNode) || '';
  }

  showChurchMessage(text) {
    if (this.scene.scene?.isActive && !this.scene.scene.isActive()) return;
    if (!this.scene.churchOverlay) return;
    this.nativeMenu?.render(text);
  }

  refreshChurchOverlay() {
    this.nativeMenu?.render();
  }

  closeChurchOverlay() {
    this.nativeMenu?.destroy();
    this.nativeMenu = null;
    const scene = this.scene;
    scene._churchViewingRoster = false;
    clearTrackedSceneTimer(scene, scene._churchMessageTimer);
    scene._churchMessageTimer = null;
    if (scene.churchOverlay) {
      scene.churchOverlay.forEach((o) => o.destroy());
      scene.churchOverlay = null;
    }
    if (scene.churchMessage) {
      scene.churchMessage.destroy();
      scene.churchMessage = null;
    }
    scene.churchGoldText = null;
    scene._churchNode = null;
    scene._churchViewingMap = false;
    scene._churchMapViewSuppressCancel = false;
    scene.churchScrollOffset = 0;
    scene.churchScrollMax = 0;
    scene._churchScrollItems = null;
    scene._churchRuinsMode = false;
  }

  destroy() {
    this.closeChurchOverlay();
    this.scene = null;
  }
}
