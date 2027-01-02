import { readFileSync } from 'node:fs';
import path from 'node:path';
import { DIFFICULTY_IDS } from '../src/engine/DifficultyEngine.js';
import { getWeaponArtTier2Effects } from '../src/engine/WeaponArtSystem.js';
import { validateAccessorySkillData } from '../src/engine/AccessorySkills.js';
import { validateCarryPools } from '../src/engine/EnemyCarry.js';
import { validateChestPools } from '../src/engine/ChestSystem.js';
import { validateHiddenShops } from '../src/engine/HiddenShop.js';
import { validateVillageGifts } from '../src/engine/VillageKinds.js';
import { ENEMY_ONLY_CLASS_NAMES } from '../src/engine/UnitManager.js';
import { ENTITY_WEAPON_NAMES } from '../src/utils/constants.js';
import {
  EPIC_TIER,
  bossActOf,
  validateWeaponRules,
  weaponRules,
} from '../src/engine/EpicWeapons.js';

const DATA_DIR = path.resolve('data');

function readJson(fileName) {
  return JSON.parse(readFileSync(path.join(DATA_DIR, fileName), 'utf-8'));
}

function toStringArray(value) {
  if (typeof value === 'string' && value.trim()) return [value.trim()];
  if (!Array.isArray(value)) return [];
  return value.filter((entry) => typeof entry === 'string' && entry.trim());
}

function toSetByName(entries) {
  return new Set(
    (Array.isArray(entries) ? entries : [])
      .map((entry) => entry?.name)
      .filter((name) => typeof name === 'string' && name),
  );
}

/**
 * An act boss's ground and soldiers (enemies.json `bosses.<act>`, engine/ActBoss.js): each of his
 * maps is a seize map of his act, each class he leans on is one the act fields, and an act's
 * bosses all say where they fight or none does.
 */
function actBossErrors(enemiesData, mapTemplates) {
  const errors = [];
  for (const [act, bosses] of Object.entries(enemiesData?.bosses || {})) {
    const pool = enemiesData.pools?.[act] || {};
    const fielded = [...toStringArray(pool.base), ...toStringArray(pool.promoted)];
    const named = bosses.filter((boss) => boss.usualMaps).length;
    if (named && named < bosses.length)
      errors.push(`enemies.json:bosses.${act}: some bosses list usualMaps and some do not`);
    for (const boss of bosses) {
      const at = `enemies.json:bosses.${act} "${boss.name}"`;
      for (const id of boss.usualMaps || []) {
        const map = (mapTemplates?.seize || []).find((t) => t.id === id);
        if (!map) errors.push(`${at}.usualMaps: no seize map "${id}"`);
        else if (map.enabled === false || (map.acts && !map.acts.includes(act)))
          errors.push(`${at}.usualMaps: "${id}" is not drawn in ${act}`);
      }
      for (const className of Object.keys(boss.soldierWeights || {}))
        if (!fielded.includes(className))
          errors.push(`${at}.soldierWeights: ${act} never fields a ${className}`);
    }
  }
  return errors;
}

export function validateCrossReferences(datasets = null) {
  const errors = [];

  const classes = datasets?.classes ?? readJson('classes.json');
  const skills = datasets?.skills ?? readJson('skills.json');
  const weapons = datasets?.weapons ?? readJson('weapons.json');
  const weaponArtsData = datasets?.weaponArts ?? readJson('weaponArts.json');
  const lootTables = datasets?.lootTables ?? readJson('lootTables.json');
  const accessories = datasets?.accessories ?? readJson('accessories.json');
  const consumables = datasets?.consumables ?? readJson('consumables.json');
  const lords = datasets?.lords ?? readJson('lords.json');
  const specialChars = datasets?.specialChars ?? (datasets ? [] : readJson('specialChars.json'));
  const recruits = datasets?.recruits ?? readJson('recruits.json');
  const deedsData = datasets?.deeds ?? readJson('deeds.json');
  const terrain = datasets?.terrain ?? readJson('terrain.json');
  const enemiesData = datasets?.enemies ?? readJson('enemies.json');
  const mapTemplates = datasets?.mapTemplates ?? readJson('mapTemplates.json');

  const classByName = new Map(
    (Array.isArray(classes) ? classes : [])
      .filter((entry) => typeof entry?.name === 'string')
      .map((entry) => [entry.name, entry]),
  );
  const classNames = new Set(classByName.keys());
  const skillIds = new Set(
    (Array.isArray(skills) ? skills : [])
      .map((entry) => entry?.id)
      .filter((id) => typeof id === 'string' && id),
  );
  const weaponNames = toSetByName(weapons);
  const accessoryNames = toSetByName(accessories);
  const retiredAccessoryNames = new Set(
    (Array.isArray(accessories) ? accessories : [])
      .filter((a) => a?.retired === true)
      .map((a) => a.name),
  );
  const consumableNames = toSetByName(consumables);
  const weaponArtIds = new Set(
    (Array.isArray(weaponArtsData?.arts) ? weaponArtsData.arts : [])
      .map((entry) => entry?.id)
      .filter((id) => typeof id === 'string' && id),
  );

  for (const cls of Array.isArray(classes) ? classes : []) {
    for (const learnable of Array.isArray(cls?.learnableSkills) ? cls.learnableSkills : []) {
      if (!skillIds.has(learnable?.skillId)) {
        errors.push(
          `classes.json:${cls.name}.learnableSkills references unknown skillId "${learnable?.skillId}"`,
        );
      }
    }

    const promotesTo = toStringArray(cls?.promotesTo);
    for (const targetName of promotesTo) {
      if (!classNames.has(targetName)) {
        errors.push(`classes.json:${cls.name}.promotesTo references unknown class "${targetName}"`);
      }
    }

    if (typeof cls?.promotesFrom === 'string' && cls.promotesFrom) {
      if (!classNames.has(cls.promotesFrom)) {
        errors.push(
          `classes.json:${cls.name}.promotesFrom references unknown class "${cls.promotesFrom}"`,
        );
      }
    }
  }

  const specialIds = new Set();
  for (const unit of specialChars) {
    if (specialIds.has(unit.id)) errors.push(`specialChars.json: duplicate id "${unit.id}"`);
    specialIds.add(unit.id);
    for (const name of [unit.class, unit.baseClass]) {
      if (!classNames.has(name))
        errors.push(`specialChars.json:${unit.id} references unknown class "${name}"`);
    }
    for (const id of unit.skills) {
      if (!skillIds.has(id))
        errors.push(`specialChars.json:${unit.id} references unknown skill "${id}"`);
    }
    for (const name of unit.weapons) {
      if (!weaponNames.has(name))
        errors.push(`specialChars.json:${unit.id} references unknown weapon "${name}"`);
    }
  }

  for (const weapon of Array.isArray(weapons) ? weapons : []) {
    if (weapon?.skillId && !skillIds.has(weapon.skillId)) {
      errors.push(
        `weapons.json:${weapon.name}.skillId references unknown skill "${weapon.skillId}"`,
      );
    }
    for (const artId of Array.isArray(weapon?.weaponArtIds) ? weapon.weaponArtIds : []) {
      if (!weaponArtIds.has(artId)) {
        errors.push(`weapons.json:${weapon.name}.weaponArtIds references unknown art "${artId}"`);
      }
    }
    // One source per bound art, in the same order (WeaponArtSystem pairs them by index).
    if (weapon?.weaponArtSources !== undefined) {
      const ids = Array.isArray(weapon.weaponArtIds) ? weapon.weaponArtIds.length : 0;
      const sources = Array.isArray(weapon.weaponArtSources) ? weapon.weaponArtSources.length : -1;
      if (sources !== ids)
        errors.push(
          `weapons.json:${weapon.name}.weaponArtSources has ${Math.max(0, sources)} entries for ${ids} weaponArtIds`,
        );
    }
  }

  for (const [actId, table] of Object.entries(lootTables || {})) {
    for (const weaponPoolKey of ['weapons', 'skillScroll', 'weaponArtScroll', 'legendaryWeapon']) {
      for (const itemName of Array.isArray(table?.[weaponPoolKey]) ? table[weaponPoolKey] : []) {
        if (!weaponNames.has(itemName)) {
          errors.push(
            `lootTables.json:${actId}.${weaponPoolKey} references unknown weapon "${itemName}"`,
          );
        }
      }
    }

    for (const consumablePoolKey of ['healing', 'statBooster', 'promotion']) {
      for (const itemName of Array.isArray(table?.[consumablePoolKey])
        ? table[consumablePoolKey]
        : []) {
        if (!consumableNames.has(itemName)) {
          errors.push(
            `lootTables.json:${actId}.${consumablePoolKey} references unknown consumable "${itemName}"`,
          );
        }
      }
    }

    for (const itemName of Array.isArray(table?.accessories) ? table.accessories : []) {
      if (!accessoryNames.has(itemName)) {
        errors.push(
          `lootTables.json:${actId}.accessories references unknown accessory "${itemName}"`,
        );
      }
      // A retired accessory (accessories.json `retired`) is kept only for the copies already
      // owned: every drop, shop, event and gift draws from these lists, so it is never in one.
      if (retiredAccessoryNames.has(itemName)) {
        errors.push(`lootTables.json:${actId}.accessories lists retired accessory "${itemName}"`);
      }
    }
  }

  for (const lord of Array.isArray(lords) ? lords : []) {
    if (!classNames.has(lord?.class)) {
      errors.push(`lords.json:${lord?.name}.class references unknown class "${lord?.class}"`);
    }
    if (!classNames.has(lord?.promotedClass)) {
      errors.push(
        `lords.json:${lord?.name}.promotedClass references unknown class "${lord?.promotedClass}"`,
      );
    }
    // A promotion's gift is that lord's own personal weapon, never another's or a drop.
    if (
      lord?.promotionGift !== undefined &&
      weapons.find((w) => w?.name === lord.promotionGift)?.signatureOf !== lord.name
    )
      errors.push(
        `lords.json:${lord.name}.promotionGift "${lord.promotionGift}" is not their personal weapon`,
      );
  }

  // Personal weapons (signatureOf): one per lord, a type the lord starts able to
  // wield, and never in a loot table (shops stock from the same tables).
  const lordByName = new Map(
    (Array.isArray(lords) ? lords : []).filter((l) => l?.name).map((l) => [l.name, l]),
  );
  const PROFICIENCY_WORD = {
    Sword: 'Swords',
    Lance: 'Lances',
    Axe: 'Axes',
    Bow: 'Bows',
    Tome: 'Tomes',
    Light: 'Light',
  };
  const signatureNames = new Set();
  const signatureOwners = new Set();
  for (const weapon of Array.isArray(weapons) ? weapons : []) {
    if (weapon?.signatureOf === undefined) continue;
    signatureNames.add(weapon.name);
    const lord = lordByName.get(weapon.signatureOf);
    if (!lord) {
      errors.push(
        `weapons.json:${weapon.name}.signatureOf references unknown lord "${weapon.signatureOf}"`,
      );
      continue;
    }
    if (signatureOwners.has(lord.name)) {
      errors.push(`weapons.json: lord "${lord.name}" has more than one signature weapon`);
    }
    signatureOwners.add(lord.name);
    const word = PROFICIENCY_WORD[weapon.type];
    if (!word || !String(lord.weapon || '').includes(word)) {
      errors.push(
        `weapons.json:${weapon.name} is ${lord.name}'s signature weapon but ${lord.name} cannot wield a ${weapon.type}`,
      );
    }
  }
  for (const [actId, table] of Object.entries(lootTables || {})) {
    for (const [poolKey, pool] of Object.entries(table || {})) {
      for (const entry of Array.isArray(pool) ? pool : []) {
        const itemName = typeof entry === 'string' ? entry : entry?.name;
        if (signatureNames.has(itemName)) {
          errors.push(
            `lootTables.json:${actId}.${poolKey} lists signature weapon "${itemName}" (personal weapons never drop or sell)`,
          );
        }
      }
    }
  }

  // Epic weapons (docs/specs/epic-weapons.md): every rule well formed, an effective rule's
  // classes real, a trophy's boss a real boss, and an Epic weapon listed only in a table's
  // `epicWeapons` (shops stock from `weapons`, so an Epic there would be sold), which in turn
  // holds only Epic weapons that are not trophies (a trophy joins the draw once its boss falls).
  const weaponByName = new Map(
    (Array.isArray(weapons) ? weapons : []).filter((w) => w?.name).map((w) => [w.name, w]),
  );
  for (const weapon of Array.isArray(weapons) ? weapons : []) {
    for (const problem of validateWeaponRules(weapon)) errors.push(`weapons.json:${problem}`);
    for (const rule of weaponRules(weapon)) {
      if (rule?.kind !== 'effective') continue;
      for (const className of Array.isArray(rule.classNames) ? rule.classNames : []) {
        if (!classNames.has(className))
          errors.push(
            `weapons.json:${weapon.name} is effective against unknown class "${className}"`,
          );
      }
    }
    if (weapon?.trophyOf !== undefined) {
      if (weapon.tier !== EPIC_TIER)
        errors.push(`weapons.json:${weapon.name}.trophyOf is only for Epic weapons`);
      if (!bossActOf(weapon.trophyOf, enemiesData))
        errors.push(
          `weapons.json:${weapon.name}.trophyOf references unknown boss "${weapon.trophyOf}"`,
        );
    }
    if (weapon?.tier === EPIC_TIER && !(weapon.price > 0))
      errors.push(`weapons.json:${weapon.name} is Epic and needs a price (it sells for gold)`);
  }
  for (const [actId, table] of Object.entries(lootTables || {})) {
    for (const [poolKey, pool] of Object.entries(table || {})) {
      if (!Array.isArray(pool)) continue;
      for (const entry of pool) {
        const itemName = typeof entry === 'string' ? entry : entry?.name;
        const weapon = weaponByName.get(itemName);
        if (poolKey === 'epicWeapons') {
          if (!weapon || weapon.tier !== EPIC_TIER)
            errors.push(
              `lootTables.json:${actId}.epicWeapons lists "${itemName}", not an Epic weapon`,
            );
          else if (weapon.trophyOf !== undefined)
            errors.push(
              `lootTables.json:${actId}.epicWeapons lists trophy "${itemName}" (it joins the draw once its boss falls)`,
            );
        } else if (weapon?.tier === EPIC_TIER) {
          errors.push(
            `lootTables.json:${actId}.${poolKey} lists Epic weapon "${itemName}" (Epic weapons belong in epicWeapons)`,
          );
        }
      }
    }
  }

  // Enemy-only gear (classes.json `enemyWeapon`: the Necromancer's Gravesong): a real
  // weapon the class can wield, priced 0 (shops skip it) and in no loot table.
  const enemyWeaponNames = new Set();
  for (const cls of Array.isArray(classes) ? classes : []) {
    if (cls?.enemyWeapon === undefined) continue;
    const weapon = (Array.isArray(weapons) ? weapons : []).find((w) => w?.name === cls.enemyWeapon);
    if (!weapon) {
      errors.push(
        `classes.json:${cls.name}.enemyWeapon references unknown weapon "${cls.enemyWeapon}"`,
      );
      continue;
    }
    enemyWeaponNames.add(weapon.name);
    if (weapon.price !== 0)
      errors.push(
        `weapons.json:${weapon.name} is ${cls.name}'s enemy-only weapon: its price must be 0`,
      );
    const word = PROFICIENCY_WORD[weapon.type];
    if (!word || !String(cls.weaponProficiencies || '').includes(word))
      errors.push(
        `classes.json:${cls.name}.enemyWeapon "${weapon.name}" is a ${weapon.type}, which ${cls.name} cannot wield`,
      );
  }
  // The Entity's own weapons are enemy-only too.
  for (const name of ENTITY_WEAPON_NAMES) enemyWeaponNames.add(name);
  // Every pool of every act, boss rewards and the carry pool included.
  const walkLootPools = (value, where) => {
    if (typeof value === 'string') {
      if (enemyWeaponNames.has(value))
        errors.push(
          `lootTables.json:${where} lists enemy-only weapon "${value}" (it never drops or sells)`,
        );
    } else if (Array.isArray(value)) {
      for (const entry of value) walkLootPools(entry?.item ?? entry?.name ?? entry, where);
    } else if (value && typeof value === 'object') {
      for (const [key, inner] of Object.entries(value)) walkLootPools(inner, `${where}.${key}`);
    }
  };
  for (const [actId, table] of Object.entries(lootTables || {})) walkLootPools(table, actId);

  for (const actId of ['act1', 'act2', 'act3', 'act4']) {
    for (const className of Array.isArray(recruits?.[actId]?.classPool)
      ? recruits[actId].classPool
      : []) {
      if (!classNames.has(className)) {
        errors.push(`recruits.json:${actId}.classPool references unknown class "${className}"`);
      }
      // A recruit (and a Colosseum mercenary, which draws from these pools) is a class a
      // player unit can hold: never an enemy-only one (Necromancer, Circle Adept, ...).
      if (ENEMY_ONLY_CLASS_NAMES.has(className)) {
        errors.push(
          `recruits.json:${actId}.classPool lists enemy-only class "${className}" (it can never be recruited)`,
        );
      }
    }
  }

  // Deeds: Oath skills exist; place phrases name real terrain; weapon
  // phrases name real weapon types (Dark is reserved for a future tome line).
  const terrainNames = toSetByName(terrain);
  const weaponTypes = new Set(
    (Array.isArray(weapons) ? weapons : []).map((w) => w?.type).filter(Boolean),
  );
  const deedIds = new Set();
  for (const deed of Array.isArray(deedsData?.deeds) ? deedsData.deeds : []) {
    if (deedIds.has(deed?.id)) errors.push(`deeds.json: duplicate deed id "${deed?.id}"`);
    deedIds.add(deed?.id);
    if (deed?.oathSkill && !skillIds.has(deed.oathSkill)) {
      errors.push(`deeds.json:${deed.id}.oathSkill references unknown skill "${deed.oathSkill}"`);
    }
  }
  for (const place of Object.keys(deedsData?.places || {})) {
    if (place !== 'default' && !terrainNames.has(place)) {
      errors.push(`deeds.json:places references unknown terrain "${place}"`);
    }
  }
  for (const type of Object.keys(deedsData?.weapons || {})) {
    if (type !== 'Dark' && !weaponTypes.has(type)) {
      errors.push(`deeds.json:weapons references unknown weapon type "${type}"`);
    }
  }

  // Area weapon arts (docs/specs/aoe-weapon-arts.md §3): the retired splash/pierce keys
  // are gone, and each area matches how its art is aimed.
  for (const art of Array.isArray(weaponArtsData?.arts) ? weaponArtsData.arts : []) {
    const where = `weaponArts.json:${art?.id}`;
    if (art?.effects?.aoeSplash) errors.push(`${where} uses retired effects.aoeSplash (use area)`);
    if ((art?.effects?.afterCombat || []).some((e) => e?.type === 'pierce_through'))
      errors.push(`${where} uses retired pierce_through (use area)`);
    for (const id of toStringArray(art?.legendaryWeaponIds)) {
      if (!weaponNames.has(id))
        errors.push(`${where}.legendaryWeaponIds references unknown weapon "${id}"`);
    }
    // Galeforce (killMove): a refresh, player-only (the enemy turn has no refresh).
    if (art?.effects?.killMove !== undefined) {
      if (art.effects.killMove?.refresh !== true)
        errors.push(`${where}.effects.killMove must be { "refresh": true }`);
      const factions = toStringArray(art.allowedFactions);
      if (factions.length !== 1 || factions[0] !== 'player')
        errors.push(`${where} has a killMove: it must be player only`);
      // The turn limit is what stops a refreshed unit from refreshing again.
      if (!(Number.isInteger(art.perTurnLimit) && art.perTurnLimit >= 1))
        errors.push(`${where} has a killMove: it needs a perTurnLimit, or refreshes chain`);
    }
    // Override (docs/specs/phase3.md 3F): the push takes the foes a line hit, so it needs one.
    if (
      (art?.effects?.afterCombat || []).some(
        (e) => e?.type === 'move' && e?.mode === 'pushAreaVictims',
      ) &&
      (art?.area?.shape !== 'line' || art?.targeting === 'chosen_center')
    )
      errors.push(`${where} has a pushAreaVictims move: it needs a normal-attack line area`);
    // A dash runs on from the target it struck (legendary-arts-rework §4): a normal attack.
    if (
      (art?.effects?.afterCombat || []).some((e) => e?.type === 'move' && e?.mode === 'dash') &&
      art?.targeting === 'chosen_center'
    )
      errors.push(`${where} has a dash move: it needs a normal attack`);
    const area = art?.area;
    const chosenCenter = art?.targeting === 'chosen_center';
    if (chosenCenter && !area) errors.push(`${where} is chosen_center but has no area`);
    if (!area) continue;
    if (area.shape === 'line' && !(area.length >= 1))
      errors.push(`${where}.area is a line without a length`);
    if (area.shape === 'cone') {
      const rows = Array.isArray(area.rows) ? area.rows : [];
      if (!rows.length || rows.some((r) => !(Number.isInteger(r?.width) && r.width % 2 === 1)))
        errors.push(`${where}.area is a cone: it needs rows, each an odd width`);
    }
    if (area.shape === 'arc' && !(area.width >= 1))
      errors.push(`${where}.area is an arc without a width`);
    if (['radius', 'around_attacker'].includes(area.shape) && !(area.radius >= 1))
      errors.push(`${where}.area needs a radius`);
    // A cone or an arc is shaped by the target (legendary-arts-rework §1-2).
    if (['cone', 'arc'].includes(area.shape) && chosenCenter)
      errors.push(`${where}.area ${area.shape} reads the target: it can't be chosen_center`);
    if (area.leap !== undefined && (!chosenCenter || area.shape !== 'around_attacker'))
      errors.push(`${where}.area.leap needs a chosen_center around_attacker area`);
    // Threadbind's keys (docs/specs/threadbind.md) read an aimed tile, and its hold needs a
    // foe left standing.
    if ((area.hitRoll !== undefined || area.binds !== undefined) && !chosenCenter)
      errors.push(`${where}.area hitRoll/binds only apply to chosen_center arts`);
    if (area.binds !== undefined && area.nonLethal !== true)
      errors.push(`${where}.area.binds needs nonLethal: its burn never kills`);
    if (chosenCenter) {
      if (area.shape !== 'radius' && !(area.leap === true && area.shape === 'around_attacker'))
        errors.push(`${where} is chosen_center: its area must be a radius (or a leap)`);
      if (area.centerRange === undefined)
        errors.push(`${where} is chosen_center without centerRange`);
      const factions = toStringArray(art.allowedFactions);
      if (factions.length !== 1 || factions[0] !== 'player')
        errors.push(`${where} is chosen_center: the enemy AI cannot aim it (player only)`);
    } else if (area.centerRange !== undefined) {
      errors.push(`${where}.area.centerRange only applies to chosen_center arts`);
    }
  }

  // Elite area arts (enemies.json eliteAreaArts, EnemyAreaArts.js): a real rung, a
  // sane count, and each art one the AI can swing with that weapon type. Never a
  // knockback: no enemy art moves a unit.
  const eliteArts = enemiesData?.eliteAreaArts;
  if (eliteArts) {
    const where = 'enemies.json:eliteAreaArts';
    if (!DIFFICULTY_IDS.includes(eliteArts.minDifficulty))
      errors.push(`${where}.minDifficulty is not a difficulty id ("${eliteArts.minDifficulty}")`);
    const [min, max] = Array.isArray(eliteArts.count) ? eliteArts.count : [];
    if (!(Number.isInteger(min) && Number.isInteger(max) && min >= 1 && max >= min))
      errors.push(`${where}.count must be [min, max] with 1 <= min <= max`);
    const artsById = new Map(
      (Array.isArray(weaponArtsData?.arts) ? weaponArtsData.arts : []).map((a) => [a?.id, a]),
    );
    for (const [type, artId] of Object.entries(eliteArts.byWeaponType || {})) {
      const art = artsById.get(artId);
      const at = `${where}.byWeaponType.${type}`;
      if (!art) {
        errors.push(`${at} references unknown art "${artId}"`);
        continue;
      }
      const types = toStringArray(art.allowedTypes);
      if (!(types.length ? types : [art.weaponType]).includes(type))
        errors.push(`${at}: "${artId}" cannot be used with a ${type}`);
      if (!art.area || (art.targeting ?? 'normal_attack') !== 'normal_attack')
        errors.push(`${at}: "${artId}" is not an area art the AI can swing`);
      const factions = toStringArray(art.allowedFactions);
      if (factions.length && !factions.includes('enemy'))
        errors.push(`${at}: "${artId}" is not open to enemies`);
      if (art.aiEnabled === false) errors.push(`${at}: "${artId}" is off for the AI`);
      if (toStringArray(art.legendaryWeaponIds).length > 0)
        errors.push(`${at}: "${artId}" belongs to a legendary weapon`);
      if (getWeaponArtTier2Effects(art).postCombatMove.length > 0)
        errors.push(`${at}: "${artId}" moves units (no enemy knockback)`);
    }
  }

  errors.push(...actBossErrors(enemiesData, mapTemplates));

  // Accessory skills (docs/specs/phase3.md 3H): every pool skill exists and can be lent.
  errors.push(...validateAccessorySkillData({ lootTables, skills, accessories }));

  // Carried items (docs/specs/phase3.md 3G): every act's carry pool names real items.
  errors.push(...validateCarryPools({ lootTables, consumables, weapons }));
  errors.push(...validateChestPools({ lootTables, consumables, weapons, accessories }));
  errors.push(...validateHiddenShops({ lootTables, consumables, weapons, accessories }));
  errors.push(...validateVillageGifts({ lootTables, weapons, accessories }));

  return { valid: errors.length === 0, errors };
}
