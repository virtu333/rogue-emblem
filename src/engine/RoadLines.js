// RoadLines.js — which flavour lines fit a stop (docs/specs/named-places.md). Pure.
//
// A line in dialogue.json's `nodeFlavor`, `shopFlavor`, `churchFlavor` or `eliteVictory` pools is
// a string, which can be said anywhere, or `{ line, at: [...] }` / `{ line, not: [...] }` for one
// that names something only some stops have (a gate, reeds, a cart). Both list kinds of ground
// ("river") and place ids ("hagens_barge"), as data/places.json names them.

import { placeOfNode } from './PlaceNames.js';

/** The lines of a pool that fit a stop, as strings; a stop with no place takes those for anywhere. */
export function linesFor(pool, node = null) {
  if (!Array.isArray(pool)) return [];
  const place = placeOfNode(node);
  const here = (list) => !!place && (list.includes(place.ground) || list.includes(place.id));
  return pool
    .filter((entry) => {
      if (typeof entry === 'string') return true;
      if (!entry?.line) return false;
      if (Array.isArray(entry.at)) return here(entry.at);
      return Array.isArray(entry.not) ? !!place && !here(entry.not) : true;
    })
    .map((entry) => (typeof entry === 'string' ? entry : entry.line));
}

/** Every line of a pool, as strings. */
export function everyLine(pool) {
  return (Array.isArray(pool) ? pool : [])
    .map((entry) => (typeof entry === 'string' ? entry : entry?.line))
    .filter(Boolean);
}

/**
 * The next line for a stop out of a pool, by the run's no-repeat bags
 * (RunManager.pickNarrativeLine), or null when none fits.
 */
export function nextLineFor(run, pool, key, node = null) {
  const lines = linesFor(pool, node);
  if (!lines.length) return null;
  return run?.pickNarrativeLine?.(lines, key, everyLine(pool)) || lines[0];
}
