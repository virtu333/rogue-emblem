import { isDifficultyAtLeast, recruitAffixesAllowed } from './DifficultyEngine.js';
import { hammerfallConfigFor } from './IronGuardian.js';
import { earlyEnemyAllowed } from './EarlyEnemyRules.js';
// MapGenerator.js — Procedural map generation from zone-based templates
// Pure functions, no Phaser dependency.

import {
  TERRAIN,
  DEPLOY_LIMITS,
  ENEMY_COUNT_OFFSET,
  SUNDER_ELIGIBLE_PROFS,
  POISON_ELIGIBLE_PROFS,
  STATUS_STAFF_ELIGIBLE_CLASSES,
  SIEGE_ELIGIBLE_CLASSES,
  ACT_BIOME_WEIGHTS,
  TOXIC_COVERAGE_BY_ACT,
  ENTITY_FOOTPRINT,
  filterClassPoolByDifficulty,
  DEFAULT_ENEMY_PROMOTED_SHARE,
} from '../utils/constants.js';
import { classAtMarkedStop } from './LieutenantSoldiers.js';
import { assignAffixesToEnemySpawns, assignSwornAffix } from './AffixEngine.js';
import { withHuntedWave } from './HuntedWave.js';
import { applyRiteBattleMods } from './RiteBattleMods.js';
import { sanitizeEntityKit } from './EntityKitConfig.js';
import { sanitizeLieutenantSight, sightHolderAmong } from './LieutenantSightConfig.js';
import { createSeededRng } from './ReinforcementScheduler.js';
import { assignEnemyAreaArts } from './EnemyAreaArts.js';
import { pickCaravanSpawnTile } from './CaravanSystem.js';
import { placeChest } from './ChestSystem.js';
import { placeHiddenShop } from './HiddenShop.js';
import { placeVillageKind } from './VillageKinds.js';
import { ballistaRangeForAct, createBallistaState } from './BallistaEngine.js';
import {
  pickVillageTile,
  calibrateBanditSpawn,
  pickBanditClass,
  buildBanditScriptedWave,
} from './VillageSystem.js';
import { createScopedLogger } from '../utils/logger.js';
import { buildRoutLadder, fogRoutFrontOnly, routLadderEdges } from './RoutLadder.js';
import { assignHolders, holdShareFor } from './HoldActivation.js';
import { bossSoldierWeights, classAtBossStop } from './BossSoldiers.js';
import { eliteCaptains, resolveSeatedBoss, seatedBossCandidates } from './SeatedBoss.js';
import { bossSpawnBonus } from './EnemySpawnStats.js';
import { BOSS_REF, legacyObjectiveKind, objectivesShapeErrors } from './BattleObjectives.js';
import { mapExtraNecromancer } from './Necromancy.js';
import { seizeParFloor } from './SeizeParFloor.js';
import { assignCasterGear, isPerBattleGearConfig } from './CasterGear.js';
import { assignEnemyCarry } from './EnemyCarry.js';
import { buildReinforcementTemplatePool } from './ReinforcementSpawns.js';
import { reinforcementMoveTypes } from './ReinforcementScheduler.js';
import { SET_PIECE_TEMPLATE_PREFIX, buildSetPieceBattle, findSetPiece } from './SetPieces.js';
import {
  applyTemplateGroupOrders,
  enemyGroupZones,
  groupEnemyWeights,
  isRescueTemplate,
  isTemplateDrawable,
  templateAllowsRow,
  templateCaptainGroups,
  isTemplateGroupSpawn,
  planGroupSlots,
  resolveTemplateLayout,
  templateExtraEnemies,
  templateSizeFor,
  playerSpawnZones,
  planPlayerSplit,
  interleaveSpawns,
  appointTemplateCaptains,
  templateCaptainObjectives,
  captainIndexOf,
  hasTemplateCaptain,
} from './TemplateLayout.js';
import { coverOpening, placeFormation } from './EnemyFormations.js';
import { isRescueBattle, pickPrisonerTile } from './RescueObjective.js';
import { isBackLineClass } from './EngagementScan.js';

const DEBUG_MAP_GEN = false;
const mapGenLog = createScopedLogger('MapGen', { debug: DEBUG_MAP_GEN });

/** The objectives the map templates are drawn for (mapTemplates.json's keys). */
const TEMPLATE_OBJECTIVES = Object.freeze(['rout', 'seize', 'escape']);

/** Extra layouts a caravan node may draw when the merchant finds no tile on the first. */
export const CARAVAN_PLACEMENT_ATTEMPTS = 8;

/**
 * The rung's Entity kit (battleParams.entityKit, RunManager.getBattleParams) as the locked
 * config's `entityKit`: only on a map that seats the Entity, so no other battle carries it.
 */
function entityKitConfig(params, enemySpawns) {
  const kit = sanitizeEntityKit(params?.entityKit);
  return kit && enemySpawns.some((spawn) => spawn?.isEntity) ? { entityKit: kit } : {};
}

/** What the kit writes on the Entity's own spawn (EnemySpawnGear.js puts it on the unit). */
function entityExtraHpSpawn(params) {
  const extraHp = sanitizeEntityKit(params?.entityKit)?.extraHp;
  return extraHp ? { extraHp } : {};
}

/** The Lieutenant's sight (battleParams.lieutenantSight), locked only on a map that seats whoever
 *  holds it: himself, or a marked stop's captain. */
function lieutenantSightConfig(params, enemySpawns) {
  const sight = sanitizeLieutenantSight(params?.lieutenantSight);
  return sight && sightHolderAmong(enemySpawns, sight) ? { lieutenantSight: sight } : {};
}

/**
 * Generate a full battle configuration from params + game data.
 *
 * A node that rolled a caravan (`params.hasCaravan`) promised one on the route map, so a
 * layout with no room for it is drawn again from the same RNG stream, up to
 * CARAVAN_PLACEMENT_ATTEMPTS layouts in all (same seed, same result; a first layout that
 * fits is returned untouched). Only a map that never fits comes back without a caravan.
 * @param {Object} params - { act, objective, sizeKey? (optional override), difficultyMod?, enemyCountBonus? }
 * @param {Object} deps - { terrain, classes, weapons, skills, mapSizes, mapTemplates, enemies }
 * @returns {Object} battleConfig
 */
export function generateBattle(params, deps) {
  const first = generateBattleLayout(params, deps);
  // A stop that holds a treasure chest puts it on the finished map (ChestSystem.js, on a stream
  // of its own: nothing else of the map moves but the soldiers posted to guard it).
  if (params?.hasChest) return placeChest(first, params, deps);
  if (params?.hasHiddenShop) return placeHiddenShop(first, params, deps);
  if (params?.villageKind) return placeVillageKind(first, params, deps);
  if (!params?.hasCaravan || first.caravanSpawn) return first;
  for (let attempt = 1; attempt < CARAVAN_PLACEMENT_ATTEMPTS; attempt++) {
    const retry = generateBattleLayout(params, deps);
    if (retry.caravanSpawn) return retry;
  }
  return first;
}

/** One layout, no caravan retry (generateBattle wraps it). */
export function generateBattleLayout(params, deps) {
  // An event's set piece (engine/SetPieces.js): an authored map in place of a template's.
  if (params?.setPiece) {
    if (findSetPiece(deps.setPieces, params.setPiece)) return generateSetPieceLayout(params, deps);
    // A save that names a set piece this build lacks (a newer client's) fights an ordinary map
    // rather than failing the battle's start, on an objective the templates have (else a rout).
    console.warn(`[MapGenerator] unknown set piece "${params.setPiece}"; using a template map`);
    if (!TEMPLATE_OBJECTIVES.includes(params.objective)) params = { ...params, objective: 'rout' };
  }
  const {
    act = 'act1',
    objective = 'rout',
    difficultyMod = 1.0,
    enemyCountBonus = 0,
    isRecruitBattle = false,
    deployCount,
    levelRange,
    row,
    isBoss,
    templateId: preAssignedTemplateId,
    firstBattleFightersOnly = false,
    usedRecruitNames = {},
    enemyPoisonChance = 0,
    statusStaffConfig = null,
    siegeWeaponConfig = null,
    isAmbush = false,
    enemyLevelBonus = 0,
    enemyCountBase = 0,
  } = params;
  const { terrain, mapSizes, mapTemplates, enemies, recruits, classes, weapons } = deps;

  // 1. Pick map size (may be overridden by template fixedSize below)
  let sizeEntry = pickMapSize(act, mapSizes);
  let [cols, rows] = sizeEntry.mapSize.split('x').map(Number);

  // 2. Pick template (use pre-assigned templateId if available)
  const preAssignedTemplate = preAssignedTemplateId
    ? findTemplateById(preAssignedTemplateId, mapTemplates)
    : null;
  const preAssignedAllowed =
    preAssignedTemplate &&
    isTemplateAllowedForAct(preAssignedTemplate, act) &&
    isTemplateAllowedForObjective(preAssignedTemplate, objective, mapTemplates);
  // Only roll biome when we need to pick a fresh template (preserves RNG for seeded pre-assigned paths)
  const pickedTemplate =
    preAssignedTemplateId && preAssignedAllowed
      ? preAssignedTemplate
      : pickTemplate(objective, mapTemplates, act, {
          isBoss,
          biome: rollBiome(act),
          row,
          rescue: isRescueBattle(params),
          recruit: isRecruitBattle,
        });
  if (!pickedTemplate) {
    throw new Error(`No valid map template found for objective "${objective}" in act "${act}"`);
  }
  // This battle's shape of the template (TemplateLayout.js): its choices taken and maybe
  // mirrored. A template with neither comes back as it is, with no draw.
  const { template, layout: templateLayout } = resolveTemplateLayout(pickedTemplate);

  // Override map size if template has fixedSize, or its own size for this act (TemplateLayout)
  const templateSize = template.fixedSize || templateSizeFor(template, act);
  if (templateSize) {
    const [fc, fr] = templateSize;
    sizeEntry = { mapSize: `${fc}x${fr}`, tiles: fc * fr };
    cols = fc;
    rows = fr;
  }

  // 3. Generate terrain
  const mapLayout = generateTerrain(template, cols, rows, terrain);
  applyStructures(mapLayout, template.structures, cols, rows, terrain);
  const resolvedHybridAnchors = resolveHybridAnchors(template.hybridArena, cols, rows);
  applyHybridArenaOverlay(mapLayout, template.hybridArena, cols, rows, terrain);

  // 4. Place features (Throne for Seize, Ballista for Nightfall/Black Sun from Act 2)
  let thronePos = null;
  const ballistas = [];
  const diffMode = params.difficultyId || 'normal';
  // Ballistas are Nightfall/Black Sun only, and never in Act 1: a range-5 bolt every
  // enemy phase against two level-1 lords was the opening map's hardest threat.
  // Their reach grows by act (BallistaEngine.ballistaRangeForAct).
  const ballistasAllowed =
    isDifficultyAtLeast(diffMode, 'hard') && (params.act || 'act1') !== 'act1';
  if (template.features) {
    for (const feat of template.features) {
      if (feat.type === 'Ballista' && !ballistasAllowed) continue;
      const pos = resolveFeaturePosition(feat.position, cols, rows, template);
      const idx = terrainNameToIndex(feat.type || feat.terrain, terrain);
      if (idx !== -1) {
        mapLayout[pos.row][pos.col] = idx;
        if (feat.type === 'Throne') thronePos = pos;
        if (feat.type === 'Ballista') {
          ballistas.push(createBallistaState(pos.col, pos.row, ballistaRangeForAct(act)));
        }
      }
    }
  }

  const toxicTiles = applyToxicOverlay({
    mapLayout,
    template,
    cols,
    rows,
    terrainData: terrain,
    act,
    thronePos,
  });

  // 5. Player spawns
  const spawnCount = deployCount || DEPLOY_LIMITS[act]?.max || 4;
  const biome = template.biome || null;
  // A split start (two playerSpawn zones, TemplateLayout.js) deploys in two groups.
  const { playerSpawns, playerGroupStarts } = placePlayerSpawns(
    mapLayout,
    template,
    cols,
    rows,
    terrain,
    spawnCount,
    biome,
  );
  // Fail loudly (never throw) when the playerSpawn zone is too small to fit the
  // requested deploy count even after the force-passable fallback. The fuzz
  // test asserts this never fires on shipped data.
  if (playerSpawns.length < spawnCount) {
    const zone = template.zones.find((z) => z.role === 'playerSpawn');
    console.warn(
      `[MapGenerator] Template "${template.id}" playerSpawn zone yielded ` +
        `${playerSpawns.length}/${spawnCount} spawns` +
        (zone ? ` (zone rect ${JSON.stringify(zone.rect)}, map ${cols}x${rows})` : ' (no zone)'),
    );
  }

  // 6. Enemy composition
  const basePool = enemies.pools[act];
  const classGate = { act, difficulty: deps.difficulty };
  const filteredPool = {
    ...basePool,
    base: filterClassPoolByDifficulty(basePool.base || [], diffMode, classGate).filter((name) =>
      earlyEnemyAllowed(name, params),
    ),
    promoted: filterClassPoolByDifficulty(basePool.promoted || [], diffMode, classGate).filter(
      (name) => earlyEnemyAllowed(name, params),
    ),
  };
  const pool = firstBattleFightersOnly
    ? { ...filteredPool, base: ['Fighter'], promoted: [] }
    : filteredPool;
  const rolledEnemyCount = rollEnemyCount({
    deployCount: spawnCount,
    deployCountCap: params.act1EnemyCountDeployCap ?? (diffMode === 'normal' ? 3 : 0),
    act,
    row,
    isBoss,
    tiles: sizeEntry.tiles,
    densityCap: enemies.enemyCountByTiles,
    enemyCountBonus,
    enemyCountBase,
    isAmbush,
  });
  const recruitBonus = isRecruitBattle
    ? Math.max(0, Math.trunc(params.recruitEnemyCountBonus ?? (diffMode === 'normal' ? 1 : 2)))
    : 0;
  const densityCap = getEnemyDensityCapByTiles(sizeEntry.tiles, enemies.enemyCountByTiles);
  // A dense shape (Corner Camp's raiders) adds its own foes, under the same cap; never on a
  // village ambush, whose lighter cap (rollEnemyCount) holds whatever the shape.
  const extraEnemies = isAmbush ? 0 : templateExtraEnemies(template);
  const enemyCount = Math.min(rolledEnemyCount + recruitBonus + extraEnemies, densityCap);
  // Apply difficulty-driven level bonus (supports positive and negative offsets)
  const baseLevelRange = levelRange || pool.levelRange;
  const adjustedLevelRange =
    enemyLevelBonus !== 0
      ? [
          Math.max(1, baseLevelRange[0] + enemyLevelBonus),
          Math.max(1, baseLevelRange[1] + enemyLevelBonus),
        ]
      : baseLevelRange;
  let enemySpawns = generateEnemies(
    mapLayout,
    template,
    cols,
    rows,
    terrain,
    pool,
    enemyCount,
    objective,
    act,
    {
      ...enemies.bosses,
      // The seat's candidates (SeatedBoss.js): the act's bosses, or an elite node's captains.
      [act]: seatedBossCandidates(params, { enemies, classes, levelRange: adjustedLevelRange }),
    },
    thronePos,
    adjustedLevelRange,
    classes,
    {
      enemyPoisonChance,
      statusStaffConfig,
      siegeWeaponConfig,
      difficultyId: params.difficultyId,
      // The boss seat (SeatedBoss.resolveSeatedBoss): level with the rung's bonus (none for an
      // elite captain), Revival Stones by kind (difficulty.json `revivalStones`, written on the
      // spawn so a locked map keeps them), and `bossName` seating a boss by name.
      seatParams: params,
      enemies,
      // A formation faces the army (EnemyFormations.js) and the opening is read from its start.
      playerSpawns,
    },
  );
  // A captains map (TemplateLayout.js): each captain group's strongest foe is named its captain
  // before dressing (an authored foe never carries), and the map becomes a defeat of the
  // captains, its family the rout it was drawn for. No draw; never a boss's map.
  const captainGroups = templateCaptainGroups(template);
  const captainObjectives =
    objective === 'rout' && !isBoss
      ? templateCaptainObjectives(
          appointTemplateCaptains(enemySpawns, captainGroups, {
            act,
            levelTop: adjustedLevelRange[1],
          }),
          captainGroups,
        )
      : null;
  enemySpawns = dressEnemySpawns(enemySpawns, { params, deps, act, templateId: template?.id });

  // 7. NPC spawn for recruit battles
  let npcSpawn = null;
  // A rescue (RescueObjective.js): the recruit is held beside the captor, the map's one captain.
  const rescueCaptor =
    isRescueBattle(params) && captainObjectives
      ? enemySpawns.find((s) => s.authoredId === captainObjectives.primary[0].targets[0]) || null
      : null;
  if (isRecruitBattle && recruits && (recruits[act] || recruits.namePool)) {
    // If recruits.namePool exists, we're using the new structure.
    const pool = recruits[act] ? { ...recruits[act], namePool: recruits.namePool } : null;
    if (pool) {
      npcSpawn = generateNPCSpawn(
        mapLayout,
        cols,
        rows,
        terrain,
        playerSpawns,
        enemySpawns,
        pool,
        template,
        classes,
        deps.weapons,
        usedRecruitNames,
        biome,
        params.recruitPreview || null,
        params.reservedRecruitNames,
        rescueCaptor,
      );
    }
  }

  const rescue = Boolean(npcSpawn && rescueCaptor);

  // 7b. Recruit guardian elite for Hard/Lunatic (a rescue's captor and guards stand for theirs)
  if (
    npcSpawn &&
    !rescue &&
    params.recruitGuardianChance > 0 &&
    Math.random() < params.recruitGuardianChance
  ) {
    const guardianPool = enemies.recruitGuardians?.[act];
    if (guardianPool?.length > 0 && enemySpawns.length < densityCap) {
      const guardianDef = guardianPool[Math.floor(Math.random() * guardianPool.length)];
      const guardianMoveType =
        classes?.find((c) => c.name === guardianDef.className)?.moveType || 'Infantry';
      const occupied = new Set([
        ...playerSpawns.map((s) => `${s.col},${s.row}`),
        ...enemySpawns.map((s) => `${s.col},${s.row}`),
        `${npcSpawn.col},${npcSpawn.row}`,
      ]);
      const guardianPos = findAdjacentPassableTile(
        mapLayout,
        cols,
        rows,
        terrain,
        npcSpawn,
        occupied,
        guardianMoveType,
      );
      if (guardianPos) {
        enemySpawns.push({
          className: guardianDef.className,
          level: guardianDef.level,
          col: guardianPos.col,
          row: guardianPos.row,
          isRecruitGuardian: true,
          name: guardianDef.name,
          guardianClampPos: { col: npcSpawn.col, row: npcSpawn.row },
        });
      }
    }
  }

  // 7d. Merchant Caravan spawn tile (rolled earlier into params.hasCaravan at
  // node-generation time; here we just resolve a concrete open tile, same
  // deferred-placement pattern as npcSpawn above).
  let caravanSpawn = null;
  if (params.hasCaravan) {
    caravanSpawn = pickCaravanSpawnTile(mapLayout, cols, rows, terrain, playerSpawns, enemySpawns);
  }

  // 7e. Village tile (rolled earlier into params.hasVillage at node-generation
  // time, mutually exclusive with hasCaravan). Resolve a neutral-band tile and
  // write the Village terrain now, so ensureReachability below can guarantee a
  // path to it; the bandit squad is calibrated after reachability (it needs
  // real path distances).
  let villageTile = null;
  if (params.hasVillage) {
    villageTile = pickVillageTile(mapLayout, cols, rows, terrain, playerSpawns, enemySpawns);
    if (villageTile) {
      mapLayout[villageTile.row][villageTile.col] = TERRAIN.Village;
    }
  }

  // 7c. Escape squares for the Escape objective
  let escapeTiles = null;
  if (objective === 'escape') {
    // Block exits from landing under any starting unit — an enemy spawned on
    // an exit hides the marker and blocks it until it moves or dies.
    escapeTiles = placeEscapeTiles(
      mapLayout,
      template,
      cols,
      rows,
      terrain,
      { player: playerSpawns || [], enemy: enemySpawns || [] },
      biome,
    );
    if (!escapeTiles || escapeTiles.length === 0) {
      throw new Error(`Escape template "${template.id}" produced no escape tiles`);
    }
  }

  // 8. Ensure reachability from player spawn to all enemies + throne + NPC + exits
  const reachTargets = [...enemySpawns];
  // A split start's second group walks to the same fight (and the first group to it).
  reachTargets.push(...playerGroupStarts.slice(1));
  if (npcSpawn) reachTargets.push(npcSpawn);
  if (caravanSpawn) reachTargets.push(caravanSpawn);
  if (villageTile) reachTargets.push(villageTile);
  if (escapeTiles) reachTargets.push(...escapeTiles);
  ensureReachability(
    mapLayout,
    cols,
    rows,
    terrain,
    playerSpawns[0],
    reachTargets,
    thronePos,
    biome,
  );

  // Ensure bridges if river template
  if (template.minBridges || template.minBridgesByAct) {
    let bridgeCount = template.minBridges || 2;
    const actOverride = template.minBridgesByAct?.[act];
    if (actOverride != null) {
      bridgeCount = Array.isArray(actOverride)
        ? actOverride[0] + Math.floor(Math.random() * (actOverride[1] - actOverride[0] + 1))
        : actOverride;
    }
    ensureBridges(mapLayout, cols, rows, terrain, bridgeCount);
  }

  ensureCavalryAdvanceGuarantees({
    mapLayout,
    cols,
    rows,
    terrainData: terrain,
    playerSpawns,
    enemySpawns,
    npcSpawn,
    objective,
    thronePos,
    escapeTiles,
    biome,
  });

  const reinforcementConfig = cloneReinforcementConfig(template, {
    allowAffixes:
      params.allowEnemyAffixes !== false && recruitAffixesAllowed(params, deps.difficulty),
    act,
    difficultyId: params.difficultyId || 'normal',
  });
  const hybridConfig = cloneHybridConfig(template, resolvedHybridAnchors);

  // Village bandit squad: race-calibrated edge spawns (path distances are only
  // meaningful after ensureReachability/ensureBridges above), delivered as a
  // turn-1 scripted reinforcement wave so aiMode/aiTargetTile ride the
  // existing ReinforcementScheduler scriptedWaves path. When calibration finds
  // no viable spawn, the village simply goes uncontested (player's benefit).
  if (villageTile) {
    const banditCalibration = calibrateBanditSpawn({
      mapLayout,
      cols,
      rows,
      terrainData: terrain,
      villageTile,
      playerSpawns,
      enemySpawns,
    });
    const banditWave = buildBanditScriptedWave({
      spawnTiles: banditCalibration.spawns,
      className: pickBanditClass(pool, classes),
      level: adjustedLevelRange[0],
      villageTile,
    });
    if (banditWave) {
      if (!reinforcementConfig.reinforcements) reinforcementConfig.reinforcements = {};
      const r = reinforcementConfig.reinforcements;
      r.scriptedWaves = [...(Array.isArray(r.scriptedWaves) ? r.scriptedWaves : []), banditWave];
    }
  }

  // Dusk and harder: part of a seize or escape garrison holds its ground until its pack
  // is disturbed (engine/HoldActivation.js); holds replace the seize guard roll. No RNG:
  // holders are the enemies nearest the objective, so the map is drawn as before. A
  // template's own groups (TemplateLayout.js) keep their orders and are left out.
  assignHolders({
    spawns: enemySpawns.filter((s) => !isTemplateGroupSpawn(s)),
    objective,
    share: holdShareFor(params.holdShare, objective),
    thronePos,
    escapeTiles,
    playerSpawns,
    mapLayout,
  });

  // Dusk/Nightfall/Black Sun rout ladder (engine/RoutLadder.js, docs/specs/dusk-pressure.md): it
  // replaces the template's procedural waves and stacks on scripted ones (the village's
  // bandits). Written into the config here, so a locked map keeps its ladder.
  const ladder =
    objective === 'rout' && template.ladder !== false && params.routLadder
      ? buildRoutLadder({
          routLadder: params.routLadder,
          act,
          playerSpawns,
          enemySpawns,
          mapLayout,
          terrain,
          moveTypes: reinforcementMoveTypes(
            buildReinforcementTemplatePool({
              battleConfig: { enemySpawns },
              battleParams: params,
              gameData: deps,
            }),
            classes,
          ),
        })
      : null;
  if (ladder) {
    reinforcementConfig.reinforcements = {
      ...(reinforcementConfig.reinforcements || {}),
      waves: [],
      ladder,
    };
  }
  finishReinforcements(reinforcementConfig, params, {
    isBoss,
    cols,
    rows,
    playerSpawns,
    enemySpawns,
  });
  applyFogRoutFront(reinforcementConfig, params, objective, { playerSpawns, enemySpawns, cols });
  // The Rite's tier on a finale (RiteBattleMods.js): after every draw, so the map is the same.
  const rite = applyRiteBattleMods({
    params,
    enemySpawns,
    reinforcementConfig,
    mapLayout,
    cols,
    rows,
    playerSpawns,
    terrain,
    classes,
    levelRange: adjustedLevelRange,
  });
  enemySpawns = rite.enemySpawns;

  const battleConfig = {
    mapLayout,
    cols,
    rows,
    objective,
    // A captains map's model (BattleObjectives.js), locked with the map; `objective` is its family.
    ...(captainObjectives ? { objectives: captainObjectives } : {}),
    // A rescue also waits for its prisoner (RescueObjective.js).
    ...(rescue ? { rescue: true } : {}),
    biome: template.biome || null,
    playerSpawns: npcSpawn
      ? orderSpawnsTowardTarget(mapLayout, cols, rows, terrain, playerSpawns, npcSpawn)
      : playerSpawns,
    enemySpawns,
    // The Entity's kit (EntityKitConfig.js), locked with the map that seats it.
    ...entityKitConfig(params, enemySpawns),
    // The Iron Guardian's slam (IronGuardian.js): flagged on a map that fields one.
    ...hammerfallConfigFor(enemySpawns, classes),
    ...lieutenantSightConfig(params, enemySpawns),
    npcSpawn,
    caravanSpawn: caravanSpawn || undefined,
    villageTile: villageTile || undefined,
    thronePos,
    escapeTiles: escapeTiles || undefined,
    ballistas: ballistas.length > 0 ? ballistas : undefined,
    templateId: template.id,
    // A template that varies per battle (TemplateLayout.js): whether it was flipped and which
    // option each choice took, for display and records (the map itself is already drawn).
    ...(templateLayout
      ? { mirrored: templateLayout.mirrored, templateChoices: templateLayout.choices }
      : {}),
    parBonus: Number.isFinite(template.parBonus) ? Math.max(0, Math.trunc(template.parBonus)) : 0,
    // The rung's par inflation, locked with the map (absent: turnBonus.parInflation).
    ...(Number.isFinite(params.parInflation)
      ? { parInflation: Math.max(0, Math.trunc(params.parInflation)) }
      : {}),
    // The rung's par offset for this objective and act, locked with the map, and on
    // seize the floor that keeps an S reachable under it (SeizeParFloor.js).
    ...parOffsetConfig(params, captainObjectives ? 'defeat' : objective, {
      mapLayout,
      cols,
      rows,
      terrainData: terrain,
      playerSpawns,
      thronePos,
    }),
    toxicTiles,
    ...reinforcementConfig,
    ...hybridConfig,
    ...rite.extra,
  };

  // Debug-only output assertion. Never throws (a throw during BattleScene.create
  // would brick the run); only surfaces violations when DEBUG_MAP_GEN is on.
  if (DEBUG_MAP_GEN) {
    const violations = validateBattleConfig(battleConfig, deps, {
      expectedPlayerSpawns: spawnCount,
    });
    if (violations.length > 0) {
      console.warn(
        `[MapGenerator] validateBattleConfig violations for template "${template.id}" ` +
          `(${objective}/${act}):\n  - ${violations.join('\n  - ')}`,
      );
    }
  }

  return battleConfig;
}

/**
 * A set piece's battle (docs/specs/event-set-pieces.md): the authored map, spawns, slots and
 * waves (engine/SetPieces.js) in place of the template steps, then the steps every map takes
 * (dressEnemySpawns, finishReinforcements, the par fields). Draws come from Math.random, which
 * generateSeededBattle has made the battle seed's stream. The caller has checked the id is known
 * (an unknown one falls back to the template path; `npm run validate:data` refuses one in data).
 */
function generateSetPieceLayout(params, deps) {
  const act = params.act || 'act1';
  const setPiece = findSetPiece(deps.setPieces, params.setPiece);
  // An authored route may fight a set piece for another objective than its own: the node's params
  // then carry that objectives model, which replaces the set piece's objective and model, and the
  // map has no throne to take (the Descent's gate fights the Glass, a seize map, as a defeat of
  // its boss: Descent.DEFEAT_BOSS_OBJECTIVES). An event's params never carry one.
  const nodeObjectives =
    params.objectives !== undefined && objectivesShapeErrors(params.objectives).length === 0
      ? structuredClone(params.objectives)
      : null;
  const objective = nodeObjectives
    ? legacyObjectiveKind(nodeObjectives)
    : setPiece.objective || 'rout';
  const enemyLevelBonus = Math.trunc(Number(params.enemyLevelBonus) || 0);
  const baseLevelRange = params.levelRange || deps.enemies?.pools?.[act]?.levelRange || [1, 1];
  const levelRange = [
    Math.max(1, baseLevelRange[0] + enemyLevelBonus),
    Math.max(1, baseLevelRange[1] + enemyLevelBonus),
  ];
  const built = buildSetPieceBattle({
    setPiece,
    act,
    difficultyId: params.difficultyId || 'normal',
    levelRange,
    deployCount: params.deployCount || DEPLOY_LIMITS[act]?.max || 4,
    classes: deps.classes || [],
    terrain: deps.terrain || [],
    random: () => Math.random(),
    // A `boss: true` slot seats the battle's boss by the template path's own rule, from the
    // slot's class draw (SeatedBoss.js). The Entity keeps no 3x3 form on a single tile.
    seatBoss: (roll) => {
      const seat = resolveSeatedBoss(params, {
        enemies: deps.enemies,
        classes: deps.classes || [],
        levelRange,
        random: () => roll,
      });
      if (!seat) return null;
      if (seat.isEntity)
        console.warn(`[MapGenerator] set piece "${setPiece.id}" seats the Entity on one tile`);
      return {
        className: seat.className,
        level: seat.level,
        name: seat.name,
        isBoss: true,
        ...(seat.stones > 0 ? { revivalStones: seat.stones } : {}),
        ...bossSpawnBonus(seat.bossDef),
      };
    },
  });
  const { mapLayout, cols, rows, playerSpawns } = built;
  const thronePos = nodeObjectives ? null : built.thronePos;
  const objectives = nodeObjectives || built.objectives;
  const templateId = `${SET_PIECE_TEMPLATE_PREFIX}${setPiece.id}`;
  const dressed = dressEnemySpawns(built.enemySpawns, { params, deps, act, templateId });
  const reinforcementConfig = built.reinforcements ? structuredClone(built.reinforcements) : {};
  // No Hunted wave on a boss node's map, as on a template's.
  finishReinforcements(reinforcementConfig, params, {
    isBoss: params.isBoss === true,
    cols,
    rows,
    playerSpawns,
    enemySpawns: dressed,
  });
  applyFogRoutFront(reinforcementConfig, params, objective, {
    playerSpawns,
    enemySpawns: dressed,
    cols,
  });
  // The Rite's tier on a finale or gate (RiteBattleMods.js): after every draw, so the map is the
  // same; a defeat objective's named targets never leave it.
  const rite = applyRiteBattleMods({
    params,
    enemySpawns: dressed,
    reinforcementConfig,
    mapLayout,
    cols,
    rows,
    playerSpawns,
    terrain: deps.terrain || [],
    classes: deps.classes || [],
    levelRange,
    objectiveTargets: (objectives?.primary || []).flatMap((p) =>
      Array.isArray(p?.targets) ? p.targets : [],
    ),
  });
  const enemySpawns = rite.enemySpawns;
  // The Hollowed level rule of the run's Rite (descent.json `rite`, getBattleParams'
  // `riteLevel`), locked into the vigil with the map; without it the Vigil's defaults stand.
  const riteLevel = lockedVigilLevelRule(params.riteLevel);
  // Par reads the objectives model's first kind when the set piece names one (defeat).
  const parObjective = objectives ? objectives.primary[0].kind : objective;
  return {
    mapLayout,
    cols,
    rows,
    objective,
    // The objectives model (BattleObjectives.js), locked with the map; `objective` is its family.
    ...(objectives ? { objectives } : {}),
    // The Vigil's sigils and circles, placed with the mirror, and the battle's adjusted level
    // range its called Hollowed roll in (engine/Vigil.js): locked with the map, so the scene,
    // the harness, a resume and a rewind all build the same Hollowed.
    ...(built.vigil
      ? { vigil: { ...built.vigil, levelRange: [...levelRange], ...riteLevel } }
      : {}),
    biome: setPiece.biome ?? null,
    playerSpawns,
    enemySpawns,
    // The Iron Guardian's slam (IronGuardian.js): flagged on a map that fields one.
    ...hammerfallConfigFor(enemySpawns, deps.classes),
    ...lieutenantSightConfig(params, enemySpawns),
    npcSpawn: null,
    thronePos,
    // The authored spawns past the deploy count: Formation offers these, never a draw.
    formationSpares: built.formationSpares,
    templateId,
    setPieceId: setPiece.id,
    setPieceVariant: built.variantId,
    mirrored: built.mirrored,
    parBonus: Number.isInteger(setPiece.parBonus) ? Math.max(0, setPiece.parBonus) : 0,
    ...(Number.isFinite(params.parInflation)
      ? { parInflation: Math.max(0, Math.trunc(params.parInflation)) }
      : {}),
    ...parOffsetConfig(params, parObjective, {
      mapLayout,
      cols,
      rows,
      terrainData: deps.terrain,
      playerSpawns,
      thronePos,
    }),
    toxicTiles: 0,
    ...reinforcementConfig,
    ...rite.extra,
  };
}

/** A locked vigil's Hollowed level rule from params' `riteLevel`, or nothing (the defaults). */
function lockedVigilLevelRule(rule) {
  if (!rule || typeof rule !== 'object') return {};
  const out = {};
  if (Number.isInteger(rule.perWordLevel) && rule.perWordLevel > 0)
    out.perWordLevel = rule.perWordLevel;
  if (Number.isInteger(rule.levelCap) && rule.levelCap >= 0) out.levelCap = rule.levelCap;
  return out;
}

/**
 * What every generated map's foes get once they are placed, in this order (each step keeps
 * its own stream: caster gear and carry are keyed, affixes and area arts read Math.random):
 * per-battle staves and siege tomes, carried items, affixes, the Sworn Enemy's affix and elite
 * area arts. The template path and the set-piece path both call it, so neither can drift.
 */
function dressEnemySpawns(enemySpawns, { params, deps, act, templateId }) {
  const {
    statusStaffConfig = null,
    siegeWeaponConfig = null,
    carryConfig = null,
    carryPasses = 1,
  } = params;
  const classes = deps.classes;
  // Per-battle staves and siege tomes (CasterGear.js, its own stream: no Math.random).
  assignCasterGear(enemySpawns, {
    act,
    difficultyId: params.difficultyId,
    templateId,
    statusStaffConfig,
    siegeWeaponConfig,
  });
  // Carried items (EnemyCarry.js, its own stream: no Math.random). A Thief's Steal takes one.
  assignEnemyCarry(enemySpawns, {
    act,
    difficultyId: params.difficultyId,
    templateId,
    carryConfig,
    lootTables: deps.lootTables,
    // Cutpurse's Luck: a second pass on its own stream (the first is the rung's own roll).
    passes: carryPasses,
  });
  enemySpawns = assignAffixesToEnemySpawns(enemySpawns, {
    allowAffixes:
      params.allowEnemyAffixes !== false && recruitAffixesAllowed(params, deps.difficulty),
    affixConfig: deps.affixes,
    difficultyId: params.difficultyId || 'normal',
    act,
    eclipse: params.eclipseAffix || null,
    // Gambler's Edge's cost (engine/TradeBoons.js): foes roll affixes this much more often.
    chanceMultiplier: params.affixChanceMultiplier,
  });
  // The Sworn Enemy burden (engine/Burdens.js): the act boss carries one more tier-1 affix.
  // Its own seeded stream (`params.swornEnemy.seed`), so Math.random is never touched.
  if (params.swornEnemy) {
    enemySpawns = assignSwornAffix(enemySpawns, {
      affixConfig: deps.affixes,
      difficultyId: params.difficultyId || 'normal',
      random: createSeededRng(Number(params.swornEnemy.seed) >>> 0),
    });
  }
  // Elite battles from Act III at Nightfall+: one or two enemies carry an area art
  // (EnemyAreaArts.js, enemies.json eliteAreaArts). Draws from the battle seed only
  // when the battle qualifies.
  enemySpawns = assignEnemyAreaArts(enemySpawns, {
    isElite: params.isElite === true,
    act,
    difficultyId: params.difficultyId,
    classes,
    config: deps.enemies?.eliteAreaArts || null,
    random: () => Math.random(),
  });
  return enemySpawns;
}

/**
 * A fogged rout map (a set piece's too) sends every procedural wave (ladder, template, Hunted)
 * from the front, the edge opposite the player's deployment: no flank arrivals out of the dark
 * (RoutLadder.fogRoutFrontOnly). Run after finishReinforcements, so the Hunted wave is covered.
 * Draws nothing.
 */
function applyFogRoutFront(
  reinforcementConfig,
  params,
  objective,
  { playerSpawns, enemySpawns, cols },
) {
  if (objective !== 'rout' || params.fogEnabled !== true || !reinforcementConfig.reinforcements)
    return;
  const r = reinforcementConfig.reinforcements;
  reinforcementConfig.reinforcements = fogRoutFrontOnly(
    r,
    r.ladder?.front || routLadderEdges({ playerSpawns, enemySpawns, cols }).front,
  );
}

/**
 * The reinforcement steps every generated map takes last (mutates `reinforcementConfig`): the
 * Hunted burden's wave and Black Sun's par-neutral template waves.
 */
function finishReinforcements(
  reinforcementConfig,
  params,
  { isBoss, cols, rows, playerSpawns, enemySpawns },
) {
  // The Hunted burden (engine/Burdens.js, HuntedWave.js): one extra wave on its turn at the
  // map's reinforcement edge, written here so a locked map keeps it. Never a boss map. No
  // draw: the arrivals are rolled by the scheduler from the battle's own seed.
  if (params.huntedWave && !isBoss) {
    reinforcementConfig.reinforcements = withHuntedWave(
      reinforcementConfig.reinforcements,
      params.huntedWave,
      { cols, rows, playerSpawns, enemySpawns },
    );
  }
  // Black Sun: the template's procedural waves keep coming but no longer raise par.
  if (
    params.templateWavesRaisePar === false &&
    reinforcementConfig.reinforcements?.waves?.length > 0
  ) {
    reinforcementConfig.reinforcements.wavesRaisePar = false;
  }
}

// --- Map size selection ---

function pickMapSize(act, mapSizes) {
  // Map act to phase prefix
  const prefixMap = {
    act1: 'Act 1',
    act2: 'Act 2',
    act3: 'Act 3',
    act4: 'Act 4',
    postAct: 'Post-Act',
    finalBoss: 'Final Boss',
  };
  const prefix = prefixMap[act] || 'Act 1';
  const candidates = mapSizes.filter((s) => s.phase.startsWith(prefix));
  if (candidates.length === 0) return mapSizes[0];
  return candidates[Math.floor(Math.random() * candidates.length)];
}

// --- Template selection ---

function isTemplateAllowedForAct(template, act) {
  return !Array.isArray(template.acts) || template.acts.includes(act);
}

export function filterTemplatesByAct(pool, act) {
  if (!Array.isArray(pool)) return [];
  return pool.filter((template) => isTemplateAllowedForAct(template, act));
}

function isTemplateAllowedForBoss(template, isBoss = false) {
  return !template?.bossOnly || isBoss === true;
}

/**
 * Roll a biome from weighted probabilities for a given act.
 * @param {string} act - e.g. 'act1', 'act2'
 * @param {Object} [biomeWeights] - override weights, defaults to ACT_BIOME_WEIGHTS[act]
 * @returns {string} biome name (e.g. 'grassland', 'castle')
 */
export function rollBiome(act, biomeWeights = null) {
  const weights = biomeWeights || ACT_BIOME_WEIGHTS[act];
  if (!weights) return 'grassland';
  const entries = Object.entries(weights);
  const totalWeight = entries.reduce((sum, [, w]) => sum + w, 0);
  if (totalWeight <= 0) return 'grassland';
  let roll = Math.random() * totalWeight;
  for (const [biome, weight] of entries) {
    roll -= weight;
    if (roll <= 0) return biome;
  }
  return entries[entries.length - 1][0];
}

/**
 * Get the effective biome of a template. Templates without a biome field are 'grassland'.
 */
export function getTemplateBiome(template) {
  return template?.biome || 'grassland';
}

/**
 * Filter templates to those matching a target biome.
 * Falls back to the full pool if no templates match (graceful degradation).
 */
function filterByBiome(pool, biome) {
  if (!biome) return pool;
  const biomeMatches = pool.filter((t) => getTemplateBiome(t) === biome);
  return biomeMatches.length > 0 ? biomeMatches : pool;
}

// Elite captains (enemies.elites.<act>) moved to SeatedBoss.js with the rest of the seat's rule.
export { eliteCaptains };

export function pickTemplate(objective, mapTemplates, act = null, options = {}) {
  const { isBoss = false, biome = null, row = null, rescue = false, recruit = false } = options;
  const pool = mapTemplates[objective];
  if (!pool || pool.length === 0) {
    return null;
  }
  // A template switched off (`enabled: false`) is never drawn; a battle can still name it.
  // A rescue stop (RescueObjective.js) draws only among the rescue templates. Any other recruit
  // stop draws no captains map: its card says to beat every foe, and a captain's fall would end
  // the battle with the recruit still to be spoken to.
  const mayDraw = (t) =>
    rescue
      ? isRescueTemplate(t)
      : isTemplateDrawable(t) && !(recruit && templateCaptainGroups(t).length > 0);
  const drawable = pool.filter((t) => mayDraw(t) && templateAllowsRow(t, row));
  const filteredPool = act ? filterTemplatesByAct(drawable, act) : drawable;
  const biomeFilteredPool = filterByBiome(filteredPool, biome);
  const bossFilteredPool = biomeFilteredPool.filter((template) =>
    isTemplateAllowedForBoss(template, isBoss),
  );
  const fallbackBossFilteredPool = filteredPool.filter((template) =>
    isTemplateAllowedForBoss(template, isBoss),
  );
  const sourcePool = bossFilteredPool.length > 0 ? bossFilteredPool : fallbackBossFilteredPool;
  if (sourcePool.length === 0) return null;
  // Weighted pick over optional per-template `weight` (default 1). Consumes
  // exactly one Math.random() draw to preserve seeded-generation RNG discipline.
  const weights = sourcePool.map((t) => (Number.isFinite(t.weight) && t.weight > 0 ? t.weight : 1));
  const totalWeight = weights.reduce((sum, w) => sum + w, 0);
  let roll = Math.random() * totalWeight;
  for (let i = 0; i < sourcePool.length; i++) {
    roll -= weights[i];
    if (roll <= 0) return sourcePool[i];
  }
  return sourcePool[sourcePool.length - 1];
}

function isTemplateAllowedForObjective(template, objective, mapTemplates) {
  const pool = mapTemplates?.[objective];
  if (!Array.isArray(pool)) return false;
  return pool.some((candidate) => candidate?.id === template.id);
}

function findTemplateById(templateId, mapTemplates) {
  for (const pool of Object.values(mapTemplates)) {
    if (!Array.isArray(pool)) continue;
    const found = pool.find((t) => t.id === templateId);
    if (found) return found;
  }
  return null;
}

const ACT_GATE_ORDER = ['act1', 'act2', 'act3', 'act4', 'postAct', 'finalBoss'];

function meetsActThreshold(currentAct, requiredAct) {
  const ci = ACT_GATE_ORDER.indexOf(currentAct);
  const ri = ACT_GATE_ORDER.indexOf(requiredAct);
  return ci !== -1 && ri !== -1 && ci >= ri;
}

function cloneReinforcementConfig(
  template,
  { act = null, difficultyId = 'normal', allowAffixes = true } = {},
) {
  if (!template || !template.reinforcements) return {};

  const gating = template.reinforcements.minActByDifficulty;
  if (gating) {
    const minAct = gating[difficultyId];
    // Explicit "never" sentinel (and defensive missing-key) disable reinforcements
    // for this difficulty regardless of act.
    if (!minAct || minAct === 'never' || !meetsActThreshold(act, minAct)) {
      return {};
    }
  }

  const clone = {
    reinforcementContractVersion: template.reinforcementContractVersion,
    reinforcements: JSON.parse(JSON.stringify(template.reinforcements)),
  };

  const r = clone.reinforcements;

  // Merge act-specific turn offset (e.g. hard act3 gets extra -1)
  if (r.actTurnOffset !== undefined) {
    if (!r.actTurnOffset || typeof r.actTurnOffset !== 'object' || Array.isArray(r.actTurnOffset)) {
      console.warn('[MapGenerator] actTurnOffset is not an object — skipping merge');
    } else {
      const perAct = r.actTurnOffset[difficultyId];
      if (perAct !== undefined) {
        if (!perAct || typeof perAct !== 'object' || Array.isArray(perAct)) {
          console.warn(
            `[MapGenerator] actTurnOffset["${difficultyId}"] is not an object — skipping merge`,
          );
        } else {
          const extra = perAct[act];
          if (typeof extra === 'number' && r.turnOffsetByDifficulty) {
            r.turnOffsetByDifficulty[difficultyId] =
              (r.turnOffsetByDifficulty[difficultyId] || 0) + extra;
          }
        }
      }
    }
  }

  // Merge extra waves for this difficulty
  if (r.extraWavesByDifficulty !== undefined) {
    if (
      !r.extraWavesByDifficulty ||
      typeof r.extraWavesByDifficulty !== 'object' ||
      Array.isArray(r.extraWavesByDifficulty)
    ) {
      console.warn('[MapGenerator] extraWavesByDifficulty is not an object — skipping merge');
    } else {
      const extras = r.extraWavesByDifficulty[difficultyId];
      if (extras !== undefined && !Array.isArray(extras)) {
        console.warn(
          `[MapGenerator] extraWavesByDifficulty["${difficultyId}"] is not an array — skipping merge`,
        );
      } else if (Array.isArray(extras)) {
        r.waves = r.waves.concat(extras);
      }
    }
  }

  if (!allowAffixes) {
    for (const wave of r.scriptedWaves || []) {
      for (const spawn of wave.spawns || []) delete spawn.affixes;
    }
  }

  // Strip merge-only fields from returned config
  delete r.actTurnOffset;
  delete r.extraWavesByDifficulty;

  return clone;
}

function cloneHybridConfig(template, resolvedHybridAnchors) {
  if (!template || !template.hybridArena) return {};
  return {
    hybridArena: JSON.parse(JSON.stringify(template.hybridArena)),
    hybridAnchors: JSON.parse(JSON.stringify(resolvedHybridAnchors || {})),
    phaseTerrainOverrides: JSON.parse(JSON.stringify(template.phaseTerrainOverrides || [])),
  };
}

function resolveHybridAnchors(hybridArena, cols, rows) {
  if (!hybridArena || !hybridArena.anchors) return null;
  const resolved = {};
  for (const [anchorName, coord] of Object.entries(hybridArena.anchors)) {
    if (!Array.isArray(coord) || coord.length !== 2 || !coord.every(Number.isInteger)) {
      throw new Error(`hybridArena anchor "${anchorName}" must be [col,row] integers`);
    }
    const [col, row] = coord;
    if (col < 0 || row < 0 || col >= cols || row >= rows) {
      throw new Error(`hybridArena anchor "${anchorName}" is out of bounds`);
    }
    resolved[anchorName] = { col, row };
  }
  return resolved;
}

function applyHybridArenaOverlay(mapLayout, hybridArena, cols, rows, terrainData) {
  if (!hybridArena) return;
  const arenaTiles = hybridArena.arenaTiles;
  const arenaOrigin = hybridArena.arenaOrigin;
  if (
    !Array.isArray(arenaTiles) ||
    arenaTiles.length === 0 ||
    !Array.isArray(arenaOrigin) ||
    arenaOrigin.length !== 2
  ) {
    throw new Error('hybridArena is malformed');
  }

  const [originCol, originRow] = arenaOrigin;
  const overlayRows = arenaTiles.length;
  const overlayCols = arenaTiles[0]?.length || 0;
  if (
    originCol < 0 ||
    originRow < 0 ||
    originCol + overlayCols > cols ||
    originRow + overlayRows > rows
  ) {
    throw new Error('hybridArena overlay exceeds map bounds');
  }

  for (let r = 0; r < overlayRows; r++) {
    const row = arenaTiles[r];
    if (!Array.isArray(row) || row.length !== overlayCols) {
      throw new Error('hybridArena arenaTiles must be rectangular');
    }
    for (let c = 0; c < overlayCols; c++) {
      const terrainName = row[c];
      const terrainIndex = terrainNameToIndex(terrainName, terrainData);
      if (terrainIndex === -1) {
        throw new Error(`hybridArena references unknown terrain: ${terrainName}`);
      }
      mapLayout[originRow + r][originCol + c] = terrainIndex;
    }
  }
}

// --- Biome-aware fallback ---

function getFallbackPassable(biome) {
  return biome === 'castle' ? TERRAIN.Floor : TERRAIN.Plain;
}

// --- Structure overlay ---

/**
 * Apply deterministic architectural structures on top of zone-painted terrain.
 * Structures are processed in array order — later entries overwrite earlier.
 * Throws on unknown terrain names (fail-fast for typos in template data).
 */
function applyStructures(mapLayout, structures, cols, rows, terrainData) {
  if (!Array.isArray(structures) || structures.length === 0) return;

  for (const struct of structures) {
    const bounds = resolveNormalizedRectBounds(struct.rect, cols, rows);
    if (!bounds) continue;
    const { startCol, endCol, startRow, endRow } = bounds;

    switch (struct.type) {
      case 'fill':
        applyFill(mapLayout, startCol, endCol, startRow, endRow, struct.terrain, terrainData);
        break;
      case 'room':
        applyRoom(mapLayout, startCol, endCol, startRow, endRow, struct, terrainData);
        break;
      case 'wall_line':
        applyFill(
          mapLayout,
          startCol,
          endCol,
          startRow,
          endRow,
          struct.terrain || 'Wall',
          terrainData,
        );
        break;
      case 'pillar_grid':
        applyPillarGrid(mapLayout, startCol, endCol, startRow, endRow, struct, terrainData);
        break;
      case 'pillar_line':
        applyPillarLine(mapLayout, startCol, endCol, startRow, endRow, struct, terrainData);
        break;
      default:
        break;
    }
  }
}

function resolveTerrainIndex(name, terrainData) {
  const idx = terrainNameToIndex(name, terrainData);
  if (idx === -1) {
    throw new Error(`Unknown terrain name in structure: "${name}"`);
  }
  return idx;
}

function applyFill(mapLayout, startCol, endCol, startRow, endRow, terrainName, terrainData) {
  const idx = resolveTerrainIndex(terrainName, terrainData);
  for (let r = startRow; r < endRow; r++) {
    for (let c = startCol; c < endCol; c++) {
      mapLayout[r][c] = idx;
    }
  }
}

function applyRoom(mapLayout, startCol, endCol, startRow, endRow, struct, terrainData) {
  const wallIdx = resolveTerrainIndex(struct.wallTerrain || 'Wall', terrainData);
  const interiorIdx = resolveTerrainIndex(struct.interior || 'Floor', terrainData);

  for (let r = startRow; r < endRow; r++) {
    for (let c = startCol; c < endCol; c++) {
      const isPerimeter = r === startRow || r === endRow - 1 || c === startCol || c === endCol - 1;
      mapLayout[r][c] = isPerimeter ? wallIdx : interiorIdx;
    }
  }
}

function applyPillarGrid(mapLayout, startCol, endCol, startRow, endRow, struct, terrainData) {
  const spacing = struct.spacing || 2;
  const floorIdx = resolveTerrainIndex(struct.floor || 'Floor', terrainData);
  const pillarIdx = resolveTerrainIndex(struct.pillar || 'Pillar', terrainData);

  for (let r = startRow; r < endRow; r++) {
    for (let c = startCol; c < endCol; c++) {
      const localRow = r - startRow;
      const localCol = c - startCol;
      mapLayout[r][c] = localRow % spacing === 0 && localCol % spacing === 0 ? pillarIdx : floorIdx;
    }
  }
}

function applyPillarLine(mapLayout, startCol, endCol, startRow, endRow, struct, terrainData) {
  const spacing = struct.spacing || 3;
  const floorIdx = resolveTerrainIndex(struct.floor || 'Floor', terrainData);
  const pillarIdx = resolveTerrainIndex(struct.pillar || 'Pillar', terrainData);

  const width = endCol - startCol;
  const height = endRow - startRow;
  const horizontal = width >= height;

  for (let r = startRow; r < endRow; r++) {
    for (let c = startCol; c < endCol; c++) {
      const localPos = horizontal ? c - startCol : r - startRow;
      mapLayout[r][c] = localPos % spacing === 0 ? pillarIdx : floorIdx;
    }
  }
}

// --- Terrain generation ---

// Max forts per map (Throne excluded — placed by features, not random gen)
const MAX_FORTS = 4;
const CAVALRY_CARVE_MAX_CONVERSIONS = 16;

function generateTerrain(template, cols, rows, terrainData) {
  // Initialize with biome-appropriate passable terrain
  const fillTerrain = getFallbackPassable(template.biome);
  const map = [];
  for (let r = 0; r < rows; r++) {
    map[r] = new Array(cols).fill(fillTerrain);
  }

  const approachBounds = resolveNormalizedRectBounds(
    template?.hybridArena?.approachRect,
    cols,
    rows,
  );
  if (template?.hybridArena && !approachBounds) {
    throw new Error('hybridArena.approachRect is malformed');
  }

  // Sort zones by priority ascending (lower priority filled first, higher overwrites)
  const sorted = [...template.zones].sort((a, b) => (a.priority || 0) - (b.priority || 0));

  for (const zone of sorted) {
    const [x1, y1, x2, y2] = zone.rect;
    let startCol = Math.floor(x1 * cols);
    let endCol = Math.min(Math.ceil(x2 * cols), cols);
    let startRow = Math.floor(y1 * rows);
    let endRow = Math.min(Math.ceil(y2 * rows), rows);

    // Hybrid templates proceduralize only within the declared approach region.
    if (approachBounds) {
      startCol = Math.max(startCol, approachBounds.startCol);
      endCol = Math.min(endCol, approachBounds.endCol);
      startRow = Math.max(startRow, approachBounds.startRow);
      endRow = Math.min(endRow, approachBounds.endRow);
    }
    if (startCol >= endCol || startRow >= endRow) continue;

    for (let r = startRow; r < endRow; r++) {
      for (let c = startCol; c < endCol; c++) {
        const name = weightedRandom(zone.terrain);
        const idx = terrainNameToIndex(name, terrainData);
        if (idx !== -1) map[r][c] = idx;
      }
    }
  }

  // Cap fort count — convert excess to biome-appropriate passable terrain
  capTerrainCount(map, TERRAIN.Fort, MAX_FORTS, getFallbackPassable(template.biome));

  return map;
}

function resolveNormalizedRectBounds(rect, cols, rows) {
  if (
    !Array.isArray(rect) ||
    rect.length !== 4 ||
    rect.some((v) => typeof v !== 'number' || !Number.isFinite(v))
  ) {
    return null;
  }
  const [x1, y1, x2, y2] = rect;
  if (x1 < 0 || y1 < 0 || x2 > 1 || y2 > 1 || x1 >= x2 || y1 >= y2) {
    return null;
  }
  return {
    startCol: Math.floor(x1 * cols),
    endCol: Math.min(Math.ceil(x2 * cols), cols),
    startRow: Math.floor(y1 * rows),
    endRow: Math.min(Math.ceil(y2 * rows), rows),
  };
}

function isToxicTerrainIndex(terrainIndex) {
  return terrainIndex === TERRAIN.AcidicSwamp || terrainIndex === TERRAIN.AcidicBog;
}

function toToxicTerrainIndex(terrainIndex) {
  if (terrainIndex === TERRAIN.Swamp) return TERRAIN.AcidicSwamp;
  if (terrainIndex === TERRAIN.Bog) return TERRAIN.AcidicBog;
  return terrainIndex;
}

function toBaseTerrainIndex(terrainIndex) {
  if (terrainIndex === TERRAIN.AcidicSwamp) return TERRAIN.Swamp;
  if (terrainIndex === TERRAIN.AcidicBog) return TERRAIN.Bog;
  return terrainIndex;
}

function getRoleBounds(template, role, cols, rows) {
  const zone = template?.zones?.find((z) => z.role === role);
  if (zone?.rect) {
    const bounds = resolveNormalizedRectBounds(zone.rect, cols, rows);
    if (bounds) return bounds;
  }
  if (role === 'playerSpawn') {
    return { startCol: 0, endCol: Math.min(3, cols), startRow: 0, endRow: rows };
  }
  if (role === 'enemySpawn') {
    return { startCol: Math.max(0, cols - 3), endCol: cols, startRow: 0, endRow: rows };
  }
  return null;
}

function addBoundsExclusionRing(bounds, cols, rows, excludedKeys, padding = 1) {
  if (!bounds) return;
  const startCol = Math.max(0, bounds.startCol - padding);
  const endCol = Math.min(cols, bounds.endCol + padding);
  const startRow = Math.max(0, bounds.startRow - padding);
  const endRow = Math.min(rows, bounds.endRow + padding);
  for (let r = startRow; r < endRow; r++) {
    for (let c = startCol; c < endCol; c++) {
      excludedKeys.add(`${c},${r}`);
    }
  }
}

function addPointManhattanExclusion(point, radius, cols, rows, excludedKeys) {
  if (!point) return;
  for (let r = Math.max(0, point.row - radius); r <= Math.min(rows - 1, point.row + radius); r++) {
    for (
      let c = Math.max(0, point.col - radius);
      c <= Math.min(cols - 1, point.col + radius);
      c++
    ) {
      if (Math.abs(c - point.col) + Math.abs(r - point.row) <= radius) {
        excludedKeys.add(`${c},${r}`);
      }
    }
  }
}

function countNeighborsInSet(key, keySet) {
  const [col, row] = key.split(',').map(Number);
  let neighbors = 0;
  if (keySet.has(`${col - 1},${row}`)) neighbors++;
  if (keySet.has(`${col + 1},${row}`)) neighbors++;
  if (keySet.has(`${col},${row - 1}`)) neighbors++;
  if (keySet.has(`${col},${row + 1}`)) neighbors++;
  return neighbors;
}

function trimToxicClusters(selectedKeys, maxClusterSize = 6) {
  if (selectedKeys.size <= maxClusterSize) return;
  const visited = new Set();
  const keys = Array.from(selectedKeys);
  for (const key of keys) {
    if (visited.has(key) || !selectedKeys.has(key)) continue;
    const queue = [key];
    const component = new Set();
    visited.add(key);
    while (queue.length > 0) {
      const current = queue.shift();
      component.add(current);
      const [col, row] = current.split(',').map(Number);
      const neighbors = [
        `${col - 1},${row}`,
        `${col + 1},${row}`,
        `${col},${row - 1}`,
        `${col},${row + 1}`,
      ];
      for (const next of neighbors) {
        if (!selectedKeys.has(next) || visited.has(next)) continue;
        visited.add(next);
        queue.push(next);
      }
    }
    while (component.size > maxClusterSize) {
      const edgeKeys = [];
      for (const componentKey of component) {
        if (countNeighborsInSet(componentKey, component) < 4) edgeKeys.push(componentKey);
      }
      const pool = edgeKeys.length > 0 ? edgeKeys : Array.from(component);
      const picked = pool[Math.floor(Math.random() * pool.length)];
      component.delete(picked);
      selectedKeys.delete(picked);
    }
  }
}

function collectZonePassableTiles(mapLayout, bounds, terrainData, { allowToxic = true } = {}) {
  if (!bounds) return [];
  const tiles = [];
  for (let r = bounds.startRow; r < bounds.endRow; r++) {
    for (let c = bounds.startCol; c < bounds.endCol; c++) {
      const terrainIndex = mapLayout[r]?.[c];
      if (!isPassable(terrainData, terrainIndex, 'Infantry')) continue;
      if (!allowToxic && isToxicTerrainIndex(terrainIndex)) continue;
      tiles.push({ col: c, row: r });
    }
  }
  return tiles;
}

function findPathBetweenZoneTiles(
  mapLayout,
  cols,
  rows,
  terrainData,
  startTiles,
  targetTiles,
  { allowToxic = true } = {},
) {
  if (!Array.isArray(startTiles) || startTiles.length === 0) return null;
  if (!Array.isArray(targetTiles) || targetTiles.length === 0) return null;

  const targetSet = new Set(targetTiles.map((tile) => `${tile.col},${tile.row}`));
  const queue = [];
  let head = 0;
  const visited = new Set();
  const parents = new Map();

  for (const tile of startTiles) {
    const key = `${tile.col},${tile.row}`;
    if (visited.has(key)) continue;
    visited.add(key);
    queue.push(tile);
    parents.set(key, null);
  }

  while (head < queue.length) {
    const current = queue[head++];
    const currentKey = `${current.col},${current.row}`;
    if (targetSet.has(currentKey)) {
      const path = [];
      let walk = currentKey;
      while (walk != null) {
        const [col, row] = walk.split(',').map(Number);
        path.push({ col, row });
        walk = parents.get(walk) ?? null;
      }
      path.reverse();
      return path;
    }

    const neighbors = [
      { col: current.col - 1, row: current.row },
      { col: current.col + 1, row: current.row },
      { col: current.col, row: current.row - 1 },
      { col: current.col, row: current.row + 1 },
    ];
    for (const next of neighbors) {
      if (next.col < 0 || next.col >= cols || next.row < 0 || next.row >= rows) continue;
      const key = `${next.col},${next.row}`;
      if (visited.has(key)) continue;
      const terrainIndex = mapLayout[next.row]?.[next.col];
      if (!isPassable(terrainData, terrainIndex, 'Infantry')) continue;
      if (!allowToxic && isToxicTerrainIndex(terrainIndex)) continue;
      visited.add(key);
      parents.set(key, currentKey);
      queue.push(next);
    }
  }

  return null;
}

function ensureNonToxicPathBetweenSpawnZones(
  mapLayout,
  template,
  cols,
  rows,
  terrainData,
  playerBounds,
  enemyBounds,
) {
  const anyStarts = collectZonePassableTiles(mapLayout, playerBounds, terrainData, {
    allowToxic: true,
  });
  const anyTargets = collectZonePassableTiles(mapLayout, enemyBounds, terrainData, {
    allowToxic: true,
  });
  if (anyStarts.length === 0 || anyTargets.length === 0) return;

  const maxAttempts = Math.max(cols * rows, 8);
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    const nonToxicStarts = collectZonePassableTiles(mapLayout, playerBounds, terrainData, {
      allowToxic: false,
    });
    const nonToxicTargets = collectZonePassableTiles(mapLayout, enemyBounds, terrainData, {
      allowToxic: false,
    });
    if (nonToxicStarts.length > 0 && nonToxicTargets.length > 0) {
      const safePath = findPathBetweenZoneTiles(
        mapLayout,
        cols,
        rows,
        terrainData,
        nonToxicStarts,
        nonToxicTargets,
        { allowToxic: false },
      );
      if (safePath) return;
    }

    const fallbackPath = findPathBetweenZoneTiles(
      mapLayout,
      cols,
      rows,
      terrainData,
      anyStarts,
      anyTargets,
      { allowToxic: true },
    );
    if (!fallbackPath) return;

    let removed = false;
    for (const tile of fallbackPath) {
      const idx = mapLayout[tile.row]?.[tile.col];
      const base = toBaseTerrainIndex(idx);
      if (base !== idx) {
        mapLayout[tile.row][tile.col] = base;
        removed = true;
      }
    }
    if (!removed) return;
  }
  mapGenLog.debug('[MapGen] Toxic overlay retained with no guaranteed non-toxic lane', {
    templateId: template?.id,
  });
}

function applyToxicOverlay({ mapLayout, template, cols, rows, terrainData, act, thronePos }) {
  if (!mapLayout || !template || template.biome !== 'swamp') return 0;
  const coverage = TOXIC_COVERAGE_BY_ACT[act] ?? 0;
  if (!Number.isFinite(coverage) || coverage <= 0) return 0;

  const playerBounds = getRoleBounds(template, 'playerSpawn', cols, rows);
  const enemyBounds = getRoleBounds(template, 'enemySpawn', cols, rows);
  const excluded = new Set();
  addBoundsExclusionRing(playerBounds, cols, rows, excluded, 1);
  // A split start's second group keeps its ring clear too.
  for (const zone of playerSpawnZones(template).slice(1)) {
    const bounds = resolveNormalizedRectBounds(zone.rect, cols, rows);
    if (bounds) addBoundsExclusionRing(bounds, cols, rows, excluded, 1);
  }
  addPointManhattanExclusion(thronePos, 1, cols, rows, excluded);

  const candidates = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const idx = mapLayout[r][c];
      if (idx !== TERRAIN.Swamp && idx !== TERRAIN.Bog) continue;
      if (excluded.has(`${c},${r}`)) continue;
      candidates.push({ col: c, row: r });
    }
  }
  if (candidates.length === 0) return 0;

  shuffleArray(candidates);
  const targetCount = Math.max(1, Math.floor(candidates.length * coverage));
  const selected = new Set();
  for (let i = 0; i < candidates.length && selected.size < targetCount; i++) {
    const tile = candidates[i];
    selected.add(`${tile.col},${tile.row}`);
  }

  trimToxicClusters(selected, 6);
  for (const key of selected) {
    const [col, row] = key.split(',').map(Number);
    mapLayout[row][col] = toToxicTerrainIndex(mapLayout[row][col]);
  }

  ensureNonToxicPathBetweenSpawnZones(
    mapLayout,
    template,
    cols,
    rows,
    terrainData,
    playerBounds,
    enemyBounds,
  );

  let count = 0;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (isToxicTerrainIndex(mapLayout[r][c])) count++;
    }
  }
  return count;
}

function capTerrainCount(map, terrainIdx, maxCount, fallbackTerrain = TERRAIN.Plain) {
  const positions = [];
  for (let r = 0; r < map.length; r++) {
    for (let c = 0; c < map[r].length; c++) {
      if (map[r][c] === terrainIdx) positions.push({ r, c });
    }
  }
  // Shuffle and remove excess
  while (positions.length > maxCount) {
    const i = Math.floor(Math.random() * positions.length);
    const { r, c } = positions[i];
    map[r][c] = fallbackTerrain;
    positions.splice(i, 1);
  }
}

// --- Feature positioning ---

function resolveFeaturePosition(position, cols, rows, template) {
  // entityAnchor resolves to template.entitySpawn coords
  if (position === 'entityAnchor' && template?.entitySpawn) {
    return { col: template.entitySpawn[0], row: template.entitySpawn[1] };
  }
  switch (position) {
    case 'center':
      return { col: Math.floor(cols / 2), row: Math.floor(rows / 2) };
    case 'right':
      return { col: cols - 3, row: Math.floor(rows / 2) };
    case 'topRight':
      return { col: cols - 3, row: Math.floor(rows * 0.3) };
    case 'bottomRight':
      return { col: cols - 3, row: Math.floor(rows * 0.7) };
    case 'centerLeft':
      return { col: Math.floor(cols * 0.3), row: Math.floor(rows / 2) };
    default:
      return { col: Math.floor(cols / 2), row: Math.floor(rows / 2) };
  }
}

// --- Escape square placement ---

// Every moveType in the game — escape exits must be standable by all of them.
const ESCAPE_TILE_MOVE_TYPES = ['Infantry', 'Armored', 'Cavalry', 'Flying'];

/**
 * Heal escape exits inside an already-generated battle config. Battle configs
 * are locked into the run save when a node is first entered, so a save written
 * by an older build (which only forced Infantry passability) can carry a
 * Mountain exit that soft-locks Cavalry lords. Mutates and returns config.
 */
export function sanitizeEscapeTilePassability(config, terrainData) {
  if (!config?.escapeTiles?.length || !Array.isArray(config.mapLayout) || !terrainData) {
    return config;
  }
  const fallback = getFallbackPassable(config.biome);
  for (const tile of config.escapeTiles) {
    const idx = config.mapLayout[tile.row]?.[tile.col];
    if (idx === undefined) continue;
    const standable = ESCAPE_TILE_MOVE_TYPES.every((mt) => isPassable(terrainData, idx, mt));
    if (!standable) {
      config.mapLayout[tile.row][tile.col] = fallback;
    }
  }
  return config;
}

/**
 * Place the escape squares for an Escape-objective map inside the template's
 * escapeZone rect. Picks map-rim tiles first (FE escape squares sit on the
 * edge), spreads multiple squares apart, and forces the terrain under each
 * pick to be passable so the exit can always be stood on.
 * `spawns` is `{ player: [], enemy: [] }` — exits prefer tiles clear of all
 * spawns, but degrade rather than fail (see fallback comment below).
 * Exported for tests only — generateBattle is the sole production caller.
 */
export function placeEscapeTiles(mapLayout, template, cols, rows, terrainData, spawns, biome) {
  const zone = template.escapeZone || {};
  const rect = Array.isArray(zone.rect) && zone.rect.length === 4 ? zone.rect : [0.9, 0.3, 1, 0.7];
  const tileCount = Number.isInteger(zone.tileCount) ? Math.max(1, Math.min(6, zone.tileCount)) : 2;
  const [x1, y1, x2, y2] = rect;
  const startCol = Math.max(0, Math.floor(x1 * cols));
  const endCol = Math.min(Math.ceil(x2 * cols), cols);
  const startRow = Math.max(0, Math.floor(y1 * rows));
  const endRow = Math.min(Math.ceil(y2 * rows), rows);

  const toKeys = (list) => new Set((list || []).map((s) => `${s.col},${s.row}`));
  const playerBlocked = toKeys(spawns?.player);
  const enemyBlocked = toKeys(spawns?.enemy);
  const zoneTiles = [];
  for (let row = startRow; row < endRow; row++) {
    for (let col = startCol; col < endCol; col++) {
      zoneTiles.push({ col, row });
    }
  }
  // On small maps a spawn zone can swallow the whole escape rect (river_flight
  // on 10x8). Degrade instead of failing: an exit under an enemy is
  // recoverable (it moves or dies), but zero exits throws — and the battle
  // seed is locked per node, so the throw would repeat forever. A player
  // starting on an exit is never acceptable (free instant escape).
  let candidates = zoneTiles.filter(
    (t) => !playerBlocked.has(`${t.col},${t.row}`) && !enemyBlocked.has(`${t.col},${t.row}`),
  );
  if (candidates.length === 0) {
    candidates = zoneTiles.filter((t) => !playerBlocked.has(`${t.col},${t.row}`));
  }
  if (candidates.length === 0) {
    candidates = zoneTiles;
  }
  const edgeScore = (t) => Math.min(t.col, cols - 1 - t.col, t.row, rows - 1 - t.row);
  candidates.sort((a, b) => edgeScore(a) - edgeScore(b) || a.row - b.row || a.col - b.col);

  const picked = [];
  for (const tile of candidates) {
    if (picked.length >= tileCount) break;
    // Keep squares non-adjacent when the zone allows it
    if (picked.some((p) => Math.abs(p.col - tile.col) + Math.abs(p.row - tile.row) < 2)) continue;
    picked.push(tile);
  }
  for (const tile of candidates) {
    if (picked.length >= tileCount) break;
    if (picked.some((p) => p.col === tile.col && p.row === tile.row)) continue;
    picked.push(tile);
  }

  const fallback = getFallbackPassable(biome);
  for (const tile of picked) {
    // Exits must be standable by EVERY moveType: victory requires each living
    // lord to end a turn on one, and lords can be Cavalry (Rowan) or Flying —
    // Infantry-passable terrain like Mountain would soft-lock a mounted lord.
    const standable = ESCAPE_TILE_MOVE_TYPES.every((mt) =>
      isPassable(terrainData, mapLayout[tile.row][tile.col], mt),
    );
    if (!standable) {
      mapLayout[tile.row][tile.col] = fallback;
    }
  }
  return picked;
}

// --- Spawn placement ---

/**
 * The army's spawn tiles. One playerSpawn zone: placeSpawns, as ever. Two (a split start): each
 * zone placed in turn with its share (planPlayerSplit), the slots interleaved, and the first tile
 * of each group returned so reachability joins the groups.
 */
function placePlayerSpawns(mapLayout, template, cols, rows, terrainData, count, biome) {
  const zones = playerSpawnZones(template);
  if (zones.length < 2) {
    const spawns = placeSpawns(
      mapLayout,
      template,
      cols,
      rows,
      'playerSpawn',
      terrainData,
      count,
      biome,
    );
    return { playerSpawns: spawns, playerGroupStarts: spawns.slice(0, 1) };
  }
  const fallbackPassable = getFallbackPassable(biome);
  const bounds = zones.map((z) => resolveNormalizedRectBounds(z.rect, cols, rows));
  const capacities = bounds.map((b) => (b ? (b.endCol - b.startCol) * (b.endRow - b.startRow) : 0));
  const shares = planPlayerSplit(count, capacities);
  const groups = bounds.map((b, i) =>
    b
      ? findPassableTiles(
          mapLayout,
          b.startCol,
          b.endCol,
          b.startRow,
          b.endRow,
          terrainData,
          shares[i],
          fallbackPassable,
        )
      : [],
  );
  return {
    playerSpawns: interleaveSpawns(groups),
    playerGroupStarts: groups.filter((g) => g.length).map((g) => g[0]),
  };
}

function placeSpawns(mapLayout, template, cols, rows, role, terrainData, count, biome) {
  const fallbackPassable = getFallbackPassable(biome);
  // Find the zone for this role
  const zone = template.zones.find((z) => z.role === role);
  if (!zone) {
    // Fallback: leftmost columns for player, rightmost for enemy
    const startCol = role === 'playerSpawn' ? 0 : cols - 3;
    const endCol = role === 'playerSpawn' ? 3 : cols;
    return findPassableTiles(
      mapLayout,
      startCol,
      endCol,
      0,
      rows,
      terrainData,
      count,
      fallbackPassable,
    );
  }

  const [x1, y1, x2, y2] = zone.rect;
  const startCol = Math.floor(x1 * cols);
  const endCol = Math.min(Math.ceil(x2 * cols), cols);
  const startRow = Math.floor(y1 * rows);
  const endRow = Math.min(Math.ceil(y2 * rows), rows);

  return findPassableTiles(
    mapLayout,
    startCol,
    endCol,
    startRow,
    endRow,
    terrainData,
    count,
    fallbackPassable,
  );
}

function findPassableTiles(
  mapLayout,
  startCol,
  endCol,
  startRow,
  endRow,
  terrainData,
  count,
  fallbackPassable = TERRAIN.Plain,
) {
  const zoneWidth = Math.max(0, endCol - startCol);
  const zoneHeight = Math.max(0, endRow - startRow);
  const zoneCapacity = zoneWidth * zoneHeight;
  const targetCount = Math.min(Math.max(0, count), zoneCapacity);
  if (targetCount === 0) return [];

  const candidates = [];
  for (let r = startRow; r < endRow; r++) {
    for (let c = startCol; c < endCol; c++) {
      if (isPassable(terrainData, mapLayout[r][c], 'Infantry')) {
        candidates.push({ col: c, row: r });
      }
    }
  }

  // Shuffle and take up to count
  shuffleArray(candidates);
  const spawns = [];
  const used = new Set();
  for (const pos of candidates) {
    if (spawns.length >= targetCount) break;
    const key = `${pos.col},${pos.row}`;
    if (!used.has(key)) {
      used.add(key);
      spawns.push(pos);
    }
  }

  // Fallback: deterministically fill remaining tiles in-zone by forcing them passable.
  if (spawns.length < targetCount) {
    const remainingTiles = [];
    for (let r = startRow; r < endRow; r++) {
      for (let c = startCol; c < endCol; c++) {
        const key = `${c},${r}`;
        if (!used.has(key)) remainingTiles.push({ col: c, row: r });
      }
    }
    shuffleArray(remainingTiles);
    const needed = targetCount - spawns.length;
    for (let i = 0; i < needed && i < remainingTiles.length; i++) {
      const pos = remainingTiles[i];
      mapLayout[pos.row][pos.col] = fallbackPassable;
      used.add(`${pos.col},${pos.row}`);
      spawns.push(pos);
    }
  }

  return spawns;
}

// --- Terrain-aware spawn scoring ---

/**
 * Score a candidate tile for enemy spawn placement based on terrain affinity.
 * Returns 0 for impassable tiles (never spawn), >= 1 for valid tiles.
 */
function scoreSpawnTile(tile, unit, terrainData, mapLayout, cols, classData) {
  const terrainIdx = mapLayout[tile.row][tile.col];
  const t = terrainData[terrainIdx];
  if (!t) return 0;

  const cd = classData?.find((c) => c.name === unit.className);
  const moveType = cd?.moveType || 'Infantry';

  // Passability check
  const cost = t.moveCost[moveType];
  if (cost === '--' || isNaN(parseInt(cost))) return 0;

  let score = 1; // base score

  const name = t.name;

  // Fort/Throne: all units like defensive tiles
  if (name === 'Fort' || name === 'Throne') {
    score += 3;
  }

  // Forest/Mountain affinity
  if (name === 'Forest' || name === 'Mountain') {
    if (moveType === 'Infantry' || moveType === 'Armored') {
      score += 2;
    } else if (moveType === 'Cavalry') {
      score -= 2;
    }
  }

  // Plain bonus for Cavalry
  if (name === 'Plain' && moveType === 'Cavalry') {
    score += 1;
  }

  // Adjacent wall bonus (defensive positioning near chokepoints)
  const mapRows = mapLayout.length;
  const adj = [
    { col: tile.col - 1, row: tile.row },
    { col: tile.col + 1, row: tile.row },
    { col: tile.col, row: tile.row - 1 },
    { col: tile.col, row: tile.row + 1 },
  ];
  for (const n of adj) {
    if (n.col >= 0 && n.col < cols && n.row >= 0 && n.row < mapRows) {
      if (mapLayout[n.row][n.col] === TERRAIN.Wall) {
        score += 1;
      }
    }
  }

  // Floor at 1 for passable tiles
  return Math.max(1, score);
}

/**
 * Weighted random selection from an array of { item, weight } entries.
 * Consumes one Math.random() call.
 */
function weightedPick(entries) {
  const total = entries.reduce((sum, e) => sum + e.weight, 0);
  let roll = Math.random() * total;
  for (const e of entries) {
    roll -= e.weight;
    if (roll <= 0) return e.item;
  }
  return entries[entries.length - 1].item;
}

// --- Anchor point resolution ---

/**
 * Resolve anchor position names to tile coordinates.
 * Returns array of { col, row } for each anchor, or empty array if unresolvable.
 */
function resolveAnchorPositions(anchor, mapLayout, cols, rows, terrainData, thronePos) {
  const tiles = [];
  const count = anchor.count || 1;

  switch (anchor.position) {
    case 'throne':
      if (thronePos) tiles.push({ col: thronePos.col, row: thronePos.row });
      break;

    case 'center_gap': {
      // Find passable tiles in the center gap of the map (middle Y band, middle X)
      const midRow = Math.floor(rows / 2);
      const midCol = Math.floor(cols / 2);
      // Search outward from center for passable tiles
      for (let dr = 0; dr <= 2 && tiles.length < count; dr++) {
        for (let dc = 0; dc <= 2 && tiles.length < count; dc++) {
          for (const [sr, sc] of [
            [midRow + dr, midCol + dc],
            [midRow - dr, midCol - dc],
            [midRow + dr, midCol - dc],
            [midRow - dr, midCol + dc],
          ]) {
            if (sr >= 0 && sr < rows && sc >= 0 && sc < cols && tiles.length < count) {
              if (isPassable(terrainData, mapLayout[sr][sc], 'Infantry')) {
                if (!tiles.some((t) => t.col === sc && t.row === sr)) {
                  tiles.push({ col: sc, row: sr });
                }
              }
            }
          }
        }
      }
      break;
    }

    case 'bridge_ends': {
      // Find tiles adjacent to bridges (on the enemy side)
      for (let r = 0; r < rows && tiles.length < count; r++) {
        for (let c = 0; c < cols && tiles.length < count; c++) {
          if (mapLayout[r][c] === TERRAIN.Bridge) {
            // Check right-side neighbor (enemy side)
            const nc = c + 1;
            if (
              nc < cols &&
              isPassable(terrainData, mapLayout[r][nc], 'Infantry') &&
              mapLayout[r][nc] !== TERRAIN.Water
            ) {
              if (!tiles.some((t) => t.col === nc && t.row === r)) {
                tiles.push({ col: nc, row: r });
              }
            }
          }
        }
      }
      break;
    }

    case 'gate_adjacent': {
      // Find passable tiles adjacent to wall formations (gate = gap in walls)
      const midRow = Math.floor(rows / 2);
      // Search near the castle area (right side) for passable tiles adjacent to walls
      for (
        let r = Math.max(0, midRow - 3);
        r <= Math.min(rows - 1, midRow + 3) && tiles.length < count;
        r++
      ) {
        for (let c = Math.floor(cols * 0.5); c < cols && tiles.length < count; c++) {
          if (!isPassable(terrainData, mapLayout[r][c], 'Infantry')) continue;
          // Check if adjacent to a wall
          const adj = [
            { col: c - 1, row: r },
            { col: c + 1, row: r },
            { col: c, row: r - 1 },
            { col: c, row: r + 1 },
          ];
          const nearWall = adj.some(
            (n) =>
              n.col >= 0 &&
              n.col < cols &&
              n.row >= 0 &&
              n.row < rows &&
              mapLayout[n.row][n.col] === TERRAIN.Wall,
          );
          if (nearWall) {
            tiles.push({ col: c, row: r });
          }
        }
      }
      break;
    }

    default:
      break;
  }

  return tiles.slice(0, count);
}

/**
 * Select a class name for an anchor enemy based on anchor.unit spec.
 */
function resolveAnchorUnitClass(anchor, pool, spawns) {
  if (spawns.some((spawn) => spawn.className === 'Cleric')) {
    pool = { ...pool, base: pool.base.filter((name) => name !== 'Cleric') };
  }
  switch (anchor.unit) {
    case 'highest_level':
      // Placed at the pool's max level via the level branch in generateEnemies.
      // Class is a uniform base-pool pick (never promoted — chokepoint runs in
      // all acts and a promoted unit in act1 would be a difficulty spike).
      if (!pool.base?.length) return null;
      return pool.base[Math.floor(Math.random() * pool.base.length)];
    case 'boss_or_strongest':
      return null; // boss already placed by seize logic; skip
    case 'lance_user': {
      // Find a lance-using class from pool
      const lanceClasses = [...pool.base, ...pool.promoted].filter(
        (c) =>
          c === 'Cavalier' ||
          c === 'Knight' ||
          c === 'Soldier' ||
          c === 'Paladin' ||
          c === 'General' ||
          c === 'Pegasus Knight' ||
          c === 'Falcon Knight' ||
          c === 'Wyvern Rider' ||
          c === 'Wyvern Lord',
      );
      return lanceClasses.length > 0
        ? lanceClasses[Math.floor(Math.random() * lanceClasses.length)]
        : pool.base[Math.floor(Math.random() * pool.base.length)];
    }
    case 'knight': {
      const knightClasses = [...pool.base, ...pool.promoted].filter(
        (c) => c === 'Knight' || c === 'General',
      );
      return knightClasses.length > 0
        ? knightClasses[Math.floor(Math.random() * knightClasses.length)]
        : pool.base[Math.floor(Math.random() * pool.base.length)];
    }
    default:
      if (!pool.base?.length) return null;
      return pool.base[Math.floor(Math.random() * pool.base.length)];
  }
}

// --- Composition-template affinity: class weight resolution ---

/**
 * Resolve the composite weight for a class based on template enemyWeights.
 * A class can match multiple categories — all matching weights are multiplied.
 * Returns 1.0 if no enemyWeights or no categories match.
 */
function resolveClassWeight(className, enemyWeights, classData) {
  if (!enemyWeights) return 1.0;

  const cd = classData?.find((c) => c.name === className);
  if (!cd) return 1.0;

  const moveType = cd.moveType || 'Infantry';
  const profs = cd.weaponProficiencies || '';
  const profList = profs
    .split(',')
    .map((p) => p.trim().split(' ')[0])
    .filter(Boolean);
  const isMelee = profList.some((p) => p === 'Swords' || p === 'Lances' || p === 'Axes');

  let composite = 1.0;
  const matched = [];

  // "infantry" — moveType Infantry AND melee weapons
  if (enemyWeights.infantry !== undefined && moveType === 'Infantry' && isMelee) {
    composite *= enemyWeights.infantry;
    matched.push('infantry');
  }
  // "cavalry" — moveType Cavalry
  if (enemyWeights.cavalry !== undefined && moveType === 'Cavalry') {
    composite *= enemyWeights.cavalry;
    matched.push('cavalry');
  }
  // "flying" — moveType Flying (pegasus/wyvern)
  if (enemyWeights.flying !== undefined && moveType === 'Flying') {
    composite *= enemyWeights.flying;
    matched.push('flying');
  }
  // "archer" — has Bows proficiency
  if (enemyWeights.archer !== undefined && profList.includes('Bows')) {
    composite *= enemyWeights.archer;
    matched.push('archer');
  }
  // "mage" — has Tomes, Light, or Breath proficiency
  if (
    enemyWeights.mage !== undefined &&
    (profList.includes('Tomes') || profList.includes('Light') || profList.includes('Breath'))
  ) {
    composite *= enemyWeights.mage;
    matched.push('mage');
  }
  // "knight" / "armored" — moveType Armored
  if (enemyWeights.knight !== undefined && moveType === 'Armored') {
    composite *= enemyWeights.knight;
    matched.push('knight');
  }
  if (enemyWeights.armored !== undefined && moveType === 'Armored') {
    composite *= enemyWeights.armored;
    matched.push('armored');
  }
  // "healer" — has Staves proficiency (a Cleric)
  if (enemyWeights.healer !== undefined && profList.includes('Staves')) {
    composite *= enemyWeights.healer;
    matched.push('healer');
  }
  // "lance" — has Lances proficiency
  if (enemyWeights.lance !== undefined && profList.includes('Lances')) {
    composite *= enemyWeights.lance;
    matched.push('lance');
  }

  if (DEBUG_MAP_GEN && matched.length > 0) {
    mapGenLog.debug(`Weight: ${className} -> [${matched.join(', ')}] -> x${composite.toFixed(2)}`);
  }

  return composite;
}

/**
 * Pick a class from the pool using template-weighted selection.
 * Falls back to uniform random if no weights are defined.
 * @param {object|null} [soldierWeights] the act boss's own, by class name, over the template's
 *   (BossSoldiers.bossSoldierWeights)
 */
function weightedClassPick(classList, enemyWeights, classData, soldierWeights = null) {
  if ((!enemyWeights && !soldierWeights) || classList.length === 0) {
    return classList[Math.floor(Math.random() * classList.length)];
  }
  const entries = classList.map((name) => ({
    item: name,
    weight: resolveClassWeight(name, enemyWeights, classData) * (soldierWeights?.[name] ?? 1),
  }));
  return weightedPick(entries);
}

// --- Enemy generation ---

function deriveSecondaryRoll(primaryRoll) {
  const seed = Math.trunc(primaryRoll * 0x100000000) >>> 0;
  const mixed = (Math.imul(seed ^ 0x9e3779b9, 1664525) + 1013904223) >>> 0;
  return mixed / 0x100000000;
}

function generateEnemies(
  mapLayout,
  template,
  cols,
  rows,
  terrainData,
  pool,
  count,
  objective,
  act,
  bossData,
  thronePos,
  levelRangeOverride,
  classes,
  extraOptions = {},
) {
  const spawns = [];
  const usedPositions = new Set();
  let soldierWeights = null;

  // For Seize: place boss first
  if (objective === 'seize' && bossData[act]?.length > 0) {
    // One draw (SeatedBoss.resolveSeatedBoss): the rung's difficultyFilter, `bossName`, the
    // boss level bonus and the Revival Stones are its rules.
    const seat = resolveSeatedBoss(
      { ...(extraOptions.seatParams || {}), act, difficultyId: extraOptions.difficultyId },
      { candidates: bossData[act], enemies: extraOptions.enemies, random: () => Math.random() },
    );
    const { bossDef, stones } = seat;
    soldierWeights = bossSoldierWeights(seat, extraOptions.seatParams);

    // Entity boss: place at entitySpawn coords if template provides them
    const entityFootprintInBounds =
      bossDef.isEntity &&
      template.entitySpawn &&
      template.entitySpawn[0] + ENTITY_FOOTPRINT.width <= cols &&
      template.entitySpawn[1] + ENTITY_FOOTPRINT.height <= rows;
    if (bossDef.isEntity && template.entitySpawn && entityFootprintInBounds) {
      const [ec, er] = template.entitySpawn;
      // Mark all footprint tiles as used + ensure Floor terrain.
      // Bounds already guaranteed above, but guard each write defensively so a
      // future footprint change can never extend row arrays past `cols`.
      const floorIdx = terrainNameToIndex('Floor', terrainData);
      for (let dr = 0; dr < ENTITY_FOOTPRINT.height; dr++) {
        for (let dc = 0; dc < ENTITY_FOOTPRINT.width; dc++) {
          const fc = ec + dc;
          const fr = er + dr;
          if (fc >= cols || fr >= rows) continue;
          usedPositions.add(`${fc},${fr}`);
          if (floorIdx >= 0 && mapLayout[fr]) {
            mapLayout[fr][fc] = floorIdx;
          }
        }
      }
      // Restore Throne under entity if footprint overwrote it
      if (thronePos) {
        const throneIdx = terrainNameToIndex('Throne', terrainData);
        if (throneIdx >= 0 && mapLayout[thronePos.row]) {
          mapLayout[thronePos.row][thronePos.col] = throneIdx;
        }
      }
      spawns.push({
        className: bossDef.className,
        level: seat.level,
        col: ec,
        row: er,
        isBoss: true,
        isEntity: true,
        name: bossDef.name,
        ...entityExtraHpSpawn(extraOptions.seatParams),
      });
    } else {
      if (bossDef.isEntity && template.entitySpawn && !entityFootprintInBounds) {
        console.warn(
          `[MapGenerator] Entity boss "${bossDef.name}" entitySpawn ` +
            `[${template.entitySpawn}] 3x3 footprint exceeds map ${cols}x${rows} — ` +
            `falling back to standard boss placement`,
        );
      } else if (bossDef.isEntity) {
        console.warn(
          `[MapGenerator] Entity boss "${bossDef.name}" placed without entitySpawn ` +
            `(template lacks it) — 3x3 form lost`,
        );
      }
      // Standard boss placement on or adjacent to throne
      let bossPos = thronePos;
      if (bossPos) {
        usedPositions.add(`${bossPos.col},${bossPos.row}`);
        spawns.push({
          className: bossDef.className,
          level: seat.level,
          col: bossPos.col,
          row: bossPos.row,
          isBoss: true,
          name: bossDef.name,
          ...(stones > 0 ? { revivalStones: stones } : {}),
          ...bossSpawnBonus(bossDef),
        });
      }
    }
  }

  // Place anchored enemies (if template has anchors)
  const [minLvlAnchor, maxLvlAnchor] = levelRangeOverride || pool.levelRange;
  if (template.anchors && template.anchors.length > 0) {
    for (const anchor of template.anchors) {
      // Skip throne anchors — boss already placed by seize logic
      if (anchor.unit === 'boss_or_strongest') continue;

      const anchorTiles = resolveAnchorPositions(
        anchor,
        mapLayout,
        cols,
        rows,
        terrainData,
        thronePos,
      );
      const anchorClassName = resolveAnchorUnitClass(anchor, pool, spawns);
      if (!anchorClassName || anchorTiles.length === 0) continue;

      for (const tile of anchorTiles) {
        const key = `${tile.col},${tile.row}`;
        if (usedPositions.has(key)) continue;
        if (spawns.length >= count) break;

        const className =
          anchorClassName === 'Cleric' && spawns.some((spawn) => spawn.className === 'Cleric')
            ? resolveAnchorUnitClass(anchor, pool, spawns)
            : anchorClassName;
        if (!className) continue;
        usedPositions.add(key);
        const level =
          anchor.unit === 'highest_level'
            ? maxLvlAnchor
            : minLvlAnchor + Math.floor(Math.random() * (maxLvlAnchor - minLvlAnchor + 1));

        spawns.push({
          className,
          level,
          col: tile.col,
          row: tile.row,
          isBoss: false,
          aiMode: className === 'Cleric' ? 'heal' : undefined,
        });

        if (DEBUG_MAP_GEN)
          mapGenLog.debug(
            `Anchor placed: ${className} at (${tile.col},${tile.row}) for ${anchor.position}`,
          );
      }
    }
  }

  // Get enemy spawn zone positions (a template with groups splits its fillers among its zones
  // below; its first zone stands in here)
  const enemyZone = template.zones.find((z) => z.role === 'enemySpawn');
  let zoneStartCol, zoneEndCol, zoneStartRow, zoneEndRow;
  if (enemyZone) {
    const [x1, y1, x2, y2] = enemyZone.rect;
    zoneStartCol = Math.floor(x1 * cols);
    zoneEndCol = Math.min(Math.ceil(x2 * cols), cols);
    zoneStartRow = Math.floor(y1 * rows);
    zoneEndRow = Math.min(Math.ceil(y2 * rows), rows);
  } else {
    zoneStartCol = Math.floor(cols * 0.6);
    zoneEndCol = cols;
    zoneStartRow = 0;
    zoneEndRow = rows;
  }

  // Collect candidate tiles in enemy zone (not yet filtered by moveType)
  const candidateTiles = [];
  for (let r = zoneStartRow; r < zoneEndRow; r++) {
    for (let c = zoneStartCol; c < zoneEndCol; c++) {
      const key = `${c},${r}`;
      if (!usedPositions.has(key)) {
        candidateTiles.push({ col: c, row: r });
      }
    }
  }

  // Fill remaining enemy slots using terrain-aware weighted selection
  const remaining = count - spawns.length;
  const [minLvl, maxLvl] = levelRangeOverride || pool.levelRange;
  const allClasses = [...pool.base, ...pool.promoted];
  const usePromoted = pool.promoted.length > 0;
  // Share of filler enemies drawn from the promoted pool (enemies.json `promotedShare`).
  const promotedShare = Number.isFinite(Number(pool.promotedShare))
    ? Math.max(0, Math.min(1, Number(pool.promotedShare)))
    : DEFAULT_ENEMY_PROMOTED_SHARE;

  // Template composition weights for class selection
  const enemyWeights = template.enemyWeights || null;

  if (DEBUG_MAP_GEN) {
    mapGenLog.debug(
      `Placing ${remaining} enemies, ${candidateTiles.length} candidate tiles, template=${template.id}`,
    );
    if (enemyWeights) {
      mapGenLog.debug(`Template enemyWeights: ${JSON.stringify(enemyWeights)}`);
    }
  }

  // A template's enemy groups (TemplateLayout.js): each filler slot belongs to a group, and
  // takes a tile from that group's zone (or, when it is full, the next group's with room).
  // No draw of its own: the slots are planned from the shares.
  const groupZones = enemyGroupZones(template);
  const groupPlan = groupZones.length
    ? planGroupSlots(
        groupZones.map((z) => z.group),
        remaining,
      )
    : null;
  const groupTiles = groupPlan
    ? groupZones.map((z) => {
        const b = resolveNormalizedRectBounds(z.rect, cols, rows);
        const tiles = [];
        for (let r = b.startRow; r < b.endRow; r++)
          for (let c = b.startCol; c < b.endCol; c++)
            if (!usedPositions.has(`${c},${r}`)) tiles.push({ col: c, row: r });
        return tiles;
      })
    : null;

  for (let i = 0; i < remaining && (groupPlan || candidateTiles.length > 0); i++) {
    let group = -1;
    let slotTiles = candidateTiles;
    if (groupPlan) {
      group = groupPlan[i];
      if (groupTiles[group].length === 0) group = groupTiles.findIndex((l) => l.length > 0);
      if (group < 0) break;
      slotTiles = groupTiles[group];
    }
    // Pick class using template-weighted selection (a group's role weighs its own slots)
    const slotWeights =
      group >= 0 ? groupEnemyWeights(groupZones[group].group, enemyWeights) : enemyWeights;
    let className;
    if (usePromoted && Math.random() < promotedShare) {
      className = weightedClassPick(pool.promoted, slotWeights, classes, soldierWeights);
    } else if (pool.base.length > 0) {
      className = weightedClassPick(
        spawns.some((s) => s.className === 'Cleric')
          ? pool.base.filter((c) => c !== 'Cleric')
          : pool.base,
        slotWeights,
        classes,
        soldierWeights,
      );
    } else {
      className = weightedClassPick(allClasses, slotWeights, classes, soldierWeights);
    }

    // One Necromancer per battle: a further pick is mapped to the pool's next class (no
    // re-roll, no extra draw: the streams stay where they were).
    className = mapExtraNecromancer(className, spawns, pool);
    // The Lieutenant's stop: a third of it is his own soldiers (mapped too, no draw).
    if (extraOptions.seatParams?.lieutenantMark === true)
      className = classAtMarkedStop(className, spawns, count);
    // The act boss's own: a quarter of them at least are his kind (mapped too, no draw).
    className = classAtBossStop(className, soldierWeights, {
      spawns,
      slotsLeft: remaining - i,
      total: count - 1,
      pool,
    });

    const unit = { className };

    // A formation group's slots take their tiles together once every slot is drawn (below): no
    // tile draw here.
    const inFormation = group >= 0 && Boolean(groupZones[group].group.formation);
    let pos = null;
    const scored = [];
    if (!inFormation) {
      // Score all remaining candidate tiles for this unit
      for (const tile of slotTiles) {
        const s = scoreSpawnTile(tile, unit, terrainData, mapLayout, cols, classes);
        if (s > 0) scored.push({ item: tile, weight: s });
      }

      if (scored.length === 0) {
        if (groupPlan) continue; // this group's zone has nothing this class can stand on
        break; // no passable tiles left for this unit
      }

      // Weighted pick
      pos = weightedPick(scored);

      // Remove chosen tile from candidates (every group's list: zones may overlap)
      for (const list of groupTiles || [candidateTiles]) {
        const idx = list.findIndex((t) => t.col === pos.col && t.row === pos.row);
        if (idx !== -1) list.splice(idx, 1);
      }
      usedPositions.add(`${pos.col},${pos.row}`);
    }

    const level = minLvl + Math.floor(Math.random() * (maxLvl - minLvl + 1));

    // Roll for Sunder weapon
    // Always draw exactly one Math.random() per spawn for RNG stability,
    // regardless of class eligibility for sunder/poison/status staves.
    const cd = classes?.find((c) => c.name === className);
    const primaryProf = cd?.weaponProficiencies?.split(',')[0]?.trim()?.split(' ')[0];
    const canHaveSunder = primaryProf && SUNDER_ELIGIBLE_PROFS.has(primaryProf);
    const sunderChance =
      act === 'act2' && (extraOptions.difficultyId || 'normal') === 'normal'
        ? 0
        : Number(pool.sunderChance || 0);
    const baseRoll = Math.random();
    const sunderRoll = canHaveSunder && sunderChance > 0 ? baseRoll : null;
    const sunderWeapon = sunderRoll !== null && sunderRoll < sunderChance;
    const canHavePoison = !sunderWeapon && primaryProf && POISON_ELIGIBLE_PROFS.has(primaryProf);
    const rawPoisonChance =
      Number(pool.poisonChance || 0) + Number(extraOptions.enemyPoisonChance || 0);
    const poisonChance = Math.max(0, Math.min(1, rawPoisonChance));
    let poisonWeapon = false;
    if (canHavePoison && poisonChance > 0) {
      // Derive poison roll from the base roll to avoid additional RNG draws
      const poisonRoll = deriveSecondaryRoll(baseRoll);
      poisonWeapon = poisonRoll < poisonChance;
    }

    // Status staff assignment, the legacy per-spawn roll (a run saved before the
    // per-battle chance keeps its rung's old config)
    let statusStaff;
    // A per-battle config is rolled once for the map (CasterGear.js), not per spawn.
    const ssCfg = isPerBattleGearConfig(extraOptions.statusStaffConfig)
      ? null
      : extraOptions.statusStaffConfig;
    if (ssCfg && STATUS_STAFF_ELIGIBLE_CLASSES.has(className)) {
      const ssChance = Number(ssCfg[act] || 0);
      const ssMaxPerBattle = ssCfg.maxPerBattle || 0;
      const ssCount = spawns.filter((s) => s.statusStaff).length;
      if (ssChance > 0 && ssCount < ssMaxPerBattle) {
        // Derive status staff roll from base roll chain
        const ssRoll = deriveSecondaryRoll(deriveSecondaryRoll(baseRoll));
        if (ssRoll < ssChance) {
          // 50/50 split: use fractional part of derived roll
          statusStaff = deriveSecondaryRoll(ssRoll) < 0.5 ? 'sleep' : 'silence';
        }
      }
    }

    // Siege weapon assignment, the legacy per-spawn roll (promoted Tome users)
    let siegeWeapon;
    const swCfg = isPerBattleGearConfig(extraOptions.siegeWeaponConfig)
      ? null
      : extraOptions.siegeWeaponConfig;
    if (swCfg && SIEGE_ELIGIBLE_CLASSES.has(className)) {
      const swChance = Number(swCfg[act] || 0);
      const swMaxPerBattle = swCfg.maxPerBattle || 0;
      const swCount = spawns.filter((s) => s.siegeWeapon).length;
      if (swChance > 0 && swCount < swMaxPerBattle) {
        // Derive siege roll from the status staff roll chain
        const siegeRoll = deriveSecondaryRoll(deriveSecondaryRoll(deriveSecondaryRoll(baseRoll)));
        if (siegeRoll < swChance) {
          siegeWeapon = swCfg.weaponName;
        }
      }
    }

    if (DEBUG_MAP_GEN && pos) {
      const tName = terrainData[mapLayout[pos.row][pos.col]]?.name;
      const chosenScore = scored.find((s) => s.item === pos)?.weight;
      mapGenLog.debug(
        `${className} -> (${pos.col},${pos.row}) ${tName} score=${chosenScore} candidates=${scored.length}`,
      );
    }

    spawns.push({
      className,
      level,
      col: pos ? pos.col : null,
      row: pos ? pos.row : null,
      isBoss: false,
      sunderWeapon: sunderWeapon || undefined,
      poisonWeapon: poisonWeapon || undefined,
      statusStaff: statusStaff || undefined,
      // A Cleric heals; a Necromancer holds its post and raises (the existing guard mode).
      aiMode: className === 'Cleric' ? 'heal' : className === 'Necromancer' ? 'guard' : undefined,
      siegeWeapon: siegeWeapon || undefined,
      ...(group >= 0 ? { templateGroup: groupZones[group].group.id } : {}),
    });
  }
  // The formation groups (EnemyFormations.js), in group order, on the tiles left.
  if (groupPlan && groupZones.some((z) => z.group.formation)) {
    placeTemplateFormations(spawns, groupZones, {
      cols,
      rows,
      mapLayout,
      terrainData,
      classes,
      usedPositions,
      playerSpawns: extraOptions.playerSpawns || [],
      thronePos,
    });
  }
  // A group's orders (hold pack, guard post) before the seize guard roll, which skips them.
  if (groupPlan)
    applyTemplateGroupOrders(
      spawns,
      groupZones.map((z) => z.group),
    );

  // Assign guard AI mode only on seize maps to avoid passive enemies on rout maps.
  if (objective === 'seize') {
    const bossHalfCol = Math.floor(cols / 2);
    const bossHalfEnemies = spawns.filter((s) => !s.isBoss && !s.aiMode && s.col >= bossHalfCol);
    const guardRate = 0.15 + Math.random() * 0.1; // 15-25%
    const guardCount = Math.max(0, Math.round(bossHalfEnemies.length * guardRate));
    const shuffledGuards = [...bossHalfEnemies];
    shuffleArray(shuffledGuards);
    for (let i = 0; i < guardCount; i++) {
      shuffledGuards[i].aiMode = 'guard';
      if (DEBUG_MAP_GEN)
        mapGenLog.debug(
          `Guard assigned: ${shuffledGuards[i].className} at (${shuffledGuards[i].col},${shuffledGuards[i].row})`,
        );
    }
  }

  // A template with formations has its opening checked: no foe the army can strike on its first
  // phase is left where fewer than two others answer for it (EnemyFormations.coverOpening).
  if (groupPlan && groupZones.some((z) => z.group.formation)) {
    coverTemplateOpening(spawns, groupZones, {
      cols,
      rows,
      mapLayout,
      terrainData,
      classes,
      playerSpawns: extraOptions.playerSpawns || [],
      act,
      thronePos,
      objective,
    });
  }

  return spawns;
}

/** How much shelter a tile and its four neighbours give (terrain DEF and Avoid). */
function tileCover(tile, mapLayout, terrainData, cols, rows) {
  let total = 0;
  for (const [dc, dr] of [
    [0, 0],
    [0, -1],
    [0, 1],
    [-1, 0],
    [1, 0],
  ]) {
    const col = tile.col + dc;
    const row = tile.row + dr;
    if (col < 0 || col >= cols || row < 0 || row >= rows) continue;
    const t = terrainData[mapLayout[row][col]];
    const weight = dc === 0 && dr === 0 ? 2 : 1;
    // A wall's bonuses read "--": no shelter of its own.
    const def = Number(t?.defBonus);
    const avoid = Number(t?.avoidBonus);
    total +=
      weight * ((Number.isFinite(def) ? def : 0) + (Number.isFinite(avoid) ? avoid : 0) / 10);
  }
  return total;
}

function centreOf(points) {
  const list = points.filter((p) => Number.isFinite(p?.col) && Number.isFinite(p?.row));
  if (!list.length) return null;
  return {
    col: list.reduce((s, p) => s + p.col, 0) / list.length,
    row: list.reduce((s, p) => s + p.row, 0) / list.length,
  };
}

/**
 * Place each formation group's spawns (their tiles were left open in the slot loop), in group
 * order, on the free tiles of its zone, facing the army's start. A spawn no tile fits is dropped,
 * as a slot with no standable tile always was. Mutates `spawns` and `usedPositions`.
 */
function placeTemplateFormations(spawns, groupZones, ctx) {
  const { cols, rows, mapLayout, terrainData, classes, usedPositions, playerSpawns, thronePos } =
    ctx;
  const army = centreOf(playerSpawns) || { col: 0, row: rows / 2 };
  groupZones.forEach((zone) => {
    const group = zone.group;
    if (!group.formation) return;
    const members = spawns.filter((s) => s.templateGroup === group.id && s.col === null);
    if (!members.length) return;
    const b = resolveNormalizedRectBounds(zone.rect, cols, rows);
    const tiles = [];
    for (let r = b.startRow; r < b.endRow; r++)
      for (let c = b.startCol; c < b.endCol; c++)
        if (!usedPositions.has(`${c},${r}`)) tiles.push({ col: c, row: r });
    const zoneCentre = centreOf(tiles) || army;
    const coreIndex = hasTemplateCaptain(group) ? captainIndexOf(members) : -1;
    const placed = placeFormation({
      formation: group.formation,
      members: members.map((s, i) => ({
        back: isBackLineClass(s.className, classes),
        core: i === coreIndex,
      })),
      tiles,
      standScore: (tile, i) =>
        scoreSpawnTile(tile, members[i], terrainData, mapLayout, cols, classes),
      cover: (tile) => tileCover(tile, mapLayout, terrainData, cols, rows),
      facing: { dc: army.col - zoneCentre.col, dr: army.row - zoneCentre.row },
      random: () => Math.random(),
      // A garrison whose zone holds the throne gathers around it.
      heart:
        thronePos &&
        thronePos.col >= b.startCol &&
        thronePos.col < b.endCol &&
        thronePos.row >= b.startRow &&
        thronePos.row < b.endRow
          ? thronePos
          : null,
    });
    members.forEach((s, i) => {
      if (!placed[i]) return;
      s.col = placed[i].col;
      s.row = placed[i].row;
      usedPositions.add(`${s.col},${s.row}`);
    });
  });
  // A member the zone had no room for never stands.
  for (let i = spawns.length - 1; i >= 0; i--) if (spawns[i].col === null) spawns.splice(i, 1);
}

/** EnemyFormations.coverOpening over a formation template's grouped spawns, in their zones. */
function coverTemplateOpening(spawns, groupZones, ctx) {
  const { cols, rows, mapLayout, terrainData, classes } = ctx;
  const zoneById = new Map(groupZones.map((z) => [z.group.id, z]));
  const tilesById = new Map();
  const zoneTiles = (id) => {
    if (!tilesById.has(id)) {
      const b = resolveNormalizedRectBounds(zoneById.get(id).rect, cols, rows);
      const tiles = [];
      for (let r = b.startRow; r < b.endRow; r++)
        for (let c = b.startCol; c < b.endCol; c++) tiles.push({ col: c, row: r });
      tilesById.set(id, tiles);
    }
    return tilesById.get(id);
  };
  coverOpening({
    spawns,
    tilesFor: (i) => {
      const s = spawns[i];
      return s.isBoss || !zoneById.has(s.templateGroup) ? null : zoneTiles(s.templateGroup);
    },
    standScore: (tile, i) => scoreSpawnTile(tile, spawns[i], terrainData, mapLayout, cols, classes),
    scan: {
      mapLayout,
      terrainData,
      classes,
      playerSpawns: ctx.playerSpawns,
      act: ctx.act,
      thronePos: ctx.thronePos,
      objective: ctx.objective,
    },
  });
}

export function rollEnemyCount({
  deployCount,
  deployCountCap = 0,
  act,
  row,
  isBoss,
  tiles,
  densityCap,
  enemyCountBonus = 0,
  enemyCountBase = 0,
  isAmbush = false,
}) {
  const actOffsets = ENEMY_COUNT_OFFSET[act];
  let offset;
  if (actOffsets) {
    if (isBoss && actOffsets.boss) offset = actOffsets.boss;
    else if (row !== undefined && actOffsets[row]) offset = actOffsets[row];
    else offset = actOffsets.default || [1, 2];
  } else {
    offset = [2, 3]; // fallback for unmapped acts (postAct)
  }
  const [minOff, maxOff] = offset;
  const scaledDeployment =
    act === 'act1' && deployCountCap > 0 ? Math.min(deployCount, deployCountCap) : deployCount;
  // A difficulty's base is a floor, never a replacement: a bigger army still meets
  // more enemies, so a harder rung never fields fewer than an easier one.
  const base = Math.max(Math.trunc(enemyCountBase) || 0, scaledDeployment);
  const count =
    base + minOff + Math.floor(Math.random() * (maxOff - minOff + 1)) + Math.trunc(enemyCountBonus);

  // Village ambush cap: surprise fights should be lighter than regular battles
  // Act 1: deployCount + 1; later acts: deployCount + 2
  if (isAmbush) {
    const ambushCap = deployCount + (act === 'act1' ? 1 : 2);
    const densityMax = getEnemyDensityCapByTiles(tiles, densityCap);
    return Math.min(count, ambushCap, densityMax);
  }

  // Density safety cap from tile table (prevents overcrowding)
  const cap = getEnemyDensityCapByTiles(tiles, densityCap);
  return Math.min(count, cap);
}

function getEnemyDensityCapByTiles(tiles, densityCap) {
  const keys = Object.keys(densityCap)
    .map(Number)
    .sort((a, b) => a - b);
  let cap = Infinity;
  for (const k of keys) {
    if (k <= tiles) cap = densityCap[String(k)][1];
  }
  return cap;
}

// --- Reachability check ---

function ensureReachability(
  mapLayout,
  cols,
  rows,
  terrainData,
  playerSpawn,
  enemySpawns,
  thronePos,
  biome,
) {
  // BFS from player spawn using Infantry movement
  const reachable = bfs(mapLayout, cols, rows, terrainData, playerSpawn, 'Infantry');

  // Collect all targets that must be reachable
  const targets = enemySpawns.map((e) => ({ col: e.col, row: e.row }));
  if (thronePos) targets.push(thronePos);

  for (const target of targets) {
    if (reachable.has(`${target.col},${target.row}`)) continue;

    // Target unreachable — carve a path from the nearest reachable tile
    carvePath(mapLayout, cols, rows, terrainData, playerSpawn, target, reachable, biome);

    // Re-run BFS after carving (reachability may have expanded)
    const newReachable = bfs(mapLayout, cols, rows, terrainData, playerSpawn, 'Infantry');
    reachable.clear();
    for (const key of newReachable) reachable.add(key);
  }
}

function bfs(mapLayout, cols, rows, terrainData, start, moveType) {
  if (!start) return new Set();
  return bfsFromSources(mapLayout, cols, rows, terrainData, [start], moveType);
}

function bfsFromSources(mapLayout, cols, rows, terrainData, sources, moveType) {
  const visited = new Set();
  const queue = [];

  for (const source of sources || []) {
    if (!source) continue;
    if (source.col < 0 || source.col >= cols || source.row < 0 || source.row >= rows) continue;
    if (!isPassable(terrainData, mapLayout[source.row][source.col], moveType)) continue;
    const key = `${source.col},${source.row}`;
    if (visited.has(key)) continue;
    visited.add(key);
    queue.push({ col: source.col, row: source.row });
  }

  while (queue.length > 0) {
    const { col, row } = queue.shift();
    const neighbors = getCardinalNeighbors(col, row, cols, rows);
    for (const neighbor of neighbors) {
      const key = `${neighbor.col},${neighbor.row}`;
      if (visited.has(key)) continue;
      if (!isPassable(terrainData, mapLayout[neighbor.row][neighbor.col], moveType)) continue;
      visited.add(key);
      queue.push(neighbor);
    }
  }
  return visited;
}

function carvePath(mapLayout, cols, rows, terrainData, start, target, reachable, biome) {
  carvePathForMoveType(
    mapLayout,
    cols,
    rows,
    terrainData,
    start,
    target,
    reachable,
    'Infantry',
    cols + rows,
    biome,
  );
}

function carvePathForMoveType(
  mapLayout,
  cols,
  rows,
  terrainData,
  start,
  target,
  reachable,
  moveType,
  maxConversions,
  biome,
) {
  if (!start || !target || maxConversions <= 0) return 0;
  const fallback = getFallbackPassable(biome);

  // Simple A*-like greedy carve: step from target toward start,
  // converting impassable tiles to passable terrain or Bridge (over water)
  let cur = { col: target.col, row: target.row };
  const maxSteps = cols + rows; // safety limit
  let conversions = 0;

  for (let i = 0; i < maxSteps; i++) {
    const key = `${cur.col},${cur.row}`;
    if (reachable.has(key)) break; // Connected!

    // Make current tile passable
    const tIdx = mapLayout[cur.row][cur.col];
    if (!isPassable(terrainData, tIdx, moveType)) {
      if (conversions >= maxConversions) break;
      if (tIdx === TERRAIN.Water) {
        mapLayout[cur.row][cur.col] = TERRAIN.Bridge;
      } else {
        mapLayout[cur.row][cur.col] = fallback;
      }
      conversions++;
    }

    if (cur.col === start.col && cur.row === start.row) {
      break;
    }

    // Step toward start (prefer axis with larger distance)
    const dc = Math.sign(start.col - cur.col);
    const dr = Math.sign(start.row - cur.row);
    if (Math.abs(start.col - cur.col) >= Math.abs(start.row - cur.row)) {
      cur = { col: cur.col + dc, row: cur.row };
    } else {
      cur = { col: cur.col, row: cur.row + dr };
    }
  }

  return conversions;
}

function ensureCavalryAdvanceGuarantees({
  mapLayout,
  cols,
  rows,
  terrainData,
  playerSpawns,
  enemySpawns,
  npcSpawn,
  objective,
  thronePos,
  escapeTiles,
  biome,
}) {
  const cavalrySources = getCavalrySources(mapLayout, terrainData, playerSpawns, biome);
  if (cavalrySources.length === 0) return;

  const occupied = buildOccupiedSet(playerSpawns, enemySpawns, npcSpawn);
  const engagementCandidates = collectUnoccupiedAdjacentTiles(enemySpawns, cols, rows, occupied);
  // Engagement and throne pressure each get their own carve budget so one goal
  // cannot starve the other on seize maps.
  ensureCavalryCanReachCandidates(
    mapLayout,
    cols,
    rows,
    terrainData,
    cavalrySources,
    engagementCandidates,
    biome,
  );

  // Escape maps: mounted units must also be able to reach the exits.
  if (objective === 'escape' && Array.isArray(escapeTiles) && escapeTiles.length > 0) {
    const escapeCandidates = [...escapeTiles, ...collectAdjacentTiles(escapeTiles, cols, rows)];
    ensureCavalryCanReachCandidates(
      mapLayout,
      cols,
      rows,
      terrainData,
      cavalrySources,
      escapeCandidates,
      biome,
    );
  }

  if (objective !== 'seize' || !thronePos) return;
  // Seize pressure should still apply when throne-adjacent tiles are currently occupied.
  // Occupied neighbors can represent current defenders, and cavalry should be able to
  // advance to contest those positions even if they are not free landing tiles yet.
  const thronePressureCandidates = collectAdjacentTiles([thronePos], cols, rows);
  ensureCavalryCanReachCandidates(
    mapLayout,
    cols,
    rows,
    terrainData,
    cavalrySources,
    thronePressureCandidates,
    biome,
  );
}

function ensureCavalryCanReachCandidates(
  mapLayout,
  cols,
  rows,
  terrainData,
  sources,
  candidates,
  biome,
) {
  if (!Array.isArray(sources) || sources.length === 0) return;
  if (!Array.isArray(candidates) || candidates.length === 0) return;

  let reachable = bfsFromSources(mapLayout, cols, rows, terrainData, sources, 'Cavalry');
  if (hasReachableCandidate(reachable, candidates)) return;

  let remainingConversions = CAVALRY_CARVE_MAX_CONVERSIONS;
  while (remainingConversions > 0) {
    const rankedTarget = pickBestCavalryTarget(mapLayout, terrainData, sources, candidates);
    if (!rankedTarget) break;

    const conversions = carvePathForMoveType(
      mapLayout,
      cols,
      rows,
      terrainData,
      rankedTarget.source,
      rankedTarget.target,
      reachable,
      'Cavalry',
      remainingConversions,
      biome,
    );
    if (conversions <= 0) break;

    remainingConversions -= conversions;
    reachable = bfsFromSources(mapLayout, cols, rows, terrainData, sources, 'Cavalry');
    if (hasReachableCandidate(reachable, candidates)) break;
  }
}

function getCavalrySources(mapLayout, terrainData, playerSpawns, biome) {
  const passableSources = (playerSpawns || []).filter((spawn) =>
    isPassable(terrainData, mapLayout[spawn.row][spawn.col], 'Cavalry'),
  );
  if (passableSources.length > 0) {
    return passableSources;
  }

  const fallback = [...(playerSpawns || [])].sort(compareTilesByRowCol)[0];
  if (!fallback) return [];

  const tileIndex = mapLayout[fallback.row][fallback.col];
  if (!isPassable(terrainData, tileIndex, 'Cavalry')) {
    mapLayout[fallback.row][fallback.col] =
      tileIndex === TERRAIN.Water ? TERRAIN.Bridge : getFallbackPassable(biome);
  }
  return [fallback];
}

function buildOccupiedSet(playerSpawns, enemySpawns, npcSpawn) {
  const occupied = new Set();
  for (const spawn of playerSpawns || []) {
    occupied.add(`${spawn.col},${spawn.row}`);
  }
  for (const spawn of enemySpawns || []) {
    occupied.add(`${spawn.col},${spawn.row}`);
  }
  if (npcSpawn) {
    occupied.add(`${npcSpawn.col},${npcSpawn.row}`);
  }
  return occupied;
}

function collectUnoccupiedAdjacentTiles(origins, cols, rows, occupied) {
  const allAdjacentTiles = collectAdjacentTiles(origins, cols, rows);
  if (!occupied) return allAdjacentTiles;

  return allAdjacentTiles.filter((tile) => !occupied.has(`${tile.col},${tile.row}`));
}

function collectAdjacentTiles(origins, cols, rows) {
  const tiles = [];
  const seen = new Set();

  for (const origin of origins || []) {
    if (!origin) continue;
    const neighbors = getCardinalNeighbors(origin.col, origin.row, cols, rows);
    for (const tile of neighbors) {
      const key = `${tile.col},${tile.row}`;
      if (seen.has(key)) continue;
      seen.add(key);
      tiles.push(tile);
    }
  }

  return tiles;
}

function hasReachableCandidate(reachable, candidates) {
  return candidates.some((tile) => reachable.has(`${tile.col},${tile.row}`));
}

function pickBestCavalryTarget(mapLayout, terrainData, sources, candidates) {
  const ranked = [];
  for (const candidate of candidates) {
    const nearestSource = pickNearestSource(candidate, sources);
    if (!nearestSource) continue;
    ranked.push({
      source: nearestSource,
      target: candidate,
      distance: manhattanDistance(nearestSource, candidate),
      passableRank: isPassable(terrainData, mapLayout[candidate.row][candidate.col], 'Cavalry')
        ? 0
        : 1,
    });
  }

  ranked.sort(compareTargetRanks);
  return ranked[0] || null;
}

function pickNearestSource(target, sources) {
  let best = null;
  for (const source of sources || []) {
    if (!source) continue;
    if (!best) {
      best = source;
      continue;
    }
    const distance = manhattanDistance(source, target);
    const bestDistance = manhattanDistance(best, target);
    if (distance < bestDistance) {
      best = source;
      continue;
    }
    if (distance === bestDistance && compareTilesByRowCol(source, best) < 0) {
      best = source;
    }
  }
  return best;
}

function compareTargetRanks(a, b) {
  if (a.passableRank !== b.passableRank) return a.passableRank - b.passableRank;
  if (a.distance !== b.distance) return a.distance - b.distance;
  return compareTilesByRowCol(a.target, b.target);
}

function compareTilesByRowCol(a, b) {
  if (a.row !== b.row) return a.row - b.row;
  return a.col - b.col;
}

function manhattanDistance(a, b) {
  return Math.abs(a.col - b.col) + Math.abs(a.row - b.row);
}

function getCardinalNeighbors(col, row, cols, rows) {
  const neighbors = [];
  const candidates = [
    { col: col - 1, row },
    { col: col + 1, row },
    { col, row: row - 1 },
    { col, row: row + 1 },
  ];
  for (const neighbor of candidates) {
    if (neighbor.col < 0 || neighbor.col >= cols || neighbor.row < 0 || neighbor.row >= rows)
      continue;
    neighbors.push(neighbor);
  }
  return neighbors;
}

// --- Bridge enforcement for river templates ---

function ensureBridges(mapLayout, cols, rows, terrainData, minBridges) {
  const midStartCol = Math.floor(cols * 0.35);
  const midEndCol = Math.ceil(cols * 0.65);

  // A "crossing row" = no Water tiles remain in the river zone (all passable).
  // A "candidate row" = has at least one Water tile that can be converted.
  const crossingRows = [];
  const candidateRows = [];
  for (let r = 0; r < rows; r++) {
    let hasWater = false;
    for (let c = midStartCol; c < midEndCol; c++) {
      if (mapLayout[r][c] === TERRAIN.Water) {
        hasWater = true;
        break;
      }
    }
    if (!hasWater) {
      // Check that row actually has bridge tiles (not just land with no river)
      let hasBridge = false;
      for (let c = midStartCol; c < midEndCol; c++) {
        if (mapLayout[r][c] === TERRAIN.Bridge) {
          hasBridge = true;
          break;
        }
      }
      if (hasBridge) crossingRows.push(r);
    } else {
      candidateRows.push(r);
    }
  }

  // Add full-row bridge crossings until we reach minBridges
  while (crossingRows.length < minBridges && candidateRows.length > 0) {
    const targetRow = Math.floor((rows * (crossingRows.length + 1)) / (minBridges + 1));
    // Find closest candidate row to evenly-spaced target
    candidateRows.sort((a, b) => Math.abs(a - targetRow) - Math.abs(b - targetRow));
    const bestRow = candidateRows.shift();
    // Convert ALL water tiles in this row within river zone to Bridge
    for (let c = midStartCol; c < midEndCol; c++) {
      if (mapLayout[bestRow][c] === TERRAIN.Water) {
        mapLayout[bestRow][c] = TERRAIN.Bridge;
      }
    }
    crossingRows.push(bestRow);
  }
}

// --- NPC spawn for recruit battles ---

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

function getUsedRecruitNameSet(usedRecruitNames = {}) {
  const used = new Set();
  for (const value of Object.values(usedRecruitNames || {})) {
    if (!Array.isArray(value)) continue;
    for (const name of value) {
      if (typeof name === 'string' && name.trim().length > 0) used.add(name);
    }
  }
  return used;
}

function makeUniqueRecruitName(baseName, usedNames) {
  const safeBase =
    typeof baseName === 'string' && baseName.trim().length > 0 ? baseName.trim() : 'Recruit';
  if (!usedNames.has(safeBase)) return safeBase;

  for (let i = 2; i <= 99; i++) {
    const candidate = `${safeBase} ${toRomanNumeral(i)}`;
    if (!usedNames.has(candidate)) return candidate;
  }

  let i = 2;
  while (true) {
    const candidate = `${safeBase} ${i}`;
    if (!usedNames.has(candidate)) return candidate;
    i++;
  }
}

function trackRecruitNameUsage(usedRecruitNames, className, name) {
  if (!usedRecruitNames || typeof usedRecruitNames !== 'object') return;
  const classKey =
    typeof className === 'string' && className.trim().length > 0 ? className.trim() : 'Recruit';

  if (!Array.isArray(usedRecruitNames[classKey])) usedRecruitNames[classKey] = [];
  if (!usedRecruitNames[classKey].includes(name)) usedRecruitNames[classKey].push(name);

  if (!Array.isArray(usedRecruitNames.__all__)) usedRecruitNames.__all__ = [];
  if (!usedRecruitNames.__all__.includes(name)) usedRecruitNames.__all__.push(name);
}

function generateNPCSpawn(
  mapLayout,
  cols,
  rows,
  terrainData,
  playerSpawns,
  enemySpawns,
  recruitPool,
  template,
  classesData,
  weaponsData,
  usedRecruitNames = {},
  biome,
  preview = null,
  reservedNames = [],
  captor = null,
) {
  const { classPool, namePool, levelRange } = recruitPool;
  // The node's preview (RecruitNodeSystem) fixes who waits here: the Loom already
  // showed this class and name, so no draw may change them.
  const hasPreview =
    typeof preview?.className === 'string' &&
    preview.className.trim() &&
    typeof preview?.name === 'string' &&
    preview.name.trim();
  // If we have classPool (new structure), pick from it. Else fall back to pool (old structure).
  const className = hasPreview
    ? preview.className
    : classPool
      ? classPool[Math.floor(Math.random() * classPool.length)]
      : recruitPool.pool[Math.floor(Math.random() * recruitPool.pool.length)].className;

  // Pick name from pool, avoiding duplicates in current run and names other recruit
  // nodes have already promised (RunManager.getPromisedRecruitNames).
  const usedGlobalNames = getUsedRecruitNameSet(usedRecruitNames);
  for (const reserved of Array.isArray(reservedNames) ? reservedNames : [])
    if (typeof reserved === 'string' && reserved.trim()) usedGlobalNames.add(reserved.trim());
  let name = makeUniqueRecruitName(className, usedGlobalNames); // Fallback
  if (hasPreview) {
    // The preview is a promise: the Loom showed this name, so it is kept even when a
    // legacy save already holds a namesake (unit identity, not the name, tells them
    // apart — UnitIdentity.js). New runs never get there: other unit sources skip
    // names a pending recruit node has promised.
    name = preview.name;
    trackRecruitNameUsage(usedRecruitNames, className, name);
  } else if (namePool && namePool[className]) {
    const classNames = namePool[className];
    const usedByClass = Array.isArray(usedRecruitNames[className])
      ? usedRecruitNames[className]
      : [];
    const available = classNames.filter((n) => !usedByClass.includes(n) && !usedGlobalNames.has(n));

    if (available.length > 0) {
      name = available[Math.floor(Math.random() * available.length)];
    } else {
      const globallyAvailable = classNames.filter((n) => !usedGlobalNames.has(n));
      if (globallyAvailable.length > 0) {
        name = globallyAvailable[Math.floor(Math.random() * globallyAvailable.length)];
      } else {
        const baseName = classNames[Math.floor(Math.random() * classNames.length)] || className;
        name = makeUniqueRecruitName(baseName, usedGlobalNames);
      }
    }
    // Track as used
    trackRecruitNameUsage(usedRecruitNames, className, name);
  } else if (recruitPool.pool) {
    // Old structure fallback
    const entry = recruitPool.pool.find((p) => p.className === className) || recruitPool.pool[0];
    name = makeUniqueRecruitName(entry.name, usedGlobalNames);
    trackRecruitNameUsage(usedRecruitNames, className, name);
  }

  const [minLvl, maxLvl] = levelRange;
  // The battle rescales the level from the roster (RecruitNodeSystem); a previewed
  // recruit spends no draw on it.
  const level = hasPreview ? minLvl : minLvl + Math.floor(Math.random() * (maxLvl - minLvl + 1));

  // The NPC must be able to stand on its tile: a Cavalry/Flying recruit placed on
  // Infantry-only terrain (e.g. Mountain) would sit on an impassable square. Require
  // passability for BOTH Infantry (player-reach guarantee) and the NPC's move type.
  // The unit that spawns can differ from the preview's class (a lord roll turns a
  // Myrmidon preview into Rowan, Cavalry): RunManager resolves it first and passes
  // it as `spawnClassName` (RecruitNodeSystem.resolveRecruitNodeSpawnClass).
  const spawnClassName =
    hasPreview && typeof preview.spawnClassName === 'string' && preview.spawnClassName.trim()
      ? preview.spawnClassName.trim()
      : className;
  const npcMoveType = classesData?.find((c) => c.name === spawnClassName)?.moveType || 'Infantry';
  const spawnFields = spawnClassName !== className ? { spawnClassName } : {};
  const npcTilePassable = (idx) =>
    isPassable(terrainData, idx, 'Infantry') && isPassable(terrainData, idx, npcMoveType);

  // A rescue's recruit is held beside the captor, wherever that is.
  if (captor) {
    const held = pickPrisonerTile({
      captor,
      cols,
      rows,
      playerSpawns,
      occupied: new Set([...playerSpawns, ...enemySpawns].map((s) => `${s.col},${s.row}`)),
      standable: (c, r) =>
        npcTilePassable(mapLayout[r][c]) &&
        !RECRUIT_TILE_EXCLUDED.has(terrainData[mapLayout[r][c]]?.name),
    });
    if (held) return { className, name, level, ...held, ...spawnFields };
  }

  // Reachable-and-safe placement (strategy-layer spec): a lord on the nearest spawn
  // reaches the recruit's side within two turns, no foe can strike the recruit in
  // the first enemy phase, and cover is preferred.
  const safe = pickRecruitSpawnTile({
    mapLayout,
    cols,
    rows,
    terrainData,
    playerSpawns,
    enemySpawns,
    classesData,
    weaponsData,
    tilePassable: npcTilePassable,
  });
  if (safe) {
    return { className, name, level, col: safe.col, row: safe.row, ...spawnFields };
  }

  // Occupied positions
  const occupied = new Set();
  for (const s of playerSpawns) occupied.add(`${s.col},${s.row}`);
  for (const s of enemySpawns) occupied.add(`${s.col},${s.row}`);

  // D2: River map NPC spawn bias — tighter range for river templates
  const isRiverTemplate =
    template &&
    (template.id === 'river_crossing' ||
      (template.zones && template.zones.some((z) => z.terrain && z.terrain.Water >= 50)));
  const tightStartCol = Math.floor(cols * 0.2);
  const tightEndCol = Math.ceil(cols * 0.4);
  const wideStartCol = Math.floor(cols * 0.2);
  const wideEndCol = Math.ceil(cols * 0.55);

  if (DEBUG_MAP_GEN) {
    mapGenLog.debug(`NPC Spawn template=${template?.id}, isRiver=${isRiverTemplate}`);
    if (isRiverTemplate)
      mapGenLog.debug(
        `NPC Spawn river bias: trying tight zone [${tightStartCol}-${tightEndCol}] first`,
      );
  }

  // Pre-compute enemy turn-1 reach for D3 threat radius check
  const enemyReach = computeEnemyReach(enemySpawns, classesData, weaponsData);

  // Find candidates in a column range with distance and threat checks
  function findCandidates(startCol, endCol) {
    const cands = [];
    for (let r = 0; r < rows; r++) {
      for (let c = startCol; c < endCol; c++) {
        const key = `${c},${r}`;
        if (occupied.has(key)) continue;
        if (!npcTilePassable(mapLayout[r][c])) continue;
        const minPlayerDist = Math.min(
          ...playerSpawns.map((s) => Math.abs(s.col - c) + Math.abs(s.row - r)),
        );
        const minEnemyDist = Math.min(
          ...enemySpawns.map((s) => Math.abs(s.col - c) + Math.abs(s.row - r)),
        );
        if (minPlayerDist >= 2 && minEnemyDist >= 4) {
          cands.push({ col: c, row: r, playerDist: minPlayerDist });
        }
      }
    }
    return cands;
  }

  // D2: Try tight zone first for river maps, then fall back to wide zone
  let candidates;
  if (isRiverTemplate) {
    candidates = findCandidates(tightStartCol, tightEndCol);
    if (DEBUG_MAP_GEN)
      mapGenLog.debug(`NPC Spawn river tight zone: ${candidates.length} candidates`);
    if (candidates.length === 0) {
      candidates = findCandidates(wideStartCol, wideEndCol);
      if (DEBUG_MAP_GEN)
        mapGenLog.debug(`NPC Spawn river fallback to wide zone: ${candidates.length} candidates`);
    }
  } else {
    candidates = findCandidates(wideStartCol, wideEndCol);
  }

  // D3: Threat radius rejection — pick candidate, reject if >2 enemies in turn-1 reach
  let pos = null;
  if (candidates.length > 0) {
    candidates.sort((a, b) => a.playerDist - b.playerDist);
    const pickPool = candidates.slice(0, Math.max(1, Math.ceil(candidates.length / 2)));
    shuffleArray(pickPool);

    const maxRetries = Math.min(10, pickPool.length);
    for (let attempt = 0; attempt < maxRetries; attempt++) {
      const candidate = pickPool[attempt];
      const threatsInRange = countThreats(candidate.col, candidate.row, enemyReach);
      if (DEBUG_MAP_GEN) {
        mapGenLog.debug(
          `NPC Spawn attempt ${attempt + 1}: (${candidate.col},${candidate.row}) threats=${threatsInRange} ${threatsInRange > 2 ? 'REJECTED' : 'ACCEPTED'}`,
        );
      }
      if (threatsInRange <= 2) {
        pos = candidate;
        break;
      }
    }
    // If all retries failed, place anyway with warning
    if (!pos) {
      pos = pickPool[0];
      if (DEBUG_MAP_GEN)
        mapGenLog.debug(
          `NPC Spawn all ${maxRetries} retries exceeded threat limit, placing at (${pos.col},${pos.row}) anyway`,
        );
    }
  } else {
    // Fallback: any passable tile in wide zone (relax distance constraints)
    const fallback = [];
    for (let r = 0; r < rows; r++) {
      for (let c = wideStartCol; c < wideEndCol; c++) {
        const key = `${c},${r}`;
        if (occupied.has(key)) continue;
        if (npcTilePassable(mapLayout[r][c])) fallback.push({ col: c, row: r });
      }
    }
    if (fallback.length > 0) {
      pos = fallback[Math.floor(Math.random() * fallback.length)];
    } else {
      // Ultimate fallback: map center forced to passable terrain
      const centerCol = Math.floor(cols / 2);
      const centerRow = Math.floor(rows / 2);
      mapLayout[centerRow][centerCol] = getFallbackPassable(biome);
      pos = { col: centerCol, row: centerRow };
    }
    if (DEBUG_MAP_GEN) mapGenLog.debug(`NPC Spawn fallback placement at (${pos.col},${pos.row})`);
  }

  return {
    className,
    name,
    level,
    col: pos.col,
    row: pos.row,
    ...spawnFields,
  };
}

// --- Recruit placement (strategy-layer spec) ---------------------------------------

// Lord path cost to stand beside the recruit. `max` is two moves at MOV 4 (reachable
// by the second player phase). The preferred window straddles one infantry move (MOV 5):
// close enough that the recruit sits on the player's half of an act-1 map, far enough
// that a rescue usually means stepping toward the hunters rather than a free Talk
// (sim/strategy.js --section spawn, docs/specs/strategy-layer.md).
export const RECRUIT_REACH_BAND = Object.freeze({ min: 2, max: 8, preferMin: 4, preferMax: 7 });
const RECRUIT_TILE_EXCLUDED = new Set([
  'Lava Crack',
  'Acidic Swamp',
  'Acidic Bog',
  'Ice',
  'Throne',
  'Ballista',
  'Abyss',
  'Chest',
]);

/**
 * The rung's par offset for an objective in this act: a number for every act, or a
 * table by act ({ act4: -2 }; an act it leaves out has none).
 */
export function objectiveParOffsetFor(objectiveParOffset, objective, act) {
  const entry = objectiveParOffset?.[objective];
  const offset = entry && typeof entry === 'object' ? entry[act || 'act1'] : entry;
  return Number.isInteger(offset) ? offset : 0;
}

/** `parOffset` (and on seize its `parFloor`) for a rung with an objective par offset. */
function parOffsetConfig(params, objective, map) {
  const offset = objectiveParOffsetFor(params.objectiveParOffset, objective, params.act);
  if (offset === 0) return {};
  const floor = objective === 'seize' ? seizeParFloor(map) : null;
  return { parOffset: offset, ...(Number.isInteger(floor) ? { parFloor: floor } : {}) };
}

function moveCostOf(terrainData, idx, moveType) {
  const t = terrainData[idx];
  if (!t) return Infinity;
  const raw = t.moveCost?.[moveType];
  if (raw === '--' || raw === undefined) return Infinity;
  const n = parseInt(raw, 10);
  return Number.isFinite(n) ? n : Infinity;
}

/**
 * Multi-source shortest path (Dial's bucket queue; step costs are small integers):
 * cost for `moveType` to enter each tile from any source. Returns a Float64Array
 * indexed row * cols + col (Infinity = unreachable within `limit`).
 */
function costField(mapLayout, cols, rows, terrainData, sources, moveType, limit = Infinity) {
  const n = cols * rows;
  const dist = new Float64Array(n).fill(Infinity);
  const stepCost = new Float64Array(n);
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < cols; c++)
      stepCost[r * cols + c] = moveCostOf(terrainData, mapLayout[r][c], moveType);
  const buckets = [[]];
  for (const s of sources) {
    if (s.col < 0 || s.row < 0 || s.col >= cols || s.row >= rows) continue;
    const i = s.row * cols + s.col;
    if (dist[i] === 0) continue;
    dist[i] = 0;
    buckets[0].push(i);
  }
  for (let d = 0; d < buckets.length; d++) {
    const bucket = buckets[d];
    if (!bucket) continue;
    for (let k = 0; k < bucket.length; k++) {
      const i = bucket[k];
      if (dist[i] !== d) continue;
      const c = i % cols;
      const r = (i - c) / cols;
      for (let dir = 0; dir < 4; dir++) {
        const nc = dir === 0 ? c : dir === 1 ? c : dir === 2 ? c - 1 : c + 1;
        const nr = dir === 0 ? r - 1 : dir === 1 ? r + 1 : r;
        if (nc < 0 || nr < 0 || nc >= cols || nr >= rows) continue;
        const j = nr * cols + nc;
        const step = stepCost[j];
        if (!Number.isFinite(step)) continue;
        const nd = d + step;
        if (nd > limit || nd >= dist[j]) continue;
        dist[j] = nd;
        (buckets[nd] ||= []).push(j);
      }
    }
  }
  return dist;
}

/**
 * For every tile, how many enemies could strike it by the end of their first and of
 * their second move (real terrain costs, units ignored, a class's estimated reach).
 */
function enemyStrikeCounts(
  mapLayout,
  cols,
  rows,
  terrainData,
  enemySpawns,
  classesData,
  weaponsData,
) {
  const n = cols * rows;
  const turn1 = new Uint8Array(n);
  const turn2 = new Uint8Array(n);
  const mark1 = new Uint8Array(n);
  const mark2 = new Uint8Array(n);
  for (const e of enemySpawns) {
    const cd = classesData?.find((c) => c.name === e.className);
    const mov = cd?.baseStats?.MOV || 4;
    const moveType = cd?.moveType || 'Infantry';
    const range = estimateMaxWeaponRange(e.className, classesData, weaponsData);
    const reach = costField(mapLayout, cols, rows, terrainData, [e], moveType, mov * 2);
    mark1.fill(0);
    mark2.fill(0);
    for (let i = 0; i < n; i++) {
      const d = reach[i];
      if (!Number.isFinite(d)) continue;
      const c0 = i % cols;
      const r0 = (i - c0) / cols;
      const first = d <= mov;
      for (let dc = -range; dc <= range; dc++)
        for (let dr = -range; dr <= range; dr++) {
          const m = Math.abs(dc) + Math.abs(dr);
          if (m < 1 || m > range) continue;
          const c = c0 + dc;
          const r = r0 + dr;
          if (c < 0 || r < 0 || c >= cols || r >= rows) continue;
          const j = r * cols + c;
          mark2[j] = 1;
          if (first) mark1[j] = 1;
        }
    }
    for (let j = 0; j < n; j++) {
      turn1[j] += mark1[j];
      turn2[j] += mark2[j];
    }
  }
  return { turn1, turn2 };
}

/**
 * Pick the recruit's tile: the cost for a lord on the nearest player spawn to stand
 * beside it lies in RECRUIT_REACH_BAND (reachable by the second player phase), no foe
 * can strike it in the first enemy phase, cover is preferred and so are tiles the foes
 * cannot reach by the second enemy phase either. Among equally safe tiles, one on the
 * player's side of the foes (the lords' path to it is shorter than the nearest foe's)
 * comes first, so a narrow map does not seat the recruit behind the enemy line when it
 * need not; first-phase safety still outranks the side. A tile beside a foe's starting
 * tile is never taken. Returns null when the map
 * allows no such tile (the caller falls back to the legacy placement).
 */
export function pickRecruitSpawnTile({
  mapLayout,
  cols,
  rows,
  terrainData,
  playerSpawns = [],
  enemySpawns = [],
  classesData = null,
  weaponsData = null,
  tilePassable,
  band = RECRUIT_REACH_BAND,
  blocked = [],
  rng = Math.random,
}) {
  if (!playerSpawns.length) return null;
  const occupied = new Set(
    [...playerSpawns, ...enemySpawns, ...blocked].filter(Boolean).map((s) => `${s.col},${s.row}`),
  );
  // Never seat the recruit beside a foe's starting tile.
  for (const e of enemySpawns) {
    occupied.add(`${e.col - 1},${e.row}`);
    occupied.add(`${e.col + 1},${e.row}`);
    occupied.add(`${e.col},${e.row - 1}`);
    occupied.add(`${e.col},${e.row + 1}`);
  }
  const lordField = costField(mapLayout, cols, rows, terrainData, playerSpawns, 'Infantry');
  const foeField = costField(mapLayout, cols, rows, terrainData, enemySpawns, 'Infantry');
  const strikes = enemyStrikeCounts(
    mapLayout,
    cols,
    rows,
    terrainData,
    enemySpawns,
    classesData,
    weaponsData,
  );
  const candidates = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const key = `${c},${r}`;
      if (occupied.has(key)) continue;
      const idx = mapLayout[r][c];
      if (!tilePassable(idx)) continue;
      const terrain = terrainData[idx];
      if (RECRUIT_TILE_EXCLUDED.has(terrain?.name)) continue;
      let reach = Infinity;
      if (r > 0) reach = Math.min(reach, lordField[(r - 1) * cols + c]);
      if (r < rows - 1) reach = Math.min(reach, lordField[(r + 1) * cols + c]);
      if (c > 0) reach = Math.min(reach, lordField[r * cols + c - 1]);
      if (c < cols - 1) reach = Math.min(reach, lordField[r * cols + c + 1]);
      if (!Number.isFinite(reach)) continue;
      candidates.push({
        col: c,
        row: r,
        reach,
        playerSide: reach < foeField[r * cols + c],
        threats1: strikes.turn1[r * cols + c],
        threats2: strikes.turn2[r * cols + c],
        cover:
          (Number(terrain?.defBonus) || 0) >= 2
            ? 3
            : (Number(terrain?.avoidBonus) || 0) >= 10 || (Number(terrain?.defBonus) || 0) >= 1
              ? 2
              : 0,
      });
    }
  }
  const inBand = (t) => t.reach >= band.min && t.reach <= band.max;
  const tiers = [
    (t) => inBand(t) && t.playerSide && t.threats1 === 0,
    (t) => inBand(t) && t.threats1 === 0,
    (t) => inBand(t) && t.playerSide && t.threats1 <= 1,
    (t) => inBand(t) && t.threats1 <= 1,
    (t) => t.reach >= 1 && t.reach <= band.max + 4 && t.threats1 === 0,
  ];
  for (const accept of tiers) {
    const pool = candidates.filter(accept);
    if (!pool.length) continue;
    const score = (t) =>
      t.cover +
      (t.reach >= (band.preferMin ?? band.min) && t.reach <= (band.preferMax ?? band.max) ? 3 : 0) -
      Math.min(3, t.threats2) -
      t.threats1 * 2;
    const best = Math.max(...pool.map(score));
    const top = pool.filter((t) => score(t) === best);
    const pick = top[Math.floor(rng() * top.length)];
    return { col: pick.col, row: pick.row, reach: pick.reach };
  }
  return null;
}

/**
 * Make a battle config's recruit tile valid for the unit that actually spawns there
 * (defense in depth for `spawnClassName`: encounters locked by older builds, and
 * callers that seated the recruit by the preview's class). A tile the unit and an
 * Infantry lord can both stand on is kept; otherwise the recruit is re-seated with
 * pickRecruitSpawnTile's rules (reach band, no first-phase strike, never beside a
 * foe) for that move type, then on the nearest such free tile, and the player spawns
 * are re-ordered nearest-first to the new tile. Deterministic (never draws
 * Math.random), so a battle's seeded stream is untouched. Mutates `config`.
 * @returns {boolean} true when the recruit was moved
 */
export function reconcileRecruitSpawnTile(
  config,
  { moveType = 'Infantry', terrainData, classesData = null, weaponsData = null } = {},
) {
  const npc = config?.npcSpawn;
  const mapLayout = config?.mapLayout;
  if (!npc || !Array.isArray(mapLayout) || !Array.isArray(terrainData)) return false;
  const rows = mapLayout.length;
  const cols = Number.isInteger(config.cols) ? config.cols : mapLayout[0]?.length || 0;
  const standable = (idx) =>
    isPassable(terrainData, idx, 'Infantry') && isPassable(terrainData, idx, moveType);
  if (standable(mapLayout[npc.row]?.[npc.col])) return false;

  const playerSpawns = Array.isArray(config.playerSpawns) ? config.playerSpawns : [];
  const enemySpawns = Array.isArray(config.enemySpawns) ? config.enemySpawns : [];
  const blocked = [
    config.caravanSpawn,
    config.villageTile,
    config.thronePos,
    ...(Array.isArray(config.escapeTiles) ? config.escapeTiles : []),
    ...(Array.isArray(config.ballistas) ? config.ballistas : []),
  ].filter((t) => Number.isInteger(t?.col) && Number.isInteger(t?.row));
  // A rescue's prisoner stays by the captor: the nearest free tile, below.
  let tile = isRescueBattle(config)
    ? null
    : pickRecruitSpawnTile({
        mapLayout,
        cols,
        rows,
        terrainData,
        playerSpawns,
        enemySpawns,
        classesData,
        weaponsData,
        tilePassable: standable,
        blocked,
        rng: () => 0,
      });
  if (!tile) {
    const taken = new Set(
      [...playerSpawns, ...enemySpawns, ...blocked].map((t) => `${t.col},${t.row}`),
    );
    let best = null;
    for (let r = 0; r < rows; r++)
      for (let c = 0; c < cols; c++) {
        if (taken.has(`${c},${r}`) || !standable(mapLayout[r][c])) continue;
        if (RECRUIT_TILE_EXCLUDED.has(terrainData[mapLayout[r][c]]?.name)) continue;
        const d = Math.abs(c - npc.col) + Math.abs(r - npc.row);
        if (!best || d < best.d) best = { col: c, row: r, d };
      }
    tile = best;
  }
  if (!tile) return false;
  npc.col = tile.col;
  npc.row = tile.row;
  config.playerSpawns = orderSpawnsTowardTarget(
    mapLayout,
    cols,
    rows,
    terrainData,
    playerSpawns,
    npc,
  );
  return true;
}

/**
 * Stand a battle's recruit on its tile as the battle opens (the scene and the harness): re-seated
 * when the tile does not suit who came (reconcileRecruitSpawnTile), and held if it is a rescue.
 */
export function seatRecruitNpc(npc, config, gameData) {
  reconcileRecruitSpawnTile(config, {
    moveType: npc.moveType || 'Infantry',
    terrainData: gameData.terrain,
    classesData: gameData.classes,
    weaponsData: gameData.weapons,
  });
  npc.col = config.npcSpawn.col;
  npc.row = config.npcSpawn.row;
  if (isRescueBattle(config)) npc.prisoner = true;
}

/**
 * Order player spawn tiles nearest-first to a target (the recruit), by Infantry path
 * cost to a tile beside it. BattleScene gives lords the first tiles of a recruit
 * battle, so a lord always starts on the spawn closest to the recruit.
 */
export function orderSpawnsTowardTarget(mapLayout, cols, rows, terrainData, playerSpawns, target) {
  if (!target || !Array.isArray(playerSpawns) || playerSpawns.length < 2) return playerSpawns;
  // Same measure as the placement: a lord's path cost from the spawn to a tile beside
  // the target (one small shortest-path run per spawn; deployments are ≤ 6 units).
  const cost = (s) => {
    const field = costField(mapLayout, cols, rows, terrainData, [s], 'Infantry');
    let best = Infinity;
    if (target.row > 0) best = Math.min(best, field[(target.row - 1) * cols + target.col]);
    if (target.row < rows - 1) best = Math.min(best, field[(target.row + 1) * cols + target.col]);
    if (target.col > 0) best = Math.min(best, field[target.row * cols + target.col - 1]);
    if (target.col < cols - 1) best = Math.min(best, field[target.row * cols + target.col + 1]);
    return best;
  };
  return playerSpawns
    .map((s, i) => ({ s, i, c: cost(s) }))
    .sort((a, b) => a.c - b.c || a.i - b.i)
    .map((x) => x.s);
}

// Estimate max weapon range from a class's primary weapon proficiency
function estimateMaxWeaponRange(className, classesData, weaponsData) {
  if (!classesData || !weaponsData) return 1;
  const cd = classesData.find((c) => c.name === className);
  if (!cd?.weaponProficiencies) return 1;
  const primaryProf = cd.weaponProficiencies.split(',')[0]?.trim()?.split(' ')[0];
  // Map proficiency to weapon type
  const profToType = {
    Swords: 'Sword',
    Lances: 'Lance',
    Axes: 'Axe',
    Bows: 'Bow',
    Tomes: 'Tome',
    Light: 'Light',
    Staves: 'Staff',
    Breath: 'Breath',
  };
  const weaponType = profToType[primaryProf];
  if (!weaponType) return 1;
  // Find max range among that weapon type
  let maxRange = 1;
  for (const w of weaponsData) {
    if (w.type !== weaponType) continue;
    const parts = w.range.split('-').map(Number);
    const hi = parts[parts.length - 1];
    if (hi > maxRange) maxRange = hi;
  }
  // Cap at 2 for practical turn-1 reach estimation (long-range tomes like Breachbolt are rare)
  return Math.min(maxRange, 2);
}

// Pre-compute enemy turn-1 reach: MOV + max weapon range
function computeEnemyReach(enemySpawns, classesData, weaponsData) {
  return enemySpawns.map((e) => {
    const cd = classesData?.find((c) => c.name === e.className);
    const mov = cd?.baseStats?.MOV || 4;
    const maxRange = estimateMaxWeaponRange(e.className, classesData, weaponsData);
    return { col: e.col, row: e.row, reach: mov + maxRange };
  });
}

// Count how many enemies can reach a position on turn 1
function countThreats(col, row, enemyReach) {
  let count = 0;
  for (const e of enemyReach) {
    const dist = Math.abs(e.col - col) + Math.abs(e.row - row);
    if (dist <= e.reach) count++;
  }
  return count;
}

// --- Helpers ---

function weightedRandom(weights) {
  const entries = Object.entries(weights);
  const total = entries.reduce((sum, [, w]) => sum + w, 0);
  let roll = Math.random() * total;
  for (const [name, w] of entries) {
    roll -= w;
    if (roll <= 0) return name;
  }
  return entries[entries.length - 1][0];
}

function terrainNameToIndex(name, terrainData) {
  return terrainData.findIndex((t) => t.name === name);
}

function isPassable(terrainData, terrainIndex, moveType) {
  const t = terrainData[terrainIndex];
  if (!t) return false;
  const cost = t.moveCost[moveType];
  return cost !== '--' && !isNaN(parseInt(cost));
}

/**
 * Find an adjacent passable tile near an anchor, searching manhattan distance 1 then 2.
 * Uses the provided moveType to validate terrain passability.
 * Returns { col, row } or null if none found.
 */
function findAdjacentPassableTile(
  mapLayout,
  cols,
  rows,
  terrainData,
  anchor,
  occupied,
  moveType = 'Infantry',
) {
  const deltas = [
    // Distance 1
    [0, -1],
    [0, 1],
    [-1, 0],
    [1, 0],
    // Distance 2
    [-1, -1],
    [-1, 1],
    [1, -1],
    [1, 1],
    [0, -2],
    [0, 2],
    [-2, 0],
    [2, 0],
  ];
  for (const [dc, dr] of deltas) {
    const c = anchor.col + dc;
    const r = anchor.row + dr;
    if (c < 0 || c >= cols || r < 0 || r >= rows) continue;
    if (occupied.has(`${c},${r}`)) continue;
    if (isPassable(terrainData, mapLayout[r][c], moveType)) {
      return { col: c, row: r };
    }
  }
  return null;
}

function shuffleArray(arr) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
}

/**
 * Pure output assertion over a generated battle config. Returns an array of
 * human-readable violation strings (empty === valid). Never throws — it is safe
 * to call inside generateBattle behind a debug flag and inside property tests.
 *
 * @param {Object} config - a battleConfig from generateBattle
 * @param {Object} deps - { terrain, classes } (same shape generateBattle receives)
 * @param {Object} [options] - { expectedPlayerSpawns } optional deploy-count check
 * @returns {string[]} violations
 */
export function validateBattleConfig(config, deps, options = {}) {
  const violations = [];
  try {
    const terrainData = deps?.terrain;
    const classData = deps?.classes;
    if (!config || !Array.isArray(config.mapLayout) || !terrainData) {
      violations.push('config/mapLayout/terrain missing');
      return violations;
    }
    const { cols, rows, mapLayout, objective } = config;

    // --- Rectangularity ---
    if (mapLayout.length !== rows) {
      violations.push(`mapLayout has ${mapLayout.length} rows, expected ${rows}`);
    }
    for (let r = 0; r < mapLayout.length; r++) {
      if (!Array.isArray(mapLayout[r]) || mapLayout[r].length !== cols) {
        violations.push(`row ${r} has length ${mapLayout[r]?.length}, expected ${cols}`);
      }
    }

    const moveTypeOf = (spawn) => {
      // A recruit whose preview resolved to another class (a lord) stands as that class.
      const name = spawn?.spawnClassName || spawn?.className;
      if (!name) return 'Infantry';
      const cd = classData?.find((c) => c.name === name);
      return cd?.moveType || 'Infantry';
    };
    const inBounds = (t) => t && t.col >= 0 && t.col < cols && t.row >= 0 && t.row < rows;

    const playerSpawns = config.playerSpawns || [];
    const enemySpawns = config.enemySpawns || [];
    const npcSpawn = config.npcSpawn || null;
    const caravanSpawn = config.caravanSpawn || null;
    const villageTile = config.villageTile || null;

    // --- Player spawn capacity ---
    if (
      options.expectedPlayerSpawns != null &&
      playerSpawns.length !== options.expectedPlayerSpawns
    ) {
      violations.push(
        `playerSpawns.length ${playerSpawns.length} !== expected ${options.expectedPlayerSpawns}`,
      );
    }

    // --- Collect all spawns; check bounds, overlap, per-move-type passability ---
    const occupancy = new Map();
    const registerSpawn = (spawn, kind, moveType) => {
      if (!inBounds(spawn)) {
        violations.push(`${kind} spawn out of bounds at (${spawn?.col},${spawn?.row})`);
        return;
      }
      const key = `${spawn.col},${spawn.row}`;
      if (occupancy.has(key)) {
        violations.push(`${kind} spawn overlaps ${occupancy.get(key)} at ${key}`);
      } else {
        occupancy.set(key, kind);
      }
      const idx = mapLayout[spawn.row]?.[spawn.col];
      if (!isPassable(terrainData, idx, moveType)) {
        violations.push(`${kind} spawn at ${key} is impassable for ${moveType}`);
      }
    };
    // Players use the generic force-passable (Infantry) guarantee.
    for (const s of playerSpawns) registerSpawn(s, 'player', 'Infantry');
    for (const s of enemySpawns) registerSpawn(s, 'enemy', moveTypeOf(s));
    if (npcSpawn) registerSpawn(npcSpawn, 'npc', moveTypeOf(npcSpawn));
    if (caravanSpawn) registerSpawn(caravanSpawn, 'caravan', 'Infantry');
    if (villageTile) {
      if (!inBounds(villageTile)) {
        violations.push(`village tile out of bounds at (${villageTile?.col},${villageTile?.row})`);
      } else {
        const idx = mapLayout[villageTile.row]?.[villageTile.col];
        if (idx !== TERRAIN.Village) {
          violations.push(
            `village tile (${villageTile.col},${villageTile.row}) terrain index ${idx} is not Village`,
          );
        }
        if (!isPassable(terrainData, idx, 'Infantry')) {
          violations.push(
            `village tile (${villageTile.col},${villageTile.row}) is impassable for Infantry`,
          );
        }
      }
    }

    if (config.chest) {
      const { col, row, under, rewards } = config.chest;
      const at = `chest (${col},${row})`;
      if (mapLayout[row]?.[col] !== TERRAIN.Chest) violations.push(`${at} is not on Chest terrain`);
      if (!isPassable(terrainData, under, 'Infantry'))
        violations.push(`${at} stands on ground no one can walk`);
      if (occupancy.has(`${col},${row}`)) violations.push(`${at} overlaps a spawn`);
      if (!Array.isArray(rewards) || !rewards.length) violations.push(`${at} is empty`);
    }

    if (config.hiddenShop) {
      const { col, row } = config.hiddenShop;
      const at = `hidden shop (${col},${row})`;
      if (!isPassable(terrainData, mapLayout[row]?.[col], 'Infantry'))
        violations.push(`${at} stands on ground no one can walk`);
      if (occupancy.has(`${col},${row}`)) violations.push(`${at} overlaps a spawn`);
    }

    // --- Objective-specific requirements ---
    if (objective === 'seize') {
      if (!config.thronePos) violations.push('seize objective has no thronePos');
      if (!enemySpawns.some((e) => e.isBoss)) {
        violations.push('seize objective has no isBoss enemy spawn');
      }
    }
    if (objective === 'escape') {
      const escapeTiles = config.escapeTiles || [];
      if (escapeTiles.length === 0) {
        violations.push('escape objective has no escapeTiles');
      }
      for (const tile of escapeTiles) {
        if (!inBounds(tile)) {
          violations.push(`escape tile out of bounds at (${tile?.col},${tile?.row})`);
          continue;
        }
        const idx = mapLayout[tile.row]?.[tile.col];
        for (const mt of ESCAPE_TILE_MOVE_TYPES) {
          if (!isPassable(terrainData, idx, mt)) {
            violations.push(`escape tile (${tile.col},${tile.row}) impassable for ${mt}`);
          }
        }
      }
    }

    // --- An objectives model (BattleObjectives.js): playable, its family the legacy string,
    // and every target ref a spawn on the map ---
    if (config.objectives !== undefined) {
      const shape = objectivesShapeErrors(config.objectives);
      for (const message of shape) violations.push(message);
      if (shape.length === 0) {
        const legacy = legacyObjectiveKind(config.objectives);
        if (objective !== legacy)
          violations.push(`objective "${objective}" is not its objectives' family "${legacy}"`);
        for (const primary of config.objectives.primary)
          for (const ref of primary.targets || []) {
            const found =
              ref === BOSS_REF
                ? enemySpawns.some((e) => e.isBoss)
                : enemySpawns.some((e) => e.authoredId === ref);
            if (!found) violations.push(`objective "${primary.id}" target "${ref}" has no spawn`);
          }
      }
    }

    // --- Infantry connectivity from playerSpawns[0] to all key tiles ---
    if (playerSpawns.length > 0) {
      const reachable = bfsFromSources(
        mapLayout,
        cols,
        rows,
        terrainData,
        [playerSpawns[0]],
        'Infantry',
      );
      const connTargets = [];
      for (const e of enemySpawns) connTargets.push({ t: e, label: `enemy(${e.className})` });
      if (npcSpawn) connTargets.push({ t: npcSpawn, label: 'npc' });
      if (caravanSpawn) connTargets.push({ t: caravanSpawn, label: 'caravan' });
      if (villageTile) connTargets.push({ t: villageTile, label: 'village' });
      if (config.thronePos) connTargets.push({ t: config.thronePos, label: 'throne' });
      for (const tile of config.escapeTiles || []) {
        connTargets.push({ t: tile, label: 'escape' });
      }
      for (const { t, label } of connTargets) {
        if (!inBounds(t)) continue; // bounds already reported
        if (!reachable.has(`${t.col},${t.row}`)) {
          violations.push(
            `${label} at (${t.col},${t.row}) not Infantry-reachable from player spawn`,
          );
        }
      }
    }
  } catch (err) {
    violations.push(`validateBattleConfig threw: ${err?.message || err}`);
  }
  return violations;
}

// Exported for testing
export {
  scoreSpawnTile,
  resolveClassWeight,
  resolveHybridAnchors,
  applyHybridArenaOverlay,
  findAdjacentPassableTile,
  applyStructures,
  getFallbackPassable,
  CAVALRY_CARVE_MAX_CONVERSIONS,
  resolveAnchorUnitClass,
};
