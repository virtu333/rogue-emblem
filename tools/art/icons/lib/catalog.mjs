// catalog — every icon the game can show, from data/*.json, with its runtime id,
// socket (category plaque) and rim (tier / rarity). One list feeds the atlas build, the
// design previews, the painted-hero pipeline and the coverage test.
//
// Ids are stable and readable:
//   items (weapons, scrolls, consumables, accessories, whetstones, stones) -> slug(name)
//   blessings -> blessing-<id>        upgrades -> upgrade-<id>
//   generic fallbacks (an item the data does not know) -> generic-<kind>
import fs from 'node:fs';
import path from 'node:path';
import * as G from './itemGrammar.mjs';
import { itemSlug } from '../../../../src/ui/itemIconIds.js';

export const slug = itemSlug;

const FILES = [
  'weapons',
  'consumables',
  'accessories',
  'whetstones',
  'imbues',
  'blessings',
  'metaUpgrades',
  'skills',
  'weaponArts',
];

export function loadData(root = process.cwd()) {
  const read = (f) => JSON.parse(fs.readFileSync(path.join(root, 'data', `${f}.json`), 'utf8'));
  const out = {};
  for (const f of FILES) out[f] = read(f);
  return out;
}

const WEAPON_ORDER = ['Sword', 'Lance', 'Axe', 'Bow', 'Tome', 'Light', 'Staff', 'Breath'];
const TIER_RANK = { Iron: 0, Steel: 1, Silver: 2, Legend: 3, Rare: 4 };

/** A weapon's rim: its tier; an Epic weapon (one of a kind, no rim of its own) the Rare rim. */
const weaponRim = (w) => (w.tier === 'Epic' ? 'Rare' : TIER_RANK[w.tier] != null ? w.tier : 'Iron');

/** Accessories the game treats as legendary (.claude/rules/items.md, accessories.json notes). */
export const LEGENDARY_ACCESSORIES = new Set(["Mentor's Band", 'Mercury Sandals']);

/** Socket (plaque shape) per icon category. */
export const SOCKETS = Object.freeze([
  'weapon', // heater shield: weapons, staves, tomes, breath stones
  'scroll', // cartouche: skill and weapon-art scrolls
  'supply', // roundel: consumables, boosters, seals, gold
  'accessory', // lozenge: rings, charms, gear
  'forge', // octagon: whetstones, imbuing stones
  'blessing', // sun disc
  'upgrade', // pennant
]);

/** Rims: weapon tiers, then rarities for untiered things, then blessing tiers. */
export const RIMS = Object.freeze([
  'Iron',
  'Steel',
  'Silver',
  'Rare',
  'Legend',
  'plain',
  'fine',
  'I',
  'II',
  'III',
  'IV',
]);

function consumableRim(c) {
  if (c.effect === 'statBoost' || c.effect === 'promote') return 'Rare';
  if (c.effect === 'reclass' || c.effect === 'healFull') return 'fine';
  return 'plain';
}

/** An accessory's rim: Legend for the legendaries, fine from 3000 gold, else plain. */
function accessoryRim(a) {
  return LEGENDARY_ACCESSORIES.has(a.name) ? 'Legend' : a.price >= 3000 ? 'fine' : 'plain';
}

/** A blessing's pennant rim: its tier numeral; an earned blessing (no tier) wears the Legend rim. */
function blessingRim(b) {
  if (b.earned === true) return 'Legend';
  return ['I', 'II', 'III', 'IV'][Math.max(0, Math.min(3, (b.tier || 1) - 1))];
}

/**
 * @returns {Array<{id:string, group:string, name:string, socket:string, rim:string,
 *   spec:object, kind:string, type?:string, source?:object}>}
 */
export function iconEntries(data) {
  const out = [];
  const add = (e) => out.push(e);
  const byType = {};
  for (const w of data.weapons) (byType[w.type] ||= []).push(w);
  const ctx = G.grammarContext(data);

  for (const t of WEAPON_ORDER)
    for (const w of (byType[t] || [])
      .filter((w) => !G.WEAPON_ICON_REUSE[w.name])
      .slice()
      .sort((a, b) => (TIER_RANK[a.tier] ?? 0) - (TIER_RANK[b.tier] ?? 0)))
      add({
        id: slug(w.name),
        group: t,
        name: w.name,
        kind: 'weapon',
        type: w.type,
        socket: 'weapon',
        rim: weaponRim(w),
        spec: G.weaponSpec(w, ctx),
        source: w,
      });
  for (const w of (byType.Scroll || []).filter((w) => !G.WEAPON_ICON_REUSE[w.name]))
    add({
      id: slug(w.name),
      group: 'Scroll',
      name: w.name,
      kind: 'scroll',
      type: 'Scroll',
      socket: 'scroll',
      rim: 'Rare',
      spec: G.scrollSpec(w, ctx),
      source: w,
    });
  for (const c of data.consumables)
    add({
      id: slug(c.name),
      group: 'Consumables',
      name: c.name,
      kind: 'consumable',
      type: c.type,
      socket: 'supply',
      rim: consumableRim(c),
      spec: G.consumableSpec(c),
      source: c,
    });
  for (const a of data.accessories.filter((a) => !G.ACCESSORY_ICON_REUSE[a.name]))
    add({
      id: slug(a.name),
      group: 'Accessories',
      name: a.name,
      kind: 'accessory',
      type: 'Accessory',
      socket: 'accessory',
      rim: accessoryRim(a),
      spec: G.accessorySpec(a),
      source: a,
    });
  for (const w of data.whetstones)
    add({
      id: slug(w.name),
      group: 'Forge',
      name: w.name,
      kind: 'whetstone',
      type: w.type,
      socket: 'forge',
      rim: w.forgeStat === 'choice' ? 'Silver' : 'plain',
      spec: G.whetstoneSpec(w),
      source: w,
    });
  for (const i of data.imbues.imbues)
    add({
      id: slug(i.stone.name),
      group: 'Forge',
      name: i.stone.name,
      kind: 'imbueStone',
      type: 'ImbueStone',
      socket: 'forge',
      rim: 'Rare',
      spec: G.imbueStoneSpec(i),
      source: i,
    });
  const prism = data.imbues.prismaticStone;
  add({
    id: slug(prism.name),
    group: 'Forge',
    name: prism.name,
    kind: 'imbueStone',
    type: 'ImbueStone',
    socket: 'forge',
    rim: 'Legend',
    spec: G.imbueStoneSpec(null),
    source: prism,
  });
  add({
    id: 'gold',
    group: 'Forge',
    name: 'Gold',
    kind: 'gold',
    socket: 'supply',
    rim: 'plain',
    spec: G.goldSpec(),
  });
  for (const b of data.blessings.blessings)
    if (!G.BLESSING_ICON_REUSE[b.id])
      add({
        id: `blessing-${b.id}`,
        group: 'Blessings',
        name: b.name,
        kind: 'blessing',
        socket: 'blessing',
        rim: blessingRim(b),
        spec: G.blessingSpec(b),
        source: b,
      });
  const upgrades = data.metaUpgrades.upgrades || data.metaUpgrades;
  for (const u of upgrades)
    if (!G.UPGRADE_ICON_REUSE[u.id])
      add({
        id: `upgrade-${u.id}`,
        group: 'Upgrades',
        name: u.name,
        kind: 'upgrade',
        socket: 'upgrade',
        rim: 'plain',
        spec: G.upgradeSpec(u, ctx),
        source: u,
      });
  for (const g of G.genericSpecs())
    add({
      id: `generic-${g.key}`,
      group: 'Generic',
      name: g.name,
      kind: 'generic',
      socket: g.socket,
      rim: g.rim || 'plain',
      spec: g.spec,
    });
  return out;
}

/**
 * Icons that share another icon's atlas cell (itemGrammar WEAPON_ICON_REUSE,
 * UPGRADE_ICON_REUSE, BLESSING_ICON_REUSE and ACCESSORY_ICON_REUSE): each keeps its own id, socket and rim in the
 * manifest and points at the cell of `of`. Weapons first, then upgrades, blessings and accessories, each
 * in data order.
 */
export function iconAliases(data) {
  const upgrades = data.metaUpgrades.upgrades || data.metaUpgrades;
  return [
    ...data.weapons
      .filter((w) => G.WEAPON_ICON_REUSE[w.name])
      .map((w) =>
        w.type === 'Scroll'
          ? { id: slug(w.name), of: G.WEAPON_ICON_REUSE[w.name], socket: 'scroll', rim: 'Rare' }
          : {
              id: slug(w.name),
              of: G.WEAPON_ICON_REUSE[w.name],
              socket: 'weapon',
              rim: weaponRim(w),
            },
      ),
    ...upgrades
      .filter((u) => G.UPGRADE_ICON_REUSE[u.id])
      .map((u) => ({
        id: `upgrade-${u.id}`,
        of: G.UPGRADE_ICON_REUSE[u.id],
        socket: 'upgrade',
        rim: 'plain',
      })),
    ...data.blessings.blessings
      .filter((b) => G.BLESSING_ICON_REUSE[b.id])
      .map((b) => ({
        id: `blessing-${b.id}`,
        of: G.BLESSING_ICON_REUSE[b.id],
        socket: 'blessing',
        rim: blessingRim(b),
      })),
    ...data.accessories
      .filter((a) => G.ACCESSORY_ICON_REUSE[a.name])
      .map((a) => ({
        id: slug(a.name),
        of: G.ACCESSORY_ICON_REUSE[a.name],
        socket: 'accessory',
        rim: accessoryRim(a),
      })),
  ];
}
