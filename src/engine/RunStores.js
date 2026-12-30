// RunStores.js - what a run holds outside its units: gold, the convoy, the shops it has stood in,
// and the bags of units that fall or leave. RunManager keeps a method of the same name for each
// function here. They call each other through the run (`run.addToConvoy(...)`), so a caller that
// wraps one of those methods is always heard, and read `run.convoy` afresh every time: Continue
// from Map replaces the object. Pure: no Phaser, no DOM.
import {
  CONVOY_CONSUMABLE_CAPACITY,
  CONVOY_WEAPON_CAPACITY,
  CONVOY_WEAPON_TYPES,
} from '../utils/constants.js';
import { ensureItemUid } from '../utils/itemUid.js';
import { relinkWeapon } from './RelinkWeapon.js';
import * as Ledger from './RunLedger.js';
import { isPrologueRun } from './ScriptedBattle.js';
import { normalizeEquippedFirst, unequipAccessory } from './UnitManager.js';
import { legacyItemSignature } from './UnitSerialization.js';
import { consumableCatalogFor, consumableTemplateFor } from './VulneraryRecipe.js';

function getConvoyBucket(item) {
  if (!item || typeof item !== 'object') return null;
  if (item.type === 'Consumable') return 'consumables';
  if (CONVOY_WEAPON_TYPES.has(item.type)) return 'weapons';
  return null;
}

/**
 * Every item a unit holds in its bags, plus an equipped weapon a corrupt legacy save
 * left outside its inventory (matched by identity, then uid), each once.
 */
function caravanCarriedItems(unit) {
  const inventory = Array.isArray(unit?.inventory) ? unit.inventory.filter(Boolean) : [];
  const consumables = Array.isArray(unit?.consumables) ? unit.consumables.filter(Boolean) : [];
  const items = [...inventory, ...consumables];
  const equipped = unit?.weapon;
  if (equipped && typeof equipped === 'object' && !items.includes(equipped)) {
    const uid = typeof equipped.uid === 'string' ? equipped.uid : '';
    if (!uid || !items.some((item) => item?.uid === uid)) items.push(equipped);
  }
  return items;
}

export function addGold(run, amount) {
  run.gold += amount;
  run.runLedger = Ledger.tallyGold(run.runLedger, amount);
}

export function awardGold(run, amount) {
  const normalizedAmount = Math.trunc(Number(amount) || 0);
  if (normalizedAmount <= 0) return 0;
  run.addGold(normalizedAmount);
  return normalizedAmount;
}

export function spendGold(run, amount) {
  if (!(amount >= 0 && amount <= run.gold)) return false; // NaN included
  run.addGold(-amount);
  return true;
}

/** Merchant Caravan reward: set when a caravan survives a battle; consumed on next NodeMap entry. */
export function getPendingCaravanShop(run) {
  if (run.activeCaravanShop) return run.activeCaravanShop;
  return run.pendingCaravanShop && typeof run.pendingCaravanShop === 'object'
    ? run.pendingCaravanShop
    : null;
}

export function clearPendingCaravanShop(run) {
  if (!run.pendingCaravanShop && !run.activeCaravanShop) return false;
  run.pendingCaravanShop = null;
  run.activeCaravanShop = null;
  return true;
}

export function getShopState(run, nodeId) {
  const state = run.shopStateByNodeId?.[nodeId];
  return state ? structuredClone(state) : null;
}

export function saveShopState(run, nodeId, state) {
  if (!nodeId || !state) return;
  if (!run.shopStateByNodeId) run.shopStateByNodeId = {};
  run.shopStateByNodeId[nodeId] = structuredClone(state);
}

export function clearShopState(run, nodeId) {
  if (run.shopStateByNodeId) delete run.shopStateByNodeId[nodeId];
}

/**
 * The effects a Poultice is made under: the run's meta effects (snapshotted when the
 * run started, saved with it), or a prologue run's authored `consumableEffects`
 * (the prologue applies no meta effects). One rule for every item the army acquires.
 */
export function consumableEffects(run) {
  return isPrologueRun(run) ? run.gameData?.prologue?.consumableEffects || null : run.metaEffects;
}

/**
 * gameData.consumables as this run acquires them: shops, loot and villages draw from
 * this, never from the raw catalog. Items already owned are not touched.
 */
export function getConsumableCatalog(run) {
  return consumableCatalogFor(run.gameData?.consumables, run._consumableEffects());
}

/** One catalog consumable by name as this run acquires it (a clone source), or null. */
export function getConsumableTemplate(run, name) {
  return consumableTemplateFor(run.gameData?.consumables, name, run._consumableEffects());
}

export function getConvoyCapacities(run) {
  const bonus = Math.max(0, Math.trunc(run.metaEffects?.convoyCapacityBonus || 0));
  return {
    weapons: CONVOY_WEAPON_CAPACITY + bonus,
    consumables: CONVOY_CONSUMABLE_CAPACITY + bonus,
  };
}

export function getConvoyCounts(run) {
  run._sanitizeUnitPools();
  return {
    weapons: run.convoy.weapons.length,
    consumables: run.convoy.consumables.length,
  };
}

export function getConvoyItems(run) {
  run._sanitizeUnitPools();
  return {
    weapons: run.convoy.weapons.map((item) => structuredClone(item)),
    consumables: run.convoy.consumables.map((item) => structuredClone(item)),
  };
}

export function canAddToConvoy(run, item) {
  const bucket = getConvoyBucket(item);
  if (!bucket) return false;
  run._sanitizeUnitPools();
  const caps = run.getConvoyCapacities();
  if (bucket === 'consumables') return run.convoy.consumables.length < caps.consumables;
  return run.convoy.weapons.length < caps.weapons;
}

/** Which of `items`, offered to the convoy in this order, it has no room for. */
export function convoyOverflow(run, items) {
  const counts = run.getConvoyCounts();
  const caps = run.getConvoyCapacities();
  return (items || []).filter((item) => {
    const bucket = getConvoyBucket(item);
    if (!bucket || counts[bucket] >= caps[bucket]) return true;
    counts[bucket] += 1;
    return false;
  });
}

export function addToConvoy(run, item) {
  const bucket = getConvoyBucket(item);
  if (!bucket || !run.canAddToConvoy(item)) return false;
  const clone = ensureItemUid(structuredClone(item));
  if (bucket === 'consumables') {
    run.convoy.consumables.push(clone);
  } else {
    run.convoy.weapons.push(clone);
  }
  return true;
}

export function takeFromConvoy(run, type, index) {
  run._sanitizeUnitPools();
  if (!Number.isInteger(index) || index < 0) return null;
  if (type === 'consumable') {
    if (index >= run.convoy.consumables.length) return null;
    return run.convoy.consumables.splice(index, 1)[0];
  }
  if (type === 'weapon') {
    if (index >= run.convoy.weapons.length) return null;
    return run.convoy.weapons.splice(index, 1)[0];
  }
  return null;
}

/**
 * Remove a specific convoy item by uid (both buckets searched). Used by
 * reward-reverting flows (Vision rewind of a village visit) that must undo
 * exactly the item they granted.
 * @returns {object|null} the removed item, or null when no match
 */
export function removeFromConvoyByUid(run, uid) {
  if (typeof uid !== 'string' || !uid) return null;
  run._sanitizeUnitPools();
  for (const bucket of [run.convoy.consumables, run.convoy.weapons]) {
    const idx = (bucket || []).findIndex((item) => item?.uid === uid);
    if (idx !== -1) return bucket.splice(idx, 1)[0];
  }
  return null;
}

/** Store an item taken off a unit that is leaving the run; never refuses it. */
export function keepMigratedItem(run, item) {
  if (!item || typeof item !== 'object') return;
  if (run.addToConvoy(item)) return;
  const kept = ensureItemUid(item);
  if (kept.type === 'Accessory') run.accessories.push(kept);
  else if (kept.type === 'Scroll') run.scrolls.push(kept);
  else if (kept.type === 'Consumable') run.convoy.consumables.push(kept);
  else run.convoy.weapons.push(kept);
}

/**
 * Move eligible fallen-unit items into team storage.
 * Weapons/staves + consumables route to convoy if capacity allows.
 * Accessories route to the team accessory pool.
 * Items that cannot be transferred remain on the fallen unit.
 */
export function transferFallenUnitItems(run, fallenUnit) {
  if (!fallenUnit || typeof fallenUnit !== 'object') return;
  run._sanitizeUnitPools();
  if (!Array.isArray(run.accessories)) run.accessories = [];

  const inventory = Array.isArray(fallenUnit.inventory) ? fallenUnit.inventory : [];
  const consumables = Array.isArray(fallenUnit.consumables) ? fallenUnit.consumables : [];
  const carriedCount = inventory.length + consumables.length;
  const hadAccessory = Boolean(fallenUnit.accessory);

  // Handle corrupted legacy data where equipped weapon is absent from inventory
  // or represented by a deep-equal-but-different object reference.
  const equipped = fallenUnit.weapon;
  if (equipped) {
    let equippedInInventory = inventory.includes(equipped);
    if (!equippedInInventory && inventory.length > 0) {
      const equippedUid = typeof equipped.uid === 'string' ? equipped.uid : '';
      let equivalent = null;
      if (equippedUid) {
        equivalent = inventory.find((item) => item?.uid === equippedUid) || null;
      }
      if (!equivalent) {
        const equippedSig = legacyItemSignature(equipped);
        equivalent = inventory.find((item) => legacyItemSignature(item) === equippedSig) || null;
      }
      if (equivalent) {
        fallenUnit.weapon = equivalent;
        equippedInInventory = true;
      }
    }

    if (!equippedInInventory) {
      if (run.addToConvoy(equipped)) {
        fallenUnit.weapon = null;
      } else {
        // Keep blocked equipped item recoverable on revive.
        inventory.push(equipped);
      }
    }
  }

  const keptInventory = [];
  for (const item of inventory) {
    if (!run.addToConvoy(item)) keptInventory.push(item);
  }
  fallenUnit.inventory = keptInventory;

  const keptConsumables = [];
  for (const item of consumables) {
    if (!run.addToConvoy(item)) keptConsumables.push(item);
  }
  fallenUnit.consumables = keptConsumables;

  if (fallenUnit.accessory) {
    // Unequip (reversing its stats and move type) before pooling, so the fallen
    // unit keeps its base stats: a revived unit never carries a phantom bonus.
    const accessory = unequipAccessory(fallenUnit);
    run.accessories.push(ensureItemUid(structuredClone(accessory)));
  }

  relinkWeapon(fallenUnit);
  normalizeEquippedFirst(fallenUnit);
  const retained = [...fallenUnit.inventory, ...fallenUnit.consumables];
  const moved = Math.max(0, carriedCount - retained.length);
  fallenUnit._fallenItemsNotice = `${fallenUnit.name}: ${moved} item${moved === 1 ? '' : 's'} moved to convoy.${hadAccessory ? ' Accessory returned to the team pool.' : ''}${retained.length ? ` Convoy full: ${retained.map((item) => item.name).join(', ')} remain with this ally until revival.` : ''}`;
}

/**
 * The caravan Merchant (CaravanSystem, `isCaravan`) is an escort NPC, never an army
 * unit. Before Talk learned to ignore it (#139), a lord could recruit it; old saves
 * can hold it on the roster or awaiting revival. Drop it from both, keeping every
 * item it carried: weapons and consumables go to the convoy (past its capacity if
 * need be, so a full convoy never destroys gear; the player can take them out),
 * scrolls to the scroll pool and its accessory to the accessory pool.
 */
export function dropCaravanUnits(run) {
  if (!Array.isArray(run.roster) || !Array.isArray(run.fallenUnits)) return;
  const caravans = [...run.roster, ...run.fallenUnits].filter((u) => u?.isCaravan);
  if (!caravans.length) return;
  if (!run.convoy || typeof run.convoy !== 'object') run.convoy = { weapons: [], consumables: [] };
  if (!Array.isArray(run.convoy.weapons)) run.convoy.weapons = [];
  if (!Array.isArray(run.convoy.consumables)) run.convoy.consumables = [];
  if (!Array.isArray(run.accessories)) run.accessories = [];
  if (!Array.isArray(run.scrolls)) run.scrolls = [];
  for (const unit of caravans) {
    for (const item of caravanCarriedItems(unit)) run._keepMigratedItem(item);
    const accessory = unit.accessory ? unequipAccessory(unit) : null;
    if (accessory) run.accessories.push(ensureItemUid(accessory));
    unit.inventory = [];
    unit.consumables = [];
    unit.weapon = null;
  }
  run.roster = run.roster.filter((u) => !u?.isCaravan);
  run.fallenUnits = run.fallenUnits.filter((u) => !u?.isCaravan);
}
