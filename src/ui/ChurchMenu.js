import { specialCharacterEntries } from '../engine/SpecialCharacterDialogue.js';
import { revivalCatchUpPlan, REVIVAL_LEVELS_BEHIND } from '../engine/RevivalCatchUp.js';
import { PromotionPathChooser } from './PromotionPathChooser.js';
import { promotionPathContent, projectUnit } from './growthContent.js';
import { growthCeremonies } from './GrowthCeremonyController.js';
import { MenuSurface, element as el, button } from './MenuSurface.js';
import { blessingHandout, handoutWarning } from '../engine/ConsumableHandout.js';
import { ChoicePicker } from './ChoicePicker.js';
import { dressLeaveButton } from './leaveButton.js';
import {
  goldAmount,
  goldText,
  saysSaveFailed,
  serviceArtIcon,
  serviceCard,
  serviceFace,
  serviceHeading,
  serviceHurt,
  serviceIcon,
  serviceInfo,
} from './serviceCards.js';
import { blessingTarotCard } from './choiceCards.js';
import { blessingCardContent } from './choiceContent.js';
import { MobileRosterSheet } from './MobileRosterSheet.js';
import { saveServiceRun } from './serviceSave.js';
import {
  canPromote,
  hasPromotionOpen,
  resolvePromotionTargets,
  getDisplayLevel,
  reviveStarterWeapon,
  withIndefiniteArticle,
} from '../engine/UnitManager.js';
import { REVIVE_DISCOUNT_LINE, reviveCostFor } from '../engine/RevivePricing.js';
import {
  churchPromoteCost,
  churchPromotionBlock,
  promoteAtChurch,
  churchReviveBlock,
  churchRevivesLeft,
  CHURCH_REVIVE_LIMIT_LINE,
  reviveAtChurch,
  churchKindleBlock,
  healRosterAtChurch,
  kindleAtChurch,
} from '../engine/ChurchCommands.js';
import {
  ruinsChoice,
  chooseRuinsPath,
  ruinsChoiceBlock,
  chosenLine,
  healAtRuins,
  ruinsReviveBlock,
  reviveAtRuins,
  ruinsReviveInjury,
  ruinsReviveSpent,
  RUINS_REVIVE_SPENT_LINE,
} from '../engine/RuinsCommands.js';
import { eclipsePhase, kindleOffered, kindlePrice } from '../engine/EclipseSystem.js';
import {
  churchBlessingBlock,
  churchBlessingOffers,
  churchCleanseBlock,
  churchOffersCleanse,
  churchVowCapacity,
  churchVowCommitNote,
  churchVowStatusLine,
  churchVows,
  cleanseAtChurch,
  sanctumBlessingBlock,
  sanctumBlessingOffers,
  sanctumEntry,
  takeChurchBlessing,
  takeSanctumBlessing,
} from '../engine/ChurchVow.js';
import { isSanctum } from '../engine/SanctumPass.js';
import { describeBurdens, woundHealLine } from '../engine/Burdens.js';
import { classChangeItemBlock, kingmakerOf } from '../engine/TwistedBoons.js';
import { createEclipseSunCanvas } from '../art/eclipse/eclipseSun.js';
import { CHURCH_REVIVE_LIMIT, RUINS_SHOP_MARKUP, INVENTORY_MAX } from '../utils/constants.js';
import { headWithPlace, servicePlaceName } from './placeHeading.js';
import { applyServiceVignette, prefersStill } from './itemMoments.js';
import { LEVEL_UP_CUE_WAIT_MS, playCue } from './ceremonyMusic.js';
import { isPrologueRun } from '../engine/ScriptedBattle.js';
import { PROLOGUE_SERVICE_LINES } from '../data/prologueContent.js';
import { canShowRunNote, markNoteSeen } from './guidanceGate.js';
import { guidanceText } from '../engine/Guidance.js';
import { showRunGold } from './countUp.js';
import { withCommas } from '../utils/numberText.js';
// The sanctuary's band kicker: both paths before the choice, the chosen one after.
const RUINS_KICKER = Object.freeze({
  none: 'Heal or wares',
  rest: 'Rest · Heal · Revive',
  scavenge: 'Scavenge · Wares',
});
const ruinsMarkupPct = () => Math.round((RUINS_SHOP_MARKUP - 1) * 100);
// The Old Sanctum (engine/SanctumPass.js): a church whose vow offers an earned blessing.
export const SANCTUM_TITLE = 'Old Sanctum';
export const SANCTUM_BLESSING_HEADING = 'Earned blessing · Free';
/** What a Ruins revival costs besides gold: one revival here, and an injury. */
function ruinsInjuryLine(run, unit) {
  const injury = ruinsReviveInjury(run, unit);
  const battles = `${injury.battles} ${injury.battles === 1 ? 'battle' : 'battles'}`;
  return `The only revival these ruins allow. Returns with a lingering injury: ${injury.value} ${injury.stat} for ${battles}, until a church heals it. `;
}

/** The title a church's menu wears: the Ruins', the Old Sanctum's or a church's. */
function serviceTitle(scene) {
  if (scene._churchRuinsMode) return 'Ruins sanctuary';
  return isSanctum(scene._churchNode) ? SANCTUM_TITLE : 'Church';
}
// Revive preview: the weapon an unarmed fallen unit is handed back (reviveStarterWeapon).
const starterLine = (unit, gameData) => {
  const weapon = reviveStarterWeapon(unit, gameData?.weapons || [], INVENTORY_MAX);
  return weapon ? ` Comes back carrying ${withIndefiniteArticle(weapon.name)}.` : '';
};
/** The church's promotion heading (each row has its price), or why Kingmaker's Oath makes it free. */
export function churchPromoteHeading(run) {
  return kingmakerOf(run) ? "Promote · Free (Kingmaker's Oath)" : 'Promote';
}

/** What promoting this unit here costs, as the confirm button says it. */
export function churchPromotePriceText(unit, run) {
  const cost = churchPromoteCost(unit, run);
  return cost > 0 ? `${withCommas(cost)} G` : 'Free';
}

/** The path chooser's note: the price and the purse, or what Kingmaker's Oath adds. */
export function churchPromoteNote(unit, run) {
  const oath = kingmakerOf(run);
  if (oath)
    return `Free (Kingmaker's Oath): +${oath.bonus} to the ${oath.stats === 1 ? 'stat' : `${oath.stats} stats`} the class favours most`;
  return `${withCommas(churchPromoteCost(unit, run))} G · you have ${withCommas(run.gold)} G`;
}

// A seal in the army that would promote one of these units without the church.
function usableSeal(run, units) {
  if (isPrologueRun(run) || !units.some(canPromote)) return null;
  const carried = [
    ...(run.convoy?.consumables || []),
    ...run.roster.flatMap((unit) => unit.consumables || []),
  ];
  return (
    carried.find(
      (item) =>
        item.effect === 'promote' && (item.uses ?? 1) > 0 && !classChangeItemBlock(run, item),
    ) || null
  );
}

function keepHeight(node, height) {
  if (!(height > 0)) return;
  node.style.boxSizing = 'border-box';
  node.style.minHeight = `${height}px`;
}

export function ruinsPathLabel(path) {
  return path === 'rest'
    ? 'Rest — heal everyone, revive one fallen'
    : `Scavenge: buy and sell, prices ${ruinsMarkupPct()}% higher`;
}
export class ChurchMenu {
  constructor(c) {
    this.c = c;
    this.scene = c.scene;
    // The prologue's chapel and watchtower say what they do (the chapel's line also
    // reads a real run's first-church note); a real run's first church the prologue
    // never showed gets that note as its status line (§7), never over the services.
    const ruins = this.scene._churchRuinsMode === true;
    this.status = '';
    this.flavor = ''; // the priest's line under a revival or a promotion
    if (isPrologueRun(this.scene.runManager)) {
      this.status = ruins ? PROLOGUE_SERVICE_LINES.ruins : PROLOGUE_SERVICE_LINES.church;
      if (!ruins) markNoteSeen(this.scene, 'guide_first_church');
    } else if (!ruins && canShowRunNote(this.scene, 'guide_first_church')) {
      this.status = guidanceText('guide_first_church');
      markNoteSeen(this.scene, 'guide_first_church');
    }
    // What the door paid (the Tithe Box: ChurchController.handleChurch).
    if (!ruins && c.entryStatus)
      this.status = [this.status, c.entryStatus].filter(Boolean).join(' ');
    this.open();
  }
  open() {
    if (this.surface || this.destroyed) return;
    this.surface = new MenuSurface(this.scene, serviceTitle(this.scene), () => {
      if (!this.child) this.c.leaveChurchNode();
    });
    if (!this.scene._churchRuinsMode)
      headWithPlace(this.surface, this.scene._churchNode, serviceTitle(this.scene));
    this.surface.root.classList.add('service-menu');
    dressLeaveButton(this.surface.header.querySelector('button'), 'Leave');
    this.gold = el('span', '', 'shop-gold');
    this.surface.header.insertBefore(this.gold, this.surface.header.lastChild);
    this.render();
    this.surface.focusContent();
  }
  render(message, flavor = '') {
    if (!this.surface || this.surface.destroyed) return;
    if (message != null) {
      this.status = message;
      this.flavor = flavor;
    }
    const body = this.surface.body,
      run = this.scene.runManager;
    const scroll = body.scrollTop;
    body.replaceChildren();
    const ruins = !!this.scene._churchRuinsMode;
    // The Ruins: rest OR scavenge, one per node, kept on the run (RuinsCommands).
    const nodeId = this.scene._churchNode?.id;
    const path = ruins ? ruinsChoice(run, nodeId) : null;
    body.append(
      applyServiceVignette(this.surface.root, ruins ? 'ruins' : 'church', {
        title: (!ruins && servicePlaceName(this.scene._churchNode)) || serviceTitle(this.scene),
        kicker: ruins
          ? RUINS_KICKER[path] || RUINS_KICKER.none
          : isPrologueRun(run) // nobody there is near a promotion
            ? 'Heal · Revive · Bless'
            : 'Heal · Revive · Promote',
        still: prefersStill(this.scene),
        backdrop: true,
      }),
    );
    showRunGold(this.gold, run, goldText);
    const status = el('p', this.status, 'svc-status');
    status.classList.toggle('is-bad', saysSaveFailed(this.status));
    status.setAttribute('role', 'status');
    status.setAttribute('aria-live', 'polite');
    body.append(status);
    keepHeight(status, this.healHeld?.status);
    if (this.flavor) body.append(el('p', this.flavor, 'svc-flavor'));
    if (ruins && !path) {
      this.renderRuinsChoice(body, run, nodeId);
      this.renderTools(body);
      body.scrollTop = scroll;
      return;
    }
    if (ruins) body.append(el('p', chosenLine(path), 'ruins-chosen'));
    if (ruins && path === 'scavenge') {
      body.append(
        serviceCard('Browse wares', () => this.browseWares(), {
          icon: serviceIcon('Gold Pouch'),
          name: 'Browse wares',
          line: `Buying costs ${ruinsMarkupPct()}% more than in a shop. Selling pays the usual price.`,
          className: 'ruins-wares',
        }),
      );
      this.renderTools(body);
      body.scrollTop = scroll;
      return;
    }
    // A lingering injury is mended by this heal, with no vow: say so where the player looks for a cure.
    const woundLine = woundHealLine(run, { nodeId: ruins ? nodeId : null });
    const hurt = run.roster.filter((unit) => unit.currentHP < unit.stats.HP);
    const heal = serviceCard(
      'Heal all · Free',
      () => {
        // Hold what is above the next rows where it is: a second tap must not find
        // Kindle's price risen into the place of Heal.
        this.healHeld = { status: status.offsetHeight, heal: heal.offsetHeight };
        if (ruins) {
          this.finish(healAtRuins(run, nodeId));
          return;
        }
        this.finish(healRosterAtChurch(run));
      },
      {
        icon: serviceArtIcon('heal-all'),
        name: 'Heal everyone',
        line: [
          !hurt.length && 'Everyone is at full health.',
          woundLine && { text: woundLine, className: 'church-wound-line' },
        ],
        extra: hurt.length ? serviceHurt(this.scene, this.scene.gameData, hurt) : null,
        price: 'Free',
        priceTone: 'free',
        className: 'church-heal',
      },
    );
    body.append(heal);
    keepHeight(heal, this.healHeld?.heal);
    if (!ruins) this.renderKindle(body, run);
    const reviveBlock = (u) =>
      ruins ? ruinsReviveBlock(run, nodeId, u) : churchReviveBlock(run, u, nodeId);
    // A service with nobody to serve leaves no section: what can be done stays in view.
    if (run.fallenUnits.length) {
      const left = ruins ? null : churchRevivesLeft(run, nodeId);
      body.append(
        serviceHeading('Revive', {
          aside: left > 0 ? `${left} of ${CHURCH_REVIVE_LIMIT} left` : '',
        }),
      );
      let rule;
      if (!ruins) rule = left > 0 ? '' : CHURCH_REVIVE_LIMIT_LINE;
      else if (ruinsReviveSpent(run, nodeId)) rule = RUINS_REVIVE_SPENT_LINE;
      else rule = 'The ruins give back only one of the fallen, and they return injured.';
      if (rule)
        body.append(
          el('p', rule, `svc-note ${ruins ? 'ruins-revive-rule' : 'church-revive-rule'}`),
        );
    }
    if (run.fallenUnits.some((u) => reviveCostFor(run, u).discounted))
      body.append(el('p', REVIVE_DISCOUNT_LINE, 'svc-note church-revive-rule'));
    for (const unit of run.fallenUnits) {
      const reason = reviveBlock(unit);
      const catchUp = revivalCatchUpPlan(unit, run.roster);
      const cost = reviveCostFor(run, unit);
      const priceText = cost.discounted
        ? `${withCommas(cost.price)} gold (full price ${withCommas(cost.full)})`
        : `${withCommas(cost.price)} gold`;
      const label = `${unit.name} · ${unit.className} · Revive ${withCommas(cost.price)} G`;
      const b = serviceCard(
        label,
        () =>
          this.choose({
            title: `Revive ${unit.name}?`,
            choices: [unit],
            confirmation: true,
            label: (u) => u.name,
            describe: () =>
              `${ruins ? ruinsInjuryLine(run, unit) : ''}${priceText}. Returns at level ${catchUp.targetLevel} with 1 HP.${catchUp.levels ? ` Gains ${catchUp.levels} missed levels, to ${REVIVAL_LEVELS_BEHIND} below the living roster average (promotion-adjusted, capped in this class). Each catch-up growth is reduced by 10 percentage points, minimum 0%; future growths are unchanged.` : ' No catch-up levels needed.'}${starterLine(unit, this.scene.gameData)} Use Heal all, then Roster to re-equip. ${unit._fallenItemsNotice || 'Transferred gear stays in the convoy.'}`,
            blocked: (u) => reviveBlock(u),
            apply: (u) => {
              const result = ruins ? reviveAtRuins(run, nodeId, u) : reviveAtChurch(run, u, nodeId);
              const line = specialCharacterEntries(this.scene.gameData, u, 'revival')[0]?.line;
              if (!result.ok) return result;
              // Someone with words of their own speaks for themselves; else the priest does.
              return line
                ? this.finish({ ...result, message: `${result.message} ${u.name}: ${line}` })
                : this.finish(result, this.c.flavorLine('revival'));
            },
          }),
        {
          icon: serviceFace(this.scene, this.scene.gameData, unit),
          name: unit.name,
          sub: `${unit.className} · Lv ${getDisplayLevel(unit)}`,
          line: cost.discounted ? `Full price ${goldAmount(cost.full)}` : '',
          warn: reason,
          price: goldAmount(cost.price),
          disabled: !!reason,
          className: 'church-revive',
        },
      );
      // Who they were, behind an ⓘ beside the card (a button can't hold one).
      const row = el('div', null, 'svc-row');
      row.append(b);
      serviceInfo(row, `${unit.name}'s details`, () => this.fallenDetails(unit));
      body.append(row);
    }
    if (!ruins) {
      // One vow per church (two with Twin Chapel): Promotion, a Blessing or Cleansing (ChurchVow).
      body.append(serviceHeading(churchVowCapacity(run) > 1 ? 'Your vows here' : 'Your vow here'));
      body.append(
        el(
          'p',
          churchVowStatusLine(run, nodeId, { offersCleanse: churchOffersCleanse(run, nodeId) }),
          'svc-vow church-vow-line',
        ),
      );
      const eligible = run.roster.filter((unit) => hasPromotionOpen(unit, this.scene.gameData));
      if (eligible.length) body.append(serviceHeading(churchPromoteHeading(run)));
      const seal = churchVows(run, nodeId).length ? null : usableSeal(run, eligible);
      if (seal)
        body.append(
          el(
            'p',
            `You carry a ${seal.name}: use it from the Roster and keep this vow.`,
            'svc-note church-seal-note',
          ),
        );
      for (const unit of eligible) {
        const reason = churchPromotionBlock(run, unit, nodeId, this.scene.gameData);
        const level = getDisplayLevel(unit);
        const b = serviceCard(
          `${unit.name} · ${unit.className} · Lv ${level}`,
          () => this.promote(unit, nodeId),
          {
            icon: serviceFace(this.scene, this.scene.gameData, unit),
            name: unit.name,
            sub: `${unit.className} · Lv ${level}`,
            warn: reason,
            price:
              churchPromoteCost(unit, run) > 0 ? goldAmount(churchPromoteCost(unit, run)) : 'Free',
            priceTone: churchPromoteCost(unit, run) > 0 ? 'gold' : 'free',
            disabled: !!reason,
            className: 'church-promote',
          },
        );
        body.append(b);
      }
      this.renderBlessings(body, run, nodeId);
      this.renderCleanse(body, run, nodeId);
    }
    this.renderTools(body);
    body.scrollTop = scroll;
  }
  /**
   * Cleanse: when the run holds a burden a church can lift (Burdens.isCleansable: all but Debt, a
   * Lingering Injury, which Heal all mends, and a twisted blessing's part), the altar offers to
   * lift one of the player's choosing: a row per burden, its words under it, behind a
   * confirmation. Taking it is this church's vow. On a twist's record with a passing countdown
   * merged into it, the row lifts that countdown only (Burdens.cleanseBurden).
   * A twisted blessing's burden is listed whenever the run holds one (greyed, with the altar's
   * refusal), even with nothing to lift, so the player sees why it stays; a Debt is listed beside
   * the section whenever it shows.
   */
  renderCleanse(body, run, nodeId) {
    const catalog = this.scene.gameData?.events;
    const burdens = describeBurdens(run, catalog);
    const twists = burdens.filter((burden) => burden.twist);
    // Only the rows that lift anything wait on the altar's offer and its vow.
    const offers = churchOffersCleanse(run, nodeId) && !churchVows(run, nodeId).includes('cleanse');
    if (!offers && !twists.length) return;
    body.append(serviceHeading(offers ? 'Cleanse · Free' : 'Cleanse'));
    // Burdens.isCleansable is the one rule; the described burden carries its verdict.
    const lifts = offers ? burdens.filter((burden) => burden.cleansable) : [];
    // One reason for the whole section when a vow already made here shuts them all
    // (not the same line under every row).
    const reasons = lifts.map((burden) => churchCleanseBlock(run, nodeId, burden.id));
    const shared = reasons.every((reason) => reason && reason === reasons[0]) ? reasons[0] : '';
    if (shared) body.append(el('p', shared, 'svc-note church-cleanse-reason'));
    // Each burden is a card: its name and how long it has left, its words, and the altar's
    // price (free) or its refusal. The label stays "<burden> · <time left>".
    const burdenCard = (short, action, { burden, words, wordsClass, warn, price, disabled }) => {
      const card = serviceCard(`${burden.label} · ${short}`, action, {
        icon: serviceIcon('Unbinding'),
        name: burden.label,
        sub: short,
        line: { text: words, className: wordsClass },
        warn,
        price,
        priceTone: price === 'Free' ? 'free' : 'none',
        disabled,
        className: 'church-cleanse',
      });
      card.dataset.burden = burden.id;
      body.append(card);
      return card;
    };
    lifts.forEach((burden, index) => {
      const reason = reasons[index];
      // A merged record lifts its passing countdown only: the row names that part.
      const part = burden.lift || null;
      burdenCard(
        part ? part.short : burden.short,
        () =>
          this.choose({
            title: `Lift ${burden.label}?`,
            choices: [burden],
            confirmation: true,
            confirmLabel: 'Lift the burden',
            label: (x) => x.label,
            describe: (x) =>
              `${x.line} Now: ${x.detail}.${x.lift ? ` The altar lifts only the passing part (${x.lift.detail}); ${x.twistRefusal}` : ''} ${churchVowCommitNote(run, nodeId, 'cleanse') ?? 'This is your vow here: this church will promote no one and give no blessing.'}`,
            blocked: (x) => churchCleanseBlock(run, nodeId, x.id),
            apply: (x) => this.finish(cleanseAtChurch(run, nodeId, x.id)),
          }),
        {
          burden,
          words: part ? `${burden.line} ${part.detail}.` : `${burden.line} ${burden.detail}.`,
          wordsClass: 'church-cleanse-text',
          warn: shared ? '' : reason,
          price: 'Free',
          disabled: !!reason,
        },
      );
    });
    // A Debt on the run: listed, greyed, with the altar's refusal (never offered, never lifted).
    const debt = burdens.find((burden) => burden.id === 'debt');
    if (debt)
      burdenCard(debt.short, () => {}, {
        burden: debt,
        words: 'The lender has lawyers: no altar lifts a Debt.',
        wordsClass: 'svc-warn church-cleanse-debt',
        disabled: true,
      });
    // A twisted blessing's burden (Blood Covenant's omen, Hollow Sun's Favor's Hunted), its twist
    // part alone on a merged record: listed, greyed, with the altar's refusal.
    for (const twist of twists) {
      const card = burdenCard(twist.twistShort, () => {}, {
        burden: twist,
        words: twist.twistRefusal,
        wordsClass: 'svc-warn church-cleanse-twist',
        disabled: true,
      });
      card.dataset.twist = 'true';
    }
  }
  /**
   * The altar's blessings as the shrine's tarot cards (its painting, sun, boon and cost), in a
   * row of slots, each with the altar's refusal under it when it can't be taken now. A card's
   * accessible name is the tarot's own ("<name> · <tier> · <boon> · <cost>"); `church-earned`
   * marks the Old Sanctum's.
   */
  renderBlessingCards(body, offers, { className, block, take, describe }) {
    const grid = el('div', null, 'svc-tarots');
    for (const blessing of offers) {
      const reason = block(blessing);
      const slot = el('div', null, 'svc-tarot-slot');
      const card = blessingTarotCard(blessingCardContent(blessing), {
        onSelect: () =>
          this.choose({
            title: `Take ${blessing.name}?`,
            choices: [blessing],
            confirmation: true,
            confirmLabel: 'Take the blessing',
            label: (x) => x.name,
            describe,
            blocked: (x) => block(x),
            apply: (x) => this.finish(take(x)),
          }),
      });
      card.classList.add(...className.split(' '));
      card.dataset.blessing = blessing.id;
      card.disabled = !!reason;
      slot.append(card);
      if (reason) slot.append(el('p', reason, 'svc-note svc-tarot-reason'));
      grid.append(slot);
    }
    if (offers.length) body.append(grid);
  }
  /**
   * The Old Sanctum's altar (ChurchVow.sanctumBlessingOffers): the earned pair it rolled when its
   * door first opened, in place of the tier I offers. Taking one is this church's vow, behind the
   * same confirmation. A sanctum with nothing left to offer shows the church's own (renderBlessings).
   */
  renderSanctumBlessings(body, run, nodeId) {
    const gameData = this.scene.gameData;
    body.append(serviceHeading(SANCTUM_BLESSING_HEADING));
    this.renderBlessingCards(body, sanctumBlessingOffers(run, nodeId, gameData), {
      className: 'church-blessing church-earned',
      block: (x) => sanctumBlessingBlock(run, nodeId, x.id, gameData),
      take: (x) => takeSanctumBlessing(run, nodeId, x.id, gameData),
      describe: (x) =>
        `${x.description} An earned blessing: no price. ${churchVowCommitNote(run, nodeId, 'blessing') ?? 'This is your vow here: this church will promote no one.'}`,
    });
  }
  /** The altar's minor blessings: taking one is this church's vow. */
  renderBlessings(body, run, nodeId) {
    const gameData = this.scene.gameData;
    if (churchVows(run, nodeId).includes('blessing')) return;
    if (sanctumEntry(run, nodeId)) {
      this.renderSanctumBlessings(body, run, nodeId);
      return;
    }
    body.append(serviceHeading('Blessing · Free'));
    const offers = churchBlessingOffers(run, nodeId, gameData);
    if (!offers.length)
      body.append(el('p', 'You already hold every blessing this altar gives.', 'svc-note'));
    this.renderBlessingCards(body, offers, {
      className: 'church-blessing',
      block: (x) => churchBlessingBlock(run, nodeId, x.id, gameData),
      take: (x) => takeChurchBlessing(run, nodeId, x.id, gameData),
      describe: (x) =>
        [
          x.description,
          handoutWarning(blessingHandout(run, x)),
          churchVowCommitNote(run, nodeId, 'blessing') ??
            'This is your vow here: this church will promote no one.',
        ]
          .filter(Boolean)
          .join(' '),
    });
  }
  renderTools(body) {
    const tools = el('div', null, 'shop-tools');
    tools.append(
      button('View map', () => this.scene._enterChurchMapView()),
      button('Roster', () => this.roster()),
    );
    body.append(tools);
  }
  // Before a path is chosen: the two paths, each behind a confirmation (the choice is final).
  renderRuinsChoice(body, run, nodeId) {
    body.append(el('p', 'Rest or scavenge. The ruins allow only one.', 'ruins-rule'));
    const markup = ruinsMarkupPct();
    const fallen = run.fallenUnits.length;
    const paths = [
      {
        path: 'rest',
        title: 'Rest here?',
        confirmLabel: 'Rest',
        describe: `Every unit is healed now, free.${fallen ? ` You can then revive one of the fallen for gold (${fallen} waiting); they return with a lingering injury.` : ''} The wares stay buried. This cannot be undone.`,
        // What each path gives and costs, a line each (shown on upright phones; the
        // button's description everywhere).
        effects: [
          'Heal every unit now · Free',
          fallen
            ? `Revive one fallen ally for gold · ${fallen} waiting`
            : 'No fallen allies to revive',
          'The wares stay buried',
        ],
      },
      {
        path: 'scavenge',
        title: 'Scavenge the ruins?',
        confirmLabel: 'Scavenge',
        describe: `Buying costs ${markup}% more than in a shop. Selling pays the usual price. No healing or revival here. This cannot be undone.`,
        effects: [
          `Buying costs ${markup}% more · Selling pays the usual price`,
          'No healing or revival here',
        ],
      },
    ];
    for (const option of paths) {
      const label = ruinsPathLabel(option.path);
      const b = button(label, () =>
        this.choose({
          title: option.title,
          choices: [option.path],
          confirmation: true,
          confirmLabel: option.confirmLabel,
          label: () => label,
          describe: () => option.describe,
          blocked: (p) => ruinsChoiceBlock(run, nodeId, p),
          apply: (p) => {
            const result = chooseRuinsPath(run, nodeId, p);
            if (!result.ok) return result;
            // Scavenge goes straight to the wares once the picker closes.
            if (p === 'scavenge') {
              this.afterChoose = () => this.browseWares();
              this.status = result.message + saveServiceRun(this.scene);
              return result;
            }
            return this.finish(result);
          },
        }),
      );
      b.classList.add('ruins-path');
      b.dataset.path = option.path;
      // The name stays the label; the effect lines are its description, not part of
      // the name (shown on upright phones only, shopMenu.css).
      b.setAttribute('aria-label', label);
      const effects = el('span', null, 'ruins-path-effects');
      effects.id = `ruins-path-${option.path}-effects`;
      effects.setAttribute('aria-hidden', 'true');
      for (const line of option.effects) effects.append(el('span', line, 'ruins-path-effect'));
      b.setAttribute('aria-describedby', effects.id);
      b.append(effects);
      body.append(b);
    }
  }
  browseWares() {
    const node = this.scene._churchNode;
    this.c.closeChurchOverlay();
    this.scene.handleShop(node, { ruins: true });
  }
  // The Eclipse: Kindle lifts shadow for gold, once per chapel. A service card under Heal
  // all, the Hollow Sun as its icon.
  renderKindle(body, run) {
    const config = run.getEclipseConfig?.();
    if (!run.isEclipseActive?.() || !config) return;
    const price = kindlePrice(run.currentAct, config);
    if (price == null) return;
    const nodeId = this.scene._churchNode?.id;
    if (!kindleOffered({ state: run.eclipse, config, nodeId })) return;
    const amount = Math.max(0, Math.trunc(Number(config.kindleAmount) || 0));
    const shadow = run.eclipse.shadow;
    const phase = eclipsePhase(shadow, config).name;
    let sun;
    try {
      sun = createEclipseSunCanvas((tag) => el(tag), {
        size: 32,
        shadow,
        cap: config.cap,
        phaseIndex: eclipsePhase(shadow, config).index,
        dpr: Math.min(3, globalThis.window?.devicePixelRatio || 1),
        seed: 'kindle',
      });
    } catch {
      sun = null; // the card works without its picture
    }
    const reason = churchKindleBlock(run, nodeId);
    const after = Math.max(0, shadow - amount);
    const lift = Math.min(amount, shadow);
    // A clear sun has nothing to lift: no "−0 shadow" on the (disabled) button.
    const label =
      lift > 0
        ? `Kindle · −${lift} shadow · ${withCommas(price)} G`
        : `Kindle · ${withCommas(price)} G`;
    body.append(
      serviceCard(
        label,
        () =>
          this.choose({
            title: 'Kindle the sun?',
            choices: [nodeId],
            confirmation: true,
            label: () => 'Kindle',
            describe: () =>
              `${withCommas(price)} gold. Shadow ${shadow} → ${after} (${eclipsePhase(after, config).name}). Nodes fall later this act; places already taken stay taken.`,
            blocked: () => churchKindleBlock(run, nodeId),
            apply: () => this.finish(kindleAtChurch(run, nodeId)),
          }),
        {
          icon: sun,
          name: 'Kindle the sun',
          sub: `Now ${phase} · ${shadow} shadow`,
          line: `Lifts ${amount} shadow from the Eclipse, once per church.`,
          warn: reason,
          price: goldAmount(price),
          disabled: !!reason,
          className: 're-kindle',
        },
      ),
    );
  }
  /** The church's bell over a committed vow, heal or revival (the Ruins keep the heal). */
  serviceSfx() {
    return this.scene._churchRuinsMode ? 'sfx_heal' : 'sfx_chime';
  }
  finish(result, flavor = '') {
    if (result.ok) {
      this.scene.registry.get('audio')?.playSFX(this.serviceSfx());
      this.render(result.message + saveServiceRun(this.scene), flavor);
      this.surface.focusContent();
    }
    return result;
  }
  // Promotion: the path chooser, then the rite over the church once the
  // promotion, the gold and the save are committed (a refresh mid-rite
  // keeps all three exactly once).
  promote(unit, nodeId) {
    if (this.child) return;
    const run = this.scene.runManager;
    const gameData = this.scene.gameData;
    const targets = resolvePromotionTargets(unit, gameData.classes, gameData.lords);
    let rite = null;
    this.surface.root.inert = true;
    this.child = new PromotionPathChooser({
      scene: this.scene,
      unit,
      targets,
      gameData,
      title: `Promote ${unit.name}`,
      closeLabel: 'Close',
      note: churchPromoteNote(unit, run),
      // Kingmaker's Oath's +2 shows in the paths and the rite (the altar adds it).
      churchRun: run,
      confirmLabel: (cls) => `Promote to ${cls.name} · ${churchPromotePriceText(unit, run)}`,
      blocked: () => churchPromotionBlock(run, unit, nodeId, gameData),
      apply: (target) => {
        const content = promotionPathContent(unit, target, gameData, { churchRun: run });
        const before = projectUnit(unit);
        const result = promoteAtChurch(run, unit, nodeId, target, gameData);
        if (!result.ok) return result;
        this.scene.registry.get('audio')?.playSFX(this.serviceSfx());
        this.scene._churchPromotionsThisVisit = run.getChurchPromotionCount(nodeId);
        this.flavor = this.c.flavorLine('promotion');
        this.status = result.message + saveServiceRun(this.scene);
        rite = { content, before };
        return result;
      },
      onClose: (cls) => {
        this.child = null;
        const finish = () => {
          if (!this.surface || this.destroyed) return;
          this.surface.root.inert = false;
          this.render();
          this.surface.focusContent();
        };
        const growth = cls && rite ? growthCeremonies(this.scene) : null;
        if (!growth) {
          if (cls)
            void playCue(this.scene, 'promotion_crown', {
              fallbackSfx: 'sfx_levelup',
              waitMs: LEVEL_UP_CUE_WAIT_MS,
            });
          finish();
          return;
        }
        this.child = { destroy: () => {} };
        void growth
          .showPromotionRite({
            unit,
            content: rite.content,
            beforeUnit: rite.before,
            frame: 'screen',
          })
          .finally(() => {
            this.child = null;
            finish();
          });
      },
    });
  }
  choose(options) {
    if (this.child) return;
    this.afterChoose = null;
    this.surface.root.inert = true;
    this.child = new ChoicePicker({
      scene: this.scene,
      ...options,
      onClose: () => {
        this.child = null;
        const next = this.afterChoose;
        this.afterChoose = null;
        if (!this.surface || this.destroyed) return;
        this.surface.root.inert = false;
        if (next) return next();
        this.render();
        this.surface.focusContent();
      },
    });
  }
  /** Read-only unit sheet for a fallen ally, opened from the revive list. */
  fallenDetails(unit) {
    if (this.child) return;
    const fallen = this.scene.runManager.fallenUnits || [];
    this.surface.root.inert = true;
    this.child = new MobileRosterSheet({
      scene: this.scene,
      run: null,
      units: fallen,
      index: Math.max(0, fallen.indexOf(unit)),
      gameData: this.scene.gameData,
      onClose: () => {
        this.child.destroy();
        this.child = null;
        if (!this.surface || this.destroyed) return;
        this.surface.root.inert = false;
        this.surface.focusContent();
      },
    });
  }
  roster() {
    if (this.child) return;
    this.surface.root.inert = true;
    this.child = new MobileRosterSheet({
      scene: this.scene,
      run: this.scene.runManager,
      units: this.scene.runManager.roster,
      overview: true,
      gameData: this.scene.gameData,
      onClose: () => {
        this.child.destroy();
        this.child = null;
        if (!this.surface || this.destroyed) return;
        this.surface.root.inert = false;
        this.render(this.status + saveServiceRun(this.scene));
        this.surface.focusContent();
      },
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
