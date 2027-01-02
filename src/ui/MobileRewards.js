import { rewardDetailText } from './rewardDetailText.js';
import { forgeChangeSections, forgeImpactSegments } from './itemDecisionText.js';
import {
  changeLine,
  changeTable,
  comparisonFragment,
  equipmentComparisonSegments,
  stackedLines,
  weaponComparisonRows,
} from './equipmentComparison.js';
import { comparisonRows } from './comparisonCard.js';
import { trackScrollEdges } from './scrollEdgeCue.js';
import { inventoryDisplayOrder } from '../engine/UnitManager.js';
import { appendItemArtDetails } from './ItemArtDetails.js';
import { formatPerkMods, MASTERY_HELP } from './rosterDisplay.js';
import { ContextHelp, helpPreview } from './ContextHelp.js';
import { attachInfo, bindHold } from './infoAffordance.js';
import { appendItemDetail } from './itemDetailView.js';
import { ignoreRepeatedActivation } from '../utils/domInputBoundary.js';
import { DOM_INPUT_EVENTS } from '../utils/domUI.js';
import {
  rewardPresentation,
  rewardIcon,
  isSkipDominated,
  rewardRecipientBlockText,
} from './rewardDisplay.js';
import { rewardForWhom } from './choiceContent.js';
import {
  choiceReducedMotion,
  fadeScroll,
  itemArtSlot,
  keepDraftScroll,
  softList,
} from './choiceCards.js';
import { unitPortrait } from './unitPortrait.js';
import { createXpRow } from './xpBar.js';
import { MobileRosterSheet } from './MobileRosterSheet.js';
import { DOM_UI_DEPTHS } from '../utils/uiDepths.js';
import { itemDisplayName } from '../utils/itemNames.js';
import {
  bundleTargetBlock,
  applyRewardBundle,
  applyAccessoryReward,
  rewardWeaponBlock,
  rewardWeaponCandidates,
  rewardWeaponEligible,
  applyRewardForge,
  REWARD_FORGE_STATS,
} from '../engine/LootRewardCommands.js';
import { isImbueStone, getImbueList } from '../engine/ImbueSystem.js';
import { forgeStatBlock, forgeStatusLine, forgeWakeNote } from '../engine/ForgeSystem.js';
import { pushOverlay, removeOverlay } from '../utils/overlayStack.js';
import { pushInputScope, popInputScope } from '../utils/inputFocus.js';
import { InputAction } from '../utils/InputActions.js';
import { chosenReward, pickName, rewardRowLine, rewardsForUnit } from './rewardChosen.js';
import { playRewardReveal, rewardRevealPending } from './rewardReveal.js';
import { rewardRerollButtonState } from './rewardRerollButton.js';
import { itemIcon, itemHero } from './itemIcons.js';
import { itemKeywordRow } from './itemKeywordChips.js';

import { itemKeywords, itemBaseLineFor } from '../engine/ItemKeywords.js';
import { lotteryCardLine } from '../engine/LotteryLoot.js';

const node = (tag, text, cls = '') => {
  const el = document.createElement(tag);
  el.className = cls;
  if (text?.nodeType) el.append(text);
  else if (text != null) el.textContent = text;
  return el;
};
/**
 * A forge's preview for the detail panel: the forge count and any wake note beside the picture
 * (`lead`), the weapon's and the owner's numbers before → after below it (`table`).
 */
function forgeDetail(unit, weapon, key, wakeStat) {
  const sections = forgeChangeSections(unit, weapon, key);
  const forges = sections.pop();
  const wake = forgeWakeNote(weapon, wakeStat);
  return {
    lead: [
      node('p', changeLine(forges.rows), 'change-forges'),
      ...(wake ? [node('p', wake, 'change-note')] : []),
    ],
    table: changeTable(sections),
  };
}
// "Legend · Weapon" as two parts, so a narrow card can keep the tier alone in
// view (the category stays in the text and the card's name).
function rarityText({ tier, category, label }) {
  const text = node('span', null, 'ch-rarity-text');
  if (!tier) {
    text.textContent = label;
    return text;
  }
  text.append(
    node('span', tier, 'ch-rarity-tier'),
    node('span', ` · ${category}`, 'ch-rarity-cat'),
  );
  return text;
}
// Reuses the reward controller's commands; never rolls or awards rewards itself.
export class MobileRewards {
  constructor(scene, controller, choices, summary, skipGold, notice = null) {
    Object.assign(this, { scene, controller, choices, summary, skipGold });
    // Levels from an earlier pick still unread (a reload, a failed save): they come first.
    if (notice) this.notice = notice;
    this.selected = controller.record?.draft?.selected || 0;
    // The spoils turn face up once per battle (the rolled record is already saved).
    this.revealPending = rewardRevealPending(controller.record);
    this.steps = [];
    // Which kinds of card are folded open under the list (foldCard.js), kept from item to item.
    this.folds = new Set();
    this.overlayScene = controller.host || scene;
    this.onShutdown = () => this.destroy();
    scene.events.once('shutdown', this.onShutdown);
    this.open();
    this.restoreDraft();
  }
  button(label, action) {
    const b = node('button', label);
    b.type = 'button';
    b.onclick = () => {
      if (!this.busy) action();
    };
    return b;
  }
  open() {
    if (this.visible) return;
    this.visible = true;
    this.previousFocus = document.activeElement;
    this.overlayToken = pushOverlay(this.overlayScene, {
      name: 'rewards',
      onCancel: () => {
        this.back();
        return true;
      },
    });
    this.root = node('section', null, 'mu-screen');
    this.root.style.zIndex = DOM_UI_DEPTHS.MENU;
    this.root.setAttribute('role', 'dialog');
    this.root.setAttribute('aria-modal', 'true');
    this.root.setAttribute('aria-label', 'Battle rewards');
    for (const type of [...DOM_INPUT_EVENTS, 'keydown'])
      this.root.addEventListener(type, (e) => e.stopPropagation());
    this.root.addEventListener('keydown', (e) => {
      if (ignoreRepeatedActivation(e)) return;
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
    document.getElementById('game-wrapper').append(this.root);
    pushInputScope(this, (action, payload) => {
      if (action === InputAction.PAUSE) this.openReference('Menu');
      // L2 reads the card under the cursor in full (the pad's long press).
      if (action === InputAction.INSPECT) this.openDetails(this.focusedRewardIndex());
      if (action === InputAction.CANCEL) this.back();
      if (action === InputAction.NAVIGATE) this.moveFocus(payload?.dy || payload?.dx || 1);
      if (action === InputAction.CONFIRM && this.root.contains(document.activeElement))
        document.activeElement.click();
    });
    this.render();
    // render() already placed the list (keepDraftScroll); focus must not move it.
    (
      this.root.querySelector('[aria-pressed="true"]:not(:disabled)') ||
      this.root.querySelector('.reward-card:not(:disabled), .mh-skill:not(:disabled)')
    )?.focus({ preventScroll: true });
  }
  tools(header) {
    const tools = node('div', null, 'reward-tools');
    for (const title of ['Roster', 'Menu']) {
      const b = this.button(title, () => this.openReference(title));
      b.dataset.focus = title;
      tools.append(b);
    }
    if (this.controller.leave) tools.append(this.button('View map', () => this.controller.leave()));
    header.append(tools);
  }
  openReference(title) {
    if (this.busy || this.child) return;
    if (this.controller.saveError) return this.renderSaveFailure();
    if (this.controller.persist && !this.controller.persist()) return this.renderSaveFailure();
    const previous = document.activeElement;
    this.root.inert = true;
    this.root.setAttribute('aria-hidden', 'true');
    const close = () => {
      this.child?.destroy();
      this.child = null;
      if (!this.visible) return;
      this.root.hidden = false;
      this.root.inert = false;
      this.root.removeAttribute('aria-hidden');
      if (title === 'Roster') {
        if (this.controller.persist && !this.controller.persist()) return this.renderSaveFailure();
        this.render();
        this.root.querySelector('[data-focus="Roster"]')?.focus();
      } else if (previous?.isConnected) previous.focus();
    };
    if (title === 'Menu') {
      // Pause uses the shared menu depth below rewards. Hide, rather than merely
      // dim, this parent while its child owns input; keep the step stack intact.
      this.root.hidden = true;
      this.scene.showPauseMenu({ onResume: close, fromRewards: true });
      const pause = this.scene.pauseOverlay;
      this.child = { destroy: () => pause?.hideForTransition() };
    } else {
      this.child = new MobileRosterSheet({
        scene: this.overlayScene,
        units: this.scene.runManager.roster,
        run: this.scene.runManager,
        overview: true,
        gameData: this.scene.gameData,
        // A promotion saves before its rite (the rewards' own persistence).
        persist: () => (this.controller.persist ? this.controller.persist() : true),
        onClose: close,
      });
    }
  }
  /**
   * Every choice rebuilds the screen: note where the spoils and the current step's
   * list were scrolled, so the rebuilt ones (and a step returned to) open there.
   */
  rememberScroll() {
    const draft = this.root.querySelector('.ch-draft');
    if (draft) this.draftScroll = draft.scrollTop;
    const list = this.root.querySelector('.mu-list');
    if (list && this.renderedStep) this.renderedStep.listScroll = list.scrollTop;
  }
  moveFocus(delta) {
    if (this.busy) return;
    const buttons = [...this.root.querySelectorAll('button:not(:disabled),summary')];
    const i = buttons.indexOf(document.activeElement);
    buttons[(i + delta + buttons.length) % buttons.length]?.focus();
  }
  render() {
    if (this.controller.saveError) return this.renderSaveFailure();
    if (this.notice) return this.renderNotice();
    if (this.steps.length) return this.renderStep();
    const scene = this.scene;
    const focus = this.root.contains(document.activeElement)
      ? document.activeElement.dataset.focus
      : null;
    this.rememberScroll();
    this.renderedStep = null;
    this.root.replaceChildren();
    this.root.classList.add('ch-reward-screen');
    this.root.classList.toggle('is-still', choiceReducedMotion(this.overlayScene));
    const header = node('header', null, 'mu-header');
    header.append(
      node('h1', this.title()),
      node('span', `${scene.runManager.gold.toLocaleString('en-US')} gold`, 'mu-currency active'),
    );
    this.tools(header);
    // What the battle itself paid, already counted in the gold beside it.
    if (this.summary)
      attachInfo(header.querySelector('.mu-currency'), {
        title: 'battle earnings',
        heading: header.querySelector('.mu-currency'),
        open: () => this.openHelp('Battle earnings, already added', [this.summary]),
      });
    // Picks made for one unit (the prologue's) are the lesson: no gold to take instead.
    const picker = rewardsForUnit(this.choices);
    const all = picker ? [...this.choices] : [...this.choices, { type: 'skip' }];
    if (!this.controller.isRewardAvailable(this.selected)) {
      const available = all.findIndex((_, i) => this.controller.isRewardAvailable(i));
      if (available >= 0) this.selected = available;
    }
    // A gold card still on offer that pays at least as much makes the skip a loss.
    const skipDominated = isSkipDominated(this.choices, this.skipGold, (i) =>
      this.controller.isRewardAvailable(i),
    );
    const label = (c) =>
      c.type === 'skip'
        ? `${this.skipGold} gold`
        : c.for
          ? pickName(c, scene.gameData)
          : (c.item
              ? `${itemDisplayName(c.item, scene.gameData?.skills)}${c.quantity > 1 ? ` ×${c.quantity}` : ''}`
              : '') || `${c.goldAmount || 0} gold${c.xpAmount ? ` + ${c.xpAmount} team XP` : ''}`;
    const describe = (c) =>
      c.type === 'skip'
        ? skipDominated
          ? 'The gold reward pays more.'
          : 'Pass on the remaining rewards and add this gold to your vault.'
        : c.note
          ? c.note
          : c.item
            ? rewardDetailText(scene.gameData, c, c.item)
            : 'Gold is added to your vault. Team XP is shared with your roster.';
    // The spoils as cards: art, rarity frame, what it does, and for whom. Upright
    // they are a list that scrolls, its edges fading while there is more.
    const row = softList(node('div', null, 'ch-draft ch-rewards'));
    row.dataset.count = String(all.length);
    row.style.setProperty('--ch-n', String(all.length));
    all.forEach((c, i) => {
      const presentation = rewardPresentation(c);
      const available = this.controller.isRewardAvailable(i);
      const claimed = !available && Boolean(this.controller.claimed?.has?.(i));
      const b = this.button(null, () => {
        // A tap that lands while a sheet is open over the cards (the end of the hold
        // that opened it) never selects.
        if (this.child) return;
        this.selected = i;
        this.saveDraft();
        this.render();
      });
      b.dataset.focus = `reward-${i}`;
      b.className = 'ch-card ch-reward reward-card';
      b.style.setProperty('--reward-color', `var(--re-${presentation.token})`);
      b.dataset.tier =
        presentation.tier || (c.type === 'skip' || c.type === 'gold' ? 'Gold' : 'none');
      b.classList.toggle('reward-legend', presentation.tier === 'Legend');
      b.classList.toggle('is-claimed', claimed);
      b.classList.toggle('is-dominated', c.type === 'skip' && skipDominated);
      const plate = node('span', null, 'ch-plate');
      const top = node('span', null, 'ch-reward-top');
      const rarity = node('span', null, 'ch-rarity reward-quality');
      rarity.append(rewardIcon(presentation.category), rarityText(presentation));
      top.append(itemArtSlot(c, presentation.category, { count: all.length }), rarity);
      const lines = fadeScroll(node('span', null, 'ch-lines'));
      // The tooltip may open with the item's own name: the card already shows it.
      const text = String(describe(c) || '').split('\n');
      if (c.item?.name && text[0]?.trim() === c.item.name) text.shift();
      // The keyword row states the type and the special; the lines don't repeat them.
      const keys = c.item ? itemKeywordRow(c.item) : null;
      const said = new Set();
      if (keys && itemBaseLineFor(c.item) !== null) said.add(c.item.type);
      if (c.item && itemKeywords(c.item).length) said.add(c.item.special);
      // Lottery Loot: this card came from the next act's spoils (engine/LotteryLoot.js); a card
      // from the act's own table says nothing.
      const lottery = lotteryCardLine(c);
      if (lottery) lines.append(node('p', lottery, 'ch-lottery'));
      for (const line of text)
        if (line.trim() && !said.has(line.trim())) lines.append(node('p', line));
      plate.append(top, node('strong', label(c), 'ch-reward-name'));
      plate.append(node('span', rewardRowLine(c, scene.gameData), 'rw-line'));
      if (keys) plate.append(keys);
      plate.append(lines);
      const whom = rewardForWhom(c, scene.runManager);
      if (whom) {
        const forWhom = node('span', null, `ch-forwhom is-${whom.tone || 'muted'}`);
        forWhom.append(node('b', whom.who));
        if (whom.parts) {
          const line = node('span');
          whom.parts.forEach((part, i) => {
            if (i) line.append(' · ');
            const cls = part.better == null ? null : part.better ? 'cmp-up' : 'cmp-down';
            line.append(node('span', part.text, cls));
          });
          forWhom.append(line);
        } else if (whom.detail) forWhom.append(node('span', whom.detail));
        plate.append(forWhom);
      }
      b.append(plate);
      if (claimed) b.append(node('span', 'Claimed', 'ch-stamp'));
      b.setAttribute(
        'aria-label',
        [
          c.type === 'skip' ? `Take ${this.skipGold} gold instead` : label(c),
          presentation.label,
          lottery,
          whom?.who,
          whom?.detail,
          claimed ? 'Claimed' : '',
        ]
          .filter(Boolean)
          .join(' · '),
      );
      b.setAttribute('aria-pressed', String(this.selected === i));
      b.disabled = !available;
      // Press and hold (touch, pen) or right-click reads the item in full. The hold
      // swallows the tap it ends, and a card tap only selects: neither claims a reward.
      if (c.item) {
        bindHold(b, () => this.openDetails(i), { enabled: () => this.canOpenDetails() });
        b.addEventListener('contextmenu', (event) => {
          if (event.pointerType === 'touch' || event.pointerType === 'pen') return;
          event.preventDefault();
          this.openDetails(i);
        });
      }
      row.append(b);
    });
    const c = all[this.selected];
    // Notes ride under the cards: this battle's news and the chosen item's art.
    const notes = node('section', null, 'ch-notes');
    notes.setAttribute('aria-label', 'Notes');
    // Upright, the list says each spoil in a line and the chosen one is laid out here.
    if (c)
      notes.append(
        chosenReward(c, {
          name: label(c),
          scene: this.overlayScene,
          gameData: scene.gameData,
          run: scene.runManager,
          folds: { folds: this.folds, page: () => notes },
          openDetails: c.item ? () => this.openDetails(this.selected) : null,
        }),
      );
    // A pick is learned on the spot: how scrolls are kept and taught can wait for one that is.
    appendItemArtDetails(
      notes,
      c?.for && c.item.type === 'Scroll' ? null : c?.item,
      scene.gameData.weaponArts?.arts || [],
      {
        openHelp: (title, blocks) => this.openHelp(title, blocks),
      },
    );
    // The chosen item's story comes after everything it does.
    if (c?.item?.lore) notes.append(node('p', c.item.lore, 'ch-reward-lore'));
    for (const notice of scene.runManager.lastBattleCasualtyNotices || []) {
      notes.append(node('p', notice, 'mu-help'));
    }
    const openMasteryHelp = () => this.openHelp('Class mastery', MASTERY_HELP);
    for (const [index, mastery] of (this.masteryNotices || []).entries()) {
      const notice = node('div', null, 'mu-help mu-mastery-notice');
      const line = node(
        'p',
        `${mastery.name} mastered ${mastery.className}! ${mastery.perk?.name || ''}${mastery.perk?.mods ? ` — ${formatPerkMods(mastery.perk.mods)}` : ''}`,
      );
      line.setAttribute('role', 'status');
      notice.append(line);
      notes.append(notice);
      // One ⓘ for the topic (first notice); every notice answers press-and-hold.
      if (index === 0)
        attachInfo(notice, {
          title: 'class mastery',
          heading: notice,
          preview: helpPreview(MASTERY_HELP),
          open: openMasteryHelp,
          enabled: () => !this.child && !this.busy,
        });
      else bindHold(notice, openMasteryHelp, { enabled: () => !this.child && !this.busy });
    }
    const actions = node('div', null, 'ch-footer ch-rewards-footer');
    const lead = node(
      'span',
      this.rerolled && !this.controller.claimed?.size ? 'New choices drawn' : '',
      'mu-help ch-footer-lead',
    );
    lead.setAttribute('aria-live', 'polite');
    actions.append(lead);
    // Branching Threads (Home Base): redraw every choice before the first pick. Hidden
    // when the run has no rerolls, so the screen is unchanged without the upgrade.
    const rerollState = rewardRerollButtonState(this.controller.rerollStatus?.() || null);
    if (!rerollState.hidden) {
      const reroll = this.button(rerollState.label, () => this.reroll());
      reroll.dataset.focus = 'reroll';
      reroll.className = 'ch-reroll';
      reroll.title = rerollState.reason;
      reroll.disabled = rerollState.disabled;
      actions.append(reroll);
    }
    // The chosen item's whole sheet (arts, special, who can use it): the visible way in
    // for mouse, keyboard and pad, beside the hold on touch.
    if (c?.item) {
      const details = this.button('Details', () => this.openDetails(this.selected));
      details.dataset.focus = 'details';
      details.className = 'ch-details';
      details.setAttribute('aria-label', `Details: ${label(c)}`);
      details.title = 'Press and hold a card, or right-click it, for its details';
      actions.append(details);
    }
    const claim = this.button(
      `${c.for && c.item?.type === 'Scroll' ? 'Learn' : 'Take'} ${label(c)}`,
      () => {
        if (!this.controller.isRewardAvailable(this.selected)) return;
        if (c.type === 'skip' || c.type === 'gold' || c.item?.type === 'Scroll' || c.for) {
          this.hide();
          this.controller.activateReward(this.selected);
        } else this.startChoice(c);
      },
    );
    claim.dataset.focus = 'claim';
    claim.className = 'mu-buy';
    claim.disabled = !this.controller.isRewardAvailable(this.selected);
    actions.append(claim);
    if (!header.querySelector('.reward-tools')) this.tools(header);
    this.root.append(header, row);
    if (notes.childElementCount) this.root.append(notes);
    this.notesEdges?.destroy();
    this.notesEdges = trackScrollEdges(notes);
    this.root.append(actions);
    keepDraftScroll(row, this.draftScroll || 0);
    if (focus)
      this.root
        .querySelector(`[data-focus="${focus}"]:not(:disabled)`)
        ?.focus({ preventScroll: true });
    if (this.revealPending) this.startReveal(row, all);
    else if (this.replayReveal) {
      // A reroll's new cards turn face up like the first ones (already saved face up).
      this.replayReveal = false;
      this.playReveal(row, all);
    }
  }
  /** What the screen asks for: one reward, or an elite's and a boss's several. */
  title() {
    const picker = rewardsForUnit(this.choices);
    if (picker) return `Choose one for ${picker}`;
    const picks = this.scene._elitePicksRemaining || 1;
    if (this.controller.claimed?.size)
      return picks > 1 ? `Choose ${picks} more` : 'Choose one more';
    return picks > 1 ? `Choose ${picks} rewards` : 'Choose a reward';
  }
  /** A page of help over the rewards; closing it returns here. */
  openHelp(title, blocks) {
    if (this.child || this.busy) return;
    this.child = new ContextHelp(this.overlayScene, this.root, title, blocks, () => {
      this.child = null;
    });
  }
  canOpenDetails() {
    return (
      this.visible &&
      !this.busy &&
      !this.child &&
      !this.notice &&
      !this.steps.length &&
      !this.controller.saveError
    );
  }
  /** The reward card that has the focus (the pad's cursor), else the chosen one. */
  focusedRewardIndex() {
    const card = document.activeElement?.closest?.('.reward-card');
    const match = this.root?.contains(card) && /^reward-(\d+)$/.exec(card.dataset.focus || '');
    return match ? Number(match[1]) : this.selected;
  }
  /**
   * A reward's item in full, as the shop shows it: its numbers, special, story, weapon
   * arts (open) and who in the army could use it. Reading never selects or claims it;
   * Close (Back, Escape) returns to the cards with the focus where it was.
   */
  openDetails(index) {
    if (!this.canOpenDetails()) return false;
    const choice = this.choices[index];
    if (!choice?.item) return false;
    // Reading a card turns the spoils face up first: never a sheet over a face-down card.
    this.reveal?.skip();
    const scene = this.scene;
    const gameData = scene.gameData || {};
    const name = `${itemDisplayName(choice.item, gameData.skills)}${choice.quantity > 1 ? ` ×${choice.quantity}` : ''}`;
    const copy = node('div', null, 'shop-copy item-detail-sheet');
    copy.dataset.rewardIndex = String(index);
    const help = { sheet: null };
    appendItemDetail(copy, choice.item, {
      scene,
      gameData,
      roster: scene.runManager?.roster || [],
      run: scene.runManager || null,
      name,
      // The dialog's title already names it.
      showName: false,
      expanded: true,
      // The shared rules open over the sheet, and close back onto it.
      openHelp: (title, blocks) => {
        if (help.sheet || !this.child?.surface) return;
        help.sheet = new ContextHelp(
          this.overlayScene,
          this.child.surface.root,
          title,
          blocks,
          () => {
            help.sheet = null;
          },
        );
      },
    });
    const sheet = new ContextHelp(this.overlayScene, this.root, name, [copy], () => {
      this.child = null;
    });
    // However the sheet goes (Close, Back, or the rewards hiding under it), the rules
    // opened over it go with it.
    const destroySheet = sheet.destroy.bind(sheet);
    sheet.destroy = () => {
      help.sheet?.destroy();
      help.sheet = null;
      destroySheet();
    };
    sheet.surface.root.classList.add('reward-detail');
    this.child = sheet;
    return true;
  }
  /**
   * Branching Threads: draw the whole set of choices again (the controller saves the new
   * choices and the spent charge in one write; a failed save changes nothing and shows
   * Retry save). Only from the cards, never mid-choice.
   */
  reroll() {
    if (this.busy || this.child || this.notice || this.steps.length || !this.visible) return;
    const result = this.controller.rerollRewards?.();
    if (!result?.ok) {
      if (this.controller.saveError) return this.renderSaveFailure();
      return this.render();
    }
    this.reveal?.skip();
    this.choices = this.controller.choices;
    this.selected = 0;
    this.draftScroll = 0;
    this.rerolled = true;
    this.replayReveal = true;
    // The new cards' reveal (render -> playReveal) carries the sound: one per press.
    this.render();
    // Keep the focus on Reroll while it can go again; else on the first card.
    if (!this.root.contains(document.activeElement) || document.activeElement.disabled)
      this.root.querySelector('.reward-card:not(:disabled)')?.focus({ preventScroll: true });
  }
  /** Reward reveal: Hollow Sun backs turn in order (presentation only; tap skips). */
  startReveal(row, all) {
    this.revealPending = false;
    this.controller.record.revealed = true;
    if (this.controller.persist && !this.controller.persist()) return this.renderSaveFailure();
    this.playReveal(row, all);
  }
  playReveal(row, all) {
    this.scene.registry?.get?.('audio')?.playSFX('sfx_loot');
    const speed = this.overlayScene.registry?.get?.('settings')?.getBattleSpeed?.();
    this.reveal = playRewardReveal(row, [...row.children], {
      still: choiceReducedMotion(this.overlayScene) || speed === 'instant',
      tiers: all.map((c) => rewardPresentation(c).tier),
      // A card tap only selects: the tap that ends the reveal selects too.
      passThrough: true,
    });
  }
  draftKey(choice) {
    return typeof choice === 'string'
      ? choice
      : choice?.uid || `${choice?.id || choice?.key || choice?.name}:${choice?.className || ''}`;
  }
  saveDraft() {
    if (this.restoringDraft || !this.controller.record || this.controller.saveError) return;
    this.controller.record.draft = {
      selected: this.selected,
      path: this.steps.map((step) => ({
        index: step.choices.indexOf(step.selected),
        key: this.draftKey(step.selected),
      })),
    };
    if (!this.controller.persist()) this.renderSaveFailure();
  }
  restoreDraft() {
    const draft = this.controller.record?.draft;
    if (!draft?.path?.length || !this.choices[this.selected]) return;
    this.restoringDraft = true;
    try {
      this.startChoice(this.choices[this.selected]);
      for (let i = 0; i < draft.path.length; i++) {
        const step = this.steps[i],
          saved = draft.path[i];
        if (!step) break;
        const choice = step.choices[saved.index];
        if (this.draftKey(choice) !== saved.key) break;
        step.selected = choice;
        if (i < draft.path.length - 1 && !step.final && !step.blocked?.(choice)) step.next(choice);
      }
      this.render();
    } finally {
      this.restoringDraft = false;
    }
  }
  renderSaveFailure() {
    this.root.replaceChildren(
      node('h1', 'Reward save interrupted'),
      node(
        'p',
        this.controller.needsFinish
          ? 'Your choice is applied in this session but has not been saved. Retry before leaving; reloading now may lose it.'
          : 'Your latest reward-screen changes have not been saved. Retry before leaving.',
      ),
      this.button('Retry save', () => this.controller.retrySave()),
    );
  }
  /**
   * A claimed reward's news (team XP: who levelled, which class skill was learned or
   * found every slot full), shown before the flow moves on. Continue (or Back) goes on.
   */
  /**
   * A claimed reward's news before the flow moves on. `bars` (optional, one per line):
   * `{ unit, extendedLevelingEnabled }` draws that unit's EXP bar under its line, at
   * its final value (Team XP: docs/specs/exp-bars.md §2.6; a list, not a moment).
   */
  /**
   * A notice over the rewards (Team XP). `rerolls[i]` (optional) is line i's Branching
   * Threads Reroll (ui/LevelUpRerollController.js): `state()` for the button, `run()` to
   * commit one, returning `{ ok, line }` (the line rewritten for the new gains) or a message.
   */
  showNotice(title, lines, onContinue, { bars = null, rerolls = null } = {}) {
    this.notice = { title, lines: [...lines], onContinue, bars, rerolls };
    if (this.visible) this.render();
    else this.open();
    this.root?.querySelector('[data-focus="notice-continue"]')?.focus();
  }
  renderNotice() {
    const { title, lines, bars, rerolls, message } = this.notice;
    this.renderedStep = null;
    this.root.replaceChildren();
    this.root.classList.remove('ch-reward-screen');
    const header = node('header', null, 'mu-header');
    header.append(node('h1', title));
    const list = node('ul', null, 'reward-notice');
    lines.forEach((line, i) => {
      const item = node('li', line);
      const bar = bars?.[i];
      const row = bar?.unit
        ? createXpRow(bar.unit, { extendedLevelingEnabled: bar.extendedLevelingEnabled === true })
        : null;
      if (row) {
        row.classList.add('reward-notice-xp');
        item.append(row);
      }
      // Branching Threads: this unit's level, rolled again (the shared count on every line).
      const shown = rerolls?.[i]?.state?.() || { hidden: true };
      if (!shown.hidden) {
        const reroll = this.button(shown.label, () => this.rerollNoticeLine(i));
        reroll.className = 'ch-reroll reward-notice-reroll';
        reroll.dataset.focus = `notice-reroll-${i}`;
        reroll.title = shown.reason;
        reroll.disabled = shown.disabled;
        item.append(reroll);
      }
      list.append(item);
    });
    const actions = node('div', null, 'mu-actions');
    if (message) {
      const status = node('p', message, 'mu-help reward-notice-status');
      status.setAttribute('role', 'status');
      actions.append(status);
    }
    const go = this.button('Continue', () => this.closeNotice());
    go.className = 'mu-buy';
    go.dataset.focus = 'notice-continue';
    actions.append(go);
    this.root.append(header, list, actions);
  }
  /** Reroll line i's level (the controller commits and saves; a failure changes nothing). */
  rerollNoticeLine(i) {
    const notice = this.notice;
    const reroll = notice?.rerolls?.[i];
    if (!reroll || this.busy) return;
    const out = reroll.run();
    if (this.notice !== notice) return;
    if (out?.ok) {
      if (out.line) notice.lines[i] = out.line;
      notice.message = 'New gains rolled.';
      this.scene.registry?.get?.('audio')?.playSFX('sfx_confirm');
    } else notice.message = out?.message || 'Could not reroll: nothing changed.';
    this.render();
    const again = this.root.querySelector(`[data-focus="notice-reroll-${i}"]:not(:disabled)`);
    (again || this.root.querySelector('[data-focus="notice-continue"]'))?.focus({
      preventScroll: true,
    });
  }
  closeNotice() {
    const notice = this.notice;
    if (!notice) return;
    this.notice = null;
    this.hide();
    notice.onContinue?.();
  }
  back() {
    // Only Retry leaves a failed save: a notice waiting behind it has not been seen.
    if (this.controller.saveError) return;
    if (this.notice) return this.closeNotice();
    if (this.busy || !this.steps.length) return;
    this.steps.pop();
    this.saveDraft();
    this.render();
    this.root.querySelector('button:not(:disabled)')?.focus();
  }
  pushStep(step) {
    this.steps.push(step);
    this.renderStep();
    this.saveDraft();
    this.root.querySelector('[aria-pressed="true"]')?.focus();
  }
  renderStep(message = '') {
    if (this.controller.saveError) return this.renderSaveFailure();
    const step = this.steps.at(-1);
    this.rememberScroll();
    this.root.replaceChildren();
    const header = node('header', null, 'mu-header');
    header.append(
      node('h1', 'Battle rewards'),
      this.button('Back', () => this.back()),
    );
    const trail = node('p', ['Rewards', ...this.steps.map((s) => s.title)].join(' › '), 'mu-help');
    this.tools(header);
    const split = node('div', null, 'mu-split');
    const list = softList(node('div', null, 'mu-list'));
    step.selected ??= step.choices[0];
    for (const choice of step.choices) {
      const reason = step.blocked?.(choice);
      const row = this.button(null, () => {
        step.selected = choice;
        this.saveDraft();
        this.renderStep();
        this.root.querySelector('[aria-pressed="true"]')?.focus();
      });
      row.className = 'mh-skill';
      row.setAttribute('aria-pressed', String(step.selected === choice));
      // A unit recipient shows its face beside the comparison.
      const face =
        choice && typeof choice === 'object' && choice.className && choice.stats
          ? unitPortrait(this.overlayScene, this.scene.gameData, choice, 'mr-unit-face')
          : null;
      if (face) {
        row.classList.add('ch-recipient');
        row.append(face);
      }
      // Weapon rows (forge / imbue targets) carry the weapon's socketed icon.
      const subject = face ? null : step.icon?.(choice);
      if (subject) {
        row.classList.add('reward-step-item');
        row.append(itemIcon(subject, { size: 32, className: 'reward-icon' }));
      }
      row.append(
        node('strong', step.label(choice)),
        node('small', reason || step.describe?.(choice) || ''),
      );
      list.append(row);
    }
    const detail = node('section', null, 'mu-detail');
    const copy = node('div', null, 'mu-copy');
    const chosen = step.selected;
    const title = node('h2', chosen ? step.label(chosen) : 'No available choices');
    // A step may lay out what the choice changes (a forge's before → after): its lead lines
    // stand in for the row's one-line description beside a smaller picture, its table below.
    const detailView = chosen && !step.blocked?.(chosen) ? step.detail?.(chosen) : null;
    const lead = detailView
      ? detailView.lead
      : [
          node(
            'p',
            chosen
              ? step.blocked?.(chosen) || step.describe?.(chosen) || ''
              : 'Go back to choose another reward.',
          ),
        ];
    // The chosen weapon's picture, else the reward's own (who gets it, which stat).
    const subject = (chosen ? step.icon?.(chosen) : null) || step.subject || null;
    if (subject) {
      // The picture beside the choice's name.
      const head = node('div', null, 'reward-hero');
      const text = node('div', null, 'reward-hero-title');
      text.append(title, ...lead);
      head.append(itemHero(subject, { size: detailView ? 64 : 96 }), text);
      copy.append(head);
    } else copy.append(title, ...lead);
    if (detailView?.table) copy.append(detailView.table);
    const status = node('p', message);
    status.setAttribute('role', 'status');
    copy.append(status);
    const actions = node('div', null, 'mu-actions');
    const confirm = this.button(step.final ? 'Apply reward' : 'Continue', () => {
      if (!chosen || step.blocked?.(chosen)) return;
      if (step.final) this.apply(() => step.apply(chosen));
      else step.next(chosen);
    });
    confirm.className = 'mu-buy';
    confirm.disabled = !chosen || !!step.blocked?.(chosen);
    actions.append(confirm);
    detail.append(copy, actions);
    split.append(list, detail);
    if (!header.querySelector('.reward-tools')) this.tools(header);
    this.root.append(header, trail, split);
    this.renderedStep = step;
    list.scrollTop = step.listScroll || 0;
  }
  startChoice(choice) {
    const item = choice.item;
    const run = this.scene.runManager;
    if (choice.type === 'accessory') {
      this.pushStep({
        title: `Equip ${itemDisplayName(item, this.scene.gameData?.skills)}`,
        subject: item,
        choices: [...run.roster, 'pool'],
        label: (unit) => (unit === 'pool' ? 'Keep in shared pool' : unit.name),
        describe: (unit) =>
          unit === 'pool'
            ? 'Choose who equips it later.'
            : `Equip now${unit.accessory ? `; ${itemDisplayName(unit.accessory, this.scene.gameData?.skills)} returns to the shared pool` : ''}.`,
        final: true,
        apply: (unit) => applyAccessoryReward(run, item, unit),
      });
    } else if (choice.type === 'forge') {
      this.pushStep({
        title: item.name,
        subject: item,
        choices: run.roster,
        label: (unit) => unit.name,
        blocked: (unit) =>
          unit.inventory?.some((w) => rewardWeaponEligible(item, w))
            ? ''
            : !isImbueStone(item) && rewardWeaponCandidates(item, unit.inventory).length
              ? 'Weapons at their forge limit'
              : 'No eligible weapons',
        describe: () => 'Choose the unit carrying the weapon.',
        next: (unit) => this.weaponStep(item, unit),
      });
    } else {
      const booster = item.type === 'Consumable' && item.effect === 'statBoost';
      this.pushStep({
        title: item.name,
        subject: item,
        choices: [...run.roster, ...(booster ? [] : ['convoy'])].sort(
          (a, b) =>
            Number(!!bundleTargetBlock(run, item, a, choice.quantity || 1)) -
            Number(!!bundleTargetBlock(run, item, b, choice.quantity || 1)),
        ),
        label: (unit) => (unit === 'convoy' ? 'Send to Convoy' : unit.name),
        blocked: (unit) =>
          rewardRecipientBlockText(bundleTargetBlock(run, item, unit, choice.quantity || 1)),
        describe: (unit) =>
          unit === 'convoy'
            ? 'Kept for any unit: withdraw it from the Roster.'
            : booster
              ? `${item.stat}: ${unit.stats[item.stat] || 0} → ${(unit.stats[item.stat] || 0) + item.value}`
              : item.type === 'Consumable'
                ? `${unit.consumables?.length || 0}/3 consumables${choice.quantity > 1 ? ` · ${choice.quantity} items; overflow goes to convoy` : ''}`
                : comparisonFragment([
                    ...this.gearChanges(unit, item),
                    { text: `${unit.inventory?.length || 0}/5 items`, better: null },
                  ]),
        // A weapon's numbers for the chosen unit, old → new.
        detail: (unit) =>
          item.might == null || item.type === 'Staff' || unit === 'convoy'
            ? null
            : {
                lead: [node('p', unit.weapon ? `In place of ${unit.weapon.name}` : 'Unarmed now')],
                table: comparisonRows(weaponComparisonRows(unit, item)),
              },
        final: true,
        apply: (unit) => applyRewardBundle(run, item, unit, choice.quantity || 1),
      });
    }
  }
  /** What a weapon or staff changes for a unit, each change alone ("Attack +3"), for its row. */
  gearChanges(unit, item) {
    if (item.type === 'Staff')
      return [
        ...equipmentComparisonSegments(unit, item, unit.weapon, { run: this.scene.runManager }),
        { text: ' · ', better: null },
      ];
    return weaponComparisonRows(unit, item)
      .filter((row) => row.delta)
      .flatMap(({ label, delta, better }) => [
        { text: `${label}\u00a0${delta > 0 ? '+' : '\u2212'}${Math.abs(delta)}`, better },
        { text: ' · ', better: null },
      ]);
  }
  weaponStep(item, unit) {
    const apply = (weapon, selection) =>
      applyRewardForge(this.scene.runManager, this.scene.gameData, item, unit, weapon, selection);
    const needsChoice = item.forgeStat === 'choice' || item.imbueId === 'choice';
    this.pushStep({
      title: unit.name,
      // Every weapon the stone could touch, a full one too, so a weapon that looks unfinished
      // (an NG+ weapon's sleeping forges take slots) says why it takes no more.
      choices: rewardWeaponCandidates(item, inventoryDisplayOrder(unit)).sort(
        (a, b) => Number(!!rewardWeaponBlock(item, a)) - Number(!!rewardWeaponBlock(item, b)),
      ),
      label: (weapon) => `${weapon.name}${weapon === unit.weapon ? ' · Equipped' : ''}`,
      icon: (weapon) => weapon,
      describe: (weapon) => {
        const forge = isImbueStone(item) ? '' : forgeStatusLine(weapon);
        // A full weapon that still has sleeping forges takes the stone by waking one.
        const wake = isImbueStone(item) ? '' : forgeWakeNote(weapon, item.forgeStat);
        return stackedLines([
          `Might ${weapon.might} · Hit ${weapon.hit} · Crit ${weapon.crit} · Weight ${weapon.weight}`,
          forge,
          { text: wake, tone: 'note' },
        ]);
      },
      // What the stone does to the chosen weapon (a Silver Whetstone's stat is picked next).
      detail: (weapon) =>
        isImbueStone(item)
          ? null
          : forgeDetail(
              unit,
              weapon,
              item.forgeStat === 'choice' ? null : item.forgeStat,
              item.forgeStat,
            ),
      blocked: (weapon) =>
        unit.inventory.includes(weapon) ? rewardWeaponBlock(item, weapon) : 'Weapon unavailable',
      final: !needsChoice,
      apply: (weapon) => apply(weapon),
      next: (weapon) => {
        const imbue = isImbueStone(item);
        this.pushStep({
          title: weapon.name,
          choices: imbue ? getImbueList(this.scene.gameData.imbues) : REWARD_FORGE_STATS,
          subject: weapon,
          // Each imbue row wears its stone's icon.
          icon: imbue ? (entry) => entry.stone || null : null,
          label: (entry) => (imbue ? entry.name : entry.label),
          describe: (entry) =>
            imbue
              ? entry.description
              : stackedLines([
                  forgeImpactSegments(unit, weapon, entry.key).length
                    ? { node: comparisonFragment(forgeImpactSegments(unit, weapon, entry.key)) }
                    : 'Permanent weapon upgrade.',
                  { text: forgeWakeNote(weapon, entry.key), tone: 'note' },
                ]),
          detail: (entry) => (imbue ? null : forgeDetail(unit, weapon, entry.key, entry.key)),
          blocked: (entry) => (imbue ? '' : forgeStatBlock(weapon, entry.key)),
          final: true,
          apply: (entry) => apply(weapon, imbue ? entry.id : entry.key),
        });
      },
    });
  }
  async apply(command) {
    if (this.busy || !this.visible) return;
    this.busy = true;
    this.root.setAttribute('aria-busy', 'true');
    for (const button of this.root.querySelectorAll('button')) button.disabled = true;
    try {
      const result = await this.controller.applyNativeReward(this.selected, command);
      if (!this.visible) return;
      if (!result.ok) {
        if (this.controller.saveError) {
          this.renderSaveFailure();
          return;
        }
        this.renderStep(result.reason);
        this.root.querySelector('button:not(:disabled)')?.focus();
        return;
      }
      this.steps = [];
      this.hide();
      this.scene.registry.get('audio')?.playSFX('sfx_gold');
      this.scene.finalizeLootPick(this.controller.lootGroup, this.selected);
    } catch (error) {
      if (this.visible) this.renderStep('Could not apply reward. Please try again.');
      console.error('Reward application failed', error);
    } finally {
      this.busy = false;
      this.root?.removeAttribute('aria-busy');
    }
  }
  hide() {
    if (!this.visible) return;
    this.visible = false;
    this.reveal?.skip();
    this.child?.destroy();
    this.child = null;
    popInputScope(this);
    removeOverlay(this.overlayScene, this.overlayToken);
    this.overlayToken = null;
    this.root.remove();
    if (this.previousFocus?.isConnected) this.previousFocus.focus();
  }
  destroy() {
    this.hide();
    this.scene.events.off('shutdown', this.onShutdown);
  }
}
