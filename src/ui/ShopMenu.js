import { headWithPlace, servicePlaceName } from './placeHeading.js';
import { forgeImpactSuffix, repairImpactSuffix } from './itemDecisionText.js';
import {
  comparisonFragment,
  equipmentComparisonSegments,
  accessoryChangeText,
  stackedLines,
} from './equipmentComparison.js';
import { appendItemDetail } from './itemDetailView.js';
import { ContextHelp } from './ContextHelp.js';
import { equippedBadgeElement } from './equippedBadge.js';
import { itemRowLine } from './itemRowLine.js';
import { dressLeaveButton } from './leaveButton.js';
import { saveServiceRun } from './serviceSave.js';
import { MenuSurface, element as el, button } from './MenuSurface.js';
import { ChoicePicker } from './ChoicePicker.js';
import { unitPortrait } from './unitPortrait.js';
import { MobileRosterSheet } from './MobileRosterSheet.js';
import { tradeWarningText } from './tradeMenuModel.js';
import { TRADE_WARNINGS } from '../engine/ItemTrade.js';
import {
  shopOwnedItems,
  shopBuyBlock,
  purchaseShopItem,
  shopSellBlock,
  shopSellRisk,
  sellRiskLabel,
  SELL_RISKS,
  shopSellWarnings,
  sellShopItem,
  shopForgeBlock,
  shopForgeTerms,
  shopForgePrice,
  shopForgeSaving,
  shopRepairPrice,
  shopRepairSaving,
  forgeShopWeapon,
  shopRepairBlock,
  repairShopWeapon,
} from '../engine/ShopCommands.js';
import { isWorn, wearCount, wearDisplay } from '../engine/WeaponWear.js';
import {
  canForge,
  forgeFullText,
  forgeWakeNote,
  forgeStatBlock,
  forgeStatProgressText,
} from '../engine/ForgeSystem.js';
import { dormantForgeCount, hasDormantForges } from '../engine/KeptForges.js';
import {
  nextDormantForge,
  shopWakeBlock,
  shopWakeLimit,
  wakePrice,
  wakeShopWeapon,
} from '../engine/ShopForgeWake.js';
import { getSellPrice } from '../engine/LootSystem.js';
import { itemDisplayName } from '../utils/itemNames.js';
import { canEquip } from '../engine/UnitManager.js';
import { classChangeItemTag } from '../engine/TwistedBoons.js';
import { itemUsageShort, itemUsageText } from '../engine/ItemUsage.js';
import {
  SHOP_REROLL_COST,
  SHOP_REROLL_ESCALATION,
  AMBUSH_SHOP_DISCOUNT,
  INVENTORY_MAX,
  CONSUMABLE_MAX,
  RUINS_SHOP_MARKUP,
} from '../utils/constants.js';
import { InputAction } from '../utils/InputActions.js';
import { itemIcon } from './itemIcons.js';
import {
  applyServiceVignette,
  serviceVignetteFor,
  prefersStill,
  vignetteMotes,
} from './itemMoments.js';
import { showRunGold } from './countUp.js';
import { goldText, saysSaveFailed } from './serviceCards.js';
import { withCommas } from '../utils/numberText.js';

/**
 * A forge or repair's price as the shop shows it, saying a blessing's credit when it applies
 * (Smith's Mark or Covenant; `short`: the forge picker's line, which leaves that out).
 */
function creditedCost(price, saved, { short = false } = {}) {
  if (!(saved > 0)) return `${withCommas(price)} gold`;
  if (price <= 0) return short ? 'Free' : 'Free (blessing)';
  return short
    ? `${withCommas(price)} gold (${withCommas(saved)} off)`
    : `${withCommas(price)} gold (blessing: ${withCommas(saved)} off)`;
}

export class ShopMenu {
  constructor(controller) {
    this.controller = controller;
    this.scene = controller.scene;
    this.status = '';
    // Which comparisons are open, from one item to the next.
    this.folds = new Set();
    this.open();
  }
  get run() {
    return this.scene.runManager;
  }
  /** Catalogs the equip comparison names arts and imbues from. */
  open() {
    if (this.surface || this.destroyed) return;
    const s = this.scene;
    const title = s._currentShopIsCaravan
      ? 'Merchant Caravan'
      : s._currentShopIsRuins
        ? 'Ruins market'
        : 'Shop';
    this.surface = new MenuSurface(s, title, () => this.leave());
    // A shop stands at a named place; the caravan and the Ruins' wares are nobody's shop.
    const place = title === 'Shop' ? s._shopNode : null;
    headWithPlace(this.surface, place, title);
    this.title = servicePlaceName(place) || title;
    this.surface.root.classList.add('shop-menu');
    dressLeaveButton(
      this.surface.header.querySelector('button'),
      s._currentShopIsRuins ? 'Return to ruins' : 'Leave',
    );
    this.gold = el('span', '', 'shop-gold');
    this.surface.header.insertBefore(this.gold, this.surface.header.lastChild);
    this.surface.onKey = (event) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return false;
      if (['ArrowLeft', 'ArrowRight'].includes(event.key)) {
        this.changeTab(event.key === 'ArrowLeft' ? -1 : 1);
        return true;
      }
      return false;
    };
    this.surface.onAction = (action, payload) => {
      if (action === InputAction.NAVIGATE && payload?.dx) {
        this.changeTab(payload.dx);
        return true;
      }
      if ([InputAction.PREV_UNIT, InputAction.NEXT_UNIT].includes(action)) {
        this.changeTab(action === InputAction.PREV_UNIT ? -1 : 1);
        return true;
      }
      if (action === InputAction.ROSTER) {
        this.roster();
        return true;
      }
      return false;
    };
    this.render();
    this.surface.focusContent();
  }
  changeTab(delta) {
    if (this.child) return;
    const tabs = this.controller._getShopTabs();
    const index = tabs.findIndex((t) => t.key === this.scene.activeShopTab);
    this.scene.activeShopTab = tabs[(index + Math.sign(delta) + tabs.length) % tabs.length].key;
    this.selected = null;
    this.render();
    this.surface.body.querySelector('.shop-tabs [aria-pressed="true"]')?.focus();
  }
  rows() {
    const tab = this.scene.activeShopTab;
    if (tab === 'buy')
      return this.scene.shopBuyItems.map((entry) => ({ item: entry.item, entry, owner: 'Stock' }));
    const rows = shopOwnedItems(this.run);
    return tab === 'sell'
      ? rows.filter((row) => getSellPrice(row.item) > 0)
      : // A worn weapon is repaired here instead of forged (the forge tab lists both).
        // An NG+ kept weapon with sleeping forges is listed even at the forge cap: it can wake.
        rows.filter((row) => canForge(row.item) || isWorn(row.item) || hasDormantForges(row.item));
  }
  /** `message`: the status line; `flavor`: it is the shopkeeper's, not a result. */
  render(message, { flavor = false } = {}) {
    if (!this.surface || this.surface.destroyed) return;
    if (message != null) {
      this.status = message;
      this.flavor = flavor;
    }
    const body = this.surface.body;
    const scroll =
      this.renderedTab === this.scene.activeShopTab
        ? body.querySelector('.shop-stock')?.scrollTop || 0
        : 0;
    this.renderedTab = this.scene.activeShopTab;
    const focus = document.activeElement?.dataset.shopFocus;
    body.replaceChildren();
    // The place: a painted vignette (header band on desktop, behind the detail on phones);
    // the forge tab swaps to the forge and its sparks.
    const tabList = this.controller._getShopTabs();
    const band = applyServiceVignette(
      this.surface.root,
      serviceVignetteFor({
        caravan: this.scene._currentShopIsCaravan,
        ruins: this.scene._currentShopIsRuins,
        tab: this.scene.activeShopTab,
      }),
      {
        title: this.title,
        kicker: tabList.map((t) => t.label).join(' · '),
        still: prefersStill(this.scene),
      },
    );
    body.append(band);
    showRunGold(this.gold, this.run, goldText);
    const tabs = el('nav', null, 'shop-tabs');
    tabs.setAttribute('aria-label', 'Shop sections');
    for (const tab of this.controller._getShopTabs()) {
      const b = button(tab.label, () => {
        this.scene.activeShopTab = tab.key;
        this.selected = null;
        this.render();
        this.surface.body.querySelector('.shop-tabs [aria-pressed="true"]')?.focus();
      });
      b.dataset.shopFocus = tab.key;
      b.setAttribute('aria-pressed', String(this.scene.activeShopTab === tab.key));
      tabs.append(b);
    }
    const rows = this.rows();
    const chosen = rows.find((row) => row.item === this.selected) || rows[0];
    this.selected = chosen?.item;
    const split = el('div', null, 'shop-split');
    const stock = el('div', null, 'shop-stock re-scroll');
    // The prologue's Market and a caravan have no Restock: their lines never offer it.
    const canRestock = this.controller.canReroll?.() !== false && !this.scene._currentShopIsCaravan;
    // After a purchase only the empty slots draw again (ShopController.rerollShop): "Refill".
    const bought = this.scene.shopBuyItems.length < Number(this.scene._shopOriginalSlotCount || 0);
    const verb = bought ? 'Refill' : 'Restock';
    stock.setAttribute('aria-label', 'Shop items');
    if (!rows.length)
      stock.append(
        el(
          'p',
          this.scene.activeShopTab === 'buy'
            ? canRestock
              ? `Sold out. You can ${verb.toLowerCase()} or leave.`
              : 'Sold out.'
            : 'No eligible items.',
        ),
      );
    // Out of reach reads as out of reach: the row's price turns warn, and a stock
    // the purse can't touch says so (a forge's cost can empty the purse; playtest
    // Sep 2026 read that as "forging turned off buying").
    const short = (row) =>
      this.scene.activeShopTab === 'buy' && Number(row.entry?.price) > this.run.gold;
    if (rows.length && rows.every(short))
      stock.append(
        el(
          'p',
          `Nothing here is within ${goldText(this.run.gold)}. ${canRestock ? `Sell, ${verb.toLowerCase()} or leave.` : 'Sell or leave.'}`,
          'shop-reason shop-reason--gold',
        ),
      );
    rows.forEach((row, i) => {
      const b = button(
        null,
        () => {
          this.selected = row.item;
          this.render();
          this.surface.body.querySelector('.shop-stock [aria-pressed="true"]')?.focus();
        },
        're-btn shop-row',
      );
      b.dataset.shopFocus = `item-${i}`;
      if (short(row)) b.classList.add('is-short');
      b.setAttribute('aria-pressed', String(row.item === this.selected));
      const selling = this.scene.activeShopTab === 'sell';
      const name = el('strong', this.shown(row.item));
      if (row.kind === 'inventory' && row.unit?.weapon === row.item)
        name.append(equippedBadgeElement((tag) => el(tag)));
      const text = el('span', null, 'shop-row-text');
      text.append(name, el('span', this.rowLine(row), 'shop-row-line'));
      // Selling someone's only weapon (or staff, or bow) reads on the row itself,
      // before it is chosen; spares, supplies and the convoy carry no tag.
      const risks = selling ? this.riskTags(row) : null;
      if (risks) text.append(risks);
      b.append(itemIcon(row.item, { size: 32 }), text);
      // What it costs, or brings: gold while the purse reaches it, grey when it doesn't
      // (the row is .is-short).
      const price = this.rowPrice(row);
      if (price) b.append(el('span', price, 'shop-price'));
      stock.append(b);
    });
    const detail = el('article', null, 'shop-detail ia-pane');
    const paneMotes = vignetteMotes(this.surface.root.dataset.vignette);
    if (paneMotes) detail.append(paneMotes);
    if (this.scene.activeShopTab === 'buy') {
      if (this.scene._currentShopIsRuins)
        detail.append(
          el('p', `Ruins prices include a ${Math.round((RUINS_SHOP_MARKUP - 1) * 100)}% markup.`),
        );
      if (this.scene._currentShopHasAmbushDiscount)
        detail.append(
          el(
            'p',
            `You drove the raiders off: ${Math.round((1 - AMBUSH_SHOP_DISCOUNT) * 100)}% discount included.`,
          ),
        );
    }
    if (chosen) this.details(detail, chosen);
    split.append(stock, detail);
    const footer = el('footer', null, 'shop-footer');
    const status = el('p', this.status, `shop-status${this.flavor ? ' is-flavor' : ''}`);
    status.classList.toggle('is-bad', saysSaveFailed(this.status));
    status.setAttribute('role', 'status');
    status.setAttribute('aria-live', 'polite');
    const actions = el('div', null, 'shop-tools');
    if (this.scene.activeShopTab === 'buy' && canRestock) {
      const cost = SHOP_REROLL_COST + this.scene.shopRerollCount * SHOP_REROLL_ESCALATION;
      const reroll = button(`${verb} for ${withCommas(cost)}`, () =>
        this.confirm(
          `${verb} shop?`,
          bought
            ? `Spend ${withCommas(cost)} gold. What is left stays; the empty slots refill.`
            : `Spend ${withCommas(cost)} gold. All the wares here are replaced.`,
          () => {
            if (
              this.run.gold < cost ||
              cost !== SHOP_REROLL_COST + this.scene.shopRerollCount * SHOP_REROLL_ESCALATION
            )
              return { ok: false, reason: 'Shop changed. Review the cost again.' };
            const held = this.scene.shopBuyItems.map((entry) => entry.item);
            if (!this.controller.rerollShop()) return { ok: false, reason: 'Not enough gold.' };
            // The new goods join the end of the list: open the first of them, in view.
            this.selected = this.scene.shopBuyItems.find(({ item }) => !held.includes(item))?.item;
            const done = this.complete({
              ok: true,
              message: bought ? 'Shop refilled.' : 'Shop restocked.',
            });
            this.surface?.body
              .querySelector('.shop-stock [aria-pressed="true"]')
              ?.scrollIntoView?.({ block: 'start' });
            return done;
          },
        ),
      );
      reroll.disabled = this.run.gold < cost;
      actions.append(reroll);
    }
    actions.append(
      button('View map', () => this.scene._enterShopMapView()),
      button('Roster', () => this.roster()),
    );
    footer.append(status, actions);
    body.append(tabs, split, footer);
    stock.scrollTop = scroll;
    if (focus)
      [...body.querySelectorAll('[data-shop-focus]')]
        .find((b) => b.dataset.shopFocus === focus)
        ?.focus();
  }
  /** What a row says of its item: what it does, or whose it is and how it has been used. */
  rowLine({ item, entry, owner }) {
    const tab = this.scene.activeShopTab;
    if (tab === 'buy')
      // A Sovereign Seal under Kingmaker's Oath is sold, marked (TwistedBoons.classChangeItemTag).
      return [
        itemRowLine({ type: entry.type, item }, this.scene.gameData),
        classChangeItemTag(this.run, item),
      ]
        .filter(Boolean)
        .join(' · ');
    if (tab === 'sell') return [owner, itemUsageShort(item)].filter(Boolean).join(' · ');
    if (isWorn(item)) return `${owner} · Worn ${wearCount(item)}/${wearDisplay(item).max}`;
    return item._forgeLevel ? `${owner} · Forge ${item._forgeLevel}` : owner;
  }
  rowPrice({ item, entry }) {
    const tab = this.scene.activeShopTab;
    if (tab === 'buy') return withCommas(entry.price);
    return tab === 'sell' ? `+${withCommas(getSellPrice(item))}` : '';
  }
  /** An item's display name: an accessory with a bound skill shows it. */
  shown(item) {
    return itemDisplayName(item, this.scene.gameData?.skills);
  }
  details(container, row) {
    const { item } = row;
    const copy = el('div', null, 'shop-copy re-scroll');
    appendItemDetail(copy, item, {
      scene: this.scene,
      gameData: this.scene.gameData,
      roster: this.run.roster,
      run: this.run,
      folds: { folds: this.folds, page: () => copy },
      compare: this.scene.activeShopTab !== 'forge',
      detailText: this.controller._getShopItemDetailText(row.entry || { item }),
      name: this.shown(item),
      // How much this very item has been used, beside its numbers (a sale decides on it).
      usage: this.scene.activeShopTab === 'buy' ? '' : itemUsageText(item),
      openHelp: (title, blocks) => this.openHelp(title, blocks),
    });
    const action = el('div', null, 'shop-commit');
    const tab = this.scene.activeShopTab;
    let reason = '';
    let goldShort = false;
    if (tab === 'buy') {
      reason = shopBuyBlock(this.run, this.scene.shopBuyItems, row.entry);
      const b = button(
        `Buy for ${withCommas(row.entry.price)} gold`,
        () => this.buy(row.entry),
        're-btn re-btn--primary',
      );
      b.disabled = !!reason;
      goldShort = reason === 'Not enough gold.';
      if (goldShort) {
        reason = `${withCommas(row.entry.price - this.run.gold)} gold short.`;
        b.classList.add('shop-buy--short');
      }
      action.append(b);
    } else if (tab === 'sell') {
      reason = shopSellBlock(this.run, row);
      // Selling the last weapon is allowed; say what it costs before and at the confirm.
      // The last weapon of a type is a note (muted), not a warning; the confirm's
      // plain text says both.
      const warnings = shopSellWarnings(this.run, row).filter((w) => tradeWarningText(w));
      const sentence = (w) => `${tradeWarningText(w)}.`;
      const soft = (w) => w.code === TRADE_WARNINGS.leavesNoType;
      const warning = warnings.map(sentence).join(' ');
      const b = button(
        `Sell for ${withCommas(getSellPrice(item))} gold`,
        () =>
          this.confirm(
            `Sell ${this.shown(item)}?`,
            `${row.owner} loses this item.${warning ? ` ${warning}` : ''} Receive ${withCommas(getSellPrice(item))} gold.`,
            () => this.complete(sellShopItem(this.run, row)),
          ),
        're-btn re-btn--primary',
      );
      b.disabled = !!reason;
      if (warning && !reason) {
        b.setAttribute('aria-description', warning);
        const hard = warnings
          .filter((w) => !soft(w))
          .map(sentence)
          .join(' ');
        const note = warnings.filter(soft).map(sentence).join(' ');
        if (hard) action.append(el('p', hard, 'shop-warning'));
        if (note) action.append(el('p', note, 'shop-warning is-soft'));
      }
      action.append(b);
    } else {
      const options = this.forgeOptions();
      // Smith's Mark: the shop's first forge or repair costs up to `credit` less while unspent.
      const remaining = Math.max(0, options.forgeLimit - options.forgesUsed);
      const creditNote =
        options.free && remaining > 0
          ? ` The ${options.forgesUsed > 0 ? 'next' : 'first'} costs up to ${withCommas(options.credit)} gold less.`
          : '';
      copy.append(
        el('p', `${remaining} of ${options.forgeLimit} shop forges remaining.${creditNote}`),
      );
      if (isWorn(item)) {
        // A worn weapon shows Repair in place of the forge stats; it spends a forge use.
        const price = shopRepairPrice(item, options);
        const b = button(
          options.free && price === 0 ? 'Repair for free' : `Repair for ${withCommas(price)} gold`,
          () => this.repair(item),
          're-btn re-btn--primary',
        );
        reason = shopRepairBlock(this.run, item, options);
        b.disabled = !!reason;
        goldShort = reason === 'Not enough gold.';
        if (goldShort) {
          reason = `${withCommas(price - this.run.gold)} gold short.`;
          b.classList.add('shop-buy--short');
        }
        action.append(b);
      } else {
        const b = button('Choose forge', () => this.forge(item), 're-btn re-btn--primary');
        b.disabled = options.forgesUsed >= options.forgeLimit || !canForge(item);
        if (options.forgesUsed >= options.forgeLimit) reason = 'No forges remain at this shop.';
        else if (!canForge(item)) reason = forgeFullText(item);
        action.append(b);
      }
      if (hasDormantForges(item)) {
        // The wake has its own button; its reason joins the forge's (each said once).
        const wakeReason = this.appendWake(item, copy, action);
        if (wakeReason && wakeReason !== reason)
          reason = [reason, wakeReason].filter(Boolean).join(' ');
      }
    }
    if (reason)
      action.prepend(el('p', reason, goldShort ? 'shop-reason shop-reason--gold' : 'shop-reason'));
    container.append(copy, action);
  }
  /** The sell row's risk tags ("Only weapon", "Only staff", "Only bow"), or null. */
  riskTags(row) {
    const risks = shopSellRisk(this.run, row).filter((risk) => sellRiskLabel(risk));
    if (!risks.length) return null;
    const tags = el('span', null, 'shop-risks');
    for (const risk of risks) {
      const tag = el('span', sellRiskLabel(risk), 'shop-risk');
      // The last weapon or staff is a hard warning; the last of a type is a note.
      tag.classList.add(risk.code === SELL_RISKS.onlyType ? 'is-soft' : 'is-hard');
      tag.dataset.risk = risk.code;
      tags.append(tag);
    }
    return tags;
  }
  persist() {
    this.controller._saveShopState();
    return saveServiceRun(this.scene);
  }
  /** A committed shop action: its sound (a purchase's purse, a sale's gold), then the save. */
  complete(result, sfx = 'sfx_gold') {
    if (!result.ok) return result;
    this.scene.registry.get('audio')?.playSFX(sfx);
    this.render((result.message || '') + this.persist());
    return result;
  }
  /** The unit's face for a chooser row (null for the pool / convoy rows). */
  face(unit) {
    if (!unit || typeof unit !== 'object') return null;
    try {
      return unitPortrait(this.scene, this.scene.gameData, unit, 'mr-unit-face');
    } catch {
      return null; // decoration only
    }
  }
  picker(options) {
    if (this.child || !this.surface) return;
    this.surface.root.inert = true;
    this.child = new ChoicePicker({
      scene: this.scene,
      ...options,
      onClose: () => {
        this.child = null;
        if (!this.surface || this.destroyed) return;
        this.surface.root.inert = false;
        this.render();
        (
          this.surface.body.querySelector('.shop-stock [aria-pressed="true"]') ||
          this.surface.body.querySelector('button')
        )?.focus();
      },
    });
  }
  confirm(title, text, apply) {
    this.picker({
      title,
      choices: [true],
      confirmation: true,
      label: () => title,
      describe: () => text,
      apply,
    });
  }
  buy(entry) {
    if (entry.type === 'accessory') {
      this.picker({
        title: `Buy and equip ${this.shown(entry.item)}`,
        choices: [...this.run.roster, 'pool'],
        label: (unit) => (unit === 'pool' ? 'Keep in shared pool' : unit.name),
        face: (unit) => this.face(unit),
        describe: (unit) =>
          `${withCommas(entry.price)} gold · ` +
          (unit === 'pool'
            ? 'Equip later.'
            : `${accessoryChangeText(unit, entry.item) || 'Equip now'}${unit.accessory ? `; ${this.shown(unit.accessory)} returns to the shared pool` : ''}.`),
        blocked: () => shopBuyBlock(this.run, this.scene.shopBuyItems, entry),
        apply: (unit) =>
          this.complete(
            purchaseShopItem(this.run, this.scene.shopBuyItems, entry, unit),
            'sfx_purchase',
          ),
      });
      return;
    }
    if (entry.type === 'scroll') {
      this.confirm(
        `Buy ${this.shown(entry.item)}?`,
        `${withCommas(entry.price)} gold · Added to the team ${entry.type} pool.`,
        () =>
          this.complete(purchaseShopItem(this.run, this.scene.shopBuyItems, entry), 'sfx_purchase'),
      );
      return;
    }
    const supply = entry.item.type === 'Consumable';
    this.picker({
      title: `Give ${this.shown(entry.item)} to`,
      choices: [...this.run.roster]
        .sort(
          (a, b) =>
            Number(!supply && !canEquip(a, entry.item)) -
            Number(!supply && !canEquip(b, entry.item)),
        )
        .concat('convoy'),
      label: (unit) => (unit === 'convoy' ? 'Convoy' : unit.name),
      face: (unit) => this.face(unit),
      describe: (unit) => {
        if (unit === 'convoy') return `${withCommas(entry.price)} gold · Store for later.`;
        const count = supply ? (unit.consumables || []).length : (unit.inventory || []).length;
        const max = supply ? CONSUMABLE_MAX : INVENTORY_MAX;
        const head = `${supply ? 'Supplies' : 'Items'} ${count}/${max} · ${count >= max ? 'Full: sent to convoy · trade it in from Roster' : supply ? 'Can carry' : canEquip(unit, entry.item) ? 'Can equip' : 'Cannot equip; can carry'} · ${withCommas(entry.price)} gold`;
        if (supply || !canEquip(unit, entry.item)) return head;
        return comparisonFragment([
          { text: `${head} · `, better: null },
          ...equipmentComparisonSegments(unit, entry.item, unit.weapon, { run: this.run || null }),
        ]);
      },
      blocked: (unit) => {
        const reason = shopBuyBlock(this.run, this.scene.shopBuyItems, entry);
        if (reason) return reason;
        const full =
          unit === 'convoy' ||
          (supply
            ? (unit.consumables || []).length >= CONSUMABLE_MAX
            : (unit.inventory || []).length >= INVENTORY_MAX);
        if (!full || this.run.canAddToConvoy(entry.item)) return '';
        if (unit === 'convoy') return 'The convoy is full.';
        const max = supply ? CONSUMABLE_MAX : INVENTORY_MAX;
        return `${supply ? 'Supplies' : 'Items'} ${max}/${max}, and the convoy is full.`;
      },
      apply: (unit) =>
        this.complete(
          purchaseShopItem(this.run, this.scene.shopBuyItems, entry, unit),
          'sfx_purchase',
        ),
    });
  }
  forgeOptions() {
    return shopForgeTerms(this.run, {
      act: this.run.currentAct,
      forgesUsed: this.scene.shopForgesUsed,
      ambushDiscount: !!this.scene._currentShopHasAmbushDiscount,
    });
  }
  wakeOptions() {
    const limit = shopWakeLimit(this.run);
    return {
      wakesUsed: this.scene.shopWakesUsed || 0,
      wakeLimit: limit,
      discount: this.forgeOptions().discount,
    };
  }
  /**
   * An NG+ kept weapon's sleeping forges: how many sleep, the shop's wakes left and a Wake
   * button for the next one. Returns the reason it is blocked, or ''.
   */
  appendWake(weapon, copy, action) {
    const options = this.wakeOptions();
    const sleeping = dormantForgeCount(weapon);
    const left = Math.max(0, options.wakeLimit - options.wakesUsed);
    const limit = Number.isFinite(options.wakeLimit)
      ? ` · ${left} of ${options.wakeLimit} shop wakes left`
      : '';
    copy.append(el('p', `${sleeping} kept forge${sleeping === 1 ? '' : 's'} sleeping${limit}.`));
    const next = nextDormantForge(weapon);
    const price = wakePrice(weapon, options.discount);
    const b = button(
      `Wake ${next.label} for ${withCommas(price)} gold`,
      () => this.wake(weapon),
      're-btn',
    );
    b.dataset.shopWake = 'true';
    let reason = shopWakeBlock(this.run, weapon, options);
    b.disabled = !!reason;
    if (reason === 'Not enough gold.') reason = `${withCommas(price - this.run.gold)} gold short.`;
    action.append(b);
    return reason;
  }
  /** Wake the next sleeping forge: one confirm naming the stat, the price and the shop's wake. */
  wake(weapon) {
    const expectedDormant = dormantForgeCount(weapon);
    const options = this.wakeOptions();
    const next = nextDormantForge(weapon);
    if (!next) return;
    this.confirm(
      `Wake a forge on ${weapon.name}?`,
      `${next.label} wakes now instead of at an act start. ${withCommas(wakePrice(weapon, options.discount))} gold and one of this shop's wakes.`,
      () => {
        const result = wakeShopWeapon(this.run, weapon, { ...this.wakeOptions(), expectedDormant });
        if (result.ok) this.scene.shopWakesUsed = (this.scene.shopWakesUsed || 0) + 1;
        return this.complete(result, 'sfx_purchase');
      },
    );
  }
  /** Mend the most recent wear step: one confirm naming the stat, the cost and the forge use. */
  repair(weapon) {
    const expectedWear = wearCount(weapon);
    const owner = this.run.roster.find((u) => u.inventory?.includes(weapon));
    const step = wearDisplay(weapon).steps.at(-1);
    const terms = this.forgeOptions();
    const cost = creditedCost(shopRepairPrice(weapon, terms), shopRepairSaving(weapon, terms));
    this.confirm(
      `Repair ${weapon.name}?`,
      `${step.label}: restores ${step.restore}${repairImpactSuffix(owner, weapon)}. ${cost} and one shop forge.`,
      () => {
        const options = { ...this.forgeOptions(), expectedWear };
        const result = repairShopWeapon(this.run, weapon, options);
        if (result.ok) this.scene.shopForgesUsed++;
        return this.complete(result, 'sfx_purchase');
      },
    );
  }
  forge(weapon) {
    const expectedLevel = weapon._forgeLevel || 0;
    const owner = this.run.roster.find((u) => u.inventory?.includes(weapon));
    const stats = [
      { key: 'might', label: '+1 Might' },
      { key: 'hit', label: '+5 Hit' },
      { key: 'crit', label: '+5 Crit' },
      { key: 'weight', label: '−1 Weight' },
    ];
    this.picker({
      title: `Forge ${weapon.name}`,
      choices: stats,
      label: (stat) => stat.label,
      describe: (stat) => {
        const terms = this.forgeOptions();
        // A price is offered only where the forge can happen; a stat at its cap (or a weapon
        // that cannot be forged) has no price to take the credit off.
        const cost = forgeStatBlock(weapon, stat.key)
          ? 'Unavailable'
          : creditedCost(
              shopForgePrice(weapon, stat.key, terms),
              shopForgeSaving(weapon, stat.key, terms),
              { short: true },
            );
        const line = `${cost} · ${forgeStatProgressText(weapon, stat.key)} upgrades${forgeImpactSuffix(owner, weapon, stat.key)}`;
        // A forge that only wakes a sleeping one says so on a line of its own.
        const wake = forgeWakeNote(weapon, stat.key);
        return wake ? stackedLines([line, { text: `${wake} (no new forge)`, tone: 'note' }]) : line;
      },
      blocked: (stat) =>
        shopForgeBlock(this.run, weapon, stat.key, { ...this.forgeOptions(), expectedLevel }),
      apply: (stat) => {
        const result = forgeShopWeapon(this.run, weapon, stat.key, {
          ...this.forgeOptions(),
          expectedLevel,
        });
        if (result.ok) this.scene.shopForgesUsed++;
        return this.complete(result, 'sfx_purchase');
      },
    });
  }
  roster() {
    if (this.child) return;
    this.surface.root.inert = true;
    this.child = new MobileRosterSheet({
      scene: this.scene,
      units: this.run.roster,
      gameData: this.scene.gameData,
      run: this.run,
      overview: true,
      onClose: () => {
        this.child.destroy();
        this.child = null;
        if (this.surface && !this.destroyed) {
          this.surface.root.inert = false;
          this.render(this.status + this.persist());
          this.surface.focusContent();
        }
      },
    });
  }
  leave() {
    if (!this.child) this.controller.leaveShopNode();
  }
  /** Shared rules (weapon arts, scrolls) over the shop, which keeps its place. */
  openHelp(title, blocks) {
    if (this.child || !this.surface) return;
    const focus = document.activeElement;
    this.child = new ContextHelp(this.scene, this.surface.root, title, blocks, () => {
      this.child = null;
      focus?.focus?.();
    });
  }
  setVisible(visible) {
    if (visible) this.open();
    else {
      this.child?.destroy();
      this.child = null;
      this.surface?.destroy();
      this.surface = null;
    }
  }
  destroy() {
    this.destroyed = true;
    this.setVisible(false);
  }
}
