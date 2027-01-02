// PrologueCoach — the prologue's one voice: a small, non-modal strip over the map
// (docs/specs/prologue-chapter.md §2 "One voice").
//
// It says one thing at a time, docked on the side away from what it points at: a tip
// (`showTip`) until it is read or closed, else the goal the model gives
// (prologueCoachModel), else nothing at all: the strip hides. Its one button, Hide, folds
// it to a Guide chip and frees the guided steps; the ways out of the prologue are the
// pause menu's. A gate's correction takes the detail line for a moment. Presentation
// only: it reads scene state each frame and calls back into PrologueController.

import { isUnitSeenAt } from '../engine/BattleInformation.js';
import { isHolding } from '../engine/HoldActivation.js';
import { isRooted } from '../engine/StatusConditionSystem.js';
import { unitReach } from '../engine/ThreatForecast.js';
import { DOM_INPUT_EVENTS } from '../utils/domUI.js';
import { hintReadingPolicy } from './HintDisplay.js';
import { availableMenuLabels, coachDocksBottom, prologueCoachState } from './prologueCoachModel.js';
import { battleRail } from './battleRail.js';

const COVERING_STATES = new Set([
  'TUTORIAL_HINT',
  'PAUSED',
  'BATTLE_END',
  'DEPLOY_SELECTION',
  'SHOWING_FORECAST',
  'CONFIRMING_ATTACK',
]);

/** Device-wide: the player folded the strip to its Guide chip (kept across chapters). */
export const COACH_FOLDED_KEY = 'emblem_rogue_prologue_coach_folded';

function readFolded() {
  try {
    return globalThis.localStorage?.getItem(COACH_FOLDED_KEY) === '1';
  } catch {
    return false;
  }
}

function writeFolded(folded) {
  try {
    if (folded) globalThis.localStorage?.setItem(COACH_FOLDED_KEY, '1');
    else globalThis.localStorage?.removeItem(COACH_FOLDED_KEY);
  } catch {
    /* the fold still applies for this visit */
  }
}

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}

export class PrologueCoach {
  /**
   * @param {Phaser.Scene} scene  BattleScene playing a prologue chapter
   * @param {{ onFold?: (folded: boolean) => void, scripted: () => object|null,
   *   gated: () => boolean, basics?: () => boolean,
   *   onAnchor?: (anchor: object|null) => void, onDock?: () => void }} opts
   *   onFold: the player hid the strip or opened it again; scripted: the live beat's goal
   *   (prologueContent) or null; gated: a guided step still blocks free play; basics: the
   *   first turn of a chapter with guided steps; onAnchor: the goal's unit/tile anchor
   *   each frame, for the ring the controller draws; onDock: the strip over the map came,
   *   changed its height or edge, or went (not when a menu only covers it).
   */
  constructor(
    scene,
    { onFold = null, scripted, gated, basics = null, onAnchor = null, onDock = null },
  ) {
    this.scene = scene;
    this.onFold = onFold;
    this.scripted = scripted;
    this.gated = gated;
    this.basics = basics;
    this.tip = null; // the tip on screen, in place of the goal (showTip)
    this.onAnchor = onAnchor;
    this.onDock = onDock;
    this.wrapper = document.getElementById('game-wrapper');
    this.root = el('section', 're-coach');
    this.root.setAttribute('role', 'region');
    this.root.setAttribute('aria-label', 'Prologue guide');
    this.root.hidden = true;
    for (const type of DOM_INPUT_EVENTS)
      this.root.addEventListener(type, (event) => event.stopPropagation());
    this.root.addEventListener('keydown', (event) => event.stopPropagation());
    this.root.addEventListener('keyup', (event) => event.stopPropagation());

    this.goal = el('p', 're-coach-goal');
    this.goal.setAttribute('aria-live', 'polite');
    this.detail = el('p', 're-coach-detail');
    this.nudgeLine = el('p', 're-coach-nudge');
    this.nudgeLine.setAttribute('role', 'alert');
    this.nudgeLine.hidden = true;
    const lead = el('div', 're-coach-lead');
    lead.append(this.goal, this.detail, this.nudgeLine);
    this.actions = el('div', 're-coach-actions');
    this.fold = el('button', 're-coach-btn re-coach-fold');
    this.fold.type = 'button';
    this.fold.addEventListener('click', () => {
      this.setFolded(!this.folded);
      this.onFold?.(this.folded);
    });
    this.actions.append(this.fold);
    this.root.append(lead, this.actions);
    this.applyFolded(readFolded());
    this.wrapper?.append(this.root);

    this.tick = () => this.sync();
    scene.game?.events?.on?.('poststep', this.tick);
    this.shutdown = () => this.destroy();
    scene.events?.once?.('shutdown', this.shutdown);
    this.lastKey = '';
    // Hidden until the controller reveals it (after the phase banner clears).
    this.revealed = false;
    this.sync();
  }

  /** Fold the strip to its Guide chip (or open it), remembered on this device. */
  setFolded(folded) {
    if (this.destroyed) return;
    if (folded) this.tip?.close(false);
    this.applyFolded(Boolean(folded));
    writeFolded(this.folded);
    this.lastKey = '';
    this.sync();
  }

  applyFolded(folded) {
    this.folded = folded;
    this.root.classList.toggle('is-folded', folded);
    this.fold.textContent = folded ? 'Guide' : 'Hide';
    this.fold.setAttribute('aria-expanded', String(!folded));
    this.fold.setAttribute('aria-label', folded ? 'Show the guide' : 'Hide the guide');
  }

  reveal() {
    this.revealed = true;
    this.lastKey = '';
    this.sync();
  }

  snapshot() {
    const s = this.scene;
    const units = (s.playerUnits || []).map((u) => ({
      name: u.name,
      col: u.col,
      row: u.row,
      acted: Boolean(u.hasActed),
      hp: Number(u.currentHP) || 0,
      maxHp: Number(u.stats?.HP) || 1,
      healer: (u.inventory || []).some((item) => item?.type === 'Staff' && !item.relocate),
      // The first item that restores HP it carries (Item → it), or null.
      healItem:
        (u.consumables || []).find((c) => c && (c.effect === 'heal' || c.effect === 'healFull'))
          ?.name || null,
    }));
    const commander = (s.playerUnits || []).find((u) => u.isCommander) || null;
    const menu = availableMenuLabels(s);
    return {
      scripted: this.scripted?.() || null,
      gated: Boolean(this.gated?.()),
      basics: Boolean(this.basics?.()),
      phase: s.turnManager?.currentPhase || 'player',
      state: s.battleState || '',
      touch: Boolean(s.isMobileInput),
      commanderName: commander?.name || 'Edric',
      units,
      enemies: (s.enemyUnits || []).filter((u) => u.currentHP > 0).length,
      ...this.reachSnapshot(),
      menu,
      selected: s.selectedUnit?.name || null,
      selectionMenu: Boolean(s._inputController?.isSelectionMenu?.()),
      // A rout that waits on a green unit (RoutObjective): the goal once the field is clear.
      recruitsPending: typeof s.pendingRequiredRecruits === 'function' ? s.pendingRequiredRecruits() : [], // prettier-ignore
    };
  }

  /**
   * The foes the player can see (`waits`: a guard or a holder, which won't come to
   * the player) and the ready units that could strike one this turn: a move, then the
   * weapon's reach, over what the player knows (buildUnitPositionMap). Cached on the
   * board's state, since the coach syncs every frame.
   */
  reachSnapshot() {
    const s = this.scene;
    const grid = s.grid;
    if (!grid?.getMovementRange) return {};
    const alive = (u) => u && u.currentHP > 0;
    const seen = (u) => !grid.fogEnabled || grid.isVisible?.(u.col, u.row);
    const foes = (s.enemyUnits || []).filter((u) => alive(u) && seen(u));
    const ready = (s.playerUnits || []).filter((u) => alive(u) && !u.hasActed);
    const key = JSON.stringify([
      s.turnManager?.turnNumber,
      ready.map((u) => [u.name, u.col, u.row, u.weapon?.name]),
      foes.map((u) => [u.col, u.row]),
    ]);
    if (key === this.reachKey) return this.reach;
    let strikers;
    try {
      const positions = s.buildUnitPositionMap?.() || null;
      const foeTiles = new Set(foes.map((f) => `${f.col},${f.row}`));
      strikers = ready
        .filter((u) => {
          const { attackTiles } = unitReach(grid, u, {
            mov: isRooted(u) ? 0 : u.mov,
            positions,
            costModifier: s._getCostModifier?.(u) || 0,
            skillsData: s.gameData?.skills || null,
          });
          return attackTiles.some((t) => foeTiles.has(`${t.col},${t.row}`));
        })
        .map((u) => u.name);
    } catch {
      strikers = undefined; // the model then never says nobody can strike
    }
    this.reachKey = key;
    this.reach = {
      strikers,
      foes: foes.map((f) => ({
        name: f.className || f.name || 'enemy',
        col: f.col,
        row: f.row,
        waits: f.aiMode === 'guard' || isHolding(f),
      })),
    };
    return this.reach;
  }

  covered() {
    const s = this.scene;
    return Boolean(
      COVERING_STATES.has(s.battleState) ||
      s.pauseOverlay?.visible ||
      s.unitDetailOverlay?.visible ||
      s.rosterOverlay?.visible ||
      s.visionDialog ||
      s.dialogueOverlay?.visible ||
      s._ceremonies?.isBlocking?.() ||
      document.querySelector('.mr-sheet, .re-modal-shield, .mp-backdrop:not([hidden])'),
    );
  }

  /** Screen rect of the map area (the canvas), in CSS px. */
  mapRect() {
    const canvas = this.scene.game?.canvas;
    const rect = canvas?.getBoundingClientRect?.();
    if (!rect || rect.width < 1) return null;
    return rect;
  }

  /** CSS-px center of a grid tile, or null. */
  tileScreen(col, row) {
    const s = this.scene;
    const canvas = s.game?.canvas;
    if (!canvas || !s.grid?.gridToPixel || typeof s._worldToScreen !== 'function') return null;
    const world = s.grid.gridToPixel(col, row);
    const p = s._worldToScreen(world.x, world.y);
    const r = canvas.getBoundingClientRect();
    return {
      x: r.x + (p.x * r.width) / s.scale.width,
      y: r.y + (p.y * r.height) / s.scale.height,
    };
  }

  /** The units the player sees: what the strip keeps off. */
  unitsOnShow() {
    const s = this.scene;
    return [s.playerUnits, s.enemyUnits, s.npcUnits]
      .flatMap((list) => list || [])
      .filter((u) => u?.currentHP > 0 && (u.faction !== 'enemy' || isUnitSeenAt(s.grid, u)));
  }

  /** A tile's side in CSS px (an upright board is drawn turned: a column may run down). */
  tileSize() {
    const a = this.tileScreen(0, 0);
    const b = this.tileScreen(1, 0);
    return a && b ? Math.hypot(b.x - a.x, b.y - a.y) : 0;
  }

  anchorPoint(anchor) {
    const s = this.scene;
    if (!anchor) return null;
    if (anchor.kind === 'unit') {
      const unit = (s.playerUnits || []).find((u) => u.name === anchor.name);
      return unit ? this.tileScreen(unit.col, unit.row) : null;
    }
    if (anchor.kind === 'tile' && Number.isInteger(anchor.col) && Number.isInteger(anchor.row))
      return this.tileScreen(anchor.col, anchor.row);
    return null;
  }

  /** What the strip shows: the open tip, else the goal; folded, its chip alone. */
  current() {
    if (this.tip) return this.tip.state;
    const state = prologueCoachState(this.snapshot());
    return state || (this.folded ? { id: 'folded', goal: '', detail: '', anchor: null } : null);
  }

  sync() {
    if (this.destroyed) return;
    // On a computer it stands in the side panel and never covers the map.
    this.slot = this.scene._desktopPanel?.coachSlot || null;
    if (this.slot && this.root.parentElement !== this.slot) this.slot.append(this.root);
    const hidden = !this.revealed || this.covered();
    this.tip?.tick(!hidden);
    const state = hidden ? null : this.current();
    // The rail's matching command glows while the coach points at it.
    const hud = battleRail(this.scene)?.root;
    if (hud) {
      const target = state?.anchor?.kind === 'hud' ? state.anchor.hud : '';
      if ((hud.dataset.coachTarget || '') !== target) {
        if (target) hud.dataset.coachTarget = target;
        else delete hud.dataset.coachTarget;
      }
    }
    // Unit anchors outside the guided steps get a ring (the guided step draws its own).
    this.onAnchor?.(state?.anchor?.kind === 'unit' && !state.scriptedStep ? state.anchor : null);
    if (!state) {
      this.root.hidden = true;
      this.lastKey = '';
      if (this.dockKey && !this.covered()) {
        this.dockKey = '';
        this.onDock?.();
      }
      return;
    }
    // A correction belongs to the step it corrected.
    if (state.id !== this.stepId) {
      if (this.stepId && this.message) {
        clearTimeout(this.nudgeTimer);
        this.message = null;
        this.root.classList.remove('is-nudged');
      }
      this.stepId = state.id;
    }
    this.renderMessage(true);
    const map = this.mapRect();
    const key = JSON.stringify([
      state.id,
      state.goal,
      state.detail,
      map && [
        Math.round(map.left),
        Math.round(map.top),
        Math.round(map.width),
        Math.round(map.height),
      ],
      this.message?.text,
      this.folded,
    ]);
    this.root.hidden = false;
    if (key !== this.lastKey) {
      this.lastKey = key;
      this.render(state, map);
    }
    if (map && !this.slot) this.dock(state, map);
  }

  /** The strip's words and width; its edge is dock()'s. */
  render(state, map) {
    this.goal.textContent = state.goal;
    this.detail.textContent = state.detail;
    this.goal.hidden = !state.goal;
    // A correction stands in for the detail; folded, neither the goal nor it shows.
    this.detail.hidden = this.folded || !state.detail || !this.nudgeLine.hidden;
    this.fold.hidden = Boolean(this.tip);
    this.root.dataset.step = state.id;
    if (map && !this.slot) {
      // Phone rail layout: the canvas is the map pane, dock in its corner. Without a rail
      // the canvas carries the HUD at its edges, so center and clear them.
      const pane = this.wrapper?.classList?.contains('battlefield-lab');
      const width = Math.min(pane ? 500 : 480, Math.max(220, map.width - 16));
      const left = pane ? map.left + 8 : map.left + (map.width - width) / 2;
      this.root.style.left = `${Math.round(left)}px`;
      // Folded, it takes only the width the chip needs.
      this.root.style.width = this.folded ? '' : `${Math.round(width)}px`;
      this.root.style.maxWidth = `${Math.round(width)}px`;
    }
  }

  /**
   * Dock the strip at the top or the bottom of the map (coachDocksBottom). Settled again
   * when its message, the board or the zoom changes, never as the player pans.
   */
  dock(state, map) {
    const box = this.root.getBoundingClientRect();
    const units = this.unitsOnShow();
    const about = JSON.stringify([state.id, state.anchor]);
    const key = JSON.stringify([
      about,
      units.map((u) => [u.col, u.row]),
      this.scene.cameras?.main?.zoom,
      Math.round(box.height),
      Math.round(map.top),
      Math.round(map.height),
    ]);
    if (key === this.dockKey) return;
    this.dockKey = key;
    const pane = this.wrapper?.classList?.contains('battlefield-lab');
    const inset = pane ? 8 : Math.round(map.height * 0.1);
    const bottom = coachDocksBottom({
      map,
      strip: { left: box.left, width: box.width, height: box.height },
      inset,
      anchor: this.anchorPoint(state.anchor),
      units: units.map((u) => this.tileScreen(u.col, u.row)).filter(Boolean),
      tile: this.tileSize(),
      current: about === this.dockAbout ? this.docksBottom : null,
    });
    this.dockAbout = about;
    this.docksBottom = bottom;
    const edge = bottom
      ? `${Math.round(globalThis.innerHeight - map.bottom + inset)}px`
      : `${Math.round(map.top + inset)}px`;
    this.root.classList.toggle('is-bottom', bottom);
    this.root.style.top = bottom ? '' : edge;
    this.root.style.bottom = bottom ? edge : '';
    this.onDock?.();
  }

  /**
   * Show a tip in place of the goal: one line, read once it was on screen long enough
   * (hintReadingPolicy; time under a cover does not count) or closed by its ×, gone on its
   * own at twice that. `actions` ([{ label, onClick }]) come before the ×; each reads the
   * tip and closes it. One at a time: a new one closes the last, unread. Returns
   * { id, close(read), isRead(), onClose }, or null when destroyed or folded.
   */
  showTip({ id, text, unit = null, actions = [], onRead = null }) {
    if (this.destroyed || this.folded || !text) return null;
    this.tip?.close(false);
    const { duration } = hintReadingPolicy(text);
    let read = false;
    let shownMs = 0;
    let last = null;
    const markRead = () => {
      if (read) return;
      read = true;
      onRead?.();
    };
    const buttons = [
      ...actions.map((a) => ({ ...a, className: 're-coach-btn re-coach-tip-action' })),
      { label: '×', aria: 'Close tip', className: 're-coach-btn re-coach-tip-close' },
    ].map(({ label, aria, className, onClick }) => {
      const button = el('button', className, label);
      button.type = 'button';
      if (aria) button.setAttribute('aria-label', aria);
      button.addEventListener('click', () => {
        tip.close(true);
        onClick?.();
      });
      return button;
    });
    const tip = {
      id,
      onClose: null,
      state: {
        id: `tip:${id}`,
        goal: '',
        detail: text,
        anchor: unit ? { kind: 'unit', name: unit.name } : null,
        scriptedStep: true, // no ring: the tip is about where the unit stands
      },
      isRead: () => read,
      tick: (visible) => {
        const now = Date.now();
        if (visible && last !== null) shownMs += now - last;
        last = visible ? now : null;
        if (shownMs >= duration) markRead();
        if (shownMs >= duration * 2) tip.close(true);
      },
      close: (acknowledged = false) => {
        if (this.tip !== tip) return;
        this.tip = null;
        for (const button of buttons) button.remove();
        this.root.classList.remove('is-tip');
        if (acknowledged) markRead();
        this.lastKey = '';
        tip.onClose?.(read);
        this.sync();
      },
    };
    this.tip = tip;
    this.actions.append(...buttons);
    this.root.classList.add('is-tip');
    this.revealed = true;
    this.lastKey = '';
    this.sync();
    return tip;
  }

  /**
   * A correction: the input the player tried is not this guided step's. It takes the
   * detail line for a few seconds, once the strip is next on screen. Returns false only
   * when destroyed.
   */
  nudge(text) {
    if (this.destroyed) return false;
    clearTimeout(this.nudgeTimer);
    this.nudgeTimer = null;
    this.message = { text, shown: false };
    this.revealed = true;
    this.lastKey = '';
    this.sync();
    return true;
  }

  renderMessage(visible) {
    const message = this.message;
    if (!message || !visible) {
      if (!message) this.nudgeLine.hidden = true;
      return;
    }
    this.nudgeLine.textContent = message.text;
    this.nudgeLine.hidden = false;
    if (message.shown) return;
    message.shown = true;
    this.root.classList.remove('is-nudged');
    void this.root.offsetWidth; // restart the shake
    this.root.classList.add('is-nudged');
    this.nudgeTimer = setTimeout(() => {
      if (this.message !== message) return;
      this.message = null;
      this.nudgeLine.hidden = true;
      this.root.classList.remove('is-nudged');
      this.lastKey = '';
    }, 3600);
  }

  destroy() {
    if (this.destroyed) return;
    this.tip?.close(false);
    this.destroyed = true;
    clearTimeout(this.nudgeTimer);
    this.scene.game?.events?.off?.('poststep', this.tick);
    this.scene.events?.off?.('shutdown', this.shutdown);
    const hud = battleRail(this.scene)?.root;
    if (hud) delete hud.dataset.coachTarget;
    this.root.remove();
  }
}
