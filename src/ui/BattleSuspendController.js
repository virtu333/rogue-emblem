import { battleSession, isCurrentBattleSession } from './BattleSession.js';
import { normalizeSpecialCharacter } from '../engine/SpecialCharacterPolicy.js';
import { persistWithTimelineFallback } from '../engine/BattleTimelinePersistence.js';
import { resumeFatalDecision } from './BattleFatalDecision.js';
import { recordBattleTimeline, rewindFingerprint } from './BattleTimelineRecorder.js';
// BattleSuspendController — mid-battle suspend/resume (anti-refresh).
//
// The battle continuously persists a "suspend checkpoint" into the run save
// at player-stable points (turn start after turn-start effects, after every
// completed unit action, after a Vision rewind). Any exit — refresh, crash,
// closed tab, Save & Exit — leads to the same continue choice: Resume battle
// (restore this checkpoint exactly) or Continue from map (sanctioned full
// revert). The battle RNG is reseeded at every capture and the seed stored,
// so a resumed battle replays the identical stream: refreshing can never
// reroll an outcome that already resolved. A confirmed player attack is
// also checkpointed before its rolls (pendingCommittedAction, captured with
// commitIntent so the RNG stream and forecast roll key are untouched); a
// refresh during its animation resumes into that same attack rather than a
// fresh choice made with the result already seen. Other player actions
// (staves, abilities, items) have no hidden rolls, so re-choosing one after
// a refresh reveals nothing new.
//
// State stays on BattleScene (units, fog, HUD); the controller reads/writes
// via scene.* like the other extracted battle controllers.

import { relinkWeapon } from '../engine/RelinkWeapon.js';
import { restoreBattleWorldState } from '../engine/BattleSnapshotState.js';
import { isSleeping } from '../engine/StatusConditionSystem.js';
import { getRating } from '../engine/TurnBonusCalculator.js';
import { hashRewindSeed } from './VisionRewindController.js';
import { showMinorHint } from './HintDisplay.js';
import {
  completeResolvedAction,
  readActionContinuation,
  readCommittedAction,
} from './BattlePresentationCheckpoint.js';

import { serializeBattleUnit, restoreEquippedReference } from '../engine/BattleUnitState.js';
import {
  registerBattleEntity,
  resetBattleIdentities,
  BATTLE_UNIT_GROUPS,
} from '../engine/BattleEntityIdentity.js';
import { captureBattleState } from './BattleCheckpointAdapter.js';
import { applyGridFogState } from './fogState.js';
import { RETRYABLE_SAVE_REASONS } from '../engine/SavePersistenceStatus.js';
import { UI_PALETTE } from '../utils/uiStyles.js';
import { restUnitAppearance } from './UnitRestAppearance.js';
import { drawArrivalGraphic, guardUndrawnUnits, noteDurableSave } from './arrivalGraphic.js';

export const serializeSuspendUnit = serializeBattleUnit;

export class BattleSuspendController {
  constructor(scene) {
    this.scene = scene;
    this.session = battleSession(scene);
    this._retryCheckpoint = null;
    this._retryCandidate = null;
    this._retryReplaced = false;
  }

  /**
   * Capture the current player-stable state into the run save. Failures only
   * degrade the suspend lock, never gameplay.
   * @returns {boolean} true when a checkpoint was captured and persisted
   */
  /**
   * @param {object} [options]
   * @param {boolean} [options.preserveRng] keep the current RNG stream
   * @param {boolean} [options.commitIntent] save a just-confirmed action
   *   before its rolls: keep the RNG stream and decision key untouched (the
   *   forecast's roll session depends on it) and add no timeline row.
   */
  captureCheckpoint({
    preserveRng = false,
    commitIntent = false,
    progress = true,
    session = this.session,
  } = {}) {
    const scene = this.scene;
    const report = (result) => this._captureResult(result, { session, progress });
    if (!isCurrentBattleSession(scene, session) || session !== this.session)
      return report({ ok: false, reason: 'stale_session' });
    const rm = scene.runManager;
    if (!rm?.battleInProgress) return report({ ok: false, reason: 'no_battle' }); // tutorial/standalone or battle already settled
    if (
      scene.battleState === 'BATTLE_END' ||
      scene._fatalDecision ||
      scene._fatalCapturePending ||
      scene._defeatDecision
    )
      return report({ ok: false, reason: 'unstable_boundary' });
    const enemyBoundary =
      scene.turnManager?.currentPhase === 'enemy' && scene._enemyActionCheckpoint === true;
    if (scene.turnManager?.currentPhase !== 'player' && !enemyBoundary)
      return report({ ok: false, reason: 'wrong_phase' });
    try {
      const index = (Number(rm.battleInProgress.checkpoint?.checkpointIndex) || 0) + 1;
      const base = Number.isFinite(scene.visionBaseSeed) ? scene.visionBaseSeed >>> 0 : 0;
      const fixed = scene._battleRewindPolicy === 'fixed-v1';
      const keepRng = preserveRng || commitIntent;
      const seed = fixed || keepRng ? Number(rm.rngSeed) >>> 0 : hashRewindSeed(base, index);
      // Reseed at the checkpoint so live play and any resume from it share
      // the exact same RNG stream from this point on.
      if (!fixed && !keepRng) scene.reseedBattleRng(seed);
      if (fixed && !commitIntent)
        scene._battleDecisionRngState = scene._battleRng?.getState?.() || null;
      const checkpoint = this._buildCheckpoint(index, seed);
      rm.setBattleCheckpoint(checkpoint);
      // Installing a newer checkpoint supersedes every older retry candidate.
      this._retryCandidate = null;
      this._retryUnsafe = false;
      this._retryReplaced = false;
      this._retryCheckpoint = checkpoint;
      if (!commitIntent) {
        try {
          // Optional history failure must never prevent the latest recovery save.
          const { visionSnapshot, pendingVisionSnapshot, ...state } = checkpoint;
          recordBattleTimeline(scene, state);
        } catch (error) {
          console.warn('[Timeline] optional history unavailable:', error?.message || error);
        }
      }
      let candidate = rm.toJSON ? rm.toJSON() : null;
      const fullCandidate = candidate;
      let persisted = scene._persistBattleRunState?.(candidate, { session });
      if (persisted?.reason === 'quota' && rm.toJSON && rm.battleInProgress.timeline) {
        const fallback = persistWithTimelineFallback(
          candidate,
          (candidate) => scene._persistBattleRunState(candidate, { session }),
          persisted,
        );
        persisted = fallback;
        if (fallback.candidate) candidate = fallback.candidate;
        if (fallback.ok) {
          rm.battleInProgress = fallback.candidate.battleInProgress;
          this._retryCheckpoint = rm.battleInProgress.checkpoint;
          scene._battleTimeline = rm.battleInProgress.timeline;
          scene._timelineCurrentEntryId = rm.battleInProgress.timelineCurrentEntryId;
        }
      }
      this._retryCandidate =
        RETRYABLE_SAVE_REASONS.includes(persisted?.reason) && candidate
          ? structuredClone(fullCandidate)
          : null;
      if (this._retryCandidate) this._retryLiveFingerprint = this._liveFingerprint();
      return report(persisted || { ok: false, reason: 'missing_persistence' });
    } catch (err) {
      console.warn('[BattleSuspend] checkpoint capture failed:', err?.message || err);
      // An older checkpoint can remain installed while a newer action changes live
      // HP/RNG. Keep the evidence, but never report writing it as saving that action.
      if (this._retryCandidate)
        this._retryUnsafe =
          !this._retryLiveFingerprint || this._liveFingerprint() !== this._retryLiveFingerprint;
      else {
        this._retryReplaced ||= !!this._retryCheckpoint;
        this._retryCheckpoint = null;
      }
      return report({ ok: false, reason: 'capture_error' });
    }
  }

  _captureResult(result, { session = this.session, progress = true } = {}) {
    this.lastResult = result;
    if (isCurrentBattleSession(this.scene, session)) {
      this.scene._checkpointPersistenceResult = result;
      this.scene._onCheckpointResult?.(result, { session, progress });
      // A write that landed holds the battle as it stands: a waiting reload offer can be made.
      if (result.ok === true) noteDurableSave(this.scene);
    }
    return result.ok === true;
  }

  hasRetryCandidate() {
    return !!this._retryCandidate && !this._retryUnsafe;
  }

  dropRetryCandidate() {
    this._retryCandidate = null;
    this._retryUnsafe = false;
    this._retryReplaced = false;
    this._retryLiveFingerprint = null;
  }

  _liveFingerprint() {
    try {
      const scene = this.scene;
      const checkpoint = this._retryCheckpoint;
      const run = structuredClone(scene.runManager.toJSON());
      delete run.savedAt;
      if (run.battleInProgress) {
        delete run.battleInProgress.timeline;
        delete run.battleInProgress.timelineCurrentEntryId;
      }
      return JSON.stringify({
        run,
        battle: captureBattleState(scene, {
          checkpointIndex: checkpoint.checkpointIndex,
          rngSeed: checkpoint.rngSeed,
        }),
        rng: scene._battleRng?.getState?.(),
      });
    } catch {
      return null;
    }
  }

  /**
   * Write the live state over the current checkpoint, in place: same index, same RNG seed
   * and cursor, no timeline row. For a change made at a checkpointed boundary that must be
   * durable before the flow goes on and must not move the battle's stream (a level-up
   * reroll while its card is up, ui/LevelUpRerollController.js): a new capture would reseed
   * (or bump the index every later reseed hashes), so every later roll would change.
   * A failed write puts the previous checkpoint back and leaves any pending retry as it
   * was: the caller rolls its change back, so nothing is left unsaved by it.
   * @returns {{ ok: boolean, reason?: string }}
   */
  rewriteCheckpoint({ session = this.session } = {}) {
    const scene = this.scene;
    if (!isCurrentBattleSession(scene, session) || session !== this.session)
      return { ok: false, reason: 'stale_session' };
    const rm = scene.runManager;
    const previous = rm?.battleInProgress?.checkpoint;
    if (!previous) return { ok: false, reason: 'no_checkpoint' };
    if (
      scene.battleState === 'BATTLE_END' ||
      scene._fatalDecision ||
      scene._fatalCapturePending ||
      scene._defeatDecision ||
      previous.recoveryKind === 'fatal_pending'
    )
      return { ok: false, reason: 'unstable_boundary' };
    const flag = rm.battleInProgress;
    try {
      const checkpoint = {
        ...previous,
        ...this._buildCheckpoint(previous.checkpointIndex, previous.rngSeed),
      };
      rm.setBattleCheckpoint(checkpoint);
      const candidate = rm.toJSON ? rm.toJSON() : null;
      let persisted = scene._persistBattleRunState?.(candidate, { session }) || {
        ok: false,
        reason: 'missing_persistence',
      };
      if (persisted.reason === 'quota' && candidate && flag.timeline) {
        persisted = persistWithTimelineFallback(
          candidate,
          (value) => scene._persistBattleRunState(value, { session }),
          persisted,
        );
        if (persisted.ok) {
          rm.battleInProgress = persisted.candidate.battleInProgress;
          scene._battleTimeline = rm.battleInProgress.timeline;
          scene._timelineCurrentEntryId = rm.battleInProgress.timelineCurrentEntryId;
        }
      }
      // A dev route without a slot has nothing durable to disagree with.
      if (persisted.ok || persisted.reason === 'missing_slot') {
        this._retryCheckpoint = rm.battleInProgress.checkpoint;
        this.dropRetryCandidate();
        return { ok: true };
      }
      if (rm.battleInProgress === flag) rm.setBattleCheckpoint(previous);
      return { ok: false, reason: persisted.reason || 'write_error' };
    } catch (err) {
      console.warn('[BattleSuspend] checkpoint rewrite failed:', err?.message || err);
      if (rm.battleInProgress === flag) rm.setBattleCheckpoint(previous);
      return { ok: false, reason: 'capture_error' };
    }
  }

  // A storage retry never recaptures, appends history, or reseeds RNG.
  retryCheckpoint({ session } = {}) {
    const scene = this.scene;
    if (!isCurrentBattleSession(scene, session) || session !== this.session)
      return { ok: false, reason: 'stale_session' };
    const rm = scene.runManager;
    if (!rm?.battleInProgress) return { ok: false, reason: 'no_battle' };
    if (
      scene.battleState === 'BATTLE_END' ||
      scene._fatalDecision ||
      scene._fatalCapturePending ||
      scene._defeatDecision
    )
      return { ok: false, reason: 'unstable_boundary' };
    if (
      this._retryUnsafe ||
      this._retryReplaced ||
      (this._retryCheckpoint && rm.battleInProgress.checkpoint !== this._retryCheckpoint)
    )
      return { ok: false, reason: 'checkpoint_replaced' };
    if (!this._retryCandidate) return { ok: false, reason: 'no_candidate' };
    let candidate = this._retryCandidate;
    let result = scene._persistBattleRunState?.(candidate, { session }) || {
      ok: false,
      reason: 'missing_persistence',
    };
    if (result.reason === 'quota') {
      const fallback = persistWithTimelineFallback(
        candidate,
        (value) => scene._persistBattleRunState(value, { session }),
        result,
      );
      candidate = fallback.candidate;
      const { candidate: _candidate, ...status } = fallback;
      result = status;
    }
    if (result.ok) {
      rm.battleInProgress = candidate.battleInProgress;
      this._retryCheckpoint = rm.battleInProgress.checkpoint;
      scene._battleTimeline = rm.battleInProgress.timeline;
      scene._timelineCurrentEntryId = rm.battleInProgress.timelineCurrentEntryId;
      this.dropRetryCandidate();
    }
    // On failure retain the full frozen candidate. A later Retry may have enough
    // storage; only a successfully written fallback can shed optional history.
    this._captureResult(result, { session });
    return result;
  }

  _buildCheckpoint(checkpointIndex, rngSeed) {
    const scene = this.scene;
    return {
      ...captureBattleState(scene, { checkpointIndex, rngSeed }),
      // Compatibility envelope; historical snapshots use captureBattleState directly.
      visionSnapshot: structuredClone(scene.visionSnapshot || null),
      pendingVisionSnapshot: structuredClone(scene.pendingVisionSnapshot || null),
      // A prologue chapter's teaching state (spent beats, the guided step): a resume
      // continues the lesson instead of replaying it (PrologueController.onResume).
      prologueState: scene._prologue?.snapshot?.() ?? null,
    };
  }

  /**
   * Restore unit arrays (and unit-scoped battle state) from a checkpoint.
   * Called from beginBattle at the point where fresh spawns would be created
   * — the grid exists, HUD/turn manager do not yet.
   */
  applyUnits(checkpoint) {
    const scene = this.scene;
    scene._combatFx?.reset?.();
    resetBattleIdentities(
      scene,
      checkpoint.nextEntityId,
      BATTLE_UNIT_GROUPS.flatMap((key) => checkpoint[key] || []),
    );
    const restore = (targetArr, list) => {
      for (const data of Array.isArray(list) ? list : []) {
        const unit = normalizeSpecialCharacter(structuredClone(data), scene.gameData?.specialChars);
        // The checkpoint crossed a JSON boundary, which breaks the
        // weapon === inventory[i] identity invariant — relink like fromJSON.
        restoreEquippedReference(unit);
        relinkWeapon(unit);
        registerBattleEntity(scene, unit);
        // Build 9 checkpoints saved after a trade retained hasMoved but had
        // no commitment flag. Conservatively keep that movement spent while
        // preserving the unit's remaining attack/item actions. Explicit flags
        // in new saves remain authoritative (including false after a refresh).
        if (unit._movementCommitted === undefined && unit.faction === 'player') {
          unit._movementCommitted = unit.hasMoved === true && unit.hasActed !== true;
        }
        targetArr.push(unit);
        // A sprite that fails leaves a marker (arrivalGraphic.js): the restore always completes.
        drawArrivalGraphic(scene, unit, 'resumed unit graphic');
        for (const cond of Array.isArray(unit._conditions) ? unit._conditions : []) {
          if (cond?.id) scene._addConditionIcon?.(unit, cond.id);
        }
      }
    };
    restore(scene.playerUnits, checkpoint.playerUnits);
    restore(scene.enemyUnits, checkpoint.enemyUnits);
    restore(scene.npcUnits, checkpoint.npcUnits);
    // Escaped units are off the field: no graphics, but the weapon identity
    // invariant still applies when they rejoin the roster at battle end.
    scene.escapedUnits = (
      Array.isArray(checkpoint.escapedUnits) ? checkpoint.escapedUnits : []
    ).map((data) => {
      const unit = normalizeSpecialCharacter(structuredClone(data), scene.gameData?.specialChars);
      restoreEquippedReference(unit);
      relinkWeapon(unit);
      registerBattleEntity(scene, unit);
      return unit;
    });
    // An enemy-phase checkpoint holds foes that have already acted this phase: they rest
    // dimmed, as they were before the refresh, while the rest of the phase plays out.
    for (const unit of [...scene.playerUnits, ...scene.enemyUnits]) restUnitAppearance(scene, unit);
    scene.nonDeployedUnits = structuredClone(checkpoint.nonDeployedUnits || []);
    for (const unit of scene.nonDeployedUnits) {
      normalizeSpecialCharacter(unit, scene.gameData?.specialChars);
      restoreEquippedReference(unit);
      relinkWeapon(unit);
      registerBattleEntity(scene, unit);
    }
    if (checkpoint.runBattleState && scene.runManager) {
      const domain = checkpoint.runBattleState;
      // This is a rewindable subset, never an arbitrary RunManager assignment.
      if (Array.isArray(domain.convoy?.weapons) && Array.isArray(domain.convoy?.consumables))
        scene.runManager.convoy = structuredClone(domain.convoy);
      if (Array.isArray(domain.accessories))
        scene.runManager.accessories = structuredClone(domain.accessories);
      if (Array.isArray(domain.scrolls)) scene.runManager.scrolls = structuredClone(domain.scrolls);
      if (Number.isFinite(domain.gold) && domain.gold >= 0) scene.runManager.gold = domain.gold;
      if (Number.isInteger(domain.rewardRerollsSpent) && domain.rewardRerollsSpent >= 0)
        scene.runManager.rewardRerollsSpent = domain.rewardRerollsSpent;
    }
    scene.ballistas = (checkpoint.ballistas || []).map((b) => ({ ...b }));
    scene._zombieTombstones = structuredClone(checkpoint.zombieTombstones || []);
    scene.goldEarned = Number(checkpoint.goldEarned) || 0;
    scene._playerDeathsThisBattle = Number(checkpoint.playerDeathsThisBattle) || 0;
    scene._latePressureWarningShown = checkpoint.latePressureWarningShown === true;
    scene.appliedHybridOverrideTurns = new Set(checkpoint.appliedHybridOverrideTurns || []);
    scene._caravanExited = checkpoint.caravanExited === true;
    scene._villageState = checkpoint.villageState ? { ...checkpoint.villageState } : null;
    restoreBattleWorldState(scene, checkpoint);
  }

  /**
   * Final resume step, after the turn manager / AI controller / HUD exist:
   * restore turn position, Vision snapshots, fog memory and the RNG stream,
   * then hand an exhausted player phase to the (deterministic) enemy replay.
   */
  finalizeResume(checkpoint) {
    const scene = this.scene;
    const enemyResume = checkpoint.phase === 'enemy';
    scene.turnManager.currentPhase = enemyResume ? 'enemy' : 'player';
    scene.turnManager.turnNumber = Math.max(1, Math.trunc(checkpoint.turnNumber) || 1);
    if (checkpoint.turnPar !== null && checkpoint.turnPar !== undefined) {
      scene.turnPar = checkpoint.turnPar;
    }
    scene.visionSnapshot = checkpoint.visionSnapshot || null;
    scene.pendingVisionSnapshot = checkpoint.pendingVisionSnapshot || null;
    scene.antiTurtleState = structuredClone(checkpoint.antiTurtleState || {});
    scene.aiController?.setAggressiveMode?.(Boolean(scene.antiTurtleState.aggressiveMode));
    scene.aiController?.setBossEnraged?.(Boolean(scene.antiTurtleState.turnEnrageActive));

    if (scene.grid.fogEnabled && checkpoint.fog) {
      applyGridFogState(scene.grid, checkpoint.fog);
      scene.updateEnemyVisibility();
    }

    if (Number.isFinite(checkpoint.visionBaseSeed))
      scene.visionBaseSeed = checkpoint.visionBaseSeed >>> 0;
    if (checkpoint.rngState) scene.reseedBattleRng(checkpoint.rngSeed, checkpoint.rngState);
    else scene.reseedBattleRng(checkpoint.rngSeed);
    scene._battleDecisionRngState = checkpoint.decisionRngState || checkpoint.rngState || null;
    scene.dangerZoneStale = true;
    scene._pinnedThreats?.invalidate();
    scene.battleState = 'PLAYER_IDLE';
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
    scene.updateVisionHud();
    scene.refreshEndTurnControl();
    // A prologue chapter picks its lesson up where the checkpoint left it.
    scene._prologue?.onResume?.(checkpoint.prologueState || null, {
      turn: scene.turnManager.turnNumber,
      phase: enemyResume ? 'enemy' : 'player',
    });
    // Resuming exactly on a rewind point: free changes from here are detectable.
    const current = scene._battleTimeline?.entries?.find(
      (entry) => entry.id === scene._timelineCurrentEntryId,
    );
    if (current?.destination && checkpoint.phase === 'player')
      scene._rewindFingerprint = rewindFingerprint(scene);
    // The checkpoint just loaded is durable: a unit nothing could draw asks for a reload.
    guardUndrawnUnits(scene, { saved: true });
    if (checkpoint.recoveryKind === 'fatal_pending') {
      resumeFatalDecision(scene, checkpoint);
      return;
    }
    if (enemyResume) {
      scene.battleState = 'ENEMY_PHASE';
      const resume = () => scene.startEnemyPhase({ resume: true });
      const resumeTurn = scene.turnManager.turnNumber;
      if (scene._scheduleSafeDelayedAsync)
        scene._scheduleSafeDelayedAsync(0, 'enemy_phase_resume', resume, {
          phase: 'enemy',
          turn: resumeTurn,
          onError: (err) => scene._recoverEnemyPhaseError?.(resumeTurn, err),
        });
      else return resume();
      return;
    }
    const continuation = readActionContinuation(checkpoint.pendingActionCompletion);
    if (continuation) {
      completeResolvedAction(scene, continuation, { session: this.session });
      return;
    }
    const committed = readCommittedAction(checkpoint.pendingCommittedAction);
    if (committed?.kind === 'area_strike' && scene.resumeCommittedAreaStrike?.(committed)) return;
    if (committed?.kind === 'attack' && scene.resumeCommittedAttack?.(committed)) return;
    try {
      const note = scene._presentationSwitch
        ? scene.grid?.board?.rotated
          ? 'Portrait view.'
          : 'Landscape view.'
        : 'Battle resumed.';
      Promise.resolve(showMinorHint(scene, note, { underScenes: true })).catch(() => {});
    } catch (_) {
      /* cosmetic only */
    }

    // An exhausted phase (every living unit acted or sleeps) hands off to the
    // enemy phase — which replays deterministically under the restored seed.
    const allActed =
      scene.playerUnits.length > 0 &&
      scene.playerUnits.every((u) => u.currentHP <= 0 || u.hasActed === true || isSleeping(u));
    if (allActed) scene.turnManager.endPlayerPhase();
  }

  destroy() {
    this.scene = null;
  }
}
