// HiddenShopController - a trader's stall in a battle (rules: engine/HiddenShop.js, docs/specs/
// hidden-shop.md).
//
//   canOpen / open   the unit menu's Shop row: looking is free, and a unit that only looked may
//                    still take its move back
//   buy              one purchase: the unit's action, and the stall closes
//   sync             per frame: the drawing follows the state (a rewind or a resume needs
//                    nothing more)
//
// State lives on the scene (`scene._hiddenShopState`, saved with the battle's world state).
import {
  HIDDEN_SHOP_STATUS,
  buyFromHiddenShop,
  canVisitHiddenShop,
  createHiddenShopState,
  hiddenShopBuyBlock,
  hiddenShopInfoLine,
  hiddenShopOffers,
} from '../engine/HiddenShop.js';
import { HIDDEN_SHOP_SPRITE, paintHiddenShop } from '../art/hiddenShopSprite.js';
import { itemDisplayName } from '../utils/itemNames.js';
import { UI_PALETTE } from '../utils/uiStyles.js';
import { settleAndPresent } from './BattleActionSettlement.js';
import { observeHistoryAction } from './BattleHistoryRecorder.js';
import { battleSession } from './BattleSession.js';
import { CHEST_DEPTH } from './ChestController.js';
import { HiddenShopMenu } from './HiddenShopMenu.js';
import { showContextualHint } from './HintDisplay.js';
import { safeBattlePresentation } from './safeBattlePresentation.js';

/** Once, on the first map with one. */
export const HIDDEN_SHOP_HINT =
  'A trader has set up a stall on this map. Move a unit onto it and choose Shop to buy one of three rare items.';

const catalogsOf = (scene) => ({
  weapons: scene.gameData?.weapons,
  accessories: scene.gameData?.accessories,
  consumables: scene.runManager?.getConsumableCatalog?.() ?? scene.gameData?.consumables,
});

export class HiddenShopController {
  /** A fresh battle's stall (a resume's checkpoint puts its own back), or null. */
  static initialState(scene, stall) {
    return createHiddenShopState(stall, scene.runManager, catalogsOf(scene));
  }

  constructor(scene) {
    this.scene = scene;
    this.image = null;
    this._key = null;
  }

  get state() {
    return this.scene?._hiddenShopState || null;
  }

  create() {
    // A battle saved before the stall was known to this build has no state for it.
    this.scene._hiddenShopState ||= HiddenShopController.initialState(
      this.scene,
      this.scene.battleConfig?.hiddenShop,
    );
    this.sync();
    if (this.state && !this.scene._resumeCheckpoint)
      showContextualHint(this.scene, 'battle_hidden_shop', HIDDEN_SHOP_HINT);
    return this;
  }

  offers() {
    const { scene } = this;
    return hiddenShopOffers(this.state, scene.battleConfig?.hiddenShop, {
      run: scene.runManager,
      catalogs: catalogsOf(scene),
    });
  }

  blockOf(unit, offer) {
    return hiddenShopBuyBlock(this.state, unit, offer, this.scene.runManager);
  }

  canOpen(unit) {
    return canVisitHiddenShop(this.state, unit) && this.offers().length > 0;
  }

  infoLine(col, row) {
    const { state } = this;
    return state && state.col === col && state.row === row ? hiddenShopInfoLine(state) : null;
  }

  /** The stall's menu stands where a battle trade's does, so Back, a rewind and a leave close it. */
  open(unit) {
    const { scene } = this;
    if (!this.canOpen(unit)) return;
    const moved = scene.tradeMutatedThisSession;
    scene.hideActionMenu();
    scene.inspectionPanel?.hide?.();
    scene.battleState = 'TRADING';
    scene.battleTradeMenu = new HiddenShopMenu(this, unit, {
      onClose: () => {
        scene.cleanupTradeUI();
        scene.showActionMenu(unit);
        scene.tradeMutatedThisSession = moved;
      },
    });
  }

  buy(unit, offer) {
    const { scene } = this;
    scene.cleanupTradeUI();
    return settleAndPresent(scene, {
      session: battleSession(scene),
      unit,
      label: 'hidden_shop',
      validate: () => this.blockOf(unit, offer) === null,
      settle: () => {
        const facts = buyFromHiddenShop(this.state, unit, offer, scene.runManager);
        if (!facts) throw new Error('The stall refused a purchase it had allowed');
        observeHistoryAction(scene, 'bought from the hidden shop', unit, null, facts.item.name);
        return facts;
      },
      present: (facts) => this._presentBuy(facts),
    });
  }

  _presentBuy({ item, destination }) {
    const { scene } = this;
    const where = {
      convoy: ' (sent to the convoy)',
      accessories: ' (with the army’s accessories)',
      scrolls: ' (with the army’s scrolls)',
    }[destination];
    scene.registry?.get?.('audio')?.playSFX?.('sfx_purchase');
    this.sync();
    const name = itemDisplayName(item, scene.gameData?.skills);
    scene.showBriefBanner?.(`Bought: ${name}${where || ''}`, UI_PALETTE.good);
  }

  // ---------------------------------------------------------------- drawing

  /** Redraw when the stall's state or the board under it changed. */
  sync() {
    const { scene, state } = this;
    if (!scene?.grid) return;
    const pos = state ? scene.grid.gridToPixel(state.col, state.row) : null;
    const key = state ? `${state.status}:${pos.x},${pos.y}` : '';
    if (key === this._key) return;
    this._key = key;
    safeBattlePresentation('hidden shop', () => this._draw(pos), { scene });
  }

  _draw(pos) {
    const { scene, state } = this;
    this.image?.destroy();
    this.image = null;
    if (!state || !scene.textures?.createCanvas) return;
    const open = state.status === HIDDEN_SHOP_STATUS.OPEN;
    const key = `battle-hidden-shop-${state.status}`;
    if (!scene.textures.exists(key)) {
      const { width, height } = HIDDEN_SHOP_SPRITE;
      const texture = scene.textures.createCanvas(key, width, height);
      paintHiddenShop(texture.getContext(), { open });
      texture.refresh();
    }
    this.image = scene.add.image(pos.x, pos.y, key).setDepth(CHEST_DEPTH);
    this.image.name = 'battle-hidden-shop';
    scene._cameraFilterDirty = true;
  }

  destroy() {
    this.image?.destroy();
    this.image = null;
    this._key = null;
    this.scene = null;
  }
}
