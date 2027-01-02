import { MobileRewards } from './MobileRewards.js';
import {
  finishRewardClaim,
  rerollBattleReward,
  rewardRerollStatus,
} from '../engine/PendingBattleRewards.js';
import { awardTeamXp, teamXpGains } from '../engine/TeamXp.js';
import {
  clearLevelUpNotice,
  oweLevelUpNotice,
  owedLevelUpNotice,
} from '../engine/LevelUpNotice.js';
import { applyRewardFor } from '../engine/LootRewardCommands.js';
import { runLevelUpReroll } from './LevelUpRerollController.js';
import { saveServiceRun } from './serviceSave.js';

// One native reward flow shared by battle completion and campaign re-entry. Two things can be
// owed here, together or alone: a battle's choices (`pendingBattleReward`) and levels whose
// notice is unread (`levelUpNotice`, engine/LevelUpNotice.js), which comes first. The classes
// mastered in the battle (`run.classesMastered`: `{ name, className, perk }` each, not saved) are
// told on the same page, or on one of their own once a reward is taken.
export class PendingRewardController {
  constructor(scene, { onLeave, onComplete }) {
    this.host = scene;
    this.record = scene.runManager.pendingBattleReward; // null: only levels are unread
    this.choices = this.record?.choices || [];
    this.claimed = new Set(this.record?.claimed);
    this.lootGroup = [];
    this.onLeave = onLeave;
    this.onComplete = onComplete;
    const view = Object.create(scene);
    Object.assign(view, {
      _elitePicksRemaining: this.record?.picksRemaining,
      finalizeLootPick: () => this.finish(),
      showPauseMenu: (options) => scene.showPauseMenu(options),
    });
    Object.defineProperty(view, 'pauseOverlay', { get: () => scene.pauseOverlay });
    this.scene = view;
    // The completion checkpoint may have failed; do not expose exit/navigation
    // until this reward record is durable. Retry writes the same rolled choices.
    this.persist();
    this.mobileRewards = new MobileRewards(
      view,
      this,
      this.choices,
      this.record?.summary,
      this.record?.skipGold,
      owedLevelUpNotice(scene.runManager) ? this.levelUpNotice() : null,
    );
  }
  isRewardAvailable(index) {
    return (
      !this.saveError &&
      Boolean(this.record) &&
      this.host.runManager.pendingBattleReward === this.record &&
      Number.isInteger(index) &&
      index >= 0 &&
      index <= this.choices.length &&
      !this.claimed.has(index)
    );
  }
  persist() {
    this.saveError = saveServiceRun(this.host);
    return !this.saveError;
  }
  applyNativeReward(index, command) {
    if (!this.isRewardAvailable(index)) return { ok: false, reason: 'Reward unavailable.' };
    const result = command();
    if (!result.ok) return result;
    finishRewardClaim(this.host.runManager, index);
    this.needsFinish = true;
    this.claimed.add(index);
    this.scene._elitePicksRemaining = this.record.picksRemaining;
    if (!this.persist()) return { ok: false, reason: this.saveError };
    return result;
  }
  /** Branching Threads: what the Reroll button shows (engine/PendingBattleRewards.js). */
  rerollStatus() {
    return rewardRerollStatus(this.host.runManager, this.record);
  }
  /**
   * Draw the whole set of choices again and spend a charge, saved in one write. A failed
   * save puts both back (the engine's rollback) and blocks the screen behind Retry save,
   * which writes the unchanged reward: a reload never gains or loses a reroll.
   */
  rerollRewards() {
    if (this.saveError || this.host.runManager.pendingBattleReward !== this.record)
      return { ok: false, reason: 'Reward unavailable.' };
    const result = rerollBattleReward(this.host.runManager, this.host.gameData, {
      persist: () => this.persist(),
    });
    if (result.ok) this.choices = this.record.choices;
    return result;
  }
  /**
   * Branching Threads on a Team XP line: reroll that unit's level (the last, should one gain
   * have given two), saved with the reward screen's own run save. A failed save rolls the
   * unit and the count back (engine/LevelUpReroll.js), so memory is again the last save:
   * the screen stays open and says nothing changed.
   */
  teamXpReroll(entry) {
    const record = entry?.levelUps?.at(-1);
    if (!record) return null;
    const handle = runLevelUpReroll({
      run: this.host.runManager,
      unit: entry.unit,
      record,
      persist: () => {
        const prior = this.saveError;
        if (this.persist()) return true;
        this.saveError = prior;
        return false;
      },
    });
    if (!handle) return null;
    return {
      state: handle.state,
      run: () => {
        const out = handle.run();
        if (!out.ok) return out;
        entry.gains = teamXpGains(entry.levelUps);
        return out;
      },
    };
  }
  /**
   * The unread news as the screen's notice, a row a unit: who levelled and which class skill
   * came (or found no free slot), with its reroll, and who mastered a class. null when all is
   * read.
   */
  levelUpNotice() {
    const run = this.host.runManager;
    const owed = owedLevelUpNotice(run);
    const rows = (owed?.report || []).map((entry) => ({
      unit: entry.unit,
      entry,
      reroll: this.teamXpReroll(entry),
    }));
    for (const mastery of run.classesMastered || []) {
      const unit = run.roster.find((u) => u.name === mastery.name);
      if (!unit) continue;
      const row = rows.find((r) => r.unit === unit);
      if (row) row.mastery = mastery;
      else rows.push({ unit, mastery });
    }
    if (!rows.length) return null;
    return {
      title: !owed ? 'Class mastered' : owed.kind === 'team' ? 'Team XP' : 'Level up',
      rows,
      onContinue: () => this.readNotice(),
    };
  }
  /** Continue on the notice: it is read, for good once that is saved. */
  readNotice() {
    clearLevelUpNotice(this.host.runManager);
    this.host.runManager.classesMastered = [];
    this.goOn = true;
    if (this.persist()) return this.finish();
    this.mobileRewards.open(); // the save failure
  }
  activateReward(index) {
    const result = this.applyNativeReward(index, () => {
      const run = this.host.runManager,
        choice = this.choices[index];
      if (!choice) run.awardGold(this.record.skipGold);
      else if (choice.for) return applyRewardFor(run, choice);
      else if (choice.type === 'gold') {
        run.awardGold(choice.goldAmount || 0);
        const extendedLevelingEnabled = run.getDifficultyModifier('extendedLevelingEnabled', false);
        const report = awardTeamXp(run.roster, choice.xpAmount, this.host.gameData.classes, {
          extendedLevelingEnabled,
        });
        // Saved with the levels, so a failed save or a reload still shows them.
        oweLevelUpNotice(run, 'team', report);
      } else if (choice.type === 'accessory')
        (run.accessories ||= []).push(structuredClone(choice.item));
      else if (choice.item?.type === 'Scroll')
        (run.scrolls ||= []).push(structuredClone(choice.item));
      else return { ok: false, reason: 'Choose a recipient first.' };
      return { ok: true };
    });
    if (!result.ok) {
      this.mobileRewards.open();
      if (this.saveError) this.mobileRewards.renderSaveFailure();
      return;
    }
    this.finish();
  }
  /** What comes next: the notice of levels just given, the choices still open, or the way on. */
  finish() {
    if (this.saveError) return;
    this.needsFinish = false;
    this.goOn = false;
    this.mobileRewards.steps = [];
    const notice = this.levelUpNotice();
    if (notice) {
      this.mobileRewards.showNotice(notice);
      return;
    }
    if (!this.host.runManager.pendingBattleReward) {
      this.destroy();
      this.onComplete();
    } else {
      this.mobileRewards.open();
      this.mobileRewards.render();
    }
  }
  leave() {
    if (!this.persist()) {
      this.mobileRewards.renderSaveFailure();
      return;
    }
    this.destroy();
    this.onLeave();
  }
  retrySave() {
    if (!this.persist()) {
      this.mobileRewards.renderSaveFailure();
      return;
    }
    if (this.needsFinish || this.goOn) this.finish();
    else this.mobileRewards.render();
  }
  destroy() {
    this.mobileRewards?.destroy();
    // The scene's lootGroup marks a reward screen as open (SceneGuard).
    if (this.host.lootGroup === this.lootGroup) this.host.lootGroup = null;
  }
}
