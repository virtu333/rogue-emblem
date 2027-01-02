import { RunSetupMenu } from '../ui/RunSetupMenu.js';
import { UI_PALETTE } from '../utils/uiStyles.js';
// DifficultySelectScene — Choose difficulty before starting a run

import Phaser from 'phaser';
import { homeBaseMusic } from '../utils/musicConfig.js';
import { DIFFICULTY_IDS, difficultyLockReason } from '../engine/DifficultyEngine.js';
import { rungModifierRules } from '../engine/RevivalStoneRoad.js';
import { transitionToScene, TRANSITION_REASONS } from '../utils/SceneRouter.js';
import { hasAnySlotMilestone } from '../engine/SlotManager.js';
import { isNgPlusRung } from '../engine/NgPlusState.js';
import {
  OMENS_UNLOCK_MILESTONE,
  bestHeatOn,
  heatOf,
  omensAllowedOn,
  payableOmenRanks,
} from '../engine/Omens.js';
import { baseVisionChargesFor } from '../engine/RunManager.js';
import { readOmenChoice, writeOmenChoice } from '../utils/omenChoice.js';

export class DifficultySelectScene extends Phaser.Scene {
  constructor() {
    super('DifficultySelect');
  }

  init(data) {
    this.gameData = data.gameData;
    this.isTransitioning = false;
    this._noMetaUpgrades = data.noMetaUpgrades === true;
    // NG+ (docs/specs/ng-plus.md): on by default where it can be played.
    this._ngPlus = data.ngPlusRun !== false;
    // Omens (engine/Omens.js): the choice coming back from the shrine, else the slot's last.
    this._omens =
      data.omensChoice && typeof data.omensChoice === 'object'
        ? data.omensChoice
        : readOmenChoice(this.registry);
  }

  create() {
    const audio = this.registry.get('audio');
    if (audio) audio.playMusic(homeBaseMusic(this.registry.get('meta')), this);

    // The menu takes the keys while it holds the focus; these answer once the focus is off it.
    this._onKeyLeft = () => this._navigate(-1);
    this._onKeyRight = () => this._navigate(1);
    this._onKeyEnter = () => this._confirm();
    this._onKeyEsc = () => this._back();
    this._onKeyM = () => this._toggleMetaMode();

    this.events.once('shutdown', () => {
      const keyboard = this.input?.keyboard;
      if (keyboard?.off) {
        keyboard.off('keydown-LEFT', this._onKeyLeft);
        keyboard.off('keydown-RIGHT', this._onKeyRight);
        keyboard.off('keydown-ENTER', this._onKeyEnter);
        keyboard.off('keydown-ESC', this._onKeyEsc);
        keyboard.off('keydown-M', this._onKeyM);
      }
      this._onKeyLeft = null;
      this._onKeyRight = null;
      this._onKeyEnter = null;
      this._onKeyEsc = null;
      this._onKeyM = null;
      const audio = this.registry.get('audio');
      if (audio) audio.releaseMusic(this, 0);
    });

    this.meta = this.registry.get('meta');
    this.selectedIndex = 0;
    this.modes = this._buildModes();
    const remembered = this.modes.findIndex(
      (mode) => mode.id === this.meta?.lastDifficulty && !mode.locked,
    );
    if (remembered >= 0) this.selectedIndex = remembered;

    this.input.keyboard.on('keydown-LEFT', this._onKeyLeft);
    this.input.keyboard.on('keydown-RIGHT', this._onKeyRight);
    this.input.keyboard.on('keydown-ENTER', this._onKeyEnter);
    this.input.keyboard.on('keydown-ESC', this._onKeyEsc);
    this.input.keyboard.on('keydown-M', this._onKeyM);

    this._draw();
  }

  _buildModes() {
    const config = this.gameData?.difficulty?.modes || {};
    const has = {
      slot: (m) => Boolean(this.meta?.hasMilestone?.(m)),
      anySlot: (m) => hasAnySlotMilestone(m),
    };
    return DIFFICULTY_IDS.map((id) => {
      const mode = config[id] || {};
      const label = mode.label || id.charAt(0).toUpperCase() + id.slice(1);
      const color = mode.color || UI_PALETTE.muted;
      const rules = rungModifierRules(this.gameData, id);
      const lockReason = difficultyLockReason(id, has);
      const locked = Boolean(lockReason);
      const { actsIncluded: acts, roadEnd } = mode;
      return { id, label, color, acts, roadEnd, rules, locked, lockReason };
    });
  }

  _navigate(dir) {
    const next = this.selectedIndex + dir;
    if (next < 0 || next >= this.modes.length) return;
    this.selectedIndex = next;
    const audio = this.registry.get('audio');
    if (audio) audio.playSFX('sfx_cursor');
    this._draw();
  }

  _toggleMetaMode() {
    this._noMetaUpgrades = !this._noMetaUpgrades;
    const audio = this.registry.get('audio');
    if (audio) audio.playSFX('sfx_cursor');
    this._draw();
  }

  /** True when the chosen rung can be played as an NG+ run (bought, Black Sun, army upgrades on). */
  _ngPlusAvailable() {
    const mode = this.modes?.[this.selectedIndex];
    return Boolean(
      mode &&
      !mode.locked &&
      !this._noMetaUpgrades &&
      isNgPlusRung(mode.id) &&
      this.meta?.isNgPlusUnlocked?.(),
    );
  }

  _toggleNgPlus() {
    if (!this._ngPlusAvailable()) return;
    this._ngPlus = !this._ngPlus;
    this.registry.get('audio')?.playSFX('sfx_cursor');
    this._draw();
  }

  /** True when the chosen rung allows Omens and this save has opened them. */
  _omensAvailable() {
    const mode = this.modes?.[this.selectedIndex];
    return Boolean(
      mode &&
      !mode.locked &&
      omensAllowedOn(this.gameData, mode.id) &&
      this.meta?.hasMilestone?.(OMENS_UNLOCK_MILESTONE),
    );
  }

  /**
   * The chosen Omens, cleaned against the data (works whether or not they apply here), each at
   * the rank the run's opening Vision can pay (Omens.payableOmenRanks): the run counts no more.
   */
  _omenRanks() {
    return payableOmenRanks(this._omens, this.gameData, this._startVision());
  }

  /** The Vision charges a run started here opens with (army upgrades on or off). */
  _startVision() {
    if (this._noMetaUpgrades || !this.meta?.getActiveEffects) return baseVisionChargesFor(0);
    return baseVisionChargesFor(this.meta.getActiveEffects().visionChargesBonus);
  }

  _omensHeat() {
    return heatOf(this._omenRanks(), this.gameData);
  }

  _omensBest() {
    return bestHeatOn(this.meta?.getMilestones?.(), this.modes?.[this.selectedIndex]?.id);
  }

  _setOmens(ranks) {
    this._omens = payableOmenRanks(ranks, this.gameData, this._startVision());
    writeOmenChoice(this.registry, this._omens);
  }

  _confirm() {
    const mode = this.modes[this.selectedIndex];
    if (!mode || mode.locked) {
      const audio = this.registry.get('audio');
      if (audio) audio.playSFX('sfx_cancel');
      return;
    }
    if (this.isTransitioning) return;
    this.isTransitioning = true;
    const audio = this.registry.get('audio');
    if (audio) audio.playSFX('sfx_confirm');
    const omens = this._omensAvailable() ? this._omenRanks() : {};
    transitionToScene(
      this,
      'BlessingSelect',
      {
        gameData: this.gameData,
        difficultyId: mode.id,
        noMetaUpgrades: this._noMetaUpgrades || false,
        ngPlusRun: this._ngPlusAvailable() && this._ngPlus,
        ngPlusPreference: this._ngPlus,
        omens: Object.keys(omens).length ? omens : null,
        omensChoice: this._omenRanks(),
      },
      { reason: TRANSITION_REASONS.BEGIN_RUN, retryBlocked: true },
    ).then((ok) => {
      if (!ok) this.isTransitioning = false;
      else this.meta?.rememberDifficulty?.(mode.id);
    });
  }

  _back() {
    if (this.isTransitioning) return;
    this.isTransitioning = true;
    const audio = this.registry.get('audio');
    if (audio) audio.playSFX('sfx_cancel');
    transitionToScene(
      this,
      'HomeBase',
      { gameData: this.gameData },
      { reason: TRANSITION_REASONS.BACK, retryBlocked: true },
    ).then((ok) => {
      if (!ok) this.isTransitioning = false;
    });
  }

  _draw() {
    if (!this.domSetup || this.domSetup.surface.destroyed)
      this.domSetup = new RunSetupMenu(this, 'difficulty');
    this.domSetup.render();
  }
}
