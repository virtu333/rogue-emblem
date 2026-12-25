import { MobilePauseMenu } from './MobilePauseMenu.js';
// PauseOverlay — In-game pause menu (Resume / Settings / Save & Exit / Abandon Run;
// a standalone prologue chapter has Leave Prologue instead, the prologue run has
// "Skip the rest of the prologue" and no Abandon Run). It owns the actions, the confirm
// step and the screens opened from it; MobilePauseMenu draws them.

import { SettingsOverlay } from './SettingsOverlay.js';
import { HelpOverlay } from './HelpOverlay.js';
import { CampaignMapOverlay } from './CampaignMapOverlay.js';
import { CompendiumOverlay } from './CompendiumOverlay.js';
import { pushInputScope, popInputScope } from '../utils/inputFocus.js';
import { InputAction } from '../utils/InputActions.js';

/** @typedef {{ text: string, activate: Function, detail?: string, disabled?: boolean, lead?: boolean }} PauseAction */

export class PauseOverlay {
  /**
   * @param {Phaser.Scene} scene
   * @param {{ onResume: Function, onSaveAndExit?: Function, onAbandon?: Function, onSaveAndExitWarning?: string }} callbacks
   */
  constructor(
    scene,
    {
      onResume,
      onSaveAndExit,
      onAbandon,
      onAbandonWarning,
      onSaveAndExitWarning,
      onBackToMap,
      campaignMapData,
      gameData,
      prologue,
      burdens,
      blessings,
      routeRedraw,
    },
  ) {
    this.scene = scene;
    // The run's burdens (Burdens.describeBurdens): listed under the pause note.
    this.burdens = Array.isArray(burdens) ? burdens : [];
    // The blessings the run holds (heldBlessingsModel): listed under the burdens.
    this.blessings = Array.isArray(blessings) ? blessings : [];
    this.onResume = onResume;
    this.onSaveAndExit = onSaveAndExit || null;
    this.onSaveAndExitWarning = onSaveAndExitWarning || null;
    // Formation only: leave for the route map before turn 1.
    this.onBackToMap = onBackToMap || null;
    this.onAbandon = onAbandon;
    this.onAbandonWarning = onAbandonWarning;
    this.campaignMapData = campaignMapData || null;
    this.gameData = gameData || null;
    // Prologue exits: { onLeave, title? } (standalone: nothing to save) or
    // { onSkipRest, title? } (the run: the ending, then Home Base with the grant).
    this.prologue = prologue?.onLeave || prologue?.onSkipRest ? prologue : null;
    // The route map's Redraw road (RouteRedrawController.routeRedrawPauseEntry):
    // { label, detail, disabled, onSelect }, or null where the map offers none.
    this.routeRedraw = routeRedraw?.onSelect ? routeRedraw : null;
    this.visible = false;
    this.settingsOverlay = null;
    this.helpOverlay = null;
    this.campaignMapOverlay = null;
    this.compendiumOverlay = null;
    /** @type {PauseAction[]} The menu's actions, in order. */
    this.menuActions = [];
    /** @type {PauseAction[]} The open confirm step's actions (empty when none is open). */
    this.confirmActions = [];
    this.confirmMessage = '';
  }

  /** Returns true if any child overlay (Help, Settings, Compendium, CampaignMap) is open. */
  hasActiveSubOverlay() {
    return !!(
      this.helpOverlay?.visible ||
      this.settingsOverlay?.visible ||
      this.campaignMapOverlay?.visible ||
      this.compendiumOverlay?.visible
    );
  }

  /** Closes any active sub-overlay. Returns true if one was closed. */
  closeActiveSubOverlay() {
    if (this.compendiumOverlay?.visible) {
      this.compendiumOverlay.hide();
      return true;
    }
    if (this.helpOverlay?.visible) {
      this.helpOverlay.hide();
      return true;
    }
    if (this.settingsOverlay?.visible) {
      this.settingsOverlay.hide();
      return true;
    }
    if (this.campaignMapOverlay?.visible) {
      this.campaignMapOverlay.hide();
      return true;
    }
    return false;
  }

  show() {
    this._mobileMenu?.destroy();
    this._mobileMenu = null;
    // Close any screen left open, without triggering onResume
    if (this.helpOverlay?.visible) this.helpOverlay.hide();
    if (this.settingsOverlay?.visible) this.settingsOverlay.hide();
    if (this.campaignMapOverlay?.visible) this.campaignMapOverlay.hide();
    if (this.compendiumOverlay?.visible) this.compendiumOverlay.hide();
    this._hideConfirm();
    this.visible = true;
    this.menuActions = this._buildActions();
    pushInputScope(this, (action, payload) => this._onInputAction(action, payload));
    this._mobileMenu = new MobilePauseMenu(this);
  }

  /** The actions this menu offers, in order. */
  _buildActions() {
    const actions = [];
    const add = (text, activate, extra = {}) => actions.push({ text, activate, ...extra });

    add('Resume', () => this.hide());

    // Redraw road: pause closes, then the redraw asks first. Greyed, its line says why.
    // It leads the menu, beside the run's burdens and blessings.
    const redraw = this.routeRedraw;
    if (redraw)
      add(
        redraw.label,
        () => {
          if (redraw.disabled) return;
          this.hide();
          redraw.onSelect();
        },
        { detail: redraw.detail || '', disabled: Boolean(redraw.disabled), lead: true },
      );

    add('Settings', () => {
      if (this.settingsOverlay?.visible) return;
      this._hideConfirm();
      this.settingsOverlay = new SettingsOverlay(this.scene, null);
      this.settingsOverlay.show();
    });

    add('More Info', () => {
      if (this.helpOverlay?.visible) return;
      this._hideConfirm();
      this.helpOverlay = new HelpOverlay(
        this.scene,
        () => {
          this.helpOverlay = null;
        },
        // The route map's pause passes no gameData of its own; its scene has the run's.
        this.gameData ?? this.scene?.gameData,
      );
      this.helpOverlay.show();
    });

    // Compendium (only when gameData available)
    if (this.gameData)
      add('Compendium', () => {
        if (this.compendiumOverlay?.visible) return;
        this._hideConfirm(); // auto-dismiss any active confirm modal
        this.compendiumOverlay = new CompendiumOverlay(this.scene, this.gameData, () => {
          this.compendiumOverlay = null;
        });
        this.compendiumOverlay.show();
      });

    // Campaign Map (only when run data available)
    if (this.campaignMapData)
      add('View Campaign Map', () => {
        if (this.campaignMapOverlay?.visible) return;
        this._hideConfirm();
        this.campaignMapOverlay = new CampaignMapOverlay(this.scene, {
          ...this.campaignMapData,
          onClose: () => {
            this.campaignMapOverlay = null;
          },
        });
        this.campaignMapOverlay.show();
      });

    // Prologue: a clear way out. Standalone: leave for the title (nothing to save).
    // The run: skip the rest of the prologue (the ending, then Home Base).
    if (this.prologue)
      add(this.prologue.onSkipRest ? 'Skip Prologue' : 'Leave Prologue', () =>
        this.requestLeavePrologue(),
      );

    // Back to Map (placement before turn 1)
    if (this.onBackToMap) add('Back to Map', () => this.requestBackToMap());

    if (this.onSaveAndExit)
      add('Save & Return to Title', () => {
        if (this.onSaveAndExitWarning)
          this._showConfirm(
            `Save and return to Title?\n${this.onSaveAndExitWarning}`,
            () => this._leave(this.onSaveAndExit, 'onSaveAndExit'),
            'Save & return',
          );
        else this._leave(this.onSaveAndExit, 'onSaveAndExit');
      });

    if (this.onAbandon)
      add('Abandon Run', () => {
        this._showConfirm(
          this.onAbandonWarning ||
            'Abandon this run?\nRun progress ends. Earned Valor and Supply are kept.',
          () => this._leave(this.onAbandon, 'onAbandon'),
          'Abandon run',
        );
      });

    return actions;
  }

  /** Close without resuming, then run the exit; a rejected exit is logged, never thrown. */
  _leave(exit, name) {
    this.hideForTransition();
    Promise.resolve()
      .then(() => exit())
      .catch((err) => console.error(`[PauseOverlay] ${name} rejected:`, err));
  }

  /** Confirm leaving placement for the route map (Cancel stays the default). */
  requestBackToMap() {
    if (!this.onBackToMap || !this.visible) return false;
    this._showConfirm(
      'Back to the map?\nThe battle has not started. It waits on the map,\nthe same fight; your placement is not kept.',
      () => this._leave(this.onBackToMap, 'onBackToMap'),
      'Back to map',
    );
    return true;
  }

  /**
   * Confirm the prologue exit (Cancel stays the default): leaving a standalone
   * chapter for the title, or skipping the rest of the prologue run.
   */
  requestLeavePrologue() {
    if (!this.prologue || !this.visible) return false;
    const skipRest = Boolean(this.prologue.onSkipRest);
    this._showConfirm(
      skipRest
        ? 'Skip the rest of the prologue?\nThe story moves on to Home Base. What the first\nthread earned is yours to spend there.'
        : 'Leave the prologue?\nNothing from this chapter is kept.\nReplay it any time from the title.',
      () =>
        this._leave(skipRest ? this.prologue.onSkipRest : this.prologue.onLeave, 'prologue exit'),
      skipRest ? 'Skip prologue' : 'Leave prologue',
    );
    return true;
  }

  // Route device-independent input actions while the pause menu owns the stack.
  _onInputAction(action, payload) {
    if (!this.visible) return;
    // Each sub-overlay (Settings / More Info / Compendium / Campaign Map) pushes
    // its own input-focus scope, so while one is open the LIFO bus routes actions to
    // it directly and this handler isn't reached. This block is a defensive fallback
    // (e.g. mid-transition) that confines the pad to backing out of the sub-overlay.
    if (this.hasActiveSubOverlay()) {
      if (action === InputAction.CANCEL || action === InputAction.PAUSE) {
        this.closeActiveSubOverlay();
      }
      return;
    }
    this._mobileMenu?.handleInput(action, payload);
  }

  _showConfirm(message, onConfirm, confirmLabel = 'Confirm') {
    this._hideConfirm();
    this.confirmMessage = message;
    // Cancel is the first action and default focus for every confirmation.
    this.confirmActions = [
      { text: 'Cancel', activate: () => this._hideConfirm() },
      { text: confirmLabel, activate: () => onConfirm() },
    ];
  }

  _hideConfirm() {
    this.confirmActions = [];
    this.confirmMessage = '';
  }

  hide() {
    this.hideForTransition();
    if (this.onResume) this.onResume();
  }

  /** Give the pad back to whatever the menu opened over (idempotent). */
  _releaseInput() {
    popInputScope(this);
    this._hideConfirm();
  }

  /** Like hide(), but skips onResume — used before destructive transitions (Save & Exit, Abandon). */
  hideForTransition() {
    this._mobileMenu?.destroy();
    this._mobileMenu = null;
    if (this.compendiumOverlay?.visible) this.compendiumOverlay.hide();
    if (this.helpOverlay?.visible) this.helpOverlay.hide();
    if (this.settingsOverlay?.visible) this.settingsOverlay.hide();
    if (this.campaignMapOverlay?.visible) this.campaignMapOverlay.hide();
    this._releaseInput();
    this.menuActions = [];
    this.visible = false;
  }
}
