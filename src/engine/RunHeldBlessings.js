// RunHeldBlessings.js — what the blessings a run holds do as it goes on: stats and growths given to
// the army and to units that join, personal skills set aside and handed back, grants as an act
// begins, what is taken back as one ends, and the numbers battles and shops read. Taking one is
// RunBlessings.js. Moved out of RunManager.js, which keeps a method for each function; one calls
// another through the run.

import { buildBlessingIndex } from './BlessingEngine.js';
import { addBurden, WOUND_STATS } from './Burdens.js';
import { unitBaseClassName } from './ClassLineage.js';
import { commanderAurasOf, recruitMarkChanceOf } from './EarnedBoons.js';
import { canForgeStat } from './ForgeSystem.js';
import {
  sanitizeAdjacentAllyDefBonuses,
  sanitizeIsolatedCombatBonuses,
} from './FormationBlessings.js';
import { revertArcDipsForExpiredAct } from './LordStatArc.js';
import { omenDeployCut } from './Omens.js';
import { getBlessingEntryId } from './RunStartBlessingEffects.js';
import { isPrologueRun } from './ScriptedBattle.js';
import { lateBloomStats } from './ShrineBoons.js';
import { benchDisplaced } from './SkillLoadout.js';
import { slotKindFor } from './SkillSlots.js';
import { tradeCombatProfileOf, triangleCounterRulesOf } from './TradeBoons.js';
import { grantArmyStatBonus } from './TwistedBoons.js';
import { setUnitHP } from './UnitHealth.js';
import { unitUidOf } from './UnitIdentity.js';
import {
  addToConsumables,
  canEquip,
  getClassInnateSkills,
  learnSkill,
  benchedSkillsOf,
} from './UnitManager.js';
import { XP_STAT_NAMES } from '../utils/constants.js';

/**
 * The key a unit carries in `recruitBlessingGrants` once an act-scoped stat card's delta (tracker
 * `index` of `blessingRuntimeModifiers.actStatDeltaAllUnits`, a list only ever appended to) has
 * reached it as a joiner (RunManager._applyActStatDeltasToRecruit).
 */
export function actStatDeltaGrantKey(tracker, index) {
  return `${tracker?.blessingId ?? ''}:act_stat_delta:${index}:${tracker?.act ?? ''}:${tracker?.stat ?? ''}`;
}

function parsePersonalSkillId(personalSkillStr) {
  if (!personalSkillStr) return null;
  const colonIdx = personalSkillStr.indexOf(':');
  const name = colonIdx > 0 ? personalSkillStr.slice(0, colonIdx).trim() : personalSkillStr.trim();
  return name.toLowerCase().replace(/\s+/g, '_');
}

/**
 * The Unbroken Banner's price at the victory commit: the unit it held (its new roster entry)
 * takes a Lingering Injury through the same Burdens.addBurden an event uses (a fresh injury
 * replaces any other, one unit at a time). The stat is drawn from the run seed and the node,
 * never Math.random. Returns what the victory band names, or null.
 */
export function takeBannerWound(run, unit, nodeId) {
  const uid = unitUidOf(unit);
  if (!uid) return null;
  const rand = run._createBlessingRng('unbroken_banner', `wound:${nodeId}`);
  const stat = WOUND_STATS[Math.floor(rand() * WOUND_STATS.length)];
  const result = addBurden(run, 'wounded', { unitUid: uid, unitName: unit.name, stat });
  if (result?.ok === false || !result?.burden) return null;
  return {
    name: unit.name,
    stat: result.burden.stat,
    value: result.burden.value,
    battles: result.burden.battles,
  };
}

export function applyStatDeltaToUnits(run, units, stat, value) {
  if (!Array.isArray(units) || !stat || !Number.isFinite(value) || value === 0) return;
  for (const unit of units) {
    unit.stats[stat] = (unit.stats[stat] || 0) + value;
    // A fallen unit's HP stays at 0: a revival sets it.
    if (stat === 'HP' && !run.fallenUnits?.includes(unit)) {
      if (value > 0) {
        unit.currentHP = (unit.currentHP || 0) + value;
      } else {
        unit.currentHP = Math.min(unit.currentHP || 0, unit.stats.HP || 0);
      }
    }
    if (stat === 'MOV') {
      unit.mov = (unit.mov || unit.stats.MOV || 0) + value;
    }
  }
}

export function getPersonalSkillIdSet(run) {
  const lords = Array.isArray(run.gameData?.lords) ? run.gameData.lords : [];
  const ids = new Set();
  for (const lord of lords) {
    const id = parsePersonalSkillId(lord?.personalSkill || '');
    if (id) ids.add(id);
  }
  return ids;
}

export function applyGrowthDeltaToUnits(run, units, value) {
  if (!Array.isArray(units) || !Number.isFinite(value) || value === 0) return;
  const scaled = Math.round(value * run._getGrowthBonusMultiplier());
  if (scaled === 0) return;
  for (const unit of units) {
    if (!unit.growths) unit.growths = {};
    for (const stat of XP_STAT_NAMES) {
      unit.growths[stat] = (unit.growths[stat] || 0) + scaled;
    }
  }
}

export function applyTargetedGrowthDeltaToUnits(run, units, stats, value) {
  if (!Array.isArray(units) || !Array.isArray(stats) || !Number.isFinite(value) || value === 0)
    return;
  const scaled = Math.round(value * run._getGrowthBonusMultiplier());
  if (scaled === 0) return;
  for (const unit of units) {
    if (!unit.growths) unit.growths = {};
    for (const stat of stats) {
      unit.growths[stat] = (unit.growths[stat] || 0) + scaled;
    }
  }
}

export function suppressPersonalSkillsForCurrentRosterIfNeeded(run) {
  const targetAct = run.blessingRuntimeModifiers?.disablePersonalSkillsUntilAct;
  if (!targetAct) return { applied: false, removedByUnit: {} };
  const targetIndex = run.actSequence.indexOf(targetAct);
  if (targetIndex === -1 || run.actIndex >= targetIndex) {
    return { applied: false, removedByUnit: {} };
  }
  const personalSkillIds = run._getPersonalSkillIdSet();
  if (personalSkillIds.size === 0) return { applied: false, removedByUnit: {} };
  if (
    !run.blessingRuntimeModifiers.blockedPersonalSkillsByUnit ||
    typeof run.blessingRuntimeModifiers.blockedPersonalSkillsByUnit !== 'object'
  ) {
    run.blessingRuntimeModifiers.blockedPersonalSkillsByUnit = {};
  }
  const blockedByUnit = run.blessingRuntimeModifiers.blockedPersonalSkillsByUnit;
  const removedByUnit = {};
  for (const unit of run.roster) {
    if (!Array.isArray(unit?.skills) || unit.skills.length === 0) continue;
    const blocked = new Set(
      Array.isArray(blockedByUnit[unit.name]) ? blockedByUnit[unit.name] : [],
    );
    const nextSkills = [];
    const removed = [];
    for (const skillId of unit.skills) {
      if (personalSkillIds.has(skillId)) {
        blocked.add(skillId);
        removed.push(skillId);
      } else {
        nextSkills.push(skillId);
      }
    }
    if (removed.length > 0) {
      unit.skills = nextSkills;
      blockedByUnit[unit.name] = [...blocked];
      removedByUnit[unit.name] = removed;
    }
  }
  return { applied: Object.keys(removedByUnit).length > 0, removedByUnit };
}

export function restoreDisabledPersonalSkillsIfReady(run, stage = 'act_transition') {
  const targetAct = run.blessingRuntimeModifiers?.disablePersonalSkillsUntilAct;
  if (!targetAct) return;
  const targetIndex = run.actSequence.indexOf(targetAct);
  if (targetIndex === -1 || run.actIndex < targetIndex) return;
  const blockedByUnit = run.blessingRuntimeModifiers?.blockedPersonalSkillsByUnit || {};
  const restoredByUnit = {};
  const displacedByUnit = {};

  // Build protection sets for displacement logic
  const personalSkillIds = run._getPersonalSkillIdSet();

  for (const unit of run.roster) {
    const blocked = Array.isArray(blockedByUnit[unit.name]) ? blockedByUnit[unit.name] : [];
    if (blocked.length === 0) continue;
    const restored = [];
    const pending = [];

    // Per-unit innate set: only this unit's class chain is protected
    const unitInnateIds = new Set();
    for (const sid of getClassInnateSkills(unit.className, run.gameData?.skills || [])) {
      unitInnateIds.add(sid);
    }
    const lineBase =
      unit.tier === 'promoted' ? unitBaseClassName(unit, run.gameData?.classes) : null;
    if (lineBase) {
      for (const sid of getClassInnateSkills(lineBase, run.gameData?.skills || [])) {
        unitInnateIds.add(sid);
      }
    }

    for (const skillId of blocked) {
      if (!Array.isArray(unit.skills)) {
        pending.push(skillId);
        continue;
      }
      if (unit.skills.includes(skillId)) {
        restored.push(skillId);
        continue;
      }
      // A lord's own skill is restored to the equipped list, never left benched.
      if (benchedSkillsOf(unit).includes(skillId))
        unit.benchedSkills = benchedSkillsOf(unit).filter((id) => id !== skillId);

      const result = learnSkill(unit, skillId, { bench: false });
      if (result.learned) {
        restored.push(skillId);
        continue;
      }
      if (result.reason !== 'at_cap') {
        pending.push(skillId);
        continue;
      }

      // First pass: displace non-personal, non-innate skill of the same kind (a skill
      // only frees a skill slot, an ability an ability slot: SkillSlots.js)
      const kind = slotKindFor(unit, skillId, run.gameData?.skills);
      const sameKind = (sid) => slotKindFor(unit, sid, run.gameData?.skills) === kind;
      let restoredWithDisplacement = false;
      for (let i = unit.skills.length - 1; i >= 0; i--) {
        const sid = unit.skills[i];
        if (sameKind(sid) && !personalSkillIds.has(sid) && !unitInnateIds.has(sid)) {
          const displaced = unit.skills.splice(i, 1)[0];
          unit.skills.push(skillId);
          benchDisplaced(unit, displaced);
          restored.push(skillId);
          displacedByUnit[unit.name] = { displaced, replacedBy: skillId };
          restoredWithDisplacement = true;
          break;
        }
      }
      // Fallback: displace class innate (recoverable) over personal (identity)
      if (!restoredWithDisplacement) {
        for (let i = unit.skills.length - 1; i >= 0; i--) {
          const sid = unit.skills[i];
          if (sameKind(sid) && !personalSkillIds.has(sid)) {
            const displaced = unit.skills.splice(i, 1)[0];
            unit.skills.push(skillId);
            benchDisplaced(unit, displaced);
            restored.push(skillId);
            displacedByUnit[unit.name] = { displaced, replacedBy: skillId };
            restoredWithDisplacement = true;
            break;
          }
        }
      }
      if (!restoredWithDisplacement) {
        pending.push(skillId);
      }
    }
    if (restored.length > 0) restoredByUnit[unit.name] = restored;
    if (pending.length > 0) {
      blockedByUnit[unit.name] = pending;
    } else {
      delete blockedByUnit[unit.name];
    }
  }
  run.blessingRuntimeModifiers.blockedPersonalSkillsByUnit = blockedByUnit;
  const hasPendingBlocked = Object.values(blockedByUnit).some(
    (entries) => Array.isArray(entries) && entries.length > 0,
  );
  run.blessingRuntimeModifiers.disablePersonalSkillsUntilAct = hasPendingBlocked ? targetAct : null;
  run._lastRestorationDisplacements = displacedByUnit;
  run._recordBlessingEvent(
    stage,
    null,
    { type: 'disable_personal_skills_until_act', params: { act: targetAct } },
    { restoredInAct: run.currentAct, restoredByUnit, displacedByUnit },
  );
}

/**
 * The held earned blessings' battle numbers: `{ lastStand, firstKillHeal, firstTurnMov }`,
 * all 0 when none is held. A battle reads this once, at its start.
 */
export function getBattleBlessingEffects(run) {
  const mods = run.blessingRuntimeModifiers || {};
  const count = (value) => Math.max(0, Math.trunc(Number(value)) || 0);
  return {
    lastStand: count(mods.battleLastStand),
    firstKillHeal: count(mods.firstKillHeal),
    firstTurnMov: count(mods.firstTurnMovDelta),
  };
}

export function getBattleGoldMultiplier(run) {
  const metaDelta = run.metaEffects?.battleGoldMultiplier || 0;
  const blessingDelta = run.blessingRuntimeModifiers?.battleGoldMultiplierDelta || 0;
  return Math.max(0, 1 + metaDelta + blessingDelta);
}

export function getDeployBonus(run, actId = run.currentAct) {
  const metaDelta = run.metaEffects?.deployBonus || 0;
  const mods = run.blessingRuntimeModifiers;
  // A price that narrows one act's deploys (resolveDeployLimits keeps max >= the act's min).
  const actDelta = Math.trunc(Number(mods?.deployCapDeltaByAct?.[actId]) || 0);
  const lever = run.getDifficultyModifier('deployLimitBonus', 0) - omenDeployCut(run);
  return metaDelta + (mods?.deployCapDelta || 0) + actDelta + lever;
}

export function getActHitBonusForUnit(run, unit, actId = run.currentAct) {
  if (!unit || unit.faction !== 'player') return 0;
  const bonuses = run.blessingRuntimeModifiers?.actHitBonusByAct;
  if (!bonuses || typeof bonuses !== 'object') return 0;
  return Math.trunc(bonuses[actId] || 0);
}

/** The grants list on the runtime modifiers (made when an older object lacks it). */
export function actStartGrantList(run) {
  const modifiers = run.blessingRuntimeModifiers;
  if (!Array.isArray(modifiers.actStartGrants)) modifiers.actStartGrants = [];
  return modifiers.actStartGrants;
}

/**
 * A lord's strongest weapon that the forge can still improve in `stat` (Blood Forge):
 * the unit's own (equipped or in the bag) combat weapons it can wield, highest current
 * Might first; a tie goes to the equipped weapon, then the earlier bag slot. A weapon at
 * its forge limit, a staff, a scroll and a worn weapon are not candidates, so the next
 * best is chosen instead.
 */
export function bestForgeableWeapon(unit, stat) {
  const ordered = [];
  for (const weapon of [unit.weapon, ...(unit.inventory || [])]) {
    if (weapon && !ordered.includes(weapon)) ordered.push(weapon);
  }
  let best = null;
  for (const weapon of ordered) {
    if (['Staff', 'Consumable', 'Scroll'].includes(weapon.type)) continue;
    if (!canEquip(unit, weapon) || !canForgeStat(weapon, stat)) continue;
    // `ordered` lists the equipped weapon first, then the bag in slot order, so a strict
    // comparison keeps the tie-break.
    if (!best || (Number(weapon.might) || 0) > (Number(best.might) || 0)) best = weapon;
  }
  return best;
}

/**
 * Pay the blessings' act-start grants for the act the run is in (docs/specs/blessings-v3.md
 * §4): Advance Pay's gold, Quartermaster Cache's item. A grant pays once per act, however
 * often a save is loaded (`paidActs` is saved). Never in the prologue. Gold goes straight
 * to the purse (Debt garnishes battle gold only). An item goes to the convoy, then to the
 * commander's bag, the other lords', then anyone's; with no room anywhere it is lost, and
 * the act still counts as paid (the shrine's first Elixir did the same).
 * @param {'run_start'|'mid_run'|'act_transition'} stage
 * @returns {Array<object>} what was paid, for the route map's notice
 */
export function payActStartGrants(run, stage = 'act_transition') {
  if (isPrologueRun(run)) return [];
  const act = run.currentAct;
  if (!act) return [];
  const catalog = run.gameData?.blessings;
  const names = new Map(
    (Array.isArray(catalog?.blessings) ? catalog.blessings : []).map((b) => [b.id, b.name]),
  );
  const paid = [];
  for (const grant of run._actStartGrantList()) {
    if (!grant || !Array.isArray(grant.paidActs) || grant.paidActs.includes(act)) continue;
    grant.paidActs.push(act);
    const blessingName = names.get(grant.blessingId) || grant.blessingId;
    if (grant.kind === 'gold') {
      run.addGold(grant.value);
      run._recordBlessingEvent(
        stage,
        grant.blessingId,
        { type: 'act_start_gold', params: { value: grant.value } },
        { appliedValue: grant.value, act },
      );
      paid.push({
        blessingId: grant.blessingId,
        blessingName,
        kind: 'gold',
        value: grant.value,
      });
      continue;
    }
    if (grant.kind === 'army_stats') {
      // Late Bloom: every unit, the fallen included (a revived ally has kept pace), gains the
      // value in the stats its growths favour (ShrineBoons.lateBloomStats: never Move, no
      // randomness). A living unit's HP gain raises its current HP with it (UnitHealth); the
      // fallen gain none (a revival sets it).
      const count = grant.stats ?? XP_STAT_NAMES.length;
      const classes = run.gameData?.classes || [];
      const living = (run.roster || []).filter((unit) => unit?.stats);
      const fallen = (run.fallenUnits || []).filter((unit) => unit?.stats);
      for (const unit of [...living, ...fallen]) {
        for (const stat of lateBloomStats(unit, count, classes)) {
          unit.stats[stat] = (Number(unit.stats[stat]) || 0) + grant.value;
          if (stat === 'HP' && !fallen.includes(unit))
            setUnitHP(unit, (Number(unit.currentHP) || 0) + grant.value);
        }
      }
      run._recordBlessingEvent(
        stage,
        grant.blessingId,
        { type: 'act_clear_army_stats', params: { value: grant.value, stats: count } },
        {
          appliedValue: grant.value,
          act,
          units: [...living, ...fallen].map((unit) => unitUidOf(unit)),
        },
      );
      paid.push({
        blessingId: grant.blessingId,
        blessingName,
        kind: 'army_stats',
        value: grant.value,
        stats: count,
        units: living.length + fallen.length,
      });
      continue;
    }
    if (grant.kind === 'vision') {
      const before = Number.isFinite(run.visionChargesRemaining)
        ? Math.max(0, Math.trunc(run.visionChargesRemaining))
        : 0;
      run.visionChargesRemaining = before + grant.value;
      run._recordBlessingEvent(
        stage,
        grant.blessingId,
        { type: 'act_start_vision_delta', params: { value: grant.value } },
        { appliedValue: grant.value, act, before, after: run.visionChargesRemaining },
      );
      paid.push({
        blessingId: grant.blessingId,
        blessingName,
        kind: 'vision',
        value: grant.value,
      });
      continue;
    }
    if (grant.kind === 'item') {
      const template = run.getConsumableTemplate(grant.itemName);
      if (template?.type !== 'Consumable') {
        run._recordBlessingEvent(
          stage,
          grant.blessingId,
          { type: 'act_start_convoy_item', params: { itemName: grant.itemName } },
          { skipped: true, reason: 'missing_consumable_template', act },
        );
        continue;
      }
      let toConvoy = 0;
      let toUnits = 0;
      let overflow = 0;
      const holders = [
        run.getCommander(),
        ...run.roster.filter((unit) => unit.isLord),
        ...run.roster,
      ].filter((unit, index, list) => unit && list.indexOf(unit) === index);
      for (let i = 0; i < grant.count; i++) {
        if (run.addToConvoy(template)) toConvoy++;
        else if (holders.some((unit) => addToConsumables(unit, template))) toUnits++;
        else overflow++;
      }
      run._recordBlessingEvent(
        stage,
        grant.blessingId,
        { type: 'act_start_convoy_item', params: { itemName: grant.itemName } },
        { itemName: grant.itemName, count: grant.count, act, toConvoy, toUnits, overflow },
      );
      paid.push({
        blessingId: grant.blessingId,
        blessingName,
        kind: 'item',
        itemName: grant.itemName,
        count: grant.count,
        toConvoy,
        toUnits,
        overflow,
      });
    }
  }
  return paid;
}

/** Extra enemy levels from blessing pacts for an act (enemy_level_delta). */
export function getBlessingEnemyLevelDelta(run, actId = run.currentAct) {
  const list = run.blessingRuntimeModifiers?.enemyLevelDeltas;
  if (!Array.isArray(list)) return 0;
  return list.reduce(
    (sum, entry) =>
      !entry?.act || entry.act === actId ? sum + Math.trunc(Number(entry?.value) || 0) : sum,
    0,
  );
}

/**
 * What the run's blessings add to a combat, for `engine/BlessingCombatMods.js`: the one
 * read BattleScene and the harness make. The act's Hit (Act 1 price included), Keen
 * Eye's first-strike Hit, Hold the Line's stationary bonus, Phalanx Rite's DEF per adjacent
 * ally and Duelist's Creed's isolation bonus.
 */
export function getBlessingCombatProfile(run, actId = run.currentAct) {
  const modifiers = run.blessingRuntimeModifiers;
  const stationary = modifiers?.stationaryCombatBonus;
  return {
    actHitBonus: run.getActHitBonusForUnit({ faction: 'player' }, actId),
    firstStrikeHitBonus: Math.trunc(modifiers?.firstStrikeHitBonus || 0),
    stationary: {
      defBonus: Math.trunc(stationary?.defBonus || 0),
      avoidBonus: Math.trunc(stationary?.avoidBonus || 0),
    },
    adjacentAllyDef: sanitizeAdjacentAllyDefBonuses(modifiers?.adjacentAllyDefBonuses),
    isolated: sanitizeIsolatedCombatBonuses(modifiers?.isolatedCombatBonuses),
    // Standard of the Sun: Hit and Avoid near the commander.
    commanderAuras: commanderAurasOf(run),
    // The act boss's trade cards (engine/TradeBoons.js), null when none is held.
    trade: tradeCombatProfileOf(run),
    triangleCounters: triangleCounterRulesOf(run),
  };
}

export function buildScaledBlessingAllGrowthBonus(run, multiplier) {
  const merged = {};
  const entriesRaw = run.blessingRuntimeModifiers?.allGrowthsDeltas;
  const hasEntryArray = Array.isArray(entriesRaw) && entriesRaw.length > 0;
  const entries = hasEntryArray
    ? entriesRaw
    : Number.isFinite(run.blessingRuntimeModifiers?.allGrowthsDelta) &&
        Math.trunc(run.blessingRuntimeModifiers.allGrowthsDelta) !== 0
      ? [Math.trunc(run.blessingRuntimeModifiers.allGrowthsDelta)]
      : [];
  for (const rawDelta of entries) {
    const delta = Math.trunc(Number(rawDelta) || 0);
    if (delta === 0) continue;
    const scaled = Math.round(delta * multiplier);
    if (scaled === 0) continue;
    for (const stat of XP_STAT_NAMES) {
      merged[stat] = (merged[stat] || 0) + scaled;
    }
  }
  return Object.keys(merged).length > 0 ? merged : null;
}

export function buildScaledBlessingTargetedGrowthBonus(run, scope = 'all', multiplier = 1) {
  const entries = run.blessingRuntimeModifiers?.targetedGrowthsDeltas;
  if (!Array.isArray(entries) || entries.length <= 0) return null;
  const bonus = {};
  const allowScope = new Set(scope === 'lords' ? ['all', 'lords'] : ['all', 'recruits']);
  for (const entry of entries) {
    if (!entry || !allowScope.has(entry.scope || 'all')) continue;
    const delta = Math.trunc(Number(entry.value) || 0);
    if (delta === 0) continue;
    const scaled = Math.round(delta * multiplier);
    if (scaled === 0) continue;
    for (const stat of entry.stats || []) {
      if (!XP_STAT_NAMES.includes(stat)) continue;
      bonus[stat] = (bonus[stat] || 0) + scaled;
    }
  }
  return Object.keys(bonus).length > 0 ? bonus : null;
}

export function mergeGrowthBonuses(baseBonuses, blessingBonuses) {
  const merged = {};
  for (const stat of XP_STAT_NAMES) {
    const total = (baseBonuses?.[stat] || 0) + (blessingBonuses?.[stat] || 0);
    if (total !== 0) merged[stat] = total;
  }
  return Object.keys(merged).length > 0 ? merged : null;
}

export function getEffectiveRecruitGrowthBonuses(run) {
  // Scale each source independently before merging. For blessings, scale each effect entry
  // before accumulation to match run-start application order.
  const mult = run._getGrowthBonusMultiplier();
  const scaledMeta = run._scaleGrowthBonuses(run.metaEffects?.growthBonuses || null, mult);
  const scaledAll = run._buildScaledBlessingAllGrowthBonus(mult);
  const scaledTargeted = run._buildScaledBlessingTargetedGrowthBonus('recruits', mult);
  return run._mergeGrowthBonuses(run._mergeGrowthBonuses(scaledMeta, scaledAll), scaledTargeted);
}

export function getEffectiveLordGrowthBonuses(run) {
  // Scale each source independently before merging. For blessings, scale each effect entry
  // before accumulation to match run-start application order.
  const mult = run._getGrowthBonusMultiplier();
  const scaledMeta = run._scaleGrowthBonuses(run.metaEffects?.lordGrowthBonuses || null, mult);
  const scaledAll = run._buildScaledBlessingAllGrowthBonus(mult);
  const scaledTargeted = run._buildScaledBlessingTargetedGrowthBonus('lords', mult);
  return run._mergeGrowthBonuses(run._mergeGrowthBonuses(scaledMeta, scaledAll), scaledTargeted);
}

export function getEffectiveMetaEffects(run) {
  const base = run.metaEffects ? { ...run.metaEffects } : {};
  const recruitGrowthBonuses = run.getEffectiveRecruitGrowthBonuses();
  const lordGrowthBonuses = run.getEffectiveLordGrowthBonuses();
  base.growthBonuses = recruitGrowthBonuses || {};
  base.lordGrowthBonuses = lordGrowthBonuses || {};
  // Crest of the Road: every recruit source rolls its Mark at least this often (MarkSystem).
  const crest = recruitMarkChanceOf(run);
  if (crest > 0) base.markChance = Math.max(Number(base.markChance) || 0, crest);
  return base;
}

export function grantRecruitBlessingConsumables(run, unit) {
  if (!unit) return;
  run._applyActStatDeltasToRecruit(unit);
  // Blood Covenant: a joiner takes the army's +1 on joining, once (keyed on the unit).
  run._grantHeldArmyStatBonuses(unit);
  if (!run.activeBlessings?.length || !run.gameData?.blessings?.blessings) return;
  const catalog = buildBlessingIndex(run.gameData.blessings);
  for (const active of run.activeBlessings || []) {
    const id = getBlessingEntryId(active);
    const blessing = catalog.get(id);
    for (const effect of blessing?.boons || []) {
      if (effect.type !== 'starting_consumable_all') continue;
      const name = effect.params?.name;
      const key = `${id}:${name}`;
      if (unit.recruitBlessingGrants?.includes(key)) continue;
      const template = run.getConsumableTemplate(name);
      if (!template) continue;
      const granted = addToConsumables(unit, template) || run.addToConvoy(template);
      if (granted) unit.recruitBlessingGrants = [...(unit.recruitBlessingGrants || []), key];
    }
  }
}

/**
 * Blood Covenant (`army_stat_bonus`, engine/TwistedBoons.js): every held grant reaches `unit`
 * once (the key on the unit makes a reload, a second call or a revival a no-op). A fallen unit
 * gains no current HP (a revival sets it).
 */
export function grantHeldArmyStatBonuses(run, unit, { fallen = false } = {}) {
  if (!unit?.stats || !run.activeBlessings?.length) return;
  const list = Array.isArray(run.gameData?.blessings?.blessings)
    ? run.gameData.blessings.blessings
    : [];
  for (const id of run.getActiveBlessingIds())
    for (const effect of list.find((b) => b?.id === id)?.boons || [])
      if (effect?.type === 'army_stat_bonus')
        grantArmyStatBonus(unit, id, effect.params?.value, { fallen });
}

/**
 * A unit joining mid-act takes the act's running stat blessings and costs ("+2 STR
 * to all units in Act 1"), and is recorded so the act's end takes them back.
 *
 * Whether the unit already holds one is read from the unit (its `recruitBlessingGrants` key,
 * `actStatDeltaGrantKey`), never from the tracker alone: a Talk recruit joins mid-battle, and a
 * Vision rewind to before the Talk puts the unit back as it stood (without the delta) while the
 * run's tracker keeps its uid, so the second Talk must give it again, once. A unit the tracker
 * lists that is already one of the run's own (roster or fallen) holds it from the take or an
 * earlier join. A legacy tracker (no holder list) reverts the whole roster at the act's end, a
 * joiner with it, so the joiner takes it too.
 */
export function applyActStatDeltasToRecruit(run, unit) {
  const trackers = run.blessingRuntimeModifiers?.actStatDeltaAllUnits || [];
  trackers.forEach((tracker, index) => {
    if (!tracker?.applied || tracker.reverted || tracker.act !== run.currentAct) return;
    const uid = run.assignUnitUid(unit);
    if (!uid) return;
    const key = actStatDeltaGrantKey(tracker, index);
    const grants = Array.isArray(unit.recruitBlessingGrants) ? unit.recruitBlessingGrants : [];
    if (grants.includes(key)) return;
    const holders = Array.isArray(tracker.unitUids) ? tracker.unitUids : null;
    if (holders?.includes(uid) && run._isRunMemberUid(uid)) return;
    run._applyStatDeltaToUnits([unit], tracker.stat, tracker.value);
    unit.recruitBlessingGrants = [...grants, key];
    if (holders && !holders.includes(uid)) holders.push(uid);
  });
}

/** True when a unit of the run's roster or its fallen carries `uid`. */
export function isRunMemberUid(run, uid) {
  return [...(run.roster || []), ...(run.fallenUnits || [])].some(
    (member) => unitUidOf(member) === uid,
  );
}

export function consumeSkipFirstShop(run) {
  if (!run.blessingRuntimeModifiers?.skipFirstShop) return false;
  run.blessingRuntimeModifiers.skipFirstShop = false;
  run._recordBlessingEvent(
    'node_shop',
    null,
    { type: 'skip_first_shop', params: { enabled: true } },
    {
      consumed: true,
    },
  );
  return true;
}

export function revertActScopedBlessingEffects(run, expiredAct) {
  revertArcDipsForExpiredAct(run, expiredAct);
  const trackers = run.blessingRuntimeModifiers?.actStatDeltaAllUnits;
  if (!Array.isArray(trackers) || !expiredAct) return;
  for (const tracker of trackers) {
    if (!tracker || tracker.reverted || !tracker.applied || tracker.act !== expiredAct) continue;
    // Only the units that received it (a save from before holders were tracked
    // reverts the whole roster, as it always did).
    const holders = Array.isArray(tracker.unitUids)
      ? [...run.roster, ...(run.fallenUnits || [])].filter((unit) =>
          tracker.unitUids.includes(unitUidOf(unit)),
        )
      : run.roster;
    for (const unit of holders) {
      unit.stats[tracker.stat] = (unit.stats[tracker.stat] || 0) - tracker.value;
      if (tracker.stat === 'HP') {
        unit.currentHP = Math.min(unit.currentHP || 0, unit.stats.HP || 0);
      }
    }
    tracker.reverted = true;
    run._recordBlessingEvent(
      'act_transition',
      tracker.blessingId,
      {
        type: 'act_stat_delta_all_units',
        params: { act: tracker.act, stat: tracker.stat, value: tracker.value },
      },
      { revertedInAct: expiredAct, stat: tracker.stat, revertedValue: -tracker.value },
    );
  }
}
