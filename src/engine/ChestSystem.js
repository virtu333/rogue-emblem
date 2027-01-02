// ChestSystem - a treasure chest on a battle map (docs/specs/chests.md).
// Pure: no Phaser, no scene, never `Math.random` (each choice has a stream keyed from the
// battle's seed, so no road, map or loot of an existing seed moves).
//
// A closed chest is its own terrain (`Chest`, no move type enters it), so it stops every walk,
// push, warp and arrival by the rules a wall already follows. Two ways in:
//   Break  a unit with a usable weapon in reach spends its action. It always works. The ground
//          under the chest comes back with the item lying on it, and the first of the player's
//          units to end an action there takes it.
//   Steal  a player unit with Steal (Thief, Assassin, Trickster) may walk onto the closed chest
//          (`movementOptionsFor`: `chests`) and take the item from it: one action in all.
// Foes never take the item. A battle won with one of the player's units on the broken chest gives
// it to them; won otherwise, it stays behind.
//
//   ChestStops.js  which stops of a road hold one (`battleParams.hasChest`), as the road is drawn
//   placeChest     the finished map's chest: `config.chest` { col, row, under, rewards, uid }
//   createChestState ... settleChestTake   the battle's state, `{ col, row, status }`
//
// What it holds is settled with the map and is never shown before it is taken: `rewards` is
// the item's catalog name, then a second choice for a one-per-run weapon the run already has.
import { fnv1a, mulberry32 } from './CasterGear.js';
import { getAttackRange, getAttackWeapons } from './AttackOptions.js';
import { arrivalCopy } from './SmithsExile.js';
import { isDuplicateLegendary, isOnePerRunWeapon } from './LegendaryOwnership.js';
import { canStandOnChest } from './PassMovement.js';
import { bagHasRoom } from './Steal.js';
import { canEquip } from './UnitManager.js';
import { settleGeminiStat } from './GeminiRing.js';
import { TERRAIN } from '../utils/constants.js';

export { canStandOnChest };
/** Every act whose loot table carries a `chestPool`. */
export const CHEST_ACTS = Object.freeze(['act1', 'act2', 'act3', 'act4']);

export const CHEST_STATUS = Object.freeze({ CLOSED: 'closed', OPEN: 'open', TAKEN: 'taken' });

const STEP = Object.freeze([
  [0, -1],
  [0, 1],
  [-1, 0],
  [1, 0],
]);
const MOVE_TYPES = Object.freeze(['Infantry', 'Armored', 'Cavalry']);
const keyOf = (col, row) => `${col},${row}`;

// ---------------------------------------------------------------- the map

const passable = (terrain, index, moveType) => {
  const cost = terrain?.[index]?.moveCost?.[moveType];
  return cost !== undefined && cost !== '--' && Number.isFinite(parseInt(cost, 10));
};

/** Steps from the nearest of `sources` to every tile `moveType` can walk to. */
function stepsFrom(layout, terrain, sources, moveType, wall = null) {
  const steps = new Map();
  const queue = [];
  for (const source of sources) {
    if (!source || steps.has(keyOf(source.col, source.row))) continue;
    steps.set(keyOf(source.col, source.row), 0);
    queue.push([source.col, source.row]);
  }
  for (let head = 0; head < queue.length; head++) {
    const [col, row] = queue[head];
    const next = steps.get(keyOf(col, row)) + 1;
    for (const [dc, dr] of STEP) {
      const c = col + dc;
      const r = row + dr;
      const key = keyOf(c, r);
      if (steps.has(key) || (wall && wall.col === c && wall.row === r)) continue;
      if (!passable(terrain, layout[r]?.[c], moveType)) continue;
      steps.set(key, next);
      queue.push([c, r]);
    }
  }
  return steps;
}

/** Every tile a config names anywhere but its map: spawns, exits, waves, later terrain. */
function namedTiles(value, found = new Set()) {
  if (!value || typeof value !== 'object') return found;
  if (Number.isInteger(value.col) && Number.isInteger(value.row))
    found.add(keyOf(value.col, value.row));
  for (const [key, child] of Object.entries(value)) {
    if (key !== 'mapLayout') namedTiles(child, found);
  }
  return found;
}

/** Ground a chest may stand on: open floor, never a feature, cover or a hazard. */
const CHEST_GROUND = new Set(['Plain', 'Floor', 'Sand']);

/** What the army walks toward: the exits, the throne, the captains or boss, else the foes. */
function goalTiles(config) {
  if (config.escapeTiles?.length) return config.escapeTiles;
  if (config.thronePos) return [config.thronePos];
  const spawns = config.enemySpawns || [];
  const named = new Set((config.objectives?.primary || []).flatMap((p) => p.targets || []));
  const led = spawns.filter((s) => s.isBoss || named.has(s.authoredId));
  if (led.length) return led;
  // The middle of the foes: the one nearest all the others.
  const spread = (s) =>
    spawns.reduce((sum, o) => sum + Math.abs(o.col - s.col) + Math.abs(o.row - s.row), 0);
  const middle = [...spawns].sort(
    (a, b) => spread(a) - spread(b) || a.col - b.col || a.row - b.row,
  );
  return middle.slice(0, 1);
}

// How far off the road (steps beyond the shortest way) and from the army: best first. The last
// tier still keeps the chest out of the army's opening and off the road itself.
const PLACE_TIERS = Object.freeze([
  Object.freeze({ detour: [4, 8], start: 6 }),
  Object.freeze({ detour: [4, 12], start: 5 }),
  Object.freeze({ detour: [2, 14], start: 5 }),
]);

/** Would a wall here cut any ground off, for any unit that walks? */
function cutsGround(layout, terrain, start, tile) {
  return MOVE_TYPES.some((moveType) => {
    const before = stepsFrom(layout, terrain, [start], moveType);
    if (!before.has(keyOf(tile.col, tile.row))) return false;
    return stepsFrom(layout, terrain, [start], moveType, tile).size < before.size - 1;
  });
}

/**
 * A tile for something worth a detour: open ground off the army's road, never one the map names,
 * or null. Shared with the hidden shop (HiddenShop.js).
 */
export function pickSideTile(config, terrain, rand) {
  const { mapLayout: layout, playerSpawns } = config;
  const fromArmy = stepsFrom(layout, terrain, playerSpawns, 'Infantry');
  const toGoal = stepsFrom(layout, terrain, goalTiles(config), 'Infantry');
  const road = Math.min(...playerSpawns.map((s) => toGoal.get(keyOf(s.col, s.row)) ?? Infinity));
  if (!Number.isFinite(road)) return null;
  const taken = namedTiles(config);
  const open = [];
  for (let row = 1; row < layout.length - 1; row++) {
    for (let col = 1; col < layout[row].length - 1; col++) {
      if (taken.has(keyOf(col, row)) || !CHEST_GROUND.has(terrain[layout[row][col]]?.name))
        continue;
      const start = fromArmy.get(keyOf(col, row));
      const goal = toGoal.get(keyOf(col, row));
      if (start === undefined || goal === undefined) continue;
      open.push({ col, row, start, detour: start + goal - road });
    }
  }
  for (const tier of PLACE_TIERS) {
    const fits = open.filter(
      (t) => t.start >= tier.start && t.detour >= tier.detour[0] && t.detour <= tier.detour[1],
    );
    while (fits.length) {
      const [tile] = fits.splice(Math.floor(rand() * fits.length), 1);
      if (!cutsGround(layout, terrain, playerSpawns[0], tile))
        return { col: tile.col, row: tile.row };
    }
  }
  return null;
}

/** A foe that may be posted by the chest: a plain soldier under no other order. */
const canGuard = (spawn) =>
  !spawn.isBoss &&
  !spawn.aiMode &&
  !spawn.authoredId &&
  !spawn.isRecruitGuardian &&
  !spawn.isEntity &&
  Object.values(spawn).every((v) => v !== 'Necromancer' && v !== 'Dancer');

/**
 * Post one or two of the map's own soldiers beside the chest, on guard (they stir when the
 * player comes near). None are added, and soldiers already standing there count. A small
 * garrison keeps its army: at most a third of it stands guard.
 */
function postGuards(config, classes, terrain, chest, rand) {
  const { mapLayout: layout, enemySpawns } = config;
  const near = (s) => Math.abs(s.col - chest.col) + Math.abs(s.row - chest.row);
  const wanted = Math.min(rand() < 0.5 ? 1 : 2, Math.floor(enemySpawns.length / 3));
  let missing = wanted - enemySpawns.filter((s) => near(s) <= 2).length;
  const taken = namedTiles(config);
  const reach = stepsFrom(layout, terrain, config.playerSpawns, 'Infantry', chest);
  const movers = enemySpawns
    .filter((s) => canGuard(s) && near(s) > 2)
    .sort((a, b) => near(a) - near(b) || a.col - b.col || a.row - b.row);
  for (const guard of movers) {
    if (missing <= 0) break;
    const moveType = classes?.find((c) => c.name === guard.className)?.moveType || 'Infantry';
    const posts = [];
    for (let dr = -2; dr <= 2; dr++) {
      for (let dc = -2; dc <= 2; dc++) {
        const tile = { col: chest.col + dc, row: chest.row + dr };
        const distance = Math.abs(dc) + Math.abs(dr);
        if (distance < 1 || distance > 2 || taken.has(keyOf(tile.col, tile.row))) continue;
        if (!reach.has(keyOf(tile.col, tile.row))) continue;
        const ground = layout[tile.row][tile.col];
        if (!CHEST_GROUND.has(terrain[ground]?.name) && terrain[ground]?.name !== 'Forest')
          continue;
        if (passable(terrain, ground, moveType)) posts.push({ ...tile, distance });
      }
    }
    if (!posts.length) continue;
    const closest = Math.min(...posts.map((p) => p.distance));
    const best = posts.filter((p) => p.distance === closest);
    const post = best[Math.floor(rand() * best.length)];
    guard.col = post.col;
    guard.row = post.row;
    guard.aiMode = 'guard';
    delete guard.templateGroup;
    taken.add(keyOf(post.col, post.row));
    missing--;
  }
}

/** The act's weighted chest entries (an entry is an item, or a list of a loot table). */
export function chestPoolFor(lootTables, act) {
  const pool = lootTables?.[act]?.chestPool;
  return (Array.isArray(pool) ? pool : []).filter((entry) => entry?.weight > 0);
}

/** The names one entry may give: its own item, or `from` a list of act `of` (default: its own). */
export function chestEntryNames(lootTables, act, entry) {
  if (typeof entry?.item === 'string') return [entry.item];
  const list = lootTables?.[entry?.of || act]?.[entry?.from];
  return Array.isArray(list) ? list : [];
}

function drawReward(lootTables, act, rand, allowed = () => true) {
  const entries = chestPoolFor(lootTables, act)
    .map((entry) => ({
      weight: entry.weight,
      names: chestEntryNames(lootTables, act, entry).filter(allowed),
    }))
    .filter((entry) => entry.names.length);
  const total = entries.reduce((sum, entry) => sum + entry.weight, 0);
  let roll = rand() * total;
  const index = rand();
  for (const { weight, names } of entries) {
    roll -= weight;
    if (roll < 0) return names[Math.floor(index * names.length)];
  }
  return entries.at(-1)?.names[0] ?? null;
}

/**
 * Put the chest a stop promised (`params.hasChest`) on its finished map: the tile, what it
 * holds and its guards, from the battle's own stream. Mutates and returns `config`; a map with
 * no fitting ground stays as it was.
 */
export function placeChest(config, params, deps) {
  if (!params?.hasChest || !config || config.villageTile || config.caravanSpawn) return config;
  const { terrain, classes, lootTables, weapons } = deps;
  if (terrain?.[TERRAIN.Chest]?.name !== 'Chest') return config;
  if (!config.playerSpawns?.length || !config.enemySpawns?.length) return config;
  const key = fnv1a(`chest-map:${Number(params.battleSeed) >>> 0}:${config.templateId || ''}`);
  const rand = mulberry32(key);
  const uid = `itm_chest_${key.toString(36)}`;
  const onePerRun = new Set((weapons || []).filter(isOnePerRunWeapon).map((w) => w.name));
  const first = drawReward(lootTables, params.act, rand);
  const second = onePerRun.has(first)
    ? drawReward(lootTables, params.act, rand, (name) => !onePerRun.has(name))
    : null;
  const rewards = [first, second].filter(Boolean);
  const tile = rewards.length ? pickSideTile(config, terrain, rand) : null;
  if (!tile) return config;
  postGuards(config, classes, terrain, tile, rand);
  config.chest = { ...tile, under: config.mapLayout[tile.row][tile.col], rewards, uid };
  config.mapLayout[tile.row][tile.col] = TERRAIN.Chest;
  return config;
}

// ---------------------------------------------------------------- the battle

/** A battle's chest as it starts, or null on a map without one. */
export function createChestState(chest) {
  if (!Number.isInteger(chest?.col) || !Number.isInteger(chest?.row)) return null;
  return { col: chest.col, row: chest.row, status: CHEST_STATUS.CLOSED };
}

/** A saved chest state, or null for anything else. */
export function sanitizeChestState(raw) {
  if (!Number.isInteger(raw?.col) || !Number.isInteger(raw?.row)) return null;
  if (!Object.values(CHEST_STATUS).includes(raw.status)) return null;
  return { col: raw.col, row: raw.row, status: raw.status };
}

const standsOn = (state, unit) =>
  Boolean(state && unit && unit.col === state.col && unit.row === state.row);

/** Can this unit Break the chest from where it stands: closed, free, and in a weapon's reach? */
export function canBreakChest(state, unit, { skillsData = null, isOccupied = () => false } = {}) {
  if (state?.status !== CHEST_STATUS.CLOSED || unit?.faction !== 'player') return false;
  if (!(unit.currentHP > 0) || isOccupied(state.col, state.row)) return false;
  const distance = Math.abs(unit.col - state.col) + Math.abs(unit.row - state.row);
  return getAttackWeapons(unit).some((weapon) => {
    const { min, max } = getAttackRange(unit, weapon, { skillsData });
    return distance >= min && distance <= max;
  });
}

/** closed -> open: the item lies on the ground that was under the chest. */
export function breakChest(state) {
  if (state?.status !== CHEST_STATUS.CLOSED) return false;
  state.status = CHEST_STATUS.OPEN;
  return true;
}

/** The item the chest holds for this run, made fresh from the catalogs, or null. */
export function chestItem(chest, { run = null, weapons, consumables, accessories } = {}) {
  const catalog = [...(accessories || []), ...(weapons || []), ...(consumables || [])];
  for (const name of Array.isArray(chest?.rewards) ? chest.rewards : []) {
    const template = catalog.find((entry) => entry?.name === name);
    if (template && !isDuplicateLegendary(run, template)) {
      const item = structuredClone(template);
      // The chest's own uid: making the item draws nothing, and a rewind makes the same one.
      if (typeof chest.uid === 'string') item.uid = chest.uid;
      settleGeminiStat(item);
      return arrivalCopy(run, item); // Smith's Exile forges what is found
    }
  }
  return null;
}

/**
 * Where the item goes: an accessory to the team's accessories and a scroll to its scrolls (neither
 * has a limit); a weapon to the taker's bag if they can use it, else the convoy; anything else to
 * the bag, then the convoy. Null when there is no room anywhere.
 * @returns {'accessories'|'scrolls'|'bag'|'convoy'|null}
 */
export function chestItemDestination(unit, item, run = null) {
  if (!item) return null;
  if (item.type === 'Accessory') return Array.isArray(run?.accessories) ? 'accessories' : null;
  // No bag and no convoy takes a scroll: the army keeps them in a pool of their own.
  if (item.type === 'Scroll') return Array.isArray(run?.scrolls) ? 'scrolls' : null;
  const room = bagHasRoom(unit, item);
  if (room && (item.type === 'Consumable' || canEquip(unit, item))) return 'bag';
  if (run?.canAddToConvoy?.(item)) return 'convoy';
  return room ? 'bag' : null;
}

/**
 * Why this unit takes nothing here, or null when it can: `closed` (a closed chest it does not
 * stand on with Steal), `full` (nowhere to put the item), `none` (no chest, or not on it).
 */
export function chestTakeBlock(state, unit, item, run = null) {
  if (!standsOn(state, unit) || unit.faction !== 'player' || !(unit.currentHP > 0)) return 'none';
  if (state.status === CHEST_STATUS.TAKEN || !item) return 'none';
  if (state.status === CHEST_STATUS.CLOSED && !canStandOnChest(unit)) return 'closed';
  return chestItemDestination(unit, item, run) ? null : 'full';
}

/** Put the item where `chestItemDestination` sent it. False (and nothing changed) if it will not go. */
export function storeFoundItem(unit, item, destination, run = null) {
  if (destination === 'accessories' || destination === 'scrolls') run[destination].push(item);
  else if (destination === 'bag')
    (item.type === 'Consumable' ? (unit.consumables ||= []) : (unit.inventory ||= [])).push(item);
  else return destination === 'convoy' && run.addToConvoy(item);
  return true;
}

/**
 * The unit on the chest's tile takes the item, in one step: room is checked first, the item
 * goes to one place, and only then is the chest empty. Null (and nothing changed) otherwise.
 * @returns {{ item: object, destination: string }|null}
 */
export function settleChestTake(state, unit, item, run = null) {
  if (chestTakeBlock(state, unit, item, run)) return null;
  const destination = chestItemDestination(unit, item, run);
  if (!storeFoundItem(unit, item, destination, run)) return null;
  state.status = CHEST_STATUS.TAKEN;
  return { item, destination };
}

/** The tile's words: what to do with the chest, or that its item lies there. */
export function chestInfoLine(state) {
  if (state?.status === CHEST_STATUS.CLOSED) return 'Break it, or open it with Steal';
  if (state?.status === CHEST_STATUS.OPEN) return 'Broken chest: end an action here';
  return null;
}

/** The data check of every act's `chestPool` (tools/validateCrossReferences.js). */
export function validateChestPools({ lootTables, weapons, consumables, accessories }) {
  const known = new Set(
    [...(weapons || []), ...(consumables || []), ...(accessories || [])].map((i) => i?.name),
  );
  const issues = [];
  for (const act of CHEST_ACTS) {
    const where = `lootTables.json:${act}.chestPool`;
    const pool = lootTables?.[act]?.chestPool;
    if (!Array.isArray(pool) || !pool.length) {
      issues.push(`${where} must list at least one entry`);
      continue;
    }
    for (const entry of pool) {
      if (!(Number.isFinite(entry?.weight) && entry.weight > 0))
        issues.push(`${where} entry needs a positive weight`);
      const names = chestEntryNames(lootTables, act, entry);
      if (!names.length) issues.push(`${where} entry names nothing: ${JSON.stringify(entry)}`);
      for (const name of names)
        if (!known.has(name)) issues.push(`${where} references unknown item "${name}"`);
    }
  }
  return issues;
}
