// MapTemplateEngine.js - Map template contract helpers (including reinforcements).

import { DIFFICULTY_IDS } from './DifficultyEngine.js';
import { ENTITY_FOOTPRINT } from '../utils/constants.js';
import { validateTemplateLayout } from './TemplateLayout.js';

export const REINFORCEMENT_CONTRACT_VERSION = 1;

const TEMPLATE_OBJECTIVES = ['rout', 'seize', 'escape'];
const VALID_EDGES = new Set(['left', 'right', 'top', 'bottom']);

function isObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function isInteger(value) {
  return Number.isInteger(value);
}

function hasOnlyKnownKeys(obj, knownKeys) {
  return Object.keys(obj).every((key) => knownKeys.has(key));
}

function isFiniteNumber(value) {
  return typeof value === 'number' && Number.isFinite(value);
}

function validateEdges(path, edges, errors) {
  if (!Array.isArray(edges) || edges.length === 0) {
    errors.push(`${path} must be a non-empty array`);
    return [];
  }
  const normalized = [...new Set(edges)];
  for (const edge of normalized) {
    if (!VALID_EDGES.has(edge)) {
      errors.push(`${path} contains invalid edge: ${edge}`);
    }
  }
  return normalized;
}

function validateReinforcementWave(path, wave, spawnEdges, errors) {
  if (!isObject(wave)) {
    errors.push(`${path} must be an object`);
    return;
  }
  const knownWaveKeys = new Set(['turn', 'count', 'edges']);
  if (!hasOnlyKnownKeys(wave, knownWaveKeys)) {
    errors.push(`${path} contains unknown keys`);
  }

  if (!isInteger(wave.turn) || wave.turn <= 0) {
    errors.push(`${path}.turn must be a positive integer`);
  }

  const count = wave.count;
  if (!Array.isArray(count) || count.length !== 2 || !count.every(isInteger)) {
    errors.push(`${path}.count must be [min,max] integers`);
  } else {
    const [minCount, maxCount] = count;
    if (minCount <= 0 || maxCount <= 0 || minCount > maxCount) {
      errors.push(`${path}.count must have 0 < min <= max`);
    }
  }

  if (wave.edges === undefined) return;
  const waveEdges = validateEdges(`${path}.edges`, wave.edges, errors);
  for (const edge of waveEdges) {
    if (!spawnEdges.includes(edge)) {
      errors.push(`${path}.edges must be a subset of reinforcements.spawnEdges`);
    }
  }
}

function validateTurnOffsets(path, offsets, errors) {
  if (!isObject(offsets)) {
    errors.push(`${path} must be an object`);
    return;
  }
  const required = new Set(DIFFICULTY_IDS);
  if (!hasOnlyKnownKeys(offsets, required)) {
    errors.push(`${path} contains unknown difficulty keys`);
  }
  for (const difficultyId of DIFFICULTY_IDS) {
    if (!isInteger(offsets[difficultyId])) {
      errors.push(`${path}.${difficultyId} must be an integer`);
    }
  }
}

function validateTurnJitter(path, turnJitter, errors) {
  if (!Array.isArray(turnJitter) || turnJitter.length !== 2) {
    errors.push(`${path} must be [minDelta,maxDelta] integers`);
    return;
  }
  const [minDelta, maxDelta] = turnJitter;
  if (!isInteger(minDelta) || !isInteger(maxDelta)) {
    errors.push(`${path} must be [minDelta,maxDelta] integers`);
    return;
  }
  if (minDelta > maxDelta) {
    errors.push(`${path} must satisfy minDelta <= maxDelta`);
  }
}

function validateXpDecay(path, xpDecay, errors) {
  if (!Array.isArray(xpDecay) || xpDecay.length === 0) {
    errors.push(`${path} must be a non-empty array`);
    return;
  }
  for (let i = 0; i < xpDecay.length; i++) {
    const value = xpDecay[i];
    if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > 1) {
      errors.push(`${path}[${i}] must be a finite number in [0,1]`);
      continue;
    }
    if (i > 0 && value > xpDecay[i - 1]) {
      errors.push(`${path} must be non-increasing`);
    }
  }
}

function validateScriptedWaveSpawn(path, spawn, errors) {
  if (!isObject(spawn)) {
    errors.push(`${path} must be an object`);
    return;
  }

  const knownKeys = new Set([
    'col',
    'row',
    'className',
    'level',
    'sunderWeapon',
    'poisonWeapon',
    'aiMode',
    'affixes',
  ]);
  if (!hasOnlyKnownKeys(spawn, knownKeys)) {
    errors.push(`${path} contains unknown keys`);
  }

  if (!isInteger(spawn.col) || spawn.col < 0) {
    errors.push(`${path}.col must be a non-negative integer`);
  }
  if (!isInteger(spawn.row) || spawn.row < 0) {
    errors.push(`${path}.row must be a non-negative integer`);
  }

  if (
    spawn.className !== undefined &&
    (typeof spawn.className !== 'string' || spawn.className.trim() === '')
  ) {
    errors.push(`${path}.className must be a non-empty string when provided`);
  }
  if (spawn.level !== undefined && (!isInteger(spawn.level) || spawn.level <= 0)) {
    errors.push(`${path}.level must be a positive integer when provided`);
  }
  if (spawn.sunderWeapon !== undefined && typeof spawn.sunderWeapon !== 'boolean') {
    errors.push(`${path}.sunderWeapon must be boolean when provided`);
  }
  if (spawn.poisonWeapon !== undefined && typeof spawn.poisonWeapon !== 'boolean') {
    errors.push(`${path}.poisonWeapon must be boolean when provided`);
  }
  if (
    spawn.aiMode !== undefined &&
    (typeof spawn.aiMode !== 'string' || spawn.aiMode.trim() === '')
  ) {
    errors.push(`${path}.aiMode must be a non-empty string when provided`);
  }
  if (spawn.affixes !== undefined) {
    if (
      !Array.isArray(spawn.affixes) ||
      spawn.affixes.some((value) => typeof value !== 'string' || value.trim() === '')
    ) {
      errors.push(`${path}.affixes must be a string array when provided`);
    }
  }
}

function validateScriptedWave(path, wave, errors) {
  if (!isObject(wave)) {
    errors.push(`${path} must be an object`);
    return;
  }

  const knownKeys = new Set(['turn', 'spawns', 'xpMultiplier']);
  if (!hasOnlyKnownKeys(wave, knownKeys)) {
    errors.push(`${path} contains unknown keys`);
  }

  if (!isInteger(wave.turn) || wave.turn <= 0) {
    errors.push(`${path}.turn must be a positive integer`);
  }

  if (!Array.isArray(wave.spawns) || wave.spawns.length === 0) {
    errors.push(`${path}.spawns must be a non-empty array`);
  } else {
    wave.spawns.forEach((spawn, index) => {
      validateScriptedWaveSpawn(`${path}.spawns[${index}]`, spawn, errors);
    });
  }

  if (wave.xpMultiplier !== undefined) {
    if (
      typeof wave.xpMultiplier !== 'number' ||
      !Number.isFinite(wave.xpMultiplier) ||
      wave.xpMultiplier < 0 ||
      wave.xpMultiplier > 1
    ) {
      errors.push(`${path}.xpMultiplier must be a finite number in [0,1] when provided`);
    }
  }
}

function validateScriptedWaves(path, scriptedWaves, errors) {
  if (scriptedWaves === undefined) return;
  if (!Array.isArray(scriptedWaves) || scriptedWaves.length === 0) {
    errors.push(`${path} must be a non-empty array when provided`);
    return;
  }
  scriptedWaves.forEach((wave, index) => {
    validateScriptedWave(`${path}[${index}]`, wave, errors);
  });
}

function validateRepeatingWave(path, wave, spawnEdges, errors) {
  if (!isObject(wave)) {
    errors.push(`${path} must be an object`);
    return;
  }
  const knownKeys = new Set([
    'startTurn',
    'every',
    'count',
    'edges',
    'xpMultiplier',
    'maxActiveEnemies',
  ]);
  if (!hasOnlyKnownKeys(wave, knownKeys)) {
    errors.push(`${path} contains unknown keys`);
  }

  if (!isInteger(wave.startTurn) || wave.startTurn <= 0) {
    errors.push(`${path}.startTurn must be a positive integer`);
  }
  if (!isInteger(wave.every) || wave.every <= 0) {
    errors.push(`${path}.every must be a positive integer`);
  }

  const count = wave.count;
  if (!Array.isArray(count) || count.length !== 2 || !count.every(isInteger)) {
    errors.push(`${path}.count must be [min,max] integers`);
  } else {
    const [minCount, maxCount] = count;
    if (minCount <= 0 || maxCount <= 0 || minCount > maxCount) {
      errors.push(`${path}.count must have 0 < min <= max`);
    }
  }

  if (wave.edges !== undefined) {
    const waveEdges = validateEdges(`${path}.edges`, wave.edges, errors);
    for (const edge of waveEdges) {
      if (!spawnEdges.includes(edge)) {
        errors.push(`${path}.edges must be a subset of reinforcements.spawnEdges`);
      }
    }
  }

  if (wave.xpMultiplier !== undefined) {
    if (
      typeof wave.xpMultiplier !== 'number' ||
      !Number.isFinite(wave.xpMultiplier) ||
      wave.xpMultiplier < 0 ||
      wave.xpMultiplier > 1
    ) {
      errors.push(`${path}.xpMultiplier must be a finite number in [0,1] when provided`);
    }
  }

  if (wave.maxActiveEnemies !== undefined) {
    if (!isInteger(wave.maxActiveEnemies) || wave.maxActiveEnemies <= 0) {
      errors.push(`${path}.maxActiveEnemies must be a positive integer when provided`);
    }
  }
}

function validateRepeatingWaves(path, repeatingWaves, spawnEdges, errors) {
  if (repeatingWaves === undefined) return;
  if (!Array.isArray(repeatingWaves) || repeatingWaves.length === 0) {
    errors.push(`${path} must be a non-empty array when provided`);
    return;
  }
  repeatingWaves.forEach((wave, index) => {
    validateRepeatingWave(`${path}[${index}]`, wave, spawnEdges, errors);
  });
}

function validateReinforcements(path, template, strict, errors, warnings) {
  const hasVersion = Object.prototype.hasOwnProperty.call(template, 'reinforcementContractVersion');
  const hasConfig = Object.prototype.hasOwnProperty.call(template, 'reinforcements');
  if (hasVersion !== hasConfig) {
    errors.push(`${path} must define both reinforcementContractVersion and reinforcements`);
    return;
  }
  if (!hasVersion) return;

  const version = template.reinforcementContractVersion;
  if (!isInteger(version)) {
    errors.push(`${path}.reinforcementContractVersion must be an integer`);
  } else if (version !== REINFORCEMENT_CONTRACT_VERSION) {
    const msg = `${path}.reinforcementContractVersion mismatch: expected ${REINFORCEMENT_CONTRACT_VERSION}, got ${version}`;
    if (strict) errors.push(msg);
    else warnings.push(msg);
  }

  const reinforcements = template.reinforcements;
  if (!isObject(reinforcements)) {
    errors.push(`${path}.reinforcements must be an object`);
    return;
  }

  const requiredKeys = new Set([
    'spawnEdges',
    'waves',
    'difficultyScaling',
    'turnOffsetByDifficulty',
    'xpDecay',
  ]);
  const knownKeys = new Set([
    ...requiredKeys,
    'turnJitter',
    'scriptedWaves',
    'repeatingWaves',
    'minActByDifficulty',
    'actTurnOffset',
    'extraWavesByDifficulty',
  ]);
  for (const key of requiredKeys) {
    if (!(key in reinforcements)) {
      errors.push(`${path}.reinforcements missing required key: ${key}`);
    }
  }
  if (!hasOnlyKnownKeys(reinforcements, knownKeys)) {
    errors.push(`${path}.reinforcements contains unknown keys`);
  }

  const spawnEdges = validateEdges(
    `${path}.reinforcements.spawnEdges`,
    reinforcements.spawnEdges,
    errors,
  );

  const hasScriptedWaves =
    Array.isArray(reinforcements.scriptedWaves) && reinforcements.scriptedWaves.length > 0;
  const hasRepeatingWaves =
    Array.isArray(reinforcements.repeatingWaves) && reinforcements.repeatingWaves.length > 0;
  if (!Array.isArray(reinforcements.waves)) {
    errors.push(`${path}.reinforcements.waves must be an array`);
  } else if (reinforcements.waves.length === 0 && !hasScriptedWaves && !hasRepeatingWaves) {
    errors.push(`${path}.reinforcements.waves must be a non-empty array`);
  } else {
    reinforcements.waves.forEach((wave, index) => {
      validateReinforcementWave(`${path}.reinforcements.waves[${index}]`, wave, spawnEdges, errors);
    });
  }

  if (typeof reinforcements.difficultyScaling !== 'boolean') {
    errors.push(`${path}.reinforcements.difficultyScaling must be boolean`);
  }

  validateTurnOffsets(
    `${path}.reinforcements.turnOffsetByDifficulty`,
    reinforcements.turnOffsetByDifficulty,
    errors,
  );
  if (reinforcements.turnJitter !== undefined) {
    validateTurnJitter(`${path}.reinforcements.turnJitter`, reinforcements.turnJitter, errors);
  }
  validateXpDecay(`${path}.reinforcements.xpDecay`, reinforcements.xpDecay, errors);
  if (reinforcements.minActByDifficulty !== undefined) {
    const gating = reinforcements.minActByDifficulty;
    if (!isObject(gating)) {
      errors.push(`${path}.reinforcements.minActByDifficulty must be an object`);
    } else {
      const validDifficultyKeys = new Set(DIFFICULTY_IDS);
      if (!hasOnlyKnownKeys(gating, validDifficultyKeys)) {
        errors.push(`${path}.reinforcements.minActByDifficulty contains unknown difficulty keys`);
      }
      // Intent must be explicit for every difficulty: a missing key silently
      // disables reinforcements, so require all three (use "never" to opt out).
      for (const difficultyId of DIFFICULTY_IDS) {
        if (!(difficultyId in gating)) {
          errors.push(
            `${path}.reinforcements.minActByDifficulty missing required difficulty key: ${difficultyId}`,
          );
        }
      }
      const validActs = new Set(['act1', 'act2', 'act3', 'act4', 'postAct', 'finalBoss', 'never']);
      for (const [key, value] of Object.entries(gating)) {
        if (!validActs.has(value)) {
          errors.push(
            `${path}.reinforcements.minActByDifficulty["${key}"] must be a valid act or "never"`,
          );
        }
      }
    }
  }
  if (reinforcements.actTurnOffset !== undefined) {
    const ato = reinforcements.actTurnOffset;
    if (!isObject(ato)) {
      errors.push(`${path}.reinforcements.actTurnOffset must be an object`);
    } else {
      const validDiffs = new Set(DIFFICULTY_IDS);
      const validActs = new Set(['act1', 'act2', 'act3', 'act4']);
      for (const [diff, perAct] of Object.entries(ato)) {
        if (!validDiffs.has(diff)) {
          errors.push(
            `${path}.reinforcements.actTurnOffset contains unknown difficulty key "${diff}"`,
          );
          continue;
        }
        if (!isObject(perAct)) {
          errors.push(`${path}.reinforcements.actTurnOffset["${diff}"] must be an object`);
          continue;
        }
        for (const [act, val] of Object.entries(perAct)) {
          if (!validActs.has(act)) {
            errors.push(
              `${path}.reinforcements.actTurnOffset["${diff}"] contains unknown act key "${act}"`,
            );
          } else if (!isInteger(val)) {
            errors.push(
              `${path}.reinforcements.actTurnOffset["${diff}"]["${act}"] must be an integer`,
            );
          }
        }
      }
    }
  }
  if (reinforcements.extraWavesByDifficulty !== undefined) {
    const ewd = reinforcements.extraWavesByDifficulty;
    if (!isObject(ewd)) {
      errors.push(`${path}.reinforcements.extraWavesByDifficulty must be an object`);
    } else {
      const validDiffs = new Set(DIFFICULTY_IDS);
      for (const [diff, waves] of Object.entries(ewd)) {
        if (!validDiffs.has(diff)) {
          errors.push(
            `${path}.reinforcements.extraWavesByDifficulty contains unknown difficulty key "${diff}"`,
          );
          continue;
        }
        if (!Array.isArray(waves)) {
          errors.push(`${path}.reinforcements.extraWavesByDifficulty["${diff}"] must be an array`);
          continue;
        }
        waves.forEach((wave, i) => {
          validateReinforcementWave(
            `${path}.reinforcements.extraWavesByDifficulty["${diff}"][${i}]`,
            wave,
            spawnEdges,
            errors,
          );
        });
      }
    }
  }
  validateScriptedWaves(
    `${path}.reinforcements.scriptedWaves`,
    reinforcements.scriptedWaves,
    errors,
  );
  validateRepeatingWaves(
    `${path}.reinforcements.repeatingWaves`,
    reinforcements.repeatingWaves,
    spawnEdges,
    errors,
  );
}

function validateEscapeZone(path, objective, template, errors) {
  const escapeZone = template.escapeZone;
  if (objective !== 'escape') {
    if (escapeZone !== undefined) {
      errors.push(`${path}.escapeZone is only valid on escape templates`);
    }
    return;
  }
  if (escapeZone === undefined) {
    errors.push(`${path}.escapeZone is required for escape templates`);
    return;
  }
  if (!isObject(escapeZone)) {
    errors.push(`${path}.escapeZone must be an object`);
    return;
  }
  const knownKeys = new Set(['rect', 'tileCount']);
  if (!hasOnlyKnownKeys(escapeZone, knownKeys)) {
    errors.push(`${path}.escapeZone contains unknown keys`);
  }
  validateNormalizedRect(`${path}.escapeZone.rect`, escapeZone.rect, errors);
  if (escapeZone.tileCount !== undefined) {
    if (!isInteger(escapeZone.tileCount) || escapeZone.tileCount < 1 || escapeZone.tileCount > 6) {
      errors.push(`${path}.escapeZone.tileCount must be an integer in [1,6] when provided`);
    }
  }
}

function validateZone(path, zone, errors) {
  if (!isObject(zone)) {
    errors.push(`${path} must be an object`);
    return;
  }

  const knownZoneKeys = new Set(['rect', 'terrain', 'role', 'priority', 'group']);
  if (!hasOnlyKnownKeys(zone, knownZoneKeys)) {
    errors.push(`${path} contains unknown keys`);
  }

  if (!Array.isArray(zone.rect) || zone.rect.length !== 4 || !zone.rect.every(isFiniteNumber)) {
    errors.push(`${path}.rect must be [x1,y1,x2,y2] finite numbers`);
  } else {
    const [x1, y1, x2, y2] = zone.rect;
    if (x1 < 0 || y1 < 0 || x2 > 1 || y2 > 1 || x1 >= x2 || y1 >= y2) {
      errors.push(`${path}.rect must satisfy 0 <= x1 < x2 <= 1 and 0 <= y1 < y2 <= 1`);
    }
  }

  if (!isObject(zone.terrain) || Object.keys(zone.terrain).length === 0) {
    errors.push(`${path}.terrain must be a non-empty weight object`);
  } else {
    let totalWeight = 0;
    for (const [terrainName, weight] of Object.entries(zone.terrain)) {
      if (typeof terrainName !== 'string' || terrainName.trim() === '') {
        errors.push(`${path}.terrain contains an empty terrain key`);
      }
      if (!isFiniteNumber(weight) || weight <= 0) {
        errors.push(`${path}.terrain["${terrainName}"] must be a positive number`);
      } else {
        totalWeight += weight;
      }
    }
    if (!(totalWeight > 0)) {
      errors.push(`${path}.terrain total weight must be > 0`);
    }
  }

  if (zone.role !== undefined && (typeof zone.role !== 'string' || zone.role.trim() === '')) {
    errors.push(`${path}.role must be a non-empty string when provided`);
  }

  if (zone.priority !== undefined && !isFiniteNumber(zone.priority)) {
    errors.push(`${path}.priority must be a finite number when provided`);
  }
}

function validateCoordPair(path, coord, errors) {
  if (
    !Array.isArray(coord) ||
    coord.length !== 2 ||
    !coord.every(isInteger) ||
    coord[0] < 0 ||
    coord[1] < 0
  ) {
    errors.push(`${path} must be [col,row] non-negative integers`);
    return false;
  }
  return true;
}

function validateNormalizedRect(path, rect, errors) {
  if (!Array.isArray(rect) || rect.length !== 4 || !rect.every(isFiniteNumber)) {
    errors.push(`${path} must be [x1,y1,x2,y2] finite numbers`);
    return false;
  }
  const [x1, y1, x2, y2] = rect;
  if (x1 < 0 || y1 < 0 || x2 > 1 || y2 > 1 || x1 >= x2 || y1 >= y2) {
    errors.push(`${path} must satisfy 0 <= x1 < x2 <= 1 and 0 <= y1 < y2 <= 1`);
    return false;
  }
  return true;
}

function validateHybridArena(path, hybridArena, errors) {
  if (!isObject(hybridArena)) {
    errors.push(`${path} must be an object`);
    return new Map();
  }

  const requiredKeys = new Set(['approachRect', 'arenaOrigin', 'arenaTiles', 'anchors']);
  if (!hasOnlyKnownKeys(hybridArena, requiredKeys)) {
    errors.push(`${path} contains unknown keys`);
  }
  for (const key of requiredKeys) {
    if (!(key in hybridArena)) {
      errors.push(`${path} missing required key: ${key}`);
    }
  }

  validateNormalizedRect(`${path}.approachRect`, hybridArena.approachRect, errors);
  validateCoordPair(`${path}.arenaOrigin`, hybridArena.arenaOrigin, errors);

  let arenaWidth = -1;
  if (!Array.isArray(hybridArena.arenaTiles) || hybridArena.arenaTiles.length === 0) {
    errors.push(`${path}.arenaTiles must be a non-empty 2D array`);
  } else {
    hybridArena.arenaTiles.forEach((row, rowIndex) => {
      if (!Array.isArray(row) || row.length === 0) {
        errors.push(`${path}.arenaTiles[${rowIndex}] must be a non-empty array`);
        return;
      }
      if (arenaWidth === -1) arenaWidth = row.length;
      else if (row.length !== arenaWidth) errors.push(`${path}.arenaTiles must be rectangular`);
      row.forEach((terrainName, colIndex) => {
        if (typeof terrainName !== 'string' || terrainName.trim() === '') {
          errors.push(
            `${path}.arenaTiles[${rowIndex}][${colIndex}] must be a non-empty terrain name`,
          );
        }
      });
    });
  }

  const anchorsPath = `${path}.anchors`;
  if (!isObject(hybridArena.anchors) || Object.keys(hybridArena.anchors).length === 0) {
    errors.push(`${anchorsPath} must be a non-empty object`);
    return new Map();
  }
  const anchorCoords = new Map();
  for (const [anchorName, coord] of Object.entries(hybridArena.anchors)) {
    if (typeof anchorName !== 'string' || anchorName.trim() === '') {
      errors.push(`${anchorsPath} contains an empty anchor name`);
      continue;
    }
    if (!validateCoordPair(`${anchorsPath}.${anchorName}`, coord, errors)) {
      continue;
    }
    anchorCoords.set(anchorName, `${coord[0]},${coord[1]}`);
  }
  return anchorCoords;
}

function validatePhaseTerrainOverrideSetTile(path, setTile, anchorCoords, errors) {
  if (!isObject(setTile)) {
    errors.push(`${path} must be an object`);
    return null;
  }
  const knownKeys = new Set(['coord', 'anchor', 'terrain']);
  if (!hasOnlyKnownKeys(setTile, knownKeys)) {
    errors.push(`${path} contains unknown keys`);
  }

  if (typeof setTile.terrain !== 'string' || setTile.terrain.trim() === '') {
    errors.push(`${path}.terrain must be a non-empty string`);
  }
  const anchors = anchorCoords instanceof Map ? anchorCoords : new Map();

  const hasCoord = Object.prototype.hasOwnProperty.call(setTile, 'coord');
  const hasAnchor = Object.prototype.hasOwnProperty.call(setTile, 'anchor');
  if (hasCoord === hasAnchor) {
    errors.push(`${path} must define exactly one of coord or anchor`);
    return null;
  }

  if (hasCoord) {
    if (!validateCoordPair(`${path}.coord`, setTile.coord, errors)) return null;
    return `${setTile.coord[0]},${setTile.coord[1]}`;
  }

  if (typeof setTile.anchor !== 'string' || setTile.anchor.trim() === '') {
    errors.push(`${path}.anchor must be a non-empty string`);
    return null;
  }
  if (!anchors.has(setTile.anchor)) {
    errors.push(`${path}.anchor references unknown hybridArena anchor: ${setTile.anchor}`);
    return null;
  }
  return anchors.get(setTile.anchor);
}

function validatePhaseTerrainOverrides(path, overrides, anchorCoords, errors) {
  if (overrides === undefined) return;
  if (!Array.isArray(overrides) || overrides.length === 0) {
    errors.push(`${path} must be a non-empty array when provided`);
    return;
  }
  overrides.forEach((override, index) => {
    const overridePath = `${path}[${index}]`;
    if (!isObject(override)) {
      errors.push(`${overridePath} must be an object`);
      return;
    }
    const knownKeys = new Set(['turn', 'setTiles']);
    if (!hasOnlyKnownKeys(override, knownKeys)) {
      errors.push(`${overridePath} contains unknown keys`);
    }
    if (!isInteger(override.turn) || override.turn <= 0) {
      errors.push(`${overridePath}.turn must be a positive integer`);
    }

    if (!Array.isArray(override.setTiles) || override.setTiles.length === 0) {
      errors.push(`${overridePath}.setTiles must be a non-empty array`);
      return;
    }

    const seenTargets = new Set();
    override.setTiles.forEach((setTile, setTileIndex) => {
      const target = validatePhaseTerrainOverrideSetTile(
        `${overridePath}.setTiles[${setTileIndex}]`,
        setTile,
        anchorCoords,
        errors,
      );
      if (target === null) return;
      if (seenTargets.has(target)) {
        errors.push(`${overridePath}.setTiles contains duplicate target tile`);
      }
      seenTargets.add(target);
    });
  });
}

// Feature types handled specially in MapGenerator.generateBattle (Throne sets the
// seize objective tile; Ballista adds a Hard/Lunatic siege engine).
const KNOWN_FEATURE_TYPES = new Set(['Throne', 'Ballista']);
// Position specs resolved by MapGenerator.resolveFeaturePosition.
const KNOWN_FEATURE_POSITIONS = new Set([
  'center',
  'right',
  'topRight',
  'bottomRight',
  'centerLeft',
  'entityAnchor',
]);
// enemyWeights categories understood by MapGenerator.resolveClassWeight.
const KNOWN_ENEMY_WEIGHT_KEYS = new Set([
  'infantry',
  'cavalry',
  'archer',
  'mage',
  'knight',
  'armored',
  'lance',
  'flying',
  'healer',
]);
// Anchor position/unit values handled by MapGenerator.resolveAnchorPositions /
// resolveAnchorUnitClass. Anything else silently no-ops at generation time.
const KNOWN_ANCHOR_POSITIONS = new Set(['throne', 'center_gap', 'bridge_ends', 'gate_adjacent']);
const KNOWN_ANCHOR_UNITS = new Set(['highest_level', 'boss_or_strongest', 'lance_user', 'knight']);
const VALID_GATE_ACTS = new Set(['act1', 'act2', 'act3', 'act4', 'postAct', 'finalBoss']);

function validateFeatures(path, features, errors) {
  if (!Array.isArray(features)) {
    errors.push(`${path} must be an array`);
    return;
  }
  features.forEach((feat, i) => {
    const fp = `${path}[${i}]`;
    if (!isObject(feat)) {
      errors.push(`${fp} must be an object`);
      return;
    }
    const knownKeys = new Set(['type', 'position']);
    if (!hasOnlyKnownKeys(feat, knownKeys)) {
      errors.push(`${fp} contains unknown keys`);
    }
    if (typeof feat.type !== 'string' || !KNOWN_FEATURE_TYPES.has(feat.type)) {
      errors.push(`${fp}.type must be one of: ${[...KNOWN_FEATURE_TYPES].join(', ')}`);
    }
    if (typeof feat.position !== 'string' || !KNOWN_FEATURE_POSITIONS.has(feat.position)) {
      errors.push(`${fp}.position must be one of: ${[...KNOWN_FEATURE_POSITIONS].join(', ')}`);
    }
  });
}

function countThroneFeatures(features) {
  if (!Array.isArray(features)) return 0;
  return features.filter((feat) => isObject(feat) && feat.type === 'Throne').length;
}

function validateEnemyWeights(path, enemyWeights, errors) {
  if (!isObject(enemyWeights)) {
    errors.push(`${path} must be an object`);
    return;
  }
  for (const [key, value] of Object.entries(enemyWeights)) {
    if (!KNOWN_ENEMY_WEIGHT_KEYS.has(key)) {
      errors.push(`${path} contains unknown key "${key}"`);
    }
    if (!isFiniteNumber(value) || value < 0) {
      errors.push(`${path}["${key}"] must be a finite number >= 0`);
    }
  }
}

function validateAnchors(path, anchors, errors) {
  if (!Array.isArray(anchors)) {
    errors.push(`${path} must be an array`);
    return;
  }
  anchors.forEach((anchor, i) => {
    const ap = `${path}[${i}]`;
    if (!isObject(anchor)) {
      errors.push(`${ap} must be an object`);
      return;
    }
    const knownKeys = new Set(['position', 'unit', 'count']);
    if (!hasOnlyKnownKeys(anchor, knownKeys)) {
      errors.push(`${ap} contains unknown keys`);
    }
    if (typeof anchor.position !== 'string' || !KNOWN_ANCHOR_POSITIONS.has(anchor.position)) {
      errors.push(`${ap}.position must be one of: ${[...KNOWN_ANCHOR_POSITIONS].join(', ')}`);
    }
    if (typeof anchor.unit !== 'string' || !KNOWN_ANCHOR_UNITS.has(anchor.unit)) {
      errors.push(`${ap}.unit must be one of: ${[...KNOWN_ANCHOR_UNITS].join(', ')}`);
    }
    if (anchor.count !== undefined && (!isInteger(anchor.count) || anchor.count <= 0)) {
      errors.push(`${ap}.count must be a positive integer when provided`);
    }
  });
}

function validateBridges(path, template, errors) {
  if (template.minBridges !== undefined) {
    if (!isInteger(template.minBridges) || template.minBridges <= 0) {
      errors.push(`${path}.minBridges must be a positive integer`);
    }
  }
  if (template.minBridgesByAct !== undefined) {
    const mba = template.minBridgesByAct;
    if (!isObject(mba)) {
      errors.push(`${path}.minBridgesByAct must be an object`);
      return;
    }
    for (const [act, val] of Object.entries(mba)) {
      if (!VALID_GATE_ACTS.has(act)) {
        errors.push(`${path}.minBridgesByAct contains unknown act key "${act}"`);
        continue;
      }
      if (Array.isArray(val)) {
        if (
          val.length !== 2 ||
          !val.every(isInteger) ||
          val[0] <= 0 ||
          val[1] <= 0 ||
          val[0] > val[1]
        ) {
          errors.push(
            `${path}.minBridgesByAct["${act}"] must be [min,max] positive integers with min <= max`,
          );
        }
      } else if (!isInteger(val) || val <= 0) {
        errors.push(`${path}.minBridgesByAct["${act}"] must be a positive integer or [min,max]`);
      }
    }
  }
}

// Every turn a scripted wave can resolve on for `difficultyId`, as
// ReinforcementScheduler schedules it: the rung's global offset (difficulty.json
// reinforcementTurnOffset), plus, with difficultyScaling, the template's
// turnOffsetByDifficulty and the act's actTurnOffset (merged by MapGenerator).
function scriptedWaveTurnsForRung(template, baseTurn, difficultyId, globalOffsets) {
  const reinforcements = template.reinforcements;
  const globalOffset = isInteger(globalOffsets?.[difficultyId]) ? globalOffsets[difficultyId] : 0;
  if (!reinforcements?.difficultyScaling) return [Math.max(1, baseTurn + globalOffset)];
  const rungOffset = reinforcements.turnOffsetByDifficulty?.[difficultyId];
  const templateOffset = isInteger(rungOffset) ? rungOffset : 0;
  const perAct = isObject(reinforcements.actTurnOffset?.[difficultyId])
    ? reinforcements.actTurnOffset[difficultyId]
    : {};
  const extraFor = (act) => (isFiniteNumber(perAct[act]) ? Math.trunc(perAct[act]) : 0);
  const extras = Array.isArray(template.acts)
    ? template.acts.map(extraFor)
    : [0, ...Object.keys(perAct).map(extraFor)];
  return extras.map((extra) => Math.max(1, baseTurn + globalOffset + templateOffset + extra));
}

// A phase override changes its tile at the START of enemy phase T; a scripted wave due
// on turn T resolves at the END of that phase, against the changed board, and an
// authored spawn has no fallback tile. A spawn on an override's tile whose wave can
// resolve on or after T on any rung would be blocked (or arrive on the new terrain), so
// the template is refused (docs/specs/large-maps/02-encounters-and-pacing.md §2.2).
// A blessing's reinforcement delay (Hollow Hourglass: every wave `maxDelay` turns later,
// added after the turn-1 clamp as ReinforcementScheduler adds it) can bring a wave onto a
// wall that rises a turn after it was due, so the latest turn is read with it.
function validateOverrideSpawnConflicts(
  path,
  template,
  anchorCoords,
  errors,
  globalOffsets,
  maxDelay = 0,
) {
  const overrides = template.phaseTerrainOverrides;
  const scriptedWaves = template.reinforcements?.scriptedWaves;
  if (!Array.isArray(overrides) || !Array.isArray(scriptedWaves)) return;
  const anchors = anchorCoords instanceof Map ? anchorCoords : new Map();
  const overrideTurnsByTile = new Map();
  overrides.forEach((override, oi) => {
    if (!isObject(override) || !isInteger(override.turn) || !Array.isArray(override.setTiles))
      return;
    for (const setTile of override.setTiles) {
      if (!isObject(setTile)) continue;
      const key = Array.isArray(setTile.coord)
        ? isInteger(setTile.coord[0]) && isInteger(setTile.coord[1])
          ? `${setTile.coord[0]},${setTile.coord[1]}`
          : null
        : anchors.get(setTile.anchor) || null;
      if (!key) continue;
      if (!overrideTurnsByTile.has(key)) overrideTurnsByTile.set(key, []);
      overrideTurnsByTile.get(key).push({ turn: override.turn, index: oi });
    }
  });
  if (overrideTurnsByTile.size === 0) return;
  scriptedWaves.forEach((wave, wi) => {
    if (!isObject(wave) || !isInteger(wave.turn) || wave.turn <= 0) return;
    if (!Array.isArray(wave.spawns)) return;
    let latest = null;
    for (const difficultyId of DIFFICULTY_IDS) {
      for (const rungTurn of scriptedWaveTurnsForRung(
        template,
        wave.turn,
        difficultyId,
        globalOffsets,
      ))
        for (const turn of maxDelay > 0 ? [rungTurn, rungTurn + maxDelay] : [rungTurn])
          if (!latest || turn > latest.turn) latest = { turn, difficultyId };
    }
    wave.spawns.forEach((spawn, si) => {
      if (!isObject(spawn) || !isInteger(spawn.col) || !isInteger(spawn.row)) return;
      for (const override of overrideTurnsByTile.get(`${spawn.col},${spawn.row}`) || []) {
        if (latest.turn < override.turn) continue;
        errors.push(
          `${path}.reinforcements.scriptedWaves[${wi}].spawns[${si}] at [${spawn.col},${spawn.row}] ` +
            `resolves on turn ${latest.turn} (${latest.difficultyId}` +
            `${maxDelay > 0 ? `, with a reinforcement delay of ${maxDelay}` : ''}), on or after ` +
            `phaseTerrainOverrides[${override.index}] (turn ${override.turn}) changes that tile; ` +
            'move the spawn to a tile no override touches',
        );
      }
    });
  });
}

function validateScriptedWaveCoordsInBounds(path, template, errors) {
  const fixedSize = template.fixedSize;
  const hasValidFixedSize =
    Array.isArray(fixedSize) &&
    fixedSize.length === 2 &&
    isInteger(fixedSize[0]) &&
    isInteger(fixedSize[1]);
  if (!hasValidFixedSize) return;
  const scriptedWaves = template.reinforcements?.scriptedWaves;
  if (!Array.isArray(scriptedWaves)) return;
  const [fc, fr] = fixedSize;
  scriptedWaves.forEach((wave, wi) => {
    if (!isObject(wave) || !Array.isArray(wave.spawns)) return;
    wave.spawns.forEach((sp, si) => {
      if (!isObject(sp)) return;
      const sp2 = `${path}.reinforcements.scriptedWaves[${wi}].spawns[${si}]`;
      if (isInteger(sp.col) && sp.col >= fc) {
        errors.push(`${sp2}.col ${sp.col} is out of fixedSize width ${fc}`);
      }
      if (isInteger(sp.row) && sp.row >= fr) {
        errors.push(`${sp2}.row ${sp.row} is out of fixedSize height ${fr}`);
      }
    });
  });
}

function validateTerrainNameReferences(path, template, terrainNames, errors) {
  const check = (name, where) => {
    if (typeof name === 'string' && name.trim() !== '' && !terrainNames.has(name)) {
      errors.push(`${where} references unknown terrain "${name}"`);
    }
  };
  if (Array.isArray(template.zones)) {
    template.zones.forEach((zone, i) => {
      if (isObject(zone?.terrain)) {
        for (const name of Object.keys(zone.terrain)) {
          check(name, `${path}.zones[${i}].terrain`);
        }
      }
    });
  }
  // A choice's options add zones of their own (TemplateLayout.js).
  (Array.isArray(template.choices) ? template.choices : []).forEach((choice, ci) => {
    (Array.isArray(choice?.options) ? choice.options : []).forEach((option, oi) => {
      (Array.isArray(option?.zones) ? option.zones : []).forEach((zone, zi) => {
        if (!isObject(zone?.terrain)) return;
        for (const name of Object.keys(zone.terrain)) {
          check(name, `${path}.choices[${ci}].options[${oi}].zones[${zi}].terrain`);
        }
      });
    });
  });
  if (Array.isArray(template.structures)) {
    template.structures.forEach((s, i) => {
      if (!isObject(s)) return;
      for (const key of ['terrain', 'interior', 'wallTerrain', 'floor', 'pillar']) {
        if (s[key] !== undefined) check(s[key], `${path}.structures[${i}].${key}`);
      }
    });
  }
  const arena = template.hybridArena?.arenaTiles;
  if (Array.isArray(arena)) {
    arena.forEach((row, r) => {
      if (Array.isArray(row)) {
        row.forEach((name, c) => check(name, `${path}.hybridArena.arenaTiles[${r}][${c}]`));
      }
    });
  }
  if (Array.isArray(template.phaseTerrainOverrides)) {
    template.phaseTerrainOverrides.forEach((ov, oi) => {
      if (Array.isArray(ov?.setTiles)) {
        ov.setTiles.forEach((st, si) => {
          if (isObject(st)) {
            check(st.terrain, `${path}.phaseTerrainOverrides[${oi}].setTiles[${si}].terrain`);
          }
        });
      }
    });
  }
  if (Array.isArray(template.features)) {
    template.features.forEach((f, i) => {
      if (!isObject(f)) return;
      if (f.type !== undefined) check(f.type, `${path}.features[${i}].type`);
      if (f.terrain !== undefined) check(f.terrain, `${path}.features[${i}].terrain`);
    });
  }
}

/**
 * difficulty.json's global `reinforcementTurnOffset` per rung, for
 * validateMapTemplatesConfig's `reinforcementTurnOffsets` option.
 */
export function reinforcementTurnOffsetsFrom(difficultyConfig) {
  const modes = isObject(difficultyConfig?.modes) ? difficultyConfig.modes : {};
  const offsets = {};
  for (const difficultyId of DIFFICULTY_IDS) {
    const offset = modes[difficultyId]?.reinforcementTurnOffset;
    offsets[difficultyId] = isInteger(offset) ? offset : 0;
  }
  return offsets;
}

/**
 * The most turns a blessing can hold reinforcements back in one run (Hollow Hourglass's
 * `reinforcement_delay`), for validateMapTemplatesConfig's `maxReinforcementDelay` option:
 * every such boon in blessings.json summed (each card is held at most once, and a run may hold
 * them all). 0 when there is none.
 */
export function maxReinforcementDelayFrom(blessingsConfig) {
  const blessings = Array.isArray(blessingsConfig?.blessings) ? blessingsConfig.blessings : [];
  let total = 0;
  for (const blessing of blessings)
    for (const boon of Array.isArray(blessing?.boons) ? blessing.boons : [])
      if (boon?.type === 'reinforcement_delay' && isInteger(boon.params?.value))
        total += Math.max(0, boon.params.value);
  return total;
}

export function validateMapTemplatesConfig(config, options = {}) {
  const strict = options.strict !== false;
  const errors = [];
  const warnings = [];
  const terrainNames = options.terrainNames instanceof Set ? options.terrainNames : null;

  if (!isObject(config)) {
    return { valid: false, errors: ['map templates config must be an object'], warnings };
  }

  const seenIds = new Set();

  for (const objective of TEMPLATE_OBJECTIVES) {
    const templates = config[objective];
    if (!Array.isArray(templates)) {
      errors.push(`${objective} must be an array`);
      continue;
    }
    if (templates.length === 0) {
      errors.push(`${objective} must include at least one template`);
    }

    templates.forEach((template, index) => {
      const path = `${objective}[${index}]`;
      if (!isObject(template)) {
        errors.push(`${path} must be an object`);
        return;
      }

      const knownTemplateKeys = new Set([
        'id',
        'name',
        'lore',
        'fogChance',
        'parBonus',
        'weight',
        'caravan',
        'ladder',
        'acts',
        'biome',
        'zones',
        'features',
        'anchors',
        'enemyWeights',
        'bossOnly',
        'hybridArena',
        'phaseTerrainOverrides',
        'reinforcementContractVersion',
        'reinforcements',
        'escapeZone',
        'structures',
        'minBridges',
        'minBridgesByAct',
        'fixedSize',
        'entitySpawn',
        'enabled',
        'rescue',
        'minRow',
        'extraEnemies',
        'sizeByAct',
        'mirror',
        'choices',
      ]);
      if (!hasOnlyKnownKeys(template, knownTemplateKeys)) {
        errors.push(`${path} contains unknown keys`);
      }

      if (
        template.lore !== undefined &&
        (typeof template.lore !== 'string' ||
          !template.lore.trim() ||
          template.lore.length > 140 ||
          template.lore.includes('\n'))
      ) {
        errors.push(`${path}.lore must be a non-empty single line of at most 140 characters`);
      }

      if (typeof template.id !== 'string' || template.id.trim() === '') {
        errors.push(`${path}.id must be a non-empty string`);
      } else if (seenIds.has(template.id)) {
        errors.push(`${path}.id duplicate: ${template.id}`);
      } else {
        seenIds.add(template.id);
      }

      if (!Array.isArray(template.zones) || template.zones.length === 0) {
        errors.push(`${path}.zones must be a non-empty array`);
      } else {
        template.zones.forEach((zone, zoneIndex) => {
          validateZone(`${path}.zones[${zoneIndex}]`, zone, errors);
        });
      }

      if (template.acts !== undefined) {
        if (
          !Array.isArray(template.acts) ||
          template.acts.length === 0 ||
          template.acts.some((act) => typeof act !== 'string' || act.length === 0)
        ) {
          errors.push(`${path}.acts must be a non-empty string array when provided`);
        }
      }

      if (
        template.biome !== undefined &&
        (typeof template.biome !== 'string' || template.biome.trim() === '')
      ) {
        errors.push(`${path}.biome must be a non-empty string when provided`);
      }
      if (
        template.parBonus !== undefined &&
        (!isInteger(template.parBonus) || template.parBonus < 0)
      ) {
        errors.push(`${path}.parBonus must be a non-negative integer when provided`);
      }
      if (
        template.weight !== undefined &&
        (!isFiniteNumber(template.weight) || template.weight <= 0)
      ) {
        errors.push(`${path}.weight must be a positive number when provided`);
      }

      const hasHybridArena = Object.prototype.hasOwnProperty.call(template, 'hybridArena');
      if (hasHybridArena && template.bossOnly !== true) {
        errors.push(`${path}.bossOnly must be true when hybridArena is provided`);
      }

      let anchorCoords = new Map();
      if (hasHybridArena) {
        anchorCoords = validateHybridArena(`${path}.hybridArena`, template.hybridArena, errors);
      } else if (template.phaseTerrainOverrides !== undefined) {
        errors.push(`${path}.phaseTerrainOverrides requires hybridArena`);
      }
      if (template.phaseTerrainOverrides !== undefined) {
        validatePhaseTerrainOverrides(
          `${path}.phaseTerrainOverrides`,
          template.phaseTerrainOverrides,
          anchorCoords,
          errors,
        );
      }

      if (template.fixedSize !== undefined) {
        if (
          !Array.isArray(template.fixedSize) ||
          template.fixedSize.length !== 2 ||
          !Number.isInteger(template.fixedSize[0]) ||
          !Number.isInteger(template.fixedSize[1]) ||
          template.fixedSize[0] < 1 ||
          template.fixedSize[1] < 1
        ) {
          errors.push(`${path}.fixedSize must be [cols, rows] with positive integers`);
        }
      }

      if (template.entitySpawn !== undefined) {
        // entitySpawn requires fixedSize: without a known map footprint the 3x3
        // bounds cannot be validated, and a variable-size map could place the
        // entity where its footprint runs off the edge.
        const hasValidFixedSize =
          Array.isArray(template.fixedSize) &&
          template.fixedSize.length === 2 &&
          Number.isInteger(template.fixedSize[0]) &&
          Number.isInteger(template.fixedSize[1]);
        if (!hasValidFixedSize) {
          errors.push(`${path}.entitySpawn requires a valid fixedSize`);
        }
        if (
          !Array.isArray(template.entitySpawn) ||
          template.entitySpawn.length !== 2 ||
          !Number.isInteger(template.entitySpawn[0]) ||
          !Number.isInteger(template.entitySpawn[1]) ||
          template.entitySpawn[0] < 0 ||
          template.entitySpawn[1] < 0
        ) {
          errors.push(`${path}.entitySpawn must be [col, row] with non-negative integers`);
        } else if (hasValidFixedSize) {
          const [fc, fr] = template.fixedSize;
          const [ec, er] = template.entitySpawn;
          if (ec + ENTITY_FOOTPRINT.width > fc || er + ENTITY_FOOTPRINT.height > fr) {
            errors.push(`${path}.entitySpawn 3x3 footprint exceeds fixedSize bounds`);
          }
        }
      }

      if (template.structures !== undefined) {
        validateStructures(`${path}.structures`, template.structures, errors);
      }

      if (template.features !== undefined) {
        validateFeatures(`${path}.features`, template.features, errors);
      }
      // Every seize template must define exactly one Throne feature — otherwise a
      // seize map with no throne and no boss is unwinnable. Mirrors the
      // escape/escapeZone rule.
      if (objective === 'seize') {
        const throneCount = countThroneFeatures(template.features);
        if (throneCount !== 1) {
          errors.push(
            `${path} seize template must include exactly one Throne feature (found ${throneCount})`,
          );
        }
      }

      if (template.enemyWeights !== undefined) {
        validateEnemyWeights(`${path}.enemyWeights`, template.enemyWeights, errors);
      }
      if (template.anchors !== undefined) {
        validateAnchors(`${path}.anchors`, template.anchors, errors);
      }
      validateBridges(path, template, errors);
      // Per-battle shape and enemy groups (TemplateLayout.js).
      validateTemplateLayout(path, template, objective, errors, { validateZone, validateFeatures });
      if (template.caravan !== undefined && typeof template.caravan !== 'boolean') {
        errors.push(`${path}.caravan must be a boolean when provided`);
      }
      // `ladder: false` keeps a rout template off the rout reinforcement ladder.
      if (template.ladder !== undefined && template.ladder !== false) {
        errors.push(`${path}.ladder may only be false (opt out of the rout ladder)`);
      }
      if (template.fogChance !== undefined) {
        if (
          !isFiniteNumber(template.fogChance) ||
          template.fogChance < 0 ||
          template.fogChance > 1
        ) {
          errors.push(`${path}.fogChance must be a finite number in [0,1]`);
        }
      }
      validateScriptedWaveCoordsInBounds(path, template, errors);
      validateOverrideSpawnConflicts(
        path,
        template,
        anchorCoords,
        errors,
        options.reinforcementTurnOffsets,
        isInteger(options.maxReinforcementDelay) ? Math.max(0, options.maxReinforcementDelay) : 0,
      );

      validateReinforcements(path, template, strict, errors, warnings);
      validateEscapeZone(path, objective, template, errors);

      if (terrainNames) {
        validateTerrainNameReferences(path, template, terrainNames, errors);
      }
    });
  }

  return { valid: errors.length === 0, errors, warnings };
}

const VALID_STRUCTURE_TYPES = new Set(['fill', 'room', 'wall_line', 'pillar_grid', 'pillar_line']);

const KNOWN_STRUCTURE_KEYS = {
  fill: new Set(['type', 'rect', 'terrain']),
  room: new Set(['type', 'rect', 'interior', 'wallTerrain']),
  wall_line: new Set(['type', 'rect', 'terrain']),
  pillar_grid: new Set(['type', 'rect', 'spacing', 'floor', 'pillar']),
  pillar_line: new Set(['type', 'rect', 'spacing', 'floor', 'pillar']),
};

function validateStructures(path, structures, errors) {
  if (!Array.isArray(structures)) {
    errors.push(`${path} must be an array`);
    return;
  }

  structures.forEach((struct, i) => {
    const sp = `${path}[${i}]`;
    if (!isObject(struct)) {
      errors.push(`${sp} must be an object`);
      return;
    }

    if (typeof struct.type !== 'string' || !VALID_STRUCTURE_TYPES.has(struct.type)) {
      errors.push(`${sp}.type must be one of: ${[...VALID_STRUCTURE_TYPES].join(', ')}`);
    } else {
      const allowedKeys = KNOWN_STRUCTURE_KEYS[struct.type];
      if (!hasOnlyKnownKeys(struct, allowedKeys)) {
        errors.push(`${sp} contains unknown keys for type "${struct.type}"`);
      }
    }

    // Validate rect (same rules as zone rects)
    if (
      !Array.isArray(struct.rect) ||
      struct.rect.length !== 4 ||
      !struct.rect.every(isFiniteNumber)
    ) {
      errors.push(`${sp}.rect must be [x1,y1,x2,y2] finite numbers`);
    } else {
      const [x1, y1, x2, y2] = struct.rect;
      if (x1 < 0 || y1 < 0 || x2 > 1 || y2 > 1 || x1 >= x2 || y1 >= y2) {
        errors.push(`${sp}.rect must satisfy 0 <= x1 < x2 <= 1 and 0 <= y1 < y2 <= 1`);
      }
    }

    // Type-specific validation
    if (struct.type === 'fill') {
      if (typeof struct.terrain !== 'string' || struct.terrain.trim() === '') {
        errors.push(`${sp}.terrain must be a non-empty string for fill structures`);
      }
    }
    if (struct.type === 'room') {
      if (
        struct.interior !== undefined &&
        (typeof struct.interior !== 'string' || struct.interior.trim() === '')
      ) {
        errors.push(`${sp}.interior must be a non-empty string when provided`);
      }
      if (
        struct.wallTerrain !== undefined &&
        (typeof struct.wallTerrain !== 'string' || struct.wallTerrain.trim() === '')
      ) {
        errors.push(`${sp}.wallTerrain must be a non-empty string when provided`);
      }
    }
    if (struct.type === 'wall_line') {
      if (
        struct.terrain !== undefined &&
        (typeof struct.terrain !== 'string' || struct.terrain.trim() === '')
      ) {
        errors.push(`${sp}.terrain must be a non-empty string when provided`);
      }
    }
    if (struct.type === 'pillar_grid' || struct.type === 'pillar_line') {
      if (struct.spacing !== undefined && (!isInteger(struct.spacing) || struct.spacing <= 0)) {
        errors.push(`${sp}.spacing must be a positive integer when provided`);
      }
      if (
        struct.floor !== undefined &&
        (typeof struct.floor !== 'string' || struct.floor.trim() === '')
      ) {
        errors.push(`${sp}.floor must be a non-empty string when provided`);
      }
      if (
        struct.pillar !== undefined &&
        (typeof struct.pillar !== 'string' || struct.pillar.trim() === '')
      ) {
        errors.push(`${sp}.pillar must be a non-empty string when provided`);
      }
    }
  });
}
