// DesktopBattlePanel: the battle's side panel on a computer. The map takes the rest of the window
// (DesktopBattlefield) and nothing is drawn over it: turn and goal at the top, the unit under the
// mouse (or the selected one) below, then the army's faces and the commands. A unit's menu, the
// targets to choose from and the attack forecast take the lower part when their turn comes.
//
// A view over BattleScene's existing actions, as the phone's MobileBattleHUD is: rules, menus and
// forecasts are worked out elsewhere, and this layer owns only the DOM. Unlike the phone's, its
// forecast is not a dialog: the map stays live, so a click on the target still confirms and the
// scene's own keys (arrows, Enter, Esc) keep working. Number keys choose the numbered rows.
import { terrainAsSeen } from '../art/placeLooks.js';
import {
  ballistaInfo,
  canInspectUnit,
  carriedItemInfo,
  statusDescriptions,
  statusStaffInfo,
  terrainRuleLines,
  visibleBallistaAt,
  wardInfo,
  TERRAIN_DEFENSE_LABEL,
} from '../engine/BattleInformation.js';
import { affixSummaryText } from '../engine/AffixForecast.js';
import { formatParTooltip, ratingDeadlines } from '../engine/TurnBonusCalculator.js';
import { getAttackRange } from '../engine/AttackOptions.js';
import { getEffectivenessMultiplier, isStaff } from '../engine/Combat.js';
import { hasEffectiveSkill } from '../engine/EffectiveSkills.js';
import { entityReachInfo } from '../engine/EntityReach.js';
import { guardianCardLines } from '../engine/IronGuardian.js';
import { plannedWeaponUsesNote, weaponUsesShort } from '../engine/ItemKeywords.js';
import { healthBarsBadge } from '../engine/RevivalStones.js';
import { isSleeping } from '../engine/StatusConditionSystem.js';
import { weaponArtRunOptions } from '../engine/WeaponArtSystem.js';
import { bindCancelablePress } from '../utils/cancelablePress.js';
import { DOM_INPUT_EVENTS, hasDOMHost } from '../utils/domUI.js';
import { inputHint } from '../utils/inputHint.js';
import { hasInputFocus } from '../utils/inputFocus.js';
import { ContextHelp } from './ContextHelp.js';
import { DesktopBattlefield } from './DesktopBattlefield.js';
import { renderFormationPanel, startButton } from './FormationPanel.js';
import { bindHoldBattleSpeed, canHoldBattleSpeed } from './HoldBattleSpeed.js';
import { objectiveRail, threatPreviewLine } from './MobileBattleHUD.js';
import { END_TURN_ASK, pendingEndTurn, requestEndTurn } from './endTurnAsk.js';
import { flashLocator, locateUnit } from './UnitLocator.js';
import { battleItemBrief, battleItemSummary, ITEM_ACTION_NOTE } from './battleItemSummary.js';
import {
  canUseDanger,
  isKeyCommand,
  isObjectiveCommand,
  isStaffCommand,
  isUnitMenuState,
} from './battleMenuModel.js';
import {
  compactBattleObjective,
  secondaryObjectiveStatus,
  sideObjectiveInputs,
} from './battleSidebarDisplay.js';
import { contractHelpBlocks } from './contractHudModel.js';
import {
  actionHint,
  isBackRow,
  objectiveExtra,
  panelMode,
  stepMenuCell,
  stillPress,
  turnLine,
  unitSubtitle,
  unitTiles,
} from './desktopBattleModel.js';
import { EQUIPPED_MARKER } from './equippedBadge.js';
import {
  BANNER_HOLD_TEXT,
  forecastModifierText,
  forecastNotes,
  forecastProjection,
  formatCritChance,
  formatDamageStrikes,
  formatSideHit,
  projectedFallText,
  triangleText,
} from './forecastDisplay.js';
import { forecastEffectRows, TABLED_AFFIXES } from './forecastEffects.js';
import { createHealthBar } from './healthBar.js';
import { sceneHealPreview } from './healTargetPreview.js';
import { itemIcon } from './itemIcons.js';
import { menuGlyph } from './menuGlyphs.js';
import { unitPortrait } from './unitPortrait.js';
import { formatWeaponArtEffects, weaponArtUsesLeftText } from './weaponArtDisplay.js';

function el(tag, className = '', ...children) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  node.append(...children.filter((child) => child != null && child !== false && child !== ''));
  return node;
}

const signed = (value) => {
  const n = parseInt(value, 10) || 0;
  return n < 0 ? `−${Math.abs(n)}` : `+${n}`;
};
const idOf = (unit) => unit && (unit.battleEntityId ?? unit.uid ?? unit.name);

const MOUSE_MOVES = ['pointermove', 'pointerdown'];

/** Who can be picked in the states that wait for a click on one unit, as their handlers keep them. */
const PICKS = {
  SELECTING_CURE_TARGET: (s) => s.healTargets,
  SELECTING_STAFF_ALLY: (s) => s.staffRelocateTargets,
  SELECTING_SHOVE_TARGET: (s) => s.shoveTargets,
  SELECTING_PULL_TARGET: (s) => s.pullTargets,
  SELECTING_TRADE_TARGET: (s) => s.tradeTargets,
  SELECTING_SWAP_TARGET: (s) => s.swapTargets,
  SELECTING_DANCE_TARGET: (s) => s.danceTargets,
  // An ability aims at units (Smite, Steal) or at empty tiles (Blink), which the map alone offers.
  SELECTING_ABILITY_TILE: (s) => (s.abilityTiles || []).map((t) => s.getUnitAt(t.col, t.row)),
};
const PICK_KEYS = { ArrowUp: -1, ArrowLeft: -1, ArrowDown: 1, ArrowRight: 1 };

/** The panel is for a computer: touch keeps its rail, and without a page there is none. */
export function canUseDesktopPanel(scene) {
  return hasDOMHost() && inputHint(scene, true, false) && typeof ResizeObserver === 'function';
}

export class DesktopBattlePanel {
  constructor(scene) {
    this.scene = scene;
    this.wrapper = document.getElementById('game-wrapper');
    this.menu = null; // { items, objects, unit }: the scene's open menu
    this.forecast = null; // the attack being planned (ForecastOverlay's config)
    this.numbered = []; // what the keys 1 to 9 press now
    this.faceHover = null; // an ally whose face the mouse is on
    this.keys = {}; // each section's last drawn content
    this.sideMemory = {};

    this.root = el('aside', 'desk-panel re');
    this.root.setAttribute('aria-label', 'Battle commands');
    this.top = el('header', 'dk-top');
    this.coachSlot = el('div', 'dk-coach-slot'); // the prologue's guide (PrologueCoach)
    this.body = el('div', 'dk-mid');
    this.army = el('div', 'dk-army');
    this.commands = el('div', 'dk-cmd');
    this.speedHold = el('button', 'dk-b dk-wide', el('span', '', 'Hold to speed up'));
    this.speedHold.type = 'button';
    this.speedHold.append(el('kbd', '', 'Shift'));
    this.speedHold.lastChild.setAttribute('aria-hidden', 'true');
    this.disposeSpeedHold = bindHoldBattleSpeed(this.speedHold, scene);
    this.root.append(this.top, this.coachSlot, this.body, this.army, this.commands);

    for (const type of DOM_INPUT_EVENTS)
      this.root.addEventListener(type, (event) => event.stopPropagation());
    // A click must not take the keyboard from the battle: its keys work on the whole screen.
    this.root.addEventListener('mousedown', (event) => event.preventDefault());

    // Whether the mouse has truly moved. Rows drawn anew under a still mouse get events too, and
    // counting those took the arrow keys' choice back to the row under it.
    this.mouse = null;
    this.press = null; // the last press in the panel, until the mouse leaves it (stillPress)
    this.onMouse = ({ type, clientX: x, clientY: y, target }) => {
      const was = this.mouse;
      this.mouse = { x, y, moved: type === 'pointermove' && !(was?.x === x && was?.y === y) };
      const on = type === 'pointerdown' && this.root.contains(target) && target.closest('button');
      this.press = stillPress(this.press, { x, y, command: on ? on.dataset.command || '' : null });
    };
    for (const type of MOUSE_MOVES) window.addEventListener(type, this.onMouse, true);

    this.onKey = (event) => this.handleKey(event);
    scene.input?.keyboard?.on?.('keydown', this.onKey);

    this.wrapper.classList.add('desktop-battle');
    this.wrapper.append(this.root);
    this.lab = new DesktopBattlefield(scene);
    this.sync();
  }

  /** Run `over` when the mouse itself moves on a row. */
  onHover(row, over) {
    row.classList.add('dk-tracked'); // the cursor is its hover look
    row.addEventListener('pointermove', () => {
      if (this.mouse?.moved) over();
    });
  }

  /** The battle takes input now: no dialogue, menu or ceremony is over it. */
  available() {
    const s = this.scene;
    const focused = hasInputFocus(s) || s._xpGauge?.holdsFocusOf?.(s) === true;
    return Boolean(
      focused &&
      !s.isStoryInputLocked?.() &&
      !s.pauseOverlay?.visible &&
      !s.unitDetailOverlay?.visible &&
      !s.visionDialog &&
      !s.rosterOverlay?.visible,
    );
  }

  // --- What the scene tells it --------------------------------------------------

  showMenu(items, objects) {
    this.menu = { items, objects, unit: this.scene.selectedUnit };
    this.focused = null;
    for (const object of objects || []) object.setVisible?.(false); // older menus' canvas rows
    this.scene._hideWeaponDetailTooltip?.();
    this.sync();
  }

  hideMenu() {
    this.menu = null;
    this.focused = null;
  }

  /** The keyboard, pad or mouse is on this row of the menu. */
  focusMenuItem(item) {
    this.focused = item || null;
    this.sync();
    item?.domButton?.scrollIntoView?.({ block: 'nearest' });
  }

  showForecast(config) {
    this.forecast = config;
    this.sync();
  }

  hideForecast() {
    this.forecast = null;
  }

  // --- Keys ---------------------------------------------------------------------

  handleKey(event) {
    this.press = null;
    if (!event || event.defaultPrevented || event.repeat) return;
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.target?.closest?.('input, textarea, select, [contenteditable="true"]')) return;
    if (!this.available()) return;
    if (/^[1-9]$/.test(event.key)) {
      const button = this.numbered[Number(event.key) - 1];
      if (!button?.isConnected || button.disabled) return;
      event.preventDefault?.();
      button.click();
    } else if (
      (event.key === 'ArrowLeft' || event.key === 'ArrowRight') &&
      isUnitMenuState(this.scene.battleState)
    ) {
      event.preventDefault?.();
      this.menuMove(event.key === 'ArrowLeft' ? -1 : 1, 0);
    } else if (this.mode === 'choose' && this.pickState === this.scene.battleState) {
      const count = this.numbered.length;
      if (PICK_KEYS[event.key])
        this.focusPick((this.picked + PICK_KEYS[event.key] + count) % count);
      else if (event.key === 'Enter' || event.key === ' ') this.numbered[this.picked]?.click();
      else return;
      event.preventDefault?.();
    }
  }

  /** An arrow (or the pad) in the open menu: to the row next to it on the panel. */
  menuMove(dx, dy) {
    const focus = this.scene._menuFocus;
    const rows = this.menuRows || [];
    if (!focus?.items?.length || !rows.length) return false;
    const from = rows.indexOf(focus.items[focus.index]);
    const to = stepMenuCell(
      rows.map((item) => !item.disabled),
      from,
      dx,
      dy,
      this.menuColumns,
    );
    const index = focus.items.indexOf(rows[to]);
    if (index < 0) return false;
    focus.focusIndex(index);
    return true;
  }

  // --- Drawing ------------------------------------------------------------------

  /** Redraw one section when what it shows has changed. */
  section(name, node, key, build) {
    const next = JSON.stringify(key);
    if (this.keys[name] === next) return;
    this.keys[name] = next;
    node.replaceChildren(...[build()].flat(3).filter(Boolean));
  }

  button(label, action, { key = '', cls = '', number = false, disabled = false, onHold } = {}) {
    const button = el('button', `dk-b ${cls}`.trim());
    button.type = 'button';
    button.disabled = disabled;
    if (label) button.append(el('span', 'dk-label', label));
    bindCancelablePress(
      button,
      (event) => {
        action(event);
        this.sync();
      },
      {
        enabled: () => this.available(),
        onLongPress: onHold
          ? () => {
              onHold();
              this.sync();
            }
          : null,
      },
    );
    if (number && !disabled) {
      this.numbered.push(button);
      if (this.numbered.length <= 9) key = String(this.numbered.length);
    } else if (number) this.numbered.push(button);
    if (key) {
      const cap = el('kbd', '', key);
      cap.setAttribute('aria-hidden', 'true'); // said by aria-keyshortcuts
      button.append(cap);
      button.setAttribute('aria-keyshortcuts', key === 'Esc' ? 'Escape' : key);
    }
    return button;
  }

  backButton(label = 'Back', action = null) {
    const s = this.scene;
    const back = this.button(
      label,
      action || (() => s.requestCancel({ allowPause: false, cancelAction: true })),
      { key: 'Esc', cls: 'dk-leave' },
    );
    back.dataset.command = 'back';
    return back;
  }

  sync() {
    const s = this.scene;
    if (!this.root?.isConnected || !s?.grid) return;
    if (this.help && !this.help.destroyed) return;
    this.hideCanvasText();
    if (
      this.forecast &&
      !['SHOWING_FORECAST', 'CONFIRMING_ATTACK', 'PAUSED'].includes(s.battleState)
    )
      this.forecast = null;
    if (s.dangerZone?.visible && s.dangerZoneStale) s.refreshVisibleDangerZone?.();
    const mode = panelMode(s, { menu: Boolean(this.menu), forecast: Boolean(this.forecast) });
    this.mode = mode;
    if (this.root.dataset.mode !== mode) this.root.dataset.mode = mode;
    const inert = !this.available();
    if (this.root.inert !== inert) this.root.inert = inert;
    this.syncTop();
    this.syncBody(mode);
    this.syncArmy(mode);
    this.syncCommands(mode);
  }

  /** The canvas keeps the HUD's words up to date (the panel reads them); it draws none. */
  hideCanvasText() {
    const s = this.scene;
    for (const text of [
      s.infoText,
      s.objectiveText,
      s.turnCounterText,
      s.parTooltipText,
      s.visionHudText,
      s.fogOfWarLabel,
      s.instructionText2,
      s.dangerButton,
      s.rosterButton,
      s.endTurnButton,
      s.cancelButton,
    ])
      if (text?.visible) text.setVisible(false);
  }

  /** Whether End turn is among the commands now: its key works only then. */
  offersEndTurn() {
    const open = { menu: Boolean(this.menu), forecast: Boolean(this.forecast) };
    return panelMode(this.scene, open) === 'turn';
  }

  openHelp(title, blocks) {
    this.help = new ContextHelp(this.scene, this.root, title, blocks, () => {
      this.help = null;
      this.sync();
    });
  }

  syncTop() {
    const s = this.scene;
    const turn = s.turnManager?.turnNumber || 1;
    const enemyTurn = s.turnManager?.currentPhase === 'enemy';
    const line = turnLine(s.turnCounterText?.text);
    const objective = s.objectiveText?.text || 'Battle';
    const shadow = s._eclipseHud?.label?.() || '';
    const tone = shadow ? s._eclipseHud.tone?.() : '';
    const side = secondaryObjectiveStatus(sideObjectiveInputs(s, this.sideMemory));
    const boss = s._bossPresence?.summaryLine?.() || '';
    const warning = s.getBossPressureWarning?.() || '';
    const contract = s._contractHud?.model?.() || null;
    const doubleTurn = s._sightCtrl?.model?.() || null;
    const fog = Boolean(s.grid.fogEnabled);
    const placing = s.battleState === 'DEPLOY_POSITIONING';
    const parNote = formatParTooltip(turn, s.turnPar, s.turnBonusConfig) || '';
    // How long the best grade lasts, while it can still be had: only it holds the sun.
    const best = ratingDeadlines(turn, s.turnPar, s.turnBonusConfig).find((d) => d.rating === 'S');
    const key = [placing, turn, enemyTurn, line, objective, shadow, tone, side, boss, warning];
    key.push(contract?.title, contract?.text, contract?.status, doubleTurn, fog, parNote);
    this.section('top', this.top, key, () => {
      const head = el('div', 'dk-turn', el('h2', '', placing ? 'Formation' : `Turn ${turn}`));
      if (enemyTurn) head.append(el('span', 'dk-phase', 'Enemy'));
      if (line.par) {
        const grade = el('b', `is-${line.par.grade.toLowerCase()}`, line.par.grade);
        const par = el('span', 'dk-par', `Par ${line.par.turns} · `, grade);
        if (best && line.par.grade === 'S') par.append(` to turn ${best.turn}`);
        par.title = parNote;
        head.append(par);
      }
      const goal = el('button', 'dk-objective', el('span', '', compactBattleObjective(objective)));
      goal.type = 'button';
      goal.append(el('i', 'dk-info', 'i'));
      goal.setAttribute(
        'aria-label',
        `Objective: ${compactBattleObjective(objective)}. More about it`,
      );
      bindCancelablePress(goal, () => this.openHelp('Battle objective', objectiveRail(s).help()), {
        enabled: () => this.available(),
      });
      const row = el('div', 'dk-goal', goal);
      if (shadow) row.append(el('span', `dk-sun is-${tone}`, el('i'), shadow));
      const more = el('div', 'dk-side');
      const add = (text, cls = '', title = '') => {
        const part = el('span', cls, text);
        if (title) part.title = title;
        more.append(part);
      };
      for (const extra of objectiveExtra(objective, side)) add(extra);
      for (const part of side) add(part.text, `is-${part.tone}`);
      if (fog) add('Fog of war');
      if (line.pressure) add(`Slow turns: ${line.pressure}`, 'is-warn');
      if (doubleTurn) add(doubleTurn.text, `is-${doubleTurn.tone}`, doubleTurn.title);
      if (boss) add(boss, 'is-bad');
      if (warning) add(warning, 'is-warn');
      const out = [head, row];
      if (contract) {
        const terms = el('button', `dk-contract is-${contract.status}`, contract.text);
        terms.type = 'button';
        terms.title = contract.title;
        bindCancelablePress(terms, () => this.openHelp('Contract', contractHelpBlocks(contract)), {
          enabled: () => this.available(),
        });
        more.append(terms);
      }
      if (more.childElementCount) out.push(more);
      return out;
    });
  }

  // --- The unit and its tile ----------------------------------------------------

  /** Who the card is about, and the tile under it: what is inspected, hovered or selected. */
  subject(mode) {
    const s = this.scene;
    const seen = (unit) => (unit?.currentHP > 0 && canInspectUnit(s.grid, unit) ? unit : null);
    const inspected = s.inspectionPanel?.visible ? seen(s.inspectionPanel._unit) : null;
    const hover = s._inputController?._hoverTile || null;
    const over = hover ? seen(s.getUnitAt(hover.col, hover.row)) : null;
    const selected = seen(s.selectedUnit);
    const target = s.battleState === 'SELECTING_TARGET' && seen(s._attackFlow?.().focusedTarget);
    const unit =
      mode === 'menu'
        ? selected
        : inspected || seen(this.faceHover) || over || target || selected || null;
    const planned = s._threatSight?.current || null;
    const tile =
      mode === 'menu' && unit
        ? unit
        : this.faceHover && unit === this.faceHover
          ? unit
          : inspected || hover || (unit ? { col: unit.col, row: unit.row } : null);
    return { unit, tile, inspected: Boolean(inspected && inspected === unit), planned };
  }

  syncBody(mode) {
    const s = this.scene;
    if (mode === 'forecast') {
      this.section('body', this.body, ['forecast', this.forecastKey()], () => this.forecastBody());
      return;
    }
    const { unit, tile, inspected, planned } = this.subject(mode);
    const submenu = mode === 'menu' && Boolean(s.inEquipMenu);
    const detail = submenu ? this.focused : null;
    const threat = planned && tile && planned.col === tile.col && planned.row === tile.row;
    const coach = Boolean(this.coachSlot.querySelector('.re-coach:not([hidden])'));
    const key = [
      mode,
      idOf(unit),
      unit?.faction,
      unit?.currentHP,
      unit?.stats,
      unit?.mov,
      unit && this.weaponLine(unit),
      unit?.weapon?.name,
      unit?._conditions,
      unit && healthBarsBadge(unit),
      unit && this.unitLines(unit),
      tile && [tile.col, tile.row],
      tile && s.grid.terrainRevision,
      tile && s._sightCtrl?.infoLine(tile.col, tile.row),
      threat ? [planned.result?.count, planned.result?.aimed, planned.result?.hazards] : null,
      inspected && Boolean(s.isThreatPinned?.(unit)),
      inspected,
      submenu,
      detail && [detail.label, this.itemText(detail.item)],
      s.battleState,
      idOf(s.selectedUnit),
      s._remainsCtrl?.markers?._key,
      s._chestState?.status,
      s._hiddenShopState?.status,
      coach,
      mode === 'formation' ? [s._formation?.version, Boolean(s.dangerZone?.visible)] : null,
    ];
    this.section('body', this.body, key, () => {
      const out = [];
      if (mode === 'formation' && s._formation?.ready && !inspected) {
        const placement = el('div', 'dk-formation');
        renderFormationPanel(placement, s._formation, (label, action, cls) => this.button(label, action, { cls }), { withStart: false }); // prettier-ignore
        out.push(placement);
        if (unit && !s._formation.units.includes(unit)) out.push(this.unitCard(unit));
        if (tile) out.push(this.tileLine(tile, null));
        return out;
      }
      if (unit) {
        const ground =
          !submenu && tile ? this.tileLine(tile, threat ? planned.result : null) : null;
        out.push(this.unitCard(unit, { brief: submenu || (coach && mode !== 'turn'), ground }));
        if (inspected) out.push(this.inspectRow(unit));
      }
      if (submenu) {
        const full = this.itemDetail(detail);
        if (full) out.push(full);
        if (this.menu.items.some((entry) => entry.item?.type === 'Consumable'))
          out.push(el('p', 'dk-hint', ITEM_ACTION_NOTE));
      } else if (tile && !unit) out.push(this.tileLine(tile, threat ? planned.result : null));
      // Reading a foe between moves, the room is its rules'.
      const reading = unit?.faction === 'enemy' && s.battleState === 'PLAYER_IDLE';
      const hint = mode === 'menu' || reading ? '' : actionHint(s);
      if (hint && !(coach && mode === 'turn')) out.push(el('p', 'dk-hint', hint));
      return out;
    });
  }

  face(unit, slot) {
    return unitPortrait(this.scene, this.scene.gameData, unit, slot);
  }

  /** What is special about a unit, a line each: two reaches, a ward, a staff, conditions. */
  unitLines(unit) {
    return [
      entityReachInfo(unit)?.text,
      ...guardianCardLines(unit, this.scene._hammerfallState),
      wardInfo(unit)?.text,
      statusStaffInfo(unit)?.text,
      carriedItemInfo(unit)?.text,
      ...statusDescriptions(unit),
    ].filter(Boolean);
  }

  /** "Range 1-2 · 14/20 uses": the reach it really has, and what is left of it this battle. */
  weaponLine(unit) {
    const { weapon } = unit;
    if (!weapon) return '';
    const run = this.scene.runManager;
    if (isStaff(weapon)) return battleItemBrief(weapon, unit, { run }).replace('Rng', 'Range');
    const { min, max } = getAttackRange(unit, weapon, { skillsData: this.scene.gameData?.skills });
    const uses = weaponUsesShort(weapon, unit);
    return `Range ${min === max ? min : `${min}-${max}`}${uses ? ` · ${uses} uses` : ''}`;
  }

  /**
   * `ground`: its tile and who can reach it, straight under its HP. The panel scrolls when it is
   * short of room, and this is what a player choosing a tile reads.
   */
  unitCard(unit, { brief = false, ground = null } = {}) {
    const s = this.scene;
    const foe = unit.faction === 'enemy';
    const card = el('article', `dk-unit${foe ? ' is-foe' : ''}`);
    card.dataset.unit = unit.name;
    card.append(
      el(
        'div',
        'dk-who',
        this.face(unit, 'dk-face'),
        el('h3', '', unit.name),
        el('p', '', unitSubtitle(unit)),
      ),
    );
    const bars = healthBarsBadge(unit);
    card.append(
      el(
        'div',
        'dk-hp',
        el('span', '', 'HP'),
        el('b', '', `${unit.currentHP} / ${unit.stats.HP}`, bars ? ` ${bars}` : ''),
        createHealthBar(unit),
      ),
    );
    if (ground) card.append(ground);
    const weapon = unit.weapon;
    card.append(
      el(
        'div',
        'dk-weapon',
        weapon ? itemIcon(weapon, { size: 32 }) : null,
        el('span', '', weapon?.name || 'Unarmed'),
        el('em', '', this.weaponLine(unit)),
      ),
    );
    if (brief) return card;
    const tiles = el('dl', 'dk-tiles');
    for (const [name, value] of unitTiles(unit))
      tiles.append(el('div', '', el('dt', '', name), el('dd', '', value)));
    card.append(tiles);
    const named = (ids, list, cls) =>
      (ids || [])
        .map((id) => list?.find((entry) => entry.id === id))
        .filter(Boolean)
        .map((entry) => this.ruleEntry(entry, cls, foe));
    const rules = [
      ...named(unit.affixes, s.gameData?.affixes?.affixes, 'is-affix'),
      ...named(unit.skills, s.gameData?.skills, ''),
    ];
    if (rules.length) card.append(el('div', `dk-skills${foe ? ' is-told' : ''}`, ...rules));
    for (const line of this.unitLines(unit)) card.append(el('p', 'dk-gear', line));
    return card;
  }

  /**
   * A skill or affix by name. A foe's says its rule beside it: the card closes as the mouse
   * leaves the map, so a tooltip on it is out of reach. An ally's page is a click away.
   */
  ruleEntry(entry, cls, told) {
    const rule = affixSummaryText(entry) || entry.description;
    if (told && rule) return el('p', cls, el('b', '', entry.name), ` ${rule}`);
    const chip = el('span', cls, entry.name);
    if (entry.description) chip.title = entry.description;
    return chip;
  }

  /** A right-clicked unit: its full page, and its reach kept on the map. */
  inspectRow(unit) {
    const s = this.scene;
    const row = el('div', 'dk-row');
    row.append(this.button('Details', () => s.openUnitDetailOverlay(), { key: 'V' }));
    if (unit.faction === 'enemy' && typeof s.togglePinnedThreat === 'function') {
      const pinned = Boolean(s.isThreatPinned?.(unit));
      const pin = this.button(pinned ? 'Unpin range' : 'Pin range', () => s.togglePinnedThreat(unit), { key: 'T' }); // prettier-ignore
      pin.setAttribute('aria-pressed', String(pinned));
      if (!pinned && s.pinnedThreatEnemies?.size >= 5)
        pin.title = '5 ranges are pinned. This one replaces the oldest.';
      row.append(pin);
    }
    return row;
  }

  tileLine({ col, row }, threat) {
    const s = this.scene;
    const terrain = terrainAsSeen(s, s.grid.getTerrainAt(col, row));
    const line = el('div', 'dk-tile');
    if (!terrain) return line;
    const bonus = [
      [TERRAIN_DEFENSE_LABEL, terrain.defBonus],
      ['Avoid', terrain.avoidBonus],
    ]
      .filter(([, value]) => parseInt(value, 10))
      .map(([name, value]) => `${name} ${signed(value)}`);
    const occupant = s.getUnitAt(col, row);
    const mover =
      s.selectedUnit || (occupant && canInspectUnit(s.grid, occupant) ? occupant : null);
    const cost = terrain.moveCost?.[mover?.moveType || 'Infantry'];
    if (Number(cost) > 1) bonus.push(`Move ${cost}`);
    else if (!Number.isFinite(Number(cost))) bonus.push('Blocked');
    line.append(el('b', '', terrain.name), el('span', '', bonus.join(' · ') || 'No bonus'));
    const note = (text, cls = 'dk-note-line') => line.append(el('p', cls, text));
    const ballista = ballistaInfo(visibleBallistaAt(s.grid, s.ballistas, col, row));
    if (ballista) for (const text of [ballista.title, ...ballista.lines]) note(text);
    else for (const text of terrainRuleLines(terrain)) note(text);
    const remains = s._zombieTombstones?.length ? s._zombieRemains?.().infoLine(col, row) : null;
    if (remains) note(remains);
    // A broken chest's item on the ground (a closed chest is terrain, with its own note above).
    const chest = terrain.name === 'Chest' ? null : s._chestCtrl?.infoLine(col, row);
    if (chest) note(chest);
    const stall = s._hiddenShopCtrl?.infoLine(col, row);
    if (stall) note(stall);
    // A move preview's own line says what the threads would do to that unit.
    const threads = threat ? null : s._sightCtrl?.infoLine(col, row);
    if (threads) note(threads);
    if (threat) line.append(threatPreviewLine(threat));
    return line;
  }

  itemText(item) {
    return battleItemSummary(item, this.menu?.unit, { run: this.scene.runManager });
  }

  /** The full text of the weapon or item the cursor is on in a submenu. */
  itemDetail(entry) {
    if (!entry) return null;
    const text = this.itemText(entry.item);
    if (!text) return null;
    const box = el('div', 'dk-detail', el('b', '', entry.item.name));
    for (const line of text.split('\n')) box.append(el('p', '', line));
    return box;
  }

  // --- The army -----------------------------------------------------------------

  syncArmy(mode) {
    const s = this.scene;
    const show = mode === 'turn';
    if (this.army.hidden === show) this.army.hidden = !show;
    if (!show) {
      this.faceHover = null;
      return;
    }
    const units = (s.playerUnits || []).filter((u) => u.currentHP > 0);
    const key = units.map((u) => [
      idOf(u),
      u.currentHP,
      u.stats.HP,
      Boolean(u.hasActed),
      isSleeping(u),
      u === s.selectedUnit,
      u.className,
    ]);
    this.section('army', this.army, key, () =>
      units.map((unit) => {
        const spent = unit.hasActed || isSleeping(unit);
        const face = el('button', `dk-ally${spent ? ' is-spent' : ''}`);
        face.type = 'button';
        if (unit === s.selectedUnit) face.classList.add('is-selected');
        face.dataset.unit = unit.name;
        const state = unit.hasActed ? ', has acted' : isSleeping(unit) ? ', asleep' : '';
        face.setAttribute(
          'aria-label',
          `${unit.name}, ${unit.currentHP} of ${unit.stats.HP} HP${state}`,
        );
        face.append(this.face(unit, 'dk-ally-face') || el('span', '', unit.name.slice(0, 2)));
        face.append(createHealthBar(unit));
        face.addEventListener('pointerenter', () => {
          this.faceHover = unit;
          this.sync();
        });
        face.addEventListener('pointerleave', () => {
          if (this.faceHover === unit) this.faceHover = null;
          this.sync();
        });
        bindCancelablePress(face, () => this.pickAlly(unit), { enabled: () => this.available() });
        return face;
      }),
    );
  }

  /** A click on an ally's face: as a click on the ally, and the map marks where it stands. */
  pickAlly(unit) {
    const s = this.scene;
    this.faceHover = null;
    const input = s._inputController;
    const mark = () => {
      const p = s.grid.gridToPixel(unit.col, unit.row);
      flashLocator(s, p.x, p.y);
    };
    if (s._isPrologueGateActive?.() || unit.hasActed || isSleeping(unit)) mark();
    else if (s.battleState === 'PLAYER_IDLE') locateUnit(s, unit);
    else if (
      unit !== s.selectedUnit &&
      input?.handlePlanningUnitTap?.({ col: unit.col, row: unit.row })
    )
      mark();
    else mark();
    this.sync();
  }

  // --- Commands -----------------------------------------------------------------

  syncCommands(mode) {
    const s = this.scene;
    if (!pendingEndTurn(this)) this.endTurnPending = null;
    const live = this.available();
    const key = [mode, s.battleState];
    let build;
    if (mode !== 'choose') this.pickState = null;
    if (mode === 'forecast') {
      key.push(this.forecastKey());
      build = () => this.forecastCommands();
    } else if (mode === 'formation') {
      key.push(s._formation?.version, Boolean(s.dangerZone?.visible), s.dangerZone?.outline, live);
      build = () => this.formationCommands();
    } else if (mode === 'menu') {
      key.push(
        this.menu.items.map((i) => [i.label, i.disabled, i.description, i.note, i.art]),
        s.inEquipMenu,
        this.menuSerial(),
      );
      build = () => this.menuCommands();
    } else if (mode === 'choose') {
      key.push(this.targets()?.map((t) => [idOf(t.unit), t.label, t.text, t.focused]));
      build = () => this.chooseCommands();
    } else {
      key.push(
        s.turnManager?.currentPhase,
        canUseDanger(s),
        s.dangerZone?.visible,
        s.dangerZone?.outline,
        s.keepDangerVisible,
        s.getVisionChargesRemaining?.(),
        s.canForceEndTurn?.(),
        Boolean(pendingEndTurn(this)),
        canHoldBattleSpeed(s),
        Boolean(s._isPrologueGateActive?.()),
        Boolean(s._escapeController),
      );
      build = () => this.turnCommands();
    }
    this.section('commands', this.commands, key, () => {
      this.numbered = [];
      this.menuRows = null;
      this.commands.scrollTop = 0;
      return build();
    });
    // Held as the enemy phase ended: the button is gone, so its release can no longer arrive.
    const hold = this.speedHold;
    if (!hold.isConnected && hold.getAttribute('aria-pressed') === 'true') {
      s._holdBattleFast = false;
      hold.setAttribute('aria-pressed', 'false');
    }
    if (mode === 'menu')
      for (const item of this.menu.items)
        item.domButton?.classList.toggle('is-focused', item === this.focused);
  }

  /** Two menus with the same words are still two menus: their rows act on their own. */
  menuSerial() {
    if (this.menuSeen !== this.menu) {
      this.menuSeen = this.menu;
      this.menuCount = (this.menuCount || 0) + 1;
    }
    return this.menuCount;
  }

  dangerButton() {
    const s = this.scene;
    const zone = s.dangerZone;
    const shown = Boolean(zone?.visible);
    const pinned = Boolean(s.keepDangerVisible);
    const danger = this.button(pinned ? 'Pinned' : 'Danger', () => s._onDangerClick(), {
      key: 'D',
      cls: `dk-danger${shown ? ' is-on' : ''}${shown && zone.outline ? ' is-outline' : ''}`,
      disabled: !canUseDanger(s),
      onHold: () => s.togglePersistentDanger(),
    });
    danger.prepend(el('i', 'dk-swatch'));
    danger.setAttribute('aria-pressed', String(shown));
    danger.setAttribute('aria-label', pinned ? 'Danger, pinned' : 'Danger');
    danger.title = pinned
      ? 'Danger stays on through every move. Hold to unpin.'
      : 'Every tile the enemy can reach. Press again for its outline only. Hold to keep it on.';
    danger.dataset.command = 'danger';
    return danger;
  }

  menuOrBack() {
    const s = this.scene;
    if (s.battleState === 'UNIT_SELECTED') return this.backButton();
    const menu = this.button('Menu', () => s.requestCancel(), {
      key: 'Esc',
      disabled: s.turnManager?.currentPhase === 'enemy',
    });
    menu.dataset.command = 'menu';
    return menu;
  }

  /** A press of End turn or its key: a turn nobody has used asks once (endTurnAsk.js). */
  requestEndTurn() {
    requestEndTurn(this);
    this.sync();
  }

  /** Back, Escape and a click on the board take End turn's question back. */
  cancelEndTurn() {
    if (!pendingEndTurn(this)) return false;
    this.endTurnPending = null;
    this.sync();
    return true;
  }

  turnCommands() {
    const s = this.scene;
    const enemy = s.turnManager?.currentPhase === 'enemy';
    // None of these opens while the enemy moves.
    const roster = this.button('Roster', () => s._onRosterClick(), { key: 'O', disabled: enemy });
    roster.dataset.command = 'roster';
    const left = s.getVisionChargesRemaining?.() ?? 0;
    const rewind = this.button('Rewind', () => s.requestVisionRewind(), {
      key: 'R',
      cls: `dk-rewind${left > 0 ? '' : ' is-spent'}`,
      disabled: enemy,
    });
    rewind.prepend(menuGlyph(left > 0 ? 'eye' : 'eyeShut'));
    if (left > 0) rewind.querySelector('.dk-label').append(el('b', '', ` ×${left}`));
    else rewind.title = 'No Vision left';
    rewind.dataset.command = 'rewind';
    const out = [this.dangerButton(), roster, rewind, this.menuOrBack()];
    if (enemy && canHoldBattleSpeed(s)) {
      this.speedHold.disabled = false;
      out.push(this.speedHold);
    } else {
      // The second click of a double click on a row that was here (Back, Wait) ends no turn.
      const stray = (event) =>
        event.detail !== 0 && this.press && this.press.command !== 'end-turn';
      const label = pendingEndTurn(this) ? END_TURN_ASK : 'End turn';
      const end = this.button(label, (event) => stray(event) || this.requestEndTurn(), {
        key: 'E',
        // A guided step points elsewhere: only its own goal is gold then.
        cls: `dk-wide${s._isPrologueGateActive?.() ? '' : ' dk-gold'}`,
        disabled: !s.canForceEndTurn?.(),
      });
      end.dataset.command = 'end-turn';
      out.push(end);
    }
    return out;
  }

  formationCommands() {
    const s = this.scene;
    const f = s._formation;
    if (!f?.ready) return [];
    const menu = this.button('Menu', () => s.requestCancel(), { key: 'Esc' });
    menu.dataset.command = 'menu';
    const start = startButton(f, (label, action) =>
      this.button(label, action, { cls: 'dk-wide dk-gold fm-start' }),
    );
    start.disabled = f.startBlock() !== null;
    return [this.dangerButton(), menu, start];
  }

  /** The open menu: a unit's commands two abreast, a list of weapons or items one to a row. */
  menuCommands() {
    const menu = this.menu;
    const s = this.scene;
    const back = menu.items.find(isBackRow);
    const rows = menu.items.filter((item) => item !== back);
    const list = Boolean(s.inEquipMenu) || rows.some((i) => i.item || i.art || i.description);
    this.menuColumns = list ? 1 : 2;
    const buttons = rows.map((item) => this.menuButton(menu, item, list));
    const leave = back
      ? this.backButton('Back', () => this.activate(menu, back))
      : this.backButton();
    if (back) {
      back.domButton = leave;
      this.trackMenuRow(leave, back);
    }
    if (list || rows.length % 2 === 0) leave.classList.add('dk-wide');
    this.menuRows = back ? [...rows, back] : rows;
    return [...buttons, leave];
  }

  activate(menu, item) {
    const s = this.scene;
    if (this.menu !== menu || s.actionMenu !== menu.objects || item.disabled) return;
    item.onActivate();
  }

  menuButton(menu, item, list) {
    const s = this.scene;
    const equipped =
      Boolean(item.item) &&
      item.item === menu.unit?.weapon &&
      item.label.startsWith(EQUIPPED_MARKER);
    const label = (equipped ? item.label.slice(EQUIPPED_MARKER.length) : item.label).trim();
    const button = this.button(
      item.art ? '' : label.split('\n')[0],
      () => this.activate(menu, item),
      {
        number: true,
        disabled: item.disabled,
        cls: [
          list ? 'dk-wide dk-item' : '',
          isKeyCommand(item) || item.id === 'area:fire' ? 'dk-key' : '',
          isObjectiveCommand(item) ? 'dk-win' : '',
          isStaffCommand(item) ? 'dk-heal' : '',
        ]
          .filter(Boolean)
          .join(' '),
      },
    );
    if (item.id) button.dataset.command = item.id;
    const sub = [];
    if (item.art) {
      const art = item.art;
      const name = el('span', 'dk-label', art.name);
      if (art.cost > 0) name.append(el('b', 'is-loss', ` −${art.cost} HP`));
      button.prepend(name);
      sub.push([art.weaponName, art.effects].filter(Boolean).join(' · '));
      sub.push([art.reason, art.usesLeft].filter(Boolean).join(' · '));
    } else {
      if (item.item?.name && item.item.type) button.prepend(itemIcon(item.item, { size: 32 }));
      if (equipped) button.querySelector('.dk-label').append(el('small', '', ' Equipped'));
      sub.push(...label.split('\n').slice(1));
      sub.push(item.description || '');
      if (!item.description && item.item)
        sub.push(...battleItemBrief(item.item, menu.unit, { run: s.runManager }).split('\n'));
      if (item.note) sub.push(item.note);
    }
    const lines = sub.filter((t) => t.trim());
    // A row of the two-column menu with a line under its name (Wait on a village or a broken chest).
    if (lines.length) button.classList.add('dk-item');
    for (const text of lines) button.append(el('small', 'dk-sub', text.trim()));
    item.domButton = button;
    this.trackMenuRow(button, item);
    return button;
  }

  /** The mouse moves the same cursor the arrow keys do. */
  trackMenuRow(button, item) {
    this.onHover(button, () => {
      const focus = this.scene._menuFocus;
      const index = focus?.items.indexOf(item) ?? -1;
      if (index >= 0 && index !== focus.index) focus.focusIndex(index);
    });
  }

  /** What the player may choose from as rows, or null when the map alone offers it. */
  targets() {
    const rows = this.targetRows();
    const state = this.scene.battleState;
    // The attack flow keeps its own cursor; every other list shares this one.
    if (!rows?.length || state === 'SELECTING_TARGET') {
      this.pickState = null;
      return rows;
    }
    if (this.pickState !== state) this.picked = 0;
    this.pickState = state;
    return rows.map((row, i) => ({
      ...row,
      focused: i === this.picked,
      over: () => i !== this.picked && this.focusPick(i),
    }));
  }

  /** The cursor on one row of such a list, and on its tile. */
  focusPick(index) {
    this.picked = index;
    const at = this.targetRows()?.[index]?.at;
    if (at) this.scene._gridCursor?.snapTo?.(at.col, at.row);
    this.sync();
  }

  targetRows() {
    const s = this.scene;
    const unit = s.selectedUnit;
    if (!unit) return null;
    const hp = (t) => `HP ${t.currentHP} / ${t.stats?.HP ?? '?'}`;
    if (s.battleState === 'SELECTING_TARGET')
      return (s.attackTargets || []).map((target) => ({
        unit: target,
        label: target.name,
        text: hp(target),
        focused: target === s._attackFlow?.().focusedTarget,
        over: () => {
          if (target !== s._attackFlow().focusedTarget) s._attackFlow().focusTarget(target);
        },
        pick: () => {
          if (s.battleState === 'SELECTING_TARGET' && s.attackTargets?.includes(target))
            s._attackFlow().openForecast(unit, target);
        },
      }));
    if (s.battleState === 'SELECTING_HEAL_TARGET')
      return (s.healTargets || []).flatMap((target) => {
        const preview = sceneHealPreview(s, target);
        if (!preview) return [];
        return {
          unit: target,
          at: target,
          label: target.name,
          text: preview.conditions
            ? preview.text
            : `HP ${preview.from} → ${preview.to} / ${preview.max}`,
          healedHP: preview.conditions ? null : preview.to,
          pick: () => {
            if (
              s.battleState === 'SELECTING_HEAL_TARGET' &&
              s.selectedUnit === unit &&
              s.healTargets?.includes(target) &&
              target.currentHP > 0 &&
              !target._removing
            )
              s.executeHeal(unit, target);
          },
        };
      });
    if (s.battleState === 'SELECTING_REMAINS_TARGET')
      return (s._remainsCtrl?.targetRows(unit) || []).map((row) => ({
        label: row.label,
        text: row.detail,
        at: row.target,
        pick: () => s._remainsCtrl.choose(row.target),
      }));
    const picks = PICKS[s.battleState]?.(s) || [];
    const units = picks
      .map((entry) => entry?.ally || entry)
      .filter((u) => canInspectUnit(s.grid, u));
    if (!units.length) return null;
    const state = s.battleState;
    return [...new Set(units)].map((target) => ({
      unit: target,
      at: target,
      label: target.name,
      text: hp(target),
      // As a click on the unit: that state's own handler checks it and acts.
      pick: () => {
        if (s.battleState === state && s.selectedUnit === unit)
          s._inputController?._dispatchBoardTap({ col: target.col, row: target.row });
      },
    }));
  }

  chooseCommands() {
    const s = this.scene;
    const out = (this.targets() || []).map((target) => {
      const row = this.button(target.label, target.pick, {
        number: true,
        cls: `dk-wide dk-item dk-target${target.focused ? ' is-focused' : ''}`,
      });
      row.append(el('small', 'dk-sub', target.text));
      if (target.healedHP != null)
        row.append(createHealthBar(target.unit, null, { healedHP: target.healedHP }));
      if (target.over) this.onHover(row, target.over);
      return row;
    });
    if (s.battleState === 'SELECTING_AREA_CENTER') {
      const foe = (step, key) => this.button(step < 0 ? '◀ Foe' : 'Foe ▶', () => s._areaTargeting().cycle(step), { key }); // prettier-ignore
      out.push(foe(-1, 'Q'), foe(1, 'E'));
    }
    if (s.battleState === 'CANTO_MOVING') {
      const rider = s.selectedUnit;
      const stay = this.button(
        'Finish here',
        () => {
          if (s.battleState === 'CANTO_MOVING' && s.selectedUnit === rider)
            s.requestCancel({ allowPause: false, cancelAction: true });
        },
        { key: 'W', cls: 'dk-wide' },
      );
      stay.dataset.command = 'finish';
      out.push(stay);
      return out;
    }
    const back = this.backButton();
    back.classList.add('dk-wide');
    out.push(back);
    return out;
  }

  // --- The attack forecast ------------------------------------------------------

  /** A forecast is drawn once: a new weapon, target or art brings a new config. */
  forecastKey() {
    if (this.forecastSeen !== this.forecast) {
      this.forecastSeen = this.forecast;
      this.forecastCount = (this.forecastCount || 0) + 1;
    }
    return [this.forecastCount, Boolean(this.moreNumbers), this.scene.battleState];
  }

  forecastBody() {
    const s = this.scene;
    const c = this.forecast;
    const f = c.forecast;
    const { attacker, defender } = c;
    const weapon = c.weapon !== undefined ? c.weapon : attacker.weapon;
    const projection = forecastProjection(f);
    const basic = Boolean(s._prologue?.basicForecast?.()) && !this.moreNumbers;
    const counters = Boolean(f.defender.canCounter);
    const bonus = triangleText(f) ? f.display.triangle : null;
    const favoured = bonus ? bonus.damage > 0 || bonus.hit > 0 : false;
    const mark = (good) =>
      bonus ? el('span', good ? 'is-gain' : 'is-loss', good ? '▲' : '▼') : null;

    const side = (unit, held, foe) => {
      const arm = el('p', '', el('span', '', held?.name || 'Unarmed'));
      const sign = held && mark(foe ? !favoured : favoured);
      if (sign) arm[foe ? 'prepend' : 'append'](sign);
      const long =
        Math.max(
          ...String(unit.name)
            .split(/\s+/)
            .map((w) => w.length),
        ) > 8;
      return el(
        'div',
        `dk-fighter${foe ? ' is-foe' : ''}`,
        this.face(unit, 'dk-duel-face'),
        el('h3', long ? 'is-long' : '', unit.name),
        arm,
      );
    };
    const versus = el('div', 'dk-versus', side(attacker, weapon, false), side(defender, defender.weapon, true)); // prettier-ignore

    const out = [versus];
    const steppers = el('div', 'dk-steppers');
    if (!c.weaponArt && c.validWeapons.length > 1) {
      const at = c.validWeapons.indexOf(weapon) + 1;
      steppers.append(
        this.stepper('Weapon', `Weapon ${at} of ${c.validWeapons.length}`, '← →', (step) =>
          s._cycleForecastWeapon(step),
        ),
      );
    }
    if (c.targetCount > 1 && c.targetIndex >= 0)
      steppers.append(
        this.stepper('Target', `Target ${c.targetIndex + 1} of ${c.targetCount}`, '↑ ↓', (step) =>
          s._cycleForecastTarget?.(step),
        ),
      );
    if (steppers.childElementCount) out.push(steppers);

    const hp = (unit, which) => {
      const after = projection ? projection[`${which}HP`] : null;
      const node = el('p');
      if (projection?.holds === which)
        node.append(`${unit.currentHP} → `, el('b', '', BANNER_HOLD_TEXT)); // prettier-ignore
      else if (after === 0)
        node.append(`${unit.currentHP} → `, el('b', 'is-loss', projectedFallText(projection, which))); // prettier-ignore
      else if (Number.isFinite(after) && after !== unit.currentHP)
        node.append(`${unit.currentHP} → `, el('b', '', String(after))); // prettier-ignore
      else node.append('HP ', el('b', '', String(unit.currentHP)));
      const bars = healthBarsBadge(unit);
      if (bars) node.append(` ${bars}`);
      return el('div', '', node, createHealthBar(unit, after));
    };
    const outcome = el('div', 'dk-outcome', hp(attacker, 'attacker'), hp(defender, 'defender'));
    // An estimate, and it says of what.
    if (projection) outcome.append(el('small', '', 'If every hit lands, with no crits or skills'));
    out.push(outcome);

    const table = el('div', 'dk-table');
    table.setAttribute('role', 'table');
    const none = () => el('b', 'is-none', '–');
    const row = (name, mine, theirs, cls = '') => {
      const line = el('div', cls, mine || none(), el('span', '', name), theirs || none());
      line.setAttribute('role', 'row');
      for (const cell of line.children) cell.setAttribute('role', 'cell');
      table.append(line);
      return line;
    };
    const value = (text) => el('b', '', text);
    const damage = (info) => {
      const node = el('b');
      for (const part of formatDamageStrikes(info).split(/(×\d+)/)) {
        if (!part) continue;
        if (part === '×1' && !info.followUp) continue; // one blow needs no multiplier
        node.append(part.startsWith('×') ? el('i', '', part) : part);
      }
      return node;
    };
    const theirs = (build) => (counters ? build(f.defender) : null);
    row('Damage', damage(f.attacker), theirs(damage)).dataset.stat = 'damage';
    const hit = (info) => value(formatSideHit(info));
    row('Hit', hit(f.attacker), theirs(hit)).dataset.stat = 'hit';
    if (!basic) {
      const crit = (info) => value(formatCritChance(info.crit));
      row('Crit', crit(f.attacker), theirs(crit)).dataset.stat = 'crit';
      const effect = (e) => {
        if (!e) return el('b');
        const node = el('b', `is-${e.tone}`, e.value);
        node.title = e.text;
        return node;
      };
      for (const e of forecastEffectRows(f, s.gameData?.affixes))
        row(e.name, effect(e.attacker), effect(e.defender), 'is-effect');
      const speed = (info) => value(String(info.as));
      row('Attack speed', speed(f.attacker), theirs(speed), 'is-quiet').dataset.stat = 'speed';
    }
    out.push(table);

    const notes = this.forecastNotes(c, weapon, { basic });
    if (notes) out.push(notes);
    if (s._prologue?.basicForecast?.()) {
      const more = this.button(this.moreNumbers ? 'Fewer numbers' : 'More numbers', () => {
        this.moreNumbers = !this.moreNumbers;
      });
      more.dataset.command = 'more-numbers';
      out.push(more);
    }
    return out;
  }

  stepper(name, text, keys, step) {
    const arrow = (direction) => {
      const button = this.button(direction < 0 ? '◀' : '▶', () => step(direction), { cls: 'dk-step' }); // prettier-ignore
      button.setAttribute('aria-label', `${direction < 0 ? 'Previous' : 'Next'} ${name.toLowerCase()}`); // prettier-ignore
      return button;
    };
    const group = el('div', 'dk-stepper', arrow(-1), el('span', '', text), arrow(1), el('kbd', '', keys)); // prettier-ignore
    group.lastChild.setAttribute('aria-hidden', 'true');
    group.setAttribute('role', 'group');
    group.setAttribute('aria-label', name);
    return group;
  }

  /** What the numbers don't say: an art's effects, the triangle, a risk, why there is no counter. */
  forecastNotes(c, weapon, { basic }) {
    const s = this.scene;
    const f = c.forecast;
    const { attacker, defender } = c;
    const list = el('ul', 'dk-notes');
    const seen = new Set();
    const add = (text, { cls = '', term = '', title = '' } = {}) => {
      if (!text && !term) return;
      if (seen.has(`${term}${text}`)) return;
      seen.add(`${term}${text}`);
      const line = el('li', cls, term ? el('b', '', term) : null, term && text ? ' ' : '', text);
      if (title) line.title = title;
      list[cls === 'is-lesson' ? 'prepend' : 'append'](line);
    };
    const afterCost = c.weaponArt
      ? s._getWeaponArtHpAfterCost(attacker, c.weaponArt)
      : f.attacker.hp;
    if (c.weaponArt) {
      const art = c.weaponArt;
      const cost = s._formatWeaponArtCostLabel(attacker, art);
      const price = afterCost !== attacker.currentHP ? `−${cost} HP (${attacker.currentHP} → ${afterCost})` : ''; // prettier-ignore
      list.append(el('li', '', el('b', '', art.name), ' ', el('span', 'is-loss', price)));
      add(formatWeaponArtEffects(art, { weapon }));
      add(weaponArtUsesLeftText(attacker, art, s.turnManager?.turnNumber, weaponArtRunOptions(s.runManager))); // prettier-ignore
    }
    const planned = { planned: weapon, equipped: c.equippedWeapon, unit: attacker };
    const triangle = triangleText(f);
    // What the blow does comes first; how many uses are left can wait.
    const uses = weapon ? plannedWeaponUsesNote(weapon, attacker) : '';
    for (const attacking of [true, false]) {
      const info = attacking ? f.attacker : f.defender;
      for (const note of forecastNotes(f, attacking, afterCost, planned, { tabled: true })) {
        if (note.startsWith('If all hits land:')) continue; // said under the HP
        if (note === uses) continue; // last, below
        const lesson = note === info.lessonNote;
        if (note === triangle) {
          const words = `Weapon triangle: ${triangle.split(' · ').slice(1).join(', ').replace('Hit', 'hit')}.`; // prettier-ignore
          if (!basic) add(words);
        } else if (note.startsWith('Cannot counter'))
          add(`It can’t strike back. ${note.replace(/^Cannot counter · /, '')}.`.replace('..', '.'));
        else add(note, { cls: lesson ? 'is-lesson' : /could (defeat|fell)/.test(note) ? 'is-warn' : '' }); // prettier-ignore
      }
      if (basic) continue;
      const own = attacking ? attacker : defender;
      const other = attacking ? defender : attacker;
      const held = attacking ? weapon : defender.weapon;
      const mine = attacking || info.canCounter;
      const who = attacking ? '' : `${defender.name}: `;
      if (held && mine && getEffectivenessMultiplier(held, other) > 1)
        add(`${who}effective against ${other.name}.`, { cls: attacking ? 'is-gain' : 'is-warn' });
      for (const skill of info.skills || []) {
        if (attacking && skill.name === c.weaponArt?.name) continue;
        add('', {
          term: `${who}${skill.name}`,
          title: forecastModifierText(skill, own, s.gameData),
        });
      }
      if (hasEffectiveSkill(own, 'miracle', { weapon: held }))
        add(`${who}Reprieve ${own._miracleUsed ? 'used' : 'ready'}`);
      if (attacking && c.gamblerLine) add(c.gamblerLine);
      for (const note of info.affixNotes || []) {
        const text = TABLED_AFFIXES.has(note.affixId) ? '' : note.text;
        add(note.showDescription ? note.description : text, { term: note.name, title: note.description }); // prettier-ignore
      }
    }
    add(uses);
    return list.childElementCount ? list : null;
  }

  forecastCommands() {
    const s = this.scene;
    const config = this.forecast;
    const busy = s.battleState !== 'SHOWING_FORECAST';
    const attack = this.button(
      'Attack',
      () => {
        if (this.forecast !== config || s.battleState !== 'SHOWING_FORECAST') return;
        s.confirmForecastCombat();
      },
      { key: 'Enter', cls: 'dk-gold', disabled: busy },
    );
    attack.dataset.command = 'confirm';
    return [this.backButton(), attack];
  }

  destroy() {
    for (const type of MOUSE_MOVES) window.removeEventListener(type, this.onMouse, true);
    if (this.destroyed) return;
    this.destroyed = true;
    this.help?.destroy?.();
    this.disposeSpeedHold?.();
    this.scene.input?.keyboard?.off?.('keydown', this.onKey);
    this.lab?.destroy();
    this.root.remove();
    this.wrapper.classList.remove('desktop-battle');
    this.scene.scale?.getParentBounds?.();
    this.scene.scale?.refresh?.();
    this.menu = null;
    this.forecast = null;
  }
}
