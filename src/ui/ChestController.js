// ChestController - a treasure chest in a battle (rules: engine/ChestSystem.js, docs/specs/
// chests.md). One chest a map, so Break and Steal name it: neither asks for a target.
//
//   commandsFor          the unit menu's rows: Break Chest, and Steal: Chest on its tile
//   handleUnitActionEnd  a unit that ends its action on a broken chest takes the item
//   sync                 per frame: the drawing follows the state (a rewind or a resume needs
//                        nothing more)
//
// State lives on the scene (`scene._chestState`, saved with the battle's world state:
// BattleSnapshotState.js, which restores the map's terrain with it).
import {
  CHEST_STATUS,
  breakChest,
  canBreakChest,
  chestInfoLine,
  chestItem,
  chestTakeBlock,
  settleChestTake,
} from '../engine/ChestSystem.js';
import { CHEST_SPRITE, paintChest } from '../art/chestSprite.js';
import { UI_PALETTE } from '../utils/uiStyles.js';
import { settleAndPresent } from './BattleActionSettlement.js';
import { observeHistoryAction } from './BattleHistoryRecorder.js';
import { battleSession } from './BattleSession.js';
import { showContextualHint } from './HintDisplay.js';
import { safeBattlePresentation } from './safeBattlePresentation.js';

/** Over the terrain (0), under the fog (3), range tiles (5) and units (10). */
export const CHEST_DEPTH = 2;
/** Once, on the first map with a chest. */
export const CHEST_HINT =
  'There is a treasure chest on this map. Break it with any weapon, then end an action on its tile to take what was inside. A thief can step onto it and use Steal.';
/** As it breaks: the item is still to be picked up. */
export const CHEST_BROKEN = 'Broken open. End an action on its tile to take the item.';
const NO_ROOM = 'Bag and convoy full';
/** Under Wait for a unit standing on a broken chest. */
export const CHEST_WAIT_NOTE = 'Takes the item';

export class ChestController {
  constructor(scene) {
    this.scene = scene;
    this.image = null;
    this._key = null;
  }

  get state() {
    return this.scene?._chestState || null;
  }

  create() {
    this.sync();
    if (this.state && !this.scene._resumeCheckpoint)
      showContextualHint(this.scene, 'battle_chest', CHEST_HINT);
    return this;
  }

  /** The item in the chest, or null (empty, or a battle with no chest). */
  _item() {
    const { scene } = this;
    return chestItem(scene.battleConfig?.chest, {
      run: scene.runManager,
      weapons: scene.gameData?.weapons,
      accessories: scene.gameData?.accessories,
      consumables: scene.runManager?.getConsumableCatalog?.() ?? scene.gameData?.consumables,
    });
  }

  _takeBlock(unit) {
    return chestTakeBlock(this.state, unit, this._item(), this.scene.runManager);
  }

  _canBreak(unit) {
    const { scene } = this;
    return canBreakChest(this.state, unit, {
      skillsData: scene.gameData?.skills || null,
      isOccupied: (col, row) => Boolean(scene.getUnitAt?.(col, row)),
    });
  }

  /** The unit menu's rows: [{ id, label, run, blocked }] (`blocked` says why a row is greyed). */
  commandsFor(unit) {
    if (this.state?.status !== CHEST_STATUS.CLOSED) return [];
    const rows = [];
    if (this._canBreak(unit))
      rows.push({ id: 'breakChest', label: 'Break Chest', run: () => this.breakOpen(unit) });
    const block = this._takeBlock(unit);
    if (block === null || block === 'full')
      rows.push({
        id: 'stealChest',
        label: 'Steal: Chest',
        run: () => this.steal(unit),
        blocked: block === 'full' ? NO_ROOM : null,
      });
    return rows;
  }

  /** Under Wait: what ending the action here does with a broken chest's item, else null. */
  getWaitNote(unit) {
    if (this.state?.status !== CHEST_STATUS.OPEN) return null;
    const block = this._takeBlock(unit);
    if (block === 'full') return NO_ROOM;
    return block === null ? CHEST_WAIT_NOTE : null;
  }

  /** The tile inspector's line, or null away from the chest. */
  infoLine(col, row) {
    const { state } = this;
    return state && state.col === col && state.row === row ? chestInfoLine(state) : null;
  }

  /** The chest is open: the ground under it is a tile like any other again. */
  _clearTile() {
    const { scene, state } = this;
    scene.grid.setTerrainAt(state.col, state.row, scene.battleConfig.chest.under);
    scene.dangerZoneStale = true;
    scene._pinnedThreats?.invalidate?.();
  }

  breakOpen(unit) {
    const { scene, state } = this;
    scene.hideActionMenu();
    return settleAndPresent(scene, {
      session: battleSession(scene),
      unit,
      label: 'break_chest',
      validate: () => this._canBreak(unit),
      settle: () => {
        breakChest(state);
        this._clearTile();
        observeHistoryAction(scene, 'broke the chest', unit);
        return {};
      },
      present: () => {
        scene.registry?.get?.('audio')?.playSFX?.('sfx_hit');
        this.sync();
        scene.showBriefBanner?.(CHEST_BROKEN);
      },
    });
  }

  steal(unit) {
    const { scene } = this;
    scene.hideActionMenu();
    return settleAndPresent(scene, {
      session: battleSession(scene),
      unit,
      label: 'steal_chest',
      validate: () => this.state?.status === CHEST_STATUS.CLOSED && this._takeBlock(unit) === null,
      settle: () => this._take(unit),
      present: (facts) => this._presentTake(facts, 'sfx_steal'),
    });
  }

  /**
   * Once an action is final (BattleActionCompletion): a unit on the broken chest takes its item,
   * before the save, so a reload can neither undo nor repeat it.
   */
  handleUnitActionEnd(unit) {
    if (this.state?.status !== CHEST_STATUS.OPEN || this._takeBlock(unit) !== null) return false;
    const facts = this._take(unit);
    this._presentTake(facts, 'sfx_loot');
    return true;
  }

  _take(unit) {
    const { scene, state } = this;
    const wasClosed = state.status === CHEST_STATUS.CLOSED;
    const facts = settleChestTake(state, unit, this._item(), scene.runManager);
    if (!facts) throw new Error('The chest refused a take it had allowed');
    if (wasClosed) this._clearTile();
    observeHistoryAction(scene, 'opened the chest', unit, null, facts.item.name);
    return facts;
  }

  _presentTake({ item, destination }, sfx) {
    const { scene } = this;
    const where = {
      convoy: ' (sent to the convoy)',
      accessories: ' (with the army’s accessories)',
      scrolls: ' (with the army’s scrolls)',
    }[destination];
    safeBattlePresentation(
      'chest item',
      () => {
        scene.registry?.get?.('audio')?.playSFX?.(sfx);
        this.sync();
        scene.showBriefBanner?.(`Chest: ${item.name}${where || ''}`, UI_PALETTE.good);
      },
      { scene },
    );
  }

  // ---------------------------------------------------------------- drawing

  /** Redraw when the chest's state or the board under it changed. */
  sync() {
    const { scene, state } = this;
    if (!scene?.grid) return;
    const pos = state ? scene.grid.gridToPixel(state.col, state.row) : null;
    const key = state ? `${state.status}:${pos.x},${pos.y}` : '';
    if (key === this._key) return;
    this._key = key;
    safeBattlePresentation('chest', () => this._draw(pos), { scene });
  }

  _draw(pos) {
    const { scene, state } = this;
    this.image?.destroy();
    this.image = null;
    if (!state || state.status === CHEST_STATUS.TAKEN || !scene.textures?.createCanvas) return;
    const open = state.status === CHEST_STATUS.OPEN;
    const key = `battle-chest-${state.status}`;
    if (!scene.textures.exists(key)) {
      const texture = scene.textures.createCanvas(key, CHEST_SPRITE.width, CHEST_SPRITE.height);
      paintChest(texture.getContext(), { open });
      texture.refresh();
    }
    this.image = scene.add.image(pos.x, pos.y + 1, key).setDepth(CHEST_DEPTH);
    this.image.name = 'battle-chest';
    scene._cameraFilterDirty = true;
  }

  destroy() {
    this.image?.destroy();
    this.image = null;
    this._key = null;
    this.scene = null;
  }
}
