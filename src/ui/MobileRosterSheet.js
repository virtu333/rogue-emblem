import { terrainAsSeen } from '../art/placeLooks.js';
import { staffRunOptions } from '../engine/StaffBlessings.js';
import {
  REVIVAL_STONE_DESCRIPTION,
  healthBarsBadge,
  revivalStonesLine,
} from '../engine/RevivalStones.js';
import { skipsClassProgression } from '../engine/SpecialCharacterPolicy.js';
import { rosterDeploySlots } from '../engine/BattleDeployCount.js';
import { saveServiceRun } from './serviceSave.js';
import { appendItemArtDetails } from './ItemArtDetails.js';
import { itemUsageText, usedItemText } from '../engine/ItemUsage.js';
import { goldPouchValue } from '../engine/GoldPouch.js';
import {
  statusDescriptions,
  statusStaffInfo,
  carriedItemInfo,
  TERRAIN_DEFENSE_LABEL,
} from '../engine/BattleInformation.js';
import { entityReachInfo } from '../engine/EntityReach.js';
import { guardianCardLines } from '../engine/IronGuardian.js';
import { classChangePreview } from './classChangeDisplay.js';
import {
  formatWeaponArtEffects,
  weaponArtCostText,
  weaponArtUsesText,
  weaponArtRankText,
} from './weaponArtDisplay.js';
import { bindCancelablePress } from '../utils/cancelablePress.js';
import { ignoreRepeatedActivation } from '../utils/domInputBoundary.js';
import { DOM_UI_DEPTHS } from '../utils/uiDepths.js';
import { formatPerkMods, MASTERY_HELP, rankRequirementText } from './rosterDisplay.js';
import { dressLeaveButton } from './leaveButton.js';
import { ContextHelp, helpPreview } from './ContextHelp.js';
import {
  ABILITIES_HELP,
  attributesHelp,
  BENCH_HELP,
  combatBaselineHelp,
  CONDITIONS_HELP,
  convoyHelp,
  DEEDS_HELP,
  SCROLLS_HELP,
  TEMPERAMENT_HELP,
  WEAPON_ARTS_HELP,
} from './helpTopics.js';
import { attachInfo, holdTip } from './infoAffordance.js';
import { decorateDisclosure } from './disclosure.js';
import { getForgeDisplayInfo } from '../engine/ForgeSystem.js';
import { isWorn, wearCount, wearLine } from '../engine/WeaponWear.js';
import { composeWeaponName, itemDisplayName, stripItemNameSuffix } from '../utils/itemNames.js';
import {
  accessorySkillAlreadyKnown,
  hasAccessorySkill,
  lentSkillLine,
} from '../engine/AccessorySkillNames.js';
import { getImbueDisplayInfo } from '../engine/ImbueSystem.js';
import { getEffectiveStaffRange } from '../engine/Combat.js';
import {
  getMasteryProgress,
  getMasteryThreshold,
  isMastered,
  getMasteryPerk,
} from '../engine/MasterySystem.js';
import { traitLines, markLine } from './traitContent.js';
import { calculateAvoid } from '../engine/Combat.js';
import { rosterArtBlock, bindRosterArt } from '../engine/RosterArtCommands.js';
import { CONSUMABLE_MAX, INVENTORY_MAX } from '../utils/constants.js';
import {
  ABILITY_SLOT,
  OATH_SLOT,
  SKILL_SLOT,
  allSlotsPhrase,
  benchArrivalPhrase,
  equippedOfKind,
  slotCapOf,
  slotKindOf,
  slotTitleOf,
  slotsFullFor,
} from '../engine/SkillSlots.js';
import { teachScrollBlock, teachRosterScroll } from '../engine/RosterTransfers.js';
import {
  CONVOY_HOLDER,
  applyReorder,
  applyTrade,
  bagCapacity,
  bagItems,
  planReorder,
  planTrade,
  unitHolder,
} from '../engine/ItemTrade.js';
import { TradeMenu } from './TradeMenu.js';
import { commitMessage, reorderMessage, tradeWarningText } from './tradeMenuModel.js';
import {
  partnerHolder,
  partnerLabel,
  rosterTradePartners,
  tradeBagFor,
  tradePartnerItemText,
  tradePartnerText,
} from './rosterTradeChoices.js';
import {
  benchedSkillsNote,
  benchedSkillsOf,
  inventoryDisplayOrder,
} from '../engine/UnitManager.js';
import { weaponComparisonRows } from './equipmentComparison.js';
import { itemKeywordRow } from './itemKeywordChips.js';
import { isCombatWeapon, weaponUsesShort } from '../engine/ItemKeywords.js';
import { skillKindText, weaponRuleText, weaponStatRows } from './referenceDetailModel.js';
import { comparisonCard } from './comparisonCard.js';
import { forgeCard } from './forgeCard.js';
import { namedRule, statTiles } from './referenceDetail.js';
import { weaponArtCard } from './weaponArtCard.js';
import { getStaticCombatStats } from '../engine/Combat.js';
import {
  getWeaponArtIds,
  getWeaponArtBindings,
  canUseWeaponArt,
  getEffectiveWeaponArtHpCost,
  getEffectiveWeaponArtMapLimit,
  isWeaponArtCompatibleWithWeapon,
  weaponArtRunOptions,
} from '../engine/WeaponArtSystem.js';
import { ChoicePicker } from './ChoicePicker.js';
import { applyRosterClassChange, rosterClassChangeBlock } from '../engine/RosterCommands.js';
import {
  resolvePromotionTargets,
  getReclassTargets,
  getSkillDisplayNames,
} from '../engine/UnitManager.js';
import { unitPortrait } from './unitPortrait.js';
import {
  masteryTrackElement,
  numberTiles,
  proficiencyChipsElement,
  rosterHero,
} from './rosterHero.js';
import { combatTiles, masteryTrack, proficiencyChips } from './rosterHeroModel.js';
import { choiceReducedMotion } from './choiceCards.js';
import { PromotionPathChooser } from './PromotionPathChooser.js';
import { promotionPathContent, projectUnit } from './growthContent.js';
import { growthCeremonies } from './GrowthCeremonyController.js';
import {
  chooseTitle,
  deedsForDisplay,
  deedTallyText,
  epithetText,
  oathOptionsInOrder,
  pledgeOath,
  promotionOathCandidates,
  TITLE_NONE,
  unitDisplayName,
} from '../engine/DeedSystem.js';
import {
  benchSkill,
  benchSkillBlock,
  equipSkill,
  lockedSkillIds,
  markBenchSeen,
  swapCandidatesFor,
  unseenBenchedSkills,
} from '../engine/SkillLoadout.js';
import { actLabel } from './ceremonyContent.js';
import { fitText } from './ceremonyDom.js';
import { createHealthBar } from './healthBar.js';
import { createXpBar, createXpRow, xpBarFacts } from './xpBar.js';
import { rosterOverviewModel } from './rosterOverviewModel.js';
import { getDisplayLevel } from '../engine/UnitManager.js';
import {
  rosterItemAction,
  rosterItemBlock,
  rosterItemWarnings,
  rosterAccessoryAction,
} from '../engine/RosterInventory.js';
import { getStaffRemainingUses, getStaffMaxUses } from '../engine/Combat.js';
import { getConsumableDescription, formatUses } from '../utils/consumableText.js';
import { formatAccessoryDetail, geminiSetText } from '../utils/accessoryText.js';
import { pushInputScope, popInputScope, hasInputFocus } from '../utils/inputFocus.js';
import { InputAction } from '../utils/InputActions.js';
import { hasDOMHost, DOM_INPUT_EVENTS } from '../utils/domUI.js';
import { unitTemperament } from './unitVoiceDisplay.js';
import { itemIcon } from './itemIcons.js';
import { LEVEL_UP_CUE_WAIT_MS, playCue } from './ceremonyMusic.js';
import { portraitListLayout } from './portraitListLayout.js';
import { PrologueRosterCoach, rosterTradeEvents } from './PrologueRosterCoach.js';
import { unarmedConvoyLine } from '../data/prologueContent.js';
import { canEquip } from '../engine/UnitManager.js';
import { isPrologueRun } from '../engine/ScriptedBattle.js';
import { markMenuEntering } from './menuMotion.js';

// Movement between pointerdown and click that still counts as a tap, for touch
// and pen. Mice hold a line far tighter, so they keep the original 10px.
const DRAG_SLOP_TOUCH = 24;

export function canShowMobileRoster() {
  return hasDOMHost();
}
// Scroll the portrait unit strip just enough to show the selected card whole.
function revealInStrip(strip, card) {
  if (!card) return;
  const fade = 28; // the strip's right padding, under its fade-out edge
  const box = strip.getBoundingClientRect();
  const rect = card.getBoundingClientRect();
  const left = rect.left - box.left - strip.clientLeft + strip.scrollLeft;
  const right = left + rect.width;
  if (left < strip.scrollLeft) strip.scrollLeft = left;
  else if (right > strip.scrollLeft + strip.clientWidth - fade)
    strip.scrollLeft = right - strip.clientWidth + fade;
}
function el(tag, text, cls) {
  const node = document.createElement(tag);
  if (text != null) node.textContent = text;
  if (cls) node.className = cls;
  return node;
}

// One presentation for read-only battle inspection and between-battle management.
export class MobileRosterSheet {
  constructor({
    scene,
    units,
    index = 0,
    gameData,
    run = null,
    onClose,
    terrainForUnit = null,
    persist = null,
    tips = true,
    closeLabel = 'Close',
    // The Roster's first page (rosterOverviewModel): every unit as a small card; a
    // card opens that unit's detail and Back returns to it. Off for sheets opened on
    // one unit to inspect it (battle inspection, a draft's details, the fallen).
    overview = false,
    startInDetail = false,
    // Where the caller knows the formation (the formation's Roster): marks each card
    // Deployed or Benched.
    isDeployed = null,
  }) {
    Object.assign(this, {
      closeLabel,
      hasOverview: Boolean(overview),
      isDeployed,
      tips,
      persist,
      scene,
      units,
      index,
      gameData,
      run,
      onClose,
      terrainForUnit,
    });
    // The comparisons fold and unfold together, as the forges do, and the next hero's the same.
    this.folds = { folds: new Set(), page: () => this.body };
    this.tab = 'stats';
    this.view = overview && !startInDetail && units?.length ? 'overview' : 'detail';
    this.previousFocus = document.activeElement;
    this.root = el('section', null, 'mr-sheet');
    this.endEntering = markMenuEntering(this.root);
    this.root.style.zIndex = DOM_UI_DEPTHS.MENU;
    this.root.setAttribute('role', 'dialog');
    this.root.setAttribute('aria-modal', 'true');
    this.root.setAttribute('aria-label', run ? 'Manage roster' : 'Inspect roster');
    this.root.tabIndex = -1;
    for (const type of DOM_INPUT_EVENTS)
      this.root.addEventListener(type, (e) => e.stopPropagation());
    this.root.addEventListener('keydown', (e) => {
      if (ignoreRepeatedActivation(e)) return;
      e.stopPropagation();
      if (e.key === 'Escape') {
        e.preventDefault();
        this.back();
        return;
      }
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (['ArrowLeft', 'ArrowRight'].includes(e.key)) {
        e.preventDefault();
        this.changeTab(e.key === 'ArrowLeft' ? -1 : 1);
      } else if (['ArrowUp', 'ArrowDown'].includes(e.key)) {
        e.preventDefault();
        this.moveWithinList(e.key === 'ArrowUp' ? -1 : 1);
      } else if (e.key === 'Tab') {
        e.preventDefault();
        this.moveFocus(e.shiftKey ? -1 : 1);
      } else if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        this.activateFocused();
      }
    });
    document.getElementById('game-wrapper').append(this.root);
    pushInputScope(this, (action, payload) => {
      if (action === InputAction.NAVIGATE) {
        if (payload?.dx) this.changeTab(payload.dx);
        else this.moveWithinList(payload?.dy || 1);
      }
      if (action === InputAction.CONFIRM) this.activateFocused();
      if (action === InputAction.CANCEL) this.back();
      if ([InputAction.PAUSE, InputAction.ROSTER].includes(action)) this.onClose();
      if (
        [InputAction.PREV_UNIT, InputAction.NEXT_UNIT].includes(action) &&
        this.units.length &&
        this.view === 'detail'
      ) {
        this.index =
          (this.index + (action === InputAction.NEXT_UNIT ? 1 : -1) + this.units.length) %
          this.units.length;
        this.tab = 'stats';
        this.render();
      }
    });
    this.shutdown = () => this.destroy();
    scene.events.once('shutdown', this.shutdown);
    // The prologue's roster lesson (row 2), when it is live: a goal strip, never a gate.
    this.lesson = PrologueRosterCoach.attach(this);
    this.render();
    if (this.view === 'overview') this.focusOverviewCard();
    else this.root.querySelector('.mr-tabs [aria-pressed="true"]')?.focus();
  }
  /** Open one unit's detail from the overview (its Stats first). */
  openUnit(index) {
    if (this.destroyed || !this.units[index]) return;
    this.index = index;
    this.tab = 'stats';
    this.view = 'detail';
    this.render();
    this.root.querySelector('.mr-tabs [aria-pressed="true"]')?.focus({ preventScroll: true });
  }
  /** Back: from a unit's detail to the overview when the sheet has one, else close. */
  back() {
    if (this.destroyed) return;
    if (this.view === 'detail' && this.hasOverview && this.units.length) {
      this.view = 'overview';
      this.render();
      this.focusOverviewCard();
      return;
    }
    this.onClose();
  }
  focusOverviewCard() {
    const cards = [...this.root.querySelectorAll('button.mr-ov-card')];
    const card = cards.find((c) => c.dataset.index === String(this.index)) || cards[0];
    card?.focus({ preventScroll: true });
    card?.scrollIntoView?.({ block: 'nearest' });
  }
  /** Arrow keys and the d-pad on the overview: move through the grid by row and column. */
  moveInGrid(dx, dy) {
    const cards = [...this.root.querySelectorAll('button.mr-ov-card')];
    if (!cards.length) return;
    const at = cards.indexOf(document.activeElement);
    if (at < 0) {
      this.focusOverviewCard();
      return;
    }
    const top = cards[0].offsetTop;
    const columns = Math.max(1, cards.filter((c) => c.offsetTop === top).length);
    const step = Math.sign(dx) + Math.sign(dy) * columns;
    const next = Math.max(0, Math.min(cards.length - 1, at + step));
    cards[next].focus();
    cards[next].scrollIntoView?.({ block: 'nearest' });
  }
  changeTab(delta) {
    if (this.view === 'overview') return this.moveInGrid(delta, 0);
    const tabs = [...this.root.querySelectorAll('.mr-tabs button')];
    const index = tabs.findIndex((b) => b.getAttribute('aria-pressed') === 'true');
    tabs[(index + Math.sign(delta) + tabs.length) % tabs.length]?.click();
    this.root.querySelector('.mr-tabs [aria-pressed="true"]')?.focus();
  }
  moveWithinList(delta) {
    if (this.view === 'overview') return this.moveInGrid(0, delta);
    const active = document.activeElement;
    const region = active?.closest('.mr-units') || this.root.querySelector('.mr-content');
    const items = this.controls().filter((el) => region?.contains(el));
    if (!items.length) return;
    const index = items.indexOf(active);
    items[
      index < 0
        ? delta < 0
          ? items.length - 1
          : 0
        : (index + Math.sign(delta) + items.length) % items.length
    ]?.focus();
  }
  controls() {
    return [...this.root.querySelectorAll('button:not(:disabled), summary, select')].filter(
      (node) => node.getClientRects().length > 0,
    );
  }
  moveFocus(delta) {
    const controls = this.controls();
    const index = controls.indexOf(document.activeElement);
    controls[(index + delta + controls.length) % controls.length]?.focus();
  }
  activateFocused() {
    const active = document.activeElement;
    if (this.controls().includes(active)) active.click();
  }
  button(label, action, reason = '') {
    const b = el('button', label);
    b.type = 'button';
    b.disabled = !!reason;
    if (reason) b.title = reason;
    bindCancelablePress(b, action, {
      enabled: () => !this.destroyed && hasInputFocus(this),
      context: () => `${this.view}:${this.index}:${this.tab}`,
      threshold: (event) => (event.pointerType === 'mouse' ? 10 : DRAG_SLOP_TOUCH),
    });
    return b;
  }
  /** The way out: steel blue with an arrow, so it never reads as a command. */
  leaveButton(label, action) {
    const b = dressLeaveButton(this.button(label, action));
    b.classList.add('mr-leave');
    return b;
  }
  portrait(unit, className) {
    return unitPortrait(this.scene, this.gameData, unit, className);
  }
  /** Proficiencies as weapon chips ("None" when the unit has none). */
  proficiencyCard(unit) {
    const chips = proficiencyChips(unit);
    const card = this.card('Proficiencies', chips.length ? '' : 'None');
    card.classList.add('mr-prof-card');
    if (chips.length) card.append(proficiencyChipsElement(chips));
    return card;
  }
  /** The hero's face: the full figure on Stats, a small one on the other tabs. */
  heroPortrait(unit, full) {
    if (full) return this.portrait(unit, 'mr-portrait');
    const face = this.portrait(unit, 'mr-portrait-compact');
    const img = face?.tagName === 'PICTURE' ? face.querySelector('img') : face;
    img?.classList.add('mr-portrait');
    return face;
  }
  render(message = '') {
    if (this.destroyed) return;
    this.root.classList.toggle('is-overview', this.view === 'overview');
    if (this.view === 'overview') return this.renderOverview(message);
    // Opening a unit's Skills (between battles) is seeing its bench: the news clears
    // before the list and pip are drawn, and saves. The tab still marks what was new.
    const shown = this.units?.[this.index];
    if (this.tab === 'skills' && this.run && shown) {
      const fresh = unseenBenchedSkills(shown);
      if (fresh.length) this._freshBench = { unit: shown, ids: new Set(fresh) };
      if (markBenchSeen(shown)) this.persistNow();
    }
    const oldScroll = this.root.querySelector('.mr-content')?.scrollTop || 0;
    // Upright, the unit list is a sideways strip; keep its position across renders.
    const oldStrip = this.root.querySelector('.mr-units')?.scrollLeft || 0;
    const focusKey = document.activeElement?.dataset?.focusKey;
    this.root.replaceChildren();
    const head = el('header');
    const title = el('div', null, 'mr-head-title');
    title.append(el('h2', this.run ? 'Roster' : 'Unit details'));
    // How many units the act's battles field (the deploy screen's max).
    const deploy = rosterDeploySlots(this.run);
    if (deploy) {
      const cap = el('span', `Deploy up to ${deploy.slots}`, 'mr-deploy-cap');
      const bonus = deploy.bonus > 0 ? `, ${deploy.bonus} of them from upgrades and blessings` : '';
      cap.title = deploy.capped
        ? `This fight fields up to ${deploy.slots} units${bonus}.`
        : `Battles this act field up to ${deploy.slots} units${bonus}.`;
      title.append(cap);
    }
    head.append(title);
    // From the overview, the detail's way out leads back to the grid.
    if (this.hasOverview) {
      const back = this.leaveButton('Back', () => this.back());
      back.classList.add('mr-back');
      back.title = 'Back to all units';
      head.append(back);
    } else head.append(this.leaveButton(this.closeLabel, this.onClose));
    this.root.append(head);
    const layout = el('div', null, 'mr-layout');
    const nav = el('nav', null, 'mr-units');
    nav.setAttribute('aria-label', 'Units');
    this.units.forEach((unit, index) => {
      const b = this.button('', () => {
        this.index = index;

        this.render();
      });
      b.classList.add('mr-unit-card');
      const face = this.portrait(unit, 'mr-strip-face');
      (face?.tagName === 'PICTURE' ? face.querySelector('img') : face)?.classList.add(
        'mr-unit-face',
      );
      if (face) b.append(face);
      const info = el('span', null, 'mr-unit-info');
      // Level rides the name row: the class/HP line already wraps at this column
      // width for longer class names, and another token would wrap it more often.
      const nameRow = el('span', null, 'mr-unit-name');
      nameRow.append(el('strong', unit.name), el('em', `Lv ${getDisplayLevel(unit)}`));
      info.append(nameRow);
      const epithet = epithetText(unit);
      if (epithet) {
        const line = el('span', epithet, 're-epithet mr-unit-epithet');
        line.title = unitDisplayName(unit, { epithet: true });
        info.append(line);
      }
      // Class on its own line (ellipsized, full name in the label); HP numbers ride
      // the health bar so neither wraps in the narrow list column.
      const classLine = el('span', unit.className, 'mr-unit-class');
      classLine.title = unit.className;
      // A 2px EXP line rides under the HP bar (player units only), so who is near a
      // level reads at a glance (docs/specs/exp-bars.md §3.1).
      const hpRow = el('span', null, 'mr-unit-hp');
      const bars = el('span', null, 'mr-unit-bars');
      bars.append(createHealthBar(unit));
      const xpLine = createXpBar(unit, this.xpOptions());
      if (xpLine) {
        xpLine.classList.add('is-line');
        xpLine.setAttribute('aria-hidden', 'true');
        bars.append(xpLine);
      }
      hpRow.append(bars, el('small', `${unit.currentHP}/${unit.stats.HP}`));
      info.append(classLine, hpRow);
      // A skill that arrived with every slot full waits on the bench: the list says so
      // until the player has seen it on Skills.
      const benchNews = Boolean(this.run && unseenBenchedSkills(unit).length);
      if (benchNews) info.append(el('span', 'New skill benched', 'mr-unit-flag'));
      const convoyWeapon = this.convoyWeaponFor(unit);
      if (convoyWeapon)
        info.append(el('span', unarmedConvoyLine(convoyWeapon.type), 'mr-unit-flag'));
      const xpLabel = xpLine ? `, ${xpBarFacts(unit, this.xpOptions()).text}` : '';
      b.setAttribute(
        'aria-label',
        `${unit.name}, Level ${getDisplayLevel(unit)} ${unit.className}, HP ${unit.currentHP} of ${unit.stats.HP}${xpLabel}${benchNews ? ', new skill benched' : ''}`,
      );
      b.append(info);
      b.setAttribute('aria-pressed', String(index === this.index));
      nav.append(b);
    });
    if (!this.units.length) nav.append(el('p', 'No units in the roster.'));
    layout.append(nav);
    const pane = el('div', null, 'mr-pane');
    const tabs = el('nav', null, 'mr-tabs');
    tabs.setAttribute('aria-label', 'Roster views');
    for (const [id, label] of [
      ['stats', 'Stats'],
      ['skills', 'Skills'],
      ['gear', 'Equipment'],
      ...(this.run ? [['convoy', 'Convoy']] : []),
    ]) {
      const b = this.button(label, () => {
        this.tab = id;
        this.render();
      });
      b.setAttribute('aria-pressed', String(this.tab === id));
      b.dataset.tab = id;
      tabs.append(b);
    }
    head.insertBefore(tabs, head.lastElementChild);
    const body = el('div', null, 'mr-content');
    this.body = body;
    const unit = this.units[this.index];
    if (unit) {
      // The unit's header: the recruit card's look (rosterHero.js). Stats draws it whole,
      // with the stat bars; the other tabs draw it compact, identity only.
      const full = this.tab === 'stats';
      const epithet = epithetText(unit);
      const hero = rosterHero({
        scene: this.scene,
        unit,
        units: this.units,
        level: getDisplayLevel(unit),
        portrait: this.heroPortrait(unit, full),
        healthBar: createHealthBar(unit),
        // EXP under the HP bar; enemies and NPCs have none (createXpRow returns null).
        xpRow: createXpRow(unit, this.xpOptions()),
        // A boss with Revival Stones: how many health bars it has left, beside its HP.
        badge: healthBarsBadge(unit),
        epithet,
        epithetLabel: epithet ? `Known as ${unitDisplayName(unit, { epithet: true })}` : '',
        compact: !full,
        stats: full,
        still: choiceReducedMotion(this.scene),
      });
      const epithetLine = hero.querySelector('.mr-epithet');
      if (epithetLine) queueMicrotask(() => fitText(epithetLine, { min: 11 }));
      body.append(hero);
      for (const id of unit.affixes || []) {
        const affix = this.gameData.affixes?.affixes?.find((a) => a.id === id);
        this.card(affix?.name || id, affix?.description || '').classList.add('mr-affix-card');
      }
      const stonesLine = revivalStonesLine(unit);
      if (stonesLine) this.card(stonesLine, REVIVAL_STONE_DESCRIPTION);

      this.benchCallout(unit);
      if (this.tab === 'stats') this.stats(unit);
      if (this.tab === 'skills') this.skills(unit);
      if (this.tab === 'gear') this.gear(unit);
    }
    if (this.tab === 'convoy') this.convoy(unit);
    this.lesson?.render(body);
    const status = (this.status ||= el('p', '', 'mr-status'));
    status.setAttribute('aria-live', 'polite');
    status.setAttribute('aria-atomic', 'true');
    status.setAttribute('role', 'status');
    body.append(status);
    pane.append(body);
    layout.append(pane);
    this.root.append(layout);
    queueMicrotask(() => {
      if (!this.destroyed) status.textContent = message;
    });
    [...this.root.querySelectorAll('button')].forEach((b, i) => {
      b.dataset.focusKey = String(i);
    });
    body.scrollTop = oldScroll;
    this.lesson?.point(body);
    nav.scrollLeft = oldStrip;
    if (portraitListLayout()) revealInStrip(nav, nav.querySelector('[aria-pressed="true"]'));
    const focusAfter = this._focusAfterRender;
    this._focusAfterRender = null;
    // A button this greyed (the last Use) takes no focus: the sheet itself keeps the keys then,
    // or Escape and the arrows would go to the screen behind it.
    const target =
      (focusAfter && this.root.querySelector(focusAfter)) ||
      (focusKey && this.root.querySelector(`[data-focus-key="${focusKey}"]`));
    if (target || focusKey) (target && !target.disabled ? target : this.root).focus({ preventScroll: true }); // prettier-ignore
  }
  /** The overview: a header with the count and deploy cap, then every unit as a card. */
  renderOverview(message = '') {
    const oldScroll = this.root.querySelector('.mr-overview')?.scrollTop || 0;
    this.root.replaceChildren();
    const model = rosterOverviewModel({
      units: this.units,
      fallen: this.run ? this.run.fallenUnits : [],
      run: this.run,
      deploy: rosterDeploySlots(this.run),
      isDeployed: this.isDeployed,
      xpOptions: this.xpOptions(),
    });
    const head = el('header');
    const title = el('div', null, 'mr-head-title');
    title.append(el('h2', this.run ? 'Roster' : 'Units'));
    const facts = el('span', null, 'mr-ov-facts');
    facts.append(el('span', model.countText, 'mr-ov-count'));
    if (model.deployText) {
      const cap = el('span', model.deployText, 'mr-deploy-cap');
      cap.title = model.deployTitle;
      facts.append(cap);
    }
    title.append(facts);
    head.append(title, this.leaveButton(this.closeLabel, this.onClose));
    this.root.append(head);
    const body = el('div', null, 'mr-overview');
    this.body = body;
    this.lesson?.render(body);
    const grid = el('nav', null, 'mr-grid');
    grid.setAttribute('aria-label', 'Units');
    for (const card of model.cards) {
      const b = this.button('', () => this.openUnit(card.index));
      b.classList.add('mr-ov-card');
      b.dataset.index = String(card.index);
      b.setAttribute('aria-label', `${card.label}. Open details`);
      this.overviewCardBody(b, card);
      grid.append(b);
    }
    if (!model.cards.length) grid.append(el('p', 'No units in the roster.'));
    body.append(grid);
    if (model.fallen.length) {
      body.append(el('h3', `Fallen · ${model.fallen.length}`, 'mr-section mr-ov-fallen-head'));
      const lost = el('div', null, 'mr-grid mr-grid-fallen');
      lost.setAttribute('role', 'list');
      lost.setAttribute('aria-label', 'Fallen');
      for (const card of model.fallen) {
        const c = el('div', null, 'mr-ov-card is-fallen');
        c.setAttribute('role', 'listitem');
        c.setAttribute('aria-label', card.label);
        this.overviewCardBody(c, card);
        lost.append(c);
      }
      body.append(lost);
    }
    const status = (this.status ||= el('p', '', 'mr-status'));
    status.setAttribute('aria-live', 'polite');
    status.setAttribute('aria-atomic', 'true');
    status.setAttribute('role', 'status');
    body.append(status);
    this.root.append(body);
    queueMicrotask(() => {
      if (!this.destroyed) status.textContent = message;
    });
    [...this.root.querySelectorAll('button')].forEach((b, i) => {
      b.dataset.focusKey = String(i);
    });
    body.scrollTop = oldScroll;
  }
  /** One overview card's face, name and level, class, HP and EXP bars, and equipped weapon. */
  overviewCardBody(card, view) {
    // A unit with no portrait keeps the face's slot, so every card's text lines up.
    card.append(this.portrait(view.unit, 'mr-ov-face') || el('span', null, 'mr-ov-face'));
    const info = el('span', null, 'mr-ov-info');
    const nameRow = el('span', null, 'mr-ov-name');
    nameRow.append(el('strong', view.name), el('em', `Lv ${view.level}`));
    const classLine = el('span', view.className, 'mr-ov-class');
    classLine.title = view.className;
    info.append(nameRow, classLine);
    const hpRow = el('span', null, 'mr-ov-meter');
    hpRow.append(el('span', 'HP', 'mr-ov-meter-label'));
    hpRow.append(
      view.fallen ? el('span', null, 're-health') : createHealthBar(view.unit),
      el('small', `${view.hp.current}/${view.hp.max}`),
    );
    info.append(hpRow);
    if (view.xp) {
      const xpRow = el('span', null, 'mr-ov-meter is-xp');
      const bar = createXpBar(view.unit, this.xpOptions());
      xpRow.append(el('span', 'EXP', 'mr-ov-meter-label'));
      if (bar) xpRow.append(bar);
      xpRow.append(el('small', view.xp.capped ? 'MAX' : String(view.xp.xp)));
      info.append(xpRow);
    }
    // The bottom line: what the unit fights with (the marks ride the card's label).
    const weaponLine = el('span', null, `mr-ov-weapon${view.weapon.item ? '' : ' is-none'}`);
    if (view.weapon.item) weaponLine.append(itemIcon(view.weapon.item, { size: 16, marks: false }));
    const weaponName = el('span', view.weapon.name);
    weaponName.title = view.weapon.name;
    weaponLine.append(weaponName);
    info.append(weaponLine);
    for (const node of info.querySelectorAll('[role="meter"]'))
      node.setAttribute('aria-hidden', 'true');
    card.append(info);
  }
  card(title, description = '', item = null, { keys = null, stats = null } = {}) {
    const c = el('article', null, 'mr-card');
    if (item) {
      // Item cards lead with the item's socketed icon, then what it is and its rules.
      c.classList.add('mr-item-card');
      const head = el('div', null, 'mr-card-head');
      head.append(itemIcon(item, { size: 32 }), el('h4', title));
      c.append(head);
      if (keys) c.append(keys);
    } else c.append(el('h4', title));
    if (stats) c.append(statTiles(stats));
    if (description) c.append(el('p', description, 'mr-does'));
    this.body.append(c);
    return c;
  }
  /** A section with nothing in it: one quiet line. What the section is for is its ⓘ's. */
  empty(text) {
    this.body.append(el('p', text, 'mr-empty'));
  }
  stats(unit) {
    if (unit.specialCharId) {
      const def = this.gameData.specialChars?.find((entry) => entry.id === unit.specialCharId);
      this.card('Biography', def?.bio || '');
    }
    const conditions = statusDescriptions(unit);
    if (conditions.length)
      this.explain(
        this.card('Conditions', conditions.join('\n')),
        'conditions',
        'Conditions',
        CONDITIONS_HELP,
      );
    const reach = entityReachInfo(unit);
    if (reach) this.card('Reach', reach.text);
    const guardian = guardianCardLines(unit, this.scene?._hammerfallState);
    if (guardian.length) this.card('Iron Guardian', guardian.join('\n'));
    const statusStaff = statusStaffInfo(unit);
    if (statusStaff) this.card('Status staff', statusStaff.text);
    const carrying = carriedItemInfo(unit);
    if (carrying) this.card('Carrying', carrying.text);
    const terrain = this.terrainForUnit?.(unit);
    // The attributes and their growths are the hero's stat list; their ⓘ sits in that list's corner.
    const grid = this.body.querySelector('.mr-hero-stats');
    if (grid)
      this.explain(
        grid,
        'attributes',
        'Attributes',
        attributesHelp(unit.faction === 'enemy' ? null : unit.growths),
        'What each attribute does in combat and on the map.',
      );
    const combat = getStaticCombatStats(unit, unit.weapon);
    const avoid = terrain ? calculateAvoid(unit, terrain) : unit.stats.SPD * 2 + unit.stats.LCK;
    const combatCard = this.card('In battle');
    combatCard.classList.add('mr-combat-card');
    combatCard
      .querySelector('h4')
      ?.append(el('span', unit.weapon ? ` with ${unit.weapon.name}` : ' unarmed', 'mr-with'));
    combatCard.append(numberTiles(combatTiles(combat, avoid)));
    this.explain(
      combatCard,
      'combat numbers',
      'In battle',
      combatBaselineHelp(unit, { avoid, onTile: Boolean(terrain) }),
      'Baseline Attack, speed and ratings before a specific enemy, terrain or skills are applied.',
    );
    if (terrain)
      this.card(
        `Terrain: ${terrainAsSeen(this.scene, terrain).name}`,
        unit.moveType === 'Flying'
          ? 'Flying — no terrain defense or avoid bonus.'
          : `${TERRAIN_DEFENSE_LABEL} +${parseInt(terrain.defBonus) || 0} · Avoid +${parseInt(terrain.avoidBonus) || 0}`,
      );
    if (unit.faction !== 'enemy' && !skipsClassProgression(unit)) {
      const mastered = isMastered(unit, this.gameData.classes, this.gameData.traits);
      const perk = getMasteryPerk(unit, this.gameData.classes, this.gameData.traits);
      const progress = getMasteryProgress(unit, this.gameData.classes);
      const threshold = getMasteryThreshold(unit, this.gameData.traits);
      const mastery = this.card(mastered ? 'Class mastered ★' : 'Class mastery');
      mastery.classList.add('mr-mastery-card');
      mastery.append(
        masteryTrackElement(masteryTrack({ progress, threshold, mastered, perk }), {
          perkName: perk?.name || 'No class perk',
          perkText: perk ? `${formatPerkMods(perk.mods)}${mastered ? '' : ' once mastered'}` : '',
        }),
      );
      this.explain(
        mastery,
        'class mastery',
        'Class mastery',
        [
          {
            stats: [
              { label: 'Battles', value: `${progress}/${threshold}` },
              {
                label: mastered ? 'Perk active' : 'Unlocks',
                value: perk?.name || 'None',
                note: perk ? formatPerkMods(perk.mods) : '',
                text: true,
              },
            ],
          },
          ...MASTERY_HELP.slice(1),
          {
            tip: 'Weapon ranks (Proficient, Master) come from the class, not from weapon use.',
          },
        ],
        helpPreview(MASTERY_HELP),
      );
    }
    this.proficiencyCard(unit);
    if (unit.faction !== 'enemy') {
      const traits = traitLines(unit, this.gameData);
      if (traits.length) this.body.append(el('h3', 'Traits', 'mr-section'));
      for (const trait of traits)
        this.card(
          `${trait.legendary ? 'Legendary · ' : trait.special ? 'Special · ' : ''}${trait.name}`,
          trait.text,
        ).classList.add('mr-trait-card', ...(trait.legendary ? ['is-legend'] : []));
      // One Mark line under the traits (docs/specs/phase3.md 3C).
      const mark = markLine(unit, this.gameData);
      if (mark) this.card(`Mark · ${mark.name}`, mark.text).classList.add('mr-mark-card');
      // Flavor only: how this recruit talks (level-ups, promotion, last words).
      const temperament = unit.isLord ? null : unitTemperament(this.scene, unit);
      if (temperament) {
        const card = this.card(`Temperament · ${temperament}`);
        card.classList.add('mr-flavor');
        this.explain(card, 'temperament', 'Temperament', TEMPERAMENT_HELP);
      }
      // Who they are (traits, temperament), then what they have done.
      if (unit.faction === 'player') this.deeds(unit);
    }
  }
  // Deeds & Epithets: the title this unit goes by in full, its other deeds folded
  // under one line until the player opens them, the run's tallies and its Oath (the
  // one it will swear shown, the rest folded the same way). Between battles the player
  // picks the title the unit goes by and, before promotion, which deed's Oath it will
  // swear (saved at once). The folds stay as the player left them while this sheet is
  // open (across units and re-renders) and start closed on the next opening.
  deeds(unit) {
    const list = deedsForDisplay(unit, this.gameData.deeds);
    const heading = el('h3', list.length ? `Deeds · ${list.length}` : 'Deeds');
    this.body.append(heading);
    this.explain(heading, 'deeds', 'Deeds', DEEDS_HELP);
    const tally = deedTallyText(unit);
    if (tally) this.body.append(el('p', `This march: ${tally}`, 'mr-deed-tally'));
    // Choices are run state: only the manage view (between battles) makes them.
    const manage = Boolean(this.run?.roster?.includes(unit));
    const choose = (change, done, after = null) => {
      if (!change()) return;
      after?.();
      this.render(`${done}${this.persistNow()}`);
    };
    const folds = (this.deedFolds ||= { deeds: false, oath: false });
    const fold = (key, label, count, preview, focusClass) => {
      const toggle = this.button(label, () => {
        folds[key] = !folds[key];
        this.render();
      });
      toggle.classList.add(focusClass);
      return decorateDisclosure(toggle, { label, count, preview, expanded: folds[key] });
    };
    if (!list.length) {
      this.deedOath(unit, { manage, choose, folds, fold });
      this.empty('No deeds yet.');
      return;
    }
    const chosenTitle = unit.deeds?.chosenTitle ?? null;
    const title = list.find((deed) => deed.isTitle) || null;
    const titleCard = title ? this.deedCard(title, { manage, choose, unit }) : null;
    if (titleCard) this.body.append(titleCard);
    if (manage) {
      const mode = el(
        'p',
        chosenTitle === TITLE_NONE
          ? 'Title: none. Goes by name alone.'
          : chosenTitle
            ? 'Title: chosen by you.'
            : 'Title: the greatest deed (automatic).',
        'mr-deed-mode',
      );
      if (chosenTitle)
        mode.append(
          this.button('Greatest deed', () =>
            choose(
              () => chooseTitle(unit, null),
              `${unit.name}'s title follows the greatest deed.`,
            ),
          ),
        );
      if (chosenTitle !== TITLE_NONE)
        mode.append(
          this.button('No title', () =>
            choose(() => chooseTitle(unit, TITLE_NONE), `${unit.name} goes by name alone.`),
          ),
        );
      // With a title, how it was picked rides its card; with none, the line stands alone.
      (titleCard || this.body).append(mode);
    }
    // The rest, folded: one line with their titles until the player opens it.
    const rest = list.filter((deed) => deed !== title);
    if (rest.length) {
      const group = el('div', null, 'mr-deed-fold');
      group.append(
        fold(
          'deeds',
          title ? 'Other deeds' : 'Deeds earned',
          rest.length,
          rest.map((deed) => deed.epithet).join(' · '),
          'mr-deed-toggle',
        ),
      );
      if (folds.deeds)
        for (const deed of rest) group.append(this.deedCard(deed, { manage, choose, unit }));
      this.body.append(group);
    }
    this.deedOath(unit, { manage, choose, folds, fold });
  }
  /** One earned deed: its name, title, lore and when; "Use as title" between battles. */
  deedCard(deed, { manage, choose, unit }) {
    const card = el('article', null, `mr-card mr-deed${deed.isTitle ? ' is-title' : ''}`);
    const head = el('h4', deed.name);
    if (deed.isTitle) head.append(el('small', 'Title'));
    card.append(head, el('p', deed.epithet, 're-epithet'));
    if (deed.lore) card.append(el('p', deed.lore, 'mr-deed-lore'));
    const at = deed.awardedAt || {};
    const meta = [actLabel(at.act), Number.isFinite(at.battle) ? `Battle ${at.battle}` : '']
      .filter(Boolean)
      .join(' · ');
    if (meta) card.append(el('p', meta, 'mr-deed-meta'));
    if (manage && !deed.isTitle)
      card.append(
        this.button('Use as title', () =>
          choose(() => chooseTitle(unit, deed.id), `${unit.name} now goes by ${deed.epithet}.`),
        ),
      );
    return card;
  }
  /**
   * The unit's Oath: sworn, the one it will swear, or (with several open) the one it
   * will swear in full and the others folded behind "Change Oath". Picking one pledges
   * it and closes the fold, like a select, with focus back on the toggle.
   */
  deedOath(unit, { manage, choose, folds, fold }) {
    const skillText = (id) => {
      const skill = this.gameData.skills?.find((s) => s.id === id);
      return `${skill?.name || id}${skill?.description ? ` — ${skill.description}` : ''}`;
    };
    const sworn = unit.deeds?.oath;
    if (sworn?.skillId) {
      this.card(
        `${sworn.name || 'Oath'} · sworn${benchedSkillsOf(unit).includes(sworn.skillId) ? ' · on the bench' : ''}`,
        skillText(sworn.skillId),
      );
      return;
    }
    if (unit.tier === 'promoted') return;
    const options = promotionOathCandidates(unit, this.gameData.deeds, this.gameData.skills);
    if (options.length === 1) {
      this.card(`${options[0].name} · sworn at promotion`, skillText(options[0].skillId));
      return;
    }
    if (options.length < 2) return;
    // One Oath per unit: the player picks which deed it swears on.
    const card = this.card('Oath at promotion');
    card.classList.add('mr-oath-choice');
    card.append(
      el('p', `${options[0].name} · ${options[0].skillName}`, 'mr-oath-current'),
      el('p', skillText(options[0].skillId), 'mr-deed-meta'),
      fold(
        'oath',
        manage ? 'Change Oath' : 'Other Oaths',
        options.length - 1,
        '',
        'mr-oath-toggle',
      ),
    );
    if (!folds.oath) return;
    card.append(
      el('p', 'Choose the deed this unit swears on. Only one Oath, ever.', 'mr-oath-help'),
    );
    // A stable order (greatest first); the one it will swear is marked.
    for (const option of oathOptionsInOrder(options)) {
      const chosen = option.deedId === options[0].deedId;
      const b = manage
        ? this.button(`${option.name} · ${option.skillName}`, () => {
            const fold = () => {
              folds.oath = false;
              this._focusAfterRender = '.mr-oath-toggle';
            };
            // The Oath it already swears: nothing to pledge or save, only the list closes.
            if (chosen) {
              fold();
              this.render();
              return;
            }
            choose(
              () => pledgeOath(unit, option.deedId),
              `${unit.name} will swear ${option.name}.`,
              fold,
            );
          })
        : el('p', `${option.name} · ${option.skillName}`);
      b.classList.add('mr-oath-option');
      if (manage) b.setAttribute('aria-pressed', String(chosen));
      else if (chosen) b.classList.add('is-chosen');
      if (option.skillDescription) b.title = option.skillDescription;
      card.append(b);
    }
  }
  /**
   * A skill that arrived with every slot full is on the unit's bench: until the
   * player has looked at Skills, the top of the pane says so on every other tab and
   * takes them there. The first time a save meets one, it also says what the bench
   * is (playtest 2026-09-28: skills used to be lost at the cap).
   */
  benchCallout(unit) {
    if (!this.run || this.tab === 'skills') return;
    const fresh = unseenBenchedSkills(unit);
    if (!fresh.length) return;
    const names = fresh.map((id) => this.gameData.skills?.find((sk) => sk.id === id)?.name || id);
    const box = el('aside', null, 'mr-callout mr-bench-callout');
    box.setAttribute('aria-label', `${unit.name} has a new skill on the bench`);
    box.append(
      el('h4', `New on ${unit.name}'s bench: ${names.join(', ')}`),
      el(
        'p',
        `It arrived with ${benchArrivalPhrase(fresh, this.gameData.skills)} full, so it waits on the bench.`,
      ),
    );
    // Told once per save; it stays up for as long as this sheet is open.
    const hints = this.scene?.registry?.get?.('hints');
    if (this._benchLesson === undefined)
      this._benchLesson = Boolean(hints?.shouldShow?.('roster_skill_benched'));
    if (this._benchLesson)
      box.append(
        el(
          'p',
          'A unit keeps every skill it learns. Between battles you can swap which ones it takes.',
          'mr-callout-lesson',
        ),
      );
    box.append(
      this.button('Go to Skills', () => {
        this.tab = 'skills';
        this.render();
        this.root.querySelector('.mr-bench-new button')?.focus({ preventScroll: true });
      }),
    );
    this.body.append(box);
  }
  /** One skill's card text: its kind and what it does. */
  skillLine(id) {
    const skill = this.gameData.skills?.find((s) => s.id === id);
    return `${skill?.trigger === 'passive-aura' ? 'Passive aura · ' : skill?.trigger === 'passive' ? 'Passive · ' : ''}${skill?.description || ''}`;
  }
  /** A skill's card: its name, when it acts as a tag across from it, and its effect. */
  skillCard(id) {
    const skill = this.gameData.skills?.find((s) => s.id === id);
    const c = this.card(this.skillName(id), skill?.description || '');
    c.classList.add('mr-skill-card');
    // Under Abilities every card is a battle command: the heading has said so.
    const kind = skill?.trigger === 'action' ? '' : skillKindText(skill);
    if (kind) {
      const head = el('div', null, 'mr-card-head');
      const name = c.querySelector('h4');
      name.replaceWith(head);
      head.append(name, el('small', kind, 'mr-skill-kind'));
    }
    return c;
  }
  skillName(id) {
    return this.gameData.skills?.find((s) => s.id === id)?.name || id;
  }
  /**
   * Equip a benched skill; with every slot full the player picks the skill it
   * replaces (that one goes to the bench).
   */
  swapInSkill(unit, id) {
    if (this.picker || this.destroyed) return;
    if (!slotsFullFor(unit, id, this.gameData.skills)) {
      const reason = equipSkill(unit, id, null, this.gameData);
      this.render(reason || `${this.skillName(id)} equipped.${this.persistNow()}`);
      return;
    }
    const locked = lockedSkillIds(unit, this.gameData);
    let message = '';
    this.picker = new ChoicePicker({
      scene: this.scene,
      title: `Equip ${this.skillName(id)} in place of`,
      // Only one of its own kind makes room: a skill a skill slot, an ability an ability slot.
      choices: swapCandidatesFor(unit, id, this.gameData),
      closeLabel: 'Cancel',
      label: (out) => this.skillName(out),
      describe: (out) => this.skillLine(out),
      blocked: (out) => (locked.has(out) ? benchSkillBlock(unit, out, this.gameData) : ''),
      apply: (out) => {
        const reason = equipSkill(unit, id, out, this.gameData);
        if (reason) return { ok: false, reason };
        message = `${this.skillName(id)} in, ${this.skillName(out)} to the bench.${this.persistNow()}`;
        return { ok: true };
      },
      onClose: () => {
        this.picker = null;
        if (!this.destroyed) this.render(message);
      },
    });
  }
  skills(unit) {
    // Marked new until the player leaves this unit's Skills (render clears the news).
    const fresh = this._freshBench?.unit === unit ? this._freshBench.ids : new Set();
    // Loadout choices are run state: only the manage view (between battles) makes them.
    const manage = Boolean(this.run?.roster?.includes(unit));
    const locked = lockedSkillIds(unit, this.gameData);
    // Skills and abilities fill separate slots (SkillSlots.js): one heading each, both always
    // shown with their counts so the free slots read at a glance. A sworn Oath has a slot of
    // its own, shown once one is sworn.
    for (const kind of [SKILL_SLOT, ABILITY_SLOT, OATH_SLOT]) {
      const ids = equippedOfKind(unit, kind, this.gameData.skills);
      if (kind === OATH_SLOT && !ids.length) continue;
      const heading = el(
        'h3',
        `${slotTitleOf(kind)} · ${ids.length}/${slotCapOf(kind)}`,
        kind === SKILL_SLOT ? undefined : 'mr-section',
      );
      this.body.append(heading);
      if (kind === ABILITY_SLOT) this.explain(heading, 'abilities', 'Abilities', ABILITIES_HELP);
      if (!ids.length) this.empty(kind === ABILITY_SLOT ? 'No abilities yet.' : 'No skills yet.');
      for (const id of ids) {
        const c = this.skillCard(id);
        if (!manage) continue;
        if (locked.has(id)) {
          // Where the others have Bench; the reason is the bench's ⓘ and this line's title.
          const note = el('small', 'Always equipped', 'mr-skill-locked');
          note.title = benchSkillBlock(unit, id, this.gameData);
          c.append(note);
        } else
          c.append(
            this.button('Bench', () =>
              this.render(
                benchSkill(unit, id, this.gameData) ||
                  `${this.skillName(id)} to the bench.${this.persistNow()}`,
              ),
            ),
          );
      }
    }
    // An accessory's skill is lent, not learned: it is not in the equipped count above, cannot
    // be benched, and leaves with the ring.
    const lent = lentSkillLine(unit, this.gameData.skills);
    if (lent) {
      this.body.append(el('h3', 'Lent by accessory', 'mr-section'));
      this.card(lent.name, lent.known ? `${lent.label}: the accessory adds nothing.` : lent.text);
    }
    const bench = benchedSkillsOf(unit);
    if (bench.length || manage) {
      const heading = el('h3', `Bench · ${bench.length}`, 'mr-section');
      this.body.append(heading);
      this.explain(heading, 'the bench', 'Bench', BENCH_HELP);
      if (!bench.length) this.empty('Bench is empty.');
    }
    for (const id of bench) {
      const c = this.skillCard(id);
      if (fresh.has(id)) {
        c.classList.add('mr-bench-new');
        c.querySelector('h4')?.append(el('small', 'New', 'mr-new-tag'));
      }
      if (!manage) continue;
      const full = slotsFullFor(unit, id, this.gameData.skills);
      c.append(this.button(full ? 'Swap in…' : 'Equip', () => this.swapInSkill(unit, id)));
    }
    const artsHeading = el('h3', 'Weapon arts', 'mr-section');
    this.body.append(artsHeading);
    let count = 0;
    const artRules = weaponArtRunOptions(this.scene.runManager);
    for (const weapon of inventoryDisplayOrder(unit)) {
      for (const id of getWeaponArtIds(weapon)) {
        const art = this.gameData.weaponArts?.arts?.find((a) => a.id === id);
        const card = this.card(`${art?.name || id} · ${weapon.name}`);
        if (art)
          card.append(
            weaponArtCard(art, {
              weapon,
              titled: false,
              ...this.artTerms(unit, art),
            }),
          );
        // A battle's own units read their art's state now; the run's (managed) units, the
        // Roster opened before turn 1 included, read the between-battles view.
        if (
          art &&
          !manage &&
          this.scene.sys?.settings?.key === 'Battle' &&
          this.scene.turnManager
        ) {
          const check = canUseWeaponArt(unit, weapon, art, {
            turnNumber: this.scene.turnManager?.turnNumber,
            isInitiating: true,
            actorFaction: unit.faction,
            ...artRules,
          });
          card.append(
            el(
              'small',
              `${check.ok ? 'Ready' : (check.reason || 'Unavailable').replaceAll('_', ' ')} · ${weaponArtUsesText(unit, art, this.scene.turnManager.turnNumber, artRules)}`,
            ),
          );
        } else if (art) {
          const prof = unit.proficiencies?.find((p) => p.type === weapon.type);
          const required = art.requiredRank || 'Prof';
          const qualifies =
            prof &&
            ({ Prof: 0, Mast: 1 }[prof.rank || 'Prof'] ?? -1) >=
              ({ Prof: 0, Mast: 1 }[required] ?? 0);
          // Only what stands in the way: an art the unit can use needs no note.
          const block = !isWeaponArtCompatibleWithWeapon(art, weapon)
            ? 'Incompatible weapon type.'
            : qualifies
              ? ''
              : `${rankRequirementText(weapon.type, required)}.`;
          if (block) card.append(el('small', block, 'mr-warn'));
        }
        count++;
      }
    }
    this.explain(artsHeading, 'weapon arts', 'Weapon arts', WEAPON_ARTS_HELP);
    if (!count) this.empty('No weapon arts yet.');
    if (this.run) {
      const scrolls = this.run.scrolls || [];
      const heading = el('h3', `Team scrolls · ${scrolls.length}`);
      this.body.append(heading);
      this.explain(heading, 'scrolls', 'Scrolls', SCROLLS_HELP);
      if (!scrolls.length) this.empty('No scrolls yet.');
      // Skill scrolls, then art scrolls, each under its own name: Blink is a skill.
      const groups = [
        ['Skill scrolls', scrolls.filter((s) => !s.teachesWeaponArtId)],
        ['Weapon art scrolls', scrolls.filter((s) => s.teachesWeaponArtId)],
      ];
      for (const [title, list] of groups) {
        if (!list.length) continue;
        this.body.append(el('h4', `${title} · ${list.length}`, 'mr-scroll-group'));
        for (const scroll of list) {
          // What it teaches; how a scroll is used is its button's and the heading's ⓘ.
          const skill = this.gameData.skills?.find((s) => s.id === scroll.skillId);
          const taught = (this.gameData.weaponArts?.arts || []).find(
            (art) => art.id === scroll.teachesWeaponArtId,
          );
          const card = this.card(scroll.name, skill?.description || '', scroll);
          if (taught) card.append(weaponArtCard(taught));
          else if (skill)
            card
              .querySelector('.mr-card-head')
              .append(el('small', skillKindText(skill), 'mr-skill-kind'));
          card.dataset.scroll = scroll.name;
          this.aboutItem(card, scroll);
          if (!scroll.teachesWeaponArtId)
            card.append(this.button('Teach…', () => this.teachScroll(scroll)));
          else card.append(this.button('Bind to weapon…', () => this.bindArt(scroll)));
        }
      }
    }
  }
  bindArt(scroll) {
    if (this.picker || this.destroyed) return;
    const arts = this.gameData.weaponArts?.arts || [];
    const choices = this.units.flatMap((unit) =>
      inventoryDisplayOrder(unit)
        .map((weapon) => ({ unit, weapon }))
        .filter(({ weapon }) => {
          const reason = rosterArtBlock(this.run, unit, weapon, scroll, arts);
          return !reason || reason === 'Weapon already has this art.';
        }),
    );
    const artDescription = (id, unit) => {
      const art = arts.find((entry) => entry.id === id);
      return art
        ? `${art.name} · ${weaponArtCostText(unit, art, weaponArtRunOptions(this.run))} · ${weaponArtRankText(art)}\n${formatWeaponArtEffects(art)}`
        : id;
    };
    const sourceLabel = (source) =>
      ({ meta_innate: 'From Upgrades', scroll: 'Scroll' })[source] || 'Innate';
    const flow = {
      weapon: null,
      replacement: null,
      bound: false,
      weaponScroll: 0,
      replacementScroll: 0,
    };
    const openStep = (options, onApplied, onBack, scrollKey) => {
      if (this.destroyed) return;
      let committed = false;
      const originalApply = options.apply;
      this.picker = new ChoicePicker({
        scene: this.scene,
        ...options,
        closeLabel: onBack ? 'Back' : 'Close',
        apply: (choice) => {
          const result = originalApply(choice);
          if (result.ok) committed = true;
          return result;
        },
        onClose: () => {
          if (scrollKey === 'replacementScroll') flow.replacement = this.picker?.selected;
          this.picker = null;
          if (this.destroyed) return;
          if (committed) onApplied?.();
          else if (onBack) onBack();
          else this.root.querySelector('button')?.focus();
        },
      });
      const picker = this.picker;
      const list = picker.surface.body.querySelector('.re-choice-list');
      if (scrollKey && list) {
        list.scrollTop = flow[scrollKey];
        // Selection re-renders the list; track scrolling at the stable body.
        picker.surface.body.addEventListener(
          'scroll',
          (event) => {
            if (event.target.classList.contains('re-choice-list'))
              flow[scrollKey] = event.target.scrollTop;
          },
          true,
        );
      }
    };
    const bind = (unit, weapon, replacement = null) => {
      const result = bindRosterArt(this.run, unit, weapon, scroll, arts, replacement);
      if (result.ok) {
        flow.bound = true;
        this.lesson?.observe({ action: 'learn', unit: unit.name, item: scroll.name });
        this.render(`${scroll.name} bound to ${weapon.name}.${this.persistNow()}`);
      }
      return result;
    };
    const showReplacement = () => {
      const { unit, weapon } = flow.weapon;
      const bindings = getWeaponArtBindings(weapon).map((entry, index) => ({ ...entry, index }));
      const previous = flow.replacement;
      openStep(
        {
          title: 'Choose art to replace',
          confirmLabel: 'Replace',
          choices: bindings,
          initialChoice: bindings.find(
            (b) =>
              b.index === previous?.index && b.id === previous.id && b.source === previous.source,
          ),
          label: (b) => arts.find((a) => a.id === b.id)?.name || b.id,
          describe: (b) =>
            `Slot ${b.index + 1} · ${sourceLabel(b.source)}. Uses one ${scroll.name} on Replace. Back uses nothing.`,
          preview: (b) =>
            `REMOVE\n${artDescription(b.id, unit)}\n\nADD\n${artDescription(scroll.teachesWeaponArtId?.trim(), unit)}`,
          blocked: () => rosterArtBlock(this.run, unit, weapon, scroll, arts),
          apply: (choice) => {
            flow.replacement = choice;
            return bind(unit, weapon, choice);
          },
        },
        () => this.root.querySelector('button')?.focus(),
        showWeapons,
        'replacementScroll',
      );
    };
    const showWeapons = () =>
      openStep(
        {
          title: `Choose weapon for ${scroll.name}`,
          choices,
          initialChoice: flow.weapon,
          label: (c) => `${c.unit.name} · ${c.weapon.name}`,
          describe: (c) =>
            `${getWeaponArtBindings(c.weapon).length}/3 art slots. ${getWeaponArtBindings(c.weapon).length < 3 ? `Uses one ${scroll.name} on Confirm. Close uses nothing.` : 'Next: choose an art to replace.'}`,
          preview: (c) => artDescription(scroll.teachesWeaponArtId?.trim(), c.unit),
          blocked: (c) => rosterArtBlock(this.run, c.unit, c.weapon, scroll, arts),
          apply: (choice) => {
            if (flow.weapon !== choice) flow.replacement = null;
            flow.weapon = choice;
            return getWeaponArtBindings(choice.weapon).length < 3
              ? bind(choice.unit, choice.weapon)
              : { ok: true };
          },
        },
        () => {
          if (!flow.bound) showReplacement();
          else {
            flow.replacement = null;
            this.root.querySelector('button')?.focus();
          }
        },
        null,
        'weaponScroll',
      );
    showWeapons();
  }

  /** The unit whose page is open is picked to start with, unless it can't take this. */
  chooseUnit(title, blocked, apply, describe = (unit) => unit.className, confirmLabel) {
    if (this.picker || this.destroyed) return;
    const shown = this.units[this.index];
    this.picker = new ChoicePicker({
      scene: this.scene,
      title,
      choices: this.units,
      label: (unit) => unit.name,
      describe,
      blocked,
      apply,
      initialChoice: shown && !blocked(shown) ? shown : null,
      confirmLabel,
      face: (unit) => this.portrait(unit, 'mr-unit-face'),
      onClose: () => {
        this.picker = null;
        this.root.querySelector('button')?.focus();
      },
    });
  }
  tradeCtx() {
    return { context: 'roster', run: this.run };
  }
  /**
   * Choose a trade partner (other units, then the convoy), then run `open(partner)`
   * once the picker is gone. The picker blocks nobody: the trade menu's rows say
   * why a slot is closed.
   */
  chooseTradePartner(title, partners, describe, open) {
    if (this.picker || this.destroyed || !this.run) return;
    let chosen = null;
    this.picker = new ChoicePicker({
      scene: this.scene,
      title,
      choices: partners,
      label: partnerLabel,
      describe,
      confirmLabel: 'Trade',
      apply: (partner) => {
        chosen = partner;
        return { ok: true };
      },
      onClose: () => {
        this.picker = null;
        if (this.destroyed) return;
        if (chosen) open(chosen);
        else this.root.querySelector('button')?.focus();
      },
    });
  }
  /**
   * Trade… on an item card: pick a partner, then trade. Nothing is held on open (a
   * first tap picks the item); the hidden cursor starts on this item's row.
   */
  tradeItem(source, item) {
    const bag = tradeBagFor(item);
    const ctx = this.tradeCtx();
    this.chooseTradePartner(
      `Trade ${item.name} with…`,
      rosterTradePartners(this.units, source, bag),
      (partner) => tradePartnerItemText(ctx, partner, item),
      (partner) =>
        this.openTrade(source, partnerHolder(partner), {
          cursor: { holder: unitHolder(source), bag, item },
          bag,
        }),
    );
  }
  /** Trade with… in the Equipment heading: pick a partner, open with nothing held. */
  tradeWith(unit) {
    const ctx = this.tradeCtx();
    this.chooseTradePartner(
      `${unit.name}: trade with…`,
      rosterTradePartners(this.units, unit),
      (partner) => tradePartnerText(ctx, partner),
      (partner) => this.openTrade(unit, partnerHolder(partner)),
    );
  }
  /**
   * The trade menu over this sheet. It lives in `picker`, so the sheet's guards and
   * destroy() cover it. Each commit or reorder applies at once and saves the run the
   * moment it lands (the context's persist when given); the sheet re-renders on close.
   */
  openTrade(left, right, { cursor = null, bag = null } = {}) {
    if (this.picker || this.destroyed || !this.run) return;
    const ctx = this.tradeCtx();
    let message = '';
    this.picker = new TradeMenu({
      scene: this.scene,
      ctx,
      left,
      right,
      cursor,
      bag,
      engine: { planTrade, planReorder, bagItems, bagCapacity, unitHolder },
      commit: (from, to) => {
        const moved = from?.item || null;
        const result = applyTrade(ctx, from, to);
        if (!result.ok) return result;
        for (const event of rosterTradeEvents(from, to, moved)) this.lesson?.observe(event);
        const warnings = result.warnings
          .map(tradeWarningText)
          .filter(Boolean)
          .map((text) => ` ${text}.`)
          .join('');
        message = `${commitMessage(from, to, result.kind)}${warnings}${this.persistNow()}`;
        return { ok: true, message };
      },
      // Two items in one unit's bag swap places; a new first weapon is equipped.
      reorder: (from, to) => {
        const result = applyReorder(ctx, from, to);
        if (!result.ok) return result;
        message = `${reorderMessage(from, to, result.equips)}${this.persistNow()}`;
        return { ok: true, message };
      },
      onClose: () => {
        this.picker = null;
        if (!this.destroyed) this.render(message);
      },
    });
  }
  teachScroll(scroll) {
    this.chooseUnit(
      `Teach ${scroll.name}`,
      (unit) => teachScrollBlock(this.run, unit, scroll, this.gameData.skills),
      (unit) => {
        const result = teachRosterScroll(this.run, unit, scroll, this.gameData.skills);
        if (result.ok) {
          const skillName =
            this.gameData.skills.find((s) => s.id === scroll.skillId)?.name || scroll.skillId;
          this.lesson?.observe({ action: 'learn', unit: unit.name, item: scroll.name });
          this.render(
            `${unit.name} learned ${skillName}${result.benched ? ` (on the bench: ${allSlotsPhrase(slotKindOf(scroll.skillId, this.gameData.skills))} are full)` : ''}.${this.persistNow()}`,
          );
          growthCeremonies(this.scene)?.showSealed({
            title: `${unit.name} learned ${skillName}`,
            detail: 'New skill',
            skillId: scroll.skillId,
          });
        }
        return result;
      },
      (unit) => {
        const kind = slotKindOf(scroll.skillId, this.gameData.skills);
        const count = equippedOfKind(unit, kind, this.gameData.skills).length;
        return `${unit.className} · ${count}/${slotCapOf(kind)} ${kind === ABILITY_SLOT ? 'abilities' : 'skills'}`;
      },
      'Teach',
    );
  }
  /**
   * Save a roster change the moment it applies — before any ceremony, and
   * without waiting for the sheet to close, so closing or killing the app
   * cannot drop it. The menu's context decides how (rewards pass their own
   * persist); otherwise the run is saved directly. Management only exists
   * between battles (in battle the sheet is read-only), so the run is never
   * written mid-fight from here. Returns a notice ('' when saved).
   */
  persistNow() {
    if (!this.run) return '';
    try {
      if (typeof this.persist === 'function')
        return this.persist() === false ? ' Save failed.' : '';
      return saveServiceRun(this.scene);
    } catch (error) {
      console.warn('[MobileRosterSheet] roster save failed:', error);
      return ' Save failed.';
    }
  }
  promoteWithSeal(unit, item) {
    if (this.picker || this.destroyed) return;
    const targets = resolvePromotionTargets(unit, this.gameData.classes, this.gameData.lords);
    let rite = null;
    let message = '';
    this.picker = new PromotionPathChooser({
      scene: this.scene,
      unit,
      targets,
      gameData: this.gameData,
      title: `Promote ${unit.name}`,
      closeLabel: 'Close',
      note: `Uses 1 ${item.name || 'Sovereign Seal'}`,
      run: this.run,
      blocked: () => rosterClassChangeBlock(this.run, unit, item, this.gameData),
      apply: (choice) => {
        const content = promotionPathContent(unit, choice, this.gameData, { run: this.run });
        const before = projectUnit(unit);
        const result = applyRosterClassChange(this.run, unit, item, choice, this.gameData);
        if (!result.ok) return result;
        const dropped = getSkillDisplayNames(result.droppedSkills, this.gameData.skills);
        message = `${unit.name} is now ${choice.name}. ${(result.notices || []).join(' ')}${dropped.length ? ` ${benchedSkillsNote(dropped)}` : ''}${this.persistNow()}`;
        rite = { content, before };
        return result;
      },
      onClose: (choice) => {
        this.picker = null;
        const done = () => {
          if (this.destroyed) return;
          if (choice) this.render(message);
          this.root.querySelector('button')?.focus();
        };
        const growth = choice && rite?.content ? growthCeremonies(this.scene) : null;
        if (!growth) {
          if (choice)
            void playCue(this.scene, 'promotion_crown', {
              fallbackSfx: 'sfx_levelup',
              waitMs: LEVEL_UP_CUE_WAIT_MS,
            });
          done();
          return;
        }
        // Rendered underneath first, so the sheet is current when the rite ends.
        done();
        void growth.showPromotionRite({
          unit,
          content: rite.content,
          beforeUnit: rite.before,
          frame: 'screen',
        });
      },
    });
  }
  changeClass(unit, item) {
    if (this.picker || this.destroyed) return;
    if (item.effect === 'promote') return this.promoteWithSeal(unit, item);
    const choices =
      item.effect === 'promote'
        ? resolvePromotionTargets(unit, this.gameData.classes, this.gameData.lords)
        : getReclassTargets(unit, this.gameData.classes, item.subEffect);
    this.picker = new ChoicePicker({
      scene: this.scene,
      title: `${item.effect === 'promote' ? 'Promote' : 'Reclass'} ${unit.name}`,
      choices,
      label: (choice) => choice.name,
      describe: (choice) => choice.description || choice.roleChange || choice.role || '',
      preview: (choice) => classChangePreview(unit, item, choice, this.gameData, this.run),
      blocked: () => rosterClassChangeBlock(this.run, unit, item, this.gameData),
      apply: (choice) => {
        const result = applyRosterClassChange(this.run, unit, item, choice, this.gameData);
        if (result.ok) {
          const dropped = getSkillDisplayNames(result.droppedSkills, this.gameData.skills);
          if (item.effect === 'promote')
            void playCue(this.scene, 'promotion_crown', {
              fallbackSfx: 'sfx_levelup',
              waitMs: LEVEL_UP_CUE_WAIT_MS,
            });
          else this.scene.registry.get('audio')?.playSFX('sfx_confirm');
          this.render(
            `${unit.name} is now ${choice.name}. ${(result.notices || []).join(' ')}${dropped.length ? ` ${benchedSkillsNote(dropped)}` : ''}${this.persistNow()}`,
          );
        }
        return result;
      },
      onClose: () => {
        this.picker = null;
        this.root.querySelector('button')?.focus();
      },
    });
  }
  itemDescription(item, unit) {
    if (item.type === 'Accessory') {
      const detail = formatAccessoryDetail(item, { skills: this.gameData.skills });
      // In battle, a worn Gemini Ring says what its set gives now (the field's partners).
      const field = this.scene?.playerUnits;
      const set =
        item === unit?.accessory && Array.isArray(field) && field.includes(unit)
          ? geminiSetText(unit, field)
          : '';
      return set ? `${detail} · ${set}` : detail;
    }
    if (item.type === 'Consumable')
      return `${getConsumableDescription(item)} · ${formatUses(item)}`;
    if (item.type === 'Staff') return item.special || '';
    // A weapon's numbers stand in tiles (itemCard): what is left to say is its rule.
    return weaponRuleText(item);
  }
  /** The numbers an item's card stands in tiles: a weapon's, a staff's reach and uses. */
  itemStatRows(item, unit) {
    if (isCombatWeapon(item)) return weaponStatRows(item, { uses: weaponUsesShort(item, unit) });
    if (item.type !== 'Staff') return null;
    const rows = ({ min, max }, left, most) => [
      { label: 'Range', value: min === max ? `${max}` : `${min}-${max}` },
      { label: 'Uses', value: `${left}/${most}` },
    ];
    // A foe's status staff casts its own number of times: Magic adds none.
    const foes = item === unit?.statusStaff ? statusStaffInfo(unit) : null;
    if (foes) return rows(foes, foes.uses, item.uses);
    const options = staffRunOptions(this.run, unit);
    return rows(
      getEffectiveStaffRange(item, unit, options),
      getStaffRemainingUses(item, unit, options),
      getStaffMaxUses(item, unit, options),
    );
  }
  /** What an art costs this unit in this run, and its uses a battle (Bloodless Art, a Blood Gem). */
  artTerms(unit, art) {
    if (!unit) return {};
    const rules = weaponArtRunOptions(this.scene.runManager);
    return {
      hpCost: getEffectiveWeaponArtHpCost(unit, art, rules),
      mapLimit: getEffectiveWeaponArtMapLimit(unit, art, rules),
    };
  }
  itemCard(item, unit) {
    const forge = getForgeDisplayInfo(item);
    const forgeLevel = forge.level;
    const displayName = composeWeaponName(stripItemNameSuffix(forge.baseName), {
      forgeLevel,
      wearSteps: wearCount(item),
    });
    // An accessory's card title carries its bound skill; its identity name never changes.
    const c = this.card(
      hasAccessorySkill(item) ? itemDisplayName(item, this.gameData.skills) : displayName,
      this.itemDescription(item, unit),
      item,
      {
        keys: itemKeywordRow(item, { displayName }),
        stats: this.itemStatRows(item, unit),
      },
    );
    const equipped = !!unit && (item === unit.weapon || item === unit.accessory);
    const head = c.querySelector('.mr-card-head');
    if (equipped) head?.append(el('span', 'Equipped', 'mr-equipped'));
    // An imbue is a rule of the weapon, as its own is: it reads as one.
    const imbue = getImbueDisplayInfo(item, this.gameData.imbues);
    if (imbue) c.append(namedRule(imbue.name, imbue.description, 'mr-does'));
    // Wear, by name: a worn weapon says what it lost and that a shop's forge mends it.
    if (isWorn(item)) c.append(el('p', wearLine(item), 'mr-wear'));
    // How much this very item has been used ("Used in 14 strikes · 3 kills").
    const usage = itemUsageText(item);
    if (usage) c.append(el('p', usage, 'mr-usage'));
    // The ring lends a skill the unit already has equipped: it adds nothing.
    if (unit && accessorySkillAlreadyKnown(unit, item))
      c.append(el('p', 'Already known: this unit has the skill, so the accessory adds nothing.'));
    // A weapon's or a staff's rule is under its numbers.
    if (item.special && !isCombatWeapon(item) && item.type !== 'Staff')
      c.append(el('p', item.special));
    if (item.description) c.append(el('p', item.description));
    const forges = forgeCard(item, { ...this.folds, key: 'forges' });
    if (forges) c.append(forges);
    appendItemArtDetails(c, item, this.gameData.weaponArts?.arts || [], {
      openHelp: (title, blocks) => this.showHelp(title, blocks),
      termsOf: (art) => this.artTerms(unit, art),
    });
    this.aboutItem(c, item);
    return c;
  }
  /** The item's story, behind the ⓘ at the card's head: one tap opens it in the card. */
  aboutItem(card, item) {
    const head = card.querySelector('.mr-card-head');
    if (!item?.lore || !head) return;
    const lore = el('p', item.lore, 'mr-lore');
    lore.hidden = true;
    const info = this.button('', () => {
      lore.hidden = !lore.hidden;
      info.setAttribute('aria-expanded', String(!lore.hidden));
    });
    info.className = 're-info-btn';
    info.setAttribute('aria-label', 'About this item');
    info.setAttribute('aria-expanded', 'false');
    const glyph = el('span', 'i', 're-info-glyph');
    glyph.setAttribute('aria-hidden', 'true');
    info.append(glyph);
    head.append(info);
    head.after(lore);
  }
  action(card, label, unit, item, action) {
    const reason = rosterItemBlock(this.run, unit, item, action);
    // An allowed action can still cost something ("Leaves Edric unarmed"): the
    // button carries it as its description and the card says it beside the button.
    const warning = rosterItemWarnings(this.run, unit, item, action)
      .map(tradeWarningText)
      .filter(Boolean)
      .map((text) => `${text}.`)
      .join(' ');
    const b = this.button(
      label,
      () => {
        if (action === 'use' && item.effect === 'statBoost') {
          this.useBooster(unit, item);
          return;
        }
        const gold = action === 'use' ? goldPouchValue(item) : 0;
        const hpBefore = unit.currentHP;
        const result = rosterItemAction(this.run, unit, item, action);
        if (!result && ['heal', 'healFull', 'cureHeal'].includes(item.effect))
          this.scene.registry.get('audio')?.playSFX('sfx_heal');
        if (!result && action === 'equip') this.scene.registry.get('audio')?.playSFX('sfx_equip');
        if (!result) this.lesson?.observe({ action, unit: unit.name, item: item.name });
        this.render(
          result ||
            (gold > 0
              ? `${item.name}: +${gold} G.${this.persistNow()}`
              : action === 'use'
                ? `${usedItemText(unit, item, hpBefore)}${this.persistNow()}`
                : `${label}: ${item.name}${warning ? `. ${warning}` : ''}${this.persistNow()}`),
        );
      },
      reason,
    );
    if (action === 'equip' || action === 'use' || action === 'withdraw')
      b.className = 'mr-act-main';
    card.append(b);
    if (reason) card.append(el('small', reason));
    else if (warning) {
      b.setAttribute('aria-description', warning);
      b.title = warning;
      card.append(el('small', warning, 'mr-warn'));
    }
  }
  /**
   * Discard on a bag or convoy item card: throws the item away for good, after asking.
   * Not offered in the prologue (its kits are authored); a lord's personal weapon shows it
   * greyed with the reason. `item` is the LIVE object and `where` ('bag' | 'convoy') its place:
   * the engine destroys only that instance there, so a clone or a moved item is refused.
   */
  discardButton(card, unit, item, where) {
    if (!this.run || isPrologueRun(this.run)) return;
    const reason = rosterItemBlock(this.run, unit, item, 'discard', where);
    const b = this.button('Discard', () => this.confirmDiscard(unit, item, where), reason);
    b.classList.add('mr-discard');
    card.append(b);
    if (reason) card.append(el('small', reason));
  }
  /** The warning words an allowed Discard carries ("Leaves Edric unarmed."), '' for none. */
  discardWarning(unit, item, where) {
    return rosterItemWarnings(this.run, unit, item, 'discard', where)
      .map(tradeWarningText)
      .filter(Boolean)
      .map((text) => `${text}.`)
      .join(' ');
  }
  confirmDiscard(unit, item, where) {
    if (this.picker || this.destroyed) return;
    this.picker = new ChoicePicker({
      scene: this.scene,
      title: `Discard ${item.name}?`,
      choices: [item],
      confirmation: true,
      closeLabel: 'Cancel',
      confirmLabel: 'Discard',
      label: () => item.name,
      describe: () =>
        `It is gone for good: not stored in the convoy, and it pays no gold. ${this.discardWarning(unit, item, where)}`.trim(),
      blocked: () => rosterItemBlock(this.run, unit, item, 'discard', where),
      apply: () => {
        const warning = this.discardWarning(unit, item, where);
        const reason = rosterItemAction(this.run, unit, item, 'discard', where);
        if (reason) return { ok: false, reason };
        const saved = this.persistNow();
        this.render(`Discarded ${item.name}.${warning ? ` ${warning}` : ''}${saved}`);
        return { ok: true };
      },
      onClose: () => {
        this.picker = null;
        if (!this.destroyed) this.root.querySelector('button')?.focus();
      },
    });
  }
  useBooster(unit, item) {
    if (this.picker || this.destroyed) return;
    this.picker = new ChoicePicker({
      scene: this.scene,
      title: `Use ${item.name}?`,
      choices: [item],
      confirmation: true,
      closeLabel: 'Cancel',
      label: () =>
        `${unit.name} · ${item.stat} ${unit.stats[item.stat]} → ${unit.stats[item.stat] + item.value}`,
      describe: () =>
        `Permanently increases ${item.stat} by ${item.value}. Consumes one use of ${item.name}.`,
      blocked: () => rosterItemBlock(this.run, unit, item, 'use'),
      apply: () => {
        const reason = rosterItemAction(this.run, unit, item, 'use');
        if (reason) return { ok: false, reason };
        const warning = this.persistNow();
        this.render(`${unit.name}: +${item.value} ${item.stat} from ${item.name}.${warning}`);
        return { ok: true };
      },
      onClose: () => {
        this.picker = null;
        if (!this.destroyed) this.root.querySelector('button')?.focus();
      },
    });
  }
  gear(unit) {
    // A foe's status staff rides beside its weapon, outside `inventory` (the AI casts it on
    // its own and never strikes with it), but it is still an item the unit carries: it is
    // listed and counted here like the rest.
    const statusStaff = statusStaffInfo(unit);
    const carried = (unit.inventory?.length || 0) + (statusStaff ? 1 : 0);
    const heading = el('h3', `Equipment · ${carried}/5`);
    if (this.run) {
      // Trade with… opens the trade menu with nothing held (after picking a partner).
      const row = el('div', null, 'mr-heading-row');
      row.append(
        heading,
        this.button('Trade with…', () => this.tradeWith(unit)),
      );
      this.body.append(row);
    } else this.body.append(heading);
    for (const item of inventoryDisplayOrder(unit)) {
      const c = this.itemCard(item, unit);
      if (
        unit.weapon &&
        item !== unit.weapon &&
        item.type === unit.weapon.type &&
        item.type !== 'Staff'
      ) {
        // The shop and reward screen compare with the same helper, so all three agree.
        const rows = weaponComparisonRows(unit, item, unit.weapon);
        // Beside the item's numbers, above its art and lore disclosures.
        const table = comparisonCard(
          ['Compared with ', el('strong', unit.weapon.name)],
          rows,
          this.folds,
        );
        const first = Array.from(c.children || []).find((n) => n.tagName === 'DETAILS');
        if (first) c.insertBefore(table, first);
        else c.append(table);
      }
      if (this.run) {
        if (unit.weapon !== item) this.action(c, 'Equip', unit, item, 'equip');
        c.append(this.button('Trade…', () => this.tradeItem(unit, item)));
        this.action(c, 'Store', unit, item, 'store');
        this.discardButton(c, unit, item, 'bag');
      }
    }
    if (statusStaff) this.itemCard(statusStaff.staff, unit);
    if (!unit.inventory?.length)
      this.card(
        'No equipment',
        'Unarmed: this unit cannot attack or counterattack until it carries a weapon.',
      );
    this.body.append(
      el('h3', `Consumables · ${unit.consumables?.length || 0}/3`, 'mr-gear-section'),
    );
    for (const item of unit.consumables || []) {
      const c = this.itemCard(item, unit);
      if (this.run) {
        if (['heal', 'healFull', 'cure', 'cureHeal', 'statBoost', 'gold'].includes(item.effect))
          this.action(c, 'Use', unit, item, 'use');
        if (['promote', 'reclass'].includes(item.effect)) {
          const reason = rosterClassChangeBlock(this.run, unit, item, this.gameData);
          c.append(
            this.button(
              item.effect === 'promote' ? 'Promote' : 'Reclass',
              () => this.changeClass(unit, item),
              reason,
            ),
          );
          if (reason) c.append(el('small', reason));
        }
        c.append(this.button('Trade…', () => this.tradeItem(unit, item)));
        this.action(c, 'Store', unit, item, 'store');
        this.discardButton(c, unit, item, 'bag');
      }
    }
    if (!unit.consumables?.length) this.empty('None carried.');
    this.body.append(
      el('h3', `Accessories · ${unit.accessory ? 1 : 0}/1 equipped`, 'mr-gear-section'),
    );
    // The equipped accessory is an item card like any other: its name, its picture and
    // its story (it used to be a generic "Equipped accessory" card).
    const a = unit.accessory ? this.itemCard(unit.accessory, unit) : null;
    if (!a) this.empty('No accessory equipped.');
    if (this.run) {
      if (unit.accessory) {
        a.append(
          this.button('Unequip accessory', () =>
            this.render(
              rosterAccessoryAction(this.run, unit) ||
                `Accessory returned to the pool.${this.persistNow()}`,
            ),
          ),
        );
        // Accessories trade only between units (the Accessory tab).
        if (this.units.some((other) => other !== unit))
          a.append(this.button('Trade…', () => this.tradeItem(unit, unit.accessory)));
      }
      if (this.run.accessories?.length)
        this.body.append(el('h4', 'Available accessories · Shared pool'));
      for (const item of this.run.accessories || []) {
        const c = this.itemCard(item, unit);
        const equip = this.button('Equip accessory', () => {
          const refused = rosterAccessoryAction(this.run, unit, item);
          if (!refused) this.scene.registry.get('audio')?.playSFX('sfx_equip');
          this.render(
            refused ||
              `${itemDisplayName(item, this.gameData.skills)} equipped.${this.persistNow()}`,
          );
        });
        equip.classList.add('mr-act-main');
        c.append(equip);
      }
    }
  }
  /** A convoy consumable's Use (or Promote / Reclass) on `unit`, without withdrawing it. */
  convoyUse(card, unit, item) {
    if (item.effect === 'gold')
      this.action(card, `Use (+${goldPouchValue(item)} G)`, unit, item, 'use');
    else if (['heal', 'healFull', 'cure', 'cureHeal', 'statBoost'].includes(item.effect))
      this.action(card, `Use on ${unit.name}`, unit, item, 'use');
    if (['promote', 'reclass'].includes(item.effect)) {
      const reason = rosterClassChangeBlock(this.run, unit, item, this.gameData);
      card.append(
        this.button(
          `${item.effect === 'promote' ? 'Promote' : 'Reclass'} ${unit.name}`,
          () => this.changeClass(unit, item),
          reason,
        ),
      );
      if (reason) card.append(el('small', reason));
    }
  }
  convoy(unit) {
    const items = this.run.getConvoyItems();
    const counts = this.run.getConvoyCounts();
    const caps = this.run.getConvoyCapacities();
    const shared = this.card(
      'Shared convoy',
      `Weapons ${counts.weapons}/${caps.weapons} · Consumables ${counts.consumables}/${caps.consumables}`,
    );
    // What the convoy is and what Store / Withdraw do: ⓘ, or press and hold.
    this.explain(
      shared,
      'the convoy',
      'Convoy',
      convoyHelp({ weapons: INVENTORY_MAX, consumables: CONSUMABLE_MAX }),
    );
    if (!unit) {
      this.card('No recipient', 'A roster unit is needed to withdraw items.');
      return;
    }
    this.body.append(
      this.button(`Withdraw to: ${unit.name}`, () =>
        this.chooseUnit(
          'Convoy recipient',
          () => '',
          (target) => {
            this.index = this.units.indexOf(target);
            this.render();
            return { ok: true };
          },
        ),
      ),
    );
    // getConvoyItems hands out clones in convoy order; a trade holds the live item.
    const live = [...this.run.convoy.weapons, ...this.run.convoy.consumables];
    [...items.weapons, ...items.consumables].forEach((item, index) => {
      const c = this.itemCard(item, unit);
      // Heals, boosters and seals work straight from the convoy on the unit below.
      if (item.type === 'Consumable') this.convoyUse(c, unit, live[index]);
      const bag = tradeBagFor(item);
      const holder = unitHolder(unit);
      if (
        bagItems(this.tradeCtx(), holder, bag).length < bagCapacity(this.tradeCtx(), holder, bag)
      ) {
        this.action(c, 'Withdraw', unit, item, 'withdraw');
      } else {
        // A full bag: Withdraw becomes Trade…, a swap with one of the unit's items.
        c.append(
          this.button('Trade…', () =>
            this.openTrade(unit, CONVOY_HOLDER, {
              cursor: { holder: CONVOY_HOLDER, bag, item: live[index] },
              bag,
            }),
          ),
          el(
            'small',
            `${bag === 'consumables' ? 'Consumables' : 'Equipment'} full: trade to swap it for a carried item.`,
          ),
        );
      }
      // The live convoy item, not the snapshot: a duplicate is told apart by identity.
      this.discardButton(c, unit, live[index], 'convoy');
    });
    if (!items.weapons.length && !items.consumables.length) this.empty('Convoy is empty.');
  }
  // Compact explanation: ⓘ in the heading plus press-and-hold on the card.
  explain(target, topic, title, paragraphs, preview = helpPreview(paragraphs)) {
    const card = target.matches('h2, h3, h4') ? null : target;
    const open = () => this.showHelp(title, paragraphs);
    attachInfo(card || target, {
      title: topic,
      heading: card ? undefined : target,
      preview,
      open,
      enabled: () => !this.destroyed && !this.help && !this.picker && hasInputFocus(this),
      decorate: (info) =>
        bindCancelablePress(info, open, {
          enabled: () => !this.destroyed && hasInputFocus(this),
          context: () => `${this.index}:${this.tab}`,
          threshold: (event) => (event.pointerType === 'mouse' ? 10 : DRAG_SLOP_TOUCH),
        }),
    });
    // The one-time hold tip stays for this sheet's lifetime (renders rebuild the body).
    // `tips: false` (the boss reward's details) never shows or spends it.
    // An upright phone goes without it: every ⓘ stands in plain sight there.
    if (this.holdTipEl === undefined)
      this.holdTipEl = this.tips && !portraitListLayout() ? holdTip() : null;
    if (this.holdTipEl && !this.holdTipEl.isConnected)
      this.body.querySelector('.mr-summary')?.after(this.holdTipEl);
  }
  showHelp(title, paragraphs) {
    if (this.help || this.picker || this.destroyed) return;
    this.help = new ContextHelp(this.scene, this.root, title, paragraphs, () => {
      this.help = null;
    });
  }
  /**
   * An unarmed unit's convoy weapon (managing sheet only): the first combat weapon
   * in the convoy it can equip, or null.
   */
  convoyWeaponFor(unit) {
    if (!this.run?.convoy || !unit || (unit.inventory || []).some((w) => w?.type !== 'Staff'))
      return null;
    return (
      (this.run.convoy.weapons || []).find(
        (w) => w && w.type !== 'Staff' && w.type !== 'Scroll' && canEquip(unit, w),
      ) || null
    );
  }
  /**
   * The EXP bars' rules for this run: extended leveling (a difficulty modifier) keeps
   * a promoted unit at 20 filling a normal bar instead of MAX. Read-only sheets
   * (battle inspect, the church's fallen) have no `run`; the scene's run decides.
   */
  xpOptions() {
    const run = this.run || this.scene?.runManager || null;
    const enabled = run?.getDifficultyModifier?.('extendedLevelingEnabled', false);
    return { extendedLevelingEnabled: enabled === true };
  }
  destroy() {
    this.lesson?.destroy();
    this.lesson = null;
    this.help?.destroy();
    this.help = null;
    this.picker?.destroy();
    this.picker = null;
    if (this.destroyed) return;
    this.destroyed = true;
    this.endEntering?.();
    popInputScope(this);
    this.scene.events.off('shutdown', this.shutdown);
    this.root.remove();
    if (this.previousFocus?.isConnected) this.previousFocus.focus({ preventScroll: true });
  }
}
