import { normalizeSpecialCharacter } from './SpecialCharacterPolicy.js';
import { migrateUnitTraits } from './TraitSystem.js';
import { normalizeBattleRecruits, reconcileRecruitIdentities } from './BattleRecruits.js';
import { normalizeFallenBattleRecords } from './DeedSystem.js';
import { restoreBattleBlessings, snapshotBattleBlessings } from './BattleBlessings.js';
import { normalizePendingTerrainTiles } from './TerrainPhases.js';
import { applyVigilWards, sanitizeVigilState } from './Vigil.js';
import { sanitizeEntityKitState } from './EntityKit.js';
import { sanitizeBattleFeats } from './BattleFeats.js';
import { sanitizeChestState } from './ChestSystem.js';
import { sanitizeHiddenShopState } from './HiddenShop.js';
import { sanitizeHammerfallState } from './IronGuardian.js';
import { sanitizeLieutenantSightState } from './LieutenantSight.js';
import { sanitizeLastBattleState } from './LastBattle.js';
// Shared world-state contract for Vision and suspend. Unit arrays are restored
// in snapshot order; references into that table survive JSON and duplicate names.
const UNIT_GROUPS = ['playerUnits', 'enemyUnits', 'npcUnits'];

export function captureBattleWorldState(scene) {
  const references = new Map();
  for (const group of UNIT_GROUPS) {
    (scene[group] || []).forEach((unit, index) => references.set(unit, { group, index }));
  }
  return {
    mapLayout: scene.grid?.mapLayout?.map((row) => [...row]) || null,
    temporaryTerrains: (scene.grid?.temporaryTerrains || []).map(({ sourceUnit, ...entry }) => ({
      ...entry,
      sourceRef: references.get(sourceUnit) || null,
    })),
    playerDeathsThisBattle: scene._playerDeathsThisBattle || 0,
    appliedHybridOverrideTurns: [...(scene.appliedHybridOverrideTurns || [])],
    // Hybrid arena tiles a unit kept from walling, retried next enemy phase (TerrainPhases).
    pendingHybridOverrideTiles: normalizePendingTerrainTiles(scene.pendingHybridOverrideTiles),
    latePressureWarningShown: scene._latePressureWarningShown === true,
    // Mid-battle recruits as they joined: the fallen record for a recruit who
    // dies before the battle ends (see BattleRecruits.js).
    battleRecruits: normalizeBattleRecruits(scene._battleRecruits),
    // What each unit that fell this battle did before it fell (deeds, item use),
    // committed to its fallen record at victory (DeedController).
    fallenBattleRecords: normalizeFallenBattleRecords(scene._fallenBattleRecords),
    // The earned blessings this battle has spent (the Unbroken Banner's hold, the Ember
    // Lantern): only when the run holds one, so a battle without them saves what it did.
    ...(scene._battleBlessings
      ? { battleBlessingsSpent: snapshotBattleBlessings(scene._battleBlessings) }
      : {}),
    // The Vigil's words and calls so far (engine/Vigil.js): only on a Vigil map, so a battle
    // without one saves what it did. A resume keeps the count; a rewind takes it back.
    ...(scene._vigilState ? { vigilState: sanitizeVigilState(scene._vigilState) } : {}),
    // The Entity's limbs (engine/EntityKit.js): the strikes noted, how many have risen. Only
    // when the battle keeps one (a kit with limbs).
    ...(scene._entityKitState
      ? { entityKitState: sanitizeEntityKitState(scene._entityKitState) }
      : {}),
    // What the battle did that only the achievements ask (engine/BattleFeats.js).
    ...(scene._battleFeats ? { battleFeats: sanitizeBattleFeats(scene._battleFeats) } : {}),
    // The Iron Guardian's marks (engine/IronGuardian.js): only on a map that fields one, so a
    // resume shows the same marks and a rewind takes a slam back with the HP it took.
    ...(scene._hammerfallState
      ? { hammerfallState: sanitizeHammerfallState(scene._hammerfallState) }
      : {}),
    // The treasure chest (engine/ChestSystem.js): only on a map that holds one. Its item moves with
    // the taker's bag, the convoy and the accessories, which a rewind restores beside this.
    ...(scene._chestState ? { chestState: sanitizeChestState(scene._chestState) } : {}),
    // The hidden shop (engine/HiddenShop.js): what it paid for and sold moves as a chest's item does.
    ...(scene._hiddenShopState
      ? { hiddenShopState: sanitizeHiddenShopState(scene._hiddenShopState) }
      : {}),
    // The Lieutenant's threads and count (engine/LieutenantSight.js): only in his own battle.
    ...(scene._lieutenantSightState
      ? { lieutenantSightState: sanitizeLieutenantSightState(scene._lieutenantSightState) }
      : {}),
    // The last battle's half, who came and whether he did (engine/LastBattle.js): only there.
    ...(scene._lastBattleState
      ? { lastBattleState: sanitizeLastBattleState(scene._lastBattleState) }
      : {}),
  };
}

export function restoreBattleWorldState(scene, snapshot) {
  for (const group of [...UNIT_GROUPS, 'escapedUnits', 'nonDeployedUnits']) {
    for (const unit of scene[group] || [])
      migrateUnitTraits(normalizeSpecialCharacter(unit, scene.gameData?.specialChars));
  }
  const grid = scene.grid;
  // Older saves have no terrain snapshot. Preserve their existing fallback
  // behavior instead of replacing a map with an empty/unknown layout.
  if (grid && Array.isArray(snapshot.mapLayout)) {
    for (let row = 0; row < snapshot.mapLayout.length; row++) {
      for (let col = 0; col < snapshot.mapLayout[row].length; col++) {
        const value = snapshot.mapLayout[row][col];
        if (grid.mapLayout?.[row]?.[col] === value) continue;
        grid.setTerrainAt?.(col, row, value);
      }
    }
    grid.temporaryTerrains = (snapshot.temporaryTerrains || []).map(({ sourceRef, ...entry }) => ({
      ...entry,
      sourceUnit: UNIT_GROUPS.includes(sourceRef?.group)
        ? scene[sourceRef.group]?.[sourceRef.index] || null
        : null,
    }));
  }
  if (Number.isFinite(snapshot.playerDeathsThisBattle)) {
    scene._playerDeathsThisBattle = snapshot.playerDeathsThisBattle;
  }
  if (Array.isArray(snapshot.appliedHybridOverrideTurns)) {
    scene.appliedHybridOverrideTurns = new Set(snapshot.appliedHybridOverrideTurns);
  }
  // Older snapshots predate deferral: nothing was waiting.
  scene.pendingHybridOverrideTiles = normalizePendingTerrainTiles(
    snapshot.pendingHybridOverrideTiles,
  );
  // Older snapshots predate these lists: no mid-battle recruit or fallen record.
  scene._fallenBattleRecords = normalizeFallenBattleRecords(snapshot.fallenBattleRecords);
  scene._battleRecruits = normalizeBattleRecruits(snapshot.battleRecruits);
  reconcileRecruitIdentities(
    scene._battleRecruits,
    [...UNIT_GROUPS, 'escapedUnits', 'nonDeployedUnits'].flatMap((group) => scene[group] || []),
    scene.runManager?.assignUnitUid ? (unit) => scene.runManager.assignUnitUid(unit) : null,
  );
  // The battle's earned blessings keep their numbers (read from the run at its start); what
  // they had spent comes back with the snapshot: a rewind to before a hold readies the banner
  // again. A snapshot from before the field spent nothing.
  if (scene._battleBlessings)
    restoreBattleBlessings(scene._battleBlessings, snapshot.battleBlessingsSpent);
  // The Vigil's state comes back with the units it called (a snapshot without one leaves the
  // battle's own: a map with no Vigil has none to restore).
  if (snapshot.vigilState !== undefined)
    scene._vigilState = sanitizeVigilState(snapshot.vigilState);
  if (snapshot.entityKitState !== undefined)
    scene._entityKitState = sanitizeEntityKitState(snapshot.entityKitState);
  // A snapshot from before the field: the battle's feats start over from it (only what an
  // achievement would have counted is lost, never anything the battle plays by).
  scene._battleFeats = sanitizeBattleFeats(snapshot.battleFeats);
  if (snapshot.hammerfallState !== undefined)
    scene._hammerfallState = sanitizeHammerfallState(snapshot.hammerfallState);
  if (snapshot.chestState !== undefined)
    scene._chestState = sanitizeChestState(snapshot.chestState);
  if (snapshot.hiddenShopState !== undefined)
    scene._hiddenShopState = sanitizeHiddenShopState(snapshot.hiddenShopState);
  if (snapshot.lieutenantSightState !== undefined)
    scene._lieutenantSightState = sanitizeLieutenantSightState(snapshot.lieutenantSightState);
  if (snapshot.lastBattleState !== undefined)
    scene._lastBattleState = sanitizeLastBattleState(snapshot.lastBattleState);
  // The Voices' wards are read again from the state and the roster just restored, never trusted
  // from a unit's saved stamp.
  if (scene.battleConfig?.vigil)
    applyVigilWards(scene.battleConfig.vigil, scene._vigilState, scene.enemyUnits);
  if ('latePressureWarningShown' in snapshot) {
    scene._latePressureWarningShown = snapshot.latePressureWarningShown === true;
  }
  scene.dangerZoneStale = true;
  scene._pinnedThreats?.invalidate();
  scene.dangerZoneCache = null;
  scene.keepDangerVisible = false;
  scene.dangerZone?.hide?.();
}
