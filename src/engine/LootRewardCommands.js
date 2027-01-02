import { rankRequirementText } from '../ui/rosterDisplay.js';
import { rosterAccessoryAction } from './RosterInventory.js';
import { bindRosterArt } from './RosterArtCommands.js';
import { teachRosterScroll } from './RosterTransfers.js';
import {
  addToInventory,
  addToConsumables,
  canEquip,
  applyStatBoost,
  equipIfUnarmed,
  equipWeapon,
} from './UnitManager.js';
import {
  canForge,
  canForgeStat,
  forgeFullText,
  forgeStatBlock,
  isForgeableType,
  applyForge,
} from './ForgeSystem.js';
import { isWorn } from './WeaponWear.js';
import {
  canImbue,
  isImbueStone,
  resolveStoneImbue,
  getImbueList,
  applyImbue,
} from './ImbueSystem.js';
import { isDuplicateLegendary, recordLegendaryGrant } from './LegendaryOwnership.js';
import { INVENTORY_MAX, CONSUMABLE_MAX } from '../utils/constants.js';
import { forgeBlockReason } from './SmithsExile.js';

export const REWARD_FORGE_STATS = [
  { key: 'might', label: '+1 Might' },
  { key: 'crit', label: '+5 Crit' },
  { key: 'hit', label: '+5 Hit' },
  { key: 'weight', label: '-1 Weight' },
];
export function rewardWeaponEligible(item, weapon) {
  return isImbueStone(item)
    ? canImbue(weapon)
    : item.forgeStat === 'choice'
      ? canForge(weapon)
      : canForgeStat(weapon, item.forgeStat);
}
/**
 * Why a weapon can't take this whetstone or stone, or '' when it can. Forge caps count an NG+
 * weapon's sleeping forges, so a weapon reading "+2" can be full: the reason says so.
 */
export function rewardWeaponBlock(item, weapon) {
  if (rewardWeaponEligible(item, weapon)) return '';
  if (isImbueStone(item)) return 'This weapon cannot take an imbue.';
  if (item.forgeStat !== 'choice') return forgeStatBlock(weapon, item.forgeStat);
  return isWorn(weapon) ? 'Repair this weapon before forging it.' : forgeFullText(weapon);
}
/** A unit's weapons a reward stone is shown against: every forgeable kind, full or not. */
export function rewardWeaponCandidates(item, weapons) {
  return (weapons || []).filter((w) =>
    isImbueStone(item) ? rewardWeaponEligible(item, w) : isForgeableType(w),
  );
}
export function rewardTargetBlock(run, item, target) {
  // A card rolled before this run took its first copy (or by an older build).
  if (isDuplicateLegendary(run, item)) return 'Already owned this run.';
  if (target === 'convoy') return run.canAddToConvoy?.(item) ? '' : 'Convoy full';
  if (!run.roster?.includes(target)) return 'Unit is no longer in the roster.';
  if (item.type === 'Consumable' && item.effect === 'statBoost') return '';
  const consumable = item.type === 'Consumable';
  const count = (consumable ? target.consumables : target.inventory)?.length || 0;
  if (count >= (consumable ? CONSUMABLE_MAX : INVENTORY_MAX)) return 'Bag full';
  // Loot recipients retain the existing equip eligibility rule. Roster trading
  // separately allows carrying an unusable weapon.
  return !consumable && !canEquip(target, item)
    ? rankRequirementText(item.type, item.rankRequired)
    : '';
}
export function applyRewardTarget(run, item, target) {
  const reason = rewardTargetBlock(run, item, target);
  if (reason) return { ok: false, reason };
  if (target === 'convoy') {
    const ok = !!run.addToConvoy(item);
    if (ok) recordLegendaryGrant(run, item);
    return { ok, reason: 'Convoy full' };
  }
  if (item.type === 'Consumable' && item.effect === 'statBoost') {
    applyStatBoost(target, item);
    return { ok: true };
  }
  const ok =
    item.type === 'Consumable'
      ? addToConsumables(target, { ...item })
      : addToInventory(target, { ...item });
  // An unarmed recipient equips a usable weapon it is given (as a trade or Withdraw does).
  if (ok && item.type !== 'Consumable') equipIfUnarmed(target, target.inventory.at(-1));
  if (ok) recordLegendaryGrant(run, item);
  return { ok: !!ok, reason: ok ? '' : 'Bag full' };
}
export function applyRewardForge(run, gameData, item, unit, weapon, selection) {
  if (!run.roster?.includes(unit) || !unit.inventory?.includes(weapon))
    return { ok: false, reason: 'Weapon is no longer carried by this unit.' };
  // Smith's Exile: a whetstone forges nothing (an Imbuing Stone still imbues).
  if (!isImbueStone(item) && forgeBlockReason(run))
    return { ok: false, reason: forgeBlockReason(run) };
  if (!rewardWeaponEligible(item, weapon))
    return {
      ok: false,
      reason:
        !isImbueStone(item) && item.forgeStat !== 'choice'
          ? forgeStatBlock(weapon, item.forgeStat)
          : 'This weapon can no longer receive this upgrade.',
    };
  let result;
  if (isImbueStone(item)) {
    const imbue =
      item.imbueId === 'choice'
        ? getImbueList(gameData.imbues).find((entry) => entry.id === selection)
        : resolveStoneImbue(item, gameData.imbues);
    result = applyImbue(weapon, imbue);
  } else {
    const stat = item.forgeStat === 'choice' ? selection : item.forgeStat;
    const reason = forgeStatBlock(weapon, stat);
    if (reason) return { ok: false, reason };
    result = applyForge(weapon, stat);
  }
  return { ok: result.success, reason: result.success ? '' : 'Upgrade unavailable.' };
}

export function bundleTargetBlock(run, item, target, quantity = 1) {
  if (quantity === 1) return rewardTargetBlock(run, item, target);
  if (
    item.type !== 'Consumable' ||
    item.effect === 'statBoost' ||
    !Number.isInteger(quantity) ||
    quantity < 1 ||
    quantity > 3
  )
    return 'Invalid bundle.';
  if (target !== 'convoy' && !run.roster.includes(target))
    return 'Unit is no longer in the roster.';
  const room =
    target === 'convoy' ? 0 : Math.max(0, CONSUMABLE_MAX - (target.consumables?.length || 0));
  const spill = Math.max(0, quantity - room);
  const convoyRoom = run.getConvoyCapacities().consumables - run.getConvoyCounts().consumables;
  return spill > convoyRoom
    ? 'Not enough space for the entire bundle. Make room in the roster or convoy.'
    : '';
}
export function applyRewardBundle(run, item, target, quantity = 1) {
  if (quantity === 1) return applyRewardTarget(run, item, target);
  const reason = bundleTargetBlock(run, item, target, quantity);
  if (reason) return { ok: false, reason };
  for (let i = 0; i < quantity; i++) {
    const copy = { ...item };
    delete copy.uid;
    if (target !== 'convoy' && (target.consumables?.length || 0) < CONSUMABLE_MAX)
      addToConsumables(target, copy);
    else run.addToConvoy(copy);
  }
  return { ok: true };
}

// Claim and equip in the same reward transaction; replaced gear returns to the pool.
export function applyAccessoryReward(run, item, target) {
  if (target !== 'pool' && !run.roster?.includes(target))
    return { ok: false, reason: 'Unit is no longer in the roster.' };
  const copy = structuredClone(item);
  (run.accessories ||= []).push(copy);
  if (target !== 'pool') rosterAccessoryAction(run, target, copy);
  return { ok: true };
}

/**
 * A reward whose taker is named on the card (`choice.for`, the prologue's picks): the unit wields
 * the weapon or learns the scroll in the same claim. Nothing is ever lost: a full bag sends the
 * weapon to the convoy, and a scroll that can't be taught waits with the army's scrolls.
 */
export function applyRewardFor(run, gameData, choice) {
  const unit = run.roster?.find((u) => u.name === choice.for);
  const item = structuredClone(choice.item);
  if (item.type !== 'Scroll') {
    const given = applyRewardTarget(run, item, unit);
    if (!given.ok) return applyRewardTarget(run, item, 'convoy');
    equipWeapon(unit, unit.inventory.at(-1));
    return given;
  }
  (run.scrolls ||= []).push(item);
  if (!unit) return { ok: true };
  if (item.teachesWeaponArtId)
    bindRosterArt(run, unit, unit.weapon, item, gameData.weaponArts?.arts || []);
  else teachRosterScroll(run, unit, item, gameData.skills || []);
  return { ok: true };
}
