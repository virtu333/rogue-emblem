// HiddenShop - a trader's stall on a battle map (docs/specs/hidden-shop.md).
// Pure: no Phaser, no scene, never `Math.random` (each choice has a stream keyed from the
// battle's seed, so no road, map or loot of an existing seed moves).
//
// A player unit standing on the stall may look at three rare items for nothing and buy one: that is
// its action, and the stall then closes. The ground under it stays what it was, so it bars nobody;
// a foe on the tile only keeps the player from it.
//
//   ChestStops.js         which stops of a road hold one (`battleParams.hasHiddenShop`)
//   placeHiddenShop       the finished map's stall: `config.hiddenShop` { col, row, shelves, uid }
//   createHiddenShopState the battle's state, { col, row, status, wares }: each shelf lists a few
//                         names, and the battle's start settles the one this army can use
//   hiddenShopOffers ... buyFromHiddenShop   the offers with their prices, and the purchase
import { fnv1a, mulberry32 } from './CasterGear.js';
import {
  CHEST_ACTS,
  chestEntryNames,
  chestItemDestination,
  pickSideTile,
  storeFoundItem,
} from './ChestSystem.js';
import { settleGeminiStat } from './GeminiRing.js';
import { isDuplicateLegendary, recordLegendaryGrant } from './LegendaryOwnership.js';
import { actShopPrice, runPriceFactor } from './ShopEconomy.js';
import { arrivalCopy } from './SmithsExile.js';
import { canEquip, equipIfUnarmed } from './UnitManager.js';

export const HIDDEN_SHOP_ACTS = CHEST_ACTS;
export const HIDDEN_SHOP_STATUS = Object.freeze({ OPEN: 'open', SOLD: 'sold' });
/** What the stall asks, against what a shop of the act asks: getting here cost turns. */
export const HIDDEN_SHOP_PRICE = 0.75;
/** Names a shelf keeps, so a weapon nobody here can wield gives way to the next. */
const SHELF_DEPTH = 5;

const shelvesOf = (lootTables, act) => {
  const shelves = lootTables?.[act]?.hiddenShop;
  return Array.isArray(shelves) ? shelves : [];
};
const shelfNames = (lootTables, act, shelf) =>
  Array.isArray(shelf?.items) ? shelf.items : chestEntryNames(lootTables, act, shelf);

// ---------------------------------------------------------------- the map

/**
 * Put the stall a stop promised (`params.hasHiddenShop`) on its finished map: its tile and its
 * shelves, from the battle's own stream. Mutates and returns `config`; a map with no fitting
 * ground stays as it was.
 */
export function placeHiddenShop(config, params, { terrain, lootTables }) {
  if (!params?.hasHiddenShop || !config || config.chest || config.villageTile) return config;
  if (config.caravanSpawn || !config.playerSpawns?.length || !config.enemySpawns?.length)
    return config;
  const key = fnv1a(`hidden-shop:${Number(params.battleSeed) >>> 0}:${config.templateId || ''}`);
  const rand = mulberry32(key);
  const shelves = shelvesOf(lootTables, params.act).map((shelf) => {
    const left = [...shelfNames(lootTables, params.act, shelf)];
    const wares = [];
    while (left.length && wares.length < SHELF_DEPTH)
      wares.push(...left.splice(Math.floor(rand() * left.length), 1));
    return { wares, ...(shelf.price > 0 ? { price: shelf.price } : {}) };
  });
  const tile = shelves.length ? pickSideTile(config, terrain, rand) : null;
  if (tile)
    config.hiddenShop = { ...tile, act: params.act, shelves, uid: `itm_stall_${key.toString(36)}` };
  return config;
}

// ---------------------------------------------------------------- the battle

/** An accessory, weapon, scroll or consumable of the catalogs by name, or null. */
export const findCatalogItem = (catalogs, name) => {
  for (const key of ['accessories', 'weapons', 'consumables']) {
    const item = (catalogs?.[key] || []).find((entry) => entry?.name === name);
    if (item) return item;
  }
  return null;
};

/** Does the army already hold one of these (an accessory or a scroll it would gain little by)? */
export const armyHolds = (run, name) =>
  [
    ...(run?.accessories || []),
    ...(run?.scrolls || []),
    ...(run?.roster || []).map((u) => u.accessory),
  ].some((item) => item?.name === name);

/** The name a shelf shows this army: one it can use and lacks, else the first it may have. */
function wareFor(shelf, run, catalogs) {
  const may = (shelf?.wares || []).filter((name) => {
    const item = findCatalogItem(catalogs, name);
    return item && !isDuplicateLegendary(run, item);
  });
  const wanted = (name) => {
    const item = findCatalogItem(catalogs, name);
    if (item.type === 'Scroll' || item.type === 'Accessory') return !armyHolds(run, name);
    return item.type === 'Consumable' || (run?.roster || []).some((unit) => canEquip(unit, item));
  };
  return may.find(wanted) ?? may[0] ?? null;
}

/** A battle's stall as it starts, or null on a map without one. */
export function createHiddenShopState(stall, run, catalogs) {
  if (!Number.isInteger(stall?.col) || !Number.isInteger(stall?.row)) return null;
  return {
    col: stall.col,
    row: stall.row,
    status: HIDDEN_SHOP_STATUS.OPEN,
    wares: (stall.shelves || []).map((shelf) => wareFor(shelf, run, catalogs)),
  };
}

/** A saved stall, or null for anything else. */
export function sanitizeHiddenShopState(raw) {
  if (!Number.isInteger(raw?.col) || !Number.isInteger(raw?.row)) return null;
  if (!Object.values(HIDDEN_SHOP_STATUS).includes(raw.status) || !Array.isArray(raw.wares))
    return null;
  const wares = raw.wares.slice(0, 8).map((name) => (typeof name === 'string' ? name : null));
  return { col: raw.col, row: raw.row, status: raw.status, wares };
}

/**
 * The stall's offers: [{ shelf, item, price, full }]. Each item is made from the catalog with the
 * stall's own uid, so making it draws nothing and a rewind makes the same one. `full` is the
 * price a shop of this act asks.
 */
export function hiddenShopOffers(state, stall, { run = null, catalogs } = {}) {
  return (state?.wares || []).flatMap((name, shelf) => {
    const template = findCatalogItem(catalogs, name);
    if (!template) return [];
    const item = structuredClone(template);
    item.uid = `${stall.uid}_${shelf}`;
    settleGeminiStat(item);
    const base = item.price > 0 ? item.price : stall.shelves[shelf]?.price;
    if (!(base > 0)) return [];
    const full = Math.floor(actShopPrice(base, stall.act) * runPriceFactor(run));
    return [{ shelf, item, price: Math.max(1, Math.floor(full * HIDDEN_SHOP_PRICE)), full }];
  });
}

/** May this unit look at the stall from where it stands? */
export const canVisitHiddenShop = (state, unit) =>
  Boolean(state) &&
  state.status === HIDDEN_SHOP_STATUS.OPEN &&
  unit?.faction === 'player' &&
  unit.currentHP > 0 &&
  unit.col === state.col &&
  unit.row === state.row;

/** Why this unit cannot buy the offer now, or null when it can: 'closed' | 'owned' | 'gold' | 'full'. */
export function hiddenShopBuyBlock(state, unit, offer, run) {
  if (!canVisitHiddenShop(state, unit) || !offer || !run) return 'closed';
  if (isDuplicateLegendary(run, offer.item)) return 'owned';
  if (!(run.gold >= offer.price)) return 'gold';
  return chestItemDestination(unit, offer.item, run) ? null : 'full';
}

/**
 * Buy the offer, in one step: everything is checked first, then the gold goes, the item comes and
 * the stall closes. Null (and nothing changed) when it may not be bought.
 * @returns {{ item: object, destination: string, price: number }|null}
 */
export function buyFromHiddenShop(state, unit, offer, run) {
  if (hiddenShopBuyBlock(state, unit, offer, run)) return null;
  const item = arrivalCopy(run, offer.item); // Smith's Exile forges what is bought
  const destination = chestItemDestination(unit, item, run);
  if (!storeFoundItem(unit, item, destination, run)) return null;
  run.spendGold(offer.price);
  recordLegendaryGrant(run, item);
  if (destination === 'bag') equipIfUnarmed(unit, item);
  state.status = HIDDEN_SHOP_STATUS.SOLD;
  return { item, destination, price: offer.price };
}

/** The tile's words. */
export function hiddenShopInfoLine(state) {
  if (!state) return null;
  return state.status === HIDDEN_SHOP_STATUS.OPEN
    ? 'Hidden shop: stand here to buy one of three rare items'
    : 'Hidden shop: sold out';
}

/** The data check of every act's `hiddenShop` shelves (tools/validateCrossReferences.js). */
export function validateHiddenShops({ lootTables, ...catalogs }) {
  const issues = [];
  for (const act of HIDDEN_SHOP_ACTS) {
    const where = `lootTables.json:${act}.hiddenShop`;
    const shelves = shelvesOf(lootTables, act);
    if (shelves.length !== 3) issues.push(`${where} must have three shelves`);
    for (const shelf of shelves) {
      const names = shelfNames(lootTables, act, shelf);
      if (!names.length) issues.push(`${where} shelf names nothing: ${JSON.stringify(shelf)}`);
      for (const name of names) {
        const item = findCatalogItem(catalogs, name);
        if (!item) issues.push(`${where} references unknown item "${name}"`);
        else if (!(item.price > 0) && !(shelf.price > 0))
          issues.push(`${where} "${name}" has no price, so its shelf needs one`);
      }
    }
  }
  return issues;
}
