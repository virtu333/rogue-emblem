// RunRestore.js — loading a run: every saved field checked, and older saves converted. Moved out
// of RunManager.js, whose `fromJSON` calls `restoreRun`. The order of the steps matters: read
// the comments before moving one.

import { sanitizeLastThread } from './LastThread.js';
import { reseatLockedBosses } from './BossClasses.js';
import * as Ledger from './RunLedger.js';
import { parseBattleGoldGamble } from './BattleGoldGamble.js';
import { validateBattleState } from './BattleStateSnapshot.js';
import {
  hydrateBattleTimeline,
  expandTimelinePatches,
  collapseTimelinePatches,
} from './BattleTimeline.js';
import { BLESSING_BOON_REVISION, migrateHeldBlessingBoons } from './BlessingBoonMigration.js';
import { buildBlessingIndex } from './BlessingEngine.js';
import { expireActBurdens, normalizeBurdens } from './Burdens.js';
import { sanitizeChurchTithes } from './ChurchTithe.js';
import { normalizeChurchVows } from './ChurchVow.js';
import { unitBaseClassName } from './ClassLineage.js';
import { stampCommanderFlag } from './Commander.js';
import { normalizeContract, normalizeContractOwed } from './Contracts.js';
import { normalizeUnitDeeds } from './DeedSystem.js';
import { normalizeDeploymentNames } from './DeploymentSelection.js';
import { resolveDifficultyMode, DIFFICULTY_DEFAULTS } from './DifficultyEngine.js';
import {
  earnedBlessingsOf,
  pruneHeldOffers,
  sanitizeEarnedBlessingPicks,
} from './EarnedBlessings.js';
import { sanitizeEarnedBoonModifiers } from './EarnedBoons.js';
import { normalizeEclipseState } from './EclipseSystem.js';
import {
  sanitizeEventLog,
  sanitizeEventStates,
  sanitizeLaidToRest,
  sanitizeStoryFlags,
} from './EventSystem.js';
import {
  sanitizeAdjacentAllyDefBonuses,
  sanitizeIsolatedCombatBonuses,
} from './FormationBlessings.js';
import { settleGeminiRingsIn } from './GeminiRing.js';
import { migrateSavedItemNames } from './ItemNameMigration.js';
import { everFallenUnits } from './LaidToRest.js';
import { sanitizeLegendaryGrants, adoptHeldLegendaries } from './LegendaryOwnership.js';
import { sanitizeLevelUpNotice } from './LevelUpNotice.js';
import { sanitizeLordRecruitOdds } from './LordRecruitChance.js';
import { sanitizeLordStatArcs } from './LordStatArc.js';
import { savedMetaBattlePoints } from './MetaProgressionManager.js';
import { restoreNgPlusRun } from './NgPlusRun.js';
import { sanitizeOmensRecord } from './Omens.js';
import { restorePendingBossRecruit } from './PendingBossRecruit.js';
import { restorePendingThirdLord } from './PendingThirdLord.js';
import { refreshPrologueStartTiles } from './Prologue.js';
import { normalizeRosterLesson } from './PrologueRosterLesson.js';
import { relinkWeapon } from './RelinkWeapon.js';
import { sanitizeReviveDiscountAct } from './RevivePricing.js';
import { sanitizeRite } from './Rite.js';
import { sanitizeRouteRedraws } from './RouteRedraw.js';
import {
  isPlainObject,
  createBlessingRuntimeModifiers,
  EARNED_BOON_MODIFIERS,
  normalizeBlessingCostEntry,
  createActiveBlessingEntry,
} from './RunBlessingState.js';
import { sanitizeRunFeats } from './RunFeats.js';
import { RunFormatError, runFormatBlock, sanitizeCapabilityIds } from './RunFormat.js';
import { sanitizeDefeatContext } from './RunRoad.js';
import { restoreUncheckpointedBossVision } from './RunSaves.js';
import { getBlessingEntryId } from './RunStartBlessingEffects.js';
import { settleSavedBattleSlots } from './SavedBattleSlots.js';
import { migrateSavedItemRules } from './SavedItemRules.js';
import { PROLOGUE_RUN_MODE, STANDARD_RUN_MODE } from './ScriptedBattle.js';
import { sanitizeShrineBoonModifiers } from './ShrineBoons.js';
import { migrateWaitingOath, settleLoadout } from './SkillLoadout.js';
import { skipsClassProgression, normalizeSpecialCharacter } from './SpecialCharacterPolicy.js';
import { sanitizeStartGift } from './StartGifts.js';
import { sanitizeTradeBoonModifiers } from './TradeBoons.js';
import { migrateUnitTraits } from './TraitSystem.js';
import { sanitizeTwistedBoonModifiers } from './TwistedBoons.js';
import {
  getClassInnateSkills,
  normalizeUnitClassState,
  learnSkill,
  knowsSkill,
  normalizeEquippedFirst,
} from './UnitManager.js';
import { normalizeWeaponArtBinding } from './WeaponArtSystem.js';
import {
  ACT_SEQUENCE,
  ACT_CONFIG,
  XP_STAT_NAMES,
  CONVOY_WEAPON_TYPES,
  RUINS_PATHS,
} from '../utils/constants.js';
import { ensureItemUid } from '../utils/itemUid.js';

const KNOWN_ACT_IDS = new Set(Object.keys(ACT_CONFIG));

/**
 * The locked battle maps a run still needs: those of nodes on its route map (and of the
 * battle in progress). A locked map is read only for a node of the current map or the
 * battle in progress (getLockedBattleConfig, getLockedSpawnCount, completeBattle's Hunted
 * check, the recruit previews, the caravan tag, RouteEdit.isRedrawable, the slot card's
 * template); node ids carry the act (NodeMapGenerator: `${actId}_${row}_${col}`, and a
 * run's act list holds each act once), so an earlier act's maps are dead weight in every
 * save after it. Pure: returns a new object, never mutates `configs`. With no route map
 * to judge by (a damaged save) everything is kept.
 * @param {Record<string, object>|null|undefined} configs
 * @param {{ nodes?: Array<{ id?: string }> }|null|undefined} nodeMap
 * @param {{ keepNodeId?: string|null }} [options]
 * @returns {Record<string, object>}
 */
export function pruneLockedBattleConfigs(configs, nodeMap, { keepNodeId = null } = {}) {
  if (!configs || typeof configs !== 'object' || Array.isArray(configs)) return {};
  const nodes = nodeMap?.nodes;
  if (!Array.isArray(nodes) || nodes.length === 0) return configs;
  const live = new Set(nodes.map((node) => node?.id).filter((id) => typeof id === 'string'));
  if (typeof keepNodeId === 'string') live.add(keepNodeId);
  const kept = {};
  for (const [nodeId, config] of Object.entries(configs)) {
    if (live.has(nodeId)) kept[nodeId] = config;
  }
  return kept;
}

export function sanitizeActSequence(sequence, fallback = ACT_SEQUENCE) {
  const source = Array.isArray(sequence) ? sequence : fallback;
  const normalized = source.filter(
    (actId) => typeof actId === 'string' && KNOWN_ACT_IDS.has(actId),
  );
  if (normalized.length > 0) return [...new Set(normalized)];
  return [...fallback.filter((actId) => KNOWN_ACT_IDS.has(actId))];
}

// The Ruins' chosen paths from a save: keep only known paths on string node ids.
function sanitizeRuinsChoices(raw) {
  const out = {};
  if (!isPlainObject(raw)) return out;
  for (const [nodeId, path] of Object.entries(raw))
    if (nodeId && RUINS_PATHS.includes(path)) out[nodeId] = path;
  return out;
}

function sanitizeChurchRevives(raw) {
  const out = {};
  if (!isPlainObject(raw)) return out;
  for (const [nodeId, count] of Object.entries(raw)) {
    const n = Math.trunc(Number(count));
    if (nodeId && Number.isFinite(n) && n > 0) out[nodeId] = n;
  }
  return out;
}

function sanitizeRuinsRevivals(raw) {
  const out = {};
  if (!isPlainObject(raw)) return out;
  for (const [nodeId, uid] of Object.entries(raw))
    if (nodeId && typeof uid === 'string' && uid) out[nodeId] = uid;
  return out;
}

// A church's vow: one vow (a string, as every save before Twin Chapel), or the distinct vows
// made there (an array, once Twin Chapel's second vow is made). A one-vow list is kept a string.
function sanitizeChurchVows(raw) {
  const out = {};
  if (!isPlainObject(raw)) return out;
  for (const [nodeId, entry] of Object.entries(raw)) {
    if (!nodeId) continue;
    const vows = normalizeChurchVows(entry);
    if (vows.length === 1) out[nodeId] = vows[0];
    else if (vows.length > 1) out[nodeId] = vows;
  }
  return out;
}

/**
 * A saved act-start grants list, field by field: a grant is gold, Vision or an item, with a
 * whole positive amount, and a list of the acts it has already paid. Anything else is dropped.
 */
function sanitizeActStartGrants(list) {
  if (!Array.isArray(list)) return [];
  const grants = [];
  for (const entry of list) {
    if (!isPlainObject(entry) || typeof entry.blessingId !== 'string' || !entry.blessingId)
      continue;
    const paidActs = Array.isArray(entry.paidActs)
      ? [...new Set(entry.paidActs.filter((act) => typeof act === 'string' && act))]
      : [];
    if (entry.kind === 'gold' || entry.kind === 'vision') {
      // Gold (Advance Pay) or Vision (Second Dawn).
      const value = Math.trunc(Number(entry.value));
      if (value > 0)
        grants.push({ blessingId: entry.blessingId, kind: entry.kind, value, paidActs });
    } else if (entry.kind === 'army_stats') {
      // Late Bloom: +value in each unit's `stats` strongest growths (a grant saved without the
      // count gave every stat but Move, so it reads as all eight).
      const value = Math.trunc(Number(entry.value));
      const count = Math.trunc(Number(entry.stats));
      const stats = count >= 1 && count <= XP_STAT_NAMES.length ? count : XP_STAT_NAMES.length;
      if (value > 0)
        grants.push({ blessingId: entry.blessingId, kind: 'army_stats', value, stats, paidActs });
    } else if (entry.kind === 'item') {
      const count = Math.trunc(Number(entry.count));
      if (typeof entry.itemName === 'string' && entry.itemName && count > 0)
        grants.push({
          blessingId: entry.blessingId,
          kind: 'item',
          itemName: entry.itemName,
          count,
          paidActs,
        });
    }
  }
  return grants;
}

function stampUnitItemUids(unit) {
  if (!unit || typeof unit !== 'object') return;
  if (Array.isArray(unit.inventory)) unit.inventory.forEach(ensureItemUid);
  if (Array.isArray(unit.consumables)) unit.consumables.forEach(ensureItemUid);
  if (unit.weapon && typeof unit.weapon === 'object') ensureItemUid(unit.weapon);
  if (unit.accessory && typeof unit.accessory === 'object') ensureItemUid(unit.accessory);
}

export function ensureSeraBaseStaffProficiency(unit) {
  if (!unit || unit.name !== 'Sera' || unit.className !== 'Light Sage') return;
  if (!Array.isArray(unit.proficiencies)) unit.proficiencies = [];
  if (unit.proficiencies.some((p) => p.type === 'Staff')) return;
  unit.proficiencies.push({ type: 'Staff', rank: 'Prof' });
}

/**
 * Migrate old save format (mixed inventory) to new format (split inventory).
 * Moves consumables to unit.consumables[], scrolls to runManager.scrolls[].
 */
export function migrateInventorySplit(runManager) {
  for (const unit of runManager.roster) {
    // Skip if already migrated
    if (unit.consumables !== undefined) continue;

    // Create consumables array
    unit.consumables = [];

    // Scan inventory for items to migrate
    const toRemove = [];
    for (const item of unit.inventory) {
      if (item.type === 'Consumable') {
        unit.consumables.push(item);
        toRemove.push(item);
      } else if (item.type === 'Scroll') {
        if (!runManager.scrolls) runManager.scrolls = [];
        runManager.scrolls.push(item);
        toRemove.push(item);
      }
    }

    // Remove migrated items from old inventory
    for (const item of toRemove) {
      const idx = unit.inventory.indexOf(item);
      if (idx !== -1) unit.inventory.splice(idx, 1);
    }
  }
}

/**
 * Ensure units loaded from older saves have all class-innate skills.
 * Promoted units receive both promoted and base-class innates.
 */
export function migrateClassInnateSkills(runManager) {
  const classes = runManager.gameData?.classes || [];
  const skillsData = runManager.gameData?.skills || [];
  if (!classes.length || !skillsData.length) return;
  const applyInnates = (unit) => {
    if (!unit || skipsClassProgression(unit)) return;
    if (!Array.isArray(unit.skills)) unit.skills = [];
    const addInnatesFor = (className) => {
      for (const sid of getClassInnateSkills(className, skillsData)) {
        learnSkill(unit, sid);
      }
    };
    if (unit.className) addInnatesFor(unit.className);
    const lineBase = unit.tier === 'promoted' ? unitBaseClassName(unit, classes) : null;
    if (lineBase) addInnatesFor(lineBase);
  };
  runManager.roster.forEach(applyInnates);
  runManager.fallenUnits.forEach(applyInnates);
}

/**
 * Ensure units loaded from older saves get class-learned skills under current thresholds:
 * - base classes: class learnables at their configured level
 * - promoted classes: own learnables at configured level + base-class learnables at promoted level 10+
 */
export function migrateClassLearnableSkills(runManager) {
  const classes = runManager.gameData?.classes || [];
  if (!classes.length) return;
  const classByName = new Map(classes.map((c) => [c.name, c]));

  const applyLearnables = (unit) => {
    if (!unit || skipsClassProgression(unit)) return;
    if (!Array.isArray(unit.skills)) unit.skills = [];
    if (!Number.isFinite(unit.level)) return;

    const currentClass = classByName.get(unit.className);
    if (!currentClass) return;

    // A class skill once lost to a full list (before the bench) comes back benched.
    const tryLearn = (skillId) => {
      if (!skillId || knowsSkill(unit, skillId)) return;
      learnSkill(unit, skillId);
    };

    for (const entry of currentClass.learnableSkills || []) {
      if (unit.level >= entry.level) {
        tryLearn(entry.skillId);
      }
    }

    const lineBase = unit.tier === 'promoted' ? unitBaseClassName(unit, classes) : null;
    if (unit.tier === 'promoted' && unit.level >= 10 && lineBase) {
      const baseClass = classByName.get(lineBase);
      for (const entry of baseClass?.learnableSkills || []) {
        tryLearn(entry.skillId);
      }
    }
  };

  runManager.roster.forEach(applyLearnables);
  runManager.fallenUnits.forEach(applyLearnables);
}

/**
 * Normalize loaded units against current class schema to prevent stale class-state drift.
 */
export function migrateUnitClassState(runManager) {
  const classByName = new Map((runManager.gameData?.classes || []).map((c) => [c.name, c]));
  if (classByName.size <= 0) return;
  const normalize = (unit) => {
    if (!unit || !unit.className) return;
    const classData = classByName.get(unit.className);
    if (!classData) return;
    normalizeUnitClassState(unit, classData);
    ensureSeraBaseStaffProficiency(unit);
  };
  runManager.roster.forEach(normalize);
  runManager.fallenUnits.forEach(normalize);
}

/**
 * Normalize weapon-art metadata on item instances loaded from save data.
 * Supports legacy fields and strips malformed metadata fail-closed.
 */
export function migrateWeaponArtItemState(runManager) {
  const validArtIds = new Set(
    Array.isArray(runManager.gameData?.weaponArts?.arts)
      ? runManager.gameData.weaponArts.arts.map((art) => art?.id).filter(Boolean)
      : [],
  );
  const canonicalWeaponTypeByLower = new Map(
    [...CONVOY_WEAPON_TYPES].map((type) => [type.toLowerCase(), type]),
  );

  const normalizeScrollMetadata = (item) => {
    if (!item || typeof item !== 'object') return;
    if (item.type !== 'Scroll') return;
    const teachesId =
      typeof item.teachesWeaponArtId === 'string' ? item.teachesWeaponArtId.trim() : '';
    if (!teachesId || !validArtIds.has(teachesId)) {
      delete item.teachesWeaponArtId;
    } else {
      item.teachesWeaponArtId = teachesId;
    }

    if (Array.isArray(item.allowedWeaponTypes)) {
      const clean = [
        ...new Set(
          item.allowedWeaponTypes
            .filter((type) => typeof type === 'string')
            .map((type) => type.trim())
            .filter(Boolean)
            .map((type) => canonicalWeaponTypeByLower.get(type.toLowerCase()))
            .filter(Boolean),
        ),
      ];
      if (clean.length > 0) item.allowedWeaponTypes = clean;
      else delete item.allowedWeaponTypes;
    } else {
      delete item.allowedWeaponTypes;
    }
  };

  const normalizeWeaponList = (items) => {
    if (!Array.isArray(items)) return;
    for (const item of items) {
      normalizeWeaponArtBinding(item, { validArtIds });
      normalizeScrollMetadata(item);
    }
  };

  const normalizeUnit = (unit) => {
    if (!unit || typeof unit !== 'object') return;
    normalizeWeaponArtBinding(unit.weapon, { validArtIds });
    normalizeWeaponList(unit.inventory);
    normalizeWeaponList(unit.consumables);
  };

  runManager.roster.forEach(normalizeUnit);
  runManager.fallenUnits.forEach(normalizeUnit);
  normalizeWeaponList(runManager.convoy?.weapons);
  normalizeWeaponList(runManager.convoy?.consumables);
  normalizeWeaponList(runManager.scrolls);
}

/**
 * Normalize legacy skill strings (e.g. "Renewal Aura") to canonical skill IDs
 * so on-turn-start and passive skill logic remains reliable across old saves.
 */
export function migrateSkillIds(runManager) {
  const skillsData = runManager.gameData?.skills || [];
  const validSkillIds = new Set(skillsData.map((s) => s.id).filter(Boolean));
  if (!validSkillIds.size) return;

  const toCanonicalSkillId = (raw) => {
    if (typeof raw !== 'string') return raw;
    const value = raw.trim();
    if (!value) return value;
    if (validSkillIds.has(value)) return value;

    const toSnake = (input) =>
      input
        .toLowerCase()
        .replace(/[:].*$/, '')
        .replace(/[^a-z0-9]+/g, '_')
        .replace(/^_+|_+$/g, '');

    const normalized = toSnake(value);
    if (validSkillIds.has(normalized)) return normalized;
    return value;
  };

  const normalizeUnit = (unit) => {
    if (!unit || !Array.isArray(unit.skills)) return;
    const seen = new Set();
    const normalized = [];
    for (const skillId of unit.skills) {
      const canonical = toCanonicalSkillId(skillId);
      if (seen.has(canonical)) continue;
      seen.add(canonical);
      normalized.push(canonical);
    }
    unit.skills = normalized;
    // The bench: canonical ids, never one that is also equipped.
    if (Array.isArray(unit.benchedSkills)) {
      const bench = [];
      for (const skillId of unit.benchedSkills) {
        const canonical = toCanonicalSkillId(skillId);
        if (seen.has(canonical)) continue;
        seen.add(canonical);
        bench.push(canonical);
      }
      unit.benchedSkills = bench;
    }
  };

  runManager.roster.forEach(normalizeUnit);
  runManager.fallenUnits.forEach(normalizeUnit);
}

/**
 * Restore a run from saved data (`RunManager.fromJSON`). `createRun(metaEffects)` makes the
 * empty RunManager it fills, so this file never imports the class.
 */
export function restoreRun(createRun, saved, gameData) {
  // A run this client cannot play (engine/RunFormat.js) is refused before any migration
  // touches it, whatever door it came through: loadRun checks first and writes nothing.
  const formatBlock = runFormatBlock(saved);
  if (formatBlock) throw new RunFormatError(formatBlock);
  // The whole-save migrations below walk full states. A rewind destination stored as a
  // patch is a diff against its keyframe as it was saved, so it is decoded first and
  // stored as a patch again against the migrated keyframe afterwards: a migrated keyframe
  // under an old patch would carry a changed field to whatever the patch moved there.
  // (The last battle's report is a timeline too.)
  const expandedTimelines = [
    [saved.battleInProgress, 'timeline'],
    [saved, 'lastBattleReport'],
  ].flatMap(([holder, key]) => {
    const expanded = holder ? expandTimelinePatches(holder[key]) : null;
    if (!expanded) return [];
    holder[key] = expanded.payload;
    return [[holder, key, expanded.expanded]];
  });
  // Items renamed since this save was written get their new names everywhere in
  // it (units, convoy, shops, rewards, battle checkpoint and rewind timeline).
  migrateSavedItemNames(saved, gameData);
  // Items whose rules changed since take the catalog's (same places).
  migrateSavedItemRules(saved, gameData);
  // A Gemini Ring saved before its own bonus lived in `effects` gets it there (same places).
  settleGeminiRingsIn(saved);
  for (const [holder, key, expanded] of expandedTimelines)
    collapseTimelinePatches(holder[key], expanded);
  const rm = createRun(saved.metaEffects || null);
  rm.requiredCapabilityFloor = sanitizeCapabilityIds(saved.requiresCapabilities);
  // Saves from before the prologue carry no mode: they are standard runs.
  rm.mode = saved.mode === PROLOGUE_RUN_MODE ? PROLOGUE_RUN_MODE : STANDARD_RUN_MODE;
  if (rm.mode === PROLOGUE_RUN_MODE) {
    rm.prologueVisionGranted = saved.prologueVisionGranted === true;
    rm.prologueRosterLesson = normalizeRosterLesson(saved.prologueRosterLesson);
  }
  rm.legendaryLordChance = Math.min(0.15, Math.max(0, Number(saved.legendaryLordChance) || 0));
  rm.lastDeployment = normalizeDeploymentNames(saved.lastDeployment);
  if (
    rm.metaEffects &&
    rm.metaEffects.lootWeaponQualityBonus === undefined &&
    rm.metaEffects.lootWeaponWeightBonus !== undefined
  ) {
    const legacyLootBonus = Number(rm.metaEffects.lootWeaponWeightBonus);
    if (Number.isFinite(legacyLootBonus)) {
      rm.metaEffects.lootWeaponQualityBonus = legacyLootBonus;
      const existingCategoryBonuses =
        rm.metaEffects.lootCategoryWeightBonuses &&
        typeof rm.metaEffects.lootCategoryWeightBonuses === 'object'
          ? rm.metaEffects.lootCategoryWeightBonuses
          : {};
      const currentWeaponBonus = Number(existingCategoryBonuses.weapon);
      existingCategoryBonuses.weapon =
        (Number.isFinite(currentWeaponBonus) ? currentWeaponBonus : 0) + legacyLootBonus;
      rm.metaEffects.lootCategoryWeightBonuses = existingCategoryBonuses;
    }
  }
  rm.status = saved.status;
  rm.lastBattleReport = hydrateBattleTimeline(saved.lastBattleReport);
  rm.actIndex = saved.actIndex;
  rm.roster = Array.isArray(saved.roster)
    ? saved.roster.filter((u) => rm._isValidSerializedUnit(u))
    : [];
  rm.fallenUnits = Array.isArray(saved.fallenUnits)
    ? saved.fallenUnits.filter((u) => rm._isValidSerializedUnit(u))
    : [];

  rm.roster = rm.roster.map((u) =>
    normalizeUnitDeeds(
      migrateUnitTraits(normalizeSpecialCharacter({ ...u }, gameData.specialChars)),
    ),
  );
  rm.fallenUnits = rm.fallenUnits.map((u) =>
    normalizeUnitDeeds(
      migrateUnitTraits(normalizeSpecialCharacter({ ...u }, gameData.specialChars)),
    ),
  );
  // Unit identity: legacy saves stamp every roster/fallen unit now (roster order,
  // then fallen), counter-based and RNG-free, so a reload stamps the same way.
  rm.nextUnitUid =
    Number.isSafeInteger(saved.nextUnitUid) && saved.nextUnitUid > 0 ? saved.nextUnitUid : 1;
  rm.ensureUnitUids();

  // --- lord presence validation (only for non-empty rosters) ---
  if (rm.roster.length > 0) {
    const lordNames = new Set((gameData.lords || []).map((l) => l.name));
    const unflagged = rm.roster.filter((u) => lordNames.has(u.name) && !u.isLord);
    for (const lord of unflagged) {
      lord.isLord = true;
      console.warn('[RunManager] fromJSON: repaired missing isLord flag on', lord.name);
    }
    if (!rm.roster.some((u) => u.isLord)) {
      throw new Error(
        '[RunManager] fromJSON: no lord found in roster after filtering — save is corrupt',
      );
    }
    // Commander flag: legacy saves predate it — heal via flag -> Edric -> first lord.
    stampCommanderFlag(rm.roster);
  }

  rm.nodeMap = saved.nodeMap;
  rm.currentNodeId = saved.currentNodeId;
  rm.completedBattles = saved.completedBattles;
  rm.metaBattlePoints = savedMetaBattlePoints(saved);
  rm.feats = sanitizeRunFeats(saved.feats); // the achievements' counters (RunFeats.js; lazy)
  const ws = saved.winStreak;
  rm.winStreak = Number.isFinite(ws) && ws >= 0 ? Math.trunc(ws) : 0;
  const mws = saved.maxWinStreak;
  rm.maxWinStreak = Number.isFinite(mws) && mws >= 0 ? Math.trunc(mws) : 0;
  rm.gold = Number.isFinite(saved.gold) && saved.gold >= 0 ? Math.floor(saved.gold) : 0;
  rm.accessories = saved.accessories || [];
  rm.scrolls = saved.scrolls || [];
  rm.convoy = saved.convoy || { weapons: [], consumables: [] };
  rm._dropCaravanUnits();
  const rawActiveBlessings = Array.isArray(saved.activeBlessings) ? saved.activeBlessings : [];
  rm.blessingHistory = saved.blessingHistory || [];
  rm.blessingSelectionTelemetry = saved.blessingSelectionTelemetry || null;
  // The start gift taken (StartGifts.js): read, never applied again. A save from before has none.
  rm.startGift = sanitizeStartGift(saved.startGift);
  if (rm.blessingSelectionTelemetry && !Array.isArray(rm.blessingSelectionTelemetry.offeredIds)) {
    rm.blessingSelectionTelemetry.offeredIds = Array.isArray(
      rm.blessingSelectionTelemetry.chosenIds,
    )
      ? [...rm.blessingSelectionTelemetry.chosenIds]
      : [];
    rm.blessingSelectionTelemetry.chosenIds = [];
  }
  if (
    rm.blessingSelectionTelemetry &&
    !Array.isArray(rm.blessingSelectionTelemetry.offeredBlessings)
  ) {
    const catalog = gameData?.blessings;
    if (catalog?.blessings?.length && Array.isArray(rm.blessingSelectionTelemetry.offeredIds)) {
      const index = buildBlessingIndex(catalog);
      rm.blessingSelectionTelemetry.offeredBlessings = rm.blessingSelectionTelemetry.offeredIds
        .map((id) => index.get(id))
        .filter(Boolean)
        .map((blessing) => ({ ...structuredClone(blessing), rolledCost: null }));
    } else {
      rm.blessingSelectionTelemetry.offeredBlessings = [];
    }
  }
  if (
    rm.blessingSelectionTelemetry &&
    Array.isArray(rm.blessingSelectionTelemetry.offeredBlessings)
  ) {
    rm.blessingSelectionTelemetry.offeredBlessings = rm.blessingSelectionTelemetry.offeredBlessings
      .filter((blessing) => isPlainObject(blessing) && typeof blessing.id === 'string')
      .map((blessing) => ({
        ...structuredClone(blessing),
        rolledCost: normalizeBlessingCostEntry(blessing.rolledCost),
      }));
  }
  if (rm.blessingSelectionTelemetry) {
    const rawChosenBlessings = Array.isArray(rm.blessingSelectionTelemetry.chosenBlessings)
      ? rm.blessingSelectionTelemetry.chosenBlessings
      : Array.isArray(rm.blessingSelectionTelemetry.chosenIds)
        ? rm.blessingSelectionTelemetry.chosenIds
        : [];
    rm.blessingSelectionTelemetry.chosenBlessings = rawChosenBlessings
      .map((entry) => {
        const id = getBlessingEntryId(entry);
        if (!id) return null;
        return createActiveBlessingEntry(id, entry?.rolledCost || null);
      })
      .filter(Boolean);
  }
  rm.blessingRuntimeModifiers = saved.blessingRuntimeModifiers || createBlessingRuntimeModifiers();
  if (
    !rm.blessingRuntimeModifiers.actHitBonusByAct ||
    typeof rm.blessingRuntimeModifiers.actHitBonusByAct !== 'object'
  ) {
    rm.blessingRuntimeModifiers.actHitBonusByAct = {};
  }
  if (!Array.isArray(rm.blessingRuntimeModifiers.actStatDeltaAllUnits)) {
    rm.blessingRuntimeModifiers.actStatDeltaAllUnits = [];
  }
  rm.blessingRuntimeModifiers.skipFirstShop = Boolean(rm.blessingRuntimeModifiers.skipFirstShop);
  rm.blessingRuntimeModifiers.shopItemCountDelta = Math.trunc(
    rm.blessingRuntimeModifiers.shopItemCountDelta || 0,
  );
  rm.blessingRuntimeModifiers.allGrowthsDelta = Math.trunc(
    rm.blessingRuntimeModifiers.allGrowthsDelta || 0,
  );
  if (!Array.isArray(rm.blessingRuntimeModifiers.allGrowthsDeltas)) {
    rm.blessingRuntimeModifiers.allGrowthsDeltas =
      rm.blessingRuntimeModifiers.allGrowthsDelta !== 0
        ? [rm.blessingRuntimeModifiers.allGrowthsDelta]
        : [];
  } else {
    rm.blessingRuntimeModifiers.allGrowthsDeltas = rm.blessingRuntimeModifiers.allGrowthsDeltas
      .map((entry) => Math.trunc(Number(entry) || 0))
      .filter((entry) => entry !== 0);
  }
  if (!Array.isArray(rm.blessingRuntimeModifiers.targetedGrowthsDeltas)) {
    rm.blessingRuntimeModifiers.targetedGrowthsDeltas = [];
  } else {
    rm.blessingRuntimeModifiers.targetedGrowthsDeltas =
      rm.blessingRuntimeModifiers.targetedGrowthsDeltas
        .map((entry) => {
          if (!isPlainObject(entry)) return null;
          const stats = [
            ...new Set(
              (Array.isArray(entry.stats) ? entry.stats : [])
                .filter((stat) => typeof stat === 'string')
                .map((stat) => stat.trim())
                .filter((stat) => XP_STAT_NAMES.includes(stat)),
            ),
          ];
          const delta = Math.trunc(Number(entry.value) || 0);
          if (stats.length <= 0 || delta === 0) return null;
          const scope = typeof entry.scope === 'string' ? entry.scope : 'all';
          return { stats, value: delta, scope };
        })
        .filter(Boolean);
  }
  if (
    !rm.blessingRuntimeModifiers.blockedPersonalSkillsByUnit ||
    typeof rm.blessingRuntimeModifiers.blockedPersonalSkillsByUnit !== 'object'
  ) {
    rm.blessingRuntimeModifiers.blockedPersonalSkillsByUnit = {};
  }
  rm.blessingRuntimeModifiers.xpMultiplierDelta =
    Number(rm.blessingRuntimeModifiers.xpMultiplierDelta) || 0;
  rm.blessingRuntimeModifiers.forgeCostDiscount =
    Number(rm.blessingRuntimeModifiers.forgeCostDiscount) || 0;
  rm.blessingRuntimeModifiers.shopPriceDiscount =
    Number(rm.blessingRuntimeModifiers.shopPriceDiscount) || 0;
  rm.blessingRuntimeModifiers.recruitLevelBonus = Math.trunc(
    Number(rm.blessingRuntimeModifiers.recruitLevelBonus) || 0,
  );
  rm.blessingRuntimeModifiers.forgeLimitDelta = Math.trunc(
    Number(rm.blessingRuntimeModifiers.forgeLimitDelta) || 0,
  );
  rm.blessingRuntimeModifiers.firstStrikeHitBonus = Math.trunc(
    Number(rm.blessingRuntimeModifiers.firstStrikeHitBonus) || 0,
  );
  {
    const held = rm.blessingRuntimeModifiers.stationaryCombatBonus;
    rm.blessingRuntimeModifiers.stationaryCombatBonus = {
      defBonus: Math.trunc(Number(held?.defBonus) || 0),
      avoidBonus: Math.trunc(Number(held?.avoidBonus) || 0),
    };
  }
  // Phalanx Rite and Duelist's Creed: saves from before have neither.
  rm.blessingRuntimeModifiers.adjacentAllyDefBonuses = sanitizeAdjacentAllyDefBonuses(
    rm.blessingRuntimeModifiers.adjacentAllyDefBonuses,
  );
  rm.blessingRuntimeModifiers.isolatedCombatBonuses = sanitizeIsolatedCombatBonuses(
    rm.blessingRuntimeModifiers.isolatedCombatBonuses,
  );
  rm.blessingRuntimeModifiers.freeForgesPerShop = Math.max(
    0,
    Math.trunc(Number(rm.blessingRuntimeModifiers.freeForgesPerShop) || 0),
  );
  rm.blessingRuntimeModifiers.extraShopsPerAct = Math.max(
    0,
    Math.trunc(Number(rm.blessingRuntimeModifiers.extraShopsPerAct) || 0),
  );
  rm.blessingRuntimeModifiers.actStartGrants = sanitizeActStartGrants(
    rm.blessingRuntimeModifiers.actStartGrants,
  );
  rm.blessingRuntimeModifiers.healingEffectivenessMultiplier = Number.isFinite(
    rm.blessingRuntimeModifiers.healingEffectivenessMultiplier,
  )
    ? rm.blessingRuntimeModifiers.healingEffectivenessMultiplier
    : 1;
  rm.blessingRuntimeModifiers.weaponArtHpCostDelta = Math.trunc(
    Number(rm.blessingRuntimeModifiers.weaponArtHpCostDelta) || 0,
  );
  // Bloodless Art: saves from before have neither (the bonus is never negative).
  rm.blessingRuntimeModifiers.playerArtHpCostDelta = Math.trunc(
    Number(rm.blessingRuntimeModifiers.playerArtHpCostDelta) || 0,
  );
  rm.blessingRuntimeModifiers.playerArtMapUsesBonus = Math.max(
    0,
    Math.trunc(Number(rm.blessingRuntimeModifiers.playerArtMapUsesBonus) || 0),
  );
  // v3 prices: saves from before have neither.
  const deployByAct = rm.blessingRuntimeModifiers.deployCapDeltaByAct;
  rm.blessingRuntimeModifiers.deployCapDeltaByAct = Object.fromEntries(
    Object.entries(isPlainObject(deployByAct) ? deployByAct : {})
      .map(([act, delta]) => [act, Math.trunc(Number(delta) || 0)])
      .filter(([, delta]) => delta !== 0),
  );
  rm.blessingRuntimeModifiers.churchReviveDisabled =
    rm.blessingRuntimeModifiers.churchReviveDisabled === true;
  rm.blessingRuntimeModifiers.lordStatArcs = sanitizeLordStatArcs(
    rm.blessingRuntimeModifiers.lordStatArcs,
  );
  rm.blessingRuntimeModifiers.battleGoldGamble = parseBattleGoldGamble(
    rm.blessingRuntimeModifiers.battleGoldGamble,
  );
  // The rest of the §5 starting blessings: a save from before them reads the defaults.
  sanitizeShrineBoonModifiers(rm.blessingRuntimeModifiers);
  // Earned blessings: a save from before them holds none.
  sanitizeEarnedBoonModifiers(rm.blessingRuntimeModifiers);
  // The twisted earned blessings (PR D3): a save from before them holds none.
  sanitizeTwistedBoonModifiers(rm.blessingRuntimeModifiers);
  sanitizeTradeBoonModifiers(rm.blessingRuntimeModifiers);
  for (const field of Object.values(EARNED_BOON_MODIFIERS))
    rm.blessingRuntimeModifiers[field] = Math.max(
      0,
      Math.trunc(Number(rm.blessingRuntimeModifiers[field]) || 0),
    );
  // Pact enemy levels (strategy-layer): legacy saves have none.
  rm.blessingRuntimeModifiers.enemyLevelDeltas = (
    Array.isArray(rm.blessingRuntimeModifiers.enemyLevelDeltas)
      ? rm.blessingRuntimeModifiers.enemyLevelDeltas
      : []
  )
    .map((entry) => ({
      value: Math.trunc(Number(entry?.value) || 0),
      act: typeof entry?.act === 'string' && entry.act ? entry.act : null,
    }))
    .filter((entry) => entry.value !== 0);
  // Legacy saves predate runSeed and store it as null/undefined. Falling back to
  // 0 here (via the general Number.isFinite guard elsewhere) would make every
  // legacy player's node-map generation seed from the same base — fall back to
  // Date.now() instead so each legacy load gets a distinct seed.
  rm.narrativeSeen =
    saved.narrativeSeen &&
    typeof saved.narrativeSeen === 'object' &&
    !Array.isArray(saved.narrativeSeen)
      ? structuredClone(saved.narrativeSeen)
      : {};
  rm.runRecordId =
    typeof saved.runRecordId === 'string' ? saved.runRecordId : `legacy-${saved.runSeed}`;
  rm.runLedger = Ledger.sanitizeRunLedger(saved.runLedger);
  rm.totalTurns = Number.isFinite(saved.totalTurns)
    ? Math.max(0, Math.trunc(saved.totalTurns))
    : null;
  rm.runSeed = Number.isFinite(saved.runSeed) ? Number(saved.runSeed) : Date.now();
  rm.rngSeed = Number.isFinite(saved.rngSeed)
    ? Number(saved.rngSeed) >>> 0
    : Number.isFinite(rm.runSeed)
      ? Number(rm.runSeed) >>> 0
      : null;
  rm.activeBlessings = rm._normalizeActiveBlessingsForLoad(rawActiveBlessings);
  const defaultVisionCharges = rm.getBaseVisionCharges();
  rm.visionChargesRemaining = Number.isFinite(saved.visionChargesRemaining)
    ? Math.max(0, Math.trunc(saved.visionChargesRemaining))
    : defaultVisionCharges;
  rm.visionCount = Number.isFinite(saved.visionCount)
    ? Math.max(0, Math.trunc(saved.visionCount))
    : 0;
  rm.lastThread = sanitizeLastThread(saved.lastThread);
  rm.usedRecruitNames = saved.usedRecruitNames || {};
  rm._repairDuplicateRosterNames();
  // Portrait variety: saves from before it get stable, de-duplicated faces.
  // A legacy save without a seed hashes with 0, never the Date.now fallback,
  // so reloading it without saving shows the same faces.
  rm.ensurePortraitVariants(Number.isFinite(saved.runSeed) ? Number(saved.runSeed) : 0);
  // A save from before advanceAct pruned still carries every earlier act's maps.
  reseatLockedBosses(saved.battleConfigsByNodeId);
  rm.battleConfigsByNodeId = pruneLockedBattleConfigs(saved.battleConfigsByNodeId, rm.nodeMap, {
    keepNodeId: saved.battleInProgress?.nodeId,
  });
  if (rm.mode === PROLOGUE_RUN_MODE)
    refreshPrologueStartTiles(rm.battleConfigsByNodeId, gameData?.prologue);
  rm.shopStateByNodeId = saved.shopStateByNodeId || {};
  // Saves from before the Ruins' choice carry none: no path chosen yet.
  rm.ruinsChoiceByNodeId = sanitizeRuinsChoices(saved.ruinsChoiceByNodeId);
  // Saves from before the one-revival rule carry none: no ruins has revived anyone yet.
  rm.ruinsRevivedByNodeId = sanitizeRuinsRevivals(saved.ruinsRevivedByNodeId);
  // Saves from before the church limit carry none: no church has revived anyone yet.
  rm.churchRevivesByNodeId = sanitizeChurchRevives(saved.churchRevivesByNodeId);
  rm.reviveDiscountAct = sanitizeReviveDiscountAct(saved.reviveDiscountAct);
  // Saves from before lord odds v2 carry none: the run keeps the flat chance it began with.
  rm.lordRecruitOdds = sanitizeLordRecruitOdds(saved.lordRecruitOdds);
  rm.churchVowByNodeId = sanitizeChurchVows(saved.churchVowByNodeId);
  // Saves from before the Tithe Box carry none: no church has paid it.
  rm.churchTitheByNodeId = sanitizeChurchTithes(saved.churchTitheByNodeId);
  // Saves from before Events carry none of these: nothing chosen, no flags, no burdens.
  rm.eventStateByNodeId = sanitizeEventStates(saved.eventStateByNodeId);
  rm.eventLog = sanitizeEventLog(saved.eventLog);
  rm.storyFlags = sanitizeStoryFlags(saved.storyFlags);
  rm.burdens = normalizeBurdens(saved.burdens);
  rm.contract = normalizeContract(saved.contract);
  // Saves from before contract recovery carry none (their contracts closed at the victory).
  rm.contractOwed = normalizeContractOwed(saved.contractOwed);
  rm.laidToRest = sanitizeLaidToRest(saved.laidToRest);
  rm.applyDifficultySelection(saved.difficultyId || 'normal');
  if (saved.difficultyModifiers && typeof saved.difficultyModifiers === 'object') {
    rm.difficultyModifiers = {
      ...DIFFICULTY_DEFAULTS,
      ...saved.difficultyModifiers,
      actsIncluded: sanitizeActSequence(
        Array.isArray(saved.difficultyModifiers.actsIncluded)
          ? saved.difficultyModifiers.actsIncluded
          : rm.difficultyModifiers.actsIncluded,
        rm.difficultyModifiers.actsIncluded,
      ),
    };
  }
  const hasSavedActSequence = Array.isArray(saved.actSequence) && saved.actSequence.length > 0;
  const hasSavedActsIncluded =
    Array.isArray(saved?.difficultyModifiers?.actsIncluded) &&
    saved.difficultyModifiers.actsIncluded.length > 0;
  const legacySafeFallback =
    hasSavedActSequence || hasSavedActsIncluded
      ? rm.difficultyModifiers?.actsIncluded || ACT_SEQUENCE
      : DIFFICULTY_DEFAULTS.actsIncluded;
  const sequenceSource = hasSavedActSequence
    ? saved.actSequence
    : hasSavedActsIncluded
      ? saved.difficultyModifiers.actsIncluded
      : legacySafeFallback;
  rm.actSequence = sanitizeActSequence(sequenceSource, legacySafeFallback);
  // Migrate stale Lunatic saves that are missing act4
  if (
    saved.difficultyId === 'lunatic' &&
    !rm.actSequence.includes('act4') &&
    gameData?.difficulty
  ) {
    const currentActId = rm.actSequence[rm.actIndex];
    const canonical = sanitizeActSequence(
      resolveDifficultyMode(gameData.difficulty, 'lunatic').modifiers.actsIncluded,
      ACT_SEQUENCE,
    );
    if (canonical.includes('act4')) {
      rm.actSequence = canonical;
      rm.difficultyModifiers = { ...rm.difficultyModifiers, actsIncluded: [...canonical] };
      const newIndex = canonical.indexOf(currentActId);
      if (newIndex >= 0) rm.actIndex = newIndex;
    }
  }
  if (rm.actIndex >= rm.actSequence.length) {
    rm.actIndex = Math.max(0, rm.actSequence.length - 1);
  }
  // A Hunted span whose act has begun is gone, as advanceAct ends it (read against the run's
  // acts once the sequence is final).
  rm.burdens = expireActBurdens(rm.burdens, {
    actSequence: rm.actSequence,
    actIndex: rm.actIndex,
  }).burdens;
  // Read against the catalog and the run's acts (after the act sequence is final).
  rm.earnedBlessingPicks = sanitizeEarnedBlessingPicks(saved.earnedBlessingPicks, {
    earnedIds: earnedBlessingsOf(gameData).map((b) => b.id),
    actSequence: rm.actSequence,
    // An owed or open offer never shows a card the run holds (EarnedBlessings.pruneHeldOffers).
    heldIds: rm.getActiveBlessingIds(),
  });
  // Nor one a held blessing excludes (`excludes`, read against the catalog).
  pruneHeldOffers(rm);
  rm.pendingAmbushNodeId =
    typeof saved.pendingAmbushNodeId === 'string' ? saved.pendingAmbushNodeId : null;
  rm.pendingEventNodeId =
    typeof saved.pendingEventNodeId === 'string' ? saved.pendingEventNodeId : null;
  rm.reachedFirstActBoss = saved.reachedFirstActBoss === true;
  rm.pendingBattleReward =
    saved.pendingBattleReward?.version === 1 && Array.isArray(saved.pendingBattleReward.choices)
      ? {
          ...JSON.parse(JSON.stringify(saved.pendingBattleReward)),
          claimed: (Array.isArray(saved.pendingBattleReward.claimed)
            ? saved.pendingBattleReward.claimed
            : []
          ).filter(
            (i) => Number.isInteger(i) && i >= 0 && i < saved.pendingBattleReward.choices.length,
          ),
          picksRemaining: saved.pendingBattleReward.picksRemaining === 2 ? 2 : 1,
          skipGold: Math.max(0, Math.trunc(Number(saved.pendingBattleReward.skipGold) || 0)),
        }
      : null;
  rm.levelUpNotice = sanitizeLevelUpNotice(saved.levelUpNotice);
  // Saves from before Branching Threads have spent none.
  rm.rewardRerollsSpent = Math.max(0, Math.trunc(Number(saved.rewardRerollsSpent) || 0));
  rm.routeRedraws = sanitizeRouteRedraws(saved.routeRedraws);
  // Saves from before the ledger have none (what the army holds still counts).
  rm.legendaryGrants = sanitizeLegendaryGrants(saved.legendaryGrants);
  rm.ngPlus = restoreNgPlusRun(rm, saved);
  rm.omens = sanitizeOmensRecord(saved.omens);
  // Not over a suspended battle: a rewind or Continue from Map may yet take its finds back.
  if (!saved.battleInProgress) adoptHeldLegendaries(rm);
  rm.pendingBossRecruit = restorePendingBossRecruit(saved.pendingBossRecruit, {
    actId: rm.currentAct,
    hasPendingReward: Boolean(rm.pendingBattleReward),
  });
  rm.pendingCaravanShop =
    saved.pendingCaravanShop && typeof saved.pendingCaravanShop === 'object'
      ? { actId: saved.pendingCaravanShop.actId || rm.currentAct }
      : null;
  rm.activeCaravanShop = saved.activeCaravanShop?.shopState
    ? structuredClone(saved.activeCaravanShop)
    : null;
  rm.endRunRewards = saved.endRunRewards || null;
  rm.lastBattleCasualtyNotices = Array.isArray(saved.lastBattleCasualtyNotices)
    ? saved.lastBattleCasualtyNotices
    : [];
  rm.metaUnlockedWeaponArts = Array.isArray(saved.metaUnlockedWeaponArts)
    ? rm._normalizeUnlockedWeaponArtIds(saved.metaUnlockedWeaponArts)
    : [];
  rm.actUnlockedWeaponArts = Array.isArray(saved.actUnlockedWeaponArts)
    ? rm._normalizeUnlockedWeaponArtIds(saved.actUnlockedWeaponArts)
    : [];
  if (!Array.isArray(saved.actUnlockedWeaponArts) && Array.isArray(saved.unlockedWeaponArts)) {
    rm.actUnlockedWeaponArts = rm._normalizeUnlockedWeaponArtIds(saved.unlockedWeaponArts);
  }
  rm.shownDialogueKeys = Array.isArray(saved.shownDialogueKeys)
    ? [...new Set(saved.shownDialogueKeys.filter((key) => typeof key === 'string' && key))]
    : [];
  rm.defeatContext = sanitizeDefeatContext(saved.defeatContext);
  rm.runLordFalls = Array.isArray(saved.runLordFalls)
    ? saved.runLordFalls.filter((name) => typeof name === 'string' && name)
    : [];
  const rawTracker = saved.churchPromotionTracker;
  rm._churchPromotionTracker =
    rawTracker && typeof rawTracker.nodeId === 'string' && Number.isFinite(rawTracker.count)
      ? { nodeId: rawTracker.nodeId, count: Math.max(0, Math.trunc(rawTracker.count)) }
      : null;
  rm.noMetaMode = saved.noMetaMode === true;
  // Legacy saves without thirdLordJoined that are past battle 3
  // default to true (already resolved) to prevent unexpected triggers
  rm.thirdLordJoined =
    saved.thirdLordJoined === true ||
    (saved.thirdLordJoined === undefined && Number(saved.completedBattles || 0) >= 3);
  rm.thirdLordRerolled = saved.thirdLordRerolled === true;
  rm.pendingThirdLord = restorePendingThirdLord(saved.pendingThirdLord, {
    actId: rm.currentAct,
    hasPendingReward: Boolean(rm.pendingBattleReward),
    joined: rm.thirdLordJoined,
    takenNames: [...(rm.roster || []), ...everFallenUnits(rm)].map((u) => u?.name),
  });
  if (!Array.isArray(saved.shownDialogueKeys)) {
    const isInProgress = Boolean(
      saved.currentNodeId ||
      Number(saved.completedBattles || 0) > 0 ||
      Number(saved.actIndex || 0) > 0 ||
      (typeof saved.status === 'string' && saved.status !== 'active'),
    );
    if (isInProgress) rm.markDialogueShown('runStart');
  }
  rm._syncMetaWeaponArtUnlocks();
  rm.blessingRuntimeModifiers.disablePersonalSkillsUntilAct = rm.actSequence.includes(
    rm.blessingRuntimeModifiers.disablePersonalSkillsUntilAct,
  )
    ? rm.blessingRuntimeModifiers.disablePersonalSkillsUntilAct
    : null;
  // Blessings held across the v3 reworks (BlessingBoonMigration.js): handlers never re-run
  // on load, so an old boon's saved numbers are converted once and the save stamped. It runs
  // LAST in this function (every other load step has settled the map, the Eclipse and the
  // roster it reads, so Pilgrim's Road converts only a node still standing), and before the
  // early return below that skips a rejected checkpoint. The prologue holds no blessings and
  // is never migrated. The runtime modifiers, history and map are shared with the parsed
  // save, so the migration works on copies: loading the same object twice cannot migrate
  // twice.
  const settleBlessingBoons = () => {
    const savedRevision = Number(saved.blessingBoonRevision);
    rm.blessingBoonRevision = Number.isFinite(savedRevision)
      ? Math.max(0, Math.trunc(savedRevision))
      : 0;
    if (rm.blessingBoonRevision < BLESSING_BOON_REVISION) {
      rm.blessingRuntimeModifiers = structuredClone(rm.blessingRuntimeModifiers);
      rm.blessingHistory = structuredClone(rm.blessingHistory);
      delete rm.blessingRuntimeModifiers.terrainCombatBonuses; // retired with its blessing
      if (rm.mode !== PROLOGUE_RUN_MODE) migrateHeldBlessingBoons(rm, rm.blessingBoonRevision);
      rm.blessingBoonRevision = BLESSING_BOON_REVISION;
    }
  };

  rm._runStartBlessingsApplied = true;
  if (rm.nodeMap?.nodes && rm.battleConfigsByNodeId) {
    for (const node of rm.nodeMap.nodes) {
      if (rm.battleConfigsByNodeId[node.id]) node.encounterLocked = true;
      rm._settleCaravanPromise(node);
    }
  }

  // Migrate old save format BEFORE relinking weapons
  // (migration may remove Consumables/Scrolls from inventory that relinkWeapon could pick as fallback)
  migrateInventorySplit(rm);
  migrateSkillIds(rm);
  migrateClassInnateSkills(rm);
  // Normalize stale tier/proficiency/move state before class-learnable migration;
  // promoted learnables depend on unit.tier.
  migrateUnitClassState(rm);
  migrateWeaponArtItemState(rm);
  migrateClassLearnableSkills(rm);
  // Before the bench, an Oath at the cap waited for a free slot: it is sworn now.
  rm.roster.forEach(migrateWaitingOath);
  rm.fallenUnits.forEach(migrateWaitingOath);
  // Before abilities had slots of their own, a unit could equip up to five: whatever now
  // overflows a pool waits on the bench (SkillSlots.js), locked skills kept first. Before
  // the Oath had a slot of its own, a promotion with five skills benched it: it is equipped.
  for (const unit of [...rm.roster, ...rm.fallenUnits]) settleLoadout(unit, rm.gameData);

  // Stamp missing item UIDs from legacy saves before relinking/equipment migration.
  rm.roster.forEach(stampUnitItemUids);
  rm.fallenUnits.forEach(stampUnitItemUids);
  if (Array.isArray(rm.convoy?.weapons)) rm.convoy.weapons.forEach(ensureItemUid);
  if (Array.isArray(rm.convoy?.consumables)) rm.convoy.consumables.forEach(ensureItemUid);
  if (Array.isArray(rm.accessories)) rm.accessories.forEach(ensureItemUid);

  rm.roster.forEach((u) => relinkWeapon(u));
  rm.fallenUnits.forEach((u) => relinkWeapon(u));
  // Legacy saves may carry the equipped weapon anywhere in the bag. Moving it
  // to the top on load is deterministic, RNG-free and idempotent; it runs only
  // at this run-level boundary, never on a battle checkpoint (those restore
  // exactly — see BattleSuspendController.applyUnits).
  rm.roster.forEach((u) => normalizeEquippedFirst(u));
  rm.fallenUnits.forEach((u) => normalizeEquippedFirst(u));
  rm._restoreDisabledPersonalSkillsIfReady('load');
  rm._suppressPersonalSkillsForCurrentRosterIfNeeded();
  rm._syncActWeaponArtUnlocksForCurrentAct();

  // Recruit previews: legacy maps get theirs now (their own seeded stream; locked
  // encounters keep the recruit their battle already rolled).
  rm.ensureRecruitPreviews();
  rm.ensurePlaces();

  // The Eclipse: legacy saves start their clock now (enabled, shadow 0). Falls are
  // re-applied idempotently; a consistent save changes nothing. The battle being
  // fought (if any) is exempt like the current node.
  rm.eclipse = normalizeEclipseState(saved.eclipse, rm.getEclipseConfig());
  // The Rite (engine/Rite.js): a save from before it, or off the Descent, has none.
  rm.rite = sanitizeRite(saved.rite);
  // The same fall as in play (applyEclipseNow), Dark Omen included.
  rm.applyEclipseNow({
    activeNodeId:
      typeof saved.battleInProgress?.nodeId === 'string' ? saved.battleInProgress.nodeId : null,
  });

  // Suspended battle (anti-refresh): only a flag carrying a usable resume
  // checkpoint survives the load — a battle interrupted before its first
  // checkpoint (or a legacy casualty-list flag) reverts to the pre-battle
  // save, which is all the raw data contains anyway.
  const rawBattleInProgress = saved.battleInProgress;
  rm.battleInProgress =
    rawBattleInProgress &&
    typeof rawBattleInProgress === 'object' &&
    typeof rawBattleInProgress.nodeId === 'string' &&
    rawBattleInProgress.checkpoint &&
    typeof rawBattleInProgress.checkpoint === 'object'
      ? rawBattleInProgress
      : null;
  // The raw data is the pre-battle save except for one write: a Watcher's Grace charge
  // granted at the fresh start. A flag dropped here takes it back, or a refresh on the boss
  // card would keep the charge (and a repeat would farm them).
  if (!rm.battleInProgress && rawBattleInProgress && typeof rawBattleInProgress === 'object')
    restoreUncheckpointedBossVision(rm, rawBattleInProgress);

  // The checkpoint stores its own unit arrays (restored directly into the
  // scene, never through the roster), so legacy ones are healed here too.
  // One combined pool: the commander may be among the escaped units.
  if (rm.battleInProgress) {
    const checkpoint = rm.battleInProgress.checkpoint;
    // A resume of this checkpoint already threw once. The failure may have
    // been transient, so it stays resumable, but the slot screen also
    // offers to settle the recorded defeat instead of forcing more retries.
    rm._battleRecoveryRestoreFailed = checkpoint.restoreFailed === true;
    if (checkpoint.version !== 2) {
      // Written by an older build (v1 before the canonical battle state,
      // or unversioned). It cannot be resumed, but it predates fatal
      // decisions, so the sanctioned map revert is always safe for it.
      rm._battleRecoveryInvalid = true;
      rm._battleRecoveryLegacy =
        checkpoint.version === undefined ||
        (Number.isFinite(checkpoint.version) && checkpoint.version < 2);
    } else {
      const { visionSnapshot, pendingVisionSnapshot, ...state } = checkpoint;
      // Keep the raw save and battle flag intact for recovery; the slot UI
      // must not turn a malformed fatal record into a free map restart.
      rm._battleRecoveryInvalid = !validateBattleState(state);
    }
    rm.battleInProgress.timeline = hydrateBattleTimeline(rm.battleInProgress.timeline);
    // Never migrate a rejected checkpoint: even walking its unit arrays may
    // throw, hiding the raw save from the recovery UI.
    if (rm._battleRecoveryInvalid) {
      settleBlessingBoons();
      return rm;
    }
    for (const key of ['visionSnapshot', 'pendingVisionSnapshot']) {
      if (checkpoint[key]?.version === 2 && !validateBattleState(checkpoint[key]))
        checkpoint[key] = null;
    }
    // The ability-slot split, as the roster took it above: Resume Battle, a Vision rewind
    // and Continue from Map then hand back the same loadout (engine/SavedBattleSlots.js).
    settleSavedBattleSlots(rm.battleInProgress, rm.gameData);
    const pool = [
      ...(Array.isArray(checkpoint.playerUnits) ? checkpoint.playerUnits : []),
      ...(Array.isArray(checkpoint.escapedUnits) ? checkpoint.escapedUnits : []),
    ];
    if (checkpoint.commanderEntityId) {
      for (const unit of pool)
        unit.isCommander = unit.battleEntityId === checkpoint.commanderEntityId;
    } else stampCommanderFlag(pool);
  }

  settleBlessingBoons();
  return rm;
}
