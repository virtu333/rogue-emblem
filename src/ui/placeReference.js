// The Compendium's Places tab: the named stops of the route map this player has finished with
// (docs/specs/named-places.md), with the lines each has shown so far and what the army has said
// there. A place not seen yet has no row, only its share of the count.
import { placeRecord, placesOf } from '../engine/PlaceNames.js';
import { actLabel } from '../utils/actNames.js';

const times = (visits) => (visits === 1 ? 'Seen once' : `Seen ${visits} times`);

/**
 * @param {Record<string, [number, string, number]>} walked  PlaceRecord's record
 * @returns {{ name: string, type: string, act: string, detail: object }[]}
 */
export function placeReferenceEntries(walked) {
  const all = placesOf();
  const seen = all.filter((place) => walked?.[place.id]?.[0] > 0);
  const foundLine = `${seen.length} of ${all.length} places found.`;
  return seen
    .sort((a, b) => a.act.localeCompare(b.act) || a.name.localeCompare(b.name))
    .map((place) => {
      const [visits, , talks] = walked[place.id];
      const act = actLabel(place.act);
      const lines = (place.lines || []).slice(0, visits);
      const heard = (place.after || []).slice(0, talks || 0).flatMap(({ say }) => say);
      return {
        name: place.name,
        type: act,
        act,
        detail: {
          kicker: act,
          meta: [placeRecord(place), times(visits)].filter(Boolean),
          parts: [
            ...lines.map((text) => ({ kind: 'lore', text })),
            ...heard.map(({ speaker, line }) => ({
              kind: 'fact',
              label: speaker === '@friend' ? 'A friend' : speaker,
              text: line,
            })),
            { kind: 'note', text: foundLine },
          ],
        },
      };
    });
}
