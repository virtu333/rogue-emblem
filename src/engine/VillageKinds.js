// VillageKinds - what a village gives the unit that reaches it (docs/specs/village-kinds.md).
// Pure: no Phaser, no scene. The race itself (the tile, the bandits, intact / visited / razed)
// is VillageSystem.js's and is the same for every village.
//
//   plain     gold and supplies (every village before this, and the prologue's)
//   smith     one free Might forge on the visitor's weapon
//   scholar   a skill or weapon art scroll the army can use
//   healer    the whole army back to full HP, a lingering injury mended at the victory, supplies
//   hunter    an accessory the army lacks
//
// A village with nothing to give this visitor (a smith and a staff user) pays its act's gold.
// The kind and what it may give are settled with the stop and its map, each on a stream keyed from
// the battle's seed, so no road, map or roll of an existing seed moves.
//
//   villageKindFor      the stop's kind (ChestStops.js writes `battleParams.villageKind`)
//   placeVillageKind    the finished map's: `config.villageTile` gains { kind, wares, uid }
//   settleVillageVisit  the visit, for the scene and the harness alike
//   villageTitle ... villageVisitMessage   its words
import { fnv1a, mulberry32 } from './CasterGear.js';
import { CHEST_ACTS, chestEntryNames } from './ChestSystem.js';
import { applyForge, canForgeStat } from './ForgeSystem.js';
import { settleGeminiStat } from './GeminiRing.js';
import { armyHolds, findCatalogItem } from './HiddenShop.js';
import { rosterArtBlock } from './RosterArtCommands.js';
import { teachScrollBlock } from './RosterTransfers.js';
import { forgeBlockReason } from './SmithsExile.js';
import { healUnitFully } from './UnitHealth.js';
import { getVillageGoldReward, villageRewardItem, visitVillage } from './VillageSystem.js';
import { withCommas } from '../utils/numberText.js';

export const VILLAGE_KINDS = Object.freeze(['smith', 'scholar', 'healer', 'hunter']);
/** One in five stays an ordinary village. */
const KIND_ROLL = Object.freeze([null, ...VILLAGE_KINDS]);
/** Names a scholar or hunter keeps, so one the army cannot use gives way to the next. */
const WARES_DEPTH = 8;

const TITLES = Object.freeze({
  smith: 'Smith',
  scholar: 'Scholar',
  healer: 'Healer',
  hunter: 'Hunter',
});
const GIFTS = Object.freeze({
  smith: 'forges +1 Might on the visitor’s weapon, free',
  scholar: 'gives a skill or weapon art scroll',
  healer: 'heals the whole army, and gives supplies',
  hunter: 'gives an accessory',
});

/** A tile's (or stop's) kind, or null for a plain village. */
export const villageKindOf = (tile) => (VILLAGE_KINDS.includes(tile?.kind) ? tile.kind : null);

// ---------------------------------------------------------------- the stop and its map

/** The kind of a stop's village, from its battle seed; null: a plain one. */
export function villageKindFor(battleSeed) {
  const rand = mulberry32(fnv1a(`village-kind:${Number(battleSeed) >>> 0}`));
  return KIND_ROLL[Math.floor(rand() * KIND_ROLL.length)];
}

/** The lists (`lootTables.json` `villageGifts`) a scholar or hunter of this act draws from. */
function giftLists(lootTables, act, kind) {
  const lists = lootTables?.[act]?.villageGifts?.[kind];
  return (Array.isArray(lists) ? lists : []).map((list) =>
    Array.isArray(list?.items) ? list.items : chestEntryNames(lootTables, act, list),
  );
}

/** Give the map's village the kind its stop promised (`params.villageKind`). Mutates `config`. */
export function placeVillageKind(config, params, { lootTables }) {
  const kind = villageKindOf({ kind: params?.villageKind });
  const tile = config?.villageTile;
  if (!kind || !tile || tile.uncontested || tile.reward) return config;
  const key = fnv1a(`village-gift:${Number(params.battleSeed) >>> 0}:${config.templateId || ''}`);
  const rand = mulberry32(key);
  const lists = giftLists(lootTables, params.act, kind).map((names) => [...new Set(names)]);
  const wares = [];
  while (wares.length < WARES_DEPTH) {
    const open = lists.filter((names) => names.length);
    if (!open.length) break;
    const names = open[Math.floor(rand() * open.length)];
    wares.push(...names.splice(Math.floor(rand() * names.length), 1));
  }
  Object.assign(tile, { kind, uid: `itm_village_${key.toString(36)}` });
  if (wares.length) tile.wares = wares;
  return config;
}

// ---------------------------------------------------------------- the visit

/** The weapon a smith would forge for this unit: the one in hand, else the first that can be. */
export function smithWeapon(unit, run = null) {
  if (forgeBlockReason(run)) return null;
  const bag = [unit?.weapon, ...(unit?.inventory || [])].filter(Boolean);
  return bag.find((weapon) => canForgeStat(weapon, 'might')) || null;
}

/** Can anyone in `army` learn it, or put it on a weapon they carry? */
function usesScroll(army, item, { skills, weaponArts }) {
  return army.some((unit) => {
    const run = { roster: [unit], scrolls: [item] };
    return item.teachesWeaponArtId
      ? (unit.inventory || []).some(
          (weapon) =>
            !rosterArtBlock(run, unit, weapon, item, weaponArts?.arts || weaponArts || []),
        )
      : !teachScrollBlock(run, unit, item, skills || []);
  });
}

/** A scholar's scroll or a hunter's accessory: the first this army lacks and can use. */
function wareOf(tile, { run, army, catalogs }) {
  const items = (tile.wares || []).map((name) => findCatalogItem(catalogs, name)).filter(Boolean);
  const wanted = (item) =>
    !armyHolds(run, item.name) && (item.type !== 'Scroll' || usesScroll(army, item, catalogs));
  const template = items.find(wanted) || items[0];
  if (!template) return null;
  const item = { ...structuredClone(template), uid: tile.uid };
  settleGeminiStat(item);
  return item;
}

/**
 * The visit: `unit` ended its action on the intact village. Marks it visited and hands over what it
 * gives, in one step. Null (and nothing changed) when there is none to visit.
 *
 * `ctx`: { act, run, units (the player's on the map), catalogs { lootTables, weapons, consumables,
 * accessories, skills, weaponArts }, mint (gives an item its uid) }. A plain village's and a
 * healer's supplies are the act's random consumable, from the battle's dice as they always were.
 * @returns {{ kind: string|null, gold: number, item: object|null, destination: string|null,
 *   forged: { from: string, weapon: object }|null, healed: object[] }|null} `item` with no
 *   `destination` found the convoy full
 */
export function settleVillageVisit(state, tile, unit, ctx) {
  if (!visitVillage(state)) return null;
  const { act, run = null, units = [], catalogs = {}, mint = (item) => item } = ctx;
  const kind = villageKindOf(tile);
  const facts = { kind, gold: 0, item: null, destination: null, forged: null, healed: [] };
  const supplies = () => {
    const item = villageRewardItem(tile, act, catalogs);
    facts.item = item;
    if (item && run?.addToConvoy?.(mint(item))) {
      facts.destination = 'convoy';
      state.rewardItemUid = item.uid;
    }
  };
  if (kind === 'smith') {
    const weapon = smithWeapon(unit, run);
    const from = weapon?.name;
    if (weapon && applyForge(weapon, 'might', 0, { free: true }).success)
      facts.forged = { from, weapon };
  } else if (kind === 'healer') {
    facts.healed = units.filter((u) => u.currentHP > 0 && healUnitFully(u) > 0);
    supplies();
    return facts;
  } else if (kind) {
    const pool = kind === 'scholar' ? 'scrolls' : 'accessories';
    const army = [...units, ...(run?.roster || [])];
    const item = Array.isArray(run?.[pool]) ? wareOf(tile, { run, army, catalogs }) : null;
    if (item) {
      run[pool].push(item);
      Object.assign(facts, { item, destination: pool });
    }
  }
  if (kind && (facts.forged || facts.item)) return facts;
  facts.gold = getVillageGoldReward(act);
  if (!kind) supplies();
  return facts;
}

/** Did this battle's healer take the army in? The victory then mends a lingering injury. */
export const healerVisited = (state, tile) =>
  state?.status === 'visited' && villageKindOf(tile) === 'healer';

// ---------------------------------------------------------------- the words

/** "Smith village", or "Village" for a plain one. */
export function villageTitle(tile) {
  const kind = villageKindOf(tile);
  return kind ? `${TITLES[kind]} village` : 'Village';
}

/** What its host does, "gives an accessory" (tile, route map tag, first hint); null when plain. */
export const villageGiftLine = (tile) => GIFTS[villageKindOf(tile)] || null;

/** The tile's own words (a plain village keeps its terrain's). */
export const villageTileLine = (tile) =>
  `End a unit's action here to visit. The ${villageKindOf(tile)} ${villageGiftLine(tile)}.`;

/** Under Wait, for a unit that would visit by ending its action here. */
export function villageWaitNote(tile, unit, { act, run = null } = {}) {
  const kind = villageKindOf(tile);
  if (kind === 'smith') {
    const weapon = smithWeapon(unit, run);
    if (!weapon) return `Takes ${withCommas(getVillageGoldReward(act))} gold`;
    return weapon === unit.weapon ? 'Free +1 Might' : `Forges ${weapon.name}`;
  }
  if (kind === 'scholar') return 'New scroll';
  if (kind === 'healer') return 'Heals the army';
  return kind === 'hunter' ? 'New accessory' : 'Visits village';
}

/** The visit's banner. */
export function villageVisitMessage(facts, { unitName = '', itemName = facts.item?.name } = {}) {
  const gold = facts.gold > 0 ? ` +${facts.gold}g` : '';
  const { item, destination, forged } = facts;
  const saved = 'Village saved!';
  if (forged) return `${saved} ${unitName}’s ${forged.from} forged: +1 Might`;
  const healed = facts.kind === 'healer' ? ' The army is healed' : '';
  if (!item) return `${saved}${gold}${healed}`;
  if (destination === 'scrolls' || destination === 'accessories') return `${saved} ${itemName}`;
  const join = gold || healed ? (destination ? ', ' : '. ') : ' ';
  return destination
    ? `${saved}${gold}${healed}${join}${itemName} sent to convoy`
    : `${saved}${gold}${healed}${join}${itemName} lost: convoy full`;
}

/** The data check of every act's `villageGifts` (tools/validateCrossReferences.js). */
export function validateVillageGifts({ lootTables, weapons, accessories }) {
  const issues = [];
  for (const act of CHEST_ACTS) {
    for (const [kind, type] of [
      ['scholar', 'Scroll'],
      ['hunter', 'Accessory'],
    ]) {
      const where = `lootTables.json:${act}.villageGifts.${kind}`;
      const lists = giftLists(lootTables, act, kind);
      if (!lists.length || lists.some((names) => !names.length))
        issues.push(`${where} must list at least one item in each entry`);
      for (const name of lists.flat()) {
        const item = findCatalogItem({ weapons, accessories }, name);
        if (item?.type !== type) issues.push(`${where} names "${name}", which is no ${type}`);
      }
    }
  }
  return issues;
}
