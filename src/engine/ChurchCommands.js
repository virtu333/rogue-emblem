import { specialCharacterRefusalText } from './SpecialCharacterDialogue.js';
import { revivalCatchUpPlan, REVIVAL_LEVELS_BEHIND } from './RevivalCatchUp.js';
import {
  canPromote,
  resolvePromotionTargets,
  promoteUnit,
  getSkillDisplayNames,
  withIndefiniteArticle,
  benchedSkillsNote,
} from './UnitManager.js';
import {
  getClassChangeWeaponGrants,
  grantClassChangeWeapons,
  classChangeGrantNotices,
} from './RosterCommands.js';
import { reviveCostFor, spendReviveDiscount } from './RevivePricing.js';
import { applyPromotionOath } from './DeedSystem.js';
import {
  CHURCH_PROMOTE_COST_LORD,
  CHURCH_PROMOTE_COST_RECRUIT,
  CHURCH_REVIVE_LIMIT,
} from '../utils/constants.js';
import { kindleBlock } from './EclipseSystem.js';
import { churchVowBlock, commitChurchVow } from './ChurchVow.js';
import { endWoundByHealing, injuryPhrase } from './Burdens.js';
import { healUnitFully } from './UnitHealth.js';
import { applyKingmakerBonus, kingmakerOf } from './TwistedBoons.js';
import { churchPromotionTermsOf } from './TradeBoons.js';
import { withCommas } from '../utils/numberText.js';
/**
 * What a church charges to promote this unit: lords pay more than everyone else; nothing while
 * the run holds Kingmaker's Oath (docs/specs/blessings-v3.md §6.2). `run` may be left out (no
 * blessing then).
 */
export function churchPromoteCost(unit, run = null) {
  if (kingmakerOf(run)) return 0;
  return unit?.isLord ? CHURCH_PROMOTE_COST_LORD : CHURCH_PROMOTE_COST_RECRUIT;
}
export function churchPromotionBlock(run, unit, nodeId, gameData) {
  if (run.roster.includes(unit)) {
    const refusal = specialCharacterRefusalText(gameData, unit, 'promote');
    if (refusal) return refusal;
  }
  if (!run.roster.includes(unit) || !canPromote(unit)) return 'Unit is not eligible for promotion.';
  if (!resolvePromotionTargets(unit, gameData.classes, gameData.lords)?.length)
    return 'No available promotion class.';
  // One vow per church: an altar that gave a blessing promotes no one.
  const vowed = churchVowBlock(run, nodeId, 'promote');
  if (vowed) return vowed;
  // Kingmaker's Oath's terms (engine/TradeBoons.js): a level floor, and a limit a visit that
  // holds beside the rung's own (the lower one counts).
  const terms = churchPromotionTermsOf(run);
  if (terms?.minLevel && (Number(unit.level) || 0) < terms.minLevel)
    return `Kingmaker's Oath: promotes from level ${terms.minLevel}.`;
  const rungLimit = run.getDifficultyModifier('churchPromotionLimit', -1);
  const limits = [rungLimit, terms?.perVisit ?? -1].filter((n) => Number.isFinite(n) && n >= 0);
  const limit = limits.length ? Math.min(...limits) : -1;
  if (limit >= 0 && run.getChurchPromotionCount(nodeId) >= limit) return 'Promotion limit reached.';
  if (run.gold < churchPromoteCost(unit, run)) return 'Not enough gold.';
  return '';
}
export function promoteAtChurch(run, unit, nodeId, target, gameData) {
  const reason = churchPromotionBlock(run, unit, nodeId, gameData);
  if (reason) return { ok: false, reason };
  const canonical = resolvePromotionTargets(unit, gameData.classes, gameData.lords).find(
    (c) => c.name === target?.name,
  );
  const bonuses =
    gameData.lords.find((l) => l.name === unit.name)?.promotionBonuses ||
    canonical?.promotionBonuses;
  if (!canonical || !bonuses) return { ok: false, reason: 'Promotion unavailable.' };
  const cost = churchPromoteCost(unit, run);
  if (cost > 0 && !run.spendGold(cost)) return { ok: false, reason: 'Not enough gold.' };
  const oldTypes = new Set(unit.proficiencies.map((p) => p.type));
  const result = promoteUnit(unit, canonical, bonuses, gameData.skills);
  // Kingmaker's Oath: the altar adds to the stats the class's own promotion favours (its
  // canonical bonuses, a lord's too; never Move).
  const crowned = applyKingmakerBonus(run, unit, canonical.promotionBonuses || bonuses);
  // A deed's Oath is sworn at the altar too.
  const oath = applyPromotionOath(unit, gameData);
  // The rite promises the Iron weapon of each newly wielded type (and a lord's promotion
  // weapon), as a Sovereign Seal's promotion hands it over.
  const grants = grantClassChangeWeapons(
    run,
    unit,
    getClassChangeWeaponGrants(unit, oldTypes, gameData, run),
  );
  const granted = grants.granted;
  run.setChurchPromotionCount(nodeId, run.getChurchPromotionCount(nodeId) + 1);
  commitChurchVow(run, nodeId, 'promote');
  const dropped = getSkillDisplayNames(result?.droppedSkills || [], gameData.skills);
  const gifts = granted.length ? ` Received ${granted.join(', ')}.` : '';
  const full = classChangeGrantNotices(grants)
    .map((note) => ` ${note}`)
    .join('');
  const kingmaker = crowned.length
    ? ` Kingmaker's Oath: ${crowned.map((c) => `+${c.value} ${c.stat}`).join(', ')}.`
    : '';
  return {
    ok: true,
    oath,
    kingmaker: crowned,
    message: `${unit.name} promoted to ${canonical.name}.${kingmaker}${oath?.learned ? ` ${oath.name}: learned ${oath.skillName}.` : ''}${gifts}${full}${dropped.length ? ` ${benchedSkillsNote(dropped)}` : ''}`,
  };
}
/**
 * Heal everyone, free: every unit to full HP. A Lingering Injury burden (engine/Burdens.js, id `wounded`) whose unit
 * the heal reaches mends with it: "Heal all" counts. Shared by the church and the sanctuary's
 * Rest, so an injury ends the same way at either; one taken at `nodeId` itself (the Ruins'
 * revival) stays.
 * @returns {{ ok: true, mended: object|null, message: string }}
 */
export function healRosterAtChurch(run, { nodeId = null } = {}) {
  for (const unit of run.roster || []) {
    if (!unit?.stats) continue;
    healUnitFully(unit);
  }
  const mended = endWoundByHealing(run, run.roster, { nodeId });
  return {
    ok: true,
    mended,
    message: mended ? `All units healed. ${injuryPhrase(mended)} mends.` : 'All units healed.',
  };
}
/** How many of the fallen this church has revived (saved per node: `churchRevivesByNodeId`). */
export function churchRevivesAt(run, nodeId) {
  const map = run?.churchRevivesByNodeId;
  if (!nodeId || !map || typeof map !== 'object' || !Object.hasOwn(map, nodeId)) return 0;
  return Math.max(0, Math.trunc(Number(map[nodeId])) || 0);
}
/** How many more of the fallen this church will revive. */
export function churchRevivesLeft(run, nodeId) {
  return Math.max(0, CHURCH_REVIVE_LIMIT - churchRevivesAt(run, nodeId));
}
export const CHURCH_REVIVE_LIMIT_LINE = `This church has revived all it can (${CHURCH_REVIVE_LIMIT}).`;
/**
 * Why this unit cannot be revived ('' when it can). `nodeId` is the church's: it holds the
 * church's limit (CHURCH_REVIVE_LIMIT). The Ruins pass none and keep their own limit
 * (RuinsCommands).
 */
export function churchReviveBlock(run, unit, nodeId = null) {
  if (!run.fallenUnits.includes(unit)) return 'Unit is no longer awaiting revival.';
  // Forbidden Tome's pact (docs/specs/blessings-v3.md §4): the dead stay dead.
  if (run.isChurchReviveDisabled?.()) return 'Your pact forbids it: the fallen stay fallen.';
  if (nodeId && churchRevivesLeft(run, nodeId) <= 0) return CHURCH_REVIVE_LIMIT_LINE;
  return run.gold < reviveCostFor(run, unit).price ? 'Not enough gold.' : '';
}
export function reviveAtChurch(run, unit, nodeId = null) {
  const reason = churchReviveBlock(run, unit, nodeId);
  if (reason) return { ok: false, reason };
  const catchUp = revivalCatchUpPlan(unit, run.roster);
  const cost = reviveCostFor(run, unit);
  if (!run.reviveFallenUnit(unit, cost.price)) return { ok: false, reason: 'Revival unavailable.' };
  if (cost.discounted) spendReviveDiscount(run);
  if (nodeId) {
    if (!run.churchRevivesByNodeId || typeof run.churchRevivesByNodeId !== 'object')
      run.churchRevivesByNodeId = {};
    run.churchRevivesByNodeId[nodeId] = churchRevivesAt(run, nodeId) + 1;
  }
  run.markDialogueShown('revive_convoy_hint');
  const learned = getSkillDisplayNames(run.lastRevivalResult?.learnedSkills, run.gameData.skills);
  const dropped = getSkillDisplayNames(run.lastRevivalResult?.droppedSkills, run.gameData.skills);
  return {
    ok: true,
    discounted: cost.discounted,
    message: `${cost.discounted ? `First revival this act: ${withCommas(cost.price)} gold, not ${withCommas(cost.full)}. ` : ''}${unit.name} revived at level ${unit.level} with 1 HP.${catchUp.levels ? ` Gained ${catchUp.levels} catch-up levels (to ${REVIVAL_LEVELS_BEHIND} below the army average) at growths minus 10 percentage points; future growths are unchanged.` : ''}${run.lastRevivalResult?.starterWeapon ? ` Carries ${withIndefiniteArticle(run.lastRevivalResult.starterWeapon)}.` : ''} Use Heal all, then Roster to re-equip from the convoy.${learned.length ? ` Learned: ${learned.join(', ')}.` : ''}${dropped.length ? ` ${benchedSkillsNote(dropped)}` : ''}`,
  };
}
// Kindle: pay gold to lift the Eclipse's shadow, once per church node.
export function churchKindleBlock(run, nodeId) {
  return kindleBlock({
    state: run.eclipse,
    config: run.getEclipseConfig?.(),
    nodeId,
    actId: run.currentAct,
    gold: run.gold,
  });
}
export function kindleAtChurch(run, nodeId) {
  const reason = churchKindleBlock(run, nodeId);
  if (reason) return { ok: false, reason };
  const result = run.kindleSun(nodeId);
  if (!result.ok) return result;
  return {
    ok: true,
    message: `The sun flares. Shadow −${result.removed} (now ${result.shadow}) for ${withCommas(result.price)} G.`,
  };
}
