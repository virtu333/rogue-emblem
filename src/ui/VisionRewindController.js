import { safeBattlePresentation } from './safeBattlePresentation.js';
import { battleSession } from './BattleSession.js';
import {
  lastThreadRules,
  payForRewind,
  rewindPayerName,
  undoneDeaths,
} from '../engine/LastThread.js';
import { trueNameOf } from '../engine/TakenNames.js';
import { visionLabel } from './visionLabel.js';
import { BattleHistorySession } from './BattleHistorySession.js';
import { observeHistoryAction, resetHistoryRecording } from './BattleHistoryRecorder.js';
import { fingerprintChanges, rewindFingerprint } from './BattleTimelineRecorder.js';
import { validateBattleState } from '../engine/BattleStateSnapshot.js';
import { applyGridFogState, gridFogState } from './fogState.js';
import { isSleeping } from '../engine/StatusConditionSystem.js';
import { persistFatalDecision } from './BattleFatalDecision.js';
import { BattleTimelineView } from './BattleTimelineView.js';
import { VisionRewindPicker } from './VisionRewindPicker.js';
import {
  branchBattleTimeline,
  canRewindToEntry,
  getEntryState,
  hydrateBattleTimeline,
} from '../engine/BattleTimeline.js';
import { listRewindDestinations, rewindGranularityForRun } from '../engine/RewindDestinations.js';
import { historyFrameAt, validHistoryFrame } from '../engine/BattleHistoryPresentation.js';
import { captureHistoryFrame } from './BattleHistoryRecorder.js';
import { classifyBattleBoundary } from './BattleCheckpointAdapter.js';
import { presentationText } from '../utils/presentationText.js';
import { captureBattleState } from './BattleCheckpointAdapter.js';
import { prepareBattleRewind, persistBattleRewind } from '../engine/BattleRewindTransaction.js';
import { rerollsSpent as rewardRerollsSpent } from '../engine/RerollPool.js';
import { hasDOMHost } from '../utils/domUI.js';
import { MenuSurface, element, button } from './MenuSurface.js';
import { stageFateDecision } from './FateDecisionStage.js';
// VisionRewindController — extracted from BattleScene (Chunk 4)
// Manages vision rewind snapshots, dialog UI, charge tracking, and HUD display.
// State properties (visionSnapshot, pendingVisionSnapshot, visionDialog, visionBaseSeed,
// visionHudText) remain on BattleScene; controller accesses via this.scene.*.

import { relinkWeapon } from '../engine/RelinkWeapon.js';
import { captureBattleWorldState, restoreBattleWorldState } from '../engine/BattleSnapshotState.js';
import { serializeBattleUnit, restoreEquippedReference } from '../engine/BattleUnitState.js';
import {
  resetBattleIdentities,
  registerBattleEntity,
  BATTLE_UNIT_GROUPS,
} from '../engine/BattleEntityIdentity.js';
import { getRating } from '../engine/TurnBonusCalculator.js';
import { unitEpithet } from '../engine/DeedTitles.js';
import { UI_PALETTE, UI_HEX } from '../utils/uiStyles.js';
import { playCue } from './ceremonyMusic.js';
import { restUnitAppearance } from './UnitRestAppearance.js';
import { drawArrivalGraphic, guardUndrawnUnits } from './arrivalGraphic.js';

/**
 * FNV-1a hash — deterministic seed derivation for rewind RNG re-seeding.
 * Exported for direct unit testing.
 */
export function hashRewindSeed(seed, rewindCount) {
  const input = `${seed >>> 0}:${Math.max(0, rewindCount | 0)}`;
  let h = 2166136261 >>> 0;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export class VisionRewindController {
  constructor(scene, runManager) {
    this.scene = scene;
    this.runManager = runManager;
  }

  /**
   * Where Vision charges live. Runs charge the RunManager; standalone battles
   * (a prologue chapter replayed from the title) get a scene-scoped store so charges
   * can be granted and spent without a run. It starts at 0; P3's `grantVision` beat
   * deposits its one charge there (PrologueController.grantVision, same store).
   */
  _chargeHost() {
    if (this.runManager) return this.runManager;
    return (this.scene._standaloneVisionState ||= { visionChargesRemaining: 0, visionCount: 0 });
  }

  // ── Initialization ──────────────────────────────────────────

  initialize() {
    this._historySession?.destroy({ resume: false });
    this._historySession = null;
    this._historyReturnState = null;
    this._historySelection = null;
    if (this.runManager) {
      const baseSeed = Number.isFinite(this.runManager.rngSeed)
        ? this.runManager.rngSeed >>> 0
        : this.scene.deriveBattleSeed() >>> 0;
      this.runManager.rngSeed = baseSeed;
      this.scene.visionBaseSeed = baseSeed;
      if (!Number.isFinite(this.runManager.visionChargesRemaining)) {
        const getBaseVisionCharges = this.runManager.getBaseVisionCharges;
        this.runManager.visionChargesRemaining =
          typeof getBaseVisionCharges === 'function'
            ? getBaseVisionCharges.call(this.runManager)
            : 1;
      }
      if (!Number.isFinite(this.runManager.visionCount)) this.runManager.visionCount = 0;
    } else {
      this.scene.visionBaseSeed = this.scene.deriveBattleSeed() >>> 0;
    }
  }

  // ── Charge query ────────────────────────────────────────────

  getChargesRemaining() {
    return Math.max(0, Math.trunc(this._chargeHost().visionChargesRemaining || 0));
  }

  // ── Snapshot capture / commit ───────────────────────────────

  captureSnapshot() {
    const scene = this.scene;
    if (scene._battleRewindPolicy === 'fixed-v1')
      scene._battleDecisionRngState = scene._battleRng?.getState?.() || null;
    const stripVisuals = (unit) => {
      const data = serializeBattleUnit(unit);
      // Legacy Vision anchors are turn starts, not action continuations.
      data.hasActed = false;
      data.hasMoved = false;
      return data;
    };
    const fog = scene.grid?.fogEnabled ? gridFogState(scene.grid) : null;
    const snapshot =
      scene._battleRewindPolicy === 'fixed-v1'
        ? captureBattleState(scene, { rngSeed: this.runManager?.rngSeed ?? scene.visionBaseSeed })
        : {
            ...captureBattleState(scene, {
              rngSeed: this.runManager?.rngSeed ?? scene.visionBaseSeed,
            }),
            runBattleState: this.runManager
              ? structuredClone({
                  convoy: this.runManager.convoy || { weapons: [], consumables: [] },
                  accessories: this.runManager.accessories || [],
                  scrolls: this.runManager.scrolls || [],
                  gold: this.runManager.gold || 0,
                  rewardRerollsSpent: rewardRerollsSpent(this.runManager),
                })
              : null,
            nextEntityId: scene._nextBattleEntityId || 1,
            ...captureBattleWorldState(scene),
            playerUnits: scene.playerUnits.map(stripVisuals),
            enemyUnits: scene.enemyUnits.map(stripVisuals),
            npcUnits: scene.npcUnits.map(stripVisuals),
            escapedUnits: (scene.escapedUnits || []).map(stripVisuals),
            goldEarned: scene.goldEarned || 0,
            turnNumber: scene.turnManager?.turnNumber || 1,
            phase: scene.turnManager?.currentPhase || 'player',
            turnPar: scene.turnPar,
            objectiveText: scene.objectiveText?.text || '',
            antiTurtleState: structuredClone(scene.antiTurtleState || {}),
            rngSeed: Number.isFinite(this.runManager?.rngSeed)
              ? this.runManager.rngSeed >>> 0
              : scene.visionBaseSeed >>> 0,
            fog,
            ballistas: scene.ballistas?.map((b) => ({ ...b })) || [],
            zombieTombstones: structuredClone(scene._zombieTombstones || []),
            // Micro-objective lifecycle state: a rewind spanning a village visit or
            // raze must revert the village (and its reward item) together with the
            // gold — see VillageController.restoreFromVisionSnapshot.
            villageState: scene._villageState ? structuredClone(scene._villageState) : null,
            caravanExited: scene._caravanExited === true,
          };
    if (!scene.visionSnapshot) {
      scene.visionSnapshot = snapshot;
      scene.pendingVisionSnapshot = null;
    } else {
      scene.pendingVisionSnapshot = snapshot;
    }
  }

  _activatePendingSnapshot() {
    if (!this.scene.pendingVisionSnapshot) return;
    this.scene.visionSnapshot = this.scene.pendingVisionSnapshot;
    this.scene.pendingVisionSnapshot = null;
  }

  commitSnapshotIfPending() {
    if (this.scene.turnManager?.currentPhase !== 'player') return false;
    if (!this.scene.pendingVisionSnapshot) return false;
    this._activatePendingSnapshot();
    return true;
  }

  // ── Snapshot apply (rewind) ─────────────────────────────────

  _applySnapshot({ committed = false } = {}) {
    const scene = this.scene;
    if (!scene.visionSnapshot) return false;
    // Presentation in flight (a strike, embers, a dissolve) belongs to the timeline
    // being discarded: settle every unit home and drop it before rebuilding.
    scene._combatFx?.reset?.();
    resetBattleIdentities(
      scene,
      scene.visionSnapshot.nextEntityId,
      BATTLE_UNIT_GROUPS.flatMap((key) => scene.visionSnapshot[key] || scene[key] || []),
    );
    for (const unit of scene.nonDeployedUnits || []) registerBattleEntity(scene, unit);
    const restoreUnits = (targetArr, sourceUnits) => {
      for (const unit of targetArr) scene.removeUnitGraphic(unit);
      targetArr.length = 0;
      for (const unitData of sourceUnits) {
        const unit = structuredClone(unitData);
        restoreEquippedReference(unit);
        relinkWeapon(unit);
        targetArr.push(unit);
        registerBattleEntity(scene, unit);
        // A sprite that fails leaves a marker (arrivalGraphic.js): the rewind always completes.
        drawArrivalGraphic(scene, unit, 'rewound unit graphic');
        // Conditions rewind with the unit; rebuild their badges (mirrors
        // BattleSuspendController's restore).
        for (const cond of Array.isArray(unit._conditions) ? unit._conditions : []) {
          if (cond?.id) scene._addConditionIcon?.(unit, cond.id);
        }
      }
    };

    restoreUnits(scene.playerUnits, scene.visionSnapshot.playerUnits);
    restoreUnits(scene.enemyUnits, scene.visionSnapshot.enemyUnits);
    restoreUnits(scene.npcUnits, scene.visionSnapshot.npcUnits);
    // Off-field escapees rewind too (a unit that escaped this turn returns to
    // the field via playerUnits above), along with the turn's earned gold.
    if (Array.isArray(scene.visionSnapshot.escapedUnits)) {
      scene.escapedUnits = scene.visionSnapshot.escapedUnits.map((data) => {
        const unit = structuredClone(data);
        restoreEquippedReference(unit);
        relinkWeapon(unit);
        registerBattleEntity(scene, unit);
        return unit;
      });
    }
    if (Array.isArray(scene.visionSnapshot.nonDeployedUnits)) {
      scene.nonDeployedUnits = scene.visionSnapshot.nonDeployedUnits.map((data) => {
        const unit = structuredClone(data);
        restoreEquippedReference(unit);
        relinkWeapon(unit);
        return unit;
      });
    }
    // Complete owner table after all groups have been reconstructed.
    resetBattleIdentities(
      scene,
      scene.visionSnapshot.nextEntityId,
      BATTLE_UNIT_GROUPS.flatMap((key) => scene[key] || []),
    );
    for (const key of BATTLE_UNIT_GROUPS)
      for (const unit of scene[key] || []) registerBattleEntity(scene, unit);
    for (const unit of scene.playerUnits) restUnitAppearance(scene, unit);
    if (Number.isFinite(scene.visionSnapshot.goldEarned)) {
      scene.goldEarned = scene.visionSnapshot.goldEarned;
    }

    restoreBattleWorldState(scene, scene.visionSnapshot);

    scene.selectedUnit = null;
    scene.preMoveLoc = null;
    scene._preFogSnapshot = null;
    scene.movementRange = null;
    scene.unitPositions = null;
    scene.attackTargets = [];
    scene.healTargets = [];
    scene.staffRelocateTargets = [];
    scene.staffRelocateAlly = null;
    scene.staffRelocateTiles = [];
    scene.shoveTargets = [];
    scene.pullTargets = [];
    scene.tradeTargets = [];
    scene.swapTargets = [];
    scene.danceTargets = [];
    scene.tradeMutatedThisSession = false;
    scene.hideActionMenu();
    scene.hideForecast();
    scene.cleanupTradeUI();
    scene.grid.clearHighlights();
    scene.grid.clearAttackHighlights();
    scene.grid.clearPath();
    if (scene.inspectionPanel?.visible) scene.inspectionPanel.hide();
    if (scene.unitDetailOverlay?.visible) scene.unitDetailOverlay.hide();

    // Invalidate any in-flight enemy-phase pipeline: its AI callbacks and
    // end-of-phase tail must not act on, or advance, the restored state.
    scene._enemyPhaseEpoch = (scene._enemyPhaseEpoch || 0) + 1;
    scene.turnManager.currentPhase = scene.visionSnapshot.phase;
    scene.turnManager.turnNumber = scene.visionSnapshot.turnNumber;
    scene.turnPar =
      'turnPar' in scene.visionSnapshot ? scene.visionSnapshot.turnPar : scene.turnPar;
    scene.battleState = 'PLAYER_IDLE';
    scene.antiTurtleState = structuredClone(
      scene.visionSnapshot.antiTurtleState || {
        noProgressTurns: 0,
        aggressiveMode: false,
        turnEnrageActive: false,
        bestEnemyCount: scene.enemyUnits.length,
        bestLordThroneDistance: scene.getBestLordThroneDistance(),
      },
    );
    scene.aiController?.setAggressiveMode?.(Boolean(scene.antiTurtleState.aggressiveMode));
    scene.aiController?.setBossEnraged?.(Boolean(scene.antiTurtleState.turnEnrageActive));

    if (scene.grid.fogEnabled) {
      applyGridFogState(scene.grid, scene.visionSnapshot.fog || { visible: [], everSeen: [] });
      scene.updateEnemyVisibility();
    }

    scene.ballistas = (scene.visionSnapshot.ballistas || []).map((b) => ({ ...b }));
    scene._zombieTombstones = structuredClone(scene.visionSnapshot.zombieTombstones || []);
    // Rewind micro-objective lifecycles with the rest of the turn: village
    // visit/raze (terrain, marker, convoy reward) and the caravan exit flag
    // (a lord-death rewind can span the enemy-phase step that exited it).
    if (scene.visionSnapshot.runBattleState && scene.runManager) {
      const domain = scene.visionSnapshot.runBattleState;
      scene.runManager.convoy = structuredClone(domain.convoy);
      scene.runManager.accessories = structuredClone(domain.accessories);
      // Absent from a point saved before chests could hold a scroll.
      if (Array.isArray(domain.scrolls)) scene.runManager.scrolls = structuredClone(domain.scrolls);
      scene.runManager.gold = domain.gold;
      // A level-up reroll after this point is taken back with its charge.
      if (Number.isInteger(domain.rewardRerollsSpent) && domain.rewardRerollsSpent >= 0)
        scene.runManager.rewardRerollsSpent = domain.rewardRerollsSpent;
      scene._villageState = structuredClone(scene.visionSnapshot.villageState);
      scene._villageController?._destroyMarkers?.();
      if (scene._villageState?.status === 'intact') scene._villageController?._renderMarker?.();
    } else scene._villageController?.restoreFromVisionSnapshot?.(scene.visionSnapshot.villageState);
    if ('caravanExited' in scene.visionSnapshot) {
      scene._caravanExited = scene.visionSnapshot.caravanExited === true;
    }

    const sourceSeed = Number.isFinite(scene.visionSnapshot.rngSeed)
      ? scene.visionSnapshot.rngSeed >>> 0
      : scene.visionBaseSeed >>> 0;
    const rewindCount = this._chargeHost().visionCount || 0;
    const reseed = hashRewindSeed(sourceSeed, rewindCount);
    const resolvedSeed =
      committed || scene._battleRewindPolicy === 'fixed-v1' ? sourceSeed : reseed;
    if (scene.visionSnapshot.rngState)
      scene.reseedBattleRng(resolvedSeed, scene.visionSnapshot.rngState);
    else scene.reseedBattleRng(resolvedSeed);
    scene._battleDecisionRngState =
      scene.visionSnapshot.decisionRngState || scene.visionSnapshot.rngState || null;
    scene._pendingActionCompletion = null;
    scene._pendingLevelUpPopups = [];
    scene._pendingXpGauges = [];
    scene._timelineFacts = [];
    resetHistoryRecording(scene);
    scene._commanderKillerName = null;
    this._rewindFatalOrigin = false;
    scene._fatalDecision = null;
    scene._fatalCapturePending = false;
    scene._defeatDecision = null;
    scene._clearCombatRollSession?.();

    scene.updateObjectiveText();
    if (scene.turnCounterText && scene.turnPar !== null) {
      const rating = getRating(scene.turnManager.turnNumber, scene.turnPar, scene.turnBonusConfig);
      const colors = {
        S: UI_PALETTE.good,
        A: UI_PALETTE.info,
        B: UI_PALETTE.warn,
        C: UI_PALETTE.bad,
      };
      const pressureSuffix = scene.getTurnPressureSummary(scene.turnManager.turnNumber);
      scene.turnCounterText.setText(
        `Turn: ${scene.turnManager.turnNumber} / Par: ${scene.turnPar} (${rating.rating})${pressureSuffix}`,
      );
      scene.turnCounterText.setColor(colors[rating.rating] || UI_PALETTE.text);
    } else if (scene.turnCounterText) {
      const pressureSuffix = scene.getTurnPressureSummary(scene.turnManager.turnNumber);
      scene.turnCounterText.setText(`Turn: ${scene.turnManager.turnNumber}${pressureSuffix}`);
      scene.turnCounterText.setColor(UI_PALETTE.text);
    }
    this.updateHud();
    scene.refreshEndTurnControl();
    scene._bossPresence?.sync?.({ silent: true });
    this.playRewindEffect();
    if (scene.cameras?.main)
      void scene.showBriefBanner?.(
        `Returned to player turn ${scene.turnManager.turnNumber}`,
        UI_PALETTE.info,
      );
    // Re-assert current music to trigger orphan scanner (no-op when clean)
    const audio = scene.registry.get('audio');
    if (audio && audio.currentMusicKey) {
      audio.playMusic(audio.currentMusicKey, scene, 0);
    }
    safeBattlePresentation('rewind music', () => scene._musicCtrl?.onRewind?.(), { scene });
    if (
      committed &&
      scene.playerUnits.length &&
      scene.playerUnits.every((unit) => unit.currentHP <= 0 || unit.hasActed || isSleeping(unit))
    )
      scene.turnManager.endPlayerPhase();
    return true;
  }

  // ── Rewind effect ───────────────────────────────────────────

  playRewindEffect({ silent = false } = {}) {
    const scene = this.scene;
    if (!silent) void playCue(scene, 'rewind', { waitMs: 300, duck: 0.4 });
    const flash = scene.add
      .rectangle(
        scene.cameras.main.centerX,
        scene.cameras.main.centerY,
        scene.cameras.main.width,
        scene.cameras.main.height,
        0xa8f2ff,
        0,
      )
      .setDepth(950);
    scene._pinToScreen(flash);
    scene.tweens.add({
      targets: flash,
      alpha: 0.22,
      duration: 140,
      yoyo: true,
      onComplete: () => flash.destroy(),
    });
  }

  // ── Permission check ────────────────────────────────────────

  canUseNow() {
    const scene = this.scene;
    const allowedStates = new Set(['PLAYER_IDLE', 'UNIT_SELECTED', 'UNIT_ACTION_MENU']);
    return (
      scene.turnManager?.currentPhase === 'player' &&
      allowedStates.has(scene.battleState) &&
      (scene.battleState !== 'UNIT_ACTION_MENU' ||
        scene._inputController?.isSelectionMenu?.() === true) &&
      !scene._pendingActionCompletion &&
      !scene._pendingLevelUpPopups?.length &&
      !scene.pauseOverlay?.visible &&
      !scene.visionDialog &&
      ((hasDOMHost() && Boolean(scene._battleTimeline?.entries?.length)) ||
        (this.getChargesRemaining() > 0 && !!scene.visionSnapshot))
    );
  }

  // ── Rewind request + dialog ─────────────────────────────────

  requestRewind({ force = false } = {}) {
    const scene = this.scene;
    if (scene.isStoryInputLocked()) return false;
    if (!force && !this.canUseNow()) return false;
    if (hasDOMHost() && scene._battleTimeline?.entries?.length) return this.openRewind();
    if (!scene.visionSnapshot) return false;
    const remaining = this.getChargesRemaining();
    if (remaining <= 0) return false;
    if (this.runManager && !scene.visionSnapshot.runBattleState) {
      this.showDialog({
        title: 'Earlier rewind unavailable',
        body: 'This older save does not contain enough inventory history to restore that turn safely. Your charges are unchanged. New turn-start points will be recorded as you play.',
        confirmLabel: 'Return to battle',
        cancelLabel: 'Back',
        onConfirm: () => {},
        onCancel: () => {},
      });
      return true;
    }

    const intent = this.createRewindIntent(scene.visionSnapshot);
    this.showDialog({
      title: 'Foresee a different path?',
      body: `Spend 1 Vision to rewind to the start of player turn ${scene.visionSnapshot.turnNumber}?\n(${remaining} left this run)`,
      confirmLabel: 'Confirm',
      cancelLabel: 'Cancel',
      onConfirm: () => this.executeRewind(intent.target, null, intent),
      onCancel: () => {},
    });
    return true;
  }

  _history() {
    const scene = this.scene;
    return (
      scene._battleTimeline || hydrateBattleTimeline(this.runManager?.battleInProgress?.timeline)
    );
  }

  _rewindRules() {
    return {
      difficulty: this.runManager?.difficultyId || 'normal',
      granularity: rewindGranularityForRun(this.runManager),
      allowPlayerActions: true,
    };
  }

  /** Board preview for a destination: the recorded frame, else one built from its state. */
  _destinationFrame(history, entryId) {
    const archive = history.presentation;
    const index = archive?.records?.findLastIndex?.((record) => record.entryId === entryId) ?? -1;
    if (index >= 0) {
      const frame = historyFrameAt(archive, index);
      if (frame && validHistoryFrame(frame)) return frame;
    }
    const state = getEntryState(history, entryId);
    if (!state) return null;
    // No archive: a later frame's terrain memory must not leak into the past.
    const frame = captureHistoryFrame(this.scene, state, null);
    return validHistoryFrame(frame) ? frame : null;
  }

  _unitForPortrait(id) {
    const scene = this.scene;
    return (
      [
        ...(scene.playerUnits || []),
        ...(scene.escapedUnits || []),
        ...(scene.nonDeployedUnits || []),
      ].find((unit) => unit?.battleEntityId === id) || null
    );
  }

  _ensureHistorySession() {
    const scene = this.scene;
    if (!this._historySession && scene.game?.scene)
      this._historySession = new BattleHistorySession(scene);
    return this._historySession;
  }

  /**
   * The Rewind surface: every stored "before <unit>'s <action>" point, newest
   * first. Previewing is free; the Rewind button spends one charge.
   */
  openRewind({ fatal = false, selectedId = null } = {}) {
    const scene = this.scene;
    const history = this._history();
    if (!hasDOMHost() || !history?.entries?.length) return false;
    this.closeDialog();
    const prevState = this._historyReturnState || scene.battleState;
    this._historyReturnState = prevState;
    const rules = this._rewindRules();
    const listing = listRewindDestinations(history, {
      currentEntryId: scene._timelineCurrentEntryId,
      difficulty: rules.difficulty,
      granularity: rules.granularity,
    });
    const session = this._ensureHistorySession();
    const close = () => {
      this._pickerSelection = null;
      this.endHistorySession();
      this.closeDialog();
      if (fatal) this.returnToFatalDecision();
    };
    scene.visionDialog = { group: [], prevState, onCancel: close };
    scene.battleState = 'PAUSED';
    const picker = new VisionRewindPicker(scene, {
      listing,
      charges: this.getChargesRemaining(),
      policy: history.policy,
      costNote: scene._lastThread?.costNote() || null,
      fatal,
      session,
      selectedId: selectedId ?? this._pickerSelection ?? null,
      frameFor: (row) => this._destinationFrame(history, row.id),
      unitFor: (id) => this._unitForPortrait(id),
      onClose: close,
      onHistory: () => {
        this._pickerSelection = picker.selectedId;
        this.openTimeline({ fatal, fromRewind: true });
      },
      onConfirm: (id) => {
        if (
          this.getChargesRemaining() <= 0 ||
          id === scene._timelineCurrentEntryId ||
          !canRewindToEntry(history, id, rules)
        )
          return;
        const target = getEntryState(history, id);
        if (!target) return;
        let branch;
        try {
          branch = branchBattleTimeline(history, id);
        } catch {
          return;
        }
        const intent = this.createRewindIntent(target);
        this._pickerSelection = null;
        // The picker was the confirmation; keep the preview session until the
        // durable commit hands the battle back (executeRewind owns it now).
        this.closeDialog();
        this.executeRewind(target, branch, intent);
      },
    });
    scene.visionDialog.surface = picker;
    return true;
  }

  /** Full battle history (enemy phases included). Reviewing is free. */
  openTimeline({ fatal = false, fromRewind = false } = {}) {
    const scene = this.scene;
    const history = this._history();
    if (!hasDOMHost() || !history?.entries?.length) return false;
    this.closeDialog();
    const prevState = this._historyReturnState || scene.battleState;
    this._historyReturnState = prevState;
    if (!this._historySession && history.presentation?.records.length && scene.game?.scene)
      this._historySession = new BattleHistorySession(scene);
    const close = () => {
      if (fromRewind && this.openRewind({ fatal })) return;
      this.endHistorySession();
      this.closeDialog();
      if (fatal) this.returnToFatalDecision();
    };
    scene.visionDialog = { group: [], prevState, onCancel: close };
    scene.battleState = 'PAUSED';
    const rules = this._rewindRules();
    const view = new BattleTimelineView(scene, {
      history,
      session: this._historySession,
      selectedId: this._historySelection,
      charges: this.getChargesRemaining(),
      difficulty: rules.difficulty,
      granularity: rules.granularity,
      allowPlayerActions: true,
      currentEntryId: scene._timelineCurrentEntryId,
      fatal,
      backLabel: fromRewind ? 'Back to rewind' : null,
      onClose: close,
      onRewind: (id) => {
        if (
          id === scene._timelineCurrentEntryId ||
          !canRewindToEntry(history, id, rules) ||
          this.getChargesRemaining() <= 0
        )
          return;
        const target = getEntryState(history, id);
        const intent = this.createRewindIntent(target);
        const branch = branchBattleTimeline(history, id);
        const row = history.entries.find((entry) => entry.id === id);
        this._historySelection = view.selectedId;
        this._historySession?.rememberView({
          historyOpen: !view.list.hidden,
          scrollTop: view.list.scrollTop,
        });
        this.closeDialog();
        this.showDialog({
          title: 'Rewind to this point?',
          body: `Return to turn ${target.turnNumber}, ${row.kind === 'turn_start' ? 'start of player phase' : 'right after this player action'}?${row.preview?.enemiesActNext ? ' Enemies will act next.' : ''} This spends 1 Vision. Later actions will be removed.`,
          confirmLabel: 'Spend 1 Vision',
          cancelLabel: 'Back',
          onConfirm: () => this.executeRewind(target, branch, intent),
          onCancel: () => this.openTimeline({ fatal, fromRewind }),
        });
      },
    });
    scene.visionDialog.surface = view;
    return true;
  }

  /**
   * A unit that traded (or otherwise committed) and was then set aside leaves
   * a settled board with no destination. Record it before the next activation
   * so "before <next unit>'s action" restores exactly that board.
   * @returns {boolean} true when a destination was recorded
   */
  settleParkedActivation() {
    const scene = this.scene;
    const session = battleSession(scene);
    const last = scene._battleTimeline?.entries?.at(-1);
    if (
      !this.runManager?.battleInProgress ||
      !last ||
      last.phase !== 'player' ||
      last.kind === 'rewind' ||
      scene.turnManager?.currentPhase !== 'player' ||
      scene._pendingActionCompletion ||
      scene._fatalDecision ||
      classifyBattleBoundary(scene) !== 'destination'
    )
      return false;
    // A partial action (trade) left a fragment, or a free change (equip,
    // bag reshuffle, convoy / gold) happened since the last point was recorded.
    const changed =
      last.kind === 'recovery' ? null : fingerprintChanges(scene, scene._rewindFingerprint);
    if (last.kind !== 'recovery' && !changed?.changed) return false;
    if (changed?.units.length) {
      const unit = scene.playerUnits.find((u) => changed.units.includes(u.battleEntityId));
      if (unit) observeHistoryAction(scene, 'changed equipment', unit);
    } else if (changed?.run) {
      // Run supplies only (no unit's own state): still its own point.
      (scene._timelineFacts ||= []).push('Supplies changed.');
    }
    scene._timelineBoundary = 'player_action';
    scene._captureSuspendCheckpoint?.({ session: session });
    return Boolean(scene._battleTimeline?.entries?.at(-1)?.destination);
  }

  endHistorySession() {
    this._historySession?.destroy();
    this._historySession = null;
    if (this._historyReturnState) this.scene.battleState = this._historyReturnState;
    this._historyReturnState = null;
    this._historySelection = null;
  }

  /** The commander this decision is about (presentation only). */
  _fallenCommander() {
    const scene = this.scene;
    // A prologue chapter's protected unit (Gaspar, Sera) fell: the prompt names it.
    if (scene._prologueFallen?.name) return scene._prologueFallen;
    if (scene._fallenCommander?.name) return scene._fallenCommander;
    // After a reload the fatal checkpoint restores the commander's name.
    const commanderName =
      scene._battleCommanderName || this.runManager?.getStartingLordNames?.()?.[0];
    const pool = [
      ...(scene.playerUnits || []),
      ...(scene.escapedUnits || []),
      ...(this.runManager?.roster || []),
    ];
    const unit =
      pool.find((u) => u?.isCommander) ||
      (commanderName ? pool.find((u) => u?.name === commanderName) : null);
    return unit ? { name: unit.name, className: unit.className, epithet: unitEpithet(unit) } : null;
  }

  returnToFatalDecision() {
    if (!this.showLordDeathPrompt()) this.scene.onDefeat();
  }

  showLordDeathPrompt() {
    const remaining = this.getChargesRemaining();
    if (remaining <= 0) return false;
    const anchor = this.scene.visionSnapshot;
    const usableAnchor = Boolean(
      anchor &&
      (!this.runManager?.battleInProgress || anchor.runBattleState) &&
      (this.scene._battleRewindPolicy !== 'fixed-v1' || validateBattleState(anchor)),
    );
    // Only points the picker can offer count: never an enemy-phase handoff,
    // which would just replay the same enemy phase.
    const hasUsableTimeline = () =>
      hasDOMHost() &&
      this.scene._battleTimeline?.entries?.some(
        (entry) =>
          (!entry.preview?.enemiesActNext || this.scene._battleTimeline.policy === 'legacy-v1') &&
          canRewindToEntry(this.scene._battleTimeline, entry.id, this._rewindRules()),
      );
    if (!usableAnchor && !hasUsableTimeline()) return false;
    if (this.runManager?.battleInProgress) {
      const result = persistFatalDecision(this.scene);
      if (!result.ok) {
        this.showDialog({
          title: 'Battle could not be saved',
          body: 'The battle is paused. Retry saving before choosing what happens next. Closing the app now may return to the last saved point.',
          confirmLabel: 'Retry save',
          cancelLabel: 'Retry save',
          onConfirm: () => this.returnToFatalDecision(),
          onCancel: () => this.returnToFatalDecision(),
        });
        return true;
      }
      // Storage-pressure recovery may discard optional history. Do not offer
      // a rewind button with neither a surviving destination nor a fallback.
      if (!usableAnchor && !hasUsableTimeline()) return false;
    }
    // Flavor follows Sera: generic copy when she isn't part of this run. She counts
    // once she is in the run's roster or on this field as one of the army (a Talk
    // recruits her mid-battle; the roster takes her in only when the battle is won).
    const visionPool = this.runManager?.roster || this.scene.playerUnits || [];
    const isSera = (u) => trueNameOf(u) === 'Sera';
    const seraPresent = visionPool.some(isSera) || (this.scene.playerUnits || []).some(isSera);
    this._rewindFatalOrigin = true;
    const intent = usableAnchor ? this.createRewindIntent(anchor) : null;
    const fallen =
      this.scene._prologueFallen?.name || this.scene._battleCommanderName || 'Your commander';
    const charges = `${remaining} Vision${remaining === 1 ? '' : 's'} left this run`;
    this.showDialog({
      fate: {
        fallen: this._fallenCommander(),
        sera: (this.scene.playerUnits || []).find(isSera) || visionPool.find(isSera) || null,
        seraPresent,
        remaining,
        costNote: this.scene._lastThread?.costNote() || null,
      },
      title: seraPresent ? "Sera's vision fractures!" : 'A vision fractures!',
      body: this.scene._prologue
        ? `${fallen} has fallen. Accepting fate restarts this chapter.\nRewind to reveal another path? (${charges})`
        : `${fallen} has fallen. Accepting fate ends this run.\nRewind to reveal another path? (${charges})`,
      confirmLabel: 'Rewind',
      cancelLabel: 'Accept Fate',
      onConfirm: () => {
        if (hasUsableTimeline()) this.openRewind({ fatal: true });
        else if (intent) this.executeRewind(intent.target, null, intent);
      },
      onCancel: () => {
        this._rewindFatalOrigin = false;
        this.scene.onDefeat();
      },
      // Ending the run must be a deliberate choice: ESC, pad B/Start and the
      // header close slot never stand in for Accept Fate.
      dismissible: false,
      accent: UI_HEX.dangerLine,
    });
    return true;
  }

  /**
   * @param {object} opts
   * @param {boolean} [opts.dismissible=true] false when the cancel action is
   *   consequential (e.g. accepting defeat): ESC/back/close then do nothing and
   *   the cancel choice is only reachable as its own labelled button.
   */
  showDialog({
    title,
    body,
    confirmLabel,
    cancelLabel,
    onConfirm,
    onCancel,
    dismissible = true,
    accent = UI_HEX.line,
    fate = null,
  }) {
    const scene = this.scene;
    if (scene.visionDialog) this.closeDialog();
    const prevState = scene.battleState;
    scene.battleState = 'PAUSED';
    if (hasDOMHost()) {
      scene.visionDialog = { group: [], prevState, onConfirm, onCancel, dismissible };
      const surface = new MenuSurface(scene, title, () => this.dismissDialog(), { modal: true });
      scene.visionDialog.surface = surface;
      if (!fate) {
        surface.root.style.height = 'auto';
        surface.root.style.maxHeight = 'calc(100dvh - 32px)';
        surface.root.style.width = 'min(540px, calc(100vw - 32px))';
      }
      const headerButton = surface.header.querySelector('button');
      const confirm = button(confirmLabel, () => this.confirmDialog(), 're-btn re-btn--primary');
      confirm.dataset.visionAction = 'confirm';
      surface.body.append(element('p', body), confirm);
      if (dismissible) {
        headerButton.textContent = cancelLabel;
        headerButton.dataset.visionAction = 'cancel';
      } else {
        headerButton.remove();
        const cancel = button(cancelLabel, () => this.cancelDialog(), 're-btn');
        cancel.dataset.visionAction = 'cancel';
        surface.body.append(cancel);
      }
      // Lord death: the same decision, staged as the FALLEN ceremony.
      if (fate) {
        void playCue(scene, 'lord_fallen', { waitMs: 400, duck: 0.3 });
        try {
          stageFateDecision(scene, surface, {
            ...fate,
            reducedMotion: Boolean(scene._reduceMotion?.()),
          });
        } catch (error) {
          console.warn('[Vision] fate staging unavailable:', error);
        }
      }
      surface.focusContent();
      return;
    }
    const group = [];
    const cx = scene.cameras.main.centerX;
    const cy = scene.cameras.main.centerY;

    const blocker = scene.add
      .rectangle(cx, cy, scene.cameras.main.width, scene.cameras.main.height, 0x000000, 0.75)
      .setDepth(900)
      .setInteractive();
    group.push(blocker);
    const panel = scene.add
      .rectangle(cx, cy, 340, 170, UI_HEX.panel, 0.96)
      .setDepth(901)
      .setStrokeStyle(2, accent, 1);
    group.push(panel);
    const titleText = presentationText(scene, cx, cy - 54, title, {
      fontFamily: 'monospace',
      fontSize: '16px',
      color: UI_PALETTE.accentText,
      fontStyle: 'bold',
    })
      .setOrigin(0.5)
      .setDepth(902);
    group.push(titleText);
    const bodyText = presentationText(scene, cx, cy - 14, body, {
      fontFamily: 'monospace',
      fontSize: '12px',
      color: UI_PALETTE.text,
      align: 'center',
    })
      .setOrigin(0.5)
      .setDepth(902);
    group.push(bodyText);
    const makeButton = (x, y, label, color, callback) => {
      const btn = presentationText(scene, x, y, label, {
        fontFamily: 'monospace',
        fontSize: '13px',
        color,
        backgroundColor: '#223044',
        padding: { x: 10, y: 5 },
      })
        .setOrigin(0.5)
        .setDepth(902)
        .setInteractive({ useHandCursor: true });
      btn.on('pointerover', () => btn.setColor(UI_PALETTE.accentText));
      btn.on('pointerout', () => btn.setColor(color));
      btn.on('pointerdown', (pointer) => {
        if (pointer?.button !== 0) return;
        scene._uiClickBlocked = true;
        callback();
      });
      group.push(btn);
    };
    makeButton(cx - 74, cy + 52, `[ ${confirmLabel} ]`, UI_PALETTE.good, () => {
      this.confirmDialog();
    });
    makeButton(cx + 74, cy + 52, `[ ${cancelLabel} ]`, UI_PALETTE.text, () => {
      this.cancelDialog();
    });
    scene._pinToScreen(group);

    scene.visionDialog = {
      group,
      prevState,
      onConfirm,
      onCancel,
      dismissible,
    };
  }

  confirmDialog() {
    if (!this.scene.visionDialog) return;
    const onConfirm = this.scene.visionDialog.onConfirm;
    this.closeDialog();
    onConfirm?.();
  }

  /**
   * Generic back/ESC/close request. Runs the cancel action only for
   * dismissible dialogs; a non-dismissible one stays open (and keeps focus)
   * until one of its buttons is chosen explicitly.
   * @returns {boolean} true when a dialog was open (the request is consumed)
   */
  dismissDialog() {
    const dialog = this.scene.visionDialog;
    if (!dialog) return false;
    if (dialog.dismissible === false) {
      dialog.surface?.focusContent?.();
      return true;
    }
    this.cancelDialog();
    return true;
  }

  cancelDialog() {
    if (!this.scene.visionDialog) return;
    const onCancel = this.scene.visionDialog.onCancel;
    this.closeDialog();
    onCancel?.();
  }

  closeDialog() {
    if (!this.scene.visionDialog) return;
    this.scene.visionDialog.surface?.destroy();
    const prevState = this.scene.visionDialog.prevState || 'PLAYER_IDLE';
    for (const obj of this.scene.visionDialog.group) obj.destroy();
    this.scene.visionDialog = null;
    this.scene.battleState =
      this._historySession && !this._historySession.destroyed ? 'PAUSED' : prevState;
    this.scene.refreshEndTurnControl();
  }

  // ── Execute rewind ──────────────────────────────────────────

  createRewindIntent(target) {
    return {
      target: structuredClone(target),
      expectedBattle: this.runManager?.battleInProgress?.startedAt,
      expectedRevision: this.runManager?.battleInProgress?.rewindRevision || 0,
    };
  }

  executeRewind(
    target = this.scene.visionSnapshot,
    history = null,
    intent = this.createRewindIntent(target),
  ) {
    const scene = this.scene;
    const session = battleSession(scene);
    if (this.runManager && !this.runManager.battleInProgress) return false;
    if (!target || this._rewindCommitting) return false;
    const host = this._chargeHost();
    if (host.visionChargesRemaining <= 0) {
      this.endHistorySession();
      return false;
    }
    // A standalone battle has no run record. It retains its existing in-memory teaching
    // rewind; every persisted game uses the same transaction below.
    if (!this.runManager) {
      host.visionChargesRemaining--;
      host.visionCount = Math.max(0, (host.visionCount || 0) + 1);
      scene.pendingVisionSnapshot = null;
      const applied = scene.applyVisionSnapshot();
      if (applied) void scene._prologue?.onRewound?.();
      return applied;
    }
    this._rewindCommitting = true;
    try {
      const state = this._prepareTarget(target);
      // Who stands again, and what it costs the seer on that rung (engine/LastThread.js): both
      // are part of what is saved here.
      const rm = this.runManager;
      const standing = [...scene.playerUnits, ...(scene.escapedUnits || [])];
      const undone = scene._lastThread && state ? undoneDeaths(state, standing) : [];
      const paid =
        state &&
        payForRewind(state, {
          payer: rewindPayerName(rm, scene.gameData),
          mode: lastThreadRules(scene.gameData).rewindCost,
          count: (rm.visionCount || 0) + 1,
          entryCount: rm.battleInProgress.visionCountAtEntry,
        });
      const prepared = prepareBattleRewind(rm.toJSON(), state, {
        history,
        undone,
        expectedBattle: intent.expectedBattle,
        expectedRevision: intent.expectedRevision,
      });
      const result = persistBattleRewind(prepared, (candidate) =>
        scene._persistBattleRunState(candidate, { session: session }),
      );
      if (!result.ok) {
        if (
          ['stale_battle', 'stale_branch', 'battle_closed', 'no_charges'].includes(result.reason)
        ) {
          this.endHistorySession();
          return false;
        }
        this.showDialog({
          title: 'Rewind was not saved',
          body: 'The battle and your Vision charge are unchanged. Try again or return to the battle.',
          confirmLabel: 'Retry',
          cancelLabel: 'Cancel',
          onConfirm: () => this.executeRewind(target, history, intent),
          onCancel: () => {
            this.endHistorySession();
            if (this._rewindFatalOrigin) this.returnToFatalDecision();
          },
        });
        return false;
      }
      const candidate = result.candidate;
      // Durability is established. Release the presentation scene without
      // restoring old UI/gameplay state; reconstruction owns the host now.
      this._historyReturnState = null;
      this._historySelection = null;
      host.visionChargesRemaining = candidate.visionChargesRemaining;
      host.visionCount = candidate.visionCount;
      this.runManager.battleInProgress = candidate.battleInProgress;
      if (undone.length) this.runManager.lastThread = candidate.lastThread ?? null;
      scene.visionSnapshot = state;
      scene.pendingVisionSnapshot = null;
      scene._battleTimeline = candidate.battleInProgress.timeline;
      scene._timelineCurrentEntryId = candidate.battleInProgress.timelineCurrentEntryId;
      scene._rewindFingerprint = null;
      // Reconstruction is after durability. Never refund/retry the debit if
      // rendering fails; reload adopts the already-committed checkpoint.
      try {
        this._historySession?.destroy();
        this._historySession = null;
        const applied = this._applySnapshot({ committed: true });
        // The restored board is exactly the target point.
        if (applied) scene._rewindFingerprint = rewindFingerprint(scene);
        // Saved before it was rebuilt: a unit nothing could draw asks for a reload.
        if (applied) guardUndrawnUnits(scene, { saved: true });
        // A prologue chapter watches the replayed move (the rewind exercise).
        if (applied) void scene._prologue?.onRewound?.();
        if (applied) void scene._lastThread?.onRewound({ undone, paid });
        return applied;
      } catch (error) {
        scene.battleState = 'PAUSED';
        this.showDialog({
          title: 'Rewind saved',
          body: 'Reload to finish restoring this battle. Your charge has already been spent.',
          confirmLabel: 'Reload',
          cancelLabel: 'Reload',
          onConfirm: () => globalThis.location?.reload(),
          onCancel: () => globalThis.location?.reload(),
        });
        console.error('[Rewind] saved checkpoint needs reload:', error);
        return false;
      }
    } finally {
      this._rewindCommitting = false;
    }
  }

  _prepareTarget(anchor) {
    const scene = this.scene;
    const policy = this.runManager.battleInProgress?.rewindPolicy || 'legacy-v1';
    if (!anchor?.runBattleState) return null;
    if (policy === 'fixed-v1') return structuredClone(anchor);
    // Old anchors lack the canonical envelope. Upgrade a detached copy once;
    // preserve their original reroll policy throughout this battle.
    const state = {
      ...captureBattleState(scene),
      ...structuredClone(anchor),
      rewindPolicy: 'legacy-v1',
    };
    delete state.visionSnapshot;
    delete state.pendingVisionSnapshot;
    state.pendingActionCompletion = null;
    state.rngSeed = hashRewindSeed(
      anchor.rngSeed ?? scene.visionBaseSeed,
      (this.runManager.visionCount || 0) + 1,
    );
    state.rngState = null;
    state.decisionRngState = null;
    const detached = {};
    resetBattleIdentities(
      detached,
      state.nextEntityId,
      BATTLE_UNIT_GROUPS.flatMap((key) => state[key] || []),
    );
    for (const key of BATTLE_UNIT_GROUPS)
      state[key] = (state[key] || []).map((unit) => {
        restoreEquippedReference(unit);
        relinkWeapon(unit);
        registerBattleEntity(detached, unit);
        return serializeBattleUnit(unit);
      });
    state.nextEntityId = detached._nextBattleEntityId;
    if (
      !anchor.runBattleState &&
      scene._villageState?.rewardItemUid &&
      anchor.villageState?.status === 'intact'
    ) {
      const uid = scene._villageState.rewardItemUid;
      for (const bucket of ['weapons', 'consumables'])
        state.runBattleState.convoy[bucket] = state.runBattleState.convoy[bucket].filter(
          (item) => item.uid !== uid,
        );
    }
    return state;
  }

  // ── HUD ─────────────────────────────────────────────────────

  updateHud() {
    if (!this.scene.visionHudText) return;
    const charges = this.getChargesRemaining();
    this.scene.visionHudText.setText(
      visionLabel(charges, { desktop: !this.scene._mobileBattleHud && !this.scene.isMobileInput }),
    );
    this.scene.visionHudText.setColor(charges > 0 ? UI_PALETTE.info : UI_PALETTE.lineStrong);
    this._bindHudPress(this.scene.visionHudText);
    this.scene.updateTopLeftHudLayout();
  }

  /** Desktop: the charges plate is also the Rewind button (same as [R]). */
  _bindHudPress(text) {
    if (!text?.setInteractive || !text.on || text._rewindPressBound) return;
    text._rewindPressBound = true;
    text.setInteractive({ useHandCursor: true });
    text.on('pointerdown', (pointer) => {
      if (pointer?.button !== 0 || this.scene.isMobileInput) return;
      this.scene._uiClickBlocked = true;
      this.scene.requestVisionRewind?.();
    });
  }
}
