import {
  canReclassSpecial,
  canPromoteSpecial,
  skipsClassProgression,
  normalizeSpecialCharacter,
} from './SpecialCharacterPolicy.js';
// UnitManager.js — Pure unit creation, leveling, XP, promotion functions
// No Phaser imports. Matches Combat.js pattern (stateless helpers).

import {
  XP_PER_LEVEL,
  XP_BASE_COMBAT,
  XP_KILL_BONUS,
  XP_LEVEL_DIFF_SCALE,
  XP_LEVEL_DIFF_STEEP,
  XP_UNDERDOG_CAP,
  XP_MIN,
  XP_STAT_NAMES,
  BASE_CLASS_LEVEL_CAP,
  PROMOTED_CLASS_LEVEL_CAP,
  PROMOTION_MIN_LEVEL,
  ENEMY_PROMOTION_BASE_LEVEL,
  ENEMY_NEVER_SKILLS,
} from '../utils/constants.js';
import { ensureItemUid, ensureItemUidWith } from '../utils/itemUid.js';
import { accessoryHpOwed, setAccessoryHpOwed, settleAccessoryHpOwed } from './UnitHealth.js';
import { unitBaseClassName } from './ClassLineage.js';
import { isClassClosed } from './ClosedContent.js';
import { applyForge } from './ForgeSystem.js';
import {
  rollAndApplyTraits,
  resolveAttackStat,
  hasAttackStatTrait,
  getTraitReclassStatShift,
  reapplyTraitGrowthMods,
} from './TraitSystem.js';
import { rollMark } from './MarkSystem.js';
import { accessoryStatEffects, settleGeminiStat } from './GeminiRing.js';
import { slotsFullFor } from './SkillSlots.js';
import { isFemaleOnlyClass, noteReclassFace, unitGender } from './PortraitVariants.js';

// --- Weapon proficiency parsing ---

// Map plural proficiency names → weapon.type singular
const PROF_TO_TYPE = {
  Swords: 'Sword',
  Lances: 'Lance',
  Axes: 'Axe',
  Bows: 'Bow',
  Tomes: 'Tome',
  Light: 'Light',
  Staves: 'Staff',
  Breath: 'Breath',
};

// Weapon/staff item types that participate in proficiency checks.
export const PROFICIENCY_RELEVANT_ITEM_TYPES = new Set(Object.values(PROF_TO_TYPE));

export function isProficiencyRelevantItemType(type) {
  return PROFICIENCY_RELEVANT_ITEM_TYPES.has(type);
}

// Map rank abbreviation → full name
const RANK_ABBREV = { P: 'Prof', M: 'Mast' };

/** Promoted classes wield every weapon type at Mastery rank. */
export function applyPromotedMastery(proficiencies, tier) {
  if (tier !== 'promoted') return proficiencies;
  return proficiencies.map((p) => ({ ...p, rank: 'Mast' }));
}

function getCanonicalClassMove(classData, fallbackMove = 4) {
  const classMov = Number(classData?.baseStats?.MOV);
  return Number.isFinite(classMov) && classMov > 0 ? classMov : fallbackMove;
}

/**
 * Parse "Swords (P), Lances (M)" → [{type:'Sword', rank:'Prof'}, {type:'Lance', rank:'Mast'}]
 */
export function parseWeaponProficiencies(profString) {
  if (!profString || profString === 'None') return [];
  return profString
    .split(',')
    .map((s) => {
      const trimmed = s.trim();
      const match = trimmed.match(/^(\w+(?:\s\w+)?)\s*\((\w)\)$/);
      if (!match) return null;
      const rawName = match[1].trim();
      const rankChar = match[2];
      const type = PROF_TO_TYPE[rawName] || rawName;
      const rank = RANK_ABBREV[rankChar] || 'Prof';
      return { type, rank };
    })
    .filter(Boolean);
}

// --- Growth rate helpers ---

/**
 * Roll growth rates from ranges: {HP:"60-75",...} → {HP:67,...}
 * Called once at recruitment, stored permanently on unit. `rng` defaults to
 * Math.random; authored prologue units pass a seeded stream (engine/Prologue.js).
 */
export function rollGrowthRates(growthRanges, rng = Math.random) {
  const growths = {};
  for (const stat of XP_STAT_NAMES) {
    const range = growthRanges[stat];
    if (!range) {
      growths[stat] = 0;
      continue;
    }
    const [min, max] = range.split('-').map(Number);
    growths[stat] = min + Math.floor(rng() * (max - min + 1));
  }
  return growths;
}

/**
 * "Seasoned" recruit growths: the upper half of every growth range ("40-70" ->
 * "55-70"). Every recruit source rolls from these (recruit nodes, boss recruits,
 * Colosseum mercenaries, the Vanguard Cadre): createRecruitUnit's `seasoned` option.
 */
export function seasonedGrowthRanges(growthRanges) {
  if (!growthRanges || typeof growthRanges !== 'object') return growthRanges;
  const out = {};
  for (const [stat, range] of Object.entries(growthRanges)) {
    const [lo, hi] = String(range).split('-').map(Number);
    if (!Number.isFinite(lo) || !Number.isFinite(hi)) {
      out[stat] = range;
      continue;
    }
    out[stat] = `${Math.ceil((lo + hi) / 2)}-${hi}`;
  }
  return out;
}

// --- Skill assignment helpers ---

/**
 * Parse a lord's personalSkill string to extract the skill ID.
 * e.g. "Charisma: Allies within 2 tiles..." → "charisma"
 */
function parsePersonalSkillId(personalSkillStr) {
  if (!personalSkillStr) return null;
  const colonIdx = personalSkillStr.indexOf(':');
  const name = colonIdx > 0 ? personalSkillStr.slice(0, colonIdx).trim() : personalSkillStr.trim();
  // Convert to snake_case ID: "Renewal Aura" → "renewal_aura"
  return name.toLowerCase().replace(/\s+/g, '_');
}

/**
 * Get class-innate skill IDs for a given class name from skills data.
 */
export function getClassInnateSkills(className, skillsData) {
  if (!skillsData) return [];
  return skillsData
    .filter((s) => {
      if (Array.isArray(s.classInnate)) return s.classInnate.includes(className);
      return s.classInnate === className;
    })
    .map((s) => s.id);
}

// --- Skill learning ---

// --- Skill loadout ---
// `unit.skills` holds the equipped skills (at most MAX_SKILLS skills plus MAX_ABILITIES
// abilities, counted apart: engine/SkillSlots.js): combat and every battle system read
// only these. `unit.benchedSkills` holds skills the unit knows but
// has not equipped. A player unit that learns a skill with every slot full keeps it on
// the bench (playtest 2026-09-28: skills used to be lost at the cap); between battles
// the roster swaps skills between the two (engine/SkillLoadout.js). Enemies never
// bench: at the cap they simply do not learn.

/** Skills the unit knows but has not equipped. */
export function benchedSkillsOf(unit) {
  return Array.isArray(unit?.benchedSkills) ? unit.benchedSkills : [];
}

/** Whether the unit knows a skill, equipped or benched. */
export function knowsSkill(unit, skillId) {
  return Boolean(unit?.skills?.includes(skillId) || benchedSkillsOf(unit).includes(skillId));
}

/**
 * Attempt to teach a unit a skill. Returns { learned, skillId?, reason?, benched? }.
 * The cap is the one for the skill's kind (an ability fills an ability slot, any other
 * skill a skill slot: SkillSlots.js). At that cap a player unit keeps the skill on its
 * bench: { learned: false, benched: true, reason: 'at_cap' } (callers that report "slots
 * full" still see at_cap), and the skill is marked new (`benchedUnseen`) until the roster
 * shows it. `bench: false` refuses at the cap instead (a caller that makes room itself).
 */
export function learnSkill(unit, skillId, { bench = true, skillsData } = {}) {
  if (!Array.isArray(unit.skills)) unit.skills = [];
  if (knowsSkill(unit, skillId)) return { learned: false, reason: 'already_known' };
  if (slotsFullFor(unit, skillId, skillsData)) {
    if (!bench || unit.faction === 'enemy') return { learned: false, reason: 'at_cap' };
    unit.benchedSkills = [...benchedSkillsOf(unit), skillId];
    unit.benchedUnseen = [...(unit.benchedUnseen || []).filter((id) => id !== skillId), skillId];
    return { learned: false, benched: true, skillId, reason: 'at_cap' };
  }
  unit.skills.push(skillId);
  return { learned: true, skillId };
}

/** Check if unit qualifies for any class-based or personal L20 skill at current level. Returns array of learned skill IDs. */
export function checkLevelUpSkills(unit, classesData, droppedSkills = []) {
  const learned = [];
  // Class curricula are player progression; enemies use assignEnemySkills.
  if (unit.faction === 'enemy' || skipsClassProgression(unit)) return learned;

  const cls = classesData.find((c) => c.name === unit.className);
  const tryLearn = (skillId) => {
    const result = learnSkill(unit, skillId);
    if (result.learned) learned.push(skillId);
    else if (result.reason === 'at_cap' && !droppedSkills.includes(skillId))
      droppedSkills.push(skillId);
  };

  // Class-based learnable skills for current class.
  if (cls?.learnableSkills) {
    for (const entry of cls.learnableSkills) {
      if (unit.level >= entry.level) {
        tryLearn(entry.skillId);
      }
    }
  }

  // Promoted units can still learn missed base-class class skills at promoted level 10+.
  const lineBase = unit.tier === 'promoted' ? unitBaseClassName(unit, classesData) : null;
  if (unit.tier === 'promoted' && unit.level >= 10 && lineBase) {
    const baseClass = classesData.find((c) => c.name === lineBase);
    if (baseClass?.learnableSkills) {
      for (const entry of baseClass.learnableSkills) {
        tryLearn(entry.skillId);
      }
    }
  }

  // Lord personal skill: base class level 20 OR promoted class level 10
  if (
    unit._personalSkillL20 &&
    ((unit.tier === 'base' && unit.level >= 20) || (unit.tier === 'promoted' && unit.level >= 10))
  ) {
    tryLearn(unit._personalSkillL20.skillId);
  }

  return learned;
}

/**
 * The level at which each skill checkLevelUpSkills can grant becomes available to the
 * unit in its current class: class curriculum levels, promoted level 10 for the base
 * line's missed skills, and the lord's personal skill (base 20 / promoted 10).
 * Map of skillId → gate level (the lowest when several sources grant it).
 */
export function skillGateLevels(unit, classesData = []) {
  const gates = new Map();
  if (skipsClassProgression(unit)) return gates;
  const add = (skillId, level) => {
    if (!skillId) return;
    if (!gates.has(skillId) || level < gates.get(skillId)) gates.set(skillId, level);
  };
  const cls = classesData.find((c) => c.name === unit?.className);
  for (const entry of cls?.learnableSkills || []) add(entry.skillId, entry.level);
  if (unit?.tier === 'promoted') {
    const lineBase = unitBaseClassName(unit, classesData);
    const baseClass = lineBase ? classesData.find((c) => c.name === lineBase) : null;
    for (const entry of baseClass?.learnableSkills || []) add(entry.skillId, 10);
  }
  if (unit?._personalSkillL20)
    add(unit._personalSkillL20.skillId, unit.tier === 'promoted' ? 10 : 20);
  return gates;
}

// --- Unit creation ---

/**
 * Create a lord unit from lords.json + classes.json data.
 * Lords have fixed personalGrowths added on top of class growths.
 * `options.rng` (default Math.random) draws the growth rolls and the weapon's uid, in
 * that order; authored prologue units pass a seeded stream so Math.random is untouched.
 */
export function createLordUnit(lordData, classData, allWeapons, { rng = Math.random } = {}) {
  const proficiencies = parseWeaponProficiencies(classData?.weaponProficiencies || lordData.weapon);
  const classGrowths = classData?.growthRanges ? rollGrowthRates(classData.growthRanges, rng) : {};

  // Combine class growths + personal growths
  const growths = {};
  for (const stat of XP_STAT_NAMES) {
    growths[stat] = (classGrowths[stat] || 0) + (lordData.personalGrowths[stat] || 0);
  }

  const weapon = getDefaultWeapon(proficiencies, allWeapons);

  // Parse personal skill from lord data
  const personalSkillId = parsePersonalSkillId(lordData.personalSkill);
  const skills = personalSkillId ? [personalSkillId] : [];

  // Store L20 personal skill data for later learning
  const personalSkillL20 = lordData.personalSkillL20 || null;

  // Clone weapon to avoid shared state
  const weaponClone = ensureItemUidWith(weapon ? structuredClone(weapon) : null, rng);

  return {
    name: lordData.name,
    className: lordData.class,
    tier: 'base',
    level: 1,
    xp: 0,
    isLord: true,
    personalGrowths: { ...lordData.personalGrowths },
    growths,
    proficiencies,
    skills,
    col: 0,
    row: 0,
    mov: lordData.baseStats.MOV,
    moveType: lordData.moveType,
    stats: { ...lordData.baseStats },
    currentHP: lordData.baseStats.HP,
    faction: 'player',
    weapon: weaponClone,
    inventory: weaponClone ? [weaponClone] : [],
    consumables: [],
    accessory: null,
    weaponRank: proficiencies[0]?.rank || 'Prof',
    affixes: [],
    hasMoved: false,
    hasActed: false,
    graphic: null,
    label: null,
    hpBar: null,
    _personalSkillL20: personalSkillL20,
  };
}

/**
 * Create a generic recruited unit from class data.
 * Growth rates are rolled randomly from class growthRanges.
 * `options.rng` (default Math.random) draws the growth rolls, item uids and level-ups;
 * authored prologue units pass a seeded stream so Math.random is untouched.
 */
export function createUnit(classData, level, allWeapons, options = {}) {
  const rng = typeof options.rng === 'function' ? options.rng : Math.random;
  const proficiencies = applyPromotedMastery(
    parseWeaponProficiencies(classData.weaponProficiencies),
    classData.tier || 'base',
  );
  const growths = rollGrowthRates(classData.growthRanges, rng);
  const weapon = getDefaultWeapon(proficiencies, allWeapons);
  const weaponClone = ensureItemUidWith(weapon ? structuredClone(weapon) : null, rng);

  const unit = {
    name: options.name || classData.name,
    className: classData.name,
    tier: classData.tier || 'base',
    level: 1,
    xp: 0,
    isLord: false,
    personalGrowths: null,
    growths,
    proficiencies,
    skills: [],
    col: options.col || 0,
    row: options.row || 0,
    mov: classData.baseStats.MOV,
    moveType: classData.moveType,
    stats: { ...classData.baseStats },
    currentHP: classData.baseStats.HP,
    faction: options.faction || 'player',
    weapon: weaponClone,
    inventory: weaponClone ? [weaponClone] : [],
    consumables: [],
    affixes: [],
    accessory: null,
    weaponRank: proficiencies[0]?.rank || 'Prof',
    hasMoved: false,
    hasActed: false,
    graphic: null,
    label: null,
    hpBar: null,
  };

  // Secondary throwable for melee classes
  const SECONDARY_THROWABLE = { Knight: 'Javelin', Soldier: 'Javelin', Fighter: 'Hand Axe' };
  const secondaryName = SECONDARY_THROWABLE[classData.name];
  if (secondaryName) {
    const secondary = allWeapons.find((w) => w.name === secondaryName);
    // As addToInventory, with the uid drawn from `rng`.
    if (secondary && unit.inventory.length < 5) {
      unit.inventory.push(ensureItemUidWith(structuredClone(secondary), rng));
    }
  }

  // Auto-level to target level
  for (let i = 1; i < level; i++) {
    const gains = levelUp(unit, rng);
    if (gains) applyLevelUpGains(unit, gains);
  }

  return unit;
}

/**
 * Create an enemy unit. Pre-leveled with difficulty scaling.
 * Weapon tier scales with level: 1-5 Iron, 6-12 Steel, 13+ Silver.
 * skillsData: if provided, promoted enemies get class innate skills,
 * level 5+ enemies get 1 random combat skill (chance scaled by act).
 * act: 'act1'/'act2'/'act3'/'act4'/'finalBoss' — determines skill assignment probability.
 */
function parseEnemyDifficultyConfig(difficultyConfig = 1.0) {
  const isConfigObject = difficultyConfig && typeof difficultyConfig === 'object';
  const difficultyMod = isConfigObject
    ? Number(difficultyConfig.multiplier ?? 1.0)
    : Number(difficultyConfig ?? 1.0);
  const enemyStatBonus = isConfigObject
    ? Math.trunc(Number(difficultyConfig.enemyStatBonus ?? 0))
    : 0;
  const enemyEquipTierShift = isConfigObject
    ? Math.trunc(Number(difficultyConfig.enemyEquipTierShift ?? 0))
    : 0;
  const rawSkillChanceBonus = isConfigObject ? Number(difficultyConfig.skillChanceBonus ?? 0) : 0;
  const skillChanceBonus = Number.isFinite(rawSkillChanceBonus)
    ? Math.max(0, rawSkillChanceBonus)
    : 0;
  return { difficultyMod, enemyStatBonus, enemyEquipTierShift, skillChanceBonus };
}

/**
 * The difficulty config enemy creation reads, from a battle's params (BattleScene and
 * the headless harness both build their enemies from it).
 */
export function enemyDifficultyConfigFromParams(battleParams = {}) {
  return {
    multiplier: battleParams.difficultyMod || 1.0,
    enemyStatBonus: Math.trunc(battleParams.enemyStatBonus || 0),
    enemyEquipTierShift: Math.trunc(battleParams.enemyEquipTierShift || 0),
    // difficulty.json `enemySkillChance`: added to the act's combat-skill chance.
    skillChanceBonus: Number(battleParams.enemySkillChance) || 0,
  };
}

export function applyEnemyDifficultyModifiers(unit, difficultyConfig = 1.0) {
  if (!unit) return unit;
  const { difficultyMod, enemyStatBonus } = parseEnemyDifficultyConfig(difficultyConfig);

  // Apply multiplier first for backward compatibility with harness fixtures.
  if (Number.isFinite(difficultyMod) && difficultyMod !== 1.0) {
    for (const stat of XP_STAT_NAMES) {
      unit.stats[stat] = Math.round(unit.stats[stat] * difficultyMod);
    }
    unit.currentHP = unit.stats.HP;
  }

  // Apply flat difficulty stat bonus (HP gets double value).
  if (enemyStatBonus !== 0) {
    for (const stat of XP_STAT_NAMES) {
      const delta = stat === 'HP' ? enemyStatBonus * 2 : enemyStatBonus;
      unit.stats[stat] = (unit.stats[stat] || 0) + delta;
    }
    unit.currentHP = unit.stats.HP;
  }

  return unit;
}

function assignEnemySkills(unit, classData, level, skillsData, act, difficultyConfig = 1.0) {
  if (!skillsData) return;
  // A class with `noEnemySkills` (the Hollowed: the person has gone out of the uniform) never
  // learns one, innate or rolled; the roll below draws nothing for it.
  if (classData.noEnemySkills === true) return;

  // Promoted enemies get class innate skills.
  if (classData.tier === 'promoted') {
    const innateSkills = getClassInnateSkills(classData.name, skillsData);
    for (const sid of innateSkills) {
      if (ENEMY_NEVER_SKILLS.includes(sid)) continue;
      learnSkill(unit, sid);
    }
  }

  // Act-scaled combat skill chance.
  const SKILL_CHANCE_BY_ACT = {
    act1: 0.1,
    act2: 0.25,
    act3: 0.5,
    act4: 0.6,
    finalBoss: 0.65,
  };
  const { skillChanceBonus } = parseEnemyDifficultyConfig(difficultyConfig);
  const chance = Math.min(1, (SKILL_CHANCE_BY_ACT[act] || 0.0) + skillChanceBonus);

  // Level 5+ enemies roll for 1 random combat skill based on act.
  if (level >= 5 && Math.random() < chance) {
    const pool = ['sol', 'luna', 'vantage', 'wrath', 'adept', 'guard'];
    const pick = pool[Math.floor(Math.random() * pool.length)];
    learnSkill(unit, pick);
  }
}

const BOSS_STATS_ACT_ORDER = ['act1', 'act2', 'act3', 'act4', 'finalBoss'];

/**
 * A boss-tier class's stats for `act` (classes.json `statsByAct`): the act's own block, else
 * the nearest earlier act listed, else `baseStats`. Null for a class with no table (the Entity
 * and its limb keep their one block, levelled nowhere), so nothing about them changes.
 */
export function bossStatsForAct(classData, act) {
  const table = classData?.tier === 'boss' ? classData.statsByAct : null;
  if (!table || typeof table !== 'object') return null;
  const at = BOSS_STATS_ACT_ORDER.indexOf(act);
  for (let i = at; i >= 0; i--) {
    const block = table[BOSS_STATS_ACT_ORDER[i]];
    if (block && typeof block === 'object') return block;
  }
  return classData.baseStats;
}

/**
 * A class's body traits on a new unit: a big body (`footprint`, EntitySystem.footprintSize),
 * Iron Plates and Hammerfall (IronGuardian.js). Copies, so a unit never shares the catalog's.
 */
function applyBodyTraits(unit, classData) {
  const fp = classData?.footprint;
  if (fp && Number.isInteger(fp.width) && Number.isInteger(fp.height))
    unit.footprint = { width: fp.width, height: fp.height };
  if (classData?.plates) unit.plates = { ...classData.plates };
  if (classData?.hammerfall) unit.hammerfall = { ...classData.hammerfall };
}

/** Enemy weapon tier from level with the difficulty equip shift (act2+ only). */
function pickEnemyWeaponTier(level, act, difficultyConfig) {
  const { enemyEquipTierShift } = parseEnemyDifficultyConfig(difficultyConfig);
  const tierShift = act !== 'act1' ? enemyEquipTierShift : 0;
  const effectiveLevel = level + tierShift * 5;
  return effectiveLevel >= 13 ? 'Silver' : effectiveLevel >= 6 ? 'Steel' : 'Iron';
}

export function createEnemyUnit(
  classData,
  level,
  allWeapons,
  difficultyConfig = 1.0,
  skillsData = null,
  act = 'act1',
) {
  const enemyLevel = Math.max(1, Math.trunc(Number(level) || 1));
  const proficiencies = applyPromotedMastery(
    parseWeaponProficiencies(classData.weaponProficiencies),
    classData.tier || 'base',
  );
  const growths = classData.growthRanges ? rollGrowthRates(classData.growthRanges) : {};
  // A boss-tier class may list later acts' stats (the Iron Guardian): final, never levelled.
  const stats = bossStatsForAct(classData, act) || classData.baseStats;

  // Pick weapon tier by level, with optional difficulty-driven tier shift (act2+ only)
  const weaponTier = pickEnemyWeaponTier(enemyLevel, act, difficultyConfig);
  const weapon = getWeaponByTier(proficiencies, allWeapons, weaponTier);

  // Clone weapon to avoid shared state
  const weaponClone = ensureItemUid(weapon ? structuredClone(weapon) : null);

  const unit = {
    name: classData.name,
    className: classData.name,
    tier: classData.tier || 'base',
    level: 1,
    xp: 0,
    isLord: false,
    personalGrowths: null,
    growths,
    proficiencies,
    skills: [],
    col: 0,
    row: 0,
    mov: stats.MOV,
    moveType: classData.moveType,
    stats: { ...stats },
    currentHP: stats.HP,
    faction: 'enemy',
    weapon: weaponClone,
    inventory: weaponClone ? [weaponClone] : [],
    consumables: [],
    affixes: [],
    accessory: null,
    weaponRank: proficiencies[0]?.rank || 'Prof',
    hasMoved: false,
    hasActed: false,
    graphic: null,
    label: null,
    hpBar: null,
  };

  // Auto-level to target level (boss-tier classes have final stats, skip leveling)
  if (classData.tier !== 'boss') {
    for (let i = 1; i < enemyLevel; i++) {
      const gains = levelUp(unit);
      if (gains) applyLevelUpGains(unit, gains);
    }
  }

  applyBodyTraits(unit, classData);
  if (bossStatsForAct(classData, act)) {
    // Its level is the spawn's, so XP and the card read it; its stats stay the table's.
    unit.level = enemyLevel;
    equipClassEnemyWeapon(unit, classData, allWeapons);
  }

  applyEnemyDifficultyModifiers(unit, difficultyConfig);
  if (classData.tier !== 'boss') {
    assignEnemySkills(unit, classData, enemyLevel, skillsData, act, difficultyConfig);
  } else {
    // A boss-tier class (the Entity) rolls no skill but keeps its innate ones (Unfathomed),
    // so its card names them. No draw is taken.
    for (const sid of getClassInnateSkills(classData.name, skillsData)) learnSkill(unit, sid);
  }

  return unit;
}

/**
 * A class's own enemy-only weapon (classes.json `enemyWeapon`: the Necromancer's
 * Gravesong) replaces the tier pick. It takes over the dropped weapon's uid, so it draws
 * no extra Math.random and the battle's stream is unchanged. A weapon the unit cannot
 * wield, or one missing from the catalog, leaves the tier pick in place.
 */
function equipClassEnemyWeapon(enemy, classData, allWeapons) {
  const name = classData?.enemyWeapon;
  if (typeof name !== 'string' || !name) return;
  const data = (allWeapons || []).find((w) => w?.name === name);
  if (!data || !canEquip(enemy, data)) return;
  const weapon = structuredClone(data);
  const inherited = enemy.weapon?.uid;
  if (typeof inherited === 'string') weapon.uid = inherited;
  ensureItemUid(weapon);
  enemy.weapon = weapon;
  enemy.inventory = [weapon];
}

/**
 * Create a promoted enemy from base class with capped pre-promotion growth.
 * Difficulty modifiers are applied once to the final promoted statline.
 */
export function createPromotedEnemyUnit(
  promotedClassData,
  level,
  allWeapons,
  difficultyConfig = 1.0,
  skillsData = null,
  act = 'act1',
  classesData = [],
) {
  if (!promotedClassData) return null;
  if (promotedClassData.tier !== 'promoted') {
    return createEnemyUnit(promotedClassData, level, allWeapons, difficultyConfig, skillsData, act);
  }

  const spawnLevel = Math.max(1, Math.trunc(Number(level) || 1));
  const baseClassData = Array.isArray(classesData)
    ? classesData.find((candidate) => candidate?.name === promotedClassData.promotesFrom)
    : null;
  if (!baseClassData) return null;

  const cappedBaseLevel = Math.min(spawnLevel, ENEMY_PROMOTION_BASE_LEVEL);
  const enemy = createEnemyUnit(baseClassData, cappedBaseLevel, allWeapons, 1.0, null, act);
  promoteUnit(enemy, promotedClassData, promotedClassData.promotionBonuses, skillsData);

  const promotedLevels = Math.max(0, spawnLevel - ENEMY_PROMOTION_BASE_LEVEL);
  for (let i = 0; i < promotedLevels; i++) {
    const gains = levelUp(enemy);
    if (gains) applyLevelUpGains(enemy, gains);
  }
  if (Array.isArray(classesData) && classesData.length > 0) {
    checkLevelUpSkills(enemy, classesData);
  }

  // Re-pick the weapon from the true spawn level and real difficulty config:
  // the inner createEnemyUnit call chose from the capped base level (≤12) with
  // difficulty 1.0, which both denies promoted enemies Silver-tier weapons and
  // skips the difficulty equip shift entirely.
  const weaponTier = pickEnemyWeaponTier(spawnLevel, act, difficultyConfig);
  const weapon = getWeaponByTier(enemy.proficiencies, allWeapons, weaponTier);
  if (weapon) {
    const weaponClone = ensureItemUid(structuredClone(weapon));
    enemy.weapon = weaponClone;
    enemy.inventory = [weaponClone];
  }
  equipClassEnemyWeapon(enemy, promotedClassData, allWeapons);

  applyEnemyDifficultyModifiers(enemy, difficultyConfig);
  assignEnemySkills(enemy, promotedClassData, spawnLevel, skillsData, act, difficultyConfig);
  // The promotion above gave the class's innates: the ones that are the player's alone go.
  enemy.skills = (enemy.skills || []).filter((id) => !ENEMY_NEVER_SKILLS.includes(id));
  return enemy;
}

/**
 * Unit-like stand-in for trait rolls when a freshly built recruit is about to
 * become `classData` (promoted recruits are built on their base class and then
 * promoted). Returns the unit itself when there is no target class.
 */
export function traitProfileForClass(unit, classData) {
  if (!classData?.weaponProficiencies) return unit;
  return {
    name: unit.name,
    isLord: unit.isLord,
    skills: unit.skills,
    className: classData.name,
    moveType: classData.moveType || unit.moveType,
    proficiencies: parseWeaponProficiencies(classData.weaponProficiencies),
  };
}

/** The attack stat (STR/MAG) a class fights with, for trait retargeting. */
function classAttackStat(classData) {
  return resolveAttackStat({
    proficiencies: parseWeaponProficiencies(classData?.weaponProficiencies),
  });
}

/**
 * Create a recruit NPC unit for mid-battle recruitment.
 * Uses same pattern as createEnemyUnit but with faction: 'npc'.
 * Weapon tier scales with level: 1-5 Iron, 6-12 Steel, 13+ Silver.
 */
export function createRecruitUnit(
  recruitDef,
  classData,
  allWeapons,
  statBonuses = null,
  growthBonuses = null,
  randomSkillPool = null,
  classesData = null,
  options = {},
) {
  const proficiencies = applyPromotedMastery(
    parseWeaponProficiencies(classData.weaponProficiencies),
    classData.tier || 'base',
  );

  // Promoted classes carry no baseStats/growthRanges of their own — resolve
  // through promotesFrom (mirrors reclassUnit) so promoted-class fallback
  // spawns don't crash on undefined lookups.
  const baseStats = getEffectiveBaseStats(classData, classesData);
  if (!Number.isFinite(baseStats.HP)) {
    throw new Error(
      `createRecruitUnit: cannot resolve base stats for class "${classData?.name}" ` +
        `(promoted classes need classesData to look up promotesFrom)`,
    );
  }
  let growthSource = classData;
  if (!classData.growthRanges && classData.promotesFrom) {
    growthSource = classesData?.find((c) => c.name === classData.promotesFrom) || classData;
  }
  const growthRanges = options.seasoned
    ? seasonedGrowthRanges(growthSource.growthRanges)
    : growthSource.growthRanges;
  const growths = growthRanges ? rollGrowthRates(growthRanges) : {};
  // The roll itself, before the class's promotion bonus, meta upgrades, traits or blessings:
  // the growths that are the recruit's own (an NG+ veteran's identity, NgPlusRun.identityOf).
  const rolledGrowths = growthRanges ? { ...growths } : null;
  if (classData.growthBonuses) {
    for (const [stat, bonus] of Object.entries(classData.growthBonuses)) {
      growths[stat] = (growths[stat] || 0) + bonus;
    }
  }

  const weaponTier = recruitDef.level >= 13 ? 'Silver' : recruitDef.level >= 6 ? 'Steel' : 'Iron';
  const weapon = getWeaponByTier(proficiencies, allWeapons, weaponTier);

  // Clone weapon to avoid shared state
  const weaponClone = ensureItemUid(weapon ? structuredClone(weapon) : null);

  const unit = {
    name: recruitDef.name,
    className: classData.name,
    tier: classData.tier || 'base',
    level: 1,
    xp: 0,
    isLord: false,
    personalGrowths: null,
    growths,
    ...(rolledGrowths ? { rolledGrowths } : {}),
    proficiencies,
    skills: [],
    col: 0,
    row: 0,
    mov: baseStats.MOV,
    moveType: classData.moveType,
    stats: { ...baseStats },
    currentHP: baseStats.HP,
    faction: 'npc',
    weapon: weaponClone,
    inventory: weaponClone ? [weaponClone] : [],
    consumables: [],
    affixes: [],
    accessory: null,
    weaponRank: proficiencies[0]?.rank || 'Prof',
    hasMoved: false,
    hasActed: false,
    graphic: null,
    label: null,
    hpBar: null,
  };

  // Match load-time innate repair on the fresh unit, before optional meta skills
  // can fill its slots. Promoted recruits retain base-class identity as well.
  for (const className of [classData.name, classData.promotesFrom].filter(Boolean)) {
    for (const skillId of getClassInnateSkills(className, options.skillsData)) {
      learnSkill(unit, skillId);
    }
  }

  // Apply meta-progression growth bonuses BEFORE leveling
  if (growthBonuses) {
    for (const [stat, bonus] of Object.entries(growthBonuses)) {
      unit.growths[stat] = (unit.growths[stat] || 0) + bonus;
    }
  }

  // Auto-level to target level
  for (let i = 1; i < recruitDef.level; i++) {
    const gains = levelUp(unit);
    if (gains) applyLevelUpGains(unit, gains);
  }

  // Apply meta-progression flat stat bonuses (after leveling)
  if (statBonuses) {
    for (const [stat, bonus] of Object.entries(statBonuses)) {
      unit.stats[stat] = (unit.stats[stat] || 0) + bonus;
    }
    if (statBonuses.HP) unit.currentHP += statBonuses.HP;
  }
  if (Number.isFinite(unit.stats?.HP)) {
    unit.currentHP = Math.min(unit.currentHP, unit.stats.HP);
  }

  // Random combat skill from meta upgrade
  if (randomSkillPool && randomSkillPool.length > 0) {
    const skill = randomSkillPool[Math.floor(Math.random() * randomSkillPool.length)];
    learnSkill(unit, skill);
  }

  // Dedicated bow recruits arrive with a second bow (not every class with Bow
  // proficiency). Archers get a Longbow for reach. A recruit that joins as a Sniper
  // (built as an Archer, then promoted: options.traitClassData is the class it will
  // play) gets a Recurve Bow instead, equipped, so it can answer at one tile too. Only
  // recruits come through here; enemy Snipers keep their own weapons.
  const joinsAs = options.traitClassData?.name || classData.name;
  if (joinsAs === 'Sniper') {
    const recurve = allWeapons.find((w) => w.name === 'Recurve Bow');
    if (recurve && addToInventory(unit, recurve)) equipWeapon(unit, unit.inventory.at(-1));
  } else if (classData.name === 'Archer') {
    const longbow = allWeapons.find((w) => w.name === 'Longbow');
    if (longbow) addToInventory(unit, longbow);
  }

  // Dedicated axe recruits arrive with a ranged option, like Archer/Sniper.
  if (classData.name === 'Fighter' || classData.name === 'Warrior') {
    const handAxe = allWeapons.find((weapon) => weapon.name === 'Hand Axe');
    if (handAxe) addToInventory(unit, handAxe);
  }

  // Soldiers, a thin lance line, arrive with a Javelin: a ranged option like the axe line's.
  if (classData.name === 'Soldier') {
    const javelin = allWeapons.find((weapon) => weapon.name === 'Javelin');
    if (javelin) addToInventory(unit, javelin);
  }

  // Ensure already-leveled recruits receive any class learnables at current thresholds.
  if (Array.isArray(classesData) && classesData.length > 0) {
    checkLevelUpSkills(unit, classesData);
  }

  // Roll traits (recruits only; lords never call this path). Creation-time
  // stat/growth mods are baked immediately — same philosophy as rolled growths.
  // No-op unless options.traitsData is provided, keeping sim/harness/test paths
  // that omit it deterministic and unchanged. Always sets unit.traits = [].
  // A recruit about to be promoted (options.traitClassData) rolls against the
  // class it will actually play, so its traits fit that class.
  rollAndApplyTraits(unit, options.traitsData || null, options.rng || Math.random, {
    profile: traitProfileForClass(unit, options.traitClassData),
  });

  // Roll a Mark (docs/specs/phase3.md 3C): recruits only, on its own stream keyed by run
  // seed and name (never `options.rng`, so the caller's seeded stream is untouched). The
  // name is final here: every source names the recruit before building it. No-op without
  // options.runSeed and options.marksData (sims and tests that omit them stay unchanged).
  rollMark(unit, {
    runSeed: options.runSeed,
    metaEffects: options.metaEffects,
    marksData: options.marksData,
  });

  return unit;
}

export const LETHAL_ARMORY_WEAPONS = {
  Sword: {
    steel: 'Steel Sword',
    killer: 'Keen Sword',
    silver: 'Silver Sword',
  },
  Lance: {
    steel: 'Steel Lance',
    killer: 'Keen Lance',
    silver: 'Silver Lance',
  },
  Axe: {
    steel: 'Steel Axe',
    killer: 'Keen Axe',
    silver: 'Silver Axe',
  },
  Bow: {
    steel: 'Steel Bow',
    killer: 'Keen Bow',
    silver: 'Silver Bow',
  },
  Tome: {
    steel: 'Wildfire',
    killer: 'Witchfire',
    silver: 'Conflagration',
  },
  Light: {
    steel: 'Brilliance',
    killer: 'Sunflare',
    silver: 'Crownlight',
  },
};

function isStaffOnlyProficiencyList(proficiencies) {
  if (!Array.isArray(proficiencies) || proficiencies.length === 0) return true;
  const nonStaffTypes = proficiencies
    .map((p) => p?.type)
    .filter((type) => type && type !== 'Staff');
  return nonStaffTypes.length === 0;
}

function selectLethalArmoryType(proficiencies) {
  const types = Array.from(
    new Set((proficiencies || []).map((p) => p?.type).filter((type) => type && type !== 'Staff')),
  );
  if (types.length === 0) return null;
  return types[Math.floor(Math.random() * types.length)] || null;
}

function pickLethalArmoryWeapon(allWeapons, weaponType, lethalArmoryTier) {
  const byType = LETHAL_ARMORY_WEAPONS[weaponType];
  if (!byType) return null;

  const roll = Math.random();
  const tier = Math.max(1, Math.min(3, Math.trunc(Number(lethalArmoryTier) || 0)));
  const pickByName = (name) => {
    if (!name) return null;
    return allWeapons?.find((weapon) => weapon?.name === name) || null;
  };

  // Tier 1: always Steel.
  if (tier === 1) return pickByName(byType.steel);

  // Tier 2: 75% Steel, 25% Killer, with Killer fallback to Steel.
  if (tier === 2) {
    if (roll < 0.75) return pickByName(byType.steel);
    return pickByName(byType.killer) || pickByName(byType.steel);
  }

  // Tier 3: 50% Steel, 25% Killer (fallback to Silver then Steel), 25% Silver (fallback to Steel).
  if (roll < 0.5) return pickByName(byType.steel);
  if (roll < 0.75) {
    return pickByName(byType.killer) || pickByName(byType.silver) || pickByName(byType.steel);
  }
  return pickByName(byType.silver) || pickByName(byType.steel);
}

/** Grant one additional recruit-only weapon from Lethal Armory. Returns true when granted. */
export function grantLethalArmoryWeapon(unit, allWeapons, lethalArmoryTier = 0) {
  const tier = Math.max(0, Math.trunc(Number(lethalArmoryTier) || 0));
  if (!unit || tier <= 0) return false;
  if (unit.isLord) return false;
  if (!Array.isArray(unit.inventory) || !Array.isArray(unit.proficiencies)) return false;
  if (isStaffOnlyProficiencyList(unit.proficiencies)) return false;

  const weaponType = selectLethalArmoryType(unit.proficiencies);
  if (!weaponType) return false;

  const weapon = pickLethalArmoryWeapon(allWeapons, weaponType, tier);
  if (!weapon) return false;

  if (!addToInventory(unit, weapon)) return false;
  const grantedWeapon = unit.inventory[unit.inventory.length - 1];
  if (canEquip(unit, grantedWeapon)) equipWeapon(unit, grantedWeapon);
  return true;
}

/** Stats eligible for recruit join-weapon forges (mirrors createInitialRoster's FORGE_STATS). */
export const RECRUIT_FORGE_STATS = ['might', 'crit', 'hit', 'weight'];

/**
 * Quartermaster's Craft meta upgrade: apply `forgeCount` forges to every non-Staff
 * weapon a recruit joins with (primary weapon, Lethal Armory grant, Longbow /
 * Master of Arms secondaries). Each weapon gets unique stats via a Fisher-Yates
 * shuffle — the same pattern RunManager.createInitialRoster uses for lords'
 * startingWeaponForge. Recruit inventory items are unit-owned clones, so
 * in-place forging is safe.
 * Returns the number of weapons that received at least one forge.
 */
export function applyRecruitWeaponForge(unit, forgeCount = 0, rng = Math.random) {
  const count = Math.max(0, Math.trunc(Number(forgeCount) || 0));
  if (!unit || count <= 0) return 0;
  if (unit.isLord) return 0;
  if (!Array.isArray(unit.inventory)) return 0;

  let forgedWeapons = 0;
  for (const weapon of unit.inventory) {
    if (!weapon || weapon.type === 'Staff') continue;
    if (!isProficiencyRelevantItemType(weapon.type)) continue;
    const shuffled = [...RECRUIT_FORGE_STATS];
    for (let i = shuffled.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }
    const applyCount = Math.min(count, shuffled.length);
    let applied = false;
    let completed = 0;
    for (const stat of shuffled) {
      if (completed >= applyCount) break;
      const result = applyForge(weapon, stat);
      if (result?.success) {
        applied = true;
        completed++;
      }
    }
    if (applied) forgedWeapons++;
  }
  return forgedWeapons;
}

/**
 * Basic stat accessories a recruit can join with (Outfitted Recruits meta upgrade).
 * Pure stat accessories only — combat-effect accessories and chase items (Courier's Boots)
 * are excluded.
 */
export const RECRUIT_STARTING_ACCESSORY_POOL = [
  'Power Ring',
  'Magic Ring',
  'Speed Ring',
  'Shield Ring',
  'Barrier Ring',
  'Skill Ring',
  'Fatethread Pendant',
  "Sisters' Mantle",
];

/**
 * Outfitted Recruits meta upgrade: equip a random basic stat accessory on a
 * joining recruit. Units cannot carry unequipped accessories (the team pool is
 * the only unequipped storage), so the accessory arrives equipped; the player
 * can freely unequip it into the team pool afterwards.
 * Damage-stat rings are filtered by the recruit's proficiencies so physical
 * units never roll a dead Magic Ring and vice versa.
 * Returns true when an accessory was granted.
 */
export function grantRecruitStartingAccessory(
  unit,
  allAccessories,
  enabled = 0,
  rng = Math.random,
) {
  if (!unit || !(Number(enabled) > 0)) return false;
  if (unit.isLord) return false;
  if (unit.accessory) return false;
  if (!Array.isArray(allAccessories) || allAccessories.length === 0) return false;

  const types = new Set((unit.proficiencies || []).map((p) => p?.type).filter(Boolean));
  const usesMagic = types.has('Tome') || types.has('Light') || types.has('Staff');
  const usesPhysical = [...types].some(
    (type) => type !== 'Staff' && type !== 'Tome' && type !== 'Light',
  );
  const pool = RECRUIT_STARTING_ACCESSORY_POOL.filter((name) => {
    if (name === 'Power Ring' && !usesPhysical) return false;
    if (name === 'Magic Ring' && !usesMagic) return false;
    return true;
  })
    .map((name) => allAccessories.find((a) => a?.name === name))
    .filter(Boolean);
  if (pool.length === 0) return false;

  const pick = pool[Math.floor(rng() * pool.length)];
  equipAccessory(unit, ensureItemUid(structuredClone(pick)));
  return true;
}

/**
 * Grant secondary weapons for all non-Staff proficiencies not already in inventory.
 * Falls back to Iron tier if requested tier unavailable. Respects inventory cap.
 * Returns the number of weapons granted.
 */
/**
 * Master of Arms: one plain Iron weapon for each weapon type a recruit is proficient in
 * but carries nothing of. Callers grant it after the recruit's other join upgrades
 * (Quartermaster's Craft forges, Lethal Armory), so the extras are never forged or
 * raised to the primary's tier: the upgrade widens a recruit's reach, not its power.
 */
export function grantMasterOfArmsWeapons(unit, allWeapons) {
  return grantSecondaryWeapons(unit, allWeapons, 'Iron');
}

export function grantSecondaryWeapons(unit, allWeapons, weaponTier) {
  if (!unit || !Array.isArray(unit.proficiencies) || !Array.isArray(allWeapons)) return 0;
  if (!Array.isArray(unit.inventory)) return 0;
  const existingTypes = new Set(unit.inventory.map((w) => w?.type).filter(Boolean));
  let granted = 0;
  for (const prof of unit.proficiencies) {
    if (!prof?.type || prof.type === 'Staff') continue;
    if (existingTypes.has(prof.type)) continue;
    const weapon =
      allWeapons.find((w) => w.type === prof.type && w.tier === weaponTier && !w.special) ||
      allWeapons.find((w) => w.type === prof.type && w.tier === 'Iron' && !w.special);
    if (!weapon || !addToInventory(unit, weapon)) continue;
    existingTypes.add(prof.type);
    granted++;
  }
  return granted;
}

// --- Leveling ---

/**
 * Roll a level-up: each stat has growth% chance to gain +1. Exactly one `rng()` draw per
 * stat (8), whatever else applies, so the stream a level-up draws from moves the same.
 * Guarantees at least 1 stat gain (uses highest growth as fallback).
 * Returns { gains: {HP:1, STR:0, ...}, newLevel } or null if at cap.
 *
 * `guard` (a player unit's level from play: battle XP, Team XP, the arena; gainExperience
 * passes it) adds the streak guard, from the same 8 draws:
 *   - every roll failed: the gain goes to the closest miss (the failed stat with growth > 0
 *     whose draw came nearest its growth; ties in XP_STAT_NAMES order) instead of the highest
 *     growth (levelUpFallbackStat stays the last resort when no stat has growth > 0);
 *   - the unit's previous level gave exactly one stat (`unit.lastLevelUpThin`) and this one
 *     has fewer than two: +1 to the closest miss among the stats still at 0.
 * A guarded result also carries `guard: true` and `thinBefore` (the flag it was rolled
 * with), so a reroll (engine/LevelUpReroll.js) rolls it again by the same rule. The caller
 * sets the flag from the final gains (gainExperience); levelUp never writes the unit.
 */
export function levelUp(unit, rng = Math.random, { guard = false } = {}) {
  const cap = unit.tier === 'promoted' ? PROMOTED_CLASS_LEVEL_CAP : BASE_CLASS_LEVEL_CAP;
  if (unit.level >= cap) return null;

  const gains = {};
  const misses = {};
  let totalGains = 0;

  for (const stat of XP_STAT_NAMES) {
    const growth = unit.growths[stat] || 0;
    const draw = rng() * 100;
    const gained = draw < growth ? 1 : 0;
    gains[stat] = gained;
    totalGains += gained;
    if (!gained && growth > 0) misses[stat] = draw - growth;
  }

  // Guarantee at least 1 stat gain
  if (totalGains === 0)
    gains[(guard && closestMissStat(misses, gains)) || levelUpFallbackStat(unit.growths)] = 1;

  if (!guard) return { gains, newLevel: unit.level + 1 };
  const thinBefore = unit.lastLevelUpThin === true;
  if (thinBefore && statsGained(gains) < 2) {
    const extra = closestMissStat(misses, gains);
    if (extra) gains[extra] = 1;
  }
  return { gains, newLevel: unit.level + 1, guard: true, thinBefore };
}

/** How many stats a level's gains raised. */
export function statsGained(gains = {}) {
  return XP_STAT_NAMES.filter((stat) => (Number(gains[stat]) || 0) > 0).length;
}

/**
 * The failed stat (still at 0 in `gains`) whose draw came nearest its growth: the smallest
 * `draw*100 - growth` in `misses`, ties in XP_STAT_NAMES order. null when there is none.
 */
export function closestMissStat(misses, gains = {}) {
  let best = null;
  for (const stat of XP_STAT_NAMES) {
    if (!(stat in misses) || (Number(gains[stat]) || 0) > 0) continue;
    if (best === null || misses[stat] < misses[best]) best = stat;
  }
  return best;
}

/**
 * The stat a level-up grants when every growth roll fails: the highest growth, the
 * earlier stat (HP, STR, … order) on a tie, HP when nothing is positive.
 */
export function levelUpFallbackStat(growths = {}) {
  let bestStat = 'HP';
  let bestGrowth = 0;
  for (const stat of XP_STAT_NAMES) {
    if ((growths[stat] || 0) > bestGrowth) {
      bestGrowth = growths[stat];
      bestStat = stat;
    }
  }
  return bestStat;
}

/**
 * Roll an extended level-up for promoted units past the level cap.
 * Grants exactly +1 to a random stat (uniform from XP_STAT_NAMES).
 * Does NOT use growth rates — purely random. `rng` (default Math.random, the battle's
 * stream in battle) draws the stat: a level-up reroll passes its own keyed stream
 * (engine/LevelUpReroll.js), so it rolls by this same rule without moving Math.random.
 * Returns { gains, newLevel, extendedLevel, isExtended: true }.
 */
export function extendedLevelUp(unit, rng = Math.random) {
  const gains = {};
  for (const stat of XP_STAT_NAMES) {
    gains[stat] = 0;
  }
  const pick = XP_STAT_NAMES[Math.floor(rng() * XP_STAT_NAMES.length)];
  gains[pick] = 1;

  return {
    gains,
    newLevel: unit.level,
    extendedLevel: (unit.extendedLevels || 0) + 1,
    isExtended: true,
  };
}

/** Apply level-up gains to a unit (mutates in-place). */
export function applyLevelUpGains(unit, levelUpResult) {
  if (levelUpResult.isExtended) {
    unit.extendedLevels = levelUpResult.extendedLevel;
  } else {
    unit.level = levelUpResult.newLevel;
  }
  for (const stat of XP_STAT_NAMES) {
    unit.stats[stat] += levelUpResult.gains[stat];
  }
  // Keep currentHP in sync — heal the HP gain
  unit.currentHP += levelUpResult.gains.HP;
  if (Number.isFinite(unit.stats?.HP)) {
    unit.currentHP = Math.min(unit.currentHP, unit.stats.HP);
  }
}

/**
 * Format a unit's level for UI display.
 * Returns "20+3" when extendedLevels > 0, otherwise the plain level string.
 */
export function getDisplayLevel(unit) {
  if (unit.extendedLevels > 0) {
    return `${unit.level}+${unit.extendedLevels}`;
  }
  return String(unit.level);
}

/**
 * Add XP to a unit. May trigger one or more level-ups.
 * Returns { levelUps: [{gains, newLevel}, ...] } — empty array if no level-up.
 * Mutates unit in-place.
 */
export function gainExperience(unit, xpAmount, options = {}) {
  const cap = unit.tier === 'promoted' ? PROMOTED_CLASS_LEVEL_CAP : BASE_CLASS_LEVEL_CAP;
  const levelUps = [];
  const extendedEnabled = options.extendedLevelingEnabled === true && unit.tier === 'promoted';
  // The streak guard (levelUp): a player unit's levels from play only (battle XP, Team XP,
  // the arena pass `guard`); join levels, enemies and mercenaries roll as ever.
  const guard = options.guard === true;

  // Don't gain XP at level cap (unless extended leveling is enabled for promoted units)
  if (unit.level >= cap && !extendedEnabled) return { levelUps };

  unit.xp += xpAmount;

  while (unit.xp >= XP_PER_LEVEL) {
    unit.xp -= XP_PER_LEVEL;
    // Try normal level-up first
    const result = levelUp(unit, Math.random, { guard });
    if (!result) {
      // At cap — use extended level-up if enabled
      if (extendedEnabled) {
        const extResult = extendedLevelUp(unit);
        applyLevelUpGains(unit, extResult);
        levelUps.push(extResult);
        continue;
      }
      // Otherwise clamp XP and stop
      unit.xp = Math.min(unit.xp, XP_PER_LEVEL - 1);
      break;
    }
    applyLevelUpGains(unit, result);
    // The guard reads this at the unit's next level (extended levels neither read nor set it).
    if (guard) unit.lastLevelUpThin = statsGained(result.gains) === 1;
    levelUps.push(result);
  }

  return { levelUps };
}

/**
 * Calculate XP earned from combat.
 * Tiered diminishing returns when attacker is over-leveled:
 * - Advantage 0-3: normal scale (-5 per level)
 * - Advantage 4-6: steep scale (-8 per level for excess beyond 3)
 * - Advantage 7+: flat minimum XP, no kill bonus
 * - Underdog bonus (defender higher than attacker) is capped at `underdogCap` levels (default 6;
 *   the rung's `xpUnderdogCap`)
 */
export function getXpEffectiveLevel(unit) {
  const visibleLevel = Math.max(1, Math.trunc(Number(unit?.level) || 1));
  return unit?.tier === 'promoted' ? visibleLevel + 12 : visibleLevel;
}

export function calculateCombatXP(attacker, defender, defenderDied, { underdogCap } = {}) {
  const cap = Number.isFinite(underdogCap) ? Math.max(0, underdogCap) : XP_UNDERDOG_CAP;
  const atkLevel = getXpEffectiveLevel(attacker);
  const defLevel = getXpEffectiveLevel(defender);
  const advantage = atkLevel - defLevel; // positive when attacker is higher

  // Tier 3: extreme over-leveling — flat minimum, no kill bonus
  if (advantage >= 7) {
    return XP_MIN;
  }

  // Tier 2: moderate over-leveling — steeper penalty, half kill bonus
  if (advantage > 3) {
    const basePenalty = 3 * XP_LEVEL_DIFF_SCALE; // penalty for first 3 levels of advantage
    const steepPenalty = (advantage - 3) * XP_LEVEL_DIFF_STEEP; // steep penalty for 4-6
    const killBonus = defenderDied ? Math.floor(XP_KILL_BONUS / 2) : 0;
    return Math.max(XP_MIN, XP_BASE_COMBAT - basePenalty - steepPenalty + killBonus);
  }

  // Tier 1: normal (under-leveled, equal, or slight advantage 0-3)
  const rawLevelDiff = defLevel - atkLevel; // positive when defender is higher (bonus), negative when attacker is higher (penalty)
  const levelDiff = rawLevelDiff > 0 ? Math.min(rawLevelDiff, cap) : rawLevelDiff;
  const killBonus = defenderDied ? XP_KILL_BONUS : 0;
  return Math.max(XP_MIN, XP_BASE_COMBAT + levelDiff * XP_LEVEL_DIFF_SCALE + killBonus);
}

// --- Promotion ---

/** Check if unit can promote (base tier, level >= 10). */
export function canPromote(unit) {
  if (!canPromoteSpecial(unit)) return false;
  return unit.tier === 'base' && unit.level >= PROMOTION_MIN_LEVEL;
}

/**
 * Normalize class-driven unit state (tier/moveType/proficiencies/mov sync).
 * Keeps stats.MOV authoritative when present to preserve existing bonuses.
 */
export function normalizeUnitClassState(unit, classData) {
  if (!unit || !classData) return unit;
  normalizeSpecialCharacter(unit);

  const canonicalTier = classData.tier || unit.tier || 'base';
  unit.tier = canonicalTier;

  if (classData.moveType) {
    // Class sync is canonical: reset any accessory move-type override state so
    // a stale _baseMoveType from a previous class can't survive promotion or
    // reclass, then re-apply the override below when one is equipped.
    unit.moveType = classData.moveType;
    delete unit._baseMoveType;
  }
  applyAccessoryMoveTypeOverride(unit);

  if (!unit.stats || typeof unit.stats !== 'object') unit.stats = {};
  const fallbackMov = getCanonicalClassMove(classData, Number(unit.mov) || 4);
  const statsMov = Number(unit.stats.MOV);
  if (Number.isFinite(statsMov) && statsMov > 0) {
    unit.mov = statsMov;
  } else {
    unit.stats.MOV = fallbackMov;
    unit.mov = fallbackMov;
  }

  const canonicalProficiencies = applyPromotedMastery(
    parseWeaponProficiencies(classData.weaponProficiencies),
    canonicalTier,
  );
  if (canonicalProficiencies.length > 0) {
    unit.proficiencies = canonicalProficiencies;
    unit.weaponRank = canonicalProficiencies[0]?.rank || 'Prof';
  } else {
    if (!Array.isArray(unit.proficiencies)) unit.proficiencies = [];
    unit.weaponRank = unit.proficiencies[0]?.rank || 'Prof';
  }

  return unit;
}

/** Returns true when a promotion target class is closed (ClosedContent.js). */
export function isPromotionClassBlocked(className) {
  return isClassClosed(className);
}

/**
 * Resolve all promotion target classes for a unit.
 * Returns array of class data objects, or null when unavailable/blocked.
 * Lords always have a single target. Recruitable base classes may have 2.
 */
export function resolvePromotionTargets(unit, classesData, lordsData = []) {
  if (!canPromote(unit)) return null;
  const lordData = lordsData.find((l) => l.name === unit.name);
  if (lordData) {
    const cls = classesData.find((c) => c.name === lordData.promotedClass);
    return cls ? [cls] : null;
  }
  const baseClass = classesData.find((c) => c.name === unit.className);
  if (!baseClass?.promotesTo) return null;
  const targets = Array.isArray(baseClass.promotesTo)
    ? baseClass.promotesTo
    : [baseClass.promotesTo];
  const resolved = targets
    .filter((name) => !isPromotionClassBlocked(name))
    .map((name) => classesData.find((c) => c.name === name))
    .filter(Boolean);
  return resolved.length > 0 ? resolved : null;
}

/**
 * May this unit promote, and is there a class for it to become? What a list of units ready to
 * promote reads: a Dancer reaches the level, but the one class it promotes into is closed.
 */
export function hasPromotionOpen(unit, gameData) {
  return Boolean(resolvePromotionTargets(unit, gameData?.classes || [], gameData?.lords || []));
}

/**
 * Resolve a unit's first promotion target class (backward-compat wrapper).
 * Returns class data for the first valid target, or null when unavailable/blocked.
 */
export function resolvePromotionTargetClass(unit, classesData, lordsData = []) {
  return resolvePromotionTargets(unit, classesData, lordsData)?.[0] ?? null;
}

/**
 * Promote a unit. Apply stat bonuses, reset level, update class/proficiencies.
 * Optionally adds class-innate skills from skillsData.
 * Mutates unit in-place.
 * Returns { learnedSkills, droppedSkills } — droppedSkills lists class innates
 * the unit could NOT learn (its kind's slots full) so callers can tell the player
 * instead of losing them silently.
 */
export function promoteUnit(unit, promotedClassData, promotionBonuses, skillsData) {
  if (!canPromoteSpecial(unit)) return { learnedSkills: [], droppedSkills: [] };
  // Apply promotion bonuses to stats
  for (const stat of [...XP_STAT_NAMES, 'MOV']) {
    const bonus = promotionBonuses[stat] || 0;
    unit.stats[stat] += bonus;
  }
  unit.currentHP += promotionBonuses.HP || 0;
  unit.mov = unit.stats.MOV;

  // Apply growth bonuses from promoted class
  if (promotedClassData.growthBonuses && unit.growths) {
    for (const [stat, bonus] of Object.entries(promotedClassData.growthBonuses)) {
      if (stat in unit.growths) {
        unit.growths[stat] += bonus;
      }
    }
  }

  // Remember the line this unit promotes from: a promoted class can be reached from
  // several bases (Duelist from Myrmidon or Soldier), and mastery, missed class
  // skills and faces follow the unit's own line (ClassLineage.js).
  if (unit.tier !== 'promoted' && unit.className) unit.baseClass = unit.className;
  // Update class info; sync generic enemy names (name === className) to promoted class.
  if (unit.name === unit.className) {
    unit.name = promotedClassData.name;
  }
  unit.className = promotedClassData.name;
  unit.tier = 'promoted';
  unit.level = 1;
  unit.xp = 0;

  normalizeUnitClassState(unit, promotedClassData);
  if (unit.weapon && !canEquip(unit, unit.weapon)) {
    unit.weapon = getCombatWeapons(unit)[0] || null;
    normalizeEquippedFirst(unit);
  }

  // Add class-innate skills
  const learnedSkills = [];
  const droppedSkills = [];
  const innateSkills = getClassInnateSkills(promotedClassData.name, skillsData);
  // The new class's curriculum from its first level (the Sniper's Onslaught) is
  // learned with the promotion, as checkLevelUpSkills would at the next level-up.
  // Class curricula are player progression: enemies never learn them (as there).
  const firstLevelSkills =
    unit.faction === 'enemy'
      ? []
      : (promotedClassData.learnableSkills || [])
          .filter((entry) => entry?.skillId && entry.level <= unit.level)
          .map((entry) => entry.skillId);
  for (const sid of [...innateSkills, ...firstLevelSkills]) {
    const result = learnSkill(unit, sid);
    if (result.learned) learnedSkills.push(sid);
    else if (result.reason === 'at_cap') droppedSkills.push(sid);
  }
  return { learnedSkills, droppedSkills };
}

/** Map skill IDs to display names (falls back to the ID). */
export function getSkillDisplayNames(skillIds, skillsData) {
  return (skillIds || []).map((sid) => skillsData?.find((s) => s.id === sid)?.name || sid);
}

/** One line for skills that arrived with every slot full: they wait on the bench. */
export function benchedSkillsNote(names) {
  const list = (names || []).filter(Boolean);
  if (!list.length) return '';
  return `Slots full: ${list.join(', ')} kept on the bench (swap in from Skills).`;
}

/**
 * Player-facing notice for class innates benched by a full slot pool during
 * promotion. Returns null when nothing was benched.
 */
export function formatDroppedSkillsNotice(unitName, droppedSkills, skillsData) {
  if (!droppedSkills?.length) return null;
  const names = getSkillDisplayNames(droppedSkills, skillsData);
  return `${unitName}: ${benchedSkillsNote(names)}`;
}

// --- Reclass ---

// Classes excluded from reclass targets (lord-exclusive + Dancer/Bard line).
const RECLASS_EXCLUDED_CLASSES = new Set([
  'Lord',
  'Great Lord',
  'Tactician',
  'Grandmaster',
  'Ranger',
  'Vanguard',
  'Light Sage',
  'Light Priestess',
  'Chevalier',
  'Holy Knight',
  'Sky Lancer',
  'Seraph Knight',
  'Sentinel',
  'Champion',
  'Dancer',
  'Bard',
]);

// Enemy-only lines (undead, dragons, the Necromancer and its Skeletons, the court circle's
// Adepts and the Hollowed): never a seal target (a unit already in one may still reclass out).
const RECLASS_TARGET_EXCLUDED_CLASSES = new Set([
  'Zombie',
  'Revenant',
  'Dragon',
  'Dragon Lord',
  'Necromancer',
  'Skeleton',
  'Circle Adept',
  'Hollowed',
]);
// The same lines, named for callers that need to know a class (or a skill innate to it) is
// enemy-only (events never teach those skills).
export const ENEMY_ONLY_CLASS_NAMES = RECLASS_TARGET_EXCLUDED_CLASSES;

// Seal subEffect → allowed moveTypes.
const RECLASS_SEAL_MOVE_TYPES = {
  infantry: new Set(['Infantry', 'Armored']),
  mounted: new Set(['Cavalry', 'Flying']),
};

/** Check if a unit can reclass at all (not lord, not Dancer/Bard). */
export function canReclass(unit) {
  if (!unit) return false;
  if (!canReclassSpecial(unit)) return false;
  if (unit.isLord) return false;
  if (RECLASS_EXCLUDED_CLASSES.has(unit.className)) return false;
  return true;
}

/**
 * Get valid reclass target classes for a unit given a seal subEffect.
 * Returns array of class data objects from classesData.
 * Filters: same tier, matching moveType for seal, excludes current class, excludes lord/Dancer/Bard,
 * and the women-only Pegasus Knight for a man.
 */
export function getReclassTargets(unit, classesData, sealSubEffect) {
  if (!canReclass(unit) || !classesData || !sealSubEffect) return [];
  const allowedMoves = RECLASS_SEAL_MOVE_TYPES[sealSubEffect];
  if (!allowedMoves) return [];
  return classesData.filter(
    (c) =>
      c.tier === unit.tier &&
      allowedMoves.has(c.moveType) &&
      c.name !== unit.className &&
      !RECLASS_EXCLUDED_CLASSES.has(c.name) &&
      !RECLASS_TARGET_EXCLUDED_CLASSES.has(c.name) &&
      !(isFemaleOnlyClass(c.name) && unitGender(unit) === 'm'),
  );
}

/**
 * Effective base stats for a class. Base-tier classes carry baseStats directly;
 * promoted classes have none in classes.json, so theirs is the promotesFrom
 * class's baseStats plus the promoted class's promotionBonuses.
 */
function getEffectiveBaseStats(classData, classesData) {
  if (!classData) return {};
  if (classData.baseStats) return classData.baseStats;
  const baseClass = classesData?.find((c) => c.name === classData.promotesFrom);
  if (!baseClass?.baseStats) return {};
  const bonuses = classData.promotionBonuses || {};
  const out = {};
  for (const stat of [...XP_STAT_NAMES, 'MOV']) {
    out[stat] = (baseClass.baseStats[stat] || 0) + (bonuses[stat] || 0);
  }
  return out;
}

/**
 * Deterministic reclass stats; safe to preview without rolling growths.
 * With traitsData, a trait bonus baked into the unit's attack stat (Kindled)
 * moves to the stat the new class fights with (STR ↔ MAG).
 */
export function getReclassStats(unit, newClassData, oldClassData, classesData, traitsData = null) {
  const oldBase = getEffectiveBaseStats(oldClassData, classesData);
  const newBase = getEffectiveBaseStats(newClassData, classesData);
  const stats = { ...unit.stats };
  for (const stat of [...XP_STAT_NAMES, 'MOV']) {
    stats[stat] = Math.max(
      1,
      (unit.stats[stat] || 0) + (newBase[stat] || 0) - (oldBase[stat] || 0),
    );
  }
  if (traitsData && hasAttackStatTrait(unit, traitsData)) {
    const shift = getTraitReclassStatShift(unit, classAttackStat(newClassData), traitsData);
    for (const [stat, delta] of Object.entries(shift)) {
      stats[stat] = Math.max(1, (stats[stat] || 0) + delta);
    }
  }
  return stats;
}

/** Shared reclass skill grants for mutation and a cloned-unit preview. */
export function applyReclassSkills(unit, classesData, skillsData) {
  const learnedSkills = [];
  const droppedSkills = [];
  for (const sid of getClassInnateSkills(unit.className, skillsData)) {
    const result = learnSkill(unit, sid);
    if (result.learned) learnedSkills.push(sid);
    else if (result.reason === 'at_cap') droppedSkills.push(sid);
  }
  if (classesData) learnedSkills.push(...checkLevelUpSkills(unit, classesData, droppedSkills));
  return { learnedSkills, droppedSkills };
}

/** Reject malformed unit containers and illegal targets before any reclass mutation. */
export function canApplyReclass(unit, newClassData, oldClassData, classesData) {
  if (
    !canReclass(unit) ||
    !newClassData ||
    !oldClassData ||
    !Array.isArray(classesData) ||
    !Array.isArray(unit.inventory) ||
    !Array.isArray(unit.proficiencies) ||
    unit.inventory.some((weapon) => !weapon || typeof weapon !== 'object') ||
    unit.proficiencies.some((prof) => !prof || typeof prof.type !== 'string') ||
    !unit.stats ||
    typeof unit.stats !== 'object' ||
    Array.isArray(unit.stats) ||
    !Number.isFinite(unit.stats.HP) ||
    oldClassData.name !== unit.className ||
    !classesData.includes(oldClassData) ||
    !classesData.includes(newClassData)
  )
    return false;
  return ['infantry', 'mounted'].some((group) =>
    getReclassTargets(unit, classesData, group).includes(newClassData),
  );
}

/**
 * Reclass a unit into a new class. Mutates unit in-place.
 * Uses base-stat delta: newStat[S] = unit.stats[S] - oldBase[S] + newBase[S], clamped ≥ 1.
 * Re-rolls growths from new class. Level/XP preserved.
 * Conservative skill handling: adds new class innates, does NOT remove old ones.
 * With traitsData, trait growth mods survive the growth re-roll and an
 * attack-stat trait follows the unit to the stat its new class fights with.
 */
export function reclassUnit(
  unit,
  newClassData,
  oldClassData,
  classesData,
  skillsData,
  traitsData = null,
) {
  if (!canApplyReclass(unit, newClassData, oldClassData, classesData)) return null;

  const oldMaxHP = unit.stats.HP;

  // --- Stat delta ---
  // Promoted classes in classes.json carry NO baseStats of their own — their
  // effective base is promotesFrom.baseStats + promotionBonuses. Without this,
  // a promoted-tier reclass computes a 0 delta for every stat (silent no-op).
  Object.assign(
    unit.stats,
    getReclassStats(unit, newClassData, oldClassData, classesData, traitsData),
  );
  if (traitsData && hasAttackStatTrait(unit, traitsData)) {
    unit.traitAttackStat = classAttackStat(newClassData);
  }

  // Preserve HP ratio
  const newMaxHP = unit.stats.HP;
  if (oldMaxHP > 0 && newMaxHP > 0) {
    unit.currentHP = Math.max(
      1,
      Math.min(newMaxHP, Math.ceil((unit.currentHP * newMaxHP) / oldMaxHP)),
    );
  } else {
    unit.currentHP = Math.max(1, newMaxHP);
  }

  // --- Growths re-roll ---
  // For promoted targets without growthRanges, look up the promotesFrom base class.
  let growthSource = newClassData;
  if (!newClassData.growthRanges && newClassData.promotesFrom) {
    growthSource = classesData?.find((c) => c.name === newClassData.promotesFrom) || newClassData;
  }
  if (growthSource.growthRanges) {
    const newGrowths = rollGrowthRates(growthSource.growthRanges);
    // A recruit's own growths are the new roll now (NgPlusRun.identityOf reads them).
    if (!unit.isLord) unit.rolledGrowths = { ...newGrowths };
    // Promoted targets layer their growthBonuses on the base class ranges,
    // matching promoteUnit's behavior.
    if (newClassData.growthBonuses) {
      for (const [stat, bonus] of Object.entries(newClassData.growthBonuses)) {
        newGrowths[stat] = (newGrowths[stat] || 0) + bonus;
      }
    }
    // For lords: add personalGrowths on top (but lords can't reclass, so this is a safety net)
    if (unit.personalGrowths) {
      for (const stat of XP_STAT_NAMES) {
        newGrowths[stat] = (newGrowths[stat] || 0) + (unit.personalGrowths[stat] || 0);
      }
    }
    unit.growths = newGrowths;
    // Trait growth mods were baked into the old roll; bake them into the new one.
    if (traitsData) reapplyTraitGrowthMods(unit, traitsData);
  }

  // --- Class identity ---
  noteReclassFace(unit, unit.className, newClassData.name);
  unit.className = newClassData.name;
  normalizeUnitClassState(unit, newClassData);
  unit.mov = unit.stats.MOV;

  // --- Weapon validity ---
  if (unit.weapon && !canEquip(unit, unit.weapon)) {
    unit.weapon = getCombatWeapons(unit)[0] || null;
    normalizeEquippedFirst(unit);
  }

  // Retain old skills, but report new grants blocked by the cap.
  return applyReclassSkills(unit, classesData, skillsData);
}

// --- Weapon helpers ---

/** Check if a unit can equip a weapon based on proficiency + rank. Scrolls cannot be equipped. */
export function canEquip(unit, weapon) {
  if (weapon.type === 'Scroll') return false;
  const rankOrder = { Prof: 0, Mast: 1 };
  return unit.proficiencies.some(
    (p) => p.type === weapon.type && rankOrder[p.rank] >= rankOrder[weapon.rankRequired],
  );
}

/** Get all equippable weapons for a unit. */
export function getAvailableWeapons(unit, allWeapons) {
  return allWeapons.filter((w) => canEquip(unit, w));
}

/** Get the default weapon (Iron-tier of first proficiency). */
export function getDefaultWeapon(proficiencies, allWeapons) {
  if (!proficiencies || proficiencies.length === 0) return null;
  // Prefer first non-Staff proficiency (Staff is healing-only).
  // Fall back to Staff only when it's the sole proficiency (e.g. Cleric).
  const combatProf = proficiencies.find((p) => p.type !== 'Staff');
  const primaryType = combatProf ? combatProf.type : proficiencies[0].type;

  // Try Iron tier first
  const iron = allWeapons.find((w) => w.type === primaryType && w.tier === 'Iron');
  if (iron) return iron;

  // Fallback: any weapon of this type
  return allWeapons.find((w) => w.type === primaryType) || null;
}

/** Get weapon by specific tier for enemy scaling. */
export function getWeaponByTier(proficiencies, allWeapons, targetTier) {
  if (!proficiencies || proficiencies.length === 0) return null;
  // Prefer first non-Staff proficiency, same as getDefaultWeapon.
  const combatProf = proficiencies.find((p) => p.type !== 'Staff');
  const primaryType = combatProf ? combatProf.type : proficiencies[0].type;

  // Try requested tier
  const weapon = allWeapons.find(
    (w) => w.type === primaryType && w.tier === targetTier && !w.special,
  );
  if (weapon) return weapon;

  // Fallback: Iron
  return allWeapons.find((w) => w.type === primaryType && w.tier === 'Iron') || null;
}

// --- Inventory helpers ---

/**
 * Equip a weapon from inventory. Mutates unit. Rejects non-proficient weapons.
 *
 * Like Fire Emblem, the equipped weapon is always the first inventory item:
 * equipping moves it to the top (the rest keep their relative order). Pass
 * `{ reorder: false }` only for a provisional equip that is rolled back later
 * (staff use); the caller then owns restoring the prior weapon. The attack
 * forecast never equips: it plans a weapon and confirming equips it.
 */
export function equipWeapon(unit, weapon, { reorder = true } = {}) {
  if (!unit.inventory.includes(weapon)) return;
  if (!canEquip(unit, weapon)) return;
  unit.weapon = weapon;
  if (reorder) normalizeEquippedFirst(unit);
}

/**
 * Move the equipped weapon to inventory[0], keeping every other item's relative
 * order. Deterministic, idempotent and RNG-free. Only reorders when the equipped
 * weapon is the very object carried in the inventory (identity); a dangling or
 * unrelinked weapon is left for relinkWeapon to repair. Returns true if the
 * order changed.
 */
export function normalizeEquippedFirst(unit) {
  const inventory = unit?.inventory;
  if (!Array.isArray(inventory) || !unit.weapon) return false;
  const index = inventory.indexOf(unit.weapon);
  if (index <= 0) return false;
  inventory.splice(index, 1);
  inventory.unshift(unit.weapon);
  return true;
}

/**
 * Items in display order: the equipped weapon first, everything else in carried
 * order. Views use this so an enemy (whose AI swaps weapons without reordering)
 * or a legacy mid-battle checkpoint still reads equipped-first. Never mutates.
 */
export function inventoryDisplayOrder(unit, items = unit?.inventory) {
  const list = Array.isArray(items) ? items : [];
  const equipped = unit?.weapon;
  const index = equipped ? list.indexOf(equipped) : -1;
  if (index <= 0) return [...list];
  return [equipped, ...list.slice(0, index), ...list.slice(index + 1)];
}

/** Add a weapon to inventory. Returns false if full or wrong type. Rejects consumables and scrolls. */
export function addToInventory(unit, weapon, max = 5) {
  if (weapon.type === 'Consumable' || weapon.type === 'Scroll') return false;
  if (unit.inventory.length >= max) return false;
  // Clone weapon to avoid shared state (especially _usesSpent for staves)
  const clone = ensureItemUid(structuredClone(weapon));
  unit.inventory.push(clone);
  return true;
}

/**
 * A unit with nothing equipped that receives a usable combat weapon (trade,
 * give, convoy) equips it — in FE the first usable weapon is the equipped one.
 * Never replaces a deliberate choice. Returns true when it equipped.
 */
export function equipIfUnarmed(unit, item) {
  if (!unit || unit.weapon || !item || !getCombatWeapons(unit).includes(item)) return false;
  equipWeapon(unit, item);
  return true;
}

/** Add a consumable to consumables array. Returns false if full or wrong type. */
export function addToConsumables(unit, consumable, max = 3) {
  if (consumable.type !== 'Consumable') return false;
  if (!unit.consumables) unit.consumables = [];
  if (unit.consumables.length >= max) return false;
  // Clone consumable to avoid shared state (especially uses field)
  const clone = ensureItemUid(structuredClone(consumable));
  unit.consumables.push(clone);
  return true;
}

/** Remove a consumable from consumables array. */
export function removeFromConsumables(unit, consumable) {
  if (!unit.consumables) return;
  const idx = unit.consumables.indexOf(consumable);
  if (idx !== -1) unit.consumables.splice(idx, 1);
}

/**
 * Remove a weapon from inventory. If it was equipped, the first remaining combat
 * weapon is equipped, else a staff the unit can use (as ItemTrade.settleEquipped
 * and relinkWeapon do), else nothing: the unit is unarmed.
 */
export function removeFromInventory(unit, weapon) {
  const idx = unit.inventory.indexOf(weapon);
  if (idx === -1) return;
  unit.inventory.splice(idx, 1);
  if (unit.weapon === weapon) {
    unit.weapon = getCombatWeapons(unit)[0] || getStaffWeapon(unit) || null;
    normalizeEquippedFirst(unit);
  }
}

/**
 * True for a unit that could fight (it has a non-staff weapon rank) but carries no
 * combat weapon it can wield: it can't attack or counter. A healer with only staff
 * ranks is never "unarmed" (it never attacks). Pure; never mutates.
 */
export function isUnarmed(unit) {
  if (!unit || !Array.isArray(unit.proficiencies)) return false;
  const fighter = unit.proficiencies.some((p) => p?.type && p.type !== 'Staff');
  return fighter && getCombatWeapons({ ...unit, inventory: unit.inventory || [] }).length === 0;
}

/**
 * The weapon a revived unit is handed when it has nothing to fight (or heal) with:
 * death sends its gear to the convoy. The Iron weapon of its first combat
 * proficiency, or a Heal staff for a staff-only unit without one. Null when it is
 * already armed or its bag is full. Pure: returns the catalog weapon.
 */
export function reviveStarterWeapon(unit, allWeapons, max = 5) {
  if (!unit || !Array.isArray(unit.proficiencies) || !unit.proficiencies.length) return null;
  const inventory = Array.isArray(unit.inventory) ? unit.inventory : [];
  if (inventory.length >= max) return null;
  const fighter = unit.proficiencies.some((p) => p?.type && p.type !== 'Staff');
  const needs = fighter ? isUnarmed({ ...unit, inventory }) : !hasStaff({ ...unit, inventory });
  if (!needs) return null;
  return getDefaultWeapon(unit.proficiencies, allWeapons || []) || null;
}

/** "an Iron Axe", "a Heal": an item name with its indefinite article. */
export function withIndefiniteArticle(name) {
  const text = String(name || '');
  return `${/^[aeiou]/i.test(text) ? 'an' : 'a'} ${text}`;
}

/** Give a revived unit its reviveStarterWeapon, equipped. Returns the carried copy or null. */
export function grantReviveStarterWeapon(unit, allWeapons, max = 5) {
  const weapon = reviveStarterWeapon(unit, allWeapons, max);
  if (!weapon || !addToInventory(unit, weapon, max)) return null;
  const carried = unit.inventory[unit.inventory.length - 1];
  if (carried.type !== 'Staff') equipWeapon(unit, carried);
  return carried;
}

/** True if removing this weapon would leave the unit with no combat weapons. */
export function isLastCombatWeapon(unit, weapon) {
  const combatWeapons = getCombatWeapons(unit);
  return combatWeapons.length === 1 && combatWeapons[0] === weapon;
}

/** True if the unit has proficiency for the given weapon's type. */
export function hasProficiency(unit, weapon) {
  if (!unit.proficiencies || !weapon?.type) return false;
  return unit.proficiencies.some((p) => p.type === weapon.type);
}

/** Does the unit have any proficiency-valid Staff in inventory? */
export function hasStaff(unit) {
  return unit.inventory.some((w) => w.type === 'Staff' && canEquip(unit, w));
}

/** Get the first proficiency-valid Staff weapon in inventory. */
export function getStaffWeapon(unit) {
  return unit.inventory.find((w) => w.type === 'Staff' && canEquip(unit, w)) || null;
}

/** Get all combat-usable weapons in inventory (excludes Staff, Scroll, Consumable, non-proficient). */
export function getCombatWeapons(unit) {
  return unit.inventory.filter(
    (w) =>
      w.type !== 'Staff' && w.type !== 'Scroll' && w.type !== 'Consumable' && canEquip(unit, w),
  );
}

// --- Accessory helpers ---

/** Apply accessory stat bonuses (sign=1 to add, sign=-1 to remove). */
function applyAccessoryStats(unit, accessory, sign) {
  if (!accessory) return;
  // The catalog `effects` plus a Gemini Ring's own stat (engine/GeminiRing.js).
  const effects = accessoryStatEffects(accessory);
  if (Object.keys(effects).length === 0) return;
  if (sign > 0) settleAccessoryHpOwed(unit); // judged against the max HP before this bonus
  for (const [stat, value] of Object.entries(effects)) {
    if (stat === 'MOV') {
      unit.mov = (unit.mov || unit.stats.MOV) + value * sign;
      unit.stats.MOV = (unit.stats.MOV || unit.mov) + value * sign;
    } else {
      unit.stats[stat] = (unit.stats[stat] || 0) + value * sign;
    }
  }
  // Sync currentHP with max HP changes. Unequipping keeps missing HP constant but
  // never kills: the floor at 1 is HP the unit did not pay for, so it is owed
  // (`_accessoryHpOwed`) and the next HP bonus pays it back before raising HP. So no
  // equip/unequip loop heals: 10/20 → 15/25 → 10/20, and 1/25 → 1/20 → 1/25.
  const hp = effects.HP;
  if (hp) {
    if (sign > 0) {
      const owed = hp > 0 ? Math.min(hp, accessoryHpOwed(unit)) : 0;
      unit.currentHP += hp - owed;
      setAccessoryHpOwed(unit, accessoryHpOwed(unit) - owed);
    } else {
      const current = unit.currentHP;
      const target = current - hp;
      unit.currentHP = Math.min(unit.stats.HP, Math.max(Math.min(current, 1), target));
      if (current > 0 && target < unit.currentHP)
        setAccessoryHpOwed(unit, accessoryHpOwed(unit) + (unit.currentHP - target));
    }
  }
}

// The debt itself (owed, settled) lives with the rest of HP in UnitHealth.js.
export { settleAccessoryHpOwed };

/**
 * Apply an equipped accessory's move-type override (e.g. Mercury Sandals'
 * moveTypeOverride: "Flying"). Stores the pre-override type in _baseMoveType so
 * unequip can restore it. No-op (and no _baseMoveType) when the unit already
 * has the override's move type natively — a Wyvern Rider in Mercury Sandals
 * stays a flier after unequipping.
 */
function applyAccessoryMoveTypeOverride(unit) {
  const override = unit?.accessory?.combatEffects?.moveTypeOverride;
  if (typeof override !== 'string' || override.length === 0) return;
  if (unit.moveType === override) return;
  unit._baseMoveType = unit.moveType || unit._baseMoveType || 'Infantry';
  unit.moveType = override;
}

/** Restore the unit's native move type when removing a move-type override accessory. */
function removeAccessoryMoveTypeOverride(unit, accessory) {
  const override = accessory?.combatEffects?.moveTypeOverride;
  if (typeof override !== 'string' || override.length === 0) return;
  if (unit._baseMoveType) unit.moveType = unit._baseMoveType;
  delete unit._baseMoveType;
}

/** Equip an accessory. Returns the old accessory (or null). */
export function equipAccessory(unit, accessory) {
  const old = unequipAccessory(unit);
  // A Gemini Ring's stat is fixed on the instance once worn, so unequip takes back the same.
  settleGeminiStat(accessory);
  unit.accessory = accessory;
  applyAccessoryStats(unit, accessory, 1);
  applyAccessoryMoveTypeOverride(unit);
  return old;
}

// --- Stat booster helpers ---

/** Apply a stat booster consumable to a unit (permanent +value to stat). */
export function applyStatBoost(unit, item) {
  if (!unit || !item) return;
  const stat = String(item.stat || '')
    .trim()
    .toUpperCase();
  const value = Math.trunc(Number(item.value) || 0);
  if (!stat || value === 0) return;
  if (!unit.stats || typeof unit.stats !== 'object') unit.stats = {};

  if (stat === 'MOV') {
    const baseMov = Number.isFinite(Number(unit.stats.MOV))
      ? Number(unit.stats.MOV)
      : Math.max(1, Number(unit.mov) || 1);
    const nextMov = Math.max(1, baseMov + value);
    unit.stats.MOV = nextMov;
    unit.mov = nextMov;
    return;
  }

  unit.stats[stat] = (Number(unit.stats[stat]) || 0) + value;
  if (stat === 'HP') {
    unit.currentHP = (Number(unit.currentHP) || 0) + value;
  }
}

/** Unequip current accessory. Returns the removed accessory (or null). */
export function unequipAccessory(unit) {
  const old = unit.accessory;
  if (old) {
    applyAccessoryStats(unit, old, -1);
    removeAccessoryMoveTypeOverride(unit, old);
    unit.accessory = null;
  }
  return old;
}
