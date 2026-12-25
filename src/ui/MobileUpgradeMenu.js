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
import { markMenuEntering } from './menuMotion.js';
import { showCount } from './countUp.js';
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
export const currencyName = (currency) => (currency === 'valor' ? 'Valor' : 'Supply');
/** "Valor 50" and "Supply 35", as Home Base and this menu show them; `active` is lit. */
export function currencyBalances(meta, active = null) {
  return ['valor', 'supply'].map((cur) => {
    const amount = cur === 'valor' ? meta.totalValor : meta.totalSupply;
    const balance = node('span', 'mu-currency' + (cur === active ? ' active' : ''));
    // A purchase counts the balance down from what either header showed before.
    showCount(balance, amount, {
      key: `${cur}:${meta.storageKey || ''}`,
      format: (n) => `${currencyName(cur)} ${n}`,
    });
    balance.dataset.currency = cur;
    return balance;
  });
}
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
      if (e.key === 'Tab') {
        e.preventDefault();
        this.moveFocus(e.shiftKey ? -1 : 1);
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
    // Upright phones draw the detail's icon smaller (mobileUpgrade.css): re-render on a turn.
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
    this.render(false);
  }
  render(preserve = true) {
    if (!this.visible) return;
    const focus = document.activeElement?.dataset?.focus;
    const scroll = preserve ? this.list.scrollTop : this.offsets.get(this.category) || 0;
    const m = this.meta,
      items = m.upgradesData.filter((u) => u.category === this.category);
    if (!items.some((u) => u.id === this.selected)) this.selected = items[0]?.id;
    const u = items.find((u) => u.id === this.selected);
    // The tab's currency lights its balance, before any upgrade is picked.
    const currencyId = u
      ? m.getCurrencyForUpgrade(u.id)
      : CATEGORY_CURRENCY[this.category] || 'supply';
    const currency = currencyName(currencyId);
    // A save that has bought nothing yet is pointed at a few good first buys.
    const picks = firstUpgradePicks(m);
    this.header.replaceChildren(node('h1', '', 'Army upgrades'));
    this.header.append(...currencyBalances(m, currencyId));
    const close = this.button('Home base', () => this.close());
    close.dataset.focus = 'close';
    this.header.append(close);
    this.tabs.replaceChildren();
    for (const group of CURRENCY_TAB_GROUPS) {
      const box = node('div', 'mu-tab-group');
      box.dataset.currency = group.currency;
      box.setAttribute('role', 'group');
      box.setAttribute('aria-label', `Spend ${currencyName(group.currency)}`);
      box.append(node('span', 'mu-tab-currency', currencyName(group.currency)));
      for (const [id, label] of group.categories) {
        const b = this.button(label, () => this.selectCategory(id));
        b.setAttribute('aria-pressed', String(id === this.category));
        if (picks.some((pick) => m.upgradesData.find((item) => item.id === pick)?.category === id))
          b.classList.add('has-first-pick');
        b.dataset.focus = 'cat-' + id;
        box.append(b);
      }
      this.tabs.append(box);
    }
    this.list.replaceChildren();
    let group = '';
    for (const item of items) {
      const nextGroup = item.id.endsWith('_growth')
        ? 'Growths'
        : item.id.endsWith('_flat')
          ? 'Base stats'
          : 'Other';
      if (nextGroup !== group) {
        this.list.append(node('h2', 'mu-group', nextGroup));
        group = nextGroup;
      }
      const level = m.getUpgradeLevel(item.id),
        hidden = level === 0 && m.isMilestoneLocked(item),
        maxed = m.isMaxed(item.id);
      // An upgrade still waiting on another says so in the list, not only once opened.
      const needs = hidden || maxed ? [] : m.getPrerequisiteInfo(item.id).missing;
      const b = this.button('', () => {
        if (this.selected !== item.id) this.justBought = null;
        this.selected = item.id;
        this.refundPending = false;
        this.status.textContent = '';
        this.render();
      });
      b.className = needs.length ? 'mu-row is-blocked' : 'mu-row';
      b.dataset.upgrade = item.id;
      b.dataset.focus = 'row-' + item.id;
      b.setAttribute('aria-pressed', String(item.id === this.selected));
      b.append(this.upgradeIcon(item, { level, hidden, maxed, size: 32 }));
      b.append(node('strong', '', hidden ? '???' : item.name));
      b.append(
        node(
          'span',
          'mu-row-state',
          hidden
            ? 'Locked'
            : maxed
              ? 'MAX'
              : `${m.getNextCost(item.id)} ${currencyName(m.getCurrencyForUpgrade(item.id))}`,
        ),
      );
      // A repeatable upgrade (RepeatableUpgrades.js) has no last tier: "Tier 6", its listed
      // gems all lit and the tiers past them counted beside.
      const repeatable = isRepeatableUpgrade(item);
      const pips = node('span', 'mu-pips' + (maxed ? ' maxed' : ''));
      pips.setAttribute(
        'aria-label',
        repeatable ? `Tier ${level}` : `Tier ${level} of ${item.maxLevel}`,
      );
      for (let i = 0; i < item.maxLevel; i++) {
        const pip = node('i', i < level ? 'filled' : '');
        // The purchase moment: the gem just bought ignites.
        if (this.justBought?.id === item.id && i === level - 1) pip.classList.add('ignite');
        pip.setAttribute('aria-hidden', 'true');
        pips.append(pip);
      }
      if (repeatable && level > item.maxLevel) {
        const more = node('b', 'mu-pips-more', `+${level - item.maxLevel}`);
        more.setAttribute('aria-hidden', 'true');
        pips.append(more);
      }
      const note = node(
        'small',
        needs.length ? 'mu-row-needs' : picks.includes(item.id) ? 'mu-row-first' : '',
        hidden
          ? 'Tap for requirements'
          : needs.length
            ? `Needs ${needs.join(', ')}`
            : picks.includes(item.id)
              ? 'Good first buy'
              : repeatable
                ? `Tier ${level}`
                : `Tier ${level} / ${item.maxLevel}`,
      );
      if (needs.length) note.title = note.textContent;
      b.append(pips, note);
      this.list.append(b);
    }
    this.list.scrollTop = scroll;
    this.detail.replaceChildren();
    if (!u) {
      this.detail.append(node('p', '', 'No upgrades in this category.'));
      return;
    }
    const level = m.getUpgradeLevel(u.id),
      hidden = level === 0 && m.isMilestoneLocked(u),
      maxed = m.isMaxed(u.id),
      requirements = m.getPrerequisiteInfo(u.id);
    const copy = node('div', 'mu-copy');
    const head = node('div', 'mu-head');
    head.append(
      this.upgradeIcon(u, { level, hidden, maxed, size: compactDetailLayout() ? 32 : 64 }),
      node('h2', '', hidden ? 'Unknown upgrade' : u.name),
    );
    if (this.justBought?.id === u.id && !hidden) {
      const stamp = node('span', 'mu-stamp', `Tier ${roman(this.justBought.level)}`);
      stamp.setAttribute('aria-hidden', 'true');
      head.append(stamp);
    }
    copy.append(head);
    if (!hidden) {
      copy.append(node('p', '', u.description || this.scene._getActionDesc(u)));
      const values = this.scene._getValueTexts(u, level);
      // Two lines ("Current: …\nNext: …"); upright phones set them on one line.
      const effects = node('p', 'mu-effects');
      effects.append(
        node('span', '', `Current: ${values.current || 'None'}`),
        '\n',
        node('span', '', `Next: ${maxed ? 'Fully upgraded' : values.next || 'See description'}`),
      );
      copy.append(effects);
      const tips = this.scene
        ._getUpgradeTooltipLines(u)
        .filter((t) => t !== u.name && t !== u.description);
      if (tips.length) copy.append(node('p', 'mu-help', tips.join('\n')));
    }
    if (!requirements.met)
      copy.append(node('p', 'mu-requirements', `Requires:\n${requirements.missing.join('\n')}`));
    const actions = node('div', 'mu-actions');
    const buy = this.button(
      maxed ? 'Fully upgraded' : `Buy · ${m.getNextCost(u.id)} ${currency}`,
      () => this.purchase(u),
    );
    buy.dataset.focus = 'buy';
    buy.className = 'mu-buy';
    buy.disabled = maxed || !m.canAfford(u.id) || !requirements.met;
    actions.append(buy);
    if (!maxed && requirements.met && !m.canAfford(u.id))
      copy.append(node('p', 'mu-requirements', `Not enough ${currency}.`));
    if (level > 0) {
      const check = m.canRefund(u.id);
      if (this.refundPending && check.success) {
        actions.append(
          node(
            'p',
            'mu-refund-info',
            `Return ${check.refundAmount} ${currency}, less ${check.refundFee} fee. Net: +${check.refundAmount - check.refundFee} ${currency}.`,
          ),
        );
        const yes = this.button('Confirm refund', () => this.refund(u));
        yes.dataset.focus = 'confirm-refund';
        actions.append(
          yes,
          this.button('Keep upgrade', () => {
            this.refundPending = false;
            this.render();
          }),
        );
      } else {
        const refund = this.button('Refund one tier', () => {
          this.refundPending = true;
          this.render();
          this.detail.querySelector('[data-focus="confirm-refund"]')?.focus();
        });
        refund.disabled = !check.success;
        refund.dataset.focus = 'refund';
        actions.append(refund);
        if (!check.success)
          copy.append(
            node(
              'p',
              'mu-help',
              check.detail ||
                (check.reason === 'insufficient_fee'
                  ? 'Your balance cannot cover the refund fee.'
                  : 'This tier cannot be refunded.'),
            ),
          );
      }
    }
    this.detail.append(copy, actions);
    // The copy scrolls above the pinned action: fade the edge that has more to read.
    this.copyEdges?.destroy();
    this.copyEdges = trackScrollEdges(copy);
    if (focus) this.root.querySelector(`[data-focus="${focus}"]`)?.focus({ preventScroll: true });
  }
  /**
   * The upgrade's icon; the rim shows progress (plain, bronze once bought, gilt at max).
   * A locked upgrade shows only its silhouette.
   */
  upgradeIcon(u, { level, hidden, maxed, size }) {
    const icon = itemIcon(u, { size, kind: 'upgrade' });
    icon.dataset.rim = maxed ? 'Legend' : level > 0 ? 'fine' : 'plain';
    if (hidden) icon.classList.add('is-locked');
    if (this.justBought?.id === u.id) icon.classList.add('is-flare');
    return icon;
  }
  purchase(u) {
    const bought = this.meta.buyUpgrade(u.id);
    if (!bought.ok) {
      this.render();
      this.status.textContent =
        bought.reason === 'save_failed'
          ? 'Could not save. Nothing was spent; try again.'
          : 'Purchase unavailable.';
      return;
    }
    // Stamp the new tier across the detail; the row's socket flares and its gem ignites.
    this.justBought = { id: u.id, level: this.meta.getUpgradeLevel(u.id) };
    this.root.classList.toggle('ia-still', prefersStill(this.scene));
    this.refundPending = false;
    this.scene.registry.get('audio')?.playSFX('sfx_confirm');
    this.render();
    this.status.textContent = `${u.name}: tier ${this.meta.getUpgradeLevel(u.id)} purchased.`;
  }
  refund(u) {
    this.justBought = null;
    const r = this.meta.refundUpgrade(u.id);
    this.refundPending = false;
    this.render();
    this.status.textContent = r.success
      ? `${u.name}: one tier refunded.`
      : r.reason === 'save_failed'
        ? 'Could not save. Your upgrades are unchanged; try again.'
        : 'Refund unavailable. Your upgrades are unchanged.';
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
