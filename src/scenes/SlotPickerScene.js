import { reconcileSlotAchievements } from '../engine/AchievementFacts.js';
import { applyCompletedTutorialHints } from '../ui/prologueLessons.js';
import {
  getCloudSaveConflict,
  resolveCloudSaveConflict,
  describeSavedRun,
} from '../engine/CloudSaveConflict.js';
import { showSlotRecovery } from '../ui/SlotRecoveryDialog.js';
import { slotMenu, slotDialog } from '../ui/RunFlowMenus.js';
import { NEEDS_NEWER_CLIENT_TEXT } from '../ui/slotCardModel.js';
// SlotPickerScene — Save slot selection screen

import Phaser from 'phaser';
import {
  MAX_SLOTS,
  getSlotSummary,
  deleteSlot,
  isSameSlotSave,
  setActiveSlot,
  getMetaKey,
  getSlotRecoveryOwner,
  getSlotRecoveryOwnerKey,
  getSlotQuarantineKey,
  getSlotPairJournalKey,
} from '../engine/SlotManager.js';
import { MetaProgressionManager } from '../engine/MetaProgressionManager.js';
import { HintManager } from '../engine/HintManager.js';
import { loadRun, saveRun, clearBattleInProgressInSave } from '../engine/RunManager.js';
import { SAVE_SUPERSEDED, noteSlotOpened } from '../engine/RunSaveOwnership.js';
import { savedFallContext } from '../engine/RunRoad.js';
import { isPrologueRun } from '../engine/ScriptedBattle.js';
import { MUSIC } from '../utils/musicConfig.js';
import { pushChosenLocalRun, pushMeta, pushRunSave, deleteSlotCloud } from '../cloud/CloudSync.js';
import { transitionToScene, TRANSITION_REASONS } from '../utils/SceneRouter.js';
import { ensureAudioUnlocked } from '../utils/audioUnlock.js';
import {
  startFirstRunFastPath,
  startPrologueRun,
  skipPrologueToFirstRun,
} from '../utils/firstRunFastPath.js';
import { routeForSlot, PROLOGUE_ROUTES } from '../engine/PrologueRouting.js';
import { PROLOGUE_OFFER } from '../data/prologueContent.js';
import { hasCompletedTutorial } from '../ui/prologueLessons.js';
import { hasMetaProgression } from '../ui/titleMenuModel.js';

export class SlotPickerScene extends Phaser.Scene {
  constructor() {
    super('SlotPicker');
  }

  init(data) {
    this.gameData = data.gameData || data;
    this.isTransitioning = false;
    this._recoveryAttempt = null;
    const slotArg = (value) =>
      Number.isInteger(value) && value >= 1 && value <= MAX_SLOTS ? value : null;
    // Title's Resume: continue this slot's run in progress.
    this.resumeSlot = slotArg(data.resumeSlot);
    // Title's New Game: open this slot (upgrades, no run in progress) as Select does.
    this.openSlot = slotArg(data.openSlot);
  }

  create() {
    if (Number.isInteger(this.resumeSlot) || Number.isInteger(this.openSlot)) {
      const resume = Number.isInteger(this.resumeSlot);
      const slot = resume ? this.resumeSlot : this.openSlot;
      this.resumeSlot = null;
      this.openSlot = null;
      this._resumeTimer = this.time.delayedCall(0, () => {
        this._resumeTimer = null;
        if (this.sys?.isActive?.() === false) return;
        const summary = getSlotSummary(slot);
        // Only a slot still in the state Title offered; otherwise the list stays up.
        const ready = resume
          ? summary?.hasActiveRun && !summary.runCorrupt && !summary.needsNewerClient
          : hasMetaProgression(summary);
        if (ready && !summary?.recoveryRequired) void this.selectSlot(slot, summary);
      });
    }
    // Keep the title theme going — Title releases its music on shutdown,
    // which used to leave this scene silent until HomeBase/NodeMap.
    const audio = this.registry.get('audio');
    if (audio) audio.playMusic(MUSIC.title, this, 300);

    this.events.once('shutdown', () => {
      this._resumeTimer?.remove?.();
      this._resumeTimer = null;
      this.slotMenu?.destroy();
      this.slotMenu = null;
      this.nativeDialog?.destroy();
      this.nativeDialog = null;
    });

    this.slotMenu = slotMenu(this);
  }

  requestCancel({ allowExit = true } = {}) {
    if (this.isTransitioning) return false;
    if (this.nativeDialog) {
      if (this.slotMenu) this.slotMenu.root.inert = false;
      this.nativeDialog.destroy();
      this.nativeDialog = null;
      return true;
    }
    if (allowExit) {
      void this.runTransition(() =>
        transitionToScene(
          this,
          'Title',
          { gameData: this.gameData },
          { reason: TRANSITION_REASONS.BACK },
        ),
      );
      return true;
    }
    return false;
  }

  drawSlots() {
    this.slotMenu?.render();
  }

  _canChooseCloudSave(slot) {
    try {
      const owner = getSlotRecoveryOwner(slot);
      return (
        (owner === null || owner === this.registry.get('cloud')?.userId) &&
        getCloudSaveConflict(slot)?._exportDiscardPending !== true &&
        localStorage.getItem(getSlotQuarantineKey(slot)) === null &&
        localStorage.getItem(getSlotPairJournalKey(slot)) === null
      );
    } catch {
      return false;
    }
  }

  _showCloudChoice(slot, conflict) {
    if (this.nativeDialog) return;
    if (this.slotMenu) this.slotMenu.root.inert = true;
    const expectedConflict = JSON.stringify(conflict);
    let dialog;
    const choose = (version) => {
      if (this.nativeDialog !== dialog) return;
      if (
        !this._canChooseCloudSave(slot) ||
        JSON.stringify(getCloudSaveConflict(slot)) !== expectedConflict
      ) {
        showSlotRecovery(this, slot, 'The save or account changed. Review the current data first.');
        return;
      }
      const result = resolveCloudSaveConflict(slot, version);
      if (!result.ok) {
        this.nativeDialog.body.append(document.createTextNode(result.reason));
        return;
      }
      try {
        localStorage.removeItem(getSlotRecoveryOwnerKey(slot));
        if (localStorage.getItem(getSlotRecoveryOwnerKey(slot)) !== null)
          throw new Error('Could not clear recovery ownership.');
      } catch (err) {
        showSlotRecovery(this, slot, err.message);
        return;
      }
      const cloud = this.registry.get('cloud');
      if (version === 'local' && cloud) {
        // (A prologue run is never pushed: the cloud run it replaces is deleted.)
        if (result.run) pushChosenLocalRun(cloud.userId, slot, result.run, conflict.cloudRun);
        if (result.meta) pushMeta(cloud.userId, slot, result.meta);
      }
      this.requestCancel({ allowExit: false });
      this.slotMenu?.render();
      void this.selectSlot(slot, getSlotSummary(slot));
    };
    dialog = this.nativeDialog = slotDialog(
      this,
      'Choose save version',
      `A newer cloud save differs from this device. Both versions were preserved for this choice.\n\nThis device: ${describeSavedRun(conflict.localRun)}\n\nCloud: ${describeSavedRun(conflict.cloudRun)}\n\nChoosing a version keeps its run, currency and upgrades and discards the other's. Unlocks, records and achievements from both are kept.`,
      [
        ['Decide later', () => this.requestCancel({ allowExit: false }), true],
        ['Use this device save', () => choose('local')],
        ['Use cloud save', () => choose('cloud')],
      ],
    );
  }

  async selectSlot(slot, summary, options = {}) {
    if (this.isTransitioning) return;
    const currentSummary = getSlotSummary(slot);
    const conflict = getCloudSaveConflict(slot);
    if (conflict && this._canChooseCloudSave(slot) && currentSummary?.slotStatus !== 'unreadable') {
      this._showCloudChoice(slot, conflict);
      return;
    }
    // Re-read before constructing default metadata, including stale Title shortcuts.
    if (currentSummary?.recoveryRequired || summary?.recoveryRequired) {
      showSlotRecovery(this, slot);
      return;
    }
    // A run this client cannot load (engine/RunFormat.js): never Continue; a new run here
    // replaces it only once the player agrees.
    const replaceNewerRun = options?.replaceNewerRun === true;
    if (currentSummary?.needsNewerClient && !replaceNewerRun) {
      this._showNeedsNewerClient(slot);
      return;
    }
    // Another tab began a run here since this card was drawn without one.
    if (currentSummary?.hasActiveRun && !summary?.hasActiveRun && !replaceNewerRun) {
      this._showSlotChanged(slot);
      return;
    }
    noteSlotOpened(slot); // a run begun from here may replace only this
    // A fresh slot is offered the prologue (or the skip) before anything is staged or
    // the music stops: dismissing the offer leaves the picker exactly as it was, as
    // Title's New Game offer does. The chosen start stages the slot itself.
    if (
      !summary?.hasActiveRun &&
      routeForSlot(summary, { hasPrologue: this._hasPrologue() }) === PROLOGUE_ROUTES.OFFER
    ) {
      this._showPrologueOffer(slot);
      return;
    }
    this.isTransitioning = true;
    if (this.input) this.input.enabled = false;

    // Stage slot state in registry before transition; persist active slot only on success.
    const rollbackSelectionState = this._stageSlotSelection(slot);

    try {
      await ensureAudioUnlocked(this);
      const audio = this.registry.get('audio');
      if (audio) audio.stopMusic(this, 0);

      let transitioned = false;
      // Every route retries a BLOCKED start: a tap inside the router's post-start
      // cooldown (the picker is barely 350 ms old) was silently dropped otherwise.
      // An empty slot (summary null) begins a new chronicle via the first-run path.
      if (replaceNewerRun) {
        // The newer run stays on disk until a new run here is saved over it.
        transitioned = await transitionToScene(
          this,
          'HomeBase',
          { gameData: this.gameData },
          { reason: TRANSITION_REASONS.CONTINUE, retryBlocked: true },
        );
      } else if (summary?.hasActiveRun) {
        // Resume active run directly
        const rm = loadRun(this.gameData, slot);
        if (rm?.endRunRewards) {
          // A finished run kept because its payout had not reached disk:
          // RunComplete retries the payout, then clears the save.
          transitioned = await transitionToScene(
            this,
            'RunComplete',
            { gameData: this.gameData, runManager: rm, result: rm.endRunRewards.result },
            { reason: TRANSITION_REASONS.CONTINUE, retryBlocked: true },
          );
        } else if (rm && rm.status !== 'defeat' && rm.battleInProgress?.checkpoint) {
          // Suspended mid-battle — let the player choose how to continue
          // before any transition starts.
          this.isTransitioning = false;
          if (this.input) this.input.enabled = true;
          // Staging an old save can credit it (a price that fell): the card behind the
          // question must show that, or its Delete would blame another tab.
          if (!isSameSlotSave(summary, getSlotSummary(slot))) this.drawSlots();
          this._showSuspendedBattleChoice(slot, rm);
          return;
        } else if (rm && rm.status === 'defeat') {
          // An interrupted battle settled into a loss on load (the commander fell with
          // no Vision charge to spend) — show the game-over flow instead of
          // resuming; RunComplete settles rewards and clears the save.
          transitioned = await transitionToScene(
            this,
            'RunComplete',
            { gameData: this.gameData, runManager: rm, result: 'defeat' },
            { reason: TRANSITION_REASONS.CONTINUE, retryBlocked: true },
          );
        } else if (rm) {
          transitioned = await transitionToScene(
            this,
            'NodeMap',
            { gameData: this.gameData, runManager: rm },
            { reason: TRANSITION_REASONS.CONTINUE, retryBlocked: true },
          );
        } else {
          // Run data corrupt - go to HomeBase
          transitioned = await transitionToScene(
            this,
            'HomeBase',
            { gameData: this.gameData, corruptRunDetected: true },
            { reason: TRANSITION_REASONS.CONTINUE, retryBlocked: true },
          );
        }
      } else {
        // No active run (a fresh slot was offered the prologue above): one that skipped it
        // takes the first-run fast path, HomeBase / DifficultySelect / BlessingSelect passed
        // by for the act-1 node map; a slot that played (or started a run) opens Home Base
        // (PrologueRouting.routeForSlot).
        const route = routeForSlot(summary, { hasPrologue: this._hasPrologue() });
        if (route === PROLOGUE_ROUTES.FAST_PATH) {
          transitioned = await startFirstRunFastPath(this, { gameData: this.gameData, slot });
        } else {
          transitioned = await transitionToScene(
            this,
            'HomeBase',
            { gameData: this.gameData, corruptRunDetected: summary?.runCorrupt || false },
            { reason: TRANSITION_REASONS.CONTINUE, retryBlocked: true },
          );
        }
      }
      if (transitioned === false) {
        rollbackSelectionState();
        this.isTransitioning = false;
        if (this.input) this.input.enabled = true;
      }
      if (transitioned) setActiveSlot(slot);
    } catch (err) {
      console.error('[SlotPickerScene] selectSlot transition failed:', err);
      rollbackSelectionState();
      this.isTransitioning = false;
      if (this.input) this.input.enabled = true;
    }
  }

  /** The card (or a dialog opened from it) no longer shows what the slot holds: draw it anew. */
  _showSlotChanged(slot) {
    this.nativeDialog?.destroy();
    this.drawSlots();
    if (this.slotMenu) this.slotMenu.root.inert = true;
    this.nativeDialog = slotDialog(
      this,
      `Slot ${slot} has changed`,
      'This save was changed in another tab. Nothing was deleted or replaced here, and the list now shows the newest version.',
      [['OK', () => this.requestCancel({ allowExit: false }), true]],
    );
  }

  _hasPrologue() {
    return Boolean(this.gameData?.prologue?.route);
  }

  /**
   * Stage a slot's state in the registry (meta, hints, activeSlot) for the start that
   * follows. Returns the rollback that puts back what the registry held before.
   */
  _stageSlotSelection(slot) {
    const prevMeta = this.registry.get('meta');
    const prevHints = this.registry.get('hints');
    const prevActiveSlot = this.registry.get('activeSlot');
    const hadPrevMeta = prevMeta !== undefined;
    const hadPrevHints = prevHints !== undefined;
    const hadPrevActiveSlot = prevActiveSlot !== undefined;
    const rollback = () => {
      if (hadPrevMeta) this.registry.set('meta', prevMeta);
      else if (typeof this.registry.remove === 'function') this.registry.remove('meta');
      else this.registry.set('meta', undefined);

      if (hadPrevHints) this.registry.set('hints', prevHints);
      else if (typeof this.registry.remove === 'function') this.registry.remove('hints');
      else this.registry.set('hints', undefined);

      if (hadPrevActiveSlot) this.registry.set('activeSlot', prevActiveSlot);
      else if (typeof this.registry.remove === 'function') this.registry.remove('activeSlot');
      else this.registry.set('activeSlot', undefined);
    };

    const meta = new MetaProgressionManager(this.gameData.metaUpgrades, getMetaKey(slot));
    const cloud = this.registry.get('cloud');
    if (cloud) {
      meta.onSave = (payload) => pushMeta(cloud.userId, slot, payload);
    }
    this.registry.set('activeSlot', slot);
    this.registry.set('meta', meta);
    this.registry.set(
      'hints',
      new HintManager(slot, () => this.registry.get('settings')?.getHints?.() !== false, meta),
    );
    applyCompletedTutorialHints(this.registry.get('hints'));
    reconcileSlotAchievements(meta, this.gameData); // what older records already earned
    return rollback;
  }

  /**
   * A fresh slot's offer (§4): play the prologue or skip to the first run. Nothing is
   * staged while it is up (Esc leaves the picker as it was, its music playing); the
   * chosen start stages the slot, and a start that fails rolls it back and brings the
   * picker's music back. On a device that has not finished the prologue, playing it
   * is the highlighted default.
   */
  _showPrologueOffer(slot) {
    const start = (begin) => async () => {
      if (this.isTransitioning) return;
      this.isTransitioning = true;
      if (this.input) this.input.enabled = false;
      const rollback = this._stageSlotSelection(slot);
      const audio = this.registry.get('audio');
      const giveBack = () => {
        rollback();
        this.isTransitioning = false;
        if (this.input) this.input.enabled = true;
        if (audio) void audio.playMusic(MUSIC.title, this, 300);
      };
      try {
        await ensureAudioUnlocked(this);
        if (audio) audio.stopMusic(this, 0);
        const transitioned = await begin();
        if (transitioned) setActiveSlot(slot);
        else giveBack();
      } catch (err) {
        console.error('[SlotPickerScene] prologue offer transition failed:', err);
        giveBack();
      }
    };
    const play = start(() => startPrologueRun(this, { gameData: this.gameData, slot }));
    const skip = start(() => skipPrologueToFirstRun(this, { gameData: this.gameData, slot }));
    const playFirst = !hasCompletedTutorial();
    const actions = [
      [`${PROLOGUE_OFFER.play} · ${PROLOGUE_OFFER.playSub}`, play, playFirst],
      [PROLOGUE_OFFER.skip, skip, !playFirst],
    ];
    this.nativeDialog?.destroy();
    if (this.slotMenu) this.slotMenu.root.inert = true;
    this.nativeDialog = slotDialog(
      this,
      PROLOGUE_OFFER.title,
      PROLOGUE_OFFER.body,
      playFirst ? actions : [actions[1], actions[0]],
    );
  }

  /**
   * A slot whose run needs a newer version of the game (SlotManager `needsNewerClient`):
   * it cannot be continued here. Back is the default; Home Base is offered only behind
   * the warning that the next run begun there replaces the saved one.
   */
  _showNeedsNewerClient(slot) {
    const confirmReplace = () => {
      this.nativeDialog?.destroy();
      this.nativeDialog = slotDialog(
        this,
        'Replace this run?',
        `Beginning a new run in Slot ${slot} replaces the saved run for good. Update the game to keep playing it instead.`,
        [
          ['Back', () => this.requestCancel({ allowExit: false }), true],
          [
            'Enter Home Base',
            () => {
              this.nativeDialog?.destroy();
              this.nativeDialog = null;
              if (this.slotMenu) this.slotMenu.root.inert = false;
              void this.selectSlot(slot, getSlotSummary(slot), { replaceNewerRun: true });
            },
          ],
        ],
      );
    };
    this.nativeDialog?.destroy();
    if (this.slotMenu) this.slotMenu.root.inert = true;
    this.nativeDialog = slotDialog(this, 'Update needed', NEEDS_NEWER_CLIENT_TEXT, [
      ['Back', () => this.requestCancel({ allowExit: false }), true],
      ['Start over here', confirmReplace],
    ]);
  }

  /**
   * Which continue paths a suspended battle allows. Resume needs a readable
   * checkpoint; the map revert is refused for a fatal-pending checkpoint (its
   * outcome must be decided); a fatal checkpoint that cannot be read can only
   * be settled as the defeat it records. Every state keeps at least one exit
   * that preserves the slot — deleting the save is never the only way out.
   */
  _suspendedBattleOptions(rm) {
    const fatal = rm.battleInProgress?.checkpoint?.recoveryKind === 'fatal_pending';
    const invalid = rm._battleRecoveryInvalid === true;
    const restoreFailed = rm._battleRecoveryRestoreFailed === true;
    // The prologue never settles a defeat (§8): a fall there restarts the chapter, so
    // even a fatal checkpoint can be taken back to the map, and there is no defeat.
    const prologue = isPrologueRun(rm);
    return {
      fatal,
      invalid,
      restoreFailed,
      prologue,
      legacy: invalid && rm._battleRecoveryLegacy === true,
      canResume: !invalid,
      canRevert: !fatal || prologue,
      canAcceptDefeat: !prologue && fatal && (invalid || restoreFailed),
    };
  }

  _suspendedBattleCopy(options) {
    if (options.prologue && options.fatal)
      return {
        title: 'Battle in progress',
        body: options.invalid
          ? 'A unit fell in this chapter, and its save could not be read. Continue from Map restarts the chapter.'
          : 'A unit fell in this chapter. Resume to decide, or Continue from Map to restart the chapter.',
      };
    if (options.invalid && options.fatal)
      return {
        title: 'Battle save needs recovery',
        body: 'Your commander fell in this battle, but its timeline could not be read safely, so it cannot be reviewed or rewound. Accept defeat to end this run and collect its rewards.',
      };
    if (options.fatal && options.restoreFailed)
      return {
        title: 'Battle save needs recovery',
        body: 'Your commander fell in this battle, and it could not be reopened last time. Resume to try again, or accept defeat to end this run and collect its rewards.',
      };
    if (options.legacy)
      return {
        title: 'Battle saved by an older version',
        body: 'This battle was saved before an update and can no longer be resumed exactly. Continue from Map restarts it from the route map with your pre-battle Vision charges restored. The rest of this slot is unchanged.',
      };
    if (options.invalid)
      return {
        title: 'Battle save needs recovery',
        body: 'This battle checkpoint could not be read safely, so it cannot be resumed. Continue from Map restarts the battle from the route map with your pre-battle Vision charges restored.',
      };
    if (options.fatal)
      return {
        title: 'Battle in progress',
        body: 'A fatal battle outcome awaits your decision. Resume to review the timeline or accept defeat.',
      };
    return {
      title: 'Battle in progress',
      body: 'Resume your saved turn, or return to the map to restart this battle. Returning to the map restores the Vision charges from before battle.',
    };
  }

  /**
   * Continue choice for a save suspended mid-battle: Resume Battle restores
   * the suspend checkpoint exactly; Continue from Map is the sanctioned full
   * revert (classic FE reset) — the battle resets and entry-time Vision/RNG
   * values are refunded. Escape or Back dismisses it to the slot list.
   */
  _showSuspendedBattleChoice(slot, rm) {
    const options = this._suspendedBattleOptions(rm);
    const copy = this._suspendedBattleCopy(options);
    const actions = [
      options.canResume && ['Resume Battle', () => this._continueSuspendedRun(slot, rm, 'battle')],
      options.canRevert && ['Continue from Map', () => this._continueSuspendedRun(slot, rm, 'map')],
      options.canAcceptDefeat && [
        'Accept defeat',
        () => this._continueSuspendedRun(slot, rm, 'defeat'),
      ],
    ].filter(Boolean);
    this.nativeDialog?.destroy();
    if (this.slotMenu) this.slotMenu.root.inert = true;
    this.nativeDialog = slotDialog(
      this,
      copy.title,
      copy.body,
      actions.map(([label, act], index) => [label, act, index === 0]),
    );
  }

  async _continueSuspendedRun(slot, rm, mode) {
    if (this.isTransitioning) return;
    const options = this._suspendedBattleOptions(rm);
    const allowed =
      mode === 'battle'
        ? options.canResume
        : mode === 'map'
          ? options.canRevert
          : mode === 'defeat' && options.canAcceptDefeat;
    if (!allowed) {
      this._showSuspendedBattleChoice(slot, rm);
      return;
    }
    this.isTransitioning = true;
    if (this.input) this.input.enabled = false;
    if (this.slotMenu) this.slotMenu.root.inert = false;
    this.nativeDialog?.destroy();
    this.nativeDialog = null;
    try {
      await ensureAudioUnlocked(this);
      const audio = this.registry.get('audio');
      if (audio) audio.stopMusic(this, 0);
      const cloud = this.registry.get('cloud');
      const bip = rm.battleInProgress;
      let transitioned = false;
      if (mode === 'battle' && bip?.checkpoint) {
        transitioned = await transitionToScene(
          this,
          'Battle',
          {
            gameData: this.gameData,
            runManager: rm,
            battleParams: bip.battleParams || { act: rm.currentAct, objective: 'rout' },
            roster: rm.getRoster(),
            nodeId: bip.nodeId,
            isBoss: bip.isBoss === true,
            isElite: bip.isElite === true,
            resumeCheckpoint: bip.checkpoint,
          },
          { reason: TRANSITION_REASONS.CONTINUE, retryBlocked: true },
        );
      } else if (mode === 'defeat') {
        // The checkpoint recorded the commander's fall but cannot be read to
        // review it: settle the recorded defeat. Persist it first so a reload
        // lands on the same game-over, never back on a free revert.
        rm.failRun(savedFallContext(rm.battleInProgress));
        const saved = saveRun(rm, cloud ? (d) => pushRunSave(cloud.userId, slot, d) : null, slot);
        if (!saved?.ok) {
          this.isTransitioning = false;
          if (this.input) this.input.enabled = true;
          if (saved?.reason === SAVE_SUPERSEDED) return; // the stop screen is up
          this._showSuspendedBattleChoice(slot, loadRun(this.gameData, slot) || rm);
          return;
        }
        transitioned = await transitionToScene(
          this,
          'RunComplete',
          { gameData: this.gameData, runManager: rm, result: 'defeat' },
          { reason: TRANSITION_REASONS.CONTINUE, retryBlocked: true },
        );
      } else if (
        isPrologueRun(rm) &&
        rm.battleInProgress?.checkpoint?.recoveryKind === 'fatal_pending'
      ) {
        // A prologue fall restarts its chapter: the same entry revert, past the fatal
        // checkpoint (RunManager.restartPrologueBattle), saved before the map opens.
        rm.restartPrologueBattle();
        const saved = saveRun(rm, cloud ? (d) => pushRunSave(cloud.userId, slot, d) : null, slot);
        if (!saved?.ok) {
          this.isTransitioning = false;
          if (this.input) this.input.enabled = true;
          if (saved?.reason === SAVE_SUPERSEDED) return; // the stop screen is up
          this._showSuspendedBattleChoice(slot, loadRun(this.gameData, slot) || rm);
          return;
        }
        transitioned = await transitionToScene(
          this,
          'NodeMap',
          { gameData: this.gameData, runManager: rm },
          { reason: TRANSITION_REASONS.CONTINUE, retryBlocked: true },
        );
      } else {
        const reset = clearBattleInProgressInSave(
          cloud ? (d) => pushRunSave(cloud.userId, slot, d) : null,
          slot,
          { runManager: rm },
        );
        if (!reset?.ok) {
          this.isTransitioning = false;
          if (this.input) this.input.enabled = true;
          if (reset?.reason === SAVE_SUPERSEDED) return; // the stop screen is up
          this._showSuspendedBattleChoice(slot, rm);
          return;
        }
        // Full revert: restore the entry-time run state and refund Vision
        // charges and RNG seed in memory, matching the raw save scrubbed above.
        rm.revertBattleInProgressToEntry();
        transitioned = await transitionToScene(
          this,
          'NodeMap',
          { gameData: this.gameData, runManager: rm },
          { reason: TRANSITION_REASONS.CONTINUE, retryBlocked: true },
        );
      }
      if (transitioned === false) {
        this.isTransitioning = false;
        if (this.input) this.input.enabled = true;
      }
      if (transitioned) setActiveSlot(slot);
    } catch (err) {
      console.error('[SlotPickerScene] suspended-run continue failed:', err);
      this.isTransitioning = false;
      if (this.input) this.input.enabled = true;
    }
  }

  async runTransition(action) {
    if (this.isTransitioning) return false;
    this.isTransitioning = true;
    if (this.input) this.input.enabled = false;
    try {
      await ensureAudioUnlocked(this);
      const transitioned = await action();
      if (transitioned === false) {
        this.isTransitioning = false;
        if (this.input) this.input.enabled = true;
      }
      return transitioned;
    } catch (err) {
      console.error('[SlotPickerScene] transition failed:', err);
      this.isTransitioning = false;
      if (this.input) this.input.enabled = true;
      return false;
    }
  }

  /** `seen`: the summary the player's card shows; only that save may be deleted. */
  confirmDelete(slot, seen = getSlotSummary(slot)) {
    if (this.isTransitioning) return;
    if (getSlotSummary(slot)?.recoveryRequired) {
      showSlotRecovery(this, slot);
      return;
    }
    if (!isSameSlotSave(seen, getSlotSummary(slot))) {
      this._showSlotChanged(slot);
      return;
    }
    this.nativeDialog?.destroy();
    if (this.slotMenu) this.slotMenu.root.inert = true;
    let dialog;
    dialog = this.nativeDialog = slotDialog(
      this,
      `Delete Slot ${slot}?`,
      'This deletes the run and all progress in this slot. This cannot be undone.',
      [
        ['Cancel', () => this.requestCancel({ allowExit: false }), true],
        [
          'Delete save',
          () => {
            if (this.nativeDialog !== dialog || dialog.destroyed) return;
            if (getSlotSummary(slot)?.recoveryRequired) {
              showSlotRecovery(this, slot);
              return;
            }
            if (!isSameSlotSave(seen, getSlotSummary(slot))) {
              this._showSlotChanged(slot);
              return;
            }
            deleteSlot(slot);
            const cloud = this.registry.get('cloud');
            if (cloud) deleteSlotCloud(cloud.userId, slot);
            this.requestCancel({ allowExit: false });
            this.drawSlots();
          },
        ],
      ],
    );
  }
}
