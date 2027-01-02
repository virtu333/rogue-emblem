import { ignoreRepeatedActivation } from '../utils/domInputBoundary.js';
import { DOM_INPUT_EVENTS } from '../utils/domUI.js';
import { pushInputScope, popInputScope } from '../utils/inputFocus.js';
import { InputAction } from '../utils/InputActions.js';
import { itemIcon } from './itemIcons.js';
import { prefersStill } from './itemMoments.js';
import { compactDetailLayout, watchPortraitListLayout } from './portraitListLayout.js';
import { trackScrollEdges } from './scrollEdgeCue.js';
import { CATEGORY_CURRENCY } from '../utils/constants.js';
import { isRepeatableUpgrade } from '../engine/RepeatableUpgrades.js';
import { firstUpgradePicks } from '../engine/FirstUpgrades.js';
import { dressLeaveButton } from './leaveButton.js';
import { markMenuEntering } from './menuMotion.js';
import { currencyName, heldOf, purse } from './purse.js';
import {
  isSealed,
  sealedLines,
  upgradeBrief,
  upgradeDetail,
  upgradeNeeds,
  upgradeStat,
} from './upgradeModel.js';
import './upgradeMenu.css';
import './wordTabs.css';
import { withCommas } from '../utils/numberText.js';
const ROMAN = ['', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'];
const roman = (n) => ROMAN[n] || String(n);
const categories = [
  ['recruit_stats', 'Recruits'],
  ['lord_bonuses', 'Lords'],
  ['economy', 'Economy'],
  ['capacity', 'Battalion'],
  ['starting_equipment', 'Equipment'],
  ['starting_skills', 'Skills'],
];
/** The tabs sit under the currency they spend: Valor buys for lords, Supply for the army. */
export const CURRENCY_TAB_GROUPS = ['valor', 'supply'].map((currency) => ({
  currency,
  categories: categories.filter(([id]) => CATEGORY_CURRENCY[id] === currency),
}));
const groupOf = (u) =>
  u.id.endsWith('_growth') ? 'Growths' : u.id.endsWith('_flat') ? 'Base stats' : 'Special';
const node = (tag, cls, text) => {
  const n = document.createElement(tag);
  n.className = cls;
  if (text != null) n.textContent = text;
  return n;
};
export class MobileUpgradeMenu {
  constructor(scene, options = {}) {
    this.options = options;
    this.scene = scene;
    this.meta = scene.meta;
    this.category = 'recruit_stats';
    this.offsets = new Map();
    this.selections = new Map();
    this.launcher = this.button('Upgrades', () => this.open());
    this.launcher.className = 'mu-launch';
    for (const type of DOM_INPUT_EVENTS)
      this.launcher.addEventListener(type, (event) => event.stopPropagation());
    document.getElementById('game-wrapper').append(this.launcher);
    if (!options.embedded) this.open();
    else this.launcher.hidden = true;
  }
  button(label, fn) {
    const b = node('button', '', label);
    b.type = 'button';
    b.onclick = fn;
    return b;
  }
  open() {
    if (this.visible) return;
    this.visible = true;
    this.launcher.hidden = true;
    this.previousFocus = document.activeElement;
    this.previousInput = this.scene.input.enabled;
    this.scene.input.enabled = false;
    this.root = node('section', 'mu-screen mu-upgrades');
    this.endEntering = markMenuEntering(this.root);
    this.root.setAttribute('role', 'dialog');
    this.root.setAttribute('aria-modal', 'true');
    this.root.setAttribute('aria-label', 'Army upgrades');
    for (const name of DOM_INPUT_EVENTS)
      this.root.addEventListener(name, (e) => e.stopPropagation());
    this.root.addEventListener('keydown', (e) => {
      if (ignoreRepeatedActivation(e)) return;
      e.stopPropagation();
      if (e.key === 'Escape') {
        e.preventDefault();
        this.back();
      }
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (['Tab', 'ArrowDown', 'ArrowUp', 'ArrowLeft', 'ArrowRight'].includes(e.key)) {
        e.preventDefault();
        this.moveFocus(e.shiftKey || ['ArrowUp', 'ArrowLeft'].includes(e.key) ? -1 : 1);
      }
    });
    this.header = node('header', 'mu-header');
    this.tabs = node('nav', 'mu-tabs');
    this.tabs.setAttribute('aria-label', 'Upgrade categories');
    const split = node('div', 'mu-split');
    this.list = node('div', 'mu-list');
    this.list.setAttribute('aria-label', 'Upgrades');
    this.detail = node('section', 'mu-detail');
    split.append(this.list, this.detail);
    this.status = node('div', 'mu-status');
    this.status.setAttribute('role', 'status');
    this.root.append(this.header, this.tabs, split, this.status);
    document.getElementById('game-wrapper').append(this.root);
    pushInputScope(this, (action, payload) => {
      if ([InputAction.CANCEL, InputAction.PAUSE].includes(action)) this.back();
      if (action === InputAction.NAVIGATE) this.moveFocus(payload?.dy || payload?.dx || 1);
      if (action === InputAction.CONFIRM && this.root.contains(document.activeElement))
        document.activeElement.click();
    });
    // Only a tall detail beside the list has room for the upgrade's art: re-render on a turn.
    this.unwatchPortrait = watchPortraitListLayout(() => this.render());
    this.render(false);
    this.root.querySelector('button')?.focus();
  }
  moveFocus(delta) {
    const bs = [...this.root.querySelectorAll('button:not(:disabled)')];
    const i = bs.indexOf(document.activeElement);
    bs[(i + delta + bs.length) % bs.length]?.focus();
  }
  back() {
    if (this.refundPending) {
      this.refundPending = false;
      this.render();
    } else this.close();
  }
  close() {
    if (!this.visible) return;
    this.offsets.set(this.category, this.list.scrollTop);
    this.visible = false;
    this.refundPending = false;
    this.unwatchPortrait?.();
    this.copyEdges?.destroy();
    this.copyEdges = null;
    popInputScope(this);
    this.endEntering?.();
    this.root.remove();
    this.scene.input.enabled = this.previousInput;
    this.scene.drawUI();
    if (this.options.embedded) this.options.onClose?.();
    else {
      this.launcher.hidden = false;
      this.launcher.focus();
    }
  }
  selectCategory(category) {
    this.justBought = null;
    this.offsets.set(this.category, this.list.scrollTop);
    this.selections.set(this.category, this.selected);
    this.category = category;
    this.selected = this.selections.get(category) || null;
    this.refundPending = false;
    this.helpOpen = false;
    this.say('');
    this.render(false);
  }
  /** The status line: `quiet` words are for a screen reader (the screen already shows them). */
  say(text, { quiet = false } = {}) {
    this.status.textContent = text;
    this.status.classList.toggle('re-visually-hidden', quiet);
  }
  render(preserve = true) {
    if (!this.visible) return;
    const focus = document.activeElement?.dataset?.focus;
    const scroll = preserve ? this.list.scrollTop : this.offsets.get(this.category) || 0;
    const m = this.meta;
    const all = m.upgradesData.filter((u) => u.category === this.category);
    const items = all.filter((u) => !isSealed(u, m));
    // A save that has bought nothing yet opens each list on its good first buy.
    const picks = firstUpgradePicks(m);
    if (!items.some((u) => u.id === this.selected))
      this.selected = (items.find((u) => picks.includes(u.id)) || items[0])?.id;
    this.renderHeader();
    this.list.replaceChildren();
    const grouped = new Set(items.map(groupOf)).size > 1;
    let group = '';
    for (const item of items) {
      if (grouped && groupOf(item) !== group) {
        group = groupOf(item);
        this.list.append(node('h2', 'mu-group', group));
      }
      this.list.append(this.upgradeRow(item));
    }
    for (const line of sealedLines(all, m)) this.list.append(node('p', 'mu-later', line));
    this.list.scrollTop = scroll;
    const u = items.find((item) => item.id === this.selected);
    if (u) this.renderDetail(u, { firstBuy: picks.includes(u.id) });
    else this.detail.replaceChildren();
    // Buying the last tier disables Buy: focus falls to the upgrade's row, not out of the menu.
    if (focus)
      (
        this.root.querySelector(`[data-focus="${focus}"]:not(:disabled)`) ||
        this.root.querySelector(`[data-focus="row-${this.selected}"]`)
      )?.focus({ preventScroll: true });
  }
  /** The way out and the title; then a row per currency: its purse and the lists it pays for. */
  renderHeader() {
    const close = dressLeaveButton(this.button('Home base', () => this.close()));
    close.dataset.focus = 'close';
    this.header.replaceChildren(close, node('h1', '', 'Upgrades'));
    this.tabs.replaceChildren();
    for (const group of CURRENCY_TAB_GROUPS) {
      const box = node('div', 'mu-tab-group re-word-tabs');
      box.dataset.currency = group.currency;
      box.setAttribute('role', 'group');
      box.setAttribute('aria-label', `Spend ${currencyName(group.currency)}`);
      box.append(purse(this.meta, group.currency));
      for (const [id, label] of group.categories) {
        const b = this.button(label, () => this.selectCategory(id));
        b.setAttribute('aria-pressed', String(id === this.category));
        b.dataset.focus = 'cat-' + id;
        box.append(b);
      }
      this.tabs.append(box);
    }
  }
  /** Name, what the next tier gives (or what it waits for), the price, the tiers as pips. */
  upgradeRow(item) {
    const m = this.meta;
    const level = m.getUpgradeLevel(item.id);
    const maxed = m.isMaxed(item.id);
    const needs = maxed ? null : upgradeNeeds(item, m);
    const row = this.button('', () => {
      if (this.selected !== item.id) {
        this.justBought = null;
        this.helpOpen = false;
      }
      this.selected = item.id;
      this.refundPending = false;
      this.say('');
      this.render();
    });
    row.className = needs ? 'mu-row is-blocked' : 'mu-row';
    row.dataset.upgrade = item.id;
    row.dataset.focus = 'row-' + item.id;
    row.setAttribute('aria-pressed', String(item.id === this.selected));
    const text = node('span', 'mu-row-text');
    text.append(
      node('strong', '', item.name),
      node('span', 'mu-row-line', needs || upgradeBrief(item, level, this.values(item, level))),
    );
    const side = node('span', 'mu-row-side');
    side.append(this.priceOf(item, { maxed }), this.pips(item, { level, maxed }));
    row.append(this.upgradeIcon(item, { level, maxed, size: 32 }), text, side);
    return row;
  }
  /** The number alone: gold when the purse covers it. A reader hears the currency too. */
  priceOf(item, { maxed }) {
    if (maxed) return node('span', 'mu-price', 'Max');
    const m = this.meta;
    const price = node('span', 'mu-price', withCommas(m.getNextCost(item.id)));
    price.classList.toggle('is-ok', m.canAfford(item.id));
    price.append(
      node('span', 're-visually-hidden', ` ${currencyName(m.getCurrencyForUpgrade(item.id))}`),
    );
    return price;
  }
  pips(item, { level, maxed }) {
    // A repeatable upgrade (RepeatableUpgrades.js) has no last tier: its listed pips all lit
    // and the tiers past them counted beside.
    const repeatable = isRepeatableUpgrade(item);
    const pips = node('span', 'mu-pips' + (maxed ? ' maxed' : ''));
    pips.setAttribute('role', 'img');
    pips.setAttribute(
      'aria-label',
      repeatable ? `Tier ${level}` : `Tier ${level} of ${item.maxLevel}`,
    );
    for (let i = 0; i < item.maxLevel; i++) {
      const pip = node('i', i < level ? 'filled' : '');
      // The purchase moment: the pip just bought ignites.
      if (this.justBought?.id === item.id && i === level - 1) pip.classList.add('ignite');
      pips.append(pip);
    }
    if (repeatable && level > item.maxLevel)
      pips.append(node('b', 'mu-pips-more', `+${level - item.maxLevel}`));
    return pips;
  }
  values(u, level) {
    return this.scene._getValueTexts(u, level);
  }
  renderDetail(u, { firstBuy }) {
    const m = this.meta;
    const level = m.getUpgradeLevel(u.id);
    const maxed = m.isMaxed(u.id);
    const copy = node('div', 'mu-copy');
    const head = node('div', 'mu-head');
    if (!compactDetailLayout()) head.append(this.upgradeIcon(u, { level, maxed, size: 64 }));
    head.append(node('h2', '', u.name));
    const help = upgradeStat(u)
      ? this.scene._getUpgradeTooltipLines(u).filter((t) => t !== u.name && t !== u.description)
      : [];
    if (help.length) head.append(this.helpButton(u));
    if (this.justBought?.id === u.id) {
      const stamp = node('span', 'mu-stamp', `Tier ${roman(this.justBought.level)}`);
      stamp.setAttribute('aria-hidden', 'true');
      head.append(stamp);
    }
    copy.append(head);
    const { about, now, next } = upgradeDetail(u, level, this.values(u, level));
    const change = node('p', 'mu-change');
    change.append(node('span', '', about));
    if (now || next) {
      const step = node('span', 'mu-step');
      if (now) step.append(node(next ? 'span' : 'b', '', now));
      if (now && next) {
        const arrow = node('i', 'mu-to');
        arrow.setAttribute('aria-hidden', 'true');
        step.append(arrow, node('span', 're-visually-hidden', ' to '));
      }
      if (next) step.append(node('b', '', next));
      change.append(step);
    }
    copy.append(change);
    if (help.length && this.helpOpen) {
      const words = node('p', 'mu-help', help.join('\n'));
      words.id = 'mu-help';
      copy.append(words);
    }
    if (firstBuy && m.canAfford(u.id)) copy.append(node('p', 'mu-help', 'A good first buy.'));
    if (level > 0 && u.effects[0].unlockSkill)
      copy.append(node('p', 'mu-help', 'Give it to a lord at Home Base, under Skills.'));
    this.detail.replaceChildren(copy, this.detailActions(u, { level, maxed }));
    // The copy scrolls above the pinned action: fade the edge that has more to read.
    this.copyEdges?.destroy();
    this.copyEdges = trackScrollEdges(copy);
  }
  /** What the stat does and what a growth is, one tap away. */
  helpButton(u) {
    const info = this.button('', () => {
      this.helpOpen = !this.helpOpen;
      this.render();
    });
    info.className = 're-info-btn';
    info.dataset.focus = 'help';
    info.setAttribute('aria-label', `About ${upgradeStat(u).growth ? 'growths' : u.name}`);
    info.setAttribute('aria-expanded', String(Boolean(this.helpOpen)));
    if (this.helpOpen) info.setAttribute('aria-controls', 'mu-help');
    const glyph = node('span', 're-info-glyph', 'i');
    glyph.setAttribute('aria-hidden', 'true');
    info.append(glyph);
    return info;
  }
  detailActions(u, { level, maxed }) {
    const m = this.meta;
    const currencyId = m.getCurrencyForUpgrade(u.id);
    const currency = currencyName(currencyId);
    const actions = node('div', 'mu-actions');
    const check = level > 0 ? m.canRefund(u.id) : null;
    if (this.refundPending && check?.success) {
      const net = check.refundAmount - check.refundFee;
      actions.append(
        node(
          'p',
          'mu-refund-info',
          `You get ${withCommas(net)} ${currency} back: ${withCommas(check.refundAmount)} less a ${withCommas(check.refundFee)} fee.`,
        ),
      );
      const keep = this.button('Keep upgrade', () => {
        this.refundPending = false;
        this.render();
      });
      const yes = this.button('Confirm refund', () => this.refund(u));
      yes.dataset.focus = 'confirm-refund';
      actions.append(keep, yes);
      return actions;
    }
    const cost = m.getNextCost(u.id);
    const needs = maxed ? null : upgradeNeeds(u, m);
    const short = cost - heldOf(m, currencyId);
    const buy = this.button(
      maxed
        ? 'Fully upgraded'
        : needs ||
            (short > 0
              ? `${withCommas(short)} more ${currency} needed`
              : `Buy for ${withCommas(cost)} ${currency}`),
      () => this.purchase(u),
    );
    buy.dataset.focus = 'buy';
    buy.className = 'mu-buy';
    buy.disabled = maxed || Boolean(needs) || short > 0 || !m.getPrerequisiteInfo(u.id).met;
    actions.append(buy);
    if (check) {
      // Always pressable: when a tier can't come back, the press says why.
      const refund = this.button('Refund one tier', () => {
        if (!check.success) {
          this.say(
            check.detail ||
              (check.reason === 'insufficient_fee'
                ? 'Your balance cannot cover the refund fee.'
                : 'This tier cannot be refunded.'),
          );
          return;
        }
        this.refundPending = true;
        this.say('');
        this.render();
        this.detail.querySelector('[data-focus="confirm-refund"]')?.focus();
      });
      refund.className = 'mu-plain';
      refund.dataset.focus = 'refund';
      actions.append(refund);
    }
    return actions;
  }
  /** The upgrade's icon; the rim shows progress (plain, bronze once bought, gilt at max). */
  upgradeIcon(u, { level, maxed, size }) {
    const icon = itemIcon(u, { size, kind: 'upgrade' });
    icon.dataset.rim = maxed ? 'Legend' : level > 0 ? 'fine' : 'plain';
    if (this.justBought?.id === u.id) icon.classList.add('is-flare');
    return icon;
  }
  purchase(u) {
    const bought = this.meta.buyUpgrade(u.id);
    if (!bought.ok) {
      this.render();
      this.say(
        bought.reason === 'save_failed'
          ? 'Could not save. Nothing was spent; try again.'
          : 'Purchase unavailable.',
      );
      return;
    }
    // Stamp the new tier across the detail; the row's socket flares and its gem ignites.
    this.justBought = { id: u.id, level: this.meta.getUpgradeLevel(u.id) };
    this.root.classList.toggle('ia-still', prefersStill(this.scene));
    this.refundPending = false;
    this.scene.registry.get('audio')?.playSFX('sfx_confirm');
    this.render();
    this.say(`${u.name}: tier ${this.meta.getUpgradeLevel(u.id)} purchased.`, { quiet: true });
  }
  refund(u) {
    this.justBought = null;
    const r = this.meta.refundUpgrade(u.id);
    this.refundPending = false;
    this.render();
    this.say(
      r.success
        ? `${u.name}: one tier refunded.`
        : r.reason === 'save_failed'
          ? 'Could not save. Your upgrades are unchanged; try again.'
          : 'Refund unavailable. Your upgrades are unchanged.',
      { quiet: r.success },
    );
  }
  destroy() {
    this.copyEdges?.destroy();
    this.copyEdges = null;
    if (this.visible) {
      this.unwatchPortrait?.();
      popInputScope(this);
      this.root.remove();
      this.scene.input.enabled = this.previousInput;
    }
    this.visible = false;
    this.launcher.remove();
  }
}
