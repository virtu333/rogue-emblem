import { MenuSurface, element as el, button } from './MenuSurface.js';
import { ARENA_VISIT_SPENT_REASON, getAvailableTiers } from '../engine/ColosseumEngine.js';
import { arenaMaxRounds } from '../engine/ArenaBout.js';
import { getDisplayLevel } from '../engine/UnitManager.js';
import { applyServiceVignette, prefersStill } from './itemMoments.js';
import { arenaLanding, hireBlock, mercenaryBoard } from './arenaUpright.js';
import { dressLeaveButton } from './leaveButton.js';
import { portraitListLayout, watchPortraitListLayout } from './portraitListLayout.js';
import { statTiles } from './referenceDetail.js';
import {
  goldAmount,
  goldText,
  serviceCard,
  serviceFace,
  serviceHealth,
  serviceIcon,
  serviceInfo,
} from './serviceCards.js';
import { menuGlyph } from './menuGlyphs.js';
import { goldPurse } from './goldPurse.js';
import { formatCritChance, formatHitChance, formatStrikes } from './forecastDisplay.js';
import { candidateCards } from './choiceContent.js';
import {
  choiceReducedMotion,
  draftRow,
  fitDraft,
  unitCardLabel,
  unitChoiceCard,
} from './choiceCards.js';
import { unitTemperament } from './unitVoiceDisplay.js';
import { recruitLine } from './growthContent.js';
import { buildXpGauge } from './XpGaugeController.js';
import { canRenderCeremony } from './ceremonyDom.js';
import { withCommas } from '../utils/numberText.js';

/** A tier's crossed blades in its metal. Not a trophy, which is an achievement. Decorative. */
function tierBlades(tier) {
  const mark = el('span', null, 'ach-medal');
  mark.dataset.tier = tier;
  mark.setAttribute('aria-hidden', 'true');
  const blades = menuGlyph('blades');
  if (blades) mark.append(blades);
  return mark;
}

// Mercenary cards compare the whole board (best-of-board marks).
function mercContent(c) {
  return candidateCards(
    c._mercCandidates.map(({ unit }) => unit),
    {
      gameData: c.gameData,
      temperamentOf: (unit) => unitTemperament(c.scene, unit),
    },
  );
}
function mercLabel(u, hireCost) {
  return `${u.name} · ${u.className} · Lv ${getDisplayLevel(u)} · ${withCommas(hireCost)} G${u._hired ? ' · Hired' : ''}`;
}

// The arena never shows the odds as a percentage (a number makes the bout a sum, not a
// call): the fighter says how the bout feels, with a rough range of wins in ten. The bands
// are wide on purpose, and an estimate never claims a certainty it isn't.
const ARENA_ODDS_FEELINGS = [
  { atLeast: 0.9, line: 'This one is mine.', range: '9 or more wins in 10' },
  { atLeast: 0.7, line: 'I like my chances.', range: '7 to 9 wins in 10' },
  { atLeast: 0.5, line: 'I can take this, I think.', range: '5 to 7 wins in 10' },
  { atLeast: 0.3, line: 'It could go either way.', range: '3 to 5 wins in 10' },
  { atLeast: 0.1, line: 'This will be hard. I might not walk out.', range: '1 to 3 wins in 10' },
  { atLeast: 0, line: "I don't like this at all.", range: 'fewer than 1 win in 10' },
];

/** `Edric: "I like my chances." Maybe 7 to 9 wins in 10.` (plus a draw warning when likely). */
export function arenaOddsText(odds, name = 'Your fighter') {
  const win = Number(odds?.win) || 0;
  const feeling = ARENA_ODDS_FEELINGS.find((f) => win >= f.atLeast);
  const draw = odds?.draw >= 0.25 ? ' It may go the distance.' : '';
  return `${name}: "${feeling.line}" Maybe ${feeling.range}.${draw}`;
}

// Responsive presentation only. The controller remains responsible for rolling
// opponents, combat, rewards, hire costs, and per-visit limits.
export class ArenaMenu {
  constructor(controller, title, back) {
    this.c = controller;
    this.surface = new MenuSurface(controller.scene, title, () => {
      if (!this.surface?.destroyed) back();
    });
    this.surface.root.classList.add('service-menu');
    // The gate: the colosseum's painting behind every arena screen, torches breathing.
    this.surface.body.append(
      applyServiceVignette(this.surface.root, 'arena', {
        title: 'Colosseum',
        kicker: 'Arena · Mercenaries',
        still: prefersStill(controller.scene),
        backdrop: true,
      }),
    );
    this.wayOut('Back');
    const purse = goldPurse();
    purse.show(controller.runManager);
    this.surface.header.insertBefore(purse.el, this.surface.header.lastChild);
  }
  /** The header's button: the way out, under this screen's word for it. */
  wayOut(label) {
    dressLeaveButton(this.surface.header.querySelector('button'), label);
  }
  /** The words over the page, shorter than the dialog's own name ("Arena · Choose tier"). */
  heading(words) {
    const title = this.surface.header.querySelector('h2');
    if (title) title.textContent = words;
  }
  /** Upright and sideways are laid out apart: draw the screen again when the phone turns. */
  redrawOnTurn(redraw) {
    this.unwatch = watchPortraitListLayout(() => {
      const c = this.c;
      if (!this.surface.destroyed && !c._sheet && !c._earnedPick) redraw();
    });
  }
  /** A fighter's row by name, whatever it shows. */
  fighterLabel(u) {
    const used = this.c._fightsPerUnit[u.name] || 0;
    return `${u.name} · ${u.className} · Lv ${getDisplayLevel(u)} · HP ${u.currentHP}/${u.stats.HP} · Fights ${used}/${this.c._maxFights}`;
  }
  /** One fighter's face, name and health; `detail` stands under them. */
  fighter(u, { className = '', sub = '' } = {}) {
    const row = el('div', null, `arena-side ${className}`.trim());
    const slot = el('span', null, 'svc-icon');
    slot.setAttribute('aria-hidden', 'true');
    const face = serviceFace(this.c.scene, this.c.gameData, u);
    if (face) slot.append(face);
    const words = el('div', null, 'svc-text');
    words.append(el('h3', u.name, 'svc-name'));
    if (sub) words.append(el('span', sub, 'svc-sub'));
    words.append(serviceHealth(u));
    row.append(slot, words);
    return row;
  }
  text(text) {
    this.surface.body.append(el('p', text));
  }
  /** "Bouts left here: N": the visit's remaining bouts (nothing when no cap is set). */
  boutsLeft() {
    const left = this.c._visitBoutsLeft();
    if (Number.isFinite(left))
      this.surface.body.append(el('p', `Bouts left here: ${left}`, 'arena-bouts-left'));
  }
  /**
   * One choice as a service card (serviceCards.js): `face` is its picture, name, line and
   * price; the label stays the button's name. Without a face it is a plain button.
   */
  action(label, action, reason = '', face = null) {
    const run = () => {
      if (!this.surface.destroyed) action();
    };
    if (face) {
      const card = serviceCard(label, run, { ...face, warn: reason, disabled: !!reason });
      this.surface.body.append(card);
      return card;
    }
    const b = button(label, run);
    b.disabled = !!reason;
    this.surface.body.append(b);
    if (reason) this.text(reason);
    return b;
  }
  focus() {
    const target =
      this.surface.root.querySelector('.service-footer button') ||
      this.surface.body.querySelector('button:not(:disabled)');
    (target || this.surface.root).focus({ preventScroll: true });
    this.surface.body.scrollTop = 0;
    return this;
  }
  destroy() {
    this.unwatch?.();
    this.surface.destroy();
  }
  /** View map / Roster, as the shop and church offer; `back` redraws this screen. */
  tools(back) {
    const tools = el('div', null, 'shop-tools');
    tools.append(
      button('View map', () => {
        if (!this.surface.destroyed) this.c._viewMap(back);
      }),
      button('Roster', () => {
        if (!this.surface.destroyed) this.c._openSheet({ run: this.c.runManager }, back);
      }),
    );
    this.surface.body.append(tools);
  }
  static menu(c) {
    const m = new ArenaMenu(c, 'Colosseum', () => c.leave());
    m.wayOut('Leave');
    m.redrawOnTurn(() => c._showMenu());
    if (portraitListLayout()) {
      c._rollMercenaries();
      arenaLanding(m, c, mercContent(c));
      m.tools(() => c._showMenu());
      return m.focus();
    }
    if (c._saveWarning) m.text(c._saveWarning);
    m.boutsLeft();
    // A spent visit closes the arena (the crowd's reason shows); the board stays open.
    m.action(
      'Arena',
      () => c._showUnitSelect(),
      c._visitBoutsLeft() > 0 ? '' : ARENA_VISIT_SPENT_REASON,
      {
        icon: serviceIcon('Iron Sword'),
        name: 'Arena',
        line: 'Send a fighter for gold and XP. A defeat leaves them at 1 HP.',
        className: 'arena-enter',
      },
    );
    m.action('Mercenary board', () => c._showMercBrowse(), '', {
      icon: serviceIcon('Gold Pouch'),
      name: 'Mercenary board',
      line: 'Hire a sellsword to join the army. One hire per visit.',
      className: 'arena-board',
    });
    m.tools(() => c._showMenu());
    return m.focus();
  }
  static units(c) {
    if (portraitListLayout()) return ArenaMenu.menu(c);
    const m = new ArenaMenu(c, 'Arena · Choose fighter', () => c._showMenu());
    m.redrawOnTurn(() => c._showUnitSelect());
    m.boutsLeft();
    for (const u of c.runManager.roster) {
      const used = c._fightsPerUnit[u.name] || 0;
      m.action(
        m.fighterLabel(u),
        () => {
          c._selectedUnit = u;
          c._showTierSelect();
        },
        c._entryBlock(u),
        {
          icon: serviceFace(c.scene, c.gameData, u),
          name: u.name,
          sub: `${u.className} · Lv ${getDisplayLevel(u)}`,
          extra: serviceHealth(u),
          line: used ? `Fights ${used}/${c._maxFights}` : '',
          className: 'arena-fighter',
        },
      );
    }
    if (!c.runManager.roster.length) m.text('No fighters available.');
    m.tools(() => c._showUnitSelect());
    return m.focus();
  }
  static tiers(c, message) {
    const m = new ArenaMenu(c, 'Arena · Choose tier', () => c._showUnitSelect());
    m.heading('Choose a tier');
    const u = c._selectedUnit;
    const fighter = m.fighter(u, { sub: `${u.className} · Lv ${getDisplayLevel(u)}` });
    serviceInfo(fighter, `${u.name}'s details`, () =>
      c._openSheet({ run: c.runManager, unit: u }, () => c._showTierSelect(message)),
    );
    m.surface.body.append(fighter);
    if (message) m.text(message);
    m.text('The price is the entry fee. A win gives it back.');
    m.boutsLeft();
    // The Mercenary Ledger (an earned blessing) halves every fee: say so once, above the tiers.
    if (getAvailableTiers(c._actId, c._colosseumData).some(([, t]) => c._entryFee(t) < t.entryFee))
      m.text('Mercenary Ledger: entry fees are halved.');
    for (const [name, tier] of getAvailableTiers(c._actId, c._colosseumData)) {
      const fee = c._entryFee(tier);
      const title = name[0].toUpperCase() + name.slice(1);
      m.action(
        `${title} · Win +${withCommas(tier.goldReward)} G · Loss −${withCommas(fee)} G · XP ×${tier.xpMultiplier}`,
        () => {
          c._selectedTier = { name, ...tier };
          c._generateAndShowForecast();
        },
        c._canAffordTier(tier) ? '' : `Requires ${withCommas(fee)} gold.`,
        {
          // The tier's blades, in its metal (achievements.css).
          icon: tierBlades(name),
          name: title,
          sub: `XP ×${tier.xpMultiplier}`,
          line: `Win ${goldAmount(tier.goldReward)} gold`,
          price: goldAmount(fee),
          className: 'arena-tier',
        },
      );
    }
    return m.focus();
  }
  static forecast(c, forecast, odds = null) {
    const m = new ArenaMenu(c, 'Arena · Combat forecast', () => c._showTierSelect());
    m.surface.root.classList.add('arena-forecast');
    m.heading('Combat forecast');
    const grid = el('div', null, 'service-columns');
    for (const [u, f, weapon] of [
      [c._selectedUnit, forecast.attacker, c._fighterWeapon],
      [c._challenger.unit, forecast.defender, c._challenger.unit.weapon],
    ]) {
      const card = el('article', null, 'service-card');
      card.append(
        m.fighter(u, { sub: `${u.className} · Lv ${getDisplayLevel(u)}` }),
        el('p', weapon?.name || 'Unarmed', 'arena-weapon'),
        statTiles(
          [
            { label: 'Damage', value: f.damage },
            { label: 'Hits', value: formatStrikes(f.attackCount) },
            { label: 'Hit', value: formatHitChance(f.hit) },
            { label: 'Crit', value: formatCritChance(f.crit) },
          ],
          { columns: 4 },
        ),
      );
      grid.append(card);
    }
    m.surface.body.append(grid);
    if (odds) {
      m.surface.body.append(el('p', arenaOddsText(odds, c._selectedUnit?.name), 'arena-odds'));
    }
    m.boutsLeft();
    const tier = c._selectedTier;
    const rounds = arenaMaxRounds(c._colosseumData);
    const fee = goldText(c._entryFee(tier));
    const terms = el('dl', null, 'arena-terms');
    for (const [term, words] of [
      ['Entry', `${fee}, paid now`],
      ['Win', `${goldText(tier.goldReward)} and the fee back, full XP`],
      ['Lose', `the fee is gone; ${c._selectedUnit.name} is left at 1 HP`],
      ['Draw', `after ${rounds} rounds: the fee back, a little XP`],
      ['Yield', 'between rounds: the fee is gone, HP is kept'],
    ])
      terms.append(el('dt', term), el('dd', words));
    m.surface.body.append(terms);
    m.text('Rounds go on until one fighter falls. HP lost here stays lost.');
    const fight = button('Fight', () => {
      if (!m.surface.destroyed) c._executeFight();
    });
    fight.className = 're-btn re-btn--primary';
    const footer = el('footer', null, 'service-footer');
    footer.append(fight);
    m.surface.root.append(footer);
    return m.focus();
  }
  /** Between rounds: the round just fought, then fight on or yield. */
  static round(c, { round, maxRounds, lines, fee }) {
    const m = new ArenaMenu(c, `Arena · Round ${round}`, () => c._yieldBout());
    m.wayOut('Yield');
    for (const line of lines) if (line.text) m.text(line.text);
    m.text(`Round ${round} of ${maxRounds}. Both fighters stand.`);
    m.action('Next round', () => c._fightRound());
    m.action(`Yield (forfeit ${withCommas(fee)} G)`, () => c._yieldBout());
    return m.focus();
  }
  static log(c, lines, outcome, tier) {
    const next = () => c._showResult(outcome, tier);
    const m = new ArenaMenu(c, 'Arena · Combat result', next);
    m.wayOut('Continue');
    for (const line of lines) if (line.text) m.text(line.text);
    m.action('Continue', next);
    return m.focus();
  }
  static result(c, outcome, tier, reward, levelUpInfo, xpRecord = null) {
    const m = new ArenaMenu(c, 'Arena · Rewards', () => c._showMenu());
    m.text(
      {
        win: 'Victory!',
        lose: 'Defeat',
        draw: 'Draw: the round limit was reached. Fee returned.',
        yield: 'Yielded: the fee is forfeit.',
      }[outcome],
    );
    const u = c._selectedUnit;
    m.text(`${u.name} · HP ${u.currentHP}/${u.stats.HP}`);
    if (c._saveWarning) m.text(c._saveWarning);
    m.text(
      `Gold ${reward.goldDelta >= 0 ? '+' : ''}${withCommas(reward.goldDelta)} · XP +${reward.xpGained}`,
    );
    // The EXP bar: the battle gauge's gilt bar, filled by the overlay (fillXpGauge) once.
    if (xpRecord && canRenderCeremony()) {
      m.xpView = buildXpGauge(xpRecord);
      m.xpView.gauge.classList.add('is-inline');
      const row = el('div', '', 'xg-inline-row');
      row.append(m.xpView.gauge);
      m.surface.body.append(row);
    }
    if (levelUpInfo) {
      m.text(`Level ${levelUpInfo.from} → ${levelUpInfo.to}`);
      const learned = (levelUpInfo.learnedSkills || []).map(
        (id) => c.gameData.skills?.find((s) => s.id === id)?.name || id,
      );
      if (learned.length) m.text(`Learned: ${learned.join(', ')}`);
      for (const lu of levelUpInfo.ups || [])
        m.text(
          Object.entries(lu.gains || {})
            .filter(([, v]) => v > 0)
            .map(([s, v]) => `${s} +${v}`)
            .join(' · '),
        );
    }
    if (
      (c._levelsGainedThisVisit[u.name] || 0) >=
      (c._colosseumData?.arena?.diminishingReturnsAfterLevels ?? 2)
    )
      m.text('XP diminishing returns active.');
    m.boutsLeft();
    if (c._visitBoutsLeft() <= 0) m.text(ARENA_VISIT_SPENT_REASON);
    if (!c._entryBlock(u) && c._canAffordTier(tier))
      m.action('Fight again', () => c._generateAndShowForecast());
    m.action('Back to colosseum', () => c._showMenu());
    return m.focus();
  }
  static mercs(c) {
    if (portraitListLayout()) return ArenaMenu.menu(c);
    const m = new ArenaMenu(c, 'Mercenary board', () => c._showMenu());
    m.redrawOnTurn(() => c._showMercBrowse());
    m.draft();
    m.text('One hire per visit.');
    const candidates = c._mercCandidates;
    if (candidates.length) {
      const content = mercContent(c);
      const row = draftRow(candidates.length, 'ch-mercs');
      candidates.forEach(({ unit: u, hireCost }, i) => {
        const label = mercLabel(u, hireCost);
        row.append(
          unitChoiceCard({
            scene: c.scene,
            gameData: c.gameData,
            unit: u,
            content: content[i],
            selected: false,
            label: unitCardLabel(
              content[i],
              `${withCommas(hireCost)} G${u._hired ? ' · Hired' : ''}`,
            ),
            seal: { amount: hireCost, after: u._hired ? null : c.runManager.gold - hireCost },
            stamp: u._hired ? 'Hired' : '',
            onSelect: () => {
              if (!m.surface.destroyed) c._showMercConfirm(i);
            },
            // The scripted journeys read and press the card by this text.
            harnessLabel: label,
          }),
        );
      });
      m.surface.body.append(row);
      fitDraft(m.surface.body);
    } else
      m.text(
        c._mercGenerationFailed ? 'Mercenary board unavailable.' : 'No mercenaries available.',
      );
    return m.focus();
  }
  static hire(c, index) {
    if (portraitListLayout()) {
      const m = new ArenaMenu(c, 'Hire a mercenary', () => c._showMercBrowse());
      const { redraw } = mercenaryBoard(m, c, mercContent(c), index);
      m.redrawOnTurn(redraw);
      return m.focus();
    }
    const { unit: u, hireCost } = c._mercCandidates[index];
    const m = new ArenaMenu(c, `Hire ${u.name}`, () => c._showMercBrowse());
    m.redrawOnTurn(() => c._showMercConfirm(index));
    m.draft();
    const content = mercContent(c)[index];
    const reason = hireBlock(c, { unit: u, hireCost });
    const contract = el('div', null, 'ch-contract');
    const row = draftRow(1, 'ch-hire');
    row.append(
      unitChoiceCard({
        scene: c.scene,
        gameData: c.gameData,
        unit: u,
        content,
        selected: true,
        interactive: false,
        label: unitCardLabel(content),
        stamp: u._hired ? 'Hired' : '',
      }),
    );
    const terms = el('section', null, 'ch-terms');
    terms.setAttribute('aria-label', 'Contract');
    terms.append(
      el('h3', 'Contract'),
      el('p', `${withCommas(hireCost)} G`, 'ch-terms-cost'),
      el(
        'p',
        `Hire cost: ${withCommas(hireCost)} G · Gold after hire ${withCommas(c.runManager.gold - hireCost)} G`,
      ),
      el('p', `Roster ${c.runManager.roster.length} · One hire per visit`),
    );
    if (reason) terms.append(el('p', reason, 'ch-terms-warn'));
    // The card's lines may fade on a phone; the contract reads them in full.
    if (content?.lines?.length) {
      terms.append(el('h3', 'Traits and skills'));
      for (const line of content.lines) {
        const p = el('p', null, `ch-terms-line is-${line.kind}`);
        p.append(el('b', line.name), el('span', line.text ? ` ${line.text}` : ''));
        terms.append(p);
      }
    }
    const quote = recruitLine(u, c.gameData?.dialogue, c.gameData?.classes);
    if (quote) terms.append(el('p', `“${quote}”`, 'ch-terms-quote'));
    contract.append(row, terms);
    m.surface.body.append(contract);
    fitDraft(m.surface.body);
    // The mercenary's full sheet (read-only: not yours until hired).
    terms.append(
      button('Details', () => {
        if (!m.surface.destroyed)
          c._openSheet({ run: null, units: c._mercCandidates.map((m) => m.unit), unit: u }, () =>
            c._showMercConfirm(index),
          );
      }),
    );
    const confirm = button('Confirm hire', () => {
      if (!m.surface.destroyed) c._hireMercenary(index);
    });
    confirm.className = 're-btn re-btn--primary';
    confirm.disabled = !!reason;
    const footer = el('footer', null, 'service-footer');
    footer.append(confirm);
    m.surface.root.append(footer);
    return m.focus();
  }
  /** Draft screens: cards fill the body; reduced motion holds them still. */
  draft() {
    this.surface.root.classList.add('ch-arena');
    if (choiceReducedMotion(this.c.scene)) this.surface.root.classList.add('is-still');
  }
}
