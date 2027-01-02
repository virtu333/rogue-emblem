import { terrainAsSeen } from '../art/placeLooks.js';
import { sceneHealPreview } from './healTargetPreview.js';
import { DangerZoneOverlay } from './DangerZoneOverlay.js';
import {
  ballistaInfo,
  canInspectUnit,
  terrainRuleLines,
  visibleBallistaAt,
  TERRAIN_DEFENSE_LABEL,
} from '../engine/BattleInformation.js';
import { computeEffectivePath } from '../engine/Grid.js';
import { movementOptionsFor } from '../engine/PassMovement.js';
import { unitReach } from '../engine/ThreatForecast.js';
import { haptic } from '../utils/haptics.js';
import { exceedsTouchSlop, gamePxPerCssPx } from '../utils/touchSlop.js';
import { snapTapToUnitCell, TAP_SNAP_CSS_PX } from './tapSnap.js';
import { TILE_SIZE } from '../utils/constants.js';
import { holdsPost } from '../engine/SiegeArtillery.js';
import { getBallistaDangerTiles, isBallistaTile } from '../engine/BallistaEngine.js';
import {
  isSleeping,
  isRooted,
  willRemainRootedNextPhase,
} from '../engine/StatusConditionSystem.js';
import { getDisplayLevel } from '../engine/UnitManager.js';
import { xpBarFacts } from './xpBar.js';
import { healthBarsBadge } from '../engine/RevivalStones.js';
import {
  TOOLTIP_LONG_PRESS_MS,
  TOOLTIP_LONG_PRESS_MOVE_THRESHOLD,
} from '../utils/tooltipTiming.js';
import { UI_HEX } from '../utils/uiStyles.js';
import { combatDistance, getFootprintKeys } from '../engine/EntitySystem.js';
import { entityReachInfo } from '../engine/EntityReach.js';
import { guardianCardLines } from '../engine/IronGuardian.js';
import {
  chooseAttackTile,
  foeCanAnswer,
  getAttackWeapons,
  weaponsForDistance,
} from '../engine/AttackOptions.js';
import { openMenuCommand } from './battleMenuModel.js';
import { restUnitTint } from './UnitRestAppearance.js';
import { UnitDragController } from './UnitDragController.js';
import { approachFromTrail } from './unitDragModel.js';
import { battleRail } from './battleRail.js';

/** Battle states where a long press on a unit opens its detail sheet (planning only). */
const HOLD_DETAIL_STATES = new Set([
  'PLAYER_IDLE',
  'UNIT_SELECTED',
  'UNIT_ACTION_MENU',
  'SELECTING_TARGET',
  'DEPLOY_POSITIONING',
]);

/**
 * Whether an inspected unit's move and attack range is drawn in this state. The
 * player phase draws it for anyone; placement before turn 1 (FormationController)
 * draws it for the foes and NPCs it can see ("check a threat, then set it down"),
 * while its own army's reach there is the held unit's, drawn by the formation.
 */
function showsInspectedReach(scene, unit) {
  if (scene.battleState === 'PLAYER_IDLE') return true;
  return scene.battleState === 'DEPLOY_POSITIONING' && Boolean(unit) && unit.faction !== 'player';
}

// A tap on any tile of a (possibly multi-tile) unit.
const occupies = (unit, gp) =>
  Boolean(unit) && getFootprintKeys(unit).includes(`${gp.col},${gp.row}`);

export class InputController {
  constructor(scene) {
    this.scene = scene;
    this._ballistaRangeShown = false;
    // One finger from a unit to a tile: the drag beside tap-then-tap (UnitDragController.js).
    this.unitDrag = new UnitDragController(scene, this);
    this.heldDetails = null; // a long press on such a unit: its details open as it lifts
  }

  // A ballista's reach is "shown" only while the very overlay it drew is still on the grid:
  // every path that clears or replaces the attack highlights (Start battle, selecting a unit,
  // another range) swaps the grid's array, so a stale flag can never read as lit.
  get _ballistaRangeShown() {
    if (!this._ballistaFlag) return false;
    const ref = this._ballistaLit;
    return !ref || this.scene?.grid?.attackHighlightTiles === ref;
  }

  set _ballistaRangeShown(v) {
    this._ballistaFlag = Boolean(v);
    this._ballistaLit = v ? this.scene?.grid?.attackHighlightTiles : undefined;
  }

  onPointerMove(pointer) {
    const scene = this.scene;
    if (scene.isStoryInputLocked()) return;
    if (scene._isTouchPointer(pointer) && this.unitDrag.move(pointer)) {
      // The finger is carrying a unit: the camera keeps its place, not the gesture.
      scene._battleCamera?.handlePointerMove?.(pointer, false);
      return;
    }
    if (scene._isTouchPointer(pointer) && this._handleCameraGesturePointerMove(pointer)) {
      scene._cameraGestureTapSuppressed = true;
      this.cancelTouchInspectHold();
      return;
    }
    this.updateTouchInspectHold(pointer);
    if (scene.battleState === 'BATTLE_END') {
      this._hoverTile = null;
      if (scene.cursorHighlight) scene.cursorHighlight.setVisible(false);
      if (scene.infoText) scene.infoText.setText('');
      this.updateTopLeftHudLayout();
      return;
    }
    if (scene._isTouchPointer(pointer)) return;
    const gp = this._pointerToGrid(pointer);
    if (!gp) {
      this._hoverTile = null;
      scene._threatFocusTile = null;
      scene.cursorHighlight.setVisible(false);
      scene.infoText.setText('');
      this.updateTopLeftHudLayout();
      return;
    }

    const { x, y } = scene.grid.gridToPixel(gp.col, gp.row);
    scene.cursorHighlight.setPosition(x, y).setVisible(true);
    this.refreshTileInfo(gp.col, gp.row);
    this.updatePathPreview(gp.col, gp.row);
  }

  // Build and display the terrain/unit summary for a tile in the top-left info
  // panel. Shared by mouse hover (onPointerMove) and the gamepad grid cursor
  // (BattleScene._onGridCursorMoved).
  refreshTileInfo(col, row) {
    const scene = this.scene;
    if (!scene.grid || !scene.infoText || scene.battleState === 'BATTLE_END') return;
    this._hoverTile = { col, row };
    const terrain = terrainAsSeen(scene, scene.grid.getTerrainAt(col, row));
    scene._mobileTerrainFocus = { col, row };
    let info = terrain.name;
    const hovered = scene.getUnitAt(col, row);
    // Fog gate BEFORE any per-unit info: a hidden enemy's moveType must not leak
    // through the Move-cost line (e.g. a fogged flier showing Forest "Move: 1").
    const hoveredVisible = canInspectUnit(scene.grid, hovered);
    const moveType = hoveredVisible ? hovered.moveType : 'Infantry';
    const moveCost = terrain.moveCost[moveType];
    info += ` | Move: ${moveCost}`;
    const avoidBonus = parseInt(terrain.avoidBonus, 10);
    if (avoidBonus) info += ` | Avo ${avoidBonus > 0 ? '+' : ''}${avoidBonus}`;
    if (parseInt(terrain.defBonus)) info += ` | ${TERRAIN_DEFENSE_LABEL} +${terrain.defBonus}`;
    // A ballista the player can see on this tile: whose it is, its reach, its blow, when it fires.
    // Its terrain note states the reach too (generically), so the specific lines replace it.
    const ballista = ballistaInfo(visibleBallistaAt(scene.grid, scene.ballistas, col, row));
    if (!ballista) for (const line of terrainRuleLines(terrain)) info += `\n${line}`;
    // Zombie remains the player knows of: "Zombie remains · rises in 2 enemy phases".
    const remains = scene._zombieTombstones?.length
      ? scene._zombieRemains?.().infoLine(col, row)
      : null;
    if (remains) info += `\n${remains}`;
    // A broken chest's item on the ground (a closed chest is terrain, with its own note above).
    const chest = terrain.name === 'Chest' ? null : scene._chestCtrl?.infoLine(col, row);
    if (chest) info += `\n${chest}`;
    const stall = scene._hiddenShopCtrl?.infoLine(col, row);
    if (stall) info += `\n${stall}`;

    if (ballista) info += `\n${ballista.title}\n${ballista.lines.join('\n')}`;

    const threat = scene._threatSight?.describe(col, row);
    if (threat) info += `\nThreat: ${threat}`;

    if (hoveredVisible) {
      const lvl = getDisplayLevel(hovered);
      const cls = hovered.className || '';
      const barsBadge = healthBarsBadge(hovered);
      info += `\n${hovered.name} Lv${lvl} ${cls} | HP ${hovered.currentHP}/${hovered.stats.HP}${barsBadge ? ` ${barsBadge}` : ''}`;
      if (hovered.weapon) info += ` | ${hovered.weapon.name}`;
      const reach = entityReachInfo(hovered);
      if (reach) info += `\n${reach.text}`;
      for (const line of guardianCardLines(hovered, scene._hammerfallState)) info += `\n${line}`;
      if (hovered.faction === 'player' && hovered.xp !== undefined) {
        // As the profile's EXP bar reads it: n/XP_PER_LEVEL, or MAX at the level cap.
        const extendedLevelingEnabled =
          scene.runManager?.getDifficultyModifier?.('extendedLevelingEnabled', false) === true;
        info += ` | XP ${xpBarFacts(hovered, { extendedLevelingEnabled }).value}`;
      }
    }
    if (
      hoveredVisible &&
      scene.battleState === 'SELECTING_HEAL_TARGET' &&
      scene.healTargets?.includes(hovered)
    ) {
      const preview = sceneHealPreview(scene, hovered);
      if (preview) info += `\n${preview.text}`;
    }
    scene.infoText.setText(info);
    this.updateTopLeftHudLayout();
  }

  clearHoverInfo() {
    this._hoverTile = null;
    this.scene._threatFocusTile = null;
    this.scene.cursorHighlight?.setVisible(false);
    this.scene.infoText?.setText('');
    this.updateTopLeftHudLayout();
  }

  // Re-read the tile under a stationary pointer after HP, movement or fog changes.
  refreshHoverInfo() {
    if (!this._hoverTile || this.scene.battleState === 'BATTLE_END') return;
    this.refreshTileInfo(this._hoverTile.col, this._hoverTile.row);
  }

  // While a unit is selected, preview the movement path to (col,row) — or clear it
  // when the tile isn't a stoppable destination. Shared by mouse hover and the
  // gamepad grid cursor. Memoized on _lastPathPreviewKey to skip recomputes.
  updatePathPreview(col, row) {
    const scene = this.scene;
    // Threat sight follows the same hover/grid-cursor tile as the path preview.
    scene._threatFocusTile = { col, row };
    scene._threatSight?.sync();
    // Aiming a chosen-center art: the blast preview follows the hover / grid cursor.
    if (scene.battleState === 'SELECTING_AREA_CENTER') {
      scene._areaTargeting?.().aim({ col, row });
      return;
    }
    if (scene.battleState === 'UNIT_SELECTED' && scene.selectedUnit && scene.movementRange) {
      const key = `${col},${row}`;
      const previewEntry = scene.movementRange.get(key);
      const unit = scene.selectedUnit;
      let dest = null;
      if (previewEntry && previewEntry.stoppable !== false && key !== `${unit.col},${unit.row}`)
        dest = { col, row, key };
      else {
        // Hovering an enemy it can reach by moving: preview the walk to the attack tile.
        const tile = this.attackApproach({ col, row })?.tile;
        if (tile && (tile.col !== unit.col || tile.row !== unit.row))
          dest = { col: tile.col, row: tile.row, key: `attack:${key}` };
      }
      if (dest) {
        if (scene._lastPathPreviewKey === dest.key) return;
        this._showPreviewPath(unit, dest.col, dest.row);
        scene._lastPathPreviewKey = dest.key;
      } else {
        scene.grid.clearPath();
        scene._lastPathPreviewKey = null;
      }
    } else if (scene.battleState === 'CANTO_MOVING' && scene.selectedUnit && scene.cantoRange) {
      // Canto: the same walk preview over the remaining move, so its terrain cost shows.
      const unit = scene.selectedUnit;
      const key = `${col},${row}`;
      const entry = scene.cantoRange.get(key);
      if (entry && entry.stoppable !== false && key !== `${unit.col},${unit.row}`) {
        if (scene._lastPathPreviewKey === `canto:${key}`) return;
        this._showPreviewPath(unit, col, row, {
          range: scene.cantoRange,
          positions: scene.buildUnitPositionMap(),
        });
        scene._lastPathPreviewKey = `canto:${key}`;
      } else {
        scene.grid.clearPath();
        scene._lastPathPreviewKey = null;
      }
    }
  }

  _showPreviewPath(
    unit,
    col,
    row,
    { range = this.scene.movementRange, positions = this.scene.unitPositions } = {},
  ) {
    const scene = this.scene;
    const icePath = scene.grid.reconstructIcePath(range, unit.col, unit.row, col, row);
    const path =
      icePath ||
      scene.grid.findPath(
        unit.col,
        unit.row,
        col,
        row,
        unit.moveType,
        positions,
        unit.faction,
        scene._getCostModifier(unit),
        movementOptionsFor(unit),
      );
    if (!path) return;
    // What the player knows (PlayerKnowledge.js): a hidden unit on the lane must not
    // cut the drawn slide short; the committed move stops at it (FogAmbush.js).
    const occupied = scene.buildOccupiedSet(unit, { seenOnly: true });
    const effective = computeEffectivePath(
      path,
      scene.grid.mapLayout,
      scene.grid.terrainData,
      scene.grid.cols,
      scene.grid.rows,
      unit.moveType,
      occupied,
      scene._getCostModifier(unit),
    );
    scene.grid.showPath(effective.effectivePath);
    for (const seg of effective.slideSegments) {
      scene.grid.showSlidePath(seg.slidePath);
    }
  }

  /**
   * The battle's screen geometry changed under a live pointer (the phone panel resized,
   * the phone turned, the browser bars slid). A press that began under the old
   * geometry must never complete as a tap, long press or camera gesture under the new
   * one: its saved screen position now names a different tile. The release of that
   * press is swallowed (it may arrive without a pointercancel); a new press works.
   */
  invalidatePointerGestures() {
    const scene = this.scene;
    this.unitDrag.cancel();
    this.cancelTouchInspectHold();
    scene._touchTapDown = null;
    scene._touchHoldTriggered = false;
    this._hoverTile = null;
    const hadTouches = Boolean(scene._battleCamera?.clearTouches?.());
    scene._cameraGestureTapSuppressed = true;
    this._staleRelease = true;
    if (hadTouches) scene._syncMobileResetViewButton?.();
  }

  /**
   * The press still down (if any) began before a geometry change: its release is ignored,
   * so it cannot act on the board. iOS can drop that release altogether when the phone
   * turns, leaving Phaser's pointer "down" until the next tap.
   */
  hasStalePress() {
    return this._staleRelease === true;
  }

  onPointerDown(pointer) {
    const scene = this.scene;
    // A fresh press: whatever geometry change came before, this one is current.
    this._staleRelease = false;
    if (scene.isStoryInputLocked()) return;
    if (scene._isTouchPointer(pointer)) {
      scene._battleCamera?.pruneInactiveTouches?.(pointer);
      if (!scene._battleCamera?.hasActiveTouches?.()) {
        scene._cameraGestureTapSuppressed = false;
      }
      // A second finger is never part of a unit's drag: the unit goes back and they pinch.
      this.unitDrag.cancel();
      if (this._handleCameraGesturePointerDown(pointer)) {
        scene._cameraGestureTapSuppressed = true;
        this.cancelTouchInspectHold();
        scene._touchTapDown = null;
        return;
      }
    }
    scene._touchTapDown = { x: pointer.x, y: pointer.y };
    this.startTouchInspectHold(pointer);
    if (scene._isTouchPointer(pointer)) this.unitDrag.down(pointer);
    if (pointer?.rightButtonDown && pointer.rightButtonDown()) this.onRightClick(pointer);
  }

  onPointerUp(pointer) {
    const scene = this.scene;
    if ((pointer.rightButtonDown && pointer.rightButtonDown()) || pointer.button === 2) return;
    if (this._staleRelease) {
      // Pressed before a geometry change (invalidatePointerGestures): not a tap.
      this._staleRelease = false;
      this.cancelTouchInspectHold();
      scene._touchTapDown = null;
      scene._touchHoldTriggered = false;
      return;
    }
    const uiClickBlocked = Boolean(scene._uiClickBlocked);
    if (uiClickBlocked) scene._uiClickBlocked = false;

    if (scene._isTouchPointer(pointer)) {
      const wasTouchCanceled = Boolean(
        pointer.wasCanceled || pointer?.event?.type === 'touchcancel',
      );
      if (wasTouchCanceled) {
        this.unitDrag.cancel();
        const hadTouches = Boolean(scene._battleCamera?.clearTouches?.());
        scene._cameraGestureTapSuppressed = true;
        this.cancelTouchInspectHold();
        scene._touchTapDown = null;
        if (hadTouches) scene._syncMobileResetViewButton();
        return;
      }
      if (this.unitDrag.up(pointer)) {
        scene._battleCamera?.handlePointerUp?.(pointer, false);
        this.cancelTouchInspectHold();
        scene._touchTapDown = null;
        scene._touchHoldTriggered = false;
        return;
      }
      if (this._handleCameraGesturePointerUp(pointer)) {
        scene._cameraGestureTapSuppressed = true;
        this.cancelTouchInspectHold();
        scene._touchTapDown = null;
        return;
      }
      if (scene._cameraGestureTapSuppressed) {
        if (!scene._battleCamera?.hasActiveTouches?.()) scene._cameraGestureTapSuppressed = false;
        this.cancelTouchInspectHold();
        scene._touchTapDown = null;
        return;
      }
    }

    if (scene.isStoryInputLocked()) {
      this.cancelTouchInspectHold();
      scene._touchTapDown = null;
      return;
    }

    if (uiClickBlocked) {
      this.cancelTouchInspectHold();
      scene._touchTapDown = null;
      return;
    }

    const heldDetails = this.heldDetails;
    this.cancelTouchInspectHold();
    let clickPos = null;
    if (scene._isTouchPointer(pointer) && !scene._touchTapDown) {
      // A finger lifting with no press on record is not a tap: the press landed before
      // this battle took input (a scene restart or orientation re-open under a held
      // finger) or while story input was locked (dialogue, a ceremony, turn start).
      // Its lift position names whatever tile is there now. Mouse clicks are unchanged.
      scene._touchHoldTriggered = false;
      return;
    }
    if (scene._isTouchPointer(pointer) && scene._touchTapDown) {
      if (scene._touchHoldTriggered) {
        scene._touchHoldTriggered = false;
        scene._touchTapDown = null;
        if (heldDetails) this._openHeldDetails(heldDetails);
        return;
      }
      // The same slop the camera's pan starts past (utils/touchSlop.js): a finger that
      // moved no further is a tap, one that moved further is a pan (or, with panning
      // off, a drag that does nothing). No distance is neither.
      if (exceedsTouchSlop(pointer, scene._touchTapDown, scene.game?.canvas)) {
        scene._touchTapDown = null;
        return;
      }
      clickPos = { x: scene._touchTapDown.x, y: scene._touchTapDown.y };
    }
    scene._touchTapDown = null;
    this.onClick(pointer, clickPos);
  }

  /**
   * Release outside the canvas: reset touch/gesture state only. This must
   * never fall through to onClick — an off-grid release reads as Cancel and
   * closed menus/target selection on desktop drag-out (the same bug was fixed
   * separately in NodeMapScene and HomeBaseScene; BattleScene routed
   * pointerupoutside to onPointerUp until now).
   */
  onPointerUpOutside(pointer) {
    this._hoverTile = null;
    const scene = this.scene;
    if (scene._isTouchPointer(pointer)) {
      this.unitDrag.cancel(); // let go off the map: back where it was picked up
      const hadTouches = Boolean(scene._battleCamera?.clearTouches?.());
      scene._cameraGestureTapSuppressed = true;
      if (hadTouches) scene._syncMobileResetViewButton();
    }
    this.cancelTouchInspectHold();
    scene._touchTapDown = null;
    scene._touchHoldTriggered = false;
  }

  onRightClick(pointer) {
    const scene = this.scene;
    if (scene.isStoryInputLocked()) return;
    if (scene.battleState === 'BATTLE_END') return;
    // Placement: a right click on a foe inspects it, as on a turn (Back would only
    // set the held unit down); anything else keeps its meaning.
    if (this._inspectFoeWhilePlacing(pointer)) return;
    if (scene.requestCancel({ allowPause: false })) {
      return;
    }

    if (scene.inspectionPanel.visible) {
      this.clearInspectionVisuals();
      return;
    }
    if (this._ballistaRangeShown) {
      this._ballistaRangeShown = false;
      this.clearInspectionVisuals();
      return;
    }
    const world = this._pointerToWorld(pointer);
    if (world && this._showInspectionAtPixel(world.x, world.y)) return;
    scene.refreshEndTurnControl();
  }

  _inspectFoeWhilePlacing(pointer) {
    const scene = this.scene;
    const formation = scene._formation;
    if (scene.battleState !== 'DEPLOY_POSITIONING' || !formation?.ready) return false;
    if (formation.menu || formation.picker || scene.unitDetailOverlay?.visible) return false;
    if (scene.inspectionPanel?.visible) return false; // the next press closes it
    const world = this._pointerToWorld(pointer);
    const gp = world && scene.grid?.pixelToGrid(world.x, world.y);
    const unit = gp && scene.getUnitAt(gp.col, gp.row);
    if (!unit || unit.faction === 'player') return false;
    return this._showInspectionAtPixel(world.x, world.y);
  }

  onClick(pointer, clickPos = null) {
    const scene = this.scene;
    if (scene.isStoryInputLocked()) return;
    if (pointer?.rightButtonDown && pointer.rightButtonDown()) return;
    if (scene.unitDetailOverlay?.visible) return;
    if (
      scene.battleState === 'ENEMY_PHASE' ||
      scene.battleState === 'BATTLE_END' ||
      scene.battleState === 'UNIT_MOVING' ||
      scene.battleState === 'COMBAT_RESOLVING' ||
      scene.battleState === 'HEAL_RESOLVING' ||
      scene.battleState === 'DEPLOY_SELECTION' ||
      scene.battleState === 'TUTORIAL_HINT' ||
      scene.battleState === 'PAUSED'
    )
      return;

    const screenX = clickPos?.x ?? pointer?.x;
    const screenY = clickPos?.y ?? pointer?.y;
    const world = this._screenToWorld(screenX, screenY);
    if (!world) return;
    // A tap on the board, or the gamepad / keyboard cursor's confirm (GridCursorController
    // goes through here), ticks once it did something, after the state changed: a tap
    // that changed nothing (an empty tile with nothing open, a refused placement) gives no
    // tick, so the tick is a receipt the command took, and the native call never runs
    // ahead of the game's own response.
    const before = this._tapFeedbackKey();
    this._routeBoardTap(pointer, world.x, world.y);
    if (this._tapFeedbackKey() !== before) haptic('tick');
  }

  _routeBoardTap(pointer, px, py) {
    const scene = this.scene;
    if (scene.isMobileInput && scene.inspectMode) {
      if (this.handleInspectModeTap(pointer, px, py)) return;
    }
    const gp = this._snapTapToReadyUnit(pointer, px, py) ?? scene.grid.pixelToGrid(px, py);
    if (!gp) {
      if (!this._isPointerOverInteractive(pointer)) {
        scene.requestCancel({ allowPause: false });
      }
      return;
    }
    // A tap on the board closes the end-turn confirm and then acts as a tap.
    battleRail(scene)?.cancelEndTurn?.();

    if (scene.isMobileInput) this.refreshTileInfo(gp.col, gp.row);

    this._dispatchBoardTap(gp);
  }

  /**
   * A finger tap at idle that lands just off a ready ally (within TAP_SNAP_CSS_PX of its
   * cell, with no other seen unit or ballista in reach) selects it (ui/tapSnap.js). Touch
   * and PLAYER_IDLE only, so it only ever picks a unit up: never a move, target or
   * placement. Returns the grid cell, or null to read the tap where it landed.
   */
  _snapTapToReadyUnit(pointer, px, py) {
    const scene = this.scene;
    if (scene.battleState !== 'PLAYER_IDLE' || !scene._isTouchPointer?.(pointer)) return null;
    const grid = scene.grid;
    const board = grid?.board;
    if (!board?.fromDisplay) return null;
    const zoom = Number(scene._battleCamera?.getZoom?.() ?? scene.cameras?.main?.zoom) || 1;
    const margin = (TAP_SNAP_CSS_PX * gamePxPerCssPx(pointer, scene.game?.canvas)) / zoom;
    const cellAt = (dc, dr) => {
      const { col, row } = board.fromDisplay(dc, dr);
      const unit = scene.getUnitAt(col, row);
      if (unit) {
        if (unit.faction === 'player') {
          return !unit.hasActed && !isSleeping(unit) ? 'target' : 'other';
        }
        // A unit the player can't see is an empty cell to the player, and must stay one.
        return canInspectUnit(grid, unit) ? 'other' : null;
      }
      return visibleBallistaAt(grid, scene.ballistas, col, row) ? 'other' : null;
    };
    const cell = snapTapToUnitCell({
      px,
      py,
      offsetX: grid.offsetX,
      offsetY: grid.offsetY,
      tileSize: TILE_SIZE,
      displayCols: board.displayCols,
      displayRows: board.displayRows,
      margin,
      cellAt,
    });
    return cell ? board.fromDisplay(cell.dc, cell.dr) : null;
  }

  /**
   * What a board tap can visibly change, as one string: the battle state, the selection,
   * the open menu, forecast, inspected unit or ballista reach, inspect mode, the unit
   * detail, the end-turn confirm, a chosen-center art's locked tile, and the formation's
   * hand, pick, menus and placements. Read before and after a tap; any change is an accepted tap.
   */
  _tapFeedbackKey() {
    const scene = this.scene;
    const id = (u) => (u ? (u.battleEntityId ?? u.uid ?? u.name ?? '?') : '');
    const panel = scene.inspectionPanel;
    const f = scene._formation;
    const ballista = this._ballistaShown;
    // A chosen-center art's locked tile: moving the lock is a new command in one state.
    const locked = scene._areaTargetingController?.pending?.locked;
    return [
      scene.battleState,
      id(scene.selectedUnit),
      scene.actionMenu ? 1 : 0,
      id(scene.forecastTarget),
      panel?.visible ? `i:${id(panel._unit)}` : '',
      ballista ? `b:${ballista.col},${ballista.row}` : '',
      this._ballistaRangeShown ? 1 : 0,
      scene.inspectMode ? 1 : 0,
      scene.unitDetailOverlay?.visible ? 1 : 0,
      scene._mobileBattleHud?.endTurnPending ? 1 : 0,
      locked ? `a:${locked.col},${locked.row}` : '',
      f
        ? [
            id(f.heldUnit),
            f.selectedTile ?? '',
            f.menu ? 1 : 0,
            f.picker ? 1 : 0,
            Array.isArray(f.formation?.at) ? f.formation.at.join(',') : '',
          ].join('/')
        : '',
    ].join('|');
  }

  _dispatchBoardTap(gp) {
    const scene = this.scene;
    switch (scene.battleState) {
      case 'PLAYER_IDLE':
        this.handleIdleClick(gp);
        break;
      case 'UNIT_SELECTED':
        this.handleSelectedClick(gp);
        break;
      case 'UNIT_ACTION_MENU':
        this.handleActionMenuClick(gp);
        break;
      case 'SELECTING_TARGET':
        this.handleTargetClick(gp);
        break;
      case 'SHOWING_FORECAST':
        this.handleForecastClick(gp);
        break;
      case 'SELECTING_HEAL_TARGET':
        scene.handleHealTargetClick(gp);
        break;
      case 'SELECTING_CURE_TARGET':
        scene._handleCureTargetClick(gp);
        break;
      case 'SELECTING_STAFF_ALLY':
        scene.handleStaffAllyClick(gp);
        break;
      case 'SELECTING_STAFF_TILE':
        scene.handleStaffTileClick(gp);
        break;
      case 'SELECTING_SHOVE_TARGET':
        scene.handleShoveTargetClick(gp);
        break;
      case 'SELECTING_PULL_TARGET':
        scene.handlePullTargetClick(gp);
        break;
      case 'SELECTING_TRADE_TARGET':
        scene.handleTradeTargetClick(gp);
        break;
      case 'SELECTING_SWAP_TARGET':
        scene.handleSwapTargetClick(gp);
        break;
      case 'SELECTING_DANCE_TARGET':
        scene.handleDanceTargetClick(gp);
        break;
      case 'SELECTING_BREAK_TARGET':
        scene.handleBreakTargetClick(gp);
        break;
      case 'SELECTING_REMAINS_TARGET':
        scene.handleRemainsTargetClick(gp);
        break;
      case 'SELECTING_ABILITY_TILE':
        scene.handleAbilityTileClick(gp);
        break;
      case 'SELECTING_AREA_CENTER':
        scene._areaTargeting().lock(gp);
        break;
      case 'CANTO_MOVING':
        scene.handleCantoClick(gp);
        break;
      case 'CANTO_CONFIRM':
        scene.handleCantoConfirmClick(gp);
        break;
      case 'DEPLOY_POSITIONING':
        scene._formation?.handleTileTap(gp);
        break;
    }
  }

  handleIdleClick(gp) {
    const scene = this.scene;
    if (scene.unitDetailOverlay?.visible) scene.unitDetailOverlay.hide();
    const unit = scene.getUnitAt(gp.col, gp.row);
    if (unit && unit.faction === 'player' && !unit.hasActed && !isSleeping(unit)) {
      scene.inspectionPanel.hide();
      scene.grid.clearHighlights();
      scene.grid.clearAttackHighlights();
      scene.selectUnit(unit);
      // Native battle controls expose actions immediately, without sacrificing
      // the existing unit → destination movement gesture. Prologue guided
      // steps and the canvas-only UI keep their guided selection flow.
      if (
        scene.isMobileInput &&
        scene._mobileBattleHud?.available() &&
        scene.battleState === 'UNIT_SELECTED' &&
        scene.selectedUnit === unit &&
        !scene._isPrologueGateActive?.()
      ) {
        scene.preMoveLoc = { col: unit.col, row: unit.row };
        scene._preFogSnapshot = scene.grid.snapshotFogState();
        scene.showActionMenu(unit);
        this.registerSelectionMenu(unit);
      }
      // The desktop footer shows [X] Cancel and the selection hint from the first click.
      scene.refreshEndTurnControl?.();
      return;
    }
    if (unit?.faction === 'player' && isSleeping(unit)) {
      const point = scene.grid.gridToPixel(unit.col, unit.row);
      this._showInspectionAtPixel(point.x, point.y);
      battleRail(scene)?.sync();
      return;
    }
    // A plain tap or click on a visible non-player unit toggles its inspection and threat
    // range: touch has no hover or right-click, and nothing on a desktop says to right-click.
    if (
      (scene.isMobileInput || scene._desktopPanel) &&
      unit &&
      unit.faction !== 'player' &&
      canInspectUnit(scene.grid, unit)
    ) {
      if (scene.inspectionPanel?.visible && scene.inspectionPanel._unit === unit) {
        this.clearInspectionVisuals();
        return;
      }
      const { x, y } = scene.grid.gridToPixel(gp.col, gp.row);
      if (this._showInspectionAtPixel(x, y)) return;
    }
    // A ballista is a tile, not a unit, and touch has no hover: a plain tap (or click, or the
    // cursor's confirm) on one the player can see toggles its reach, as a tap on a foe does.
    if (!unit && this._tapBallista(gp)) return;
    this._ballistaRangeShown = false;
    scene.inspectionPanel.hide();
    scene.grid.clearHighlights();
    scene.grid.clearAttackHighlights();
  }

  _tapBallista(gp) {
    const scene = this.scene;
    const ballista = visibleBallistaAt(scene.grid, scene.ballistas, gp.col, gp.row);
    if (!ballista) return false;
    const shown = this._ballistaShown;
    if (this._ballistaRangeShown && shown?.col === gp.col && shown?.row === gp.row) {
      this.clearInspectionVisuals();
      return true;
    }
    const { x, y } = scene.grid.gridToPixel(gp.col, gp.row);
    return this._showInspectionAtPixel(x, y);
  }

  isPlanningSelection() {
    const s = this.scene;
    const u = s.selectedUnit;
    return Boolean(
      u &&
      !u.hasMoved &&
      !u.hasActed &&
      !u._movementCommitted &&
      !s.tradeMutatedThisSession &&
      !s._isPrologueGateActive?.() &&
      (s.battleState === 'UNIT_SELECTED' || this.isSelectionMenu()),
    );
  }

  handlePlanningUnitTap(gp) {
    const s = this.scene;
    if (!this.isPlanningSelection()) return false;
    const target = s.getUnitAt(gp.col, gp.row);
    if (!target || target === s.selectedUnit || !canInspectUnit(s.grid, target)) return false;
    if (target.faction === 'player' && !target.hasActed && !isSleeping(target)) {
      this.clearPlanningInspection();
      if (this.isSelectionMenu()) s.hideActionMenu();
      this._selectionMenu = null;
      s.deselectUnit();
      this.handleIdleClick(gp);
      return true;
    }
    if (s.isMobileInput) {
      if (s.inspectionPanel?.visible && s.inspectionPanel._unit === target) {
        this.clearPlanningInspection();
      } else {
        const pixel = s.grid.gridToPixel(gp.col, gp.row);
        this._showInspectionAtPixel(pixel.x, pixel.y);
      }
      return true;
    }
    return false;
  }

  clearPlanningInspection() {
    if (!this._planningInspection) return;
    this._planningInspection = false;
    this._planningThreat?.hide();
    this.scene.inspectionPanel?.hide();
    battleRail(this.scene)?.sync?.();
  }

  handleSelectedClick(gp) {
    const scene = this.scene;
    // A move-then-attack intent belongs only to the move that tryAttackFromSelection starts.
    this._pendingMoveAttack = null;
    if (scene.selectedUnit?._movementCommitted) {
      scene.showActionMenu(scene.selectedUnit);
      return;
    }
    if (!scene.selectedUnit) {
      scene.deselectUnit();
      return;
    }
    if (scene._isPrologueGateActive() && !scene._prologue.allowsMoveTo(gp.col, gp.row)) {
      // The guided step names one tile; anything else is a nudge, not a move.
      scene._prologue.rejectMove();
      return;
    }

    if (this.handlePlanningUnitTap(gp)) return;
    this.clearPlanningInspection();

    if (gp.col === scene.selectedUnit.col && gp.row === scene.selectedUnit.row) {
      scene.grid.clearHighlights();
      restUnitTint(scene.selectedUnit);
      scene.preMoveLoc = { col: scene.selectedUnit.col, row: scene.selectedUnit.row };
      scene._preFogSnapshot = scene.grid.snapshotFogState();
      scene.showActionMenu(scene.selectedUnit);
      if (scene.isMobileInput && scene._mobileBattleHud?.available()) {
        this.registerSelectionMenu(scene.selectedUnit);
      }
      return;
    }

    if (this.tryAttackFromSelection(gp)) return;

    const key = `${gp.col},${gp.row}`;
    const moveEntry = scene.movementRange?.get(key);
    if (moveEntry && moveEntry.stoppable !== false) {
      scene.moveUnit(scene.selectedUnit, gp.col, gp.row);
    } else {
      const audio = scene.registry.get('audio');
      if (audio) audio.playSFX('sfx_cancel');
      scene.deselectUnit();
    }
  }

  /**
   * Desktop pre-move selection: the enemy on `gp` and the tile the selected unit would
   * attack it from (its own tile when it already reaches), or null. Touch keeps
   * tap-to-inspect for enemies (docs/specs/attack-flow.md), so a tap there finds none.
   *
   * A finger dragging the unit onto the enemy (UnitDragController) passes its `trail`, the
   * tiles it crossed: the last of them from which the weapon in hand reaches and the enemy
   * can't strike back is the one it fights from, else the last that reaches, so the player's
   * own path picks the side; with none, the desktop's choice stands. The enemy is one the
   * player sees, so what it holds is known.
   */
  attackApproach(gp, { trail = null } = {}) {
    const s = this.scene;
    if (!gp || (s.isMobileInput && !trail) || !this.isPlanningSelection()) return null;
    const unit = s.selectedUnit;
    const target = s.getUnitAt(gp.col, gp.row);
    if (
      !target ||
      !s.enemyUnits?.includes(target) ||
      !(target.currentHP > 0) ||
      !canInspectUnit(s.grid, target)
    )
      return null;
    const skillsData = s.gameData?.skills || null;
    const distanceFrom = (col, row) => combatDistance({ col, row }, target);
    const foeAnswers = (col, row) => foeCanAnswer(target, distanceFrom(col, row));
    // The throne is where a lord seizes: nobody else ends a walk there for its cover.
    const throne =
      s.battleConfig?.objective === 'seize' && !unit.isLord ? s.battleConfig.thronePos : null;
    if (trail) {
      const weapons = getAttackWeapons(unit);
      const reachFrom = ({ col, row }) =>
        weaponsForDistance(unit, weapons, distanceFrom(col, row), { skillsData });
      const tile = approachFromTrail(
        trail,
        (t) => reachFrom(t).length > 0,
        (t) => reachFrom(t).includes(unit.weapon) && !foeAnswers(t.col, t.row),
      );
      if (tile) return { unit, target, tile };
    }
    const tile = chooseAttackTile(unit, target, s.movementRange, {
      distanceFrom,
      // A tile only the fog hides a unit on looks free (the move is then ambushed).
      isFree: (col, row) => {
        const there = s.getUnitAt(col, row);
        return !there || Boolean(s._isHiddenUnit?.(there));
      },
      foeAnswers,
      keepOff: (col, row) => throne?.col === col && throne?.row === row,
      terrainScore: (col, row) => {
        const terrain = s.grid.getTerrainAt(col, row);
        return (parseInt(terrain?.defBonus, 10) || 0) + (parseInt(terrain?.avoidBonus, 10) || 0);
      },
      skillsData,
    });
    return tile ? { unit, target, tile } : null;
  }

  /**
   * Desktop: with a unit selected (movement shown), clicking an enemy it can attack —
   * from where it stands or from a reachable tile — goes straight to that enemy's
   * forecast (target-first flow), moving first when needed. Cancel/Back unwind as
   * after any move (forecast → targets → action menu → undo move). Enemies it cannot
   * reach this turn keep the old behaviour.
   */
  tryAttackFromSelection(gp) {
    const approach = this.attackApproach(gp);
    if (!approach) return false;
    this._attackFrom(approach);
    return true;
  }

  /** A unit dragged onto a foe: to `tile`, then the foe's forecast, as a desktop click. */
  attackByDrag(unit, target, tile) {
    this._pendingMoveAttack = null;
    this.clearPlanningInspection();
    this._attackFrom({ unit, target, tile });
  }

  _attackFrom({ unit, target, tile }) {
    const s = this.scene;
    if (tile.col === unit.col && tile.row === unit.row) {
      // Same as clicking the unit's own tile, then tapping the enemy in its menu.
      s.grid.clearHighlights();
      restUnitTint(unit);
      s.preMoveLoc = { col: unit.col, row: unit.row };
      s._preFogSnapshot = s.grid.snapshotFogState();
      s.showActionMenu(unit);
      // On a phone that is the selection menu (a tap there inspects): it is spent now.
      if (this.isSelectionMenu()) this.commitSelectionMenu(s.actionMenu);
      this.tryDirectAttack({ col: target.col, row: target.row });
      return;
    }
    this._pendingMoveAttack = { unit, target };
    s.moveUnit(unit, tile.col, tile.row);
  }

  /**
   * After a move that tryAttackFromSelection started (BattleScene.afterMove, once the
   * action menu is up): open the forecast when the target is still attackable from
   * where the unit actually stopped. Otherwise the ordinary post-move menu stays.
   */
  resumeMoveAttack(unit) {
    const pending = this._pendingMoveAttack;
    this._pendingMoveAttack = null;
    const s = this.scene;
    if (
      !pending ||
      pending.unit !== unit ||
      s.selectedUnit !== unit ||
      s.battleState !== 'UNIT_ACTION_MENU' ||
      !(pending.target.currentHP > 0)
    )
      return false;
    return this.tryDirectAttack({ col: pending.target.col, row: pending.target.row });
  }

  registerSelectionMenu(unit) {
    const s = this.scene;
    this._selectionMenu = null;
    if (
      !s.isMobileInput ||
      !s._mobileBattleHud?.available() ||
      s.selectedUnit !== unit ||
      s.battleState !== 'UNIT_ACTION_MENU' ||
      unit.hasMoved ||
      unit.hasActed ||
      unit._movementCommitted ||
      s.tradeMutatedThisSession ||
      s._isPrologueGateActive?.()
    )
      return;
    this._selectionMenu = { unit, objects: s.actionMenu };
    s.grid.showMovementRange?.(s.movementRange, unit.col, unit.row);
  }

  isSelectionMenu() {
    const s = this.scene;
    const menu = this._selectionMenu;
    return Boolean(
      menu &&
      s.battleState === 'UNIT_ACTION_MENU' &&
      s.actionMenu === menu.objects &&
      s.selectedUnit === menu.unit &&
      !menu.unit.hasMoved &&
      !menu.unit._movementCommitted &&
      !menu.unit.hasActed &&
      !s.tradeMutatedThisSession,
    );
  }

  /** The selection menu goes and its unit is choosing a tile again (it is being dragged). */
  dropSelectionMenu() {
    if (!this.isSelectionMenu()) return;
    this._selectionMenu = null;
    this.scene.hideActionMenu();
  }

  commitSelectionMenu(objects) {
    if (!this.isSelectionMenu() || this._selectionMenu.objects !== objects) return;
    this.clearPlanningInspection();
    this._selectionMenu = null;
    this.scene.grid.clearHighlights();
    restUnitTint(this.scene.selectedUnit);
  }

  handleActionMenuClick(gp) {
    // After moving, tapping an attackable enemy skips Attack → target: it opens
    // that enemy's forecast directly (Cancel then returns to target selection).
    if (this.tryDirectAttack(gp)) return;
    // Only the initial, uncommitted native action menu accepts destinations.
    // A submenu, trade, or post-movement menu must never grant another move.
    if (!this.isSelectionMenu()) return;
    const s = this.scene;
    if (s._isPrologueGateActive?.()) return;
    if (this.handlePlanningUnitTap(gp)) return;
    this.clearPlanningInspection();
    if (gp.col === s.selectedUnit.col && gp.row === s.selectedUnit.row) return;
    const entry = s.movementRange?.get(`${gp.col},${gp.row}`);
    if (!entry || entry.stoppable === false) {
      const occupant = s.getUnitAt(gp.col, gp.row);
      if (occupant && canInspectUnit(s.grid, occupant)) return;
      this._selectionMenu = null;
      s.hideActionMenu();
      s.registry.get('audio')?.playSFX('sfx_cancel');
      s.deselectUnit();
      return;
    }
    this._selectionMenu = null;
    s.hideActionMenu();
    s.battleState = 'UNIT_SELECTED';
    this.handleSelectedClick(gp);
  }

  /**
   * Post-move action menu: a tap/click on an enemy this unit can attack starts
   * the Attack flow on that target. Not for the unmoved selection menu (a tap
   * there plans/inspects) nor for submenus, and only when Attack is offered.
   */
  tryDirectAttack(gp) {
    const s = this.scene;
    if (s.battleState !== 'UNIT_ACTION_MENU' || s.inEquipMenu || !s.selectedUnit) return false;
    if (this.isSelectionMenu() || s._isPrologueGateActive?.()) return false;
    const attack = openMenuCommand(s, 'attack');
    if (!attack || attack.disabled) return false;
    const target = s.getUnitAt(gp.col, gp.row);
    if (!target || target.faction === 'player' || !canInspectUnit(s.grid, target)) return false;
    const unit = s.selectedUnit;
    if (!s.findAttackTargets(unit).includes(target)) return false;
    this.clearPlanningInspection();
    s._attackFlow().begin(unit, { target });
    return true;
  }

  handleTargetClick(gp) {
    const scene = this.scene;
    const target = scene.attackTargets.find((t) => occupies(t, gp));
    if (target) {
      if (scene._attackFlow) scene._attackFlow().openForecast(scene.selectedUnit, target);
      else scene.showForecast(scene.selectedUnit, target);
    }
  }

  handleForecastClick(gp) {
    const scene = this.scene;
    if (scene._mobileBattleHud?.forecast) return;
    const current = scene.forecastTarget;
    if (current && occupies(current, gp)) {
      scene.confirmForecastCombat();
      return;
    }
    // Another highlighted target: switch the forecast to it (equipped weapon first).
    const other = (scene.attackTargets || []).find((t) => occupies(t, gp));
    if (other && scene._attackFlow) scene._attackFlow().switchForecastTarget(other);
  }

  startTouchInspectHold(pointer) {
    const scene = this.scene;
    if (!scene._isTouchPointer(pointer)) return;
    this.cancelTouchInspectHold();
    scene._touchHoldTriggered = false;
    scene._touchHoldStart = { x: pointer.x, y: pointer.y, id: pointer.id };
    scene._touchHoldTimer = scene.time.delayedCall(TOOLTIP_LONG_PRESS_MS, () => {
      const start = scene._touchHoldStart;
      scene._touchHoldTimer = null;
      if (!start) return;
      if (scene.unitDetailOverlay?.visible || scene.pauseOverlay?.visible) return;
      const world = this._screenToWorld(start.x, start.y);
      if (world && this._showInspectionAtPixel(world.x, world.y)) {
        scene._touchHoldTriggered = true;
        // A finger resting on a unit it could carry may be about to drag it: its range is
        // lit now and its details wait for the lift (onPointerUp), so a slow start is
        // never answered with a sheet over the whole map.
        if (this.unitDrag.armed) {
          this.heldDetails = world;
          haptic('tick');
        } else {
          this._openHeldDetails(world);
        }
      }
    });
  }

  /**
   * A long press on a unit (yours or an enemy's) opens its full details while you plan;
   * a tap keeps its meaning (select an ally, glance at a foe).
   */
  _openHeldDetails(world) {
    if (HOLD_DETAIL_STATES.has(this.scene.battleState)) this.openHeldUnitDetails(world);
  }

  /** The unit under a long press: its detail sheet (roster paging within its side). */
  openHeldUnitDetails(world) {
    const scene = this.scene;
    const gp = scene.grid.pixelToGrid(world.x, world.y);
    const unit = gp ? scene.getUnitAt(gp.col, gp.row) : null;
    if (!unit || scene.inspectionPanel?._unit !== unit || !scene.unitDetailOverlay) return false;
    this.openUnitDetailOverlay();
    battleRail(scene)?.sync?.();
    return Boolean(scene.unitDetailOverlay.visible);
  }

  updateTouchInspectHold(pointer) {
    const scene = this.scene;
    if (!scene._isTouchPointer(pointer)) return;
    if (!scene._touchHoldTimer || !scene._touchHoldStart) return;
    if (pointer.id !== scene._touchHoldStart.id) return;
    const dx = pointer.x - scene._touchHoldStart.x;
    const dy = pointer.y - scene._touchHoldStart.y;
    const threshold = TOOLTIP_LONG_PRESS_MOVE_THRESHOLD;
    if (dx * dx + dy * dy > threshold * threshold) {
      this.cancelTouchInspectHold();
    }
  }

  cancelTouchInspectHold() {
    const scene = this.scene;
    this.heldDetails = null;
    if (scene._touchHoldTimer) {
      scene._touchHoldTimer.remove(false);
      scene._touchHoldTimer = null;
    }
    scene._touchHoldStart = null;
  }

  _screenToWorld(x, y) {
    const scene = this.scene;
    if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
    if (scene._battleCamera) return scene._battleCamera.screenToWorld(x, y);
    const cam = scene.cameras?.main;
    if (!cam) return null;
    if (typeof cam.getWorldPoint === 'function') {
      return cam.getWorldPoint(x, y);
    }
    // Phaser zooms around the camera center, so the visible edge is offset from scroll
    const zoom = Number(cam.zoom) || 1;
    const offX = ((Number(cam.width) || 0) / 2) * (1 - 1 / zoom);
    const offY = ((Number(cam.height) || 0) / 2) * (1 - 1 / zoom);
    return {
      x: (Number(cam.scrollX) || 0) + offX + (x - (cam.x || 0)) / zoom,
      y: (Number(cam.scrollY) || 0) + offY + (y - (cam.y || 0)) / zoom,
    };
  }

  _worldToScreen(x, y) {
    const scene = this.scene;
    if (scene._battleCamera) return scene._battleCamera.worldToScreen(x, y);
    const cam = scene.cameras?.main;
    if (!cam) return null;
    const zoom = Number(cam.zoom) || 1;
    const offX = ((Number(cam.width) || 0) / 2) * (1 - 1 / zoom);
    const offY = ((Number(cam.height) || 0) / 2) * (1 - 1 / zoom);
    return {
      x: (x - (Number(cam.scrollX) || 0) - offX) * zoom + (cam.x || 0),
      y: (y - (Number(cam.scrollY) || 0) - offY) * zoom + (cam.y || 0),
    };
  }

  _pointerToWorld(pointer) {
    if (!pointer) return null;
    return this._screenToWorld(pointer.x, pointer.y);
  }

  _pointerToGrid(pointer) {
    const scene = this.scene;
    const world = this._pointerToWorld(pointer);
    if (!world || !scene.grid) return null;
    return scene.grid.pixelToGrid(world.x, world.y);
  }

  _handleCameraGesturePointerDown(pointer) {
    const scene = this.scene;
    if (!scene._battleCamera || !scene._isTouchPointer(pointer)) return false;
    const result = scene._battleCamera.handlePointerDown(pointer, scene.isCameraGestureAllowed());
    if (result?.beganGesture || result?.touchCount >= 2) {
      this.cancelTouchInspectHold();
      scene._touchHoldTriggered = false;
    }
    return Boolean(result?.consumed || result?.touchCount >= 2);
  }

  _handleCameraGesturePointerMove(pointer) {
    const scene = this.scene;
    if (!scene._battleCamera || !scene._isTouchPointer(pointer)) return false;
    const result = scene._battleCamera.handlePointerMove(pointer, scene.isCameraGestureAllowed());
    return Boolean(result?.consumed);
  }

  _handleCameraGesturePointerUp(pointer) {
    const scene = this.scene;
    if (!scene._battleCamera || !scene._isTouchPointer(pointer)) return false;
    const result = scene._battleCamera.handlePointerUp(
      pointer,
      scene.isCameraGestureAllowed?.() !== false,
    );
    if (result?.endedGesture) scene._syncMobileResetViewButton();
    return Boolean(result?.consumed);
  }

  _showInspectionAtPixel(px, py) {
    const scene = this.scene;
    const gp = scene.grid.pixelToGrid(px, py);
    if (!gp) return false;
    const unit = scene.getUnitAt(gp.col, gp.row);
    if (!unit) {
      if (scene.battleState === 'PLAYER_IDLE' || scene.battleState === 'DEPLOY_POSITIONING') {
        // A ballista is a tile object, not a unit: an enemy's reach is drawn the way a foe's
        // is (its threat). One the army captured draws none (its details are on the tile
        // info). The fog hides it either way.
        const ballista = isBallistaTile(scene.grid.mapLayout?.[gp.row]?.[gp.col])
          ? visibleBallistaAt(scene.grid, scene.ballistas, gp.col, gp.row)
          : null;
        if (ballista?.owner === 'enemy') {
          if (scene.inspectionPanel?.visible) scene.inspectionPanel.hide();
          scene.grid.clearHighlights?.();
          const tiles = getBallistaDangerTiles(ballista, scene.grid.cols, scene.grid.rows);
          scene.grid.showAttackRange(tiles);
          this._ballistaRangeShown = true;
          this._ballistaShown = { col: ballista.col, row: ballista.row };
          scene.refreshEndTurnControl();
          return true;
        }
      }
      return false;
    }
    if (!canInspectUnit(scene.grid, unit)) return false;
    this._ballistaRangeShown = false;
    const planning = this.isPlanningSelection();
    // Aiming an area art keeps its lit centers under the inspection.
    if (!planning && scene.battleState !== 'SELECTING_AREA_CENTER')
      scene.grid.clearAttackHighlights?.();
    const terrain = scene.grid.getTerrainAt(unit.col, unit.row);
    scene.inspectionPanel.show(unit, terrain, scene.gameData);
    if (typeof scene._pinToScreen === 'function')
      scene._pinToScreen(scene.inspectionPanel?.objects);

    if (planning) {
      this._planningInspection = true;
      this._planningThreat ||= new DangerZoneOverlay(scene, scene.grid, { variant: 'focus' });
      this._planningThreat.show(unit.faction === 'enemy' ? scene.calculateDangerZone(unit) : []);
      battleRail(scene)?.sync?.();
    }
    if (showsInspectedReach(scene, unit)) {
      const isPlayer = unit.faction === 'player';
      const moveColor = isPlayer ? 0x3366cc : UI_HEX.dangerLine;
      const moveAlpha = isPlayer ? 0.4 : 0.35;
      const positions = scene.buildUnitPositionMap();
      // Player units already ticked recovery this phase (isRooted is current);
      // other factions act next phase, so preview their post-recovery state.
      const rootedForPreview =
        unit.faction === 'player' ? isRooted(unit) : willRemainRootedNextPhase(unit);
      const asleepPlayer = unit.faction === 'player' && isSleeping(unit);
      // Siege artillery and staff casters act from their post (the Danger overlay's reach too).
      const planted = unit.faction === 'enemy' && holdsPost(unit);
      const mov =
        rootedForPreview || asleepPlayer || planted ? 0 : (unit.mov ?? unit.stats?.MOV ?? 0);
      const { moveRange, attackTiles } = unitReach(scene.grid, unit, {
        mov,
        positions,
        costModifier: scene._getCostModifier(unit),
        skillsData: scene.gameData?.skills || null,
      });
      scene.grid.showMovementRange(moveRange, unit.col, unit.row, moveColor, moveAlpha);
      if ((unit.weapon || attackTiles.length) && !asleepPlayer)
        scene.grid.showAttackRange(attackTiles);
      if (unit.faction === 'enemy') this._showInspectedThreat(unit);
    }

    scene.refreshEndTurnControl();
    return true;
  }

  // Idle inspection of an enemy: its whole threat gets the Danger language's crisp
  // edge (focus variant) over the move/attack ranges. Self-clearing: the overlay
  // hides the frame the inspection panel stops showing that enemy, however the
  // inspection ended, so no clear path can leave a stale outline behind.
  _showInspectedThreat(unit) {
    const scene = this.scene;
    if (!scene?.grid || typeof scene.calculateDangerZone !== 'function') return;
    this._idleThreat ||= new DangerZoneOverlay(scene, scene.grid, { variant: 'focus', depth: 4.2 });
    this._idleThreat.show(scene.calculateDangerZone(unit));
    this._idleThreatUnit = unit;
    if (this._idleThreatTick) return;
    this._idleThreatTick = () => {
      const s = this.scene;
      const current =
        Boolean(s) &&
        showsInspectedReach(s, this._idleThreatUnit) &&
        s.inspectionPanel?.visible &&
        s.inspectionPanel._unit === this._idleThreatUnit &&
        this._idleThreatUnit?.currentHP > 0;
      if (current) return;
      this._idleThreat?.hide();
      this._idleThreatUnit = null;
      s?.events?.off?.('update', this._idleThreatTick);
      this._idleThreatTick = null;
    };
    scene.events?.on?.('update', this._idleThreatTick);
  }

  clearInspectionVisuals() {
    if (this._planningInspection) {
      this.clearPlanningInspection();
      this.scene.refreshEndTurnControl();
      return;
    }
    const scene = this.scene;
    this._ballistaRangeShown = false;
    if (scene.inspectionPanel?.visible) scene.inspectionPanel.hide();
    scene.grid.clearHighlights();
    scene.grid.clearAttackHighlights();
    // Still aiming an area art: its legal centers come back (a no-op otherwise).
    scene._areaTargetingController?.redrawCenters();
    scene.refreshEndTurnControl();
  }

  toggleInspectMode() {
    const scene = this.scene;
    if (scene.isStoryInputLocked()) return;
    if (!scene.isMobileInput) return;
    scene.inspectMode = !scene.inspectMode;
    if (!scene.inspectMode) this.clearInspectionVisuals();
    scene.refreshEndTurnControl();
  }

  handleInspectModeTap(pointer, px, py) {
    const scene = this.scene;
    const gp = scene.grid.pixelToGrid(px, py);
    if (!gp) {
      if (this._isPointerOverInteractive(pointer)) return false;
      this.clearInspectionVisuals();
      return true;
    }
    if (this._showInspectionAtPixel(px, py)) {
      if (scene.inspectionPanel?._unit) {
        this.openUnitDetailOverlay();
        scene.inspectMode = false;
        this.clearInspectionVisuals();
      }
      return true;
    }
    this.clearInspectionVisuals();
    return true;
  }

  _isPointerOverInteractive(pointer) {
    const scene = this.scene;
    if (!scene.input || !pointer) return false;
    let hit = [];
    if (typeof scene.input.hitTestPointer === 'function') {
      hit = scene.input.hitTestPointer(pointer) || [];
    } else if (scene.input.manager?.hitTest) {
      hit = scene.input.manager.hitTest(pointer, scene.children.list, scene.cameras.main) || [];
      if (scene._uiCamera) {
        hit = hit.concat(
          scene.input.manager.hitTest(pointer, scene.children.list, scene._uiCamera) || [],
        );
      }
    }
    return (
      Array.isArray(hit) &&
      hit.some((obj) => obj && obj.visible !== false && obj.active !== false && obj.input?.enabled)
    );
  }

  updateTopLeftHudLayout() {
    const scene = this.scene;
    if (scene._desktopPanel) return; // the side panel shows these words
    if (!scene.infoText || !scene.turnCounterText) return;
    const hasInfo = Boolean(scene.infoText.text);
    const baseY = 28;
    const stackedY = scene.infoText.y + scene.infoText.height + 4;
    const turnY = hasInfo ? Math.max(baseY, stackedY) : baseY;
    scene.turnCounterText.setY(turnY);
    if (scene.visionHudText) {
      scene.visionHudText.setY(turnY + scene.turnCounterText.height + 2);
    }
  }

  openUnitDetailOverlay() {
    const scene = this.scene;
    const { _unit, _terrain, _gameData } = scene.inspectionPanel;
    if (!canInspectUnit(scene.grid, _unit)) {
      scene.inspectionPanel.hide();
      return;
    }
    let pool;
    if (scene.enemyUnits?.includes(_unit)) {
      pool = scene.enemyUnits.filter((u) => u.currentHP > 0 && canInspectUnit(scene.grid, u));
    } else if (scene.npcUnits?.includes(_unit)) {
      pool = scene.npcUnits.filter((u) => u.currentHP > 0 && canInspectUnit(scene.grid, u));
    } else {
      pool = (scene.playerUnits || []).filter(
        (u) => u.currentHP > 0 && canInspectUnit(scene.grid, u),
      );
    }
    const rosterIndex = pool.indexOf(_unit) !== -1 ? pool.indexOf(_unit) : 0;
    const rosterOptions = pool.length > 0 ? { rosterUnits: pool, rosterIndex } : undefined;
    scene.unitDetailOverlay.show(_unit, _terrain, _gameData, rosterOptions);
    scene.refreshEndTurnControl();
  }

  destroy() {
    this.unitDrag.destroy();
    this._planningThreat?.hide();
    this._idleThreat?.hide();
    if (this._idleThreatTick) this.scene?.events?.off?.('update', this._idleThreatTick);
    this._idleThreatTick = null;
    this.scene = null;
  }
}
