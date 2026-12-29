import { appendDetailScrollControls } from './DetailScrollControls.js';
import { InputAction } from '../utils/InputActions.js';
import { MenuSurface, element, button } from './MenuSurface.js';
import { blessingCardContent, difficultyBannerContent, giftCardContent } from './choiceContent.js';
import { rungSky } from './itemMoments.js';
import { blessingTerms } from '../engine/BlessingTerms.js';
import { ContextHelp } from './ContextHelp.js';
import { ngPlusRunNote, ngPlusToggleLabel } from './ngPlusModel.js';
import { difficultyRuleBlocks, fillDifficultyTerms } from './difficultyTerms.js';
import { dressLeaveButton } from './leaveButton.js';
import { OmensPicker } from './OmensPicker.js';
import { heatLabel, omensNote } from './omensModel.js';
import {
  blessingTarotCard,
  choiceButton,
  choiceReducedMotion,
  draftRow,
  draftScrollTop,
  fitDraft,
  keepDraftScroll,
  softList,
  watchClippedBoon,
} from './choiceCards.js';

export class RunSetupMenu {
  constructor(scene, kind) {
    this.scene = scene;
    this.kind = kind;
    this.surface = new MenuSurface(
      scene,
      kind === 'blessing' ? 'Choose a blessing' : 'Choose difficulty',
      () => scene._back(),
    );
    // The way out comes first and is steel blue, as on every screen (docs/ui-principles.md).
    const back = this.surface.header.lastChild;
    back.textContent = 'Back';
    this.surface.header.prepend(dressLeaveButton(back));
    this.surface.onKey = (event) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return false;
      if (kind !== 'blessing' && event.key.toLowerCase() === 'm') {
        scene._toggleMetaMode();
        return true;
      }
      return false;
    };
    this.surface.onAction = (action) => {
      if (action === InputAction.DANGER && kind !== 'blessing' && !scene.isTransitioning) {
        scene._toggleMetaMode();
        return true;
      }
      return false;
    };
  }
  render() {
    const s = this.scene,
      blessing = this.kind === 'blessing';
    const oldFocus = this.surface.body.contains(document.activeElement)
      ? document.activeElement.dataset.focus
      : null;
    this.surface.root.classList.add('ch-setup');
    this.surface.root.classList.toggle('is-still', choiceReducedMotion(s));
    const scrollTop = draftScrollTop(this.surface.body);
    const rungsTop = this.surface.body.querySelector('.ch-rungs')?.scrollTop || 0;
    const footer = element('footer', null, 're-footer ch-footer');
    const lead = element('p', null, 'ch-footer-lead');
    const parts = blessing ? this.blessings(lead) : this.difficulties(footer);
    footer.prepend(lead);
    if (blessing) {
      // "No blessing" is a face-down card kept beside the confirm (after the gift, if any).
      const none = s._skipIndex();
      const blank = button(null, () => s._select(none), 're-btn ch-blank');
      blank.append(element('span', null, 'ch-blank-back'), element('span', 'No blessing'));
      blank.dataset.focus = `choice-${none}`;
      blank.setAttribute('aria-pressed', String(s.selectedIndex === none));
      footer.append(blank);
    } else {
      footer.classList.add('ch-run-footer');
      const meta = button(`Army upgrades: ${s._noMetaUpgrades ? 'Off' : 'On'}`, () =>
        s._toggleMetaMode(),
      );
      meta.dataset.focus = 'meta';
      meta.setAttribute('aria-pressed', String(!s._noMetaUpgrades));
      footer.append(meta);
      if (s._ngPlusAvailable?.()) {
        const ngPlus = button(ngPlusToggleLabel(s._ngPlus, s.meta), () => s._toggleNgPlus());
        ngPlus.dataset.focus = 'ngplus';
        ngPlus.setAttribute('aria-pressed', String(s._ngPlus));
        footer.append(ngPlus);
      }
      if (s._omensAvailable?.()) {
        const omens = button(heatLabel(s._omensHeat()), () => this.openOmens());
        omens.dataset.focus = 'omens';
        omens.setAttribute('aria-haspopup', 'dialog');
        footer.append(omens);
      }
    }
    const chosen = blessing ? null : s.modes[s.selectedIndex];
    const confirm = button('Confirm', () => s._confirm(), 're-btn re-btn--primary');
    confirm.dataset.focus = 'confirm';
    confirm.disabled = !!chosen?.locked || s.isTransitioning;
    footer.append(confirm);
    this.surface.body.replaceChildren(...parts, footer);
    if (blessing) this.watchLeadBoon();
    if (blessing) keepDraftScroll(parts[0], scrollTop);
    else parts[0].scrollTop = rungsTop;
    this.fitStop?.();
    this.fitStop = fitDraft(this.surface.body, '.ch-banner-name, .ch-tarot-name', { min: 10 });
    if (!this.initialFocusSet) {
      confirm.focus();
      this.initialFocusSet = true;
    } else if (oldFocus)
      this.surface.body.querySelector(`[data-focus="${oldFocus}"]`)?.focus({ preventScroll: true });
  }
  /**
   * The whole of a price's terms in a help dialog: the footer's ⓘ (the chosen card) and a
   * press-and-hold on any priced card open it, so a touch player reads every word the
   * footer's three lines may cut. One at a time, never during a transition.
   */
  openPriceHelp(content, terms) {
    if (this.help || this.scene.isTransitioning || !terms.length) return;
    this.help = new ContextHelp(
      this.scene,
      this.surface.root,
      `${content.name}: ${content.gift ? 'the catch' : 'the price'}`,
      [
        // A gift says what it gives first: the catch is only half of the bargain.
        ...(content.gift && content.boon ? [{ lead: `Gives: ${content.boon}` }] : []),
        { lead: `${content.costLabel}: ${content.cost}` },
        { points: terms },
      ],
      () => {
        this.help = null;
      },
    );
  }
  priceHelpEnabled() {
    return !this.help && !this.scene.isTransitioning;
  }
  /**
   * Shrine blessings as tarot: tier numeral, the Hollow Sun, boon and cost. A start gift
   * (StartGifts.js) is the fourth card, after the blessings: its sun holds its icon and its foot
   * is the catch.
   */
  blessings(lead) {
    const s = this.scene;
    const gift = s.gift ? giftCardContent(s.gift) : null;
    const row = draftRow(s.options.length + (gift ? 1 : 0), 'ch-tarots');
    const termsOf = (content) =>
      content?.cost
        ? blessingTerms([content.cost], {
            burdens: s.gameData?.events?.burdens,
            difficultyId: s.difficultyId,
            pact: content.pact,
          })
        : [];
    s.options.forEach((option, i) => {
      const content = blessingCardContent(option);
      const terms = termsOf(content);
      const card = blessingTarotCard(content, {
        selected: i === s.selectedIndex,
        onSelect: () => s._select(i),
        terms,
        onHold: () => this.openPriceHelp(content, terms),
        holdEnabled: () => this.priceHelpEnabled(),
      });
      card.dataset.focus = `choice-${i}`;
      row.append(card);
    });
    if (gift) {
      const index = s.options.length;
      const terms = termsOf(gift);
      const card = blessingTarotCard(gift, {
        selected: index === s.selectedIndex,
        onSelect: () => s._select(index),
        terms,
        onHold: () => this.openPriceHelp(gift, terms),
        holdEnabled: () => this.priceHelpEnabled(),
      });
      card.dataset.focus = `choice-${index}`;
      card.dataset.gift = gift.id;
      row.append(card);
    }
    const chosenIndex = gift && s.selectedIndex === s.options.length ? s.options.length : null;
    const chosen = chosenIndex !== null ? gift : blessingCardContent(s.options[s.selectedIndex]);
    // The chosen card's boon, said again ahead of the terms: always for a gift ("Gives: ..."),
    // whose card may be the narrowest of four; for a blessing only while its card's lines are
    // clipped (a short landscape phone: watchLeadBoon), so a boon is never unread.
    const boonLine = chosen?.boon ? element('span', null, 'ch-lead-boon') : null;
    if (boonLine) {
      boonLine.append(element('b', `${chosen.gift ? 'Gives' : 'Boon'}:`), ` ${chosen.boon} `);
      boonLine.hidden = !chosen.gift;
    }
    this.leadBoon = boonLine
      ? { node: boonLine, always: Boolean(chosen.gift), index: chosenIndex ?? s.selectedIndex }
      : null;
    // A price that names a burden, shadow or Vision says what it means in place of the lore
    // (the card already says "Pact").
    const allTerms = termsOf(chosen);
    const chosenTerms = allTerms.filter((t) => t.term !== 'Pact');
    if (chosenTerms.length) {
      const terms = element('span', null, 'ch-term');
      if (boonLine) terms.append(boonLine);
      for (const t of chosenTerms) terms.append(element('b', `${t.term}:`), ` ${t.text} `);
      // The words themselves open the whole price (a tap, Enter or a click): outside the
      // cards (a card is a button, and buttons can't nest), and no wider than the text,
      // so a short phone's list keeps its room.
      const open = button(null, () => this.openPriceHelp(chosen, allTerms), 'ch-term-open');
      open.setAttribute('aria-label', `About ${chosen.name}'s ${chosen.gift ? 'catch' : 'price'}`);
      open.dataset.focus = 'price-info';
      open.append(terms);
      lead.append(open);
    } else {
      // No terms: the boon (when shown) takes the lore's place.
      if (boonLine) lead.append(boonLine);
      lead.append(
        element(
          'span',
          chosen?.lore || 'Begin without a blessing or its cost.',
          chosen?.lore ? 'ch-lore' : '',
        ),
      );
    }
    return [row];
  }
  /**
   * Show the chosen blessing's boon in the footer while its card's lines are clipped
   * (`watchClippedBoon`). A gift's is always shown.
   */
  watchLeadBoon() {
    this.leadBoonStop?.();
    this.leadBoonStop = null;
    const lead = this.leadBoon;
    if (!lead || lead.always) return;
    const lines = this.surface.body.querySelector(
      `.ch-tarot[data-focus="choice-${lead.index}"] .ch-lines`,
    );
    if (!lines) return;
    this.leadBoonStop = watchClippedBoon(lines, lead.node);
  }
  /** The rung's rules past the numbers on its terms, in a window of their own. */
  openRules(content) {
    if (this.help || this.scene.isTransitioning || !content.moreCount) return;
    this.help = new ContextHelp(
      this.scene,
      this.surface.root,
      `${content.name}: more rules`,
      difficultyRuleBlocks(content),
      () => {
        this.help = null;
      },
    );
  }
  /** Difficulty as hanging banners, the chosen mode's terms read beneath. */
  difficulties(footer) {
    const s = this.scene;
    const row = draftRow(s.modes.length, 'ch-banners');
    s.modes.forEach((mode, i) => {
      const content = difficultyBannerContent(mode, i);
      const card = choiceButton(
        content.name,
        () => {
          s.selectedIndex = i;
          s._draw();
        },
        'ch-card ch-banner',
      );
      card.dataset.focus = `choice-${i}`;
      card.dataset.mode = content.id;
      card.dataset.locked = String(content.locked);
      card.setAttribute('aria-pressed', String(i === s.selectedIndex));
      card.setAttribute(
        'aria-label',
        [content.name, content.locked ? `Locked · ${content.lockReason}` : '']
          .filter(Boolean)
          .join(' · '),
      );
      const plate = element('span', null, 'ch-plate');
      // One horizon for every rung, the dark further across its sun on each.
      const sky = rungSky(content.id);
      if (sky) {
        card.classList.add('has-sky');
        plate.append(sky);
      }
      const threads = element('span', null, 'ch-threads');
      threads.setAttribute('aria-hidden', 'true');
      for (let n = 0; n < content.rank; n++) threads.append(element('i'));
      plate.append(threads, element('strong', content.name, 'ch-banner-name'));
      if (content.tagline) plate.append(element('span', content.tagline, 'ch-banner-tag'));
      // A locked rung says how to open it instead; what it pays is in the terms below.
      if (content.locked) plate.append(element('span', content.lockReason, 'ch-lock'));
      else if (content.reward) plate.append(element('span', content.reward, 'ch-banner-reward'));
      card.append(plate);
      row.append(card);
    });
    const chosen = difficultyBannerContent(s.modes[s.selectedIndex], s.selectedIndex);
    // The terms scroll when the screen is short; their edges fade while there is more.
    const detail = softList(element('article', null, 're-card re-scroll ch-banner-detail'));
    detail.setAttribute('aria-label', `${chosen.name}: the terms`);
    fillDifficultyTerms(detail, chosen, () => this.openRules(chosen));
    // Said only when the upgrades being off changes who leads: Home Base shows the pair.
    const pair = s._noMetaUpgrades ? s.meta?.getLordSelection?.() : null;
    if (pair && (pair.commander !== 'Edric' || pair.partner !== 'Sera'))
      detail.append(element('p', 'Edric leads with Sera while army upgrades are off.', 're-note'));
    if (s._ngPlusAvailable?.() && s._ngPlus)
      detail.append(element('p', ngPlusRunNote(s.meta, s.gameData), 're-note'));
    const omensLine = s._omensAvailable?.() ? omensNote(s.gameData, s._omenRanks()) : '';
    if (omensLine) detail.append(element('p', omensLine, 're-note'));
    this.detailScroll?.destroy();
    this.detailScroll = appendDetailScrollControls(footer, detail);
    const rungs = softList(element('div', null, 'ch-rungs'));
    rungs.append(row, detail);
    return [rungs];
  }
  /** The Omens picker over this menu; closing it redraws the menu with the choice kept. */
  openOmens() {
    const s = this.scene;
    if (this.omensPicker || s.isTransitioning || !s._omensAvailable?.()) return;
    this.omensPicker = new OmensPicker(s, this.surface.root, {
      gameData: s.gameData,
      best: s._omensBest(),
      startVision: s._startVision?.() ?? null,
      getRanks: () => s._omenRanks(),
      onChange: (ranks) => s._setOmens(ranks),
      onClose: () => {
        this.omensPicker = null;
        this.initialFocusSet = true;
        s._draw();
        this.surface.body.querySelector('[data-focus="omens"]')?.focus();
      },
    });
  }
  destroy() {
    this.omensPicker?.destroy();
    this.omensPicker = null;
    this.leadBoonStop?.();
    this.leadBoonStop = null;
    this.fitStop?.();
    this.detailScroll?.destroy();
    this.detailScroll = null;
    this.help?.destroy();
    this.help = null;
    this.surface.destroy();
  }
}
