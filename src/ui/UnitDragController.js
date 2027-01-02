// UnitDragController — drag a unit to a tile with one finger, beside tap-then-tap.
//
// The rule that keeps every other gesture as it was: a one-finger drag that starts on one
// of your units that can still move carries that unit; a drag that starts anywhere else
// pans the map, two fingers pinch, and a tap is still a tap (the drag starts exactly where
// a tap gives up, utils/touchSlop.js). A long press on a unit that can be carried opens its
// details as the finger lifts, not under it, so a slow start still becomes a drag.
//
// It adds no way to move of its own. Picking a unit up is the ordinary selection, and the
// drop goes through the same handlers a tap on that tile does (InputController
// .handleSelectedClick, BattleScene.handleCantoClick, FormationController.handleTileTap),
// so the prologue's gates, fog ambushes, ice, checkpoints and Back all behave as they
// always have. Nothing is spent by a drop: the action menu opens and Back undoes it, and a
// drop on a foe opens the forecast, which still waits for Confirm.
//
// What can be carried (`modeOf`): a ready unit at idle or while another is selected; the
// selected unit; a unit that has moved but not acted (its move is taken back first, as Back
// does); a unit choosing its Canto; and, before turn 1, a unit on the formation.
//
// The drawing is presentation only (built on the presentation RNG, inside
// safeBattlePresentation) and kept to two things, as a finger covers what it points at: the
// unit rides just above the finger at its own size, leaving only its ring on its tile, and
// the tile it would stand on is lit between four thin corners. Everything else a hover shows
// is words in the side panel (the terrain, how many foes reach the tile): no walk thread and
// no threat lines while it is carried.
import { TILE_SIZE } from '../utils/constants.js';
import { UI_DEPTHS } from '../utils/uiDepths.js';
import { UI_HEX } from '../utils/uiStyles.js';
import { exceedsTouchSlop, gamePxPerCssPx } from '../utils/touchSlop.js';
import { withPresentationRandom } from '../utils/presentationRandom.js';
import { haptic } from '../utils/haptics.js';
import { shouldAllowUndoMove } from '../engine/TradeFlow.js';
import { isSleeping } from '../engine/StatusConditionSystem.js';
import { safeBattlePresentation } from './safeBattlePresentation.js';
import {
  addToTrail,
  carryPoint,
  CELL_STICK_CSS_PX,
  dragCell,
  DROP_SETTLE_MS,
  dropMarkSize,
  edgePan,
  followShare,
  hasLeftHome,
} from './unitDragModel.js';
import { battleRail } from './battleRail.js';

/** The carried unit over a tile it can't be dropped on. */
const NO_DROP_ALPHA = 0.55;
/** The landing mark: how far the tile is lit, and the thickness and length of its corners. */
const MARK_WASH_ALPHA = 0.36;
const MARK_LINE = 1.5;
const MARK_ARM = 0.2;
/** A settle that never hears its move end lets go of the sprite anyway. */
const SETTLE_LIMIT_MS = 1500;

const alive = (g) => Boolean(g && g.scene && g.active !== false);
const sameTile = (a, b) => Boolean(a && b && a.col === b.col && a.row === b.row);

export class UnitDragController {
  constructor(scene, input) {
    this.scene = scene;
    this.input = input;
    this.press = null; // a finger down on a unit it could carry, not yet a drag
    this.drag = null; // the drag under way
    this.landing = null; // the carried unit settling on its tile
    this._tick = (_time, delta) => this._update(delta);
  }

  destroy() {
    this._listen(false);
    this._clearVisuals();
    this.press = null;
    this.drag = null;
    this.landing = null;
    if (this.scene) this.scene._carriedMove = false;
    this.scene = null;
    this.input = null;
  }

  /** A unit is under the finger now. */
  get active() {
    return Boolean(this.drag);
  }

  /** A finger rests on a unit that it would carry if it moved. */
  get armed() {
    return Boolean(this.press);
  }

  // ------------------------------------------------------------- what can be carried --

  /**
   * How `unit` would be picked up in the battle's current state, or null when a drag that
   * starts on it is not a unit drag (it pans, as a drag anywhere else does).
   */
  modeOf(unit) {
    const s = this.scene;
    if (!unit || unit.faction !== 'player' || !(unit.currentHP > 0) || unit._removing) return null;
    if (s.isMobileInput && s.inspectMode) return null;
    if (s.pauseOverlay?.visible || s.unitDetailOverlay?.visible || s.visionDialog) return null;
    const ready = !unit.hasActed && !isSleeping(unit) && !unit._movementCommitted;
    switch (s.battleState) {
      case 'DEPLOY_POSITIONING': {
        const f = s._formation;
        if (!f?.ready || f.menu || f.picker) return null;
        return f.tileIndexAt(unit.col, unit.row) !== -1 ? 'formation' : null;
      }
      case 'PLAYER_IDLE':
        return ready ? 'pick' : null;
      case 'UNIT_SELECTED':
        if (unit === s.selectedUnit) return ready ? 'selected' : null;
        return ready && this.input.isPlanningSelection() ? 'switch' : null;
      case 'UNIT_ACTION_MENU':
        if (this.input.isSelectionMenu()) {
          if (!ready) return null;
          return unit === s.selectedUnit ? 'selected' : 'switch';
        }
        // It has moved but not acted: Back would take the move back, so a drag may too.
        return unit === s.selectedUnit &&
          ready &&
          !s.inEquipMenu &&
          !s._isPrologueGateActive?.() &&
          shouldAllowUndoMove(s.preMoveLoc, s.tradeMutatedThisSession)
          ? 'again'
          : null;
      case 'CANTO_MOVING':
        return unit === s.selectedUnit ? 'canto' : null;
      case 'CANTO_CONFIRM':
        return unit === s.selectedUnit && s._cantoPending?.unit === unit ? 'cantoAgain' : null;
      default:
        return null;
    }
  }

  // --------------------------------------------------------------------- the finger --

  /** A finger went down: remember the unit under it, if a drag from there would carry it. */
  down(pointer) {
    this.press = null;
    if (this.drag) return;
    const s = this.scene;
    if (!s?.grid?.pixelToGrid || typeof s.getUnitAt !== 'function') return;
    const world = this.input._pointerToWorld(pointer);
    if (!world) return;
    const gp =
      this.input._snapTapToReadyUnit(pointer, world.x, world.y) ??
      s.grid.pixelToGrid(world.x, world.y);
    const unit = gp && s.getUnitAt(gp.col, gp.row);
    if (!unit || !this.modeOf(unit)) return;
    this.press = { id: pointer.id, x: pointer.x, y: pointer.y, unit };
  }

  /** A finger moved. True when it is carrying a unit, so the camera must not pan with it. */
  move(pointer) {
    if (this.drag) {
      if (pointer.id !== this.drag.id) return false;
      this._follow(pointer);
      return true;
    }
    const press = this.press;
    if (!press || pointer.id !== press.id) return false;
    if (!exceedsTouchSlop(pointer, press, this.scene.game?.canvas)) return false;
    if (!this._start(pointer)) return false;
    this._follow(pointer);
    return true;
  }

  /**
   * A finger lifted. True when the lift belonged to a drag (a quick flick can lift with
   * no move event past the slop: the lift is then the drag's only sample).
   */
  up(pointer) {
    const press = this.press;
    const flicked =
      press &&
      !this.drag &&
      press.id === pointer.id &&
      exceedsTouchSlop(pointer, press, this.scene.game?.canvas);
    if (flicked) this._start(pointer);
    this.press = null;
    if (!this.drag || pointer.id !== this.drag.id) return false;
    this._follow(pointer);
    this._drop(pointer);
    return true;
  }

  /**
   * The drag stops without a drop: a second finger came down, the touch was cancelled, or
   * the screen's geometry changed. The unit goes back to the tile it was picked up from.
   */
  cancel() {
    this.press = null;
    if (!this.drag) return false;
    this._putBack();
    return true;
  }

  // ------------------------------------------------------------------------ the drag --

  _start(pointer) {
    const s = this.scene;
    const { unit } = this.press;
    // A long press may still turn into a drag while its details wait for the lift.
    const held = Boolean(this.input.heldDetails);
    const spent = s._touchHoldTriggered && !held;
    const mode = spent || s._uiClickBlocked ? null : this.modeOf(unit);
    if (!mode) {
      this.press = null;
      return false;
    }
    this._settleNow();
    const from = { col: unit.col, row: unit.row }; // where the finger picked it up
    const press = this.press;
    this.press = null;
    this.input.cancelTouchInspectHold();
    battleRail(s)?.cancelEndTurn?.();
    const inHand = mode === 'formation' && s._formation.heldUnit === unit;
    const taken = this._pickUp(unit, mode);
    this.drag = {
      id: pointer.id,
      unit,
      mode,
      from,
      inHand,
      state: s.battleState,
      startX: press.x,
      startY: press.y,
      x: pointer.x,
      y: pointer.y,
      leftHome: false,
      refused: !taken, // a guided step wants another unit: the nudge is up, nothing moves
      trail: [from],
      plan: null,
      planKey: null,
    };
    this._listen(true);
    if (!taken) return true;
    haptic('tick');
    safeBattlePresentation('carried unit', () => this._buildVisuals(), { scene: s });
    return true;
  }

  /** The unit becomes the one being moved, its range lit and no menu open. */
  _pickUp(unit, mode) {
    const s = this.scene;
    const input = this.input;
    if (mode === 'formation') {
      s._formation.clearInspection();
      if (s._formation.heldUnit !== unit) s._formation.holdUnit(unit);
      return s._formation.heldUnit === unit;
    }
    // A long press before the drag may have opened a look at the unit.
    input.clearPlanningInspection();
    s.inspectionPanel?.hide?.();
    if (mode === 'canto') return true;
    if (mode === 'cantoAgain') {
      s.undoCantoMove();
      return s.battleState === 'CANTO_MOVING' && s.selectedUnit === unit;
    }
    if (mode === 'again') {
      s.hideActionMenu();
      s._clearSelectedWeaponArt?.();
      s.undoMove(unit);
      return this._isChoosingTile(unit);
    }
    if (input.isSelectionMenu()) {
      input.dropSelectionMenu();
      s.battleState = 'UNIT_SELECTED';
    }
    if (mode === 'switch') s.deselectUnit();
    if (mode !== 'selected') {
      s.grid.clearHighlights();
      s.grid.clearAttackHighlights();
      s.selectUnit(unit);
    }
    s.refreshEndTurnControl?.();
    return this._isChoosingTile(unit);
  }

  _isChoosingTile(unit) {
    const s = this.scene;
    return s.selectedUnit === unit && s.battleState === 'UNIT_SELECTED';
  }

  /** Still the drag that began: nothing else took the battle over under the finger. */
  _holds() {
    const s = this.scene;
    const d = this.drag;
    if (!s || !d) return false;
    if (d.refused) return true;
    if (s.battleState !== d.state || !(d.unit.currentHP > 0)) return false;
    if (s.isStoryInputLocked?.() || s.pauseOverlay?.visible || s.unitDetailOverlay?.visible)
      return false;
    if (d.mode === 'formation') return s._formation?.heldUnit === d.unit;
    return s.selectedUnit === d.unit;
  }

  _follow(pointer) {
    const d = this.drag;
    d.x = pointer.x;
    d.y = pointer.y;
    d.pointer = pointer;
    if (!this._holds()) {
      this._abandon();
      return;
    }
    this._aim();
  }

  /** World pixels under one CSS pixel at this zoom. */
  _worldPerCss() {
    const s = this.scene;
    const zoom = Number(s._battleCamera?.getZoom?.() ?? s.cameras?.main?.zoom) || 1;
    return gamePxPerCssPx(this.drag?.pointer, s.game?.canvas) / zoom;
  }

  /** Read the tile under the finger and what a drop there would do. */
  _aim() {
    const s = this.scene;
    const d = this.drag;
    if (!d || d.refused) return;
    const world = this.input._screenToWorld(d.x, d.y);
    const start = this.input._screenToWorld(d.startX, d.startY);
    if (!world || !start) return;
    const grid = s.grid;
    const travel = Math.hypot(world.x - start.x, world.y - start.y);
    d.leftHome ||= hasLeftHome({ travel, tileWorld: TILE_SIZE });
    let tile = d.from;
    if (d.leftHome) {
      d.cell = dragCell({
        px: world.x,
        py: world.y,
        offsetX: grid.offsetX,
        offsetY: grid.offsetY,
        tileSize: TILE_SIZE,
        displayCols: grid.board.displayCols,
        displayRows: grid.board.displayRows,
        current: d.cell || null,
        margin: CELL_STICK_CSS_PX * this._worldPerCss(),
      });
      tile = d.cell ? grid.board.fromDisplay(d.cell.dc, d.cell.dr) : null;
      if (tile && this._isCovered(d)) tile = null;
    }
    const key = tile ? `${tile.col},${tile.row}` : 'off';
    if (key === d.planKey) return;
    d.planKey = key;
    d.plan = this._planFor(tile);
    if (d.plan.kind === 'move') d.trail = addToTrail(d.trail, d.plan.tile);
    this._preview();
  }

  /** The finger is over a panel or a button that lies on the map, not over the map. */
  _isCovered(d) {
    const canvas = this.scene.game?.canvas;
    const rect = canvas?.getBoundingClientRect?.();
    // The finger is measured in the game's pixels; a sharper canvas may hold more of its own.
    const size = this.scene.scale;
    if (!rect?.width || !size?.width || typeof document === 'undefined') return false;
    if (typeof document.elementFromPoint !== 'function') return false;
    const el = document.elementFromPoint(
      rect.left + (d.x * rect.width) / size.width,
      rect.top + (d.y * rect.height) / size.height,
    );
    return Boolean(el) && el !== canvas && !el.contains(canvas);
  }

  /**
   * What letting go on `tile` does:
   *   { kind: 'move', tile }            the unit goes there
   *   { kind: 'home', tile }            its own tile: as a tap on the unit
   *   { kind: 'attack', tile, target }  a foe in reach: to `tile`, then the forecast
   *   { kind: 'none' }                  back to where it was picked up
   */
  _planFor(tile) {
    const s = this.scene;
    const { unit, mode, from, trail } = this.drag;
    if (!tile) return { kind: 'none' };
    if (mode === 'formation') {
      const f = s._formation;
      const t = f.tileIndexAt(tile.col, tile.row);
      if (sameTile(tile, from)) return { kind: 'home', tile };
      return t !== -1 && !f.issue(f.unitIndex(unit), t) ? { kind: 'move', tile } : { kind: 'none' };
    }
    if (sameTile(tile, unit)) return { kind: 'home', tile };
    const range = mode.startsWith('canto') ? s.cantoRange : s.movementRange;
    const entry = range?.get?.(`${tile.col},${tile.row}`);
    if (entry && entry.stoppable !== false) {
      if (s._isPrologueGateActive?.() && !s._prologue?.allowsMoveTo?.(tile.col, tile.row))
        return { kind: 'none' };
      return { kind: 'move', tile };
    }
    if (!mode.startsWith('canto')) {
      const attack = this.input.attackApproach(tile, { trail });
      if (attack) return { kind: 'attack', tile: attack.tile, target: attack.target };
    }
    return { kind: 'none' };
  }

  // ------------------------------------------------------------------------ the drop --

  _drop(pointer) {
    const s = this.scene;
    const d = this.drag;
    if (!d) return; // it was abandoned as it followed the lift
    if (d.refused) {
      this._end();
      return;
    }
    const { plan, unit, mode } = d;
    if (!plan || plan.kind === 'none') {
      const gate = s._isPrologueGateActive?.() && pointer;
      this._putBack();
      if (gate) s._prologue?.rejectMove?.();
      return;
    }
    if (mode === 'formation') {
      if (plan.kind === 'home') {
        // As a tap on the unit: in hand, waiting for a tile.
        this._land(plan.tile);
        return;
      }
      this._land(plan.tile);
      s._formation.handleTileTap(plan.tile);
      haptic('tick');
      return;
    }
    if (plan.kind === 'home') {
      this._land(plan.tile);
      this._openAtHome(mode);
      return;
    }
    this._carryTo(plan.tile, () => {
      if (plan.kind === 'attack') this.input.attackByDrag(unit, plan.target, plan.tile);
      else if (mode.startsWith('canto')) s.handleCantoClick(plan.tile);
      else this.input.handleSelectedClick(plan.tile);
    });
    haptic('tick');
  }

  /** Set down on the tile it stands on: as a tap on the unit (Canto keeps choosing). */
  _openAtHome(mode) {
    const s = this.scene;
    if (mode.startsWith('canto') || s._isPrologueGateActive?.()) return;
    const { selectedUnit: unit } = s;
    if (unit && s.battleState === 'UNIT_SELECTED')
      this.input.handleSelectedClick({ col: unit.col, row: unit.row });
  }

  /** Not dropped anywhere: back to the tile it was picked up from. */
  _putBack() {
    const s = this.scene;
    const { unit, mode, from, inHand, refused } = this.drag;
    if (refused || !this._holds()) {
      this._abandon();
      return;
    }
    if (mode === 'formation') {
      this._land(from);
      if (!inHand) s._formation.release();
      return;
    }
    // Picked up again after a move: that move stands until the player chooses another.
    if (!sameTile(from, unit)) {
      this._carryTo(from, () => {
        if (mode.startsWith('canto')) s.handleCantoClick(from);
        else this.input.handleSelectedClick(from);
      });
      return;
    }
    this._land(from);
    this._openAtHome(mode);
  }

  /** Run the ordinary move with the walk already done: the finger carried the unit there. */
  _carryTo(tile, commit) {
    const s = this.scene;
    this._land(tile);
    s._carriedMove = true;
    this.landing.moving = true;
    try {
      commit();
    } catch (error) {
      s._carriedMove = false;
      throw error;
    }
  }

  /** The battle moved on under the finger (a cutscene, a pause): drop the drawing only. */
  _abandon() {
    const mode = this.drag?.mode;
    this._end();
    this._clearVisuals();
    if (mode) this._clearPreview();
  }

  /** The gesture is over; the carried sprite now settles on `tile`. */
  _land(tile) {
    const d = this.drag;
    this._end();
    this._clearPreview();
    this.landing = {
      unit: d.unit,
      from: { col: d.unit.col, row: d.unit.row },
      tile,
      age: 0,
      moving: false,
      flight: null,
    };
    this._listen(true);
    if (!this.visual) return;
    safeBattlePresentation(
      'carried unit landing',
      () => {
        this.visual.mark?.setVisible(false);
        this._settleTo(tile, DROP_SETTLE_MS);
      },
      { scene: this.scene },
    );
  }

  _end() {
    this.drag = null;
    this.press = null;
  }

  // ------------------------------------------------------------------------ previews --

  /** The landing mark, and the side panel's words for the tile under the finger. */
  _preview() {
    const s = this.scene;
    const { plan, planKey, mode } = this.drag;
    safeBattlePresentation(
      'drag preview',
      () => {
        this._drawMark();
        if (mode === 'formation') return;
        this._clearPreview();
        if (planKey === 'off') return;
        const [col, row] = planKey.split(',').map(Number);
        // The words are for the tile it would stand on: over a foe, the one it strikes from.
        const at = plan.tile || { col, row };
        this.input.refreshTileInfo(at.col, at.row);
        s._threatFocusTile = { col: at.col, row: at.row };
        s._threatSight?.sync();
      },
      { scene: s },
    );
  }

  _clearPreview() {
    const s = this.scene;
    s._threatFocusTile = null;
    s._lastPathPreviewKey = null;
    s.grid?.clearPath?.();
  }

  // ------------------------------------------------------------------------- drawing --

  _reduced() {
    return Boolean(this.scene._reduceMotion?.());
  }

  _buildVisuals() {
    const s = this.scene;
    const { unit } = this.drag;
    const g = unit.graphic;
    this._clearVisuals();
    if (!alive(g) || !s.add) return;
    withPresentationRandom(() => {
      const w = g.displayWidth;
      const h = g.displayHeight;
      const copy = g.texture?.key
        ? s.add.image(g.x, g.y, g.texture.key, g.frame?.name)
        : s.add.rectangle(g.x, g.y, w, h, g.fillColor ?? UI_HEX.info);
      copy.setDisplaySize?.(w, h);
      copy.setFlipX?.(Boolean(g.flipX));
      copy.setDepth(UI_DEPTHS.CARRIED_UNIT);
      const mark = s.add.graphics?.()?.setDepth(UI_DEPTHS.DROP_MARK) || null;
      this.visual = {
        unit,
        graphic: g,
        copy,
        mark,
        // The unit is in the player's hand: only its ring stays, to show where it came from.
        left: [
          g,
          unit.label,
          unit.hpBar?.bg,
          unit.hpBar?.fill,
          ...(unit.affixPips || []),
          ...Object.values(unit._conditionIcons || {}),
        ]
          .filter(alive)
          .map((part) => ({ part, alpha: part.alpha ?? 1 })),
      };
    });
    for (const { part } of this.visual.left) part.setAlpha?.(0);
  }

  /**
   * Where a drop would lead: the tile the unit would stand on is lit, and thin corners frame
   * what the finger points at: that tile, or in red the foe it would strike from there.
   */
  _drawMark() {
    const v = this.visual;
    const mark = v?.mark;
    if (!mark) return;
    const { plan } = this.drag;
    const s = this.scene;
    v.copy.setAlpha?.(plan.kind === 'none' ? NO_DROP_ALPHA : 1);
    mark.clear();
    if (plan.kind === 'none') {
      mark.setVisible(false);
      return;
    }
    const stand = s.grid.gridToPixel(plan.tile.col, plan.tile.row);
    const half = TILE_SIZE / 2;
    mark.fillStyle(UI_HEX.text, MARK_WASH_ALPHA);
    mark.fillRect(stand.x - half, stand.y - half, TILE_SIZE, TILE_SIZE);
    const at = plan.target || plan.tile;
    const { x, y } = s.grid.gridToPixel(at.col, at.row);
    const side = dropMarkSize({ tileWorld: TILE_SIZE, worldPerCss: this._worldPerCss() });
    const r = side / 2;
    const arm = side * MARK_ARM;
    // A soft dark edge under the corners, or snow would swallow them.
    for (const [width, color, alpha] of [
      [MARK_LINE + 1.5, UI_HEX.void, 0.45],
      [MARK_LINE, plan.target ? UI_HEX.threatEdge : UI_HEX.text, 1],
    ]) {
      mark.lineStyle(width, color, alpha);
      for (const [sx, sy] of [
        [-1, -1],
        [1, -1],
        [1, 1],
        [-1, 1],
      ]) {
        mark.beginPath();
        mark.moveTo(x + sx * r, y + sy * (r - arm));
        mark.lineTo(x + sx * r, y + sy * r);
        mark.lineTo(x + sx * (r - arm), y + sy * r);
        mark.strokePath();
      }
    }
    mark.setVisible(true);
  }

  _listen(on) {
    if (Boolean(this._listening) === on) return;
    this._listening = on;
    this.scene?.events?.[on ? 'on' : 'off']?.('update', this._tick);
  }

  _update(delta) {
    const dt = Number.isFinite(delta) ? delta : 16;
    if (this.drag) {
      if (!this._holds()) this._abandon();
      else if (!this.drag.refused) {
        safeBattlePresentation('carried unit', () => this._carry(dt), { scene: this.scene });
      }
    }
    if (this.landing) this._settle(dt);
    if (!this.drag && !this.landing) this._listen(false);
  }

  /** One frame under the finger: the view follows at its edge, the sprite rides above. */
  _carry(dt) {
    const s = this.scene;
    const d = this.drag;
    const worldPerCss = this._worldPerCss();
    const camera = s._battleCamera;
    const view = camera?.openWorldRect?.() || null;
    let world = this.input._screenToWorld(d.x, d.y);
    if (!world) return;
    if (view && d.leftHome) {
      const { dx, dy } = edgePan({ ...world, view, worldPerCss, dt });
      if ((dx || dy) && camera.panBy(dx, dy)) {
        d.leftHome = true;
        world = this.input._screenToWorld(d.x, d.y);
        this._aim();
      }
    }
    const v = this.visual;
    if (!v || !alive(v.copy)) return;
    const to = carryPoint({ ...world, worldPerCss, top: view?.top, tileWorld: TILE_SIZE });
    const share = this._reduced() ? 1 : followShare(dt);
    v.copy.x += (to.x - v.copy.x) * share;
    v.copy.y += (to.y - v.copy.y) * share;
    this._matchFrame(v);
  }

  /** The carried sprite keeps breathing, on the unit's own idle frames. */
  _matchFrame(v) {
    const name = v.graphic.frame?.name;
    if (alive(v.graphic) && name != null && v.copy.setFrame && v.copy.frame?.name !== name)
      v.copy.setFrame(name, false, false);
  }

  _settleTo(tile, ms) {
    const v = this.visual;
    const to = this.scene.grid.gridToPixel(tile.col, tile.row);
    v.copy.setAlpha?.(1);
    this.landing.tile = { col: tile.col, row: tile.row };
    this.landing.flight = {
      ms: this._reduced() ? 1 : ms,
      age: 0,
      x: v.copy.x,
      y: v.copy.y,
      toX: to.x,
      toY: to.y,
    };
  }

  /**
   * The dropped sprite glides onto its tile and hands over to the unit once the move under
   * it has resolved. A move that ended elsewhere (a hidden foe stopped it, ice carried it
   * on) takes the sprite there before it lets go.
   */
  _settle(dt) {
    const s = this.scene;
    const l = this.landing;
    l.age += dt;
    const moved = !sameTile(l.unit, l.from);
    const resolved = !l.moving || moved || s.battleState !== 'UNIT_MOVING';
    const drawn = safeBattlePresentation('carried unit landing', () => this._glide(l, dt), {
      scene: s,
    });
    if (l.age <= SETTLE_LIMIT_MS && (!resolved || drawn === 'gliding')) return;
    const stands = { col: l.unit.col, row: l.unit.row };
    if (drawn && l.age <= SETTLE_LIMIT_MS && !sameTile(stands, l.tile)) {
      this._settleTo(stands, DROP_SETTLE_MS * 1.6);
      return;
    }
    this._settleNow();
    if (moved && !l.unit._removing) s._walkCycle?.()?.setDown?.(l.unit, stands);
  }

  /** One frame of the glide: 'gliding', then 'down'; undefined when nothing is drawn. */
  _glide(l, dt) {
    const v = this.visual;
    const f = l.flight;
    if (!v || !f || !alive(v.copy)) return undefined;
    f.age = Math.min(f.ms, f.age + dt);
    const k = 1 - (1 - f.age / f.ms) ** 2;
    v.copy.x = f.x + (f.toX - f.x) * k;
    v.copy.y = f.y + (f.toY - f.y) * k;
    return f.age < f.ms ? 'gliding' : 'down';
  }

  /** The unit's own sprite takes over at once. */
  _settleNow() {
    if (this.landing) this.landing = null;
    if (this.scene) this.scene._carriedMove = false;
    this._clearVisuals();
  }

  _clearVisuals() {
    const v = this.visual;
    this.visual = null;
    if (!v) return;
    for (const { part, alpha } of v.left) if (alive(part)) part.setAlpha?.(alpha);
    v.copy?.destroy?.();
    v.mark?.destroy?.();
  }
}
