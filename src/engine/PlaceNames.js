// PlaceNames.js — the names of the stops on the route map (docs/specs/named-places.md).
// Pure: no Phaser, no Math.random.
//
// Every battle, elite, boss, recruit battle, shop and church of Acts I to IV stands on a named
// place out of data/places.json, tied to its kind of ground (a wood's name on a wooded map) and
// used once on a map. `stampPlaces` writes the id on the node (`node.place`, saved with the
// route, inert to every rule), drawn on a stream of its own, so no map, battle or loot moves.
// The names only: a place changes nothing about the fight.
//
// Events, the Ruins and the Colosseum keep the names they have, and so does an authored stop
// (the prologue's chapters, the Descent's: `node.title`) and a battle map that is a place already
// (the Emperor's Bastion: an empty list in `templates`).

import placesData from '../../data/places.json' with { type: 'json' };
import { keyedBattleRandom } from './BattleRng.js';

const PLACE_ACTS = Object.freeze(Object.keys(placesData.acts));
const PLACE_BY_ID = new Map(
  PLACE_ACTS.flatMap((act) => placesData.acts[act].map((place) => [place.id, { ...place, act }])),
);

/** A place by its id, or null (an id this build does not know). */
export function placeById(id) {
  return PLACE_BY_ID.get(id) || null;
}

/** Every place of an act, or of the realm. */
export function placesOf(act = null) {
  return [...PLACE_BY_ID.values()].filter((place) => !act || place.act === act);
}

/** How often a stop takes a place a page still misses, where one fits. */
const WANTED_SHARE = 0.5;

const SERVICE_GROUNDS = Object.freeze({ shop: ['shop'], church: ['church'] });
const BATTLE_NODES = new Set(['battle', 'boss', 'recruit']);

/** What a stop was before the dark took it, or is. */
const kindOf = (node) => node.eclipse?.fromType || node.type;
/** True for a stop that goes by a place's name: not one with a name of its own. */
const takesPlace = (node) =>
  !!node &&
  !node.authored &&
  !node.title &&
  (kindOf(node) in SERVICE_GROUNDS || BATTLE_NODES.has(kindOf(node)));

/**
 * The kinds of ground a stop's name may come from, best first; [] for a stop that takes none.
 * A shop or church the dark took is a fight now, and still the shop or church it was. A recruit
 * battle's map is drawn only as it opens, so its ground is `lockedTemplate`'s, known from then on.
 */
export function groundsOfNode(node, lockedTemplate = null) {
  if (!takesPlace(node)) return [];
  const service = SERVICE_GROUNDS[kindOf(node)];
  if (service) return service;
  if (node.battleParams?.setPiece) return [];
  const template = node.battleParams?.templateId || node.templateId || lockedTemplate;
  return placesData.templates[template] || [];
}

/** The place a stop stands on, or null. */
export function placeOfNode(node) {
  return takesPlace(node) && node.place ? placeById(node.place) : null;
}

const byPosition = (a, b) =>
  (a.row ?? 0) - (b.row ?? 0) || (a.col ?? 0) - (b.col ?? 0) || (a.id < b.id ? -1 : 1);

/**
 * Give every stop of an act's map its place, in place. A stop keeps the one it has while the
 * name still fits its ground, and an eclipsed one whatever it was; a stop that became something
 * else (an event turned shop, a road drawn again) gets a new one. `draw` counts the times the
 * road was drawn, so a new road's names are its own; `lockedTemplate(nodeId)` is the map a stop's
 * battle was locked with. `wanted` are places a boss's page in the Compendium still misses
 * (Profiles.profileWants): one of them takes half the stops it fits until it is on the map. They
 * roll on a stream of their own, so a save that wants none gets the names its seed always had.
 * @returns {number} how many stops changed
 */
export function stampPlaces(
  nodeMap,
  { runSeed = 0, actId = nodeMap?.actId, draw = 0, lockedTemplate = () => null, wanted = [] } = {},
) {
  const pool = PLACE_ACTS.includes(actId) ? placesOf(actId) : [];
  const nodes = [...(nodeMap?.nodes || [])].filter(Boolean).sort(byPosition);
  const fits = (node) => {
    const place = placeOfNode(node);
    if (!place || place.act !== actId) return false;
    if (node.eclipse || node.type === 'recruit') return true;
    return groundsOfNode(node).includes(place.ground);
  };
  let changed = 0;
  const used = new Set();
  const open = [];
  for (const node of nodes) {
    if (node.place && fits(node) && !used.has(node.place)) used.add(node.place);
    else open.push(node);
  }
  for (const node of open) {
    const before = node.place;
    delete node.place;
    for (const ground of groundsOfNode(node, lockedTemplate(node.id))) {
      let free = pool.filter((place) => place.ground === ground && !used.has(place.id));
      if (!free.length) continue;
      const key = `place:${actId}:${draw}:${node.id}`;
      const missed = free.filter((place) => wanted.includes(place.id));
      if (missed.length && keyedBattleRandom(runSeed, `${key}:wanted`)() < WANTED_SHARE)
        free = missed;
      const roll = keyedBattleRandom(runSeed, key)();
      node.place = free[Math.floor(roll * free.length)].id;
      used.add(node.place);
      break;
    }
    if (node.place !== before) changed++;
  }
  return changed;
}

/** The empire's entry for a place it renumbered (Act II): "Fifth Province, Field 40", or null. */
export function placeRecord(place) {
  if (!place?.province) return null;
  return `${placesData.provinces[place.province - 1]} Province, ${placeNumber(place)}`;
}

/** The short of it, "Field 40", or null. */
export function placeNumber(place) {
  return place?.province ? `${placesData.records[place.ground]} ${place.number}` : null;
}

/** The name an army standing on a node's place calls it by, or null for a node with none. */
export function placeNameHere(node) {
  return placeOfNode(node)?.name || null;
}

/**
 * The line a place says of itself on the visit about to be made (0: the first), or null when the
 * road speaks for it. Its lines take turns; a place with only one takes turns with the road's
 * (RoadLines.js), so what is said there still changes from one run to the next.
 */
export function placeLine(place, visits = 0) {
  const lines = place?.lines;
  if (!lines?.length) return null;
  return lines[Math.max(0, visits) % Math.max(2, lines.length)] ?? null;
}

const LETTER = /\p{L}/u;

/**
 * A name on ground the dark took: about half its letters are gone, never a word's first. The
 * same letters every time for a place. Spaces stand where they were.
 * @returns {{ char: string, gone: boolean }[]}
 */
export function fadedLetters(name, key = name) {
  const random = keyedBattleRandom(0, `faded:${key}`);
  let first = true;
  const out = [...String(name || '')].map((char) => {
    const letter = LETTER.test(char);
    const gone = letter && !first && random() < 0.5;
    first = char === ' ' || (first && !letter);
    return { char, gone };
  });
  // A short name can come through the draw whole: it loses its last letter at least.
  if (out.length > 1 && !out.some((letter) => letter.gone)) out[out.length - 1].gone = true;
  return out;
}

/**
 * How a stop's place reads: the name the player has for it, the empire's number once the old
 * name is known, and the letters left once the dark took it. Null for a stop with no place.
 * @param {object} node
 * @param {{ known?: boolean }} [options] `known`: this save has fought or shopped here
 * @returns {{ id: string, name: string, number: string|null, faded: boolean }|null}
 */
export function placeNameView(node, { known = false } = {}) {
  const place = placeOfNode(node);
  if (!place) return null;
  const record = placeRecord(place);
  const faded = !!node.eclipse;
  return {
    id: place.id,
    name: record && !known ? record : place.name,
    number: record && known ? placeNumber(place) : null,
    faded,
  };
}
