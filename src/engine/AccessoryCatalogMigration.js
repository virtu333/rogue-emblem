// Saved accessories take the catalog's numbers. Pure. First Gambler's Coins, then (at the end)
// the accessories the December 2026 balance pass changed.
//
// The coin used to carry the flag `combatEffects: { gamblerCoin: true }` (the engine's
// default 50%, +5 / -3); the catalog now gives it an explicit
// `gambler: { winChance, winAtkBonus, lossAtkPenalty }`. Saves store whole item
// objects, so a coin already in a save (equipped, convoy, shop stock, pending loot or
// battle reward, a fallen unit's gear, a colosseum merc's gear, the battle checkpoint
// and its rewind timeline) still holds the flag. RunManager.fromJSON runs
// migrateSavedGamblerCoins on the parsed save, right after the item-name migration.
//
// Only the `combatEffects` config changes. The item's text is derived from it
// (utils/accessoryText.js; an accessory stores no description), and every instance
// field (uid, forge, imbue, HP debt) is never touched.
//
// The `gamblerCoin` flag belongs to this one accessory, so the walk keys on the flag
// itself rather than on a name. A rewind destination stored as a patch never reaches
// the walk as a patch: RunManager.fromJSON decodes every patch to its full state first
// and re-encodes it against the migrated keyframe afterwards
// (BattleTimeline.expandTimelinePatches / collapseTimelinePatches), so the walk only
// ever sees whole states.
//
// Idempotent and ungated by a save revision: a migrated coin has no flag left, and a
// save written back by an older build with the flag is fixed on its next load.

const LEGACY_FLAG = 'gamblerCoin';
const COIN_NAME = "Gambler's Coin";

const isRecord = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);

/** The catalog's gambler config for the coin, or null when the catalog has none. */
function catalogGamblerConfig(gameData) {
  const coin = (gameData?.accessories || []).find((a) => a?.name === COIN_NAME);
  const config = coin?.combatEffects?.gambler;
  return isRecord(config) ? config : null;
}

/**
 * Give every legacy Gambler's Coin in a parsed save the catalog's config, in place.
 * Returns the number of places changed (0 when the save has none, or the catalog
 * defines no gambler config).
 */
export function migrateSavedGamblerCoins(saved, gameData = null) {
  const config = catalogGamblerConfig(gameData);
  if (!config || !saved || typeof saved !== 'object') return 0;
  let changed = 0;
  const seen = new Set();
  const visit = (node, depth) => {
    if (!node || typeof node !== 'object' || depth > 64 || seen.has(node)) return;
    seen.add(node);
    if (!Array.isArray(node) && node[LEGACY_FLAG] === true && !Object.hasOwn(node, 'gambler')) {
      delete node[LEGACY_FLAG];
      node.gambler = structuredClone(config);
      changed += 1;
    }
    for (const key of Object.keys(node)) visit(node[key], depth + 1);
  };
  visit(saved, 0);
  return changed;
}

/**
 * What the December 2026 accessory pass changed (docs/specs/accessory-balance-2026-12.md),
 * frozen: a later catalog edit needs its own marker and entry, never an edit here. `isOld`
 * reads the numbers only a copy from before the change holds, so a second load changes nothing.
 *
 * Only `combatEffects` change, which combat reads live. An accessory's `effects` are already
 * added to its wearer's saved stats, so a change to those would have to move the wearer too.
 * A copy keeps the price it was made with (a bound skill's surcharge is in it).
 */
const ACCESSORY_CHANGES = Object.freeze({
  'Anchor Stone': {
    isOld: (ce) => ce.anchored === true && ce.atkBonus === 2 && !Object.hasOwn(ce, 'defBonus'),
    set: { defBonus: 2 },
  },
  "Bounty Hunter's Mark": {
    isOld: (ce) => ce.goldPerKill === 300,
    set: { goldPerKill: 100 },
  },
  'Phalanx Band': {
    isOld: (ce) => ce.defBonus === 2 && ce.resBonus === 2,
    set: { defBonus: 3, resBonus: 3 },
  },
});

/**
 * Give every saved copy of a changed accessory its new numbers, in place, once. Returns the
 * number of items changed.
 */
export function migrateSavedAccessoryNumbers(saved) {
  if (!saved || typeof saved !== 'object') return 0;
  let changed = 0;
  const seen = new Set();
  const visit = (node, depth) => {
    if (!node || typeof node !== 'object' || depth > 64 || seen.has(node)) return;
    seen.add(node);
    if (node.type === 'Accessory' && isRecord(node.combatEffects)) {
      const change = Object.hasOwn(ACCESSORY_CHANGES, node.name)
        ? ACCESSORY_CHANGES[node.name]
        : null;
      if (change?.isOld(node.combatEffects)) {
        Object.assign(node.combatEffects, change.set);
        changed += 1;
      }
    }
    for (const key of Object.keys(node)) visit(node[key], depth + 1);
  };
  visit(saved, 0);
  return changed;
}
