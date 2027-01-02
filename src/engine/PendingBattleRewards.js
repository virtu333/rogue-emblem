import { generateLootChoices, calculateSkipLootBonus, scrollsNotYet } from './LootSystem.js';
import { ownedLegendaryNames } from './LegendaryOwnership.js';
import { getRating, calculateBonusGold } from './TurnBonusCalculator.js';
import { buildPrologueLootChoices } from './Prologue.js';
import { isPrologueRun } from './ScriptedBattle.js';
import { rerollsGranted, rerollsLeft, rerollsSpent } from './RerollPool.js';
import { gambleSummary } from './BattleGoldGamble.js';
import { applyLotteryCards, lotteryDrawParams } from './LotteryLoot.js';
import { dawnTitheGold, shrineBoonsOf } from './ShrineBoons.js';
import { lootGoldMultiplierOf } from './TwistedBoons.js';
import { arrivalForgeSteps, forgeOnArrival } from './SmithsExile.js';
import { lootActAheadOf, lootChoiceDeltaOf } from './TradeBoons.js';
import { lootActFor } from './Descent.js';
import { unlockedTrophyNames } from './EpicWeapons.js';
import {
  LOOT_CHOICES,
  ELITE_LOOT_CHOICES,
  ELITE_MAX_PICKS,
  GOLD_LOOT_REWARD_MULTIPLIER,
  LOOT_VULNERARY_BUNDLE,
} from '../utils/constants.js';
import { withCommas } from '../utils/numberText.js';

/**
 * The parameters a battle's random loot draw is made with, saved on the reward record
 * (`record.draw`) so a Branching Threads reroll draws exactly as the original did.
 * Pure: reads the reward context only.
 */
export function rewardDrawParams(run, ctx) {
  const meta = ctx.metaEffects || null;
  const pressure = Number(ctx.victoryPressureState?.goldMultiplier ?? 1);
  // The tables the draw reads: the act's own, but in the Descent the act before it
  // (lootTables.finalBoss pays gold only; act-v-descent §2.3 rule 3). Collector's Eye draws
  // from a later act's (engine/TradeBoons.js), never past Act IV.
  const actId = lootActAheadOf(run, lootActFor(run));
  // The boss trophies this save has unlocked (docs/specs/epic-weapons.md §4), from the live
  // meta's story flags: frozen here so a reroll or a reload offers from the same pool.
  const epicTrophies = unlockedTrophyNames(
    run.gameData?.weapons,
    ctx.bossSlain,
    actId,
    run.gameData?.enemies,
  );
  return {
    actId,
    isElite: ctx.isElite === true,
    isBoss: ctx.isBoss === true,
    lootWeaponQualityBonus: meta?.lootWeaponQualityBonus ?? meta?.lootWeaponWeightBonus ?? 0,
    lootCategoryWeightBonuses: meta?.lootCategoryWeightBonuses
      ? structuredClone(meta.lootCategoryWeightBonuses)
      : null,
    goldMultiplier: Number.isFinite(pressure) ? pressure : 1,
    // Hollow Sun's Favor: what gold loot cards are worth (engine/TwistedBoons.js); absent without
    // it, so an unblessed draw (and every record saved before) is exactly as it was.
    ...(lootGoldMultiplierOf(run) !== 1 ? { lootGoldMultiplier: lootGoldMultiplierOf(run) } : {}),
    // Collector's Eye's cost: fewer cards to choose from (engine/TradeBoons.js); absent without it,
    // so an unblessed draw (and every record saved before) is exactly as it was.
    ...(lootChoiceDeltaOf(run) !== 0 ? { choiceCountDelta: lootChoiceDeltaOf(run) } : {}),
    // Smith's Exile: the forge steps a drawn weapon arrives with (engine/SmithsExile.js); absent
    // without it, so an unblessed draw (and every record saved before) is exactly as it was.
    ...(arrivalForgeSteps(run) > 0 ? { arrivalForge: arrivalForgeSteps(run) } : {}),
    // Lottery Loot: which table its card comes from (engine/LotteryLoot.js); absent without it.
    ...(lotteryDrawParams(run, { nodeId: ctx.nodeId || run.currentNodeId }) || {}),
    // Act I's first battle holds no scrolls (LootSystem.scrollsNotYet). The victory is already
    // counted when its reward is prepared. Frozen here, so a reroll draws by the same rule.
    ...(scrollsNotYet(run.gameData?.lootTables?.[actId], run.completedBattles)
      ? { withoutScrolls: true }
      : {}),
    // Absent until a trophy is unlocked, so every record saved before draws as it did.
    ...(epicTrophies.length > 0 ? { epicTrophies } : {}),
  };
}

/**
 * How many cards a battle's loot offers: three, four for an elite, fewer with Collector's Eye
 * (the draw's `choiceCountDelta`), never fewer than one.
 */
export function rewardChoiceCount(draw) {
  const base = draw?.isElite ? ELITE_LOOT_CHOICES : LOOT_CHOICES;
  const delta = Math.trunc(Number(draw?.choiceCountDelta) || 0);
  return Math.max(1, base + Math.min(0, delta));
}

/**
 * Roll a battle's random item choices: the one draw the first offer and every reroll
 * share, so they cannot drift. Uses Math.random (as it always has); the Poultice bundle
 * and the late-pressure gold multiplier apply here. Accessory skills and weapon-art
 * spawns ride generateLootChoices itself. Lottery Loot's card replaces the last one after the
 * battle's own draw, on its own stream (`round`: 0 for the first offer, n for the n-th reroll).
 */
export function rollBattleRewardChoices(run, data, draw, { round = 0 } = {}) {
  const drawn = generateLootChoices(
    draw.actId || run.currentAct,
    data.lootTables,
    data.weapons,
    run.getConsumableCatalog(),
    rewardChoiceCount(draw),
    draw.lootWeaponQualityBonus || 0,
    data.accessories,
    data.whetstones,
    run.roster,
    draw.isBoss === true,
    draw.isElite === true,
    run.getWeaponArtSpawnConfig(),
    {
      lootCategoryWeightBonuses: draw.lootCategoryWeightBonuses || undefined,
      imbues: data.imbues || null,
      withoutScrolls: draw.withoutScrolls === true,
      excludeLegendaryNames: [...ownedLegendaryNames(run)],
      epicTrophies: Array.isArray(draw.epicTrophies) ? draw.epicTrophies : undefined,
    },
  );
  const choices = applyLotteryCards(run, data, draw, drawn, { round });
  // A rolled Poultice reward is a small bundle (LOOT_VULNERARY_BUNDLE items).
  for (const choice of choices)
    if (choice.item?.name === 'Poultice') choice.quantity = LOOT_VULNERARY_BUNDLE;
  const pressure = Number.isFinite(draw.goldMultiplier) ? draw.goldMultiplier : 1;
  // Hollow Sun's Favor, read from the draw (never the run), so a reroll pays what the first offer
  // would have, and a card rolled before the take is not raised by it.
  const favor =
    Number.isFinite(draw.lootGoldMultiplier) && draw.lootGoldMultiplier > 0
      ? draw.lootGoldMultiplier
      : 1;
  for (const choice of choices)
    if (choice.type === 'gold') {
      choice.goldAmount = Math.max(0, Math.floor((choice.goldAmount || 0) * pressure));
      if (favor !== 1) choice.goldAmount = Math.floor(choice.goldAmount * favor);
    }
  const rolled = JSON.parse(JSON.stringify(choices));
  // Smith's Exile: a weapon card shows the weapon as it arrives, forged (read from the draw, so a
  // reroll forges as the first offer did). On the copy: the catalog is never touched.
  const arrivalForge = Math.trunc(Number(draw.arrivalForge) || 0);
  if (arrivalForge > 0) for (const choice of rolled) forgeOnArrival(choice.item, arrivalForge);
  return rolled;
}

// Prepared once with the victorious roster, before the completed-battle save.
// Rendering, leaving, and reloading must never roll choices or award earnings.
// `ctx.authoredLoot` (a prologue chapter's offer, battleConfig.loot) replaces the
// random draw with the authored choices.
export function prepareBattleRewards(run, data, ctx) {
  if (run.pendingBattleReward) return run.pendingBattleReward;
  const pressure = ctx.victoryPressureState?.goldMultiplier ?? 1;
  let turnGold = 0,
    rating = '';
  if (ctx.turnPar != null && ctx.turnBonusConfig) {
    const result = getRating(ctx.turnNumber, ctx.turnPar, ctx.turnBonusConfig);
    rating = result.rating;
    turnGold = run.awardGold(
      Math.max(
        0,
        Math.floor(calculateBonusGold(result, run.currentAct, ctx.turnBonusConfig) * pressure),
      ),
    );
  }
  // Dawn Tithe: gold for each turn under the map's own par (Patient Dawn's turns taken off),
  // paid here with the turn bonus, so a Debt never garnishes it. Never on a chapter without par.
  let titheGold = 0;
  if (ctx.turnPar != null && ctx.turnBonusConfig && !isPrologueRun(run)) {
    titheGold = run.awardGold(
      dawnTitheGold({
        perTurn: shrineBoonsOf(run).underParGoldPerTurn,
        turnPar: ctx.turnPar,
        parTurnDelta: ctx.blessingParTurns,
        turnNumber: ctx.turnNumber,
      }),
    );
  }
  const authored = Array.isArray(ctx.authoredLoot);
  const draw = authored ? null : rewardDrawParams(run, ctx);
  const choices = authored
    ? buildPrologueLootChoices(ctx.authoredLoot, data, { actId: run.currentAct })
    : rollBattleRewardChoices(run, data, draw);
  // Authored loot (the prologue's) keeps the quantity its data names, and its gold as written
  // but for the late-pressure multiplier every gold card takes.
  if (authored)
    for (const choice of choices)
      if (choice.type === 'gold')
        choice.goldAmount = Math.max(0, Math.floor((choice.goldAmount || 0) * pressure));
  const total = (ctx.goldEarned || 0) + (ctx.completionGoldAward || 0) + turnGold;
  // Gambler's Toss: the header says the battle's gold was doubled or cut to a third (this node's toss).
  const toss = run.lastBattleGoldGamble;
  const tossSummary =
    toss && toss.nodeId === (ctx.nodeId || run.currentNodeId) ? gambleSummary(toss) : '';
  const tossNote = tossSummary ? ` · ${tossSummary}` : '';
  run.pendingBattleReward = {
    version: 1,
    nodeId: ctx.nodeId || run.currentNodeId,
    actId: run.currentAct,
    choices: JSON.parse(JSON.stringify(choices)),
    claimed: [],
    picksRemaining: ctx.isElite ? ELITE_MAX_PICKS : 1,
    // The skip pays from the gold the battle earned, never from the choices, so a reroll
    // leaves it as it is.
    skipGold: Math.floor(calculateSkipLootBonus(total) * GOLD_LOOT_REWARD_MULTIPLIER),
    summary: `Battle and completion: ${withCommas(ctx.battleCompletionAwardedGold ?? total - turnGold)} gold${turnGold ? ` · Turn ${rating}: +${withCommas(turnGold)} gold` : ''}${titheGold ? ` · Dawn Tithe: +${withCommas(titheGold)} gold` : ''}${tossNote}`,
    draft: { selected: 0, path: [] },
    // How the choices were drawn (Branching Threads rerolls with the same); null for
    // authored loot, which can never be rerolled.
    draw,
  };
  return run.pendingBattleReward;
}

export function finishRewardClaim(run, index) {
  const record = run.pendingBattleReward;
  if (!record || record.claimed.includes(index) || index < 0 || index > record.choices.length)
    return false;
  record.claimed.push(index);
  record.picksRemaining = index === record.choices.length ? 0 : record.picksRemaining - 1;
  record.draft = { selected: 0, path: [] };
  if (record.picksRemaining <= 0) run.pendingBattleReward = null;
  return true;
}

// ── Branching Threads: battle-reward rerolls ────────────────────────────
// The pool is shared with level-up rerolls (engine/RerollPool.js; engine/LevelUpReroll.js).

/** Rerolls this run was granted (the prologue has none). */
export const rewardRerollsGranted = rerollsGranted;

/** Rerolls spent this run, on rewards or level-ups (`run.rewardRerollsSpent`). */
export const rewardRerollsSpent = rerollsSpent;

/** Rerolls left this run. */
export const rewardRerollsLeft = rerollsLeft;

export const REWARD_REROLL_BLOCKS = Object.freeze({
  none: 'none', // no Branching Threads this run
  noReward: 'noReward', // nothing pending
  fixed: 'fixed', // authored loot, or a record saved before rerolls existed
  picked: 'picked', // a pick from this reward was already taken
  spent: 'spent', // every reroll this run is spent
});

/**
 * Why the pending reward cannot be rerolled now, or '' when it can. Pure.
 * @returns {'' | keyof REWARD_REROLL_BLOCKS}
 */
export function rewardRerollBlock(run, record = run?.pendingBattleReward) {
  if (rewardRerollsGranted(run) <= 0) return REWARD_REROLL_BLOCKS.none;
  if (!record || record !== run.pendingBattleReward) return REWARD_REROLL_BLOCKS.noReward;
  if (!record.draw || typeof record.draw !== 'object') return REWARD_REROLL_BLOCKS.fixed;
  if ((record.claimed?.length || 0) > 0) return REWARD_REROLL_BLOCKS.picked;
  if (rewardRerollsLeft(run) <= 0) return REWARD_REROLL_BLOCKS.spent;
  return '';
}

/** What the reward screen shows about rerolls. Pure. */
export function rewardRerollStatus(run, record = run?.pendingBattleReward) {
  return {
    granted: rewardRerollsGranted(run),
    left: rewardRerollsLeft(run),
    block: rewardRerollBlock(run, record),
  };
}

/**
 * Reroll the pending battle reward: one atomic commit. The whole set of choices is drawn
 * again with the original draw's parameters and the charge is spent, then `persist` saves
 * both together; when it fails, the record and the count are put back as they were. Gold
 * already earned (turn bonus, kills, completion, the skip's figure) is never touched.
 * @param {object} run
 * @param {object} data - game data (loot tables and catalogs)
 * @param {{ persist?: () => boolean }} [options]
 * @returns {{ ok: true, choices: object[] } | { ok: false, reason: string, saveFailed?: boolean }}
 */
export function rerollBattleReward(run, data, { persist = null } = {}) {
  const block = rewardRerollBlock(run);
  if (block) return { ok: false, reason: block };
  const record = run.pendingBattleReward;
  const before = {
    choices: record.choices,
    draft: record.draft,
    revealed: record.revealed,
    rerolls: record.rerolls,
    spent: run.rewardRerollsSpent,
  };
  // Each reroll draws Lottery Loot's card on the next round of its stream.
  const round = Math.max(0, Math.trunc(Number(record.rerolls) || 0)) + 1;
  const choices = rollBattleRewardChoices(run, data, record.draw, { round });
  record.choices = choices;
  record.draft = { selected: 0, path: [] };
  // The new cards turn face up as they arrive; a reload shows them face up.
  record.revealed = true;
  record.rerolls = Math.max(0, Math.trunc(Number(record.rerolls) || 0)) + 1;
  run.rewardRerollsSpent = rewardRerollsSpent(run) + 1;
  if (persist && !persist()) {
    record.choices = before.choices;
    record.draft = before.draft;
    if (before.revealed === undefined) delete record.revealed;
    else record.revealed = before.revealed;
    if (before.rerolls === undefined) delete record.rerolls;
    else record.rerolls = before.rerolls;
    run.rewardRerollsSpent = before.spent;
    return { ok: false, reason: 'save', saveFailed: true };
  }
  return { ok: true, choices };
}
