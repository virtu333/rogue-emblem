// The Compendium's "???" rows: an Arms, Items, Skills or Deeds entry this player has not met
// yet keeps its place in the list (so the collection's size shows). Its page is a riddle and
// where to look (compendiumHintModel.js), never the thing's name or numbers. What counts as
// met is engine/CompendiumDiscovery.js.

export const LOCKED_NAME = '???';

/** What a "???" row still says: a weapon's or item's type (the filters show it anyway). */
export function lockedSummary(key, item) {
  return key === 'skills' ? '' : String(item?.type || '');
}
