import { weaponArtEffectivenessText, weaponArtSecondaryDetails } from './weaponArtDisplay.js';
import { getWeaponArtIds } from '../engine/WeaponArtSystem.js';
import { weaponCatalogNames } from '../utils/itemNames.js';

function toNumber(value, fallback = 0) {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

function toNonEmptyString(value) {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

// The names a weapon answers to in the catalog: forge "+N", wear "-N" and an imbue's
// adjective are run state, not identity (utils/itemNames.js).
function getWeaponMatchTokens(weapon) {
  if (!weapon || typeof weapon !== 'object') return [];
  return weaponCatalogNames(weapon);
}

function getCatalogById(artsCatalog) {
  const byId = new Map();
  const catalog = Array.isArray(artsCatalog) ? artsCatalog : [];
  for (const art of catalog) {
    const id = toNonEmptyString(art?.id);
    if (!id || byId.has(id)) continue;
    byId.set(id, art);
  }
  return byId;
}

export function resolveWeaponArtIds(weapon, artsCatalog = []) {
  if (!weapon || typeof weapon !== 'object') return [];
  const byId = getCatalogById(artsCatalog);
  const enforceCatalog = byId.size > 0;
  const ids = [];
  const seen = new Set();
  const pushId = (value) => {
    const id = toNonEmptyString(value);
    if (!id || seen.has(id)) return;
    if (enforceCatalog && !byId.has(id)) return;
    seen.add(id);
    ids.push(id);
  };

  for (const id of getWeaponArtIds(weapon)) pushId(id);

  if (byId.size > 0) {
    const tokens = getWeaponMatchTokens(weapon);
    if (tokens.length > 0) {
      for (const art of byId.values()) {
        if (!Array.isArray(art?.legendaryWeaponIds) || art.legendaryWeaponIds.length <= 0) continue;
        if (art.legendaryWeaponIds.some((legendaryId) => tokens.includes(legendaryId))) {
          pushId(art.id);
        }
      }
    }
  }

  return ids;
}

export function hasWeaponArt(weapon, artsCatalog = []) {
  return resolveWeaponArtIds(weapon, artsCatalog).length > 0;
}

export function getWeaponArtTooltipLines(weapon, artsCatalog = []) {
  const byId = getCatalogById(artsCatalog);
  if (byId.size <= 0) return [];
  const lines = [];
  for (const id of resolveWeaponArtIds(weapon, artsCatalog)) {
    const art = byId.get(id);
    if (!art?.name) continue;
    lines.push(`Art: ${art.name} - ${summarizeWeaponArtEffect(art, { weapon })}`);
  }
  return lines;
}

/**
 * The art in one compact line. `weapon`, when known, is the weapon it is used from: its
 * own effectiveness stacks with the art's (weaponArtEffectivenessText).
 */
export function summarizeWeaponArtEffect(art, { weapon = null } = {}) {
  const mods = art?.combatMods || {};
  const chunks = [];
  const pushSigned = (label, value) => {
    const n = toNumber(value, 0);
    if (!n) return;
    const sign = n > 0 ? '+' : '';
    chunks.push(`${label} ${sign}${n}`);
  };

  pushSigned('Mt', mods.atkBonus);
  pushSigned('Hit', mods.hitBonus);
  pushSigned('Crit', mods.critBonus);
  pushSigned('Spd', mods.spdBonus);
  pushSigned('Avoid', mods.avoidBonus);
  pushSigned('Def', mods.defBonus);
  pushSigned('Res', mods.resBonus);
  if (mods.statScaling)
    chunks.push(`Adds ${mods.statScaling.stat} / ${mods.statScaling.divisor} to Attack`);
  if (mods.foeDefShare > 0)
    chunks.push(`Adds ${Math.round(mods.foeDefShare * 100)}% of foe DEF to damage`);
  if (mods.foeMaxHpShare > 0)
    chunks.push(`Adds ${Math.round(mods.foeMaxHpShare * 100)}% of foe max HP to damage`);
  if (mods.drainPercent)
    chunks.push(
      `Heals ${Math.round(mods.drainPercent * 100)}% of damage dealt${mods.drainMaxPerHit ? ` (at most ${mods.drainMaxPerHit} HP a hit)` : ''}`,
    );
  if (mods.drainPerHit) chunks.push(`Heals ${mods.drainPerHit} HP on each hit that deals damage`);
  if (mods.targetsRES) chunks.push('Targets RES');
  if (mods.preventCounter) chunks.push('No counter');
  if (mods.vengeance) chunks.push('Adds missing HP to damage');
  if (mods.halfPhysicalDamage) chunks.push('Half physical taken');
  if (mods.rangeOverride) {
    const range =
      typeof mods.rangeOverride === 'object'
        ? `${mods.rangeOverride.min}-${mods.rangeOverride.max}`
        : String(mods.rangeOverride);
    chunks.push(`Range = ${range}`);
  } else {
    pushSigned('Range', mods.rangeBonus);
  }
  if (weapon && mods.effectiveness?.multiplier > 1) {
    const text = weaponArtEffectivenessText(art, weapon);
    if (text) chunks.push(text);
  } else if (mods.effectiveness?.multiplier > 1) {
    const moveTypes = Array.isArray(mods.effectiveness.moveTypes)
      ? mods.effectiveness.moveTypes
      : [];
    const classNames = Array.isArray(mods.effectiveness.classNames)
      ? mods.effectiveness.classNames
      : [];
    let targets = 'target';
    if (moveTypes.length > 0) targets = moveTypes.join('/');
    else if (classNames.length > 2) targets = 'dark foes';
    else if (classNames.length > 0) targets = classNames.join('/');
    chunks.push(`${mods.effectiveness.multiplier}x vs ${targets}`);
  }
  if (mods.ignoreTerrainAvoid) chunks.push('Ignores terrain avoid');
  if (toNumber(mods.damageMultiplier, 0) > 1) chunks.push(`${mods.damageMultiplier}x damage`);
  if (mods.multiHit)
    chunks.push(
      `${mods.multiHit.count} strikes at ${Math.round(mods.multiHit.damageMultiplier * 100)}% damage each`,
    );
  chunks.push(...weaponArtSecondaryDetails(art));
  if (mods.ignoreWeaponTriangle) chunks.push('Ignores triangle');
  if (mods.ignoreRES) chunks.push('Ignores RES');
  if (chunks.length > 0) return chunks.join(', ');
  if (art?.description) return art.description;
  return 'No combat modifier';
}
