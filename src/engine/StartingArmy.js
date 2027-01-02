// StartingArmy.js — the army a run begins with: the two lords, the veteran, the Vanguard Cadre
// recruit, and the arts, forges and kit Home Base gives them. Moved out of RunManager.js, which
// keeps a method for each function; one calls another through the run.
// Every Math.random draw here is part of a seeded run: adding, dropping or reordering one moves
// every roll after it.

import { createSeededRng } from './BlessingEngine.js';
import { resolveStartingLordDefs } from './Commander.js';
import { eclipseHash } from './EclipseSystem.js';
import { applyForge } from './ForgeSystem.js';
import { applyRecruitJoinBonus } from './RecruitScaling.js';
import { signatureWeaponFor } from './SignatureWeapons.js';
import { slotsFullFor } from './SkillSlots.js';
import { createVeteranKnight } from './SpecialCharacters.js';
import { rollAndApplyLordTrait } from './TraitSystem.js';
import {
  createLordUnit,
  createRecruitUnit,
  promoteUnit,
  addToInventory,
  addToConsumables,
  equipAccessory,
  canEquip,
  grantLethalArmoryWeapon,
  grantMasterOfArmsWeapons,
  applyRecruitWeaponForge,
  grantRecruitStartingAccessory,
  LETHAL_ARMORY_WEAPONS,
  equipWeapon,
  normalizeEquippedFirst,
} from './UnitManager.js';
import { serializeUnit } from './UnitSerialization.js';
import { VULNERARY_NAME } from './VulneraryRecipe.js';
import { getWeaponArtBindings, getWeaponArtAllowedTypes } from './WeaponArtSystem.js';
import {
  STARTING_ACCESSORY_TIERS,
  startingStaffNames,
  DEADLY_ARSENAL_SIGNATURE_WEAPONS,
  RECRUIT_SKILL_POOL,
} from '../utils/constants.js';
import { ensureItemUid } from '../utils/itemUid.js';

const WEAPON_ART_SPAWN_TIERS = new Set(['Iron', 'Steel', 'Silver']);
const WEAPON_ART_SPAWN_WEAPON_TYPES = new Set(['Sword', 'Lance', 'Axe', 'Bow', 'Tome', 'Light']);
const EXTRA_STARTER_CLASS_POOLS = {
  1: ['Archer'],
  2: ['Archer', 'Knight'],
  3: ['Archer', 'Knight', 'Cavalier'],
  4: ['Archer', 'Knight', 'Cavalier', 'Paladin'],
};

export function getWeaponArtSpawnConfig(run) {
  return {
    weaponArtCatalog: run.gameData?.weaponArts?.arts || [],
    ironArms: Boolean(run.metaEffects?.ironArms),
    steelArms: Boolean(run.metaEffects?.steelArms),
    enableSilver: true,
  };
}

export function resolveWeaponArtSpawnTier(art) {
  if (!art) return null;
  const explicitTier =
    typeof art.spawnTier === 'string'
      ? art.spawnTier.trim().toLowerCase()
      : typeof art.tierAffinity === 'string'
        ? art.tierAffinity.trim().toLowerCase()
        : '';
  if (explicitTier === 'iron') return 'Iron';
  if (explicitTier === 'steel') return 'Steel';
  if (explicitTier === 'silver') return 'Silver';

  const unlockAct = typeof art.unlockAct === 'string' ? art.unlockAct.trim().toLowerCase() : '';
  if (unlockAct === 'act1') return 'Iron';
  if (unlockAct === 'act2') return 'Steel';
  if (unlockAct === 'act3') return 'Silver';
  return null;
}

/** The weapon tiers an art spawns on: its `spawnTiers` list, else its one tier. */
export function resolveWeaponArtSpawnTiers(run, art) {
  if (Array.isArray(art?.spawnTiers) && art.spawnTiers.length > 0) {
    const tiers = art.spawnTiers.map((tier) => run._resolveWeaponArtSpawnTier({ spawnTier: tier }));
    return [...new Set(tiers.filter(Boolean))];
  }
  const tier = run._resolveWeaponArtSpawnTier(art);
  return tier ? [tier] : [];
}

export function buildWeaponArtSpawnPools(
  run,
  { includeIron = false, includeSteel = false, includeSilver = false } = {},
) {
  const enabledTiers = new Set();
  if (includeIron) enabledTiers.add('Iron');
  if (includeSteel) enabledTiers.add('Steel');
  if (includeSilver) enabledTiers.add('Silver');
  if (enabledTiers.size <= 0) return null;

  const catalog = run.gameData?.weaponArts?.arts;
  if (!Array.isArray(catalog) || catalog.length <= 0) return null;

  const poolsByTier = new Map();
  for (const art of catalog) {
    if (!art?.id || art.scrollOnly) continue;
    if (art.legacy === true) continue;
    if (Array.isArray(art.legendaryWeaponIds) && art.legendaryWeaponIds.length > 0) continue;
    const weaponTypes = getWeaponArtAllowedTypes(art).filter((weaponType) =>
      WEAPON_ART_SPAWN_WEAPON_TYPES.has(weaponType),
    );
    if (weaponTypes.length <= 0) continue;
    for (const tier of run._resolveWeaponArtSpawnTiers(art)) {
      if (!enabledTiers.has(tier)) continue;
      if (!poolsByTier.has(tier)) poolsByTier.set(tier, new Map());
      const byType = poolsByTier.get(tier);
      for (const weaponType of weaponTypes) {
        if (!byType.has(weaponType)) byType.set(weaponType, []);
        byType.get(weaponType).push(art.id);
      }
    }
  }

  return poolsByTier.size > 0 ? poolsByTier : null;
}

export function appendWeaponArtBinding(weapon, artId, source = 'meta_innate') {
  if (!weapon || typeof artId !== 'string' || artId.trim().length <= 0) return false;

  const bindings = getWeaponArtBindings(weapon, { maxSlots: 3 });
  if (bindings.some((binding) => binding.id === artId)) return false;
  if (bindings.length >= 3) return false;

  bindings.push({ id: artId, source });
  weapon.weaponArtIds = bindings.map((binding) => binding.id);
  weapon.weaponArtSources = bindings.map((binding) => binding.source || 'innate');
  weapon.weaponArtId = weapon.weaponArtIds[0];
  weapon.weaponArtSource = weapon.weaponArtSources[0] || 'innate';
  return true;
}

export function assignMetaWeaponArtsToStartingWeapons(run, lords) {
  const includeIron = Boolean(run.metaEffects?.ironArms);
  const includeSteel = Boolean(run.metaEffects?.steelArms);
  const addExtraArt = Boolean(run.metaEffects?.artAdept);

  const poolsByTier = run._buildWeaponArtSpawnPools({
    includeIron: includeIron || addExtraArt,
    includeSteel: includeSteel || addExtraArt,
    includeSilver: true,
  });
  if (!poolsByTier) return;

  const rollFromPool = (pool) => {
    if (!Array.isArray(pool) || pool.length <= 0) return null;
    return pool[Math.floor(Math.random() * pool.length)] || null;
  };

  const candidatesForAdept = [];

  for (const unit of lords) {
    const inventory = Array.isArray(unit?.inventory) ? unit.inventory : [];
    for (const weapon of inventory) {
      if (!weapon || !WEAPON_ART_SPAWN_WEAPON_TYPES.has(weapon.type)) continue;
      const tier = typeof weapon.tier === 'string' ? weapon.tier : null;
      if (!WEAPON_ART_SPAWN_TIERS.has(tier)) continue;

      const pool = poolsByTier.get(tier)?.get(weapon.type) || [];
      if (pool.length <= 0) continue;

      // Its Arms upgrade gives each weapon of the tier an art; Art Adept then adds one to any.
      const armed = tier === 'Iron' ? includeIron : tier === 'Steel' ? includeSteel : true;
      const firstArtId = armed ? rollFromPool(pool) : null;
      if (firstArtId) {
        run._appendWeaponArtBinding(weapon, firstArtId, 'meta_innate');
      }

      if (addExtraArt) {
        candidatesForAdept.push({ weapon, pool });
      }
    }
  }

  if (!addExtraArt || candidatesForAdept.length <= 0) return;

  const picked = candidatesForAdept[Math.floor(Math.random() * candidatesForAdept.length)];
  if (!picked?.weapon || !Array.isArray(picked.pool) || picked.pool.length <= 0) return;

  const existingIds = new Set(
    getWeaponArtBindings(picked.weapon, { maxSlots: 3 }).map((binding) => binding.id),
  );
  const available = picked.pool.filter((id) => !existingIds.has(id));
  const extraArtId = rollFromPool(available);
  if (!extraArtId) return;
  run._appendWeaponArtBinding(picked.weapon, extraArtId, 'meta_innate');
}

export function resolveExtraStarterClassPoolByTier(run, tier) {
  const numericTier = Math.max(0, Math.trunc(Number(tier) || 0));
  const clampedTier = Math.min(4, numericTier);
  const requestedPool = EXTRA_STARTER_CLASS_POOLS[clampedTier] || [];
  const validClasses = new Set((run.gameData?.classes || []).map((c) => c?.name).filter(Boolean));
  return requestedPool.filter((className) => validClasses.has(className));
}

export function applyExtraStarterPaladinLoadout(run, unit) {
  const allWeapons = run.gameData?.weapons || [];
  const ironSword = allWeapons.find((w) => w.name === 'Iron Sword');
  const steelLance = allWeapons.find((w) => w.name === 'Steel Lance');

  unit.inventory = [];
  unit.weapon = null;
  if (ironSword) addToInventory(unit, ironSword);
  if (steelLance) addToInventory(unit, steelLance);

  unit.weapon =
    unit.inventory.find((w) => w.name === 'Steel Lance' && canEquip(unit, w)) ||
    unit.inventory.find((w) => canEquip(unit, w)) ||
    null;
  normalizeEquippedFirst(unit);
}

export function removeWeaponByName(unit, weaponName) {
  const idx = unit.inventory.findIndex((weapon) => weapon?.name === weaponName);
  if (idx === -1) return false;
  const [removed] = unit.inventory.splice(idx, 1);
  if (unit.weapon === removed || unit.weapon?.name === weaponName) {
    unit.weapon = unit.inventory.find((weapon) => canEquip(unit, weapon)) || null;
    normalizeEquippedFirst(unit);
  }
  return true;
}

/** First non-Staff proficiency type — the lord's primary weapon type. */
export function getPrimaryWeaponType(unit) {
  const primary = (unit?.proficiencies || []).find((p) => p?.type && p.type !== 'Staff');
  return primary?.type || null;
}

/**
 * Build one starting lord. The commander slot carries the extra Steel-tier
 * weapon, Deadly Arsenal loadout, Battle Trinket, and extra Poultice;
 * Sera's healer kit (Staff proficiency + staff) travels with Sera herself,
 * whichever slot she occupies.
 */
export function buildStartingLord(run, lordDef, { isCommander }) {
  const { classes, weapons, accessories } = run.gameData;
  const me = run.metaEffects;
  const classData = classes.find((c) => c.name === lordDef.class);
  const unit = createLordUnit(lordDef, classData, weapons);
  if (isCommander) unit.isCommander = true;
  run._applyLordMetaBonuses(unit);

  if (lordDef.name === 'Sera') {
    if (!unit.proficiencies.some((p) => p.type === 'Staff')) {
      unit.proficiencies.push({ type: 'Staff', rank: 'Prof' });
    }
    // Sera always carries Heal; Healer's Art adds its tier's staff beside it.
    const staffTier = me?.startingStaffTier || 0;
    for (const staffName of startingStaffNames(staffTier)) {
      const staff = weapons.find((w) => w.name === staffName);
      if (staff) addToInventory(unit, staff);
    }
  }

  // Traits stack after meta bonuses, and after Sera gains her Staff proficiency.
  rollAndApplyLordTrait(
    unit,
    run.gameData.traits,
    run._lordTraitRng(unit),
    run.legendaryLordChance,
  );

  if (isCommander) {
    // Commander's extra combat weapon defaults to the Steel-tier weapon of
    // their primary proficiency, then Deadly Arsenal tiers adjust this loadout.
    const primaryType = run._getPrimaryWeaponType(unit);
    const steelName = LETHAL_ARMORY_WEAPONS[primaryType]?.steel || null;
    const steelWeapon = steelName ? weapons.find((w) => w.name === steelName) : null;
    if (steelWeapon) addToInventory(unit, steelWeapon);
    run._applyDeadlyArsenalLoadout(unit, primaryType);
  }

  // The Poultice comes from the catalog, with the uses this run's Poultices have.
  const vulnerary = run.getConsumableTemplate(VULNERARY_NAME);
  if (vulnerary) {
    addToConsumables(unit, vulnerary);
    if (isCommander && me?.extraVulnerary) addToConsumables(unit, vulnerary);
  }

  // Starting accessory (Battle Trinket) for the commander
  if (isCommander) {
    const accTier = me?.startingAccessoryTier || 0;
    if (accTier > 0 && accessories) {
      const accName = STARTING_ACCESSORY_TIERS[accTier];
      const acc = accessories.find((a) => a.name === accName);
      if (acc) equipAccessory(unit, ensureItemUid(structuredClone(acc)));
    }
  }

  return unit;
}

export function applyDeadlyArsenalLoadout(run, unit, primaryType) {
  const tierFromNewEffect = Math.max(
    0,
    Math.trunc(Number(run.metaEffects?.deadlyArsenalTier) || 0),
  );
  const legacyDeadlyArsenal = Number(run.metaEffects?.deadlyArsenal) > 0;
  const deadlyArsenalTier = Math.max(tierFromNewEffect, legacyDeadlyArsenal ? 2 : 0);
  if (deadlyArsenalTier <= 0) return;

  const byType = LETHAL_ARMORY_WEAPONS[primaryType] || null;
  if (!byType) return;

  // The lord's own personal weapon (weapons.json `signatureOf`); a lord without
  // one falls back to the signature weapon of their primary weapon type.
  const allWeapons = run.gameData?.weapons || [];
  const personal = signatureWeaponFor(unit?.name, allWeapons);
  const byTypeName = DEADLY_ARSENAL_SIGNATURE_WEAPONS[primaryType] || null;
  const signature =
    personal && canEquip(unit, personal)
      ? personal
      : allWeapons.find((weapon) => weapon.name === byTypeName) || null;
  if (!signature) return;
  const silver = byType.silver ? allWeapons.find((weapon) => weapon.name === byType.silver) : null;

  // Tier 1: replace the Steel slot with the signature weapon.
  if (byType.steel) run._removeWeaponByName(unit, byType.steel);
  addToInventory(unit, signature);

  // Tier 2: add the silver weapon and auto-equip it.
  if (deadlyArsenalTier >= 2 && silver && addToInventory(unit, silver)) {
    const addedSilver = unit.inventory.find((weapon) => weapon?.name === byType.silver);
    if (addedSilver && canEquip(unit, addedSilver)) equipWeapon(unit, addedSilver);
  }
}

export function createExtraStartingUnit(run, className) {
  const classes = run.gameData?.classes || [];
  const classData = classes.find((c) => c.name === className);
  if (!classData) return null;

  const recruitDef = {
    name: run._pickRecruitNameForClass(className),
    level: 1,
  };
  const statBonuses = run.metaEffects?.statBonuses || null;
  const growthBonuses = run._scaleGrowthBonuses(
    run.metaEffects?.growthBonuses || null,
    run._getGrowthBonusMultiplier(),
  );
  const randomSkillPool = run.metaEffects?.recruitRandomSkill ? RECRUIT_SKILL_POOL : null;

  const hasRecruitTemplate = classData?.baseStats && classData?.growthRanges;
  const recruitClassData = hasRecruitTemplate
    ? classData
    : classes.find((c) => c.name === classData.promotesFrom);
  if (!recruitClassData?.baseStats || !recruitClassData?.growthRanges) return null;

  const unit = createRecruitUnit(
    recruitDef,
    recruitClassData,
    run.gameData?.weapons || [],
    statBonuses,
    growthBonuses,
    randomSkillPool,
    classes,
    {
      traitsData: run.gameData?.traits || null,
      skillsData: run.gameData?.skills,
      rng: Math.random,
      // The Mark roll: own stream keyed by run seed and the name picked above, at the run's
      // effective chance (Crest of the Road raises it, as for every recruit source).
      runSeed: run.runSeed,
      metaEffects: run.getEffectiveMetaEffects(),
      marksData: run.gameData?.marks || null,
      traitClassData: hasRecruitTemplate ? null : classData,
      // The Cadre is a recruit like any other: seasoned growths and the join bonus.
      seasoned: true,
    },
  );
  if (!hasRecruitTemplate) {
    promoteUnit(unit, classData, classData.promotionBonuses || {}, run.gameData?.skills || []);
  }
  unit.faction = 'player';
  applyRecruitJoinBonus(unit, run.currentAct || 'act1');

  if (className === 'Paladin') {
    run._applyExtraStarterPaladinLoadout(unit);
  }
  grantLethalArmoryWeapon(unit, run.gameData?.weapons || [], run.metaEffects?.lethalArmoryTier);
  if (run.metaEffects?.recruitWeaponForge) {
    applyRecruitWeaponForge(unit, run.metaEffects.recruitWeaponForge);
  }
  // After the forge: Master of Arms extras arrive plain (grantMasterOfArmsWeapons).
  if (run.metaEffects?.masterOfArms) {
    grantMasterOfArmsWeapons(unit, run.gameData?.weapons || []);
  }
  if (run.metaEffects?.recruitStartingAccessory) {
    grantRecruitStartingAccessory(
      unit,
      run.gameData?.accessories || [],
      run.metaEffects.recruitStartingAccessory,
    );
  }
  if (run.metaEffects?.recruitStartingVulnerary) {
    const vulnerary = run.getConsumableTemplate(VULNERARY_NAME);
    if (vulnerary) addToConsumables(unit, vulnerary);
  }
  if (unit.weapon && !canEquip(unit, unit.weapon)) {
    unit.weapon = unit.inventory.find((w) => canEquip(unit, w)) || null;
  }
  return serializeUnit(unit);
}

/** Create the two starting lords: the chosen commander + partner (default Edric + Sera). */
export function createInitialRoster(run, { includeVeteran = true } = {}) {
  const { lords } = run.gameData;
  const me = run.metaEffects;
  if (includeVeteran) run._trackRecruitNameUse('Paladin', 'Gaspar');

  // Resolve the starting pair; unknown lord names heal to the default pair.
  const [commanderDef, partnerDef] = resolveStartingLordDefs(me, lords);

  const commanderUnit = run._buildStartingLord(commanderDef, { isCommander: true });
  const partnerUnit = run._buildStartingLord(partnerDef, { isCommander: false });
  const startingLordUnits = [commanderUnit, partnerUnit];

  // Meta weapon-art spawns for starting weapons (Iron/Steel + Art Adept extra slot).
  run._assignMetaWeaponArtsToStartingWeapons(startingLordUnits);

  // Apply weapon forges (unique stats via shuffle) to all lords' combat weapons
  const forgeLevels = me?.startingWeaponForge || 0;
  if (forgeLevels > 0) {
    const FORGE_STATS = ['might', 'crit', 'hit', 'weight'];
    // Honed Blades rolls from the run seed: the same run always gets the same forges.
    const forgeRng = Number.isFinite(run.runSeed)
      ? createSeededRng(eclipseHash(`honed-blades:${run.runSeed >>> 0}`))
      : Math.random;
    for (const unit of startingLordUnits) {
      for (const w of unit.inventory) {
        if (w.type === 'Staff') continue;
        // Fisher-Yates shuffle to pick unique stats (max forgeLevels is 3, FORGE_STATS has 4)
        const shuffled = [...FORGE_STATS];
        for (let i = shuffled.length - 1; i > 0; i--) {
          const j = Math.floor(forgeRng() * (i + 1));
          [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
        }
        const forgeCount = Math.min(forgeLevels, shuffled.length);
        let completed = 0;
        for (const stat of shuffled) {
          if (completed >= forgeCount) break;
          if (applyForge(w, stat)?.success) completed++;
        }
      }
    }
  }

  // Starting reclass seal from meta upgrade
  if (me?.startingReclassSeal) {
    const reclassSeal = run.gameData?.consumables?.find((c) => c.name === 'Infantry Seal');
    if (reclassSeal) run.addToConvoy(reclassSeal);
  }

  // Starting skills from meta skill assignments (keyed by lord name, so
  // assignments for non-selected lords persist harmlessly)
  const skillAssignments = me?.startingSkills || {};
  for (const unit of startingLordUnits) {
    const assigned = skillAssignments[unit.name] || [];
    for (const skillId of assigned) {
      if (!unit.skills.includes(skillId) && !slotsFullFor(unit, skillId, run.gameData?.skills)) {
        unit.skills.push(skillId);
      }
    }
  }

  const roster = startingLordUnits.map((unit) => serializeUnit(unit));
  if (includeVeteran) {
    const veteran = createVeteranKnight(run.gameData, {
      difficultyId: run.difficultyId,
      metaGrowthBonuses: me?.growthBonuses,
      growthMultiplier: run._getGrowthBonusMultiplier(),
    });
    if (veteran) roster.push(serializeUnit(veteran));
  }
  const extraStarterTier = Math.max(0, Math.trunc(Number(me?.extraStartingUnitTier) || 0));
  if (extraStarterTier > 0) {
    const classPool = run._resolveExtraStarterClassPoolByTier(extraStarterTier);
    if (classPool.length > 0) {
      const className = classPool[Math.floor(Math.random() * classPool.length)];
      const extraStarter = run._createExtraStartingUnit(className);
      if (extraStarter) roster.push(extraStarter);
    }
  }

  return roster;
}

/** Apply lord meta-progression bonuses (stat + growth) to a lord unit. */
export function applyLordMetaBonuses(run, unit) {
  if (run.metaEffects?.lordStatBonuses) {
    for (const [stat, bonus] of Object.entries(run.metaEffects.lordStatBonuses)) {
      unit.stats[stat] = (unit.stats[stat] || 0) + bonus;
      if (stat === 'HP') unit.currentHP += bonus;
    }
  }
  if (run.metaEffects?.lordGrowthBonuses) {
    const mult = run._getGrowthBonusMultiplier();
    for (const [stat, bonus] of Object.entries(run.metaEffects.lordGrowthBonuses)) {
      unit.growths[stat] = (unit.growths[stat] || 0) + Math.round(bonus * mult);
    }
  }
}
