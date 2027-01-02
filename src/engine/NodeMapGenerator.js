// NodeMapGenerator.js — Pure function: generates branching node map graph per act
// No Phaser deps. Follows MapGenerator.js pattern.
// Uses a fixed column-lane system (like Slay the Spire) to prevent edge crossings.

import { NODE_TYPES, FOG_CHANCE_BY_ACT, NODE_TYPE_WEIGHTS } from '../utils/constants.js';
import { rollBiome, getTemplateBiome } from './MapGenerator.js';
import { rollCaravanSpawn, templateAllowsCaravan } from './CaravanSystem.js';
import { rollVillageSpawn } from './VillageSystem.js';
import { createScopedLogger } from '../utils/logger.js';
import {
  isTemplateDrawable,
  pickWeightedTemplate,
  templateAllowsRow,
  templateCaptainGroups,
} from './TemplateLayout.js';

const DEBUG_MAP_GEN = false;
const nodeMapLog = createScopedLogger('NodeMapGen', { debug: DEBUG_MAP_GEN });

// Number of fixed column lanes for the node map grid
const NUM_COLUMNS = 5;
const CENTER_COL = Math.floor(NUM_COLUMNS / 2); // 2

// Per-row enemy level scaling: act → row → [minLevel, maxLevel]
// Acts without an entry use the pool default levelRange from enemies.json
const ACT_LEVEL_SCALING = {
  act1: { 0: [1, 1], 1: [1, 2], 2: [1, 3], default: [2, 3] },
  act2: { 0: [3, 5], 1: [4, 6], 2: [5, 7], default: [5, 8] },
  act4: { 0: [11, 13], 1: [12, 14], 2: [13, 15], default: [14, 17] },
  act3: { 0: [8, 11], 1: [9, 12], 2: [10, 13], 3: [10, 14], default: [11, 15] },
};

/**
 * An act's per-row enemy level ranges ({ <row>: [lo, hi], default }), or null for an act that
 * has none (its pool's range applies). The Descent's route reads the act before it from here.
 */
export function actLevelScaling(actId) {
  const scaling = ACT_LEVEL_SCALING[actId];
  return scaling ? structuredClone(scaling) : null;
}

/**
 * Generate a branching node map for one act.
 * Nodes are placed on a fixed column grid (0 to NUM_COLUMNS-1).
 * Edges only connect to same or adjacent columns (±1), preventing visual crossings.
 * @param {string} actId - e.g. 'act1', 'act2', 'act3', 'finalBoss'
 * @param {{ name: string, rows: number }} actConfig
 * @param {Object} [mapTemplates] - map templates keyed by objective (rout, seize, escape)
 * @param {{ fogChanceBonus?: number, halfFogChance?: boolean, villageAmbushChance?: number,
 *   villageMinRow?: Object<string, number> }} [options] - villageMinRow: the rung's
 *   difficulty.json `villageMinRow` (act id -> first row that may hold a village)
 * @returns {{ actId, nodes: Array, startNodeId, bossNodeId }}
 */
// What a conflicting non-combat node becomes before it falls back to a battle (the
// service-streak repair): a shop tries a church then an event, and so on.
const NON_COMBAT_ALTERNATIVES = Object.freeze({
  [NODE_TYPES.SHOP]: [NODE_TYPES.CHURCH, NODE_TYPES.EVENT],
  [NODE_TYPES.CHURCH]: [NODE_TYPES.SHOP, NODE_TYPES.EVENT],
  [NODE_TYPES.EVENT]: [NODE_TYPES.SHOP, NODE_TYPES.CHURCH],
  [NODE_TYPES.COLOSSEUM]: [NODE_TYPES.SHOP, NODE_TYPES.CHURCH],
});

/**
 * The generator's options for a run's act maps (RunManager._buildActNodeMap) and a redrawn road
 * (RouteRedraw.redrawRoute), read from the run: one list, so a redrawn road is drawn as the act's.
 */
export function nodeMapOptionsForRun(run) {
  return {
    fogChanceBonus: run.getDifficultyModifier('fogChanceBonus', 0),
    halfFogChance: run.difficultyId === 'normal',
    villageAmbushChance: run.getDifficultyModifier('villageAmbushChance', 0),
    // an object — read directly (getDifficultyModifier coerces objects)
    villageMinRow: run.difficultyModifiers?.villageMinRow ?? null,
    colosseumConfig: run.gameData.colosseum?.nodeGeneration ?? null,
    caravanChanceBonus: run.metaEffects?.caravanChanceBonus || 0,
  };
}

export function generateNodeMap(actId, actConfig, mapTemplates, options = {}) {
  const fogChanceBonus = Number.isFinite(options.fogChanceBonus) ? options.fogChanceBonus : 0;
  const halfFogChance = options.halfFogChance === true;
  const villageAmbushChance = Number.isFinite(options.villageAmbushChance)
    ? Math.max(0, Math.min(1, options.villageAmbushChance))
    : 0;
  const caravanChanceBonus = Number.isFinite(options.caravanChanceBonus)
    ? options.caravanChanceBonus
    : 0;
  const villageMinRow = villageMinRowFor(options.villageMinRow, actId);
  const { rows } = actConfig;
  // Every act (incl. finalBoss, rows === 2) uses the lane flow below: the first
  // and last two rows are pinned to CENTER_COL, so the boss row is always
  // reachable without a special single-node path.

  // Step 1: Assign column lanes to each row
  const rowCols = [];
  for (let r = 0; r < rows; r++) {
    if (r === 0 || r === rows - 1 || r === rows - 2) {
      rowCols.push([CENTER_COL]);
    } else {
      const count = 2 + Math.floor(Math.random() * 3); // 2, 3, or 4
      const prevCols = rowCols[r - 1];
      rowCols.push(pickColumnsWithCoverage(count, prevCols));
    }
  }

  // Note: no backward pass is needed — row `rows - 2` is pinned to [CENTER_COL]
  // above, so the penultimate row is always within ±1 of the boss at CENTER_COL.

  // Step 2: Create nodes from column assignments
  const nodes = [];
  const rowNodes = [];
  for (let r = 0; r < rows; r++) {
    const rowList = [];
    for (const c of rowCols[r]) {
      const type = pickNodeType(r, rows, actId);
      const node = {
        id: `${actId}_${r}_${c}`,
        row: r,
        col: c,
        type,
        edges: [],
        battleParams: buildBattleParams(actId, type, r, rows, caravanChanceBonus, villageMinRow),
        completed: false,
      };

      // Assign template for combat nodes (BATTLE and BOSS)
      if (type === NODE_TYPES.BATTLE || type === NODE_TYPES.BOSS) {
        const objective = node.battleParams?.objective || 'rout';
        const biome = rollBiome(actId);
        const template = pickTemplateForNode(
          objective,
          mapTemplates,
          actId,
          type === NODE_TYPES.BOSS,
          biome,
          { caravan: node.battleParams?.hasCaravan === true, row: r },
        );
        if (template) {
          node.templateId = template.id;
          node.battleParams.templateId = template.id;
        }

        // Fog roll only for BATTLE nodes (boss nodes never get fog)
        if (type === NODE_TYPES.BATTLE) {
          const fogChance =
            template && template.fogChance !== undefined
              ? template.fogChance
              : FOG_CHANCE_BY_ACT[actId] || 0;
          let adjustedFogChance = Math.max(0, Math.min(0.9, fogChance + fogChanceBonus));
          if (halfFogChance) {
            adjustedFogChance = Math.floor((adjustedFogChance * 100) / 2) / 100;
          }
          const fogRoll = Math.random();
          if (fogRoll < adjustedFogChance) {
            node.fogEnabled = true;
          }
          if (DEBUG_MAP_GEN) {
            nodeMapLog.debug(
              `Fog roll: node=${node.id} template=${template?.id || 'none'} fogChance=${adjustedFogChance} roll=${fogRoll.toFixed(3)} fog=${!!node.fogEnabled}`,
            );
          }
        }
      }

      nodes.push(node);
      rowList.push(node);
    }
    rowNodes.push(rowList);
  }

  // Step 3: Generate edges between adjacent rows (±1 column constraint)
  for (let r = 0; r < rows - 1; r++) {
    connectRows(rowNodes[r], rowNodes[r + 1]);
  }

  // Convert a BATTLE/SHOP node to RECRUIT consistently: fresh recruit
  // battleParams, drop the stale BATTLE templateId (it no longer matches), and
  // re-roll fog against the act-level chance (the old per-template BATTLE fog roll
  // no longer applies). All RECRUIT nodes come from conversion, so this defines
  // recruit fog behavior uniformly instead of inheriting it from the source node.
  const convertToRecruit = (node) => {
    node.type = NODE_TYPES.RECRUIT;
    node.battleParams = buildBattleParams(
      actId,
      NODE_TYPES.RECRUIT,
      node.row,
      rows,
      caravanChanceBonus,
      villageMinRow,
    );
    delete node.templateId;
    delete node.fogEnabled;
    let adjustedFogChance = Math.max(
      0,
      Math.min(0.9, (FOG_CHANCE_BY_ACT[actId] || 0) + fogChanceBonus),
    );
    if (halfFogChance) {
      adjustedFogChance = Math.floor((adjustedFogChance * 100) / 2) / 100;
    }
    if (Math.random() < adjustedFogChance) {
      node.fogEnabled = true;
    }
  };

  // Post-process: guarantee 2-3 RECRUIT nodes per act (middle rows only)
  const convertibleTypes = [NODE_TYPES.BATTLE, NODE_TYPES.SHOP];
  const fallbackTypes = [NODE_TYPES.CHURCH];
  const targetRecruits = 2; // guaranteed minimum
  for (let i = 0; i < targetRecruits; i++) {
    const inRange = (n) => n.row > 1 && n.row < rows - 1;
    const remaining = nodes.filter((n) => inRange(n) && convertibleTypes.includes(n.type));
    // A map of mostly churches and events can leave no battle or shop to convert; the
    // minimum then takes a church (never an event, the Ruins, the boss or the opening rows).
    const fallback = nodes.filter((n) => inRange(n) && fallbackTypes.includes(n.type));
    const pool = remaining.length > 0 ? remaining : fallback;
    if (pool.length === 0) break;
    const battleFirst = pool.filter((n) => n.type === NODE_TYPES.BATTLE);
    const candidates = battleFirst.length > 0 ? battleFirst : pool;
    const pick = candidates[Math.floor(Math.random() * candidates.length)];
    convertToRecruit(pick);
  }
  // 50% chance for a 3rd recruit
  if (Math.random() < 0.5) {
    const remaining = nodes.filter(
      (n) => n.row > 1 && n.row < rows - 1 && convertibleTypes.includes(n.type),
    );
    if (remaining.length > 0) {
      const pick = remaining[Math.floor(Math.random() * remaining.length)];
      convertToRecruit(pick);
    }
  }

  // Post-process: place at most 1 Colosseum node per act (rows 2-4, from BATTLE nodes)
  if (options.colosseumConfig) {
    const cfg = options.colosseumConfig;
    const preferredRows = cfg.preferredRows || [2, 3, 4];
    const excludedRows = new Set(cfg.excludedRows || [0]);
    const bossRow = rows - 1;
    if (Math.random() < (cfg.spawnChanceByAct?.[actId] ?? cfg.spawnChance ?? 0.4)) {
      const eligible = nodes.filter(
        (n) =>
          n.type === NODE_TYPES.BATTLE &&
          preferredRows.includes(n.row) &&
          !excludedRows.has(n.row) &&
          n.row < bossRow,
      );
      if (eligible.length > 0) {
        const pick = eligible[Math.floor(Math.random() * eligible.length)];
        pick.type = NODE_TYPES.COLOSSEUM;
        pick.battleParams = null;
        // Colosseum is an arena fight, not a map battle — drop the stale BATTLE
        // templateId and fog flag.
        delete pick.templateId;
        delete pick.fogEnabled;
      }
    }
  }

  // Repair service pacing after recruit/arena placement, before ambush rolls.
  // Never alter edges, recruit guarantees, the opening, or the pre-boss rest.
  // An event counts as a non-combat node here: no more than two in a row on a path, and
  // no event beside or above another event (a conflicting event becomes a battle).
  const serviceTypes = new Set([
    NODE_TYPES.SHOP,
    NODE_TYPES.CHURCH,
    NODE_TYPES.COLOSSEUM,
    NODE_TYPES.EVENT,
  ]);
  const serviceStreak = new Map();
  const processed = new Set();
  for (const node of nodes) {
    const parents = nodes.filter((n) => n.edges.includes(node.id));
    const priorStreak = Math.max(0, ...parents.map((n) => serviceStreak.get(n.id) || 0));
    if (serviceTypes.has(node.type)) {
      const conflicts = (type) =>
        parents.some(
          (parent) =>
            parent.type === type ||
            parent.edges.some(
              (id) => processed.has(id) && nodes.find((n) => n.id === id)?.type === type,
            ),
        );
      if (priorStreak >= 2 || conflicts(node.type)) {
        // Another non-combat node first (a shop, church or event that does not conflict
        // here), a battle only when none fits or the streak is full.
        const alternative =
          priorStreak < 2
            ? (NON_COMBAT_ALTERNATIVES[node.type] || []).find((type) => !conflicts(type))
            : null;
        rebuildNodeAs(node, alternative || NODE_TYPES.BATTLE, actId, rows, mapTemplates, {
          caravanChanceBonus,
          villageMinRow,
          fogChanceBonus,
          halfFogChance,
        });
      }
    }
    serviceStreak.set(node.id, serviceTypes.has(node.type) ? priorStreak + 1 : 0);
    processed.add(node.id);
  }

  // Post-process: mark a subset of remaining shops as village ambush encounters.
  // This runs after recruit conversion so ambush rolls do not interfere with recruit guarantees.
  // The mandatory pre-boss RUINS is structurally exempt because this pass only considers SHOP.
  if (villageAmbushChance > 0) {
    for (const node of nodes) {
      if (node.type !== NODE_TYPES.SHOP) continue;
      if (Math.random() >= villageAmbushChance) continue;

      node.isAmbush = true;
      node.ambushCleared = false;
      convertNodeToRoutBattle(node, actId, mapTemplates, {
        fogChanceBonus,
        halfFogChance,
        extraParams: { isAmbush: true },
      });
    }
  }

  const startNodeId = rowNodes[0][0].id;
  const bossNodeId = rowNodes[rows - 1][0].id;

  return { actId, nodes, startNodeId, bossNodeId };
}

/**
 * Give a node fresh rout-battle params in place: battle seed, per-row level range,
 * a biome-rolled rout template and a fog roll. Shared by the village-ambush pass
 * above and the Eclipse (EclipseSystem), which calls it under its own seeded
 * Math.random stream. Draw order (seed, biome, template, fog) is part of the
 * generator's determinism contract — keep it.
 * @param {object} node - mutated: battleParams, templateId, fogEnabled
 * @param {string} actId
 * @param {Object} [mapTemplates]
 * @param {{ fogChanceBonus?: number, halfFogChance?: boolean, extraParams?: object,
 *   objective?: string }} [options] `objective`: another template family than rout (the
 *   Lieutenant's mark takes `seize`, LieutenantMark.js); the draws are the same
 * @returns {object} the node
 */
export function convertNodeToRoutBattle(node, actId, mapTemplates, options = {}) {
  const fogChanceBonus = Number.isFinite(options.fogChanceBonus) ? options.fogChanceBonus : 0;
  const halfFogChance = options.halfFogChance === true;
  const extraParams =
    options.extraParams && typeof options.extraParams === 'object' ? options.extraParams : {};
  const objective = options.objective || 'rout';
  node.battleParams = {
    act: actId,
    objective,
    row: node.row,
    battleSeed: rollBattleSeed(),
    ...extraParams,
  };

  const scaling = ACT_LEVEL_SCALING[actId];
  if (scaling && node.row !== undefined) {
    node.battleParams.levelRange = scaling[node.row] || scaling.default;
  }

  const biome = rollBiome(actId);
  const template = pickTemplateForNode(objective, mapTemplates, actId, false, biome, {
    row: node.row,
    recruit: extraParams.isRecruitBattle === true,
  });
  if (template) {
    node.templateId = template.id;
    node.battleParams.templateId = template.id;
  }

  const fogChance =
    template && template.fogChance !== undefined
      ? template.fogChance
      : FOG_CHANCE_BY_ACT[actId] || 0;
  rollNodeFog(node, fogChance, { fogChanceBonus, halfFogChance });
  return node;
}

/** One fog draw for a converted node (the rung's bonus, First Light's half). */
function rollNodeFog(node, fogChance, { fogChanceBonus = 0, halfFogChance = false } = {}) {
  let adjustedFogChance = Math.max(0, Math.min(0.9, fogChance + fogChanceBonus));
  if (halfFogChance) {
    adjustedFogChance = Math.floor((adjustedFogChance * 100) / 2) / 100;
  }
  delete node.fogEnabled;
  if (Math.random() < adjustedFogChance) {
    node.fogEnabled = true;
  }
}

/**
 * Give a node its set piece's battle params in place (docs/specs/event-set-pieces.md): battle
 * seed, per-row level range, the set piece's id, objective and deploy cap, and fog (the set
 * piece's when it forces it, else one roll at the act's chance). No template or biome draw: the
 * map is the set piece's, built at battle entry from the battle seed.
 *
 * An event calls it with no seed or fog options: two Math.random draws (the seed, then fog), or
 * one when the set piece forces fog. An authored route (the Descent, act-v-descent.md §9.1) that
 * must not touch Math.random hands in its own keyed `battleSeed` (no seed draw) and, for a set
 * piece that forces no fog, `fog` (no fog draw): then nothing is drawn. The set piece's forced
 * fog always wins.
 * @param {object} node - mutated: battleParams, fogEnabled (templateId removed)
 * @param {string} actId
 * @param {object} setPiece - a data/setPieces.json entry
 * @param {{ fogChanceBonus?: number, halfFogChance?: boolean, extraParams?: object,
 *   battleSeed?: number, fog?: boolean }} [options]
 * @returns {object} the node
 */
export function convertNodeToSetPieceBattle(node, actId, setPiece, options = {}) {
  const extraParams =
    options.extraParams && typeof options.extraParams === 'object' ? options.extraParams : {};
  const cap = Number.isInteger(setPiece?.deploy?.max) ? setPiece.deploy.max : null;
  const battleSeed = Number.isInteger(options.battleSeed)
    ? options.battleSeed >>> 0
    : rollBattleSeed();
  node.battleParams = {
    act: actId,
    objective: setPiece.objective || 'rout',
    row: node.row,
    battleSeed,
    setPiece: setPiece.id,
    ...(cap ? { deployCap: cap } : {}),
    ...extraParams,
  };
  const scaling = ACT_LEVEL_SCALING[actId];
  if (scaling && node.row !== undefined) {
    node.battleParams.levelRange = scaling[node.row] || scaling.default;
  }
  delete node.templateId;
  const fixedFog = typeof setPiece.fog === 'boolean' ? setPiece.fog : options.fog;
  if (typeof fixedFog === 'boolean') {
    delete node.fogEnabled;
    if (fixedFog) node.fogEnabled = true;
  } else {
    rollNodeFog(node, FOG_CHANCE_BY_ACT[actId] || 0, {
      fogChanceBonus: Number.isFinite(options.fogChanceBonus) ? options.fogChanceBonus : 0,
      halfFogChance: options.halfFogChance === true,
    });
  }
  return node;
}

/**
 * Give a node a new type in place, with the params that type carries at generation: the
 * generator's own builders, in the generator's draw order (the service-streak repair
 * above, and the Cartographer's `redraw` in RouteEdit.js, which calls this under its own
 * seeded Math.random stream). A battle gets its objective roll, battle seed, caravan and
 * village rolls (buildBattleParams), a biome-matched template and a fog roll; every other
 * type here carries no params. Stale template and fog fields are dropped first.
 * @param {object} node - mutated: type, battleParams, templateId, fogEnabled, sanctum (dropped)
 * @param {string} type - a NODE_TYPES value
 * @param {string} actId
 * @param {number} totalRows - rows in the act (the seize-row gating reads it)
 * @param {Object} [mapTemplates]
 * @param {{ caravanChanceBonus?: number, villageMinRow?: number, fogChanceBonus?: number,
 *   halfFogChance?: boolean }} [options] - villageMinRow is already resolved
 *   (villageMinRowFor), not the difficulty table
 * @returns {object} the node
 */
export function rebuildNodeAs(node, type, actId, totalRows, mapTemplates, options = {}) {
  const caravanChanceBonus = Number.isFinite(options.caravanChanceBonus)
    ? options.caravanChanceBonus
    : 0;
  const villageMinRow = Number.isInteger(options.villageMinRow) ? options.villageMinRow : 0;
  const fogChanceBonus = Number.isFinite(options.fogChanceBonus) ? options.fogChanceBonus : 0;
  node.type = type;
  delete node.templateId;
  delete node.fogEnabled;
  // A stamped Old Sanctum is a church's mark (SanctumPass.js): another type never keeps it.
  delete node.sanctum;
  node.battleParams = buildBattleParams(
    actId,
    node.type,
    node.row,
    totalRows,
    caravanChanceBonus,
    villageMinRow,
  );
  if (node.type === NODE_TYPES.BATTLE) {
    const template = pickTemplateForNode(
      node.battleParams.objective,
      mapTemplates,
      actId,
      false,
      rollBiome(actId),
      { caravan: node.battleParams.hasCaravan === true, row: node.row },
    );
    if (template) {
      node.templateId = template.id;
      node.battleParams.templateId = template.id;
    }
    let chance = Math.max(
      0,
      Math.min(0.9, (template?.fogChance ?? FOG_CHANCE_BY_ACT[actId] ?? 0) + fogChanceBonus),
    );
    if (options.halfFogChance === true) chance = Math.floor((chance * 100) / 2) / 100;
    if (Math.random() < chance) node.fogEnabled = true;
  }
  return node;
}

/**
 * True when an edge (sourceCol -> targetCol) would cross one of `edgePairs` ([sourceCol,
 * targetCol] pairs between the same two rows): the lane map's no-crossing rule. Edges that
 * share an end never cross.
 */
export function edgeCrosses(edgePairs, sourceCol, targetCol) {
  for (const [sCol, tCol] of edgePairs) {
    if ((sCol < sourceCol && tCol > targetCol) || (sCol > sourceCol && tCol < targetCol)) {
      return true;
    }
  }
  return false;
}

/**
 * True when two adjacent rows are joined by the lane rules without ±1 lanes or a crossing
 * check: an edge to or from a single node converges or diverges from one point, so the
 * generator relaxes the column rule there (connectRows).
 */
export function rowsAreUnconstrained(currentRow, nextRow) {
  return currentRow.length === 1 || nextRow.length === 1;
}

/**
 * Pick columns for a row, ensuring ±1 coverage of the previous row's columns.
 * All selected columns are guaranteed reachable (within ±1 of some prevCol).
 * Always includes at least one center-band column (1, 2, or 3) for boss reachability.
 * @param {number} desiredCount - target number of columns (2-4)
 * @param {number[]} prevCols - columns from the previous row
 * @returns {number[]} sorted array of column indices
 */
function pickColumnsWithCoverage(desiredCount, prevCols) {
  // Determine which columns are reachable from the previous row
  const reachable = new Set();
  for (const pc of prevCols) {
    for (let d = -1; d <= 1; d++) {
      const c = pc + d;
      if (c >= 0 && c < NUM_COLUMNS) reachable.add(c);
    }
  }

  const cols = new Set();

  // Guarantee a center-band column that is also reachable (for boss connectivity)
  const reachableCenter = [1, 2, 3].filter((c) => reachable.has(c));
  if (reachableCenter.length > 0) {
    cols.add(reachableCenter[Math.floor(Math.random() * reachableCenter.length)]);
  }

  // Ensure every prevCol has a ±1 neighbor in this row
  for (const pc of prevCols) {
    if ([...cols].some((c) => Math.abs(c - pc) <= 1)) continue;
    const neighbors = [pc - 1, pc, pc + 1].filter((c) => c >= 0 && c < NUM_COLUMNS);
    cols.add(neighbors[Math.floor(Math.random() * neighbors.length)]);
  }

  // Fill up to desiredCount from reachable columns only
  const reachableArr = [...reachable];
  while (cols.size < desiredCount) {
    const available = reachableArr.filter((c) => !cols.has(c));
    if (available.length === 0) break;
    cols.add(available[Math.floor(Math.random() * available.length)]);
  }

  return [...cols].sort((a, b) => a - b);
}

/**
 * Pick node type based on row position and act.
 * Row 0 = battle (opening), last row = boss, row 1 = battle (no church/shop yet).
 * Mixed rows (2..rows-3) take ONE Math.random() draw against the cumulative
 * thresholds in NODE_TYPE_WEIGHTS (act 1: 56% battle, 16% shop, 8% church, 20% event;
 * acts 2+: 50/21/12.5/16.5). An extra draw would shift every later draw of the stream.
 */
export function pickNodeType(row, totalRows, actId) {
  if (row === totalRows - 1) return NODE_TYPES.BOSS;
  if (row === totalRows - 2) return NODE_TYPES.RUINS;
  if (row === 0) return NODE_TYPES.BATTLE;
  if (row === 1) return NODE_TYPES.BATTLE; // no non-combat nodes row 1
  const roll = Math.random();
  const w = NODE_TYPE_WEIGHTS[actId] || NODE_TYPE_WEIGHTS.default;
  if (roll < w.battle) return NODE_TYPES.BATTLE;
  if (roll < w.shop) return NODE_TYPES.SHOP;
  if (roll < w.church) return NODE_TYPES.CHURCH;
  return NODE_TYPES.EVENT;
}

/**
 * Determine whether a seize objective is allowed at a given row for an act.
 * Seize restricted to second half of each act (excluding boss row).
 * Act 3 is more aggressive — allows seize from row 2 onward.
 * Act 2 allows seize from row 3 (slightly earlier than strict half).
 * @param {string} actId
 * @param {number} row
 * @param {number} totalRows
 * @returns {boolean}
 */
function canSeizeAtRow(actId, row, totalRows) {
  const bossRow = totalRows - 1;
  if (row >= bossRow) return false; // boss row handled by BOSS type

  if (actId === 'act3') return row >= 2;
  if (actId === 'act2') return row >= 3;
  // Default (act1 and others): second half
  return row >= Math.ceil(totalRows / 2);
}

/**
 * Build battleParams for a node based on type.
 * @param {string} actId
 * @param {string} type - NODE_TYPES value
 * @param {number} [row] - row index for per-node level scaling
 * @param {number} [totalRows] - total rows in this act (for seize eligibility)
 * @param {number} [caravanChanceBonus=0] - Trade Contacts meta effect
 * @param {number} [villageMinRow=0] - rows above this never get a village (First Light's opening)
 */
function buildBattleParams(actId, type, row, totalRows, caravanChanceBonus = 0, villageMinRow = 0) {
  if (type === NODE_TYPES.BOSS) {
    const params = { act: actId, objective: 'seize', row, battleSeed: rollBattleSeed() };
    // The boss's escorts take the act's late-row range, not the raw pool range
    // (the boss's own level comes from its definition).
    const bossRange = ACT_LEVEL_SCALING[actId]?.default;
    if (bossRange) params.levelRange = bossRange;
    return params;
  }
  if (
    type === NODE_TYPES.SHOP ||
    type === NODE_TYPES.CHURCH ||
    type === NODE_TYPES.RUINS ||
    type === NODE_TYPES.EVENT
  ) {
    // Non-combat nodes. An event has no battle params until a choice starts a battle.
    return null;
  }

  let params;
  if (type === NODE_TYPES.RECRUIT) {
    params = { act: actId, objective: 'rout', isRecruitBattle: true };
  } else {
    // Special objectives share the seize row gating: 28% seize, 12% escape
    // (40% total — same elite-node density as before escape existed).
    const canSpecial = row !== undefined && totalRows && canSeizeAtRow(actId, row, totalRows);
    let objective = 'rout';
    if (canSpecial) {
      const roll = Math.random();
      if (roll < 0.28) objective = 'seize';
      else if (roll < 0.4) objective = 'escape';
    }
    params = { act: actId, objective };
    if (objective !== 'rout') {
      params.isElite = true;
    }
  }

  if (row !== undefined) params.row = row;

  const scaling = ACT_LEVEL_SCALING[actId];
  if (scaling && row !== undefined) {
    params.levelRange = scaling[row] || scaling.default;
  }
  params.battleSeed = rollBattleSeed();

  // Merchant Caravan spawn roll: BATTLE/ELITE nodes act2+ only, rolled here
  // (deterministic, node-generation time) so it survives suspend/revert just
  // like the battleSeed above. Load-bearing exclusions: the BATTLE type check
  // here plus rollCaravanSpawn's escape-objective and act gating. Conversion
  // passes that run later in generateNodeMap (colosseum, ambush) don't rely on
  // rollCaravanSpawn's flags at all — they discard the roll by replacing or
  // nulling battleParams outright (colosseum nulls it; ambush rebuilds it for
  // SHOP nodes only). rollCaravanSpawn's isAmbush/scripted/isColosseum
  // checks are defense-in-depth, not what excludes those battles today.
  if (type === NODE_TYPES.BATTLE && rollCaravanSpawn(params, caravanChanceBonus)) {
    params.hasCaravan = true;
  }

  // Village & bandit spawn roll: BATTLE nodes with a rout/seize objective,
  // acts 1-4. Rolled here for the same suspend/revert determinism as the
  // caravan roll above, and mutually exclusive with it (rollVillageSpawn
  // checks params.hasCaravan) — max one micro-objective per map.
  // The roll is always made and only its result is dropped for a gated row: it
  // consumes Math.random under the node-map seed, so skipping it would shift every
  // later draw and change the whole map (nodes, edges, seeds), not just the villages.
  if (type === NODE_TYPES.BATTLE && rollVillageSpawn(params) && !(row < villageMinRow)) {
    params.hasVillage = true;
  }

  return params;
}

/**
 * First row of `actId` that may hold a village, from difficulty.json `villageMinRow`
 * ({ act1: 3 } on First Light). A missing act, a missing map or a bad value is 0.
 */
export function villageMinRowFor(villageMinRow, actId) {
  const row = villageMinRow?.[actId];
  return Number.isInteger(row) && row > 0 ? row : 0;
}

function rollBattleSeed() {
  return Math.floor(Math.random() * 0xffffffff) >>> 0;
}

/**
 * Pick a random template matching the given objective from mapTemplates.
 * @param {string} objective - 'rout', 'seize', or 'escape'
 * @param {Object} [mapTemplates] - { rout: [...], seize: [...] }
 * @param {string} [actId] - optional act id for template act filtering
 * @param {boolean} [isBossNode] - whether this is a boss node
 * @param {string} [biome] - optional biome to prefer (falls back to full pool if no match)
 * @param {{ caravan?: boolean, row?: number, recruit?: boolean }} [options] - recruit: a battle
 *   with a recruit to speak to draws no captains map (MapGenerator.pickTemplate's rule); row: the node's row (a template's
 *   `minRow`); caravan: the node rolled a Merchant Caravan, so
 *   templates marked `caravan: false` are left out (kept if nothing else fits). The pick
 *   is still one Math.random() draw, so a node's other rolls line up with or without it.
 * @returns {Object|null} template or null if mapTemplates not provided
 */
export function pickTemplateForNode(
  objective,
  mapTemplates,
  actId = null,
  isBossNode = false,
  biome = null,
  { caravan = false, row = null, recruit = false } = {},
) {
  if (!mapTemplates) return null;
  // A template switched off (`enabled: false`, TemplateLayout.js) is never drawn for a node.
  const pool = (mapTemplates[objective] || []).filter(
    (t) =>
      isTemplateDrawable(t) &&
      templateAllowsRow(t, row) &&
      !(recruit && templateCaptainGroups(t).length > 0),
  );
  if (pool.length === 0) {
    const routPool = (mapTemplates.rout || []).filter(isTemplateDrawable);
    const actFilteredRout = actId
      ? routPool.filter((t) => !Array.isArray(t.acts) || t.acts.includes(actId))
      : routPool;
    const routCandidates = actFilteredRout;
    const allowedRout = routCandidates.filter((template) => !template?.bossOnly || isBossNode);
    if (allowedRout.length === 0) return null;
    return allowedRout[0];
  }
  const actPool = actId
    ? pool.filter((template) => !Array.isArray(template.acts) || template.acts.includes(actId))
    : pool;
  const caravanPool = caravan ? actPool.filter(templateAllowsCaravan) : actPool;
  const filteredByAct = caravanPool.length > 0 ? caravanPool : actPool;
  // Filter by biome if provided, fall back to full act-filtered pool
  const biomeFiltered = biome
    ? filteredByAct.filter((t) => getTemplateBiome(t) === biome)
    : filteredByAct;
  const biomePool = biomeFiltered.length > 0 ? biomeFiltered : filteredByAct;
  const bossFiltered = biomePool.filter((template) => !template?.bossOnly || isBossNode);
  const fallbackBossFiltered = filteredByAct.filter(
    (template) => !template?.bossOnly || isBossNode,
  );
  const source = bossFiltered.length > 0 ? bossFiltered : fallbackBossFiltered;
  if (source.length === 0) return null;
  return pickWeightedTemplate(source, Math.random());
}

/**
 * Connect nodes in adjacent rows with edges.
 * Uses column distance ±1 constraint + crossing check to prevent visual crossings.
 * Exception: when either row has a single node, all edges converge/diverge from
 * one point, so crossings are structurally impossible — column constraint is relaxed.
 * Guarantees: every node has >=1 outgoing edge, every next-row node has >=1 incoming edge.
 */
export function connectRows(currentRow, nextRow) {
  // Edges to/from a single node converge/diverge — can never cross
  const skipConstraints = rowsAreUnconstrained(currentRow, nextRow);

  // Track all edges as [sourceCol, targetCol] pairs for crossing detection
  const edgePairs = [];

  function wouldCross(sourceCol, targetCol) {
    if (skipConstraints) return false;
    return edgeCrosses(edgePairs, sourceCol, targetCol);
  }

  function isValidTarget(sourceCol, targetCol) {
    if (skipConstraints) return true;
    return Math.abs(sourceCol - targetCol) <= 1;
  }

  function addEdge(sourceNode, targetNode) {
    if (!sourceNode.edges.includes(targetNode.id)) {
      sourceNode.edges.push(targetNode.id);
      edgePairs.push([sourceNode.col, targetNode.col]);
    }
  }

  // Step 1: Each current-row node connects to at least 1 valid non-crossing next-row node
  for (const node of currentRow) {
    const candidates = nextRow.filter(
      (n) => isValidTarget(node.col, n.col) && !wouldCross(node.col, n.col),
    );
    if (candidates.length > 0) {
      // Prefer same column, then closest
      candidates.sort((a, b) => Math.abs(a.col - node.col) - Math.abs(b.col - node.col));
      addEdge(node, candidates[0]);
    }
  }

  // Step 2: Ensure every next-row node has at least 1 incoming edge (non-crossing)
  for (const nextNode of nextRow) {
    const hasIncoming = currentRow.some((n) => n.edges.includes(nextNode.id));
    if (!hasIncoming) {
      const candidates = currentRow.filter(
        (n) => isValidTarget(n.col, nextNode.col) && !wouldCross(n.col, nextNode.col),
      );
      if (candidates.length > 0) {
        candidates.sort((a, b) => Math.abs(a.col - nextNode.col) - Math.abs(b.col - nextNode.col));
        addEdge(candidates[0], nextNode);
      }
    }
  }

  // Step 3: Add extra edges for branching (up to 2 per node, non-crossing)
  for (const node of currentRow) {
    if (node.edges.length < 2 && Math.random() < 0.5) {
      const candidates = nextRow.filter(
        (n) =>
          isValidTarget(node.col, n.col) &&
          !node.edges.includes(n.id) &&
          !wouldCross(node.col, n.col),
      );
      if (candidates.length > 0) {
        const pick = candidates[Math.floor(Math.random() * candidates.length)];
        addEdge(node, pick);
      }
    }
  }
}
