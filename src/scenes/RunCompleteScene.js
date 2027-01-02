import { specialCharacterEntries } from '../engine/SpecialCharacterDialogue.js';
import { hasDOMHost } from '../utils/domUI.js';
import { runResultMenu } from '../ui/RunFlowMenus.js';
import { UI_PALETTE } from '../utils/uiStyles.js';
// RunCompleteScene — End-of-run screen (victory or defeat)

import Phaser from 'phaser';
import { clearSavedRun, endRunPayoutPending, saveRun } from '../engine/RunManager.js';
import { MUSIC } from '../utils/musicConfig.js';
import { deleteRunSave, pushRunSave } from '../cloud/CloudSync.js';
import { recordBlessingRunOutcome } from '../utils/blessingAnalytics.js';
import { transitionToScene, TRANSITION_REASONS } from '../utils/SceneRouter.js';
import { DialogueOverlay } from '../ui/DialogueOverlay.js';
import { adaptDialogueEntries } from '../engine/DialogueCast.js';
import { wonWhole } from '../engine/LastThread.js';
import {
  buildNarrativeContext,
  selectDialogueEntries,
  victoryEndingKey,
} from '../engine/NarrativeDirector.js';
import { CeremonyController } from '../ui/CeremonyController.js';
import { runEndContextOf } from '../ui/runSummaryModel.js';

export class RunCompleteScene extends Phaser.Scene {
  constructor() {
    super('RunComplete');
  }

  init(data) {
    this.gameData = data.gameData;
    this.runManager = data.runManager;
    this.result = data.result || 'defeat';
  }

  async create() {
    this.cameras.main.setBackgroundColor(UI_PALETTE.bg);
    this.isTransitioning = false;
    const lifetime = {};
    this._runResultLifetime = lifetime;
    this._resultMusicKey = this.result === 'victory' ? MUSIC.runWin : MUSIC.defeat;

    // Settle rewards BEFORE deleting the run save: once the save is cleared
    // there is nothing left to recover from, so valor/supply/milestones must
    // already be committed to meta (settleEndRunRewards is idempotent — the
    // victory path pre-settles in PostCombatController).
    const rm = this.runManager;
    recordBlessingRunOutcome({
      activeBlessings: rm.getActiveBlessingIds
        ? rm.getActiveBlessingIds()
        : rm.activeBlessings || [],
      result: this.result,
      actIndex: rm.actIndex,
      completedBattles: rm.completedBattles,
      // A start gift is credited as a gift, its card (if any) apart from the picks.
      startGift: rm.startGift || null,
    });
    const meta = this.registry.get('meta');
    const rewards = rm.settleEndRunRewards(meta, this.result);

    const cloud = this.registry.get('cloud');
    const slot = this.registry.get('activeSlot');
    if (endRunPayoutPending(rm, meta)) {
      // The payout did not reach disk: keep the settled run so the next
      // Continue from this slot comes back here and retries it.
      saveRun(rm, cloud ? (d) => pushRunSave(cloud.userId, slot, d) : null, slot);
    } else {
      clearSavedRun(
        cloud
          ? (resolvedSlot, abandonedRun) => deleteRunSave(cloud.userId, resolvedSlot, abandonedRun)
          : null,
        slot,
        { runManager: rm },
      );
    }

    const audio = this.registry.get('audio');
    if (audio) {
      audio.playMusic(this._resultMusicKey, this, 500);
    }

    this.events.once('shutdown', () => {
      this._runResultLifetime = null;
      this.runResultMenu?.destroy();
      this.runResultMenu = null;
      this._ceremonies?.destroy();
      this._ceremonies = null;
      const audio = this.registry.get('audio');
      if (audio) audio.releaseMusic(this, 0);
    });

    let overlay;
    let card = null;
    try {
      const dialogueEntries = this._getRunCompleteDialogue();
      // THE THREAD IS CUT (or its gold counterpart) frames the farewell lines.
      card = hasDOMHost()
        ? (this._ceremonies = new CeremonyController(this)).showRunEnd(this._runEndContext(), {
            withLines: Boolean(dialogueEntries),
          })
        : null;
      if (dialogueEntries) {
        overlay = new DialogueOverlay(this);
        await overlay.showSequence(dialogueEntries);
      }
    } catch (err) {
      console.warn('[RunCompleteScene] Dialogue failed, continuing:', err);
    } finally {
      if (overlay) overlay.destroy();
    }
    if (card && this._runResultLifetime === lifetime) {
      try {
        if (overlay) void card.close();
        else await card.finish();
      } catch (err) {
        console.warn('[RunCompleteScene] Result card failed, continuing:', err);
      }
    }

    if (this._runResultLifetime !== lifetime) return;
    this.runResultMenu = runResultMenu(this, rewards, meta);
  }

  async _attemptSceneTransition(targetScene, reason) {
    if (this.isTransitioning) return false;
    this.isTransitioning = true;
    const audio = this.registry.get('audio');
    if (audio) audio.stopMusic(this, 0);

    try {
      const transitioned =
        reason === TRANSITION_REASONS.RETURN_HOME
          ? await transitionToScene(
              this,
              targetScene,
              { gameData: this.gameData },
              { reason: TRANSITION_REASONS.RETURN_HOME },
            )
          : await transitionToScene(
              this,
              targetScene,
              { gameData: this.gameData },
              { reason: TRANSITION_REASONS.RETURN_TITLE },
            );
      if (transitioned === true) return true;
      this.isTransitioning = false;
      if (audio && this._resultMusicKey) audio.playMusic(this._resultMusicKey, this, 0);
      if (import.meta?.env?.DEV) {
        console.debug(
          '[RunCompleteScene] Transition blocked, ready for retry:',
          targetScene,
          reason,
        );
      }
      return false;
    } catch (err) {
      this.isTransitioning = false;
      if (audio && this._resultMusicKey) audio.playMusic(this._resultMusicKey, this, 0);
      if (import.meta?.env?.DEV) {
        console.debug(
          '[RunCompleteScene] Transition failed, ready for retry:',
          targetScene,
          reason,
          err,
        );
      }
      return false;
    }
  }

  /** Where and when the run ended, for the result card (presentation only). */
  _runEndContext() {
    return runEndContextOf(this.runManager, this.result);
  }

  _getRunCompleteDialogue() {
    const dialogue = this.gameData?.dialogue?.runComplete;
    if (!dialogue || (this.result === 'victory' && wonWhole(this.runManager))) return null;
    const key =
      this.result === 'victory' ? victoryEndingKey(this.runManager, this.gameData) : 'defeat';
    // Settle has already run on both paths, so ctx.lastRunResult refers to
    // THIS run — runComplete variants should gate on firstClear / commander /
    // minRunsCompleted, never lastRunResult.
    const entries = selectDialogueEntries(
      dialogue[key],
      buildNarrativeContext({
        meta: this.registry.get('meta'),
        runManager: this.runManager,
      }),
    );
    const veteran = this.runManager?.roster?.find(
      (unit) => unit.specialCharId && unit.currentHP > 0,
    );
    if (this.result === 'victory' && Array.isArray(entries))
      entries.push(...specialCharacterEntries(this.gameData, veteran, 'victory'));
    if (!Array.isArray(entries) || entries.length <= 0) return null;
    return adaptDialogueEntries(entries, this.runManager?.getStartingLordNames?.());
  }
}
