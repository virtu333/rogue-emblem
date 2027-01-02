// The one repair for a unit whose `weapon` is no longer an item of its own bag. Pure.
import { canEquip } from './UnitManager.js';
import { legacyItemSignature } from './UnitSerialization.js';

const mayHold = (unit, w) => unit.faction === 'enemy' || canEquip(unit, w);

/** After JSON round-trip, re-link unit.weapon to matching inventory reference.
 *  Enforces proficiency: drops non-proficient equipped weapons to first valid or null. */
export function relinkWeapon(unit) {
  if (!unit.weapon || !unit.inventory?.length) {
    if (!unit.inventory?.length) unit.weapon = null;
    return;
  }
  // If weapon is already in inventory AND proficient, keep it
  if (unit.inventory.includes(unit.weapon) && mayHold(unit, unit.weapon)) return;
  // Prefer stable UID matching for modern saves.
  const uid = typeof unit.weapon.uid === 'string' ? unit.weapon.uid : '';
  if (uid) {
    const uidMatch = unit.inventory.find((w) => w?.uid === uid && mayHold(unit, w));
    if (uidMatch) {
      unit.weapon = uidMatch;
      return;
    }
  }
  // Legacy fallback for old saves without UIDs.
  const weaponSig = legacyItemSignature(unit.weapon);
  const match = unit.inventory.find(
    (w) => legacyItemSignature(w) === weaponSig && mayHold(unit, w),
  );
  // Fallback: first proficient weapon in inventory
  unit.weapon = match || unit.inventory.find((w) => canEquip(unit, w)) || null;
}
