import { terrainAsSeen } from '../art/placeLooks.js';
import { sceneHealPreview } from './healTargetPreview.js';
import { ContextHelp } from './ContextHelp.js';
import { contractHelpBlocks } from './contractHudModel.js';
import { renderFormationPanel, startButton } from './FormationPanel.js';
import { objectiveHelp, terrainHelp } from './helpTopics.js';
import { locateUnit, nextReadyUnit, readyUnits } from './UnitLocator.js';
import {
  compactBattleObjective,
  secondaryObjectiveStatus,
  sideObjectiveInputs,
  sidebarCounters,
} from './battleSidebarDisplay.js';
import { bindHoldBattleSpeed, canHoldBattleSpeed } from './HoldBattleSpeed.js';
import { isScriptedBattle } from '../engine/ScriptedBattle.js';
import { objectiveKindOf } from '../engine/BattleObjectives.js';
import { hasEffectiveSkill } from '../engine/EffectiveSkills.js';
import {
  showContextualHint,
  claimContextualHint,
  observeContextualHint,
  isHintTextVisible,
} from './HintDisplay.js';
import {
  forecastProjection,
  projectedFallText,
  BANNER_HOLD_TEXT,
  forecastModifierText,
  forecastNotes,
  forecastReadingPoints,
  forecastTeachingHints,
  formatCritChance,
  formatSideHit,
  formatDamageStrikes,
  triangleText,
} from './forecastDisplay.js';
import {
  ballistaInfo,
  canInspectUnit,
  statusDescriptions,
  statusStaffInfo,
  carriedItemInfo,
  wardInfo,
  terrainRuleLines,
  visibleBallistaAt,
  TERRAIN_DEFENSE_LABEL,
} from '../engine/BattleInformation.js';
import { entityReachInfo } from '../engine/EntityReach.js';
import { guardianCardLines } from '../engine/IronGuardian.js';
import { bindCancelablePress } from '../utils/cancelablePress.js';
import {
  isUnitMenuState,
  canUseDanger,
  isKeyCommand,
  isObjectiveCommand,
  isStaffCommand,
} from './battleMenuModel.js';
import {
  damageStrikes,
  forecastEffectRows,
  forecastEffectsElement,
  TABLED_AFFIXES,
} from './forecastEffects.js';
import { formatWeaponArtEffects, weaponArtUsesLeftText } from './weaponArtDisplay.js';
import { fillWeaponArtRow, weaponArtTitle } from './weaponArtRow.js';
import { weaponArtRunOptions } from '../engine/WeaponArtSystem.js';
import { ignoreRepeatedActivation } from '../utils/domInputBoundary.js';
import { DOM_INPUT_EVENTS } from '../utils/domUI.js';
import { battleItemBrief, battleItemSummary, ITEM_ACTION_NOTE } from './battleItemSummary.js';
import { BattlefieldLab, battlefieldLabEnabled } from './BattlefieldLab.js';
import { appendBattleDetails, battleDetailsModel } from './battleDetails.js';
import { menuGlyph } from './menuGlyphs.js';
import { createHealthBar, hpTextColor } from './healthBar.js';
import { healthBarsBadge } from '../engine/RevivalStones.js';
import { textureImageSource } from './textureImageSource.js';
import { hasInputFocus, pushInputScope, popInputScope } from '../utils/inputFocus.js';
import { InputAction } from '../utils/InputActions.js';
import { getEffectivenessMultiplier } from '../engine/Combat.js';
import { threatSummaryText, threatSummaryTone } from '../engine/ThreatForecast.js';
import { relocatePrompt } from '../engine/StaffRelocation.js';
import { pc98PortraitElement, portraitFaction, portraitIdForUnit } from './portraitArt.js';
import { equippedBadgeElement, EQUIPPED_MARKER } from './equippedBadge.js';
import { itemIcon } from './itemIcons.js';
import { hideWhileFits } from './scrollEdgeCue.js';
import { plannedWeaponUsesNote, weaponUsesShort } from '../engine/ItemKeywords.js';

// A horizontal swipe this long (and clearly more horizontal than vertical)
// across the forecast switches weapons; shorter drags stay taps/scrolls.
const FORECAST_SWIPE_MIN_PX = 44;

const PLAY_STATES = new Set([
  'PLAYER_IDLE',
  'UNIT_SELECTED',
  'UNIT_MOVING',
  'UNIT_MOVED',
  'UNIT_ACTION_MENU',
  'SHOWING_FORECAST',
  'CONFIRMING_ATTACK',
  'ENEMY_PHASE',
  'COMBAT_RESOLVING',
  'TURN_START_RESOLVING',
  'CANTO_MOVING',
  'CANTO_CONFIRM',
]);
const HINTS = {
  PLAYER_IDLE: 'Tap or drag a unit to begin. Pinch to zoom the map.',
  SELECTING_HEAL_TARGET: 'Choose an ally here or on the map. Back returns without using the staff.',
  SELECTING_REMAINS_TARGET: 'Choose remains here or on the map. Back to go back.',
  SELECTING_AREA_CENTER: 'Tap a lit tile to aim; tap it again or Fire to cast. Back to go back.',
  UNIT_MOVING: 'Moving…',
  UNIT_SELECTED: 'Tap a highlighted tile to move.',
  UNIT_ACTION_MENU: 'Choose an action for this unit.',
  CANTO_MOVING: 'Tap a blue tile to ride on, or finish here.',
  CANTO_CONFIRM: 'Wait to end the turn here, or Back to choose another tile.',
  ENEMY_PHASE: 'Enemy turn',
  COMBAT_RESOLVING: 'Resolving combat…',
  TURN_START_RESOLVING: 'Applying turn-start effects…',
  SHOWING_FORECAST: 'Review the forecast before committing.',
  END_TURN_DISMISS: 'Tap the map or Back to keep playing.',
};

// Warp/Rescue: step 1 names the ally to pick, step 2 where the chosen ally lands.
function staffRelocateHint(s, state) {
  if (state !== 'SELECTING_STAFF_ALLY' && state !== 'SELECTING_STAFF_TILE') return null;
  const caster = s.selectedUnit;
  const ally = state === 'SELECTING_STAFF_TILE' ? s.staffRelocateAlly : null;
  return relocatePrompt(caster?.weapon, caster, ally);
}

// Blink Strike: step 1 names the tile to warp to, step 2 the foe to strike from it.
function warpStrikeHint(s, state) {
  if (state !== 'SELECTING_ABILITY_TILE') return null;
  const step = s._pendingAbility?.step;
  if (step === 'destination')
    return 'Tap a lit tile to warp to: you strike a foe from there. Back to go back.';
  if (step === 'target') return 'Tap a foe to strike from the outlined tile. Back to choose another tile.'; // prettier-ignore
  return null;
}

// Item rows teach their long press once: the hint line shows until the player
// has opened a row's details (per device; storage blocked = never nag).
const ITEM_HOLD_KEY = 'emblem_rogue_tip_hold_item';
function itemHoldLearned() {
  try {
    return localStorage.getItem(ITEM_HOLD_KEY) === '1';
  } catch {
    return true;
  }
}
function markItemHoldLearned() {
  try {
    localStorage.setItem(ITEM_HOLD_KEY, '1');
  } catch {
    /* optional */
  }
}

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = String(text);
  return node;
}

/**
 * "×3" after a stoned boss's HP line: the health bars it has left (engine/RevivalStones.js).
 * Nothing for a unit with one bar left or none to begin with.
 */
/** "(12/20)": the equipped weapon's uses left this battle, or null when it has no count. */
function usesCount(unit) {
  const short = weaponUsesShort(unit?.weapon, unit);
  return short ? el('span', 'mb-uses', `(${short})`) : null;
}

/**
 * "12/20 uses" beside the forecast's weapon name (durability, engine/WeaponUses.js), in
 * place of the notes' line so an upright phone keeps both sides in view; null when the
 * weapon has no count.
 */
function forecastUsesTag(weapon, unit) {
  const short = weaponUsesShort(weapon, unit);
  if (!short) return null;
  // Upright, a weapon with every use left says nothing (portraitBattle.css).
  const [left, max] = short.split('/');
  return el('span', `mb-weapon-uses${left === max ? ' is-full' : ''}`, `${short} uses`);
}

/** The weapon triangle beside a side's weapon, upright: ▲ favoured, ▼ against, or null. */
function triangleMark(forecast, attacking) {
  const bonus = forecast?.display?.triangle;
  if (!triangleText(forecast)) return null;
  const favoured = bonus.damage > 0 === attacking;
  const mark = el(
    'span',
    `mb-triangle mb-upright-only ${favoured ? 'is-up' : 'is-down'}`,
    favoured ? '▲' : '▼',
  );
  mark.setAttribute('role', 'img');
  mark.setAttribute('aria-label', favoured ? 'Triangle advantage' : 'Triangle disadvantage');
  return mark;
}

/** What a number's helper is, for its colour: a trait, a Mark, else a skill. */
function modifierKind({ id = '' } = {}) {
  return id.startsWith('trait_') ? 'trait' : id.startsWith('mark_') ? 'mark' : 'skill';
}

function appendHealthBarsBadge(line, unit) {
  const badge = healthBarsBadge(unit);
  if (badge) line.append(' ', el('span', 'mb-hp-bars', badge));
}

/**
 * The unit card's line for a foe's status staff, or null. The staff is gear beside the
 * weapon, outside the inventory, so the card names it ("Hush Staff · Range 3-7 · 1/2
 * uses"; "· spent" once used up): the caster behind the Danger zone's violet outline can be
 * found by tapping it. The card shows only a unit the player may inspect.
 */
export function statusStaffGearLine(unit) {
  const text = statusStaffInfo(unit)?.text;
  return text ? el('p', 'mb-gear', text) : null;
}

/**
 * The rail's objective button: the label it shows and the details it opens. The kind a battle is
 * played as (a defeat map's legacy string is rout) and its own goal sentence come from the
 * scene, never from the legacy string alone.
 */
export function objectiveRail(s) {
  const text = s.objectiveText?.text || objectiveKindOf(s.battleConfig) || 'Battle';
  return {
    compact: compactBattleObjective(text),
    help: () =>
      objectiveHelp(
        text,
        s._bossPresence?.summaryLine?.(),
        objectiveKindOf(s.battleConfig),
        s.objectiveGoalLine?.() || '',
      ),
  };
}

/**
 * The terrain card's move preview: how many visible foes could strike this tile next
 * phase. Crimson when one can; violet (the status eyes' colour) when only status
 * staves can, so that tile never looks safe; plain otherwise. Each " · " clause is
 * its own unbreakable span with a plain space between, so a narrow card wraps
 * between clauses ("… can reach" / "· fog may hide more"), never inside one; the
 * line's text stays exactly threatSummaryText.
 */
export function threatPreviewLine(result) {
  const tone = threatSummaryTone(result);
  const line = el(
    'span',
    tone === 'clear' ? 'mb-threat-line' : `mb-threat-line mb-threat-line--${tone}`,
  );
  // In reach, but nobody would go for this unit here: a caution, not an alarm.
  if (tone === 'reached' && result.aimed === 0 && !result.hazards?.length)
    line.classList.add('is-unaimed');
  threatSummaryText(result)
    .split(' · ')
    .forEach((clause, i) => {
      if (i) line.append(' ');
      // The good news and the aside about fog stay calm inside an alarmed line.
      const calm = /^(none target|fog may)/.test(clause) ? ' is-calm' : '';
      const span = el('span', `mb-threat-clause${calm}`);
      // The dot is a box of its own, so a line that starts with one can hide it (CSS).
      if (i) span.append(el('span', 'mb-threat-dot', '· '));
      span.append(clause);
      line.append(span);
    });
  line.dataset.threatCount = String(result?.count ?? 0);
  return line;
}

/** The forecast attacker's planned weapon (confirm equips it); else the equipped one. */
function forecastWeapon(config) {
  return config?.weapon !== undefined ? config.weapon : config?.attacker?.weapon || null;
}

/**
 * The action-menu command pinned in the fixed dock beside Danger, so it never needs a
 * scroll: Wait, the most common command (playtest 4: a six-command menu pushed it below
 * the fold at 844×390). Only the unit's own action menu pins it; submenus, the
 * end-turn prompt and every other state keep the dock as it was. The command keeps its
 * place in the menu's focus order (last, as on the desktop canvas menu), which is also
 * where the dock sits: below the scrolling list.
 */
export function pinnedRailCommand(menu, { state, submenu = false, endTurnPending = false } = {}) {
  if (!isUnitMenuState(state) || submenu || endTurnPending || !menu?.items) return null;
  return menu.items.find((item) => item?.id === 'wait') || null;
}

/**
 * The upright rail (portrait mode, portraitBattle.css) is a short strip under the
 * board: terrain details or a Cancel row pushed End turn below the fold at 375×667
 * (playtest 2026-09-26). There End turn joins the fixed dock beside a compact Danger
 * whenever it is offered, as Wait does in a unit's menu. The sideways rail is tall
 * and keeps End turn in the command stack.
 */
export function dockedEndTurn({ state, uprightRail = false, endTurnPending = false } = {}) {
  return (
    Boolean(uprightRail) && !endTurnPending && ['PLAYER_IDLE', 'UNIT_SELECTED'].includes(state)
  );
}

/** The rail is laid out upright (the portrait-battle-capable rules in portraitBattle.css). */
export function uprightBattleRail(env = globalThis) {
  const root = env?.document?.documentElement;
  if (!root?.classList.contains('portrait-battle-capable') || !root.classList.contains('touch-ui'))
    return false;
  try {
    // One live MediaQueryList per window: the rail asks every frame, and matchMedia
    // parses its query and allocates on each call.
    let query = portraitQueries.get(env);
    if (query === undefined) {
      query = env.matchMedia?.('(orientation: portrait)') || null;
      portraitQueries.set(env, query);
    }
    return query?.matches === true;
  } catch {
    return false;
  }
}
const portraitQueries = new WeakMap();

// A unit is being moved or acted with: the upright rail gives its header to that unit
// (portraitBattle.css hides the turn and objective row) so its commands, lists and
// the tile it chose fit the short strip without a scroll.
const UNIT_FOCUS_STATES = new Set([
  'UNIT_SELECTED',
  'UNIT_MOVING',
  'UNIT_ACTION_MENU',
  'CANTO_MOVING',
  'CANTO_CONFIRM',
  'SHOWING_FORECAST',
  'CONFIRMING_ATTACK',
]);

/** The rail is about one unit's action (its header yields to it on the upright rail). */
export function unitFocusedRail({ state = '', selected = false, menu = false } = {}) {
  if (!selected) return false;
  if (isUnitMenuState(state)) return Boolean(menu);
  return UNIT_FOCUS_STATES.has(state) || state.startsWith('SELECTING_');
}

/**
 * Column spans (of six) for a unit's usable commands on the upright rail, so every row
 * is filled: three across, a last pair split in halves, and never one command alone
 * beside empty cells (four read as two pairs, seven as three, two and two). Pure.
 */
export function commandSpans(count) {
  const n = Math.max(0, Math.floor(count) || 0);
  if (n === 1) return [6];
  const spans = Array(n).fill(2);
  const wide = n % 3 === 2 ? 2 : n % 3 === 1 ? 4 : 0;
  for (let i = n - wide; i < n; i++) spans[i] = 3;
  return spans;
}

// A view over BattleScene's existing actions. Combat calculations and move rules
// remain in the scene/engine; this layer only owns DOM presentation and gestures.
export class MobileBattleHUD {
  constructor(scene) {
    this.scene = scene;
    this.wrapper = document.getElementById('game-wrapper');
    this.root = el('aside', 'mobile-battle-hud');
    this.root.setAttribute('aria-label', 'Battle commands');
    this.root.hidden = true;
    this.root.tabIndex = -1;
    this.phase = el('div', 'mb-phase');
    // The open contract (ContractHudController) has its own row under the turn counters: the
    // upright rail gives it the rail's whole width, so the longest wording keeps one line.
    this.contractSlot = el('div', 'mb-contract-slot');
    this.summary = el('div', 'mb-summary');
    this.objective = el('div', 'mb-objective-slot');
    this.terrain = el('div', 'mb-terrain-slot');
    this.body = el('div', 'mb-body');
    this.speedHold = el('button', 'mb-button', 'Hold to speed up');
    this.speedHold.type = 'button';
    this.speedHold.hidden = true;
    this.speedHold.setAttribute('aria-pressed', 'false');
    this.disposeSpeedHold = bindHoldBattleSpeed(this.speedHold, scene);
    // Fixed dock under the scrolling command stack: Danger never needs a scroll.
    this.dock = el('div', 'mb-dock');
    this.moreCue = el('div', 'mb-scroll-cue');
    this.moreCue.setAttribute('aria-hidden', 'true');
    this.moreCue.hidden = true;
    // Edge fades are overlays, not a mask: a mask would also hide the Battle
    // details popover, which escapes the scroll box.
    this.fadeTop = el('div', 'mb-scroll-fade is-top');
    this.fadeBottom = el('div', 'mb-scroll-fade is-bottom');
    for (const fade of [this.fadeTop, this.fadeBottom]) {
      fade.setAttribute('aria-hidden', 'true');
      fade.hidden = true;
    }
    this.root.append(
      this.phase,
      this.contractSlot,
      this.objective,
      this.terrain,
      this.summary,
      this.speedHold,
      this.body,
      this.fadeTop,
      this.fadeBottom,
      this.moreCue,
      this.dock,
    );
    this.body.addEventListener('scroll', () => this.syncScrollCues(), { passive: true });
    this.wrapper.append(this.root);
    this._onTouchInput = (event) => this.setTouchDriven(event.pointerType === 'touch');
    this._onKeyInput = () => this.setTouchDriven(false);
    document.addEventListener('pointerdown', this._onTouchInput, true);
    document.addEventListener('keydown', this._onKeyInput, true);
    for (const type of DOM_INPUT_EVENTS)
      this.root.addEventListener(type, (event) => event.stopPropagation());
    this.root.addEventListener('keyup', (event) => event.stopPropagation());
    this.root.addEventListener('keydown', (event) => {
      if (ignoreRepeatedActivation(event)) return;
      if (!this.available()) return;
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        this.scene.requestCancel({ cancelAction: true });
        return;
      }
      if (!this.menu || !isUnitMenuState(this.scene.battleState)) return;
      // Keep native Enter/Space activation and Tab, but prevent the scene from
      // also acting on this key after the DOM control has handled it.
      event.stopPropagation();
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault();
        this.scene._menuFocus?.move(event.key === 'ArrowDown' ? 1 : -1);
      }
    });
    this.menu = null;
    this.forecast = null;
    this.endTurnPending = null;
    this.visible = false;
    this.lastSnapshot = '';
    if (battlefieldLabEnabled()) this.lab = new BattlefieldLab(this);
  }

  available({ allowTurnStart = false } = {}) {
    const s = this.scene;
    // An EXP gauge holds the pad over the scene but blocks nothing: the rail stays live
    // (and lit) under it, and a press on it skips the gauge first (XpGaugeController).
    const sceneInput = hasInputFocus(s) || s._xpGauge?.holdsFocusOf?.(s) === true;
    return (
      (sceneInput || (this.modal && hasInputFocus(this))) &&
      (!s.isStoryInputLocked() || (allowTurnStart && s.battleState === 'TURN_START_RESOLVING')) &&
      !s.pauseOverlay?.visible &&
      !s.unitDetailOverlay?.visible &&
      !s.visionDialog &&
      !s.rosterOverlay?.visible
    );
  }

  /**
   * The open contract's line in the counters row ("Contract · Under par", "— missed"): a compact
   * button whose tap opens the terms (the objective's pattern). Hover and long-press read its title.
   */
  contractLine(model) {
    const s = this.scene;
    const line = this.button(
      model.text,
      () => {
        this.help = new ContextHelp(s, this.root, 'Contract', contractHelpBlocks(model), () => {
          this.help = null;
          this.lastSnapshot = '';
          this.sync();
          this.contractSlot.querySelector('.mb-contract')?.focus({ preventScroll: true });
        });
      },
      `mb-contract is-${model.status}`,
    );
    line.title = model.title;
    line.dataset.contract = model.goal;
    line.setAttribute('aria-label', model.title);
    return line;
  }

  button(label, action, className = '', onLongPress = null) {
    const button = el('button', `mb-button ${className}`, label);
    button.type = 'button';
    bindCancelablePress(
      button,
      () => {
        action();
        this.lastSnapshot = '';
        this.sync();
      },
      {
        enabled: () => this.available() && (!hasInputFocus(this) || this.modal?.contains(button)),
        onLongPress: onLongPress
          ? () => {
              onLongPress();
              this.lastSnapshot = '';
              this.sync();
              // The hold usually rebuilds the rail: the lifting finger's click
              // would land on the new copy of this control (which never saw
              // the press) and fire its tap action too. Swallow that one click.
              this.swallowNextClick();
            }
          : null,
      },
    );
    return button;
  }

  /** Ignore the click that follows a completed hold, wherever in the rail it lands. */
  swallowNextClick(ms = 600) {
    const root = this.root;
    if (!root?.addEventListener) return;
    const swallow = (event) => {
      event.preventDefault();
      event.stopPropagation();
      done();
    };
    const timer = setTimeout(() => done(), ms);
    const done = () => {
      clearTimeout(timer);
      root.removeEventListener('click', swallow, true);
    };
    root.addEventListener('click', swallow, true);
  }

  requestEndTurn() {
    const s = this.scene;
    if (!this.available() || !s.canForceEndTurn()) return false;
    this.endTurnPending = { state: s.battleState, turn: s.turnManager.turnNumber };
    this.lastSnapshot = '';
    this.sync();
    this.body.querySelector('button')?.focus({ preventScroll: true });
    return true;
  }

  /**
   * Close the end-turn confirm without ending the turn. Back, Escape, a tap on the
   * board or off it all reach here (BattleScene.requestCancel, InputController.onClick),
   * so the confirm needs no Keep playing button of its own.
   */
  cancelEndTurn() {
    if (!this.endTurnPending) return false;
    this.endTurnPending = null;
    this.lastSnapshot = '';
    this.sync();
    return true;
  }

  showMenu(items, objects) {
    this.menu = { items, objects, unit: this.scene.selectedUnit };
    this.expandedItem = null; // a new menu opens with every row brief
    if (items.some((entry) => entry.item?.type === 'Consumable'))
      showContextualHint(
        this.scene,
        'battle_consumable_supply',
        'Consumable uses do not refill. Check the effect and remaining uses before spending your run supply.',
      );
    else if (items.some((entry) => entry.item?.type === 'Staff'))
      showContextualHint(
        this.scene,
        'battle_staff_scope',
        'Staff uses refill at the start of every battle. Use healing now when it helps your army.',
      );
    for (const object of objects || []) object.setVisible?.(false);
    this.scene._hideWeaponDetailTooltip();
    this.lastSnapshot = '';
    this.sync();
  }

  /**
   * Whether the player's last input was a touch. The keyboard and pad cursor (the gold ring
   * on the focused command) is not drawn then: on a phone it read as advice to press it.
   */
  setTouchDriven(touch) {
    this.root?.classList.toggle('is-touch-driven', Boolean(touch));
  }

  /** Focus a menu row's rail button: `source` is the row's item, or (older menus) its canvas row. */
  focusMenuItem(source) {
    if (!source) return;
    const item = this.menu?.items.find((entry) => entry === source || entry.button === source);
    if (!item?.domButton || !this.available()) return;
    item.domButton.focus({ preventScroll: true });
    item.domButton.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }

  hideMenu() {
    this.menu = null;
    this.lastSnapshot = '';
  }

  showForecast(config) {
    this.hideForecast();
    this.forecast = config;
    const modal = el('div', 'mb-forecast-backdrop');
    const panel = el('section', 'mb-forecast');
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-modal', 'true');
    panel.setAttribute('aria-label', 'Combat forecast');
    const heading = el('header', 'mb-forecast-footer');
    const title = el('h2', '', 'Combat forecast');
    title.style.flex = '2';
    title.style.alignSelf = 'center';
    heading.append(title);
    panel.append(heading);
    const sides = el('div', 'mb-forecast-sides');
    sides.append(
      this.forecastSide(config.attacker, config.defender, config.forecast.attacker, true, config),
      this.forecastSide(config.defender, config.attacker, config.forecast.defender, false, config),
    );
    const scroll = (direction) => {
      sides.scrollTop += direction * Math.max(48, sides.clientHeight * 0.75);
    };
    const scrollControls = [];
    for (const [label, direction] of [
      ['Read above', -1],
      ['Read below', 1],
    ]) {
      const control = this.button(label, () => scroll(direction));
      control.setAttribute(
        'aria-label',
        direction < 0 ? 'Scroll forecast up' : 'Scroll forecast down',
      );
      heading.append(control);
      scrollControls.push(control);
    }
    // Shown only while the forecast has more to read than fits.
    this.forecastScroll?.destroy();
    this.forecastScroll = hideWhileFits(sides, scrollControls);
    // The prologue's first battle opens on HP, damage and Hit (mobileBattle.css `is-basic`).
    if (this.scene._prologue?.basicForecast?.())
      sides.append(this.moreNumbersButton(panel, () => this.forecastScroll?.update?.()));
    const forecastNote = el('ul', 'mb-detail mb-reading');
    for (const point of forecastReadingPoints(config.forecast))
      forecastNote.append(el('li', '', point));
    forecastNote.style.gridColumn = '1 / -1';
    // Upright, the footer's ⓘ opens it, and it carries the lines the sheet itself leaves out.
    const triangle = triangleText(config.forecast);
    if (triangle)
      forecastNote.prepend(
        el('li', 'mb-upright-only', `▲▼ ${triangle} for ${config.attacker.name}`),
      );
    if (forecastProjection(config.forecast))
      forecastNote.prepend(
        el('li', 'mb-upright-only', 'HP after: if all hits land, with no crits or skill effects.'),
      );
    const explanation = el('details', 'mb-detail mb-how-to-read');
    explanation.append(el('summary', '', 'How to read this forecast'), forecastNote);
    explanation.style.gridColumn = '1 / -1';
    sides.append(explanation);
    if (forecastProjection(config.forecast))
      panel.append(
        el(
          'p',
          'mb-projection-assumption mb-detail',
          'HP estimate: if all hits land; no crits/procs.',
        ),
      );
    panel.append(sides);
    const footer = el('div', 'mb-forecast-footer');
    const cancel = this.button(
      'Back',
      () => this.scene.requestCancel({ allowPause: false, cancelAction: true }),
      'mb-leave',
    );
    cancel.prepend(menuGlyph('back'));
    cancel.dataset.forecastRole = 'cancel';
    const confirm = this.button(
      'Attack',
      () => {
        if (this.forecast !== config || this.scene.battleState !== 'SHOWING_FORECAST') return;
        this.scene.confirmForecastCombat();
      },
      'mb-primary',
    );
    confirm.dataset.forecastRole = 'confirm';
    confirm.setAttribute('aria-label', 'Confirm attack');
    const info = this.button('', () => {
      explanation.open = !explanation.open;
      info.setAttribute('aria-expanded', String(explanation.open));
      this.forecastScroll?.update?.();
      if (explanation.open) explanation.scrollIntoView({ block: 'nearest' });
    });
    info.className = 're-info-btn mb-upright-only';
    info.append(el('span', 're-info-glyph', 'i'));
    info.setAttribute('aria-label', 'How to read this forecast');
    info.dataset.forecastRole = 'explain';
    info.setAttribute('aria-expanded', 'false');
    footer.append(cancel, confirm, info);
    panel.append(footer);
    this.bindForecastSwipe(sides, config);
    // The backdrop intercepts taps; only the explicit confirm action commits.
    for (const type of DOM_INPUT_EVENTS)
      modal.addEventListener(type, (event) => event.stopPropagation());
    const moveFocus = (delta) => {
      // A hidden scroll button can't take focus: a step onto it would stall.
      const buttons = [...panel.querySelectorAll('button:not(:disabled):not([hidden])')];
      const index = buttons.indexOf(document.activeElement);
      buttons[(index + delta + buttons.length) % buttons.length]?.focus({ preventScroll: true });
    };
    modal.addEventListener('keyup', (event) => event.stopPropagation());
    modal.addEventListener('keydown', (event) => {
      if (ignoreRepeatedActivation(event)) return;
      event.stopPropagation();
      if (event.key === 'Escape') {
        event.preventDefault();
        if (this.available()) this.scene.requestCancel({ allowPause: false, cancelAction: true });
      } else if (
        (event.key === 'ArrowLeft' || event.key === 'ArrowRight') &&
        config.validWeapons.length > 1 &&
        !event.shiftKey
      ) {
        event.preventDefault();
        if (this.available()) this.scene._cycleForecastWeapon(event.key === 'ArrowLeft' ? -1 : 1);
      } else if (event.key === 'Tab' || event.key.startsWith('Arrow')) {
        event.preventDefault();
        moveFocus(event.shiftKey || ['ArrowUp', 'ArrowLeft'].includes(event.key) ? -1 : 1);
      } else if (event.key === 'PageDown' || event.key === 'PageUp') {
        event.preventDefault();
        scroll(event.key === 'PageDown' ? 1 : -1);
      }
    });
    modal.append(panel);
    this.wrapper.append(modal);
    this.modal = modal;
    if (this.available() && this.scene.battleState === 'SHOWING_FORECAST') {
      const hp = config.weaponArt
        ? this.scene._getWeaponArtHpAfterCost(config.attacker, config.weaponArt)
        : config.forecast.attacker.hp;
      for (const hint of forecastTeachingHints(config.forecast, hp)) {
        if (!claimContextualHint(this.scene, hint.id)) continue;
        const note = el('p', 'mb-detail', hint.text);
        note.style.gridColumn = '1 / -1';
        note.setAttribute('role', 'status');
        sides.append(note);
        this._stopForecastHint = observeContextualHint(
          this.scene,
          hint.id,
          hint.text,
          () =>
            isHintTextVisible(note) &&
            !modal.hidden &&
            !modal.inert &&
            this.scene.battleState === 'SHOWING_FORECAST',
        );
        break;
      }
    }

    // The shared bus dispatches to its top scope only. BattleScene retains its
    // base scope, so one pad press cannot also move/confirm the map cursor.
    let previousControl = null;
    pushInputScope(
      this,
      (action, payload) => {
        if (
          this.forecast !== config ||
          this.scene.battleState !== 'SHOWING_FORECAST' ||
          !this.available()
        )
          return;
        if (action === InputAction.NAVIGATE) moveFocus(payload?.dy || payload?.dx || 1);
        else if (action === InputAction.CONFIRM && panel.contains(document.activeElement))
          document.activeElement.click();
        else if ([InputAction.CANCEL, InputAction.PAUSE].includes(action))
          this.scene.requestCancel({
            allowPause: false,
            cancelAction: action === InputAction.CANCEL,
          });
        else if (action === InputAction.PREV_UNIT) this.scene._cycleForecastWeapon(-1);
        else if (action === InputAction.NEXT_UNIT) this.scene._cycleForecastWeapon(1);
      },
      (isTop) => {
        if (!isTop && panel.contains(document.activeElement))
          previousControl = document.activeElement;
        this.sync();
        if (isTop && !modal.hidden)
          (previousControl?.isConnected ? previousControl : footer.querySelector('button'))?.focus({
            preventScroll: true,
          });
      },
    );
    this.lastSnapshot = '';
    this.sync();
    if (!modal.hidden) footer.querySelector('button')?.focus({ preventScroll: true });
  }

  /**
   * "More numbers": the sheet's `is-basic` class hides everything a first attack can be
   * judged without; the button shows it, and stays as the player left it for the battle.
   * A button, not a <details>: arrows, Tab and the pad walk the sheet's buttons.
   */
  moreNumbersButton(panel, onToggle) {
    const button = this.button('', () => {
      this.moreNumbers = !this.moreNumbers;
      apply();
      onToggle();
    });
    button.className = 'mb-more-numbers';
    button.dataset.forecastRole = 'more';
    const apply = () => {
      panel.classList.toggle('is-basic', !this.moreNumbers);
      button.setAttribute('aria-expanded', String(Boolean(this.moreNumbers)));
      button.textContent = this.moreNumbers ? 'Fewer numbers' : 'More numbers';
    };
    apply();
    return button;
  }

  forecastSide(unit, opponent, info, attacking, config) {
    // The attacker fights with the planned weapon, which is not equipped until confirm.
    const weapon = attacking ? forecastWeapon(config) : unit.weapon;
    const side = el('article', `mb-forecast-side ${attacking ? 'mb-ally' : 'mb-enemy'}`);
    side.append(el('div', 'mb-eyebrow', attacking ? 'Your attack' : 'Enemy response'));
    const portraitKey = this.scene._getPortraitKey(unit);
    const pc98Id = portraitIdForUnit(unit, this.scene.gameData || {});
    if (pc98Id) {
      side.append(
        pc98PortraitElement({
          id: pc98Id,
          size: 48,
          faction: portraitFaction(unit, pc98Id),
          className: 'mb-portrait',
        }),
      );
    } else if (portraitKey && this.scene.textures.exists(portraitKey)) {
      const source = textureImageSource(this.scene.textures.get(portraitKey));
      if (source) {
        const portrait = el('img', 'mb-portrait');
        portrait.src = source;
        portrait.alt = '';
        side.append(portrait);
      }
    }
    // The name and HP line share a wrapper: `display: contents` on the landscape sheet
    // (unchanged layout); the upright sheet sets them on one row (portraitBattle.css).
    const who = el('div', 'mb-forecast-who');
    // A word too long for half an upright sheet sets smaller, never breaks.
    const longWord =
      Math.max(
        ...String(unit.name)
          .split(/\s+/)
          .map((word) => word.length),
      ) > 8;
    who.append(el('h3', longWord ? 'is-long' : '', unit.name));
    side.append(who);
    const projection = forecastProjection(config.forecast);
    const hpAfter = projection ? (attacking ? projection.attackerHP : projection.defenderHP) : null;
    const hp = el('div', 'mb-hp', `HP ${unit.currentHP} / ${unit.stats.HP}`);
    // Lead with the outcome: the projected HP (or KO) right beside current HP. A side the
    // Unbroken Banner would hold says so, even when it already stands at 1 HP.
    const holds = projection?.holds === (attacking ? 'attacker' : 'defender');
    if (holds) hp.append(el('span', 'mb-hp-after mb-hp-held', ` → ${BANNER_HOLD_TEXT}`));
    else if (Number.isFinite(hpAfter) && hpAfter !== unit.currentHP)
      hp.append(
        el(
          'span',
          `mb-hp-after${hpAfter === 0 ? ' mb-hp-ko' : ''}`,
          hpAfter === 0
            ? ` → ${projectedFallText(projection, attacking ? 'attacker' : 'defender')}`
            : ` → ${hpAfter}`,
        ),
      );
    appendHealthBarsBadge(hp, unit);
    who.append(hp);
    side.append(
      createHealthBar(
        unit,
        projection ? (attacking ? projection.attackerHP : projection.defenderHP) : null,
      ),
    );
    const afterCost = config.weaponArt
      ? this.scene._getWeaponArtHpAfterCost(config.attacker, config.weaponArt)
      : config.forecast.attacker.hp;
    if (attacking || info.canCounter) {
      const stats = el('dl', 'mb-stats');
      // Each kind of number has its own shape: damage plain and largest,
      // strikes as a multiplier, chances as percentages.
      for (const [name, value, kind] of [
        ['Damage', formatDamageStrikes(info), 'damage'],
        ['Hit', formatSideHit(info), 'hit'],
        ['Crit', formatCritChance(info.crit), 'crit'],
        ['AS', `${info.as}`, 'speed'],
      ]) {
        const pair = el('div', `mb-stat-${kind}`);
        pair.dataset.stat = kind;
        // Upright there is room for the whole of "Attack speed" (portraitForecast.css).
        const number = el('dd', '', kind === 'damage' ? '' : value);
        if (kind === 'damage') number.append(...damageStrikes(value));
        const term = el('dt', '', kind === 'speed' ? '' : name);
        if (kind === 'speed')
          term.append(
            el('span', 'mb-sideways-only', name),
            el('span', 'mb-upright-only', 'Attack speed'),
          );
        pair.append(term, number);
        stats.append(pair);
      }
      side.append(stats);
    }
    const effects = forecastEffectsElement(
      forecastEffectRows(config.forecast, this.scene.gameData?.affixes),
      attacking ? 'attacker' : 'defender',
    );
    if (effects) side.append(effects);
    if (!attacking && config.targetCount >= 2 && config.targetIndex >= 0)
      side.append(this.forecastStepper('target', config));
    if (attacking && !config.weaponArt && config.validWeapons.length > 1)
      side.append(this.forecastStepper('weapon', config));
    else {
      const label = el('div', 'mb-weapon', weapon?.name || 'Unarmed');
      const mark = weapon && triangleMark(config.forecast, attacking);
      if (mark) label.append(mark);
      if (attacking && weapon && weapon === config.equippedWeapon)
        label.append(equippedBadgeElement());
      const uses = attacking && forecastUsesTag(weapon, config.attacker);
      if (uses) label.append(uses);
      side.append(label);
    }
    const usesNote = attacking && plannedWeaponUsesNote(weapon, config.attacker);
    const notes = el('div', 'mb-forecast-notes');
    if (attacking && config.weaponArt) notes.append(this.forecastArt(unit, config));
    const triangle = triangleText(config.forecast);
    for (const note of forecastNotes(
      config.forecast,
      attacking,
      afterCost,
      { planned: weapon, equipped: config.equippedWeapon, unit: config.attacker },
      { tabled: true },
    ).filter((n) => !n.startsWith('If all hits land:') && n !== usesNote))
      // Why it can't strike back stands where its numbers would.
      if (note.startsWith('Cannot counter')) {
        side.append(el('p', 'mb-notice mb-no-counter', note));
      } else
        notes.append(
          el(
            'p',
            `mb-notice${note === info.lessonNote ? ' mb-lesson' : ''}${note === triangle ? ' mb-triangle-note' : ''}`,
            note,
          ),
        );
    if (
      weapon &&
      (attacking || info.canCounter) &&
      getEffectivenessMultiplier(weapon, opponent) > 1
    )
      notes.append(el('p', 'mb-notice', 'Effective damage'));
    for (const skill of info.skills || []) {
      if (attacking && skill.name === config.weaponArt?.name) continue; // Its own block above.
      const detail = forecastModifierText(skill, unit, this.scene.gameData);
      if (detail) {
        const disclosure = el('details', `mb-detail mb-modifier is-${modifierKind(skill)}`);
        disclosure.append(el('summary', '', skill.name), el('p', '', detail));
        notes.append(disclosure);
      } else notes.append(el('p', 'mb-detail', skill.name));
    }
    if (hasEffectiveSkill(unit, 'miracle', { weapon }))
      notes.append(el('p', 'mb-detail', `Reprieve: ${unit._miracleUsed ? 'used' : 'ready'}`));
    if (attacking && config.gamblerLine) notes.append(el('p', 'mb-notice', config.gamblerLine));
    for (const note of info.affixNotes || []) {
      const disclosure = el('details', 'mb-detail mb-affix');
      disclosure.open = Boolean(note.showDescription);
      disclosure.append(
        // The table says what these do here; the rest say it on their own line.
        el(
          'summary',
          'mb-notice',
          TABLED_AFFIXES.has(note.affixId) ? note.name : `${note.name} · ${note.text}`,
        ),
        el('p', '', note.description),
      );
      notes.append(disclosure);
    }
    // Upright, each side's notes run the sheet's width under its name (portraitBattle.css).
    notes.dataset.who = unit.name;
    side.append(notes);
    return side;
  }

  /** The planned weapon art: its name and price, then what it does, then uses once some are spent. */
  forecastArt(unit, config) {
    const art = config.weaponArt;
    const cost = this.scene._formatWeaponArtCostLabel(unit, art);
    const after = this.scene._getWeaponArtHpAfterCost(unit, art);
    const block = el('div', 'mb-forecast-art');
    const head = el('p', 'mb-notice');
    head.append(el('strong', '', art.name));
    if (after !== unit.currentHP)
      head.append(' ', el('span', 'mb-art-cost', `−${cost} HP (${unit.currentHP} → ${after})`));
    block.append(
      head,
      el('p', 'mb-detail', formatWeaponArtEffects(art, { weapon: forecastWeapon(config) })),
    );
    const uses = weaponArtUsesLeftText(
      unit,
      art,
      this.scene.turnManager?.turnNumber,
      weaponArtRunOptions(this.scene.runManager),
    );
    if (uses) block.append(el('p', 'mb-detail', uses));
    return block;
  }

  /**
   * ◀ value ▶ stepper for the forecast: 'weapon' (attacker side — the weapons
   * that can hit this target, equipped first, [E] on the equipped one) or
   * 'target' (enemy side — the attackable targets).
   */
  forecastStepper(kind, config) {
    const weaponKind = kind === 'weapon';
    const group = el('div', `mb-stepper mb-${kind}-switch`);
    group.setAttribute('role', 'group');
    group.setAttribute('aria-label', weaponKind ? 'Weapon' : 'Target');
    const cycle = (direction) =>
      weaponKind
        ? this.scene._cycleForecastWeapon(direction)
        : this.scene._cycleForecastTarget?.(direction);
    const step = (direction) => {
      const label = `${direction < 0 ? 'Previous' : 'Next'} ${weaponKind ? 'weapon' : 'target'}`;
      const button = this.button(direction < 0 ? '◀' : '▶', () => {
        if (this.forecast !== config || this.scene.battleState !== 'SHOWING_FORECAST') return;
        cycle(direction);
      });
      button.classList.add('mb-step');
      button.setAttribute('aria-label', label);
      button.dataset.forecastRole = `${kind}-${direction < 0 ? 'prev' : 'next'}`;
      return button;
    };
    const current = el('div', 'mb-step-value');
    current.setAttribute('aria-live', 'polite');
    if (weaponKind) {
      const weapon = forecastWeapon(config);
      const list = config.validWeapons;
      const chosen = el('span', 'mb-step-weapon');
      chosen.append(el('span', 'mb-step-name', weapon?.name || 'Unarmed'));
      const mark = weapon && triangleMark(config.forecast, true);
      if (mark) chosen.append(mark);
      if (weapon && weapon === config.equippedWeapon) chosen.append(equippedBadgeElement());
      const uses = forecastUsesTag(weapon, config.attacker);
      if (uses) chosen.append(uses);
      current.append(chosen);
      current.append(
        el('span', 'mb-step-count', `${Math.max(1, list.indexOf(weapon) + 1)}/${list.length}`),
      );
    } else {
      current.append(
        el('span', 'mb-step-name', `Target ${config.targetIndex + 1} of ${config.targetCount}`),
      );
    }
    group.append(step(-1), current, step(1));
    return group;
  }

  bindForecastSwipe(surface, config) {
    if (config.validWeapons.length < 2 || config.weaponArt) return;
    let start = null;
    surface.addEventListener('pointerdown', (event) => {
      start = event.isPrimary ? { x: event.clientX, y: event.clientY, id: event.pointerId } : null;
    });
    surface.addEventListener('pointercancel', () => {
      start = null;
    });
    surface.addEventListener('pointerup', (event) => {
      const from = start;
      start = null;
      if (!from || from.id !== event.pointerId) return;
      const dx = event.clientX - from.x;
      const dy = event.clientY - from.y;
      if (Math.abs(dx) < FORECAST_SWIPE_MIN_PX || Math.abs(dx) < Math.abs(dy) * 1.5) return;
      if (this.forecast !== config || this.scene.battleState !== 'SHOWING_FORECAST') return;
      if (!this.available()) return;
      // Swipe left = next weapon, like paging a carousel.
      this.scene._cycleForecastWeapon(dx < 0 ? 1 : -1);
    });
  }

  /** Remember the focused control + scroll so a rebuilt forecast reads the same. */
  captureForecastView() {
    if (!this.modal) return null;
    const active = this.modal.contains(document.activeElement) ? document.activeElement : null;
    return {
      role: active?.dataset?.forecastRole || null,
      scrollTop: this.modal.querySelector('.mb-forecast-sides')?.scrollTop || 0,
    };
  }

  restoreForecastView(view) {
    if (!view || !this.modal) return;
    const sides = this.modal.querySelector('.mb-forecast-sides');
    if (sides) sides.scrollTop = view.scrollTop;
    if (!view.role || this.modal.hidden) return;
    const control =
      this.modal.querySelector(`[data-forecast-role="${view.role}"]`) ||
      this.modal.querySelector('[data-forecast-role="cancel"]');
    control?.focus({ preventScroll: true });
  }

  hideForecast() {
    const ownedFocus = this.modal?.contains(document.activeElement);
    popInputScope(this);
    this._stopForecastHint?.();
    this._stopForecastHint = null;
    this.forecastScroll?.destroy();
    this.forecastScroll = null;
    this.modal?.remove();
    this.modal = null;
    this.forecast = null;
    this.lastSnapshot = '';
    // Keep the release/held key inside the DOM boundary after Cancel removes
    // its button. A rebuilding forecast immediately focuses its new Cancel.
    if (ownedFocus && hasInputFocus(this.scene) && this.root.isConnected) {
      this.root.inert = false;
      this.root.focus({ preventScroll: true });
    }
  }

  sync() {
    if (this.help && !this.help.destroyed) return;
    const s = this.scene;
    const state = s.battleState || '';
    // A prologue note (PrologueController) holds the rail inert under it.
    const tutorialHint = isScriptedBattle(s.battleParams) && state === 'TUTORIAL_HINT';
    // Placement before turn 1 (FormationController) runs its controls in the rail.
    const formation = state === 'DEPLOY_POSITIONING' && Boolean(s._formation?.ready);
    const supported = PLAY_STATES.has(state) || state.startsWith('SELECTING_') || formation;
    const turnStarting = state === 'TURN_START_RESOLVING';
    // A blocking ceremony covers the map only: the rail stays in view, inert.
    const ceremony = Boolean(s._ceremonies?.isBlocking?.());
    const show =
      tutorialHint || (supported && (ceremony || this.available({ allowTurnStart: true })));
    // Written only on change: this runs every frame.
    const inert = !show || tutorialHint || turnStarting || ceremony || Boolean(this.modal);
    if (this.root.inert !== inert) this.root.inert = inert;
    if (this.root.getAttribute('aria-hidden') !== String(!show))
      this.root.setAttribute('aria-hidden', String(!show));
    // The lab reserves its viewport for the entire battle, including modal/animation states.
    if (this.lab) {
      this.root.classList.toggle('bl-inactive', !show);
    }
    if (show !== this.visible) {
      this.visible = show;
      this.root.hidden = this.lab ? false : !show;
      this.wrapper.classList.toggle('mobile-battle-layout', this.lab ? true : show);
      s.scale?.getParentBounds();
      s.scale?.refresh();
    }
    if (this.modal) {
      this.modal.hidden = !show || (state !== 'SHOWING_FORECAST' && !tutorialHint);
      this.modal.inert = Boolean(tutorialHint);
    }
    this.speedHold.hidden = !show || Boolean(this.modal) || !canHoldBattleSpeed(s);
    if (this.speedHold.hidden) {
      s._holdBattleFast = false;
      this.speedHold.setAttribute('aria-pressed', 'false');
    }
    // The lab's canvas never shows them: a boss is met before the rail first appears.
    if (this.lab) this.hideLabels();
    if (tutorialHint) return;
    if (!show) {
      if (!this.lab) this.restoreLabels();
      this.endTurnPending = null;
      return;
    }
    this.hideLabels();
    if (s.dangerZone?.visible && s.dangerZoneStale) s.refreshVisibleDangerZone?.();
    const candidate =
      (s.inspectionPanel?.visible ? s.inspectionPanel._unit : null) || s.selectedUnit;
    const unit = canInspectUnit(s.grid, candidate) ? candidate : null;
    const turn = s.turnManager?.turnNumber || 1;
    const remaining = (s.playerUnits || []).filter((u) => u.currentHP > 0 && !u.hasActed).length;
    const threat = s._threatSight?.current || null;
    const upright = uprightBattleRail();
    // The open contract and where it stands (ContractHudController): derived on every read.
    const contract = s._contractHud?.model?.() || null;
    // The Lieutenant's double turn, counted down (LieutenantSightController).
    const doubleTurn = s._sightCtrl?.model?.() || null;
    // Village and caravan: the compact objective keeps only the main line (upright shows these).
    const sideStatus = secondaryObjectiveStatus(sideObjectiveInputs(s, (this._sideMemory ||= {})));
    const key = JSON.stringify([
      upright,
      sideStatus.map((part) => part.text),
      threat
        ? [
            threat.col,
            threat.row,
            threat.result?.count,
            threat.result?.aimed,
            threat.result?.status?.length,
            threat.result?.counter?.length,
            threat.result?.hazards?.map((h) => h.damage),
          ]
        : null,
      state,
      turn,
      remaining,
      unit?.name,
      unit?.currentHP,
      unit?.col,
      unit?.row,
      unit?.weapon?.name,
      unit?.weapon?._usesSpent,
      unit?._conditions,
      unit?.mov,
      statusStaffInfo(unit)?.text,
      carriedItemInfo(unit)?.text,
      wardInfo(unit)?.text,
      [s.getBossPressureWarning?.(), s._bossPresence?.summaryLine?.()].join('|'),
      s.inspectMode,
      Boolean(s.inspectionPanel?.visible),
      // Danger's state line counts allies in reach: re-render when either side moves.
      s.dangerZone?.visible &&
        `${(s.dangerZone.tiles || []).reduce((a, t) => (a * 33 + t.col * 97 + t.row * 13 + t.tier) % 1e9, 7)}:${(s.playerUnits || []).map((u) => `${u.col},${u.row},${u.currentHP > 0}`).join(';')}`,
      Boolean(s.keepDangerVisible),
      s.dangerZone?.mode,
      Boolean(s.isThreatPinned?.(unit)),
      s.pinnedThreatEnemies?.size,
      Boolean(this.menu),
      s._combatSpeedSnapshot !== undefined,
      Boolean(s._inputController?.isSelectionMenu()),
      Boolean(this.endTurnPending),
      s.infoText?.text,
      s._mobileTerrainFocus,
      s._remainsCtrl?.markers?._key,
      s._chestState?.status,
      s._hiddenShopState?.status,
      s._sightCtrl?._key,
      s.objectiveText?.text,
      s.turnCounterText?.text,
      s.visionHudText?.text,
      s._eclipseHud?.label?.(),
      doubleTurn?.text,
      contract?.title,
      state === 'SELECTING_TARGET' ? this.targetListKey() : null,
      state === 'SELECTING_HEAL_TARGET'
        ? (s.healTargets || []).map((t) => [
            t.battleEntityId || t.name,
            t.currentHP,
            t._conditions,
            sceneHealPreview(s, t)?.text,
          ])
        : null,
      state === 'SELECTING_REMAINS_TARGET'
        ? (s._remainsCtrl?.targets || []).map((t) => [t.col, t.row, t.turnsRemaining])
        : null,
      formation ? s._formation.version : null,
      formation ? Boolean(s.dangerZone?.visible) : null,
      state === 'SELECTING_STAFF_TILE' ? s.staffRelocateAlly?.name : null,
      state === 'SELECTING_AREA_CENTER' ? s._areaTargetingController?.locked : null,
    ]);
    if (key === this.lastSnapshot) return;
    if (
      this.endTurnPending &&
      (this.endTurnPending.state !== state || this.endTurnPending.turn !== turn)
    )
      this.endTurnPending = null;
    this.lastSnapshot = key;
    this.phase.textContent = formation
      ? 'FORMATION'
      : `TURN ${turn}  /  ${s.turnManager?.currentPhase === 'enemy' ? 'ENEMY' : 'PLAYER'}`;
    const counters = el('div', 'mb-counters', sidebarCounters(s.turnCounterText?.text));
    // The Eclipse projection rides its own element (the counters text above is parsed
    // from the turn label and must keep its format).
    const shadow = s._eclipseHud?.label?.();
    if (shadow) counters.append(el('span', `mb-shadow is-${s._eclipseHud.tone()}`, shadow));
    if (doubleTurn) {
      const line = el('span', `mb-double-turn is-${doubleTurn.tone}`, doubleTurn.text);
      line.title = doubleTurn.title;
      counters.append(line);
    }
    this.contractSlot.replaceChildren(...(contract ? [this.contractLine(contract)] : []));
    this.phase.append(counters);
    this.objective.replaceChildren();
    const rail = objectiveRail(s);
    const objective = this.button(
      rail.compact,
      () => {
        this.help = new ContextHelp(s, this.root, 'Battle objective', rail.help(), () => {
          this.help = null;
          this.lastSnapshot = '';
          this.sync();
          this.objective.querySelector('button')?.focus({ preventScroll: true });
        });
      },
      'mb-objective',
    );
    objective.setAttribute('aria-label', `Objective details: ${rail.compact}`);
    objective.append(el('span', 'mb-info-cue', 'ⓘ'));
    this.objective.append(objective);
    if (sideStatus.length) {
      const status = el('p', 'mb-objective-status');
      for (const part of sideStatus) {
        const chip = el('span', `mb-objective-part is-${part.tone}`, part.text);
        chip.dataset.objective = part.id;
        status.append(chip);
      }
      this.objective.append(status);
    }
    this.terrain.replaceChildren();
    this.summary.replaceChildren();
    if (s._inputController?._planningInspection && s.selectedUnit) {
      this.summary.append(el('p', 'mb-detail', `Inspecting · Selected: ${s.selectedUnit.name}`));
    }
    const focus = isUnitMenuState(state) && unit ? unit : s._mobileTerrainFocus || unit;
    if (unit) {
      this.summary.append(el('h2', '', unit.name));
      const kit = `${unit.className} · ${unit.weapon?.name || 'Unarmed'}`;
      const kitLine = el('div', 'mb-detail', kit);
      const uses = usesCount(unit);
      if (uses) kitLine.append(' ', uses);
      this.summary.append(kitLine);
      const hpLine = el('span', 'mb-hp', `${unit.currentHP}/${unit.stats.HP} HP`);
      hpLine.style.color = hpTextColor(unit.currentHP / Math.max(1, unit.stats.HP));
      appendHealthBarsBadge(hpLine, unit);
      this.summary.append(hpLine);
      // The Entity's two reaches: its blows stop short of where its weapons answer.
      const reach = entityReachInfo(unit);
      if (reach) this.summary.append(el('p', 'mb-gear', reach.text));
      for (const line of guardianCardLines(unit, this.scene?._hammerfallState))
        this.summary.append(el('p', 'mb-gear', line));
      const staffLine = statusStaffGearLine(unit);
      if (staffLine) this.summary.append(staffLine);
      const conditions = statusDescriptions(unit);
      if (conditions.length) this.summary.append(el('p', 'mb-status', conditions.join(' · ')));
    } else {
      if (!this.lab)
        this.summary.append(el('h2', '', s.inspectMode ? 'Inspect a unit' : 'Your battlefield'));
      if (!this.lab || !focus)
        this.summary.append(
          el('div', 'mb-detail', `${remaining} ${remaining === 1 ? 'unit' : 'units'} ready`),
        );
    }
    if (focus) {
      const terrain = terrainAsSeen(s, s.grid.getTerrainAt(focus.col, focus.row));
      if (terrain) {
        // The unit the player can see there (canInspectUnit: the fog's one rule, which
        // Seer's Eye opens for every foe).
        const occupant = s.getUnitAt(focus.col, focus.row);
        const visibleUnit = occupant && canInspectUnit(s.grid, occupant) ? occupant : null;
        const moveType = s.selectedUnit?.moveType || visibleUnit?.moveType || 'Infantry';
        const cost = terrain.moveCost?.[moveType];
        const bonus = (value) =>
          Number.isFinite(Number(value)) ? `${Number(value) >= 0 ? '+' : ''}${Number(value)}` : '—';
        const card = el('div', 'mb-terrain');
        card.setAttribute('aria-label', 'Terrain advantages');
        card.append(el('strong', '', terrain.name));
        card.append(
          el('span', '', `Move ${Number.isFinite(Number(cost)) ? cost : 'blocked'} · ${moveType}`),
        );
        card.append(
          el(
            'span',
            '',
            `${TERRAIN_DEFENSE_LABEL} ${bonus(terrain.defBonus)} · Avoid ${bonus(terrain.avoidBonus)}`,
          ),
        );
        // Move preview: how many visible foes could strike this tile next phase.
        const previewed = threat && threat.col === focus.col && threat.row === focus.row;
        if (previewed) card.append(threatPreviewLine(threat.result));
        // Zombie remains the player knows of on this tile, and when they rise.
        const remains = s._zombieTombstones?.length
          ? s._zombieRemains?.().infoLine(focus.col, focus.row)
          : null;
        if (remains) card.append(el('span', 'mb-remains', remains));
        const chest = s._chestCtrl?.infoLine(focus.col, focus.row);
        if (chest) card.append(el('span', 'mb-remains', chest));
        const stall = s._hiddenShopCtrl?.infoLine(focus.col, focus.row);
        if (stall) card.append(el('span', 'mb-remains', stall));
        // (The preview above says what the threads would do to the unit.)
        const threads = previewed ? null : s._sightCtrl?.infoLine(focus.col, focus.row);
        if (threads) card.append(el('span', 'mb-remains', threads));
        // A ballista the player can see on this tile: its holder, reach, blow and when it fires.
        const ballista = ballistaInfo(visibleBallistaAt(s.grid, s.ballistas, focus.col, focus.row));
        if (ballista)
          for (const line of [ballista.title, ...ballista.lines])
            card.append(el('span', 'mb-ballista', line));
        if (terrainRuleLines(terrain).length) {
          const help = this.button(
            'Terrain details ⓘ',
            () => {
              this.help = new ContextHelp(
                s,
                this.root,
                terrain.name,
                terrainHelp(terrain, moveType),
                () => {
                  this.help = null;
                  this.lastSnapshot = '';
                  this.sync();
                },
              );
            },
            'mb-terrain-help',
          );
          card.append(help);
        }
        this.terrain.append(card);
      }
    }
    const expanded = this.body.querySelector('.mb-battle-info')?.open || false;
    const restoreMenuFocus =
      this.body.contains(document.activeElement) ||
      Boolean(this.menu?.items?.some((item) => item.domButton === document.activeElement));
    const pinned = pinnedRailCommand(this.menu, {
      state,
      submenu: Boolean(s.inEquipMenu),
      endTurnPending: Boolean(this.endTurnPending),
    });
    const endTurnDocked = dockedEndTurn({
      state,
      uprightRail: upright,
      endTurnPending: Boolean(this.endTurnPending),
    });
    // A new menu or state starts at the top (its primary action first); a
    // re-render of the same menu keeps the player's scroll position.
    const scrollKey = [
      state,
      this.menu?.items?.map((item) => item.label).join(',') || '',
      Boolean(this.endTurnPending),
      Boolean(s.inEquipMenu),
    ].join('|');
    const keepScroll = scrollKey === this._scrollKey ? this.body.scrollTop : 0;
    this._scrollKey = scrollKey;
    this.root.classList.toggle('has-unit', Boolean(unit));
    this.root.classList.toggle('in-formation', formation);
    this.root.classList.toggle('in-menu', isUnitMenuState(state) && Boolean(this.menu));
    // A submenu (Equip, Item, a staff or art pick) lists rows with stat briefs.
    this.root.classList.toggle(
      'in-submenu',
      state === 'UNIT_ACTION_MENU' && Boolean(this.menu) && Boolean(s.inEquipMenu),
    );
    // The art list, upright, takes the header's place: the unit and tile say nothing new.
    this.root.classList.toggle(
      'in-arts',
      isUnitMenuState(state) && Boolean(this.menu?.items?.some((item) => item.art)),
    );
    this.root.classList.toggle(
      'is-acting',
      unitFocusedRail({ state, selected: Boolean(s.selectedUnit), menu: Boolean(this.menu) }),
    );
    this.syncDock(state, pinned, endTurnDocked);
    queueMicrotask(() => {
      if (!this.body.isConnected) return;
      this.body.scrollTop = keepScroll;
      // Keyboard/gamepad focus always stays in view.
      if (this.body.contains(document.activeElement))
        document.activeElement.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
      this.syncScrollCues();
    });
    this.body.replaceChildren();

    if (formation) {
      // A foe being inspected (a tap on it) keeps its summary in the header, as on a turn;
      // otherwise the header's "units ready" line says nothing before turn 1.
      if (!unit) this.summary.replaceChildren();
      else {
        const inspection = el('div', 'mb-command-grid');
        inspection.append(this.button('View unit', () => s.openUnitDetailOverlay()));
        this.body.append(inspection);
      }
      renderFormationPanel(
        this.body,
        s._formation,
        (label, action, cls) => this.button(label, action, cls),
        { withStart: false },
      );
      if (restoreMenuFocus) this.body.querySelector('button')?.focus({ preventScroll: true });
      return;
    }

    const warning = s.getBossPressureWarning?.();
    if (warning) this.body.append(el('p', 'mb-hint', warning));

    if (turnStarting) {
      this.body.append(el('p', 'mb-hint', HINTS.TURN_START_RESOLVING));
      return;
    }
    const details = el('details', 'mb-battle-info');
    details.open = expanded;
    details.append(el('summary', '', 'Battle details'));
    const detailContent = el('div', 'mb-more-content');
    appendBattleDetails(
      detailContent,
      battleDetailsModel(s, unit, {
        // Upright, a unit's own actions take the header's place (portraitBattle.css).
        headerHidden: upright && this.root.classList.contains('is-acting'),
      }),
      {
        button: (label, action) => this.button(label, action),
        togglePin: () => s.togglePersistentDanger(),
        openHelp: (title, blocks) => {
          this.help = new ContextHelp(s, this.root, title, blocks, () => {
            this.help = null;
            this.lastSnapshot = '';
            this.sync();
            this.body.querySelector('.bd-danger .re-info-btn')?.focus({ preventScroll: true });
          });
        },
      },
    );
    details.append(detailContent);

    if (this.endTurnPending) {
      this.body.append(
        el(
          'p',
          'mb-hint',
          `End your turn? ${remaining} ${remaining === 1 ? 'unit still has' : 'units still have'} actions. ${HINTS.END_TURN_DISMISS}`,
        ),
      );
      const token = this.endTurnPending;
      // One locator that walks the ready units in reading order: it names who
      // it will show, brings them into view, selects them and marks the tile.
      const readyList = readyUnits(s);
      const ready = nextReadyUnit(s, this._lastLocated) || readyList[0];
      if (ready) {
        const position = readyList.indexOf(ready) + 1;
        const label =
          readyList.length > 1
            ? `Show ${ready.name} · ${position} of ${readyList.length}`
            : `Show ${ready.name}`;
        const show = this.button(label, () => {
          if (
            this.endTurnPending !== token ||
            s.battleState !== token.state ||
            s.turnManager?.turnNumber !== token.turn ||
            ready.hasActed ||
            ready.currentHP <= 0 ||
            ready._removing
          )
            return;
          this.endTurnPending = null;
          this._lastLocated = ready;
          locateUnit(s, ready);
        });
        show.classList.add('mb-locate');
        this.body.append(show);
      }
      this.body.append(
        this.button(
          'End turn now',
          () => {
            if (
              this.endTurnPending !== token ||
              s.battleState !== token.state ||
              s.turnManager?.turnNumber !== token.turn
            )
              return;
            this.endTurnPending = null;
            s.forceEndTurn();
          },
          'mb-danger',
        ),
      );
      if (restoreMenuFocus) this.body.querySelector('button')?.focus({ preventScroll: true });
      return;
    }
    // UNIT_SELECTED names its task in the tile-choice row below instead.
    const tileChoice = state === 'UNIT_SELECTED' && s.selectedUnit && !s.inspectMode;
    if (
      !tileChoice &&
      (!this.lab || !['PLAYER_IDLE', 'UNIT_SELECTED', 'UNIT_ACTION_MENU'].includes(state))
    )
      this.body.append(
        el(
          'p',
          'mb-hint',
          s.inspectMode
            ? 'Tap an ally or enemy to view their details.'
            : staffRelocateHint(s, state) ||
                warpStrikeHint(s, state) ||
                HINTS[state] ||
                (state.startsWith('SELECTING_')
                  ? 'Tap a highlighted target. Back to go back.'
                  : 'Choose an action on the battlefield.'),
        ),
      );
    if (state === 'SELECTING_TARGET') this.appendTargetList();
    if (state === 'SELECTING_HEAL_TARGET') this.appendHealTargetList();
    if (state === 'SELECTING_REMAINS_TARGET') this.appendRemainsTargetList();
    if (state === 'SELECTING_AREA_CENTER') this.appendAreaTargeting();
    if (isUnitMenuState(state) && this.menu) {
      const menu = this.menu;
      if (s._inputController?._planningInspection && unit) {
        const inspection = el('div', 'mb-command-grid');
        inspection.append(this.button('View unit details', () => s.openUnitDetailOverlay()));
        this.appendThreatPinControl(unit, inspection);
        this.body.append(inspection);
      }
      if (s._inputController?.isSelectionMenu()) {
        this.body.append(el('p', 'mb-detail', 'Tap a blue tile to move.'));
      }
      if (menu.items.some((item) => item.art)) this.body.append(weaponArtTitle(menu.unit));
      const list = el('div', s.inEquipMenu ? 'mb-actions mb-submenu' : 'mb-actions');
      if (
        s.inEquipMenu &&
        !itemHoldLearned() &&
        menu.items.some((entry) => entry.item && !entry.description)
      )
        this.body.append(el('p', 'mb-detail mb-hold-hint', 'Hold a row for its full details.'));
      // The pinned command (Wait) was built into the dock by syncDock.
      for (const item of menu.items) if (item !== pinned) list.append(this.menuButton(menu, item));
      if (!s.inEquipMenu) {
        // Usable commands fill their rows upright; a greyed one with its reason takes a row.
        const usable = [...list.children].filter(
          (b) => !(b.disabled && b.querySelector('.mb-item-summary')),
        );
        commandSpans(usable.length).forEach((span, i) => (usable[i].dataset.span = span));
      }
      if (menu.items.some((entry) => entry.item?.type === 'Consumable'))
        this.body.append(el('p', 'mb-detail', ITEM_ACTION_NOTE));
      this.body.append(list);
      if (s._escapeController)
        this.body.append(
          this.button('Show exits', () => s._escapeController.showExits(), 'mb-secondary'),
        );
      // Danger joins the action grid (it fills the odd cell) so the rail never
      // overflows into the bottom tools with an open unit menu.
      this.body.append(details);
      if (restoreMenuFocus) this.focusMenuItem(s._menuFocus?.items[s._menuFocus.index]);
      return;
    }
    if (['PLAYER_IDLE', 'UNIT_SELECTED'].includes(state)) {
      const commands = el('div', 'mb-command-grid');
      const secondary = el('div', 'mb-command-grid mb-secondary-grid');
      const inspecting = s.inspectionPanel?.visible && s.inspectionPanel._unit === unit && unit;
      // A unit is still selected (e.g. after Back undid its move): the rail says so and
      // offers an explicit Cancel, like the desktop [X] Cancel footer.
      const cancel =
        state === 'UNIT_SELECTED' && s.selectedUnit ? this.appendTileChoice(s.selectedUnit) : null;
      if (inspecting) {
        const view = this.button('View unit', () => s.openUnitDetailOverlay());
        view.setAttribute('aria-label', 'View unit details');
        commands.append(view);
        this.appendThreatPinControl(unit, commands);
      }
      const trio = el('div', 'mb-command-row');
      for (const [label, action, active] of [
        ['Inspect', 'inspect', s.inspectMode],
        ['Roster', 'roster', null],
        ['Rewind', 'objective', null],
      ]) {
        if (inspecting && action === 'inspect') continue;
        const button = this.button(label, () => {
          if (action === 'inspect' && s.selectedUnit) {
            const unit = s.selectedUnit;
            const living = s.playerUnits.filter((u) => u.currentHP > 0);
            s.unitDetailOverlay.show(unit, s.grid.getTerrainAt(unit.col, unit.row), s.gameData, {
              rosterUnits: living,
              rosterIndex: Math.max(0, living.indexOf(unit)),
            });
            s.refreshEndTurnControl();
          } else s.game.events.emit(`mobile:${action}`);
        });
        if (active != null) button.setAttribute('aria-pressed', String(Boolean(active)));
        if (action === 'objective') this.dressRewind(button);
        (inspecting && ['roster', 'objective'].includes(action) ? secondary : trio).append(button);
      }
      if (trio.childElementCount) commands.append(trio);
      // On the upright rail End turn waits in the dock (syncDock) instead.
      const endTurn = endTurnDocked ? null : this.endTurnButton();
      if (inspecting && endTurn) commands.append(endTurn);
      // Cancel pairs with End turn (or joins the inspection grid): one row, no scroll.
      if (cancel && inspecting) commands.append(cancel);
      this.body.append(commands);
      if (inspecting) this.body.append(secondary);
      else if (cancel && endTurn) {
        const pair = el('div', 'mb-command-grid mb-tile-choice-actions');
        pair.append(cancel, endTurn);
        this.body.append(pair);
      } else if (cancel || endTurn) this.body.append(cancel || endTurn);
      if (s._escapeController)
        this.body.append(
          this.button('Show exits', () => s._escapeController.showExits(), 'mb-secondary'),
        );
    }
    if (!this.menu && !this.endTurnPending) this.body.append(details);
  }

  /**
   * Rewind is Sera's sight: her open eye in gold while a Vision is left to spend, shut and
   * dim with none (the button still opens the history).
   */
  dressRewind(button) {
    const s = this.scene;
    const left = s.getVisionChargesRemaining?.() ?? s.runManager?.visionChargesRemaining ?? 0;
    const spent = !(left > 0);
    button.classList.add('mb-rewind');
    button.classList.toggle('is-spent', spent);
    if (spent) button.title = 'No Vision left';
    // For the eye only: the button's name stays "Rewind".
    const mark = el('span', 'mb-rewind-mark');
    mark.setAttribute('aria-hidden', 'true');
    const eye = menuGlyph(spent ? 'eyeShut' : 'eye');
    if (eye) mark.append(eye);
    mark.append(el('span', 'mb-rewind-count', `×${Math.max(0, left)}`));
    button.prepend(mark);
  }

  /**
   * UNIT_SELECTED: a "Choose a tile · <name>" line, and a Cancel that deselects
   * (returned for the caller to place; null during a prologue guided step).
   */
  appendTileChoice(selected) {
    const s = this.scene;
    this.body.append(el('p', 'mb-hint mb-choose-tile', `Choose a tile · ${selected.name}`));
    if (s._isPrologueGateActive?.()) return null;
    const cancel = this.button(
      'Cancel',
      () => {
        if (s.battleState !== 'UNIT_SELECTED' || s.selectedUnit !== selected) return;
        // One press deselects, even while an enemy is being inspected.
        s._inputController?.clearPlanningInspection?.();
        s.requestCancel({ allowPause: false, cancelAction: true });
      },
      'mb-cancel-selection',
    );
    cancel.setAttribute('aria-label', 'Cancel selection');
    return cancel;
  }

  appendHealTargetList() {
    const s = this.scene;
    const healer = s.selectedUnit;
    if (!healer) return;
    const list = el('div', 'mb-actions mb-heal-targets');
    list.setAttribute('role', 'group');
    list.setAttribute('aria-label', 'Heal targets');
    for (const target of s.healTargets || []) {
      const preview = sceneHealPreview(s, target);
      if (!preview) continue;
      const button = this.button(target.name, () => {
        if (
          s.battleState !== 'SELECTING_HEAL_TARGET' ||
          s.selectedUnit !== healer ||
          !s.healTargets?.includes(target) ||
          target.currentHP <= 0 ||
          target._removing
        )
          return;
        s.executeHeal(healer, target);
      });
      button.append(
        el(
          'small',
          'mb-item-summary',
          preview.conditions
            ? preview.text
            : `HP ${preview.from}/${preview.max} → ${preview.to}/${preview.max} (+${preview.amount})`,
        ),
      );
      if (!preview.conditions)
        button.append(createHealthBar(target, null, { healedHP: preview.to }));
      list.append(button);
    }
    this.body.append(list);
  }

  /** Smash: each pile in reach as a row (ZombieRemainsController.targetRows), as Heal's list. */
  appendRemainsTargetList() {
    const s = this.scene;
    const remains = s._remainsCtrl;
    if (!s.selectedUnit || !remains) return;
    const list = el('div', 'mb-actions mb-targets mb-remains-targets');
    list.setAttribute('role', 'group');
    list.setAttribute('aria-label', 'Remains to smash');
    for (const row of remains.targetRows(s.selectedUnit)) {
      const button = this.button(row.label, () => remains.choose(row.target));
      button.append(el('small', 'mb-item-summary', row.detail));
      list.append(button);
    }
    this.body.append(list);
  }

  targetListKey() {
    const s = this.scene;
    return [
      (s.attackTargets || []).map((t) => `${t.battleEntityId || t.name}:${t.currentHP}`).join(),
      s._attackFlowController?.focusedTarget?.battleEntityId ||
        s._attackFlowController?.focusedTarget?.name ||
        '',
    ].join('|');
  }

  /** Target selection: each attackable enemy as a button (tap = forecast). */
  /**
   * Aiming a chosen-center art (AreaTargetingController): ◀ Foe ▶ step through the foes
   * in reach; with a tile locked, the prompt's rows (Fire, Back).
   */
  appendAreaTargeting() {
    const s = this.scene;
    const area = s._areaTargetingController;
    if (!area?.active) return;
    if (area.locked && this.menu) {
      // The prompt is registered under the aiming state, not a unit menu (menuButton's
      // guard), so its rows act only while that same prompt is up.
      const menu = this.menu;
      const list = el('div', 'mb-actions mb-area-prompt');
      for (const item of menu.items) {
        const button = this.button(
          item.label,
          () => {
            if (this.menu !== menu || s.battleState !== 'SELECTING_AREA_CENTER') return;
            item.onActivate();
          },
          item.id === 'area:fire' ? 'mb-primary' : '',
        );
        // Who it reaches and what it does under the name; the upright rail gives each its width.
        if (item.description) button.append(el('small', 'mb-item-summary', item.description));
        button.dataset.span = 6;
        list.append(button);
      }
      this.body.append(list);
      return;
    }
    const foes = el('div', 'mb-command-row');
    foes.append(
      this.button('◀ Foe', () => s.game.events.emit('mobile:prevFoe')),
      this.button('Foe ▶', () => s.game.events.emit('mobile:nextFoe')),
    );
    this.body.append(foes);
  }

  appendTargetList() {
    const s = this.scene;
    const unit = s.selectedUnit;
    const targets = s.attackTargets || [];
    if (!unit || !targets.length) return;
    this.body.append(el('p', 'mb-detail', 'Choose a target — tap it here or on the map.'));
    const list = el('div', 'mb-actions mb-targets');
    list.setAttribute('role', 'group');
    list.setAttribute('aria-label', 'Attack targets');
    const focused = s._attackFlowController?.focusedTarget;
    for (const target of targets) {
      const button = this.button(
        target.name,
        () => {
          if (s.battleState !== 'SELECTING_TARGET' || !s.attackTargets?.includes(target)) return;
          s._attackFlow().openForecast(unit, target);
        },
        target === focused ? 'mb-target-focused' : '',
      );
      const cls =
        target.className && target.className !== target.name ? `${target.className} · ` : '';
      button.append(
        el('small', 'mb-item-summary', `${cls}HP ${target.currentHP}/${target.stats?.HP ?? '?'}`),
      );
      list.append(button);
    }
    this.body.append(list);
  }

  /**
   * The Danger toggle: a crimson-hatched swatch, the command, and a state line that
   * says what the overlay shows (allies in reach) or how to pin it. Tap steps Filled ->
   * Outline -> Off, hold pins/unpins; the name reads 'Danger', '· outline', '· pinned'.
   */
  /** Top/bottom fades and a "more" cue when the command stack scrolls. */
  syncScrollCues() {
    const body = this.body;
    if (!body?.isConnected) return;
    const above = body.scrollTop > 2;
    const below = body.scrollTop + body.clientHeight < body.scrollHeight - 2;
    body.classList.toggle('has-more-above', above);
    body.classList.toggle('has-more-below', below);
    // One cue, pointing where the rest is: below first, else back up.
    const cue = this.moreCue;
    cue.hidden = !(below || above) || this.root.hidden;
    if (!cue.hidden) {
      cue.textContent = below ? 'more ▾' : 'more ▴';
      cue.classList.toggle('is-up', !below);
      cue.style.top = `${Math.round(below ? body.offsetTop + body.clientHeight - 16 : body.offsetTop + 2)}px`;
    }
    const place = (fade, show, top) => {
      fade.hidden = !show || this.root.hidden;
      if (fade.hidden) return;
      fade.style.top = `${Math.round(top)}px`;
      fade.style.left = `${body.offsetLeft}px`;
      fade.style.width = `${body.clientWidth}px`;
    };
    place(this.fadeTop, above, body.offsetTop);
    place(this.fadeBottom, below, body.offsetTop + body.clientHeight - 22);
  }

  /** One action-menu command as a rail button (the list and the dock share it). */
  menuButton(menu, item, className = '') {
    const s = this.scene;
    // Canvas rows prefix the equipped weapon with "E "; show the badge instead.
    const equippedRow =
      Boolean(item.item) &&
      item.item === menu.unit?.weapon &&
      item.label.startsWith(EQUIPPED_MARKER);
    // Weapon and item rows show a one-line brief; a long press opens the row's
    // full stats and effect in place (and closes it again).
    const detail = item.description
      ? ''
      : battleItemSummary(item.item, menu.unit, { run: s.runManager });
    const expanded = Boolean(detail) && this.expandedItem === item.item;
    const button = this.button(
      equippedRow ? item.label.slice(EQUIPPED_MARKER.length) : item.label,
      () => {
        if (
          this.menu !== menu ||
          s.actionMenu !== menu.objects ||
          s.selectedUnit !== menu.unit ||
          !isUnitMenuState(s.battleState) ||
          item.disabled
        )
          return;
        item.onActivate();
      },
      [
        isKeyCommand(item) ? 'mb-primary' : '',
        // Seize and Escape win the battle: they wear the exits' green (cohesion.css).
        isObjectiveCommand(item) ? 'mb-win-command' : '',
        isStaffCommand(item) ? 'mb-staff-command' : '',
        expanded ? 'is-expanded' : '',
        className,
      ]
        .filter(Boolean)
        .join(' '),
      detail
        ? () => {
            if (this.menu !== menu) return;
            this.expandedItem = this.expandedItem === item.item ? null : item.item;
            markItemHoldLearned();
          }
        : null,
    );
    if (item.id) button.dataset.command = item.id;
    // Weapon and item rows lead with the item's socketed icon, as every menu outside battle does.
    if (item.item?.name && item.item.type)
      button.prepend(itemIcon(item.item, { size: 16, className: 'mb-item-icon' }));
    if (equippedRow) button.append(equippedBadgeElement());
    if (item.art) fillWeaponArtRow(button, item.art);
    else if (item.description) button.append(el('small', 'mb-item-summary', item.description));
    else if (item.note) {
      // A note (Wait on an intact village) informs without renaming the command:
      // the button is still announced and found as its label.
      button.append(el('small', 'mb-item-summary mb-item-note', item.note));
      button.setAttribute('aria-label', item.label);
      button.setAttribute('aria-description', item.note);
    } else if (detail) {
      const brief = battleItemBrief(item.item, menu.unit, { run: s.runManager });
      button.append(el('small', 'mb-item-summary', expanded ? detail : brief));
      // Screen readers always hear every stat and the effect.
      button.setAttribute('aria-description', detail);
    }
    button.disabled = item.disabled;
    item.domButton = button;
    button.addEventListener('focus', () => {
      const index = s._menuFocus?.items.indexOf(item);
      if (index >= 0) s._menuFocus.index = index;
      for (const entry of menu.items) {
        entry.domButton?.classList.toggle('mb-menu-focused', entry === item);
      }
    });
    return button;
  }

  endTurnButton(className = '') {
    return this.button('End turn…', () => this.requestEndTurn(), `mb-end-turn ${className}`.trim());
  }

  /** Canto: end the rider's turn where it stands (what Back does, in words). */
  finishCantoButton() {
    const s = this.scene;
    const rider = s.selectedUnit;
    const finish = () => {
      if (s.battleState !== 'CANTO_MOVING' || s.selectedUnit !== rider) return;
      s.requestCancel({ allowPause: false, cancelAction: true });
    };
    return this.button('Finish here', finish, 'mb-pinned-command');
  }

  /**
   * The fixed dock: Danger whenever a turn is being planned. In a unit's action menu
   * the pinned command (Wait) shares the row with a compact Danger, so the dock stays
   * one row high and the scroll region keeps its height; on the upright rail End turn
   * does the same while no unit menu is open (dockedEndTurn).
   */
  syncDock(state, pinned = null, endTurn = false) {
    const s = this.scene;
    this.dock.replaceChildren();
    if (state === 'DEPLOY_POSITIONING' && s._formation?.ready) {
      // Placement: Start stays in view under the waiting units, beside Danger.
      this.dock.hidden = false;
      this.dock.classList.toggle('has-pinned', false);
      this.dock.append(
        startButton(s._formation, (label, action, cls) => this.button(label, action, cls)),
        ...(canUseDanger(s) ? [this.dangerToggle({ compact: true, viaEvent: true })] : []),
      );
      this.dock.classList.toggle('is-formation', true);
      return;
    }
    this.dock.classList.toggle('is-formation', false);
    const planning =
      (['PLAYER_IDLE', 'UNIT_SELECTED'].includes(state) || isUnitMenuState(state)) &&
      s.turnManager?.currentPhase !== 'enemy';
    // A rider's extra move: its way out waits where Wait does.
    const finishing = state === 'CANTO_MOVING' && !s.isStoryInputLocked?.();
    this.dock.hidden = !planning && !finishing && !canUseDanger(s);
    const pin = planning && pinned && this.menu ? pinned : null;
    const dockEndTurn = planning && !pin && endTurn;
    this.dock.classList.toggle('has-pinned', Boolean(pin || dockEndTurn || finishing));
    if (!planning && !finishing && !canUseDanger(s)) return;
    if (finishing) this.dock.append(this.finishCantoButton());
    if (pin) this.dock.append(this.menuButton(this.menu, pin, 'mb-pinned-command'));
    else if (dockEndTurn) this.dock.append(this.endTurnButton('mb-pinned-command'));
    if (canUseDanger(s))
      this.dock.append(
        this.dangerToggle({
          compact: Boolean(pin || dockEndTurn || finishing),
          viaEvent: !isUnitMenuState(state),
        }),
      );
  }

  dangerToggle({ compact = false, viaEvent = false } = {}) {
    const s = this.scene;
    const pinned = Boolean(s.keepDangerVisible);
    const shown = Boolean(s.dangerZone?.visible);
    const outline = shown && Boolean(s.dangerZone?.outline);
    const label = ['Danger', outline && 'outline', pinned && 'pinned'].filter(Boolean).join(' · ');
    const button = this.button(
      '',
      () => (viaEvent ? s.game.events.emit('mobile:danger') : s._onDangerClick()),
      `mb-danger-toggle${compact ? ' is-compact' : ''}${shown ? ' is-on' : ''}${outline ? ' is-outline' : ''}${pinned ? ' is-pinned' : ''}`,
      () => s.togglePersistentDanger(),
    );
    button.setAttribute('aria-label', label);
    button.setAttribute('aria-pressed', String(shown));
    const swatch = el('span', 'mb-danger-swatch');
    swatch.setAttribute('aria-hidden', 'true');
    const text = el('span', 'mb-danger-text');
    text.append(el('strong', '', compact ? 'Danger' : label));
    let state;
    if (shown) {
      const tiles = new Set(
        (s.dangerZone?.tiles || []).filter((t) => t.tier > 0).map((t) => `${t.col},${t.row}`),
      );
      const exposed = (s.playerUnits || []).filter(
        (u) => u.currentHP > 0 && tiles.has(`${u.col},${u.row}`),
      ).length;
      const reach = exposed ? `${exposed} in reach` : 'None in reach';
      // Half a dock row (beside the pinned Wait): the reading, without the gesture.
      state = compact ? reach : `${reach} · ${pinned ? 'hold to unpin' : 'hold to pin'}`;
    } else state = compact ? 'Hold to pin' : 'Enemy reach · hold to pin';
    text.append(el('small', 'mb-hold-cue', state));
    button.append(swatch, text);
    return button;
  }

  appendThreatPinControl(unit, container = this.summary) {
    const s = this.scene;
    if (
      unit?.faction !== 'enemy' ||
      !(unit.currentHP > 0) ||
      !s.inspectionPanel?.visible ||
      s.inspectionPanel._unit !== unit ||
      !canInspectUnit(s.grid, unit) ||
      typeof s.togglePinnedThreat !== 'function'
    )
      return;
    const pinned = Boolean(s.isThreatPinned?.(unit));
    const control = this.button(pinned ? 'Unpin range' : 'Pin range', () => {
      if (
        s.inspectionPanel?.visible &&
        s.inspectionPanel._unit === unit &&
        canInspectUnit(s.grid, unit)
      )
        s.togglePinnedThreat(unit);
    });
    control.setAttribute('aria-pressed', String(pinned));
    control.setAttribute(
      'aria-description',
      !pinned && s.pinnedThreatEnemies?.size >= 5
        ? '5 ranges pinned. Pinning this enemy replaces the oldest.'
        : 'Keep this enemy’s threat visible during planning. Pins reset on reload.',
    );
    container.append(control);
  }

  /** Keep source text updated by the game, but present it at a readable CSS size. */
  hideLabels() {
    const s = this.scene;
    for (const label of [s.infoText, s.objectiveText, s.turnCounterText, s.visionHudText]) {
      if (!label) continue;
      this.hiddenLabels ||= new Map();
      if (!this.hiddenLabels.has(label)) this.hiddenLabels.set(label, label.visible);
      label.setVisible(false);
    }
  }

  restoreLabels() {
    for (const [label, visible] of this.hiddenLabels || []) label.setVisible?.(visible);
    this.hiddenLabels?.clear();
  }

  destroy() {
    this.help?.destroy();
    this.disposeSpeedHold?.();
    document.removeEventListener('pointerdown', this._onTouchInput, true);
    document.removeEventListener('keydown', this._onKeyInput, true);
    this.lab?.destroy();
    this.restoreLabels();
    this.hideForecast();
    this.root.remove();
    this.wrapper.classList.remove('mobile-battle-layout');
    this.scene.scale?.getParentBounds();
    this.scene.scale?.refresh();
    this.menu = null;
  }
}
