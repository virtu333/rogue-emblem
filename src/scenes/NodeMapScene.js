import { specialCharacterEntries } from '../engine/SpecialCharacterDialogue.js';
import { startDeferredAssetWarmup } from '../utils/assetWarmup.js';
import { PendingRewardController } from '../ui/PendingRewardController.js';
import { resumeBossRecruit } from '../ui/BossRecruitResume.js';
import { resumeLordArrival } from '../ui/LordArrivalResume.js';
import { EarnedBlessingPick } from '../ui/EarnedBlessingPick.js';
import { saveServiceRun } from '../ui/serviceSave.js';
import { descentFlavorLines } from '../ui/loomModel.js';
import {
  actBossPickDue,
  earnedPickOwed,
  prepareEarnedBlessingPick,
} from '../engine/EarnedBlessings.js';
import { CampaignMapOverlay } from '../ui/CampaignMapOverlay.js';
import { NodeMapMenu } from '../ui/NodeMapMenu.js';
import { hasDOMHost } from '../utils/domUI.js';
import { getHPBarColor, UI_PALETTE, UI_HEX, applyTextResolution } from '../utils/uiStyles.js';
import { routeMobileAction } from '../utils/overlayStack.js';
import { inputHint } from '../utils/inputHint.js';
// NodeMapScene — Visual node map with navigation + roster display

import Phaser from 'phaser';
import {
  RunManager,
  saveRun,
  clearSavedRun,
  settleAndPersistEndRun,
  endRunPayoutPending,
  isRunSaveCurrent,
} from '../engine/RunManager.js';
import { ACT_CONFIG, NODE_TYPES, SAFE_BOTTOM_Y } from '../utils/constants.js';
import { getDisplayLevel } from '../engine/UnitManager.js';
import { PauseOverlay } from '../ui/PauseOverlay.js';
import { routeRedrawPauseEntry } from '../ui/RouteRedrawController.js';
import { SettingsOverlay } from '../ui/SettingsOverlay.js';
import { RosterOverlay } from '../ui/RosterOverlay.js';
import { DialogueOverlay } from '../ui/DialogueOverlay.js';
import { MUSIC, getMusicKey, pickTrack } from '../utils/musicConfig.js';
import { pushRunSave, deleteRunSave } from '../cloud/CloudSync.js';
import { showImportantHint, showMinorHint } from '../ui/HintDisplay.js';
import { describeActStartGrants } from '../engine/ActStartNotice.js';
import { DEBUG_MODE } from '../utils/debugMode.js';
import { DebugOverlay } from '../ui/DebugOverlay.js';
import {
  transitionToScene,
  transitionToSceneWithBlockedRetry,
  TRANSITION_REASONS,
  TRANSITION_RESULTS,
} from '../utils/SceneRouter.js';
import { resetTransitionLocks } from '../utils/sceneLoader.js';
import { markStartup } from '../utils/startupTelemetry.js';
import { reportAsyncError } from '../utils/errorReporter.js';
import { showTransitionRecoveryPrompt } from '../ui/TransitionRecoveryPrompt.js';
import { consumeEscEvent, isEscConsumed } from '../utils/escPriority.js';
import { hasOpenOverlay } from '../utils/overlayStack.js';
import { ensureAudioUnlocked } from '../utils/audioUnlock.js';
import { isTouchPointer } from '../utils/runtimeFlags.js';
import { ChurchController } from '../ui/ChurchController.js';
import { EventController, eventPageOwed } from '../ui/EventController.js';
import { ContractSettlementController } from '../ui/ContractSettlementController.js';
import { contractRewardOwedAt } from '../engine/Contracts.js';
import { paramsObjectiveKind } from '../engine/ObjectivePreview.js';
import { eventSpoilsOwed, getPendingEventSettlement } from '../engine/EventCommands.js';
import { pauseBurdenEntries } from '../ui/eventMenuModel.js';
import { heldBlessingEntries } from '../ui/heldBlessingsModel.js';
import { ShopController } from '../ui/ShopController.js';
import { adaptDialogueEntries } from '../engine/DialogueCast.js';
import { recordRunLordsMet } from '../engine/LordsMet.js';
import { recordRunDiscoveries } from '../engine/CompendiumDiscovery.js';
import { recordRunAchievements } from '../engine/AchievementFacts.js';
import { buildNarrativeContext, selectDialogueEntries } from '../engine/NarrativeDirector.js';
import { NodeMapCursorController } from '../ui/NodeMapCursorController.js';
import { InputAction } from '../utils/InputActions.js';
import { pushInputScope, popInputScope } from '../utils/inputFocus.js';
import { registerSaveFlusher } from '../utils/saveLifecycle.js';
import {
  trackSceneTimer,
  clearTrackedSceneTimer,
  clearAllSceneTimers,
} from '../utils/sceneTimers.js';
import { UI_DEPTHS } from '../utils/uiDepths.js';
import { CeremonyController } from '../ui/CeremonyController.js';
import { isPrologueRun } from '../engine/ScriptedBattle.js';
import { firstRunAfterPrologue, prologueJoinedKeys } from '../engine/Prologue.js';
import { finishPrologue, offerSkipRetry } from '../ui/PrologueEnding.js';
import { PROLOGUE_FIRST_RUN_ROUTE_NOTE, PROLOGUE_FORK_NOTE } from '../data/prologueContent.js';
import { arriveAtPrologueNode } from '../ui/PrologueArrival.js';
import { unarmedDeparture } from '../engine/PrologueDeparture.js';
import { confirmPrologueDeparture } from '../ui/PrologueDepartureWarning.js';
import { canShowRunNote, eclipseNoteDue, markNoteSeen } from '../ui/guidanceGate.js';
import { guidanceText } from '../engine/Guidance.js';
import { isFinaleBossNode } from '../engine/Descent.js';

// Maps runManager.currentAct → the meta milestone recorded on node-map entry,
// which the Compendium Foes tab reads to gate each act's boss.
const ACT_REACHED_MILESTONE = {
  act1: 'reachedAct1',
  act2: 'reachedAct2',
  act3: 'reachedAct3',
  act4: 'reachedAct4',
  finalBoss: 'reachedFinalBoss',
};

// Layout constants
const MAP_TOP = 60;
const MAP_BOTTOM = 382;
const MAP_LEFT = 80;
const MAP_RIGHT = 560;
const ROSTER_Y = SAFE_BOTTOM_Y;
const NODE_SIZE = 24;

// Colors
const COLOR_BATTLE = UI_HEX.dangerLine;
const COLOR_BOSS = UI_HEX.dangerLine;
const COLOR_SHOP = UI_HEX.accent;
const COLOR_RUINS = UI_HEX.lineStrong;
const COLOR_RECRUIT = UI_HEX.hpHigh;
const COLOR_CHURCH = UI_HEX.lineStrong; // Light gray
const COLOR_COLOSSEUM = 0x9966cc; // Purple
const COLOR_EVENT = 0x66aacc; // Cool blue: a "?" room
const COLOR_ELITE = 0xcc5500; // Dark orange for elite seize battles
const COLOR_COMPLETED = UI_HEX.line;
const COLOR_AVAILABLE = UI_HEX.accent;
const COLOR_EDGE = UI_HEX.lineStrong;
const COLOR_EDGE_ACTIVE = UI_HEX.accent;
// Aura effects for special node types
const AURA_ELITE_COLOR = 0xcc2222;
const AURA_ELITE_RADIUS = 26;
const AURA_ELITE_ALPHA = [0.26, 0.62]; // [min, max] breathing range
const AURA_ELITE_DURATION = 900; // faster = menacing
const AURA_CHURCH_COLOR = 0xfff2d0; // warm, slightly whiter gold
const AURA_CHURCH_RADIUS = 28;
const AURA_CHURCH_ALPHA = [0.2, 0.55];
const AURA_CHURCH_DURATION = 1200; // slower = calming
const AURA_LOCKED_ALPHA_SCALE = 0.85; // visible but dim for locked nodes
const AURA_DEPTH = -1; // below nodes and edges
const NODE_DEPTH = 1; // keep nodes above aura layer
// (shared with the extracted overlay controllers).

function beginSceneLifecycle(scene) {
  const nextGeneration =
    (Number.isInteger(scene?._sceneLifecycleGeneration) ? scene._sceneLifecycleGeneration : 0) + 1;
  scene._sceneLifecycleGeneration = nextGeneration;
  scene._sceneShuttingDown = false;
  scene._sceneShutdownCleanedUp = false;
  scene._sceneTimers = new Set();
  return nextGeneration;
}

function isSceneLifecycleActive(scene, generation = scene?._sceneLifecycleGeneration) {
  if (!scene || scene._sceneShuttingDown) return false;
  const currentGeneration = Number.isInteger(scene._sceneLifecycleGeneration)
    ? scene._sceneLifecycleGeneration
    : null;
  if (
    Number.isInteger(generation) &&
    Number.isInteger(currentGeneration) &&
    generation !== currentGeneration
  ) {
    return false;
  }
  return true;
}

// Scene timer tracking helpers now live in ../utils/sceneTimers.js (shared
// with the extracted overlay controllers).

const NODE_ICONS = {
  [NODE_TYPES.BATTLE]: '\u2694', // ⚔
  [NODE_TYPES.BOSS]: '\u2620', // ☠
  [NODE_TYPES.SHOP]: '$',
  [NODE_TYPES.RUINS]: '\u2302', // ⌂
  [NODE_TYPES.RECRUIT]: '!',
  [NODE_TYPES.CHURCH]: '\u271D', // ✝
  [NODE_TYPES.COLOSSEUM]: '\u039B', // Λ
  [NODE_TYPES.EVENT]: '?',
};

const NODE_COLORS = {
  [NODE_TYPES.BATTLE]: COLOR_BATTLE,
  [NODE_TYPES.BOSS]: COLOR_BOSS,
  [NODE_TYPES.SHOP]: COLOR_SHOP,
  [NODE_TYPES.RUINS]: COLOR_RUINS,
  [NODE_TYPES.RECRUIT]: COLOR_RECRUIT,
  [NODE_TYPES.CHURCH]: COLOR_CHURCH,
  [NODE_TYPES.COLOSSEUM]: COLOR_COLOSSEUM,
  [NODE_TYPES.EVENT]: COLOR_EVENT,
};

export class NodeMapScene extends Phaser.Scene {
  constructor() {
    super('NodeMap');
  }

  isDevToolsEnabled() {
    return DEBUG_MODE || this.registry.get('devToolsEnabled') === true;
  }

  init(data) {
    this.gameData = data.gameData || data;
    this.isTransitioning = false;
    this.isSceneReady = false;
    this.battleLaunchInFlight = false;
    this._pendingNodeSelection = null;
    // A prologue arrival or departure choice left open by a scene that shut down must
    // not hold the next visit's travel (the scene object is reused).
    this._prologueArrivalBusy = false;
    this._prologueDepartureBusy = false;
    // Set only when the first-run fast path routed here (skipping Home Base /
    // Difficulty / Blessing). Used to show the one-time onboarding hint below.
    this._isFirstRunFastPath = data.firstRun === true;
    const selectedDifficulty =
      data.difficultyId || this.registry.get('selectedDifficulty') || 'normal';
    if (data.runManager) {
      this.runManager = data.runManager;
      this.registry.set('selectedDifficulty', this.runManager.difficultyId || selectedDifficulty);
    } else {
      console.warn(
        'NodeMapScene: no runManager provided, creating fallback (should not happen in normal flow)',
      );
      const meta = this.registry.get('meta');
      const metaEffects = meta
        ? meta.getActiveEffects({
            weaponArtCatalog: this.gameData?.weaponArts?.arts || [],
          })
        : null;
      this.runManager = new RunManager(this.gameData, metaEffects);
      this.runManager.startRun({ difficultyId: selectedDifficulty });
      this.registry.set('selectedDifficulty', this.runManager.difficultyId);
    }
  }

  create() {
    this._pendingRewards = null;
    this._bossRecruitResume = null;
    this._earnedPick = null;
    const lifecycleGeneration = beginSceneLifecycle(this);
    this._promotionChoicePanelOpen = 0;

    const audio = this.registry.get('audio');
    if (audio) {
      // Fire and forget; scene readiness gate below prevents early-click races.
      void audio.playMusic(getMusicKey('nodeMap', this.runManager.currentAct), this);
    }
    // Picks up the deferred assets if the title was left before they had loaded.
    startDeferredAssetWarmup(this, { resumeOnly: true });

    this._bindInputHandlers();
    // Gamepad: a cursor over the available nodes, registered on the input-focus
    // stack. Refreshed by drawMap (which wipes children each redraw).
    this._nodeCursor = new NodeMapCursorController(this);
    this._onInputActionBound = (action, payload) => this._onInputAction(action, payload);
    pushInputScope(this, this._onInputActionBound);
    this.events.once('shutdown', () => this._onSceneShutdown());

    // Auto-save on every node map entry
    this.persistRunSave();
    // Every lord in this run has joined the army: a new run's pair, a loaded save's.
    recordRunLordsMet(this.registry.get('meta'), this.runManager);
    // Page hidden / app backgrounded: save the route state as it stands.
    this._unregisterSaveFlusher?.();
    this._unregisterSaveFlusher = registerSaveFlusher('NodeMap', () =>
      this._flushRunForLifecycle(),
    );

    // Record the act reached for Compendium foe-gating (idempotent, real-time).
    this._recordActReachedMilestone();

    this.pauseOverlay = null;
    this.settingsOverlay = null;
    this.rosterOverlay = null;
    this.nodeMapTransitionRecovery = null;
    this.dialogueOverlay = new DialogueOverlay(this);
    this._storyDialogueActive = false;
    this._touchTapDown = null;
    this._pointerGesture = null;
    this._touchTooltipPointer = null;
    this._tapMoveThreshold = 12;
    this._touchScrollDrag = null;
    this._shopViewingMap = false;
    this._churchViewingMap = false;
    this._shopViewingRoster = false;
    this._churchViewingRoster = false;
    this._shopOriginalSlotCount = 0;
    this._currentShopHasAmbushDiscount = false;
    this._currentShopIsRuins = false;
    this._currentShopIsCaravan = false;

    // Debug overlay (dev-only)
    if (this.isDevToolsEnabled()) {
      this.debugOverlay = new DebugOverlay(this);
      this._bindDebugToggleHandler();
    }

    // The prologue run's first chapter opens at once: its route map is first shown
    // once that chapter is won (§4). A continue that reverted P1 to its entry lands
    // here with nothing walked and re-opens it the same way.
    if (this._launchPrologueOpening(lifecycleGeneration)) return;
    this._openRouteMap(lifecycleGeneration);
  }

  /**
   * Draw the route map and make it ready: the entry every visit takes, and the one a
   * prologue opening falls back to when its first chapter could not be entered.
   */
  _openRouteMap(lifecycleGeneration = this._sceneLifecycleGeneration) {
    this.isSceneReady = false;
    this.drawMap();
    this.input.enabled = false;
    void this.finalizeSceneReady(lifecycleGeneration).then(() => {
      if (
        this.isSceneReady &&
        this.scene?.isActive?.() &&
        this.runManager.isActComplete() &&
        !this.runManager.pendingBattleReward
      )
        this.checkActComplete();
    });

    const hints = this.registry.get('hints');
    // The prologue's first fork (row 2): its own route-preview lesson, once per slot.
    const prologueFork =
      isPrologueRun(this.runManager) &&
      (this.runManager.getAvailableNodes?.() || []).length > 1 &&
      Boolean(hints && !hints.hasSeen?.('prologue_fork'));
    this._pendingNodeMapHints = {
      showPrologueFork: prologueFork,
      // First-run onboarding: only when the fast path routed here, told once.
      showFirstRun: Boolean(this._isFirstRunFastPath && hints?.shouldShow('firstrun_onboarding')),
      showIntro: Boolean(hints?.shouldShow('nodemap_intro')),
      // Between-battle preparation (§7): the first route map after a battle that left
      // someone below half HP, in a real run.
      prepareFor: this._preparationNoteUnit(),
    };
  }

  _bindInputHandlers() {
    const input = this.input;
    const keyboard = input?.keyboard;

    // Idempotent unbind to avoid stacked listeners across scene lifecycles.
    this._unbindInputHandlers();

    this._onEsc = (event) => {
      if (event?.repeat) return;
      if (isEscConsumed(this, event)) return;
      // A stacked overlay (help, promotion choice, …) owns ESC while open.
      if (hasOpenOverlay(this)) return;
      if (this._storyDialogueActive || this.dialogueOverlay?.visible) return;
      if ((Number(this._promotionChoicePanelOpen) || 0) > 0) return;
      const handled = this.requestCancel();
      if (handled) consumeEscEvent(this, event);
    };
    this._onPointerDown = (pointer, gameObjects = []) => {
      if (this._storyDialogueActive || this.dialogueOverlay?.visible) return;
      // The original hit list survives a button hiding/destroying itself on down.
      // Remember ownership until release instead of hit-testing replacement UI.
      this._pointerGesture = { pointer, owned: gameObjects.length > 0 };
      this._touchTapDown = { x: pointer.x, y: pointer.y };
      this.onPointerDown(pointer);
    };
    this._onPointerUp = (pointer) => this.onPointerUp(pointer);

    if (keyboard?.on) keyboard.on('keydown-ESC', this._onEsc);
    if (input?.on) {
      input.on('pointerdown', this._onPointerDown);
      input.on('pointerup', this._onPointerUp);
      this._onPointerUpOutside = (pointer) => this.onPointerUpOutside(pointer);
      input.on('pointerupoutside', this._onPointerUpOutside);
    }
  }

  _bindDebugToggleHandler() {
    if (!this.isDevToolsEnabled()) return;
    const keyboard = this.input?.keyboard;
    if (!keyboard?.addKey) return;

    this._unbindDebugToggleHandler();
    this._debugToggleKey = keyboard.addKey(192);
    this._onDebugToggle = () => {
      if (this.shopOverlay || this.rosterOverlay?.visible) return;
      this.debugOverlay?.toggle?.();
    };
    if (this._debugToggleKey?.on) this._debugToggleKey.on('down', this._onDebugToggle);
  }

  _unbindDebugToggleHandler() {
    if (this._debugToggleKey?.off && this._onDebugToggle) {
      this._debugToggleKey.off('down', this._onDebugToggle);
    }
    this._debugToggleKey = null;
    this._onDebugToggle = null;
  }

  _unbindInputHandlers() {
    const input = this.input;
    const keyboard = input?.keyboard;
    if (keyboard?.off && this._onEsc) keyboard.off('keydown-ESC', this._onEsc);
    this._unbindDebugToggleHandler?.();
    if (input?.off) {
      if (this._onPointerDown) input.off('pointerdown', this._onPointerDown);
      if (this._onPointerUp) input.off('pointerup', this._onPointerUp);
      if (this._onPointerUpOutside) input.off('pointerupoutside', this._onPointerUpOutside);
    }
  }

  _onSceneShutdown() {
    if (this._sceneShutdownCleanedUp) return;
    this._sceneShutdownCleanedUp = true;
    this._sceneShuttingDown = true;
    this._unregisterSaveFlusher?.();
    this._unregisterSaveFlusher = null;
    this._pendingRewards?.destroy();
    this._pendingRewards = null;
    this._bossRecruitResume?._cleanup?.();
    this._bossRecruitResume = null;
    this._earnedPick?.destroy();
    this._earnedPick = null;

    const audio = this.registry.get('audio');
    if (audio) audio.releaseMusic(this, 0);
    if (typeof this.sound?.stopByKey === 'function') this.sound.stopByKey('sfx_levelup');
    clearAllSceneTimers(this);
    this._pendingNodeMapHints = null;
    this._storyDialogueActive = false;
    this._promotionChoicePanelOpen = 0;
    this._ceremonies?.destroy();
    this._ceremonies = null;

    this._churchMessageTimer = null;
    this._churchFlavorTimer = null;
    this._transientMessageTimer = null;

    if (this.pauseOverlay?.visible) this.pauseOverlay.hide?.();
    this.pauseOverlay = null;
    if (this.settingsOverlay?.visible) this.settingsOverlay.hide?.();
    this.settingsOverlay = null;
    if (this.rosterOverlay?.visible) this.rosterOverlay.hide?.();
    this.rosterOverlay = null;
    if (this.debugOverlay?.visible) this.debugOverlay.hide?.();
    this.debugOverlay = null;

    if (this.shopOverlay && typeof this.closeShopOverlay === 'function') {
      this.closeShopOverlay();
    }
    if (this.churchOverlay && typeof this.closeChurchOverlay === 'function') {
      this.closeChurchOverlay();
    }
    if (this.eventOverlay && typeof this.closeEventOverlay === 'function') {
      this.closeEventOverlay();
    }
    if (this.colosseumOverlay) {
      this.colosseumOverlay.hide?.();
      this.colosseumOverlay = null;
    }
    if (this.transientMessage) {
      this.transientMessage.destroy();
      this.transientMessage = null;
    }
    if (this.churchMessage) {
      this.churchMessage.destroy();
      this.churchMessage = null;
    }
    if (this.nodeTooltip) {
      this.nodeTooltip.destroy();
      this.nodeTooltip = null;
    }

    if (this.dialogueOverlay) {
      this.dialogueOverlay.destroy();
      this.dialogueOverlay = null;
    }
    this._pendingNodeSelection = null;
    if (this._churchController) {
      this._churchController.destroy();
      this._churchController = null;
    }
    if (this._shopController) {
      this._shopController.destroy();
      this._shopController = null;
    }
    if (this._eventController) {
      this._eventController.destroy();
      this._eventController = null;
    }
    if (this._contractController) {
      this._contractController.destroy();
      this._contractController = null;
    }
    this._unbindInputHandlers();
    popInputScope(this);
    this._onInputActionBound = null;
    if (this._nodeCursor) {
      this._nodeCursor.destroy();
      this._nodeCursor = null;
    }
    if (this.isMobileInput && this._mobileHandlers) {
      const ge = this.game.events;
      for (const [action, handler] of Object.entries(this._mobileHandlers)) {
        ge.off(`mobile:${action}`, handler);
      }
      ge.emit('mobile:setContext', { context: 'none', resetStack: true });
      this._mobileHandlers = null;
    }
  }

  /**
   * The prologue run before its first chapter is won: open that chapter without
   * drawing the map. Returns true when the launch started.
   */
  _launchPrologueOpening(lifecycleGeneration = this._sceneLifecycleGeneration) {
    const rm = this.runManager;
    if (!isPrologueRun(rm) || rm.currentNodeId || rm.pendingBattleReward) return false;
    if (rm.isActComplete() || rm.battleInProgress) return false;
    const node = rm.getAvailableNodes?.()?.find((n) => n?.battleParams?.prologueChapter);
    if (!node) return false;
    this.battleLaunchInFlight = true;
    this.isTransitioning = true;
    this.isSceneReady = false;
    if (this.input) this.input.enabled = false;
    void Promise.resolve(this.handleBattle(node, lifecycleGeneration))
      .then((launched) => {
        if (launched !== false || !isSceneLifecycleActive(this, lifecycleGeneration)) return;
        // The chapter never opened and no map was drawn behind it: show the route map
        // the way any entry does, the chapter's node there to try again.
        this._openRouteMap(lifecycleGeneration);
        this.showTransientMessage('Failed to enter battle. Please try again.', UI_PALETTE.bad);
      })
      .catch((err) => reportAsyncError('NodeMap-prologue-opening', err));
    return true;
  }

  async finalizeSceneReady(lifecycleGeneration = this._sceneLifecycleGeneration) {
    try {
      // Give audio a short unlock window before we accept battle-node interactions.
      await ensureAudioUnlocked(this);
    } catch (_) {}
    if (!isSceneLifecycleActive(this, lifecycleGeneration)) return;
    if (this.input) this.input.enabled = true;

    try {
      if (this.sys?.isActive?.() !== false) {
        if (this.runManager && !this.runManager.hasShownDialogue('runStart')) {
          // Two composed beats: the seer's vision (varies by how the last
          // run ended) followed by the commander's voice line.
          const ctx = buildNarrativeContext({
            meta: this.registry.get('meta'),
            runManager: this.runManager,
          });
          const visionEntries =
            selectDialogueEntries(this.gameData?.dialogue?.actTransitions?.runStart, ctx) || [];
          const voiceEntries =
            selectDialogueEntries(
              this.gameData?.dialogue?.actTransitions?.runStartCommander,
              ctx,
            ) || [];
          const veteran = this.runManager.roster?.find((unit) => unit.specialCharId);
          // A veteran the prologue already brought in (its joins, by the chapters
          // this slot won) needs no introduction in the first real run after it (the
          // run being played counts, as the cold open's maxRunsStarted reads it);
          // every later run introduces him as before.
          const introduced = firstRunAfterPrologue(ctx)
            ? prologueJoinedKeys(
                this.gameData?.prologue,
                this.registry.get('meta')?.getPrologue?.()?.chaptersCompleted || [],
              )
            : new Set();
          const entries = [
            ...visionEntries,
            ...voiceEntries,
            ...(veteran && introduced.has(veteran.specialCharId)
              ? []
              : specialCharacterEntries(this.gameData, veteran, 'intro')),
          ];
          if (
            Array.isArray(entries) &&
            entries.length > 0 &&
            this.dialogueOverlay &&
            isSceneLifecycleActive(this, lifecycleGeneration)
          ) {
            this._storyDialogueActive = true;
            this.runManager.markDialogueShown('runStart');
            // The commander's pool rotates by what this save has heard (NarrativeDirector).
            this.registry
              .get('meta')
              ?.recordLinesPlayed?.(entries.map((e) => e?.lineKey).filter(Boolean));
            this.persistRunSave();
            // The run opens on its act title (once: after the run-start mark).
            const actCard = hasDOMHost()
              ? (this._ceremonies ||= new CeremonyController(this)).showActCard({
                  actId: this.runManager.currentAct,
                  withLines: true,
                })
              : null;
            try {
              await this.dialogueOverlay.showSequence(
                adaptDialogueEntries(entries, this.runManager.getStartingLordNames?.()),
                { category: 'runStart', key: 'runStart' },
              );
              // Lines read over the title already gave it its time (it fades
              // out on its own); a sequence skipped as seen leaves the title to
              // hold, skippable, on its own.
              if (actCard && isSceneLifecycleActive(this, lifecycleGeneration)) {
                if (this.dialogueOverlay?.lastSequenceSkippedAsSeen) await actCard.finish();
                else void actCard.close();
              } else actCard?.destroy();
            } catch (err) {
              actCard?.destroy();
              throw err;
            } finally {
              if (isSceneLifecycleActive(this, lifecycleGeneration)) {
                this._storyDialogueActive = false;
              }
            }
          }
        }

        if (this.sys?.isActive?.() !== false && isSceneLifecycleActive(this, lifecycleGeneration)) {
          await this._showPendingNodeMapHints(lifecycleGeneration);
        } else {
          if (!this._sceneShuttingDown) {
            console.warn('[NodeMapScene] Scene inactive after dialogue - skipping hints');
          }
        }
      } else {
        if (!this._sceneShuttingDown) {
          console.warn(
            '[NodeMapScene] Scene inactive during finalizeSceneReady - skipping dialogue/hints',
          );
        }
      }
    } catch (err) {
      reportAsyncError('NodeMap-finalize-ready', err);
    } finally {
      if (isSceneLifecycleActive(this, lifecycleGeneration)) {
        this.isSceneReady = true;
        const consumedPendingSelection = this._consumePendingNodeSelection?.() === true;
        if (!consumedPendingSelection) {
          const openedAmbushShop = this._maybeOpenPendingAmbushShop?.(lifecycleGeneration) === true;
          // A won event battle's spoils (after the loot screen's choices, which come first).
          const openedEvent =
            !openedAmbushShop &&
            this._maybeOpenPendingEventSettlement?.(lifecycleGeneration) === true;
          // A contract reward earned and not delivered holds the party at its battle node.
          const openedContract =
            !openedAmbushShop &&
            !openedEvent &&
            this._maybeOpenPendingContractSettlement?.(lifecycleGeneration) === true;
          // An earned-blessing pick still owed (a reload between a boss and its pick, or one
          // left from an earlier act): after the pages above, before the caravan's shop.
          const openedPick =
            !openedAmbushShop &&
            !openedEvent &&
            !openedContract &&
            this._maybeOpenEarnedPick?.(lifecycleGeneration) === true;
          if (!openedAmbushShop && !openedEvent && !openedContract && !openedPick) {
            this._maybeOpenPendingCaravanShop?.(lifecycleGeneration);
          }
        }
      }
    }
  }

  async _showPendingNodeMapHints(lifecycleGeneration = this._sceneLifecycleGeneration) {
    if (!isSceneLifecycleActive(this, lifecycleGeneration)) return;
    // What a blessing paid as this act began (Advance Pay, Quartermaster Cache): one line,
    // queued ahead of any hint below.
    const paidAtActStart = describeActStartGrants(this.runManager?.takeActStartNotice?.());
    if (paidAtActStart) void showMinorHint(this, paidAtActStart);
    const pending = this._pendingNodeMapHints;
    this._pendingNodeMapHints = null;
    if (!pending) return;
    if (pending.showPrologueFork && this.registry.get('hints')?.shouldShow('prologue_fork')) {
      void showMinorHint(this, PROLOGUE_FORK_NOTE);
      return;
    }
    if (pending.showFirstRun || pending.showIntro) {
      // After the prologue, Home Base is already known (its grant was spent there).
      const afterPrologue = this.registry.get('meta')?.getPrologueState?.() === 'complete';
      void showMinorHint(
        this,
        pending.showFirstRun
          ? afterPrologue
            ? PROLOGUE_FIRST_RUN_ROUTE_NOTE
            : 'Your first run begins here. Home Base upgrades, difficulty and blessings unlock after it ends. Tap a node to preview; Travel commits.'
          : 'Tap any node to preview it. Travel enters a connected available node. Inspect service nodes to see what this route offers.',
      );
    } else if (pending.prepareFor && canShowRunNote(this, 'guide_prepare')) {
      markNoteSeen(this, 'guide_prepare');
      void showMinorHint(this, guidanceText('guide_prepare', { hurt: pending.prepareFor }));
    } else if (eclipseNoteDue(this)) {
      markNoteSeen(this, 'guide_first_shadow');
      void showMinorHint(this, guidanceText('guide_first_shadow'));
    }
  }

  /**
   * The unit the between-battle preparation note names: after a real run's battle, the
   * most hurt roster unit below half HP (null when nobody is, or in the prologue run).
   */
  _preparationNoteUnit() {
    const rm = this.runManager;
    if (!rm || isPrologueRun(rm) || !(rm.completedBattles >= 1)) return null;
    let worst = null;
    for (const unit of rm.roster || []) {
      const max = Number(unit?.stats?.HP) || 0;
      if (!(max > 0) || !(unit.currentHP * 2 < max)) continue;
      if (!worst || unit.currentHP / max < worst.currentHP / worst.stats.HP) worst = unit;
    }
    return worst ? { name: worst.name } : null;
  }

  _maybeOpenPendingAmbushShop(lifecycleGeneration = this._sceneLifecycleGeneration) {
    if (!isSceneLifecycleActive(this, lifecycleGeneration)) return false;
    if (this.sys?.isActive?.() === false) return false;
    if (!this.isSceneReady) return false;
    if (this._storyDialogueActive || this.dialogueOverlay?.visible) return false;
    if (this.isTransitioning || this.battleLaunchInFlight) return false;
    if (
      this.shopOverlay ||
      this.churchOverlay ||
      this.eventOverlay ||
      this._earnedPick ||
      this._pendingRewards ||
      this._bossRecruitResume ||
      this.rosterOverlay?.visible ||
      this.pauseOverlay?.visible ||
      this.settingsOverlay?.visible
    ) {
      return false;
    }

    const rm = this.runManager;
    // The battle's own rewards come first (its loot choices, a boss recruit, a lord's
    // arrival): left open by "View map" or a reload, they are claimed before the freed
    // village trades (PendingRewardController's onComplete opens it then).
    if (!rm || rm.pendingBattleReward || rm.pendingBossRecruit || rm.pendingThirdLord) return false;
    const pendingNode = rm.getAmbushPendingNode?.();
    if (!pendingNode?.id) return false;

    const node = this.runManager?.nodeMap?.nodes?.find((entry) => entry?.id === pendingNode.id);
    if (!node || node.type !== NODE_TYPES.SHOP) return false;

    const currentNodeId = this.runManager?.currentNodeId;
    if (!currentNodeId || currentNodeId !== node.id) return false;

    if (typeof this.handleShop !== 'function') return false;
    this.handleShop(node, { ambushDiscount: true, pendingAmbush: true });
    return true;
  }

  /**
   * A won event battle owes its spoils (EventCommands.completeEventBattle): back on the
   * route map they are applied once and the victory page opens, like the ambush shop's
   * round trip. Waits for the loot screen's choices (the bags may fill there), and for
   * any story beat or overlay still open.
   */
  _maybeOpenPendingEventSettlement(lifecycleGeneration = this._sceneLifecycleGeneration) {
    if (!isSceneLifecycleActive(this, lifecycleGeneration)) return false;
    if (this.sys?.isActive?.() === false) return false;
    if (!this.isSceneReady) return false;
    if (this._storyDialogueActive || this.dialogueOverlay?.visible) return false;
    if (this.isTransitioning || this.battleLaunchInFlight) return false;
    if (
      this.shopOverlay ||
      this.churchOverlay ||
      this.eventOverlay ||
      this.rosterOverlay?.visible ||
      this.pauseOverlay?.visible ||
      this.settingsOverlay?.visible
    ) {
      return false;
    }
    const rm = this.runManager;
    if (!rm || rm.pendingBattleReward || rm.pendingBossRecruit || rm.pendingThirdLord) return false;
    // The spoils still owed, or a victory page left open by a refresh (Continue closes it).
    const current = rm.nodeMap?.nodes?.find((entry) => entry?.id === rm.currentNodeId);
    const nodeId =
      getPendingEventSettlement(rm) ||
      (current?.type === NODE_TYPES.EVENT && current.completed && eventPageOwed(rm, current.id)
        ? current.id
        : null);
    if (!nodeId) return false;
    const node = rm.nodeMap?.nodes?.find((entry) => entry?.id === nodeId);
    if (!node || node.type !== NODE_TYPES.EVENT) return false;
    // The route map opening it by itself: a settlement the player just closed is not forced back.
    return this.handleEvent(node, { auto: true }) === true;
  }

  /**
   * A kept contract's reward is earned and not yet delivered (engine/ContractSettlement.js): the
   * party is held at the battle node that earned it, and back on the route map its page opens
   * (Claim / Roster / Back to map / Give up). Like the event spoils it waits for the loot
   * screen's choices (the bags may fill there) and for any story beat or overlay still open, and
   * an event node's own spoils page comes first. Only the held node opens by itself: a settlement
   * left over in a later act (or a penalty) is opened from the contract chip.
   */
  _maybeOpenPendingContractSettlement(lifecycleGeneration = this._sceneLifecycleGeneration) {
    if (!isSceneLifecycleActive(this, lifecycleGeneration)) return false;
    if (this.sys?.isActive?.() === false) return false;
    if (!this.isSceneReady) return false;
    if (this._storyDialogueActive || this.dialogueOverlay?.visible) return false;
    if (this.isTransitioning || this.battleLaunchInFlight) return false;
    if (
      this.shopOverlay ||
      this.churchOverlay ||
      this.eventOverlay ||
      this.rosterOverlay?.visible ||
      this.pauseOverlay?.visible ||
      this.settingsOverlay?.visible
    ) {
      return false;
    }
    const rm = this.runManager;
    if (!rm || rm.pendingBattleReward || rm.pendingBossRecruit || rm.pendingThirdLord) return false;
    const current = rm.nodeMap?.nodes?.find((entry) => entry?.id === rm.currentNodeId);
    if (!current || !contractRewardOwedAt(rm, current)) return false;
    if (this._contractOwnerBusy(current)) return false;
    return this.handleContractSettlement({ auto: true }) === true;
  }

  /**
   * The earned-blessing pick the run still owes (engine/EarnedBlessings.js; EarnedBlessingPick):
   * single-flight (an open pick is never opened twice, whichever caller comes first). It waits
   * for the boss's rewards, recruit and lord, an event's own page, a contract reward owed where
   * the party stands and any story beat or overlay; once taken or skipped (saved first) the act completes through
   * checkActComplete, or, for a pick left from an earlier act, the map carries on.
   * @returns {boolean} true when the pick is open (now or already)
   */
  _maybeOpenEarnedPick(lifecycleGeneration = this._sceneLifecycleGeneration) {
    if (this._earnedPick) return true;
    if (!isSceneLifecycleActive(this, lifecycleGeneration)) return false;
    if (this.sys?.isActive?.() === false) return false;
    if (!this.isSceneReady) return false;
    if (this._storyDialogueActive || this.dialogueOverlay?.visible) return false;
    if (this.isTransitioning || this.battleLaunchInFlight) return false;
    if (
      this.shopOverlay ||
      this.churchOverlay ||
      this.eventOverlay ||
      this.colosseumOverlay?.visible ||
      this._colosseumLoading ||
      this._pendingRewards ||
      this._bossRecruitResume ||
      this.rosterOverlay?.visible ||
      this.pauseOverlay?.visible ||
      this.settingsOverlay?.visible
    ) {
      return false;
    }
    const rm = this.runManager;
    if (!rm || rm.pendingBattleReward || rm.pendingBossRecruit || rm.pendingThirdLord) return false;
    // A finished run settles (RunComplete); a pick has nothing left to belong to.
    if (rm.isRunComplete?.()) return false;
    const current = rm.nodeMap?.nodes?.find((entry) => entry?.id === rm.currentNodeId);
    if (current && contractRewardOwedAt(rm, current)) return false;
    // An event's own page (the spoils it owes, or its victory page) comes first too: the route
    // map's order is events, the contract, the pick, then the caravan.
    if (
      getPendingEventSettlement(rm) ||
      (current?.type === NODE_TYPES.EVENT && current.completed && eventPageOwed(rm, current.id))
    )
      return false;
    const entry = earnedPickOwed(rm);
    if (!entry) return false;
    const pick = new EarnedBlessingPick(this, {
      run: rm,
      entry,
      save: () => {
        const warning = saveServiceRun(this);
        if (warning) void showMinorHint(this, warning.trim());
      },
      onDone: () => {
        if (this._earnedPick !== pick) return;
        this._earnedPick = null;
        if (!isSceneLifecycleActive(this, lifecycleGeneration)) return;
        if (rm.isActComplete()) this.checkActComplete();
        else {
          this.drawMap();
          this._maybeOpenPendingCaravanShop?.(lifecycleGeneration);
        }
      },
    });
    this._earnedPick = pick;
    let opened = false;
    try {
      opened = pick.create();
    } catch (err) {
      console.warn('[NodeMapScene] earned pick failed to open:', err);
      pick.destroy();
    }
    if (!opened) this._earnedPick = null;
    return opened;
  }

  /**
   * An owed earned-blessing pick the map could not open because something stood in front of it
   * (the Roster, the pause menu, Settings): tried again when that closes, in the map's order. A
   * completed act goes through checkActComplete (rewards, a contract reward owed at the boss,
   * then the pick, then the advance); a pick left from an earlier act opens where it can. Never
   * while another page or overlay is open, and never over a finished run.
   * @returns {boolean} true when the pick is open
   */
  _retryOwedEarnedPick() {
    const rm = this.runManager;
    if (this._earnedPick) return true;
    if (!rm || !earnedPickOwed(rm) || rm.isRunComplete?.()) return false;
    if (this._sceneShuttingDown || this.sys?.isActive?.() === false || !this.isSceneReady)
      return false;
    if (this.isTransitioning || this.battleLaunchInFlight) return false;
    if (this._nodeMapOverlayOpen() || this._pendingRewards || this._bossRecruitResume) return false;
    if (rm.isActComplete()) {
      this.checkActComplete();
      return Boolean(this._earnedPick);
    }
    return this._maybeOpenEarnedPick();
  }

  /** An event node whose own page (its spoils, or its victory page) must be read before the contract's. */
  _contractOwnerBusy(node) {
    const rm = this.runManager;
    return Boolean(
      node?.type === NODE_TYPES.EVENT &&
      node.completed &&
      (eventSpoilsOwed(rm, node.id) || eventPageOwed(rm, node.id)),
    );
  }

  /**
   * Merchant Caravan reward: unlike the ambush shop, this isn't tied to a
   * specific node -- it opens as soon as the map is safe to interact with,
   * mirroring pendingAmbushNodeId's round trip but with node=null.
   */
  _maybeOpenPendingCaravanShop(lifecycleGeneration = this._sceneLifecycleGeneration) {
    if (!isSceneLifecycleActive(this, lifecycleGeneration)) return false;
    if (this.sys?.isActive?.() === false) return false;
    if (!this.isSceneReady) return false;
    if (this._storyDialogueActive || this.dialogueOverlay?.visible) return false;
    if (this.isTransitioning || this.battleLaunchInFlight) return false;
    if (
      this.shopOverlay ||
      this.churchOverlay ||
      this.eventOverlay ||
      this._earnedPick ||
      this._pendingRewards ||
      this._bossRecruitResume ||
      this.rosterOverlay?.visible ||
      this.pauseOverlay?.visible ||
      this.settingsOverlay?.visible
    ) {
      return false;
    }

    const rm = this.runManager;
    // The battle's own rewards come first, as before a freed village's shop: left open by
    // "View map" or a reload, they are claimed before the caravan trades (the rewards'
    // onComplete reaches checkActComplete, which opens the shop then).
    if (!rm || rm.pendingBattleReward || rm.pendingBossRecruit || rm.pendingThirdLord) return false;
    // The route map's order is events, the contract, the pick, then the caravan: a contract
    // reward owed at this node or an event's own page is read first (their Continue reaches
    // checkActComplete, which opens the caravan then), as the earned pick's gate reads it.
    const current = rm.nodeMap?.nodes?.find((entry) => entry?.id === rm.currentNodeId);
    if (current && contractRewardOwedAt(rm, current)) return false;
    if (
      getPendingEventSettlement(rm) ||
      (current?.type === NODE_TYPES.EVENT && current.completed && eventPageOwed(rm, current.id))
    )
      return false;
    const pending = rm.getPendingCaravanShop?.();
    if (!pending) return false;

    if (typeof this.handleShop !== 'function') return false;
    this.handleShop(null, { caravan: true, caravanActId: pending.actId });
    return true;
  }

  _isPendingAmbushNode(node) {
    const nodeId = node?.id;
    if (!nodeId) return false;
    const pendingNodeId = this.runManager?.getAmbushPendingNode?.()?.id;
    return Boolean(pendingNodeId && pendingNodeId === nodeId);
  }

  _clearPendingAmbushForNode(node) {
    const nodeId = node?.id;
    if (!nodeId) return false;
    const pendingNodeId = this.runManager?.getAmbushPendingNode?.()?.id;
    if (!pendingNodeId || pendingNodeId !== nodeId) return false;
    if (typeof this.runManager?.clearAmbushPendingNode === 'function') {
      return this.runManager.clearAmbushPendingNode(nodeId);
    }
    if (typeof this.runManager?.clearPendingAmbushNode === 'function') {
      return this.runManager.clearPendingAmbushNode(nodeId);
    }
    return false;
  }

  showAmbushFlash(node, lifecycleGeneration = this._sceneLifecycleGeneration) {
    if (!node) return;
    if (!isSceneLifecycleActive(this, lifecycleGeneration)) return;
    if (!this.add || !this.time) {
      void this.handleBattle(node, lifecycleGeneration);
      return;
    }

    const cam = this.cameras?.main;
    const cx = cam?.centerX ?? 320;
    const cy = cam?.centerY ?? 240;
    const backdrop = this.add
      .rectangle(cx, cy, 420, 86, 0x000000, 0.86)
      .setDepth(UI_DEPTHS.NODE_EVENT)
      .setStrokeStyle(2, 0xaa3333)
      .setAlpha(0);
    const label = applyTextResolution(
      this.add.text(cx, cy, 'The village is under attack!', {
        fontFamily: 'Arial',
        fontSize: '16px',
        color: UI_PALETTE.bad,
        backgroundColor: '#00000000',
      }),
    )
      .setOrigin(0.5)
      .setDepth(UI_DEPTHS.NODE_EVENT + 1)
      .setAlpha(0);

    if (this.tweens?.add) {
      this.tweens.add({ targets: [backdrop, label], alpha: 1, duration: 120 });
    } else {
      backdrop.setAlpha(1);
      label.setAlpha(1);
    }

    const timer = trackSceneTimer(
      this,
      this.time.delayedCall(1500, () => {
        clearTrackedSceneTimer(this, timer);
        if (backdrop?.active) backdrop.destroy();
        if (label?.active) label.destroy();
        if (!isSceneLifecycleActive(this, lifecycleGeneration)) return;
        void this.handleBattle(node, lifecycleGeneration);
      }),
    );
  }

  onPointerUp(pointer) {
    const gesture = this._pointerGesture;
    const owned = gesture?.pointer === pointer && gesture.owned;
    this._pointerGesture = null;
    if (this._storyDialogueActive || this.dialogueOverlay?.visible) {
      this._touchDownLatchKind = null;
      return;
    }
    this._touchScrollDrag = null;
    this._touchDownLatchKind = null;
    if ((pointer.rightButtonDown && pointer.rightButtonDown()) || pointer.button === 2) return;
    if (isTouchPointer(pointer) && this._touchTapDown) {
      const dx = pointer.x - this._touchTapDown.x;
      const dy = pointer.y - this._touchTapDown.y;
      if (dx * dx + dy * dy > this._tapMoveThreshold * this._tapMoveThreshold) {
        this._touchTapDown = null;
        this._clearTouchPreviewLatches();
        return;
      }
    }
    this._touchTapDown = null;
    if (this._churchMapViewSuppressCancel) {
      this._churchMapViewSuppressCancel = false;
      return;
    }
    if (owned || this._isPointerOverInteractive(pointer)) return;
    this._clearTouchPreviewLatches();
    this.requestCancel({ allowPause: false });
  }

  onPointerUpOutside(_pointer) {
    this._pointerGesture = null;
    this._touchTooltipPointer = null;
    this._touchScrollDrag = null;
    this._touchTapDown = null;
    this._touchDownLatchKind = null;
    this._churchMapViewSuppressCancel = false;
    this._clearTouchPreviewLatches();
  }

  onPointerDown(pointer) {
    if (this._storyDialogueActive || this.dialogueOverlay?.visible) return;
    if (!isTouchPointer(pointer)) return;

    // Kind-based latch clearing: game-object pointerdown fires BEFORE scene
    // pointerdown, so _touchDownLatchKind is set by node/shop handlers.
    // Clear only mismatched latches — preserve the one that matches this tap.
    const kind = this._touchDownLatchKind;
    this._touchDownLatchKind = null;
    if (kind !== 'node') this._touchPreviewedNodeId = null;
    if (kind !== 'shop') this._touchPreviewedShopEntry = null;
  }

  _isPointerOverInteractive(pointer) {
    if (!this.input || !pointer) return false;
    let hit = [];
    if (typeof this.input.hitTestPointer === 'function') {
      hit = this.input.hitTestPointer(pointer) || [];
    } else if (this.input.manager?.hitTest) {
      hit = this.input.manager.hitTest(pointer, this.children.list, this.cameras.main) || [];
    }
    return (
      Array.isArray(hit) &&
      hit.some((obj) => obj && obj.visible !== false && obj.active !== false && obj.input?.enabled)
    );
  }

  _clearTouchPreviewLatches() {
    this._touchPreviewedNodeId = null;
    this._touchPreviewedShopEntry = null;
  }

  canRequestCancel({ allowPause = true } = {}) {
    if (this._storyDialogueActive || this.dialogueOverlay?.visible) return false;
    if (this.isDevToolsEnabled() && this.debugOverlay?.visible) return true;
    if (this.settingsOverlay?.visible) return true;
    if (this.rosterOverlay?.visible) return true;
    if (this.pauseOverlay?.visible) return true;
    if (this.shopOverlay) return true;
    if (this.churchOverlay) return true;
    if (this.eventOverlay) return true;
    if (this.colosseumOverlay?.visible) return true;
    if (allowPause) return true;
    return false;
  }

  _setOverlayVisibility(overlay, visible) {
    if (!Array.isArray(overlay)) return;
    for (const obj of overlay) {
      if (!obj || obj._destroyed || obj.destroyed) continue;
      try {
        if (typeof obj.setVisible === 'function') {
          obj.setVisible(visible);
        } else {
          obj.visible = visible;
        }
      } catch (_) {}
      try {
        if (obj.input && typeof obj.input === 'object') {
          obj.input.enabled = visible;
        }
      } catch (_) {}
    }
  }

  _setShopOverlayVisibility(visible) {
    this._shopController?.nativeMenu?.setVisible(visible);
    this._setOverlayVisibility(this.shopOverlay, visible);
    this._setOverlayVisibility(this.shopContentGroup, visible);
    this._setOverlayVisibility(this.shopTabObjects, visible);
    this._setOverlayVisibility(this.unitPicker, visible);
    this._setOverlayVisibility(this.forgePicker, visible);
  }

  _setChurchOverlayVisibility(visible) {
    this._churchController?.nativeMenu?.setVisible(visible);
    this._setOverlayVisibility(this.churchOverlay, visible);
    this._setOverlayVisibility(this.churchContentGroup, visible);
  }

  _showServiceMap(onClose) {
    const rm = this.runManager;
    const view = new CampaignMapOverlay(this, {
      nodeMap: rm.nodeMap,
      currentNodeId: rm.currentNodeId,
      activeNodeId: rm.currentNodeId,
      actId: rm.currentAct,
      service: true,
      onClose,
    });
    view.show();
  }

  _enterShopMapView() {
    if (!this.shopOverlay || this._shopViewingMap) return;
    this._touchScrollDrag = null;
    this._setShopOverlayVisibility(false);
    this._shopViewingMap = true;
    if (hasDOMHost())
      this._showServiceMap(() => {
        this._shopViewingMap = false;
        this._setShopOverlayVisibility(true);
      });
  }

  _enterChurchMapView() {
    if (!this.churchOverlay || this._churchViewingMap) return;
    this._touchScrollDrag = null;
    this._setChurchOverlayVisibility(false);
    this._churchViewingMap = true;
    this._churchMapViewSuppressCancel = true;
    this._showServiceMap(() => this._exitChurchMapView());
  }

  _exitChurchMapView() {
    if (!this._churchViewingMap) return;
    if (this._churchReturnBtn) {
      this._churchReturnBtn.destroy();
      this._churchReturnBtn = null;
    }
    // Clear the flag BEFORE restoring visibility so the visibility hook's ring
    // render isn't self-suppressed (the ring guard checks _churchViewingMap).
    this._churchViewingMap = false;
    this._setChurchOverlayVisibility(true);
  }

  requestCancel({ allowPause = true } = {}) {
    if (this._storyDialogueActive || this.dialogueOverlay?.visible) {
      this.dialogueOverlay?.hide(true);
      return true;
    }
    if ((Number(this._promotionChoicePanelOpen) || 0) > 0) return false;
    if (!this.canRequestCancel({ allowPause })) return false;
    if (this.isDevToolsEnabled() && this.debugOverlay?.visible) {
      this.debugOverlay.hide();
      return true;
    }
    if (this.settingsOverlay?.visible) {
      this.settingsOverlay.hide();
      return true;
    }
    if (this.pauseOverlay?.visible) {
      if (!this.pauseOverlay.closeActiveSubOverlay()) {
        this.pauseOverlay.hide();
      }
      return true;
    }
    if (this.rosterOverlay?.visible) {
      this.rosterOverlay.hide();
      return true;
    }
    if (this.shopOverlay) {
      if (this._shopViewingMap) {
        // Clear the flag BEFORE restoring visibility so the visibility hook's ring
        // render isn't self-suppressed (the ring guard checks _shopViewingMap).
        this._shopViewingMap = false;
        this._setShopOverlayVisibility(true);
        return true;
      }
      // ESC closes shop without marking node complete — player can re-enter
      const audio = this.registry.get('audio');
      if (audio) audio.playMusic(getMusicKey('nodeMap', this.runManager.currentAct), this, 300);
      this._saveShopState();
      this.closeShopOverlay();
      this.drawMap();
      return true;
    }
    if (this.churchOverlay) {
      if (this._churchViewingMap) {
        this._exitChurchMapView();
        return true;
      }
      // ESC closes church without marking node complete — player can re-enter
      if (typeof this.sound?.stopByKey === 'function') this.sound.stopByKey('sfx_levelup');
      const audio = this.registry.get('audio');
      if (audio) audio.playMusic(getMusicKey('nodeMap', this.runManager.currentAct), this, 300);
      this.closeChurchOverlay();
      this.drawMap();
      return true;
    }
    if (this.eventOverlay) {
      // The page's own ESC: the map before choosing, Continue after (the contract settlement
      // page, which shares the slot, goes back to the map while it is owed).
      (this._contractController?.menu || this._eventController?.nativeMenu)?.requestClose();
      return true;
    }
    if (this.colosseumOverlay?.visible) {
      this.colosseumOverlay.hide();
      const audio = this.registry.get('audio');
      if (audio) audio.playMusic(getMusicKey('nodeMap', this.runManager.currentAct), this, 300);
      this.drawMap();
      return true;
    }
    if (allowPause) {
      this.showPauseMenu();
      return true;
    }
    return false;
  }

  /**
   * Lifecycle flush (page hidden, app paused). Every route-map command saves
   * as it applies; this catches anything still only in memory. The route map
   * is consistent between tasks — Save & Exit writes the same way — but a
   * transition in flight or an ended run is left to its own save. So is a
   * slot saved elsewhere since this scene last wrote it (another browser tab,
   * a background cloud pull, a run ended in another tab): closing a stale tab
   * must never overwrite that newer save or resurrect the ended run.
   */
  _flushRunForLifecycle() {
    if (this._sceneShuttingDown || this.isTransitioning || this.battleLaunchInFlight) return;
    if (!this.runManager || this.runManager.status !== 'active') return;
    const slot = this.registry.get('activeSlot');
    if (!Number.isInteger(slot)) return;
    if (!isRunSaveCurrent(this.runManager, slot)) return;
    this.persistRunSave();
  }

  persistRunSave() {
    const cloud = this.registry.get('cloud');
    const slot = this.registry.get('activeSlot');
    // Dev/QA routes and slotless sessions have nothing to save; saving would
    // report a false "storage may be unavailable" failure.
    if (!Number.isInteger(slot)) return { ok: false, reason: 'missing_slot' };
    const result = saveRun(
      this.runManager,
      cloud ? (d) => pushRunSave(cloud.userId, slot, d) : null,
      slot,
    );
    recordRunDiscoveries(this.registry.get('meta'), this.runManager);
    if (result.ok) recordRunAchievements(this.registry.get('meta'), this.runManager, this.gameData);
    if (!result.ok) {
      showMinorHint(
        this,
        result.isQuotaError
          ? 'Save failed — storage full. Free device space and retry; keep this app’s saved data.'
          : 'Save failed — storage may be unavailable',
      );
    }
    return result;
  }

  // Record which act this run has reached so the Compendium Foes tab can gate
  // each act's boss behind having reached it. Real-time (fires on every node-map
  // entry, incl. resumed runs and mid-run act advances), idempotent (guarded by
  // hasMilestone so it does not re-trigger meta saves), and null-safe (dev routes
  // may have no meta singleton).
  _recordActReachedMilestone() {
    const meta = this.registry.get('meta');
    if (!meta?.recordMilestone) return;
    if (isPrologueRun(this.runManager)) return; // the prologue reaches no act (§8)
    const milestone = ACT_REACHED_MILESTONE[this.runManager?.currentAct];
    if (!milestone) return;
    if (meta.hasMilestone?.(milestone)) return;
    meta.recordMilestone(milestone);
  }

  showPauseMenu(options = {}) {
    if (this.pauseOverlay?.visible) return;
    const prologueRun = isPrologueRun(this.runManager);
    const payout = prologueRun ? null : this.runManager.previewEndRunRewards?.();
    this.pauseOverlay = new PauseOverlay(this, {
      burdens: pauseBurdenEntries(this.runManager, this.gameData?.events),
      blessings: heldBlessingEntries(this.runManager),
      routeRedraw: routeRedrawPauseEntry(this),
      // The prologue run is skipped (its ending, then Home Base), never abandoned.
      prologue: prologueRun
        ? {
            title: this.runManager.nodeMap?.prologue?.title || null,
            onSkipRest: () => this._skipPrologueRest(),
          }
        : null,
      onAbandonWarning: payout
        ? `Abandon this run?\nKeep ${payout.valor} Valor and ${payout.supply} Supply. This run and its gold, items and route progress will end.`
        : null,
      onResume: () => {
        this.pauseOverlay = null;
        options.onResume?.();
        this._retryOwedEarnedPick?.();
      },
      onSaveAndExit: async () => {
        // Leaving for good (the recovery prompt only offers Retry/Reload):
        // hiding the pause menu must not reopen the route menu or Roster.
        this.isTransitioning = true;
        try {
          // Persist the current map/service state, including an interrupted visit.
          this.persistRunSave();
          const audio = this.registry.get('audio');
          if (audio) audio.stopMusic(this, 0);
          markStartup('pause_transition_attempt', { scene: 'NodeMap', reason: 'SAVE_EXIT' });
          // Blocked-retry absorbs transient cooldown/in-flight locks; the hard
          // fallback below only runs when the transition genuinely cannot start.
          const result = await transitionToSceneWithBlockedRetry(
            this,
            'Title',
            { gameData: this.gameData },
            { reason: TRANSITION_REASONS.SAVE_EXIT },
          );
          if (result.status !== TRANSITION_RESULTS.STARTED) {
            if (this.sys?.isActive?.() === false) {
              // Scene already shut down -- another transition won the race;
              // a raw start from a dead scene would stomp the live one.
              markStartup('pause_transition_superseded', {
                scene: 'NodeMap',
                reason: 'SAVE_EXIT',
              });
              return;
            }
            markStartup('pause_transition_fallback', { scene: 'NodeMap', reason: 'SAVE_EXIT' });
            resetTransitionLocks(this);
            try {
              this.scene.start('Title', { gameData: this.gameData }); // scene-router-bypass
            } catch (err) {
              markStartup('pause_transition_double_failure', {
                scene: 'NodeMap',
                reason: 'SAVE_EXIT',
              });
              this.showNodeMapTransitionRecovery(TRANSITION_REASONS.SAVE_EXIT);
            }
          }
        } catch (err) {
          reportAsyncError('NodeMap-pause-save-exit', err);
          this.showNodeMapTransitionRecovery(TRANSITION_REASONS.SAVE_EXIT);
        }
      },
      onAbandon: prologueRun
        ? null
        : async () => {
            this.isTransitioning = true;
            try {
              const cloud = this.registry.get('cloud');
              const slot = this.registry.get('activeSlot');
              // Settle (and persist the settled record) before dropping the save,
              // so the rewards are never lost with it nor paid twice on reload.
              this.runManager.failRun();
              settleAndPersistEndRun(this.runManager, this.registry.get('meta'), 'defeat', {
                onSave: cloud ? (d) => pushRunSave(cloud.userId, slot, d) : null,
                slot,
              });
              // A payout that did not reach disk keeps the save so it can retry.
              if (!endRunPayoutPending(this.runManager, this.registry.get('meta')))
                clearSavedRun(
                  cloud
                    ? (resolvedSlot, abandonedRun) =>
                        deleteRunSave(cloud.userId, resolvedSlot, abandonedRun)
                    : null,
                  slot,
                );
              const audio = this.registry.get('audio');
              if (audio) audio.stopMusic(this, 0);
              markStartup('pause_transition_attempt', { scene: 'NodeMap', reason: 'ABANDON_RUN' });
              const result = await transitionToSceneWithBlockedRetry(
                this,
                'Title',
                { gameData: this.gameData },
                { reason: TRANSITION_REASONS.ABANDON_RUN },
              );
              if (result.status !== TRANSITION_RESULTS.STARTED) {
                if (this.sys?.isActive?.() === false) {
                  // Scene already shut down -- another transition won the race;
                  // a raw start from a dead scene would stomp the live one.
                  markStartup('pause_transition_superseded', {
                    scene: 'NodeMap',
                    reason: 'ABANDON_RUN',
                  });
                  return;
                }
                markStartup('pause_transition_fallback', {
                  scene: 'NodeMap',
                  reason: 'ABANDON_RUN',
                });
                resetTransitionLocks(this);
                try {
                  this.scene.start('Title', { gameData: this.gameData }); // scene-router-bypass
                } catch (err) {
                  markStartup('pause_transition_double_failure', {
                    scene: 'NodeMap',
                    reason: 'ABANDON_RUN',
                  });
                  this.showNodeMapTransitionRecovery(TRANSITION_REASONS.ABANDON_RUN);
                }
              }
            } catch (err) {
              reportAsyncError('NodeMap-pause-abandon', err);
              this.showNodeMapTransitionRecovery(TRANSITION_REASONS.ABANDON_RUN);
            }
          },
      gameData: this.gameData,
    });
    this.pauseOverlay.show();
  }

  showNodeMapTransitionRecovery(reason = TRANSITION_REASONS.SAVE_EXIT) {
    showTransitionRecoveryPrompt(this, {
      reason,
      sceneName: 'NodeMap',
      guardKey: 'nodeMapTransitionRecovery',
      overlayKey: 'pauseOverlay',
      titleData: { gameData: this.gameData },
    });
  }

  drawMap() {
    this.cameras.main.setBackgroundColor?.(UI_PALETTE.bg);
    // Clear everything
    this.children.removeAll(true);

    // Mobile virtual controls
    const flags = this.registry.get('startupFlags');
    this.isMobileInput = Boolean(flags?.isMobile);
    if (this.isMobileInput) {
      const ge = this.game.events;
      if (!this._mobileHandlers) {
        this._mobileHandlers = {
          cancel: () => this.requestCancel({ allowPause: false }),
          menu: () => this.requestCancel(),
          roster: () => this._openRoster(),
        };
        for (const [action, handler] of Object.entries(this._mobileHandlers)) {
          const routed = () => routeMobileAction(this, action, handler);
          this._mobileHandlers[action] = routed;
          ge.on(`mobile:${action}`, routed);
        }
      }
      ge.emit('mobile:setContext', { context: 'nodemap' });
    }

    if (hasDOMHost()) {
      if (!this.nodeView || this.nodeView.destroyed) this.nodeView = new NodeMapMenu(this);
      this.nodeView.render();
      return;
    }
    const rm = this.runManager;
    const nodeMap = rm.nodeMap;
    const actConfig = ACT_CONFIG[rm.currentAct];
    const availableNodes = rm.getAvailableNodes();
    const availableIds = new Set(availableNodes.map((n) => n.id));

    // Title
    applyTextResolution(
      this.add.text(this.cameras.main.centerX, 20, `Act ${rm.actIndex + 1}: ${actConfig.name}`, {
        fontFamily: 'Arial',
        fontSize: '18px',
        color: UI_PALETTE.accent,
      }),
    ).setOrigin(0.5);

    // Gold display + info labels (dynamic stacking to stay above MAP_TOP=60)
    let infoY = 14;
    const infoX = this.cameras.main.width - 20;
    applyTextResolution(
      this.add.text(infoX, infoY, `${rm.gold}G`, {
        fontFamily: 'Arial',
        fontSize: '12px',
        color: UI_PALETTE.accent,
      }),
    ).setOrigin(1, 0);
    infoY += 12;

    // Difficulty label (non-Normal only)
    const diffLabel = rm.difficultyModifiers?.label || 'Normal';
    const diffColor = rm.difficultyModifiers?.color || '#44cc44';
    if (diffLabel !== 'Normal') {
      applyTextResolution(
        this.add.text(infoX, infoY, diffLabel, {
          fontFamily: 'Arial',
          fontSize: '10px',
          color: diffColor,
        }),
      ).setOrigin(1, 0);
      infoY += 11;
    }

    // No Meta indicator
    if (rm.noMetaMode === true) {
      applyTextResolution(
        this.add.text(infoX, infoY, 'NO META', {
          fontFamily: 'Arial',
          fontSize: '10px',
          color: UI_PALETTE.warn,
        }),
      ).setOrigin(1, 0);
      infoY += 11;
    }

    // The Eclipse (phase · shadow) — the canvas fallback's one-line medallion.
    const eclipseView = rm.getEclipseView?.();
    if (eclipseView) {
      applyTextResolution(
        this.add.text(infoX, infoY, `${eclipseView.phase.name} · ${eclipseView.shadow}`, {
          fontFamily: 'Arial',
          fontSize: '10px',
          color: UI_PALETTE.accentText,
        }),
      ).setOrigin(1, 0);
      infoY += 11;
    }

    // Win streak display (only when >= 2)
    if (rm.winStreak >= 2) {
      applyTextResolution(
        this.add.text(infoX, infoY, `Streak: ${rm.winStreak}`, {
          fontFamily: 'Arial',
          fontSize: '10px',
          color: UI_PALETTE.info,
        }),
      ).setOrigin(1, 0);
    }

    // Gear icon — opens settings
    const gear = applyTextResolution(
      this.add.text(20, 16, '\u2699', {
        fontFamily: 'Arial',
        fontSize: '20px',
        color: UI_PALETTE.muted,
      }),
    ).setInteractive({ useHandCursor: true });
    gear.on('pointerover', () => gear.setColor(UI_PALETTE.accent));
    gear.on('pointerout', () => gear.setColor(UI_PALETTE.muted));
    gear.on('pointerdown', (pointer) => {
      if (pointer?.button !== 0) return;
      if (this.settingsOverlay?.visible) return;
      this.settingsOverlay = new SettingsOverlay(this, () => {
        this.settingsOverlay = null;
        this._retryOwedEarnedPick?.();
      });
      this.settingsOverlay.show();
    });

    // Compute node positions — bottom-to-top (row 0 at bottom, boss at top)
    // X position is determined by column lane (fixed grid 0-4), not even distribution
    const totalRows = Math.max(...nodeMap.nodes.map((n) => n.row)) + 1;
    const NUM_COLUMNS = 5; // Must match NodeMapGenerator.js
    const nodePositions = new Map();

    for (const node of nodeMap.nodes) {
      const yFrac = 1 - node.row / Math.max(totalRows - 1, 1);
      const y = MAP_TOP + yFrac * (MAP_BOTTOM - MAP_TOP);
      // Use fixed column grid (0-4) to preserve column-lane spacing
      const xFrac = node.col / (NUM_COLUMNS - 1);
      const x = MAP_LEFT + xFrac * (MAP_RIGHT - MAP_LEFT);
      nodePositions.set(node.id, { x, y });
    }

    // Draw edges
    const graphics = this.add.graphics();
    for (const node of nodeMap.nodes) {
      const from = nodePositions.get(node.id);
      for (const edgeId of node.edges) {
        const to = nodePositions.get(edgeId);
        if (!from || !to) continue;
        const isActive =
          (node.completed && availableIds.has(edgeId)) ||
          (rm.currentNodeId === null && node.id === nodeMap.startNodeId);
        graphics.lineStyle(2, isActive ? COLOR_EDGE_ACTIVE : COLOR_EDGE, isActive ? 1 : 0.7);
        graphics.lineBetween(from.x, from.y, to.x, to.y);
      }
    }

    // Draw nodes
    for (const node of nodeMap.nodes) {
      const pos = nodePositions.get(node.id);
      if (!pos) continue;

      const isAvailable = availableIds.has(node.id);
      const isCompleted = node.completed;
      const isLocked = !isAvailable && !isCompleted;
      const isEliteNode = node.type === NODE_TYPES.BATTLE && node.battleParams?.isElite;
      const isChurchNode = node.type === NODE_TYPES.CHURCH;

      let color;
      if (isCompleted) {
        color = COLOR_COMPLETED;
      } else if (isAvailable) {
        color = COLOR_AVAILABLE;
      } else if (isEliteNode) {
        color = COLOR_ELITE;
      } else {
        color = NODE_COLORS[node.type] || COLOR_BATTLE;
      }

      // Special node aura (elite/church). Completed nodes intentionally hide aura.
      if (!isCompleted && (isEliteNode || isChurchNode)) {
        const auraColor = isEliteNode ? AURA_ELITE_COLOR : AURA_CHURCH_COLOR;
        const auraRadius = isEliteNode ? AURA_ELITE_RADIUS : AURA_CHURCH_RADIUS;
        const auraAlphaRange = isEliteNode ? AURA_ELITE_ALPHA : AURA_CHURCH_ALPHA;
        const auraDuration = isEliteNode ? AURA_ELITE_DURATION : AURA_CHURCH_DURATION;
        const aura = this.add
          .circle(pos.x, pos.y, auraRadius, auraColor, auraAlphaRange[0])
          .setDepth(AURA_DEPTH);
        aura.setBlendMode(Phaser.BlendModes.NORMAL);

        if (isAvailable) {
          aura.setAlpha(auraAlphaRange[0]);
          this.tweens.add({
            targets: aura,
            alpha: auraAlphaRange[1],
            duration: auraDuration,
            yoyo: true,
            repeat: -1,
            ease: 'Sine.easeInOut',
          });
        } else if (isLocked) {
          // Static dim aura for locked nodes to reduce background motion noise.
          const lockedAlpha = isChurchNode
            ? Math.max(auraAlphaRange[0] * AURA_LOCKED_ALPHA_SCALE, 0.18)
            : Math.max(auraAlphaRange[0] * AURA_LOCKED_ALPHA_SCALE, 0.24);
          aura.setAlpha(lockedAlpha);
        }
      }

      // Node icon — use sprite if loaded, fall back to colored rectangle + unicode
      let spriteKey = node.type === NODE_TYPES.CHURCH ? 'node_rest' : `node_${node.type}`;
      // Elite seize battles use dark fortress sprite
      if (isEliteNode) {
        spriteKey = 'node_elite';
      }
      // The run's last fight wears the final boss's sprite (the Descent's gate boss does not).
      if (isFinaleBossNode(node, this.runManager.nodeMap.actId)) spriteKey = 'node_boss_final';
      const weatheredFrames = {
        node_battle: 0,
        node_rest: 1,
        node_boss: 2,
        node_shop: 3,
        node_ruins: 4,
        node_recruit: 5,
        node_colosseum: 6,
        node_elite: 7,
        node_boss_final: 8,
      };
      const weatheredFrame = weatheredFrames[spriteKey];
      const hasWeathered = this.textures.get?.('weathered_nodes')?.has?.(weatheredFrame);
      let nodeObj;
      if (this.textures.exists(spriteKey)) {
        nodeObj = this.add
          .image(
            pos.x,
            pos.y,
            hasWeathered ? 'weathered_nodes' : spriteKey,
            hasWeathered ? weatheredFrame : undefined,
          )
          .setDisplaySize(NODE_SIZE + 18, NODE_SIZE + 18)
          .setDepth(NODE_DEPTH);
        if (isCompleted) nodeObj.setTint(UI_HEX.line);
        else if (node.eclipse) nodeObj.setTint(UI_HEX.lineDim);
        if (!isAvailable && !isCompleted) nodeObj.setAlpha(0.85);
      } else {
        nodeObj = this.add
          .rectangle(pos.x, pos.y, NODE_SIZE, NODE_SIZE, color)
          .setStrokeStyle(2, isAvailable ? 0xffffff : UI_HEX.line)
          .setDepth(NODE_DEPTH);
        const icon = NODE_ICONS[node.type] || '?';
        applyTextResolution(
          this.add.text(pos.x, pos.y, icon, {
            fontFamily: 'Arial',
            fontSize: '14px',
            color: isCompleted ? UI_PALETTE.muted : UI_PALETTE.text,
          }),
        )
          .setOrigin(0.5)
          .setDepth(NODE_DEPTH + 1);
      }

      // Make available nodes interactive
      if (isAvailable) {
        nodeObj.setInteractive({ useHandCursor: true });

        // Pulse animation
        this.tweens.add({
          targets: nodeObj,
          scaleX: nodeObj.scaleX * 1.15,
          scaleY: nodeObj.scaleY * 1.15,
          duration: 600,
          yoyo: true,
          repeat: -1,
          ease: 'Sine.easeInOut',
        });

        this._bindNodeTouchHandlers(nodeObj, node, pos, true);
      } else if (!isCompleted) {
        // Non-available, non-completed: hover tooltip for route planning (not clickable)
        nodeObj.setInteractive();
        this._bindNodeTouchHandlers(nodeObj, node, pos, false);
      }
    }

    // Roster bar
    this.drawRoster();

    // Roster button (bottom-right, near gear icon area)
    this._rosterBtn = applyTextResolution(
      this.add.text(this.cameras.main.width - 20, MAP_BOTTOM + 14, '[ Roster ]', {
        fontFamily: 'Arial',
        fontSize: '12px',
        color: UI_PALETTE.text,
        backgroundColor: UI_PALETTE.raised,
        padding: { x: 8, y: 4 },
      }),
    )
      .setOrigin(1, 0)
      .setInteractive({ useHandCursor: true });
    this._rosterBtn.on('pointerover', () => this._rosterBtn.setColor(UI_PALETTE.accent));
    this._rosterBtn.on('pointerout', () => this._rosterBtn.setColor(UI_PALETTE.text));
    this._rosterBtn.on('pointerdown', (pointer) => {
      if (pointer?.button !== 0) return;
      this._openRoster();
    });

    if (this.isMobileInput) this._rosterBtn.setVisible(false);

    // Instructions
    applyTextResolution(
      this.add.text(
        this.cameras.main.centerX,
        MAP_BOTTOM + 30,
        inputHint(this, 'Click a node to proceed', 'Tap a node to proceed'),
        {
          fontFamily: 'Arial',
          fontSize: '11px',
          color: UI_PALETTE.muted,
        },
      ),
    ).setOrigin(0.5);

    // Refresh the gamepad cursor over this frame's available nodes (the marker was
    // wiped by children.removeAll at the top of drawMap).
    this._nodeCursor?.setNodes(availableNodes, nodePositions);
  }

  // Device-independent input from the global reader (top of the input-focus stack).
  // Overlays (shop/church/roster/pause) aren't gamepad-wired yet (Phase 2D); while
  // one is open the map cursor stays inert, but CANCEL still cascades through
  // requestCancel to close it.
  _onInputAction(action, payload) {
    if (action === InputAction.CANCEL || action === InputAction.PAUSE) {
      this.requestCancel();
      return;
    }
    if (!this.isSceneReady || this.isTransitioning || this.battleLaunchInFlight) return;
    if (this._nodeMapOverlayOpen()) return;
    switch (action) {
      case InputAction.NAVIGATE:
        this._nodeCursor?.move(payload?.dx || 0, payload?.dy || 0);
        break;
      case InputAction.CONFIRM:
        this._nodeCursor?.confirm();
        break;
      case InputAction.ROSTER:
        this._openRoster();
        break;
    }
  }

  _nodeMapOverlayOpen() {
    return Boolean(
      this.shopOverlay ||
      this.churchOverlay ||
      this.eventOverlay ||
      this.colosseumOverlay?.visible ||
      this._colosseumLoading ||
      this.rosterOverlay?.visible ||
      this.pauseOverlay?.visible ||
      this.settingsOverlay?.visible ||
      this._storyDialogueActive ||
      this.dialogueOverlay?.visible,
    );
  }

  _openRoster(initialUnit = null) {
    // Advance hides the route menu, uncovering the mobile rail's Roster button
    // for the ~2s battle launch. An overlay opened now would be torn down by
    // shutdown mid-transition, so ignore it until the scene is stable again.
    if (this.isTransitioning || this.battleLaunchInFlight || this._sceneShuttingDown) return;
    if (this.rosterOverlay?.visible) return;
    if (this.shopOverlay && !this._shopViewingRoster) return;
    if (this.churchOverlay && !this._churchViewingMap && !this._churchViewingRoster) return;
    if (this.eventOverlay) return;
    if (this.pauseOverlay?.visible || this.settingsOverlay?.visible) return;
    this.rosterOverlay = new RosterOverlay(this, this.runManager, this.gameData, {
      initialUnit,
      onClose: () => {
        this.rosterOverlay = null;
        // An ended run was already settled, persisted, and (on abandon)
        // cleared; writing it back would resurrect the slot.
        if (this.runManager?.status && this.runManager.status !== 'active') {
          if (this._sceneShuttingDown || this.sys?.isActive?.() === false) return;
          if (!this.shopOverlay && !this.churchOverlay && !this.eventOverlay) this.drawMap();
          return;
        }
        this.persistRunSave();
        // Closed by scene shutdown: the camera and display list are already
        // being torn down, so redrawing would throw inside the shutdown event
        // and stall the next scene's start.
        if (this._sceneShuttingDown || this.sys?.isActive?.() === false) return;
        if (!this.shopOverlay && !this.churchOverlay && !this.eventOverlay) {
          this.drawMap();
          this._retryOwedEarnedPick?.();
        }
      },
    });
    this.rosterOverlay.show();
  }

  drawRoster() {
    const roster = this.runManager.roster || [];
    const lordNames = new Set(
      (this.gameData?.lords || []).map((lord) => lord?.name).filter(Boolean),
    );
    const isLordUnit = (unit) => Boolean(unit?.isLord || (unit?.name && lordNames.has(unit.name)));
    const lords = roster.filter((unit) => isLordUnit(unit));
    const showingLords = lords.length > 0;
    const shownUnits = showingLords ? lords : roster.slice(0, 4);
    const hiddenCount = showingLords
      ? Math.max(0, roster.length - lords.length)
      : Math.max(0, roster.length - shownUnits.length);
    const startX = 40;
    const maxWidth = 560; // 640 - 40 margin on each side
    const spacing = Math.min(300, Math.floor(maxWidth / Math.max(shownUnits.length, 1)));
    const compact = spacing < 160;

    for (let i = 0; i < shownUnits.length; i++) {
      const unit = shownUnits[i];
      if (!unit || !unit.stats) continue;
      const x = startX + i * spacing;

      // Name and class — truncate in compact mode
      const label = compact
        ? `${unit.name} Lv${getDisplayLevel(unit)}`
        : `${unit.name} Lv${getDisplayLevel(unit)} ${unit.className}`;
      applyTextResolution(
        this.add.text(x, ROSTER_Y, label, {
          fontFamily: 'Arial',
          fontSize: '12px',
          color: UI_PALETTE.text,
        }),
      );

      // HP bar — scale width with spacing
      const barWidth = Math.min(120, spacing - 20);
      const barHeight = 8;
      const barX = x;
      const barY = ROSTER_Y + 18;
      const maxHp = Math.max(1, Number(unit.stats.HP) || 1);
      const ratio = Phaser.Math.Clamp((Number(unit.currentHP) || 0) / maxHp, 0, 1);

      this.add.rectangle(
        barX + barWidth / 2,
        barY + barHeight / 2,
        barWidth,
        barHeight,
        UI_HEX.raised,
      );
      const fillColor = getHPBarColor(ratio);
      this.add.rectangle(
        barX + (barWidth * ratio) / 2,
        barY + barHeight / 2,
        barWidth * ratio,
        barHeight,
        fillColor,
      );

      // HP text (only if enough space)
      if (spacing >= 80) {
        applyTextResolution(
          this.add.text(barX + barWidth + 4, barY - 2, `${unit.currentHP}/${maxHp}`, {
            fontFamily: 'Arial',
            fontSize: '10px',
            color: UI_PALETTE.muted,
          }),
        );
      }
    }

    if (hiddenCount > 0) {
      const anchorX = Phaser.Math.Clamp(startX + shownUnits.length * spacing, 120, 560);
      applyTextResolution(
        this.add.text(anchorX, ROSTER_Y + 2, `+${hiddenCount} more`, {
          fontFamily: 'Arial',
          fontSize: '11px',
          color: UI_PALETTE.muted,
        }),
      );
    }
  }

  showNodeTooltip(node, pos) {
    this.hideNodeTooltip();
    let label;
    // A set piece's defeat map is not the rout its params' legacy string says (ObjectivePreview).
    const kind = node.battleParams
      ? paramsObjectiveKind(
          node.battleParams,
          this.gameData?.setPieces,
          this.gameData?.mapTemplates,
        )
      : null;
    if (node.type === NODE_TYPES.BOSS) {
      label = `Boss Battle (${kind === 'defeat' ? 'Defeat' : 'Seize'})`;
    } else if (node.type === NODE_TYPES.CHURCH) {
      label = 'Church — Heal, revive fallen, promote';
    } else if (node.type === NODE_TYPES.RUINS) {
      label = 'Ruins — Rest (heal, revive) or scavenge (wares)';
    } else if (node.type === NODE_TYPES.SHOP) {
      label = 'Village — Buy, sell, and forge';
    } else if (node.type === NODE_TYPES.RECRUIT) {
      label = 'Recruit — Battle with potential ally';
    } else if (node.type === NODE_TYPES.COLOSSEUM) {
      label = 'Colosseum - Arena and Mercenary Board';
    } else if (node.type === NODE_TYPES.EVENT) {
      label = node.darkOmen
        ? 'Dark Omen \u2014 The dark has twisted what waits here'
        : 'Event \u2014 Something waits on the road';
    } else if (node.battleParams?.isElite) {
      const eliteObj = { escape: 'Escape', defeat: 'Defeat' }[kind] || 'Seize';
      label = `Elite Battle (${eliteObj}) — Harder fight, better loot`;
    } else {
      const obj = kind || 'rout';
      label = `Battle (${obj})`;
    }
    // An event whose choice started a fight shows as an event; it is locked when its
    // battle is (a refresh or a revert reopens the same fight).
    if (
      (node.type === NODE_TYPES.BATTLE ||
        node.type === NODE_TYPES.BOSS ||
        node.type === NODE_TYPES.RECRUIT ||
        (node.type === NODE_TYPES.EVENT && node.eventBattle === true)) &&
      node.encounterLocked &&
      !isPrologueRun(this.runManager)
    ) {
      label += '\nMap set: same map and foes on return';
    }
    this.nodeTooltip = applyTextResolution(
      this.add.text(pos.x, pos.y - NODE_SIZE - 8, label, {
        fontFamily: 'Arial',
        fontSize: '10px',
        color: UI_PALETTE.text,
        backgroundColor: '#000000cc',
        padding: { x: 4, y: 2 },
      }),
    )
      .setOrigin(0.5, 1)
      .setDepth(100);
    const halfW = this.nodeTooltip.width * 0.5;
    const margin = 6;
    const minX = halfW + margin;
    const maxX = this.cameras.main.width - halfW - margin;
    this.nodeTooltip.x = Phaser.Math.Clamp(this.nodeTooltip.x, minX, maxX);
  }

  hideNodeTooltip() {
    if (this.nodeTooltip) {
      this.nodeTooltip.destroy();
      this.nodeTooltip = null;
    }
  }

  _bindNodeTouchHandlers(nodeObj, node, pos, isAvailable) {
    if (isAvailable) {
      nodeObj.on('pointerdown', (pointer) => {
        if (pointer?.button !== 0) return;
        if (isTouchPointer(pointer)) {
          this._touchDownLatchKind = 'node';
          // Two-tap: first tap = preview tooltip, second tap = navigate
          const now = Date.now();
          if (
            this._touchPreviewedNodeId === node.id &&
            now - (this._touchPreviewedAt || 0) < 3000
          ) {
            this._touchPreviewedNodeId = null;
            this.onNodeClick(node);
          } else {
            this._touchPreviewedNodeId = node.id;
            this._touchPreviewedAt = now;
            this.showNodeTooltip(node, pos);
          }
          return;
        }
        this.onNodeClick(node);
      });
      nodeObj.on('pointerover', () => this.showNodeTooltip(node, pos));
      nodeObj.on('pointerout', () => this.hideNodeTooltip());
    } else {
      nodeObj.on('pointerover', () => this.showNodeTooltip(node, pos));
      nodeObj.on('pointerout', () => this.hideNodeTooltip());
      // Explicit touch tooltip — pointerover may not fire reliably on all touch devices
      nodeObj.on('pointerdown', (pointer) => {
        if (isTouchPointer(pointer)) {
          this._touchDownLatchKind = 'node';
          this._touchPreviewedNodeId = null; // disarm navigation latch on locked-node tap
          this.showNodeTooltip(node, pos);
        }
      });
    }
  }

  openPendingRewards() {
    if (
      !this.isSceneReady ||
      this.isStoryInputLocked?.() ||
      !this.runManager.pendingBattleReward ||
      this._pendingRewards ||
      this._bossRecruitResume
    )
      return;
    // A boss recruit left undecided by a reload comes first, then the rewards.
    if (this.runManager.pendingBossRecruit) {
      this._bossRecruitResume = resumeBossRecruit(this, () => {
        this._bossRecruitResume = null;
        this.openPendingRewards();
      });
      return;
    }
    // Then a lord arrival left undecided (Power of Friendship).
    if (this.runManager.pendingThirdLord) {
      let done = false;
      const arrival = resumeLordArrival(this, () => {
        done = true;
        this._bossRecruitResume = null;
        this.openPendingRewards();
      });
      // An arrival that resolved while it was being opened has nothing to hold.
      if (!done) this._bossRecruitResume = arrival;
      return;
    }
    this._pendingRewards = new PendingRewardController(this, {
      onLeave: () => {
        this._pendingRewards = null;
        this.drawMap();
      },
      onComplete: () => {
        this._pendingRewards = null;
        this.checkActComplete();
        // A freed village's shop opens after its battle's loot choices; an event battle's
        // spoils come after its loot choices, then a contract reward owed, then an earned
        // pick still owed (an eclipsed elite's drop; single-flight, so an act boss's pick
        // checkActComplete already opened is not opened twice).
        if (
          !this._maybeOpenPendingAmbushShop?.() &&
          !this._maybeOpenPendingEventSettlement?.() &&
          !this._maybeOpenPendingContractSettlement?.()
        )
          this._maybeOpenEarnedPick?.();
      },
    });
  }

  /**
   * @param {object} node
   * @param {{ departureChecked?: boolean }} [options] - `departureChecked`: this Travel
   *   attempt already answered the unarmed-departure choice (Continue anyway)
   */
  onNodeClick(node, { departureChecked = false } = {}) {
    if (this.isTransitioning) return;
    if (this.battleLaunchInFlight) return;
    if (this.runManager?.pendingBattleReward) {
      this.openPendingRewards();
      return;
    }
    if (!this.isSceneReady) {
      if (this._storyDialogueActive || this.dialogueOverlay?.visible) {
        this._pendingNodeSelection = node?.id ? { nodeId: node.id } : null;
        if (this.dialogueOverlay?.visible && typeof this.dialogueOverlay.hide === 'function') {
          this.dialogueOverlay.hide(true);
        }
      }
      return;
    }
    if (
      this.shopOverlay ||
      this.churchOverlay ||
      this.eventOverlay ||
      this.colosseumOverlay?.visible ||
      this._colosseumLoading ||
      this.rosterOverlay?.visible ||
      this.pauseOverlay?.visible
    )
      return;
    // An owed earned-blessing pick opens on a tap when nothing holds it (a contract reward owed
    // where the party stands comes first: the tap falls through to that page below).
    if (earnedPickOwed(this.runManager) && this._maybeOpenEarnedPick()) return;
    if (node.completed && !this.runManager.canReenterService?.(node.id)) return;
    // The node a kept contract's reward holds the party at: its settlement page (an event node's
    // own page, when it has one to read, comes first).
    if (
      node.completed &&
      contractRewardOwedAt(this.runManager, node) &&
      !this._contractOwnerBusy(node)
    ) {
      this.handleContractSettlement({ manual: true });
      return;
    }
    if (this._prologueArrivalBusy || this._prologueDepartureBusy) return;
    // Leaving the fork with Tamsin unarmed: a choice, once per Travel attempt, never a
    // gate (Continue anyway travels; Open Roster opens the roster on her).
    const departure = departureChecked ? null : unarmedDeparture(this.runManager, node);
    if (departure) {
      this._prologueDepartureBusy = true;
      const generation = this._sceneLifecycleGeneration;
      void confirmPrologueDeparture(this, departure)
        .catch(() => 'go')
        .then((choice) => {
          if (!isSceneLifecycleActive(this, generation)) return;
          this._prologueDepartureBusy = false;
          if (choice === 'go') this.onNodeClick(node, { departureChecked: true });
          else if (choice === 'roster')
            this._openRoster(this.runManager.roster.find((u) => u?.name === departure.unit));
        });
      return;
    }
    // A prologue service node: who joins there joins (the recruit card) and its arrival
    // lines play (the watchtower) before it opens.
    if (
      isPrologueRun(this.runManager) &&
      (node.type === NODE_TYPES.CHURCH ||
        node.type === NODE_TYPES.SHOP ||
        node.type === NODE_TYPES.RUINS) &&
      !this._prologueArrived?.has(node.id)
    ) {
      this.runManager.currentNodeId = node.id;
      this._prologueArrivalBusy = true;
      const generation = this._sceneLifecycleGeneration;
      void arriveAtPrologueNode(this, node)
        .catch((err) => reportAsyncError('prologue-arrival', err))
        .finally(() => {
          if (!isSceneLifecycleActive(this, generation)) return;
          this._prologueArrivalBusy = false;
          (this._prologueArrived ||= new Set()).add(node.id);
          this.onNodeClick(node);
        });
      return;
    }
    if (node.type === NODE_TYPES.CHURCH) {
      this.runManager.currentNodeId = node.id;
      this.handleChurch(node);
    } else if (node.type === NODE_TYPES.RUINS) {
      this.runManager.currentNodeId = node.id;
      this.handleRuins(node);
    } else if (node.type === NODE_TYPES.COLOSSEUM) {
      this.runManager.currentNodeId = node.id;
      this.handleColosseum(node);
    } else if (node.type === NODE_TYPES.EVENT) {
      // An event is its own page (EventController): choices, then an outcome, then
      // Continue, or a Fight that comes back here (the spoils open on return).
      this.handleEvent(node);
    } else if (node.type === NODE_TYPES.SHOP) {
      if (node?.isAmbush === true && node?.ambushCleared !== true) {
        this.battleLaunchInFlight = true;
        this.isTransitioning = true;
        this.isSceneReady = false;
        if (this.input) this.input.enabled = false;
        this.showAmbushFlash(node, this._sceneLifecycleGeneration);
        return;
      }
      this.runManager.currentNodeId = node.id;
      const pendingAmbush = this._isPendingAmbushNode?.(node) === true;
      this.handleShop(node, {
        ambushDiscount: Boolean(node?.isAmbush && (node?.ambushCleared === true || pendingAmbush)),
        pendingAmbush,
      });
    } else {
      try {
        this._showNodeFlavor?.(node);
      } catch (_) {
        /* best-effort flavor */
      }
      // Immediately lock node interactions before any async work begins.
      this.battleLaunchInFlight = true;
      this.isTransitioning = true;
      this.isSceneReady = false;
      if (this.input) this.input.enabled = false;
      void this.handleBattle(node, this._sceneLifecycleGeneration);
    }
  }

  _consumePendingNodeSelection() {
    const pending = this._pendingNodeSelection;
    if (!pending?.nodeId) return false;
    this._pendingNodeSelection = null;

    if (!this.isSceneReady || this.isTransitioning || this.battleLaunchInFlight) return false;

    const node = this.runManager?.nodeMap?.nodes?.find((entry) => entry?.id === pending.nodeId);
    if (!node) return false;

    const availableNodes = this.runManager?.getAvailableNodes?.() || [];
    const isAvailable = availableNodes.some((entry) => entry?.id === node.id);
    if (!isAvailable) return false;

    this.onNodeClick(node);
    return true;
  }

  /**
   * Enter a battle node. Resolves false when the battle could not be entered (the
   * transition refused or threw: the map is usable again), true once it started, and
   * null when nothing was attempted or the scene left meanwhile.
   */
  async handleBattle(node, lifecycleGeneration = this._sceneLifecycleGeneration) {
    if (!this.battleLaunchInFlight) return null;
    try {
      await ensureAudioUnlocked(this);
      if (!isSceneLifecycleActive(this, lifecycleGeneration)) return null;
      const audio = this.registry.get('audio');
      // The route's track plays on through the deploy screen and while the battle's
      // own track loads, then crossfades into it (a phone can take seconds to fetch
      // and decode a battle theme; releasing here left the battle's start silent).
      if (audio) {
        if (typeof audio.handOffMusic !== 'function' || !audio.handOffMusic(this, 'Battle'))
          audio.releaseMusic(this, 0);
      }

      const rm = this.runManager;
      const battleParams = rm.getBattleParams(node);
      const roster = rm.getRoster();
      const transitioned = await transitionToScene(
        this,
        'Battle',
        {
          gameData: this.gameData,
          runManager: rm,
          battleParams,
          roster,
          nodeId: node.id,
          isBoss: node.type === NODE_TYPES.BOSS,
          isElite: battleParams?.isElite || false,
        },
        { reason: TRANSITION_REASONS.ENTER_BATTLE, retryBlocked: true },
      );
      if (!isSceneLifecycleActive(this, lifecycleGeneration)) return null;
      if (transitioned === false) {
        this.battleLaunchInFlight = false;
        this.isTransitioning = false;
        this.isSceneReady = true;
        if (this.input) this.input.enabled = true;
        if (audio)
          void audio.playMusic(getMusicKey('nodeMap', this.runManager.currentAct), this, 300);
        return false;
      }
      return true;
    } catch (err) {
      if (!isSceneLifecycleActive(this, lifecycleGeneration)) return null;
      console.error('[NodeMapScene] Failed to start battle scene:', err);
      const audio = this.registry.get('audio');
      this.battleLaunchInFlight = false;
      this.isTransitioning = false;
      this.isSceneReady = true;
      if (this.input) this.input.enabled = true;
      if (audio)
        void audio.playMusic(getMusicKey('nodeMap', this.runManager.currentAct), this, 300);
      this.showTransientMessage('Failed to enter battle. Please try again.', UI_PALETTE.bad);
      return false;
    }
  }

  handleColosseum(node) {
    const audio = this.registry.get('audio');
    if (audio) audio.playMusic(MUSIC.colosseum, this, 300);

    // Reuse existing overlay only if same node + same act (state is still valid)
    if (
      this.colosseumOverlay &&
      this.colosseumOverlay._node?.id === node.id &&
      this.colosseumOverlay._actId === this.runManager.currentAct
    ) {
      this.colosseumOverlay.show(node, () => this.leaveColosseumNode(node));
      return;
    }

    // Different node/act or no overlay — destroy old if present, create fresh
    if (this.colosseumOverlay) {
      this.colosseumOverlay.hide();
      this.colosseumOverlay = null;
    }

    this._colosseumLoading = true;
    import('../ui/ColosseumOverlay.js')
      .then(({ ColosseumOverlay }) => {
        this._colosseumLoading = false;
        if (!this.scene?.isActive?.()) return;
        this.colosseumOverlay = new ColosseumOverlay(this, this.runManager, this.gameData);
        this.colosseumOverlay.show(node, () => this.leaveColosseumNode(node));
      })
      .catch((err) => {
        this._colosseumLoading = false;
        console.error('[NodeMapScene] Failed to load ColosseumOverlay:', err);
        if (!this.scene?.isActive?.()) return;
        const catchAudio = this.registry?.get?.('audio');
        if (catchAudio) {
          void catchAudio.playMusic(getMusicKey('nodeMap', this.runManager.currentAct), this, 300);
        }
        this.showTransientMessage?.('Failed to open Colosseum. Please try again.', UI_PALETTE.bad);
      });
  }

  leaveColosseumNode(node) {
    if (!this.colosseumOverlay) return;
    this.colosseumOverlay = null;
    const audio = this.registry.get('audio');
    if (audio) audio.playMusic(getMusicKey('nodeMap', this.runManager.currentAct), this, 300);
    if (node) {
      this.runManager.markNodeComplete(node.id);
      this.persistRunSave();
      this.checkActComplete();
    }
    this.drawMap();
  }

  handleChurch(node) {
    (this._churchController ||= new ChurchController(this)).handleChurch(node);
  }

  handleRuins(node) {
    (this._churchController ||= new ChurchController(this)).handleRuins(node);
  }

  showChurchOverlay(node, options = {}) {
    (this._churchController ||= new ChurchController(this)).showChurchOverlay(node, options);
  }

  leaveChurchNode() {
    (this._churchController ||= new ChurchController(this)).leaveChurchNode();
  }

  _showChurchSuccessMessage(node, functionalMessage, functionalColor, flavorType) {
    (this._churchController ||= new ChurchController(this))._showChurchSuccessMessage(
      node,
      functionalMessage,
      functionalColor,
      flavorType,
    );
  }

  _scheduleChurchFlavor(flavorType, delayMs = 600) {
    (this._churchController ||= new ChurchController(this))._scheduleChurchFlavor(
      flavorType,
      delayMs,
    );
  }

  showChurchMessage(text, color) {
    (this._churchController ||= new ChurchController(this)).showChurchMessage(text, color);
  }

  showTransientMessage(text, color = UI_PALETTE.bad) {
    if (this.transientMessage) this.transientMessage.destroy();
    clearTrackedSceneTimer(this, this._transientMessageTimer);
    this._transientMessageTimer = null;
    this.transientMessage = applyTextResolution(
      this.add.text(this.cameras.main.centerX, 96, text, {
        fontFamily: 'Arial',
        fontSize: '12px',
        color,
        backgroundColor: '#000000dd',
        padding: { x: 8, y: 4 },
      }),
    )
      .setOrigin(0.5)
      .setDepth(400);
    this._transientMessageTimer = trackSceneTimer(
      this,
      this.time?.delayedCall?.(2200, () => {
        this._transientMessageTimer = null;
        if (this.transientMessage) {
          this.transientMessage.destroy();
          this.transientMessage = null;
        }
      }),
    );
  }

  refreshChurchOverlay(node) {
    (this._churchController ||= new ChurchController(this)).refreshChurchOverlay(node);
  }

  closeChurchOverlay() {
    (this._churchController ||= new ChurchController(this)).closeChurchOverlay();
  }

  handleEvent(node, options) {
    return (this._eventController ||= new EventController(this)).handleEvent(node, options);
  }

  /** The page of a contract settlement that is earned and not yet delivered (Claim / Roster / Give up). */
  handleContractSettlement(options) {
    return (this._contractController ||= new ContractSettlementController(this)).handle(options);
  }

  showEventOverlay(node) {
    return (this._eventController ||= new EventController(this)).showEventOverlay(node);
  }

  closeEventOverlay() {
    this._contractController?.closeOverlay();
    return (this._eventController ||= new EventController(this)).closeEventOverlay();
  }

  handleShop(node, options = {}) {
    return (this._shopController ||= new ShopController(this)).handleShop(node, options);
  }

  applyDifficultyShopPricing(items) {
    return (this._shopController ||= new ShopController(this)).applyDifficultyShopPricing(items);
  }

  applyAmbushDiscount(items) {
    return (this._shopController ||= new ShopController(this)).applyAmbushDiscount(items);
  }

  applyRuinsMarkup(items) {
    return (this._shopController ||= new ShopController(this)).applyRuinsMarkup(items);
  }

  showShopOverlay(node, shopItems, options = {}) {
    return (this._shopController ||= new ShopController(this)).showShopOverlay(
      node,
      shopItems,
      options,
    );
  }

  leaveShopNode() {
    return (this._shopController ||= new ShopController(this)).leaveShopNode();
  }

  _getWeaponArtCatalog() {
    return (this._shopController ||= new ShopController(this))._getWeaponArtCatalog();
  }

  _getShopItemDetailText(entry) {
    return (this._shopController ||= new ShopController(this))._getShopItemDetailText(entry);
  }

  _saveShopState() {
    return (this._shopController ||= new ShopController(this))._saveShopState();
  }

  refreshShop() {
    return (this._shopController ||= new ShopController(this)).refreshShop();
  }

  showShopBanner(msg, color) {
    return (this._shopController ||= new ShopController(this)).showShopBanner(msg, color);
  }

  showWeaponArtsUnlockedBanner(artIds = []) {
    return (this._shopController ||= new ShopController(this)).showWeaponArtsUnlockedBanner(artIds);
  }

  _showNodeFlavor(node) {
    try {
      if (!node?.type) return;
      // An event shows its own lines on the road; once it turns into a fight it speaks
      // like any battle.
      const typeKey = node.isElite
        ? 'elite'
        : node.type === 'boss'
          ? 'boss'
          : node.type === 'recruit'
            ? 'recruit'
            : node.type === NODE_TYPES.EVENT && node.eventBattle !== true
              ? 'event'
              : 'battle';
      const flavor = this.gameData?.dialogue?.nodeFlavor;
      const act = this.runManager?.currentAct || 'act1';
      // A Descent node speaks with its own lines (the stair, the Vigil, the gate).
      const own = node.eclipse ? null : descentFlavorLines(flavor, node);
      const pool = flavor?.[typeKey];
      if (!own && !pool) return;
      const lines = own || pool[act] || pool['act3'];
      if (!Array.isArray(lines) || lines.length === 0) return;
      const poolKey = own ? `node:descent:${node.descentKey}` : `node:${act}:${typeKey}`;
      const line = this.runManager?.pickNarrativeLine?.(lines, poolKey) || lines[0];
      this.showShopBanner(line, UI_PALETTE.muted);
    } catch (_) {
      /* best-effort flavor */
    }
  }

  _showSkillDisplacementWarning(displacedSkills) {
    return (this._shopController ||= new ShopController(this))._showSkillDisplacementWarning(
      displacedSkills,
    );
  }

  closeShopOverlay() {
    return (this._shopController ||= new ShopController(this)).closeShopOverlay();
  }

  /**
   * Skip the rest of the prologue from the route map: the ending, then Home Base. A
   * save that fails leaves the map usable (input back) and offers a real retry.
   */
  _skipPrologueRest() {
    this.isTransitioning = true;
    return finishPrologue(this, { onCommitFailed: () => {} }).then((started) => {
      if (started || this._sceneShuttingDown || this.sys?.isActive?.() === false) return started;
      this.isTransitioning = false;
      return offerSkipRetry(this, () => this._skipPrologueRest());
    });
  }

  checkActComplete() {
    const rm = this.runManager;
    if (rm.pendingBattleReward) {
      this.drawMap();
      return;
    }
    // The boss's own contract reward is earned and not yet delivered: the party is held here, so
    // the act does not close over it. Its page opens; Continue (once claimed or given up) comes
    // back through here.
    const heldAt = rm.nodeMap?.nodes?.find((entry) => entry?.id === rm.currentNodeId);
    if (rm.isActComplete() && heldAt && contractRewardOwedAt(rm, heldAt)) {
      this.drawMap();
      this._maybeOpenPendingContractSettlement?.();
      return;
    }
    if (rm.isActComplete() && !isPrologueRun(rm) && !rm.isRunComplete()) {
      // The act boss's earned-blessing pick, before the act completes: a save from before the
      // pick was rolled at the victory (between that boss and the act advance) rolls it now,
      // from the same seed (the same pair); an owed pick opens, and taking or skipping it comes
      // back here. The act never advances over an owed pick.
      const boss = rm.nodeMap?.nodes?.find((entry) => entry?.id === rm.nodeMap?.bossNodeId);
      if (boss?.completed && actBossPickDue(rm, boss)) {
        prepareEarnedBlessingPick(rm, boss);
        saveServiceRun(this);
      }
      if (earnedPickOwed(rm)) {
        this.drawMap();
        this._maybeOpenEarnedPick();
        return;
      }
    }
    if (rm.isActComplete()) {
      if (isPrologueRun(rm)) {
        // The prologue's last chapter is won (here after a reload, or once its
        // rewards are claimed): the ending, then Home Base. Never RunComplete.
        this.isTransitioning = true;
        void finishPrologue(this).then((started) => {
          if (!started && !this._sceneShuttingDown) this.isTransitioning = false;
        });
      } else if (rm.isRunComplete()) {
        this.isTransitioning = true;
        rm.status = 'victory';
        const cloud = this.registry.get('cloud');
        const slot = this.registry.get('activeSlot');
        settleAndPersistEndRun(rm, this.registry.get('meta'), 'victory', {
          onSave: cloud ? (d) => pushRunSave(cloud.userId, slot, d) : null,
          slot,
        });
        void transitionToScene(
          this,
          'RunComplete',
          {
            gameData: this.gameData,
            runManager: rm,
            result: 'victory',
          },
          { reason: TRANSITION_REASONS.VICTORY },
        ).then((started) => {
          if (!started && !this._sceneShuttingDown) this.isTransitioning = false;
        });
      } else {
        this.showActCompleteBanner(async () => {
          const { unlockedArtIds, displacedSkills, actStartGrants } = rm.advanceAct();
          rm.takeActStartNotice?.(); // shown here, so the next map entry does not repeat it
          this.persistRunSave();
          this.drawMap();
          this.showWeaponArtsUnlockedBanner(unlockedArtIds);
          const paidAtActStart = describeActStartGrants(actStartGrants);
          if (paidAtActStart) void showMinorHint(this, paidAtActStart);
          await this._showSkillDisplacementWarning(displacedSkills);
        });
      }
    } else {
      this.drawMap();
      // A page that held the map has closed (a contract's Continue, a service left): an earned
      // pick still owed (an eclipsed elite's drop) opens now, else the caravan's shop.
      if (!this._maybeOpenEarnedPick()) this._maybeOpenPendingCaravanShop?.();
    }
  }

  showActCompleteBanner(onComplete) {
    const banner = applyTextResolution(
      this.add.text(this.cameras.main.centerX, this.cameras.main.centerY, 'Act Complete!', {
        fontFamily: 'Arial',
        fontSize: '24px',
        color: UI_PALETTE.accent,
        backgroundColor: '#000000dd',
        padding: { x: 20, y: 10 },
      }),
    )
      .setOrigin(0.5)
      .setAlpha(0)
      .setDepth(200);

    this.tweens.add({
      targets: banner,
      alpha: 1,
      duration: 300,
      yoyo: true,
      hold: 1200,
      onComplete: () => {
        banner.destroy();
        if (onComplete) onComplete();
      },
    });
  }
}
