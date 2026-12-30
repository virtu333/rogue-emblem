// RunBlessingState.js — the shape of what a run keeps about its blessings: the runtime
// modifiers' defaults, and one held blessing with its price. Shared by RunManager.js (which
// applies blessings) and RunRestore.js (which loads them).

import { earnedBoonModifierDefaults } from './EarnedBoons.js';
import { createShrineBoonModifiers } from './ShrineBoons.js';
import { tradeBoonModifierDefaults } from './TradeBoons.js';
import { twistedBoonModifierDefaults } from './TwistedBoons.js';

export function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

export function createBlessingRuntimeModifiers() {
  return {
    battleGoldMultiplierDelta: 0,
    deployCapDelta: 0,
    actHitBonusByAct: {},
    actStatDeltaAllUnits: [],
    skipFirstShop: false,
    shopItemCountDelta: 0,
    allGrowthsDelta: 0,
    allGrowthsDeltas: [],
    targetedGrowthsDeltas: [],
    disablePersonalSkillsUntilAct: null,
    blockedPersonalSkillsByUnit: {},
    xpMultiplierDelta: 0,
    forgeCostDiscount: 0,
    forgeLimitDelta: 0,
    shopPriceDiscount: 0,
    recruitLevelBonus: 0,
    // Keen Eye: Hit on the first strike of every combat a unit starts. Hold the Line: DEF and
    // Avoid for a unit that has not moved this turn (engine/BlessingCombatMods.js).
    firstStrikeHitBonus: 0,
    stationaryCombatBonus: { defBonus: 0, avoidBonus: 0 },
    // Phalanx Rite: `[{ perAlly, max }]`, DEF per ally on a cardinal neighbour tile. Duelist's
    // Creed: `[{ radius, avoidBonus, critBonus }]`, while no ally is within the radius. One
    // entry per grant; both read through engine/FormationBlessings.js.
    adjacentAllyDefBonuses: [],
    isolatedCombatBonuses: [],
    healingEffectivenessMultiplier: 1,
    weaponArtHpCostDelta: 0,
    // Bloodless Art (`player_weapon_art_boon`): player units' weapon arts cost this much HP
    // more (negative = less, floor 1) and get this many extra uses per map. Player units only,
    // unlike the price delta above; read through WeaponArtSystem.weaponArtRunOptions.
    playerArtHpCostDelta: 0,
    playerArtMapUsesBonus: 0,
    enemyLevelDeltas: [],
    // v3 prices (docs/specs/blessings-v3.md §3): a deploy cap change in one act, and no
    // church revives for the run.
    deployCapDeltaByAct: {},
    churchReviveDisabled: false,
    // Grants a blessing pays as each act begins (Advance Pay's gold, Quartermaster Cache's
    // Elixir, Second Dawn's Vision, Late Bloom's stats): `{ blessingId, kind: 'gold'|'vision'|'army_stats'|'item', value?, stats?, itemName?, count?, paidActs }`.
    // `paidActs` is what makes a grant pay once per act, however often a save is loaded.
    actStartGrants: [],
    // Smith's Mark: how many forge uses (a forge or a repair) a shop gives free, counted from
    // each shop's first. Pilgrim's Road: shops each act's route gains (engine/ExtraShopPass.js).
    freeForgesPerShop: 0,
    extraShopsPerAct: 0,
    // Slow Fuse: the starting lords' dip-then-rise stat arcs (engine/LordStatArc.js).
    lordStatArcs: [],
    // Gambler's Toss: `{ chance, win, lose }` while held (engine/BattleGoldGamble.js).
    battleGoldGamble: null,
    // The rest of the §5 starting blessings (Dawn Tithe, Cavalier's Hour, Saint's Reserve,
    // Cutpurse's Luck, Open Roll, Watcher's Grace, Patient Dawn, Twin Chapel, Omen Reader,
    // Lottery Loot): engine/ShrineBoons.js owns their fields and their load defaults.
    ...createShrineBoonModifiers(),
    // Earned blessings (docs/specs/blessings-v3.md §6): how many allies the Unbroken Banner
    // saves per battle, the HP the Ember Lantern's first kill heals and the MOV the Captain's
    // Whistle gives on turn 1. Read through getBattleBlessingEffects; the battle reads them
    // once. Second Dawn's Vision is an act-start grant (`kind: 'vision'`), not a modifier.
    battleLastStand: 0,
    firstKillHeal: 0,
    firstTurnMovDelta: 0,
    // The earned blessings of engine/EarnedBoons.js (Standard of the Sun, Hollow Hourglass,
    // Chronicle, Tithe Box, Lantern of the Road, Crest of the Road).
    ...earnedBoonModifierDefaults(),
    // The twisted earned blessings of engine/TwistedBoons.js (Darkened Dawn's faster Eclipse and
    // its carry, Kingmaker's Oath and its ban on Sovereign Seals, Hollow Sun's Favor's loot gold).
    ...twistedBoonModifierDefaults(),
    // The act boss's trade cards of engine/TradeBoons.js (combat numbers, Move, the Levy's cut,
    // Featherweight, Gambler's Edge, Way of the Art, Collector's Eye, Chronicle, Kingmaker's terms).
    ...tradeBoonModifierDefaults(),
  };
}

// Earned boon type -> the runtime modifier it raises (each takes a positive integer `value`).
export const EARNED_BOON_MODIFIERS = Object.freeze({
  battle_last_stand: 'battleLastStand',
  first_kill_heal: 'firstKillHeal',
  first_turn_mov_delta: 'firstTurnMovDelta',
});

export function normalizeBlessingCostEntry(costEntry) {
  if (!isPlainObject(costEntry)) return null;
  const label = typeof costEntry.label === 'string' ? costEntry.label.trim() : '';
  if (!label) return null;
  // A v3 price says whether it was the blessing's pact (the held list names it so), or its
  // intrinsic price (the boon carries the cost: no effects of its own to apply).
  if (costEntry.kind === 'intrinsic') return { label, effects: [], kind: 'intrinsic' };
  // A twisted earned blessing's twist and a start gift's catch are prices paid mid-run
  // (addBlessingMidRun's `price`): the held list names them so (docs/specs/blessings-v3.md §6.2).
  const kind = ['pact', 'twist', 'gift'].includes(costEntry.kind) ? costEntry.kind : null;
  if (!Array.isArray(costEntry.effects) || costEntry.effects.length <= 0) return null;
  const effects = [];
  for (const effect of costEntry.effects) {
    if (!isPlainObject(effect)) continue;
    const type = typeof effect.type === 'string' ? effect.type.trim() : '';
    if (!type) continue;
    if (!isPlainObject(effect.params)) continue;
    effects.push({ type, params: { ...effect.params } });
  }
  if (effects.length <= 0) return null;
  return kind ? { label, effects, kind } : { label, effects };
}

/** A blessing's intrinsic price as a stored price entry (no effects: the boon carries it). */
export function intrinsicCostOf(blessing) {
  return normalizeBlessingCostEntry(
    isPlainObject(blessing?.intrinsicPrice)
      ? { label: blessing.intrinsicPrice.label, effects: [], kind: 'intrinsic' }
      : null,
  );
}

/** True for a held price a mid-run grant applied (a twist, a gift's catch). */
export function isMidRunPrice(cost) {
  return cost?.kind === 'twist' || cost?.kind === 'gift';
}

/**
 * One held blessing: `{ id, rolledCost }`, plus `midRun: true` for one taken after the run
 * began (a church vow, an event, an earned pick). A mid-run blessing carries no price but the
 * one its grant applied (a twisted card's twist, a gift's catch: `addBlessingMidRun`'s `price`);
 * any other is dropped, so a load never invents one for it.
 */
export function createActiveBlessingEntry(id, rolledCost = null, { midRun = false } = {}) {
  const blessingId = typeof id === 'string' ? id.trim() : '';
  if (!blessingId) return null;
  if (midRun) {
    const price = normalizeBlessingCostEntry(rolledCost);
    return { id: blessingId, rolledCost: isMidRunPrice(price) ? price : null, midRun: true };
  }
  return {
    id: blessingId,
    rolledCost: normalizeBlessingCostEntry(rolledCost),
  };
}
