// A battle review route that names no map (`?devScene=battle&preset=combat_actions&seed=42`) is
// fought on a plain rout. Its fixtures clear the field, place their own foes or end turns at
// leisure, and a captains map (engine/TemplateLayout.js) is won the moment its captain is gone.
// This page's data only, like devDescentFixtures.js; a route that names its map
// (`&template=warband`) or a set piece fights it as it is.

import { isRescueTemplate, templateCaptainGroups } from '../engine/TemplateLayout.js';

// Fought without their captain. Every other captains map is left out, so the pool, and with it
// what a fixture's seed draws, stays as the browser specs know it when such a map is added.
const WITHOUT_CAPTAIN = new Set(['two_camps', 'three_roads']);

function plainTemplate(template) {
  const zones = template.zones.map((zone) => {
    if (!zone.group?.captain) return zone;
    const { captain: _captain, ...group } = zone.group;
    return { ...zone, group };
  });
  return { ...template, zones };
}

/** This page's game data with no captains map to draw (a copy; the loaded data is untouched). */
export function withPlainReviewMaps(gameData) {
  if (!Array.isArray(gameData?.mapTemplates?.rout)) return gameData;
  const rout = gameData.mapTemplates.rout
    .filter(
      (t) =>
        isRescueTemplate(t) || WITHOUT_CAPTAIN.has(t.id) || templateCaptainGroups(t).length === 0,
    )
    .map((t) => (WITHOUT_CAPTAIN.has(t.id) ? plainTemplate(t) : t));
  return { ...gameData, mapTemplates: { ...gameData.mapTemplates, rout } };
}
