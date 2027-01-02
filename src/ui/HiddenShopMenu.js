// HiddenShopMenu - the stall's three offers (ui/HiddenShopController.js), in the shop's own dress:
// the offers on one side, the chosen one in full on the other, and one button that buys it.
import { ContextHelp } from './ContextHelp.js';
import { appendItemDetail, itemDetailText } from './itemDetailView.js';
import { goldPurse } from './goldPurse.js';
import { itemIcon } from './itemIcons.js';
import { itemRowLine } from './itemRowLine.js';
import { dressLeaveButton } from './leaveButton.js';
import { MenuSurface, element as el, button } from './MenuSurface.js';
import { goldAmount, goldText } from './serviceCards.js';
import { itemDisplayName } from '../utils/itemNames.js';

const BLOCKS = Object.freeze({
  owned: 'Already owned this run.',
  full: 'Bag and convoy full.',
  closed: 'The stall is closed.',
});

export class HiddenShopMenu {
  constructor(controller, unit, { onClose }) {
    Object.assign(this, { controller, unit, onClose });
    this.scene = controller.scene;
    this.offers = controller.offers();
    this.selected = this.offers[0];
    this.folds = new Set();
    this.surface = new MenuSurface(this.scene, 'Hidden shop', () => this.close(), {
      modal: true,
    });
    this.surface.root.classList.add('shop-menu', 'hidden-shop-menu');
    dressLeaveButton(this.surface.header.querySelector('button'), 'Leave');
    const purse = goldPurse();
    purse.show(this.scene.runManager);
    this.surface.header.insertBefore(purse.el, this.surface.header.lastChild);
    this.render();
    this.surface.focusContent();
  }

  name(offer) {
    return itemDisplayName(offer.item, this.scene.gameData?.skills);
  }

  render() {
    const split = el('div', null, 'shop-split');
    const stock = el('div', null, 'shop-stock re-scroll');
    stock.setAttribute('aria-label', 'Offers');
    for (const offer of this.offers) {
      const row = button(
        null,
        () => {
          this.selected = offer;
          this.render();
          this.surface.body.querySelector('.shop-stock [aria-pressed="true"]')?.focus();
        },
        're-btn shop-row',
      );
      row.setAttribute('aria-pressed', String(offer === this.selected));
      if (this.controller.blockOf(this.unit, offer) === 'gold') row.classList.add('is-short');
      const text = el('span', null, 'shop-row-text');
      text.append(
        el('strong', this.name(offer)),
        el('span', itemRowLine({ item: offer.item }, this.scene.gameData), 'shop-row-line'),
      );
      row.append(
        itemIcon(offer.item, { size: 32 }),
        text,
        el('span', goldAmount(offer.price), 'shop-price'),
      );
      stock.append(row);
    }
    split.append(stock, this.detail(this.selected));
    const footer = el('footer', null, 'shop-footer');
    footer.append(
      el('p', `You may buy one. That is ${this.unit.name}’s action, and the stall closes.`, 'shop-reason'), // prettier-ignore
    );
    this.surface.body.replaceChildren(split, footer);
  }

  detail(offer) {
    const pane = el('article', null, 'shop-detail ia-pane');
    const copy = el('div', null, 'shop-copy re-scroll');
    appendItemDetail(copy, offer.item, {
      scene: this.scene,
      gameData: this.scene.gameData,
      roster: this.scene.playerUnits,
      run: this.scene.runManager,
      folds: { folds: this.folds, page: () => copy },
      detailText: itemDetailText({ item: offer.item }, this.scene.gameData),
      name: this.name(offer),
      openHelp: (title, blocks) => this.openHelp(title, blocks),
    });
    const block = this.controller.blockOf(this.unit, offer);
    const action = el('div', null, 'shop-commit');
    const short = block === 'gold' ? offer.price - (this.scene.runManager?.gold || 0) : 0;
    if (block)
      action.append(
        el(
          'p',
          short ? `${goldAmount(short)} gold short.` : BLOCKS[block],
          short ? 'shop-reason shop-reason--gold' : 'shop-reason',
        ),
      );
    else action.append(el('p', `Shops ask ${goldText(offer.full)} for this.`, 'shop-reason'));
    const buy = button(
      `Buy for ${goldText(offer.price)}`,
      () => this.buy(offer),
      're-btn re-btn--primary',
    );
    buy.disabled = Boolean(block);
    if (short) buy.classList.add('shop-buy--short');
    action.append(buy);
    pane.append(copy, action);
    return pane;
  }

  openHelp(title, blocks) {
    if (this.help || this.closed) return;
    const focus = document.activeElement;
    this.help = new ContextHelp(this.scene, this.surface.root, title, blocks, () => {
      this.help = null;
      focus?.focus?.();
    });
  }

  buy(offer) {
    if (this.closed) return;
    this.controller.buy(this.unit, offer);
  }

  close() {
    if (!this.closed) this.onClose();
  }

  /** Teardown only (a purchase, a rewind, a suspend, shutdown): never returns to the unit's menu. */
  destroy() {
    if (this.closed) return;
    this.closed = true;
    this.help?.destroy?.();
    this.surface.destroy();
  }
}
