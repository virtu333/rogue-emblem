/**
 * BossRecruitSystem.js — Pure engine module for boss-clear recruit events.
 * No Phaser dependencies. Generates 3 recruit candidates after boss victory.
 */

import {
  BOSS_RECRUIT_COUNT,
  BASE_CLASS_LEVEL_CAP,
  RECRUIT_SKILL_POOL,
  startingStaffNames,
} from '../utils/constants.js';
import { ensureItemUid } from '../utils/itemUid.js';
import { resolveRecruitScalingTargets, applyRecruitJoinBonus } from './RecruitScaling.js';
import { DEFAULT_STARTING_LORD_NAMES, resolveStartingLordNames } from './Commander.js';
import {
  RECRUIT_PROMOTION_CONTEXT,
  isPromotedRecruitSource,
  rollRecruitPromotion,
  getFailBaseLevel,
  getPromotionBaseLevel,
} from './RecruitPromotion.js';
import {
  createRecruitUnit,
  createLordUnit,
  getWeaponByTier,
  promoteUnit,
  levelUp,
  getClassInnateSkills,
  isPromotionClassBlocked,
  grantLethalArmoryWeapon,
  grantMasterOfArmsWeapons,
  applyRecruitWeaponForge,
  grantRecruitStartingAccessory,
  checkLevelUpSkills,
  learnSkill,
  normalizeEquippedFirst,
  addToInventory,
} from './UnitManager.js';
import { promotionGiftFor } from './SignatureWeapons.js';
import { serializeUnit } from './UnitSerialization.js';
import { lordRecruitChance } from './LordRecruitChance.js';
import { VULNERARY_NAME, consumableTemplateFor } from './VulneraryRecipe.js';
import { rollMark } from './MarkSystem.js';
import { applyRecruitLevelBonus } from './RecruitJoinLevel.js';

const XP_STAT_NAMES = ['HP', 'STR', 'MAG', 'SKL', 'SPD', 'DEF', 'RES', 'LCK'];
const LEGACY_ACT_ORDER = ['act1', 'act2', 'act3', 'finalBoss'];

export function getRecruitPoolEntries(recruits, poolKey, classesData = null) {
  const poolData = recruits?.[poolKey];
  if (!poolData) return [];

  // Legacy structure: { pool: [{ className, name }, ...] }
  if (Array.isArray(poolData.pool) && poolData.pool.length > 0) {
    return poolData.pool
      .filter((entry) => entry && typeof entry.className === 'string')
      .map((entry) => ({ className: entry.className, name: entry.name || entry.className }));
  }

  // Current structure: { classPool: [...] } + top-level recruits.namePool
  if (!Array.isArray(poolData.classPool) || poolData.classPool.length === 0) return [];
  const namePool = recruits?.namePool || {};
  return poolData.classPool.map((className) => {
    const names = Array.isArray(namePool[className]) ? namePool[className] : [];
    let name = names.length > 0 ? names[0] : null;
    if (!name && Array.isArray(classesData)) {
      const classData = classesData.find((entry) => entry?.name === className);
      const baseNames = classData?.promotesFrom
        ? Array.isArray(namePool[classData.promotesFrom])
          ? namePool[classData.promotesFrom]
          : []
        : [];
      if (baseNames.length > 0) name = baseNames[0];
    }
    if (!name) name = className;
    return { className, name };
  });
}

function resolveActId(actRef) {
  if (typeof actRef === 'string' && actRef.trim().length > 0) return actRef;
  if (Number.isFinite(actRef)) {
    const index = Math.max(0, Math.trunc(actRef));
    if (index < LEGACY_ACT_ORDER.length) return LEGACY_ACT_ORDER[index];
    return 'finalBoss';
  }
  return 'act1';
}

/** The act whose recruits the draft after `actId`'s boss offers: the next one's. */
export function resolveRecruitPoolKey(actId, recruits) {
  const hasAct4Pool =
    Array.isArray(recruits?.act4?.classPool) || Array.isArray(recruits?.act4?.pool);
  if (actId === 'act1') return 'act2';
  if (actId === 'act2') return 'act3';
  if (actId === 'act3') return hasAct4Pool ? 'act4' : 'act3';
  if (actId === 'act4') return hasAct4Pool ? 'act4' : 'act3';
  return 'act3';
}

function toRomanNumeral(value) {
  let n = Math.max(1, Math.trunc(Number(value) || 1));
  const map = [
    [1000, 'M'],
    [900, 'CM'],
    [500, 'D'],
    [400, 'CD'],
    [100, 'C'],
    [90, 'XC'],
    [50, 'L'],
    [40, 'XL'],
    [10, 'X'],
    [9, 'IX'],
    [5, 'V'],
    [4, 'IV'],
    [1, 'I'],
  ];
  let out = '';
  for (const [amount, glyph] of map) {
    while (n >= amount) {
      out += glyph;
      n -= amount;
    }
  }
  return out;
}

function makeUniqueRecruitName(baseName, takenNames) {
  const safeBase =
    typeof baseName === 'string' && baseName.trim().length > 0 ? baseName.trim() : 'Recruit';
  if (!takenNames.has(safeBase)) return safeBase;

  for (let i = 2; i <= 99; i++) {
    const candidate = `${safeBase} ${toRomanNumeral(i)}`;
    if (!takenNames.has(candidate)) return candidate;
  }

  let i = 2;
  while (true) {
    const candidate = `${safeBase} ${i}`;
    if (!takenNames.has(candidate)) return candidate;
    i++;
  }
}

function pickUniqueRecruitNameForClass(recruitEntry, recruits, takenNames, classesData = null) {
  let classNames = Array.isArray(recruits?.namePool?.[recruitEntry.className])
    ? recruits.namePool[recruitEntry.className]
    : [];
  if (classNames.length === 0 && Array.isArray(classesData)) {
    const classData = classesData.find((entry) => entry?.name === recruitEntry.className);
    const baseClassNames = classData?.promotesFrom
      ? Array.isArray(recruits?.namePool?.[classData.promotesFrom])
        ? recruits.namePool[classData.promotesFrom]
        : []
      : [];
    classNames = baseClassNames;
  }
  const available = classNames.filter((name) => !takenNames.has(name));
  if (available.length > 0) {
    return available[Math.floor(Math.random() * available.length)];
  }

  const fallbackBase = recruitEntry.name || recruitEntry.className || 'Recruit';
  return makeUniqueRecruitName(fallbackBase, takenNames);
}

/**
 * Get lords not already in the roster or fallen, excluding the starting pair.
 * @param {Array} roster - serialized roster units
 * @param {Array} lordsData - lords.json array
 * @param {Array} [fallenUnits=[]] - units that died during the run
 * @param {Array} [startingLordNames] - lords the run started with (excluded from the pool)
 * @returns {Array} available lord definitions
 */
export function getAvailableLords(
  roster,
  lordsData,
  fallenUnits = [],
  startingLordNames = DEFAULT_STARTING_LORD_NAMES,
) {
  const startingLords = new Set(startingLordNames);
  const takenNames = new Set([...roster.map((u) => u.name), ...fallenUnits.map((u) => u.name)]);
  return lordsData.filter((l) => !startingLords.has(l.name) && !takenNames.has(l.name));
}

/**
 * Create a lord unit for boss recruit, leveled to targetLevel.
 * Gets lord meta bonuses but NOT starting equipment meta upgrades.
 * `recruitContext.consumables` is the catalog the lord's Poultice comes from.
 */
export function createBossLordUnit(
  lordDef,
  classData,
  allWeapons,
  targetLevel,
  metaEffects,
  recruitContext = null,
) {
  const unit = createLordUnit(lordDef, classData, allWeapons);

  // Sera's healer kit travels with her, whichever slot she joins in (RunManager._buildStartingLord).
  if (lordDef?.name === 'Sera') {
    if (!unit.proficiencies.some((p) => p.type === 'Staff')) {
      unit.proficiencies.push({ type: 'Staff', rank: 'Prof' });
    }
    const heal = allWeapons.find((w) => w.name === startingStaffNames(0)[0]);
    if (heal) unit.inventory.push(ensureItemUid(structuredClone(heal)));
  }

  // Apply lord meta growth bonuses BEFORE leveling
  if (metaEffects?.lordGrowthBonuses) {
    for (const [stat, bonus] of Object.entries(metaEffects.lordGrowthBonuses)) {
      unit.growths[stat] = (unit.growths[stat] || 0) + bonus;
    }
  }

  const dynamicPromotionLevel = recruitContext?.dynamicPromotionLevel ?? BASE_CLASS_LEVEL_CAP;
  const promotedLevelTarget = recruitContext?.promotedLevelTarget ?? 0;
  const baseLevelOverride = Number.isFinite(recruitContext?.baseLevelOverride)
    ? Math.max(1, Math.min(BASE_CLASS_LEVEL_CAP, Math.trunc(recruitContext.baseLevelOverride)))
    : null;

  // Optional promotion path for boss/recruit-node lord generation.
  const shouldPromote = Boolean(recruitContext?.promoteLord);
  const promotedClassData =
    shouldPromote && Array.isArray(recruitContext?.classes)
      ? recruitContext.classes.find((c) => c.name === lordDef?.promotedClass)
      : null;
  const promotionBonuses = lordDef?.promotionBonuses || promotedClassData?.promotionBonuses;
  // Missing promotion metadata should gracefully fall back to base-tier.
  const willPromote = Boolean(promotedClassData && promotionBonuses);

  // Auto-level to target (createLordUnit starts at level 1), capped to current promotion
  // target; a lord who promotes stops at the commander's promotion level first.
  const cappedLevel =
    baseLevelOverride ??
    (willPromote
      ? getPromotionBaseLevel(targetLevel)
      : Math.min(targetLevel, dynamicPromotionLevel, BASE_CLASS_LEVEL_CAP));
  for (let i = 1; i < cappedLevel; i++) {
    const result = levelUp(unit);
    if (result) {
      unit.level = result.newLevel;
      for (const stat of XP_STAT_NAMES) {
        unit.stats[stat] += result.gains[stat];
      }
      unit.currentHP += result.gains.HP;
    }
  }

  if (willPromote) {
    promoteUnit(
      unit,
      promotedClassData,
      promotionBonuses,
      Array.isArray(recruitContext?.skills) ? recruitContext.skills : [],
    );

    // Match regular recruit promoted leveling.
    const promotedLevels = Math.max(0, promotedLevelTarget - 1);
    for (let i = 0; i < promotedLevels; i++) {
      const result = levelUp(unit);
      if (result) {
        unit.level = result.newLevel;
        for (const stat of XP_STAT_NAMES) {
          unit.stats[stat] += result.gains[stat];
        }
        unit.currentHP += result.gains.HP;
      }
    }

    if (Array.isArray(recruitContext?.classes) && recruitContext.classes.length > 0) {
      checkLevelUpSkills(unit, recruitContext.classes);
    }
  }

  // Apply lord meta flat stat bonuses AFTER leveling
  if (metaEffects?.lordStatBonuses) {
    for (const [stat, bonus] of Object.entries(metaEffects.lordStatBonuses)) {
      unit.stats[stat] = (unit.stats[stat] || 0) + bonus;
      if (stat === 'HP') unit.currentHP += bonus;
    }
  }

  // Recruited lords get level-scaled equipment, with an act floor for late arrivals.
  // Starting lords still use createLordUnit and retain their original loadout.
  const act = recruitContext?.act;
  const equipmentLevel = Math.max(
    cappedLevel,
    act === 'act3' || act === 'act4' ? 13 : act === 'act2' ? 6 : 1,
  );
  const tier = equipmentLevel >= 13 ? 'Silver' : equipmentLevel >= 6 ? 'Steel' : 'Iron';
  const weapon = getWeaponByTier(unit.proficiencies, allWeapons, tier);
  if (weapon) {
    const previous = unit.weapon;
    unit.weapon = ensureItemUid(structuredClone(weapon));
    const index = unit.inventory.indexOf(previous);
    if (index >= 0) unit.inventory[index] = unit.weapon;
    else unit.inventory.unshift(unit.weapon);
    normalizeEquippedFirst(unit);
  }

  // A lord who joins promoted has had their promotion's gift (Sera's Threadlight).
  const gift = promotionGiftFor(unit, { lords: [lordDef], weapons: allWeapons });
  if (gift) addToInventory(unit, gift);

  // Give a Poultice: the catalog's, with the uses this run's Poultices have.
  const vulnerary = consumableTemplateFor(recruitContext?.consumables, VULNERARY_NAME, metaEffects);
  if (vulnerary) unit.consumables.push(ensureItemUid(structuredClone(vulnerary)));

  return unit;
}

/**
 * Generate 3 boss recruit candidates.
 * @param {number|string} actRef - legacy actIndex or canonical actId
 * @param {Array} roster - current serialized roster
 * @param {Object} gameData - { lords, classes, weapons, recruits, skills }
 * @param {Object|null} metaEffects - meta-progression effects
 * @param {Array} [fallenUnits=[]] - units that died this run (their names stay taken)
 * @param {Array<string>} [reservedNames=[]] - names no candidate may take (RunManager.getTakenUnitNames: pending recruit-node previews, names used this run)
 * @param {number|null} [runSeed=null] - the run's seed: the Mark roll's stream (UnitManager.createRecruitUnit); none = no Marks
 * @param {{ recruitLevelBonus?: number, lordOdds?: object|null }} [options] - `lordOdds`: the run's lord
 *   odds v2 record (RunManager.getLordRecruitOdds('boss')), null for the flat chance. `recruitLevelBonus`: Nomad's Pact, extra levels
 *   every candidate (the lord included) joins with, raised after the unit is built on its own
 *   keyed stream (engine/RecruitJoinLevel.js) so classes, names and the lord slot are the same
 *   with and without it; the candidate's equipment keeps reading the level before the bonus
 * @returns {Array|null} 3 candidate objects or null for final boss
 */
export function generateBossRecruitCandidates(
  actRef,
  roster,
  gameData,
  metaEffects,
  fallenUnits = [],
  reservedNames = [],
  runSeed = null,
  { recruitLevelBonus = 0, lordOdds = null } = {},
) {
  const actId = resolveActId(actRef);

  // Final boss — run ends, no recruit event
  if (actId === 'finalBoss') return null;

  const { lords, classes, weapons, recruits, skills, consumables, accessories } = gameData;
  const markContext = { runSeed, marksData: gameData.marks || null, metaEffects };
  const rosterClassNames = new Set(roster.map((u) => u.className));

  // Recruit scaling anchor is the commander to keep behavior aligned across systems.
  const { recruitTargetLevel, dynamicPromotionLevel, promotedLevelTarget, failBaseLevelCap } =
    resolveRecruitScalingTargets(roster);

  const poolKey = resolveRecruitPoolKey(actId, recruits);
  const recruitPool = getRecruitPoolEntries(recruits, poolKey, classes);
  const promotionContext = {
    type: RECRUIT_PROMOTION_CONTEXT.BOSS,
    classesData: classes,
  };

  // Keep promoted sources until post-resolution de-dupe checks.
  // A promoted source can still resolve to a distinct base class on roll fail.
  let availablePool = recruitPool.filter(
    (r) => !isPromotionClassBlocked(r.className) && classes.some((c) => c.name === r.className),
  );

  // Promoted pool entries must have a valid base-class mapping.
  availablePool = availablePool.filter((r) => {
    const cls = classes.find((c) => c.name === r.className);
    if (!cls) return false;
    if (cls.tier !== 'promoted') return true;
    return isPromotedRecruitSource(cls, classes);
  });

  // Lord slot determination
  const availLords = getAvailableLords(
    roster,
    lords,
    fallenUnits,
    resolveStartingLordNames(metaEffects),
  );
  // 25% (+ Hero's Call), falling as the army's lords grow (odds v2; a run from before them, or
  // a caller with no run, keeps the flat chance).
  const effectiveLordChance = lordRecruitChance({
    source: 'boss',
    bonus: metaEffects?.lordRecruitChanceBonus,
    odds: lordOdds,
  });
  const lordSlot = availLords.length > 0 && Math.random() < effectiveLordChance;
  const chosenLord = lordSlot ? availLords[Math.floor(Math.random() * availLords.length)] : null;
  const takenNames = new Set(
    (roster || [])
      .map((unit) => (typeof unit?.name === 'string' ? unit.name.trim() : ''))
      .filter(Boolean),
  );
  // Names of the fallen, and names a pending recruit node has promised
  // (RunManager.getTakenUnitNames), are taken too: a recruit never shares a name.
  for (const name of [
    ...(fallenUnits || []).map((unit) => unit?.name),
    ...(Array.isArray(reservedNames) ? reservedNames : []),
  ])
    if (typeof name === 'string' && name.trim()) takenNames.add(name.trim());
  if (chosenLord?.name) takenNames.add(chosenLord.name);
  const takenClassNames = new Set();
  const isClassAvailable = (className) =>
    Boolean(className) &&
    !rosterClassNames.has(className) &&
    !takenClassNames.has(className) &&
    !isPromotionClassBlocked(className);

  // Pick candidates
  const candidates = [];
  const shuffled = [...availablePool];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }
  const regularCount = chosenLord ? BOSS_RECRUIT_COUNT - 1 : BOSS_RECRUIT_COUNT;

  // Regular recruit candidates
  for (let i = 0; i < shuffled.length && candidates.length < regularCount; i++) {
    const sourceEntry = shuffled[i];
    const sourceClassData = classes.find((c) => c.name === sourceEntry.className);
    if (!sourceClassData) continue;

    let resolvedClassName = sourceClassData.name;
    let usePromotedPath = false;
    let baseLevelOverride = null;

    if (sourceClassData.tier === 'promoted') {
      const roll = rollRecruitPromotion(
        promotionContext,
        sourceClassData,
        metaEffects,
        Math.random,
      );
      if (!roll.eligible || !roll.baseClassName) continue;

      const promotedClassName = sourceClassData.name;
      const fallbackClassName = roll.baseClassName;
      const fallbackLevel = getFailBaseLevel(recruitTargetLevel, failBaseLevelCap);

      if (roll.promote) {
        if (!isClassAvailable(promotedClassName)) continue;
        resolvedClassName = promotedClassName;
        usePromotedPath = true;
      } else if (isClassAvailable(fallbackClassName)) {
        resolvedClassName = fallbackClassName;
        usePromotedPath = false;
        baseLevelOverride = fallbackLevel;
      } else if (isClassAvailable(promotedClassName)) {
        // Preserve class de-dupe if fallback resolves to an already-used class.
        resolvedClassName = promotedClassName;
        usePromotedPath = true;
      } else {
        continue;
      }
    } else if (!isClassAvailable(sourceClassData.name)) {
      continue;
    }

    const resolvedEntry = { ...sourceEntry, className: resolvedClassName };
    // Initial name from class pool; makeUniqueRecruitName below is the final authority for dedup
    const recruitName = pickUniqueRecruitNameForClass(resolvedEntry, recruits, takenNames, classes);
    const unit = createRecruitFromPool(
      { ...resolvedEntry, name: recruitName },
      usePromotedPath,
      recruitTargetLevel,
      dynamicPromotionLevel,
      promotedLevelTarget,
      classes,
      weapons,
      consumables,
      skills,
      metaEffects,
      baseLevelOverride,
      gameData.traits || null,
      accessories || null,
      markContext,
    );
    if (unit) {
      if (!isClassAvailable(unit.className)) continue;
      applyRecruitJoinBonus(unit, poolKey);
      const pickedName = unit.name;
      unit.name = makeUniqueRecruitName(unit.name, takenNames);
      // The Mark's stream is keyed by name: a name the dedup changed rolls again, so the
      // same run seed and the final name always give the same Mark.
      if (unit.name !== pickedName) rollMark(unit, { ...markContext, metaEffects });
      applyRecruitLevelBonus(unit, recruitLevelBonus, { classes, runSeed });
      takenNames.add(unit.name);
      takenClassNames.add(unit.className);
      unit.faction = 'player';
      candidates.push({
        unit: serializeUnit(unit),
        isLord: false,
        className: unit.className,
        displayName: unit.name,
      });
    }
  }

  // Lord candidate (insert at random position)
  if (chosenLord) {
    const lordClassData = classes.find((c) => c.name === chosenLord.class);
    if (lordClassData) {
      // Gate lord promotion on whether the recruit pool has promoted sources (act-gating).
      // Use the lord's own promoted class data for the promotion roll instead of a random pool entry.
      const poolHasPromotedSource = recruitPool
        .map((entry) => classes.find((c) => c.name === entry.className))
        .some((entry) => isPromotedRecruitSource(entry, classes));
      const lordPromotedClassData =
        typeof chosenLord?.promotedClass === 'string'
          ? classes.find((c) => c.name === chosenLord.promotedClass)
          : null;
      const canPromoteLord = Boolean(
        lordPromotedClassData &&
        (chosenLord?.promotionBonuses || lordPromotedClassData?.promotionBonuses),
      );
      const lordRoll =
        canPromoteLord && poolHasPromotedSource
          ? rollRecruitPromotion(promotionContext, lordPromotedClassData, metaEffects, Math.random)
          : { eligible: false, promote: false };

      const unit = createBossLordUnit(
        chosenLord,
        lordClassData,
        weapons,
        recruitTargetLevel,
        metaEffects,
        {
          act: poolKey,
          promoteLord: canPromoteLord && lordRoll.promote,
          classes,
          skills,
          consumables,
          dynamicPromotionLevel,
          promotedLevelTarget,
          baseLevelOverride: null,
        },
      );
      applyRecruitJoinBonus(unit, poolKey);
      unit.name = chosenLord.name || unit.name;
      applyRecruitLevelBonus(unit, recruitLevelBonus, { classes, runSeed });
      takenNames.add(unit.name);
      const lordCandidate = {
        unit: serializeUnit(unit),
        isLord: true,
        className: unit.className,
        displayName: unit.name,
      };
      // Insert at random position among candidates
      const insertIdx = Math.floor(Math.random() * (candidates.length + 1));
      candidates.splice(insertIdx, 0, lordCandidate);
    }
  }

  return candidates.length > 0 ? candidates : null;
}

/**
 * Create a recruit unit from pool entry, handling promoted/unpromoted.
 */
function createRecruitFromPool(
  recruitEntry,
  promoted,
  targetLevel,
  dynamicPromotionLevel,
  promotedLevelTarget,
  classes,
  weapons,
  consumables,
  skills,
  metaEffects,
  baseLevelOverride = null,
  traitsData = null,
  accessories = null,
  markContext = null,
) {
  const markOptions = {
    runSeed: markContext?.runSeed,
    marksData: markContext?.marksData || null,
    metaEffects,
  };
  const statBonuses = metaEffects?.statBonuses || null;
  const growthBonuses = metaEffects?.growthBonuses || null;
  // Boss recruits get what recruit-node recruits get: seasoned growths and the
  // Skilled Recruits skill (RecruitNodeSystem.buildRecruitNodeUnit).
  const skillPool = metaEffects?.recruitRandomSkill ? RECRUIT_SKILL_POOL : null;
  const maybeAddStartingVulnerary = (unit) => {
    if (!metaEffects?.recruitStartingVulnerary) return;
    const vulnerary = consumableTemplateFor(consumables, VULNERARY_NAME, metaEffects);
    if (vulnerary) unit.consumables.push(ensureItemUid(structuredClone(vulnerary)));
  };
  const applyRecruitJoinBonuses = (unit) => {
    if (metaEffects?.recruitWeaponForge) {
      applyRecruitWeaponForge(unit, metaEffects.recruitWeaponForge);
    }
    if (metaEffects?.recruitStartingAccessory) {
      grantRecruitStartingAccessory(unit, accessories, metaEffects.recruitStartingAccessory);
    }
  };
  const addClassInnates = (unit, className) => {
    for (const sid of getClassInnateSkills(className, skills)) {
      learnSkill(unit, sid);
    }
  };

  if (promoted) {
    // Act3 pool has promoted class names — find base, create, promote
    const promotedClassData = classes.find((c) => c.name === recruitEntry.className);
    if (!promotedClassData || !promotedClassData.promotesFrom) return null;
    const baseClassData = classes.find((c) => c.name === promotedClassData.promotesFrom);
    if (!baseClassData) return null;

    // Base class to the commander's promotion level, then promoted levels below.
    const baseLevel = getPromotionBaseLevel(targetLevel);
    const recruitDef = { className: baseClassData.name, name: recruitEntry.name, level: baseLevel };
    const unit = createRecruitUnit(
      recruitDef,
      baseClassData,
      weapons,
      statBonuses,
      growthBonuses,
      skillPool,
      classes,
      {
        traitsData,
        skillsData: skills,
        rng: Math.random,
        traitClassData: promotedClassData,
        seasoned: true,
        ...markOptions,
      },
    );
    addClassInnates(unit, baseClassData.name);
    promoteUnit(unit, promotedClassData, promotedClassData.promotionBonuses, skills);

    // Post-promotion leveling from dynamic promoted-level target.
    const promotedLevels = Math.max(0, promotedLevelTarget - 1);
    for (let i = 0; i < promotedLevels; i++) {
      const result = levelUp(unit);
      if (result) {
        unit.level = result.newLevel;
        for (const stat of XP_STAT_NAMES) {
          unit.stats[stat] += result.gains[stat];
        }
        unit.currentHP += result.gains.HP;
      }
    }

    checkLevelUpSkills(unit, classes);

    if (metaEffects?.lethalArmoryTier) {
      grantLethalArmoryWeapon(unit, weapons, metaEffects.lethalArmoryTier);
    }
    applyRecruitJoinBonuses(unit);
    // After the join forges: Master of Arms extras arrive plain (grantMasterOfArmsWeapons).
    if (metaEffects?.masterOfArms) grantMasterOfArmsWeapons(unit, weapons);
    maybeAddStartingVulnerary(unit);
    return unit;
  } else {
    // Base recruit path capped at BASE_CLASS_LEVEL_CAP unless fail fallback overrides level.
    const classData = classes.find((c) => c.name === recruitEntry.className);
    if (!classData) return null;

    const cappedLevel = Number.isFinite(baseLevelOverride)
      ? Math.max(1, Math.min(BASE_CLASS_LEVEL_CAP, Math.trunc(baseLevelOverride)))
      : Math.min(targetLevel, BASE_CLASS_LEVEL_CAP);
    const recruitDef = { className: classData.name, name: recruitEntry.name, level: cappedLevel };
    const unit = createRecruitUnit(
      recruitDef,
      classData,
      weapons,
      statBonuses,
      growthBonuses,
      skillPool,
      classes,
      { traitsData, skillsData: skills, rng: Math.random, seasoned: true, ...markOptions },
    );
    addClassInnates(unit, classData.name);
    if (metaEffects?.lethalArmoryTier) {
      grantLethalArmoryWeapon(unit, weapons, metaEffects.lethalArmoryTier);
    }
    applyRecruitJoinBonuses(unit);
    // After the join forges: Master of Arms extras arrive plain (grantMasterOfArmsWeapons).
    if (metaEffects?.masterOfArms) grantMasterOfArmsWeapons(unit, weapons);
    maybeAddStartingVulnerary(unit);
    return unit;
  }
}

/**
 * Generate third lord candidates for the Power of Friendship meta upgrade.
 * @param {Array} roster - current roster
 * @param {Object} gameData - { lords, classes, weapons, skills }
 * @param {Object} metaEffects - effective meta effects (use getEffectiveMetaEffects())
 * @param {Array} fallenUnits - units that died this run
 * @param {string} mode - 'random'|'pick3'|'pick3_reroll'|'pick_all'
 * @param {() => number} [rng] - draft stream (default Math.random)
 * @returns {{ candidates: Array, mode: string }|null} null if no lords available
 */
export function generateThirdLordCandidates(
  roster,
  gameData,
  metaEffects,
  fallenUnits,
  mode,
  rng = Math.random,
) {
  const availLords = getAvailableLords(
    roster,
    gameData.lords,
    fallenUnits,
    resolveStartingLordNames(metaEffects),
  );
  if (!availLords.length) return null;

  const { recruitTargetLevel, dynamicPromotionLevel, promotedLevelTarget } =
    resolveRecruitScalingTargets(roster);

  const buildLord = (lordDef) => {
    const lordClassData = gameData.classes.find((c) => c.name === lordDef.class);
    if (!lordClassData) return null;
    const shouldPromote =
      recruitTargetLevel >= dynamicPromotionLevel && Boolean(lordDef.promotedClass);
    return createBossLordUnit(
      lordDef,
      lordClassData,
      gameData.weapons,
      recruitTargetLevel,
      metaEffects,
      {
        promoteLord: shouldPromote,
        classes: gameData.classes,
        skills: gameData.skills,
        consumables: gameData.consumables,
        dynamicPromotionLevel,
        promotedLevelTarget,
      },
    );
  };

  let selected;
  if (mode === 'pick_all') {
    selected = availLords;
  } else if (mode === 'pick3' || mode === 'pick3_reroll') {
    const shuffled = [...availLords];
    for (let i = shuffled.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }
    selected = shuffled.slice(0, 3);
  } else {
    // 'random' — single lord
    selected = [availLords[Math.floor(rng() * availLords.length)]];
  }

  const candidates = selected
    .map((lordDef) => {
      const unit = buildLord(lordDef);
      if (!unit) return null;
      return { unit: serializeUnit(unit), lordDef, isLord: true };
    })
    .filter((c) => c?.unit);

  return candidates.length ? { candidates, mode } : null;
}
