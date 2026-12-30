import { isCurrentBattleSession } from './BattleSession.js';
import { cantoRuleFor } from '../engine/CantoRule.js';
import { observeHistoryAction } from './BattleHistoryRecorder.js';
import { revealSettledVision } from './BattleActionCompletion.js';
import { findBattleEntity, isBattleEntityId } from '../engine/BattleEntityIdentity.js';
import { readActionContinuation } from '../engine/ActionContinuation.js';
import { LevelUpPopup } from './LevelUpPopup.js';
import { battleLevelUpReroll } from './LevelUpRerollController.js';
import { gridDistance } from '../engine/Combat.js';
import { levelSpan } from '../engine/LevelUpNotice.js';
import { levelUpKind } from './growthContent.js';
import { safeBattlePresentation } from './safeBattlePresentation.js';
import { xpGaugeFor } from './XpGaugeController.js';
import { progressSteps } from './xpGaugeModel.js';
import { restUnitAppearance } from './UnitRestAppearance.js';
import { refreshUnitAction } from '../engine/ActionRefresh.js';

// Save fields are untrusted; the one definition of the shape lives in the engine.
export { readActionContinuation };

// A confirmed player attack is saved before any roll is revealed. Resume
// replays exactly this attack from the saved RNG state (so the outcome is
// identical) instead of letting a refresh swap it for a different action.
// Save fields are untrusted; validate the shape before replaying anything.
export function readCommittedAction(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  if (value.kind === 'area_strike') return readAreaStrikeIntent(value);
  if (value.kind !== 'attack') return null;
  const id = isBattleEntityId;
  if (!id(value.unitId) || !id(value.targetId) || value.unitId === value.targetId) return null;
  if (typeof value.unitName !== 'string' || !value.unitName.trim()) return null;
  let weaponArt = null;
  if (value.weaponArt != null) {
    const art = value.weaponArt;
    if (
      typeof art !== 'object' ||
      typeof art.artId !== 'string' ||
      !art.artId ||
      !Number.isInteger(art.weaponIndex) ||
      art.weaponIndex < -1
    )
      return null;
    weaponArt = { artId: art.artId, weaponIndex: art.weaponIndex };
    // Optional (newer saves): the art weapon's uid survives the equipped-first
    // reorder on confirm. Legacy intents resolve by index as before.
    if (typeof art.weaponUid === 'string' && art.weaponUid && art.weaponUid.length <= 64)
      weaponArt.weaponUid = art.weaponUid;
  }
  // Gambler's Coin modifiers the forecast already rolled (null = not rolled).
  let gamblerAtkDelta = null;
  if (value.gamblerAtkDelta != null) {
    const g = value.gamblerAtkDelta;
    const side = (v) => v === null || v === undefined || (Number.isInteger(v) && Math.abs(v) <= 99);
    if (typeof g !== 'object' || Array.isArray(g) || !side(g.attacker) || !side(g.defender))
      return null;
    const pick = (v) => (Number.isInteger(v) ? v : null);
    if (pick(g.attacker) !== null || pick(g.defender) !== null)
      gamblerAtkDelta = { attacker: pick(g.attacker), defender: pick(g.defender) };
  }
  // Blink Strike: the attack of a warp already settled in this checkpoint (resume replays it
  // as a Blink Strike: no Canto, named in the history). Only `true` or absent is valid.
  if (value.warpStrike !== undefined && value.warpStrike !== true) return null;
  return {
    kind: 'attack',
    unitId: value.unitId,
    unitName: value.unitName,
    targetId: value.targetId,
    weaponArt,
    ...(gamblerAtkDelta ? { gamblerAtkDelta } : {}),
    ...(value.warpStrike === true ? { warpStrike: true } : {}),
  };
}

// Presentation must never be the only thing preventing a resolved action from
// reaching storage. Resume runs this small continuation, never combat or XP.
export function captureResolvedAction(scene, continuation, { session, preserveRng = false } = {}) {
  if (!isCurrentBattleSession(scene, session)) return false;
  if (scene._fatalDecision || scene._fatalCapturePending || scene._defeatDecision) return;
  scene.commitVisionSnapshotIfPending?.();
  scene._pendingActionCompletion = continuation;
  return scene._captureSuspendCheckpoint?.({ session, preserveRng }) === true;
}

/**
 * Show what the last action's XP did (docs/specs/exp-bars.md §2.2): for each unit in
 * award order, its EXP gauge (`scene._pendingXpGauges`), then its level-up cards
 * (`scene._pendingLevelUpPopups`), then the prologue's level-up beat after each card.
 * Every gain is applied before this runs; it only draws. A gauge never opens over a
 * blocking prologue note: it waits for the chapter's presentation to settle (idle()).
 *
 * Pending cards make the boundary a recovery (classifyBattleBoundary), so a
 * `continuation` is captured before they show; gauges alone are presentation only and
 * capture nothing (a refresh mid-gauge loses only the animation).
 */
export async function presentQueuedProgress(scene, continuation = null, { session } = {}) {
  if (!isCurrentBattleSession(scene, session)) return;
  if (scene._fatalDecision || scene._fatalCapturePending || scene._defeatDecision) return;
  const cards = scene._pendingLevelUpPopups || [];
  const gauges = scene._pendingXpGauges || [];
  if (!cards.length && !gauges.length) return;
  scene._pendingLevelUpPopups = [];
  scene._pendingXpGauges = [];
  if (continuation && cards.length) captureResolvedAction(scene, continuation, { session });
  for (const step of progressSteps(gauges, cards)) {
    if (!isCurrentBattleSession(scene, session)) return;
    const gauge = step.gauge ? presentXpGauge(scene, step.gauge, { session }) : null;
    if (gauge) {
      await gauge;
      if (!isCurrentBattleSession(scene, session)) return;
    }
    for (const card of step.cards) {
      if (!isCurrentBattleSession(scene, session)) return;
      await presentLevelUpCard(scene, card, { session, cards });
    }
  }
}

/** The queued level-up cards as levels given, a unit each (engine/LevelUpNotice.js). */
export function levelReportOf(scene) {
  const byUnit = new Map();
  for (const card of scene._pendingLevelUpPopups || []) {
    const unit = findBattleEntity(scene, card, ['playerUnits']);
    if (!unit) continue;
    const entry = byUnit.get(unit) || { unit, levelUps: [], learned: [] };
    byUnit.set(unit, entry);
    entry.levelUps.push(card.levelUp);
    entry.learned.push(...(card.learnedNames || []));
  }
  return [...byUnit.values()].map((entry) => ({ ...entry, ...levelSpan(entry.levelUps) }));
}

/** The old name: level-up cards are now part of the XP progress queue. */
export const presentQueuedLevelUps = presentQueuedProgress;

/**
 * One gauge, or null when none can show (headless: no DOM host). Returning null keeps a
 * queue with nothing to draw synchronous up to its first card, as it was before gauges.
 */
function presentXpGauge(scene, record, { session }) {
  let gauge = null;
  safeBattlePresentation('xp gauge', () => (gauge = xpGaugeFor(scene)), { scene });
  if (!gauge) return null;
  return (async () => {
    // Never over a prologue note or line still on screen: its beat settles first.
    if (scene._prologue?.isPresenting?.())
      await safeBattlePresentation('xp gauge prologue wait', () => scene._prologue.idle(), {
        scene,
      });
    if (!isCurrentBattleSession(scene, session)) return;
    await safeBattlePresentation('xp gauge', () => gauge.play(record), { scene });
  })();
}

async function presentLevelUpCard(scene, card, { session, cards = [] }) {
  const { unitName, unitId, levelUp, learnedNames } = card;
  const unit = findBattleEntity(scene, { unitId, unitName }, ['playerUnits']);
  if (!unit) return;
  // Branching Threads: the card's Reroll, committed over this boundary's checkpoint.
  const reroll = battleLevelUpReroll(scene, card, { session, cards });
  safeBattlePresentation('level-up sound', () => scene._playLevelUpSfx(levelUpKind(levelUp)), {
    scene,
  });
  safeBattlePresentation('level-up HP', () => scene.updateHPBar(unit), { scene });
  try {
    await safeBattlePresentation(
      'level-up popup',
      () => new LevelUpPopup(scene, unit, levelUp, false, learnedNames, null, { reroll }).show(),
      { scene },
    );
  } finally {
    if (isCurrentBattleSession(scene, session))
      safeBattlePresentation('level-up sound cleanup', () => scene._stopLevelUpSfx(), { scene });
  }
  // A prologue chapter's level-up note reads right after the card.
  if (scene._prologue && isCurrentBattleSession(scene, session))
    await safeBattlePresentation('prologue level-up note', () => scene._prologue.onLevelUp(unit), {
      scene,
    });
}

/**
 * A refresh (Gambit, Galeforce) starts the actor's next action, so what finishUnitAction
 * would have cleared about the last one goes too: the chosen art, the combat's roll
 * session, open menus and target lists, and the move's undo point (`preMoveLoc`, the
 * pre-move fog). Not the unit's action: nothing is dimmed or marked acted.
 */
function clearRefreshedActionState(scene) {
  scene._clearCombatRollSession?.();
  scene._clearSelectedWeaponArt?.();
  safeBattlePresentation('refresh menu cleanup', () => scene.hideActionMenu?.(), { scene });
  scene.healTargets = [];
  scene.staffRelocateTargets = [];
  scene.staffRelocateAlly = null;
  scene.staffRelocateTiles = [];
  scene.inEquipMenu = false;
  scene.preMoveLoc = null;
  scene._preFogSnapshot = null;
  scene.cantoRange = null;
  scene._cantoPending = null;
}

/** A saved weapon-art reference ({ artId, weaponIndex, weaponUid? }), or null. */
function readSavedArt(art) {
  if (
    !art ||
    typeof art !== 'object' ||
    typeof art.artId !== 'string' ||
    !art.artId ||
    !Number.isInteger(art.weaponIndex) ||
    art.weaponIndex < -1
  )
    return null;
  return {
    artId: art.artId,
    weaponIndex: art.weaponIndex,
    ...(typeof art.weaponUid === 'string' && art.weaponUid && art.weaponUid.length <= 64
      ? { weaponUid: art.weaponUid }
      : {}),
  };
}

/**
 * A chosen-center strike saved before it is applied (AreaTargetingController.commitIntent):
 * the caster, its art and weapon, and the center. Resume checks it is still legal.
 */
function readAreaStrikeIntent(value) {
  if (!isBattleEntityId(value.unitId)) return null;
  if (typeof value.unitName !== 'string' || !value.unitName.trim()) return null;
  const c = value.center;
  const coord = (n) => Number.isInteger(n) && n >= 0 && n < 256;
  if (!c || typeof c !== 'object' || !coord(c.col) || !coord(c.row)) return null;
  const weaponArt = readSavedArt(value.weaponArt);
  if (!weaponArt) return null;
  return {
    kind: 'area_strike',
    unitId: value.unitId,
    unitName: value.unitName,
    center: { col: c.col, row: c.row },
    weaponArt,
  };
}

export function completeResolvedAction(scene, continuation, { session } = {}) {
  if (!isCurrentBattleSession(scene, session)) return false;
  scene._pendingActionCompletion = null;
  continuation = readActionContinuation(continuation);
  if (!continuation) return;
  if (scene.checkBattleEnd?.()) return;
  const actor = findBattleEntity(scene, continuation, ['playerUnits']);
  const unit = actor?.currentHP <= 0 ? null : actor;
  const gambit =
    continuation.kind === 'combat' &&
    unit &&
    continuation.gambitTriggered &&
    !unit._gambitUsedThisTurn;
  // Galeforce (a kill-move art): the actor alone moves and acts again. Commander's
  // Gambit, which refreshes the actor too, wins when both fire (it is checked first).
  const galeforce = continuation.kind === 'combat' && unit && continuation.refreshActor === true;
  if (gambit) {
    unit._gambitUsedThisTurn = true;
    for (const ally of scene.playerUnits) {
      if (
        ally.currentHP <= 0 ||
        (ally !== unit && gridDistance(unit.col, unit.row, ally.col, ally.row) > 1)
      )
        continue;
      observeHistoryAction(scene, 'refreshed', unit, ally, `Commander's Gambit`);
      // The shared refresh: a Onrush Charm proc on this kill is used up by it.
      refreshUnitAction(ally);
      safeBattlePresentation('Gambit tint', () => restUnitAppearance(scene, ally), { scene });
    }
  } else if (galeforce) {
    observeHistoryAction(scene, 'refreshed', unit, null, 'acts again after the kill');
    refreshUnitAction(unit);
    safeBattlePresentation('Galeforce tint', () => restUnitAppearance(scene, unit), { scene });
  } else if (unit) {
    const afterCombat = continuation.kind === 'combat' || continuation.afterCombat === true;
    scene.finishUnitAction(unit, {
      session,
      skipCanto:
        continuation.skipCanto === true || (afterCombat && cantoRuleFor(unit) === 'noncombat'),
      ...(afterCombat ? { afterCombat: true } : {}),
    });
    return;
  }
  if (gambit || galeforce) clearRefreshedActionState(scene);
  scene.selectedUnit = null;
  scene.battleState = 'PLAYER_IDLE';
  safeBattlePresentation('resolved action highlights', () => scene.grid.clearAttackHighlights(), {
    scene,
  });
  scene.attackTargets = [];
  scene.commitVisionSnapshotIfPending?.();
  scene._timelineBoundary = 'player_action';
  // (As before Galeforce: a Gambit trigger is noted even when its actor fell.)
  if (continuation.gambitTriggered && (gambit || !galeforce))
    scene._timelineFacts = [
      ...(scene._timelineFacts || []),
      "Commander's Gambit refreshed nearby allies.",
    ];
  else if (galeforce)
    scene._timelineFacts = [...(scene._timelineFacts || []), `${unit.name} can act again.`];
  revealSettledVision(scene);
  scene._captureSuspendCheckpoint?.({ session });
  // The actor may have fallen before resume, or Gambit may have left no one
  // available. Completion still owes the phase check for the surviving roster.
  scene.turnManager.checkPlayerPhaseComplete();
}
