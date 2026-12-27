import { observeHistoryAction } from './BattleHistoryRecorder.js';
import { safeBattlePresentation } from './safeBattlePresentation.js';
// VillageController — Village & bandit secondary objective battle-scene
// wiring, extracted per the BattleScene decomposition rule (never inline
// multi-step flows). Owns the village marker, the visit reward flow (gold into
// scene.goldEarned + one convoy item, never XP), the bandit raze, and the
// banners/hints. Pure state-machine/reward logic lives in
// engine/VillageSystem.js; this controller is the Phaser-facing shim
// (mirrors CaravanController).
//
// State stays on BattleScene (scene._villageState — persisted by
// BattleSuspendController); the controller owns only its Phaser objects.

import {
  createVillageState,
  visitVillage,
  isUnitOnIntactVillage,
  razeVillage,
  clearSeekTileBandits,
  getVillageGoldReward,
  villageRewardItem,
  villageObjectiveLine,
  VILLAGE_STATUS,
} from '../engine/VillageSystem.js';
import { isScriptedBattle } from '../engine/ScriptedBattle.js';
import { TERRAIN, TILE_SIZE } from '../utils/constants.js';
import { ensureItemUid } from '../utils/itemUid.js';
import { showMinorHint } from './HintDisplay.js';
import { UI_PALETTE, UI_HEX } from '../utils/uiStyles.js';

/** The objective line while the village is intact: how to visit, and the race. */
export const VILLAGE_OBJECTIVE_LINE = villageObjectiveLine(null);
/** Under Wait in the action menu when waiting here would visit the village. */
export const VILLAGE_WAIT_NOTE = 'Visits village';

export class VillageController {
  constructor(scene) {
    this.scene = scene;
    this.markers = [];
  }

  /**
   * Initialize village state from battleConfig.villageTile. Fresh battles get
   * a new intact state; on resume the suspend checkpoint has already restored
   * scene._villageState, so only re-render (and re-apply resolved terrain —
   * the locked map still carries the Village tile).
   */
  create() {
    const scene = this.scene;
    const tile = scene.battleConfig?.villageTile;
    if (!tile) return;

    if (scene._resumeCheckpoint) {
      if (!scene._villageState) scene._villageState = createVillageState(tile);
      if (scene._villageState.status !== VILLAGE_STATUS.INTACT) {
        // Resolved before the suspend: keep the tile mundane on resume.
        scene.grid?.setTerrainAt?.(tile.col, tile.row, TERRAIN.Plain);
        return;
      }
      this._renderMarker();
      return;
    }

    scene._villageState = createVillageState(tile);
    this._renderMarker();

    // A prologue chapter teaches its village with its own beat (and a standalone
    // chapter must never write a slot's hints).
    if (isScriptedBattle(scene.battleParams)) return;
    const hints = scene.registry?.get?.('hints');
    if (hints?.shouldShow('battle_village')) {
      showMinorHint(
        scene,
        "A village lies on this map. End a unit's action on it for gold and supplies before bandits raze it.",
      );
    }
  }

  hadVillage() {
    return Boolean(this.scene?.battleConfig?.villageTile);
  }

  /**
   * Objective subtext while the village is still worth racing for. There is no
   * Visit command: the line says how a visit happens (playtest 2026-09-26).
   */
  getObjectiveSuffix() {
    if (this.scene?._villageState?.status === VILLAGE_STATUS.INTACT) {
      return villageObjectiveLine(this.scene?.battleConfig?.villageTile);
    }
    return null;
  }

  /**
   * True when ending this unit's action where it stands visits the village: a
   * living player unit on the intact village tile. handleUnitActionEnd and the
   * action menu's Wait note share it, so the note never promises a visit the
   * action would not make.
   */
  canVisit(unit) {
    return Boolean(
      unit &&
      unit.faction === 'player' &&
      unit.currentHP > 0 &&
      isUnitOnIntactVillage(this.scene?._villageState, unit),
    );
  }

  /** The action menu's note under Wait for a unit that would visit by waiting, else null. */
  getWaitNote(unit) {
    return this.canVisit(unit) ? VILLAGE_WAIT_NOTE : null;
  }

  /**
   * Post-action hook (called from finishUnitAction, once the action is final):
   * a player unit that ends its action on the intact village tile visits it.
   * Reward is granted immediately — before the suspend checkpoint captures —
   * so a refresh can never undo or double it.
   * @returns {boolean} true when a visit resolved
   */
  handleUnitActionEnd(unit) {
    const scene = this.scene;
    const state = scene?._villageState;
    if (!this.canVisit(unit)) return false;
    if (!visitVillage(state)) return false;

    this._resolveTile(state);

    const act = scene.battleParams?.act || 'act1';
    const gold = getVillageGoldReward(act);
    scene.goldEarned = (scene.goldEarned || 0) + gold;

    let grantedItemName = null;
    const item = villageRewardItem(scene.battleConfig?.villageTile, act, {
      lootTables: scene.gameData?.lootTables,
      consumables: scene.runManager?.getConsumableCatalog?.() ?? scene.gameData?.consumables,
      weapons: scene.gameData?.weapons,
    });
    // Pre-assign the uid so the convoy clone shares it — a Vision rewind of
    // this visit removes exactly this item again (see restoreFromVisionSnapshot).
    if (item && scene.runManager?.addToConvoy?.(ensureItemUid(item))) {
      grantedItemName = item.name;
      state.rewardItemUid = item.uid;
    }

    this._showFloat(unit, `+${gold}g`);
    const message = grantedItemName
      ? `Village saved! +${gold}g, ${grantedItemName} sent to convoy`
      : item
        ? `Village saved! +${gold}g. ${item.name} lost: convoy full`
        : `Village saved! +${gold}g`;
    observeHistoryAction(scene, 'visited the village', unit, null, message);
    safeBattlePresentation(
      'village reward',
      () => scene.showBriefBanner?.(message, UI_PALETTE.good),
      { scene: this.scene },
    );

    clearSeekTileBandits(scene.enemyUnits);
    safeBattlePresentation('village objective', () => scene.updateObjectiveText?.(), {
      scene: this.scene,
    });
    return true;
  }

  /**
   * Enemy post-action hook (called from the enemy-phase onUnitDone callback):
   * a seek_tile bandit that ends its move on the intact village tile razes it.
   * Only bandits raze — a regular chase enemy incidentally parking on the tile
   * does nothing.
   * @returns {boolean} true when a raze resolved
   */
  handleEnemyUnitDone(enemy) {
    const scene = this.scene;
    const state = scene?._villageState;
    if (!state || state.status !== VILLAGE_STATUS.INTACT) return false;
    if (!enemy || enemy.currentHP <= 0 || enemy.aiMode !== 'seek_tile') return false;
    if (enemy.col !== state.col || enemy.row !== state.row) return false;
    if (!razeVillage(state)) return false;

    this._resolveTile(state);
    clearSeekTileBandits(scene.enemyUnits);
    observeHistoryAction(scene, 'razed the village', enemy);
    safeBattlePresentation(
      'village razed',
      () => scene.showBriefBanner?.('Village razed!', UI_PALETTE.bad),
      { scene: this.scene },
    );
    safeBattlePresentation('village objective', () => scene.updateObjectiveText?.(), {
      scene: this.scene,
    });
    return true;
  }

  /**
   * A seek_tile spawn arriving after the village already resolved (visited or
   * razed before its wave landed) has nothing to race for — revert it to the
   * default chase AI immediately so it can never park on a mundane tile.
   */
  sanitizeSpawnedEnemy(enemy) {
    if (!enemy || enemy.aiMode !== 'seek_tile') return;
    const state = this.scene?._villageState;
    if (!state || state.status !== VILLAGE_STATUS.INTACT) {
      enemy.aiMode = 'chase';
      delete enemy.aiTargetTile;
    }
  }

  /**
   * Called when reinforcement application spawned seek_tile bandits this turn:
   * telegraph the race instead of the generic reinforcement banner.
   */
  showBanditArrivalBanner() {
    const scene = this.scene;
    if (scene?._villageState?.status !== VILLAGE_STATUS.INTACT) return;
    scene
      .showBriefBanner?.('Bandits! They head for the village!', UI_PALETTE.bad)
      ?.catch?.(() => {});
  }

  /**
   * Vision-rewind hook (called from VisionRewindController._applySnapshot):
   * restore the village lifecycle to the snapshot's state so the visit/raze
   * and its rewards rewind together. Undoes the visit's convoy item (by the
   * uid recorded at grant time — gold rewinds via the generic goldEarned
   * restore), reverts the tile terrain, and re-renders the marker. Bandit
   * aiMode/aiTargetTile rewind with the generic enemy-unit restore.
   * @param {object|null} snapshotState - the snapshot's cloned _villageState
   */
  restoreFromVisionSnapshot(snapshotState) {
    const scene = this.scene;
    if (!scene?.battleConfig?.villageTile) return;
    const current = scene._villageState;
    const target = snapshotState ? structuredClone(snapshotState) : null;
    if (!target) return;

    const currentResolved = current && current.status !== VILLAGE_STATUS.INTACT;
    const targetIntact = target.status === VILLAGE_STATUS.INTACT;
    if (currentResolved && targetIntact) {
      // Rewinding across a visit/raze: reclaim the granted item (raze grants
      // nothing — rewardItemUid is only set by a visit) and restore the tile.
      if (current.rewardItemUid) {
        scene.runManager?.removeFromConvoyByUid?.(current.rewardItemUid);
      }
      scene.grid?.setTerrainAt?.(target.col, target.row, TERRAIN.Village);
      scene._villageState = target;
      this._destroyMarkers();
      this._renderMarker();
    } else if (!currentResolved && !targetIntact) {
      // Defensive: should not happen (village transitions are monotonic and
      // snapshots precede the current state), but keep rendering consistent.
      scene._villageState = target;
      this._resolveTile(target);
    } else {
      scene._villageState = target;
    }
    safeBattlePresentation('village objective', () => scene.updateObjectiveText?.(), {
      scene: this.scene,
    });
  }

  /** Convert the tile to Plain (visited/razed must not re-trigger) and clear the marker. */
  _resolveTile(state) {
    this.scene?.grid?.setTerrainAt?.(state.col, state.row, TERRAIN.Plain);
    this._destroyMarkers();
  }

  _renderMarker() {
    const scene = this.scene;
    const state = scene?._villageState;
    if (!state || !scene.grid || !scene.add) return;
    try {
      const pos = scene.grid.gridToPixel(state.col, state.row);
      const highlight = scene.add
        .rectangle(pos.x, pos.y, TILE_SIZE - 2, TILE_SIZE - 2, UI_HEX.accent, 0.28)
        .setDepth(5);
      const label = scene.add
        .text(pos.x, pos.y - 10, 'VILLAGE', {
          fontFamily: 'monospace',
          fontSize: '8px',
          color: '#ffe9a6',
          fontStyle: 'bold',
        })
        .setOrigin(0.5)
        .setDepth(5);
      this.markers.push(highlight, label);
      if (!scene._reduceMotion?.()) {
        scene.tweens?.add?.({
          targets: highlight,
          alpha: 0.08,
          duration: 900,
          yoyo: true,
          repeat: -1,
          ease: 'Sine.easeInOut',
        });
      }
    } catch (_) {
      /* cosmetic only */
    }
  }

  _showFloat(unit, message) {
    const scene = this.scene;
    try {
      const pos = scene.grid.gridToPixel(unit.col, unit.row);
      const txt = scene.add
        .text(pos.x, pos.y - 16, message, {
          fontFamily: 'monospace',
          fontSize: '12px',
          color: '#ffd966',
          fontStyle: 'bold',
          backgroundColor: '#00000088',
          padding: { x: 4, y: 2 },
        })
        .setOrigin(0.5)
        .setDepth(320);
      if (scene._reduceMotion?.()) {
        scene.time.delayedCall(700, () => txt.destroy());
      } else {
        scene.tweens.add({
          targets: txt,
          y: pos.y - 36,
          alpha: 0,
          duration: 1100,
          onComplete: () => txt.destroy(),
        });
      }
    } catch (_) {
      /* cosmetic only */
    }
  }

  _destroyMarkers() {
    for (const obj of this.markers) {
      try {
        this.scene?.tweens?.killTweensOf?.(obj);
        obj.destroy();
      } catch (_) {
        /* already destroyed */
      }
    }
    this.markers = [];
  }

  destroy() {
    this._destroyMarkers();
    this.scene = null;
  }
}
