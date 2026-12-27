// Personal (signature) weapons: one per lord, marked in weapons.json by
// `signatureOf: "<lord name>"`. Deadly Arsenal I puts the commander's in place of
// their Steel weapon. They are never dropped, sold or rolled: no loot table lists
// them (tools/validateCrossReferences.js) and the loot-quality upgrade skips them.
// Sera's (`promotionGift` in lords.json) also comes to her when she is promoted, whatever the
// upgrades: her Threadbind needs both (docs/specs/threadbind.md).
// Pure.

import { weaponCatalogNames } from '../utils/itemNames.js';

/** True for a lord's personal weapon. */
export function isSignatureWeapon(weapon) {
  return typeof weapon?.signatureOf === 'string' && weapon.signatureOf.length > 0;
}

/** The catalog weapon that is this lord's personal weapon, or null. */
export function signatureWeaponFor(lordName, allWeapons) {
  if (!lordName || !Array.isArray(allWeapons)) return null;
  return allWeapons.find((weapon) => weapon?.signatureOf === lordName) || null;
}

/**
 * The catalog weapon a lord is given on promotion (`promotionGift` in lords.json), or null: none
 * named, not promoted yet, or a copy is already in the unit's bag, another's or the convoy
 * (`run`; without one only the unit's own bag is read). A forged, worn or imbued
 * copy counts.
 */
export function promotionGiftFor(unit, gameData, run = null) {
  if (!unit?.isLord || unit.tier !== 'promoted') return null;
  const name = gameData?.lords?.find((l) => l.name === unit.name)?.promotionGift;
  if (!name) return null;
  const held = [
    ...(unit.inventory || []),
    ...(run?.roster || []).flatMap((u) => u?.inventory || []),
    ...(run?.convoy?.weapons || []),
  ];
  if (held.some((item) => weaponCatalogNames(item).includes(name))) return null;
  return gameData.weapons?.find((w) => w.name === name) || null;
}
