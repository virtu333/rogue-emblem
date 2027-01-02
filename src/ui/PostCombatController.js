import { battleSession, isCurrentBattleSession } from './BattleSession.js';
import { persistBattleDefeat } from './BattleFatalDecision.js';
import { fallenBattleRecruits } from '../engine/BattleRecruits.js';
import { buildTerminalSummary } from '../engine/RunLedger.js';
import { bannerHeldUidOf } from '../engine/BattleBlessings.js';
import { unitIdentityKey, unitUidOf } from '../engine/UnitIdentity.js';
import { captureBattleState } from './BattleCheckpointAdapter.js';
import { recordBattleTimeline } from './BattleTimelineRecorder.js';
import { readOnlyBattleReport } from '../engine/BattleTimelineFacts.js';
import { prepareBattleRewards } from '../engine/PendingBattleRewards.js';
import { clearLevelUpNotice, oweLevelUpNotice, rewardsOwed } from '../engine/LevelUpNotice.js';
import { PendingRewardController } from './PendingRewardController.js';
import { hasDOMHost } from '../utils/domUI.js';
import { isPrologueRun, isStandaloneScriptedBattle } from '../engine/ScriptedBattle.js';
import { finishPrologue, offerPrologueLeaveRetry } from './PrologueEnding.js';
import { dropBossPicture, presentBossFall } from './BossPictures.js';
import {
  serializeUnit,
  getActTransitionKey,
  getActTransitionFollowUps,
  settleAndPersistEndRun,
} from '../engine/RunManager.js';
import { recordBattleParticipation, isMastered, getMasteryPerk } from '../engine/MasterySystem.js';
import { deedsFor } from './DeedController.js';
import { oweVictory } from '../engine/AchievementFacts.js';
import { recordVictory, victoryFacts } from './AchievementBattleController.js';
import { GrowthCeremonyController, growthCeremonies } from './GrowthCeremonyController.js';
import {
  buildNarrativeContext,
  finaleOf,
  selectDialogueEntries,
} from '../engine/NarrativeDirector.js';
import { getRating } from '../engine/TurnBonusCalculator.js';
import { GOLD_BATTLE_BONUS } from '../utils/constants.js';
import { UI_DEPTHS } from '../utils/uiDepths.js';
import {
  transitionToScene,
  transitionToSceneWithBlockedRetry,
  restartScene,
  TRANSITION_REASONS,
  TRANSITION_RESULTS,
} from '../utils/SceneRouter.js';
import { retryBooleanAction } from '../utils/retry.js';
import { resetTransitionLocks } from '../utils/sceneLoader.js';
import { MUSIC } from '../utils/musicConfig.js';
import { BossRecruitOverlay } from './BossRecruitOverlay.js';
import { prepareBossRecruit, resolveBossRecruit } from '../engine/PendingBossRecruit.js';
import { prepareThirdLord, resolveThirdLordArrival } from '../engine/PendingThirdLord.js';
import { pushRunSave } from '../cloud/CloudSync.js';
import { LordArrivalOverlay } from './LordArrivalOverlay.js';
import { projectedMeterShadow, projectedRelief, projectedShadow } from './EclipseHudController.js';
import { levelReportOf, presentQueuedProgress } from './BattlePresentationCheckpoint.js';
import { UI_PALETTE } from '../utils/uiStyles.js';
import { recordRunLordsMet } from '../engine/LordsMet.js';
import { settlementLines } from '../engine/Burdens.js';
import { gambleLines } from '../engine/BattleGoldGamble.js';
import { earnedPickOwed } from '../engine/EarnedBlessings.js';
import { contractRewardOwedAt } from '../engine/Contracts.js';
import { objectiveKindOf } from '../engine/BattleObjectives.js';
import { isGateBossParams } from '../engine/Descent.js';
import { presentEarnedBlessingPick } from './EarnedBlessingPick.js';
import { EARNED_PICK_SAVE_FAILED } from './earnedBlessingPickModel.js';
import { showMinorHint } from './HintDisplay.js';
import { mustSettleVictorySave, settleVictorySave } from './VictorySaveRetry.js';
import { battleNode } from './placeDisplay.js';
import { healerVisited } from '../engine/VillageKinds.js';
import { placeTalk } from '../engine/PlaceRecord.js';
import { foundOnFirstFall, withKnownNames } from '../engine/Profiles.js';
import { nextLineFor } from '../engine/RoadLines.js';

// Watchdog: a single RunComplete transition attempt that hangs past this is
// treated as failed so the retry loop (and ultimately the recovery UI) still runs.
const RUN_COMPLETE_TRANSITION_TIMEOUT_MS = 6000;
// The phone rail's "(16/20)" beside the weapon's name (MobileBattleHUD).
const WEAPON_USES_ANCHOR = {
  anchor: '.mobile-battle-hud:not([hidden]) .mb-uses',
  within: '.mobile-battle-hud',
};

// Settle end-of-run rewards and persist the settled run before any scene
// transition, so a reload in between cannot pay the rewards twice.
function settleEndRunForScene(scene, result) {
  const cloud = scene.registry.get('cloud');
  const slot = scene.registry.get('activeSlot');
  return settleAndPersistEndRun(scene.runManager, scene.registry.get('meta'), result, {
    onSave: cloud ? (d) => pushRunSave(cloud.userId, slot, d) : null,
    slot,
  });
}

export class PostCombatController {
  constructor(scene) {
    this.scene = scene;
    this.session = battleSession(scene);
  }

  onVictory() {
    const scene = this.scene;
    const session = battleSession(scene);
    if (session !== this.session) return false;
    if (!isCurrentBattleSession(scene, session)) return;
    if (scene.battleState === 'BATTLE_END') return;
    // The winning blow ends the battle before the action's own end: a unit that struck it from the
    // broken chest or the village still takes what ending its action there gives.
    for (const unit of scene.playerUnits || []) {
      scene._villageController?.handleUnitActionEnd?.(unit);
      scene._chestCtrl?.handleUnitActionEnd?.(unit);
    }
    scene._reinforcementsPendingThisTurn = false;
    scene.battleState = 'BATTLE_END';
    const audio = scene.registry.get('audio');
    if (audio) audio.playMusic(MUSIC.victory, scene, 0);
    scene._bossPresence?.hide?.();
    // The objective's word (ROUTED / SEIZED / ...) as a gold band; a tap moves
    // the flow on early. The canvas text remains the no-DOM fallback.
    let continueVictory = null;
    const band = hasDOMHost()
      ? scene._getCeremonies?.()?.showVictory(this.victoryBandContext(), {
          onSkip: () => continueVictory?.(),
        })
      : null;
    if (band) scene._victoryBanner = band;
    else {
      const victoryBanner = scene.add
        .text(scene.cameras.main.centerX, scene.cameras.main.centerY, 'VICTORY!', {
          fontFamily: 'monospace',
          fontSize: '28px',
          color: UI_PALETTE.accentText,
          backgroundColor: '#000000dd',
          padding: { x: 24, y: 12 },
        })
        .setOrigin(0.5)
        .setDepth(600);
      scene._victoryBanner = victoryBanner;
      scene._pinToScreen(victoryBanner);
    }
    // A prologue chapter may leave one tooltip here (P1: weapon uses refill), pointing at the
    // rail's uses count when it shows. It gets its reading time.
    const closingTip = band ? scene._prologue?.victoryTipText?.() : null;
    if (closingTip) band.addTip(closingTip, WEAPON_USES_ANCHOR);
    const bandHoldMs = closingTip ? 3200 : 1500;
    // One continuation, fired by the timer or by skipping the band.
    const afterVictoryBand = (continuation) => {
      let started = false;
      let timer = null;
      const run = () => {
        if (started || !isCurrentBattleSession(scene, session)) return undefined;
        started = true;
        timer?.remove?.(false);
        band?.release();
        return continuation();
      };
      continueVictory = run;
      timer = scene.time.delayedCall(bandHoldMs, run);
    };

    const prologueRun = isPrologueRun(scene.runManager);
    if (isStandaloneScriptedBattle(scene.battleParams, scene.runManager)) {
      // A standalone prologue chapter: its last lines, the lesson record and the
      // handoff (PrologueController.onVictory). Nothing is settled or saved.
      afterVictoryBand(async () => {
        if (!isCurrentBattleSession(scene, session) || !scene.scene?.isActive?.()) return;
        await scene._prologue.onVictory();
      });
    } else if (scene.runManager) {
      scene.clearBattleScopedDeltas(scene.playerUnits);
      scene.clearBattleScopedDeltas(scene.escapedUnits || []);
      scene.clearBattleScopedDeltas(scene.nonDeployedUnits || []);
      // Escaped units (Escape objective) survived the battle off the field.
      // Record class-mastery participation on these live deployed survivors
      // BEFORE serializing — non-deployed and fallen units gain nothing.
      const classesData = scene.gameData?.classes || null;
      const traitsData = scene.gameData?.traits || null;
      const liveSurvivors = [...scene.playerUnits, ...(scene.escapedUnits || [])];
      // The achievements read the battle before the deeds commit clears its scratch.
      const achievementFacts = victoryFacts(scene, liveSurvivors);
      // Deeds commit with the win, before the units are serialized and the
      // run is saved; their rite plays after the save (presentVictory).
      deedsFor(scene).commitVictory(liveSurvivors);
      const newlyMastered = [];
      for (const u of liveSurvivors) {
        const wasMastered = classesData ? isMastered(u, classesData, traitsData) : false;
        recordBattleParticipation(u);
        if (classesData && !wasMastered && isMastered(u, classesData, traitsData)) {
          const perk = getMasteryPerk(u, classesData, traitsData);
          newlyMastered.push({ name: u.name, className: u.className, perk });
        }
      }
      scene._newlyMasteredUnits = newlyMastered;
      // Read before serializing: serializeUnit drops the banner's stamp.
      const bannerHeldUid = bannerHeldUidOf(liveSurvivors);
      const surviving = liveSurvivors.map((u) => serializeUnit(u));
      // Roster order by unit identity (two units may share a name).
      const rosterOrder = new Map(
        (scene.runManager.roster || []).map((u, i) => [unitIdentityKey(u), i]),
      );
      const nameOrder = new Map();
      (scene.runManager.roster || []).forEach((u, i) => {
        if (!nameOrder.has(u?.name)) nameOrder.set(u?.name, i);
      });
      // Legacy battle units (no uid) fall back to the name; a new recruit sorts last.
      const orderOf = (u) =>
        rosterOrder.get(unitIdentityKey(u)) ??
        (unitUidOf(u) ? undefined : nameOrder.get(u?.name)) ??
        Infinity;
      const allUnits = [...surviving, ...(scene.nonDeployedUnits || [])].sort(
        (a, b) => orderOf(a) - orderOf(b),
      );
      const turnPressure = scene.getTurnPressureState();
      const completionGoldAward = Math.max(
        0,
        Math.floor(GOLD_BATTLE_BONUS * turnPressure.goldMultiplier),
      );
      scene._victoryPressureState = turnPressure;
      scene._completionGoldAward = completionGoldAward;
      const vaultGoldBeforeCompletion = Math.max(0, Math.trunc(scene.runManager.gold || 0));
      const hadCaravan = scene._caravanController?.hadCaravan() === true;
      const caravanSurvived = hadCaravan ? scene._caravanController.caravanSurvived() : false;
      if (hadCaravan && !caravanSurvived) {
        scene.showBriefBanner?.('Caravan destroyed.', UI_PALETTE.bad)?.catch?.(() => {});
      }
      const completionApplied = scene.runManager.completeBattle(
        allUnits,
        scene.nodeId,
        scene.goldEarned,
        {
          turnCount: scene.turnManager?.turnNumber,
          turnPar: scene.turnPar,
          // The force that fought and still stands, escaped units included (the bench is not in it).
          deployedSurvivors: liveSurvivors.length,
          completionGoldOverride: completionGoldAward,
          caravanSurvived,
          // Recruits who joined this battle and then fell have no roster
          // entry to diff against; hand over their as-joined records.
          fallenRecruits: fallenBattleRecruits(
            scene._battleRecruits,
            allUnits,
            scene.runManager.roster,
          ),
          // What the fallen did before they fell (DeedController.commitFallen).
          fallenBattleRecords: scene._fallenBattleRecords,
          // The Vigil's words (engine/Vigil.js vigilState), committed to the run's Rite here.
          riteWords: scene._vigilState?.words ?? 0,
          // Bought at a hidden shop on this map (engine/RunFeats.js counts it with the shops').
          // A healer's village also mends a lingering injury, once the battle is won.
          mendsInjury: healerVisited(scene._villageState, scene.battleConfig?.villageTile),
          fieldBuys: scene._hiddenShopState?.status === 'sold' ? 1 : 0,
          // The Unbroken Banner's held survivor, who takes its Lingering Injury.
          bannerHeldUid,
        },
      );
      // A lord recruited in this battle (a recruit node's Talk) has now joined.
      if (completionApplied) recordRunLordsMet(scene.registry?.get?.('meta'), scene.runManager);
      // What a burden took at this commit ("Debt −120 G", "Ill Omen +1") joins the band.
      if (completionApplied) {
        // What a boss who was talked to left behind (BossTalkController.js).
        if (scene._talkedDown?.trophy)
          // Joined by no-break spaces: a narrow band may break the line around the name, not in it.
          band?.addParts?.([
            `${scene._talkedDown.trophy.replaceAll(' ', '\u00a0')}\u00a0left behind`,
          ]);
        // Gambler's Toss comes first: the Debt garnishes what the toss left.
        const tossed = scene.runManager.lastBattleGoldGamble;
        if (tossed && tossed.nodeId === scene.nodeId) band?.addParts?.(gambleLines(tossed));
        const settled = scene.runManager.lastBurdenSettlement;
        if (settled && settled.nodeId === scene.nodeId) band?.addParts?.(settlementLines(settled));
        // So does a contract this victory kept or broke ("Contract kept: Gained 600 G").
        const contract = scene.runManager.lastContractSettlement;
        if (contract && contract.nodeId === scene.nodeId) band?.addParts?.(contract.lines);
        // And an Epic weapon's terms ("Hollowsong +1 shadow", "Futuresold −200 G").
        const epic = scene.runManager.lastEpicVictory;
        if (epic && epic.nodeId === scene.nodeId) band?.addParts?.(epic.lines);
      }
      const vaultGoldAfterCompletion = Math.max(0, Math.trunc(scene.runManager.gold || 0));
      scene._battleCompletionAwardedGold = completionApplied
        ? Math.max(0, vaultGoldAfterCompletion - vaultGoldBeforeCompletion)
        : 0;
      // Preserve both the win and its unclaimed choices before presentation. The
      // prologue run's rewards are authored: a chapter with loot offers it (its last
      // chapter too, before the ending); one without goes straight on (§6, §9).
      const offersRewards = () =>
        prologueRun ? Boolean(scene.battleConfig?.loot) : !scene.runManager.isRunComplete();
      if (completionApplied && offersRewards() && hasDOMHost()) {
        prepareBattleRewards(scene.runManager, scene.gameData, this.rewardContext());
        // The boss recruit draft is rolled and saved with the reward, so a
        // reload before the choice offers the same candidates. The prologue's
        // chapters are never bosses to recruit from (§8), nor is the Descent's gate
        // (act-v-descent §6.2: no boss recruit; the run goes on to the Ruins).
        if (scene.isBoss && !prologueRun && !isGateBossParams(scene.battleParams))
          prepareBossRecruit(scene.runManager, scene.gameData);
        // So is the third lord's arrival when this victory brings it due. After a
        // boss recruit it is rolled once that choice is made (the pick changes who
        // is left to arrive); a boss with no recruit to offer has no choice to wait for.
        if (!scene.runManager.pendingBossRecruit && scene.runManager.shouldTriggerThirdLord())
          prepareThirdLord(scene.runManager, scene.gameData);
      }
      // Levels from a counter that won the battle: their cards are still to come.
      if (completionApplied && offersRewards())
        oweLevelUpNotice(scene.runManager, 'level', levelReportOf(scene));
      const victorySave = scene._persistBattleRunState?.(null, { session: session });
      // Achievements only once the win is on disk: a refused save (Keep playing) or a crash
      // before it would replay this battle with them already earned. Until then they are owed:
      // the next save that lands (the route map's) records them.
      if (completionApplied) oweVictory(scene.runManager, achievementFacts);
      // So is a boss's fall: kept until the band had gone, it was lost to a player who closed
      // the game there. Kept playing unsaved, it is recorded with its last words, below.
      let bossFall = null;
      const recordSavedWin = () => {
        recordVictory(scene);
        if (!prologueRun) scene.registry.get('meta')?.restoreProfileGuesses?.();
        try {
          bossFall = this.recordBossFall();
        } catch (err) {
          console.warn('[BattleScene] recording the boss kill failed:', err);
        }
      };
      if (completionApplied && victorySave?.ok) recordSavedWin();
      const celebrate = async () => {
        if (!isCurrentBattleSession(scene, session) || !scene.scene?.isActive?.()) return;
        if (!completionApplied) {
          console.warn('[BattleScene] completeBattle no-op; skipping loot/recruit flow.');
          try {
            // Blocked-retry rides out transient cooldown/in-flight locks; the
            // lock-reset retry below is reserved for genuine failures.
            const result = await transitionToSceneWithBlockedRetry(
              scene,
              'NodeMap',
              {
                gameData: scene.gameData,
                runManager: scene.runManager,
              },
              { reason: TRANSITION_REASONS.BATTLE_COMPLETE },
            );
            if (!isCurrentBattleSession(scene, session)) return;
            if (result.status !== TRANSITION_RESULTS.STARTED) {
              console.warn('[BattleScene] completeBattle no-op transition blocked; retrying.');
              resetTransitionLocks(scene);
              const retryOk = await transitionToScene(
                scene,
                'NodeMap',
                {
                  gameData: scene.gameData,
                  runManager: scene.runManager,
                },
                { reason: TRANSITION_REASONS.BATTLE_COMPLETE },
              );
              if (!isCurrentBattleSession(scene, session)) return;
              if (!retryOk) {
                if (scene._victoryBanner) {
                  scene._victoryBanner.destroy();
                  scene._victoryBanner = null;
                }
                scene.showLootStatus?.(
                  'Transition failed. Refresh and continue run.',
                  UI_PALETTE.bad,
                );
              }
            }
          } catch (err) {
            if (!isCurrentBattleSession(scene, session)) return;
            console.warn('[BattleScene] completeBattle no-op transition failed:', err);
            if (scene._victoryBanner) {
              scene._victoryBanner.destroy();
              scene._victoryBanner = null;
            }
            scene.showLootStatus?.('Transition failed. Refresh and continue run.', UI_PALETTE.bad);
          }
          return;
        }
        try {
          // Enemy-phase counterattack levels are already in the completed-run
          // save. Present them here when victory skipped the next player turn.
          if (scene._pendingLevelUpPopups?.length || scene._pendingXpGauges?.length) {
            await presentQueuedProgress(scene, null, { session: session });
            if (!isCurrentBattleSession(scene, session)) return;
            clearLevelUpNotice(scene.runManager); // read; saved with the rewards' own writes
            if (!isCurrentBattleSession(scene, session) || !scene.scene?.isActive?.()) return;
          }
          const fall = bossFall || this.recordBossFall();
          if (fall) {
            await presentBossFall(scene, fall);
            if (!isCurrentBattleSession(scene, session)) return;
          }
        } catch (err) {
          if (!isCurrentBattleSession(scene, session)) return;
          console.warn('[BattleScene] boss defeat dialogue failed:', err);
        }

        // Deeds earned this battle: committed and saved above; the rite only shows them.
        if (scene._newDeeds?.length) await deedsFor(scene).presentVictory();
        if (!isCurrentBattleSession(scene, session)) return;
        if (!isCurrentBattleSession(scene, session) || !scene.scene?.isActive?.()) return;
        const placeTalkDue = this.placeTalkDue();
        const placeSpoke = placeTalkDue ? await this.presentPlaceTalk(placeTalkDue) : false;
        if (!isCurrentBattleSession(scene, session) || !scene.scene?.isActive?.()) return;
        if (prologueRun) {
          // The prologue run: the chapter's last lines, notes and records
          // (PrologueController.onVictory), then its authored loot or the way on
          // (the route map, or the ending after the last chapter).
          if (scene._prologue) await scene._prologue.onVictory();
          if (!isCurrentBattleSession(scene, session) || !scene.scene?.isActive?.()) return;
          if (rewardsOwed(scene.runManager)) scene.showLootScreen();
          else scene.transitionAfterBattle();
        } else if (scene.runManager.isRunComplete()) {
          // Final boss: no loot screen and no turn bonus. The run is over, so the gold could
          // never be spent, and the grade counts unspent gold against it.
          scene.transitionAfterBattle();
        } else if (scene.isBoss && !isGateBossParams(scene.battleParams)) {
          scene.showBossRecruitScreen();
        } else {
          // An ordinary battle, an elite, or the Descent's gate boss (act-v-descent §9.3: its
          // loot and the third lord as an elite's, no recruit, no act advance; the route map
          // opens on the Ruins after the loot).
          // Elite victory flavor
          if (scene.isElite) {
            try {
              const act = scene.battleParams?.act || 'act1';
              const elitePool =
                scene.gameData?.dialogue?.eliteVictory?.[act] ||
                scene.gameData?.dialogue?.eliteVictory?.act3;
              // Picked like every narrative pool (rotation, never the battle RNG: a draw
              // here, just before loot, let the pool's size shift elite loot). A place the
              // army just spoke of says no more.
              const line = placeSpoke
                ? null
                : nextLineFor(
                    scene.runManager,
                    elitePool,
                    `eliteVictory:${act}`,
                    battleNode(scene),
                  );
              if (line) {
                await scene.dialogueOverlay?.show(null, line, null);
                if (!isCurrentBattleSession(scene, session)) return;
              }
            } catch (_) {}
            if (!isCurrentBattleSession(scene, session)) return;
            if (!isCurrentBattleSession(scene, session) || !scene.scene?.isActive?.()) return;
          }
          if (scene.runManager.shouldTriggerThirdLord()) {
            scene._showThirdLordArrival();
          } else {
            scene.showLootScreen();
          }
        }
      };
      if (!completionApplied || !mustSettleVictorySave(victorySave)) {
        afterVictoryBand(celebrate);
        return;
      }
      // A win the device refused: tried again and told at once, over the band, so the band never
      // stands alone over an unsaved win. Its time starts once the player has answered.
      void settleVictorySave(scene, victorySave, () =>
        scene._persistBattleRunState(null, { session }),
      )
        .then((settled) => {
          if (settled.ok && isCurrentBattleSession(scene, session)) recordSavedWin();
        })
        .catch((err) => console.warn('[BattleScene] the unsaved victory question failed:', err))
        .then(() => {
          if (isCurrentBattleSession(scene, session)) afterVictoryBand(celebrate);
        });
    } else {
      // Standalone mode -- restart battle after delay
      scene.time.delayedCall(2000, () => {
        restartScene(scene, undefined, { reason: TRANSITION_REASONS.RETRY });
      });
    }
  }

  /**
   * The few words a place holds for a lord who knows it (engine/PlaceRecord.js), once a save, or
   * null: read with the fight won and saved, never in the prologue nor after the last battle.
   */
  placeTalkDue() {
    const { scene } = this;
    const run = scene.runManager;
    if (!run || isPrologueRun(run) || run.isRunComplete?.()) return null;
    try {
      const node = battleNode(scene);
      const talk = placeTalk(node, { meta: scene.registry.get('meta'), run });
      return talk ? { ...talk, placeId: node.place } : null;
    } catch (err) {
      console.warn('[BattleScene] a place’s talk failed:', err);
      return null;
    }
  }

  /** Show it. Heard only once read, so a closed app costs nothing. @returns {Promise<boolean>} */
  async presentPlaceTalk({ placeId, index, entries }) {
    const { scene } = this;
    try {
      await scene._showStoryDialogueOnce(`place:${placeId}:${index}`, entries, { cast: 'exact' });
      scene.registry.get('meta')?.recordPlaceTalk?.(placeId, index);
      return true;
    } catch (err) {
      console.warn('[BattleScene] a place’s talk failed:', err);
      return false;
    }
  }

  /**
   * This victory felled the map's boss: choose its last words, then record the kill, in that
   * order, so a first kill doesn't see its own flag. Called with the win already saved, so the
   * flag is never a phantom, and after the reward is drawn, so a boss's own reward never offers
   * its trophy. Null when the map had no boss; the prologue's is never recorded (§8).
   */
  recordBossFall() {
    const { scene } = this;
    if (!scene.isBoss || !scene._bossName || !scene.runManager) return null;
    const bossName = scene._resolveBossDialogueName(scene._bossName);
    const meta = scene.registry.get('meta');
    const past = buildNarrativeContext({
      meta,
      runManager: scene.runManager,
      bossName,
      battleParams: scene.battleParams,
      gameData: scene.gameData,
    });
    // One who was talked to has said his last words, and his page is whole.
    const talkedDown = scene._talkedDown?.boss === bossName;
    const lines = talkedDown ? null : scene.gameData?.dialogue?.bossEncounters?.[bossName]?.defeat;
    const entries = withKnownNames(selectDialogueEntries(lines, past), meta);
    const again = past.bossSlainCount > 0;
    if (isPrologueRun(scene.runManager)) return { bossName, entries, again };
    const found = meta ? foundOnFirstFall(meta, bossName) : [];
    meta?.recordBossSlain?.(bossName);
    if (talkedDown) meta?.nameProfile?.(bossName);
    return { bossName, entries: [...(entries || []), ...found], again };
  }

  async transitionAfterBattle() {
    const scene = this.scene;
    const session = battleSession(scene);
    if (session !== this.session) return false;
    if (!isCurrentBattleSession(scene, session)) return;
    if (scene.isTransitioningOut) return false;
    scene.isTransitioningOut = true;
    try {
      if (isPrologueRun(scene.runManager) && scene.runManager.isActComplete()) {
        // The prologue's last chapter is won: the ending, then Home Base (never
        // RunComplete, never a settlement). Pending rewards were claimed or left.
        const ended = await finishPrologue(scene, this._prologueLedgers());
        if (!isCurrentBattleSession(scene, session)) return;
        if (!ended) throw new Error('Prologue ending blocked');
        return true;
      }
      if (scene.runManager.isActComplete() && !rewardsOwed(scene.runManager)) {
        if (scene.runManager.isRunComplete()) {
          scene.runManager.status = 'victory';
          settleEndRunForScene(scene, 'victory');
          const ok = await transitionToScene(
            scene,
            'RunComplete',
            {
              gameData: scene.gameData,
              runManager: scene.runManager,
              result: 'victory',
            },
            { reason: TRANSITION_REASONS.VICTORY },
          );
          if (!isCurrentBattleSession(scene, session)) return;
          if (!ok) throw new Error('Scene transition to RunComplete blocked');
        } else {
          // A kept contract's reward earned on the boss and not yet delivered holds the party at
          // the boss: the route map settles it first, then the pick, then the act advance (the
          // map path's order, NodeMapScene.checkActComplete). Nothing advances here.
          const rm = scene.runManager;
          const bossNode = rm.nodeMap?.nodes?.find((entry) => entry?.id === rm.nodeMap?.bossNodeId);
          if (bossNode && contractRewardOwedAt(rm, bossNode)) {
            const okHeld = await transitionToScene(
              scene,
              'NodeMap',
              { gameData: scene.gameData, runManager: rm },
              { reason: TRANSITION_REASONS.BATTLE_COMPLETE },
            );
            if (!isCurrentBattleSession(scene, session)) return;
            if (!okHeld) throw new Error('Scene transition to NodeMap blocked (contract reward)');
            return true;
          }
          // An act boss's earned-blessing pick (rolled and saved with the victory) comes after
          // its rewards, recruit and lord and before the act advances, so a blessing taken here
          // belongs to this act (Second Dawn pays from the next). The act never advances over an
          // owed pick: one that cannot be shown here waits on the route map, act unadvanced.
          if (earnedPickOwed(scene.runManager)) {
            const picked = await this._presentEarnedPick(session);
            if (!isCurrentBattleSession(scene, session)) return;
            if (earnedPickOwed(scene.runManager)) {
              if (picked.outcome !== 'unavailable')
                console.warn('[BattleScene] earned pick still owed after', picked.outcome);
              const okMap = await transitionToScene(
                scene,
                'NodeMap',
                { gameData: scene.gameData, runManager: scene.runManager },
                { reason: TRANSITION_REASONS.BATTLE_COMPLETE },
              );
              if (!isCurrentBattleSession(scene, session)) return;
              if (!okMap) throw new Error('Scene transition to NodeMap blocked (earned pick)');
              return true;
            }
          }
          const fromAct = scene.runManager.currentAct;
          scene.runManager.advanceAct();
          // Save the new act now: the act card and story below can take a
          // while, and a reload during them must resume on the next act's
          // map, not on the finished one.
          scene._persistBattleRunState?.(null, { session: session });
          const toAct = scene.runManager.currentAct;
          const transKey = getActTransitionKey(fromAct, toAct, {
            finale: finaleOf(scene.runManager, scene.gameData),
          });
          const narrative = buildNarrativeContext({
            meta: scene.registry.get('meta'),
            runManager: scene.runManager,
            gameData: scene.gameData,
          });
          const entries = [transKey, ...getActTransitionFollowUps(transKey)].flatMap(
            (key) =>
              selectDialogueEntries(scene.gameData?.dialogue?.actTransitions?.[key], narrative) ||
              [],
          );
          // ACT n · region · grade, once per act (it shares the dialogue's
          // once-gate), with the story lines playing over it.
          const actCard =
            hasDOMHost() && !scene.runManager.hasShownDialogue?.(transKey)
              ? scene._getCeremonies?.()?.showActCard({
                  actId: toAct,
                  withLines: Array.isArray(entries) && entries.length > 0,
                })
              : null;
          try {
            await scene._showStoryDialogueOnce(transKey, entries, { category: 'actTransition' });
            if (!isCurrentBattleSession(scene, session)) return;
          } catch (err) {
            if (!isCurrentBattleSession(scene, session)) return;
            console.warn('[BattleScene] act transition dialogue failed:', err);
          }
          if (actCard) {
            try {
              const linesRead =
                Array.isArray(entries) &&
                entries.length > 0 &&
                !scene.dialogueOverlay?.lastSequenceSkippedAsSeen;
              if (linesRead) void actCard.close();
              else await actCard.finish();
              if (!isCurrentBattleSession(scene, session)) return;
            } catch (err) {
              if (!isCurrentBattleSession(scene, session)) return;
              console.warn('[BattleScene] act card failed:', err);
            }
          }
          const ok2 = await transitionToScene(
            scene,
            'NodeMap',
            {
              gameData: scene.gameData,
              runManager: scene.runManager,
            },
            { reason: TRANSITION_REASONS.BATTLE_COMPLETE },
          );
          if (!isCurrentBattleSession(scene, session)) return;
          if (!ok2) throw new Error('Scene transition to NodeMap blocked (act advance)');
        }
      } else {
        const ok3 = await transitionToScene(
          scene,
          'NodeMap',
          {
            gameData: scene.gameData,
            runManager: scene.runManager,
          },
          { reason: TRANSITION_REASONS.BATTLE_COMPLETE },
        );
        if (!isCurrentBattleSession(scene, session)) return;
        if (!ok3) throw new Error('Scene transition to NodeMap blocked');
      }
      return true;
    } catch (err) {
      if (!isCurrentBattleSession(scene, session)) return;
      scene.isTransitioningOut = false;
      dropBossPicture(scene);
      scene.reportLootError('transitionAfterBattle', err, {
        isElite: scene.isElite,
        battleState: scene.battleState,
        nodeId: scene.nodeId,
      });
      scene.forceTransitionAfterBattle();
      return false;
    }
  }

  /**
   * The owed earned-blessing pick, over the won battle (EarnedBlessingPick). Its take or skip
   * is saved with the battle's own run save before the act advances; a save the device refuses
   * says so (a minor hint), and the act advance's save tries again.
   * @returns {Promise<{ outcome: string }>} 'unavailable' when it could not be shown
   */
  async _presentEarnedPick(session) {
    const scene = this.scene;
    if (!hasDOMHost()) return { outcome: 'unavailable' };
    try {
      return await presentEarnedBlessingPick(scene, {
        run: scene.runManager,
        save: () => {
          const result = scene._persistBattleRunState?.(null, { session });
          if (
            result &&
            result.ok === false &&
            !['missing_slot', 'stale_session'].includes(result.reason) &&
            isCurrentBattleSession(scene, session)
          )
            void showMinorHint(scene, EARNED_PICK_SAVE_FAILED);
          return result;
        },
      });
    } catch (err) {
      console.warn('[BattleScene] earned pick failed:', err);
      return { outcome: 'unavailable' };
    }
  }

  /** Home Base did not open after the ending: Retry (the commit pays nothing twice) or Title. */
  async _offerPrologueLeaveRetry() {
    const scene = this.scene;
    const retry = async () => {
      resetTransitionLocks(scene);
      const ok = await finishPrologue(scene, this._prologueLedgers());
      if (!ok && isCurrentBattleSession(scene, battleSession(scene)))
        return this._offerPrologueLeaveRetry();
      return ok;
    };
    return offerPrologueLeaveRetry(scene, retry);
  }

  async forceTransitionAfterBattle() {
    const scene = this.scene;
    const session = battleSession(scene);
    if (session !== this.session) return false;
    if (!isCurrentBattleSession(scene, session)) return;
    resetTransitionLocks(scene);
    try {
      let ok;
      if (isPrologueRun(scene.runManager) && scene.runManager.isActComplete()) {
        ok = await finishPrologue(scene, this._prologueLedgers());
        if (!isCurrentBattleSession(scene, session)) return;
        if (!ok) void this._offerPrologueLeaveRetry();
        return;
      }
      const isRunComplete = scene.runManager?.isRunComplete?.();
      if (isRunComplete) {
        settleEndRunForScene(scene, 'victory');
        ok = await transitionToScene(
          scene,
          'RunComplete',
          {
            gameData: scene.gameData,
            runManager: scene.runManager,
            result: 'victory',
          },
          { reason: TRANSITION_REASONS.VICTORY },
        );
        if (!isCurrentBattleSession(scene, session)) return;
      } else {
        ok = await transitionToScene(
          scene,
          'NodeMap',
          {
            gameData: scene.gameData,
            runManager: scene.runManager,
          },
          { reason: TRANSITION_REASONS.BATTLE_COMPLETE },
        );
        if (!isCurrentBattleSession(scene, session)) return;
      }
      if (!ok) {
        console.error(
          '[BattleScene][LootFlow] forceTransitionAfterBattle: transition returned false',
        );
        if (isRunComplete) {
          scene.showVictoryTransitionRecovery();
        } else {
          scene.showLootStatus('Transition failed. Refresh and continue run.', UI_PALETTE.bad);
        }
      }
    } catch (err) {
      if (!isCurrentBattleSession(scene, session)) return;
      console.error('[BattleScene][LootFlow] forceTransitionAfterBattle failed', err);
      if (isPrologueRun(scene.runManager)) {
        // The prologue never opens Run Complete: retry its own way out.
        void this._offerPrologueLeaveRetry();
      } else if (scene.runManager?.isRunComplete?.()) {
        scene.showVictoryTransitionRecovery();
      } else {
        scene.showLootStatus('Transition failed. Refresh and continue run.', UI_PALETTE.bad);
      }
    }
  }

  async transitionToRunCompleteWithRetry(result = 'defeat') {
    const scene = this.scene;
    const session = battleSession(scene);
    if (session !== this.session) return false;
    if (!isCurrentBattleSession(scene, session)) return false;
    const reason = result === 'victory' ? TRANSITION_REASONS.VICTORY : TRANSITION_REASONS.DEFEAT;
    return retryBooleanAction(
      (attempt) => {
        if (!isCurrentBattleSession(scene, session)) return new Promise(() => {});
        const timeoutToken = Symbol('runcomplete_transition_timeout');
        let timeoutHandle = null;
        const timeoutPromise = new Promise((resolve) => {
          timeoutHandle = setTimeout(
            () => resolve(timeoutToken),
            RUN_COMPLETE_TRANSITION_TIMEOUT_MS,
          );
          if (typeof timeoutHandle?.unref === 'function') timeoutHandle.unref();
        });
        const ok = transitionToScene(
          scene,
          'RunComplete',
          {
            gameData: scene.gameData,
            runManager: scene.runManager,
            result,
          },
          { reason },
        );
        return Promise.race([ok, timeoutPromise]).then((outcome) => {
          if (timeoutHandle) clearTimeout(timeoutHandle);
          if (!isCurrentBattleSession(scene, session) && outcome !== true)
            return new Promise(() => {});
          if (outcome === timeoutToken) {
            console.warn(`[BattleScene] ${result} transition attempt timed out`, {
              attempt,
              result,
              timeoutMs: RUN_COMPLETE_TRANSITION_TIMEOUT_MS,
            });
            return false;
          }
          if (outcome !== true) {
            console.warn(`[BattleScene] ${result} transition attempt failed`, { attempt, result });
          }
          return outcome === true;
        });
      },
      {
        attempts: 4,
        initialDelayMs: 300,
        delayMultiplier: 2.0,
        wait: (ms) =>
          new Promise((resolve) => {
            if (scene.time?.delayedCall) scene.time.delayedCall(ms, resolve);
            else setTimeout(resolve, ms);
          }),
      },
    );
  }

  showBossRecruitScreen() {
    const scene = this.scene;
    const session = battleSession(scene);
    if (session !== this.session || !isCurrentBattleSession(scene, session)) return false;
    const overlay = new BossRecruitOverlay(scene, scene.runManager, scene.gameData);
    scene._bossRecruitOverlay = overlay;
    scene.lootGroup = overlay.displayObjects;
    overlay.show((selectedUnit) => {
      if (!isCurrentBattleSession(scene, session)) return;
      resolveBossRecruit(scene.runManager, selectedUnit);
      // A lord picked here has joined: this save has met them.
      if (selectedUnit) recordRunLordsMet(scene.registry?.get?.('meta'), scene.runManager);
      // The arrival that follows is rolled in this same save.
      if (scene.runManager.shouldTriggerThirdLord() && hasDOMHost())
        prepareThirdLord(scene.runManager, scene.gameData);
      // The choice is durable before anything else happens: a pick is on the
      // roster and a skip is final, so a reload can neither re-offer nor lose
      // it. (The join card saves first itself.)
      const joins = selectedUnit && this._canPresentJoin();
      if (!joins) scene._persistBattleRunState?.(null, { session: session });
      scene.lootGroup = null;
      scene._bossRecruitOverlay = null;
      const next = () => {
        if (!isCurrentBattleSession(scene, session)) return;
        if (scene.runManager.shouldTriggerThirdLord()) {
          scene._showThirdLordArrival();
        } else {
          scene.showLootScreen();
        }
      };
      if (joins) this._presentJoin(selectedUnit, 'boss', next);
      else next();
    });
  }

  _showThirdLordArrival() {
    const scene = this.scene;
    const session = battleSession(scene);
    if (session !== this.session || !isCurrentBattleSession(scene, session)) return false;
    const overlay = new LordArrivalOverlay(scene, scene.runManager, scene.gameData);
    scene._lordArrivalOverlay = overlay;
    scene.lootGroup = overlay.displayObjects;
    overlay.show((selectedUnit) => {
      if (!isCurrentBattleSession(scene, session)) return;
      resolveThirdLordArrival(scene.runManager, selectedUnit);
      recordRunLordsMet(scene.registry?.get?.('meta'), scene.runManager);
      scene.lootGroup = null;
      scene._lordArrivalOverlay = null;
      const joined = selectedUnit && scene.runManager.roster?.includes?.(selectedUnit);
      const next = () => {
        if (isCurrentBattleSession(scene, session)) scene.showLootScreen();
      };
      if (joined && this._canPresentJoin()) this._presentJoin(selectedUnit, 'lord', next);
      else {
        // The choice is durable before anything follows it (a join card saves first).
        scene._persistBattleRunState?.(null, { session: session });
        next();
      }
    });
  }

  _canPresentJoin() {
    return hasDOMHost() && GrowthCeremonyController.available();
  }

  /**
   * "Joins your army" for a unit already added to the roster: the join is
   * saved first (the won battle and its pending rewards are already saved),
   * so a refresh during the card can neither lose nor repeat the recruit.
   */
  _presentJoin(unit, kind, next) {
    const scene = this.scene;
    const session = battleSession(scene);
    if (session !== this.session || !isCurrentBattleSession(scene, session)) return false;
    let card = null;
    try {
      scene._persistBattleRunState?.(null, { session: session });
      card = growthCeremonies(scene)?.showRecruit({ unit, kind });
    } catch (err) {
      console.warn('[PostCombatController] join card failed:', err);
    }
    void Promise.resolve(card)
      .catch((err) => console.warn('[PostCombatController] join card failed:', err))
      .then(() => {
        if (scene.scene?.isActive?.() === false || scene.sys?.isActive?.() === false) return;
        next();
      });
  }

  /** Turn · par · rank for the victory band (presentation only). */
  victoryBandContext() {
    const s = this.scene;
    const turn = s.turnManager?.turnNumber;
    let rating = null;
    try {
      if (Number.isFinite(s.turnPar) && s.turnBonusConfig && Number.isFinite(turn))
        rating = getRating(turn, s.turnPar, s.turnBonusConfig)?.rating || null;
    } catch {
      rating = null;
    }
    return {
      // The kind the battle was played as: a defeat map's word is SLAIN, never ROUTED.
      objective: s._talkedDown ? 'relieved' : objectiveKindOf(s.battleConfig),
      turn,
      par: Number.isFinite(s.turnPar) ? s.turnPar : null,
      rating,
      // The Eclipse: the shadow this victory commits (null when the clock is off),
      // and the flare an act boss's fall lifts.
      shadowGain: projectedShadow(s),
      // Of that, what reaches the sun's capped meter (the land takes all of it).
      shadowMeterGain: projectedMeterShadow(s),
      shadowRelief: projectedRelief(s),
    };
  }

  /** The live chapter's lesson ledgers for the prologue's ending (none after a reload). */
  _prologueLedgers() {
    const p = this.scene._prologue;
    return { taught: p?.taught || [], practised: p?.lessons?.practised || [] };
  }

  rewardContext() {
    const s = this.scene;
    return {
      nodeId: s.nodeId,
      // The prologue's authored rewards (data/prologue.json chapter `loot`).
      authoredLoot: s.battleConfig?.loot || null,
      isElite: s.isElite,
      isBoss: s.isBoss,
      goldEarned: s.goldEarned,
      turnPar: s.turnPar,
      turnBonusConfig: s.turnBonusConfig,
      turnNumber: s.turnManager?.turnNumber,
      // Patient Dawn's turns in the par, so Dawn Tithe counts the map's own par.
      blessingParTurns: s.battleParams?.blessingParTurns || 0,
      victoryPressureState: s._victoryPressureState,
      completionGoldAward: s._completionGoldAward,
      battleCompletionAwardedGold: s._battleCompletionAwardedGold,
      metaEffects: s.runManager?.metaEffects,
      // The save's slain bosses (the live meta, never the run's snapshot): the trophies they
      // unlock join the loot draw (docs/specs/epic-weapons.md §4).
      bossSlain: s.registry?.get?.('meta')?.getStoryFlags?.()?.bossSlain || null,
    };
  }

  showLootScreen() {
    const scene = this.scene;
    const session = battleSession(scene);
    if (session !== this.session || !isCurrentBattleSession(scene, session)) return false;
    const audio = scene.registry.get('audio');
    if (audio) audio.playMusic(MUSIC.loot, scene, 300);
    prepareBattleRewards(scene.runManager, scene.gameData, this.rewardContext());
    scene._persistBattleRunState?.(null, { session: session });
    scene._lootController = new PendingRewardController(scene, {
      onLeave: () => this.transitionAfterBattle(),
      onComplete: () => this.transitionAfterBattle(),
    });
    scene.lootGroup = scene._lootController.lootGroup;
    this._showMasteryNotice();
  }

  // Transient toast announcing units that mastered their class this battle.
  // Non-blocking (rides on top of the loot screen), mirrors showLootStatus.
  _showMasteryNotice() {
    const scene = this.scene;
    const mastered = scene._newlyMasteredUnits;
    if (!Array.isArray(mastered) || mastered.length === 0) return;
    scene._newlyMasteredUnits = null;
    const rewards = scene._lootController?.mobileRewards;
    if (rewards?.visible) {
      rewards.masteryNotices = mastered;
      rewards.render();
      // A class mastered is growth: a sealed beat stamps it over the rewards.
      const first = mastered[0];
      growthCeremonies(scene)?.showSealed({
        title:
          mastered.length === 1
            ? `${first.name} mastered ${first.className}`
            : `${mastered.length} classes mastered`,
        detail: mastered
          .map((m) => m.perk?.name)
          .filter(Boolean)
          .join(' · '),
        skillId: 'mastery',
      });
      return;
    }
    const cam = scene.cameras.main;
    const lines = mastered
      .slice(0, 3)
      .map((m) => `${m.name} mastered ${m.className}!` + (m.perk?.name ? ` (${m.perk.name})` : ''));
    const text = scene.add
      .text(cam.centerX, 40, lines.join('\n'), {
        fontFamily: 'monospace',
        fontSize: '11px',
        color: UI_PALETTE.accentText,
        align: 'center',
        backgroundColor: '#000000cc',
        padding: { x: 10, y: 6 },
      })
      .setOrigin(0.5, 0)
      // Above the battle's own overlays.
      .setDepth(UI_DEPTHS.MASTERY_NOTICE);
    scene._pinToScreen?.(text);
    scene.tweens.add({
      targets: text,
      alpha: 0,
      delay: 3200,
      duration: 900,
      onComplete: () => text.destroy(),
    });
  }

  showLootStatus(message, color = UI_PALETTE.bad) {
    const scene = this.scene;
    const cam = scene.cameras.main;
    const status = scene.add
      .text(cam.centerX, cam.height - 44, message, {
        fontFamily: 'monospace',
        fontSize: '10px',
        color,
        backgroundColor: '#000000cc',
        padding: { x: 8, y: 4 },
      })
      .setOrigin(0.5)
      .setDepth(799);
    scene._pinToScreen(status);
    scene.time.delayedCall(1500, () => {
      if (status && status.active) status.destroy();
    });
  }

  reportLootError(context, err, extra = {}) {
    const scene = this.scene;
    console.error('[BattleScene][LootFlow]', context, extra, err);
    scene.showLootStatus('Loot error. Check console log.', UI_PALETTE.bad);
  }

  /** How the army stood when the run was lost (RunLedger.buildTerminalSummary); null on any failure. */
  terminalSummary() {
    const scene = this.scene;
    try {
      const rm = scene.runManager;
      return buildTerminalSummary({
        roster: rm.roster,
        survivors: [...(scene.playerUnits || []), ...(scene.escapedUnits || [])].filter(
          (u) => Number(u.currentHP) > 0,
        ),
        benched: scene.nonDeployedUnits || [],
        fallenRecruits: fallenBattleRecruits(
          scene._battleRecruits,
          [
            ...(scene.playerUnits || []),
            ...(scene.escapedUnits || []),
            ...(scene.nonDeployedUnits || []),
          ],
          rm.roster,
        ),
        fallenBattleRecords: scene._fallenBattleRecords,
        turnCount: scene.turnManager?.turnNumber,
        isValidUnit: (unit) => rm._isValidSerializedUnit(unit),
      });
    } catch (error) {
      console.warn('[PostCombat] terminal summary unavailable:', error);
      return null;
    }
  }

  onDefeat() {
    const scene = this.scene;
    const session = battleSession(scene);
    if (session !== this.session) return false;
    if (!isCurrentBattleSession(scene, session)) return;
    if (scene.battleState === 'BATTLE_END') return;
    if (scene._prologue) {
      // A prologue chapter never loses: a declined (or unoffered) rewind restarts
      // the chapter before any defeat is persisted or the run fails.
      scene._prologue.onDefeatIntercept({ accepted: true });
      return;
    }
    if (scene.runManager?.battleInProgress) {
      try {
        scene._timelineFacts = [...(scene._timelineFacts || []), 'Defeat. The run has ended.'];
        recordBattleTimeline(
          scene,
          captureBattleState(scene, { rngSeed: scene.runManager.rngSeed }),
        );
        scene.runManager.lastBattleReport = readOnlyBattleReport(scene._battleTimeline);
      } catch (error) {
        if (!isCurrentBattleSession(scene, session)) return;
        console.warn('[Timeline] terminal report unavailable:', error);
      }
    }
    const defeatBossName = scene.isBoss ? scene._resolveBossDialogueName?.(scene._bossName) : null;
    const defeatContext = {
      defeatedBy: defeatBossName || scene._commanderKillerName || null,
      wasBoss: Boolean(defeatBossName),
      nodeId: scene.nodeId, // where on the road (the run-end screen's thread)
      // The final board, taken before failRun clears the checkpoint (the credits read it).
      terminal: this.terminalSummary(),
    };
    if (scene.runManager?.battleInProgress || scene._defeatDecision) {
      const result = persistBattleDefeat(scene, defeatContext);
      if (!result.ok) {
        scene.showVisionDialog({
          title: 'Defeat could not be saved',
          body: 'The battle is paused. Retry saving to finish this run. Closing the app now may return to the previous saved decision.',
          confirmLabel: 'Retry save',
          cancelLabel: 'Retry save',
          onConfirm: () => this.onDefeat(),
          onCancel: () => this.onDefeat(),
        });
        return;
      }
    }
    scene._reinforcementsPendingThisTurn = false;
    scene.battleState = 'BATTLE_END';
    scene.clearInspectionVisuals();
    scene.hideActionMenu();
    const audio = scene.registry.get('audio');
    if (audio) audio.playMusic(MUSIC.defeat, scene, 0);
    scene._bossPresence?.hide?.();
    const band = hasDOMHost()
      ? scene._getCeremonies?.()?.showDefeat({
          commanderName: scene._fallenCommander?.name || null,
        })
      : null;
    if (!band) {
      const defeatBanner = scene.add
        .text(scene.cameras.main.centerX, scene.cameras.main.centerY, 'DEFEAT', {
          fontFamily: 'monospace',
          fontSize: '28px',
          color: UI_PALETTE.bad,
          backgroundColor: '#000000dd',
          padding: { x: 24, y: 12 },
        })
        .setOrigin(0.5)
        .setDepth(600);
      scene._pinToScreen(defeatBanner);
    }

    if (scene.runManager) {
      scene.clearBattleScopedDeltas(scene.playerUnits);
      scene.clearBattleScopedDeltas(scene.nonDeployedUnits || []);
      // Narrative memory: attribute the run's end. A defeat inside a boss
      // battle is credited to the boss; otherwise to whoever felled the
      // commander (may be null for e.g. field-empty losses).
      if (!scene._defeatDecision?.durable) {
        scene.runManager.failRun(defeatContext);
        scene._persistBattleRunState?.(null, { session: session });
      }
      scene.time.delayedCall(2000, async () => {
        if (!isCurrentBattleSession(scene, session) || !scene.scene?.isActive?.()) return;
        // Clear any stale transition locks -- the 2s delay gives legitimate
        // in-flight transitions plenty of time to finish.
        resetTransitionLocks(scene);
        const transitioned = await scene.transitionToRunCompleteWithRetry('defeat');
        if (!isCurrentBattleSession(scene, session)) return;
        if (!transitioned && scene.scene?.isActive?.()) scene.showDefeatTransitionRecovery();
      });
    } else {
      // Standalone mode -- restart battle after delay
      scene.time.delayedCall(2000, () => {
        if (!isCurrentBattleSession(scene, session)) return;
        restartScene(scene, undefined, { reason: TRANSITION_REASONS.RETRY });
      });
    }
  }

  destroy() {
    this.scene = null;
  }
}
